import { DUMMY } from './world.ts';

export const TICK = 1 / 30;

export const ARTS = {
  gale:   { name: 'Gale',      key: '1', range: 3.6, damage: 2, hits: [7],         end: 17, cooldown: 75 },
  bloom:  { name: 'Bloom',     key: '2', range: 2.2, damage: 2, hits: [13],        end: 26, cooldown: 165 },
  spiral: { name: 'Spiral',    key: '3', range: 2.6, damage: 1, hits: [6, 12, 18], end: 29, cooldown: 210 },
  nova:   { name: 'Starfall',  key: 'R', range: 5,   damage: 5, hits: [40],        end: 72, cooldown: 540 },
};
export type Art = keyof typeof ARTS;
export const arts = Object.keys(ARTS) as Art[];
const ATTACK_REACH = 0.85;
const ARC_COS = Math.cos(50 * Math.PI / 180);
const ARC_SIN = Math.sin(50 * Math.PI / 180);
const ATTACK_ACTIVE = 3;
export const ATTACK_COOLDOWN = Math.round(0.4 / TICK);
export const RECOIL = 9;
export const DODGE_TICKS = Math.round(0.23 / TICK);
const DODGE_STEP = 0.8 / DODGE_TICKS;
const DODGE_IFRAMES = Math.round(0.17 / TICK);
const DODGE_COOLDOWN = Math.round(0.8 / TICK);
const HIT_IMMUNITY = Math.round(1 / TICK);
const TELEGRAPH_TICKS = Math.ceil(0.65 / TICK);
const STAGGER_TICKS = 6;
const DISSOLVE_TICKS = 12;
const PLAYER_RADIUS = 0.17;
const BUG_RADIUS = 0.2;
const BUG_AGGRO = 3;
const BUG_LEASH = 4;
const RETURN_STALL_TICKS = Math.round(1 / TICK);
const HOME_EPSILON = 1e-6;
const BUG_SPEED = 1.1;
const BUG_STRIKE_REACH = 0.85;
const BUG_STRIKE_RADIUS = 0.43;

export type Point = { x: number; z: number };
export type StrikeArea = Point & { radius: number };
export type BugSpawn = Point & { id: string; hp: number };
export type BugPhase = 'idle' | 'approach' | 'telegraph' | 'strike' | 'recover' | 'stagger' | 'return' | 'dissolve';

type Bug = BugSpawn & {
  kind: 'bug';
  maxHp: number;
  home: Point;
  phase: BugPhase;
  ticks: number;
  lastSwing: number;
  strikeArea?: StrikeArea;
};

type Player = Point & {
  hp: number;
  maxHp: number;
  facing: number;
  swingId: number;
  swingFacing: number;
  swingHit: boolean;
  cast?: { art: Art; age: number };
  cooldown: Record<Art, number>;
  recoil: number;
  practiceHit: number;
  attackCooldown: number;
  chain: number;
  chainWindow: number;
  counter: number;
  dodgeFacing: number;
  dodgeTicks: number;
  dodgeCooldown: number;
  immunity: number;
};

export type CombatState = { player: Player; enemies: readonly Bug[]; seed: number };

export type CombatInput = {
  // Walk is world-space displacement; facing is radians from +z toward +x. Nonfinite inputs are ignored.
  walk?: Point;
  facing?: number;
  // One-tick press edges, not held buttons. The caller discards queued edges on pause.
  attack?: boolean;
  art?: Art;
  dodge?: boolean;
  paused?: boolean;
};

export type CombatWorld = {
  move(x: number, z: number, dx: number, dz: number): readonly [number, number];
  moveBug?: CombatWorld['move'];
  losBlocked(a: Point, b: Point): boolean;
  // Pure PRNG step: return the next uint32 seed. Sampled when a bug enters recovery.
  rng(seed: number): number;
  peaceful?: boolean;
  practice?: boolean;
};

export type CombatEvent =
  | { type: 'hit'; enemyId: string; swingId: number; hp: number; at: Point; damage?: number }
  | { type: 'miss'; swingId: number }
  | { type: 'telegraph-start'; enemyId: string; area: StrikeArea }
  | { type: 'telegraph-end'; enemyId: string }
  | { type: 'dodge' }
  | { type: 'damage'; enemyId: string; hp: number }
  | { type: 'enemy-cleared'; enemyId: string; at: Point }
  | { type: 'ko' }
  | { type: 'low-hp'; hp: number };

