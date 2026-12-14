// The records of the mainland on the deck of the studio: the real feature-turntable.ts in node, with a fake audio element as its transport.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import * as THREE from 'three';
import { El } from './rpg-dom.mjs';
import { content } from '../src/components/rpg/content.ts';
import { vinylTour } from '../src/components/room-vinyl-tour.ts';

// What the deck asks of the document beyond rpg-dom.mjs: attributes to read, the selector of its buttons, a canvas for the lyric line, and no timer of its own.
El.prototype.getAttribute = function (name) { return this[name] ?? null; };
const is = El.prototype.is;
El.prototype.is = function (part) { const both = /^(\w+)(\[.+\])$/.exec(part); return both ? is.call(this, both[1]) && is.call(this, both[2]) : is.call(this, part); };
El.prototype.getContext = () => ({});
// The icon of a button is markup the deck writes; its path is the one node the deck reads back.
const query = El.prototype.querySelector;
El.prototype.querySelector = function (selector) { return query.call(this, selector) ?? (selector === 'path' ? this.path ??= new El('path') : null); };
window.setInterval = () => 0;
const fetched = [];
globalThis.fetch = (url) => { fetched.push(String(url)); return Promise.resolve({ ok: false, status: 404, text: async () => '' }); };
let storageReads = 0;
Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { storageReads++; return { getItem: () => null, setItem() {} }; } });

/** The transport. sources: each value given to src, with the preload of that moment. plays: the source of each play(). seeks: each time written. length: where the file ends by itself. */
let audio;
globalThis.Audio = class {
  constructor() {
    assert.equal(audio, undefined, 'The deck has one audio element');
    audio = Object.assign(this, { url: '', time: 0, paused: true, ended: false, playbackRate: 1, preload: 'auto', length: Infinity, sources: [], plays: [], seeks: [], listeners: {} });
  }
  set src(url) { this.sources.push({ url, preload: this.preload }); Object.assign(this, { url, time: 0, paused: true, ended: false }); }
  get src() { return this.url; }
  set currentTime(time) { assert.ok(Number.isFinite(time), `A seek is to a finite time, not ${time}`); this.seeks.push(time); this.time = time; this.ended = false; }
  get currentTime() { return this.time; }
  getAttribute(name) { return name === 'src' && this.url ? this.url : null; }
  removeAttribute() { this.url = ''; }
  load() {}
  addEventListener(type, listener) { (this.listeners[type] ??= []).push(listener); }
  removeEventListener(type, listener) { this.listeners[type] = (this.listeners[type] ?? []).filter((entry) => entry !== listener); }
  emit(type) { for (const listener of this.listeners[type] ?? []) listener(); }
  // As a browser: play() of a file that ended begins it again.
  play() {
    assert.ok(this.url, 'Nothing plays without a source');
    if (this.blockNext) { this.blockNext = false; return Promise.reject(new Error('Audio requires a new gesture')); }
    if (this.ended) this.time = 0;
    Object.assign(this, { paused: false, ended: false });
    this.plays.push(this.url);
    this.emit('play');
    this.emit('playing');
    return Promise.resolve();
  }
  pause() { this.paused = true; this.emit('pause'); }
  advance(dt) {
    if (this.paused) return;
    this.time += dt * this.playbackRate;
    if (this.time < this.length) { this.emit('timeupdate'); return; }
    Object.assign(this, { time: this.length, paused: true, ended: true });
    this.emit('ended');
  }
};

