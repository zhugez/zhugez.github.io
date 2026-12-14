import assert from 'node:assert/strict';
import { step } from '../src/components/collide.ts';
import { DUMMY } from '../src/components/rpg/world.ts';
import { ARTS, KITS, SLOTS, arts, createCombat, tick, TICK, comboLinks, GUARD_WINDOW, GUARD_COOLDOWN } from '../src/components/rpg/combat.ts';

const origin = { x: 0, z: 0 };
const bug = (id, x = 0, z = 0.7, hp = 2) => ({ id, x, z, hp });
const world = {
  move: (x, z, dx, dz) => [x + dx, z + dz],
  losBlocked: () => false,
  rng: (seed) => (Math.imul(seed, 1664525) + 1013904223) >>> 0,
};
const peaceful = { ...world, peaceful: true };
for (const [art, damage, frames] of [['gale', 2, [7]], ['bloom', 2, [13]], ['spiral', 3, [6, 12, 18]], ['nova', 5, [40]]]) {
  const start = createCombat({ x: DUMMY.x, z: DUMMY.z - .9 }, [bug('test', DUMMY.x, DUMMY.z, 8)]);
  start.player.hp = 4;
  const training = { ...peaceful, practice: true };
  let state = start;
  const landed = [];
  for (let age = 0; age < ARTS[art].end; age++) {
    const result = tick(state, age ? { attack: true, walk: { x: 1, z: 0 }, dodge: true } : { art }, training);
    state = result.state;
    assert.equal(state.player.x, start.player.x);
    assert.equal(state.player.cast.age, age);
    for (const hit of eventsOf(result.events, 'hit')) if (hit.enemyId === DUMMY.id) {
      assert.ok(hit.hp > 0);
      landed.push(age);
    }
  }
  assert.equal(state.enemies.length, 1);
  assert.equal(state.enemies[0].hp, 8 - damage);
  assert.equal(state.player.hp, art === 'bloom' ? 5 : 4);
  assert.deepEqual(landed, frames);
  assert.equal(tick(state, { art }, training).state.player.cast, undefined);
  assert.equal(tick(state, { paused: true }, training).state, state);
  const blocked = run(start, ARTS[art].end, { ...training, losBlocked: () => true }, () => ({ art }));
  assert.equal(blocked.state.enemies[0].hp, 8);
  assert.equal(blocked.state.player.practiceHit, 0);
  assert.equal(blocked.state.player.hp, 4);
}
const planted = { ...world, move: (x, z) => [x, z] };
function eventsOf(events, type) { return events.filter((event) => event.type === type); }

function run(state, ticks, env = world, input = () => ({})) {
  const frames = [];
  for (let i = 1; i <= ticks; i++) {
    const frame = tick(state, input(i), env);
    state = frame.state;
    frames.push(frame);
  }
  return { state, frames, events: frames.flatMap((frame) => frame.events) };
}

