import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { BENCH_REST } from '../src/components/feature-garden.ts';
import { EARLY, FRAME, bufferRatio, mainlandRatio, mainlandQuality, mainlandShadowGap, studioProbeQuality, studioShadowSize, frameDue, frameGap } from '../src/components/room-feature.ts';
import { RADIUS, createNavigation } from '../src/components/room-navigation.ts';
import { TICK } from '../src/components/rpg/combat.ts';
import { chunkSpawns } from '../src/components/rpg/encounters.ts';
import { SAVE_KEY } from '../src/components/rpg/progress.ts';
import { PREFERENCES_KEY, loadPlayPreferences } from '../src/components/rpg/preferences.ts';
import { CHUNK, LANDMARKS, World, chunkOf } from '../src/components/rpg/world.ts';
import { El, page } from './rpg-dom.mjs';

// Node counts what is drawn and what is held. It does not certify the frame time of a phone: that is measured on one.

// The model of a mascot, as small as a binary glTF can be: one triangle.
function glb() {
  const json = JSON.stringify({ asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, name: 'body' }], meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }], accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [0, 0, 0], max: [1, 1, 0] }], bufferViews: [{ buffer: 0, byteLength: 36 }], buffers: [{ byteLength: 36 }] });
  const text = Buffer.from(json.padEnd(Math.ceil(json.length / 4) * 4)), points = Buffer.from(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]).buffer), words = (...values) => Buffer.from(new Uint32Array(values).buffer);
  const file = Buffer.concat([words(0x46546c67, 2, 28 + text.length + points.length), words(text.length, 0x4e4f534a), text, words(points.length, 0x004e4942), points]);
  return file.buffer.slice(file.byteOffset, file.byteOffset + file.length);
}
const requests = [];
globalThis.fetch = async (request) => { requests.push(request.url); return { status: 200, arrayBuffer: async () => glb() }; };
// The print of the gallery is an image: the check hands it over itself, as the load event of a browser does.
const images = [], createElementNS = document.createElementNS;
document.createElementNS = (space, tag) => { const node = createElementNS(space, tag); if (tag === 'img') images.push(node); return node; };
const disk = {
  text: null, preferences: null,
  getItem: (key) => key === SAVE_KEY ? disk.text : key === PREFERENCES_KEY ? disk.preferences : null,
  setItem: (key, value) => { if (key === SAVE_KEY) disk.text = value; if (key === PREFERENCES_KEY) disk.preferences = value; },
};
globalThis.localStorage = disk;
const { rpgFeature } = await import('../src/components/feature-rpg.ts');

// The stage of room.ts, as far as the RPG looks into it
const make = (tag, className, parent) => { const node = new El(tag); node.className = className; parent?.append(node); return node; };
const stage = make('div', 'room-stage'), hudBar = make('div', 'room-hud', stage), navBar = make('div', 'room-nav', hudBar);
const help = make('details', 'room-help', navBar), helpKeys = make('dl', 'room-help-keys', help);
make('button', '', make('div', 'room-hud-actions', hudBar)).dataset.exit = '';
const card = make('div', 'room-card', stage);
help.open = false;
page.active = stage;

