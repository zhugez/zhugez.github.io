import * as THREE from 'three';

// A rim of light where a surface turns away from the camera. Dark cloth keeps its outline in a dark room.
function rimLight(material: THREE.MeshToonMaterial, color: { value: THREE.Color }) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.rimColor = color;
    shader.fragmentShader = 'uniform vec3 rimColor;\n' + shader.fragmentShader.replace('#include <opaque_fragment>', '\toutgoingLight += rimColor * pow(1.0 - saturate(dot(geometryNormal, geometryViewDir)), 3.0);\n#include <opaque_fragment>');
  };
  material.customProgramCacheKey = () => 'toon-rim';
}

export function toonify(root: THREE.Object3D, rim?: THREE.ColorRepresentation) {
  const ramp = new THREE.DataTexture(new Uint8Array([90, 170, 255]), 3, 1, THREE.RedFormat);
  ramp.needsUpdate = true;
  const rimColor = rim === undefined ? null : { value: new THREE.Color(rim) };
  root.traverse((node) => {
    if (!(node instanceof THREE.Mesh) || !(node.material instanceof THREE.MeshStandardMaterial)) return;
    const source = node.material;
    node.material = /^(shine|unlit)/.test(source.name)
      ? new THREE.MeshBasicMaterial({ color: source.color, map: source.map, transparent: source.transparent, alphaTest: source.alphaTest })
      : new THREE.MeshToonMaterial({ color: source.color, map: source.map, gradientMap: ramp, transparent: source.transparent, alphaTest: source.alphaTest });
    if (rimColor && node.material instanceof THREE.MeshToonMaterial) rimLight(node.material, rimColor);
    source.dispose();
  });
  return ramp;
}
