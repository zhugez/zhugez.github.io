import * as THREE from 'three';
import { FLOOR } from './room-layout.ts';

function canvas(width: number, height: number) {
  const image = document.createElement('canvas');
  image.width = width;
  image.height = height;
  const map = new THREE.CanvasTexture(image);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return { g: image.getContext('2d')!, map };
}

function paintValley(g: CanvasRenderingContext2D, day: boolean) {
  const sky = g.createLinearGradient(0, 0, 0, 360);
  sky.addColorStop(0, day ? '#77c6e9' : '#243265');
  sky.addColorStop(.65, day ? '#fff0ce' : '#997cba');
  sky.addColorStop(1, day ? '#ffc887' : '#ffa584');
  g.fillStyle = sky;
  g.fillRect(0, 0, 768, 512);
  g.fillStyle = '#fff7cb';
  if (!day) for (let i = 0; i < 110; i++) {
    const d = 1 + i % 3;
    g.fillRect(i * 197 % 768, i * i * 13 % 240, d, d);
  }
  g.shadowColor = '#ffddab';
  g.shadowBlur = 44;
  g.beginPath();
  g.arc(484, 156, 47, 0, Math.PI * 2);
  g.fill();
  g.shadowBlur = 0;
  const hills = day ? ['#87acb4', '#538d88', '#306863'] : ['#665c90', '#394978', '#233558'];
  hills.forEach((color, i) => {
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(0, 512);
    for (let x = 0; x <= 768; x += 4) {
      const y = 248 + i * 55 + 42 * Math.sin(x * .012 + i * 2) + 12 * Math.cos(x * .035 + i) + 4 * Math.sin(x * .17);
      g.lineTo(x, y);
    }
    g.lineTo(768, 512);
    g.fill();
  });
  g.fillStyle = day ? '#194f47' : '#122440';
  for (let i = 0; i < 64; i++) {
    const x = i * 131 % 768, y = 448 + 42 * Math.sin(x * .014), h = 45 + (i * 47 % 87) + Math.pow(Math.abs(x - 384) / 384, 4) * 176;
    for (let k = 0; k < 4; k++) {
      const w = h * (.085 + k * .035), top = y - h * (1 - k * .2);
      g.beginPath();
      g.moveTo(x, top);
      g.lineTo(x - w, top + h * .44);
      g.lineTo(x + w, top + h * .44);
      g.fill();
    }
  }
  g.fillRect(0, 457, 768, 55);
}

function listeningRug() {
  const { g, map } = canvas(768, 768);
  g.translate(384, 384);
  for (const [radius, color] of [[384, '#783e30'], [378, '#e2b582'], [363, '#923f2c'], [351, '#f1cd94'], [338, '#214750'], [289, '#f1cd94'], [282, '#bf6139'], [270, '#f0d7ac'], [168, '#e6bf83'], [154, '#cf623c']] as const) {
    g.fillStyle = color;
    g.beginPath();
    g.arc(0, 0, radius, 0, Math.PI * 2);
    g.fill();
  }
  for (let i = 0; i < 48; i++) {
    g.rotate(Math.PI / 24);
    g.fillStyle = '#ffdc9e';
    g.beginPath();
    g.moveTo(296, 0); g.lineTo(314, 11); g.lineTo(331, 0); g.lineTo(314, -11);
    g.fill();
    if (i % 2) continue;
    g.fillStyle = '#b95839';
    g.beginPath();
    g.moveTo(164, -10); g.lineTo(i % 4 ? 215 : 254, 0); g.lineTo(164, 10);
    g.fill();
  }
  g.fillStyle = '#55251b24';
  for (let i = -384; i < 384; i += 3) g.fillRect(-384, i, 768, 1);
  return map;
}

