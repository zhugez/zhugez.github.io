import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const STEP = 0.145;
const EDGES = [0.27, 0.49, 0.71];
const LEFT = -3;
const RIGHT = 2.821;
const BACK = -1.88;
const FRONT = 2;
const BASE = -4 * STEP;
export const STAGE = { x0: 0.97, x1: 2.821, z0: 0.995, z1: 1.968, height: 0.145 };
export const DECK_SLIDE = { x: -0.02, z: 2.71 };
const mouthAt = (z: number) => 1.62 + 0.83 * (z - STAGE.z0);
const piers = [[STAGE.z0 + 0.012, STAGE.z0 + 0.147], [STAGE.z1 - 0.126, STAGE.z1]];
export const ALCOVE_PIERS = piers.map(([z0, z1]) => ({ x0: mouthAt(z0), x1: STAGE.x1, z0, z1 }));
const edgeAt = (x: number, z: number) => x - 0.22 * Math.cos((z - 0.38) * Math.PI / 4) ** 2;

export function terraceOffset(x: number, z: number) {
  if (x >= STAGE.x0 && x <= STAGE.x1 && z >= STAGE.z0 && z <= STAGE.z1) return STAGE.height;
  for (let i = 0; i < EDGES.length; i++) {
    if (x < edgeAt(EDGES[i], z)) return (i - EDGES.length) * STEP;
  }
  return 0;
}

export function makeTerrace(floor: number) {
  const group = new THREE.Group();
  group.name = 'listening_terrace';
  const materials = Array.from({ length: 7 }, () => new THREE.MeshStandardMaterial({ roughness: 0.79, side: THREE.DoubleSide }));
  const [carpet, tread, stone, riser, brass, plaster, reveal] = materials;
  const felt = new THREE.MeshStandardMaterial({ roughness: 0.95 });
  brass.metalness = 0.29;
  const positions = materials.map((): number[] => []);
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

  const profile = (outer: boolean) => {
    const [left, right] = piers;
    const a = left[outer ? 0 : 1], b = right[outer ? 1 : 0];
    const points = [[a, STAGE.height], [a, 1.15]];
    const radius = outer ? 0.59 : 0.436;
    const rise = outer ? 0.94 : 0.75;
    for (let i = 0; i <= 40; i++) {
      const theta = i * Math.PI / 40;
      points.push([1.378 - radius * Math.cos(theta), 1.50 + rise * Math.sin(theta)]);
    }
    return [...points, [b, 1.15], [b, STAGE.height]];
  };
  const vault = new THREE.Group();
  vault.name = 'listening_vault';
  group.add(vault);
  const outside = profile(true), inside = profile(false);
  const at = ([z, y]: number[], rear: boolean) => [rear ? STAGE.x1 : mouthAt(z), y, z];
  for (let i = 1; i < inside.length; i++) {
    const a = outside[i - 1], b = outside[i], c = inside[i], d = inside[i - 1];
    quad(5, at(a, false), at(a, true), at(b, true), at(b, false));
    quad(5, at(a, false), at(b, false), at(c, false), at(d, false));
    quad(6, at(d, false), at(c, false), at(c, true), at(d, true));
  }
  const rear = new THREE.Shape(inside.map(([z, y]) => new THREE.Vector2(z, y)));
  const backing = new THREE.Mesh(new THREE.ShapeGeometry(rear).rotateY(-Math.PI / 2), felt);
  backing.position.set(STAGE.x1 - 0.007, floor, 0);
  backing.receiveShadow = true;
  vault.add(backing);

  const surfaces = positions.map((vertices, i) => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, materials[i]);
    mesh.position.y = floor;
    mesh.receiveShadow = true;
    (i >= 5 ? vault : group).add(mesh);
    return mesh;
  });

  const podiumWidth = STAGE.x1 - STAGE.x0, podiumDepth = STAGE.z1 - STAGE.z0;
  const podium = new THREE.Mesh(new THREE.BoxGeometry(podiumWidth, STAGE.height, podiumDepth), tread);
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
    plaster.color.setHex(light ? 0xe6b795 : 0xc59174);
    reveal.color.setHex(light ? 0x9b6149 : 0x6c4438);
    felt.color.setHex(light ? 0x52716c : 0x344b48);
  }
  theme(false);
  return { group, vault, walkable: [...surfaces.slice(0, 3), podium], theme, bottom: floor + BASE };
}
