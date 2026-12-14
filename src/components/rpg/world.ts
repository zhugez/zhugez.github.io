import { pop, push, rectDistance, step, type Rect, type Solid } from '../collide.ts';

/** The seeded mainland as plain data: no three.js here. Every x and z is a mainland world coordinate; a view subtracts the player's chunk origin before it draws. */

/** Bump when generation changes, so an old save does not wake up inside a tree. */
export const WORLD_GEN = 1;
export const CHUNK = 16;
export const CELL = 0.25;
export const CELLS = CHUNK / CELL;
/** Cells along one side of the resident 3 × 3 window. */
const SIDE = 3 * CELLS;
export const MAX_PROPS = 64;
export const TRAIL_WIDTH = 1.2;
export const GATES = [13.3, 18.8];
export const GATE_HALF = 1.17;
const posts = GATES.flatMap(z => [8-GATE_HALF, 8+GATE_HALF].map(x => ({ x0: x-.1, x1: x+.1, z0: z-.1, z1: z+.1 })));
export const DUMMY = { id: 'training', x: 8.97, z: 8.33 };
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

/**
 * The collider of the bench that stands behind a rest spot (world-view.ts draws it there). It ends 0.25 short of the spot, so a footprint rests on the spot, and inside the apron of the bench, so no scatter meets it.
 * ponytail: 0.07 narrower than the seat on each side, or the arrival bench would reach into the trail. Move that bench if the character shows through the end of a seat; that moves scatter, so bump WORLD_GEN with it.
 */
export const benchSolid = (spot: Point): Rect => ({ x0: spot.x - 0.43, z0: spot.z + 0.25, x1: spot.x + 0.43, z1: spot.z + 0.65 });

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

/**
 * True in the water, or within pad of its shore. With a pad the test is conservative: it never misses a footprint that touches the shore.
 * Its bound is the distance to the tangent at the shore point that lies toward (x, z), which is never more than the distance to the shore itself and is that distance for a round pond.
 */
export function inWater(w: Ellipse, x: number, z: number, pad = 0) {
  const dx = x - w.x, dz = z - w.z, g = Math.sqrt((dx / w.rx) ** 2 + (dz / w.rz) ** 2);
  if (g < 1 || !(pad > 0)) return g < 1;
  return g * (g - 1) / Math.sqrt((dx / (w.rx * w.rx)) ** 2 + (dz / (w.rz * w.rz)) ** 2) < pad;
}
/** Scatter keeps the test it shipped with, which pads both radii and so reaches less far along a diagonal shore. Changing it would move props and clearings, and WORLD_GEN with them. */
const scatterInWater = (w: Ellipse, x: number, z: number, pad: number) => ((x - w.x) / (w.rx + pad)) ** 2 + ((z - w.z) / (w.rz + pad)) ** 2 < 1;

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
  const solids = LANDMARKS.filter((l) => l.cx === cx && l.cz === cz).flatMap((l) => [l.footprint, benchSolid(l.bench)]);

  const gates = cx === 0 ? posts.filter(post => Math.floor(post.z0 / CHUNK) === cz) : [];
  solids.push(...gates);
  if (!cx && !cz) solids.push({ x0: DUMMY.x - .17, x1: DUMMY.x + .17, z0: DUMMY.z - .17, z1: DUMMY.z + .17 });
  const water: Ellipse[] = [];
  let rand = stream(seed, cx, cz, CHANNEL.water);
  for (let i = 0; i < 2; i++) {
    const rx = 1.5 + rand() * 2.5, rz = 1.5 + rand() * 2.5, x = x0 + rx + rand() * (CHUNK - 2 * rx), z = z0 + rz + rand() * (CHUNK - 2 * rz);
    if (biomeAt(seed, x, z) === 'coast' && !reserved(x, z, Math.max(rx, rz) + MARGIN)
        && !gates.some(post => rectDistance(x, z, post) < Math.max(rx, rz) + MARGIN)) water.push({ x, z, rx, rz });
  }

  // An optional clearing holds the enemy slots. It gives way to authored ground and to water; trunks and rocks then give way to it.
  rand = stream(seed, cx, cz, CHANNEL.enemy);
  const clearing = { x: x0 + 3 + rand() * 10, z: z0 + 3 + rand() * 10, r: 2 + rand() }, count = 1 + Math.floor(rand() * 3);
  const open = rand() < 0.4 && !reserved(clearing.x, clearing.z, clearing.r + 2) && !water.some((w) => scatterInWater(w, clearing.x, clearing.z, clearing.r));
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
    if (reserved(x, z, half + MARGIN) || gates.some(post => rectDistance(x, z, post) < half + MARGIN) || water.some((w) => scatterInWater(w, x, z, half))) continue;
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
/** How often a search starts over around legs that turned out to cross a solid before it gives up. */
const REROUTES = 16;

