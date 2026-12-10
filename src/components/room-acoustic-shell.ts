import * as THREE from 'three';

const ACCENT_FINISHES = new Set(['Fired orange wool', 'cushion_clay', 'clock_cap', 'pot_clay']);

export function createStudioFinishes(room: THREE.Object3D) {
  const materials = new Set<THREE.MeshStandardMaterial>();
  room.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
      if (material instanceof THREE.MeshStandardMaterial) materials.add(material);
    }
  });

  const surfaces = new Map<THREE.MeshStandardMaterial, { dusk: THREE.Color; day: THREE.Color }>();
  const accents: THREE.MeshStandardMaterial[] = [];
  for (const material of materials) {
    if (material.name === 'Material.034') {
      surfaces.set(material, { dusk: new THREE.Color(0xa8546b), day: new THREE.Color(0xbb6b80) });
    } else if (ACCENT_FINISHES.has(material.name)) accents.push(material);
    else if (Array.isArray(material.userData.day_color)) {
      surfaces.set(material, { dusk: material.color.clone(), day: new THREE.Color().fromArray(material.userData.day_color) });
    }
    const name = material.name;
    const wood = /^(?:Smoked oak [1-6]|Smoked veneer|Veneer end grain)$/.test(name);
    const rug = name === 'Sisal rug';
    if (wood || rug) {
      material.onBeforeCompile = (shader) => {
        shader.vertexShader = 'varying vec2 finishUV;\n' + shader.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\nfinishUV = uv;');
        const pattern = rug ? `
          float band = mod(finishUV.y + 1.95, .54);
          float aa = max(fwidth(finishUV.y), .001);
          float stripe = 1.0 - smoothstep(.055-aa, .055+aa, abs(band-.14));
          diffuseColor.rgb *= mix(.77, 1.72, stripe);
        ` : `
          float ring = finishUV.x * 82.0 + 2.2 * sin(finishUV.y * 2.7 + finishUV.x * 11.0);
          float contrast = 1.0 - smoothstep(.7, 3.0, fwidth(ring));
          diffuseColor.rgb *= 1.0 + .065 * contrast * sin(ring + .4 * sin(ring * .43));
        `;
        shader.fragmentShader = 'varying vec2 finishUV;\n' + shader.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n' + pattern);
      };
      material.customProgramCacheKey = () => rug ? 'studio-weave' : 'studio-grain';
    }
  }

  return (accent: THREE.Color, light: boolean) => {
    for (const [material, colors] of surfaces) {
      material.color.copy(light ? colors.day : colors.dusk);
      if (material.name === 'Warm diffuser') material.emissive.copy(material.color);
    }
    const srgb = THREE.SRGBColorSpace;
    const { h, s } = accent.getHSL({ h: 0, s: 0, l: 0 }, srgb);
    for (const material of accents) material.color.setHSL(h, Math.min(s, .55), light ? .48 : .40, srgb);
  };
}

export function shellSign(model: THREE.Object3D) {
  return model.getObjectByName('acoustic_shell_sign')?.getWorldPosition(new THREE.Vector3());
}
