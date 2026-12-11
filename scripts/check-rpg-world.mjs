import assert from 'node:assert/strict';
import { rectDistance } from '../src/components/collide.ts';
import {
  CELL, CELLS, CHANNEL, CHUNK, LANDMARKS, MAX_PROPS, TRAIL, TRAIL_WIDTH, WORLD_GEN, World,
  biomeAt, chunkDescriptor, chunkKey, chunkOf, hash, inWater, occupancy, residentWindow, streamUpdate
} from '../src/components/rpg/world.ts';

// The footprint radius of the character in room.ts.
const RADIUS = 0.17;
const SEEDS = Array.from({ length: 100 }, (_, i) => Math.imul(i + 1, 0x9e3779b1) >>> 0);
let state = 12345;
const random = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
const pick = (n) => Math.floor(random() * n);

// Hash and chunk coordinates.
assert.deepEqual(chunkOf(0, 0), [0, 0]);
assert.deepEqual(chunkOf(15.99, 16), [0, 1]);
assert.deepEqual(chunkOf(-0.01, -16), [-1, -1], 'negative coordinates floor, they do not truncate');
assert.deepEqual(chunkOf(-16.01, -32.01), [-2, -3]);
const h = hash(WORLD_GEN, 808, -3, 7, CHANNEL.decor);
assert.ok(Number.isInteger(h) && h >= 0 && h <= 0xffffffff, 'hash is a uint32');
assert.equal(hash(WORLD_GEN, 808, -3, 7, CHANNEL.decor), h, 'hash is stable');
assert.equal(new Set([h, hash(WORLD_GEN, 808, -3, 7, CHANNEL.enemy), hash(WORLD_GEN, 808, -3, 7, CHANNEL.water), hash(WORLD_GEN, 808, 3, 7, CHANNEL.decor),
  hash(WORLD_GEN, 808, 7, -3, CHANNEL.decor), hash(WORLD_GEN, 809, -3, 7, CHANNEL.decor), hash(WORLD_GEN + 1, 808, -3, 7, CHANNEL.decor)]).size, 7, 'every input moves the hash');
assert.equal(hash(WORLD_GEN, -1, 2, 2, 1), hash(WORLD_GEN, 0xffffffff, 2, 2, 1), 'the seed is read as a uint32');

// Identical descriptors regardless of load order.
const north = new World(808, RADIUS), south = new World(808, RADIUS);
for (const [x, z] of [[0, 0], [1, 0], [1, 1], [5, -9], [-4, -4]]) north.update(x, z);
for (const [x, z] of [[-40, 12], [-5, -5], [-4, -4]]) south.update(x, z);
assert.equal(north.chunks.size, 9);
for (const [key, chunk] of north.chunks) {
  assert.deepEqual(chunk, south.chunks.get(key), `chunk ${key} is the same whatever was loaded before it`);
  assert.deepEqual(chunk, chunkDescriptor(808, chunk.cx, chunk.cz), `chunk ${key} matches a direct call`);
}
assert.deepEqual(chunkDescriptor(-1, 3, 3), chunkDescriptor(0xffffffff, 3, 3));
assert.notDeepEqual(chunkDescriptor(808, 3, 3).props, chunkDescriptor(809, 3, 3).props, 'another seed is another land');

