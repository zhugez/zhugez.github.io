import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import * as THREE from 'three';
import { rectDistance } from '../src/components/collide.ts';
import { BENCH_REST, PALETTE, SIGN, SIGN_SPOT, gardenLayout, gardenSolids } from '../src/components/feature-garden.ts';
import { lazyFeature } from '../src/components/room-feature.ts';
import { FLOOR } from '../src/components/room-layout.ts';
import { RADIUS, REACH, createNavigation } from '../src/components/room-navigation.ts';
import { createWorldView } from '../src/components/rpg/world-view.ts';
import { createMainland } from '../src/components/rpg/mainland.ts';
import { SAVE_KEY, decode, openProgress } from '../src/components/rpg/progress.ts';
import { CHUNK, LANDMARKS, MAX_PROPS, World, benchSolid, chunkOf, inWater } from '../src/components/rpg/world.ts';

const landmark = (id) => LANDMARKS.find((entry) => entry.id === id);
// The mainland mirrors z into the scene (rpg/mainland.ts): the character at scene (x, z) stands on World (x, -z).
const scenePoint = (p) => [p.x, -p.z];

// The island sign: a solid post where the stepping stones end, and open ground around it
const nav = createNavigation();
assert.equal(nav.build([]), true);
const post = { x0: SIGN.x - SIGN.post, x1: SIGN.x + SIGN.post, z0: SIGN.z - SIGN.post, z1: SIGN.z + SIGN.post };
assert.ok(gardenSolids().some((b) => JSON.stringify(b) === JSON.stringify(post)), 'The post of the sign is a collision rect');
const stones = gardenLayout().stone, last = stones.at(-1);
assert.ok(Math.hypot(SIGN.x - last.x, SIGN.z - last.z) < 0.6 && stones.every((stone) => rectDistance(stone.x, stone.z, post) > RADIUS), 'The sign stands by the last stepping stone and off the path');
assert.equal(nav.warp(SIGN.x, SIGN.z), false, 'Nobody stands inside the post');
assert.ok(Math.hypot(SIGN_SPOT[0] - SIGN.x, SIGN_SPOT[1] - SIGN.z) < 1, 'The spot to come back to is next to the sign');
const home = [...nav.home];
const stroll = (each) => { for (let i = 0; nav.routing && i < 20000; i++) { const leg = nav.leg(0.05); if (leg) nav.move(leg[0] * leg[2], leg[1] * leg[2]); each?.(); } };
assert.ok(nav.routeToTarget(post) && nav.routing, 'A route leads from the room to the sign');
stroll();
assert.ok(!nav.routing && rectDistance(nav.x, nav.z, post) < REACH, 'The walk ends within reach of the sign');

// A stand-in for the studio: the real navigation, a scene with a studio to hide, and the target list of room.ts
const disk = { text: null, getItem: (key) => key === SAVE_KEY ? disk.text : null, setItem: (key, value) => { if (key === SAVE_KEY) disk.text = value; } };
let store = openProgress(() => disk);
const scene = new THREE.Scene(), studio = new THREE.Group(), player = new THREE.Group(), model = new THREE.Group(), garden = new THREE.Group(), off = new THREE.Group();
const sky = new THREE.HemisphereLight(), key = new THREE.DirectionalLight(), pendant = new THREE.PointLight();
off.visible = false;
scene.add(studio, sky, key, pendant, garden, off);
studio.add(player, model);
const state = { exploring: true, light: false, targets: [], cards: [] };
const ctx = {
  scene, world: studio, player,
  works: ['one.webp', 'two.webp', 'three.webp'],
  links: [['GitHub', 'https://github.com/zhugez'], ['Portfolio', 'https://shadowforge.vercel.app'], ['Email', 'mailto:hello@example.com']],
  isLight: () => state.light,
  addTarget: (target) => state.targets.push(target),
  removeTarget: (object) => { state.targets = state.targets.filter((target) => target.object !== object); },
  // As in room.ts: nobody leaves the island once play mode is over.
  travel: (surface, x, z) => (!surface || state.exploring) && nav.travel(surface, x, z),
  home: () => nav.home,
};
const options = { seed: store.progress.save.seed, island: SIGN_SPOT, rest: (bench) => `Rested ${store.dispatch({ type: 'rest', bench }).save.bench}`, card: (content) => { state.cards.push(content); return content; } };
const mainland = createMainland(ctx, options);
const labels = () => state.targets.map((target) => target.label).sort();
const studioVisible = () => [model.visible, garden.visible, pendant.visible, off.visible, player.visible, sky.visible, key.visible];
const everything = [true, true, true, false, true, true, true];
const use = (label) => state.targets.find((target) => target.label === label).use();

