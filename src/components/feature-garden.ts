import * as THREE from 'three';
import type { FeatureFactory } from './room-feature';
import type { Rect } from './collide';

export type GardenItem = { x: number; z: number; s: number; turn: number; tone: number };
type Kind = 'pine' | 'round' | 'bush' | 'tuft' | 'flower' | 'stone' | 'lamp' | 'rock' | 'pad';

/** The house footprint plus a margin. Nothing of the garden grows inside it. */
export const CLEAR = { x0: -10.4, x1: 10.2, z0: -3.15, z1: 3.0 };
/** Trees grow only behind this line, so the camera always sees the room over the front lawn. */
export const TREE_LINE = 1.2;
/** The floating island the studio stands on: an ellipse with a wavy rim. */
export const ISLAND = { x: -0.1, z: 2.9, rx: 15.1, rz: 10.5 };
export const POND = { x: -3.67, z: 5.85, rx: 2.1, rz: 1.98 };
/** A bench on the front lawn: between two bushes by a lantern, 1.5 from the stepping stones. Its back is toward the room. w runs along x, d along z. */
export const BENCH = { x: -0.65, z: 4.05, w: 1, d: 0.4 };
/** Where the character stands after a rest: on the lawn just in front of the seat. */
export const BENCH_REST = [BENCH.x, BENCH.z + 0.45] as const;
/** A signpost beside the last stepping stone, by the front rim. Only its post is solid, and it stands clear of a straight walk out of the room. In play mode it is the crossing to the mainland. */
export const SIGN = { x: 0.42, z: 4.85, post: 0.06 };
/** Where the character stands after it crosses back: on the stepping stones, a step from the sign. */
export const SIGN_SPOT = [0.95, 4.3] as const;

// A squircle (|u|³ + |v|³ = 1) with a wavy rim: rounder than the rectangular room, roomier at its corners than an ellipse.
const edge = (angle: number) => (1 + 0.04 * Math.sin(3 * angle + 0.7) + 0.025 * Math.sin(5 * angle + 2.1) + 0.015 * Math.sin(11 * angle))
  / Math.cbrt(Math.abs(Math.cos(angle)) ** 3 + Math.abs(Math.sin(angle)) ** 3);
/** True when (x, z) lies on the island top, at least margin (in island radii) inside the rim. */
export function onIsland(x: number, z: number, margin = 0) {
  const u = (x - ISLAND.x) / ISLAND.rx, v = (z - ISLAND.z) / ISLAND.rz;
  return Math.hypot(u, v) <= edge(Math.atan2(v, u)) - margin;
}
export const inPond = (x: number, z: number, pad = 0) => ((x - POND.x) / (POND.rx + pad)) ** 2 + ((z - POND.z) / (POND.rz + pad)) ** 2 < 1;
const pathX = (z: number) => 0.9 + 0.3 * Math.sin(z * 0.7);

