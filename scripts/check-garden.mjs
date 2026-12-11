import assert from 'node:assert/strict';
import { CLEAR, POND, TREE_LINE, gardenLayout, onIsland } from '../src/components/feature-garden.ts';

const layout = gardenLayout();
assert.deepEqual(gardenLayout(), layout, 'The garden is the same on every visit');
const inside = ({ x, z }) => x > CLEAR.x0 && x < CLEAR.x1 && z > CLEAR.z0 && z < CLEAR.z1;
for (const [kind, items] of Object.entries(layout)) {
  assert.ok(items.length > 0, kind + ' is planted');
  assert.ok(!items.some(inside), kind + ' stays off the studio floor');
  assert.ok(items.every(({ x, z }) => onIsland(x, z)), kind + ' stays on the island');
}
for (const corner of [[CLEAR.x0, CLEAR.z0], [CLEAR.x1, CLEAR.z0], [CLEAR.x0, CLEAR.z1], [CLEAR.x1, CLEAR.z1]]) {
  assert.ok(onIsland(...corner, 0.12), 'The island holds the whole studio floor with a lawn around it');
}
assert.ok(onIsland(POND.x, POND.z, 0.15) && !inside(POND), 'The pond sits on the lawn, off the floor');
assert.ok([...layout.pine, ...layout.round].every((tree) => tree.z < TREE_LINE), 'Trees stand behind the room, never between it and the camera');
assert.ok(layout.stone.length > 2 && layout.stone.every((stone, i, all) => !i || stone.z > all[i - 1].z), 'The path leads away from the open front');
console.log('PASS check-garden: seeded island layout, clear floor, pond, trees behind the room, front path');
