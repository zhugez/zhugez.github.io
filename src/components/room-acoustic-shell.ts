import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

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

  const crown = (z: number) => 2.45 - 0.58 * THREE.MathUtils.smoothstep(z, 0.35, END);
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

  function theme(light: boolean) {
    plaster.color.setHex(light ? 0xffedcd : 0xd8b798);
    lining.color.setHex(light ? 0x9e8e7d : 0x615648);
    copper.color.setHex(light ? 0xb8795b : 0xa26352);
  }
  theme(false);

  const sign = new THREE.Object3D();
  sign.name = 'acoustic_shell_sign';
  sign.position.set(wallX - 0.045, 1.79, -0.47);
  group.add(sign);
  return { group, theme, mural: new THREE.Vector3(wallX - 0.016, 1.60, -1.49) };
}

export function shellSign(model: THREE.Object3D) {
  return model.getObjectByName('acoustic_shell_sign')?.getWorldPosition(new THREE.Vector3());
}
