import assert from 'node:assert/strict';
import { rectDistance } from '../src/components/collide.ts';
import {
  CELL, CELLS, CHANNEL, CHUNK, LANDMARKS, MAX_PROPS, TRAIL, TRAIL_WIDTH, WORLD_GEN, World,
  benchSolid, biomeAt, chunkDescriptor, chunkKey, chunkOf, hash, inWater, occupancy, residentWindow, streamUpdate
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
// Pinned, not compared with themselves: a saved seed must grow the land it grew before. A change here needs a new WORLD_GEN.
assert.equal(WORLD_GEN, 1);
assert.equal(hash(1, 808, -3, 7, 1), 0x89b8c520, 'generation 1 hashes as it did when it shipped');
assert.equal(MAX_PROPS, 64, 'the prop cap is 64');
assert.equal(TRAIL_WIDTH, 1.2, 'the trail is 1.2 wide');
const pinned = chunkDescriptor(808, 3, 3);
assert.deepEqual([pinned.biome, pinned.props.length, pinned.solids.length, pinned.water.length, pinned.enemySlots.length, pinned.props[0].kind, pinned.props[0].x, pinned.props[0].z],
  ['meadow', 61, 13, 0, 3, 'flower', 60.879875633632764, 48.77117166668177], 'generation 1 scatters chunk 3,3 of seed 808 as it did when it shipped');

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
    assert.ok(chunk.props.length <= 64, `${tag} holds at most 64 props`);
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
  for (let x = line.x0 - 0.6; x <= line.x1 + 0.6; x += 0.1) for (let z = line.z0 - 0.6; z <= line.z1 + 0.6; z += 0.1) {
    if (rectDistance(x, z, line) < 0.6) band.push([x, z]);
  }
}
assert.ok(band.length > 5000);
const arrival = LANDMARKS[0];
let pathMs = 0, paths = 0;
// Walks a route leg by leg as the character does: every leg, the first from the exact start and the last to the exact goal, is reached by step() without a slide.
const walk = (world, fromX, fromZ, route, tag) => {
  let [x, z] = [fromX, fromZ];
  for (const [nx, nz] of route) {
    assert.ok(Math.abs(nx - x) <= CELL * 1.5 + 1e-9 && Math.abs(nz - z) <= CELL * 1.5 + 1e-9, `${tag} has no jump`);
    assert.equal(world.blocked(nx, nz, RADIUS), false, `${tag} stays on open ground`);
    const [sx, sz] = world.step(x, z, nx - x, nz - z, RADIUS);
    assert.ok(Math.abs(sx - nx) < 1e-9 && Math.abs(sz - nz) < 1e-9, `${tag}: the leg from ${x},${z} to ${nx},${nz} is walked without a slide, got ${sx},${sz}`);
    [x, z] = [nx, nz];
  }
};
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
    const seat = benchSolid(l.bench);
    assert.equal(world.blocked(l.bench.x, (seat.z0 + seat.z1) / 2, RADIUS), true, `seed ${seed}: the ${l.id} bench is solid`);
    assert.ok(rectDistance(l.bench.x, l.bench.z, seat) >= RADIUS && world.chunks.get(chunkKey(l.cx, l.cz)).solids.some((b) => JSON.stringify(b) === JSON.stringify(seat)), `seed ${seed}: the ${l.id} bench is a collider of its chunk that leaves the rest spot free`);
    for (const [name, goal] of [['entrance', l.entrance], ['bench', l.bench]]) {
      const t0 = performance.now(), route = world.path(arrival.bench.x, arrival.bench.z, goal.x, goal.z);
      pathMs += performance.now() - t0; paths++;
      assert.ok(route, `seed ${seed}: a route runs from the arrival bench to the ${l.id} ${name}`);
      assert.deepEqual(route.at(-1), [goal.x, goal.z], 'the route ends on the goal');
      walk(world, arrival.bench.x, arrival.bench.z, route, `seed ${seed}: the route to the ${l.id} ${name}`);
    }
  }
  // Beside the gallery, whatever the seed: both ends and the cell they share are free, and the straight line between them cuts the corner of the footprint.
  const [cutX, cutZ] = world.step(4.99, 24.82, -0.17, 0.17, RADIUS);
  assert.ok(Math.hypot(cutX - 4.82, cutZ - 24.99) > 1e-3, `seed ${seed}: the straight leg past the gallery corner is not walkable`);
  const corner = world.path(4.99, 24.82, 4.82, 24.99);
  assert.ok(corner && corner.length > 1, `seed ${seed}: the route goes around the gallery corner`);
  assert.deepEqual(corner.at(-1), [4.82, 24.99]);
  walk(world, 4.99, 24.82, corner, `seed ${seed}: the route around the gallery corner`);
}

