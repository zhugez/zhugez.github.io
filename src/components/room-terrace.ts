import * as THREE from 'three';

const STEP = 0.145;
const EDGES = [0.16, 0.40, 0.64];
const LEFT = -3;
const RIGHT = 2.821;
const BACK = -1.88;
const FRONT = 2;
const BASE = -4 * STEP;
const edgeAt = (x: number, z: number) => x - 0.055 * Math.cos(z * Math.PI / 4) ** 2;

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

  for (const r of [0.46, 0.62, 0.78, 0.94, 1]) {
    const point = (theta: number, radius: number) => [-1.46 + 1.48 * radius * Math.cos(theta), -3 * STEP + 0.002, 0.07 + 1.72 * radius * Math.sin(theta)];
    for (let i = 0; i < 64; i++) {
      const a = i * Math.PI / 32, b = a + Math.PI / 32;
      quad(4, point(a, r), point(b, r), point(b, r - 0.01), point(a, r - 0.01));
    }
  }

  const surfaces = materials.map((material, i) => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions[i], 3));
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.y = floor;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  });

  function theme(light: boolean) {
    carpet.color.setHex(light ? 0x803747 : 0x602736);
    tread.color.setHex(light ? 0xc77a58 : 0xa95740);
    stone.color.setHex(light ? 0xd3c5ae : 0x9c8674);
    riser.color.setHex(light ? 0x6a5149 : 0x422d31);
    brass.color.setHex(light ? 0xba8254 : 0xc78752);
  }
  theme(false);
  return { group, walkable: surfaces.slice(0, 3), theme, bottom: floor + BASE };
}
