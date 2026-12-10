import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Box3, Group, Raycaster, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createAcousticShell, shellSign } from '../src/components/room-acoustic-shell.ts';
import { DECK_SLIDE, makeTerrace, STAGE, terraceOffset } from '../src/components/room-terrace.ts';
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

const model = new Group();
assert.equal(shellSign(model), undefined);
const glb = readFileSync(new URL('../public/models/studio-shell.glb', import.meta.url));
assert.ok(glb.byteLength < 200 * 1024, 'Architectural shell stays within its web budget');
const { scene } = await new GLTFLoader().parseAsync(glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength), '');
const shell = createAcousticShell(scene, 2.821);
model.add(shell.group);
const bounds = new Box3().setFromObject(shell.group);
assert.ok(bounds.max.y <= 2.732 && bounds.max.x <= 3.001 && bounds.max.z <= 2.001);
const sign = shellSign(model);
const inward = new Vector3(1, 0, 0);
for (const target of [sign, shell.mural, new Vector3(2.51, 1.44, 0.36)]) {
  const ray = new Raycaster(target.clone().addScaledVector(inward, -1), inward);
  const hit = ray.intersectObject(shell.group, true)[0];
  assert.ok(hit && hit.point.x > target.x, 'The acoustic wall stays behind the sign, mural and desk display');
}

const terrace = makeTerrace(0.037);
model.add(terrace.group);
model.updateMatrixWorld(true);
for (const z of [-1.75, 0, 1.9]) {
  let previous = -Infinity;
  for (const x of [-2.9, -1.1, -0.12, 0.12, 0.35, 0.55, 0.75, 2.7]) {
    const ray = new Raycaster(new Vector3(x, 1, z), new Vector3(0, -1, 0));
    const hit = ray.intersectObjects(terrace.walkable, false)[0];
    const expected = 0.037 + terraceOffset(x, z);
    assert.ok(hit && Math.abs(hit.point.y - expected) < 1e-6, 'Rendered and walkable height agree');
    assert.ok(expected >= previous);
    previous = expected;
  }
}
assert.deepEqual([-1, 0.12, 0.35, 0.55].map((x) => Math.round(terraceOffset(x, 0) * 1000)), [-435, -290, -145, 0]);
for (const x of [2.133, 2.587]) for (const z of [-1.557, -0.890]) {
  const ray = new Raycaster(new Vector3(x + DECK_SLIDE.x, 1.0, z + DECK_SLIDE.z), new Vector3(0, -1, 0));
  const top = ray.intersectObject(terrace.group, true)[0];
  assert.ok(top && Math.abs(top.point.y - 0.037 - STAGE.height) < 1e-6, 'The platform supports every corner of the cabinet');
}
const mount = shell.group.getObjectByName('vinyl_wall_mount').getWorldPosition(new Vector3());
for (const offset of [-0.345, 0, 0.345]) {
  const center = mount.clone().add(new Vector3(-0.028, 0.165, offset));
  const backing = new Raycaster(center, inward).intersectObject(shell.group, true)[0];
  assert.ok(backing && backing.object.name === 'Shell_felt' && backing.distance < 0.06, 'Each record has a backing panel');
  const support = new Raycaster(center, new Vector3(0, -1, 0)).intersectObject(shell.group, true)[0];
  assert.ok(support && support.object.name === 'Shell_walnut' && Math.abs(support.point.y - 1.075) < 1e-6, 'The wall rail supports each record');
}
for (const z of [1.04, 1.48, 1.90]) {
  const down = new Raycaster(new Vector3(1.92, 2.7, z), new Vector3(0, -1, 0));
  const hit = down.intersectObject(terrace.group, true)[0];
  assert.ok(hit && Math.abs(hit.point.y - 0.037 - STAGE.height) < 1e-6, 'The approach is open across the listening platform');
}
const sight = new Raycaster(new Vector3(2.33, 0.785, 1.48), new Vector3(-7.5, 6.5, 8).normalize());
assert.equal(sight.intersectObject(terrace.group, true).length, 0, 'The platter is visible from the room');
const finish = shell.group.getObjectByName('Shell_plaster').material.color;
const dusk = finish.r;
shell.theme(true);
assert.ok(finish.r > dusk, 'Plaster brightens in light mode');
shell.theme(false);
assert.equal(finish.r, dusk);

console.log('PASS check-lights: LEDs, shell clearance, and terrace raycast heights');
