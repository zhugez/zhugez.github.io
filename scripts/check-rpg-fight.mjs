import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import * as THREE from 'three';
import { BENCH_REST, SIGN_SPOT } from '../src/components/feature-garden.ts';
import { lazyFeature } from '../src/components/room-feature.ts';
import { RADIUS, createNavigation } from '../src/components/room-navigation.ts';
import { KITS, TICK } from '../src/components/rpg/combat.ts';
import { clearPulse, pressPulsePointer, releasePulsePointer, setPulseKey } from '../src/components/room-pulse-input.ts';

{
  const input = {};
  setPulseKey(input, true);
  assert.equal(pressPulsePointer(input, 1), true);
  setPulseKey(input, false);
  assert.equal(input.chaining, true, 'Releasing J does not release the active pointer');
  assert.equal(pressPulsePointer(input, 2), false);
  releasePulsePointer(input, 2);
  assert.equal(input.chaining, true, 'A different pointer cannot end the hold');
  setPulseKey(input, true);
  releasePulsePointer(input, 1);
  assert.equal(input.chaining, true, 'Losing pointer capture does not release a held J');
  setPulseKey(input, false);
  assert.equal(input.chaining, false);
  setPulseKey(input, true);
  pressPulsePointer(input, 4);
  clearPulse(input);
  assert.equal(input.chaining, false);
  assert.equal(pressPulsePointer(input, 5), true, 'Pause also releases the active pointer ID');
}

import { AIM_REACH, createFight } from '../src/components/rpg/fight.ts';
import { chunkSpawns } from '../src/components/rpg/encounters.ts';
import { SAVE_KEY, decode } from '../src/components/rpg/progress.ts';
import { DUMMY, LANDMARKS, World, chunkOf } from '../src/components/rpg/world.ts';
import { El, Input, page } from './rpg-dom.mjs';

// No model of a mascot is fetched here: her stand-in serves.
globalThis.fetch = () => Promise.reject(new Error('offline'));
const disk = { text: null, writes: 0, getItem: (key) => key === SAVE_KEY ? disk.text : null, setItem: (key, value) => { disk.writes++; if (key === SAVE_KEY) disk.text = value; } };
globalThis.localStorage = disk;
const { rpgFeature } = await import('../src/components/feature-rpg.ts');

// The stage of room.ts, as far as the RPG looks into it
const make = (tag, className, parent) => { const node = new El(tag); node.className = className; parent?.append(node); return node; };
const stage = make('div', 'room-stage'), hudBar = make('div', 'room-hud', stage), navBar = make('div', 'room-nav', hudBar);
const help = make('details', 'room-help', navBar), helpKeys = make('dl', 'room-help-keys', help);
make('button', '', make('div', 'room-hud-actions', hudBar)).dataset.exit = '';
const card = make('div', 'room-card', stage);
help.open = false;
page.active = stage;

// A stand-in for the studio: the real navigation and the real RPG layer. The loop below is the one of room.ts: the step of the feature first, and the island walk when it answers null.
const PACE = 1.5;
const nav = createNavigation();
assert.equal(nav.build([]), true);
const scene = new THREE.Scene(), studio = new THREE.Group(), player = new THREE.Group(), sign = new THREE.Group();
sign.name = 'garden_sign';
scene.add(studio);
studio.add(player, sign);
const camera = new THREE.PerspectiveCamera(50, 4 / 3, 0.1, 200);
const log = { arrives: 0, gestures: [], cards: [], starts: 0, clears: 0, legs: 0 };
const input = { x: 0, z: 0 }, facing = { x: 0, y: 1 };
let targets = [], routeTarget = null, feature, surface = null, clock = 0;
const leg = nav.leg;
nav.leg = (limit) => { log.legs++; return leg(limit); };
const ctx = {
  stage, scene, world: studio, player, camera, nav,
  shared: {},
  renderer: { domElement: { clientWidth: 800, clientHeight: 600 } },
  base: new URL('https://studio.test/'),
  accent: new THREE.Color('#7d97ec'),
  works: ['one.webp'],
  links: [['Portfolio', 'https://shadowforge.vercel.app'], ['Email', 'mailto:hello@example.com']],
  isLight: () => false,
  still: () => false,
  start: () => { log.starts++; },
  gesture: (name) => { log.gestures.push(name); },
  addTarget: (target) => targets.push(target),
  removeTarget: (object) => { targets = targets.filter((target) => target.object !== object); },
  travel: (land, x, z) => { if (!nav.travel(land, x, z)) return false; surface = land; return true; },
  spawn: (x, z) => nav.warp(x, z),
  home: () => nav.home,
  arrive: () => { if (routeTarget) arrive(routeTarget); },
  hideCard: () => card.classList.remove('on'),
  showCard: (label, note) => { log.cards.push(`${label}: ${note}`); card.classList.add('on'); },
  clearInput: () => { log.clears++; input.x = input.z = 0; feature.pause(); },
};
/** As use() and walkTo() of room.ts: under an open panel of the feature nothing of the world is used and no walk begins. */
function use(target) {
  if (feature.modal()) return;
  ctx.showCard(target.label, target.use() || '');
}
function arrive(target) {
  routeTarget = null;
  log.arrives++;
  use(target);
}
const find = (label) => targets.find((target) => target.label === label);
function walkTo(label) {
  if (feature.modal()) return;
  const target = find(label), box = new THREE.Box3().setFromObject(target.object);
  ctx.hideCard();
  assert.ok(nav.routeToTarget({ x0: box.min.x, z0: box.min.z, x1: box.max.x, z1: box.max.z }, target.at), `There is a way to ${label}`);
  routeTarget = target;
  if (!nav.routing) arrive(target);
}
/** One drawn frame. The answer is the one of the step: null on the island, else whether the character walks. */
function frame(dt = TICK) {
  const fought = feature.step(dt, input.x * PACE, input.z * PACE, PACE, facing);
  if (fought === null) {
    if (input.x || input.z) { nav.cancel(); nav.move(input.x * PACE * dt, input.z * PACE * dt); }
    else if (nav.routing) {
      const next = nav.leg(PACE * dt);
      if (next) nav.move(next[0] * next[2], next[1] * next[2]);
      if (!nav.routing && routeTarget) arrive(routeTarget);
    }
  }
  player.position.set(nav.x, 0, nav.z);
  camera.position.set(nav.x, 8, nav.z + 8);
  camera.lookAt(nav.x, 0, nav.z);
  camera.updateMatrixWorld();
  log.more = feature.frame({ now: clock += dt * 1000, dt, animate: true });
  return fought;
}
const frames = (count, dt) => { for (let i = 0; i < count; i++) frame(dt); };
/** Frames of one tick each until done() or the limit. The number of frames it took. */
function until(done, limit, why) {
  for (let i = 0; i < limit; i++) { if (done()) return i; frame(); }
  assert.ok(done(), why);
  return limit;
}
const at = () => [nav.x, nav.z];
const off = (a, b = at()) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const byClass = (name) => stage.all().find((node) => node.className === name);
const save = () => decode(disk.text).save;
const scenePoint = (p) => [p.x, -p.z];
const arrival = LANDMARKS[0];

