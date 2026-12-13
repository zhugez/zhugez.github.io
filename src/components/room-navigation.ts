// The .ts extensions let node load this module for scripts/check-rpg-hub.mjs.
import { Grid, hits, rectDistance, step, type Rect } from './collide.ts';
import { HOUSE, COURT, STAIR, UPPER, UPPER_WALLS, WINGS, FURNITURE, PARTITIONS, wingAt } from './house-layout.ts';
import { FLOOR, ROOM, SLAB, WALL_RECTS } from './room-layout.ts';
import { GROUND, WORLD, gardenSolids, offLand } from './feature-garden.ts';

export const RADIUS = 0.17;
export const REACH = 0.6;
const CELL = 0.08;

export type Point = [number, number];
type Goal = (x: number, z: number) => boolean;
type Vec = { x: number; y: number; z: number };
const inside = (x: number, z: number, b: Rect) => x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1;

export const groundAt = (x: number, z: number) => inside(x, z, SLAB) || WINGS.some((area) => inside(x, z, area)) ? FLOOR : GROUND;

/** A route the mainland may still be searching for. route is undefined until the answer is known: then the way that ends on the goal, or null. */
export type Plan = { readonly route: Point[] | null | undefined };

/** Flat ground away from the island, in coordinates of its own: the mainland. It loads around the character, and what is not loaded is solid. */
export type Surface = {
  height: number;
  /** Ground is loaded at least this far around the character, and a route is planned over no more than that. */
  reach: number;
  blocked(x: number, z: number, r: number): boolean;
  step(x: number, z: number, dx: number, dz: number, r: number): Point;
  /** Plans a route that ends on the goal. Null when it is known at once that there is none; a long search answers some frames later. */
  path(fromX: number, fromZ: number, toX: number, toZ: number): Plan | null;
};

export type Navigation = ReturnType<typeof createNavigation>;

