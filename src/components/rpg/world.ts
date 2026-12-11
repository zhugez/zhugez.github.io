import { Grid, rectDistance, step, type Rect } from '../collide.ts';

/** The seeded mainland as plain data: no three.js here. Every x and z is a mainland world coordinate; a view subtracts the player's chunk origin before it draws. */

/** Bump when generation changes, so an old save does not wake up inside a tree. */
export const WORLD_GEN = 1;
export const CHUNK = 16;
export const CELL = 0.25;
export const CELLS = CHUNK / CELL;
export const MAX_PROPS = 64;
export const TRAIL_WIDTH = 1.2;
/** Clear ground kept around every bench, entrance and interaction point. */
const APRON = 1;
/** Scatter keeps this far off reserved ground, so a footprint up to this radius walks the full width of the trail. */
const MARGIN = 0.3;
const LATTICE = 64;

/** Independent random streams. Decor is drawn last and on its own channel, so changing flowers cannot move encounters. */
export const CHANNEL = { decor: 1, enemy: 2, water: 3, moisture: 4, warmth: 5 } as const;

export type Point = { x: number; z: number };
export type Ellipse = { x: number; z: number; rx: number; rz: number };
export type Biome = 'meadow' | 'pine' | 'coast';
export type PropKind = 'pine' | 'round' | 'rock' | 'bush' | 'flower' | 'reed';
export type Prop = { kind: PropKind; x: number; z: number; scale: number; turn: number; tone: number };
export type Landmark = { id: 'arrival' | 'gallery' | 'workshop' | 'lighthouse'; cx: number; cz: number; footprint: Rect; bench: Point; entrance: Point; interact: Point };
export type ChunkDescriptor = { cx: number; cz: number; biome: Biome; props: Prop[]; solids: Rect[]; water: Ellipse[]; enemySlots: Point[] };

/** Hand-authored places. The footprint is solid; the bench, the entrance and the interaction point are open ground beside it. */
export const LANDMARKS: Landmark[] = [
  { id: 'arrival', cx: 0, cz: 0, footprint: { x0: 7.7, z0: 5.8, x1: 8.3, z1: 6.2 }, bench: { x: 6.8, z: 8.6 }, entrance: { x: 8, z: 8 }, interact: { x: 8, z: 6.9 } },
  { id: 'gallery', cx: 0, cz: 1, footprint: { x0: 5, z0: 25, x1: 11, z1: 30 }, bench: { x: 11.5, z: 23.2 }, entrance: { x: 8, z: 24 }, interact: { x: 9.2, z: 24.3 } },
  { id: 'workshop', cx: 1, cz: 1, footprint: { x0: 21, z0: 25, x1: 27, z1: 30 }, bench: { x: 27.5, z: 23.2 }, entrance: { x: 24, z: 24 }, interact: { x: 25.2, z: 24.3 } },
  { id: 'lighthouse', cx: 2, cz: 1, footprint: { x0: 39, z0: 25, x1: 42, z1: 28 }, bench: { x: 43.5, z: 23.2 }, entrance: { x: 40.5, z: 24 }, interact: { x: 41.7, z: 24.3 } }
];

/** Centre lines of the trail, each TRAIL_WIDTH wide: arrival south to the gallery door, then east past the workshop to the lighthouse. */
export const TRAIL: Rect[] = [
  { x0: 8, z0: 7.2, x1: 8, z1: 24 },
  { x0: 8, z0: 22, x1: 40.5, z1: 22 },
  { x0: 24, z0: 22, x1: 24, z1: 24 },
  { x0: 40.5, z0: 22, x1: 40.5, z1: 24 }
];

export const chunkOf = (x: number, z: number): [number, number] => [Math.floor(x / CHUNK), Math.floor(z / CHUNK)];
export const chunkKey = (cx: number, cz: number) => cx + ',' + cz;

const mix = (h: number, v: number) => {
  v = Math.imul(v | 0, 0xcc9e2d51);
  h ^= Math.imul((v << 15) | (v >>> 17), 0x1b873593);
  return (Math.imul((h << 13) | (h >>> 19), 5) + 0xe6546b64) | 0;
};

