import * as THREE from 'three';
import type { FeatureFactory } from './room-feature';

export type GardenItem = { x: number; z: number; s: number; turn: number; tone: number };
type Kind = 'pine' | 'round' | 'bush' | 'tuft' | 'flower' | 'stone' | 'lamp';

/** The studio floor slab plus a margin. Nothing of the garden grows inside it. */
export const CLEAR = { x0: -4.25, x1: 4.05, z0: -3.15, z1: 3.0 };
/** Trees grow only behind this line, so the camera always sees the room over the front lawn. */
export const TREE_LINE = 1.2;
const pathX = (z: number) => 0.9 + 0.35 * Math.sin(z * 0.6);

/** A seeded layout, so the garden looks the same on every visit. */
export function gardenLayout(seed = 808) {
  let state = seed;
  const rand = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const out: Record<Kind, GardenItem[]> = { pine: [], round: [], bush: [], tuft: [], flower: [], stone: [], lamp: [] };
  const clear = (x: number, z: number, pad = 0) => x > CLEAR.x0 - pad && x < CLEAR.x1 + pad && z > CLEAR.z0 - pad && z < CLEAR.z1 + pad;
  const onPath = (x: number, z: number) => z > CLEAR.z1 - 0.3 && Math.abs(x - pathX(z)) < 0.75;
  const scatter = (kind: Kind, count: number, r0: number, r1: number, size: [number, number], ok = (_x: number, _z: number) => true) => {
    for (let tries = 0; out[kind].length < count && tries < count * 30; tries++) {
      const angle = rand() * Math.PI * 2, r = r0 + Math.sqrt(rand()) * (r1 - r0);
      const x = Math.cos(angle) * r * 1.15, z = Math.sin(angle) * r;
      if (clear(x, z, kind === 'tuft' ? 0.1 : 0.4) || onPath(x, z) || !ok(x, z)) continue;
      out[kind].push({ x, z, s: size[0] + rand() * (size[1] - size[0]), turn: rand() * Math.PI * 2, tone: rand() });
    }
  };
  const behind = (_x: number, z: number) => z < TREE_LINE;
  scatter('pine', 18, 7.5, 17, [1.5, 3.0], behind);
  scatter('round', 10, 6.5, 15, [0.7, 1.15], behind);
  scatter('bush', 46, 4.3, 12, [0.22, 0.5]);
  scatter('tuft', 520, 4.1, 16, [0.7, 1.4]);
  scatter('flower', 90, 3.6, 9, [0.7, 1.2], (x, z) => z > -1 || Math.abs(x) > 5);
  for (let z = 3.15; z < 10; z += 0.62) out.stone.push({ x: pathX(z) + (rand() - 0.5) * 0.12, z, s: 0.85 + rand() * 0.3, turn: rand() * 3, tone: rand() });
  for (const [x, z] of [[-0.55, 6.2], [2.15, 5.7], [4.75, -3.4], [-4.9, 3.5]]) out.lamp.push({ x, z, s: 1, turn: 0, tone: 0 });
  return out;
}

const GROUND = -0.14;
const PALETTE = {
  dark: { top: '#060a1a', horizon: '#182644', grass: '#3d6b4c', tint: '#7e93b8', bulb: '#ffd59a' },
  light: { top: '#8dbbe6', horizon: '#e4ecef', grass: '#86b56f', tint: '#ffffff', bulb: '#d9d2c2' },
};

function canvasTexture(width: number, height: number, draw: (context: CanvasRenderingContext2D) => void, color = true) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d')!);
  const texture = new THREE.CanvasTexture(canvas);
  if (color) texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
const radial = (stops: [number, string][]) => canvasTexture(256, 256, (c) => {
  const gradient = c.createRadialGradient(128, 128, 0, 128, 128, 128);
  for (const [at, color] of stops) gradient.addColorStop(at, color);
  c.fillStyle = gradient;
  c.fillRect(0, 0, 256, 256);
});
const sky = (top: string, horizon: string) => canvasTexture(2, 256, (c) => {
  const gradient = c.createLinearGradient(0, 0, 0, 256);
  gradient.addColorStop(0, top);
  gradient.addColorStop(0.62, horizon);
  gradient.addColorStop(1, horizon);
  c.fillStyle = gradient;
  c.fillRect(0, 0, 2, 256);
});