const { turntableFeature } = await import('../src/components/feature-turntable.ts');
const DECK = 'Audio-Technica AT-LPA2';
const model = new THREE.Group(), stage = new El('div'), host = new El('div'), targets = [], reports = [];
const part = (name, parent = model) => { const node = new THREE.Group(); node.name = name; parent.add(node); return node; };
part('vinyl_record', part('turntable'));
part('vinyl_wall_mount');
const ledge = part('vinyl_set');
part('LP1', ledge);
part('LP2', ledge);
const jacket = part('Adele_30_Jacket', ledge);
const ctx = {
  host, stage, model, world: new THREE.Group(), player: new THREE.Group(), camera: new THREE.PerspectiveCamera(),
  renderer: { domElement: new El('canvas') },
  base: new URL('https://studio.test/'),
  accent: new THREE.Color('#7d97ec'),
  shared: { ledMode: 'sync', vinyl: false, nowPlaying: '', lyric: '', level: 0 },
  keep() {}, start() {}, gesture() {}, reach() {}, walkTo() {}, carry: () => undefined,
  addTarget: (target) => targets.push(target),
  reportVinyl: (state) => reports.push(state),
};
const deck = turntableFeature(ctx);
deck.ready();
for (const node of stage.all()) node.style.getPropertyValue = (name) => node.style[name] ?? '';
const remote = ctx.shared.deck;
const control = (act) => stage.all().find((node) => node.dataset.deck === act);
const click = (act) => control(act).fire('click');
const use = (label) => targets.find((target) => target.label === label).use();
const now = () => reports.at(-1);
const phase = () => host.dataset.roomDeck.split(' ')[0];
let clock = 0;
/** Seconds of the room, in frames of 50 ms: the file moves on, then the deck has its frame, as in the embedded studio. */
let exploring = false;
async function run(seconds) {
  for (let t = 0; t < seconds; t += 0.05) {
    audio.advance(0.05);
    deck.frame({ now: clock += 50, dt: 0.05, animate: false, playing: false, active: 0, exploring, activity: null });
    await null;
  }
}
async function until(done, limit, why) {
  for (let t = 0; t < limit && !done(); t += 0.05) await run(0.05);
  assert.ok(done(), why);
}
const row = stage.all().find((node) => node['aria-label'] === 'Records from the mainland');
const shown = () => row.children.filter((node) => !node.hidden).map((node) => node.dataset.deck);
const untouched = (why) => assert.deepEqual([audio.sources, audio.plays, fetched], [[], [], []], why);
/** As feature-rpg.ts names them to the deck: the records of content.ts with these IDs. */
const claim = (...ids) => { ctx.shared.records = content.records.filter(({ id }) => ids.includes(id)); };
/** A click on the button of a record. For one the row does not offer, on a button made for it, as a script of the page could. */
function choose(id) {
  const offered = control(`record-${id}`), forged = new El('button');
  if (offered) { offered.fire('click'); return; }
  forged.dataset.deck = `record-${id}`;
  row.append(forged);
  forged.fire('click');
  forged.remove();
}

// Content: three records, each with its song, a title and a length
assert.deepEqual(content.records.map(({ id, song, title }) => [id, song, title]), [['paper-side', 'paper-lantern', 'Paper Lantern'], ['patch-notes', 'soft-reset', 'Soft Reset'], ['night-signal', 'harbour-light', 'Harbour Light']]);
assert.ok(content.quests.every(({ reward }) => content.records.some(({ id }) => id === reward.record)), 'Every errand pays a record that has a song');

// The embedded studio: no save is read, nothing is fetched, and no record is on offer
await run(1);
assert.deepEqual([storageReads, audio.preload, ctx.shared.records], [0, 'none', undefined], 'The deck reads no save and preloads nothing');
assert.deepEqual([row.hidden, shown(), row.role, row.className], [true, [], 'group', 'deck-hud-row'], 'With no record claimed the row of records is out of sight');
for (const { id } of content.records) choose(id);
assert.match(use(DECK), /^No record on the platter/, 'A use of the empty deck plays nothing');
await run(1);
untouched('A locked record is never a source');
assert.equal(now(), null, 'and nothing is on the platter');
claim();
await run(1);
for (const { id } of content.records) choose(id);
assert.deepEqual([row.hidden, shown()], [true, []], 'A visitor in play mode with no record claimed has no row either');
untouched('and still no source');

// A claim: the record is on offer, and nothing plays or loads by itself
claim('paper-side');
await run(3);
assert.deepEqual([row.hidden, shown()], [false, ['record-paper-side']], 'Once a record is claimed the row shows it, and it alone');
assert.deepEqual((({ tag, type, className, textContent }) => [tag, type, className, textContent])(control('record-paper-side')), ['button', 'button', 'deck-hud-text', 'Paper Lantern'], 'A record is a text button of the HUD, named by its song');
untouched('A claim sets no source, starts no play and fetches nothing');
for (const id of ['night-signal', 'patch-notes', 'nope']) choose(id);
await run(1);
untouched('A record that is still locked cannot be chosen');

