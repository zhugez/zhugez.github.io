import * as THREE from 'three';

const FINISHES: Record<string, [number, number, number]> = {
  'Acoustic linen': [.52, .82, .078],
  'Graphite powdercoat': [.21, .31, .075],
  'Smoked veneer': [.25, .36, .07],
  'Veneer end grain': [.46, .60, .08],
  'Blackened steel': [.16, .24, .055],
  'Oatmeal weave': [.61, .75, .055],
  'Oatmeal seat': [.67, .81, .05],
  'Sisal rug': [.41, .48, .065],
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
      continue;
    }
    if (!GRAIN.has(name) || !material.map) continue;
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
        material.color.setHSL(neutral.h, .068, (light ? .58 : .34) + (Number(plank[1]) - 3.5) * .006, srgb);
      } else if (ACCENT_FINISHES.has(name)) {
        material.color.setHSL(signal.h, Math.min(signal.s, .43), light ? .47 : .38, srgb);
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