// Bloody Roar-inspired routes: mixed buttons, hit-confirm, a short input
// buffer and genuine recovery cancels, all on the same fixed clock.
{
  const target = createCombat(origin, [bug('target', 0, .7, 30)]);
  const jab = tick(target, { attack: true }, peaceful).state;
  assert.deepEqual(comboLinks(jab.player), [], 'no cancel before the last basic active tick');
  const early = tick(jab, { art: 'gale' }, peaceful).state;
  assert.equal(early.player.queuedArt?.art, 'gale');
  const gale = run(early, 2, peaceful).state;
  assert.equal(gale.player.cast?.art, 'gale');
  assert.equal(gale.player.cast?.age, 0);
  assert.equal(gale.player.comboHits, 1);
  assert.equal(gale.player.attackCooldown, 0, 'accepted link cancels the old recovery');
  assert.equal(gale.player.cooldown.gale, SLOTS.gale.cooldown);
  const galeHit = run(gale, 7, peaceful).state;
  assert.equal(galeHit.player.comboHits, 2);
  assert.deepEqual(comboLinks(galeHit.player), []);
  const spiral = run(tick(galeHit, { art: 'spiral' }, peaceful).state, 1, peaceful).state;
  assert.equal(spiral.player.cast?.art, 'spiral');
  const spun = run(spiral, 20, peaceful).state;
  assert.equal(spun.player.comboHits, 5, 'all three Spiral contacts happen before an R cancel');
  assert.deepEqual(comboLinks(spun.player), ['nova']);
  const finish = tick(spun, { art: 'nova' }, peaceful).state;
  assert.equal(finish.player.cast?.linked, true);
  const impact = run(finish, 20, peaceful);
  assert.equal(eventsOf(impact.events, 'hit')[0]?.damage, 6);
  assert.equal(impact.state.player.comboHits, 6);
  assert.equal(impact.state.player.cooldown.nova, SLOTS.nova.cooldown - 20);

  const double = run(jab, 12, peaceful, i => ({ attack: i === 12 })).state;
  const confirm = run(double, 3, peaceful).state;
  assert.deepEqual(comboLinks(confirm.player), ['gale', 'bloom']);
  const bloom = tick(confirm, { art: 'bloom' }, peaceful).state;
  assert.equal(bloom.player.cast?.art, 'bloom');
  assert.deepEqual(comboLinks(run(bloom, 15, peaceful).state.player), ['spiral', 'nova']);

  const miss = tick(createCombat(origin), { attack: true }, peaceful).state;
  assert.equal(run(miss, 10, peaceful, i => ({ art: i === 1 ? 'gale' : undefined })).state.player.cast, undefined);
  assert.equal(tick(galeHit, { art: 'nova' }, peaceful).state.player.cast.art, 'gale', 'unlisted transitions cannot cancel');
  assert.equal(run(gale, 10, peaceful, i => ({ art: i === 1 ? 'spiral' : undefined })).state.player.cast.art, 'gale', 'buffer has a deadline');
  assert.equal(tick(early, { weapon: 'staff' }, peaceful).state.player.queuedArt, undefined);
  assert.equal(tick(early, { dodge: true }, peaceful).state.player.queuedArt, undefined);
  assert.deepEqual(comboLinks(tick({ ...confirm, player: { ...confirm.player, cooldown: { ...confirm.player.cooldown, bloom: 10 } } }, {}, peaceful).state.player), ['gale']);
}
// Each loadout has one set of authored contacts, including while equipment
// changes mid-cast. Check damage, healing, line of sight and shared cooldowns.
for (const weapon of ['unarmed', 'staff', 'nunchaku']) {
  const kit = KITS[weapon], switched = weapon === 'staff' ? 'unarmed' : 'staff';
  const start = createCombat(origin, [bug('target', 0, .7, 20)]);
  start.player.hp = 3;
  for (const art of arts) {
    const move = kit.moves[art];
    const input = i => i === 1 ? { art, weapon } : { art, weapon: switched };
    const cast = run(start, move.end, peaceful, input);
    const hits = cast.frames.flatMap(({ events }, i) => eventsOf(events, 'hit').map(() => i));
    assert.deepEqual(hits, move.hits, weapon + ' · ' + art + ': exactly one event per contact');
    assert.equal(cast.state.player.weapon, weapon);
    assert.equal(cast.state.enemies[0].hp, 20 - move.hits.length * move.damage);
    assert.equal(cast.state.player.hp, art === 'bloom' ? 4 : 3);
    assert.equal(cast.state.player.cooldown[art], SLOTS[art].cooldown - move.end + 1);
    assert.equal(tick(cast.state, { art, weapon: switched }, peaceful).state.player.cast, undefined);
    const blocked = run(start, move.end, { ...peaceful, losBlocked: () => true }, input);
    assert.equal(blocked.state.player.hp, 3);
    assert.equal(blocked.state.enemies[0].hp, 20);
  }
  const chain = run(start, kit.duration * 2 + 1, peaceful, () => ({ attack: true, weapon }));
  assert.deepEqual(eventsOf(chain.events, 'hit').map(hit => hit.hp), [19, 18, 16]);
  const near = run(createCombat(origin, [bug('far', 0, 1.27)]), 3, peaceful,
    i => i === 1 ? { weapon, attack: true } : { weapon: switched });
  assert.equal(near.state.enemies[0].hp, weapon === 'staff' ? 1 : 2);
}
assert.deepEqual(Object.values(KITS).map(k => k.duration), [12, 16, 10]);
assert.deepEqual(Object.values(KITS).map(k => k.moves.spiral.hits.length), [3, 1, 4]);