// Crossing: only when the far side can take the character
const unloaded = new World(808, RADIUS), entrance = landmark('arrival').entrance;
const bare = { height: 0, reach: CHUNK, blocked: (x, z, r) => unloaded.blocked(x, -z, r), step: (x, z) => [x, z], path: () => null };
const before = [nav.x, nav.z];
assert.equal(nav.travel(bare, ...scenePoint(entrance)), false, 'Ground with no collision loaded yet is solid: there is no crossing onto it');
assert.deepEqual([nav.x, nav.z, nav.away], [...before, false], 'A refused crossing leaves the character on the island where it stood');
unloaded.update(...chunkOf(entrance.x, entrance.z));
assert.equal(nav.travel(bare, ...scenePoint(entrance)), true, 'Once the collision is loaded the crossing goes through');
assert.equal(nav.travel(bare, ...scenePoint({ x: 8, z: 6 })), false, 'There is no crossing into the return sign');
assert.equal(nav.travel(null, 0, 99), false, 'There is no crossing back to a spot off the island');
assert.equal(nav.away, true, 'A refused crossing back leaves the character on the mainland');
// A route that the land answers some frames later: the walk has begun, the character waits, and the answer is walked
const answers = [];
const slow = { height: 0, reach: CHUNK, blocked: () => false, step: (x, z, dx, dz) => [x + dx, z + dz], path: (...ends) => { answers.push({ ends, route: undefined }); return answers.at(-1); } };
assert.equal(nav.travel(slow, 0, 0), true);
assert.equal(nav.routeToPoint(40, 0), true, 'A route that is still being searched for is a walk that has begun');
assert.deepEqual([answers.length, answers[0].ends, nav.routing, nav.leg(0.05), nav.x], [1, [0, 0, 40, 0], true, null, 0], 'The character waits where it stands while the land searches');
answers[0].route = null;
assert.deepEqual([nav.leg(0.05), answers.length, answers[1].ends, nav.routing], [null, 2, [0, 0, 12, 0], true], 'A search that finds no way goes on to a shorter reach');
answers[1].route = [[4, 0], [12, 0]];
stroll();
assert.deepEqual([Math.round(nav.x), answers.length, answers[2].ends.map(Math.round), nav.routing], [12, 3, [12, 0, 40, 0], true], 'The answer is walked to its end, and the next hop is asked for there');
for (let i = 0; i < 4; i++) { answers.at(-1).route = null; nav.leg(0.05); }
assert.deepEqual([answers.length, nav.routing, nav.leg(0.05)?.[0]], [6, true, 1], 'With no reach left the walk heads straight for the goal, like any hop that finds no way');
assert.equal(nav.routeToPoint(40, 5), true);
nav.cancel();
assert.equal(nav.routing, false, 'A cancelled walk does not wait for its answer');
assert.equal(nav.routeToPoint(40, 5), true);
assert.equal(nav.travel(null, ...before), true);
assert.equal(nav.routing, false, 'A crossing ends a walk that still waits for its answer');

state.exploring = false;
assert.equal(mainland.cross(), false, 'Outside play mode the crossing is refused');
assert.deepEqual([mainland.active, nav.away, labels(), studioVisible(), scene.fog, mainland.view.group.parent], [false, false, [], everything, null, null], 'A refused crossing adds no target and hides nothing');
state.exploring = true;

assert.equal(mainland.cross(), true, 'The sign crosses to the mainland');
assert.deepEqual([nav.away, nav.x, nav.z, nav.height(), nav.reach], [true, ...scenePoint(entrance), 0, CHUNK], 'The character stands at the head of the trail, on the mainland');
assert.equal(mainland.world.chunks.size, 9, 'The resident window is loaded');
assert.equal(mainland.view.attached.size, 9, 'The whole window is drawn before the first frame on the far side');
assert.deepEqual(studioVisible(), [false, false, false, false, true, true, true], 'The studio, its island and its lamps are out of sight; the character, the sky light and the key light are not');
assert.ok(scene.fog === mainland.view.fog && mainland.view.group.parent === scene, 'The mainland and its fog are in the scene');
const MAINLAND = ['Arrival bench', 'Gallery', 'Gallery bench', 'Lighthouse', 'Lighthouse bench', 'Signpost · Studio Garden', 'Workshop', 'Workshop bench'];
assert.deepEqual(labels(), MAINLAND, 'The mainland has its sign, three landmarks and four benches as targets');
assert.ok(state.targets.every((target) => target.mainland && target.at && target.object.visible === false), 'Each is a mainland target with a spot to stand on and pick bounds that are never drawn');
assert.equal(mainland.cross(), true);
assert.deepEqual(labels(), MAINLAND, 'Crossing again while there adds nothing twice');

