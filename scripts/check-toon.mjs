import assert from 'node:assert/strict';
import * as THREE from 'three';
import { toonify } from '../src/components/toon.ts';

const root = new THREE.Group();
const map = new THREE.Texture(), alphaMap = new THREE.Texture();
const opaque = new THREE.SkinnedMesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({ name: 'skin_face', side: THREE.DoubleSide }));
opaque.name = 'face';
const bone = new THREE.Bone();
opaque.add(bone);
opaque.bind(new THREE.Skeleton([bone]));
root.add(opaque);
for (const [name, alphaTest] of [['face_brow', 0], ['shine_eye', 0], ['eye_iris', 0.5]]) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshStandardMaterial({ name, map, alphaMap, transparent: !alphaTest, alphaTest, opacity: 0.7, side: THREE.DoubleSide, depthWrite: !!alphaTest }));
  mesh.name = name;
  root.add(mesh);
}
toonify(root, { outline: 0.0026 });
for (const name of ['face_brow', 'shine_eye', 'eye_iris']) {
  const mesh = root.getObjectByName(name), material = mesh.material;
  assert.equal(material.name, name);
  assert.equal(material.map, map);
  assert.equal(material.alphaMap, alphaMap);
  assert.equal(material.transparent, name !== 'eye_iris');
  assert.equal(material.alphaTest, name === 'eye_iris' ? 0.5 : 0);
  assert.equal(material.opacity, 0.7);
  assert.equal(material.side, THREE.DoubleSide);
  assert.equal(material.depthWrite, name === 'eye_iris');
  assert.equal(material.type, name === 'shine_eye' ? 'MeshBasicMaterial' : 'MeshToonMaterial');
  assert.equal(root.getObjectByName(name + '_outline'), undefined, 'alpha layers must not acquire opaque hulls');
}
const hull = root.getObjectByName('face_outline');
assert.ok(hull instanceof THREE.SkinnedMesh);
assert.equal(hull.skeleton, opaque.skeleton);
assert.equal(hull.geometry, opaque.geometry);
assert.equal(opaque.material.side, THREE.DoubleSide);
console.log('PASS check-toon: alpha bindings, opacity, sides, depth writes, no opaque alpha hulls, bound skin hull');