// Random routes over open ground, trees and shores: whatever the search returns is walked leg by leg.
let wandered = 0;
for (const seed of SEEDS.slice(0, 30)) {
  const world = new World(seed, RADIUS), base = pick(40) - 20;
  world.update(base, base);
  const spot = () => {
    for (;;) { const x = (base - 1 + random() * 3) * CHUNK, z = (base - 1 + random() * 3) * CHUNK; if (!world.blocked(x, z, RADIUS)) return [x, z]; }
  };
  for (let i = 0; i < 12; i++) {
    const [ax, az] = spot(), [bx, bz] = spot(), route = world.path(ax, az, bx, bz);
    if (!route) continue;
    wandered++;
    assert.deepEqual(route.at(-1), [bx, bz]);
    walk(world, ax, az, route, `seed ${seed}: the route from ${ax},${az} to ${bx},${bz}`);
  }
}
assert.ok(wandered > 300, `most random routes exist, got ${wandered}`);

// Two free cells side by side with a collider between them that the footprint cannot pass: rare, so these are the nine in the first window of the 100 seeds.
// The search finds such a leg crossed only when it walks its route, and then goes around.
for (const [seed, ax, az, bx, bz] of [
  [SEEDS[12], -10.875, -6.125, -10.875, -5.875], [SEEDS[25], 0.125, -13.875, 0.125, -13.625], [SEEDS[29], 7.625, 30.625, 7.625, 30.875],
  [SEEDS[30], 31.375, 5.875, 31.375, 6.125], [SEEDS[32], -2.375, -10.625, -2.125, -10.625], [SEEDS[36], 26.625, 14.875, 26.875, 14.875],
  [SEEDS[37], -12.875, -7.125, -12.875, -6.875], [SEEDS[60], 20.125, -12.125, 20.375, -12.125], [SEEDS[80], 21.625, -10.375, 21.875, -10.375]
]) {
  const world = new World(seed, RADIUS), tag = `seed ${seed}: from ${ax},${az} to ${bx},${bz}`;
  world.update(0, 0);
  assert.deepEqual([world.blocked(ax, az, RADIUS), world.blocked(bx, bz, RADIUS)], [false, false], `${tag}: both cells are free`);
  const [sx, sz] = world.step(ax, az, bx - ax, bz - az, RADIUS);
  assert.ok(Math.hypot(sx - bx, sz - bz) > 1e-3, `${tag}: the leg between them is crossed`);
  const route = world.path(ax, az, bx, bz);
  assert.ok(route && route.length > 1, `${tag}: the route goes around`);
  walk(world, ax, az, route, `${tag}: the detour`);
}

// A footprint without a size, or a move that is not a number, is refused before it is cut into substeps: the first never ended.
for (const radius of [0, -0.17, NaN, Infinity, -Infinity]) {
  assert.throws(() => new World(808, radius), RangeError, `a world refuses the footprint radius ${radius}`);
}
const still = new World(808, RADIUS);
still.update(0, 0);
for (const radius of [0, -0.17, NaN, Infinity]) assert.deepEqual(still.step(8, 8, 1, 0, radius), [8, 8], `a step with radius ${radius} stays where it is`);
for (const [dx, dz] of [[NaN, 0], [0, NaN], [Infinity, 0], [0, -Infinity]]) assert.deepEqual(still.step(8, 8, dx, dz, RADIUS), [8, 8], `a step by ${dx},${dz} stays where it is`);
assert.ok(Math.abs(still.step(8, 8, 0, 0.5, RADIUS)[1] - 8.5) < 1e-9, 'and a real step still moves');
assert.equal(still.blocked(NaN, 8, RADIUS), true, 'a place that is not a number is solid');

// Water with a footprint: never less than the shore plus the radius, on a diagonal too, and hardly more.
const pond = { x: 0, z: 0, rx: 3, rz: 1.5 };
assert.ok(Math.hypot(2.197 - 3 / Math.SQRT2, 1.212 - 1.5 / Math.SQRT2) < 0.17, 'the review point is within a footprint of the shore');
assert.equal(inWater(pond, 2.197, 1.212), false, 'and it is not in the water');
assert.equal(inWater(pond, 2.197, 1.212, 0.17), true, 'so a footprint there is blocked');
assert.deepEqual([inWater(pond, 2.9, 0), inWater(pond, 3.1, 0), inWater(pond, 3.1, 0, 0.17), inWater(pond, 3.18, 0, 0.17), inWater(pond, 0, 1.66, 0.17), inWater(pond, 0, 1.68, 0.17), inWater(pond, 0, 0, 0.17)],
  [true, false, true, false, true, false, true], 'on the axes the padded test is exact');