// Throws RangeError unless coordinates/facing are finite and starting HP is a positive safe integer.
// The caller supplies walkable spawn positions, which also serve as bug homes.
export function createCombat(
  { x, z, maxHp = 6, facing = 0 }: Point & { maxHp?: number; facing?: number },
  spawns: readonly BugSpawn[] = [],
  seed = 0,
): CombatState {
  if (!Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(facing) || !Number.isSafeInteger(maxHp) || maxHp <= 0) {
    throw new RangeError('Combat player requires finite x, z, and facing and a positive safe integer maxHp');
  }
  return {
    player: {
      x, z, hp: maxHp, maxHp, facing, swingId: 0, swingFacing: facing, swingHit: false, attackCooldown: 0,
      chain: 0, chainWindow: 0, counter: 0,
      cooldown: { gale: 0, bloom: 0, spiral: 0, nova: 0 }, recoil: 0, practiceHit: 0,
      dodgeFacing: facing, dodgeTicks: 0, dodgeCooldown: 0, immunity: 0,
    },
    enemies: spawns.map((spawn) => {
      if (!Number.isFinite(spawn.x) || !Number.isFinite(spawn.z) || !Number.isSafeInteger(spawn.hp) || spawn.hp <= 0) {
        throw new RangeError(`Combat spawn ${spawn.id} requires finite x and z and a positive safe integer hp`);
      }
      return { ...spawn, maxHp: spawn.hp, kind: 'bug', home: { x: spawn.x, z: spawn.z }, phase: 'idle', ticks: 0, lastSwing: 0 };
    }),
    seed,
  };
}

const down = (ticks: number) => Math.max(0, ticks - 1);
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);

function inAttackArc(player: Player, enemy: Point) {
  const dx = enemy.x - player.x, dz = enemy.z - player.z;
  const d = Math.hypot(dx, dz);
  if (d <= BUG_RADIUS) return true;
  if (d > ATTACK_REACH + BUG_RADIUS) return false;
  const sin = Math.sin(player.swingFacing), cos = Math.cos(player.swingFacing);
  const forward = dx * sin + dz * cos;
  if (forward >= d * ARC_COS) return true;
  // Outside the angle, test the circle against the closest point on the sector's straight edge.
  const side = Math.abs(dx * cos - dz * sin);
  const along = Math.max(0, Math.min(ATTACK_REACH, forward * ARC_COS + side * ARC_SIN));
  return Math.hypot(forward - along * ARC_COS, side - along * ARC_SIN) <= BUG_RADIUS;
}

function setPhase(enemy: Bug, phase: BugPhase, events: CombatEvent[], ticks = 0) {
  if (enemy.phase === 'telegraph') events.push({ type: 'telegraph-end', enemyId: enemy.id });
  enemy.phase = phase;
  enemy.ticks = ticks;
  if (phase !== 'strike') enemy.strikeArea = undefined;
}

function move(point: Point, world: CombatWorld, dx: number, dz: number) {
  [point.x, point.z] = world.move(point.x, point.z, dx, dz);
}

function approach(enemy: Bug, target: Point, world: CombatWorld) {
  const d = distance(enemy, target);
  if (d > 0) {
    const scale = Math.min(1, BUG_SPEED * TICK / d);
    [enemy.x, enemy.z] = (world.moveBug ?? world.move)(enemy.x, enemy.z, (target.x - enemy.x) * scale, (target.z - enemy.z) * scale);
  }
}

