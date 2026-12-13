import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Box3, Color, Group, Raycaster, SRGBColorSpace, Vector3 } from 'three';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { STAIR, UPPER, UPSTAIRS } from '../src/components/house-layout.ts';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createStudioFinishes, shellSign } from '../src/components/room-acoustic-shell.ts';
import { FLOOR, ROOM } from '../src/components/room-layout.ts';
import { SKYDIMO_ZONES, edgeSamples, ledBusy, ledColor, ledHue, nextMode, zoneU } from '../src/components/room-lights.ts';

const base = { time: 10, playing: false, note: -1, noteAt: 0, hue: 226, light: false, mode: 'sync', still: false };
const state = (patch) => ({ ...base, ...patch });

assert.equal(SKYDIMO_ZONES, 23);
assert.equal(zoneU(0), 0);
assert.equal(zoneU(SKYDIMO_ZONES - 1), 1);
for (let i = 1; i < SKYDIMO_ZONES; i++) assert.ok(zoneU(i) > zoneU(i - 1), `zoneU increases at ${i}`);

const playing = state({ playing: true, note: 5, noteAt: 9.9 });
for (const s of [base, playing, state({ ambient: [[1, 0, 0], [0, 1, 0]] })]) {
  for (const u of [0, 0.3, 0.77, 1]) assert.deepEqual(ledColor(u, s), ledColor(u, s, [9, 9, 9]));
}

for (const s of [state({ mode: 'off' }), state({ mode: 'off', playing: true, note: 3, noteAt: 10 })]) {
  assert.deepEqual(ledColor(0.4, s), [0, 0, 0]);
}

for (const mode of ['static', 'sync']) {
  const still = mode === 'sync';
  const ref = ledColor(0, state({ mode, still, time: 0 }));
  assert.ok(ref.some((c) => c > 0));
  for (const time of [0, 1.7, 33]) {
    for (const u of [0, 0.5, 1]) {
      assert.deepEqual(ledColor(u, state({ mode, still, time, playing: true, note: 7, noteAt: time - 0.1 })), ref, `${mode} constant`);
    }
  }
}
const lightStatic = ledColor(0.5, state({ mode: 'static', light: true }));
assert.notDeepEqual(lightStatic, ledColor(0.5, state({ mode: 'static' })));

const before = state({ playing: true, note: 3, noteAt: 9, time: 10 });
const after = state({ playing: true, note: 4, noteAt: 10, time: 10 });
for (const u of [0, 0.5, 1]) assert.notDeepEqual(ledColor(u, before), ledColor(u, after), `new note changes u=${u}`);

const idle = [0, 1.5, 3].map((time) => ledColor(0.5, state({ time })));
assert.notDeepEqual(idle[0], idle[2], 'idle breathes');

assert.equal(ledBusy(state({ mode: 'off' })), false);
assert.equal(ledBusy(state({ mode: 'static' })), false);
assert.equal(ledBusy(state({ still: true })), false);
assert.equal(ledBusy(base), true);

assert.equal(nextMode('sync'), 'static');
assert.equal(nextMode('static'), 'off');
assert.equal(nextMode('off'), 'sync');

for (let note = -1; note <= 40; note++) {
  for (const u of [0, 0.25, 0.5, 0.75, 1]) {
    for (const time of [0, 2, 7.3]) {
      const h = ledHue(u, state({ playing: note >= 0, note, noteAt: time - 0.05, time }));
      assert.ok(h >= 210 && h <= 270, `hue ${h} note ${note}`);
    }
  }
}

assert.ok(Math.abs(ledHue(0.5, { ...playing, hue: 155 }) - ledHue(0.5, playing) + 71) < 1e-8, 'Note pulses stay relative to a custom accent');

const w = 8;
const h = 6;
const px = new Uint8Array(w * h * 4);
const paint = (x, y, rgb) => px.set([...rgb, 255], (y * w + x) * 4);
for (let y = 0; y < h; y++) paint(0, y, [255, 0, 0]);
for (let x = 0; x < w; x++) paint(x, 0, [0, 255, 0]);
for (let y = 0; y < h; y++) paint(w - 1, y, [0, 0, 255]);
const dominant = (c) => c.indexOf(Math.max(...c));
const samples = edgeSamples(px, w, h, 3);
assert.equal(samples.length, 3);
assert.deepEqual(samples.map(dominant), [0, 1, 2]);
for (const c of samples) for (const v of c) assert.ok(v >= 0 && v <= 1);
assert.equal(edgeSamples(px, w, h, SKYDIMO_ZONES).length, SKYDIMO_ZONES);