/** A uint32 from the generation, the seed, signed chunk or lattice coordinates and a channel. */
export function hash(worldGen: number, seed: number, cx: number, cz: number, channel: number) {
  let h = mix(mix(mix(mix(worldGen | 0, seed >>> 0), cx), cz), channel);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

function stream(seed: number, cx: number, cz: number, channel: number) {
  let state = hash(WORLD_GEN, seed, cx, cz, channel);
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ease = (t: number) => t * t * (3 - 2 * t);

/** A smooth 0..1 field: hashed values on a global lattice, so it does not know where chunks end. */
function field(seed: number, x: number, z: number, channel: number) {
  const gx = x / LATTICE, gz = z / LATTICE, ix = Math.floor(gx), iz = Math.floor(gz), tx = ease(gx - ix), tz = ease(gz - iz);
  const a = hash(WORLD_GEN, seed, ix, iz, channel), b = hash(WORLD_GEN, seed, ix + 1, iz, channel), c = hash(WORLD_GEN, seed, ix, iz + 1, channel), d = hash(WORLD_GEN, seed, ix + 1, iz + 1, channel);
  return (a + (b - a) * tx + (c - a) * tz + (a - b - c + d) * tx * tz) / 4294967296;
}

export function biomeAt(seed: number, x: number, z: number): Biome {
  if (field(seed, x, z, CHANNEL.moisture) > 0.6) return 'coast';
  return field(seed, x, z, CHANNEL.warmth) < 0.5 ? 'pine' : 'meadow';
}

/** Authored ground and how far each piece reaches: the trail by half its width, a footprint not at all, a bench, entrance or interaction point by its apron. */
const CLAIMS: [Rect, number][] = [
  ...TRAIL.map((line): [Rect, number] => [line, TRAIL_WIDTH / 2]),
  ...LANDMARKS.flatMap((l): [Rect, number][] => [[l.footprint, 0], ...[l.bench, l.entrance, l.interact].map((p): [Rect, number] => [{ x0: p.x, z0: p.z, x1: p.x, z1: p.z }, APRON])])
];
// Most of an endless land is far from all of it, and scatter asks for every prop.
const CLAIMED: Rect = {
  x0: Math.min(...CLAIMS.map(([b, reach]) => b.x0 - reach)), z0: Math.min(...CLAIMS.map(([b, reach]) => b.z0 - reach)),
  x1: Math.max(...CLAIMS.map(([b, reach]) => b.x1 + reach)), z1: Math.max(...CLAIMS.map(([b, reach]) => b.z1 + reach))
};

/** True on authored ground, or within pad of it. Scatter never lands there. */
export const reserved = (x: number, z: number, pad = 0) => rectDistance(x, z, CLAIMED) <= pad && CLAIMS.some(([b, reach]) => rectDistance(x, z, b) <= reach + pad);

export const inWater = (w: Ellipse, x: number, z: number, pad = 0) => ((x - w.x) / (w.rx + pad)) ** 2 + ((z - w.z) / (w.rz + pad)) ** 2 < 1;

/** What grows in each biome, as cumulative odds. */
const MIX: Record<Biome, [PropKind, number][]> = {
  meadow: [['flower', 0.55], ['bush', 0.7], ['round', 0.9], ['rock', 1]],
  pine: [['pine', 0.55], ['bush', 0.8], ['rock', 0.95], ['flower', 1]],
  coast: [['reed', 0.55], ['rock', 0.8], ['flower', 1]]
};
/** Half the width of the collider of a trunk or a rock at scale 1. Every other prop is walk-through. */
const SOLID: Partial<Record<PropKind, number>> = { pine: 0.14, round: 0.16, rock: 0.3 };

/** Everything in one chunk, from the seed alone: the same answer whenever and in whatever order it is asked. Solids and water never leave their chunk. */
export function chunkDescriptor(seed: number, cx: number, cz: number): ChunkDescriptor {
  const x0 = cx * CHUNK, z0 = cz * CHUNK;
  const solids = LANDMARKS.filter((l) => l.cx === cx && l.cz === cz).map((l) => l.footprint);

  const water: Ellipse[] = [];
  let rand = stream(seed, cx, cz, CHANNEL.water);
  for (let i = 0; i < 2; i++) {
    const rx = 1.5 + rand() * 2.5, rz = 1.5 + rand() * 2.5, x = x0 + rx + rand() * (CHUNK - 2 * rx), z = z0 + rz + rand() * (CHUNK - 2 * rz);
    if (biomeAt(seed, x, z) === 'coast' && !reserved(x, z, Math.max(rx, rz) + MARGIN)) water.push({ x, z, rx, rz });
  }

  // An optional clearing holds the enemy slots. It gives way to authored ground and to water; trunks and rocks then give way to it.
  rand = stream(seed, cx, cz, CHANNEL.enemy);
  const clearing = { x: x0 + 3 + rand() * 10, z: z0 + 3 + rand() * 10, r: 2 + rand() }, count = 1 + Math.floor(rand() * 3);
  const open = rand() < 0.4 && !reserved(clearing.x, clearing.z, clearing.r + 2) && !water.some((w) => inWater(w, clearing.x, clearing.z, clearing.r));
  const enemySlots: Point[] = [];
  for (let i = 0; open && i < count; i++) {
    const angle = rand() * Math.PI * 2, d = rand() * (clearing.r - 0.6);
    enemySlots.push({ x: clearing.x + Math.cos(angle) * d, z: clearing.z + Math.sin(angle) * d });
  }

  rand = stream(seed, cx, cz, CHANNEL.decor);
  const props: Prop[] = [];
  for (let i = 0; i < MAX_PROPS; i++) {
    const x = x0 + 0.5 + rand() * (CHUNK - 1), z = z0 + 0.5 + rand() * (CHUNK - 1), roll = rand(), scale = 0.7 + rand() * 0.6, turn = rand() * Math.PI * 2, tone = rand();
    const kind = MIX[biomeAt(seed, x, z)].find(([, odds]) => roll < odds)[0], half = (SOLID[kind] ?? 0) * scale;
    if (reserved(x, z, half + MARGIN) || water.some((w) => inWater(w, x, z, half))) continue;
    if (half && open && Math.hypot(x - clearing.x, z - clearing.z) < clearing.r + half) continue;
    props.push({ kind, x, z, scale, turn, tone });
    if (half) solids.push({ x0: x - half, z0: z - half, x1: x + half, z1: z + half });
  }
  return { cx, cz, biome: biomeAt(seed, x0 + CHUNK / 2, z0 + CHUNK / 2), props, solids, water, enemySlots };
}

/** The nine resident chunks around the player's chunk, nearest first. */
export const residentWindow = (cx: number, cz: number): [number, number][] =>
  [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]].map(([dx, dz]) => [cx + dx, cz + dz]);

/** What to load and what to evict when the player stands in chunk (cx, cz). Evict first, then load, and the resident set never passes nine. */
export function streamUpdate(resident: Iterable<string>, cx: number, cz: number): { load: [number, number][]; evict: string[] } {
  const have = new Set(resident), want = residentWindow(cx, cz), keep = new Set(want.map(([x, z]) => chunkKey(x, z)));
  return { load: want.filter(([x, z]) => !have.has(chunkKey(x, z))), evict: [...have].filter((key) => !keep.has(key)) };
}

/**
 * The free cells of one chunk for a footprint of radius r: CELLS × CELLS, row-major from the low corner of the chunk.
 * It samples the footprints of the eight neighbours too, so a seam is not a wall.
 */
export function occupancy(seed: number, cx: number, cz: number, r: number, at = (x: number, z: number) => chunkDescriptor(seed, x, z)) {
  const free = new Uint8Array(CELLS * CELLS).fill(1), x0 = cx * CHUNK, z0 = cz * CHUNK;
  const block = (b: Rect, hit: (x: number, z: number) => boolean) => {
    const c1 = Math.min(CELLS - 1, Math.floor((b.x1 + r - x0) / CELL)), r1 = Math.min(CELLS - 1, Math.floor((b.z1 + r - z0) / CELL));
    for (let row = Math.max(0, Math.floor((b.z0 - r - z0) / CELL)); row <= r1; row++) {
      for (let col = Math.max(0, Math.floor((b.x0 - r - x0) / CELL)); col <= c1; col++) {
        if (hit(x0 + (col + 0.5) * CELL, z0 + (row + 0.5) * CELL)) free[row * CELLS + col] = 0;
      }
    }
  };
  for (const [nx, nz] of residentWindow(cx, cz)) {
    const chunk = at(nx, nz);
    for (const b of chunk.solids) block(b, (x, z) => rectDistance(x, z, b) < r);
    for (const w of chunk.water) block({ x0: w.x - w.rx, z0: w.z - w.rz, x1: w.x + w.rx, z1: w.z + w.rz }, (x, z) => inWater(w, x, z, r));
  }
  return free;
}

const EVERYWHERE: Rect = { x0: -Infinity, z0: -Infinity, x1: Infinity, z1: Infinity };

/** The resident 3 × 3 window of one seed, and the one surface that walking, dashing, spawning and routing all ask. */
export class World {
  readonly seed: number;
  /** The footprint radius that occupancy cells and routes are sampled for. */
  readonly radius: number;
  readonly chunks = new Map<string, ChunkDescriptor>();
  private cells = new Map<string, Uint8Array>();
  private area: Rect | null = null;
  private grid: Grid | null = null;

  constructor(seed: number, radius: number) {
    this.seed = seed >>> 0;
    this.radius = radius;
  }

  /** Moves the window to the 3 × 3 around chunk (cx, cz) and reports what came and what went. A route planned before a change is stale. */
  update(cx: number, cz: number): { load: ChunkDescriptor[]; evict: string[] } {
    const { load, evict } = streamUpdate(this.chunks.keys(), cx, cz);
    for (const key of evict) { this.chunks.delete(key); this.cells.delete(key); }
    const loaded = load.map(([x, z]) => chunkDescriptor(this.seed, x, z));
    for (const chunk of loaded) this.chunks.set(chunkKey(chunk.cx, chunk.cz), chunk);
    if (load.length) {
      this.area = { x0: (cx - 1) * CHUNK, z0: (cz - 1) * CHUNK, x1: (cx + 2) * CHUNK, z1: (cz + 2) * CHUNK };
      this.grid = null;
    }
    return { load: loaded, evict };
  }

  /** True where a footprint of radius r cannot stand. It asks every chunk the circle touches; a chunk that is not loaded is solid. */
  blocked(x: number, z: number, r: number) {
    const [c0, r0] = chunkOf(x - r, z - r), [c1, r1] = chunkOf(x + r, z + r);
    for (let cz = r0; cz <= r1; cz++) for (let cx = c0; cx <= c1; cx++) {
      const chunk = this.chunks.get(chunkKey(cx, cz));
      if (!chunk || chunk.solids.some((b) => rectDistance(x, z, b) < r) || chunk.water.some((w) => inWater(w, x, z, r))) return true;
    }
    return false;
  }

  step(x: number, z: number, dx: number, dz: number, r: number) {
    return step(x, z, dx, dz, r, [], EVERYWHERE, (px, pz, pr) => this.blocked(px, pz, pr));
  }

  /** A route over the resident window, ending on the goal; null when there is none or when either end is outside the window. */
  path(fromX: number, fromZ: number, toX: number, toZ: number): [number, number][] | null {
    const a = this.area, inside = (x: number, z: number) => x >= a.x0 && x < a.x1 && z >= a.z0 && z < a.z1;
    if (!a || !inside(fromX, fromZ) || !inside(toX, toZ) || this.blocked(toX, toZ, this.radius)) return null;
    const grid = this.grid ??= this.stitch(), goal = grid.index(toX, toZ);
    if (!grid.free[goal]) return null;
    const [goalX, goalZ] = grid.center(goal);
    // ponytail: Grid.path is an uninformed search, so a far goal sweeps most of the 192 × 192 window. Give Grid a heuristic in collide.ts if a route ever costs a frame.
    const route = grid.path(fromX, fromZ, (x, z) => x === goalX && z === goalZ);
    route?.push([toX, toZ]);
    return route;
  }

  /** The nine cached chunk occupancies as one Grid. Grid itself blocks the band within a radius of the unloaded edge. */
  private stitch() {
    const grid = new Grid(this.area, CELL, this.radius, []);
    const [wx, wz] = chunkOf(this.area.x0, this.area.z0);
    for (const [key, chunk] of this.chunks) {
      let cells = this.cells.get(key);
      if (!cells) this.cells.set(key, cells = occupancy(this.seed, chunk.cx, chunk.cz, this.radius, (x, z) => this.chunks.get(chunkKey(x, z)) ?? chunkDescriptor(this.seed, x, z)));
      const first = (chunk.cz - wz) * CELLS * grid.cols + (chunk.cx - wx) * CELLS;
      for (let row = 0; row < CELLS; row++) for (let col = 0; col < CELLS; col++) {
        if (!cells[row * CELLS + col]) grid.free[first + row * grid.cols + col] = 0;
      }
    }
    return grid;
  }
}