/** A night garden around the studio: lawn, pines, a stepping-stone path, lamps and stars. Day mode turns it to daylight. */
export const gardenFeature: FeatureFactory = (ctx) => {
  const layout = gardenLayout();
  const group = new THREE.Group();
  group.name = 'studio_garden';
  const owned: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(thing: T) => { owned.push(thing); return thing; };
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  const foliage = keep(new THREE.MeshStandardMaterial({ roughness: 0.9, flatShading: true }));
  const bark = keep(new THREE.MeshStandardMaterial({ color: 0x5a3c2a, roughness: 1 }));
  const rock = keep(new THREE.MeshStandardMaterial({ roughness: 0.95, flatShading: true }));
  const tinted = [foliage, bark, rock];

  function instanced(geometry: THREE.BufferGeometry, material: THREE.Material, items: { x: number; y: number; z: number; sx: number; sy: number; sz: number; turn: number; color?: THREE.ColorRepresentation }[]) {
    keep(geometry);
    const mesh = new THREE.InstancedMesh(geometry, material, items.length);
    items.forEach((item, i) => {
      dummy.position.set(item.x, item.y, item.z);
      dummy.rotation.set(0, item.turn, 0);
      dummy.scale.set(item.sx, item.sy, item.sz);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      if (item.color !== undefined) mesh.setColorAt(i, color.set(item.color));
    });
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  }
  const greens = ['#2f6b48', '#3e7d4d', '#25593d', '#4d8a52'];
  const pick = (list: string[], tone: number) => list[Math.floor(tone * list.length) % list.length];

  const groundMap = keep(radial([[0, '#ffffff'], [0.16, '#e8e8e8'], [0.55, '#9a9a9a'], [1, '#5a5a5a']]));
  const ground = new THREE.Mesh(keep(new THREE.CircleGeometry(40, 96).rotateX(-Math.PI / 2)), keep(new THREE.MeshStandardMaterial({ map: groundMap, roughness: 1 })));
  ground.position.y = GROUND;
  ground.receiveShadow = true;
  group.add(ground);
  const shade = new THREE.Mesh(keep(new THREE.PlaneGeometry(10.4, 8.4).rotateX(-Math.PI / 2)),
    keep(new THREE.MeshBasicMaterial({ map: keep(radial([[0, 'rgba(0,0,0,.6)'], [0.62, 'rgba(0,0,0,.35)'], [1, 'rgba(0,0,0,0)']])), transparent: true, depthWrite: false })));
  shade.position.set(-0.1, GROUND + 0.004, 0.07);
  group.add(shade);

  const trunks = [...layout.pine, ...layout.round].map((t) => ({ x: t.x, y: GROUND, z: t.z, sx: t.s * 0.55, sy: t.s * (layout.round.includes(t) ? 1.1 : 0.45), sz: t.s * 0.55, turn: t.turn }));
  instanced(new THREE.CylinderGeometry(0.07, 0.1, 1, 6).translate(0, 0.5, 0), bark, trunks);
  instanced(new THREE.ConeGeometry(1, 1, 7).translate(0, 0.5, 0), foliage, layout.pine.flatMap((t) => [0, 1, 2].map((k) => ({
    x: t.x, y: GROUND + t.s * (0.3 + k * 0.27), z: t.z, sx: t.s * (0.42 - k * 0.1), sy: t.s * 0.52, sz: t.s * (0.42 - k * 0.1), turn: t.turn + k, color: pick(greens, (t.tone + k * 0.13) % 1),
  }))));
  instanced(new THREE.IcosahedronGeometry(1, 1), foliage, layout.round.map((t) => ({ x: t.x, y: GROUND + t.s * 1.75, z: t.z, sx: t.s * 0.9, sy: t.s * 0.8, sz: t.s * 0.9, turn: t.turn, color: pick(['#3f7d4f', '#5b8f45', '#36704a'], t.tone) })));
  instanced(new THREE.IcosahedronGeometry(1, 1), foliage, layout.bush.map((b) => ({ x: b.x, y: GROUND + b.s * 0.55, z: b.z, sx: b.s * 1.2, sy: b.s, sz: b.s, turn: b.turn, color: pick(greens, b.tone) })));
  instanced(new THREE.ConeGeometry(0.045, 0.22, 4).translate(0, 0.11, 0), foliage, layout.tuft.map((g) => ({ x: g.x, y: GROUND, z: g.z, sx: g.s, sy: g.s, sz: g.s, turn: g.turn, color: pick(['#4c8a55', '#5a9a5c', '#3f7a4c'], g.tone) })));
  instanced(new THREE.IcosahedronGeometry(0.045, 0), foliage, layout.flower.map((f) => ({ x: f.x, y: GROUND + 0.06 * f.s, z: f.z, sx: f.s, sy: f.s, sz: f.s, turn: 0, color: pick(['#f2c6d8', '#ffe08a', '#f4f1ea', '#c9b4f2'], f.tone) })));
  instanced(new THREE.CylinderGeometry(0.3, 0.33, 0.05, 9), rock, layout.stone.map((s) => ({ x: s.x, y: GROUND + 0.02, z: s.z, sx: s.s, sy: 1, sz: s.s * 0.82, turn: s.turn, color: pick(['#a7a39a', '#8f8b84', '#b6b1a6'], s.tone) })));

  const lamps = layout.lamp.map((l) => ({ x: l.x, y: GROUND, z: l.z, sx: 1, sy: 1, sz: 1, turn: 0 }));
  instanced(new THREE.CylinderGeometry(0.025, 0.04, 1.3, 6).translate(0, 0.65, 0), keep(new THREE.MeshStandardMaterial({ color: 0x1e1e24, roughness: 0.6 })), lamps);
  const bulb = keep(new THREE.MeshBasicMaterial({ toneMapped: false }));
  instanced(new THREE.SphereGeometry(0.09, 12, 8), bulb, lamps.map((l) => ({ ...l, y: GROUND + 1.36 })));
  const glowMap = keep(radial([[0, 'rgba(255,214,150,.85)'], [0.35, 'rgba(255,190,120,.28)'], [1, 'rgba(255,170,100,0)']]));
  const halo = keep(new THREE.SpriteMaterial({ map: glowMap, blending: THREE.AdditiveBlending, depthWrite: false }));
  const pool = keep(new THREE.MeshBasicMaterial({ map: glowMap, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.55 }));
  const poolGeometry = keep(new THREE.PlaneGeometry(2.6, 2.6).rotateX(-Math.PI / 2));
  const glows: THREE.Object3D[] = [];
  for (const l of layout.lamp) {
    const sprite = new THREE.Sprite(halo);
    sprite.position.set(l.x, GROUND + 1.36, l.z);
    sprite.scale.setScalar(0.9);
    const light = new THREE.Mesh(poolGeometry, pool);
    light.position.set(l.x, GROUND + 0.01, l.z);
    glows.push(sprite, light);
  }
  group.add(...glows);

  const starPositions: number[] = [], fireflyPositions: number[] = [];
  let seed = 3;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 320; i++) {
    const a = rand() * Math.PI * 2, e = 0.08 + Math.asin(rand()) * 0.9;
    starPositions.push(Math.cos(a) * Math.cos(e) * 60, Math.sin(e) * 60, Math.sin(a) * Math.cos(e) * 60);
  }
  for (const b of layout.bush.slice(0, 26)) fireflyPositions.push(b.x + (rand() - 0.5), GROUND + 0.35 + rand() * 1.1, b.z + (rand() - 0.5));
  const points = (positions: number[], material: THREE.PointsMaterial) => {
    const geometry = keep(new THREE.BufferGeometry());
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    const cloud = new THREE.Points(geometry, keep(material));
    group.add(cloud);
    return cloud;
  };
  const stars = points(starPositions, new THREE.PointsMaterial({ color: 0xdfe6ff, size: 1.6, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.85 }));
  const fireflies = points(fireflyPositions, new THREE.PointsMaterial({ color: 0xfff0a0, size: 3, sizeAttenuation: false, toneMapped: false }));

  const skies = { dark: keep(sky(PALETTE.dark.top, PALETTE.dark.horizon)), light: keep(sky(PALETTE.light.top, PALETTE.light.horizon)) };
  const fog = new THREE.Fog(0, 22, 40);
  ctx.scene.add(group);

  function theme() {
    const mode = ctx.isLight() ? 'light' : 'dark';
    const palette = PALETTE[mode];
    ctx.scene.background = skies[mode];
    ctx.scene.fog = fog;
    fog.color.set(palette.horizon);
    (ground.material as THREE.MeshStandardMaterial).color.set(palette.grass);
    for (const material of tinted) material.color.set(material === bark ? 0x5a3c2a : 0xffffff).multiply(color.set(palette.tint));
    bulb.color.set(palette.bulb);
    for (const node of [stars, fireflies, ...glows]) node.visible = mode === 'dark';
    shade.material.opacity = mode === 'dark' ? 1 : 0.7;
  }
  theme();

  return {
    theme,
    dispose() {
      group.removeFromParent();
      if (ctx.scene.fog === fog) ctx.scene.fog = null;
      if (ctx.scene.background === skies.dark || ctx.scene.background === skies.light) ctx.scene.background = null;
      group.traverse((node) => { if (node instanceof THREE.InstancedMesh) node.dispose(); });
      owned.forEach((thing) => thing.dispose());
    },
  };
};
