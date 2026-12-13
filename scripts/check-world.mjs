import { COURT, PARTITIONS, FURNITURE } from '../src/components/house-layout.ts';
import assert from 'node:assert/strict';
import { Grid, hits, step } from '../src/components/collide.ts';
import { ROOM, SLAB, WALL_RECTS } from '../src/components/room-layout.ts';
import { POND, WORLD, gardenLayout, gardenSolids, inPond, offLand, onIsland } from '../src/components/feature-garden.ts';

// The footprint radius and the grid cell of the character in room-navigation.ts. The spawn is the open floor the character starts on.
const RADIUS = 0.17, CELL = 0.08, SPAWN = [1.4, -0.6];
const layout = gardenLayout();
const rects = [...WALL_RECTS, ...COURT, ...PARTITIONS, ...Object.values(FURNITURE), ...gardenSolids(layout)];
const grid = new Grid(WORLD, CELL, RADIUS, rects, offLand);
const near = (x, z, reach) => (cx, cz) => Math.hypot(cx - x, cz - z) < reach;
const walk = (x, z, dx, dz) => step(x, z, dx, dz, RADIUS, rects, WORLD, offLand);

assert.equal(hits(...SPAWN, RADIUS, rects, WORLD, offLand), false, 'The spawn is open floor');
for (let i = 0; i < grid.free.length; i++) {
  const [x, z] = grid.center(i);
  assert.equal(grid.free[i], hits(x, z, RADIUS, rects, WORLD, offLand) ? 0 : 1, `The grid cell at ${x.toFixed(2)},${z.toFixed(2)} matches the footprint test`);
}

// Out of the open front, straight down the lawn, up to the rim of the island.
let [x, z] = walk(...SPAWN, 0, 20);
assert.ok(z > SLAB.z1 + 1.5, `A straight walk leaves the open front for the lawn, stopped at z=${z.toFixed(2)}`);
assert.ok(onIsland(x, z) && !onIsland(x, z + RADIUS + 0.2), `The walk ends at the rim, on the island, got z=${z.toFixed(2)}`);

const stone = layout.stone[1];
assert.ok(grid.path(...SPAWN, near(stone.x, stone.z, 0.12)), 'A path leads from the room to the front path');
const pondside = grid.path(...SPAWN, (cx, cz) => inPond(cx, cz, 0.45));
assert.ok(pondside?.length, 'A path leads from the room to the lawn by the pond');
assert.ok(pondside.every(([px, pz]) => !offLand(px, pz, RADIUS)), 'The path to the pond stays on land');
assert.ok(grid.path(...SPAWN, near(0, ROOM.z0 - 1.2, 0.12)), 'A path leads around the walls to the lawn behind the room');
assert.ok(grid.path(0, ROOM.z0 - 1.2, near(...SPAWN, 0.12)), 'A path leads from the lawn behind the room back in');

assert.equal(grid.path(...SPAWN, (cx, cz) => inPond(cx, cz)), null, 'No path enters the pond');
assert.equal(grid.path(...SPAWN, (cx, cz) => !onIsland(cx, cz)), null, 'No path leaves the island');
[x, z] = walk(POND.x, POND.z - POND.rz - 1, 0, 3);
assert.ok(!inPond(x, z, RADIUS - 1e-9) && z < POND.z, `The pond stops a walk at its bank, got z=${z.toFixed(2)}`);
for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1]]) {
  [x, z] = walk(0, 3.4, dx * 30, dz * 30);
  assert.ok(onIsland(x, z), `The rim stops a walk toward ${dx},${dz}, got ${x.toFixed(2)},${z.toFixed(2)}`);
}

[x, z] = walk(0, -2, 0, -3);
assert.ok(z >= ROOM.z0 + RADIUS - 1e-9, `The back wall stops a walk from inside, got z=${z.toFixed(2)}`);
[x, z] = walk(SLAB.x0 - 1, 0, 3, 0);
assert.ok(x <= SLAB.x0 - RADIUS + 1e-9, `The left wall stops a walk from the lawn, got x=${x.toFixed(2)}`);
for (const kind of ['pine', 'round', 'lamp', 'rock']) {
  assert.ok(layout[kind].every((item) => rects.some((b) => item.x > b.x0 && item.x < b.x1 && item.z > b.z0 && item.z < b.z1)), kind + ' is solid');
}
for (const kind of ['bush', 'tuft', 'flower', 'stone']) {
  assert.ok(layout[kind].some((item) => !hits(item.x, item.z, RADIUS, rects, WORLD, offLand)), kind + ' stays walk-through');
}
console.log('PASS check-world: open front to the lawn, paths to the pond, the front path and behind the room, pond, rim, walls, trunks, lamps and rocks block');
