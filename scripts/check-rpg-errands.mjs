import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { SIGN_SPOT } from '../src/components/feature-garden.ts';
import { rectDistance } from '../src/components/collide.ts';
import { RADIUS, REACH, createNavigation } from '../src/components/room-navigation.ts';
import { content } from '../src/components/rpg/content.ts';
import { STEPS, createErrands, journalOf } from '../src/components/rpg/errands.ts';
import { createMainland } from '../src/components/rpg/mainland.ts';
import { SAVE_KEY, decode, defaultSave, encode, openProgress } from '../src/components/rpg/progress.ts';
import { journalEntries, levelOf, maxHpOf } from '../src/components/rpg/quests.ts';
import { World, chunkOf } from '../src/components/rpg/world.ts';

// A save from before the errands: version 1 with no quests in it, or with the empty ones of the hub slice
const old = decode('{"v":1,"worldGen":1,"seed":808,"bench":"gallery","xp":40,"records":[],"peaceful":false}');
assert.deepEqual([old.status, old.resume, old.save], ['saved', true, { ...defaultSave(), bench: 'gallery', xp: 40 }], 'A version 1 save without quests loads, with its bench and XP');
assert.deepEqual(decode(encode({ ...defaultSave(), bench: 'garden' })).save, defaultSave(), 'and the save of the hub slice loads as it was written');
assert.deepEqual([levelOf(40), maxHpOf(40)], [2, 7], 'Its XP counts toward the level and the most HP');

// A stand-in for the studio: the real navigation, mainland and save; a loader the check answers by hand
const disk = { text: null, writes: 0, getItem: (key) => key === SAVE_KEY ? disk.text : null, setItem: (key, value) => { disk.writes++; if (key === SAVE_KEY) disk.text = value; } };
let store = openProgress(() => disk);
const nav = createNavigation();
assert.equal(nav.build([]), true);
const scene = new THREE.Scene(), studio = new THREE.Group(), player = new THREE.Group();
scene.add(studio);
studio.add(player);
const state = { targets: [], cards: [], starts: 0 };
const ctx = {
  scene, world: studio, player,
  works: ['one.webp'],
  links: [['Portfolio', 'https://shadowforge.vercel.app'], ['Email', 'mailto:hello@example.com']],
  isLight: () => false,
  addTarget: (target) => state.targets.push(target),
  removeTarget: (object) => { state.targets = state.targets.filter((target) => target.object !== object); },
  travel: (surface, x, z) => nav.travel(surface, x, z),
  home: () => nav.home,
  // As in room.ts: a start draws a frame.
  start: () => { state.starts++; tick(); },
};
const requests = [];
let flying = 0, peak = 0, released = 0, boned = 0;
const load = (giver) => {
  peak = Math.max(peak, ++flying);
  return new Promise((resolve, reject) => requests.push({ giver, resolve, reject })).finally(() => { flying--; });
};
// A model the size of Encore: 0.78 tall, feet on the ground, with a texture to release. Like hers it is skinned: two meshes on one skeleton, whose bone texture the renderer has made.
function fakeModel() {
  const root = new THREE.Group(), body = new THREE.Group(), bone = new THREE.Bone(), skeleton = new THREE.Skeleton([bone]);
  body.name = 'body';
  const geometry = new THREE.BoxGeometry(0.3, 0.78, 0.2).translate(0, 0.39, 0), count = geometry.attributes.position.count;
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(count * 4), 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(Float32Array.from({ length: count * 4 }, (_, i) => i % 4 ? 0 : 1), 4));
  const mesh = new THREE.SkinnedMesh(geometry, new THREE.MeshStandardMaterial({ map: new THREE.Texture() }));
  const hair = new THREE.SkinnedMesh(geometry.clone(), new THREE.MeshStandardMaterial());
  root.add(body);
  body.add(bone, mesh, hair);
  mesh.bind(skeleton);
  hair.bind(skeleton);
  skeleton.computeBoneTexture();
  for (const thing of [mesh.geometry, mesh.material, mesh.material.map, skeleton.boneTexture]) thing.addEventListener('dispose', () => { released++; });
  const dispose = skeleton.dispose.bind(skeleton);
  skeleton.dispose = () => { boned++; dispose(); };
  return root;
}
const card = (shown) => { state.cards.push(shown); return shown; };
let errands;
const mainland = createMainland(ctx, {
  seed: store.progress.save.seed, island: SIGN_SPOT, card,
  rest: (bench) => `Rested ${store.dispatch({ type: 'rest', bench }).save.bench}`,
  read: (id) => errands.objective('inspect', id),
  zone: (on) => errands.zone(on),
});
const make = () => createErrands(ctx, mainland.view, { state: () => store.progress.save, dispatch: (action) => store.dispatch(action).save, load, posterUrl: 'poster-break.webp', card });
errands = make();