function windup(env = world, maxHp = 6) {
  const result = run(createCombat({ ...origin, maxHp }, [bug('bug')]), 2, env);
  assert.equal(result.frames[0].state.enemies[0].phase, 'approach');
  assert.equal(result.state.enemies[0].phase, 'telegraph');
  assert.equal(eventsOf(result.events, 'telegraph-start').length, 1);
  return result;
}

{
  const combo = run(createCombat(origin, [bug('guard', 0, .7, 7)]), 25, peaceful, () => ({ attack: true }));
  assert.deepEqual(eventsOf(combo.events, 'hit').map(hit => hit.hp), [6, 5, 3]);
  assert.equal(run(combo.state, 27).state.player.chain, 0);
  const warning = windup().state;
  assert.equal(tick(warning, { dodge: true }, planted).state.player.counter, 0);
  const late = run(warning, warning.enemies[0].ticks - 1, planted).state;
  const escape = tick(late, { dodge: true }, planted).state;
  assert.equal(escape.player.hp, warning.player.hp);
  assert.equal(escape.player.counter, 30);
  assert.equal(tick(late, { dodge: true }, { ...planted, losBlocked: () => true }).state.player.counter, 0);
  const counter = run(escape, 7, planted, () => ({ attack: true }));
  assert.equal(eventsOf(counter.events, 'hit')[0].damage, 2);
  assert.equal(counter.state.player.counter, 0);
}

{
  for (const invalid of [{ x: NaN }, { z: Infinity }, { facing: NaN }, { maxHp: 0 }, { maxHp: 1.5 }]) {
    assert.throws(() => createCombat({ ...origin, ...invalid }), RangeError);
  }
  for (const invalid of [{ x: Infinity }, { z: NaN }, { hp: 0 }, { hp: 1.5 }, { hp: 2 ** 53 }]) {
    assert.throws(() => createCombat(origin, [{ ...bug('invalid'), ...invalid }]), RangeError);
  }

  const moves = [];
  const checkedWorld = {
    ...world,
    move(...args) {
      assert.ok(args.every(Number.isFinite), 'nonfinite input never reaches move');
      moves.push(args);
      return world.move(...args);
    },
  };
  const start = createCombat({ ...origin, facing: Math.PI / 2 });
  for (const walk of [{ x: NaN, z: 1 }, { x: 1, z: Infinity }]) {
    assert.deepEqual(tick(start, { walk }, checkedWorld).state.player, start.player, 'ignore the whole nonfinite walk vector');
  }
  assert.deepEqual(moves, []);
  const dodge = tick(start, { facing: NaN, dodge: true }, checkedWorld);
  assert.equal(dodge.state.player.facing, start.player.facing);
  assert.equal(moves.length, 1);
  assert.ok(dodge.state.player.x > 0, 'dodge uses the last valid facing');
}

