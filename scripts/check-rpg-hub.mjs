import { COURT, PARTITIONS, FURNITURE, DESTINATIONS, UPSTAIRS, UPPER, STAIR } from '../src/components/house-layout.ts';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { rectDistance, step } from '../src/components/collide.ts';
import { BENCH, BENCH_REST, GROUND, WORLD, gardenLayout, gardenSolids, offLand } from '../src/components/feature-garden.ts';
import { lazyFeature } from '../src/components/room-feature.ts';
import { FLOOR, WALL_RECTS } from '../src/components/room-layout.ts';
import { RADIUS, REACH, createNavigation } from '../src/components/room-navigation.ts';
import { SAVE_KEY, decode, defaultSave, encode, maxHp, openProgress, reduce } from '../src/components/rpg/progress.ts';

const DEFAULTS = { v: 1, worldGen: 1, seed: 808, bench: 'garden', xp: 0, quests: {}, records: [], peaceful: false };
const memory = (text = null) => {
  const store = { text, reads: 0, writes: 0, getItem: (key) => { store.reads++; return key === SAVE_KEY ? store.text : null; }, setItem: (key, value) => { store.writes++; if (key === SAVE_KEY) store.text = value; } };
  return store;
};

// Codec
assert.equal(SAVE_KEY, 'zhugez.rpg.save');
assert.deepEqual(defaultSave(), DEFAULTS, 'The default save has the agreed shape');
assert.deepEqual(decode(null), { save: DEFAULTS, status: 'new', resume: false }, 'No save is a new game, with no bench to come back to');
const played = { ...DEFAULTS, seed: 4294967295, xp: 40, peaceful: true };
assert.deepEqual(decode(encode(played)), { save: played, status: 'saved', resume: true }, 'A save survives the round trip');
for (const text of ['', '{', 'null', '7', '"garden"', '[]', '{}', '{"v":"1"}', '{"v":0}', '{"v":1.5}']) {
  assert.deepEqual(decode(text), { save: DEFAULTS, status: 'corrupt', resume: false }, `${JSON.stringify(text)} is corrupt and falls back to the defaults`);
}
for (const [field, values] of Object.entries({ xp: [-1, 1.5, 1e99, '40', null], seed: [-1, 2 ** 32, 0.5, 'x'], peaceful: [1, 'true', null], worldGen: [2, 'x'] })) {
  for (const value of values) assert.deepEqual(decode(JSON.stringify({ ...played, [field]: value })).save[field], DEFAULTS[field], `${field}=${JSON.stringify(value)} falls back to its default`);
}
assert.deepEqual(decode(JSON.stringify(played).replace('"xp":40', '"xp":1e400')).save.xp, 0, 'A non-finite XP falls back to zero');
const stranger = decode(JSON.stringify({ ...played, bench: 'moon', quests: { nope: { status: 'claimed' } }, records: Array(10000).fill('nope') }));
assert.deepEqual([stranger.status, stranger.resume, stranger.save], ['saved', false, played], 'Unknown bench, quest and record IDs are dropped, and an unknown bench is no place to come back to');
assert.deepEqual(decode(JSON.stringify({ ...played, quests: [1], records: 'paper-side' })).save, played, 'Quests and records of the wrong type are dropped');
assert.deepEqual(decode('{"v":2,"bench":"garden","xp":900,"later":true}'), { save: DEFAULTS, status: 'future', resume: false }, 'A newer save is not read as a version 1 save');

// Reducer
const fresh = { save: defaultSave(), hp: 1 };
const rested = reduce(fresh, { type: 'rest', bench: 'garden' });
assert.deepEqual(rested, { save: DEFAULTS, hp: maxHp(0) }, 'A rest fills HP and sets the bench');
assert.deepEqual(fresh, { save: DEFAULTS, hp: 1 }, 'The reducer leaves its input alone');
assert.equal(reduce(fresh, { type: 'rest', bench: 'moon' }), fresh, 'A rest at an unknown bench changes nothing');
assert.equal(reduce(fresh, { type: 'dance' }), fresh, 'An unknown action changes nothing');

