import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { paintHarbor, surface } from './room-harbor.ts';
import { FLOOR } from './room-layout.ts';

function rugMap() {
  const { g, map } = surface(768, 1024);
  g.fillStyle = '#251e3b';
  g.fillRect(0, 0, 768, 1024);
  g.lineWidth = 34;
  for (const [x, y] of [[0, 240], [768, 784]]) {
    for (let i = 0; i < 8; i++) {
      g.strokeStyle = ['#e2794b', '#ebac69', '#f1cc96', '#9d3943'][Math.floor(i / 2)];
      g.beginPath();
      g.arc(x, y, 128 + i * 49, 0, Math.PI * 2);
      g.stroke();
    }
  }
  g.fillStyle = '#eb9861';
  for (const [x, y] of [[140, 850], [628, 174]]) {
    g.beginPath();
    g.arc(x, y, 84, 0, Math.PI * 2);
    g.fill();
  }
  g.lineWidth = 13;
  g.strokeStyle = '#d6a174';
  g.strokeRect(9, 9, 750, 1006);
  g.fillStyle = '#28132855';
  for (let y = 0; y < 1024; y += 4) g.fillRect(0, y, 768, 1);
  return map;
}

function lampMap() {
  const { g, map } = surface(64, 256);
  const paper = g.createLinearGradient(0, 0, 0, 256);
  paper.addColorStop(0, '#c14c28');
  paper.addColorStop(.5, '#fff2bd');
  paper.addColorStop(1, '#ff853e');
  g.fillStyle = paper;
  g.fillRect(0, 0, 64, 256);
  g.fillStyle = '#7a2d2245';
  for (let y = 0; y < 256; y += 12) g.fillRect(0, y, 64, 2);
  return map;
}

