import assert from 'node:assert/strict';
import { CLEAR, TREE_LINE, gardenLayout } from '../src/components/feature-garden.ts';

const layout = gardenLayout();
assert.deepEqual(gardenLayout(), layout, 'The garden is the same on every visit');
const inside = ({ x, z }) => x > CLEAR.x0 && x < CLEAR.x1 && z > CLEAR.z0 && z < CLEAR.z1;
for (const [kind, items] of Object.entries(layout)) {
  assert.ok(items.length > 0, kind + ' is planted');
  assert.ok(!items.some(inside), kind + ' stays off the studio floor');
}
assert.ok([...layout.pine, ...layout.round].every((tree) => tree.z < TREE_LINE), 'Trees stand behind the room, never between it and the camera');
assert.ok(layout.stone.every((stone, i, all) => !i || stone.z > all[i - 1].z), 'The path leads away from the open front');
console.log('PASS check-garden: seeded layout, clear floor, trees behind the room, front path');