// A stand-in for the studio: the real navigation and the real RPG layer, a studio of one lit box to hide, and the loop of room.ts.
// The pace is that of a run, so that twenty trips stay short: a tick still sweeps less than the footprint of the character.
const PACE = 1.5 * 1.7;
assert.ok(PACE * TICK < RADIUS);
const nav = createNavigation();
assert.equal(nav.build([]), true);
const scene = new THREE.Scene(), studio = new THREE.Group(), player = new THREE.Group(), sign = new THREE.Group(), bench = new THREE.Group();
const room = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial());
sign.name = 'garden_sign';
bench.name = 'garden_bench';
scene.add(studio, new THREE.HemisphereLight(), new THREE.DirectionalLight());
studio.add(player, sign, bench, room);
const input = { x: 0, z: 0 }, facing = { x: 0, y: 1 };
let targets = [], routeTarget = null, clock = 1000, lastTime = 0, drawn = 0, due = 0;
const count = { frames: 0, ticks: 0 };
const commit = nav.commit;
// Only the fixed tick of the mainland commits a position (rpg/fight.ts), once per tick that moves.
nav.commit = (x, z) => { count.ticks++; return commit(x, z); };
const ctx = {
  stage, scene, world: studio, player, nav,
  shared: {},
  get camera() { return cameras[1]; },
  renderer: { domElement: { clientWidth: 390, clientHeight: 844 } },
  base: new URL('https://studio.test/'),
  accent: new THREE.Color('#7d97ec'),
  works: ['one.webp'],
  links: [['Portfolio', 'https://shadowforge.vercel.app'], ['Email', 'mailto:hello@example.com']],
  isLight: () => false,
  still: () => false,
  start() {},
  gesture() {},
  addTarget: (target) => targets.push(target),
  removeTarget: (object) => { targets = targets.filter((target) => target.object !== object); },
  travel: (land, x, z) => nav.travel(land, x, z),
  spawn: (x, z) => nav.warp(x, z),
  home: () => nav.home,
  arrive: () => { if (routeTarget) arrive(routeTarget); },
  hideCard: () => card.classList.remove('on'),
  showCard: () => card.classList.add('on'),
  clearInput: () => { input.x = input.z = 0; feature.pause(); },
};
function arrive(target) {
  routeTarget = null;
  target.use();
  ctx.showCard();
}
const find = (label) => targets.find((target) => target.label === label);
function walkTo(label) {
  const target = find(label), box = new THREE.Box3().setFromObject(target.object);
  ctx.hideCard();
  assert.ok(nav.routeToTarget({ x0: box.min.x, z0: box.min.z, x1: box.max.x, z1: box.max.z }, target.at), `There is a way to ${label}`);
  routeTarget = target;
  if (!nav.routing) arrive(target);
}

// The play camera of room.ts, as far out as it ever goes: the ground it shows ends nav.reach from the character (zoomFloor), and on the mainland that is one chunk. In a wide stage and in an upright one.
const OFFSET = new THREE.Vector3(-1.8, 6.1, 9), slant = OFFSET.length() / OFFSET.y;
const cameras = [16 / 9, 390 / 844].map((aspect) => {
  const top = CHUNK / Math.hypot(aspect, slant);
  return new THREE.OrthographicCamera(-top * aspect, top * aspect, top, -top, 0.01, 100);
});
const frusta = cameras.map(() => new THREE.Frustum()), projection = new THREE.Matrix4();