const find = (label) => state.targets.find((target) => target.label === label);
const use = (label) => find(label).use();
const labels = () => state.targets.map((target) => target.label).sort();
let clock = 0;
const tick = (animate = false) => {
  player.position.set(nav.x, 0, nav.z);
  mainland.frame();
  return errands.frame({ now: clock += 33, animate });
};
function goTo(label) {
  const target = find(label), box = new THREE.Box3().setFromObject(target.object);
  assert.ok(nav.routeToTarget({ x0: box.min.x, z0: box.min.z, x1: box.max.x, z1: box.max.z }, target.at), `There is a way to ${label}`);
  for (let i = 0; nav.routing && i < 20000; i++) { const leg = nav.leg(0.05); if (leg) nav.move(leg[0] * leg[2], leg[1] * leg[2]); tick(); }
  assert.ok(!nav.routing && Math.hypot(nav.x - target.at.x, nav.z - target.at.z) < 0.05, `The walk to ${label} ends on its spot`);
}
const settle = () => new Promise((resolve) => setImmediate(resolve));
/** Runs act and returns how the save moved: writes to storage, XP gained, and whether the progress is still the same object. */
function during(act) {
  const before = { writes: disk.writes, xp: store.progress.save.xp, progress: store.progress }, said = act();
  return { said, writes: disk.writes - before.writes, xp: store.progress.save.xp - before.xp, same: store.progress === before.progress };
}
const QUIET = { writes: 0, xp: 0, same: true };
const quiet = (label, why) => { const { said, ...moved } = during(() => use(label)); assert.deepEqual(moved, QUIET, why); return said; };

// On the island: nothing of the errands is there, and no model is asked for
assert.deepEqual([labels(), requests.length], [[], 0], 'Before the crossing there is no errand target and no request for a model');
assert.equal(mainland.cross(), true);
const ERRANDS = ['Encore · Gallery', 'Encore · Lighthouse', 'Gallery print', 'Lighthouse beacon', 'Miku · Workshop', 'Workshop console'];
assert.deepEqual(labels(), [...ERRANDS, 'Arrival bench', 'Gallery', 'Gallery bench', 'Lighthouse', 'Lighthouse bench', 'Signpost · Studio Garden', 'Workshop', 'Workshop bench'].sort(), 'The mainland has three mascots and three props besides its landmarks');
assert.deepEqual(errands.npcs.map(({ quest }) => [quest.giver, quest.at]), [['encore', 'gallery'], ['miku', 'workshop'], ['encore', 'lighthouse']], 'Encore is at the gallery and the lighthouse, Miku at the workshop');
for (const label of ERRANDS) {
  const target = find(label), box = new THREE.Box3().setFromObject(target.object), rect = { x0: box.min.x, z0: box.min.z, x1: box.max.x, z1: box.max.z };
  assert.ok(target.mainland && target.object.visible === false && !box.isEmpty(), `${label}: a mainland target with pick bounds that are never drawn`);
  assert.ok(rectDistance(target.at.x, target.at.z, rect) < REACH - 0.3, `${label}: the prompt shows at its spot whichever way the character faces`);
  for (let seed = 0; seed < 200; seed++) {
    const around = new World(seed === 0 ? 808 : seed * 7919, RADIUS);
    around.update(...chunkOf(target.at.x, -target.at.z));
    assert.equal(around.blocked(target.at.x, -target.at.z, RADIUS), false, `${label}: its spot is open ground with seed ${seed}`);
  }
}
for (const { spot, standIn, quest } of errands.npcs) {
  const mark = mainland.view.marks['npc:' + quest.at].getWorldPosition(new THREE.Vector3()), at = spot.getWorldPosition(new THREE.Vector3());
  assert.ok(Math.hypot(at.x - mark.x, at.z - mark.z) < 1e-9 && at.y === 0, `${quest.at}: the mascot stands in her pick bounds`);
  assert.ok(spot.getWorldDirection(new THREE.Vector3()).z > 0.9 && new THREE.Matrix4().extractRotation(spot.matrixWorld).determinant() > 0, `${quest.at}: she faces the camera side and is not mirrored`);
  assert.ok(standIn.visible && standIn.geometry === errands.npcs[0].standIn.geometry, `${quest.at}: a stand-in is there from the start, and all share one shape`);
}
tick();
assert.equal(requests.length, 0, 'At the arrival no mascot is near: no model is asked for');

