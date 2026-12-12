import * as THREE from 'three';

const ACCENT_FINISHES = new Set(['Fired orange wool', 'cushion_clay', 'clock_cap', 'pot_clay']);

const FINISHES = new Map<string, [number, number]>([
  ['Material.034', [0xa8546b, 0xbb6b80]],
  ['Acoustic linen', [0x344669, 0x4d6690]],
  ['Rose plaster', [0xc29b89, 0xf2d7bb]],
  ['Sand linen', [0xccaa83, 0xf1d6ae]],
  ['Wine seat', [0xb95455, 0xd67872]],
  ['Wine weave', [0x893a43, 0xb05451]],
  ['Sisal rug', [0xbb9e80, 0xe2c9ad]],
  ['Smoked veneer', [0x603934, 0x744934]],
]);

export function createStudioFinishes(room: THREE.Object3D) {
  const materials = new Set<THREE.MeshStandardMaterial>();
  room.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
      if (material instanceof THREE.MeshStandardMaterial) materials.add(material);
    }
  });

  const windowLight = { value: new THREE.Color() };
  const surfaces = new Map<THREE.MeshStandardMaterial, { dusk: THREE.Color; day: THREE.Color }>();
  const accents: THREE.MeshStandardMaterial[] = [];
  for (const material of materials) {
    const finish = FINISHES.get(material.name);
    if (finish) {
      surfaces.set(material, { dusk: new THREE.Color(finish[0]), day: new THREE.Color(finish[1]) });
    } else if (ACCENT_FINISHES.has(material.name)) accents.push(material);
    else if (Array.isArray(material.userData.day_color)) {
      surfaces.set(material, { dusk: material.color.clone(), day: new THREE.Color().fromArray(material.userData.day_color) });
    }
    const name = material.name;
    const plank = name.startsWith('Smoked oak ');
    const wood = plank || name === 'Smoked veneer' || name === 'Veneer end grain';
    const rug = name === 'Sisal rug';
    if (wood || rug) {
      material.onBeforeCompile = (shader) => {
        if (plank) shader.uniforms.windowLight = windowLight;
        shader.vertexShader = 'varying vec2 finishUV;\n' + shader.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\nfinishUV = uv;');
        const pattern = rug ? `
          float band = mod(finishUV.y + 1.95, .54);
          float aa = max(fwidth(finishUV.y), .001);
          float stripe = 1.0 - smoothstep(.055-aa, .055+aa, abs(band-.14));
          diffuseColor.rgb *= mix(.86, 1.14, stripe);
        ` : `
          float ring = finishUV.x * 82.0 + 2.2 * sin(finishUV.y * 2.7 + finishUV.x * 11.0);
          float contrast = 1.0 - smoothstep(.7, 3.0, fwidth(ring));
          diffuseColor.rgb *= 1.0 + .105 * contrast * sin(ring + .4 * sin(ring * .43));
        ` + (plank ? `
          vec2 p = finishUV - vec2(0., 1.);
          float edge = min(min(p.x + 3.51, 3.31 - p.x), p.y + 2.44);
          diffuseColor.rgb *= mix(.34, .95, smoothstep(0., .95, edge));
          vec2 pane = vec2(p.x + 2.4 - (p.y + 2.44) * .73, p.y + 1.36);
          float frame = smoothstep(.00, .08, abs(fract(pane.x / .68 + .5) - .5));
          float sun = (1. - smoothstep(.9, 1.16, abs(pane.x))) * (1. - smoothstep(.6, 1.55, abs(pane.y)));
          diffuseColor.rgb += windowLight * sun * frame;
        ` : '');
        shader.fragmentShader = 'uniform vec3 windowLight;\nvarying vec2 finishUV;\n' + shader.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n' + pattern);
      };
      material.customProgramCacheKey = () => rug ? 'studio-weave' : plank ? 'studio-plank' : 'studio-grain';
    }
  }

  return (accent: THREE.Color, light: boolean) => {
    windowLight.value.setHex(light ? 0xc8a067 : 0x526596);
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