// Negative coordinates, the prop cap, and what a chunk may hold.
const biomes = new Set(), kinds = new Set();
let withSlots = 0, withWater = 0, chunks = 0;
for (const seed of SEEDS.slice(0, 20)) {
  for (let cz = -6; cz <= 6; cz++) for (let cx = -6; cx <= 6; cx++) {
    const chunk = chunkDescriptor(seed, cx, cz), x0 = cx * CHUNK, z0 = cz * CHUNK, tag = `seed ${seed} chunk ${cx},${cz}`;
    const within = (x, z) => x >= x0 && x <= x0 + CHUNK && z >= z0 && z <= z0 + CHUNK;
    chunks++;
    biomes.add(chunk.biome);
    assert.equal(chunk.biome, biomeAt(seed, x0 + CHUNK / 2, z0 + CHUNK / 2));
    assert.ok(chunk.props.length <= MAX_PROPS, `${tag} holds at most ${MAX_PROPS} props`);
    for (const p of chunk.props) {
      kinds.add(p.kind);
      assert.ok(within(p.x, p.z) && p.scale > 0 && p.turn >= 0 && p.turn < Math.PI * 2 && p.tone >= 0 && p.tone < 1, `${tag} prop is well formed`);
    }
    for (const b of chunk.solids) assert.ok(within(b.x0, b.z0) && within(b.x1, b.z1) && b.x1 > b.x0 && b.z1 > b.z0, `${tag} solid stays inside its chunk`);
    for (const w of chunk.water) assert.ok(within(w.x - w.rx, w.z - w.rz) && within(w.x + w.rx, w.z + w.rz), `${tag} water stays inside its chunk`);
    for (const s of chunk.enemySlots) {
      assert.ok(within(s.x, s.z), `${tag} enemy slot is inside its chunk`);
      assert.ok(!chunk.solids.some((b) => rectDistance(s.x, s.z, b) < 0.5) && !chunk.water.some((w) => inWater(w, s.x, s.z, 0.5)), `${tag} enemy slot stands on open ground`);
      for (const l of LANDMARKS) {
        assert.ok(rectDistance(s.x, s.z, l.footprint) > 2, `${tag} enemy slot is off the ${l.id} footprint`);
        assert.ok(Math.hypot(s.x - l.bench.x, s.z - l.bench.z) > 3, `${tag} enemy slot is off the ${l.id} bench`);
      }
    }
    withSlots += chunk.enemySlots.length > 0;
    withWater += chunk.water.length > 0;
  }
}
assert.deepEqual([...biomes].sort(), ['coast', 'meadow', 'pine'], 'all three biomes grow');
assert.deepEqual([...kinds].sort(), ['bush', 'flower', 'pine', 'reed', 'rock', 'round']);
assert.ok(withSlots > chunks * 0.1 && withSlots < chunks * 0.6, `clearings are optional, got ${withSlots}/${chunks}`);
assert.ok(withWater > 0, 'the coast has water');
assert.notDeepEqual(chunkDescriptor(808, -3, -7).props.map((p) => [p.x + 48, p.z + 112]), chunkDescriptor(808, 3, 7).props.map((p) => [p.x - 48, p.z - 112]), 'a negative chunk is not a mirror of a positive one');

// Landmarks are authored, in their chunks, and win over scatter.
assert.deepEqual(LANDMARKS.map((l) => [l.id, l.cx, l.cz]), [['arrival', 0, 0], ['gallery', 0, 1], ['workshop', 1, 1], ['lighthouse', 2, 1]]);
for (const l of LANDMARKS) {
  for (const p of [l.bench, l.entrance, l.interact, { x: l.footprint.x0, z: l.footprint.z0 }, { x: l.footprint.x1, z: l.footprint.z1 }]) assert.deepEqual(chunkOf(p.x, p.z), [l.cx, l.cz], `${l.id} sits in its chunk`);
}

// The trail, sampled on its own: every point of the full width is free of props, water and enemy slots, and walkable. Then every landmark is reachable.
const band = [];
for (const line of TRAIL) {
  for (let x = line.x0 - TRAIL_WIDTH / 2; x <= line.x1 + TRAIL_WIDTH / 2; x += 0.1) for (let z = line.z0 - TRAIL_WIDTH / 2; z <= line.z1 + TRAIL_WIDTH / 2; z += 0.1) {
    if (rectDistance(x, z, line) < TRAIL_WIDTH / 2) band.push([x, z]);
  }
}
assert.ok(band.length > 5000);
const arrival = LANDMARKS[0];
let pathMs = 0, paths = 0;
for (const seed of SEEDS) {
  const world = new World(seed, RADIUS);
  world.update(1, 1);
  for (const [x, z] of band) {
    const chunk = world.chunks.get(chunkKey(...chunkOf(x, z))), tag = `seed ${seed} trail ${x.toFixed(1)},${z.toFixed(1)}`;
    assert.ok(!chunk.props.some((p) => Math.hypot(p.x - x, p.z - z) < 0.1), `${tag} has no prop`);
    assert.ok(!chunk.water.some((w) => inWater(w, x, z)), `${tag} has no water`);
    assert.ok(!chunk.enemySlots.some((s) => Math.hypot(s.x - x, s.z - z) < 1), `${tag} has no enemy slot`);
    assert.equal(world.blocked(x, z, RADIUS), false, `${tag} is walkable`);
  }
  for (const l of LANDMARKS) {
    for (const p of [l.bench, l.entrance, l.interact]) assert.equal(world.blocked(p.x, p.z, RADIUS), false, `seed ${seed}: ${l.id} points are open ground`);
    assert.equal(world.blocked((l.footprint.x0 + l.footprint.x1) / 2, (l.footprint.z0 + l.footprint.z1) / 2, RADIUS), true, `seed ${seed}: the ${l.id} footprint is solid`);
    const t0 = performance.now(), route = world.path(arrival.bench.x, arrival.bench.z, l.entrance.x, l.entrance.z);
    pathMs += performance.now() - t0; paths++;
    assert.ok(route, `seed ${seed}: a route runs from the arrival bench to the ${l.id} entrance`);
    assert.deepEqual(route.at(-1), [l.entrance.x, l.entrance.z], 'the route ends on the goal');
    let [x, z] = [arrival.bench.x, arrival.bench.z];
    for (const [nx, nz] of route) {
      assert.ok(Math.abs(nx - x) <= CELL * 1.5 + 1e-9 && Math.abs(nz - z) <= CELL * 1.5 + 1e-9, `seed ${seed}: the route to ${l.id} has no jump`);
      assert.equal(world.blocked(nx, nz, RADIUS), false, `seed ${seed}: the route to ${l.id} stays on open ground`);
      [x, z] = [nx, nz];
    }
  }
}