// The renderer of the check. It holds what three holds for the GPU: a thing from the frame that first draws it until its dispose event, as WebGLRenderer.info.memory counts.
const held = { geometries: new Set(), materials: new Set(), textures: new Set(), pools: new Set() };
function hold(kind, thing) {
  if (held[kind].has(thing)) return;
  held[kind].add(thing);
  const drop = () => { held[kind].delete(thing); thing.removeEventListener('dispose', drop); };
  thing.addEventListener('dispose', drop);
}
const holds = () => Object.values(held).map((set) => set.size);
/** Where a material keeps a texture: map, normalMap, envMap and the like. */
const MAPS = Object.keys(new THREE.MeshStandardMaterial()).filter((slot) => /map$/i.test(slot));
/** Draws the scene as far as counting goes: the draw calls of the view that shows the most, and the instances of every pool. */
function render() {
  const seen = cameras.map(() => 0);
  let instances = 0;
  cameras.forEach((view, i) => {
    view.position.copy(OFFSET).add(player.position);
    view.lookAt(player.position);
    view.updateMatrixWorld();
    frusta[i].setFromProjectionMatrix(projection.multiplyMatrices(view.projectionMatrix, view.matrixWorldInverse));
  });
  scene.updateMatrixWorld();
  scene.traverseVisible((node) => {
    if (!node.isMesh) return;
    // three uploads what is visible and in view, also a pool that draws no instance yet. The check holds it in view or not: it is to be let go of either way.
    hold('geometries', node.geometry);
    for (const material of [node.material].flat()) {
      hold('materials', material);
      for (const slot of MAPS) if (material[slot]) hold('textures', material[slot]);
    }
    if (node.isInstancedMesh) {
      hold('pools', node);
      instances += node.count;
      if (!node.count) return;
    }
    frusta.forEach((frustum, i) => { if (!node.frustumCulled || frustum.intersectsObject(node)) seen[i]++; });
  });
  return { calls: Math.max(...seen), views: seen, instances };
}
const most = { views: cameras.map(() => 0), bugs: 0, labels: 0 };
let last = { calls: 0, instances: 0 }, pool;
/** One frame of the display at time now, as render() of room.ts takes it: skipped on the mainland until one is due and elsewhere while the last drawn one is too new, else the step of the feature, the island walk when that answers null, and the drawing. pace: false draws the mainland as often as the island. */
function raf(now, pace = true) {
  const paced = pace && nav.away;
  ctx.shared.smooth = paced && pace === 'smooth';
  if (paced ? now < due - EARLY : now - drawn < frameGap(true, false, false)) return false;
  const dt = lastTime ? Math.min(0.5, (now - lastTime) / 1000) : 0;
  lastTime = now;
  const fought = feature.step(dt, input.x * PACE, input.z * PACE, PACE, facing);
  if (fought === null) {
    if (input.x || input.z) { nav.cancel(); nav.move(input.x * PACE * dt, input.z * PACE * dt); }
    else if (nav.routing) {
      const next = nav.leg(PACE * dt);
      if (next) nav.move(next[0] * next[2], next[1] * next[2]);
      if (!nav.routing && routeTarget) arrive(routeTarget);
    }
  }
  player.position.set(nav.x, 0, nav.z);
  feature.frame({ now, dt, animate: true });
  last = render();
  drawn = now;
  if (paced) due = frameDue(due, now, ctx.shared.smooth ? FRAME / 2 : FRAME);
  count.frames++;
  if (nav.away) {
    most.views = most.views.map((calls, i) => Math.max(calls, last.views[i]));
    most.bugs = Math.max(most.bugs, (pool ??= scene.getObjectByName('rpg_bug')).count);
  }
  most.labels = Math.max(most.labels, hits.children.length);
  return true;
}
/** One drawn frame, a tick of time after the last. */
const frame = () => raf(clock += TICK * 1000);
const frames = (n) => { for (let i = 0; i < n; i++) frame(); };
function until(done, limit, why) {
  for (let i = 0; i < limit; i++) { if (done()) return i; frame(); }
  assert.ok(done(), why);
  return limit;
}
/** Lets the requests that are out come in. */
const settle = () => new Promise((resolve) => setTimeout(resolve));
const byClass = (name) => stage.all().find((node) => node.className === name);