export function tick(state: CombatState, input: CombatInput, world: CombatWorld): { state: CombatState; events: CombatEvent[] } {
  const events: CombatEvent[] = [];
  if (input.paused || state.player.hp <= 0) return { state, events };

  const player = { ...state.player };
  const enemies = state.enemies.map((enemy) => ({ ...enemy, ticks: down(enemy.ticks) }));
  let seed = state.seed;
  player.attackCooldown = down(player.attackCooldown);
  player.dodgeCooldown = down(player.dodgeCooldown);
  player.immunity = down(player.immunity);

  player.chainWindow = down(player.chainWindow);
  player.counter = down(player.counter);
  if (!player.chainWindow) player.chain = 0;
  player.practiceHit = down(player.practiceHit);
  player.recoil = down(player.recoil);
  player.cooldown = { ...player.cooldown };
  for (const art of arts) player.cooldown[art] = down(player.cooldown[art]);
  if (player.cast) {
    const { art, age } = player.cast;
    player.cast = age + 1 < ARTS[art].end ? { art, age: age + 1 } : undefined;
  }
  const walk = player.cast ? undefined : input.walk;
  const walking = walk && Number.isFinite(walk.x) && Number.isFinite(walk.z) && (walk.x !== 0 || walk.z !== 0);
  const facing = Number.isFinite(input.facing) ? input.facing : undefined;
  if (!player.cast && !player.dodgeTicks) player.facing = facing ?? (walking ? Math.atan2(walk.x, walk.z) : player.facing);
  if (!player.cast && input.dodge && !player.dodgeCooldown) {
    player.dodgeFacing = walking ? Math.atan2(walk.x, walk.z) : player.facing;
    player.dodgeCooldown = DODGE_COOLDOWN;
    player.dodgeTicks = DODGE_TICKS;
    if (enemies.some(({ phase, ticks, strikeArea, x, z }) => phase === 'telegraph' && ticks < DODGE_IFRAMES && strikeArea
        && distance(player, strikeArea) <= strikeArea.radius + PLAYER_RADIUS && !world.losBlocked({ x, z }, player))) {
      player.counter = 30;
    }
    events.push({ type: 'dodge' });
  }
  if (input.art && !player.cast && !player.dodgeTicks && !player.attackCooldown && !player.cooldown[input.art]) {
    player.cast = { art: input.art, age: 0 };
    player.chainWindow = player.chain = 0;
    player.cooldown[input.art] = ARTS[input.art].cooldown;
    player.swingFacing = player.facing;
  }
  const cast = player.cast;
  const dodging = player.dodgeTicks > 0;
  const invulnerable = cast?.art === 'nova' || player.dodgeTicks > DODGE_TICKS - DODGE_IFRAMES;
  if (dodging) {
    move(player, world, Math.sin(player.dodgeFacing) * DODGE_STEP, Math.cos(player.dodgeFacing) * DODGE_STEP);
    player.dodgeTicks--;
  } else if (walking && !cast) {
    move(player, world, walk.x, walk.z);
  }

  const pulse = cast && ARTS[cast.art].hits.includes(cast.age) ? ARTS[cast.art] : null;
  if (pulse || (input.attack && !cast && !player.attackCooldown && !dodging)) {
    if (!pulse) {
      player.attackCooldown = ATTACK_COOLDOWN;
      player.chain = player.counter ? 3 : player.chain % 3 + 1;
      player.counter = 0;
      player.chainWindow = 27;
    }
    player.swingId++;
    player.swingFacing = player.facing;
    player.swingHit = false;
  }
  const lastActive = ATTACK_COOLDOWN - ATTACK_ACTIVE + 1;
  if (pulse || player.attackCooldown >= lastActive) {
    const damage = pulse?.damage ?? (player.chain === 3 ? 2 : 1);
    const connects = (target: Point) => {
      if (!pulse) return inAttackArc(player, target) && !world.losBlocked(player, target);
      const d = distance(player, target);
      if (d > pulse.range) return false;
      const forward = (target.x - player.x) * Math.sin(player.facing) + (target.z - player.z) * Math.cos(player.facing);
      return (cast?.art !== 'gale' || forward >= d * 0.64) && !world.losBlocked(player, target);
    };
    const hit = ({ id, x, z, hp }: BugSpawn) => {
      events.push({ type: 'hit', enemyId: id, swingId: player.swingId, hp, at: { x, z }, ...(damage > 1 && { damage }) });
      player.swingHit = true;
    };
    if (world.practice && (pulse || player.attackCooldown === ATTACK_COOLDOWN) && connects(DUMMY)) {
      hit({ ...DUMMY, hp: 1 });
      player.practiceHit = 10;
    }
    for (const enemy of enemies) {
      if (enemy.hp <= 0 || enemy.lastSwing === player.swingId || !connects(enemy)) continue;
      enemy.lastSwing = player.swingId;
      enemy.hp = Math.max(0, enemy.hp - damage);
      hit(enemy);
      if (enemy.hp === 0) setPhase(enemy, 'dissolve', events, DISSOLVE_TICKS);
      else setPhase(enemy, 'stagger', events, damage > 1 ? 10 : STAGGER_TICKS);
    }
    if (pulse && cast?.art === 'bloom' && player.swingHit) player.hp = Math.min(player.maxHp, player.hp + 1);
    if ((pulse || player.attackCooldown === lastActive) && !player.swingHit) events.push({ type: 'miss', swingId: player.swingId });
  }

  let strikeSlotOccupied = enemies.some((enemy) => enemy.phase === 'telegraph' || enemy.phase === 'strike');
  const remaining = enemies.filter((enemy) => {
    if (enemy.phase === 'dissolve') {
      if (enemy.ticks) return true;
      events.push({ type: 'enemy-cleared', enemyId: enemy.id, at: { x: enemy.x, z: enemy.z } });
      return false;
    }
    if (enemy.phase === 'stagger') {
      if (enemy.ticks) return true;
      setPhase(enemy, 'approach', events);
    }
    const leashed = distance(player, enemy.home) > BUG_LEASH;
    if (enemy.phase === 'return' || world.peaceful || leashed) {
      if (enemy.phase !== 'idle' && enemy.phase !== 'return') setPhase(enemy, 'return', events, RETURN_STALL_TICKS - 1);
      if (enemy.phase === 'return') {
        const before = distance(enemy, enemy.home);
        approach(enemy, enemy.home, world);
        const after = distance(enemy, enemy.home);
        if (before - after > HOME_EPSILON) enemy.ticks = RETURN_STALL_TICKS;
        if (after < HOME_EPSILON || !enemy.ticks) {
          // If blocked, recycle at the spawn rather than keeping the bug disengaged forever.
          enemy.x = enemy.home.x;
          enemy.z = enemy.home.z;
          setPhase(enemy, 'idle', events);
        }
      }
      return true;
    }

    const d = distance(player, enemy);
    switch (enemy.phase) {
      case 'idle':
        if (d <= BUG_AGGRO) setPhase(enemy, 'approach', events);
        break;
      case 'approach':
        if (d > BUG_STRIKE_REACH || world.losBlocked(enemy, player)) approach(enemy, player, world);
        else if (!strikeSlotOccupied) {
          setPhase(enemy, 'telegraph', events, TELEGRAPH_TICKS);
          const area = { x: player.x, z: player.z, radius: BUG_STRIKE_RADIUS };
          enemy.strikeArea = area;
          strikeSlotOccupied = true;
          events.push({ type: 'telegraph-start', enemyId: enemy.id, area: { ...area } });
        }
        break;
      case 'telegraph':
        if (!enemy.ticks) {
          setPhase(enemy, 'strike', events);
          const area = enemy.strikeArea!;
          if (!invulnerable && !player.immunity && distance(player, area) <= area.radius + PLAYER_RADIUS && !world.losBlocked(enemy, player)) {
            player.chainWindow = player.chain = player.counter = 0;
            player.hp--;
            player.recoil = RECOIL;
            player.immunity = HIT_IMMUNITY;
            events.push({ type: 'damage', enemyId: enemy.id, hp: player.hp });
            if (!player.hp) events.push({ type: 'ko' });
            else if (player.hp === Math.max(1, Math.floor(player.maxHp / 3))) events.push({ type: 'low-hp', hp: player.hp });
          }
        }
        break;
      case 'strike':
        seed = world.rng(seed) >>> 0;
        setPhase(enemy, 'recover', events, 24 + Math.floor(seed / 0x100000000 * 7));
        break;
      case 'recover':
        if (!enemy.ticks) setPhase(enemy, 'approach', events);
        break;
    }
    return true;
  });

  return { state: { player, enemies: remaining, seed }, events };
}