// The visitor chooses it: one source, with no preload, and the file is asked for only when the needle is down
const url = (song) => `https://studio.test/media/records/${song}.m4a`;
click('record-paper-side');
assert.deepEqual([audio.sources, audio.plays], [[{ url: url('paper-lantern'), preload: 'none' }], []], 'The choice sets the source without preload');
assert.equal(audio.preload, 'none');
await until(() => audio.plays.length === 1, 5, 'The chosen record plays');
await run(0.5);
assert.deepEqual([now().title, now().where, now().dur, now().status, now().playing], ['Paper Lantern', 'Original, made for studio 808', 96.9, 'Playing', true], 'The HUD and the page remote show the song, its credit and its length, with no lead-in groove');
assert.ok(now().cur > 0 && now().cur < 1 && !now().line, 'It plays from its first groove, with no lyric line');
assert.deepEqual([host.dataset.roomVinyl, ctx.shared.nowPlaying.split(' · ').slice(0, 2)], ['paper-side playing', ['Studio 808', 'Paper Lantern']]);
click('record-paper-side');
await until(() => audio.seeks.at(-1) === 0 && !audio.paused, 5, 'Chosen again, it starts anew');
assert.equal(audio.sources.length, 1, 'from the source it has');

// Seek, skip and flip stay inside the one song
const inSong = (seconds) => audio.seeks.every((time) => time >= 0 && time <= seconds) && audio.time >= 0 && audio.time <= seconds + 0.5;
remote.seek(30);
await until(() => audio.seeks.at(-1) === 30 && !audio.paused, 5, 'The page remote seeks in the song');
await run(1);
assert.ok(now().cur > 30 && now().cur < 32 && now().dur === 96.9, `30 seconds in, of 96.9: ${now().cur}`);
Object.assign(control('seek'), { valueAsNumber: 12 }).fire('input');
await until(() => audio.seeks.at(-1) === 12 && !audio.paused, 5, 'The seek bar of the HUD seeks in the song');
remote.seek(96.9 + 50);
await until(() => audio.seeks.at(-1) === 0 && !audio.paused, 5, 'A seek past the end begins the song anew');
remote.seek(40);
await until(() => audio.seeks.at(-1) === 40 && !audio.paused, 5, 'seek to 40');
const before = audio.seeks.length;
remote.skip(1);
click('track-2');
remote.flip();
await run(2);
assert.deepEqual([audio.seeks.length, audio.sources.length, now().title, now().playing], [before, 1, 'Paper Lantern', true], 'A single has no next track, no third track and no other side: the song plays on');
assert.ok(now().cur > 40 && now().cur < 44);
remote.skip(-1);
await until(() => audio.seeks.at(-1) === 0 && !audio.paused, 5, 'Previous goes to the start of the song');
assert.ok(inSong(96.9), 'Every seek is inside the song');
assert.deepEqual(fetched, [], 'A single asks for no lyrics');

// The end: the deck stops with the arm on its rest, whether the file ends first or its length is reached
for (const length of [96.9 - 0.2, Infinity]) {
  audio.length = length;
  remote.seek(94);
  await until(() => audio.seeks.at(-1) === 94 && !audio.paused, 5, 'seek near the end');
  const plays = audio.plays.length;
  await until(() => phase() === 'idle' && audio.paused, 12, 'At the end of the song the deck stops');
  await run(30);
  assert.deepEqual([audio.plays.length, audio.sources.length, audio.url, phase()], [plays, 1, url('paper-lantern'), 'idle'], 'It does not begin again, and it goes on to no other record');
  assert.deepEqual([now().title, now().status, now().playing, host.dataset.roomVinyl], ['Paper Lantern', 'Stopped', false, 'paper-side stopped']);
  assert.ok(inSong(96.9) && now().cur <= now().dur, 'The end is inside the song');
  assert.match(use(DECK), /^Paper Lantern · playing/, 'A use of the deck plays it once more');
  await until(() => audio.plays.length === plays + 1, 5, 'from the start');
  assert.ok(audio.time < 1 && audio.sources.length === 1);
}
audio.length = Infinity;