// The gallery: Encore is a usable target while her model is still on its way
goTo('Encore · Gallery');
assert.deepEqual([requests.map(({ giver }) => giver), errands.model], [['encore'], null], 'Near Encore her model is asked for, once');
let talk = during(() => use('Encore · Gallery'));
assert.match(talk.said, /Quest accepted: Hang the first print$/, 'Without a model she still offers her errand');
assert.deepEqual([talk.writes, talk.xp], [1, 0], 'Accepting is one write');
assert.deepEqual(find('Encore · Gallery').card(), { errand: 'Hang the first print', steps: [{ text: STEPS['gallery:break'], done: false }], sleeve: undefined }, 'Her card shows the quest and its objectives');
assert.doesNotMatch(quiet('Encore · Gallery', 'Talking again accepts nothing twice and writes nothing'), /Quest/, 'and says the acceptance once');
goTo('Gallery print');
const look = during(() => use('Gallery print'));
assert.match(look.said, /Quest complete: Hang the first print\. Tell Encore\.$/);
assert.deepEqual([look.writes, look.xp, find('Gallery print').card()], [1, 0, { image: 'poster-break.webp', alt: 'The poster “Break the code”' }], 'Looking at the print is the objective: one write, and its card shows the poster');
assert.doesNotMatch(quiet('Gallery print', 'Looking again writes nothing'), /Quest|Step/, 'and the completion is said once');

// Her model arrives late: one model, fitted to her spot
requests[0].resolve(fakeModel());
await settle();
const encore = errands.npcs[0];
assert.ok(errands.model && errands.model.parent === encore.spot && !encore.standIn.visible && state.starts === 1, 'The model takes the place of the stand-in and wakes the room');
// As the renderer does before it draws: a skinned mesh follows its bones only once the matrices of the scene are current.
scene.updateMatrixWorld(true);
const fitted = new THREE.Box3().setFromObject(errands.model);
assert.ok(Math.abs(fitted.min.y) < 1e-6 && Math.abs(fitted.max.y - 1.2) < 1e-6, `The model stands on the ground, 1.2 tall, got ${fitted.min.y} to ${fitted.max.y}`);
const body = errands.model.getObjectByName('body');
assert.deepEqual([tick(false), body.rotation.z, body.scale.y], [false, 0, 1], 'With reduced motion she stands still and asks for no frame');
assert.ok(tick(true) === true && body.rotation.z !== 0, 'Otherwise she idles');
goTo('Encore · Gallery');
talk = during(() => use('Encore · Gallery'));
assert.match(talk.said, /Quest claimed: Hang the first print · \+40 XP · Record: Paper Side · Level 2: max HP 7$/, 'The claim names the reward and the new level');
assert.deepEqual([talk.writes, talk.xp, store.progress.save.records, find('Encore · Gallery').card().sleeve], [1, 40, ['paper-side'], 'Paper Side'], 'XP, record and claim are one write, and the card shows the sleeve');
assert.doesNotMatch(quiet('Encore · Gallery', 'A second claim pays nothing'), /Quest|Level/, 'and neither the claim nor the level is said again');
quiet('Gallery print', 'The print pays nothing after the claim');