// Routes are bounded by the window: an outside goal is rejected, not clamped onto the edge.
const home = new World(808, RADIUS);
assert.equal(home.path(8, 8, 8, 9), null, 'no route before anything is loaded');
home.update(0, 0);
const lighthouse = LANDMARKS[3].entrance;
assert.equal(home.path(arrival.bench.x, arrival.bench.z, lighthouse.x, lighthouse.z), null, 'a goal outside the window is rejected');
assert.equal(home.path(arrival.bench.x, arrival.bench.z, 2 * CHUNK, 8), null, 'the far edge of the window is outside');
assert.equal(home.path(lighthouse.x, lighthouse.z, arrival.bench.x, arrival.bench.z), null, 'a start outside the window is rejected');
assert.equal(home.path(arrival.bench.x, arrival.bench.z, 8, 6), null, 'a goal inside a footprint is rejected');
assert.ok(home.path(arrival.bench.x, arrival.bench.z, LANDMARKS[1].entrance.x, LANDMARKS[1].entrance.z), 'the gallery is in reach of the arrival window');

// Walking across a loaded seam meets no wall: down the trail over z = 16, and over x = 0 into negative chunks.
let [x, z] = home.step(8, 14, 0, 4, RADIUS);
assert.ok(Math.abs(x - 8) < 1e-9 && Math.abs(z - 18) < 1e-9, `the trail crosses the seam, got ${x},${z}`);
const clearRow = (world, x0, x1, r) => {
  for (let row = 0.5; row < CHUNK; row += 0.25) {
    let open = true;
    for (let px = x0; open && px <= x1; px += 0.05) open = !world.blocked(px, row, r);
    if (open) return row;
  }
  assert.fail('no open row across the seam');
};
const row = clearRow(home, -1, 1, RADIUS);
[x, z] = home.step(1, row, -2, 0, RADIUS);
assert.ok(Math.abs(x + 1) < 1e-9 && z === row, `the seam at x = 0 is open ground, got ${x},${z}`);
for (let px = -1; px <= 1; px += 0.01) assert.equal(home.blocked(px, row, RADIUS), false, 'no sliver of wall on the seam');

// The unloaded edge is solid: the footprint cannot touch a chunk that is not resident.
assert.equal(home.blocked(2 * CHUNK + 4, 8, RADIUS), true, 'an unloaded chunk is solid');
assert.equal(home.blocked(2 * CHUNK - 0.1, 8, RADIUS), true, 'a footprint overlapping the unloaded edge is blocked');
const edgeRow = clearRow(home, 2 * CHUNK - 2, 2 * CHUNK - 0.5, RADIUS);
[x, z] = home.step(2 * CHUNK - 2, edgeRow, 6, 0, RADIUS);
assert.ok(x <= 2 * CHUNK - RADIUS + 1e-9 && x > 2 * CHUNK - RADIUS - 0.1, `the walk stops at the unloaded edge, got ${x}`);
home.update(1, 0);
const openRow = clearRow(home, 2 * CHUNK - 1, 2 * CHUNK + 1, RADIUS);
[x, z] = home.step(2 * CHUNK - 1, openRow, 2, 0, RADIUS);
assert.ok(Math.abs(x - 2 * CHUNK - 1) < 1e-9 && z === openRow, `the edge opens once the next chunk is resident, got ${x},${z}`);