// A visit that resumes at the arrival bench, two XP short of level 2, with an errand under way
const errand = { 'first-print': { status: 'accepted', seen: [] } };
disk.text = JSON.stringify({ v: 1, worldGen: 1, seed: 808, bench: 'arrival', xp: 38, quests: errand, records: [], peaceful: false });
feature = rpgFeature(ctx);
const hud = byClass('room-rpg-fight'), hp = () => byClass('room-rpg-hp').children[0].textContent, incoming = byClass('room-rpg-incoming'), said = byClass('room-rpg-say');
const actions = byClass('room-rpg-actions'), [attackButton, dodgeButton, guardButton] = actions.children, hits = byClass('room-rpg-hits');
const journal = byClass('room-journal'), journalButton = stage.all().find((node) => 'journal' in node.dataset);
assert.deepEqual(helpKeys.children.map((row) => row.text), ['Combo J in the Lantern Quarter', 'Dodge K in the Lantern Quarter', 'Makgi · Block L in the Lantern Quarter'], 'The help lists attack, dodge, and block');
assert.deepEqual([attackButton.tag, attackButton.text, dodgeButton.tag, dodgeButton.text], ['button', 'Combo', 'button', 'Dodge'], 'Attack and dodge are two native buttons');
assert.ok(said.role === 'status' && !hits.contains(said) && hits['aria-hidden'] === 'true' && hits.children.length === 8, 'Only the news is a live region: the −1 labels are a pool for the eye, outside it');
// Every write to the live region is counted: a reader hears each one.
let announced = 0;
{
  let text = said.textContent;
  Object.defineProperty(said, 'textContent', { get: () => text, set: (value) => { announced++; text = value; } });
}

// On the island: no fight, no keys, no HUD
frame();
assert.deepEqual([frame(), feature.key('KeyJ', false, false), feature.key('KeyK', false, false), hud.hidden, actions.hidden, hits.hidden], [null, false, false, true, true, true], 'On the island the room moves the character, J and K are not taken, and nothing of the fight shows');
attackButton.fire('click');
frames(5);
assert.deepEqual(log.gestures, [], 'A press on the island does nothing');

// The crossing: the HUD comes with it
feature.enter();
assert.ok(nav.away && off(scenePoint(arrival.bench)) < 1e-9, 'The visit resumes at the arrival bench');
const toward = scenePoint({ x: arrival.entrance.x - arrival.bench.x, z: arrival.entrance.z - arrival.bench.z }), span = Math.hypot(...toward);
let from = at();
[input.x, input.z] = [toward[0] / span, toward[1] / span];
assert.deepEqual([frame(1), off(from)], [false, 0], 'The first frame of the play runs no tick: there is nothing to catch up');
assert.deepEqual([hud.hidden, actions.hidden, hp(), incoming.hidden, said.textContent, byClass('room-rpg-hp').children[1].style['--hp']], [false, false, 'HP 6/6', true, '', '1'], 'On the mainland the HP shows as text and as a bar, and the buttons are there');
assert.ok(scene.getObjectByName('rpg_combat'), 'The view of the fight is in the scene');

// The fixed tick is the one writer of the position: 1/30 s, no tick for less, at most three for a long frame
assert.equal(frame(TICK / 2), false, 'Half a tick of time is no tick');
assert.equal(off(from), 0);
assert.equal(frame(TICK / 2), true, 'and the second half makes one');
assert.ok(Math.abs(off(from) - PACE * TICK) < 1e-9, 'One tick walks 1/30 s of the pace');
frames(9);
assert.ok(Math.abs(off(from) - 10 * PACE * TICK) < 1e-9 && Math.abs(facing.x - input.x) < 1e-9 && Math.abs(facing.y - input.z) < 1e-9, 'Ten ticks walk a third of a second, and the character faces the way it walks');
from = at();
frame(1);
assert.ok(Math.abs(off(from) - 3 * PACE * TICK) < 1e-9, 'A frame that took a second is three ticks, not thirty');
input.x = input.z = 0;
from = at();
frames(5);
assert.deepEqual([off(from), frame()], [0, false], 'With no input the character stands');

// Suspension: nothing ticks while the visitor is elsewhere, what was held or pressed is dropped, and no time is caught up
walkTo('Gallery');
until(() => off(from) > 0.5, 200, 'The walk to the gallery begins');
const pauses = {
  'the window loses the focus': (on) => { page.focus = !on; },
  'the tab is hidden': (on) => { page.hidden = on; },
  'the focus is outside the stage': (on) => { page.active = on ? null : stage; },
  'the help is open': (on) => { help.open = on; },
  'the journal is open': (on) => { if (on) journalButton.fire('click'); else assert.equal(feature.back(), true, 'Esc closes the journal'); },
  'a card is open': (on) => { if (on) ctx.showCard('Card', 'text'); else ctx.hideCard(); },
};
for (const [name, set] of Object.entries(pauses)) {
  // A card is the one pause that a new key and a press end: they close it (below). Everything else is the same for all six.
  const panel = name !== 'a card is open';
  frames(3);
  from = at();
  const before = { ...log, gestures: log.gestures.length };
  // A key is held and a press waits for its tick when the pause begins
  input.x = 1;
  attackButton.fire('click');
  set(true);
  assert.equal(frame(0.5), false, `While ${name} the character does not walk`);
  assert.deepEqual([input.x, log.clears > before.clears, card.classList.contains('on')], [0, true, !panel], `While ${name} what was held is let go of, and it closes no card`);
  frames(5, 0.5);
  if (panel) {
    input.x = 1;
    frame();
    assert.equal(input.x, 0, `While ${name} a key that comes in is let go of again`);
    // A press during the pause, and the pause ends before any frame has seen it
    attackButton.fire('click');
    feature.key('KeyK', false, false);
  }
  assert.deepEqual([off(from), nav.routing, log.legs, log.arrives], [0, true, before.legs, before.arrives], `While ${name} no tick runs, and the route waits`);
  set(false);
  frame(2);
  assert.equal(off(from), 0, `After ${name} the first frame catches nothing up`);
  // Three frames: the tick that takes a waypoint walks nowhere.
  frames(3);
  assert.ok(off(from) > 0 && off(from) <= 3 * PACE * TICK + 1e-9 && log.legs === before.legs + 3, `After ${name} the walk goes on, one tick for one frame`);
  frames(20);
  assert.ok(log.gestures.length === before.gestures && off(from) <= 23 * PACE * TICK + 1e-9, `A press before or while ${name} is dropped, not kept for later: no swing and no dodge`);
}
// A key held when a card opens does not close it; a new one does, as walking away from its target does on the island
nav.cancel();
input.x = 1;
frames(3);
ctx.showCard('Card', 'text');
from = at();
frames(4);
assert.deepEqual([card.classList.contains('on'), input.x, off(from)], [true, 0, 0], 'The card stays open over a key that was held when it opened, and the play is paused');
input.x = 1;
assert.equal(frame(), false, 'The frame of a new key runs no tick');
assert.equal(card.classList.contains('on'), false, 'A new key closes the card');
frames(2);
input.x = 0;
assert.ok(Math.abs(off(from) - 2 * PACE * TICK) < 1e-9, 'and the walk goes on from there');
walkTo('Gallery');
frames(3);
assert.ok(page.active === journalButton && stage.contains(journalButton), 'Closing the journal gives the focus back to its button');
// A press closes a card and counts: the visitor asked for the fight, not for the card
log.clears = 0;
ctx.showCard('Card', 'text');
frames(3);
assert.equal(log.clears, 1, 'The pause lets go of the input once, as it begins, also when nothing moves: two keys held against each other move nothing');
assert.equal(feature.key('KeyJ', false, false), true, 'J is taken on the mainland');
assert.equal(card.classList.contains('on'), false, 'J closes the card');
frames(3);
assert.deepEqual(log.gestures, ['press'], 'and swings: the rig makes its gesture once');
assert.equal(scene.getObjectByName('rpg_swing').visible, true, 'The pulse ring of the swing is drawn');
frames(20);
for (const [code, repeat, control, why] of [['KeyJ', true, false, 'A key that repeats is taken and does nothing'], ['KeyJ', false, true, 'With a control in focus J is left to it'], ['KeyK', false, true, 'and K too'], ['KeyZ', false, false, 'Another key is not taken']]) {
  from = at();
  nav.cancel();
  assert.equal(feature.key(code, repeat, control), repeat, why);
  frames(20);
  assert.deepEqual([log.gestures.length, off(from)], [1, 0], why);
}
// K dodges: the tick moves the character with no input, and the room hears that it walks
from = at();
assert.equal(feature.key('KeyK', false, false), true);
frame();
assert.equal(frame(), true, 'A dodge is a walk for the room');
// Past the 0.8 s before the next dodge
frames(30);
assert.ok(off(from) > 0.3 && off(from) < 0.8 + 1e-9 && log.gestures.length === 1, `K dodges up to 0.8 the way the character faces, got ${off(from)}`);
dodgeButton.fire('click');
from = at();
frames(30);
assert.ok(off(from) > 0.3, 'The Dodge button does the same');

