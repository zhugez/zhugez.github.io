import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const STEP = 0.145;
const EDGES = [0.27, 0.49, 0.71];
const LEFT = -3;
const RIGHT = 2.821;
const BACK = -1.88;
const FRONT = 2;
const BASE = -4 * STEP;
export const STAGE = { x0: 0.83, x1: 2.805, z0: 1.015, z1: 1.96, height: 0.145 };
export const DECK_SLIDE = { x: -1.15, z: 2.67 };
const edgeAt = (x: number, z: number) => x - 0.22 * Math.cos((z - 0.38) * Math.PI / 4) ** 2;

export function terraceOffset(x: number, z: number) {
  for (let i = 0; i < EDGES.length; i++) {
    if (x < edgeAt(EDGES[i], z)) return (i - EDGES.length) * STEP;
  }
  return 0;
}

export function makeTerrace(floor: number) {
  const group = new THREE.Group();
  group.name = 'listening_terrace';
  const materials = Array.from({ length: 5 }, () => new THREE.MeshStandardMaterial({ roughness: 0.79, side: THREE.DoubleSide }));
  const [carpet, tread, stone, riser, brass] = materials;
  brass.metalness = 0.29;
  const positions = [...materials, tread].map((): number[] => []);
  const edges = [LEFT, ...EDGES, RIGHT];

  function quad(n: number, a: number[], b: number[], c: number[], d: number[]) {
    positions[n].push(...a, ...b, ...c, ...a, ...c, ...d);
  }

  for (let i = 0; i < edges.length - 1; i++) {
    const y = (i - 3) * STEP;
    const left = (z: number) => i === 0 ? LEFT : edgeAt(edges[i], z);
    const right = (z: number) => i === 3 ? RIGHT : edgeAt(edges[i + 1], z);
    for (let j = 0; j < 24; j++) {
      const z = THREE.MathUtils.lerp(BACK, FRONT, j / 24);
      const next = THREE.MathUtils.lerp(BACK, FRONT, (j + 1) / 24);
      const x0 = left(z), x1 = right(z), u0 = left(next), u1 = right(next);
      quad(i === 0 ? 0 : i === 3 ? 2 : 1, [x0, y, z], [u0, y, next], [u1, y, next], [x1, y, z]);
      const lower = i === 0 ? BASE : y - STEP;
      quad(3, [x0, lower, z], [u0, lower, next], [u0, y, next], [x0, y, z]);
      if (i > 0) quad(4, [x0 - 0.001, y - 0.029, z], [u0 - 0.001, y - 0.029, next], [u0 - 0.001, y - 0.013, next], [x0 - 0.001, y - 0.013, z]);
      if (i === 3) quad(3, [x1, BASE, z], [x1, y, z], [u1, y, next], [u1, BASE, next]);
    }
    for (const z of [BACK, FRONT]) {
      const x0 = left(z), x1 = right(z);
      quad(3, [x0, BASE, z], [x1, BASE, z], [x1, y, z], [x0, y, z]);
      quad(4, [x0, BASE + 0.026, z + (z === FRONT ? 0.002 : -0.002)], [x1, BASE + 0.026, z + (z === FRONT ? 0.002 : -0.002)], [x1, BASE + 0.046, z + (z === FRONT ? 0.002 : -0.002)], [x0, BASE + 0.046, z + (z === FRONT ? 0.002 : -0.002)]);
    }
  }

  for (let i = 0; i < 16; i++) {
    const t = i / 15;
    const x = 1.58 + t * 1.16;
    const z = STAGE.z0 + 0.09 + t * t * 0.22;
    const y = STAGE.height;
    const h = 0.34 + 0.89 * THREE.MathUtils.smoothstep(t, 0, 0.9);
    const a = x - 0.022, b = x + 0.022, c = z + 0.082;
    quad(5, [a, y, c], [b, y, c], [b, y + h, c], [a, y + h, c]);
    quad(5, [b, y, z], [a, y, z], [a, y + h, z], [b, y + h, z]);
    quad(5, [a, y, z], [a, y, c], [a, y + h, c], [a, y + h, z]);
    quad(5, [b, y, c], [b, y, z], [b, y + h, z], [b, y + h, c]);
    quad(5, [a, y + h, c], [b, y + h, c], [b, y + h, z], [a, y + h, z]);
  }

  const surfaces = positions.map((vertices, i) => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, materials[i] ?? tread);
    mesh.position.y = floor;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  });

  const podiumWidth = STAGE.x1 - STAGE.x0, podiumDepth = STAGE.z1 - STAGE.z0;
  const podium = new THREE.Mesh(new RoundedBoxGeometry(podiumWidth, STAGE.height, podiumDepth, 2, 0.07), tread);
  podium.position.set((STAGE.x0 + STAGE.x1) / 2, floor + STAGE.height / 2, (STAGE.z0 + STAGE.z1) / 2);
  podium.receiveShadow = true;
  const rim = new THREE.Mesh(new RoundedBoxGeometry(podiumWidth + 0.005, 0.035, podiumDepth + 0.005, 2, 0.016), brass);
  rim.position.copy(podium.position).y = floor + STAGE.height - 0.032;
  group.add(podium, rim);

  function theme(light: boolean) {
    carpet.color.setHex(light ? 0x9e6352 : 0x6d4137);
    tread.color.setHex(light ? 0xd7a975 : 0xb88855);
    stone.color.setHex(light ? 0xdbd2bf : 0xa69c88);
    riser.color.setHex(light ? 0x765441 : 0x4a342a);
    brass.color.setHex(light ? 0xba8a5b : 0xc39a68);
  }
  theme(false);
  return { group, walkable: surfaces.slice(0, 3), theme, bottom: floor + BASE };
}
