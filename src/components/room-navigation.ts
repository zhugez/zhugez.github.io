// The .ts extensions let node load this module for scripts/check-rpg-hub.mjs.
import { Grid, hits, rectDistance, step, type Rect } from './collide.ts';
import { FLOOR, ROOM, SLAB, WALL_RECTS } from './room-layout.ts';
import { GROUND, WORLD, gardenSolids, offLand } from './feature-garden.ts';

export const RADIUS = 0.17;
export const REACH = 0.6;
const CELL = 0.08;

export type Point = [number, number];
type Goal = (x: number, z: number) => boolean;
type Vec = { x: number; y: number; z: number };
const inside = (x: number, z: number, b: Rect) => x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1;

export const groundAt = (x: number, z: number) => inside(x, z, SLAB) ? FLOOR : GROUND;

/** The walk surface of the island and the one position of the character on it. Every move goes through here. */
export function createNavigation() {
  const rects: Rect[] = [];
  let grid: Grid | undefined, x = 0, z = 0, route: Point[] = [], stuck = 0, ready = false, home: Point = [0, 0];
  const near = (px: number, pz: number, reach: number): Goal => (cx, cz) => Math.hypot(cx - px, cz - pz) < reach;

  /** Plans a route to the first goal with a way to it. False when there is none; the old route stays. */
  function routeTo(goals: Goal[], here: boolean) {
    for (const goal of goals) {
      const path = here && goal(x, z) ? [] : grid?.path(x, z, goal);
      if (!path) continue;
      route = path;
      stuck = 0;
      return true;
    }
    return false;
  }

  return {
    get x() { return x; },
    get z() { return z; },
    get ready() { return ready; },
    get routing() { return route.length > 0; },
    get home() { return home; },
    height: () => groundAt(x, z),

    /** Spawns the character on the most open floor near the middle of the room. False when the room has no free floor. */
    build(furniture: Rect[]) {
      rects.push(...furniture, ...WALL_RECTS, ...gardenSolids());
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
      const [nx, nz] = step(x, z, dx, dz, RADIUS, rects, WORLD, offLand);
      const moved = Math.hypot(nx - x, nz - z) > 1e-4;
      if (moved) stuck = 0;
      else if (route.length && ++stuck > 12) route = [];
      x = nx;
      z = nz;
      return moved;
    },

    /** The next leg of the route: its direction and its length, at most limit. Null at a waypoint and without a route. */
    leg(limit: number): [number, number, number] | null {
      if (!route.length) return null;
      const [wx, wz] = route[0], d = Math.hypot(wx - x, wz - z);
      if (d < 0.02) { route.shift(); return null; }
      return [(wx - x) / d, (wz - z) / d, Math.min(limit, d)];
    },

    routeToTarget(rect: Rect, seat?: { x: number; z: number }) {
      return routeTo([
        ...(seat ? [0.5, 0.65, 0.85].map((reach) => near(seat.x, seat.z, reach)) : []),
        ...[RADIUS + 0.14, REACH, REACH + 0.25, REACH + 0.65].map((reach): Goal => (cx, cz) => rectDistance(cx, cz, rect) < reach),
      ], true);
    },
    routeToPoint: (px: number, pz: number) => routeTo([near(px, pz, 0.08), near(px, pz, 0.4)], false),
    cancel() { route = []; },

    /** Puts the character at (x, z) when its footprint fits there. A route stays as it is. */
    warp(px: number, pz: number) {
      if (hits(px, pz, RADIUS, rects, WORLD, offLand)) return false;
      x = px;
      z = pz;
      return true;
    },

    /** Where a ray meets the ground: the slab, or past it the lawn, which lies lower. Null off the land. */
    pick(origin: Vec, direction: Vec): Point | null {
      const at = (y: number): Point | null => {
        const t = (y - origin.y) / direction.y;
        return t >= 0 && Number.isFinite(t) ? [origin.x + direction.x * t, origin.z + direction.z * t] : null;
      };
      let hit = at(FLOOR);
      if (hit && !inside(hit[0], hit[1], SLAB)) hit = at(GROUND);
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