// A route ends in the tick that takes its last waypoint, and the room uses its target in that tick, once
log.arrives = log.legs = 0;
log.cards.length = 0;
disk.writes = 0;
walkTo('Arrival bench');
let walked = until(() => !nav.routing, 2000, 'The walk back to the bench ends');
assert.deepEqual([log.arrives, log.legs, log.cards, disk.writes], [1, walked, ['Arrival bench: Rested · HP 6/6 · Progress saved'], 1], 'The bench is used in the tick that ends the route, the leg is asked for once per tick, and the first rest of the visit is written');
assert.ok(off(scenePoint(arrival.bench)) < 0.05, 'The route ends on the spot of the bench');
frames(30);
assert.deepEqual([log.arrives, log.legs, disk.writes], [1, walked, 1], 'Nothing arrives twice');
log.legs = 0;
walkTo('Arrival bench');
assert.deepEqual([log.arrives, disk.writes, log.cards.length], [2, 1, 2], 'A second rest at the same bench with full HP is no new write');
// Three ticks in one frame ask for three legs
walkTo('Gallery');
frame();
assert.equal(log.legs, 0, 'The frame after the card of the bench catches nothing up');
frame(3 * TICK);
assert.equal(log.legs, 3, 'Each tick of a long frame asks for its own leg');
input.x = 1;
frame();
input.x = 0;
assert.deepEqual([nav.routing, log.legs], [false, 3], 'Walking by hand ends the route');

// A blocked route: every tick commits a sweep that goes nowhere, and the route ends without an arrival
const post = scenePoint({ x: (arrival.footprint.x0 + arrival.footprint.x1) / 2, z: (arrival.footprint.z0 + arrival.footprint.z1) / 2 });
const path = surface.path;
surface.path = () => ({ route: [post] });
assert.equal(nav.routeToPoint(...post), true);
surface.path = path;
routeTarget = find('Gallery');
log.arrives = 0;
walked = until(() => !nav.routing, 600, 'A route into the sign post ends');
assert.ok(walked > 12 && log.arrives === 0 && off(post) > 0.3, `A route that stays blocked ends by itself, short of its end and with no arrival, after ${walked} ticks`);
routeTarget = null;

// The clearing nearest to the arrival has one bug of two HP
const land = new World(808, RADIUS);
land.update(...chunkOf(-5, 13));
const [bug, ...others] = [...land.chunks.values()].flatMap((chunk) => chunkSpawns(land, chunk)).filter((spawn) => spawn.hp === 2);
assert.ok(bug && !others.length && Math.hypot(bug.x - arrival.entrance.x, bug.z - arrival.entrance.z) < 20, 'The starter bug is where the check expects it');
const bugs = () => scene.getObjectByName('rpg_bug').count;
/** Walks to a spot next to the home of the bug. */
function approach() {
  const spots = Array.from({ length: 16 }, (_, i) => [bug.x + Math.cos(i * Math.PI / 8) * 0.7, -bug.z + Math.sin(i * Math.PI / 8) * 0.7])
    .filter(([x, z]) => !land.blocked(x, -z, RADIUS)).sort((a, b) => off(a) - off(b));
  ctx.hideCard();
  routeTarget = null;
  assert.ok(spots.some((spot) => nav.routeToPoint(...spot)), 'There is a way to the clearing');
}
/** Stands still until the bug has knocked the character out. What the HUD showed on the way. */
function knockOut() {
  const seen = { hp: [hp()], news: [], incoming: false, ring: false, label: false, writes: disk.writes };
  until(() => {
    if (hp() !== seen.hp.at(-1)) seen.hp.push(hp());
    if (said.textContent && said.textContent !== seen.news.at(-1)) seen.news.push(said.textContent);
    seen.incoming ||= !incoming.hidden;
    seen.ring ||= scene.getObjectByName('rpg_incoming').visible;
    seen.label ||= !hits.hidden && hits.children.some((node) => !node.hidden && /px .+px/.test(node.style.translate));
    return !nav.routing && (!nav.away || log.cards.length > 0 || /Knocked out/.test(said.textContent));
  }, 6000, 'The bug knocks out a character that stands still');
  seen.writes = disk.writes - seen.writes;
  return seen;
}

// A knock-out: back at the bench that was saved last, with full HP, and nothing is lost or written
log.cards.length = announced = 0;
approach();
let fight = knockOut();
assert.deepEqual(fight.hp, ['HP 6/6', 'HP 5/6', 'HP 4/6', 'HP 3/6', 'HP 2/6', 'HP 1/6', 'HP 6/6'], 'Each strike takes one HP, and the knock-out gives all of it back');
assert.deepEqual(fight.news, ['Low HP · 2 of 6 left', 'Knocked out · back at the Arrival bench · HP 6/6'], 'The live region speaks of low HP and of the knock-out, never of a single hit');
assert.deepEqual([said.hidden, announced], [false, 2], 'Each was written once, to a region that was in the page before its first message');
assert.ok(fight.incoming && fight.ring && fight.label, 'A strike is announced by the Incoming cue and its ring, and a hit shows its −1 over the canvas');
assert.ok(nav.away && off(scenePoint(arrival.bench)) < 1e-9 && !nav.routing, 'The character is back at the arrival bench');
assert.deepEqual([fight.writes, save().xp, save().quests, save().bench], [0, 38, errand, 'arrival'], 'A knock-out is no rest: nothing is written, and XP and errands are as they were');
frames(60);
assert.deepEqual([hp(), incoming.hidden, bugs()], ['HP 6/6', true, 0], 'At the bench nothing is after the character');

