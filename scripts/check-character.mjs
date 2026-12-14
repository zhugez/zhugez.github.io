import assert from 'node:assert/strict';
import { KITS, beatAt } from '../src/components/rpg/combat.ts';
import { combatTurn, createRig } from '../src/components/room-character.ts';

const NAMES = ['body', 'head', 'leg_l', 'leg_r', 'knee_l', 'knee_r', 'arm_l', 'arm_r', 'elbow_l', 'elbow_r', 'tail_l', 'tail_r'];
const pivots = () => Object.fromEntries(NAMES.map((n) => [n, { rotation: { x: 0, y: 0, z: 0 }, position: { y: n === 'body' ? 0.4 : 0 } }]));
const snapshot = (j) => JSON.stringify(Object.values(j).map((p) => [p.rotation.x, p.rotation.y, p.rotation.z, p.position.y]));
const base = { dt: 1 / 60, now: 0, animate: true, speed: 0, sitting: 0, recline: false, activity: null, keys: 0, keySide: 0, typing: false, playing: false, look: 0 };

function sim(rig, seconds, patch = {}, each) {
  let state, now = patch.now ?? 0;
  for (let i = 0; i < Math.round(seconds * 60); i++) {
    now += 1 / 60;
    state = rig.update({ ...base, ...patch, now });
    each?.(state, now);
  }
  return state;
}

const setup = () => { const joints = pivots(); return { joints, rig: createRig(joints) }; };
const rest = snapshot(pivots());

{
  const { joints, rig } = setup();
  sim(rig, 2, { animate: false, look: 0.5 });
  sim(rig, 1, { animate: false });
  assert.equal(snapshot(joints), rest, 'rest pose restored with animate=false');
  assert.equal(sim(rig, 1, { animate: false }).busy, false);
  assert.equal(rig.trigger('wave'), true);
  assert.equal(sim(rig, 0.1, { animate: false }).busy, false);
  assert.equal(snapshot(joints), rest, 'gesture resolves instantly with animate=false');
}

const amplitude = (speed) => {
  const { joints, rig } = setup();
  let peak = 0;
  sim(rig, 3, { speed }, () => { peak = Math.max(peak, Math.abs(joints.leg_l.rotation.x)); });
  return peak;
};
const walk = amplitude(1), run = amplitude(2);
assert.ok(walk > 0.55 && run > walk && run > 0.8, `walk ${walk} run ${run}`);

{
  const { rig } = setup();
  assert.equal(rig.trigger('jump'), true);
  let peak = 0;
  const end = sim(rig, 1.2, {}, (s) => { peak = Math.max(peak, s.lift); });
  assert.ok(peak > 0.25 && peak < 0.45, `jump peak ${peak}`);
  assert.equal(end.lift, 0);
  sim(rig, 1, { animate: true });
  const seat = setup();
  sim(seat.rig, 0.1, { sitting: 1 });
  assert.equal(seat.rig.trigger('jump'), false);
  assert.equal(sim(seat.rig, 1, { sitting: 1 }).lift, 0);
}

{
  const { joints, rig } = setup();
  sim(rig, 1, { sitting: 1 });
  assert.ok(Math.abs(joints.leg_l.rotation.x + 1.45) < 0.01 && Math.abs(joints.leg_r.rotation.x + 1.45) < 0.01, 'sitting legs');
  const forward = joints.body.rotation.x;
  sim(rig, 2, { sitting: 1, recline: true });
  assert.ok(joints.body.rotation.x < -0.15 && joints.body.rotation.x < forward, `recline ${joints.body.rotation.x}`);
}

{
  const arms = (keys) => {
    const { joints, rig } = setup();
    sim(rig, 1.5, { sitting: 1, activity: 'piano', keys });
    return -(joints.arm_l.rotation.x + joints.arm_r.rotation.x) / 2;
  };
  assert.ok(arms(3) > arms(0) + 0.05, 'piano keys press arms further');
}

for (const g of ['wave', 'water', 'press', 'inspect', 'jump', 'cheer', 'stretch', 'place']) {
  const { joints, rig } = setup();
  sim(rig, 0.1);
  assert.equal(rig.trigger(g), true);
  let moved = 0;
  sim(rig, 0.6, {}, () => { moved = Math.max(moved, Math.abs(joints.arm_r.rotation.x), Math.abs(joints.body.rotation.x), Math.abs(joints.head.rotation.x), Math.abs(joints.body.position.y - 0.4)); });
  assert.ok(moved > 0.01, `${g} moves`);
  sim(rig, 1.4);
  const settled = sim(rig, 0.5, { animate: false });
  assert.equal(snapshot(joints), rest, `${g} returns to rest`);
  assert.equal(settled.busy, false);
}

