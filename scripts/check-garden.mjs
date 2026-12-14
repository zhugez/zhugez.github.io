import assert from 'node:assert/strict';
import { Matrix4, SphereGeometry, Vector3 } from 'three';
import { CLEAR, POND, TREE_LINE, createKoi, gardenLayout, inPond, onIsland } from '../src/components/feature-garden.ts';

const { mesh, swim } = createKoi(new SphereGeometry(.5, 12, 8));
assert.ok(mesh.isInstancedMesh && mesh.count === 30, 'Six koi share a single draw with five patches each');
swim(0, false);
const rest = mesh.instanceMatrix.array.slice(), version = mesh.instanceMatrix.version;
swim(1000, false);
swim(0, true);
assert.equal(mesh.instanceMatrix.version, version, 'Distant or still fish need no new upload');
swim(1000, true);
assert.notDeepEqual(mesh.instanceMatrix.array, rest, 'The fish move near the pond');
const matrix = new Matrix4();
for (let i = 0; i < mesh.count; i++) {
  mesh.getMatrixAt(i, matrix);
  const center = new Vector3().setFromMatrixPosition(matrix);
  assert.ok(inPond(center.x, center.z) && mesh.boundingSphere.containsPoint(center), 'Swimming patches stay in the pond and in the culling bounds');
}
swim(0, true);
assert.deepEqual(mesh.instanceMatrix.array, rest, 'Reduced motion restores the still pose');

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