// The theme: night on the mainland as on the island, and day when the page turns light
const glow = mainland.view.group.getObjectByName('rpg_glow'), ground = mainland.view.group.children.find((node) => node instanceof THREE.InstancedMesh).material;
const hex = (color) => '#' + color.getHexString(), luma = (color) => 0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b;
const panes = mainland.view.group.children.find((node) => node instanceof THREE.InstancedMesh && node.material instanceof THREE.MeshBasicMaterial && node !== glow);
const gardenNight = luma(new THREE.Color(PALETTE.dark.tint));
assert.ok(glow.visible && glow.count === panes.count && panes.count >= 5, 'By night every lit pane throws its light, and each landmark building has one');
assert.deepEqual([hex(mainland.view.fog.color), hex(panes.material.color)], [PALETTE.dark.sky[1], PALETTE.dark.bulb], 'The fog is the night sky of the garden and the panes its lanterns');
assert.ok(luma(ground.color) < gardenNight * 0.5 && ground.color.b > ground.color.g && ground.color.g > ground.color.r, `By night the land is less than half as bright as the tint of the garden, and blue, got ${hex(ground.color)}`);
{
  const view = createWorldView(818), eye = new THREE.PerspectiveCamera(51, 16/9, .05, 70);
  const interest = new THREE.Vector3(8, 1, -24);
  view.sync(mainland.world.chunks, 8, 24, 9);
  const before = view.stats();
  eye.position.set(8, 2, -28);
  view.track(eye, interest, 1/60);
  assert.ok(eye.position.z > -25 && eye.position.z < -24);
  eye.position.set(8, 2, -19);
  view.track(eye, interest, 1/60);
  assert.ok(eye.position.z < -19 && eye.position.z > -24);
  eye.lookAt(interest);
  eye.updateMatrixWorld();
  assert.equal(view.cull(eye, false), true);
  const full = view.stats().instances;
  assert.equal(view.cull(eye, false), false);
  assert.equal(view.cull(eye, true), true);
  assert.ok(view.stats().instances < full && full < before.instances);
  eye.position.x += .5;
  eye.updateMatrixWorld();
  assert.equal(view.cull(eye, true), true);
  assert.equal(view.attached.size, 9);
  view.dispose();
}
{
  const world = new World(215, RADIUS), view = createWorldView(215);
  world.update(0, 0);
  view.sync(world.chunks, 8, 8, 9);
  const [pond] = world.chunks.get('0,0').water;
  const ground = view.group.children.find(node => node instanceof THREE.InstancedMesh);
  const matrix = new THREE.Matrix4(), point = new THREE.Vector3();
  const vertices = ground.geometry.getAttribute('position');
  let wet = 0;
  for (let i = 0; i < ground.count; i++) {
    ground.getMatrixAt(i, matrix);
    for (let j = 0; j < vertices.count; j++) {
      point.fromBufferAttribute(vertices, j).applyMatrix4(matrix);
      if (inWater(pond, point.x, point.z)) {
        wet++;
        assert.ok(point.y < .012, 'Meadow stays below the pond surface');
      }
    }
  }
  assert.ok(wet > 0);
  const eye = new THREE.PerspectiveCamera();
  assert.equal(view.cull(eye, true), true);
  assert.equal(view.cull(eye, true), false);
  world.update(1, 0);
  view.sync(world.chunks, 16, 8, 9);
  assert.equal(view.cull(eye, true), true, 'Refresh caster batches even if only the chunk window changed');
  view.dispose();
}
const nightFog = mainland.view.fog.near;
state.light = true;
mainland.frame();
assert.deepEqual([glow.visible, hex(ground.color), hex(mainland.view.fog.color), hex(panes.material.color)], [false, PALETTE.light.tint, PALETTE.light.sky[1], PALETTE.light.bulb], 'By day there is no glow and the land has the colours of the day garden');
assert.ok(mainland.view.fog.near > nightFog, 'The night fog begins nearer than the fog of the day');
state.light = false;
mainland.frame();
assert.ok(glow.visible && luma(ground.color) < gardenNight * 0.5, 'and night comes back with the theme');
for (const target of state.targets) {
  const box = new THREE.Box3().setFromObject(target.object), rect = { x0: box.min.x, z0: box.min.z, x1: box.max.x, z1: box.max.z };
  assert.ok(!box.isEmpty() && rectDistance(target.at.x, target.at.z, rect) < REACH - 0.3, `${target.label}: the prompt shows at its spot whichever way the character faces`);
  const around = new World(options.seed, RADIUS);
  around.update(...chunkOf(target.at.x, -target.at.z));
  assert.equal(around.blocked(target.at.x, -target.at.z, RADIUS), false, `${target.label}: its spot is open ground`);
}

