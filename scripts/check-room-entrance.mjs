import assert from 'node:assert/strict';
import { createEntrance } from '../src/components/room-entrance.ts';

const intro = createEntrance();
assert.ok(intro.zoom < 1 && intro.yaw < 0 && intro.light > 0.9);
let previous = [intro.zoom, intro.yaw, intro.light];
for (let frame = 0; frame < 8; frame++) {
  assert.equal(intro.update(0.1), true);
  const next = [intro.zoom, intro.yaw, intro.light];
  assert.ok(next.every((value, i) => value > previous[i]));
  previous = next;
}
assert.equal(intro.update(1), false);
assert.deepEqual([intro.zoom, Math.abs(intro.yaw), intro.light], [1, 0, 1]);

console.log('PASS check-room-entrance: camera and exposure settle at the resting view');