let seed = 7;
const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
const modes = ['sync', 'static', 'off'];
for (let i = 0; i < 1000; i++) {
  const ambient = rand() < 0.3 ? Array.from({ length: 1 + Math.floor(rand() * 30) }, () => [rand(), rand(), rand()]) : undefined;
  const time = rand() * 1000;
  const s = {
    time,
    playing: rand() < 0.5,
    note: Math.floor(rand() * 50) - 1,
    noteAt: time - rand() * 2,
    hue: rand() < 0.5 ? 226 : rand() * 360,
    light: rand() < 0.5,
    mode: modes[Math.floor(rand() * 3)],
    still: rand() < 0.2,
    ambient,
  };
  const u = rand();
  const c = ledColor(u, s);
  assert.ok(Number.isFinite(ledHue(u, s)));
  for (const v of c) assert.ok(Number.isFinite(v) && v >= 0 && v <= 1.4, `bad ${v}`);
}

const house = readFileSync(new URL('../public/models/courtyard.glb', import.meta.url));
assert.ok(house.byteLength < 800 * 1024, 'The courtyard ships as a compressed GLB');
const { scene: villa } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  .parseAsync(house.buffer.slice(house.byteOffset, house.byteOffset + house.byteLength), '');
villa.updateMatrixWorld(true);
const underfoot = (mesh, x, z) => new Raycaster(new Vector3(x, 4, z), new Vector3(0, -1, 0))
  .intersectObject(villa.getObjectByName(mesh))[0]?.point.y;
for (const [x, z] of Object.values(UPSTAIRS)) {
  assert.ok(Math.abs(underfoot('Terrace_Matte', x, z) - UPPER) < .01, 'Upper destinations match the deck mesh');
}
for (let i = 0; i < 19; i++) {
  const z = STAIR.z1 - (i + .5) * (STAIR.z1 - STAIR.z0) / 19;
  const step = underfoot('Steps_Matte', (STAIR.x0 + STAIR.x1) / 2, z);
  assert.ok(Math.abs(step - (UPPER - (18 - i) * .18)) < .01, 'Riser ' + i + ' meets the route');
}

assert.equal(shellSign(new Group()), undefined);
const glb = readFileSync(new URL('../public/models/studio-shell.glb', import.meta.url));
assert.ok(glb.byteLength < 400 * 1024, 'Architectural shell stays within its web budget');
const { scene } = await new GLTFLoader().parseAsync(glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength), '');
const theme = createStudioFinishes(scene);
scene.updateMatrixWorld(true);

