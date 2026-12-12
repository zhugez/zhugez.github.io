import { createCombat, tick as combatTick, TICK, type BugSpawn, type CombatEvent, type CombatInput, type CombatState, type CombatWorld, type Point } from './combat.ts';
import type { BenchId } from './progress.ts';
import { CHANNEL, LANDMARKS, WORLD_GEN, chunkKey, hash, reserved, type ChunkDescriptor, type World } from './world.ts';

export const MAX_ACTIVE_BUGS = 6;
const ACTIVE_RADIUS = 10;
// Clearings within this distance of arrival introduce combat with a single two-HP bug.
const STARTER_RANGE = 20;
const BUG_RADIUS = 0.2;
const LOS_RADIUS = 0.04;
const MAX_TICKS = 3;
const arrival = LANDMARKS[0].entrance;
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);

type Bug = CombatState['enemies'][number];
/** cleared: the bug was the last one alive of its clearing, the bugs of one chunk: an id without its slot number. */
export type EncounterEvent = CombatEvent | { type: 'xp'; enemyId: string; xp: number; cleared: boolean };

/** Only resident slots are used. The id preserves the original slot index, even when another slot cannot spawn. */
export function chunkSpawns(world: World, chunk: ChunkDescriptor): BugSpawn[] {
  const key = chunkKey(chunk.cx, chunk.cz);
  if (world.chunks.get(key) !== chunk) return [];
  const seed = hash(WORLD_GEN, world.seed, chunk.cx, chunk.cz, CHANNEL.enemy);
  const spawns = chunk.enemySlots.flatMap((p, i) =>
    reserved(p.x, p.z, BUG_RADIUS) || world.blocked(p.x, p.z, BUG_RADIUS)
      ? [] : [{ ...p, id: `${world.seed}:${key}:${i}`, hp: 3 + ((seed + i) & 1) }]);
  const nearest = spawns.reduce<BugSpawn | undefined>((best, spawn) =>
    !best || distance(spawn, arrival) < distance(best, arrival) ? spawn : best, undefined);
  return nearest && distance(nearest, arrival) <= STARTER_RANGE ? [{ ...nearest, hp: 2 }] : spawns;
}

export function advance(acc: number, dtSeconds: number): { acc: number; ticks: number } {
  const total = (Number.isFinite(acc) && acc > 0 ? acc : 0)
    + (Number.isFinite(dtSeconds) && dtSeconds > 0 ? dtSeconds : 0);
  const ticks = Math.floor(total / TICK);
  return ticks > MAX_TICKS ? { acc: 0, ticks: MAX_TICKS } : { acc: total - ticks * TICK, ticks };
}

/** The default move sweeps the player's footprint; the encounter tick selects the bug radius for enemy moves. */
export function createCombatWorld(world: World, peaceful = false): CombatWorld {
  return {
    peaceful,
    move: (x, z, dx, dz) => world.step(x, z, dx, dz, world.radius),
    losBlocked(a, b) {
      if (world.blocked(a.x, a.z, LOS_RADIUS) || world.blocked(b.x, b.z, LOS_RADIUS)) return true;
      const parts = Math.ceil(distance(a, b) / LOS_RADIUS);
      for (let i = 1; i < parts; i++) {
        const t = i / parts;
        if (world.blocked(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t, LOS_RADIUS)) return true;
      }
      return false;
    },
    rng: (seed) => (Math.imul(seed, 1664525) + 1013904223) >>> 0,
  };
}

/** One session per mainland World. Only cleared ids persist outside the active pool; none are saved. */
export function createEncounters(world: World) {
  const cleared = new Set<string>();
  let residents: ChunkDescriptor[] = [], spawns: BugSpawn[] = [];

  function sync(state: CombatState): CombatState {
    let matched = 0;
    for (const chunk of world.chunks.values()) {
      if (chunk !== residents[matched]) break;
      matched++;
    }
    if (matched !== world.chunks.size || matched !== residents.length) {
      residents = [...world.chunks.values()];
      spawns = residents.flatMap((chunk) => chunkSpawns(world, chunk));
    }

    const prior = new Map(state.enemies.map((bug) => [bug.id, bug]));
    const nearby: { spawn: BugSpawn; bug?: Bug; d: number }[] = [];
    for (const spawn of spawns) {
      const bug = prior.get(spawn.id);
      if (cleared.has(spawn.id) && bug?.phase !== 'dissolve') continue;
      const d = distance(state.player, bug ?? spawn);
      if (d <= ACTIVE_RADIUS) nearby.push({ spawn, bug, d });
    }
    nearby.sort((a, b) => a.d - b.d || (a.spawn.id < b.spawn.id ? -1 : 1));
    const active = nearby.slice(0, MAX_ACTIVE_BUGS);
    if (active.length === state.enemies.length && active.every(({ bug }, i) => bug === state.enemies[i])) return state;
    const entered = active.filter(({ bug }) => !bug).map(({ spawn }) => spawn);
    const fresh = entered.length ? createCombat(state.player, entered).enemies : [];
    let i = 0;
    return { ...state, enemies: active.map(({ bug }) => bug ?? fresh[i++]) };
  }

  function tick(state: CombatState, input: CombatInput, peaceful: boolean, lastBench: BenchId): {
    state: CombatState; events: EncounterEvent[]; respawnBench: BenchId | null;
  } {
    if (input.paused) return { state, events: [], respawnBench: null };
    const adapter = createCombatWorld(world, peaceful), movePlayer = adapter.move;
    const { player } = state, walk = input.walk;
    // combat.tick calls move once for a walking/active-dodging player before any bug moves.
    // Match its walk guard and cooldown decrement; coordinates cannot identify overlapping actors.
    let playerMoves = player.dodgeTicks > 0 || (input.dodge && player.dodgeCooldown <= 1)
      || (walk && Number.isFinite(walk.x) && Number.isFinite(walk.z) && (walk.x !== 0 || walk.z !== 0));
    adapter.move = (...args) => {
      if (!playerMoves) return world.step(...args, BUG_RADIUS);
      playerMoves = false;
      return movePlayer(...args);
    };
    const result = combatTick(sync(state), input, adapter);
    const events: EncounterEvent[] = [];
    for (const event of result.events) {
      events.push(event);
      // Commit on the lethal hit: leaving the pool or a KO can interrupt the dissolve.
      if (event.type === 'hit' && event.hp === 0 && !cleared.has(event.enemyId)) {
        cleared.add(event.enemyId);
        // Decided here, on the bugs of this tick: a knock-out in the same tick returns none of them.
        const clearing = event.enemyId.slice(0, event.enemyId.lastIndexOf(':') + 1);
        events.push({ type: 'xp', enemyId: event.enemyId, xp: 2, cleared: !result.state.enemies.some((bug) => bug.hp > 0 && bug.id.startsWith(clearing)) });
      }
    }
    if (result.state.player.hp <= 0) {
      return { state: createCombat(result.state.player, [], result.state.seed), events, respawnBench: lastBench };
    }
    return { state: result.state, events, respawnBench: null };
  }

  return {
    sync,
    tick,
    rest(state: CombatState): CombatState {
      cleared.clear();
      return createCombat(state.player, [], state.seed);
    },
  };
}
