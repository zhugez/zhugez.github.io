import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const BACK = -1.88;
const END = 2;
const FLOOR = 0.037;
const CROWN = 2.731;
const FOLD = 1.79;
const WALL_THICKNESS = 0.145;

export function createAcousticShell(wallX: number) {
  const group = new THREE.Group();
  group.name = 'acoustic_shell';
  const plaster = new THREE.MeshStandardMaterial({ roughness: 0.83 });
  const lining = new THREE.MeshStandardMaterial({ roughness: 0.72 });
  const copper = new THREE.MeshStandardMaterial({ roughness: 0.51, metalness: 0.28 });
  const base = new THREE.MeshStandardMaterial({ roughness: 0.8 });
  const maple = new THREE.MeshStandardMaterial({ roughness: 0.57 });
  const edge = new THREE.MeshStandardMaterial({ roughness: 0.65 });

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
    const top = THREE.MathUtils.lerp(2.27, 1.64, THREE.MathUtils.smoothstep(s, 0.73, 1));
    return [wallX + layer, THREE.MathUtils.lerp(FLOOR, top, t), THREE.MathUtils.lerp(BACK, END, s)] as const;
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
  plaster.side = lining.side = copper.side = THREE.DoubleSide;
  skin((s, t) => wall(s, t), lining, 1);
  skin((s, t) => wall(s, t, WALL_THICKNESS), plaster, 1);
  skin((s, t) => wall(s, 1, WALL_THICKNESS * t), copper, 1);

  const ribs: THREE.BufferGeometry[] = [];
  const veneers: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 15; i++) {
    const s = i / 14;
    const spread = Math.sin(Math.PI * (0.17 + 0.83 * s)) ** 1.15;
    const reach = 0.52 + 1.23 * spread;
    const crown = 2.37 + 0.56 * spread - 0.28 * s;
    const tip = wallX - reach;
    const root = FOLD - 0.19 * s ** 4;
    const plate = new THREE.Shape();
    plate.moveTo(wallX + 0.09, root);
    plate.bezierCurveTo(wallX + 0.09, crown - 0.49, wallX - 0.12, crown + 0.2, tip, crown);
    plate.lineTo(tip + 0.08, crown - 0.16);
    plate.bezierCurveTo(wallX - 0.25, crown - 0.02, wallX - 0.14, crown - 0.56, wallX - 0.045, root);
    plate.closePath();

    const ribZ = -1.73 + s * 3.48;
    const blade = new THREE.ExtrudeGeometry(plate, { depth: 0.133, curveSegments: 16, bevelEnabled: true, bevelThickness: 0.013, bevelSize: 0.013, bevelSegments: 1 });
    ribs.push(blade.translate(0, 0, ribZ));
    const veneer = new THREE.ShapeGeometry(plate, 16);
    veneers.push(veneer.translate(0, 0, ribZ + 0.147));
  }
  for (const [parts, material, name] of [[ribs, edge, 'canopy_ribs'], [veneers, maple, 'canopy_veneers']] as const) {
    const geometry = mergeGeometries(parts);
    parts.forEach((part) => part.dispose());
    if (!geometry) throw new Error('The acoustic canopy could not be built');
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    group.add(mesh);
  }

  const endCap = new THREE.Mesh(new THREE.PlaneGeometry(WALL_THICKNESS, 1.64 - FLOOR), copper);
  endCap.position.set(wallX + WALL_THICKNESS / 2, (1.64 + FLOOR) / 2, END);
  group.add(endCap);

  function theme(light: boolean) {
    plaster.color.setHex(light ? 0xffe5bf : 0xc8a889);
    lining.color.setHex(light ? 0x587d74 : 0x233e3c);
    maple.color.setHex(light ? 0xe7be89 : 0xc99462);
    edge.color.setHex(light ? 0xa05c37 : 0x7b442c);
    copper.color.setHex(light ? 0xb77954 : 0xa86548);
    base.color.setHex(light ? 0x584337 : 0x2c252b);
  }
  theme(false);

  const sign = new THREE.Object3D();
  sign.name = 'acoustic_shell_sign';
  sign.position.set(wallX - 0.045, 1.36, 1.03);
  group.add(sign);

  return {
    group,
    theme,
    mural: new THREE.Vector3(wallX - 0.016, 1.53, -0.59),
  };
}

export function shellSign(model: THREE.Object3D) {
  return model.getObjectByName('acoustic_shell_sign')?.getWorldPosition(new THREE.Vector3());
}