// The workshop: the model of Encore leaves before the one of Miku is asked for, and a failed load changes nothing for the player
goTo('Miku · Workshop');
assert.deepEqual([requests.map(({ giver }) => giver), errands.model, released, boned, encore.standIn.visible], [['encore', 'miku'], null, 4, 1, true], 'On the way the model of Encore is released, the bone texture of her skeleton with it and once, her stand-in is back, and Miku is asked for');
requests[1].reject(new Error('offline'));
await settle();
for (let i = 0; i < 5; i++) tick(true);
assert.deepEqual([requests.length, errands.model, errands.npcs[1].standIn.visible], [2, null, true], 'A failed load leaves her stand-in and is not asked for again while she is the nearest');
assert.match(during(() => use('Miku · Workshop')).said, /Quest accepted: Run a studio demo$/, 'Miku is a usable target without a model');
goTo('Workshop console');
assert.match(use('Workshop console'), /Step 1 of 2 done: Run a studio demo$/, 'The console is one step');
quiet('Workshop console', 'Running it again is no second step');
goTo('Workshop');
const read = during(() => use('Workshop'));
assert.match(read.said, /^ShadowForge is the project.* · Quest complete: Run a studio demo\. Tell Miku\.$/, 'Reading the workshop card is the other: no link has to be followed');
assert.equal(read.writes, 1);
goTo('Miku · Workshop');
talk = during(() => use('Miku · Workshop'));
assert.match(talk.said, /\+60 XP · Record: Patch Notes · Level 3: max HP 8$/);
assert.deepEqual([talk.writes, talk.xp, store.progress.hp], [1, 60, 6], 'The claim is one write; a level raises the most HP, not the HP of now');

// The lighthouse: a reload in the middle of the errand loses and multiplies nothing
goTo('Encore · Lighthouse');
assert.deepEqual(requests.map(({ giver }) => giver), ['encore', 'miku', 'encore'], 'Near the lighthouse Encore is asked for again');
assert.match(use('Encore · Lighthouse'), /Quest accepted: Light the way home$/);
goTo('Lighthouse');
assert.match(use('Lighthouse'), /hello@example\.com · Step 1 of 2 done: Light the way home$/, 'Reading the contact card is a step');
assert.deepEqual(decode(disk.text).save, store.progress.save, 'The save on disk is the save in play: quests, XP and records survive the round trip');
assert.equal(JSON.parse(disk.text).v, 1, 'It is still a version 1 save');
store = openProgress(() => disk);
assert.deepEqual([store.progress.save.xp, store.progress.save.quests['light-on'], store.progress.hp], [100, { status: 'accepted', seen: ['lighthouse:contact-card'] }, 8], 'After a reload the errand is where it was, and HP is full at the new level');
quiet('Lighthouse', 'The card that was read before the reload is no new step');
goTo('Lighthouse beacon');
assert.deepEqual([mainland.view.beacon.visible, find('Lighthouse beacon').action()], [false, 'Light the beacon']);
assert.match(use('Lighthouse beacon'), /^The beacon is lit.* · Quest complete: Light the way home\. Tell Encore\.$/);
assert.deepEqual([mainland.view.beacon.visible, find('Lighthouse beacon').action()], [true, 'Dim the beacon'], 'The switch lights the beacon');
const turned = mainland.view.beacon.rotation.y;
assert.ok(tick(false) === false && mainland.view.beacon.rotation.y === turned && tick(true) === true && mainland.view.beacon.rotation.y !== turned, 'Its beam turns unless motion is reduced');
assert.match(quiet('Lighthouse beacon', 'Dimming it writes nothing'), /dimmed/);
assert.equal(mainland.view.beacon.visible, false);
quiet('Lighthouse beacon', 'Lighting it again is no second step');
goTo('Encore · Lighthouse');
talk = during(() => use('Encore · Lighthouse'));
assert.match(talk.said, /\+80 XP · Record: Night Signal · Level 4: max HP 9$/);
assert.deepEqual([talk.writes, talk.xp], [1, 80]);

