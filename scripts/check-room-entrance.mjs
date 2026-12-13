import assert from 'node:assert/strict';
import { BoxGeometry, Group, Mesh, PerspectiveCamera, Raycaster, Vector3 } from 'three';
import { createEntrance, frameInterior } from '../src/components/room-entrance.ts';

const scene = new Group();
const floor = new Mesh(new BoxGeometry(5, 0.2, 5));
const room = new Group();
const wall = new Group();
wall.name = 'wall_art';
const cabinet = new Group();
cabinet.rotation.z = Math.PI / 2;
const base = new Mesh(new BoxGeometry());
const deck = new Group();
deck.name = 'turntable';
deck.position.set(1, 0.4, 0.3);
const hidden = new Group();
hidden.visible = false;
const contact = new Group();
scene.add(floor, room, contact);
room.add(wall, cabinet, hidden);
cabinet.add(base, deck);
const authored = () => {
  scene.updateMatrixWorld(true);
  const parts = [floor, wall, cabinet, base, deck, hidden, contact];
  return parts.map((part) => [part.visible, ...part.matrixWorld.elements]);
};
const before = authored();
const walk = new Raycaster(new Vector3(1.8, 2, 0), new Vector3(0, -1, 0));
const intro = createEntrance(floor, room, contact);
assert.equal(intro.stage, 'pending');
assert.equal(intro.approach, 1);
assert.deepEqual(authored(), before, 'Warm-up uses the full scene before the animation starts');

intro.seek(0.25);
assert.equal(intro.stage, 'walls');
assert.equal(floor.position.y, 0);
assert.ok(wall.visible && wall.position.y > 0);
assert.ok(!base.visible && !deck.visible && !contact.visible);
intro.seek(0.5);
assert.equal(intro.stage, 'walls');
assert.ok(wall.visible && !base.visible && !deck.visible);

intro.seek(0.99);
assert.equal(intro.stage, 'equipment');
assert.ok(deck.visible && base.visible && contact.visible);
assert.ok(!hidden.visible);
assert.equal(base.position.y, 0);
assert.ok(deck.position.x > 1 && Math.abs(deck.position.y - 0.4) < 1e-12, 'Equipment moves along world up even below a rotated parent');
const late = authored();
intro.seek(0.33);
intro.seek(0.99);
assert.deepEqual(authored(), late, 'Seeking back and forward produces the same pose');

for (const fps of [15, 30, 60]) {
  intro.seek(0);
  let played = 0;
  while (intro.update(1 / fps)) { assert.ok(played++ <= Math.ceil(2.6 * fps)); }
  assert.equal(intro.stage, 'complete');
  assert.deepEqual([intro.zoom, Math.abs(intro.yaw), intro.light], [1, 0, 1]);
  assert.deepEqual(authored(), before, 'Final transforms and visibility match the normally loaded scene');
  assert.equal(walk.intersectObject(floor)[0].point.y.toFixed(2), '0.10');
}
intro.seek(0.65);
assert.ok(intro.approach > 0 && intro.approach < 1);
intro.seek(1);
assert.equal(intro.approach, 0);
for (const aspect of [4 / 3, 3 / 2]) {
  const camera = new PerspectiveCamera(66, aspect, .06, 80);
  frameInterior(camera, intro.yaw, 0, intro.zoom, intro.approach);
  const anchors = { TV: [-3.45, 1.4, -.1], piano: [0, .65, -1.5], turntable: [2.94, .65, .18], records: [3.2, 1.29, .69] };
  for (const [name, point] of Object.entries(anchors)) {
    const projected = new Vector3(...point).project(camera);
    assert.ok(projected.toArray().every(v => Math.abs(v) < 1), `${name} stays in the entrance frame at aspect ${aspect}`);
  }
}
assert.deepEqual(authored(), before, 'Skipping from a partially built room restores the exact playable scene');
console.log('PASS check-room-entrance: staged assembly, deterministic seeking, frame rates, interruption, and playable floor');