{
  const polarBug = (id, degrees, d) => {
    const angle = degrees * Math.PI / 180;
    return bug(id, Math.sin(angle) * d, Math.cos(angle) * d);
  };
  const start = createCombat(origin, [
    polarBug('front', 35, 0.82), polarBug('edge', 61, 0.8), polarBug('tip', 0, 1.04),
    polarBug('side', 75, 0.8), polarBug('behind', 180, 0.7), polarBug('far', 0, 1.06),
  ]);
  assert.equal(start.player.hp, 6);
  const result = run(start, 13, peaceful, () => ({ attack: true }));
  assert.deepEqual(eventsOf(result.events, 'hit').map(({ enemyId, swingId }) => [enemyId, swingId]), [
    ['front', 1], ['edge', 1], ['tip', 1], ['front', 2], ['edge', 2], ['tip', 2],
  ], 'arc includes circle edges and tips; overlapping each active tick still hits once per swing');
  assert.equal(result.frames[11].state.player.swingId, 1);
  assert.equal(result.frames[12].state.player.swingId, 2, '0.4-second attack recovery starts at the press');
  assert.equal(eventsOf(result.events, 'miss').length, 0);
  assert.equal(tick(createCombat(origin, [bug('east', 0.7, 0)]), { attack: true, facing: Math.PI / 2 }, peaceful).events[0].type, 'hit');
}

{
  const start = createCombat(origin, [bug('third tick', 0, 1.46), bug('too late', 0, 1.6)]);
  const result = run(start, 4, peaceful, (i) => i === 1 ? { attack: true } : { walk: { x: 0, z: 0.21 } });
  assert.deepEqual(result.frames.map((frame) => eventsOf(frame.events, 'hit').map((event) => event.enemyId)), [[], [], ['third tick'], []]);
  const miss = run(createCombat(origin, [bug('behind', 0, -0.7), bug('far', 0, 1.2)]), 4, peaceful, (i) => ({ attack: i === 1 }));
  assert.deepEqual(miss.frames.map((frame) => eventsOf(frame.events, 'miss').length), [0, 0, 1, 0]);
}

{
  const face = { facing: Math.PI / 2 };
  const wall = { x0: 0.6, z0: -1, x1: 0.65, z1: 1 };
  const area = { x0: -3, z0: -3, x1: 3, z1: 3 };
  const blocked = {
    ...peaceful,
    move: (x, z, dx, dz) => step(x, z, dx, dz, 0.17, [wall], area),
    losBlocked: (a, b) => Math.min(a.x, b.x) < wall.x0 && Math.max(a.x, b.x) > wall.x1,
  };
  const start = createCombat({ ...origin, ...face }, [bug('behind wall', 0.9, 0)]);
  const result = run(start, 3, blocked, (i) => ({ attack: i === 1 }));
  assert.equal(result.state.enemies[0].hp, 2);
  assert.deepEqual(result.events, [{ type: 'miss', swingId: 1 }], 'LOS block prevents a valid arc hit');
  const open = run(start, 25, peaceful, () => ({ dodge: true }));
  assert.ok(open.frames[5].state.player.x < 0.8);
  assert.ok(Math.abs(open.frames[6].state.player.x - 0.8) < 1e-9, 'dodge covers 0.8 units in seven ticks');
  assert.equal(open.frames[23].state.player.x, open.frames[6].state.player.x);
  assert.deepEqual(open.frames.map((frame, i) => eventsOf(frame.events, 'dodge').length ? i : -1).filter((i) => i !== -1), [0, 24]);
  const stopped = run(start, 7, blocked, (i) => ({ dodge: i === 1 }));
  const walked = run(start, 7, blocked, () => ({ walk: { x: 0.8 / 7, z: 0 } }));
  assert.equal(stopped.state.player.x, walked.state.player.x, 'walk and dodge use the same collision');
  assert.ok(stopped.state.player.x > 0.31 && stopped.state.player.x <= wall.x0 - 0.17, 'wall stops the dash at the footprint');
}