// Storage: bench round trip, corrupt, newer version, denied
let disk = memory();
let store = openProgress(() => disk);
assert.deepEqual([store.resume, store.persistent, store.progress.hp, disk.writes], [false, true, maxHp(0), 0], 'A first visit has no bench to resume at and writes nothing by itself');
store.dispatch({ type: 'rest', bench: 'garden' });
assert.deepEqual(JSON.parse(disk.text), DEFAULTS, 'A rest writes the save');
assert.equal(store.resume, true, 'The bench of this session is the place to come back to');
let kept = store.progress;
assert.ok(store.dispatch({ type: 'rest', bench: 'garden' }) === kept && store.progress === kept && disk.writes === 1, 'A second rest at the same bench with full HP changes nothing and writes nothing');
store.dispatch({ type: 'rest', bench: 'arrival' });
assert.deepEqual([JSON.parse(disk.text).bench, disk.writes], ['arrival', 2], 'A rest at another bench is written');
store.dispatch({ type: 'rest', bench: 'garden' });
store = openProgress(() => disk);
assert.deepEqual([store.resume, store.persistent, store.progress.save.bench, store.progress.hp], [true, true, 'garden', maxHp(0)], 'The next visit resumes at the saved bench with full HP');
kept = store.progress;
store.dispatch({ type: 'rest', bench: 'garden' });
assert.deepEqual([disk.writes, store.progress.save], [4, kept.save], 'The first rest of a visit is its checkpoint: it is written, also at the bench of the save');
kept = store.progress;
assert.ok(store.dispatch({ type: 'rest', bench: 'garden' }) === kept && disk.writes === 4, 'and the rest after it writes nothing');

disk = memory('{"v":1,"bench":');
store = openProgress(() => disk);
assert.deepEqual([store.resume, store.persistent, store.progress.save], [false, true, DEFAULTS], 'A corrupt save starts from the defaults');
store.dispatch({ type: 'rest', bench: 'garden' });
assert.deepEqual(JSON.parse(disk.text), DEFAULTS, 'A rest replaces a corrupt save');

const newer = '{"v":2,"bench":"lighthouse","xp":900}';
disk = memory(newer);
store = openProgress(() => disk);
assert.deepEqual([store.resume, store.persistent, store.progress.save], [false, false, DEFAULTS], 'A newer save plays in the session from the defaults');
store.dispatch({ type: 'rest', bench: 'garden' });
assert.deepEqual([disk.text, disk.writes, store.resume], [newer, 0, true], 'A rest in the session never overwrites a newer save');

disk = memory(encode(played));
store = openProgress(() => disk);
disk.text = newer;
store.dispatch({ type: 'rest', bench: 'garden' });
assert.deepEqual([disk.text, disk.writes, store.persistent], [newer, 0, false], 'A newer save written by another tab after this one opened is left alone');
assert.equal(openProgress(() => memory(JSON.stringify({ ...played, bench: 'moon' }))).status, 'saved', 'A save with an unknown bench still reads as saved, so the visit starts in the room');

const denied = () => { throw new DOMException('denied', 'SecurityError'); };
for (const [name, storage] of Object.entries({
  'a storage that throws on access': denied,
  'a storage that throws on read': () => ({ getItem: denied, setItem: denied }),
})) {
  store = openProgress(storage);
  assert.deepEqual([store.resume, store.persistent, store.progress.save], [false, false, DEFAULTS], `${name} plays in the session`);
  assert.equal(store.dispatch({ type: 'rest', bench: 'garden' }).hp, maxHp(0), `${name} still rests`);
  assert.deepEqual([store.resume, store.persistent], [true, false], `${name} keeps the bench for the session`);
}
disk = memory(encode(played));
let full = 0;
store = openProgress(() => ({ getItem: disk.getItem, setItem: () => { full++; throw new DOMException('full', 'QuotaExceededError'); } }));
assert.deepEqual([store.resume, store.persistent], [true, true], 'A readable save loads while writes are not yet known to fail');
store.dispatch({ type: 'rest', bench: 'garden' });
store.dispatch({ type: 'rest', bench: 'garden' });
assert.deepEqual([store.persistent, full, disk.text], [false, 1, encode(played)], 'A failed write turns the notice on and is not tried again');

// Lazy load: nothing in the preview, nothing attached by a load that ends too late
const tick = () => new Promise((resolve) => setImmediate(resolve));
function harness() {
  const log = { loads: 0, made: 0, entered: 0, disposed: 0, reads: 0 }, pending = [];
  const make = () => {
    log.made++;
    openProgress(() => ({ getItem: () => { log.reads++; return null; }, setItem() {} }));
    return { enter: () => { log.entered++; }, dispose: () => { log.disposed++; } };
  };
  const load = () => { log.loads++; return new Promise((resolve, reject) => pending.push({ resolve: () => resolve(make), reject })); };
  return { log, pending, load, rpg: lazyFeature() };
}
let h = harness();
h.rpg.exit();
h.rpg.dispose();
await tick();
assert.deepEqual(h.log, { loads: 0, made: 0, entered: 0, disposed: 0, reads: 0 }, 'The embedded preview never asks for the RPG and reads no save');

