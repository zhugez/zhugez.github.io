import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const BACK = -1.88;
const END = 2;
const FLOOR = 0.037;
const CROWN = 2.731;
const FOLD = 1.73;

export function createAcousticShell(wallX: number) {
  const group = new THREE.Group();
  group.name = 'acoustic_shell';
  const plaster = new THREE.MeshStandardMaterial({ roughness: 0.83 });
  const lining = new THREE.MeshStandardMaterial({ roughness: 0.72 });
  const copper = new THREE.MeshStandardMaterial({ roughness: 0.51, metalness: 0.28 });
  const base = new THREE.MeshStandardMaterial({ roughness: 0.8 });
  const seam = new THREE.MeshBasicMaterial({ color: 0xffb57c });

  function box(w: number, h: number, d: number, x: number, y: number, z: number, material: THREE.Material) {
    const mesh = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 1, 0.04), material);
    mesh.position.set(x, y, z);
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  box(6, CROWN - FLOOR, 0.12, 0, (CROWN + FLOOR) / 2, BACK - 0.06, plaster);
  box(5.93, 0.77, 0.028, -0.035, 0.422, BACK + 0.006, lining);
  box(5.85, 0.055, 0.51, -0.067, 2.68, -1.69, plaster);
  box(5.85, 0.028, 0.045, -0.067, 2.645, -1.447, copper);
  box(6, 0.081, 4, 0, -0.015, 0, copper);
  box(5.88, 0.098, 3.88, 0, -0.092, 0, base);

  function wall(s: number, t: number, layer = 0) {
    const end = THREE.MathUtils.smoothstep(s, 0.6, 1);
    const height = THREE.MathUtils.lerp(CROWN - 0.025, 1.64, end) - 0.08 * (1 - s) ** 5;
    const y = THREE.MathUtils.lerp(FLOOR, height, t);
    const roll = Math.max(0, (y - FOLD) / (CROWN - FOLD));
    const reach = 0.35 + 1.04 * Math.sin(Math.PI * s) ** 1.2;
    return [wallX - reach * roll ** 2.2 + layer, y, THREE.MathUtils.lerp(BACK, END, s)] as const;
  }

  function skin(point: (s: number, t: number) => readonly [number, number, number], material: THREE.Material, rows = 14) {
    const columns = 56;
    const vertices: number[] = [], faces: number[] = [];
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= columns; i++) {
      vertices.push(...point(i / columns, j / rows));
      if (i < columns && j < rows) {
        const a = j * (columns + 1) + i, b = a + columns + 1;
        faces.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    geometry.setIndex(faces);
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  plaster.side = lining.side = copper.side = seam.side = THREE.DoubleSide;
  skin((s, t) => wall(s, t * 0.84), lining);
  skin((s, t) => wall(s, 0.84 + 0.16 * t), plaster, 8);
  skin((s, t) => wall(s, t, 0.145), plaster);
  skin((s, t) => wall(s, 1, 0.145 * t), copper, 1);
  skin((s, t) => wall(s, 0.829 + 0.012 * t, -0.012), seam, 1);

  const ribMaterial = new THREE.MeshStandardMaterial({ roughness: 0.73 });
  const ribs: THREE.BufferGeometry[] = [];
  for (let i = 2; i <= 21; i++) {
    const s = i / 23;
    const points = Array.from({ length: 10 }, (_, j) => {
      const [x, y, z] = wall(s, 0.72 + 0.276 * j / 9, -0.021);
      return new THREE.Vector3(x, y, z);
    });
    ribs.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 14, 0.022, 6));
  }
  const ribGeometry = mergeGeometries(ribs);
  ribs.forEach((geometry) => geometry.dispose());
  if (ribGeometry) group.add(new THREE.Mesh(ribGeometry, ribMaterial));

  const endCap = new THREE.Mesh(new THREE.PlaneGeometry(0.145, 1.64 - FLOOR), copper);
  endCap.position.set(wallX + 0.0725, (1.64 + FLOOR) / 2, END);
  group.add(endCap);

  function theme(light: boolean) {
    plaster.color.setHex(light ? 0xffe5bf : 0xe2b594);
    lining.color.setHex(light ? 0x527a73 : 0x254d49);
    ribMaterial.color.setHex(light ? 0xe7b787 : 0xaf784f);
    copper.color.setHex(light ? 0xb77954 : 0xa86548);
    base.color.setHex(light ? 0x584337 : 0x2c252b);
    seam.color.setHex(light ? 0xf4c796 : 0xffc493);
  }
  theme(false);

  const sign = new THREE.Object3D();
  sign.name = 'acoustic_shell_sign';
  sign.position.set(wallX - 0.045, 1.59, 0.37);
  group.add(sign);

  return {
    group,
    theme,
    mural: new THREE.Vector3(wallX - 0.016, 1.51, 1.43),
  };
}

export function shellSign(model: THREE.Object3D) {
  return model.getObjectByName('acoustic_shell_sign')?.getWorldPosition(new THREE.Vector3());
}