// A collider in the neighbouring chunk blocks across the seam, in the footprint test and in the cached cells alike.
const WIDE = 0.4;
const acrossSeam = () => {
  for (const seed of SEEDS) for (const [cx, cz] of residentWindow(-2, -2)) {
    const chunk = chunkDescriptor(seed, cx, cz), seam = (cx + 1) * CHUNK;
    for (const b of chunk.solids) {
      // The centre of the first cell past the seam, level with the solid.
      const px = seam + CELL / 2, pz = (Math.floor((b.z0 + b.z1) / 2 / CELL) + 0.5) * CELL, next = chunkDescriptor(seed, cx + 1, cz);
      if (rectDistance(px, pz, b) < WIDE - 0.05 && !next.solids.some((s) => rectDistance(px, pz, s) < WIDE) && !next.water.some((w) => inWater(w, px, pz, WIDE))) return { seed, cx, cz, px, pz };
    }
  }
  assert.fail('no solid near a seam in 100 seeds');
};
const seam = acrossSeam();
const far = new World(seam.seed, WIDE);
far.update(seam.cx + 1, seam.cz);
assert.equal(far.blocked(seam.px, seam.pz, WIDE), true, 'the neighbour collider blocks across the seam');
const cells = occupancy(seam.seed, seam.cx + 1, seam.cz, WIDE);
assert.equal(cells.length, CELLS * CELLS);
assert.equal(cells[Math.floor((seam.pz - seam.cz * CHUNK) / CELL) * CELLS], 0, 'the cell past the seam is occupied by the neighbour collider');
let blockedCells = 0;
for (let i = 0; i < cells.length; i++) {
  const cx = (seam.cx + 1) * CHUNK + (i % CELLS + 0.5) * CELL, cz = seam.cz * CHUNK + (Math.floor(i / CELLS) + 0.5) * CELL;
  assert.equal(cells[i], far.blocked(cx, cz, WIDE) ? 0 : 1, `the cell at ${cx},${cz} matches the footprint test`);
  blockedCells += !cells[i];
}
assert.ok(blockedCells > 0 && blockedCells < cells.length);

// 1,000 random chunk transitions: steps, diagonals and jumps. The resident set is the 3 × 3 window and never more.
const roam = new World(808, RADIUS);
const held = new Set();
let cx = 0, cz = 0;
for (let i = 0; i < 1000; i++) {
  if (pick(20) === 0) { cx = pick(2001) - 1000; cz = pick(2001) - 1000; } else { cx += pick(3) - 1; cz += pick(3) - 1; }
  const plan = streamUpdate(held, cx, cz);
  for (const key of plan.evict) held.delete(key);
  for (const [lx, lz] of plan.load) {
    held.add(chunkKey(lx, lz));
    assert.ok(held.size <= 9, 'never more than nine while loading');
  }
  const { load, evict } = roam.update(cx, cz);
  assert.equal(roam.chunks.size, 9, `transition ${i} holds exactly the window`);
  assert.deepEqual(load.map((c) => [c.cx, c.cz]), plan.load);
  assert.deepEqual(evict, plan.evict);
  assert.deepEqual([...roam.chunks.keys()].sort(), residentWindow(cx, cz).map(([wx, wz]) => chunkKey(wx, wz)).sort());
  assert.deepEqual([...held].sort(), [...roam.chunks.keys()].sort());
  assert.equal(roam.blocked((cx + 0.5) * CHUNK, (cz + 3) * CHUNK, RADIUS), true, 'past the window is solid');
}
assert.deepEqual(residentWindow(4, -2)[0], [4, -2], 'the player chunk loads first');
assert.deepEqual(streamUpdate(roam.chunks.keys(), cx, cz), { load: [], evict: [] }, 'standing still changes nothing');

// Timing, for the stream budget.
let t0 = performance.now(), count = 0;
for (let tz = -25; tz < 25; tz++) for (let tx = -25; tx < 25; tx++) { chunkDescriptor(808, tx, tz); count++; }
const perChunk = (performance.now() - t0) / count;
t0 = performance.now();
for (let i = 0; i < 200; i++) occupancy(808, i - 100, 3, RADIUS);
const perOccupancy = (performance.now() - t0) / 200;
t0 = performance.now();
for (let i = 0; i < 50; i++) { const w = new World(808, RADIUS); w.update(i, 1); w.path(i * CHUNK + 1, 17, i * CHUNK + 1, 17); }
const perWindow = (performance.now() - t0) / 50;
console.log(`timing: descriptor ${(perChunk * 1000).toFixed(0)} µs/chunk, occupancy ${(perOccupancy * 1000).toFixed(0)} µs/chunk uncached, window load + stitched grid ${perWindow.toFixed(2)} ms, route ${(pathMs / paths).toFixed(2)} ms average`);
console.log('PASS check-rpg-world: seeded descriptors in any load order, negative chunks, open seams, neighbour colliders, solid unloaded edge, clear trail, routes to every landmark for 100 seeds, 3 × 3 window over 1,000 transitions');