// The return sign: a round trip, with the targets of the mainland gone
assert.equal(use('Signpost · Studio Garden'), 'Back in the Studio garden.');
assert.deepEqual([mainland.active, nav.away, nav.x, nav.z], [false, false, ...SIGN_SPOT], 'The return sign crosses back to the island, next to its sign');
assert.deepEqual([labels(), studioVisible(), scene.fog, mainland.view.group.parent], [[], everything, null, null], 'Back on the island the mainland targets, its fog and its view are gone and the studio is as it was');
for (let trip = 0; trip < 3; trip++) {
  assert.equal(mainland.cross(), true);
  assert.deepEqual(labels(), MAINLAND, 'No target is there twice after another crossing');
  mainland.leave();
  assert.deepEqual([labels(), studioVisible()], [[], everything]);
}
assert.equal(off.visible, false, 'What was hidden before the crossing stays hidden after it');

// Walking: the window follows, the view attaches one chunk per frame, and a Go-to reaches a landmark past the loaded ground
assert.equal(mainland.cross(), true);
const frame = () => {
  const drawn = new Set(mainland.view.attached), more = mainland.frame();
  assert.ok([...mainland.view.attached].filter((chunk) => !drawn.has(chunk)).length <= 1, 'A frame attaches at most one chunk');
  assert.ok(mainland.world.chunks.size <= 9 && [...mainland.view.attached].every((chunk) => mainland.world.chunks.has(chunk)), 'Never more than nine chunks, and an evicted chunk is released at once');
  return more;
};
const budget = { draws: 0, instances: 0, triangles: 0 };
const measure = () => { const now = mainland.view.stats(); for (const name in budget) budget[name] = Math.max(budget[name], now[name]); };
const goTo = (label) => {
  const target = state.targets.find((entry) => entry.label === label), box = new THREE.Box3().setFromObject(target.object);
  assert.ok(nav.routeToTarget({ x0: box.min.x, z0: box.min.z, x1: box.max.x, z1: box.max.z }, target.at), `There is a way to ${label}`);
  stroll(() => { frame(); measure(); });
  assert.ok(!nav.routing && Math.hypot(nav.x - target.at.x, nav.z - target.at.z) < 0.05, `The walk to ${label} ends on its spot, got ${nav.x.toFixed(2)},${nav.z.toFixed(2)}`);
  while (frame());
  assert.equal(mainland.view.attached.size, 9, 'Standing still, the whole window is drawn');
};
assert.equal(frame(), false, 'Nothing waits to be drawn right after the crossing');
goTo('Gallery');
assert.equal(use('Gallery'), 'Artwork 1 of 3');
assert.equal(use('Gallery'), 'Artwork 2 of 3', 'Using the gallery again shows the next artwork');
const gallery = state.targets.find((target) => target.label === 'Gallery');
assert.deepEqual(gallery.card(), { image: 'two.webp', alt: 'Artwork 2 of 3 by ZhugeZ' }, 'The card of the gallery carries the artwork');
use('Gallery');
assert.equal(use('Gallery'), 'Artwork 1 of 3', 'After the last artwork comes the first');
assert.ok(Math.hypot(nav.x - landmark('lighthouse').interact.x, nav.z + landmark('lighthouse').interact.z) > 2 * CHUNK, 'The lighthouse is past the loaded ground');
goTo('Lighthouse');
assert.match(use('Lighthouse'), /hello@example\.com/, 'The lighthouse shows the contact address');
assert.deepEqual(state.targets.find((target) => target.label === 'Lighthouse').card(), { link: ['Write an email', 'mailto:hello@example.com'] }, 'Its card offers the mail link and opens nothing by itself');
goTo('Workshop');
assert.match(use('Workshop'), /ShadowForge/);
assert.deepEqual(state.targets.find((target) => target.label === 'Workshop').card(), { link: ['Open ShadowForge', 'https://shadowforge.vercel.app'] }, 'The workshop offers the ShadowForge link');