// The helpers of the render loop of room.ts
assert.deepEqual([frameGap(false, false, false), frameGap(false, false, true), frameGap(false, true, true)], [33, 100, 0], 'The embedded studio draws as before: 30 frames a second, 10 on a slow device, and every frame under a drag');
assert.deepEqual([frameGap(true, false, false), frameGap(true, false, true), frameGap(true, true, true)], [0, 0, 0], 'Play mode draws every frame on the island, whatever else goes on');
assert.deepEqual([frameDue(1000, 1000), frameDue(1000, 998), frameDue(1000, 1025), frameDue(1000, 1000 + FRAME)], [1000 + FRAME, 1000 + FRAME, 1000 + FRAME, 1000 + FRAME], 'On the mainland the next frame is due a thirtieth of a second after this one was, also when this one came a little early or up to a frame late: the lateness is not lost');
assert.deepEqual([frameDue(1000, 1001 + FRAME), frameDue(0, 5000)], [1001 + FRAME + FRAME, 5000 + FRAME], 'After a stall the next frame is due a thirtieth of a second from now: no backlog');
assert.ok(EARLY > 0 && EARLY < 1000 / 240, 'A frame may come a little early, by less than a frame of the fastest display');
{
  assert.deepEqual([mainlandShadowGap(false, false), mainlandShadowGap(false, true), mainlandShadowGap(true, true)], [300, 120, 60]);
  const auto = mainlandQuality();
  const feed = (rate, frames, fast = true, mobile = false) => {
    for (let i = 0; i < frames; i++) auto.sample(1000 / rate, fast, mobile);
    return auto.level('auto', mobile, false);
  };
  auto.enter(false, false);
  for (const ms of [0, Infinity, -1, 2000, NaN]) auto.sample(ms, true, false);
  assert.equal(feed(40, 119), 4);
  assert.equal(auto.level('eco', false, false), 1);
  assert.equal(auto.level(undefined, true, false), 2);
  auto.reset();
  assert.equal(feed(40, 120), 3);
  assert.equal(mainlandRatio(2, 1920, 1080, 3, false), mainlandRatio(2, 1920, 1080, 4, false));
  assert.equal(feed(40, 120), 2);
  assert.ok(mainlandRatio(2, 1920, 1080, 2, false) < 1);
  assert.equal(feed(20, 60), 1);
  assert.equal(auto.level('detail', true, false), 4);
  assert.equal(auto.level('detail', false, true), 0);
  assert.equal(feed(15, 46, false), 0);
  assert.equal(mainlandRatio(2, 1280, 720, 0, false), .25);
  assert.equal(feed(30, 364, false), 0, 'Three recovery windows, then two good windows before an upgrade');
  assert.equal(feed(30, 91, false), 1);
  auto.enter(true, true);
  assert.equal(feed(30, 600, false, true), 2);
  assert.equal(mainlandRatio(3, 390, 844, 2, true), 1);
  assert.equal(feed(28, 200, false, true), 2);
}
assert.deepEqual([bufferRatio(3, 390, 844, false, false), bufferRatio(3, 390, 844, false, true), bufferRatio(1, 390, 844, false, true), bufferRatio(0.75, 390, 844, false, true), bufferRatio(undefined, 390, 844, false, false)], [1.5, 1, 1, 0.75, 1], 'A handheld draws at a pixel ratio of 1 at most; desktop stays at 1.5');
assert.deepEqual([14.9, 15, 23.9, 24, 60].map(studioProbeQuality), ['still', 'balanced', 'balanced', 'detail', 'detail'], 'Moderately GPU-bound studios retain native CSS-pixel resolution, while the existing emergency threshold is unchanged');
assert.deepEqual([studioShadowSize(false, false), studioShadowSize(true, false), studioShadowSize(false, true)], [[2048, 1024], [1024, 512], [1024, 512]], 'Mobile and slow modes allocate one quarter of the shadow pixels without changing desktop');
assert.deepEqual([bufferRatio(2, 800, 600, true, false), bufferRatio(2, 800, 600, true, true), bufferRatio(2, 200, 100, true, false)], [0.4, 0.4, 1], 'The slow path is as it was: 320 px along the long side');

