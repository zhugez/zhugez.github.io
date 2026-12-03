import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const bytes = readFileSync(new URL('../public/models/encore.glb', import.meta.url));
assert.equal(bytes.readUInt32LE(0), 0x46546c67);
const gltf = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString());
const parents = { character: null, body: 'character', head: 'body', arm_l: 'body', arm_r: 'body', leg_l: 'character', leg_r: 'character', tail_l: 'head', tail_r: 'head' };
for (const [name, parent] of Object.entries(parents)) {
  const index = gltf.nodes.findIndex(node => node.name === name);
  assert.ok(index >= 0, name);
  if (parent) assert.ok(gltf.nodes.find(node => node.name === parent).children.includes(index), name);
  assert.ok(!gltf.nodes[index].rotation || gltf.nodes[index].rotation.every((v, i) => Math.abs(v - (i === 3 ? 1 : 0)) < 1e-6), name);
}
assert.equal(gltf.meshes.length, 37);
assert.equal(gltf.nodes.filter(node => node.mesh !== undefined && node.skin !== undefined).length, 37);
assert.ok(gltf.skins.length > 0);
for (const skin of gltf.skins) {
  assert.equal(skin.joints.length, 9);
  assert.deepEqual(new Set(skin.joints.map(i => gltf.nodes[i].name)), new Set(Object.keys(parents)));
  const bind = gltf.accessors[skin.inverseBindMatrices];
  assert.equal(bind.count, 9);
  assert.equal(bind.type, 'MAT4');
  assert.equal(bind.componentType, 5126);
}
const usedSkins = new Set(gltf.nodes.filter(node => node.skin !== undefined).map(node => node.skin));
assert.equal(usedSkins.size, gltf.skins.length);
for (const index of usedSkins) assert.ok(Number.isInteger(index) && index >= 0 && index < gltf.skins.length);
for (const mesh of gltf.meshes) for (const primitive of mesh.primitives) {
  for (const attribute of ['POSITION', 'NORMAL', 'TEXCOORD_0', 'JOINTS_0', 'WEIGHTS_0']) assert.ok(attribute in primitive.attributes, attribute);
}
assert.ok(gltf.images.length > 0);
assert.ok(gltf.images.every(image => image.bufferView !== undefined && !image.uri));
assert.ok(bytes.length < 1000000);
console.log('PASS check-mascot: Encore mesh/skin contract, nine neutral pivots, embedded textures and compressed size');