// Everything is claimed: no reload and no repeat pays again
const total = content.quests.reduce((sum, quest) => sum + quest.reward.xp, 0);
for (let visit = 0; visit < 3; visit++) {
  store = openProgress(() => disk);
  for (const label of [...ERRANDS, 'Workshop', 'Lighthouse', 'Lighthouse beacon']) quiet(label, `${label} pays and writes nothing once all is claimed`);
  assert.deepEqual([store.progress.save.xp, store.progress.save.records], [total, content.records.map(({ id }) => id)], 'XP and records are what the three errands gave, once');
}
assert.ok(content.quests.every((quest) => quest.all.every(({ id }) => STEPS[id])), 'Every objective has its words, and each was done above through a target');

// The journal: what it shows is what the save holds
const save = store.progress.save, journal = journalOf(save);
assert.deepEqual([journal.level, journal.xp, journal.toNext, journal.maxHp], [levelOf(save.xp), 180, 100, maxHpOf(save.xp)], 'Level, XP, XP to the next level and the most HP');
assert.deepEqual(journal.errands.map(({ title, status, steps }) => [title, status, steps.map(({ done }) => done)]), journalEntries(save).map(({ quest, status, objectives }) => [quest.title, status, objectives.map(({ done }) => done)]), 'Its errands are the journal entries of the save');
assert.deepEqual(journal.errands[1], { title: 'Run a studio demo', status: 'claimed', from: 'Miku · Workshop', steps: [{ text: 'Read the ShadowForge card', done: true }, { text: 'Run the test console', done: true }] });
assert.deepEqual(journal.records, [{ name: 'Paper Side', song: 'Paper Lantern' }, { name: 'Patch Notes', song: 'Soft Reset' }, { name: 'Night Signal', song: 'Harbour Light' }], 'Each record is there, with the title of its song');
assert.deepEqual(journalOf(defaultSave()), { level: 1, xp: 0, maxHp: 6, toNext: 40, errands: [], records: [] }, 'A new game has an empty journal');
assert.equal(journalOf({ quests: {}, xp: 280, records: [] }).toNext, null, 'The last level has no next one');
const half = journalOf({ quests: { 'workbench-notes': { status: 'accepted', seen: ['workshop:test-console'] } }, xp: 0, records: [] }).errands;
assert.deepEqual(half, [{ title: 'Run a studio demo', status: 'accepted', from: 'Miku · Workshop', steps: [{ text: 'Read the ShadowForge card', done: false }, { text: 'Run the test console', done: true }] }], 'An errand in progress shows which steps are done');

// One model at most: the way back releases it, and a load that ends later attaches nothing
requests[2].resolve(fakeModel());
await settle();
const drawn = () => { let count = 0; mainland.view.group.getObjectByName('rpg_errands').traverseVisible((node) => { if (node.isMesh) count++; }); return count; };
assert.ok(errands.model?.parent === errands.npcs[2].spot && drawn() === 4, 'By the lighthouse Encore has her model: two stand-ins and the two meshes of one model are drawn');
assert.ok(mainland.view.stats().draws <= 10, 'The view of the mainland draws as before');
mainland.leave();
assert.deepEqual([errands.model, released, labels(), errands.npcs.every(({ standIn }) => standIn.visible)], [null, 8, [], true], 'Crossing back releases the model and takes the errand targets away');
assert.equal(mainland.cross('lighthouse'), true);
tick();
assert.equal(requests.length, 4, 'Back at the lighthouse she is asked for again');
const miku = find('Miku · Workshop').at;
assert.equal(nav.warp(miku.x, miku.z), true);
tick();
assert.deepEqual([requests.length, flying], [4, 1], 'Near Miku while the model of Encore is still on its way, no second request starts');
requests[3].resolve(fakeModel());
await settle();
assert.deepEqual([errands.model, released, drawn()], [null, 12, 3], 'The model of the mascot that was left behind is released when it arrives, not attached');
assert.deepEqual([requests.length, requests[4].giver, flying, state.starts], [5, 'miku', 1, 3], 'and only then is Miku asked for: the errands wake the room for it themselves');
mainland.leave();
requests[4].resolve(fakeModel());
await settle();
assert.deepEqual([errands.model, released, drawn(), state.starts], [null, 16, 3, 3], 'A model that arrives after the way back is released, not attached, and wakes nobody');
assert.equal(labels().length, 0);