const bare = stage.all().length;
disk.text = JSON.stringify({ v: 1, worldGen: 1, seed: 808, bench: 'garden', xp: 0, quests: {}, records: [], peaceful: false });
const originalSave = disk.text;
assert.deepEqual(loadPlayPreferences(() => { throw Error('denied'); }), { graphics: 'auto', sound: true });
disk.preferences = 'invalid JSON';
assert.deepEqual(loadPlayPreferences(() => disk), { graphics: 'auto', sound: true });
disk.preferences = JSON.stringify({ graphics: 'detail', sound: false });
const feature = rpgFeature(ctx);
const qualityButton = byClass('rpg-quality'), soundButton = byClass('rpg-sound');
assert.equal(ctx.shared.graphics, 'detail', 'The renderer receives the saved mode before the first fight');
assert.equal(qualityButton.textContent, 'Detail');
assert.match(qualityButton['aria-label'], /Switch to Eco/);
assert.equal(soundButton['aria-pressed'], 'false');
qualityButton.focus();
qualityButton.fire('click');
assert.equal(ctx.shared.graphics, 'eco');
assert.equal(page.active, qualityButton, 'Keyboard activation leaves focus on the mode control');
assert.match(qualityButton['aria-label'], /Switch to Auto/);
assert.deepEqual(loadPlayPreferences(() => disk), { graphics: 'eco', sound: false });
qualityButton.fire('click');
soundButton.fire('click');
assert.deepEqual(loadPlayPreferences(() => disk), { graphics: 'auto', sound: true });
assert.equal(disk.text, originalSave, 'Device preferences never overwrite adventure progress');
stage.focus();
const hits = byClass('room-rpg-hits');
const land = new World(808, RADIUS);
land.update(...chunkOf(-5, 13));
const bug = [...land.chunks.values()].flatMap((chunk) => chunkSpawns(land, chunk)).find((spawn) => spawn.hp === 2);
assert.ok(bug, 'The starter bug is where the check expects it');
const bugs = () => scene.getObjectByName('rpg_bug')?.count ?? 0;
/** What the scene, the stage and the renderer hold now. */
const census = () => {
  let nodes = 0;
  scene.traverse(() => nodes++);
  return { calls: last.calls, instances: last.instances, fog: !!scene.fog, children: scene.children.length, nodes, holds: holds(), targets: targets.length, stage: stage.all().length };
};

/** One trip: over, along the trail to the three landmarks, a fight with the starter bug, back, a rest in the garden, and out of play mode and in again. What was counted on the way. */
async function trip() {
  const seen = { models: 0, requests: requests.length };
  assert.match(find('Signpost · Lantern Quarter').use(), /^You reached the Lantern Quarter/);
  frames(3);
  seen.arrival = census();
  for (const place of ['Gallery', 'Lighthouse', 'Workshop']) {
    walkTo(place);
    until(() => !nav.routing, 4000, `The walk to the ${place} ends`);
    ctx.hideCard();
    // The walk passed a mascot whose model was still on its way: that request ends first, and the one for the mascot here after it.
    for (let i = 0; i < 2; i++) { await settle(); frames(3); }
    if (scene.getObjectByName('body')) seen.models++;
    seen[place] = census();
  }
  // Back to the arrival, and from there to the clearing of the starter bug
  walkTo('Arrival bench');
  until(() => !nav.routing, 6000, 'The walk back to the arrival ends');
  ctx.hideCard();
  const spots = Array.from({ length: 16 }, (_, i) => [bug.x + Math.cos(i * Math.PI / 8) * 0.7, -bug.z + Math.sin(i * Math.PI / 8) * 0.7])
    .filter(([x, z]) => !land.blocked(x, -z, RADIUS)).sort((a, b) => Math.hypot(a[0] - nav.x, a[1] - nav.z) - Math.hypot(b[0] - nav.x, b[1] - nav.z));
  assert.ok(spots.some((spot) => nav.routeToPoint(...spot)), 'There is a way to the clearing');
  until(() => !nav.routing, 3000, 'The walk to the clearing ends');
  assert.equal(bugs(), 1, 'The bug is in its clearing');
  seen.fight = 0;
  for (let swing = 0; swing < 6 && bugs(); swing++) {
    feature.key('KeyJ', false, false);
    for (let i = 0; i < 14; i++) { frame(); seen.fight = Math.max(seen.fight, last.calls); }
  }
  frames(20);
  assert.equal(bugs(), 0, 'A few swings clear the bug');
  walkTo('Signpost · Studio Garden');
  until(() => !nav.away, 4000, 'The walk to the sign crosses back');
  frames(3);
  seen.island = census();
  // The rest fills the clearing again for the next trip.
  find('Garden bench').use();
  feature.exit();
  feature.enter();
  frames(2);
  seen.requests = requests.length - seen.requests;
  return seen;
}

// Before the first crossing: nothing of the mainland is asked for, drawn or held
frames(2);
const baseline = census();
assert.deepEqual([baseline.calls, baseline.instances, baseline.holds, requests, images], [1, 0, [1, 1, 0, 0], [], []], 'On the island the renderer holds the studio alone, and nothing of the mainland was fetched');
feature.enter();
assert.ok(!nav.away && Math.hypot(nav.x - BENCH_REST[0], nav.z - BENCH_REST[1]) < 1e-9, 'The visit begins at the garden bench');