/** A seeded layout, so the garden looks the same on every visit. */
export function gardenLayout(seed = 808) {
  let state = seed;
  const rand = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const out: Record<Kind, GardenItem[]> = { pine: [], round: [], bush: [], tuft: [], flower: [], stone: [], lamp: [], rock: [], pad: [] };
  const clear = (x: number, z: number, pad: number) => x > CLEAR.x0 - pad && x < CLEAR.x1 + pad && z > CLEAR.z0 - pad && z < 9.72 + pad;
  const onPath = (x: number, z: number) => z > CLEAR.z1 - 0.3 && Math.abs(x - pathX(z)) < 0.7;
  const scatter = (kind: Kind, count: number, margin: number, size: [number, number], pad: number, ok = (_x: number, _z: number) => true) => {
    for (let tries = 0; out[kind].length < count && tries < count * 60; tries++) {
      const x = ISLAND.x + (rand() * 2 - 1) * ISLAND.rx, z = ISLAND.z + (rand() * 2 - 1) * ISLAND.rz;
      if (!onIsland(x, z, margin) || clear(x, z, pad) || onPath(x, z) || inPond(x, z, 0.25) || !ok(x, z)) continue;
      out[kind].push({ x, z, s: size[0] + rand() * (size[1] - size[0]), turn: rand() * Math.PI * 2, tone: rand() });
    }
  };
  const behind = (x: number, z: number) => z < TREE_LINE && (Math.abs(x) > 10 || z < -4.6);
  const apart = (list: GardenItem[], gap: number) => (x: number, z: number) => list.every((t) => Math.hypot(t.x - x, t.z - z) > gap);
  scatter('round', 9, 0.1, [0.6, 0.9], 0.5, (x, z) => behind(x, z) && apart(out.round, 2.5)(x, z));
  scatter('pine', 29, 0.07, [1.4, 2.8], 0.5, (x, z) => behind(x, z) && apart([...out.round, ...out.pine], 0.8)(x, z));
  scatter('bush', 55, 0.05, [0.2, 0.42], 0.25);
  scatter('tuft', 420, 0.02, [0.7, 1.3], 0.08);
  scatter('flower', 80, 0.04, [0.7, 1.2], 0.2);
  for (let i = 0; i < 26; i++) {
    const angle = (i / 26) * Math.PI * 2 + rand() * 0.2, r = edge(angle) - 0.03;
    out.rock.push({ x: ISLAND.x + Math.cos(angle) * r * ISLAND.rx, z: ISLAND.z + Math.sin(angle) * r * ISLAND.rz, s: 0.14 + rand() * 0.2, turn: rand() * 3, tone: rand() });
  }
  for (let i = 0; i < 25; i++) {
    const angle = (i / 25) * Math.PI * 2;
    out.rock.push({ x: POND.x + Math.cos(angle) * (POND.rx + 0.08), z: POND.z + Math.sin(angle) * (POND.rz + 0.08), s: 0.13 + rand() * 0.17, turn: rand() * 3, tone: rand() });
  }
  for (const [dx, dz] of [[-1.18, -.81], [-1.44, -.68], [-1.22, -.5], [.82, 1.18], [.99, 1.04], [.69, 1.41]]) out.pad.push({ x: POND.x + dx, z: POND.z + dz, s: 0.8 + rand() * 0.4, turn: rand() * 6, tone: rand() });
  for (let z = 3.2; z <= SIGN.z; z += 0.55) out.stone.push({ x: pathX(z) + (rand() - 0.5) * 0.12, z, s: 0.85 + rand() * 0.3, turn: rand() * 3, tone: rand() });
  for (const [x, z] of [[-0.35, 4.6], [2.15, 4.3], [3.51, 8.35], [-5.95, 8.25]]) out.lamp.push({ x, z, s: 1, turn: 0, tone: 0 });
  return out;
}

/** The height of the lawn. The studio floor sits on a slab above it. */
export const GROUND = -0.14;