{
  const { joints, rig } = setup();
  sim(rig, 0.1);
  rig.trigger('wave');
  sim(rig, 0.5);
  assert.ok(Math.abs(joints.arm_r.rotation.x) > 1, 'wave raises arm');
  sim(rig, 0.3, { sitting: 0.2 });
  assert.ok(Math.abs(joints.arm_r.rotation.z) < 0.01, 'sitting change cancels gesture');
}

// Counts how many times the right arm goes up and how many times it turns around on the way.
const armWatch = (joints) => {
  const seen = { raises: 0, turns: 0 };
  let up = false, last = 0, dir = 0;
  seen.each = () => {
    const x = joints.arm_r.rotation.x, d = Math.abs(x - last) > 1e-4 ? Math.sign(x - last) : 0;
    if (!up && x < -0.6) { up = true; seen.raises++; } else if (up && x > -0.3) up = false;
    if (d && dir && d !== dir) seen.turns++;
    if (d) dir = d;
    last = x;
  };
  return seen;
};

{
  const { joints, rig } = setup();
  const seen = armWatch(joints);
  sim(rig, 0.3, {}, seen.each);
  sim(rig, 1, { reach: -1 }, seen.each);
  sim(rig, 1.2, { reach: 1 }, seen.each);
  assert.ok(joints.arm_r.rotation.x < -0.9, 'the hand stays at the control for as long as the reach is held');
  sim(rig, 1, {}, seen.each);
  assert.deepEqual([seen.raises, seen.turns], [1, 1], `a held reach is one arm motion: up one time, down one time, got ${seen.raises} raises and ${seen.turns} turns`);
  sim(rig, 0.5, { animate: false });
  assert.equal(snapshot(joints), rest, 'reach returns to rest');
  sim(rig, 0.5, { animate: false, reach: 0 });
  assert.equal(snapshot(joints), rest, 'no reach pose with animate=false');
}

{
  const { joints, rig } = setup();
  const seen = armWatch(joints);
  sim(rig, 0.1);
  rig.trigger('press');
  sim(rig, 0.18, {}, seen.each);
  rig.trigger('press');
  sim(rig, 0.18, {}, seen.each);
  rig.trigger('press');
  sim(rig, 1, {}, seen.each);
  assert.deepEqual([seen.raises, seen.turns], [1, 1], `press has no shake, and a second press during the first keeps the arm up, got ${seen.raises} raises and ${seen.turns} turns`);
}

{
  const { joints, rig } = setup();
  const acts = [null, 'piano', 'computer', 'tv'];
  let seed = 7;
  const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
  let now = 0;
  for (let i = 0; i < 5000; i++) {
    const dt = rnd() < 0.05 ? rnd() * 1e3 : rnd() * 0.1;
    now += dt;
    if (rnd() < 0.02) rig.trigger(['wave', 'water', 'press', 'inspect', 'jump', 'cheer', 'stretch'][Math.floor(rnd() * 7)]);
    const s = rig.update({ dt, now, animate: rnd() > 0.2, speed: Math.floor(rnd() * 3), sitting: rnd(), recline: rnd() > 0.5, activity: acts[Math.floor(rnd() * 4)], keys: Math.floor(rnd() * 12), keySide: rnd() * 2 - 1, typing: rnd() > 0.5, playing: rnd() > 0.5, reach: rnd() > 0.7 ? rnd() * 4 - 2 : null, look: rnd() * 4 - 2 });
    assert.ok(Number.isFinite(s.lift) && Number.isFinite(s.walkPhase) && s.lift <= 0.351, 'finite output');
    for (const p of Object.values(joints)) assert.ok(Math.abs(p.rotation.x) < 4 && Math.abs(p.rotation.y) < 4 && Math.abs(p.rotation.z) < 4 && Math.abs(p.position.y - 0.4) < 1 , `bounded ${JSON.stringify(p)}`);
  }
  const huge = createRig(pivots());
  const s = huge.update({ ...base, dt: 1e9, now: 1e9, speed: 2 });
  assert.ok(s.walkPhase < 1, `dt clamped, phase ${s.walkPhase}`);
  const nan = huge.update({ ...base, dt: NaN, now: NaN, speed: Infinity, sitting: NaN });
  assert.ok(Number.isFinite(nan.walkPhase));
  rig.reset();
  assert.equal(snapshot(joints), rest, 'reset restores rest');
}