// Each record: a shipped file with sound in it, as long as content.ts says
const seconds = (file) => {
  const at = file.indexOf('mvhd'), wide = file[at + 4] === 1;
  return wide ? Number(file.readBigUInt64BE(at + 28)) / file.readUInt32BE(at + 24) : file.readUInt32BE(at + 20) / file.readUInt32BE(at + 16);
};
claim('paper-side', 'patch-notes', 'night-signal');
await run(0.1);
assert.deepEqual(shown(), ['record-paper-side', 'record-patch-notes', 'record-night-signal'], 'Each claimed record has its button, once');
click('record-paper-side');
await until(() => audio.seeks.at(-1) === 0 && !audio.paused, 5, 'The record on the platter starts anew');
assert.equal(audio.sources.length, 1, 'It is still the record it was when the others were claimed: no new source');
for (const record of content.records) {
  click(`record-${record.id}`);
  await until(() => audio.plays.at(-1) === url(record.song), 5, `${record.title} plays`);
  await run(0.5);
  assert.deepEqual([audio.url, audio.sources.at(-1).preload, now().title, now().dur], [url(record.song), 'none', record.title, record.seconds]);
  const path = new URL(`../public${new URL(audio.url).pathname}`, import.meta.url);
  assert.ok(existsSync(path), `${record.song}.m4a ships in public/media/records`);
  const file = readFileSync(path);
  assert.ok(file.length > 100000 && file.includes('mdat'), `${record.song}.m4a holds audio`);
  assert.ok(Math.abs(seconds(file) - record.seconds) < 0.05, `${record.song}.m4a is ${seconds(file)} s long, content.ts says ${record.seconds}`);
}
assert.deepEqual(fetched, []);

// The newest record is the one a use of the empty deck puts on
click('shelve');
await until(() => now() === null, 5, 'The record comes off the platter');
const sources = audio.sources.length;
assert.equal(targets.find((target) => target.label === DECK).action(), 'Play Harbour Light');
assert.match(use(DECK), /^Harbour Light · on the platter/);
assert.deepEqual([audio.sources.length, audio.url], [sources + 1, url('harbour-light')]);

// The LPs: the four sides of Adele · 30 as they were, with every track at its measured offset
const SIDES = {
  A: [['Strangers By Nature', 182.16, 2.726], ['Easy On Me', 224.69, 186.936], ['My Little Love', 389.11, 413.587]],
  B: [['Cry Your Heart Out', 255.28, 2.733], ['Oh My God', 225.15, 259.995], ['Can I Get It', 210.38, 487.158]],
  C: [['I Drink Wine', 376.17, 2.719], ['All Night Parking (with Erroll Garner) Interlude', 161.83, 380.909], ['Woman Like Me', 300.25, 544.726]],
  D: [['Hold On', 366, 2.721], ['To Be Loved', 403.96, 370.720], ['Love Is A Game', 403.04, 776.739]],
};
async function side(name) {
  await until(() => audio.plays.at(-1) === `https://studio.test/media/vinyl/adele-30-${name.toLowerCase()}.m4a` && phase() === 'playing', 8, `Side ${name} plays`);
  assert.equal(audio.preload, 'auto', 'A side of an LP loads as before');
  for (const [n, [title, dur, start]] of SIDES[name].entries()) {
    click(`track-${n}`);
    await until(() => audio.seeks.at(-1) === Math.max(0, start - 0.3) && !audio.paused, 5, `${name}${n + 1} starts at ${start}`);
    await run(1);
    assert.deepEqual([now().title, now().where, now().dur], [title, `Adele · 30 · Side ${name} · Track ${n + 1} of 3`, dur]);
    remote.seek(10);
    await until(() => audio.seeks.at(-1) === start + 10 && !audio.paused, 5, `${name}${n + 1} + 10 s`);
  }
  assert.equal(host.dataset.roomVinyl, `${name} playing`);
}
assert.match(use('Adele · 30 · LP 1'), /side A on the platter/);
await side('A');
assert.equal(now().status, 'Playing');
remote.seek(-413.587);
await until(() => audio.seeks.at(-1) === 0 && !audio.paused, 5, 'the start of side A');
await run(1);
assert.equal(now().status, 'Lead-in groove', 'An LP still has its lead-in groove');
remote.skip(1);
await until(() => audio.seeks.at(-1) === 186.936 - 0.3 && !audio.paused, 5, 'Next goes to A2');
remote.flip();
await side('B');
// From an LP to a single and back
click('record-patch-notes');
await until(() => audio.plays.at(-1) === url('soft-reset'), 5, 'A single takes the place of the LP');
await run(1);
assert.deepEqual([now().title, now().dur, host.dataset.roomVinyl], ['Soft Reset', 97.3, 'patch-notes playing']);
assert.equal(model.getObjectByName('LP1').parent, ledge, 'and the LP is back on the ledge');
assert.equal(model.getObjectByName('vinyl_record').visible, true, 'The record of the model lies on the platter for the single');
assert.match(use('Adele · 30 · LP 2'), /side C on the platter/);
await side('C');
assert.equal(model.getObjectByName('vinyl_record').visible, false, 'Under an LP the record of the model is out of sight');
remote.flip();
await side('D');
assert.ok(audio.sources.every(({ url: source }) => /\/media\/(vinyl\/adele-30-[abcd]|records\/(paper-lantern|soft-reset|harbour-light))\.m4a$/.test(source)), 'Every source was an LP side or a claimed record');