h = harness();
h.rpg.enter(h.load);
h.rpg.exit();
h.pending[0].resolve();
await tick();
assert.deepEqual(h.log, { loads: 1, made: 0, entered: 0, disposed: 0, reads: 0 }, 'A load that ends after the exit attaches nothing and reads no save');
h.rpg.enter(h.load);
h.rpg.exit();
h.rpg.enter(h.load);
h.pending[1].resolve();
await tick();
assert.equal(h.log.made, 0, 'The load of a visit that ended attaches nothing in the next visit');
h.pending[2].resolve();
await tick();
assert.deepEqual(h.log, { loads: 3, made: 1, entered: 1, disposed: 0, reads: 1 }, 'The load of the current visit attaches once and enters');
h.rpg.exit();
h.rpg.enter(h.load);
await tick();
assert.deepEqual(h.log, { loads: 3, made: 1, entered: 2, disposed: 0, reads: 1 }, 'A later visit enters the loaded RPG without a new load or a new save read');
h.rpg.dispose();
assert.equal(h.log.disposed, 1, 'Disposal releases the loaded RPG');

h = harness();
h.rpg.enter(h.load);
h.rpg.dispose();
h.pending[0].resolve();
await tick();
assert.deepEqual(h.log, { loads: 1, made: 0, entered: 0, disposed: 0, reads: 0 }, 'A load that ends after the disposal attaches nothing');

h = harness();
const errors = [], consoleError = console.error;
console.error = (...args) => errors.push(args);
h.rpg.enter(h.load);
h.pending[0].reject(new Error('offline'));
await tick();
h.rpg.exit();
h.rpg.enter(() => Promise.resolve(() => { throw new Error('broken'); }));
await tick();
console.error = consoleError;
assert.deepEqual([errors.length, h.log.made, h.log.entered], [2, 0, 0], 'A failed import and a failed start are reported and leave the studio walk alone');
h.rpg.exit();
h.rpg.enter(h.load);
h.pending[1].resolve();
await tick();
assert.equal(h.log.entered, 1, 'The next visit tries the import again');

// Wiring: one dynamic import, inside enterExplore
const dir = new URL('../src/components/', import.meta.url);
const room = readFileSync(new URL('room.ts', dir), 'utf8');
const mentions = readdirSync(dir, { recursive: true }).filter((file) => /\.(ts|svelte)$/.test(file) && file !== 'feature-rpg.ts')
  .flatMap((file) => readFileSync(new URL(file, dir), 'utf8').split('\n').filter((line) => /feature-rpg|rpg\/progress/.test(line) && !/^\s*(\/\/|\/?\*)/.test(line)).map((line) => `${file}: ${line.trim()}`));