export function furnishLoft(model: THREE.Object3D, floor: THREE.Object3D) {
  const shell = model.getObjectByName('acoustic_shell')!;
  const back = shell.getObjectByName('wall_back')!;
  const right = shell.getObjectByName('wall_right')!;
  const left = shell.getObjectByName('wall_left')!;
  const roof = shell.getObjectByName('studio_ceiling')!;
  const timber = new THREE.MeshStandardMaterial({ color: 0x8c5034 });
  const walnut = new THREE.MeshStandardMaterial({ color: 0x3b2030 });
  const ink = new THREE.MeshStandardMaterial({ color: 0x111325, roughness: .46 });
  const brass = new THREE.MeshStandardMaterial({ color: 0xd59956, metalness: .45, roughness: .36 });
  const strip = new THREE.MeshBasicMaterial({ color: 0xffcf8b, toneMapped: false });
  const moss = new THREE.MeshStandardMaterial({ color: 0x459271 });
  const leaf = new THREE.MeshStandardMaterial({ color: 0x9aba67 });
  const cube = new THREE.BoxGeometry();
  const plane = new THREE.PlaneGeometry();
  const sphere = new THREE.SphereGeometry(1, 20, 12);
  const foliage = new THREE.SphereGeometry(1, 8, 5);
  const disc = new THREE.CylinderGeometry(1, 1, 1, 48).rotateZ(Math.PI / 2);
  function put(parent: THREE.Object3D, mat: THREE.Material, x: number, y: number, z: number, w: number, h: number, d: number, geometry: THREE.BufferGeometry = cube) {
    const mesh = new THREE.Mesh(geometry, mat);
    mesh.scale.set(w, h, d);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }

  const soft = surface(128, 128);
  const gradient = soft.g.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [r, alpha] of [[0, 1], [.22, .57], [.52, .18], [1, 0]]) gradient.addColorStop(r, `rgba(255,255,255,${alpha})`);
  soft.g.fillStyle = gradient;
  soft.g.fillRect(0, 0, 128, 128);
  const bloom = (color: number) => new THREE.MeshBasicMaterial({
    map: soft.map, color, transparent: true, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending,
  });
  const amber = bloom(0xff8538), blue = bloom(0x7961fe);
  const shadow = new THREE.MeshBasicMaterial({ map: soft.map, color: 0x12091c, transparent: true, depthWrite: false });
  for (const [x, z, w, d] of [[0, -1.85, 3.9, 2.3], [-1.55, .4, 2.1, 4.5], [3, .97, 2.2, 3.5], [1.95, -1.97, 3.3, 2.4], [-2.49, .12, 1.9, 2.5]]) {
    put(floor, shadow, x, FLOOR + .022, z, w, d, 1, plane).rotation.x = -Math.PI / 2;
  }
  put(floor, new THREE.MeshStandardMaterial({ map: rugMap(), roughness: 1 }), .89, FLOOR + .013, .78, 2.12, 2.82, 1, plane).rotation.x = -Math.PI / 2;
  for (const [x, z, w, d] of [[-2.41, .22, 2.6, 3.3], [2.56, .5, 1.42, 2.2], [-3.15, 1.92, 1.14, 1.2]]) {
    put(floor, amber, x, FLOOR + .025, z, w, d, 1, plane).rotation.x = -Math.PI / 2;
  }
  put(floor, walnut, -.1, -.045, 2.626, 7.14, .15, .032);
  put(floor, brass, -.1, .011, 2.644, 7.14, .012, .005);

  const panorama = surface(1536, 640);
  const glass = new THREE.MeshBasicMaterial({ map: panorama.map, toneMapped: false });
  back.getObjectByName('wall_back_Veneer_end_grain')!.visible = false;
  put(back, glass, -1.27, 1.55, -2.424, 4.36, 1.82, 1, plane).name = 'harbor_window';
  for (const x of [-3.445, -2.42, -1.03, .9]) {
    put(back, ink, x, 1.54, -2.397, .052, 1.86, .064);
    put(back, brass, x - .022, 1.54, -2.36, .006, 1.85, .01);
  }
  for (const y of [.62, 2.28]) put(back, ink, -1.27, y, -2.39, 4.4, .034, .055);
  put(back, timber, -1.28, .62, -2.31, 4.42, .09, .25);
  for (let i = 0; i < 35; i++) put(back, walnut, -3.39 + i * .124, .3, -2.39, .092, .55, .085);
  shell.getObjectByName('acoustic_shell_sign')!.position.set(-.038, 2.11, -2.32);
  put(back, ink, -.038, 2.11, -2.35, 1.37, .36, .04);
  put(back, brass, -.038, 1.931, -2.328, 1.37, .009, .015);
  for (const x of [-.64, .56]) put(back, ink, x, 2.37, -2.35, .025, .24, .03);

  for (const wall of [left, right]) {
    const side = wall === left ? 1 : -1;
    const x = side === 1 ? -3.51 : 3.31;
    put(wall, walnut, x - side * .06, 2.535, .08, .27, .31, 5.14);
    put(wall, timber, x - side * .077, 2.686, .08, .32, .072, 5.16);
    put(wall, strip, x + side * .055, 2.379, .08, .043, .017, 5.01);
    put(wall, walnut, x - side * .05, 1.35, 2.593, .23, 2.65, .106);
    for (let i = 0; i < 16; i++) {
      const z = 1.42 + i * .074;
      put(wall, timber, x + side * .018, 1.29, z, .06, 2.16, .044);
    }
    for (const z of [-1.65, .04, 1.79]) {
      put(wall, amber, x + side * .073, 2.35, z, 2.6, 1.86, 1, plane).rotation.y = side * Math.PI / 2;
    }
  }
  put(back, walnut, -.1, 2.56, -2.487, 7.17, .27, .3);
  put(back, timber, -.1, 2.692, -2.506, 7.18, .062, .33);
  put(back, strip, -.1, 2.422, -2.347, 6.68, .018, .02);
  for (let i = 0; i < 28; i++) put(roof, walnut, -3.42 + .246 * i, 2.657, .07, .212, .047, 5.1);
  for (const z of [-1.49, .57, 2.25]) {
    put(roof, ink, -.1, 2.606, z, 6.82, .06, .138);
    for (const x of [-2.89, -1.37, 1.15, 2.68]) put(roof, strip, x, 2.57, z, .52, .016, .064);
  }

  const spines = [0xd18d44, 0x3d6281, 0xc14d53, 0xe1ba86, 0x447472].map(color => new THREE.MeshStandardMaterial({ color }));
  for (let i = 0; i < 14; i++) {
    const h = .18 + (i * 17 % 5) * .022, z = -1.51 + i * .05;
    put(right, spines[i * 3 % spines.length], 3.147, 1.103 + h / 2, z, .19, h, .045);
    put(right, brass, 3.049, 1.13 + h / 2, z, .009, .017, .037);
  }
  for (let i = 0; i < 20; i++) {
    const z = -2.36 + i * .108;
    put(right, walnut, 3.294, .503, z, .046, .892, .102);
    put(right, timber, 3.264, .503, z, .023, .89, .055);
  }
  put(right, strip, 3.256, .96, -1.34, .02, .018, 2.13);
  put(right, amber, 3.15, .91, -1.34, 3.24, 1.5, 1, plane).rotation.y = -Math.PI / 2;
  for (const y of [1.95, 1.42]) {
    put(right, brass, 3.076, y, -.265, .49, .035, .035);
  }
  put(right, ink, 2.88, 1.68, -.265, .46, 1.166, .096);
  for (const x of [2.68, 3.08]) put(right, brass, x, 1.68, -.206, .012, 1.12, .014);
  const bars = new THREE.InstancedMesh(cube, strip, 19);
  bars.position.set(2.88, 1.68, -.21);
  right.add(bars);
  const matrix = new THREE.Matrix4();
  let last = -1;
  function meter(level: number) {
    if (level === last) return;
    last = level;
    for (let i = 0; i < bars.count; i++) {
      const width = .056 + .272 * Math.sin(i * .69 + level * 1.8) ** 4;
      bars.setMatrixAt(i, matrix.makeScale(width, .023, .024).setPosition(0, (i - 9) * .05, 0));
    }
    bars.instanceMatrix.needsUpdate = true;
  }
  meter(0);
  put(right, amber, 2.88, 1.69, -.185, 1.22, 2.19, 1, plane);

  const paper = new THREE.MeshStandardMaterial({ emissiveMap: lampMap(), emissive: 0xffffff, color: 0x492b2b, toneMapped: false });
  const lamps = new THREE.Group();
  lamps.name = 'room_pendants';
  const halo = new THREE.Group();
  model.add(lamps, halo);
  for (const [x, z, y, size] of [[-2.82, .23, 1.92, .284], [-2.16, .64, 2.185, .175], [-2.14, -.01, 2.28, .12]]) {
    put(lamps, ink, x, (2.685 + y) / 2, z, .011, 2.685 - y, .011);
    put(lamps, brass, x, y + size * .72, z, .086, .068, .086);
    put(lamps, paper, x, y, z, size, size * .72, size, sphere);
    put(halo, amber, x, y, z + size * .54, size * 3.2, size * 3.2, 1, plane);
  }
  for (const z of [-.01, .23, .64]) put(lamps, brass, -2.84, 2.669, z, 1.48, .035, .041);
  put(left, blue, -3.475, 1.48, -.08, 3.8, 2.5, 1, plane).rotation.y = Math.PI / 2;
  for (const z of [-1.32, 1.052]) {
    put(left, timber, -3.272, 1.032, z, .39, 1.04, .377);
    put(left, ink, -3.075, 1.032, z, .025, 1.016, .35);
    for (const [y, r] of [[.8, .144], [1.157, .106], [1.388, .053]]) {
      put(left, brass, -3.055, y, z, .026, r, r, disc);
      put(left, ink, -3.04, y, z, .023, .9 * r, .9 * r, disc);
      put(left, walnut, -3.029, y, z, .036, .46 * r, .46 * r, sphere);
    }
  }
  put(back, ink, -.02, .814, -2.372, 1.86, .34, .036);
  put(back, blue, -.05, 1.13, -2.339, 2.7, 1.52, 1, plane);
  put(right, walnut, 3.195, 2.34, .74, .34, .082, 1.57);
  put(right, strip, 3.065, 2.294, .74, .04, .016, 1.49);
  for (const z of [.42, 1.03]) {
    put(right, ink, 3.222, 1.951, z, .036, .268, .268, disc);
    put(right, brass, 3.194, 1.951, z, .018, .087, .087, disc);
    put(right, ink, 3.18, 1.951, z, .016, .014, .014, disc);
  }
  put(right, brass, 2.88, .716, 1.245, .021, .13, .021, sphere);
  put(right, brass, 2.88, .595, 1.245, .11, .012, .11, sphere);
  put(right, paper, 2.88, .89, 1.245, .154, .181, .154, sphere);
  put(right, amber, 2.84, .89, 1.26, 1, 1, 1, plane).rotation.y = -1.05;

  for (const [wall, x, z, count] of [[back, -3.3, -2.25, 19], [back, .865, -2.24, 9], [right, 2.99, 1.432, 13], [right, 2.994, -.45, 8], [left, -3.27, 1.971, 14]] as const) {
    const across = wall === back;
    for (let i = 0; i < count; i++) {
      const dx = (i % 2 ? 1 : -1) * .057 + Math.sin(i * .55) * .058;
      const frond = put(wall, i % 4 ? moss : leaf, x + (across ? dx : 0), 2.42 - i * .064, z + (across ? 0 : dx), .052, .104, .025, foliage);
      frond.rotation.set(.19, across ? 0 : -Math.PI / 2, i % 2 ? .87 : -.87);
    }
  }
  const cushion = new RoundedBoxGeometry(.21, .41, .44, 3, .088);
  for (const [z, color, twist] of [[-.19, 0xffaf53, -.27], [.77, 0x376a72, .18], [1.03, 0xdf915f, -.3]]) {
    const pillow = put(model, new THREE.MeshStandardMaterial({ color }), -1.532, .66, z, 1, 1, 1, cushion);
    pillow.rotation.set(twist, 0, -.29);
  }
  let painted: boolean | undefined;
  function theme(day: boolean) {
    if (painted === day) return;
    painted = day;
    paintHarbor(panorama.g, day);
    panorama.map.needsUpdate = true;
    strip.color.setHex(day ? 0xffefd0 : 0xffc47c);
    amber.opacity = day ? .17 : .48;
    blue.opacity = day ? .15 : .43;
  }
  return { theme, meter, bars, halo, glass, roof, left, right, back };
}