// Walking away with no crossing: out of every range a mascot keeps no model, whether it is still on its way or there already
assert.equal(mainland.cross(), true);
goTo('Encore · Gallery');
assert.deepEqual([requests.length, flying, errands.model], [6, 1, null], 'Near Encore her model is asked for');
goTo('Arrival bench');
requests[5].resolve(fakeModel());
await settle();
for (let i = 0; i < 3; i++) tick(true);
assert.deepEqual([errands.model, released, boned, drawn(), requests.length, state.starts], [null, 20, 5, 3, 6, 3], 'She was left before her model came: it is released when it arrives, not attached, and nothing is asked for at the arrival');
goTo('Encore · Gallery');
requests[6].resolve(fakeModel());
await settle();
assert.ok(errands.model?.parent === encore.spot && !encore.standIn.visible && drawn() === 4, 'Back with her the model is asked for again and attached');
const left = errands.model;
goTo('Arrival bench');
assert.deepEqual([errands.model, left.parent, released, boned, drawn(), encore.standIn.visible, requests.length], [null, null, 24, 6, 3, true, 7], 'Walking back to the arrival releases her model, skeleton and all, and her stand-in is back');
mainland.leave();
assert.equal(peak, 1, 'Never more than one request for a model at a time');
assert.equal(labels().length, 0);
mainland.dispose();
errands.dispose();
assert.equal(mainland.view.group.getObjectByName('rpg_errands'), undefined, 'Disposal takes the mascots out of the view');

// A new session on the same save: the mascots know that all is done
errands = make();
talk = during(() => errands.targets.find((target) => target.label === 'Miku · Workshop').use());
assert.deepEqual([talk.said, talk.writes, talk.xp], ['Everything here is in tune. Thank you!', 0, 0], 'With nothing to offer a mascot has a short line of her own');
errands.dispose();

// The stage: the journal has its button, Esc closes it first, and the new panes fall back without glass
const source = (file) => readFileSync(new URL('../src/' + file, import.meta.url), 'utf8');
const room = source('components/room.ts'), feature = source('components/feature-rpg.ts'), css = source('styles/global.css');
assert.ok(room.includes('function back() {\n    if (rpg.back()) return;'), 'Esc asks the RPG first, so it closes the journal before anything else');
assert.ok(feature.includes("back: () => setJournal(false)") && feature.includes("querySelector('.room-hud-actions [data-exit]')?.before(journalButton)"), 'The Journal button sits in the row of the stage controls');
assert.ok(!/addEventListener\('key/.test(feature), 'The RPG adds no key listener of its own: J stays free for the attack');
assert.ok(/\.room-journal button\{min-width:var\(--hud-hit\);min-height:var\(--hud-hit\)/.test(css) && /forced-colors:active\)\{\n  \.room-journal\{background:Canvas/.test(css), 'The journal has 44 px targets and a forced-colours fallback');
assert.ok(readFileSync(new URL('../package.json', import.meta.url), 'utf8').includes('check-rpg-mainland.mjs && node scripts/check-rpg-errands.mjs'), 'This check runs with npm test, after the mainland');
// Out of every range a frame costs nothing: the dismissal runs once, on the way out, and only a model that goes takes its pivots with it
const errands$ = source('components/rpg/errands.ts');
assert.ok(errands$.includes('else if (resident || queued) dismiss();') && errands$.includes('if (model) { release(model); pivots = {}; }') && errands$.split('pivots = ').length === 3, 'A frame out of range dismisses nobody again and allocates nothing');

console.log('PASS check-rpg-errands: old saves, mascots usable without a model, three errands through their targets, single writes and rewards across reloads, save round trip, journal data, one model and one request at a time, release on the way back and out of range, skeletons included');
