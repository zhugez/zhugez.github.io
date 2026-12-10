import * as THREE from 'three';

const FINISHES: Record<string, [number, number, number]> = {
  'Acoustic linen': [.50, .81, .24],
  'Graphite powdercoat': [.22, .50, .27],
  'Smoked veneer': [.27, .49, .18],
  'Veneer end grain': [.32, .54, .19],
  'Blackened steel': [.19, .38, .20],
  'Oatmeal weave': [.37, .64, .22],
  'Oatmeal seat': [.44, .71, .23],
  'Sisal rug': [.31, .62, .24],
  'Warm diffuser': [.91, .94, .14],
};

const ACCENT_FINISHES = new Set(['Fired orange wool', 'cushion_clay', 'clock_cap', 'pot_clay']);
const GRAIN = new Set(['Dark walnut, satin oil finish', 'Material.003', 'Material.034']);

export function createStudioFinishes(room: THREE.Object3D) {
  const materials = new Set<THREE.MeshStandardMaterial>();
  room.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
      if (material instanceof THREE.MeshStandardMaterial) materials.add(material);
    }
  });

  for (const material of materials) {
    if (!GRAIN.has(material.name) || !material.map) continue;
    material.onBeforeCompile = (shader) => {
      const map = THREE.ShaderChunk.map_fragment.replace('diffuseColor *= sampledDiffuseColor;', `
        float grain = dot(sampledDiffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
        diffuseColor *= vec4(vec3(grain), sampledDiffuseColor.a);
      `);
      shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', map);
    };
  }

  return (panel: THREE.Color, accent: THREE.Color, light: boolean) => {
    const srgb = THREE.SRGBColorSpace;
    const neutral = panel.getHSL({ h: 0, s: 0, l: 0 }, srgb);
    const signal = accent.getHSL({ h: 0, s: 0, l: 0 }, srgb);
    for (const material of materials) {
      const name = material.name;
      const plank = /^Smoked oak ([1-6])$/.exec(name);
      const trim = /^(?:Warm oak edges|Dark oak recess|lamp_brass)(?:\.\d+)?$/.test(name);
      const finish = FINISHES[name] ?? (trim ? FINISHES['Smoked veneer'] : undefined);
      if (finish) {
        material.color.setHSL(neutral.h, finish[2], finish[light ? 1 : 0], srgb);
        if (name === 'Warm diffuser') material.emissive.copy(material.color);
      } else if (plank) {
        material.color.setHSL(neutral.h, .21, (light ? .59 : .30) + (Number(plank[1]) - 3.5) * .012, srgb);
      } else if (ACCENT_FINISHES.has(name)) {
        material.color.setHSL(signal.h, Math.min(signal.s, .59), light ? .49 : .48, srgb);
      } else if (GRAIN.has(name)) {
        material.color.setHSL(neutral.h, .18, light ? .94 : .78, srgb);
      } else if (name === 'lamp_shade') {
        material.color.setHSL(neutral.h, .13, light ? .84 : .75, srgb);
      }
    }
  };
}

export function shellSign(model: THREE.Object3D) {
  return model.getObjectByName('acoustic_shell_sign')?.getWorldPosition(new THREE.Vector3());
}