// Peaceful, set in the journal: the bug stays at home and never strikes
journalButton.fire('click');
assert.ok(!journal.hidden && journal.contains(page.active) && page.active.text === 'Close', 'The journal opens with the focus on its Close button');
// Behind the open journal nothing of the world is used: the bench the character stands at gives no rest, by E, by its prompt or by a click
{
  const before = [disk.writes, log.cards.length, log.arrives, nav.routing];
  assert.equal(feature.modal(), true, 'The open journal lies over the play');
  use(find('Arrival bench'));
  walkTo('Arrival bench');
  walkTo('Signpost · Studio Garden');
  frames(5);
  assert.deepEqual([disk.writes, log.cards.length, log.arrives, nav.routing, nav.away, card.classList.contains('on')], [...before, true, false], 'No rest and no crossing behind the journal');
}
const box = journal.all().find((node) => node instanceof Input);
assert.deepEqual([box.type, box.checked, box.parent.text], ['checkbox', false, 'Peaceful mode · the bugs leave you alone'], 'The journal has the peaceful setting, off in this save');
box.checked = true;
disk.writes = 0;
box.fire('change');
box.fire('change');
assert.deepEqual([save().peaceful, disk.writes], [true, 1], 'Setting it is one write');
page.active.fire('click');
assert.deepEqual([journal.hidden, feature.modal()], [true, false], 'Close closes the journal, and the world answers again');
approach();
until(() => !nav.routing, 3000, 'The walk to the clearing ends');
assert.ok(bugs() === 1 && off(scenePoint(bug)) < 0.75, 'The character stands next to the bug');
let watched = 0;
until(() => { assert.ok(incoming.hidden && !scene.getObjectByName('rpg_incoming').visible && hp() === 'HP 6/6', 'In peaceful mode no strike is announced or lands'); return ++watched > 400; }, 401);
assert.equal(said.textContent, 'Knocked out · back at the Arrival bench · HP 6/6', 'and the live region has no news');

// Two swings clear the bug: its XP reaches the save once, with the level it brings
const aim = [bug.x - nav.x, -bug.z - nav.z], reach = Math.hypot(...aim);
[input.x, input.z] = [aim[0] / reach, aim[1] / reach];
frames(2);
input.x = input.z = 0;
log.gestures.length = 0;
disk.writes = announced = 0;
feature.key('KeyJ', false, false);
frames(8);
assert.deepEqual([log.gestures, save().xp, disk.writes, said.textContent.includes('Knocked')], [['press'], 38, 0, true], 'The first swing hits and clears nothing yet');
frames(8);
attackButton.fire('click');
frames(4);
assert.deepEqual([log.gestures, save().xp, disk.writes, said.textContent, announced], [['press', 'press'], 40, 1, 'Clearing cleared · Level 2 · max HP 7', 1], 'The second swing clears the clearing: 2 XP in one write, and the new level is said, in one announcement');
assert.deepEqual([save().quests, save().bench, save().peaceful], [errand, 'arrival', true], 'The rest of the save is as it was');
for (let i = 0; i < 4; i++) { feature.key('KeyJ', false, false); frames(15); }
assert.deepEqual([save().xp, disk.writes, said.textContent, announced, hp(), bugs()], [40, 1, 'Clearing cleared · Level 2 · max HP 7', 1, 'HP 6/7', 0], 'Nothing pays twice, and the live region is written once: the level is announced one time; it raises the most HP, not the HP of now; the bug is gone');

// A crossing within a visit keeps the HP. A new visit begins with all of it at the saved bench, and that is no rest: nothing is written and the clearing stays cleared
walkTo('Signpost · Studio Garden');
until(() => !nav.away, 3000, 'The walk to the sign crosses back');
assert.match(find('Signpost · Lantern Quarter').use(), /^You reached the Lantern Quarter/);
frame();
assert.deepEqual([nav.away, hp()], [true, 'HP 6/7'], 'Crossing back and over again keeps the HP');
feature.exit();
assert.equal(nav.away, false, 'Leaving play mode puts the character back in the room');
feature.enter();
// The visit before ended in a pause. A key held through the crossing is still a held one: it closes no card on the far side
input.x = 1;
frame();
assert.deepEqual([card.classList.contains('on'), input.x], [true, 0], 'A key held through the crossing is let go of and closes no card');
assert.deepEqual([nav.away, off(scenePoint(arrival.bench)) < 1e-9, hp(), byClass('room-rpg-hp').children[1].style['--hp'], disk.writes], [true, true, 'HP 7/7', '1', 1], 'The next visit resumes at the saved bench with full HP, and nothing is written');
approach();
until(() => !nav.routing, 3000, 'The walk to the clearing ends');
frames(30);
assert.deepEqual([off(scenePoint(bug)) < 0.75, bugs(), disk.writes], [true, 0, 1], 'A new visit is no rest: the cleared clearing stays cleared');

// A rest at a bench: full HP, the news is cleared, and the clearing fills again
walkTo('Arrival bench');
until(() => !nav.routing, 3000, 'The walk to the bench ends');
assert.deepEqual([log.cards.at(-1), said.textContent, disk.writes], ['Arrival bench: Rested · HP 7/7 · Progress saved', '', 2], 'The rest fills the HP of the new level and is written');
frame();
input.x = 1;
frames(2);
input.x = 0;
assert.deepEqual([hp(), card.classList.contains('on')], ['HP 7/7', false], 'Walking closes the card of the bench, and the play goes on');
approach();
until(() => !nav.routing, 3000, 'The walk to the clearing ends');
assert.equal(bugs(), 1, 'After the rest the bug is back in its clearing');

// A long walk: each tick reports its step to the mainland, so the land is loaded ahead of the character
walkTo('Lighthouse bench');
until(() => !nav.routing, 8000, 'The walk to the lighthouse ends');
assert.deepEqual([log.cards.at(-1), save().bench], ['Lighthouse bench: Rested · HP 7/7 · Progress saved', 'lighthouse'], 'Two chunks on, the bench is reached and used');
// A paused mainland stands still: the lit beacon sweeps, and asks for the next frame, only while the play runs. The mascots are on the same switch
assert.match(find('Lighthouse beacon').use(), /^The beacon is lit/);
frames(3);
assert.deepEqual([card.classList.contains('on'), log.more], [true, false], 'Under the card of the bench nothing of the mainland asks for a frame');
ctx.hideCard();
frames(3);
assert.equal(log.more, true, 'With the play open the beacon sweeps');
page.focus = false;
frames(3);
assert.equal(log.more, false, 'and it stops when the window loses the focus');
page.focus = true;

