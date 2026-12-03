import * as THREE from 'three';

/** rim: light on the edge that turns away from the camera. outline: width in metres of a dark hull behind each lit mesh.
 *  ramp: the light levels of the cel bands, dark to bright, 0 to 255. Two levels give the hard shadow edge of anime. */
export type ToonLook = { rim?: THREE.ColorRepresentation; outline?: number; ramp?: number[] };

// Dark cloth keeps its outline in a dark room.
function rimLight(material: THREE.MeshToonMaterial, color: { value: THREE.Color }) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.rimColor = color;
    shader.fragmentShader = 'uniform vec3 rimColor;\n' + shader.fragmentShader.replace('#include <opaque_fragment>', '\toutgoingLight += rimColor * pow(1.0 - saturate(dot(geometryNormal, geometryViewDir)), 3.0);\n#include <opaque_fragment>');
  };
  material.customProgramCacheKey = () => 'toon-rim';
}

// The ink line of cel animation: the same mesh again, pushed out along its normals, with only its back faces drawn.
function hull(mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshToonMaterial>, width: { value: number }) {
  // Skin gets a warm brown line, as in cel animation: a black line around a face reads as a mask.
  const ink = /^skin/.test(mesh.material.name) ? new THREE.Color(0x6b3f33) : mesh.material.map ? new THREE.Color(0x0b0b10) : mesh.material.color.clone().multiplyScalar(0.32);
  const material = new THREE.MeshBasicMaterial({ color: ink, side: THREE.BackSide });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.hullWidth = width;
    shader.vertexShader = 'uniform float hullWidth;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n\ttransformed += normalize(normal) * hullWidth;');
  };
  material.customProgramCacheKey = () => 'toon-hull';
  const copy = mesh instanceof THREE.SkinnedMesh ? new THREE.SkinnedMesh(mesh.geometry, material) : new THREE.Mesh(mesh.geometry, material);
  if (copy instanceof THREE.SkinnedMesh && mesh instanceof THREE.SkinnedMesh) copy.bind(mesh.skeleton, mesh.bindMatrix);
  copy.name = `${mesh.name}_outline`;
  copy.position.copy(mesh.position);
  copy.quaternion.copy(mesh.quaternion);
  copy.scale.copy(mesh.scale);
  copy.frustumCulled = mesh.frustumCulled;
  copy.raycast = () => {};
  mesh.parent?.add(copy);
}

export function toonify(root: THREE.Object3D, look: ToonLook = {}) {
  const levels = look.ramp ?? [90, 170, 255];
  const ramp = new THREE.DataTexture(new Uint8Array(levels), levels.length, 1, THREE.RedFormat);
  ramp.needsUpdate = true;
  const rimColor = look.rim === undefined ? null : { value: new THREE.Color(look.rim) };
  const lit: THREE.Mesh<THREE.BufferGeometry, THREE.MeshToonMaterial>[] = [];
  root.traverse((node) => {
    if (!(node instanceof THREE.Mesh) || !(node.material instanceof THREE.MeshStandardMaterial)) return;
    const source = node.material;
    const base = { name: source.name, color: source.color, map: source.map, transparent: source.transparent, alphaTest: source.alphaTest, side: source.side };
    // Materials named shine*, unlit* or glow* keep their own colour. glow* adds its light to what is behind it: a highlight on an eye.
    node.material = /^(shine|unlit|glow)/.test(source.name) ? new THREE.MeshBasicMaterial(base) : new THREE.MeshToonMaterial({ ...base, gradientMap: ramp });
    if (/^glow/.test(source.name)) Object.assign(node.material, { blending: THREE.AdditiveBlending, transparent: true, depthWrite: false });
    if (node.material instanceof THREE.MeshToonMaterial) {
      if (rimColor) rimLight(node.material, rimColor);
      // A see-through surface gets no ink line: its hull would be a solid shape.
      if (!source.transparent && !source.alphaTest) lit.push(node as THREE.Mesh<THREE.BufferGeometry, THREE.MeshToonMaterial>);
    }
    source.dispose();
  });
  if (look.outline) {
    const width = { value: look.outline };
    lit.forEach((mesh) => hull(mesh, width));
  }
  return ramp;
}