let shoreMisses = 0, shoreReach = 0;
for (let t = 0; t < 60; t++) {
  const w = { x: 0, z: 0, rx: 1.5 + random() * 2.5, rz: 1.5 + random() * 2.5 }, shore = [];
  for (let k = 0; k < 2000; k++) shore.push([w.rx * Math.cos(k / 2000 * Math.PI * 2), w.rz * Math.sin(k / 2000 * Math.PI * 2)]);
  for (let q = 0; q < 100; q++) {
    const angle = random() * Math.PI * 2, out = 1 + random() * 0.5, x = w.rx * Math.cos(angle) * out, z = w.rz * Math.sin(angle) * out;
    const d = shore.reduce((least, [sx, sz]) => Math.min(least, Math.hypot(x - sx, z - sz)), Infinity);
    for (const pad of [RADIUS, 0.4]) {
      const hit = inWater(w, x, z, pad);
      // The sampled shore is at most 0.007 from the true one.
      if (d < pad - 0.007 && !hit) shoreMisses++;
      if (hit) shoreReach = Math.max(shoreReach, d - pad);
    }
  }
}
assert.equal(shoreMisses, 0, 'no footprint that touches a shore is let through');
assert.ok(shoreReach < 0.05, `the padded shore reaches at most 0.05 too far, got ${shoreReach}`);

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
// A cold window: the cells are stitched for the first route, and the route is one that exists for every seed (checked above), so a refusal cannot pass for a stitch.
const door = LANDMARKS[1].entrance;
t0 = performance.now();
for (const seed of SEEDS.slice(0, 50)) {
  const w = new World(seed, RADIUS);
  w.update(0, 1);
  assert.ok(w.path(arrival.entrance.x, arrival.entrance.z, door.x, door.z), `seed ${seed}: the cold window routes from the arrival to the gallery`);
}
const perWindow = (performance.now() - t0) / 50;

// The same work in slices, as the frame hook of the mainland runs it. A deadline in the past is the smallest slice: one chunk of cells, or 31 cells of search.
const sliced = (make, deadline) => {
  const world = make(), search = world.plan(...make.route);
  const times = [];
  while (!search.done) { const at = performance.now(); search.run(deadline()); times.push(performance.now() - at); }
  return { world, search, slices: times.length, times };
};
const coldWindow = Object.assign(() => { const w = new World(808, RADIUS); w.update(0, 1); return w; }, { route: [arrival.entrance.x, arrival.entrance.z, door.x, door.z] });
const warmWindow = () => { const w = new World(808, RADIUS); w.update(1, 1); w.warm(); return w; };
// Off the trail, from one corner of the window to the other: the first free cell centres in from each corner.
const cornerOf = (world, from, by) => { for (let p = from; ; p += by) if (!world.blocked(p, p, RADIUS)) return p; };
const low = cornerOf(warmWindow(), 0.375, CELL), high = cornerOf(warmWindow(), 3 * CHUNK - 0.375, -CELL);
const farRoute = Object.assign(warmWindow, { route: [low, low, high, high] });
for (const [name, make] of [['cold window', coldWindow], ['far route', farRoute]]) {
  const whole = make().path(...make.route), least = sliced(make, () => 0);
  assert.ok(whole && whole.length > 10, `${name}: there is a route`);
  assert.deepEqual(least.search.route, whole, `${name}: slices find the route that one run finds`);
  // Nine chunks of cells, one a slice, and the short search ends in the ninth; the far search alone takes several.
  assert.ok(least.slices >= (name === 'cold window' ? 9 : 30), `${name}: the work is spread over slices, got ${least.slices}`);
  walk(least.world, make.route[0], make.route[1], whole, `${name}`);
}
assert.equal(coldWindow().warm(0), true, 'one chunk of cells does not ready a cold window');
const moved = coldWindow(), stale = moved.plan(...coldWindow.route);
moved.update(5, 5);
assert.deepEqual([stale.run(), stale.route], [true, null], 'a search from another window ends without a route');
const frames = [['cold window', coldWindow], ['far route', farRoute]].map(([name, make]) => {
  let slices = 0;
  const times = [];
  for (let i = 0; i < 40; i++) { const run = sliced(make, () => performance.now() + 2); slices = Math.max(slices, run.slices); times.push(...run.times); }
  times.sort((a, b) => a - b);
  return `${name} in ${slices} slices at most over 40 runs, a slice ${times[times.length >> 1].toFixed(2)} ms median, ${times.at(-1).toFixed(2)} ms longest`;
});
console.log(`timing: descriptor ${(perChunk * 1000).toFixed(0)} µs/chunk, occupancy ${(perOccupancy * 1000).toFixed(0)} µs/chunk uncached, cold window load + stitched cells + route ${perWindow.toFixed(2)} ms, route ${(pathMs / paths).toFixed(2)} ms average`);
console.log(`frame slices of 2 ms: ${frames.join(' · ')}`);
console.log('PASS check-rpg-world: seeded descriptors in any load order, negative chunks, open seams, neighbour colliders, solid unloaded edge, clear trail, routes to every landmark and bench for 100 seeds with every leg walked, the gallery corner, detours around crossed legs, refused radii, padded shores, sliced searches, 3 × 3 window over 1,000 transitions');