/** The walk surface under the character, the island or the mainland, and the one position of the character on it. Every move goes through here. */
export function createNavigation() {
  const rects: Rect[] = [];
  const roof = { ...HOUSE, z1: STAIR.z1 + .72 };
  const foot: Point = [(STAIR.x0 + STAIR.x1) / 2, STAIR.z1 + .13];
  const inFlight = (px: number, pz: number) => pz <= STAIR.z1 && pz > STAIR.z0 && px >= STAIR.x0 + RADIUS && px <= STAIR.x1 - RADIUS;
  let upper = false, ascending = false, deck: Grid | undefined;
  let grid: Grid | undefined, x = 0, z = 0, route: Point[] = [], stuck = 0, ready = false, home: Point = [0, 0];
  // land: the mainland while the character is on it. far: the end of a mainland walk that the route does not reach yet.
  let land: Surface | null = null, far: Point | null = null;
  // plan: a mainland route still being searched for, with the shorter reaches to try if it finds none. The character waits for it.
  let plan: { search: Plan; goal: Point; rest: number[] } | null = null;
  const halt = () => { route = []; far = null; plan = null; };
  const near = (px: number, pz: number, reach: number): Goal => (cx, cz) => Math.hypot(cx - px, cz - pz) < reach;

  /** Mainland: plans the next stretch of a walk to goal. A goal past the loaded ground is reached in hops along the straight line to it. The land may take some frames to answer: the walk has begun all the same, and leg() reads the answer. */
  function hop(goal: Point, first: boolean, reaches?: number[]) {
    const [gx, gz] = goal, d = Math.hypot(gx - x, gz - z), span = land!.reach, rest = reaches ?? [d, span * 0.75, span * 0.5, span * 0.25];
    while (rest.length) {
      const reach = rest.shift()!, search = d > 0 && reach <= d ? land!.path(x, z, x + (gx - x) * reach / d, z + (gz - z) * reach / d) : null;
      if (!search || search.route === null) continue;
      route = search.route ?? [];
      stuck = 0;
      far = reach < d ? goal : null;
      plan = search.route ? null : { search, goal, rest };
      return true;
    }
    if (first) return false;
    plan = null;
    // ponytail: greedy hops with no memory of a dead end. A later hop that finds no way heads straight for the goal, and move() ends a walk that stays blocked. Route along the trail if walks start to end in the woods.
    route = [goal];
    far = null;
    return true;
  }

  /** Takes an end point that a sweep has found already. False when the character stays where it is. A route that stays blocked ends. */
  function commit(nx: number, nz: number) {
    const moved = Math.hypot(nx - x, nz - z) > 1e-4;
    if (moved) stuck = 0;
    else if (route.length && ++stuck > 12) { route = []; far = null; }
    x = nx;
    z = nz;
    return moved;
  }

  // A wall-mounted object can be closer from the lawn than from inside. Only the front is open.
  function canApproach(rect: Rect, px = x, pz = z) {
    if (land) return true;
    const cx = (rect.x0 + rect.x1) / 2, cz = (rect.z0 + rect.z1) / 2;
    if (inside(cx, cz, SLAB)) return px >= ROOM.x0 && px <= ROOM.x1 && pz >= ROOM.z0;
    const wing = wingAt(cx, cz);
    return !wing || wing === wingAt(px, pz);
  }

  /** Plans a route to the first goal with a way to it. False when there is none; the old route stays. */
  function routeTo(goals: Goal[], here: boolean, upstairs = false) {
    const across = upper !== upstairs;
    const start: Point = across ? foot : [x, z];
    const approach = across ? (upper ? deck : grid)?.path(x, z, near(...foot, .065)) : [];
    if (!approach) return false;
    for (const goal of goals) {
      const path = !across && here && goal(x, z) ? [] : (upstairs ? deck : grid)?.path(...start, goal);
      if (!path) continue;
      ascending = upstairs;
      route = approach.concat(path);
      stuck = 0;
      return true;
    }
    return false;
  }

  return {
    get x() { return x; },
    get z() { return z; },
    get ready() { return ready; },
    get routing() { return route.length > 0 || !!plan; },
    get home() { return home; },
    /** True on the mainland. */
    get away() { return !!land; },
    get reach() { return land?.reach ?? Infinity; },
    get upstairs() { return upper; },
    height: () => land ? land.height : upper ? UPPER - (UPPER - GROUND) * Math.max(0, z - STAIR.z0) / (STAIR.z1 - STAIR.z0) : groundAt(x, z),

    /** Spawns the character on the most open floor near the middle of the room. False when the room has no free floor. */
    build(furniture: Rect[]) {
      rects.push(...furniture, ...WALL_RECTS, ...COURT, ...PARTITIONS, ...Object.values(FURNITURE), ...gardenSolids());
      deck = new Grid(roof, CELL, RADIUS, UPPER_WALLS);
      grid = new Grid(WORLD, CELL, RADIUS, rects, offLand);
      let open = -Infinity;
      for (let i = 0; i < grid.free.length; i++) {
        const [cx, cz] = grid.center(i);
        if (!grid.free[i] || !inside(cx, cz, ROOM)) continue;
        const clearance = rects.reduce((m, r) => Math.min(m, rectDistance(cx, cz, r)), 0.7);
        const score = clearance - 0.45 * Math.hypot(cx - 1.4, cz + 0.65);
        if (score > open) { open = score; x = cx; z = cz; ready = true; }
      }
      home = [x, z];
      return ready;
    },

    /** Moves by (dx, dz) and slides along what is in the way. False when the character stays where it is. A route that stays blocked ends. */
    move(dx: number, dz: number) {
      if (land) return commit(...land.step(x, z, dx, dz, RADIUS));
      const next = upper ? step(x, z, dx, dz, RADIUS, UPPER_WALLS, roof)
        : step(x, z, dx, dz, RADIUS, rects, WORLD, offLand);
      if (upper && next[1] > STAIR.z1) upper = false;
      else if (!upper && (!route.length || ascending) && inFlight(...next)) upper = true;
      return commit(...next);
    },
    /** For the fixed tick of the mainland (rpg/fight.ts), which sweeps the character itself: the end point of one attempted move, also of one that went nowhere. An idle tick commits nothing. */
    commit,

    /** The next leg of the route: its direction and its length, at most limit. Null at a waypoint and without a route. */
    leg(limit: number): [number, number, number] | null {
      if (plan) {
        const { search, goal, rest } = plan, found = search.route;
        if (found === undefined) return null;
        // A search that ends without a way tries the shorter reaches, then heads straight for the goal like any later hop.
        if (found) { route = found; plan = null; } else hop(goal, false, rest);
      }
      if (!route.length) return null;
      const [wx, wz] = route[0], d = Math.hypot(wx - x, wz - z);
      if (d < 0.02) {
        route.shift();
        if (!route.length && far) hop(far, false);
        return null;
      }
      return [(wx - x) / d, (wz - z) / d, Math.min(limit, d)];
    },

    canApproach: (rect: Rect, px = x, pz = z) => !upper && canApproach(rect, px, pz),
    /** seat: where to stand at the target. On the island a spot near it will do; on the mainland the walk ends on it, or without one on the middle of rect. */
    routeToTarget(rect: Rect, seat?: { x: number; z: number }) {
      if (land) {
        if (seat ? Math.hypot(seat.x - x, seat.z - z) < 0.3 : rectDistance(x, z, rect) < REACH) { halt(); return true; }
        return hop(seat ? [seat.x, seat.z] : [(rect.x0 + rect.x1) / 2, (rect.z0 + rect.z1) / 2], true);
      }
      return routeTo([
        ...(seat ? [0.5, 0.65, 0.85].map((reach) => near(seat.x, seat.z, reach)) : []),
        ...[RADIUS + 0.14, REACH, REACH + 0.25, REACH + 0.65].map((reach): Goal => (cx, cz) => rectDistance(cx, cz, rect) < reach),
      ].map((goal) => (cx, cz) => canApproach(rect, cx, cz) && goal(cx, cz)), true);
    },
    routeToPoint(px: number, pz: number, upstairs = upper && pz <= STAIR.z0) {
      return land ? hop([px, pz], true) : routeTo([near(px, pz, 0.08), near(px, pz, 0.4)], false, upstairs || inFlight(px, pz));
    },
    cancel() { halt(); },

    /** Puts the character at (x, z) when its footprint fits there. A route stays as it is. */
    warp(px: number, pz: number) {
      if (land ? land.blocked(px, pz, RADIUS) : hits(px, pz, RADIUS, rects, WORLD, offLand)) return false;
      upper = false;
      x = px;
      z = pz;
      return true;
    },

    /** Moves the character onto another surface at (x, z); null is the island. False, with nothing changed, when its footprint does not fit there. Ground that is not loaded is solid, so a crossing happens only once the far side is ready. */
    travel(surface: Surface | null, px: number, pz: number) {
      if (surface ? surface.blocked(px, pz, RADIUS) : hits(px, pz, RADIUS, rects, WORLD, offLand)) return false;
      upper = false;
      land = surface;
      x = px;
      z = pz;
      halt();
      return true;
    },

    /** Where a ray meets the ground: the slab, or past it the lawn, which lies lower. Null off the land. */
    pick(origin: Vec, direction: Vec, upstairs = upper): Point | null {
      const at = (y: number): Point | null => {
        const t = (y - origin.y) / direction.y;
        return t >= 0 && Number.isFinite(t) ? [origin.x + direction.x * t, origin.z + direction.z * t] : null;
      };
      if (land) {
        const spot = at(land.height);
        return spot && !land.blocked(spot[0], spot[1], RADIUS) ? spot : null;
      }
      if (upstairs) {
        const top = at(UPPER);
        if (top && inside(...top, HOUSE)) return top;
      }
      const slope = (UPPER - GROUND) / (STAIR.z1 - STAIR.z0);
      const t = (UPPER - origin.y - slope * (origin.z - STAIR.z0)) / (direction.y + slope * direction.z);
      const stair: Point = [origin.x + direction.x * t, origin.z + direction.z * t];
      if (t >= 0 && inFlight(...stair)) return stair;
      let hit = at(FLOOR);
      if (hit && groundAt(...hit) !== FLOOR) hit = at(GROUND);
      return hit && !offLand(hit[0], hit[1], 0) ? hit : null;
    },

    roomSpot(rand = Math.random): Point | null {
      for (let tries = 0; grid && tries < 60; tries++) {
        const cell = Math.floor(rand() * grid.free.length);
        const [cx, cz] = grid.center(cell);
        if (grid.free[cell] && inside(cx, cz, ROOM)) return [cx, cz];
      }
      return null;
    },
  };
}
