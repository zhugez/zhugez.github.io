import { DUMMY } from './world.ts';
import type { Weapon } from './loadout.ts';

export const TICK = 1 / 30;

// A hotbar slot owns its key and cooldown across every loadout. The character,
// VFX, HUD and simulation all read the same authored game beats (30 Hz).
export const SLOTS = {
  gale: { key: '1', cooldown: 75 }, bloom: { key: '2', cooldown: 165 },
  spiral: { key: '3', cooldown: 210 }, nova: { key: 'R', cooldown: 540 },
};
export type Art = keyof typeof SLOTS;
export const arts = Object.keys(SLOTS) as Art[];
export const GUARD_WINDOW = 6;
export const GUARD_COOLDOWN = 36;
export const TAE_COMBO = ['Jireugi · Lead punch', 'Jireugi · Reverse punch', 'Dwi Chagi · Back kick'] as const;
export const ATTACK_COOLDOWN = Math.round(0.4 / TICK);
type Spell = {
  name: string; title: string; effect: string;
  range: number; damage: number; hits: number[]; end: number; forward?: number;
};
type Kit = { pulse: string; reach: number; duration: number; moves: Record<Art, Spell> };

export const KITS: Record<Weapon, Kit> = {
  unarmed: {
    pulse: 'Combo', reach: .85, duration: ATTACK_COOLDOWN,
    moves: {
      gale:   { name: 'Gale', title: 'Ap Chagi · Gale', effect: 'Front kick sends a blue arc ahead.', range: 3.6, damage: 2, hits: [7], end: 17, forward: .64 },
      bloom:  { name: 'Bloom', title: 'Yeop Chagi · Bloom', effect: 'Side kick opens a jade ring and restores 1 HP on contact.', range: 2.2, damage: 2, hits: [13], end: 26 },
      spiral: { name: 'Spiral', title: 'Dollyeo Chagi · Spiral', effect: 'Three separate roundhouse kicks in pink arcs.', range: 2.6, damage: 1, hits: [6, 12, 18], end: 29 },
      nova:   { name: 'Starfall', title: 'Naeryeo Chagi · Starfall', effect: 'Jumping axe kick lands in a starburst for 5 damage.', range: 5, damage: 5, hits: [40], end: 72 },
    },
  },
  staff: {
    pulse: 'Orbit', reach: 1.25, duration: 16,
    moves: {
      gale:   { name: 'Comet', title: 'Comet Path', effect: 'A narrow streak of starlight reaches farther.', range: 4.3, damage: 2, hits: [10], end: 21, forward: .84 },
      bloom:  { name: 'Grove', title: 'Grove Ring', effect: 'A wide ring restores 1 HP on contact.', range: 3.1, damage: 1, hits: [17], end: 30 },
      spiral: { name: 'Halo', title: 'Saturn Halo', effect: 'One expanding ring deals 3 damage.', range: 3.3, damage: 3, hits: [17], end: 29 },
      nova:   { name: 'Eclipse', title: 'Solar Eclipse', effect: 'A giant sun disk deals 4 damage.', range: 5.8, damage: 4, hits: [40], end: 72 },
    },
  },
  nunchaku: {
    pulse: 'Duet', reach: .78, duration: 10,
    moves: {
      gale:   { name: 'Echo', title: 'Twin Echo', effect: 'Two quick sound waves flare ahead.', range: 2.2, damage: 1, hits: [4, 9], end: 17, forward: .4 },
      bloom:  { name: 'Sync', title: 'Heart Sync', effect: 'A quick pulse restores 1 HP on contact.', range: 1.85, damage: 2, hits: [7], end: 19 },
      spiral: { name: 'Ripple', title: 'Beat Ripple', effect: 'Four rapid pulses surround you.', range: 1.6, damage: 1, hits: [4, 8, 12, 16], end: 23 },
      nova:   { name: 'Binary', title: 'Binary Stars', effect: 'Two stars merge for 6 damage nearby.', range: 3.5, damage: 6, hits: [40], end: 72 },
    },
  },
};
type LinkSource = Art | 'lead' | 'double' | 'finish';
const ROUTES: Record<LinkSource, readonly Art[]> = {
  lead: ['gale'], double: ['gale', 'bloom'], finish: ['nova'],
  gale: ['spiral'], bloom: ['spiral', 'nova'], spiral: ['nova'], nova: [],
};
const BASIC_LINKS = [null, 'lead', 'double', 'finish'] as const;
const LINK_BUFFER = 7;
function linkSource(player: Player): LinkSource | null {
  return player.cast?.art ?? BASIC_LINKS[player.chain] ?? null;
}

/** Follow-ups cancel recovery only after the authored contact, and never on whiff. */
export function comboLinks(player: Player): readonly Art[] {
  if (!player.link || !player.linkTicks || player.guardTicks || player.dodgeTicks || player.recoil) return [];
  if (player.cast && player.cast.age < ARTS[player.cast.art].hits.at(-1)! + 2) return [];
  if (player.attackCooldown > KITS.unarmed.duration - ATTACK_ACTIVE) return [];
  return ROUTES[player.link].filter(art => player.cooldown[art] <= 1);
}

