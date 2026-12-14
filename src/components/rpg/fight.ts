// The .ts extensions let node load this module for scripts/check-rpg-fight.mjs.
import * as THREE from 'three';
import type { createCues } from './cues.ts';
import { trainingGuardian } from './guardians.ts';
import type { RoomContext } from '../room-feature.ts';
import { KITS, SLOTS, arts, comboLinks, type Art, TICK, createCombat, type CombatState, type CombatWorld } from './combat.ts';
import { HIT_LABEL_LIFETIME, createCombatView } from './combat-view.ts';
import { advance, createCombatWorld, createEncounters, type EncounterEvent } from './encounters.ts';
import type { createMainland } from './mainland.ts';
import { maxHp, type BenchId, type Save } from './progress.ts';
import { levelOf } from './quests.ts';
import { clearPulse } from '../room-pulse-input.ts';
import { DUMMY, LANDMARKS } from './world.ts';

/** How far a swing from a standstill looks for a bug to turn to: the reach of the swing plus about a step. */
export const AIM_REACH = 1.4;
/** Soft aim: the facing toward the nearest live bug within AIM_REACH that the swing can hit, else the facing the player already has. blocked is the line-of-sight test of the damage. Of two bugs as near, the first stays. */
function softAim(state: CombatState, facing: number, blocked: CombatWorld['losBlocked'], reach = AIM_REACH) {
  let best = reach, aim = facing;
  const dx = DUMMY.x - state.player.x, dz = DUMMY.z - state.player.z;
  const target = Math.hypot(dx, dz);
  if (target < best && !blocked(state.player, DUMMY)) {
    aim = Math.atan2(dx, dz);
    best = target;
  }
  for (const bug of state.enemies) {
    const d = bug.hp > 0 ? Math.hypot(bug.x - state.player.x, bug.z - state.player.z) : Infinity;
    if (d < best && d > 1e-6 && !blocked(state.player, bug)) { best = d; aim = Math.atan2(bug.x - state.player.x, bug.z - state.player.z); }
  }
  return aim;
}

type Context = Pick<RoomContext, 'scene' | 'accent' | 'nav' | 'isLight' | 'still' | 'start' | 'gesture' | 'arrive' | 'hideCard' | 'clearInput'>;
type Options = {
  cues?: ReturnType<typeof createCues>;
  shared?: RoomContext['shared'];
  pan?(dx: number, dz: number): number;
  save(): Save;
  /** Adds XP to the save: one transition, one write. */
  xp(amount: number): void;
  /** True while nothing stands between the visitor and the play: the stage has the focus, the tab is in sight, and no help, journal or card is open. */
  open(): boolean;
  /** For the live region: low HP, a cleared clearing, a new level and a knock-out. Never a single hit. */
  say(text: string): void;
  /** Where the character stands on the island after a knock-out while the garden bench is the saved one. */
  garden: readonly [number, number];
};

/**
 * The optional encounters of the mainland on the one clock of the play: ticks of 1/30 s, at most three per drawn frame.
 * On the mainland a tick is the only thing that moves the character: it sweeps the walk, the leg of a route or the dodge through the encounter, commits the end point to the navigation, and has the room use the target of a route that ends.
 * World counts z away from the camera and the scene toward it (mainland.ts), so every point and direction is mirrored here on its way in and out.
 */
