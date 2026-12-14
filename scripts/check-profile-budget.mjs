import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { backdropFrames } from '../src/components/backdrop-frames.ts';

const callbacks = new Map(), listeners = new Map(), observers = new Set();
let locked = false, id = 0;
globalThis.document = {
  hidden: false,
  documentElement: { classList: { contains: (name) => name === 'room-locked' && locked } },
  addEventListener: (name, fn) => listeners.set(name, fn),
  removeEventListener: (name) => listeners.delete(name),
};
globalThis.MutationObserver = class {
  constructor(fn) { this.fn = fn; }
  observe() { observers.add(this.fn); }
  disconnect() { observers.delete(this.fn); }
};
globalThis.requestAnimationFrame = (fn) => { callbacks.set(++id, fn); return id; };
globalThis.cancelAnimationFrame = (key) => callbacks.delete(key);
const mutate = (next) => { locked = next; observers.forEach((fn) => fn()); };
const flush = () => { const pending = [...callbacks.values()]; callbacks.clear(); pending.forEach((fn) => fn(16)); };
let drew = 0, keepDrawing = true;
const loop = backdropFrames(() => { drew++; return keepDrawing; });
loop.wake();
assert.equal(callbacks.size, 1);
flush();
assert.equal(drew, 1);
mutate(true);
loop.wake();
assert.equal(callbacks.size, 0, 'No profile frame is requested while the full-screen studio covers it');
for (let i = 0; i < 90; i++) flush();
assert.equal(drew, 1);
mutate(false);
flush();
assert.equal(drew, 2);
document.hidden = true;
listeners.get('visibilitychange')();
assert.equal(callbacks.size, 0);
document.hidden = false;
listeners.get('visibilitychange')();
keepDrawing = false;
flush();
assert.equal(drew, 3);
assert.equal(callbacks.size, 0, 'An idle animation does not poll the display');
loop.wake();
assert.equal(callbacks.size, 1);
loop.dispose();
assert.equal(callbacks.size + observers.size + listeners.size, 0);
loop.wake();
assert.equal(callbacks.size, 0);

const asset = (file) => readFileSync(new URL('../public/' + file, import.meta.url));
const studio = asset('models/studio-room.glb');
assert.ok(studio.length < 5_650_000, 'The essential room model should stay below 5.65 MB');
assert.ok(asset('media/studio-preview.webp').length < 45_000, 'The optional still should remain lightweight');
assert.ok(asset('media/konichiwa.mp3').length < 42_000, 'The greeting should not download the unused tail');
const records = asset('models/adele-30.glb');
assert.ok(records.length < 850_000, 'The interactive record set should stay below 850 kB');
const gltf = JSON.parse(records.subarray(20, 20 + records.readUInt32LE(12)).toString());
assert.ok(gltf.extensionsRequired.includes('EXT_texture_webp'));
assert.equal(gltf.textures.length, 6);
assert.ok(gltf.images.every(({ mimeType }) => mimeType === 'image/webp'));
console.log('PASS profile budget: render loops pause while covered or hidden, wake on reveal or pointer demand, release observers, and remain within greeting/record asset budgets.');