// Twenty trips
const TRIPS = 20, trips = [];
// The measured worst case: the wide 16:9 view on the trail between the gallery and the workshop. The cap catches growth per chunk and per crossing; it is not a target.
const DRAWS = 13;
for (let i = 0; i < TRIPS; i++) {
  trips.push(await trip());
  // The print of the gallery arrives after the first trip.
  if (!i) images.forEach((image) => image.listeners.load.forEach((listener) => listener.call(image)));
}
const [first, second] = trips, final = trips.at(-1);
assert.deepEqual([images.length, first.arrival.holds[2], second.arrival.holds[2]], [1, 0, 1], 'The print is fetched once, at the first crossing, and held as one texture from the crossing after it arrives');
assert.deepEqual(final, second, 'The twentieth trip counts what the second did: draw calls, instances, scene nodes, targets, stage nodes, requests, and what the renderer holds, at the arrival, at each landmark and back on the island');
for (const [i, seen] of trips.entries()) {
  assert.deepEqual(seen.island, baseline, `Back on the island after trip ${i + 1} the scene, the stage and the renderer hold what they held before the first crossing`);
  assert.equal(seen.models, 3, `On trip ${i + 1} each mascot got her model`);
}
assert.ok(second.arrival.holds.every((held, i) => held > baseline.holds[i]) && second.arrival.instances > 1000, `On the mainland the renderer holds the land: ${second.arrival.holds}, ${second.arrival.instances} instances`);
assert.ok(most.bugs >= 1 && most.bugs <= 6 && pool.instanceMatrix.count === 6, `Never more than 6 bugs are active, and their pool holds no more: got ${most.bugs} of ${pool.instanceMatrix.count}`);
assert.deepEqual([most.labels, hits.children.length], [8, 8], 'The −1 labels are a pool of eight nodes, on every frame');
const places = ['arrival', 'Gallery', 'Lighthouse', 'Workshop'].map((place) => `${place.toLowerCase()} ${final[place].calls}`).join(', ');
const draws = `wide view ${most.views[0]}, upright view ${most.views[1]}, ${places}, fight ${final.fight}`;
assert.ok(most.views.every((calls) => calls > 0 && calls <= DRAWS), `The mainland and the fight take at most ${DRAWS} draw calls in either view, got ${draws}`);