// Crossing back in the middle of a dodge: the tick that uses the sign is the last of its frame, and nothing of the mainland is written to the island
const DODGE_STEP = 0.8 / Math.round(0.23 / TICK);
const there = new World(808, RADIUS);
there.update(...chunkOf(nav.x, -nav.z));
const way = Array.from({ length: 8 }, (_, i) => [Math.cos(i * Math.PI / 4), Math.sin(i * Math.PI / 4)])
  .find(([dx, dz]) => [1, 2, 3, 4, 5, 6, 7].every((k) => !there.blocked(nav.x + dx * DODGE_STEP * k, -nav.z - dz * DODGE_STEP * k, RADIUS)));
assert.ok(way, 'There is room for a dodge by the bench');
ctx.hideCard();
frames(3);
const waypoint = [nav.x + way[0] * 2 * DODGE_STEP, nav.z + way[1] * 2 * DODGE_STEP];
surface.path = () => ({ route: [waypoint] });
assert.equal(nav.routeToPoint(...waypoint), true);
surface.path = path;
routeTarget = find('Signpost · Studio Garden');
feature.key('KeyK', false, false);
frame();
assert.ok(nav.away && nav.routing && Math.abs(off(waypoint) - DODGE_STEP) < 1e-9, 'The dodge begins along the route');
// Three ticks: onto the waypoint, the arrival that crosses back, and one that must not run with the dodge still under way
frame(3 * TICK);
assert.deepEqual([nav.away, off(SIGN_SPOT), log.cards.at(-1)], [false, 0, 'Signpost · Studio Garden: Back in the Studio garden.'], 'The sign is used in the tick that ends the route, and the character stands by the island sign');

// On the island the fight is gone, and an open journal pauses the island walk too
frame();
assert.deepEqual([hud.hidden, actions.hidden, hits.hidden, scene.getObjectByName('rpg_combat'), feature.key('KeyJ', false, false), frame()], [true, true, true, undefined, false, null], 'On the island the fight is out of sight and takes no key');
assert.equal(nav.routeToPoint(...nav.home), true, 'A walk on the island');
frames(10);
from = at();
frames(10);
assert.ok(off(from) > 0.1 && nav.routing, `The island walk is the one of the room, got ${off(from)}`);
input.x = 1;
journalButton.fire('click');
from = at();
assert.deepEqual([frame(), input.x], [false, 0], 'Opening the journal in the middle of a walk lets go of the input and stops the character');
frames(30);
input.x = 1;
frame();
assert.deepEqual([off(from), nav.routing, input.x], [0, true, 0], 'While the journal is open nothing moves, and the route waits');
assert.equal(feature.back(), true);
assert.equal(frame(), null, 'With the journal closed the room moves the character again');
frames(9);
assert.ok(off(from) > 0.1, 'and the walk goes on');
nav.cancel();

// A wardrobe change updates the existing controls, not their listeners or
// focus. The ongoing cast keeps the previous spell and its cooldown.
ctx.shared.startMainland = true;
page.active = stage;
feature.enter();
frames(2);
for (const [weapon, spell, uniform] of [['staff','Halo',1], ['nunchaku','Ripple',2]]) {
  ctx.shared.weapon = weapon;
  frame();
  assert.equal(actions.dataset.kit, weapon);
  assert.equal(guardButton.hidden, true);
  assert.equal(feature.key('KeyL', false, false), false);
  assert.equal(attackButton.text, KITS[weapon].pulse);
  assert.equal(actions.children.find(button => button.dataset.key === "3").text, spell);
  actions.children.find(button => button.dataset.key === "3").fire('click');
  until(() => !!ctx.shared.action, 3, 'resume then cast from the equipped hotbar');
  assert.equal(ctx.shared.action.weapon, weapon);
  assert.equal(scene.getObjectByName('rpg_swing').material.uniforms.kit.value, uniform);
  assert.equal(byClass('rpg-chain').text, KITS[weapon].moves.spiral.title);
  ctx.shared.weapon = 'unarmed';
  frame();
  assert.equal(ctx.shared.action.weapon, weapon, 'the current spell is not replaced');
  assert.equal(actions.children.find(button => button.dataset.key === "3")['aria-disabled'], 'true');
  assert.match(actions.children.find(button => button.dataset.key === "3")['aria-label'], /Dollyeo Chagi/);
  frames(222);
  assert.equal(actions.children.find(button => button.dataset.key === "3").text, 'Spiral');
}
feature.exit();

const beforePractice = disk.text;
page.active = stage;
ctx.shared.startMainland = true;
feature.enter();
frames(2);
assert.ok(nav.away && scene.getObjectByName('training_guardian'));
assert.equal(guardButton.hidden, false);
assert.equal(feature.key('KeyL', false, false), true);
frames(2);
assert.equal(ctx.shared.action.move, 'guard');
assert.equal(guardButton['aria-disabled'], 'true');
frames(37);
guardButton.fire('click');
frames(2);
assert.equal(ctx.shared.action.move, 'guard');
frames(37);
assert.equal(feature.key('KeyJ', false, false), true);
ctx.shared.chaining = true;
frames(26);
assert.equal(ctx.shared.action.chain, 3);
feature.pause();
assert.equal(ctx.shared.chaining, false);
frames(15);
assert.equal(ctx.shared.action, undefined);
assert.equal(feature.key('KeyR', false, true), false);
assert.equal(feature.key('KeyR', false, false), true);
feature.pause();
frames(2);
assert.equal(ctx.shared.action, undefined);
for (const [code, move, duration] of [['Digit1','gale',17], ['Digit2','bloom',26], ['Digit3','spiral',29], ['KeyR','nova',72]]) {
  assert.equal(feature.key(code, false, false), true);
  frame();
  assert.equal(ctx.shared.action.move, move);
  assert.equal(stage.dataset.cast, move);
  assert.ok(scene.getObjectByName('rpg_swing').visible);
  assert.equal(feature.key(code, true, false), true);
  until(() => scene.getObjectByName('training_guardian').material.emissive.r > 0,
    ctx.shared.action.impact + 2, move + ' reaches the dummy');
  if (move === 'nova') {
    const mesh = scene.getObjectByName('rpg_swing'), full = mesh.geometry.drawRange.count;
    ctx.shared.lean = true;
    frame();
    const { start, count } = mesh.geometry.drawRange;
    assert.ok(start >= full && count === full/4 && start + count <= mesh.geometry.index.count);
    ctx.shared.lean = false;
    break;
  }
  frames(duration);
  assert.equal(ctx.shared.action, undefined);
}
assert.equal(disk.text, beforePractice);
frames(35);
assert.equal(feature.key('KeyK', false, false), true);
frames(8);
assert.ok(Math.hypot(nav.x - DUMMY.x, nav.z + DUMMY.z) >= .34, 'Dodge stops outside the training dummy');
feature.exit();
assert.equal(ctx.shared.action, undefined);
assert.equal(stage.dataset.cast, '');
assert.equal(scene.getObjectByName('training_guardian'), undefined);

// Disposal takes everything of the fight out of the stage and the scene
feature.dispose();
assert.ok([hud, actions, hits, journal, journalButton].every((node) => !node.parent) && helpKeys.children.length === 0 && !page.listeners.focus.length, 'Disposal removes the HUD, the buttons, the labels, the journal and the help rows');