const floor = scene.getObjectByName('studio_planks');
for (const z of [-2.3, 0, 1.2, 2.55]) {
  for (const x of [-3.40, -1.14, -.55, .72, 1.64, 2.92, 3.18]) {
    const ray = new Raycaster(new Vector3(x, 1, z), new Vector3(0, -1, 0));
    const hit = ray.intersectObject(floor, true)[0];
    assert.ok(hit && Math.abs(hit.point.y - FLOOR) < 1e-6, 'The flat walking plane meets the plank tops');
  }
}
const aisle = new Box3(new Vector3(-.48, FLOOR + .04, -.51), new Vector3(2.42, .5, 2.60));
for (const name of ['Cube005', 'Plane007', 'Cylinder002', 'record_facing', 'desk_facing']) {
  assert.ok(!aisle.intersectsBox(new Box3().setFromObject(scene.getObjectByName(name))), name + ' stays out of the main aisle');
}
const sofa = new Box3().setFromObject(scene.getObjectByName('Cube005'));
const tv = new Box3().setFromObject(scene.getObjectByName('Plane007'));
assert.ok(tv.max.x < sofa.min.x && tv.min.z < sofa.max.z && tv.max.z > sofa.min.z, 'Sofa and TV face across the same lounge');
const mount = scene.getObjectByName('vinyl_wall_mount').getWorldPosition(new Vector3());
const wall = scene.getObjectByName('wall_right');
const inward = new Vector3(1, 0, 0);
for (const z of [-.345, 0, .345]) {
  const origin = mount.clone().add(new Vector3(-.028, .165, z));
  assert.ok(new Raycaster(origin, inward).intersectObject(wall, true)[0]?.distance < .1, 'Each display slot is backed by a panel');
  const rail = new Raycaster(origin, new Vector3(0, -1, 0)).intersectObject(wall, true)[0];
  assert.ok(rail && Math.abs(rail.point.y - mount.y) < 1e-6, 'The walnut rail supports each sleeve');
}
assert.ok(mount.x < ROOM.x1 && mount.z > ROOM.z0 && mount.z < ROOM.z1);
const sign = shellSign(scene);
const backPanel = new Raycaster(sign.clone().setZ(0), new Vector3(0, 0, -1)).intersectObject(scene.getObjectByName('wall_back'), true)[0].point.z;
assert.ok(Math.abs(sign.x) < .3 && sign.y > 1.45 && sign.z > backPanel && sign.z - backPanel < .02, 'The hex sign hangs on the wall behind the monitor');
const back = scene.getObjectByName('wall_back');
const linen = back.children.find((mesh) => mesh.material.name === 'Acoustic linen').material.color;
const absorber = back.children.find((mesh) => mesh.material.name === 'Fired orange wool').material.color;
const sand = wall.children.find((mesh) => mesh.material.name === 'Sand linen').material.color;
for (const part of [floor, scene.getObjectByName('lounge_rug')]) {
  part.traverse((mesh) => {
    if (mesh.isMesh) assert.equal(mesh.geometry.attributes.uv.count, mesh.geometry.attributes.position.count, 'Finish has a UV for every vertex');
  });
}
const plank = floor.children[0].material.color;
const cushion = scene.getObjectByName('Cube006').children[0].material.color;
const duskPlank = plank.clone();
const shader = { uniforms: {}, vertexShader: '#include <uv_vertex>', fragmentShader: '#include <color_fragment>' };
floor.children[0].material.onBeforeCompile(shader);
assert.match(shader.fragmentShader, /windowLight \* sun/);
const windowLight = shader.uniforms.windowLight.value;
const blue = new Color().setHSL(226 / 360, .72, .68, SRGBColorSpace);
const mint = new Color().setHSL(155 / 360, .72, .68, SRGBColorSpace);
const hsl = (color) => color.getHSL({ h: 0, s: 0, l: 0 }, SRGBColorSpace);
theme(blue, false);
assert.ok(windowLight.b > windowLight.r, 'Cool light falls across the planks at dusk');
const night = [linen, plank, cushion, sand].map((color) => color.clone());
assert.ok(plank.equals(duskPlank) && hsl(plank).s > .2 && hsl(plank).l > .5 && plank.r > plank.g && plank.g > plank.b, 'The honey oak floor stays lighter than the furniture');
assert.ok(linen.b > linen.r * 2, 'A cobalt wall frames the workstation');
assert.ok(cushion.r > cushion.g * 2 && cushion.b > cushion.g, 'The sofa is wine red');
assert.ok(sand.r > sand.b, 'The record wall stays warm under the slot light');
assert.ok(hsl(absorber).s > .4 && Math.abs(hsl(absorber).h - hsl(blue).h) < 1e-5);
theme(mint, false);
assert.ok(hsl(absorber).s > .4 && Math.abs(hsl(absorber).h - hsl(mint).h) < 1e-5, 'Absorbers follow the selected accent');
assert.ok(night.every((color, i) => color.equals([linen, plank, cushion, sand][i])), 'Changing the accent does not recolor the room finishes');
theme(blue, true);
assert.ok(windowLight.r > windowLight.b, 'Daylight warms the same floor shader without recompiling');
assert.ok(night.every((color, i) => hsl(color).l < hsl([linen, plank, cushion, sand][i]).l), 'Walls, floor, and sofa brighten in light mode');
theme(blue, false);
assert.ok(night.every((color, i) => color.equals([linen, plank, cushion, sand][i])), 'Switching back restores the exact dark finishes');
console.log('PASS check-lights: LEDs, flat studio floor, clear aisle, opposite sofa and TV, record rail, finishes');