// Pacing. A display of 60 Hz hands over 120 frames in two seconds: on the island each is drawn, on the mainland every other one, and the fight ticks 30 times a second either way
/** Frames of a display with the walk key held: for two seconds, or with ticks given until that many ticks ran. How many frames it handed over, how many were drawn, how many ticks ran, the longest time between two drawn ones, and where the character ended. */
function display(hz, pace, ticks) {
  const before = { ...count }, ran = () => count.ticks - before.ticks;
  // A tick that never comes fails the check after eight frames for each: it does not hang it.
  const limit = ticks === undefined ? 2 * hz : ticks * 8 + 10;
  let shown = 0, gap = 0;
  [input.x, input.z] = heading;
  for (let at = drawn; shown < limit && (ticks === undefined || ran() < ticks); shown++) {
    if (raf(clock += 1000 / hz, pace)) { if (shown) gap = Math.max(gap, clock - at); at = clock; }
  }
  input.x = input.z = 0;
  if (ticks !== undefined) assert.equal(ran(), ticks, `${ticks} ticks run within ${limit} frames of a ${hz} Hz display`);
  return { shown, drawn: count.frames - before.frames, ticks: ran(), gap, at: [nav.x, nav.z] };
}
const arrival = LANDMARKS[0], span = Math.hypot(arrival.entrance.x - arrival.bench.x, arrival.entrance.z - arrival.bench.z);
// From the bench of the arrival to its entrance and on: in the scene, where z is mirrored.
const heading = [(arrival.entrance.x - arrival.bench.x) / span, -(arrival.entrance.z - arrival.bench.z) / span];
assert.equal(nav.away, false);
const island = display(60, true);
assert.deepEqual([island.drawn, island.ticks], [120, 0], 'On the island every frame of the display is drawn, and the fight ticks nothing');
/** The same walk from the head of the trail, on a display of its own. */
function walk(hz, pace, ticks) {
  assert.match(find('Signpost · Lantern Quarter').use(), /^You reached the Lantern Quarter/);
  // The first frame of a crossing runs no tick. Then the time begins.
  frames(2);
  const from = [nav.x, nav.z], run = display(hz, pace, ticks);
  find('Signpost · Studio Garden').use();
  frames(2);
  return { ...run, walked: Math.hypot(run.at[0] - from[0], run.at[1] - from[1]) };
}
const paced = walk(60, true), fast = walk(120, true), odd = walk(40, true), unpaced = walk(60, false, paced.ticks);
const smooth = walk(120, 'smooth', paced.ticks);
assert.deepEqual(smooth.at, paced.at);
assert.ok(Math.abs(smooth.drawn - 2 * smooth.ticks) <= 2 && smooth.gap <= FRAME, JSON.stringify(smooth));
const rates = `${odd.drawn} of ${odd.shown} frames at 40 Hz, ${paced.drawn} of ${paced.shown} at 60 Hz, ${fast.drawn} of ${fast.shown} at 120 Hz`;
assert.deepEqual([paced.drawn, fast.drawn, odd.drawn, unpaced.drawn], [60, 60, 60, unpaced.shown], `On the mainland a 60 Hz display draws 30 frames a second, and so do one of 120 Hz and one of 40 Hz, where no whole number of frames makes a thirtieth of a second: got ${rates}`);
assert.ok(Math.abs(paced.gap - FRAME) < 1e-6 && Math.abs(fast.gap - FRAME) < 1e-6 && Math.abs(odd.gap - 50) < 1e-6, `At 60 and at 120 Hz the drawn frames are a thirtieth of a second apart, and at 40 Hz never more than two frames of the display: got ${paced.gap}, ${fast.gap} and ${odd.gap} ms`);
// Each tick with the key held commits its sweep, so the commits are the ticks: sixty in two seconds, give or take the one that the time left over from the frame before decides.
assert.ok([paced, fast, odd].every((run) => Math.abs(run.ticks - 60) <= 1) && Math.abs(unpaced.shown - 2 * unpaced.ticks) <= 2 && paced.walked > 1, `The fight ticks 30 times a second however many frames are drawn, got ${paced.ticks}, ${fast.ticks} and ${odd.ticks} ticks in two seconds, and ${unpaced.ticks} in ${unpaced.shown} frames that were all drawn`);
assert.deepEqual(unpaced.at, paced.at, 'The pacing is no part of the simulation: after as many ticks the character stands on the same spot, to the last bit, drawn 30 or 60 times a second');

// Leaving play mode on the mainland, next to a mascot who has her model, lets go of all of it as the crossing back does
/** Over, and to the gallery, where Encore gets her model. */
async function toGallery() {
  assert.match(find('Signpost · Lantern Quarter').use(), /^You reached the Lantern Quarter/);
  walkTo('Gallery');
  until(() => !nav.routing, 4000, 'The walk to the gallery ends');
  ctx.hideCard();
  for (let i = 0; i < 2; i++) { await settle(); frames(3); }
  assert.ok(scene.getObjectByName('body') && census().holds.every((held, i) => held > baseline.holds[i]), 'A mascot has her model, and the renderer holds the land');
}
await toGallery();
feature.exit();
frames(3);
assert.deepEqual([nav.away, census()], [false, baseline], 'Out of play mode from the mainland: the character is on the island, and the scene and the renderer hold what they held before the first crossing');