// The HUD in play mode, at the deck: it shows what is on the platter, an LP side or a single
const hud = control('done').parent, [titleText, whereText] = hud.all().find((node) => node.className === 'deck-hud-now').children;
const state = () => ({
  title: titleText.textContent, where: whereText.textContent, length: control('seek').max,
  tracks: [0, 1, 2].filter((n) => !control(`track-${n}`).hidden).map((n) => control(`track-${n}`).textContent),
  current: [0, 1, 2].filter((n) => !control(`track-${n}`).hidden && control(`track-${n}`)['aria-current'] === 'true'),
  noNext: control('next')['aria-disabled'], noFlip: control('flip')['aria-disabled'], off: control('shelve').textContent,
  pressed: row.children.filter((node) => node['aria-pressed'] === 'true').map((node) => node.dataset.deck),
});
exploring = true;
host.dataset.roomNear = DECK;
await run(0.1);
assert.match(use(DECK), /^Side D · paused/);
await run(1);
assert.equal(hud.hidden, false, 'A use of the deck in play mode opens the HUD');
assert.deepEqual(state(), { title: 'Love Is A Game', where: 'Adele · 30 · Side D · Track 3 of 3', length: '403.04', tracks: ['D1 · Hold On', 'D2 · To Be Loved', 'D3 · Love Is A Game'], current: [2], noNext: 'true', noFlip: 'false', off: 'Return the record to the ledge', pressed: [] });
click('record-paper-side');
await until(() => audio.plays.at(-1) === url('paper-lantern'), 5, 'A record chosen in the HUD plays');
await run(1);
assert.deepEqual(state(), { title: 'Paper Lantern', where: 'Original, made for studio 808', length: '96.9', tracks: ['Paper Lantern'], current: [0], noNext: 'true', noFlip: 'true', off: 'Take the record off', pressed: ['record-paper-side'] }, 'With a single on the platter the HUD has its song, its length and its one track, and no flip');
click('flip');
click('next');
await run(1);
assert.deepEqual([audio.url, now().title, hud.hidden], [url('paper-lantern'), 'Paper Lantern', false]);
const guide = ctx.shared.vinylTour;
assert.equal(guide.shelf, jacket, 'The guide walks to the real sleeve, even if the LP is not on its stand');
assert.equal(guide.deck, targets.find((target) => target.label === DECK).object, 'The guide walks to the existing deck');
assert.equal(guide.state(), 'occupied');
const realSource = audio.url;
assert.equal(guide.cue(), false);
assert.equal(guide.play(), false);
assert.equal(audio.url, realSource, 'The tour does not replace or interrupt a different record');
assert.match(use('Adele · 30 · LP 1'), /side A on the platter/);
await side('A');
assert.deepEqual([state().tracks, state().noFlip, state().off, state().pressed], [['A1 · Strangers By Nature', 'A2 · Easy On Me', 'A3 · My Little Love'], 'false', 'Return the record to the ledge', []], 'With an LP back on, the HUD has its side again');
exploring = false;
await run(0.1);
assert.equal(hud.hidden, true, 'The HUD closes with play mode');