// A click on open ground walks there; a click on a wall or far outside does not
const down = { x: 0, y: -1, z: 0 }, door = landmark('workshop').entrance;
assert.deepEqual(nav.pick({ x: door.x, y: 5, z: -door.z }, down), scenePoint(door), 'A click on the trail lands on the mainland ground');
assert.equal(nav.pick({ x: 24, y: 5, z: -27 }, down), null, 'A click on the workshop is no ground');
assert.equal(nav.pick({ x: 900, y: 5, z: 900 }, down), null, 'A click past the loaded ground is no ground');
assert.ok(nav.routeToPoint(...scenePoint(door)) && nav.routing, 'A click on the trail starts a walk');
nav.cancel();
assert.equal(nav.routing, false, 'A cancelled walk ends');

// A long walk off the trail, there and back: the budget of the view
assert.ok(nav.routeToPoint(...scenePoint({ x: 30.5, z: 33.5 })));
stroll(() => { frame(); measure(); });
for (const [dx, dz] of [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, -1]]) {
  for (let i = 0; i < 600; i++) { nav.move(dx * 0.08, dz * 0.08); frame(); measure(); }
}
while (frame());
measure();
assert.ok(budget.draws <= 10, `The mainland draws in at most 10 calls, got ${budget.draws}`);
assert.ok(budget.instances <= 9 * (16 + MAX_PROPS * 8 + 2) + 200, `Instances stay within the pools, got ${budget.instances}`);
assert.ok(budget.triangles <= 60000, `The mainland stays under 60,000 triangles, got ${budget.triangles}`);

// A bench on the mainland: solid behind its rest spot, then rest, save, exit from there, resume there
goTo('Gallery bench');
const seat = benchSolid(landmark('gallery').bench), behind = [nav.x, -(seat.z0 + seat.z1) / 2];
assert.ok(Math.abs(new THREE.Box3().setFromObject(state.targets.find((target) => target.label === 'Gallery bench').object).getCenter(new THREE.Vector3()).z - behind[1]) < 1e-9, 'The collider of the bench is where the bench is drawn');
assert.equal(nav.warp(...behind), false, 'Nobody stands in the seat');
nav.move(0, behind[1] - nav.z);
assert.ok(Math.abs(nav.z - (-seat.z0 + RADIUS)) < 0.02 && nav.x === behind[0], `A walk into the bench stops at its front edge, got ${nav.z}`);
assert.equal(nav.warp(...scenePoint(landmark('gallery').bench)), true, 'and the rest spot in front of it is free');
assert.equal(use('Gallery bench'), 'Rested gallery');
assert.equal(decode(disk.text).save.bench, 'gallery', 'A rest at a landmark bench is saved');
const rpg = lazyFeature();
let entered = 0;
// The same order as rpgFeature: resume on entering, leave for the room spawn when play mode ends.
const feature = () => ({
  enter() {
    entered++;
    const { bench } = store.progress.save;
    if (store.resume && bench !== 'garden' && nav.warp(...SIGN_SPOT)) mainland.cross(bench);
  },
  exit: () => mainland.leave(ctx.home()),
  frame: () => mainland.frame(),
  dispose: () => mainland.dispose(),
});
assert.equal(rpg.frame({}), false, 'Before the RPG has loaded a frame asks for nothing');
rpg.exit();
assert.equal(mainland.active, true, 'An exit before the RPG has loaded touches nothing');
rpg.enter(() => Promise.resolve(feature));
await new Promise((resolve) => setImmediate(resolve));
assert.equal(entered, 1);
nav.routeToPoint(...scenePoint(landmark('gallery').entrance));
state.exploring = false;
rpg.exit();
assert.deepEqual([mainland.active, nav.away, nav.x, nav.z, nav.routing, nav.height()], [false, false, ...home, false, FLOOR], 'Leaving play mode on the mainland puts the character back on the room spawn, with no walk left over');
assert.deepEqual([labels(), studioVisible(), scene.fog, mainland.view.group.parent], [[], everything, null, null], 'and the studio, its island and its lamps are back before the embedded view resumes');
assert.ok(nav.routeToTarget(post) && nav.routing, 'The island routes again');
nav.cancel();
assert.equal(nav.warp(...home), true);

