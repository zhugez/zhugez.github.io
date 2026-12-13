import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { FURNITURE, PARTITIONS, WINGS, wingAt } from './house-layout';
import { POND, GROUND } from './feature-garden';
import { FLOOR } from './room-layout';
import type { RoomContext } from './room-feature';
import { paintSkyline, surface } from './room-harbor';

const oak = 0x986345, cedar = 0x583932, walnut = 0x35212a, cream = 0xffedce, gold = 0xe59a42;
const jade = 0x384947, mint = 0xb8b49d, rose = 0xb45139, ink = 0x172438, white = 0xfff9e8;
const half = Math.PI / 2;

export function buildHouse(ctx: RoomContext, glass: THREE.Material, villa: THREE.Group) {
  const home = new THREE.Group();
  ctx.world.add(home);
  home.add(villa);
  villa.visible = true;
  const group = () => {
    const child = new THREE.Group();
    home.add(child);
    return child;
  };
  const rear = group(), west = group(), east = group(), divider = group();
  const shade = surface(64, 64);
  const gradient = shade.g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, '#15081ded');
  gradient.addColorStop(.58, '#15081d88');
  gradient.addColorStop(1, '#15081d00');
  shade.g.fillStyle = gradient;
  shade.g.fillRect(0, 0, 64, 64);
  const materials = {
    solid: new THREE.MeshStandardMaterial({ roughness: .8 }),
    glow: new THREE.MeshBasicMaterial({ toneMapped: false }),
    shadow: new THREE.MeshBasicMaterial({ map: shade.map, transparent: true, depthWrite: false }),
  };
  const shapes = {
    box: new THREE.BoxGeometry(),
    soft: new RoundedBoxGeometry(1, 1, 1, 2, .16),
    drum: new THREE.CylinderGeometry(.5, .5, 1, 24),
    ball: new THREE.SphereGeometry(.5, 12, 8),
    shadow: new THREE.PlaneGeometry().rotateX(-half),
  };
  const batches = new Map<THREE.Group, Map<string, {
    geometry: THREE.BufferGeometry; material: THREE.Material; parts: [THREE.Matrix4, number][];
  }>>();
  let parent = home;
  const part = new THREE.Object3D();
  function put(color: number, x: number, y: number, z: number, w: number, h: number, d: number,
    shape: keyof typeof shapes = 'box', rx = 0, ry = 0, rz = 0, finish: keyof typeof materials = 'solid') {
    if (!batches.has(parent)) batches.set(parent, new Map());
    const list = batches.get(parent)!, key = shape + finish;
    if (!list.has(key)) list.set(key, { geometry: shapes[shape], material: materials[finish], parts: [] });
    part.position.set(x, y + FLOOR, z);
    part.scale.set(w, h, d);
    part.rotation.set(rx, ry, rz);
    part.updateMatrix();
    list.get(key)!.parts.push([part.matrix.clone(), color]);
  }
  const lit = (color: number, x: number, y: number, z: number, w: number, h: number, d: number, shape: 'box' | 'ball' | 'drum' = 'box') =>
    put(color, x, y, z, w, h, d, shape, 0, 0, 0, 'glow');
  const plant = (x: number, y: number, z: number, s: number) => {
    put(0xe58e6e, x, y + s * .18, z, s * .48, s * .36, s * .48, 'drum');
    put(cedar, x, y + s * .365, z, s * .43, .02, s * .43, 'drum');
    for (let i = 0; i < 11; i++) {
      const a = i * 2.4, r = s * (.05 + .017 * i);
      put([0x266751, 0x87b346, 0x46a879][i % 3], x + r * Math.sin(a), y + s * (.73 - i * .019), z + r * Math.cos(a),
        s * .16, s * .65, s * .08, 'ball', 0, a, -.15 - i * .09);
    }
  };
  const faucet = (x: number, y: number, z: number) => {
    put(gold, x, y + .16, z, .04, .32, .04, 'drum');
    put(gold, x, y + .32, z + .11, .04, .04, .26);
    put(gold, x, y + .28, z + .22, .045, .1, .045, 'drum');
  };
  for (const { x0, x1, z0, z1 } of WINGS) {
    put(cedar, (x0 + x1) / 2, -.11, (z0 + z1) / 2, x1 - x0, .18, z1 - z0);
    const n = Math.ceil((x1 - x0) / .18), dx = (x1 - x0) / n;
    for (let i = 0; i < n; i++) {
      put([0xbb8561, 0xb2784e, 0xa97550, 0xb58157][i % 4], x0 + dx * (i + .5), -.01, (z0 + z1) / 2, dx - .006, .02, z1 - z0);
    }
    put(oak, (x0 + x1) / 2, -.07, z1, x1 - x0, .14, .06);
    lit(0xffad51, (x0 + x1) / 2, -.15, z1, x1 - x0, .018, .04);
  }
  for (const r of Object.values(FURNITURE)) {
    put(0xffffff, (r.x0 + r.x1) / 2, .026, (r.z0 + r.z1) / 2, (r.x1 - r.x0) * 1.65, 1, (r.z1 - r.z0) * 1.65, 'shadow', 0, 0, 0, 'shadow');
  }
  PARTITIONS.forEach(({ x0, x1, z0, z1 }, i) => {
    parent = [rear, rear, west, east, divider][i] ?? home;
    const x = (x0 + x1) / 2, z = (z0 + z1) / 2, w = x1 - x0, d = z1 - z0;
    const h = i >= 5 ? .23 : 2.76;
    put([0x734737, jade, 0x485959, 0x65675c, 0xccaf89][i] ?? cedar, x, h / 2, z, w, h, d);
    put(oak, x, h, z, w + .026, .07, d + .026);
    put(cedar, x, .08, z, w + .024, .16, d + .024);
  });
  parent = rear;
  const window = (x: number, y: number, w: number, h: number) => {
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(w, h), glass);
    const uv = pane.geometry.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) {
      const u = uv.getX(i), v = uv.getY(i);
      uv.setXY(i, x < 0 ? u * .33 : .51 + u * .49, .15 + v * (x < 0 ? .38 : .56));
    }
    pane.position.set(x, y + FLOOR, -2.418);
    rear.add(pane);
    for (const k of [-1, 1]) put(cedar, x, y + k * h / 2, -2.36, w + .16, .09, .17);
    for (const k of [-.5, -.17, .17, .5]) put(walnut, x + k * w, y, -2.368, .052, h, .08);
  };
  window(-5.4, 1.83, 2.99, 1.28);
  window(6.26, 1.79, 2.5, 1.21);
  for (let i = 0; i < 26; i++) put(cedar, -7.02 + .125 * i, .63, -2.38, .1, 1.19, .09);
  for (let i = 0; i < 9; i++) for (let j = 0; j < 9; j++) {
    put([jade, 0x359295, 0x29888a][(i + j * 2) % 3], -9.66 + i * .29, .16 + j * .29, -2.404, .281, .281, .08);
  }
  put(gold, -8.54, 1.74, -2.318, 1.42, .06, 1.42, 'drum', half);
  put(0xffe0ad, -8.54, 1.74, -2.294, 1.36, .022, 1.36, 'drum', half, 0, 0, 'glow');
  put(0x9edce0, -8.54, 1.74, -2.26, 1.29, .05, 1.29, 'drum', half);
  for (const x of [-9.48, -7.61]) lit(0xffde97, x, 1.8, -2.28, .125, .72, .12, 'drum');

  parent = home;
  for (let i = 0; i < 8; i++) for (let j = 0; j < 15; j++) {
    put((i + j) % 2 ? 0xbbdcce : cream, -9.66 + i * .31, .007, -2.24 + j * .312, .305, .014, .307);
  }
  put(cream, -9.47, .46, .31, .61, .89, 1.53, 'soft');
  put(oak, -9.47, .91, .31, .63, .08, 1.55);
  put(white, -9.42, .99, .32, .47, .18, .66, 'drum');
  put(0x85b6bc, -9.42, 1.085, .32, .39, .01, .56, 'drum');
  faucet(-9.44, .96, -.08);
  plant(-9.44, .95, .84, .46);
  put(white, -7.52, .45, 1.69, .29, .9, .59, 'soft');
  put(white, -7.92, .24, 1.69, .72, .47, .57, 'drum');
  put(0xd9eced, -7.92, .5, 1.69, .73, .07, .57, 'drum');
  put(gold, -7.53, .91, 1.69, .1, .03, .1, 'drum');
  for (let i = 0; i < 3; i++) put([cream, rose, cream][i], -9.54, 1 + i * .095, -.28, .33, .095, .27, 'soft');
  parent = group();
  const tub = parent;
  put(white, -8.55, .305, -1.72, 2.15, .57, 1.12, 'soft');
  put(0xbdd0d3, -8.55, .599, -1.72, 1.94, .026, .94, 'soft');
  faucet(-9.15, .59, -2.2);
  parent = group();
  const water = parent;
  put(0x35d9d5, -8.55, .62, -1.72, 1.94, .025, .94, 'soft');
  for (let i = 0; i < 22; i++) put(white, -9.22 + .22 * Math.cos(i * 2.35), .64, -1.71 + .34 * Math.sin(i * 2), .16, .07 + .09 * Math.sin(i) ** 2, .15, 'ball');

  parent = home;
  put(0x834537, -5.42, .01, -.3, 2.95, .02, 3.6);
  for (let i = 0; i < 13; i++) {
    put(0xf5af74, -6.76 + .225 * i, .021, 1.28, .14, .004, .14, 'box', 0, .785);
  }
  put(cedar, -5.4, .23, -1.1, 2.08, .38, 2.57, 'soft');
  put(0x703137, -5.4, .58, -2.28, 2.23, 1.14, .19, 'soft');
  for (let i = 0; i < 7; i++) put(0xbb6260, -6.33 + .31 * i, .76, -2.16, .3, .8, .13, 'soft');
  put(cream, -5.4, .49, -1.03, 2.04, .32, 2.36, 'soft');
  for (const x of [-5.89, -4.91]) {
    put(white, x, .79, -1.78, .9, .28, .54, 'soft', .24);
    put(gold, x, .82, -1.49, .59, .38, .23, 'soft', -.24);
  }
  put(0x54634e, -5.4, .67, -.5, 2.12, .19, 1.55, 'soft');
  put(mint, -5.4, .78, -1.17, 2.1, .11, .24, 'soft');
  put(0xec7d48, -5.4, .77, -.04, 2.16, .09, .47, 'soft');
  for (let i = 0; i < 15; i++) put(cream, -6.39 + .14 * i, .817, -.04, .027, .007, .42);
  put(oak, -4.06, .48, 1.53, .62, .91, 1.54);
  for (let i = 0; i < 3; i++) {
    put(cedar, -4.38, .22 + i * .27, 1.53, .04, .255, 1.47);
    put(gold, -4.418, .22 + i * .27, 1.53, .04, .04, .38);
    put([rose, mint, cream][i], -4.1, .97 + i * .06, 1.89, .37, .055, .48, 'box', 0, i * .11);
  }
  plant(-4.05, .94, 1.09, .63);
  plant(-6.79, .03, 1.83, 1.29);
  put(cedar, -6.76, .35, -1.85, .56, .68, .6, 'soft');
  put(oak, -6.76, .69, -1.85, .58, .05, .62);
  parent = group();
  const lamp = parent;
  put(gold, -6.76, .9, -1.85, .06, .37, .06, 'drum');
  put(0x8e5a42, -6.76, 1.16, -1.85, .42, .4, .42, 'ball');
  parent = group();
  const light = parent;
  lit(0xffdc8a, -6.76, 1.16, -1.85, .44, .42, .44, 'ball');
  const bulb = new THREE.PointLight(0xffaa60, 3, 3.4);
  bulb.position.set(-6.76, 1.2, -1.85);
  light.add(bulb);

  parent = home;
  put(0x8ccabf, 4.24, 1.07, -1.98, 1, 2.13, .88, 'soft');
  for (const [y, h] of [[.39, .74], [1.46, 1.32]]) {
    put(0xc2dfcd, 4.24, y, -1.54, .985, h, .14, 'soft');
    put(gold, 4.59, y, -1.43, .048, .44, .07);
  }
  for (const [x, y, color] of [[4.03, 1.7, rose], [4.32, 1.42, gold], [4.12, 1.17, jade]]) {
    put(white, x, y, -1.46, .18, .21, .02, 'box', 0, 0, .15);
    put(color, x, y + .02, -1.445, .15, .14, .02, 'box', 0, 0, .15);
  }
  put(cedar, 7.16, .47, -2.02, 4.8, .91, .8);
  put(cream, 7.16, .96, -2.02, 4.84, .1, .84);
  put(jade, 9.22, .47, -.38, .69, .91, 2.45);
  put(cream, 9.22, .96, -.38, .75, .1, 2.45);
  for (let i = 0; i < 8; i++) {
    const x = 5.06 + i * .6;
    put(jade, x, .49, -1.608, .58, .8, .04);
    put(gold, x + .17, .78, -1.569, .14, .034, .05);
  }
  put(ink, 6.12, 1.018, -2, 1.05, .018, .62, 'soft');
  put(0x65aab4, 6.12, 1.029, -2, .92, .015, .52, 'soft');
  faucet(6.13, 1.015, -2.35);
  plant(5.12, 1.01, -2.06, .55);
  plant(9.21, .02, 1.75, 1.51);
  for (const y of [1.54, 2.1]) {
    put(oak, 8.5, y, -2.21, 1.83, .075, .44);
    lit(0xffce7b, 8.5, y - .046, -2.04, 1.72, .014, .04);
    for (let i = 0; i < 6; i++) {
      const h = .2 + (i % 3) * .064, x = 7.81 + i * .27;
      put([mint, cream, rose, gold, white, 0x247b9e][i], x, y + .04 + h / 2, -2.2, .19, h, .19, 'drum');
      put(cedar, x, y + .052 + h, -2.2, .2, .04, .2, 'drum');
    }
  }
  for (let i = 0; i < 6; i++) put(white, 9.18, 1.04 + .043 * i, -.57, .46, .044, .46, 'drum');
  put(jade, 9.16, 1.075, .28, .55, .13, .55, 'drum');
  for (let i = 0; i < 7; i++) put([gold, rose, 0xa4bf4b][i % 3], 9.16 + Math.sin(i) * .14, 1.18 + .09 * (i % 2), .28 + Math.cos(i) * .14, .18, .18, .18, 'ball');
  parent = group();
  const oven = parent;
  put(ink, 8.05, .47, -1.568, 1.02, .76, .1, 'soft');
  put(0x474658, 8.05, .39, -1.51, .88, .42, .02);
  put(gold, 8.05, .64, -1.466, .79, .04, .06);
  for (let i = 0; i < 4; i++) put(cream, 7.75 + .2 * i, .76, -1.497, .08, .05, .08, 'drum', half);
  put(ink, 8.05, 1.032, -1.98, 1.09, .045, .68);
  for (const x of [7.79, 8.31]) put(0x53606e, x, 1.066, -1.98, .44, .03, .44, 'drum');
  put(rose, 7.79, 1.21, -1.98, .37, .24, .37, 'drum');
  put(walnut, 7.79, 1.255, -1.98, .53, .038, .075);
  put(rose, 7.79, 1.34, -1.98, .4, .085, .4, 'ball');
  put(gold, 7.79, 1.395, -1.98, .09, .05, .09, 'drum');
  parent = group();
  const heat = parent;
  lit(0xff5728, 7.79, 1.085, -1.98, .41, .022, .41, 'drum');
  lit(0xff943e, 8.05, .39, -1.491, .85, .35, .02);
  for (const y of [.3, .42]) put(cedar, 8.05, y, -1.469, .87, .025, .03);
  heat.visible = false;

  parent = home;
  put(0xf4cc8f, 5.64, .009, .74, 3.22, .018, 2.68, 'soft');
  for (let i = 0; i < 19; i++) put(i % 2 ? 0xca6342 : 0xe8a967, 4.17 + .164 * i, .02, .74, .065, .004, 2.61);
  for (const [x, z, dx, dz] of [[5.64, -.115, 0, -1], [5.64, 1.595, 0, 1], [4.42, .74, -1, 0], [6.86, .74, 1, 0]]) {
    for (const a of [-.19, .19]) for (const b of [-.19, .19]) put(cedar, x + a, .25, z + b, .053, .49, .053);
    put(oak, x, .49, z, .55, .095, .55, 'soft');
    put(0xcb523b, x, .56, z, .5, .1, .5, 'soft');
    put(oak, x + dx * .24, .78, z + dz * .24, dx ? .065 : .54, .48, dz ? .065 : .54, 'soft');
  }
  for (const a of [-.73, .73]) for (const b of [-.37, .37]) put(cedar, 5.64 + a, .46, .74 + b, .09, .86, .09);
  parent = group();
  const table = parent;
  put(oak, 5.64, .89, .74, 1.85, .115, 1.1, 'soft');
  put(0x16716a, 5.64, .951, .74, .45, .012, 1.09);
  plant(5.64, .96, .74, .41);
  parent = group();
  const dinner = parent;
  for (const x of [5.07, 6.21]) {
    put(cream, x, .97, .74, .48, .033, .48, 'drum');
    put(0xf4bb62, x, .996, .74, .37, .024, .37, 'drum');
    for (let i = 0; i < 5; i++) put(i % 2 ? rose : jade, x + .1 * Math.sin(i * 2), 1.018, .74 + .1 * Math.cos(i * 2), .08, .035, .08, 'ball');
    put(white, x, 1.04, .37, .13, .17, .13, 'drum');
    put(cedar, x, 1.13, .37, .115, .01, .115, 'drum');
  }
  const kitchenLight = new THREE.PointLight(0xffac5a, 5.5, 4.7);
  kitchenLight.position.set(5.64, 2.04, .74);
  home.add(kitchenLight);
  parent = rear;
  for (const x of [5.21, 6.07]) {
    put(ink, x, 2.5, .74, .022, .62, .022);
    lit(0xffd991, x, 2.16, .74, .45, .38, .45, 'ball');
    put(cedar, x, 2.32, .74, .46, .21, .46, 'ball');
  }

  for (const [section, list] of batches) for (const { parts, geometry, material } of list.values()) {
    const mesh = new THREE.InstancedMesh(geometry, material, parts.length);
    const color = new THREE.Color();
    parts.forEach(([matrix, hex], i) => {
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, color.setHex(hex));
    });
    mesh.receiveShadow = material === materials.solid;
    section.add(mesh);
  }
  const toggle = (object: THREE.Group, label: string, state: THREE.Group, on: string, off: string, status: [string, string]) => {
    ctx.addTarget({ object, label, action: () => state.visible ? off : on, use() {
      state.visible = !state.visible;
      return state.visible ? status[0] : status[1];
    } });
  };
  toggle(lamp, 'Bedside lamp', light, 'Turn on the lamp', 'Turn off the lamp', ['On', 'Off']);
  toggle(tub, 'Bathtub', water, 'Fill the bath', 'Drain the bath', ['Bath filled', 'Bath drained']);
  toggle(oven, 'Oven', heat, 'Turn on the oven', 'Turn off the oven', ['Heating', 'Off']);
  toggle(table, 'Dining table', dinner, 'Serve dinner', 'Clear the table', ['Dinner is ready', 'Table cleared']);

  const city = surface(1920, 1080);
  let daylight: boolean | undefined;
  const skyline = new THREE.Mesh(new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ map: city.map, toneMapped: false }));
  home.add(skyline);
  const amber = surface(128, 128);
  const rays = amber.g.createRadialGradient(64, 64, 0, 64, 64, 64);
  rays.addColorStop(0, '#fff4d4');
  rays.addColorStop(.34, '#ffc87682');
  rays.addColorStop(1, '#ff873500');
  amber.g.fillStyle = rays;
  amber.g.fillRect(0, 0, 128, 128);
  const haze = new THREE.MeshBasicMaterial({ map: amber.map, transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, color: 0xffb368, opacity: .52 });
  const halo = new THREE.PlaneGeometry(1, 1);
  const pools = new THREE.Group();
  const wash = new THREE.InstancedMesh(halo, haze, 8);
  for (const [i, [x, y, z, w, d]] of [
    [-5.3, .06, 3.17, 4.6, .97], [4.89, .06, 3.1, 3, 1.05], [6.29, 3.3, -.15, 5.88, 4.1],
    [5.5, -.124, 8.82, 3, 1.51], [-6.9, -.119, 6.25, 4.05, 4], [7.69, -.117, 8.19, 2.35, 2.44],
    [-5.4, -.117, 4.2, 2.36, 1.69], [-6.3, 3.293, 1.1, 4.6, 2.1],
  ].entries()) {
    part.position.set(x, y, z);
    part.rotation.set(-half, 0, 0);
    part.scale.set(w, d, 1);
    part.updateMatrix();
    wash.setMatrixAt(i, part.matrix);
  }
  pools.add(wash);
  home.add(pools);
  for (const [x, y, z, w, h] of [
    [-6.87, 4.94, -2, 4, 3.5], [-1, 5.46, .14, 4, 2], [6.23, 5.26, .16, 3, 2],
    [6.22, 4.06, .53, 3, 1.68], [-5.6, 1.26, 2.94, 5, 3.5], [5.26, 1.23, 3, 4, 3.6],
    [-6.88, .63, 3.42, 1.94, 1.94], [-3.48, .6, 3.42, 1.93, 1.93], [7.95, .6, 3.4, 1.93, 1.93],
    [7.8, .26, 8.54, 2.16, 2.13], [-5.35, .23, 4.96, 1.8, 1.8], [-6.83, 2.04, 7.28, 2.86, 3.1],
  ]) {
    const panel = new THREE.Mesh(halo, haze);
    panel.position.set(x, y, z);
    panel.scale.set(w, h, 1);
    pools.add(panel);
  }
  const leaves = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1), materials.solid, 2100);
  const autumn = [0xef5618, 0xec9718, 0xbc3011, 0xe64012, 0xcb380e];
  const tint = new THREE.Color();
  for (let i = 0; i < leaves.count; i++) {
    const j = i % 10, a = j * 2.4, radius = 1.04 + j * .103, angle = i * .75487;
    const k = 1.42 * Math.sqrt((i * .618034) % 1);
    part.position.set(-7.1 + radius * Math.sin(a) + k * Math.sin(angle), 5.23 - j * .245 - .34 * k + .18 * Math.sin(i), 6.34 + radius * Math.cos(a) + k * Math.cos(angle));
    part.rotation.set(.55 * Math.sin(i * .4), angle, Math.sin(angle * 3) * .32);
    part.scale.set(.13 + .081 * Math.cos(i), .035, .13);
    part.updateMatrix();
    leaves.setMatrixAt(i, part.matrix);
    leaves.setColorAt(i, tint.setHex(autumn[Math.floor(i / 11) % autumn.length]));
  }
  home.add(leaves);
  const scales = new THREE.MeshBasicMaterial({ color: 0xffeed4 });
  const vermilion = new THREE.MeshBasicMaterial({ color: 0xff7026 });
  const koi = Array.from({ length: 6 }, (_, i) => {
    const fish = new THREE.Group();
    for (const [x, z, w, d, tone] of [[0, 0, .48, .148, i % 2], [.126, 0, .159, .137, 1], [-.01, .026, .14, .104, 1], [-.236, .041, .157, .085, 0], [-.236, -.041, .157, .085, 0]]) {
      const patch = new THREE.Mesh(shapes.ball, tone ? vermilion : scales);
      patch.position.set(x, tone ? .016 : 0, z);
      patch.scale.set(w, .059, d);
      fish.add(patch);
    }
    home.add(fish);
    return fish;
  });
  const shells = villa.children.map(object => ({ object, section: object.name.split('_')[0] }));
  villa.traverse(node => {
    if (!(node instanceof THREE.Mesh)) return;
    node.receiveShadow = true;
    if (node.material.name === 'Glass') node.material.depthWrite = false;
  });
  const warm = new THREE.PointLight(0xffb765, 9, 6);
  warm.position.set(-1.4, 5.14, .05);
  const fire = new THREE.PointLight(0xff842f, 5, 4);
  fire.position.set(6.22, 4.6, -.14);
  const spot = new THREE.PointLight(0xff943b, 10, 6);
  spot.position.set(-6.88, 1.26, 7.02);
  home.add(warm, fire, spot);
  return {
    home,
    frame(now: number, animate: boolean) {
      const close = pools.visible || Math.hypot(ctx.nav.x - POND.x, ctx.nav.z - POND.z) < 7;
      if (!close && koi[0].position.y !== 0) return false;
      koi.forEach((fish, i) => {
        const a = i * 2.4 + (animate ? now * (.00034 + i * .000021) : 0);
        const r = .59 + i * .182;
        fish.position.set(POND.x + Math.sin(a) * r, GROUND + .043, POND.z + Math.cos(a) * r * .85);
        fish.rotation.y = a;
      });
      return close && animate;
    },
    show(mode: string, upstairs: boolean, eye: THREE.Vector3) {
      const overview = !!mode, exterior = mode === 'roof';
      const high = mode === 'upper' || (!overview && upstairs);
      const { x, z } = ctx.nav;
      skyline.visible = exterior || high;
      if (skyline.visible) {
        if (daylight !== ctx.isLight()) {
          daylight = ctx.isLight();
          paintSkyline(city.g, daylight);
          city.map.needsUpdate = true;
        }
        const camera = ctx.camera;
        const perspective = camera instanceof THREE.PerspectiveCamera;
        const height = perspective ? 128 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) : (camera.top - camera.bottom) / camera.zoom;
        const aspect = perspective ? camera.aspect : camera.right / camera.top;
        const size = Math.max(height, height * aspect * 9 / 16);
        skyline.position.set(0, perspective ? (camera.view?.enabled ? -.09 * height : 0) : .265 * height, -64).applyQuaternion(camera.quaternion).add(eye);
        skyline.quaternion.copy(camera.quaternion);
        skyline.scale.set(size * 16 / 9, size, 1);
      }
      pools.visible = exterior;
      haze.opacity = ctx.isLight() ? .18 : .74;
      const outside = !overview && !upstairs && z > 5.2;
      for (const { object, section } of shells) {
        if (section === 'Penthouse') object.visible = exterior || outside;
        else if (section === 'Gallery') object.visible = exterior || outside || high;
        else if (section === 'Terrace' || section === 'Salon') object.visible = exterior || high || outside;
        else if (section === 'Maple') leaves.visible = object.visible = exterior || high || (!overview && (x > -4 || z > 7.5));
        else if (section === 'Steps') object.visible = overview || upstairs || x < 3.8 || x > 6.8 || z > 3.62;
      }
      warm.visible = fire.visible = exterior || high || outside;
      rear.visible = overview || z > -2.44;
      west.visible = overview || x > -9.8 && eye.x >= -9.8;
      east.visible = overview || x < 9.6 && eye.x <= 9.6;
      divider.visible = overview || wingAt(x, z) === 'bath' && eye.x < -7.22 || x > -7.22 && eye.x > -7.22;
    },
  };
}