export function createKoi(ball: THREE.BufferGeometry) {
  const mesh = new THREE.InstancedMesh(ball, new THREE.MeshBasicMaterial(), 30);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const tint = new THREE.Color();
  let index = 0;
  const offsets = Array.from({ length: 6 }, (_, i) => [
    [0, 0, .48, .148, i % 2], [.126, 0, .159, .137, 1], [-.01, .026, .14, .104, 1],
    [-.236, .041, .157, .085, 0], [-.236, -.041, .157, .085, 0],
  ].map(([x, z, w, d, red]) => {
    mesh.setColorAt(index++, tint.setHex(red ? 0xff7026 : 0xffeed4));
    return new THREE.Matrix4().makeScale(w, .059, d).setPosition(x, red ? .016 : 0, z);
  }));
  const fish = new THREE.Matrix4(), matrix = new THREE.Matrix4();
  let last: number | undefined;
  function swim(time: number, close: boolean) {
    if (time === last || !close && last !== undefined) return;
    last = time;
    let slot = 0;
    offsets.forEach((parts, i) => {
      const a = i * 2.4 + time * (.00034 + i * .000021), r = .59 + i * .182;
      fish.makeRotationY(a).setPosition(POND.x + Math.sin(a) * r, GROUND + .043, POND.z + Math.cos(a) * r * .85);
      for (const part of parts) mesh.setMatrixAt(slot++, matrix.multiplyMatrices(fish, part));
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    mesh.computeBoundingBox();
  }
  return { mesh, swim };
}

/** The walkable world: the whole floating island, room included. */
export const WORLD: Rect = { x0: ISLAND.x - ISLAND.rx * 1.4, x1: ISLAND.x + ISLAND.rx * 1.4, z0: ISLAND.z - ISLAND.rz * 1.4, z1: ISLAND.z + ISLAND.rz * 1.4 };
/** True where a footprint of radius r has no ground under it: past the rim of the island, or in the pond. */
export const offLand = (x: number, z: number, r: number) => !onIsland(x, z, (r + 0.08) / ISLAND.rz) || inPond(x, z, r);

/** Trunks, lamp posts and rocks the character walks around on the lawn. Foliage, bushes and flowers stay walk-through. */
export function gardenSolids(layout = gardenLayout()): Rect[] {
  const post = (x: number, z: number, h: number) => ({ x0: x - h, x1: x + h, z0: z - h, z1: z + h });
  return [
    ...[...layout.pine, ...layout.round].map((t) => post(t.x, t.z, t.s * 0.055)),
    ...layout.lamp.map((l) => post(l.x, l.z, 0.05)),
    // ponytail: a square for a rock that is 1.3 times longer one way and turned. Use the turned box if a rock lets the character clip.
    ...layout.rock.map((r) => post(r.x, r.z, r.s * 0.8)),
    { x0: BENCH.x - BENCH.w / 2, x1: BENCH.x + BENCH.w / 2, z0: BENCH.z - BENCH.d / 2, z1: BENCH.z + BENCH.d / 2 },
    post(SIGN.x, SIGN.z, SIGN.post),
  ];
}
export const PALETTE = {
  dark: { sky: ['#070b1e', '#121a3c', '#251b3f'], tint: '#93a6c4', bulb: '#ffd59a', water: '#10264a' },
  light: { sky: ['#7fb2e5', '#c7def0', '#eef1ec'], tint: '#ffffff', bulb: '#d9d2c2', water: '#4f86a8' },
};

function canvasTexture(width: number, height: number, draw: (context: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d')!);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
const radial = (stops: [number, string][]) => canvasTexture(256, 256, (c) => {
  const gradient = c.createRadialGradient(128, 128, 0, 128, 128, 128);
  for (const [at, color] of stops) gradient.addColorStop(at, color);
  c.fillStyle = gradient;
  c.fillRect(0, 0, 256, 256);
});

/** The sky behind the island, painted once per theme: a gradient, and at night stars and a moon. */
function skyTexture(mode: 'dark' | 'light') {
  const [top, middle, bottom] = PALETTE[mode].sky;
  let seed = 11;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  return canvasTexture(1024, 1024, (c) => {
    const gradient = c.createLinearGradient(0, 0, 0, 1024);
    gradient.addColorStop(0, top);
    gradient.addColorStop(0.55, middle);
    gradient.addColorStop(1, bottom);
    c.fillStyle = gradient;
    c.fillRect(0, 0, 1024, 1024);
    const glow = (x: number, y: number, r: number, color: string) => {
      const g = c.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, color);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = g;
      c.fillRect(x - r, y - r, 2 * r, 2 * r);
    };
    if (mode === 'light') {
      glow(800, 170, 420, 'rgba(255,248,225,.55)');
      for (let i = 0; i < 9; i++) glow(rand() * 1024, 120 + rand() * 360, 90 + rand() * 120, 'rgba(255,255,255,.35)');
      return;
    }
    for (let i = 0; i < 420; i++) {
      const y = rand() ** 1.4 * 820;
      c.fillStyle = `rgba(225,232,255,${0.25 + rand() * 0.65})`;
      c.beginPath();
      c.arc(rand() * 1024, y, rand() < 0.08 ? 1.9 : 0.6 + rand() * 0.8, 0, Math.PI * 2);
      c.fill();
    }
    glow(790, 190, 330, 'rgba(150,170,255,.22)');
    glow(790, 190, 90, 'rgba(255,246,220,.55)');
    c.fillStyle = '#fff4dc';
    c.beginPath();
    c.arc(790, 190, 38, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = 'rgba(214,200,175,.45)';
    for (const [dx, dy, r] of [[-12, -8, 8], [10, 9, 6], [6, -16, 4]]) { c.beginPath(); c.arc(790 + dx, 190 + dy, r, 0, Math.PI * 2); c.fill(); }
  });
}

/** Mottled grass for the island top: patches of light and dark green, darker toward the rim. */
function grassTexture() {
  let seed = 5;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  return canvasTexture(512, 512, (c) => {
    c.fillStyle = '#5f9a57';
    c.fillRect(0, 0, 512, 512);
    const greens = ['#6fae5f', '#4f8a4b', '#79b866', '#558f4e', '#8cbf6a'];
    for (let i = 0; i < 900; i++) {
      c.fillStyle = greens[i % greens.length];
      c.globalAlpha = 0.18 + rand() * 0.25;
      c.beginPath();
      c.ellipse(rand() * 512, rand() * 512, 6 + rand() * 26, 4 + rand() * 14, rand() * 3, 0, Math.PI * 2);
      c.fill();
    }
    c.globalAlpha = 1;
    const rim = c.createRadialGradient(256, 256, 170, 256, 256, 256);
    rim.addColorStop(0, 'rgba(20,40,25,0)');
    rim.addColorStop(1, 'rgba(20,40,25,.45)');
    c.fillStyle = rim;
    c.fillRect(0, 0, 512, 512);
  });
}

/** The island: a grass top and a lathed body of soil and rock under it, both with the wavy rim. */
function islandGeometry() {
  const top = new THREE.CircleGeometry(1, 96).rotateX(-Math.PI / 2);
  const profile = [[1, 0], [1, -0.07], [0.985, -0.14], [0.965, -0.32], [0.93, -0.55], [0.86, -0.8], [0.72, -1.08], [0.52, -1.36], [0.28, -1.62], [0.04, -1.82]].map(([r, y]) => new THREE.Vector2(r, y));
  const body = new THREE.LatheGeometry(profile, 72);
  const bands: [number, string][] = [[-0.1, '#3f6f43'], [-0.2, '#5b3d2b'], [-0.5, '#6d4a33'], [-0.85, '#5a4031'], [-1.2, '#4b4552'], [-9, '#3a3644']];
  const colors: number[] = [];
  const color = new THREE.Color();
  for (const geometry of [top, body]) {
    const position = geometry.getAttribute('position');
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
      const angle = Math.atan2(z, x);
      const jag = y < -0.25 ? 1 + 0.07 * Math.sin(7 * angle + y * 5) + 0.04 * Math.sin(13 * angle - y * 3) : 1;
      const r = edge(angle) * jag;
      position.setXYZ(i, ISLAND.x + x * r * ISLAND.rx, GROUND + y * 1.25, ISLAND.z + z * r * ISLAND.rz);
      if (geometry === body) {
        color.set(bands.find(([below]) => y > below)![1]);
        colors.push(color.r, color.g, color.b);
      }
    }
  }
  body.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  body.computeVertexNormals();
  return { top, body };
}

/** A night garden on a floating island: lawn, pines, a pond, a stepping-stone path, lanterns, fireflies, stars and a moon. Day mode turns it to daylight. */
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
  const soil = keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true }));
  const lawn = keep(new THREE.MeshStandardMaterial({ map: keep(grassTexture()), roughness: 1 }));
  const ripples = keep(canvasTexture(512, 512, (c) => {
    const deep = c.createRadialGradient(266, 220, 12, 256, 256, 264);
    deep.addColorStop(0, '#32969d');
    deep.addColorStop(.76, '#135974');
    deep.addColorStop(1, '#12263d');
    c.fillStyle = deep;
    c.fillRect(0, 0, 512, 512);
    for (let i = 1; i < 285; i++) {
      c.fillStyle = i % 6 ? '#92dcf23d' : '#ffdda6b2';
      c.fillRect(260 + 224 * Math.sin(i * 7.3), (i * 67) % 512, 3 + 27 * Math.sin(i) ** 2, 1.6);
    }
    for (const [x, y] of [[156, 157], [326, 371]]) for (let i = 1; i < 4; i++) {
      c.beginPath();
      c.arc(x, y, i * 19, 0, Math.PI * 2);
      c.strokeStyle = '#bbf3f380';
      c.stroke();
    }
  }));
  const water = keep(new THREE.MeshStandardMaterial({ roughness: .19, metalness: .22, envMapIntensity: 1.7, map: ripples, emissiveMap: ripples, emissive: 0xffffff }));
  const tinted = [foliage, rock, soil, lawn];

  function instanced(geometry: THREE.BufferGeometry, material: THREE.Material, items: { x: number; y: number; z: number; sx: number; sy: number; sz: number; turn: number; color?: THREE.ColorRepresentation }[], shadow = true) {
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
    mesh.castShadow = shadow;
    group.add(mesh);
    return mesh;
  }
  const pick = (list: string[], tone: number) => list[Math.floor(tone * list.length) % list.length];
  const pines = ['#2d6a52', '#3a7d5c', '#245a47', '#4a8a5f'];
  const leaves = ['#4f8f4a', '#5f9e4e', '#3f7d45'];

  const island = islandGeometry();
  const lawnMesh = new THREE.Mesh(keep(island.top), lawn);
  lawnMesh.receiveShadow = true;
  const body = new THREE.Mesh(keep(island.body), soil);
  group.add(lawnMesh, body);
  const shade = new THREE.Mesh(keep(new THREE.PlaneGeometry(27, 10).rotateX(-Math.PI / 2)),
    keep(new THREE.MeshBasicMaterial({ map: keep(radial([[0, 'rgba(0,0,0,.55)'], [0.6, 'rgba(0,0,0,.3)'], [1, 'rgba(0,0,0,0)']])), transparent: true, depthWrite: false })));
  shade.position.set(-0.1, GROUND + 0.004, 0.07);
  group.add(shade);

  const pond = new THREE.Mesh(keep(new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2)), water);
  pond.scale.set(POND.rx, 1, POND.rz);
  pond.position.set(POND.x, GROUND + 0.006, POND.z);
  group.add(pond);
  instanced(new THREE.CircleGeometry(0.11, 10, 0.4, Math.PI * 1.8).rotateX(-Math.PI / 2), foliage, layout.pad.map((p) => ({ x: p.x, y: GROUND + 0.012, z: p.z, sx: p.s, sy: 1, sz: p.s, turn: p.turn, color: '#5c9a4c' })), false);

  instanced(new THREE.CylinderGeometry(0.06, 0.09, 1, 6).translate(0, 0.5, 0), bark, [...layout.pine, ...layout.round].map((t) => ({ x: t.x, y: GROUND, z: t.z, sx: t.s * 0.6, sy: t.s * (layout.round.includes(t) ? 1.2 : 0.4), sz: t.s * 0.6, turn: t.turn })));
  instanced(new THREE.ConeGeometry(1, 1, 8).translate(0, 0.5, 0), foliage, layout.pine.flatMap((t) => [0, 1, 2, 3].map((k) => ({
    x: t.x, y: GROUND + t.s * (0.22 + k * 0.2), z: t.z, sx: t.s * (0.36 - k * 0.07), sy: t.s * 0.42, sz: t.s * (0.36 - k * 0.07), turn: t.turn + k * 0.6, color: pick(pines, (t.tone + k * 0.11) % 1),
  }))));
  instanced(new THREE.IcosahedronGeometry(1, 1), foliage, layout.round.flatMap((t) => [[0, 1.75, 0, 0.85], [0.45, 1.5, 0.2, 0.6], [-0.4, 1.55, -0.15, 0.62]].map(([dx, dy, dz, k], i) => ({
    x: t.x + dx * t.s, y: GROUND + t.s * dy, z: t.z + dz * t.s, sx: t.s * k, sy: t.s * k * 0.9, sz: t.s * k, turn: t.turn + i, color: pick(leaves, (t.tone + i * 0.3) % 1),
  }))));
  instanced(new THREE.IcosahedronGeometry(1, 1), foliage, layout.bush.map((b) => ({ x: b.x, y: GROUND + b.s * 0.5, z: b.z, sx: b.s * 1.25, sy: b.s * 0.9, sz: b.s, turn: b.turn, color: pick(leaves, b.tone) })));
  instanced(new THREE.ConeGeometry(0.04, 0.2, 4).translate(0, 0.1, 0), foliage, layout.tuft.map((g) => ({ x: g.x, y: GROUND, z: g.z, sx: g.s, sy: g.s, sz: g.s, turn: g.turn, color: pick(['#5b9a56', '#6aab5e', '#4b8a4e'], g.tone) })), false);
  instanced(new THREE.IcosahedronGeometry(0.04, 0), foliage, layout.flower.map((f) => ({ x: f.x, y: GROUND + 0.06 * f.s, z: f.z, sx: f.s, sy: f.s, sz: f.s, turn: 0, color: pick(['#f2c6d8', '#ffe08a', '#f4f1ea', '#c9b4f2'], f.tone) })), false);
  instanced(new THREE.CylinderGeometry(0.26, 0.29, 0.05, 9), rock, layout.stone.map((s) => ({ x: s.x, y: GROUND + 0.02, z: s.z, sx: s.s, sy: 1, sz: s.s * 0.8, turn: s.turn, color: pick(['#b7b2a6', '#a19c92', '#c4beb1'], s.tone) })));
  instanced(new THREE.DodecahedronGeometry(1, 0), rock, layout.rock.map((r) => ({ x: r.x, y: GROUND + r.s * 0.3, z: r.z, sx: r.s * 1.3, sy: r.s * 0.8, sz: r.s, turn: r.turn, color: pick(['#8f8a90', '#77727c', '#a29c9a'], r.tone) })));

  const plank = (dx: number, y: number, dz: number, sx: number, sy: number, sz: number) => ({ x: BENCH.x + dx, y: GROUND + y, z: BENCH.z + dz, sx, sy, sz, turn: 0, color: '#9a6b45' });
  const legX = BENCH.w / 2 - 0.1, backZ = 0.03 - BENCH.d / 2;
  instanced(new THREE.BoxGeometry(1, 1, 1), foliage, [
    plank(0, 0.4, 0, BENCH.w, 0.05, BENCH.d), plank(0, 0.62, backZ, BENCH.w, 0.4, 0.05),
    plank(-legX, 0.19, 0, 0.07, 0.38, BENCH.d - 0.06), plank(legX, 0.19, 0, 0.07, 0.38, BENCH.d - 0.06),
  ]).name = 'garden_bench';
  // The sign is drawn with the garden, like the bench: its post is in the walk surface whether or not the RPG loads.
  const board = (dx: number, y: number, sx: number, sy: number, sz: number, color: string) => ({ x: SIGN.x + dx, y: GROUND + y, z: SIGN.z, sx, sy, sz, turn: 0, color });
  instanced(new THREE.BoxGeometry(1, 1, 1), foliage, [
    board(0, 0.55, SIGN.post * 1.4, 1.1, SIGN.post * 1.4, '#7a5236'), board(-0.08, 0.92, 0.5, 0.2, 0.05, '#c9a56e'), board(-0.04, 0.66, 0.36, 0.14, 0.05, '#b08d5c'),
  ]).name = 'garden_sign';

  const lamps = layout.lamp.map((l) => ({ x: l.x, y: GROUND, z: l.z, sx: 1, sy: 1, sz: 1, turn: 0.4 }));
  const iron = keep(new THREE.MeshStandardMaterial({ color: 0x23222a, roughness: 0.5, metalness: 0.4 }));
  instanced(new THREE.CylinderGeometry(0.022, 0.035, 1.05, 6).translate(0, 0.525, 0), iron, lamps);
  instanced(new THREE.ConeGeometry(0.11, 0.08, 4).translate(0, 1.29, 0), iron, lamps);
  const bulb = keep(new THREE.MeshBasicMaterial({ toneMapped: false }));
  instanced(new THREE.BoxGeometry(0.11, 0.15, 0.11).translate(0, 1.165, 0), bulb, lamps, false);
  const glowMap = keep(radial([[0, 'rgba(255,214,150,.9)'], [0.3, 'rgba(255,190,120,.3)'], [1, 'rgba(255,170,100,0)']]));
  const halo = keep(new THREE.SpriteMaterial({ map: glowMap, blending: THREE.AdditiveBlending, depthWrite: false }));
  const pool = keep(new THREE.MeshBasicMaterial({ map: glowMap, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.6 }));
  const poolGeometry = keep(new THREE.PlaneGeometry(2.4, 2.4).rotateX(-Math.PI / 2));
  const glows: THREE.Object3D[] = [];
  for (const l of layout.lamp) {
    const sprite = new THREE.Sprite(halo);
    sprite.position.set(l.x, GROUND + 1.165, l.z);
    sprite.scale.setScalar(0.75);
    const light = new THREE.Mesh(poolGeometry, pool);
    light.position.set(l.x, GROUND + 0.01, l.z);
    glows.push(sprite, light);
  }
  group.add(...glows);

  let seed = 3;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const fireflyPositions = layout.bush.slice(0, 24).flatMap((b) => [b.x + (rand() - 0.5), GROUND + 0.3 + rand() * 1.1, b.z + (rand() - 0.5)]);
  const fireflyGeometry = keep(new THREE.BufferGeometry());
  fireflyGeometry.setAttribute('position', new THREE.Float32BufferAttribute(fireflyPositions, 3));
  const fireflies = new THREE.Points(fireflyGeometry, keep(new THREE.PointsMaterial({ color: 0xfff0a0, size: 3, sizeAttenuation: false, toneMapped: false })));
  group.add(fireflies);

  const skies = { dark: keep(skyTexture('dark')), light: keep(skyTexture('light')) };
  ctx.scene.add(group);
  let aspect = 0, sky: THREE.Texture | null = null;

  /** Crops the square sky to the canvas, like background-size: cover, so the moon stays round. */
  function cover() {
    const sky = ctx.scene.background;
    const { width, height } = ctx.renderer.domElement;
    if (!(sky instanceof THREE.Texture) || !height || width / height === aspect) return;
    aspect = width / height;
    const [u, v] = aspect > 1 ? [1, 1 / aspect] : [aspect, 1];
    sky.repeat.set(u, v);
    sky.offset.set((1 - u) / 2, 1 - v);
  }

  function theme() {
    const mode = ctx.isLight() ? 'light' : 'dark';
    const palette = PALETTE[mode];
    // On the page the canvas is transparent so the island floats on the site background; the full-screen stage paints the sky.
    if (ctx.scene.background) ctx.scene.background = skies[mode];
    sky = skies[mode];
    aspect = 0;
    cover();
    for (const material of tinted) material.color.set(palette.tint);
    water.color.set(palette.water);
    water.emissiveIntensity = mode === 'dark' ? .45 : .72;
    bulb.color.set(palette.bulb);
    for (const node of [fireflies, ...glows]) node.visible = mode === 'dark';
    shade.material.opacity = mode === 'dark' ? 1 : 0.7;
  }
  theme();

  return {
    theme,
    frame({ exploring }) {
      const want = exploring ? sky : null;
      if (ctx.scene.background !== want) { ctx.scene.background = want; aspect = 0; }
      cover();
      return false;
    },
    dispose() {
      group.removeFromParent();
      if (ctx.scene.background === skies.dark || ctx.scene.background === skies.light) ctx.scene.background = null;
      group.traverse((node) => { if (node instanceof THREE.InstancedMesh) node.dispose(); });
      owned.forEach((thing) => thing.dispose());
    },
  };
};