/** A route in the making. run works until the deadline, a performance.now() time, and returns true once route holds the answer: the way that ends on the goal, or null. */
export type Search = { done: boolean; route: [number, number][] | null; run(deadline?: number): boolean };

/** The resident 3 × 3 window of one seed, and the one surface that walking, dashing, spawning and routing all ask. */
export class World {
  readonly seed: number;
  /** The footprint radius that occupancy cells and routes are sampled for. */
  readonly radius: number;
  readonly chunks = new Map<string, ChunkDescriptor>();
  /** The chunks of the window again, row-major from chunk (wx, wz): blocked() finds its chunk without building a key. */
  private window: ChunkDescriptor[] = [];
  private wx = 0;
  private wz = 0;
  private cells = new Map<string, Uint8Array>();
  private area: Rect | null = null;
  /** The free cells of the whole window, SIDE × SIDE, and the chunks that are not copied into them yet. */
  private free = new Uint8Array(0);
  private cold: ChunkDescriptor[] = [];
  /** Legs between neighbouring free cells that cross a solid, as low cell × SIDE² + high cell. */
  private banned = new Set<number>();
  /** Counts the windows. A search that began in another window is stale. */
  private moves = 0;
  /** The arrays of the last finished search, for the next one: a fresh set for every route keeps the garbage collector busy for longer than the search takes. */
  private spare: { cost: Float32Array; from: Int32Array; closed: Uint8Array } | null = null;
  private solid: Solid = (x, z, r) => this.blocked(x, z, r);