// The deck learns of the records through ctx.shared: those of the save when the feature loads, and the new one at once when it is claimed
disk.text = JSON.stringify({ v: 1, worldGen: 1, seed: 808, bench: 'gallery', xp: 0, quests: { 'first-print': { status: 'complete', seen: ['gallery:break'] } }, records: ['patch-notes', 'nope'], peaceful: false });
targets = [];
page.active = stage;
feature = rpgFeature(ctx);
assert.deepEqual(ctx.shared.records, [{ id: 'patch-notes', song: 'soft-reset', title: 'Soft Reset', seconds: 97.3 }], 'The known records of the save are named with their songs before play begins');
feature.enter();
assert.match(find('Encore · Gallery').use(), /record/i);
assert.deepEqual([ctx.shared.records.map(({ id, title }) => `${id}: ${title}`), save().records], [['paper-side: Paper Lantern', 'patch-notes: Soft Reset'], ['patch-notes', 'paper-side']], 'A claim names its record to the deck in the same step as it is saved');
feature.exit();
feature.dispose();

// A knock-out while the garden bench is the saved one ends on the island, and a card says so
disk.text = JSON.stringify({ v: 1, worldGen: 1, seed: 808, bench: 'garden', xp: 0, quests: {}, records: [], peaceful: false });
disk.writes = 0;
targets = [];
page.active = stage;
feature = rpgFeature(ctx);
feature.enter();
assert.ok(!nav.away && off(BENCH_REST) < 1e-9, 'The visit resumes at the garden bench');
assert.match(find('Signpost · Lantern Quarter').use(), /^You reached the Lantern Quarter/);
frame();
log.cards.length = 0;
approach();
fight = knockOut();
assert.deepEqual([nav.away, off(BENCH_REST) < 1e-9, log.cards, byClass('room-rpg-fight').hidden, disk.writes], [false, true, ['Encounter: Knocked out · back at the Garden bench · HP 6/6'], true, 0], 'The character is back at the garden bench, a card says so, and nothing is written');
assert.equal(frame(), null, 'The island walk is the one of the room again');
feature.dispose();