// The guide shares the real deck but waits for explicit Play. A dismissal cancels only its route.
click('shelve');
await until(() => guide.state() === 'empty', 8, 'LP 1 has returned to its shelf');
let route = null;
const tour = vinylTour({
  walk(stop, arrive, cancel) { route = { stop, arrive, cancel }; return true; },
  stop() { route?.cancel(); route = null; },
  deck: guide.state, cue: guide.cue, play: guide.play, mainland: () => true,
});
assert.equal(tour.view(), null, 'No auto-open');
tour.open();
assert.match(tour.view().note, /waits until you press Play/);
tour.advance();
assert.deepEqual([route.stop, tour.view().waiting], ['shelf', true]);
route.cancel();
assert.equal(tour.view().waiting, false, 'An interrupted route can be retried');
tour.advance();
route.arrive();
assert.equal(tour.view().heading, 'Cue the record');
tour.advance();
assert.equal(route.stop, 'deck');
const stale = route;
tour.close();
stale.arrive();
assert.deepEqual([tour.view(), guide.state()], [null, 'empty'], 'Closing never allows a pending route to cue a record');
tour.open();
tour.advance();
route.arrive();
tour.advance();
const played = audio.plays.length;
route.arrive();
await run(4);
assert.deepEqual([audio.plays.length, audio.preload, guide.state(), tour.view().action], [played, 'none', 'cued', 'Play LP 1'], 'The real platter stages the record without playing or preloading it');
audio.blockNext = true;
tour.advance();
await until(() => guide.state() === 'blocked', 8, 'The browser may require a second explicit gesture');
assert.match(tour.view().note, /Press Play again/);
tour.advance();
await until(() => guide.state() === 'playing', 8, 'Only explicit Play starts the real deck');
assert.match(tour.view().note, /Signpost · Mainland/);
tour.close();
assert.equal(guide.state(), 'playing', 'Closing the guide leaves the music and record alone');

deck.dispose();
assert.deepEqual([ctx.shared.deck, ctx.shared.vinylTour, audio.url, stage.all().length], [undefined, undefined, '', 1], 'Disposal leaves no remote, no guide, no source and no HUD');

// The sources: where the IDs come from, and the rules of the HUD the row follows
const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const turntable = read('../src/components/feature-turntable.ts'), rpg = read('../src/components/feature-rpg.ts'), css = read('../src/styles/global.css');
assert.ok(!/localStorage|progress\.ts|SAVE_KEY|zhugez\.rpg/.test(turntable) && turntable.split('new Audio(').length === 2, 'The deck knows no save, and it has one audio element');
assert.ok(!/from '[^']*rpg/.test(turntable), 'and it imports nothing of the RPG');
assert.ok(rpg.includes('const nameRecords = () => { ctx.shared.records = content.records.filter(({ id }) => store.progress.save.records.includes(id)); };') && rpg.split('nameRecords();').length === 3, 'The play feature names the claimed records when it loads and after each quest action');
assert.ok(!/shared\.records|rpg\/content/.test(read('../src/components/room.ts')), 'The room itself passes no record on: the field is written by the play feature and read by the deck');
assert.ok(css.includes('.deck-hud-more [hidden]{display:none;}'), 'A hidden row or button of the deck controls is out of the page');
assert.ok(/\.deck-hud-text\{min-height:var\(--hud-hit\)/.test(css) && /--hud-hit:44px/.test(css), 'A record button is a 44 px target');
assert.ok(/\.room-stage :is\(button,select,summary,input\):focus-visible\{outline:2px solid/.test(css), 'with a focus ring');
assert.ok(/\.deck-hud-text,[^{]*\{border:1px solid ButtonText;\}/.test(css) && /\.deck-hud-text\):is\([^)]*\[aria-pressed=true\][^)]*\)\{border-color:Highlight;background:Highlight;color:HighlightText;\}/.test(css), 'and in forced colours a border, and the highlight when it is the one on the platter');
assert.ok(read('../package.json').includes('node scripts/check-rpg-records.mjs'), 'This check runs with npm test');

console.log('PASS check-rpg-records: locked and unknown records never a source, no save read and nothing fetched or played on a claim, source without preload on the choice, song title, credit and length on the HUD and the remote, finite seek, skip and end with no restart, three shipped files of the stated length, newest record on a use of the empty deck, the four Adele sides at their measured offsets, single to LP and back, the HUD of a single and of an LP side, HUD rules, and a silent opt-in vinyl tour with playback retry.');