store = openProgress(() => disk);
assert.deepEqual([store.resume, store.progress.save.bench], [true, 'gallery'], 'The next visit knows the bench');
state.exploring = true;
rpg.enter(() => Promise.reject(new Error('The RPG is loaded already')));
await new Promise((resolve) => setImmediate(resolve));
assert.deepEqual([entered, mainland.active, nav.away, nav.x, nav.z], [2, true, true, ...scenePoint(landmark('gallery').bench)], 'It resumes on the mainland at that bench');
assert.deepEqual(labels(), MAINLAND);
assert.equal(rpg.frame({}), false, 'The window of the bench is drawn at the crossing');
rpg.dispose();
assert.deepEqual([mainland.active, nav.away, labels(), studioVisible()], [false, false, [], everything], 'Disposal on the mainland leaves the island as it was');
for (const [bench, spot] of [['garden', BENCH_REST], ...LANDMARKS.map((entry) => [entry.id, null])]) {
  const saved = decode(JSON.stringify({ v: 1, bench }));
  assert.deepEqual([saved.resume, saved.save.bench], [true, bench], `${bench} is a bench to resume at`);
  if (spot) assert.equal(nav.warp(...spot), true);
}
assert.equal(decode('{"v":1,"bench":"moon"}').resume, false, 'An unknown bench is still no place to resume at');

// Load boundary: the mainland is reached through the lazy RPG only
const dir = new URL('../src/components/', import.meta.url);
const files = readdirSync(dir, { recursive: true }).filter((file) => /\.(ts|svelte)$/.test(file)).map((file) => file.replaceAll('\\', '/'));
const imports = (file) => [...readFileSync(new URL(file, dir), 'utf8').matchAll(/(?:from|import)\s*\(?\s*'([^']+)'/g)].map((match) => match[1]);
const lazy = ['feature-rpg.ts', ...files.filter((file) => file.startsWith('rpg/'))];
for (const file of files.filter((name) => !lazy.includes(name))) {
  const reached = imports(file).filter((path) => /(^|\/)rpg\/|feature-rpg|world-view|mainland/.test(path));
  assert.deepEqual(reached, file === 'room.ts' ? ['./feature-rpg'] : file === 'GameMenu.svelte' ? ['./rpg/entry-menu'] : [], `${file} keeps the RPG import boundary`);
}
const title = readFileSync(new URL('GameMenu.svelte', dir), 'utf8');
assert.ok(title.indexOf("import('./rpg/entry-menu')") > title.indexOf('function open()'), 'The title reads local progress only when opened');
const room = readFileSync(new URL('room.ts', dir), 'utf8');
assert.equal(room.split("import('./feature-rpg')").length, 2, 'room.ts reaches the RPG by one dynamic import');
assert.ok(imports('feature-rpg.ts').includes('./rpg/mainland.ts'), 'The mainland loads with the RPG, so the embedded preview never fetches it');
assert.ok(!/mainland|world-view/.test(readFileSync(new URL('room-features.ts', dir), 'utf8')), 'The startup feature list has no mainland');
const body = (name) => room.slice(room.indexOf(name), room.indexOf('\n  }\n', room.indexOf(name)));
assert.ok(body('function pickAt(').includes('here(target)') && body('function updateExplore(').includes('!here(target)'), 'A click and the prompt consult the targets of the zone the character is in');
assert.ok(body('function exitExplore()').indexOf('rpg.exit()') < body('function exitExplore()').indexOf('updateExplore(0, false)'), 'The exit returns the character to the island before the last locomotion update');
assert.ok(room.includes('if (rpg.frame(info)) busy = true;'), 'The frame loop of the studio drives the RPG: there is no second one');

console.log(`PASS check-rpg-mainland: island sign, crossing only onto loaded ground, return sign round trip, zone targets added once and removed, routes answered over frames, night and day theme, landmark walks and cards, solid benches, bench save and resume, exit and disposal restore the island, lazy load boundary · mainland budget: ${budget.draws} draw calls, ${budget.instances} instances, ${budget.triangles} triangles at most`);