export const ARTS = KITS.unarmed.moves;

/** The nearest authored contact, including the fraction of an interpolated tick. */
export function beatAt(hits: readonly number[], age: number) {
  let beat = 0;
  while (beat + 1 < hits.length && age * 2 >= hits[beat] + hits[beat + 1]) beat++;
  return beat;
}

const ARC_COS = Math.cos(50 * Math.PI / 180);
const ARC_SIN = Math.sin(50 * Math.PI / 180);
const ATTACK_ACTIVE = 3;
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
  // Snapshot on an accepted action: changing equipment while paused cannot
  // rewrite an in-flight spell, extend its active frames or reset a cooldown.
  weapon: Weapon;
  swingId: number;
  swingFacing: number;
  swingHit: boolean;
  cast?: { art: Art; age: number; linked?: boolean };
  cooldown: Record<Art, number>;
  recoil: number;
  practiceHit: number;
  attackCooldown: number;
  chain: number;
  chainWindow: number;
  counter: number;
  link: LinkSource | null;
  linkTicks: number;
  comboHits: number;
  queuedArt?: { art: Art; ticks: number };
  guardTicks: number;
  guardCooldown: number;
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
  weapon?: Weapon;
  attack?: boolean;
  art?: Art;
  dodge?: boolean;
  guard?: boolean;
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
  | { type: 'guard'; enemyId: string }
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
      x, z, hp: maxHp, maxHp, facing, weapon: 'unarmed', swingId: 0, swingFacing: facing, swingHit: false, attackCooldown: 0,
      chain: 0, chainWindow: 0, counter: 0, link: null, linkTicks: 0, comboHits: 0,
      cooldown: { gale: 0, bloom: 0, spiral: 0, nova: 0 }, recoil: 0, practiceHit: 0,
      guardTicks: 0, guardCooldown: 0, dodgeFacing: facing, dodgeTicks: 0, dodgeCooldown: 0, immunity: 0,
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
  const reach = KITS[player.weapon].reach;
  const dx = enemy.x - player.x, dz = enemy.z - player.z;
  const d = Math.hypot(dx, dz);
  if (d <= BUG_RADIUS) return true;
  if (d > reach + BUG_RADIUS) return false;
  const sin = Math.sin(player.swingFacing), cos = Math.cos(player.swingFacing);
  const forward = dx * sin + dz * cos;
  if (forward >= d * ARC_COS) return true;
  // Outside the angle, test the circle against the closest point on the sector's straight edge.
  const side = Math.abs(dx * cos - dz * sin);
  const along = Math.max(0, Math.min(reach, forward * ARC_COS + side * ARC_SIN));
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
  player.guardCooldown = down(player.guardCooldown);
  const unarmed = (input.weapon ?? 'unarmed') === 'unarmed';
  player.guardTicks = unarmed ? down(player.guardTicks) : 0;
  player.immunity = down(player.immunity);

  player.chainWindow = down(player.chainWindow);
  player.counter = down(player.counter);
  player.linkTicks = down(player.linkTicks);
  if (!unarmed || !player.linkTicks) {
    player.link = null;
    player.comboHits = 0;
  }
  if (!unarmed || player.queuedArt?.ticks === 1) player.queuedArt = undefined;
  else if (player.queuedArt) player.queuedArt = { ...player.queuedArt, ticks: player.queuedArt.ticks - 1 };
  if (!player.chainWindow) player.chain = 0;
  player.practiceHit = down(player.practiceHit);
  player.recoil = down(player.recoil);
  player.cooldown = { ...player.cooldown };
  for (const art of arts) player.cooldown[art] = down(player.cooldown[art]);
  if (player.cast) {
    const { art, age, linked } = player.cast;
    const impact = ARTS.nova.hits[0];
    const next = art === 'nova' && linked && age < impact ? Math.min(impact, age + 2) : age + 1;
    player.cast = next < KITS[player.weapon].moves[art].end ? { ...player.cast, age: next } : undefined;
  }
  if (unarmed && input.guard && !input.dodge && !player.guardCooldown && !player.cast
      && !player.attackCooldown && !player.dodgeTicks && !player.recoil) {
    player.link = null;
    player.comboHits = player.linkTicks = 0;
    player.queuedArt = undefined;
    player.guardTicks = GUARD_WINDOW;
    player.guardCooldown = GUARD_COOLDOWN;
  }
  const walk = player.cast || player.guardTicks ? undefined : input.walk;
  const walking = walk && Number.isFinite(walk.x) && Number.isFinite(walk.z) && (walk.x !== 0 || walk.z !== 0);
  const facing = Number.isFinite(input.facing) ? input.facing : undefined;
  if (!player.cast && !player.dodgeTicks) player.facing = facing ?? (walking ? Math.atan2(walk.x, walk.z) : player.facing);
  if (!player.cast && input.dodge && !player.dodgeCooldown) {
    player.guardTicks = 0;
    player.link = null;
    player.comboHits = player.linkTicks = 0;
    player.queuedArt = undefined;
    player.dodgeFacing = walking ? Math.atan2(walk.x, walk.z) : player.facing;
    player.dodgeCooldown = DODGE_COOLDOWN;
    player.dodgeTicks = DODGE_TICKS;
    if (enemies.some(({ phase, ticks, strikeArea, x, z }) => phase === 'telegraph' && ticks < DODGE_IFRAMES && strikeArea
        && distance(player, strikeArea) <= strikeArea.radius + PLAYER_RADIUS && !world.losBlocked({ x, z }, player))) {
      player.counter = 30;
    }
    events.push({ type: 'dodge' });
  }
  // An early press may be held briefly through the contact or the final beat.
  // Wrong branches, cooldowns, and missed hits never cancel recovery.
  const source = linkSource(player);
  if (input.art) {
    player.queuedArt = unarmed && player.weapon === 'unarmed' && source
      && (player.cast || player.attackCooldown) && ROUTES[source].includes(input.art)
      && !player.cooldown[input.art] ? { art: input.art, ticks: LINK_BUFFER } : undefined;
  }
  const pick = input.art ?? player.queuedArt?.art;
  const linked = unarmed && pick !== undefined && comboLinks(player).includes(pick);
  if (pick && !player.guardTicks && !player.dodgeTicks && !player.cooldown[pick]
      && (linked || (input.art && !player.cast && !player.attackCooldown))) {
    player.weapon = input.weapon ?? 'unarmed';
    player.cast = { art: pick, age: 0, ...(linked && { linked }) };
    player.attackCooldown = 0;
    player.chainWindow = player.chain = 0;
    player.link = null;
    if (!linked) player.comboHits = 0;
    // The chain count survives the startup, but the old follow-up window does not.
    player.linkTicks = KITS[player.weapon].moves[pick].end + 10;
    player.queuedArt = undefined;
    player.cooldown[pick] = SLOTS[pick].cooldown;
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

  const spell = cast && KITS[player.weapon].moves[cast.art];
  const pulse = cast && spell?.hits.includes(cast.age) ? spell : null;
  if (pulse || (input.attack && !player.guardTicks && !cast && !player.attackCooldown && !dodging)) {
    if (!pulse) {
      player.weapon = input.weapon ?? 'unarmed';
      player.attackCooldown = KITS[player.weapon].duration;
      player.chain = player.counter ? 3 : player.chain % 3 + 1;
      player.counter = 0;
      player.chainWindow = 27;
      if (!player.link || player.chain === 1) player.comboHits = 0;
      player.link = null;
      player.linkTicks = 25;
    }
    player.swingId++;
    player.swingFacing = player.facing;
    player.swingHit = false;
  }
  const duration = KITS[player.weapon].duration;
  const lastActive = duration - ATTACK_ACTIVE + 1;
  if (pulse || player.attackCooldown >= lastActive) {
    const damage = pulse ? pulse.damage + Number(cast?.art === 'nova' && !!cast.linked) : player.chain === 3 ? 2 : 1;
    const connects = (target: Point) => {
      if (!pulse) return inAttackArc(player, target) && !world.losBlocked(player, target);
      const d = distance(player, target);
      if (d > pulse.range) return false;
      const forward = (target.x - player.x) * Math.sin(player.facing) + (target.z - player.z) * Math.cos(player.facing);
      return (pulse.forward === undefined || forward >= d * pulse.forward) && !world.losBlocked(player, target);
    };
    const hit = ({ id, x, z, hp }: BugSpawn) => {
      events.push({ type: 'hit', enemyId: id, swingId: player.swingId, hp, at: { x, z }, ...(damage > 1 && { damage }) });
      if (!player.swingHit && unarmed && player.weapon === 'unarmed') {
        player.comboHits++;
        player.link = linkSource(player);
        player.linkTicks = cast ? spell!.end - cast.age + 10 : 24;
      }
      player.swingHit = true;
    };
    if (world.practice && (pulse || player.attackCooldown === duration) && connects(DUMMY)) {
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
    if ((pulse || player.attackCooldown === lastActive) && !player.swingHit) {
      events.push({ type: 'miss', swingId: player.swingId });
      player.link = null;
      player.comboHits = 0;
    }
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
            if (player.guardTicks) {
              player.guardTicks = 0;
              player.counter = 30;
              events.push({ type: 'guard', enemyId: enemy.id });
              break;
            }
            player.chainWindow = player.chain = player.counter = 0;
            player.link = null;
            player.linkTicks = player.comboHits = 0;
            player.queuedArt = undefined;
            if (player.weapon === 'unarmed') player.cast = undefined;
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