/** The new fittings live under the same walls and floor as the shell, so they assemble and hide with them. */
export function furnishLoft(shell: THREE.Object3D, floor: THREE.Object3D) {
  const back = shell.getObjectByName('wall_back')!, right = shell.getObjectByName('wall_right')!, left = shell.getObjectByName('wall_left')!;
  const oak = new THREE.MeshStandardMaterial({ color: 0x935836 });
  const walnut = new THREE.MeshStandardMaterial({ color: 0x462933 });
  const brass = new THREE.MeshStandardMaterial({ color: 0xe4a857, metalness: .38, roughness: .45 });
  const bulb = new THREE.MeshBasicMaterial({ color: 0xffdb93, toneMapped: false });
  const leaf = new THREE.MeshStandardMaterial({ color: 0x5e894d });
  const cube = new THREE.BoxGeometry();
  const sphere = new THREE.SphereGeometry(1, 12, 8);
  function part(parent: THREE.Object3D, mat: THREE.Material, x: number, y: number, z: number, w: number, h: number, d: number, geometry: THREE.BufferGeometry = cube) {
    const mesh = new THREE.Mesh(geometry, mat);
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    parent.add(mesh);
    return mesh;
  }

  part(back, oak, -.1, 2.67, -2.51, 7.19, .12, .29);
  part(back, walnut, -.1, 2.49, -2.45, 6.94, .24, .14);
  part(back, bulb, -.04, 2.37, -2.384, 2.48, .022, .03);
  part(right, oak, 3.19, 2.38, .83, .31, .08, 1.97);
  part(right, bulb, 3.1, 2.33, .83, .05, .023, 1.9);
  for (const [wall, x, side] of [[left, -3.55, 1], [right, 3.35, -1]] as const) {
    part(wall, oak, x - side * .03, 2.67, .115, .29, .12, 5.02);
    part(wall, walnut, x, 2.49, .1, .14, .24, 5.04);
    part(wall, oak, x - side * .035, 1.33, 2.603, .2, 2.66, .08);
    part(wall, oak, x + side * .065, .68, .1, .055, .06, 5.02);
  }
  part(floor, oak, -.1, -.044, 2.624, 7.13, .14, .025);

  const view = canvas(768, 512);
  const glass = new THREE.MeshBasicMaterial({ map: view.map, toneMapped: false });
  part(back, glass, -2.34, 1.59, -2.416, 2.02, 1.44, 1, new THREE.PlaneGeometry()).name = 'garden_window';
  for (const x of [-3.36, -1.32]) part(back, oak, x, 1.59, -2.374, .085, 1.54, .12);
  for (const y of [.85, 2.33]) part(back, oak, -2.34, y, -2.372, 2.12, .075, .13);
  for (const x of [-2.69, -1.99]) part(back, walnut, x, 1.6, -2.39, .035, 1.46, .05);
  part(back, walnut, -2.34, 2.02, -2.39, 2, .035, .05);
  part(back, oak, -2.34, .815, -2.31, 2.21, .075, .27);
  for (let i = 0; i < 17; i++) part(back, oak, -3.32 + .123 * i, .51, -2.409, .075, .54, .076);

  for (const [wall, x, z, count] of [[back, -1.39, -2.275, 11], [back, -3.27, -2.28, 7], [right, 3.14, 1.37, 8], [right, 3.14, .08, 5]] as const) {
    for (let i = 0; i < count; i++) {
      const a = (i % 2 ? 1 : -1) * .049 + Math.sin(i * .6) * .034;
      const frond = part(wall, leaf, x + (wall === back ? a : 0), 2.39 - i * .073, z + (wall === right ? a : 0), .062, .093, .032, sphere);
      frond.rotation.set(.18, wall === right ? -Math.PI / 2 : 0, i % 2 ? .87 : -.87);
    }
  }
  part(left, walnut, -2.91, 2.675, .615, 1.42, .065, .09);
  part(left, brass, -2.5, 2.625, .615, .49, .05, .10);
  part(right, brass, 2.97, .605, 1.16, .115, .026, .115, sphere);
  part(right, brass, 2.97, .69, 1.16, .027, .105, .027, sphere);
  part(right, bulb, 2.97, .80, 1.16, .15, .105, .15, sphere);
  const rug = new THREE.Mesh(new THREE.CircleGeometry(1.15, 80), new THREE.MeshStandardMaterial({ map: listeningRug(), roughness: 1 }));
  rug.name = 'sunburst_rug';
  rug.rotation.x = -Math.PI / 2;
  rug.position.set(.94, FLOOR + .005, .82);
  floor.add(rug);

  let painted: boolean | undefined;
  return (light: boolean) => {
    if (painted === light) return;
    painted = light;
    paintValley(view.g, light);
    view.map.needsUpdate = true;
    bulb.color.setHex(light ? 0xffebc2 : 0xffcf83);
  };
}