// Sample every authored beat at 60 Hz. The rig must follow the same 30 Hz
// clock as combat, even when a multi-beat spell alternates sides.
for (const [weapon, kit] of Object.entries(KITS)) {
  for (const move of ['pulse', ...Object.keys(kit.moves)]) {
    const { joints, rig } = setup();
    const { hits, end } = kit.moves[move] ?? { hits: [0], end: kit.duration };
    let lift = 0;
    for (let age = 0; age < end; age += .5) {
      const beat = beatAt(hits, age);
      const action = { move, age, weapon, beat, impact: hits[beat], end, chain: 1 };
      const current = rig.update({ ...base, now: age / 30, action });
      lift = Math.max(current.lift, lift);
      for (const j of Object.values(joints)) for (const n of Object.values(j.rotation)) {
        assert.ok(Number.isFinite(n) && Math.abs(n) < 3.2, 'pose stays finite and bounded');
      }
      if (weapon === 'unarmed' && move !== 'nova' && move !== 'pulse' && hits.includes(age - 1)) {
        const left = move === 'bloom' || beat === 1;
        assert.ok(joints[left ? 'leg_l' : 'leg_r'].rotation.x < -1.15, move + ' beat ' + beat);
      }
      if (weapon === 'unarmed' && move === 'nova' && age === 29) assert.ok(joints.leg_r.rotation.x < -2);
    }
    if (move === 'nova') assert.ok(lift > .5);
    const last = rig.update({ ...base, animate: false, action: { move, age: 5, impact: hits[0], end, weapon } });
    assert.equal(last.lift, 0);
    assert.equal(snapshot(joints), rest, 'reduced motion clears all kit poses, including lateral leg rotations');
  }
}


// The three authored contacts stay aimed forward and alternate legs, so the
// rapid kick string is not masked by two revolutions of the whole avatar.
{
  const { rig, joints } = setup(), { hits, end } = KITS.unarmed.moves.spiral;
  const leg = [], opposite = [], settle = [];
  for (let age = 0; age < end; age++) {
    const beat = beatAt(hits, age);
    const shot = { move: 'spiral', weapon: 'unarmed', age, impact: hits[beat], end, beat };
    assert.equal(combatTurn(shot, true), 0);
    const update = rig.update({ ...base, action: shot });
    assert.ok(update.lift <= .046, 'the avatar is nearly grounded instead of floating through all three contacts');
    if (hits.includes(age)) {
      leg.push(joints[beat === 1 ? 'leg_l' : 'leg_r'].rotation.x);
      opposite.push(joints[beat === 1 ? 'leg_r' : 'leg_l'].rotation.x);
    }
    if (age === 9 || age === 15) settle.push(Math.min(joints.leg_l.rotation.x, joints.leg_r.rotation.x));
  }
  assert.equal(leg.length, 3);
  assert.ok(leg.every((x, n) => x < -1.15 && x < opposite[n] - .55));
  assert.ok(settle.every(x => x > -.97), 'both legs settle before the next strike');
  for (const weapon of ['staff', 'nunchaku']) {
    const shot = { move: 'spiral', age: 22, end: 29, impact: 17, weapon };
    assert.equal(combatTurn(shot, true), Math.PI * 4);
    assert.equal(combatTurn(shot, false), 0);
  }
}
const handPose = (chain) => {
  const { rig, joints } = setup();
  for (let age = 0; age < 4; age++) rig.update({ ...base, action: { move: 'pulse', age, impact: 0, end: 12, chain, weapon: 'unarmed' } });
  return joints;
};
assert.ok(handPose(1).arm_r.rotation.x < handPose(1).arm_l.rotation.x);
assert.ok(handPose(2).arm_l.rotation.x < handPose(2).arm_r.rotation.x);
assert.ok(handPose(3).leg_r.rotation.x < handPose(1).leg_r.rotation.x);
console.log('PASS check-character: rest, walk<run, jump arc, sit/recline, piano press, 7 gestures, held reach, press without shake, fuzz, dt clamp');