// The wiring in room.ts, the bundle and the styles
const dir = new URL('../src/components/', import.meta.url);
const read = (file) => readFileSync(new URL(file, dir), 'utf8');
const room = read('room.ts'), keys = room.slice(room.indexOf('const onPlayKey ='), room.indexOf('const onStageClick ='));
const order = ["closest?.('.room-screen,.room-tv')", "control?.matches('select, input, summary')", 'piano.key(event)', "if (event.type === 'keyup') {", "event.code === 'KeyE'", 'handled = rpg.key(event.code, event.repeat, !!control);', 'setPulseKey(shared, true);'].map((text) => keys.indexOf(text));
assert.ok(order.every((index, i) => index > (order[i - 1] ?? 0)), 'J and K are asked for last in onPlayKey: after the computer and the TV, the fields, the piano, the key-up and every key of the room');
assert.ok(keys.indexOf('setPulseKey(shared, false);') > 0 && keys.indexOf('setPulseKey(shared, false);') < order[0], 'A J release over a focused control still ends the combo');
const loop = room.indexOf('rpg.step(dt, ');
assert.ok(loop > 0 && loop < room.indexOf('updateExplore(dt / steps, animate, fought)') && room.split('rpg.step(').length === 2, 'The fixed tick runs once per drawn frame, before the room reads the position');
const body = (name) => room.slice(room.indexOf(name), room.indexOf('\n  }\n', room.indexOf(name)));
assert.ok(body('function clearInput()').includes('rpg.pause()') && body('function enterExplore()').includes("window.addEventListener('blur', clearInput)"), 'A blur lets go of the input and pauses the fight');
assert.ok(body('function updateExplore(').includes('nav.routing && fought === null'), 'On the mainland the room asks for no leg of its own');
const files = readdirSync(dir, { recursive: true }).filter((file) => /\.(ts|svelte)$/.test(file)).map((file) => file.replaceAll('\\', '/'));
const imports = (file) => [...read(file).matchAll(/(?:from|import)\s*\(?\s*'([^']+)'/g)].map((match) => match[1]);
for (const file of files.filter((name) => name !== 'feature-rpg.ts' && !name.startsWith('rpg/'))) {
  assert.deepEqual(imports(file).filter((path) => /fight|combat|encounters|feature-rpg/.test(path)), file === 'room.ts' ? ['./feature-rpg'] : [], `${file} imports nothing of the fight`);
}
assert.ok(room.split("import('./feature-rpg')").length === 2 && imports('feature-rpg.ts').includes('./rpg/fight.ts') && imports('rpg/fight.ts').includes('./encounters.ts'), 'The fight loads with the lazy RPG chunk and nowhere else');
const feature$ = read('feature-rpg.ts');
// The journal gates the world in the room itself: every use of a target goes through use(), and every walk through walkTo()
const gate = body('function use(').indexOf('if (rpg.modal()) return;');
assert.ok(gate > 0 && gate < body('function use(').indexOf('target.use'), 'use() of room.ts uses nothing under an open panel of the RPG');
assert.ok(body('function walkTo(').includes('if (!nav.ready || rpg.modal()) return;'), 'and walkTo() starts no walk under it: a click on the ground or on a target, and a Go-to');
assert.ok(keys.includes('else if (near) use(near);') && room.includes('else if (button === prompt && near) use(near);') && body('function arrive(').includes('use(target);'), 'E, Enter, the prompt and the end of a route all go through use()');
assert.ok(keys.indexOf("event.key === 'Escape') back()") < keys.indexOf("event.code === 'KeyE'") && body('function back()').startsWith('function back() {\n    if (rpg.back()) return;'), 'Esc closes the journal first, whatever has the focus');
assert.ok(feature$.includes('modal: () => !journal.hidden,'), 'The open journal is that panel');
{
  const lazy = lazyFeature();
  assert.equal(lazy.modal(), false, 'Before the RPG has loaded nothing lies over the play');
  lazy.enter(async () => () => ({ enter() {}, dispose() {}, modal: () => true }));
  await new Promise((resolve) => setTimeout(resolve));
  assert.equal(lazy.modal(), true, 'The lazy feature passes the question on');
}
assert.ok(keys.includes('if (move) { if (!event.repeat) held.add(move); start(); }'), 'A key that repeats holds nothing: what a pause let go of stays let go of until it is pressed again');
assert.ok(feature$.includes('fight.refill();\n      const { bench } = store.progress.save;') && feature$.includes('(mainland.active && !fight.suspended && errands.frame(info))'), 'A visit begins with full HP before it resumes, and the errands run only while the play does');
assert.ok(feature$.includes('document.hasFocus() && !document.hidden && ctx.stage.contains(document.activeElement) && journal.hidden && !help?.open && !card?.classList.contains(\'on\')'), 'The play is open only with the focus in the stage, the tab in sight, and no journal, help or card');
const css = readFileSync(new URL('../src/styles/global.css', import.meta.url), 'utf8');
assert.ok(!/\.room-rpg-say[^{,]*[{,][^}]*(display:none|visibility:hidden)/.test(css) && !/said\.hidden/.test(feature$), 'The live region is never taken out of the page: empty, it is still in the accessibility tree');
assert.ok(/\.room-rpg-fight\{[^}]*gap:4px/.test(css) && css.includes('.room-rpg-fight .room-rpg-say:empty{margin-top:-4px;}'), 'Empty, it gives back the gap of its row and nothing else');
assert.ok(/\.room-rpg-actions button\{min-width:var\(--hud-hit\);min-height:var\(--hud-hit\)/.test(css) && /--hud-hit:44px/.test(css.replaceAll(' ', '')), 'The two buttons are 44 px targets');
// A narrow stage, 390 px wide: the two buttons stand in a row in the bottom band, and while they show the prompt and the card stand above that row. The HP stays on one line.
{
  const narrow = css.slice(css.indexOf('@media (max-width:700px){\n  .room-rpg-actions{'));
  const rules = narrow.slice(0, narrow.indexOf('\n}\n')), touch = css.indexOf('@media (hover:none),(pointer:coarse){.room-rpg-actions{');
  assert.ok(touch > 0 && css.indexOf(rules) > touch, 'The rules for a narrow stage come after the column of the buttons on touch, so they win over it');
  const [, inset, width] = css.match(/\.room-stick\{[^}]*left:(max\(20px,env\(safe-area-inset-left\)\));bottom:var\(--hud-bottom\);width:(\d+)px/);
  // 320 px wide: the stick ends 136 px from the left and the row begins 8 px after it, so the two never share a pixel. The 160 px left for the row hold two columns of 44 px and more.
  assert.ok(rules.includes(`.room-rpg-actions{left:calc(${inset} + ${+width + 8}px);bottom:var(--hud-bottom);display:grid;grid-auto-flow:column;grid-auto-columns:minmax(min-content,max-content);justify-content:end;}`) && !/\.room-rpg-actions button\{[^}]*(min-(width|height)|font-size)/.test(rules), 'Narrow, the buttons are a row at the bottom that begins 8 px right of the stick and ends at the right inset, as high as ever and no less than 44 px wide: 44 px, and 52 px on touch');
  assert.ok(rules.includes('.room-rpg-actions button{padding:0 12px;white-space:normal;}') && !/\.room-rpg-actions[^{]*\{[^}]*(nowrap|overflow:hidden|text-overflow)/.test(css) && 320 - 20 - +width - 8 - 16 >= 2 * 44 + 8, 'Where the row is too narrow for both labels on a line each, a label wraps: a column gives way down to its longest word, never below the 44 px of its button, and nothing is cut off');
  const above = '.room-stage:has(.room-rpg-actions:not([hidden])) ';
  assert.ok(rules.includes(above + '.room-prompt{bottom:calc(var(--hud-bottom) + 60px);}') && rules.includes(above + '.room-card{bottom:calc(var(--hud-bottom) + 132px);}'), 'While the buttons show, the prompt stands 8 px above a 52 px button and the card above the prompt: nothing lies over the buttons');
  assert.ok(/\.room-stick\{[^}]*left:max\(20px,env\(safe-area-inset-left\)\);bottom:var\(--hud-bottom\);width:116px/.test(css) && /\.room-rpg-actions\{[^}]*right:max\(16px,env\(safe-area-inset-right\)\)/.test(css), 'The stick keeps the left 136 px of that band and the buttons stand at its right end');
  assert.ok(/\.room-rpg-hp\{[^}]*white-space:nowrap;\}/.test(css) && /\.room-rpg-hp i\{flex:0 1 96px;min-width:24px;/.test(css) && !/\.room-rpg-hp i\{[^}]*[^-]width:96px/.test(css), 'The HP and its number stay on one line, and in a narrow row the bar gives way');
}
assert.ok(/forced-colors:active\)\{\n  \.room-rpg-fight,[^}]+\{background:Canvas;color:CanvasText/.test(css) && css.includes('.room-rpg-actions button{background:ButtonFace;color:ButtonText'), 'The fight HUD has a forced-colours fallback');
assert.ok(/prefers-reduced-transparency:reduce\)\{\n  :is\(\.room,\.room-stage\)\{--hud-fill:var\(--hud-solid\)/.test(css) && !/\.room-rpg-[^{]*\{[^}]*(rgba|blur\()/.test(css), 'Its glass comes from the HUD tokens alone, so it turns solid with them');
assert.ok(readFileSync(new URL('../package.json', import.meta.url), 'utf8').includes('check-rpg-encounters.mjs && node scripts/check-rpg-fight.mjs'), 'This check runs with npm test, after the encounters');

// The fight alone, on a clearing made for it: chunk 5,5 of a real World with its own bug slots and solids. The frame is the one of room.ts: the step, then the drawing.
function arena(slots, solids, start) {
  const world = new World(808, RADIUS);
  world.update(5, 5);
  Object.assign(world.chunks.get('5,5'), { solids, water: [], enemySlots: slots });
  assert.equal(chunkSpawns(world, world.chunks.get('5,5')).length, slots.length, 'Every slot of the arena holds a bug');
  const box = { save: { v: 1, worldGen: 1, seed: 808, bench: 'arrival', xp: 0, quests: {}, records: [], peaceful: false, ...start } };
  const seen = { said: [], paid: [], gestures: [] }, spot = { x: 0, z: 0, routing: false, cancel() {}, leg: () => null, commit(x, z) { spot.x = x; spot.z = z; return true; } };
  const fight = createFight(
    { scene: new THREE.Scene(), accent: new THREE.Color('#7d97ec'), nav: spot, isLight: () => false, still: () => false, start() {}, gesture: (name) => seen.gestures.push(name), arrive() {}, hideCard() {}, clearInput() {} },
    { world, active: true, warp: () => true, leave() {}, follow() {} },
    { save: () => box.save, xp(amount) { seen.paid.push(amount); box.save = { ...box.save, xp: box.save.xp + amount }; }, open: () => true, say: (text) => seen.said.push(text), garden: BENCH_REST },
  );
  // The facing as the room holds it, in the scene: east to begin with.
  const facing = { x: 1, y: 0 };
  return {
    fight, seen, facing, box,
    /** Frames of one tick each, walking the World direction (wx, wz). */
    run(count = 1, wx = 0, wz = 0) { for (let i = 0; i < count; i++) { fight.step(TICK, wx * PACE, -wz * PACE, PACE, facing); fight.frame(); } },
    /** Puts the player on a World point as a crossing does, at rest and facing east, with the HP it had and every bug fresh. */
    put(x, z) { spot.x = x; spot.z = -z; fight.zone(true); facing.x = 1; facing.y = 0; this.run(); },
    bug: (slot) => fight.state.enemies.find(({ id }) => id.endsWith(':' + slot)),
    get player() { return fight.state.player; },
  };
}
const EAST = Math.PI / 2, turn = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

// Soft aim, through the presses and the tick of the fight. From (88, 88): a bug half a step north behind a wall, one a step south and one a step east, both in the open.
{
  const a = arena([{ x: 88, z: 87.5 }, { x: 88, z: 89 }, { x: 89, z: 88 }], [{ x0: 87, z0: 87.74, x1: 89, z1: 87.76 }], { peaceful: true });
  const hps = () => [0, 1, 2].map((slot) => a.bug(slot).hp), full = (a.put(88, 88), hps());
  // J and K together: the dodge wins, no swing begins, and nothing turns the dodge toward a bug
  a.fight.press('attack');
  a.fight.press('dodge');
  a.run(7);
  assert.ok(Math.abs(a.player.x - 88.8) < 1e-9 && Math.abs(a.player.z - 88) < 1e-9 && turn(a.player.facing, EAST) < 1e-9, `J with K dodges the way the character faced, got ${a.player.x}, ${a.player.z}`);
  assert.deepEqual([a.player.swingId, a.seen.gestures, hps()], [0, [], full], 'and swings at nothing');
  // J alone, from a standstill: the swing turns to the nearest bug it can hit. The wall hides the nearer one, and of the two as near the first stays.
  a.put(88, 88);
  a.fight.press('attack');
  a.run();
  assert.ok(turn(a.player.facing, 0) < 1e-9 && Math.abs(a.facing.x) < 1e-9 && Math.abs(a.facing.y + 1) < 1e-9, `The swing turns to the bug in the open to the south, not to the one behind the wall or the one to the east, got ${a.player.facing}`);
  a.run(3);
  assert.deepEqual([a.player.swingId, a.seen.gestures, hps()], [1, ['press'], [full[0], full[1] - 1, full[2]]], 'and it lands once, on that bug alone');
  // A press that the cooldown turns down turns nothing
  a.facing.x = 1;
  a.facing.y = 0;
  a.fight.press('attack');
  a.run();
  assert.ok(a.player.attackCooldown > 0 && a.player.swingId === 1 && turn(a.player.facing, EAST) < 1e-9, 'A J during the cooldown begins no swing and leaves the facing alone');
  // The reach of the aim
  a.put(88, 89 + AIM_REACH + 0.1);
  a.fight.press('attack');
  a.run();
  assert.ok(a.player.swingId === 1 && turn(a.player.facing, EAST) < 1e-9, 'A bug out of aim reach leaves the facing alone');
  a.put(88, 89 + AIM_REACH - 0.1);
  a.fight.press('attack');
  a.run();
  assert.ok(a.player.swingId === 1 && turn(a.player.facing, Math.PI) < 1e-9, 'One just inside it turns the swing');
  assert.deepEqual(a.seen.gestures, ['press', 'press', 'press'], 'The first swing after each crossing triggers its own gesture');
  // A bug that dissolves is no aim. The swing after the lethal one begins in the last tick of the dissolve.
  a.put(88, 89.75);
  for (let swings = 0; a.bug(1).hp > 0; swings++) {
    assert.ok(swings < 5, 'A few swings fell the bug');
    if (swings) a.run(12);
    a.fight.press('attack');
    a.run();
  }
  while (a.player.attackCooldown > 1) a.run();
  const felled = a.player.swingId;
  assert.deepEqual([a.bug(1)?.hp, a.bug(1)?.phase], [0, 'dissolve'], 'The felled bug still dissolves when the next swing may begin');
  a.facing.x = 1;
  a.facing.y = 0;
  a.fight.press('attack');
  a.run();
  assert.ok(a.player.swingId === felled + 1 && turn(a.player.facing, EAST) < 1e-9, 'A swing next to a dissolving bug keeps its facing');
  assert.deepEqual([a.seen.paid, a.seen.said], [[2], []], 'The bug is paid for once, and a clearing with two bugs left is not cleared');
}

// A kill and a knock-out in one tick. Two bugs of one clearing: the one at 88.5 wears the player down to 1 HP, the one at 87 is cut down to 1 HP. Then the last swing lands in the tick of the strike.
{
  const k = arena([{ x: 87, z: 88 }, { x: 88.5, z: 88 }], [], { xp: 38 });
  k.put(90.75, 88);
  for (let ticks = 0; k.player.hp > 1; ticks++) {
    assert.ok(ticks < 1500, 'The bug in reach wears the player down');
    k.run();
  }
  assert.deepEqual([k.bug(0).phase, k.seen.said, k.seen.paid], ['idle', ['Low HP · 2 of 6 left'], []], 'The bug more than three steps off sleeps through it');
  // Peaceful sends the bug home. A new place keeps the HP and makes the bugs fresh.
  k.box.save = { ...k.box.save, peaceful: true };
  k.run(90);
  k.put(87.5, 88);
  assert.deepEqual([k.player.hp, k.player.maxHp, k.bug(0).phase, k.bug(1).phase], [1, 6, 'idle', 'idle'], 'Placed again, the player has the HP it had');
  for (let swings = 0; k.bug(0).hp > 1; swings++) {
    assert.ok(swings < 4, 'A few swings cut the bug down to 1 HP');
    k.fight.press('attack');
    k.run(13);
  }
  assert.ok(turn(k.player.facing, -EAST) < 1e-9 && k.bug(1).hp >= 3, 'The swings turned west, to the nearer bug, and left the other alone');
  // Half a step east, between the two: the bug at 88.5 is the nearer one now, so it strikes first while the other comes within reach
  k.run(10, 1, 0);
  k.box.save = { ...k.box.save, peaceful: false };
  for (let ticks = 0; !(k.bug(1).phase === 'telegraph' && k.bug(1).ticks === 1); ticks++) {
    assert.ok(ticks < 60, 'The nearer bug winds up its strike');
    k.run();
  }
  assert.deepEqual([k.player.hp, k.bug(0).hp, k.bug(0).phase, k.box.save.xp, k.seen.said.length], [1, 1, 'approach', 38, 1], 'One tick before the strike: 1 HP each, and 2 XP short of level 2');
  // The swing goes west with a step, away from the bug that strikes: from a standstill it would turn to that one, the nearer
  k.fight.press('attack');
  k.run(1, -1, 0);
  assert.deepEqual(k.seen.said.slice(1), ['Level 2 · max HP 7 · Knocked out · back at the Arrival bench · HP 7/7'], 'The kill and the knock-out of one tick: the clearing is not cleared while its other bug lives, and the level of the kill counts for the HP at the bench');
  assert.deepEqual([k.seen.paid, k.box.save.xp, k.player.hp, k.player.maxHp, k.player.x, k.player.z, k.fight.state.enemies.length, k.fight.suspended], [[2], 40, 7, 7, arrival.bench.x, arrival.bench.z, 0, true], 'The XP is paid once, and the player stands at the saved bench with the full HP of the new level');
}

console.log('PASS check-rpg-fight: soft aim through J and K with line of sight, kill and knock-out in one tick, journal gate, full HP for a new visit, fixed tick as the one writer, suspension on blur, hidden tab, help, journal and card, J/K and the two buttons, same-tick arrival, blocked route, knock-out to the last bench, peaceful mode, XP once with its level, rest refill, land loaded ahead of a long walk, crossing back mid-dodge, island journal pause, lazy chunk');