const telegraphTicks = Math.ceil(0.65 / TICK);
assert.equal(TICK, 1 / 30);
{
  const { state, events } = windup();
  const { area } = events.find((event) => event.type === 'telegraph-start');
  const ready = run(state, telegraphTicks - 1, world, (i) => i === 1 ? { walk: { x: 0.65, z: 0 } } : {});
  assert.equal(eventsOf(ready.events, 'telegraph-end').length, 0);
  for (const frame of ready.frames) {
    assert.equal(frame.state.enemies[0].phase, 'telegraph');
    assert.deepEqual(frame.state.enemies[0].strikeArea, area, 'telegraph area does not track the player');
  }
  const strike = tick(ready.state, {}, world);
  assert.equal(strike.state.enemies[0].phase, 'strike');
  assert.deepEqual(strike.events, [{ type: 'telegraph-end', enemyId: 'bug' }]);
  assert.equal(strike.state.player.hp, 6, 'stepping out of the static area avoids the strike');
}

{
  const { state } = windup(planted);
  for (let dodgeAge = 0; dodgeAge < 7; dodgeAge++) {
    const result = run(state, telegraphTicks, planted, (i) => ({ dodge: i === telegraphTicks - dodgeAge }));
    assert.equal(result.state.player.x, state.player.x);
    assert.equal(result.state.player.z, state.player.z);
    assert.equal(result.state.enemies[0].phase, 'strike');
    assert.equal(result.state.player.hp, dodgeAge < 5 ? 6 : 5, `blocked dodge i-frames on strike at age ${dodgeAge}`);
    if (dodgeAge === 0) assert.deepEqual(result.frames.at(-1).events.map((event) => event.type), ['dodge', 'telegraph-end']);
  }
}

// Makgi is a short, one-hit arcade block, not a second invulnerability mode.
{
  const { state } = windup(planted);
  for (const weapon of ['unarmed', 'staff', 'nunchaku']) {
    for (const age of [0, GUARD_WINDOW - 1, GUARD_WINDOW]) {
      const result = run(state, telegraphTicks, planted, (i) => ({ weapon, guard: i === telegraphTicks - age }));
      const blocked = weapon === 'unarmed' && age < GUARD_WINDOW;
      assert.equal(result.state.player.hp, blocked ? 6 : 5);
      assert.equal(eventsOf(result.events, 'guard').length, Number(blocked));
      if (blocked) {
        assert.equal(result.state.player.guardTicks, 0, 'one block consumes the window');
        assert.equal(result.state.player.guardCooldown, GUARD_COOLDOWN - age);
        const counter = tick(result.state, { weapon, attack: true }, planted);
        assert.equal(counter.state.player.chain, 3);
        assert.equal(counter.state.player.counter, 0);
        assert.equal(eventsOf(counter.events, 'hit').length, 1);
      }
    }
  }
  const began = tick(state, { guard: true, attack: true, art: 'gale', walk: { x: 1, z: 0 } }, world);
  assert.equal(began.state.player.guardTicks, GUARD_WINDOW);
  assert.equal(began.state.player.swingId, 0);
  assert.equal(began.state.player.cast, undefined);
  assert.equal(began.state.player.x, state.player.x);
  assert.equal(tick(began.state, { guard: true }, planted).state.player.guardTicks, GUARD_WINDOW - 1);
  assert.equal(tick(began.state, { weapon: 'staff' }, planted).state.player.guardTicks, 0);
  assert.equal(tick(began.state, { paused: true }, planted).state, began.state);
  const dodge = tick(began.state, { dodge: true }, planted);
  assert.equal(dodge.state.player.guardTicks, 0);
  assert.equal(eventsOf(dodge.events, 'dodge').length, 1);
}