assert.equal(mentions.length, 1, 'Only room.ts refers to the RPG, once:\n' + mentions.join('\n'));
assert.match(mentions[0], /^room\.ts: rpg\.enter\(\(\) => import\('\.\/feature-rpg'\)/, 'room.ts loads the RPG with a dynamic import');
const enterBody = room.slice(room.indexOf('function enterExplore()'), room.indexOf('function exitExplore()'));
assert.ok(enterBody.includes("import('./feature-rpg')") && room.split('rpg.enter(').length === 2, 'The import sits in enterExplore and nowhere else');
const body = (name) => room.slice(room.indexOf(name), room.indexOf('\n  }\n', room.indexOf(name)));
assert.ok(body('function exitExplore()').includes('rpg.exit()'), 'Leaving play mode invalidates a pending RPG load');
assert.ok(room.includes('rpg.dispose()'), 'Disposing the studio releases the RPG');
assert.ok(body('function exitExplore()').indexOf('nav.cancel()') < body('function exitExplore()').indexOf('updateExplore(0, false)'), 'The exit cancels the route before the last locomotion update, so nothing arrives after the exit began');
assert.ok(!/localStorage/.test(room) && !/rpg/i.test(readFileSync(new URL('room-features.ts', dir), 'utf8')), 'The studio reads no save itself and the startup feature list has no RPG');

// Navigation: the same surface as the collision checks, one position, the bench as a spawn
const nav = createNavigation();
assert.deepEqual([nav.ready, nav.warp(1.4, -0.6), nav.routeToPoint(1, 1)], [false, true, false], 'Before the surface is built there is no route');
assert.equal(createNavigation().build([{ x0: -9, x1: 9, z0: -9, z1: 9 }]), false, 'A room without free floor has no spawn');
assert.equal(nav.build([]), true);
const rects = [...WALL_RECTS, ...COURT, ...PARTITIONS, ...Object.values(FURNITURE), ...gardenSolids()];
const blocked = (x, z) => rects.some((b) => rectDistance(x, z, b) < RADIUS) || offLand(x, z, RADIUS);
assert.ok(nav.ready && !blocked(nav.x, nav.z) && nav.height() === FLOOR, 'The character spawns on open floor in the room');
const home = [nav.x, nav.z];
for (const [dx, dz] of [[0, 20], [-30, 4], [3, -40], [0.4, 0.3], [-25, 25]]) {
  const from = [nav.x, nav.z], expected = step(...from, dx, dz, RADIUS, rects, WORLD, offLand);
  assert.equal(nav.move(dx, dz), Math.hypot(expected[0] - from[0], expected[1] - from[1]) > 1e-4);
  assert.deepEqual([nav.x, nav.z], expected, `A move by ${dx},${dz} is the collision step`);
}
assert.ok(nav.warp(-2.3, 3.34) && nav.height() === FLOOR, 'The veranda extends past the old studio slab');
assert.ok(nav.warp(1.4, 4) && nav.height() === GROUND, 'Past the veranda the ground is the lawn');

const bench = { x0: BENCH.x - BENCH.w / 2, x1: BENCH.x + BENCH.w / 2, z0: BENCH.z - BENCH.d / 2, z1: BENCH.z + BENCH.d / 2 };
assert.ok(rects.some((b) => JSON.stringify(b) === JSON.stringify(bench)), 'The bench is a collision rect');
assert.ok(!offLand(bench.x0, bench.z0, 0.3) && !offLand(bench.x1, bench.z1, 0.3) && bench.z0 > 2.62 + 2 * RADIUS, 'The bench stands on the lawn, clear of the open front');
assert.ok(gardenLayout().stone.every((stone) => rectDistance(stone.x, stone.z, bench) > 1), 'The bench stands off the stepping-stone path');
const before = [nav.x, nav.z];
assert.equal(nav.warp(BENCH.x, BENCH.z), false, 'A spawn inside the bench is refused');
assert.equal(nav.warp(0, 99), false, 'A spawn off the island is refused');
assert.deepEqual([nav.x, nav.z], before, 'A refused spawn leaves the character where it is');
assert.equal(nav.warp(...BENCH_REST), true, 'The rest spot in front of the bench is a valid spawn');
assert.deepEqual([nav.x, nav.z, nav.height()], [...BENCH_REST, GROUND], 'The character stands at the bench, on the lawn');

const walk = () => { for (let i = 0; nav.routing && i < 4000; i++) { const leg = nav.leg(0.05); if (leg) nav.move(leg[0] * leg[2], leg[1] * leg[2]); } };
assert.ok(nav.routeToPoint(...home) && nav.routing, 'A route leads from the bench back into the room');
walk();
assert.ok(!nav.routing && Math.hypot(nav.x - home[0], nav.z - home[1]) < 0.12 && nav.height() === FLOOR, 'The walk from the bench ends at home, on the floor');
assert.ok(nav.routeToTarget(bench) && nav.routing, 'A route leads from the room to the bench');
nav.cancel();
assert.equal(nav.routing, false, 'A cancelled route ends');
nav.routeToTarget(bench);
walk();
assert.ok(!nav.routing && rectDistance(nav.x, nav.z, bench) < REACH && !blocked(nav.x, nav.z), 'The walk to the bench ends within reach of it');
assert.ok(nav.routeToTarget(bench) && !nav.routing, 'At the bench there is nothing left to walk');
assert.equal(nav.routeToPoint(-3.15, 4.15), false, 'There is no route into the pond');

for (const [name, point] of Object.entries(DESTINATIONS)) {
  assert.ok(nav.routeToPoint(...point), name + ' is reachable');
  walk();
  assert.ok(!nav.routing && Math.hypot(nav.x - point[0], nav.z - point[1]) < .1, 'Walk through the door to ' + name);
  assert.equal(nav.height(), ['Garden', 'Koi pond'].includes(name) ? GROUND : FLOOR);
  assert.equal(nav.pick({ x: point[0], y: 5, z: point[1] }, { x: 0, y: -1, z: .1 })?.[1], point[1] + (5 - nav.height()) * .1);
}
assert.ok(!nav.warp(-5.4, -1) && !nav.warp(5.64, .74), 'The bed and dining table are solid');
assert.ok(!nav.canApproach(FURNITURE.tub, -8.5, -2.85) && !nav.canApproach(FURNITURE.nightstand, -7.48, -2), 'Walls block prompts from outside and the next room');
for (const item of ['nightstand', 'tub', 'counter', 'table']) {
  const rect = FURNITURE[item];
  assert.ok(nav.routeToTarget(rect));
  walk();
  assert.ok(nav.canApproach(rect) && rectDistance(nav.x, nav.z, rect) < REACH, 'Reach ' + item + ' from the same room');
}

const lp = { x0: 3.24, x1: 3.25, z0: 0.55, z1: 0.85 };
assert.ok(nav.warp(3.66, 0.7) && rectDistance(nav.x, nav.z, lp) < REACH && !nav.canApproach(lp), 'The right wall blocks the LP prompt on the lawn');
assert.ok(nav.routeToTarget(lp) && nav.routing, 'Picking the LP from outside requires a walk');
walk();
assert.ok(!nav.routing && nav.height() === FLOOR && nav.canApproach(lp) && rectDistance(nav.x, nav.z, lp) < REACH, 'The walk ends inside at the record ledge');

const down = { x: 0, y: -1, z: 0 };
for (const [name, point] of Object.entries(UPSTAIRS)) {
  assert.ok(nav.routeToPoint(...point, true), 'Route to ' + name);
  let climbed = false;
  for (let i = 0; nav.routing && i < 4000; i++) {
    const before = nav.height(), leg = nav.leg(.075);
    if (leg) nav.move(leg[0] * leg[2], leg[1] * leg[2]);
    if (nav.height() > FLOOR && nav.z > STAIR.z0) {
      assert.ok(nav.x > STAIR.x0 && nav.x < STAIR.x1 && Math.abs(nav.height() - before) < .08);
      climbed = true;
    }
  }
  assert.ok(climbed && !nav.routing && nav.upstairs && nav.height() === UPPER && Math.hypot(nav.x - point[0], nav.z - point[1]) < .1, 'Climb continuously to ' + name);
  assert.ok(!nav.canApproach(lp), 'No downstairs prompts on the roof');
  assert.deepEqual(nav.pick({ x: point[0], y: 9, z: point[1] }, down), point);
  assert.ok(nav.routeToTarget(lp), 'Return to the studio by the stairs');
  walk();
  assert.ok(!nav.upstairs && !nav.routing && nav.height() === FLOOR && rectDistance(nav.x, nav.z, lp) < REACH);
}
assert.ok(nav.warp(5.44, 8.7));
for (let i = 0; i < 75; i++) nav.move(0, -.08);
assert.equal(nav.height(), UPPER, 'Manual movement climbs the stair');
for (let i = 0; i < 75; i++) nav.move(0, .08);
assert.equal(nav.height(), GROUND, 'Manual movement descends the stair');
assert.deepEqual(nav.pick({ x: 1, y: 5, z: 0 }, down), [1, 0], 'A click on the slab lands on the floor');
assert.deepEqual(nav.pick({ x: 1, y: 5, z: 4 }, down), [1, 4], 'A click past the slab lands on the lawn');
const slant = nav.pick({ x: 1, y: 5, z: 0 }, { x: 0, y: -1, z: 0.6 });
assert.ok(Math.abs(slant[1] - 0.6 * (5 - GROUND)) < 1e-9, 'A slanted click past the slab is measured on the lawn, which lies lower');
assert.equal(nav.pick({ x: -3.15, y: 5, z: 4.15 }, down), null, 'A click on the pond is no ground');
assert.equal(nav.pick({ x: 40, y: 5, z: 0 }, down), null, 'A click past the rim is no ground');
assert.equal(nav.pick({ x: 0, y: 5, z: 0 }, { x: 0, y: 1, z: 0 }), null, 'A ray that points away meets no ground');
// Deterministic draws: the first lands on the corner of the world, off the island; the second on the cell of the room spawn.
const cols = Math.floor((WORLD.x1 - WORLD.x0) / 0.08), rows = Math.floor((WORLD.z1 - WORLD.z0) / 0.08);
const homeCell = Math.floor((nav.home[1] - WORLD.z0) / 0.08) * cols + Math.floor((nav.home[0] - WORLD.x0) / 0.08);
const draws = [0, (homeCell + 0.5) / (cols * rows)];
const spot = nav.roomSpot(() => draws.shift() ?? 0);
assert.ok(spot && !blocked(...spot) && nav.warp(...spot) && nav.height() === FLOOR, 'The idle walk picks free floor in the room');
assert.equal(nav.roomSpot(() => 0), null, 'Sixty misses give up instead of walking somewhere blocked');
assert.deepEqual(nav.home, (() => { const n = createNavigation(); n.build([]); return n.home; })(), 'The room spawn is kept as home');

console.log('PASS check-rpg-hub: save codec, corrupt, newer and denied storage, bench round trip, lazy load guards, navigation surface, bench spawn and routes');
