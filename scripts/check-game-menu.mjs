import assert from 'node:assert/strict';
import { statSync } from 'node:fs';
import { gameCheckpoint } from '../src/components/rpg/entry-menu.ts';
import { SAVE_KEY, defaultSave, encode } from '../src/components/rpg/progress.ts';
const read = text => () => ({ getItem(key) { assert.equal(key, SAVE_KEY); return text; } });
assert.deepEqual(gameCheckpoint(read(null)), { title: 'Enter world', note: 'Begin at the Lantern Gate', action: 'start' });
assert.deepEqual(gameCheckpoint(read(encode({ ...defaultSave(), xp: 42, bench: 'gallery' }))), { title: 'Continue', note: 'Gallery · Level 2', action: 'continue' });
assert.equal(gameCheckpoint(read(encode(defaultSave()))).note, 'Studio garden · Level 1');
assert.equal(gameCheckpoint(read('broken')).action, 'start');
assert.equal(gameCheckpoint(read('{"v":2}')).note, 'Newer save stays untouched');
assert.equal(gameCheckpoint(() => { throw new Error('Storage denied'); }).action, 'start');
for (const [name, cap] of [['game-valley-menu.webp', 100_000], ['game-valley-menu-640.webp', 40_000]]) {
  const n = statSync(new URL('../public/media/' + name, import.meta.url)).size;
  assert.ok(n > 1000 && n < cap, name + ' has an explicit size budget');
}
console.log('PASS game menu: valid checkpoints, arrival default, no writes, corrupt/future/denied storage, responsive poster size');