{
  const enemies = [bug('a'), bug('b', 0.2, 0.7, 3), bug('c', -0.2, 0.7, 4)];
  const start = createCombat(origin, enemies);
  assert.deepEqual(start.enemies.map(({ hp }) => hp), [2, 3, 4]);
  const fight = run(start, 70);
  for (const { state, events } of fight.frames) {
    assert.ok(state.enemies.filter((enemy) => enemy.phase === 'telegraph' || enemy.phase === 'strike').length <= 1);
    assert.ok(eventsOf(events, 'telegraph-start').length <= 1);
  }
  const strikers = fight.frames.flatMap(({ state }, i) => state.enemies.filter(({ phase }) => phase === 'strike').map(({ id }) => ({ id, i })));
  assert.deepEqual(strikers.map(({ id }) => id), ['a', 'b', 'c'], 'three bugs take turns striking');
  assert.ok(strikers[1].i - strikers[0].i < 30);
  assert.ok(strikers[2].i - strikers[0].i >= 30);
  assert.deepEqual(eventsOf(fight.events, 'damage').map(({ enemyId, hp }) => [enemyId, hp]), [['a', 5], ['c', 4]], 'immunity is global');
  assert.equal(fight.frames[strikers[0].i + 29].state.player.immunity, 1);
  assert.equal(fight.frames[strikers[0].i + 30].state.player.immunity, 0, 'hit immunity expires after exactly one second');
}

{
  const start = createCombat(origin, [bug('home', 0, 2)]);
  const chasing = run(start, 12).state;
  assert.ok(chasing.enemies[0].z < start.enemies[0].z);
  assert.equal(chasing.enemies[0].phase, 'approach');
  const escaped = tick(chasing, { walk: { x: 5, z: 0 } }, world);
  assert.equal(escaped.state.enemies[0].phase, 'return');
  const home = run(escaped.state, 20);
  assert.equal(home.state.enemies[0].phase, 'idle');
  assert.equal(home.state.enemies[0].z, start.enemies[0].z);
  assert.equal(eventsOf(home.events, 'telegraph-start').length, 0);
  const abandoned = tick(windup().state, { walk: { x: 5, z: 0 } }, world);
  assert.deepEqual(abandoned.events, [{ type: 'telegraph-end', enemyId: 'bug' }], 'escaping leash cancels a pending strike');
}

{
  const wall = { x0: -0.1, z0: -0.5, x1: 0.1, z1: 0.5 };
  const area = { x0: -6, z0: -6, x1: 6, z1: 6 };
  const blocked = { ...world, move: (x, z, dx, dz) => step(x, z, dx, dz, 0.2, [wall], area) };
  const spawn = bug('blocked return', -1, 0, 2);
  const start = createCombat({ x: 1.2, z: 2 }, [spawn]);
  const across = run(start, 62, blocked).state;
  assert.ok(across.enemies[0].x > wall.x1, 'the bug chases around the wall');
  const chasing = run(across, 60, blocked, (i) => i === 1 ? { walk: { x: 0, z: -2 } } : {}).state;
  const escaped = tick(chasing, { walk: { x: 4, z: 0 } }, blocked).state;
  const stalled = run(escaped, 20, blocked).state;
  const recovery = run(stalled, 30, blocked);
  const { x, z, phase } = recovery.frames[14].state.enemies[0];
  assert.deepEqual({ x, z, phase }, { x: stalled.enemies[0].x, z: stalled.enemies[0].z, phase: 'return' },
    'the wall stalls the bug, but ticks spent getting to the wall do not count against the timeout');

  const [back] = recovery.state.enemies;
  assert.deepEqual({ x: back.x, z: back.z, hp: back.hp, phase: back.phase },
    { x: spawn.x, z: spawn.z, hp: spawn.hp, phase: 'idle' }, 'stalled return resets to home within one second');
}

