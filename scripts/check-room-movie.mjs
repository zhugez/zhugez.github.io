import assert from 'node:assert/strict';
import { createMovie } from '../src/components/room-movie.ts';

const drawn = [];
const context = {
  drawImage(image, x, y) { drawn.push([image.src, x, y]); },
  fillRect() {},
  fillText() {},
};
globalThis.document = { createElement: () => ({ getContext: () => context }) };
globalThis.Image = class {
  complete = true;
  naturalWidth = 640;
  naturalHeight = 360;
};

const movie = createMovie(['first', 'second'], 'Artworks');
movie.start(1000);
movie.draw(980, false);
movie.draw(7500, false);
assert.deepEqual(drawn.map(([src]) => src), ['first', 'second']);
assert.ok(drawn.every(([, x, y]) => Number.isFinite(x) && Number.isFinite(y)));
movie.dispose();

console.log('PASS check-room-movie: a frame timestamp before TV activation draws the first slide');