export function createFight(ctx: Context, mainland: ReturnType<typeof createMainland>, opts: Options) {
  const encounters = createEncounters(mainland.world), view = createCombatView(ctx.accent), { nav } = ctx, { losBlocked } = createCombatWorld(mainland.world);
  // The session outlives a crossing back: HP and cleared clearings are as the visitor left them. Null before the first crossing.
  const target = new THREE.Mesh(trainingGuardian(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .55, flatShading: true }));
  target.castShadow = target.receiveShadow = true;
  target.name = 'training_guardian';
  target.position.set(DUMMY.x, 0, -DUMMY.z);
  target.rotation.order = 'YXZ';
  target.rotation.y = -.93;
  view.group.add(target);
  function releaseTarget() {
    target.geometry.dispose();
    target.material.dispose();
  }

  let state: CombatState | null = null, previous: CombatState | null = null, art: Art | undefined;
  let buffer = 0, clock = 0;
  const shared = opts.shared;
  // suspended: the play was paused and no frame has run since. That frame runs no tick either, so the time of a pause is never caught up.
  // closed: a frame found the play paused and let go of what was held. A key after that is a new one.
  let acc = 0, attack = false, dodge = false, guard = false, suspended = true, closed = false, walking = false, light: boolean | undefined;
  /** The events of every tick since the last drawn frame, for the view. */
  const drawn: EncounterEvent[] = [];

  function pause() {
    acc = 0;
    art = undefined;
    if (state?.player.queuedArt) state = { ...state, player: { ...state.player, queuedArt: undefined } };
    previous = null;
    buffer = 0;
    if (shared) {
      clearPulse(shared);
      shared.renderX = shared.renderZ = undefined;
      shared.impact = shared.stopTime = 0;
    }
    attack = dodge = guard = walking = false;
    suspended = true;
    opts.cues?.stop();
  }

  /** Puts the combat player on a World point, at rest and with the HP it had. */
  function place(x: number, z: number) {
    const max = maxHp(opts.save().xp), fresh = createCombat({ x, z, maxHp: max }, [], state?.seed ?? opts.save().seed);
    state = encounters.sync({ ...fresh, player: { ...fresh.player, hp: Math.min(max, state?.player.hp ?? max) } });
  }

  /** Full HP at the level of now. It is no rest: nothing is saved and no clearing fills again. */
  function refill() {
    const max = maxHp(opts.save().xp);
    if (state) state = { ...state, player: { ...state.player, hp: max, maxHp: max } };
  }

  /** After a knock-out: to the bench that was saved last, with full HP. The XP of the tick is in the save by now, so a level it brought counts. Returns the news of it. */
  function respawn(bench: BenchId) {
    pause();
    refill();
    const home = LANDMARKS.find(({ id }) => id === bench), there = !!home && mainland.warp(home.id);
    if (there) place(home.bench.x, home.bench.z);
    else mainland.leave(opts.garden);
    const name = there ? bench[0].toUpperCase() + bench.slice(1) : 'Garden', { hp, maxHp: max } = state!.player;
    return `Knocked out · back at the ${name} bench · HP ${hp}/${max}`;
  }

  function tick(vx: number, vz: number, speed: number, facing: { x: number; y: number }) {
    const save = opts.save(), max = maxHp(save.xp), was = state!.player;
    // A level gained raises the most HP before the next tick, not the HP the character has now.
    if (was.maxHp !== max) state = { ...state!, player: { ...was, maxHp: max } };
    let walk: { x: number; z: number } | undefined, arrived = false;
    clock += TICK;
    previous = state;
    if (attack && was.attackCooldown > 1 && was.attackCooldown <= 4) buffer = 4;
    if (!art && !dodge && !guard && (buffer || shared?.chaining) && was.attackCooldown <= 1 && !was.cast) attack = true;
    buffer = dodge || guard || art || was.cast || was.attackCooldown <= 1 ? 0 : Math.max(0, buffer - 1);
    const intent = art ?? was.queuedArt?.art, weapon = shared?.weapon ?? 'unarmed';
    const casting = intent && ((weapon === 'unarmed' && comboLinks(was).includes(intent))
      || (art && !was.cast && was.cooldown[art] <= 1 && !was.dodgeTicks && was.attackCooldown <= 1));
    if (casting || guard) nav.cancel();
    else if (!was.cast && !was.guardTicks && (vx || vz)) {
      nav.cancel();
      walk = { x: vx * TICK, z: -vz * TICK };
    } else if (!was.cast && !was.guardTicks && nav.routing) {
      // The leg is asked for once per tick. Only the one that takes the last waypoint ends the route: a search that still runs and a waypoint on the way do not.
      const leg = nav.leg(speed * TICK);
      if (leg) walk = { x: leg[0] * leg[2], z: -leg[1] * leg[2] };
      else arrived = !nav.routing;
    }
    const held = walk ? undefined : Math.atan2(facing.x, -facing.y);
    // Soft aim turns the character only in the tick a swing from a standstill begins (combat.ts): off its cooldown, and with no dodge beginning. A dodge and a press the cooldown turns down keep the facing; in the middle of a dodge the tick takes no facing at all.
    const swings = attack && !walk && was.attackCooldown <= 1 && !(dodge && was.dodgeCooldown <= 1);
    const kit = KITS[weapon];
    const aimReach = intent ? kit.moves[intent].range : kit.reach + AIM_REACH - KITS.unarmed.reach;
    const aim = swings || casting ? softAim(state!, held ?? was.facing, losBlocked, aimReach) : held;
    const result = encounters.tick(state!, { walk, facing: aim, attack, dodge, guard, art, weapon }, save.peaceful, save.bench);
    art = undefined;
    attack = dodge = guard = false;
    state = result.state;
    const { player } = state;
    if (player.cast?.age === 0) nav.cancel();
    // Every sweep the player tried is committed, also one that went nowhere: that is how a blocked route ends. An idle tick commits nothing.
    if (walk || was.dodgeTicks > 0 || result.events.some((event) => event.type === 'dodge')) {
      walking = nav.commit(player.x, -player.z);
      mainland.follow(player.x, player.z);
    } else walking = false;
    facing.x = Math.sin(player.facing);
    facing.y = -Math.cos(player.facing);
    // The labels take the point of the hit now: a knock-out moves the player before the frame is drawn.
    const cue = opts.cues;
    const contact = result.events.find((event) => event.type === 'hit');
    const hurt = result.events.some((event) => event.type === 'damage');
    const finale = player.cast?.art === 'nova' && player.cast.age === KITS[player.weapon].moves.nova.hits[0];
    if (shared && !ctx.still() && (contact || hurt || finale)) {
      shared.impact = finale ? 1 : hurt || player.chain === 3 ? .57 : .33;
      shared.stopTime = finale ? .085 : contact ? .036 : .05;
    }
    if (player.counter && !was.counter) {
      opts.say(result.events.some((event) => event.type === 'guard') ? 'Makgi · block! Press J to counter' : 'Perfect dodge · strike now');
      cue?.play('guard', 1.3, .8);
    } else if (!player.counter && was.counter) opts.say('');
    if (result.events.some((event) => event.type === 'telegraph-start')) cue?.play('sweep', .64, .27);
    if (shared?.chaining && player.attackCooldown === 4) cue?.play('sweep', 1.65, .27);
    if (player.cast?.age === 0) {
      const move = player.cast.art;
      if (move === 'nova') cue?.play('charge');
      else if (move === 'bloom') cue?.play('bloom', 1.15, .63);
      else cue?.play('sweep', move === 'gale' ? 1.42 : 1.08);
    }
    if (finale) cue?.play('burst', 1, .85);
    else if (contact) {
      const pan = opts.pan?.(contact.at.x-player.x, contact.at.z-player.z) ?? 0;
      cue?.play('strike', player.chain === 3 ? .72 : 1 + (player.swingId % 3 - 1) * .085, .68, pan);
      if (contact.enemyId === DUMMY.id) cue?.play('guard', 1.48, .42, pan);
    }
    else if (player.swingId > was.swingId) cue?.play('sweep', 1.35, .34);
    if (hurt) cue?.play('strike', .64);
    if (result.events.some((event) => event.type === 'dodge')) cue?.play('sweep', 1.75, .35);
    view.tickHitLabels(player, result.events);
    drawn.push(...result.events);
    if (!player.cast && player.swingId > was.swingId) ctx.gesture('press');

    const news: string[] = [];
    let xp = 0;
    for (const event of result.events) {
      if (event.type === 'low-hp') news.push(`Low HP · ${event.hp} of ${max} left`);
      if (event.type !== 'xp') continue;
      xp += event.xp;
      // The last bug of a clearing is paid for at the hit that fells it, so that is when the clearing is cleared.
      if (event.cleared && !news.includes('Clearing cleared')) news.push('Clearing cleared');
    }
    if (xp) {
      const level = levelOf(save.xp);
      opts.xp(xp);
      const after = opts.save().xp;
      if (levelOf(after) > level) news.push(`Level ${levelOf(after)} · max HP ${maxHp(after)}`);
    }
    if (result.respawnBench) news.push(respawn(result.respawnBench));
    if (news.length) opts.say(news.join(' · '));
    // A knock-out comes before an arrival: the target of the route is not used from the bench.
    if (arrived && !result.respawnBench) ctx.arrive();
  }

  /** One press of an action, from a key or a button. It acts once, on the next tick. It closes a card: the visitor asked for the fight. While anything else pauses the play it is turned down here, so a panel that closes before the next frame finds no press waiting; one made before the pause is dropped by pause(). */
  function press(action: 'attack' | 'dodge' | 'guard' | Art) {
    if (!mainland.active) return;
    if (action === 'guard' && shared?.weapon && shared.weapon !== 'unarmed') return;
    ctx.hideCard();
    if (!opts.open()) return;
    opts.cues?.prepare();
    if (action === 'attack') attack = true;
    else if (action === 'dodge') dodge = true;
    else if (action === 'guard') guard = true;
    else art = action;
    ctx.start();
  }

  return {
    press, pause, refill,
    /** For the HUD: the combat on the mainland, null on the island. */
    get state() { return mainland.active ? state : null; },
    get moving() { return walking; },
    get suspended() { return suspended; },
    get target() {
      if (!state || suspended) return;
      let nearest, reach = 4.5;
      for (const enemy of state.enemies) {
        const d = Math.hypot(enemy.x - state.player.x, enemy.z - state.player.z);
        if (enemy.hp && d < reach && !losBlocked(state.player, enemy)) {
          nearest = enemy;
          reach = d;
        }
      }
      return nearest;
    },
    get fraction() { return shared?.smooth && !suspended ? acc / TICK : 0; },
    /** For the checks. */
    view,

    /** The fight follows the crossing: it begins where the character lands, and its view leaves the scene on the way back. */
    zone(on: boolean) {
      pause();
      closed = false;
      drawn.length = 0;
      view.clearHitLabels();
      if (!on) { view.group.removeFromParent(); view.release(); releaseTarget(); return; }
      place(nav.x, -nav.z);
      // Straight into the scene, next to the mirrored view of the land: the combat view mirrors its points itself.
      ctx.scene.add(view.group);
    },

    /** A rest at a bench: full HP, and the cleared clearings fill again. */
    rest() {
      if (!state) return;
      state = encounters.rest({ ...state, player: { ...state.player, maxHp: maxHp(opts.save().xp) } });
      if (mainland.active) state = encounters.sync(state);
    },

    /** J attacks and K dodges, on the mainland and while no control has the focus. True when the key was taken; a repeat is taken and does nothing. */
    key(code: string, repeat: boolean, control: boolean) {
      const action = code === 'KeyJ' ? 'attack' : code === 'KeyK' ? 'dodge' : code === 'KeyL' && (!shared?.weapon || shared.weapon === 'unarmed') ? 'guard' : arts.find((name) => code === (name === 'nova' ? 'KeyR' : 'Digit' + SLOTS[name].key));
      if (!action || control || !mainland.active) return false;
      if (!repeat) press(action);
      return true;
    },

    /**
     * Once per drawn frame, before the room reads the position: the ticks of this frame. (vx, vz) is the velocity the visitor asks for and speed the pace of a route, in the scene; facing is read while the character stands and written.
     * Null on the island, where the room moves the character itself. Otherwise whether the character walks.
     */
    step(dt: number, vx: number, vz: number, speed: number, facing: { x: number; y: number }) {
      if (!mainland.active || !state) return null;
      // On the mainland an open card pauses the play. A new key closes it, as walking away from its target does on the island. A key held since before the card opened does not: the pause below lets go of it first.
      if (closed && (vx || vz)) ctx.hideCard();
      if (!opts.open()) {
        // Held keys go when the pause begins, and again at each key that comes in during it: its key-up may never arrive while a panel has the focus.
        if (!closed || vx || vz) ctx.clearInput();
        pause();
        closed = true;
        return false;
      }
      closed = false;
      const { acc: left, ticks } = suspended ? { acc: 0, ticks: 0 } : advance(acc, dt);
      acc = left;
      suspended = false;
      for (let i = 0; i < ticks; i++) {
        // The tick before may have ended in a knock-out or crossed back to the island, which both pause, or opened a card.
        if (i && (suspended || !opts.open())) { pause(); break; }
        tick(vx, vz, speed, facing);
      }
      if (shared?.smooth && previous && state) {
        const { player } = state, from = previous.player;
        if (Math.hypot(player.x - from.x, player.z - from.z) < .2 && walking) {
          shared.renderX = THREE.MathUtils.lerp(from.x, player.x, acc / TICK);
          shared.renderZ = -THREE.MathUtils.lerp(from.z, player.z, acc / TICK);
        } else shared.renderX = shared.renderZ = undefined;
      } else if (shared) shared.renderX = shared.renderZ = undefined;
      return walking;
    },

    /** Once per drawn frame, after its ticks: draws the fight. True while something of it still moves or waits. */
    frame() {
      if (!mainland.active || !state) return false;
      if (light !== ctx.isLight()) view.theme(light = ctx.isLight());
      const wobble = state.player.practiceHit / 10;
      const shot = state.player.cast;
      const close = !ctx.still() && shot?.art === 'nova' && shot.age >= 5 && shot.age < 37;
      target.visible = !close && Math.hypot(state.player.x - DUMMY.x, state.player.z - DUMMY.z) < 12;
      target.rotation.x = ctx.still() ? 0 : -.28 * wobble * Math.sin(wobble * 8);
      target.material.emissive.setRGB(.8 * wobble ** 3, .27 * wobble ** 3, .09 * wobble ** 3);
      view.frame(state, drawn, ctx.still(), shared?.smooth ? previous : null, this.fraction, clock + this.fraction * TICK, shared?.lean);
      drawn.length = 0;
      const { player, enemies } = state;
      return !suspended && (attack || shared?.chaining || dodge || guard || !!art || !!player.cast || arts.some((name) => player.cooldown[name] > 0) || player.chainWindow > 0 || player.counter > 0 || player.attackCooldown > 0 || player.linkTicks > 0 || player.guardCooldown > 0 || player.dodgeCooldown > 0 || player.immunity > 0
        || enemies.some((bug) => bug.phase !== 'idle') || view.hitLabels.some((label) => label.age < HIT_LABEL_LIFETIME));
    },

    dispose() {
      releaseTarget();
      view.dispose();
    },
  };
}