{
  const { state } = windup();
  const ready = run(state, telegraphTicks - 1).state;
  const staggered = tick(ready, { attack: true }, world);
  assert.equal(staggered.state.enemies[0].phase, 'stagger');
  assert.equal(staggered.state.enemies[0].hp, 1);
  assert.equal(staggered.state.player.hp, 6);
  assert.deepEqual(staggered.events.map((event) => event.type), ['hit', 'telegraph-end'], 'attack interrupts a strike on its due tick');
  const waiting = run(staggered.state, 11, peaceful);
  assert.equal(waiting.frames[4].state.enemies[0].phase, 'stagger');
  const defeated = tick(waiting.state, { attack: true }, peaceful);
  assert.equal(defeated.state.enemies[0].phase, 'dissolve');
  assert.equal(defeated.state.enemies[0].hp, 0);
  const fading = run(defeated.state, 11, peaceful);
  assert.equal(fading.state.enemies.length, 1);
  assert.equal(eventsOf(fading.events, 'enemy-cleared').length, 0);
  const cleared = run(fading.state, 2, peaceful);
  assert.equal(cleared.state.enemies.length, 0);
  assert.deepEqual(cleared.events, [{ type: 'enemy-cleared', enemyId: 'bug', at: { x: 0, z: 0.7 } }]);
}

{
  const passive = run(createCombat(origin, [bug('near'), bug('farther', 0, 2)]), 180, peaceful);
  assert.ok(passive.state.enemies.every((enemy) => enemy.phase === 'idle'));
  assert.deepEqual(passive.events, []);
  const canceled = run(windup().state, 180, peaceful);
  assert.deepEqual(canceled.events, [{ type: 'telegraph-end', enemyId: 'bug' }]);
  assert.equal(canceled.state.player.hp, 6);
}

{
  const ready = run(windup().state, telegraphTicks - 1).state;
  const paused = run(ready, 60, world, () => ({ paused: true, walk: { x: 1, z: 0 }, attack: true, dodge: true }));
  assert.strictEqual(paused.state, ready);
  assert.deepEqual(paused.events, []);
  const resumed = tick(paused.state, {}, world);
  assert.deepEqual(resumed.events.map((event) => event.type), ['telegraph-end', 'damage'], 'resume consumes one tick, and no paused press is replayed');
  assert.equal(resumed.state.player.x, ready.player.x);
}

{
  const start = createCombat({ ...origin, maxHp: 9 }, [bug('bug')]);
  assert.equal(start.player.maxHp, 9);
  assert.equal(start.player.hp, 9);
  const fight = run(createCombat(origin, [bug('bug')]), 350);
  assert.deepEqual(eventsOf(fight.events, 'low-hp'), [{ type: 'low-hp', hp: 2 }]);
  assert.deepEqual(eventsOf(fight.events, 'ko'), [{ type: 'ko' }]);
  assert.equal(fight.state.player.hp, 0);
  assert.deepEqual(eventsOf(fight.events, 'damage').map(({ hp }) => hp), [5, 4, 3, 2, 1, 0]);
  const after = tick(fight.state, { dodge: true, attack: true }, world);
  assert.strictEqual(after.state, fight.state, 'caller owns respawn');
  assert.deepEqual(after.events, []);
}

{
  const replay = (seed) => run(createCombat(origin, [bug('bug')], seed), 140, world, (i) => ({ dodge: i === 80, attack: i === 110 }));
  const replayA = replay(123);
  assert.deepEqual(replayA, replay(123));
  const recoveryTicks = (result) => result.frames.find(({ state }) => state.enemies[0].phase === 'recover').state.enemies[0].ticks;
  assert.notEqual(recoveryTicks(replayA), recoveryTicks(replay(987654321)), 'injected RNG affects recovery');
  const start = createCombat(origin, [bug('bug')]);
  const snapshot = structuredClone(start);
  tick(start, { walk: { x: 0, z: 0.1 }, attack: true }, world);
  assert.deepEqual(start, snapshot, 'tick does not mutate its input state');
}

console.log('PASS: RPG combat validation, arc, swing timing, LOS, dodge, i-frames, global immunity, telegraphs, strike turns, leash, blocked return, stagger, clearing, peaceful, pause, KO and seeded replay.');