  /** Throws on a radius that is not positive and finite: a route has no substep to sweep with it. */
  constructor(seed: number, radius: number) {
    if (!(radius > 0 && Number.isFinite(radius))) throw new RangeError(`World needs a positive, finite footprint radius, got ${radius}`);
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
      this.wx = cx - 1;
      this.wz = cz - 1;
      for (const chunk of this.chunks.values()) this.window[(chunk.cz - this.wz) * 3 + chunk.cx - this.wx] = chunk;
      this.free = new Uint8Array(SIDE * SIDE);
      this.cold = [...this.chunks.values()];
      this.banned.clear();
      this.moves++;
    }
    return { load: loaded, evict };
  }

  /** True where a footprint of radius r cannot stand. It asks every chunk the circle touches; a chunk that is not loaded is solid, and so is a place that is not a number. */
  blocked(x: number, z: number, r: number) {
    const c0 = Math.floor((x - r) / CHUNK) - this.wx, c1 = Math.floor((x + r) / CHUNK) - this.wx, r0 = Math.floor((z - r) / CHUNK) - this.wz, r1 = Math.floor((z + r) / CHUNK) - this.wz;
    if (!(c0 >= 0 && r0 >= 0 && c1 <= 2 && r1 <= 2) || !this.window.length) return true;
    for (let cz = r0; cz <= r1; cz++) for (let cx = c0; cx <= c1; cx++) {
      const { solids, water } = this.window[cz * 3 + cx];
      for (let i = 0; i < solids.length; i++) if (rectDistance(x, z, solids[i]) < r) return true;
      for (let i = 0; i < water.length; i++) if (inWater(water[i], x, z, r)) return true;
    }
    return false;
  }

  /** Moves by (dx, dz) and slides along what is in the way. A radius that is not positive and finite, or a move that is not finite, comes back as the start unchanged (step in collide.ts). */
  step(x: number, z: number, dx: number, dz: number, r: number) {
    return step(x, z, dx, dz, r, [], EVERYWHERE, this.solid);
  }

  /** True when the footprint walks the straight leg from a to b without touching anything: the substeps that step() takes, so the character follows a clear leg without sliding. */
  private clear(ax: number, az: number, bx: number, bz: number) {
    const r = this.radius, n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / (r * 0.5))), sx = (bx - ax) / n, sz = (bz - az) / n;
    for (let i = 0; i < n; i++) if (this.blocked(ax += sx, az += sz, r)) return false;
    return true;
  }

  /**
   * Readies the routing cells of the window one chunk at a time, until the deadline, a performance.now() time. True while chunks remain.
   * The mainland calls it every frame, so the cells of a new window are there before a route asks for them.
   */
  warm(deadline = Infinity) {
    while (this.cold.length) {
      const chunk = this.cold.pop()!, key = chunkKey(chunk.cx, chunk.cz);
      let cells = this.cells.get(key);
      if (!cells) this.cells.set(key, cells = occupancy(this.seed, chunk.cx, chunk.cz, this.radius, (x, z) => this.chunks.get(chunkKey(x, z)) ?? chunkDescriptor(this.seed, x, z)));
      const first = (chunk.cz - this.wz) * CELLS * SIDE + (chunk.cx - this.wx) * CELLS;
      for (let row = 0; row < CELLS; row++) this.free.set(cells.subarray(row * CELLS, (row + 1) * CELLS), first + row * SIDE);
      // The band within a radius of the unloaded edge is solid, as it is for blocked().
      if (!this.cold.length) for (let k = 0; k < SIDE && (k + 0.5) * CELL < this.radius; k++) for (let i = 0; i < SIDE; i++) {
        this.free[k * SIDE + i] = this.free[(SIDE - 1 - k) * SIDE + i] = this.free[i * SIDE + k] = this.free[i * SIDE + SIDE - 1 - k] = 0;
      }
      if (performance.now() >= deadline) break;
    }
    return this.cold.length > 0;
  }

  /** A route over the resident window, ending on the goal; null when there is none or when either end is outside the window. It works until it has the answer: plan() spreads the same search over frames. */
  path(fromX: number, fromZ: number, toX: number, toZ: number): [number, number][] | null {
    const search = this.plan(fromX, fromZ, toX, toZ);
    search.run();
    return search.route;
  }

  /**
   * Starts the search for a route and does none of its work: run() does, in slices.
   * Every leg of the route is one the footprint walks, the first from the exact start and the last to the exact goal: the search leaves and arrives only by cells with a clear leg, and starts over around a leg between cells that crosses a solid.
   */
  plan(fromX: number, fromZ: number, toX: number, toZ: number): Search {
    const a = this.area, moves = this.moves, inside = (x: number, z: number) => x >= a.x0 && x < a.x1 && z >= a.z0 && z < a.z1;
    const search: Search = { done: false, route: null, run: () => true };
    let cost: Float32Array, from: Int32Array, closed: Uint8Array, ends: Set<number>, heap: [number, number][], pops = 0, tries = 0;
    const finish = (route: [number, number][] | null) => {
      if (cost) this.spare = { cost, from, closed };
      search.route = route;
      return search.done = true;
    };
    if (!a || !inside(fromX, fromZ) || !inside(toX, toZ) || this.blocked(toX, toZ, this.radius)) { finish(null); return search; }

    const cellAt = (x: number, z: number) => Math.floor((z - a.z0) / CELL) * SIDE + Math.floor((x - a.x0) / CELL);
    const cx = (i: number) => a.x0 + (i % SIDE + 0.5) * CELL, cz = (i: number) => a.z0 + (Math.floor(i / SIDE) + 0.5) * CELL;
    const goal = cellAt(toX, toZ), goalCol = goal % SIDE, goalRow = Math.floor(goal / SIDE);
    // Slightly more than the distance over an open grid: of two ways of one length the search takes the one that heads for the goal.
    const ahead = (i: number) => {
      const dc = Math.abs(i % SIDE - goalCol), dr = Math.abs(Math.floor(i / SIDE) - goalRow);
      return (Math.max(dc, dr) + (Math.SQRT2 - 1) * Math.min(dc, dr)) * CELL * 1.001;
    };
    /** The free cells at and around the cell of (x, z) with a clear leg to the point. */
    const around = (x: number, z: number) => {
      const i = cellAt(x, z), col = i % SIDE, row = Math.floor(i / SIDE), found: number[] = [];
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
        const j = i + dr * SIDE + dc;
        if (col + dc >= 0 && col + dc < SIDE && row + dr >= 0 && row + dr < SIDE && this.free[j] && this.clear(x, z, cx(j), cz(j))) found.push(j);
      }
      return found;
    };
    // ponytail: the heap of collide.ts holds a pair per push, a few thousand short-lived arrays for a long route. Keep it in typed arrays if a profile shows collector pauses while a search runs.
    const begin = () => {
      cost.fill(Infinity);
      from.fill(-1);
      closed.fill(0);
      heap = [];
      for (const i of around(fromX, fromZ)) {
        cost[i] = Math.hypot(cx(i) - fromX, cz(i) - fromZ);
        push(heap, [cost[i] + ahead(i), i]);
      }
    };

    search.run = (deadline = Infinity) => {
      if (search.done) return true;
      if (moves !== this.moves) return finish(null);
      if (this.warm(deadline)) return false;
      if (!cost) {
        // Two points a step apart need no cells between them.
        if (Math.abs(toX - fromX) <= CELL && Math.abs(toZ - fromZ) <= CELL && this.clear(fromX, fromZ, toX, toZ)) return finish([[toX, toZ]]);
        ends = new Set(around(toX, toZ));
        if (!ends.size) return finish(null);
        ({ cost, from, closed } = this.spare ?? { cost: new Float32Array(SIDE * SIDE), from: new Int32Array(SIDE * SIDE), closed: new Uint8Array(SIDE * SIDE) });
        this.spare = null;
        begin();
      }
      while (heap.length) {
        if ((++pops & 31) === 0 && performance.now() >= deadline) return false;
        const i = pop(heap)[1];
        if (closed[i]) continue;
        closed[i] = 1;
        if (ends.has(i)) {
          const route: [number, number][] = [[toX, toZ]];
          let crossed = false;
          for (let k = i; k >= 0; k = from[k]) {
            route.push([cx(k), cz(k)]);
            if (from[k] >= 0 && !this.clear(cx(from[k]), cz(from[k]), cx(k), cz(k))) {
              this.banned.add(Math.min(k, from[k]) * SIDE * SIDE + Math.max(k, from[k]));
              crossed = true;
            }
          }
          if (!crossed) return finish(route.reverse());
          if (++tries > REROUTES) return finish(null);
          begin();
          continue;
        }
        const col = i % SIDE, row = Math.floor(i / SIDE);
        for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
          const nc = col + dc, nr = row + dr, j = nr * SIDE + nc;
          if ((!dr && !dc) || nc < 0 || nr < 0 || nc >= SIDE || nr >= SIDE || !this.free[j] || closed[j]) continue;
          // No diagonal past the corner of a blocked cell, and no leg that an earlier route found crossing a solid.
          if (dr && dc && (!this.free[row * SIDE + nc] || !this.free[nr * SIDE + col])) continue;
          if (this.banned.size && this.banned.has(Math.min(i, j) * SIDE * SIDE + Math.max(i, j))) continue;
          const next = cost[i] + (dr && dc ? Math.SQRT2 : 1) * CELL;
          if (next < cost[j]) { cost[j] = next; from[j] = i; push(heap, [next + ahead(j), j]); }
        }
      }
      return finish(null);
    };
    return search;
  }
}
