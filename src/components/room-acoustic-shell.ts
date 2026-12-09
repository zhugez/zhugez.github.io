import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const BACK = -1.88;
const END = 2;
const FLOOR = 0.037;
const CROWN = 2.731;
const WALL_THICKNESS = 0.145;

export function createAcousticShell(wallX: number) {
  const group = new THREE.Group();
  group.name = 'acoustic_shell';
  const plaster = new THREE.MeshStandardMaterial({ roughness: 0.83, side: THREE.DoubleSide });
  const lining = new THREE.MeshStandardMaterial({ roughness: 0.72, side: THREE.DoubleSide });
  const acoustic = new THREE.MeshStandardMaterial({ roughness: 0.84, vertexColors: true });
  const copper = new THREE.MeshStandardMaterial({ roughness: 0.51, metalness: 0.28, side: THREE.DoubleSide });

  function box(w: number, h: number, d: number, x: number, y: number, z: number, material: THREE.Material) {
    const mesh = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 1, 0.027), material);
    mesh.position.set(x, y, z);
    group.add(mesh);
  }
  box(6, CROWN + 0.44, 0.12, 0, (CROWN - 0.44) / 2, BACK - 0.06, plaster);
  box(5.93, 1.12, 0.028, -0.035, 0.12, BACK + 0.006, lining);
  box(5.85, 0.055, 0.51, -0.067, 2.68, -1.69, plaster);
  box(5.85, 0.028, 0.045, -0.067, 2.645, -1.447, copper);

  const crown = (z: number) => 2.5 - 0.75 * THREE.MathUtils.smoothstep(z, 0.9, END);
  const wall = (depth: number, material: THREE.Material, cap = false) => {
    const v: number[] = [];
    for (let i = 0; i < 48; i++) {
      const z = THREE.MathUtils.lerp(BACK, END, i / 48);
      const next = THREE.MathUtils.lerp(BACK, END, (i + 1) / 48);
      const a = [wallX + depth, cap ? crown(z) : FLOOR - 0.06, z];
      const b = [wallX + depth, cap ? crown(next) : FLOOR - 0.06, next];
      const c = [wallX + (cap ? 0 : depth), crown(next), next];
      const d = [wallX + (cap ? 0 : depth), crown(z), z];
      v.push(...a, ...b, ...c, ...a, ...c, ...d);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    geometry.computeVertexNormals();
    group.add(new THREE.Mesh(geometry, material));
  };
  wall(0, lining);
  wall(WALL_THICKNESS, plaster);
  wall(WALL_THICKNESS, copper, true);
  box(WALL_THICKNESS, crown(END) - FLOOR, 0.022, wallX + WALL_THICKNESS / 2, (crown(END) + FLOOR) / 2, END - 0.011, copper);

  const panels: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 22; i++) {
    const z = -1.755 + i * 0.159;
    const top = crown(z + 0.075) - 0.065;
    const bottom = Math.min(top - 0.28, 1.91 - 0.22 * Math.sin(i * 0.29));
    const geometry = new RoundedBoxGeometry(0.056, top - bottom, 0.142, 2, 0.027);
    geometry.translate(wallX - 0.022, (top + bottom) / 2, z);
    const color = new THREE.Color().setHex(i % 6 === 0 ? 0xd38461 : i % 2 === 0 ? 0x9c5c56 : 0xb16c5b);
    const colors = new Float32Array(geometry.getAttribute('position').count * 3);
    for (let k = 0; k < colors.length; k += 3) color.toArray(colors, k);
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    panels.push(geometry);
  }
  const panelGeometry = mergeGeometries(panels);
  panels.forEach((panel) => panel.dispose());
  if (!panelGeometry) throw new Error('The acoustic panels could not be built');
  group.add(new THREE.Mesh(panelGeometry, acoustic));

  function theme(light: boolean) {
    plaster.color.setHex(light ? 0xffedcd : 0xccac91);
    lining.color.setHex(light ? 0x745461 : 0x4d3547);
    acoustic.color.setHex(light ? 0xffffff : 0xdfbfa7);
    copper.color.setHex(light ? 0xb8795b : 0xa26352);
  }
  theme(false);

  const sign = new THREE.Object3D();
  sign.name = 'acoustic_shell_sign';
  sign.position.set(wallX - 0.045, 1.43, 0.72);
  group.add(sign);
  return { group, theme, mural: new THREE.Vector3(wallX - 0.016, 1.5, -0.71) };
}

export function shellSign(model: THREE.Object3D) {
  return model.getObjectByName('acoustic_shell_sign')?.getWorldPosition(new THREE.Vector3());
}