// Disposal on the mainland, with the model of a mascot in the scene and the request for the next one out
feature.enter();
await toGallery();
const asked = requests.length;
walkTo('Workshop');
until(() => requests.length > asked, 4000, 'The walk to the workshop asks for the next model');
feature.dispose();
await settle();
player.position.set(nav.x, 0, nav.z);
last = render();
assert.deepEqual([nav.away, census(), page.listeners.focus, help.listeners.toggle, helpKeys.children.length], [false, { ...baseline, stage: bare }, [], [], 0], 'Disposal lets go of everything: the scene and the renderer hold the studio alone, also once the model that was on its way has come in, and no node or listener of the RPG is left in the stage');
room.geometry.dispose();
room.material.dispose();
assert.deepEqual(holds(), [0, 0, 0, 0], 'With the studio released too the renderer holds nothing');

// The wiring in room.ts, where no node check can run the loop itself
const source = readFileSync(new URL('../src/components/room.ts', import.meta.url), 'utf8');
const loop = source.slice(source.indexOf('function render(now: number) {'), source.indexOf('const pollState ='));
const order = ['const paced = exploring && nav.away;', 'if (paced ? now < due - EARLY : now - drawn < frameGap(exploring, dragging, slow)) { schedule(); return; }', 'lastTime = now;', 'rpg.step(dt, ', 'if (!renderFrame()) return;', 'drawn = now;', 'if (paced) due = frameDue(due, now, shared.smooth ? FRAME / 2 : FRAME);'].map((text) => loop.indexOf(text));
assert.ok(order.every((index, i) => index > (order[i - 1] ?? -1)), 'render() of room.ts skips a frame that comes too soon before it takes any time for the tick: the time between two drawn frames reaches the fight whole. On the mainland the frame that is drawn sets when the next one is due');
assert.ok(source.includes('const OFFSET = new THREE.Vector3(-1.8, 6.1, 9);') && source.includes('Math.hypot(camera.right, camera.top * OFFSET.length() / OFFSET.y) / nav.reach'), 'The play camera is the one this check counts with');
assert.ok(source.includes("const handheld = matchMedia('(pointer:coarse),(max-width:700px)');") && source.includes('const ratio = bufferRatio(devicePixelRatio, width, height, slow, handheld.matches || (!nav.away && balanced));') && source.includes('ratio !== renderer.getPixelRatio()'), 'Handheld mode caps studio and indoor backing DPR, and recalculates it when moving between studio and island');
assert.ok(source.includes('key.castShadow = recordKey.castShadow = !surface && !slow && renderer.shadowMap.enabled;') &&
  loop.includes('if (paced) key.castShadow = renderer.shadowMap.enabled && !slow && tier >= 3;') &&
  loop.includes('shared.shadowsDirty = false;'),
  'Only the tracking key casts on the mainland, never in Eco, software fallback or slow mode');
const rpg = ['room-feature.ts', 'feature-rpg.ts', 'rpg/mainland.ts', 'rpg/world-view.ts', 'rpg/combat-view.ts', 'rpg/fight.ts', 'rpg/errands.ts'].map((file) => readFileSync(new URL('../src/components/' + file, import.meta.url), 'utf8')).join('\n');
assert.ok(source.split('requestAnimationFrame(').length === 2 && !/requestAnimationFrame|setTimeout|setInterval/.test(rpg) && !/postprocessing|EffectComposer/.test(source + rpg), 'One frame loop, no timer for the pacing, and no postprocessing');
assert.ok(readFileSync(new URL('../package.json', import.meta.url), 'utf8').includes('check-rpg-fight.mjs && node scripts/check-rpg-budget.mjs'), 'This check runs with npm test, after the fight');

console.log(`PASS check-rpg-budget: ${TRIPS} trips over the trail with a fight plateau (draw calls: ${draws}; cap ${DRAWS}; ${Math.max(...trips.map((seen) => Math.max(seen.arrival.instances, seen.Gallery.instances, seen.Lighthouse.instances, seen.Workshop.instances)))} instances, ${most.bugs} of 6 bugs, 8 hit labels), the renderer holds the studio alone after each way back, after an exit and after disposal, 60 or 30 drawn frames and 30 ticks a second on the mainland (${rates}), every frame on the island, pixel ratio 1 for a handheld on the mainland`);
