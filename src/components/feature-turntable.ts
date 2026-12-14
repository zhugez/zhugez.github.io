import * as THREE from 'three';
// The .ts extensions let node load this module for scripts/check-rpg-records.mjs.
import { DECK_ICONS, type ClaimedRecord, type FeatureFactory } from './room-feature.ts';
import { createSpeakers, FADE } from './room-speakers.ts';
import { lineAtTime, parseLrc, wordsSung, type Line, type Lyrics } from './vinyl-lyrics.ts';

const DECK = 'Audio-Technica AT-LPA2', ALBUM = 'Adele · 30';
// The credit of a single, where an LP names its album and side.
const ORIGINAL = 'Original, made for studio 808';
const LEAD = 2.5, RUNOUT = 4;
// Seconds. A cold start: power at 0.2, motor at 0.4, arm up at 0.6, over the groove at 1.35, needle down at 1.75.
// From a lifted arm the needle is down at 0.4. TAP is the time between two buttons, the others are glide times.
const TAP = 0.2, ARM = 0.25, UP = 0.1, DOWN = 0.13, SPIN = 0.35;
// A deck that is silent with the platter turning for this long parks the arm, so that a still room stops drawing.
const STANDBY = 20;
const R_LEAD = 0.146, R_LOCK = 0.056;
const CARRY = new THREE.Vector3(0, 0.24, 0.3);
const HOVER = new THREE.Vector3(0, 0.06, 0);
const ZERO = new THREE.Vector3();
const IDENTITY = new THREE.Quaternion();

type Side = 'A' | 'B' | 'C' | 'D';
type Disc = { node: THREE.Object3D; n: 1 | 2; sides: [Side, Side]; pos: THREE.Vector3; quat: THREE.Quaternion; parent: THREE.Object3D };
/** A record claimed on the mainland (ClaimedRecord): one song, with its title and its seconds as the one track. It has no sleeve on the ledge and no flight: on the platter it is the record of the model. */
type Single = { id: string; url: string; tracks: [string, number][] };
const isLp = (disc: Disc | Single | null): disc is Disc => !!disc && 'node' in disc;
// The file of a single has no lead-in: its song starts in the first groove.
const SINGLE_STARTS = [0];
/** starting: from the action of the visitor to the needle in the groove. stopping: from the action to the arm lifted or parked. */
type Phase = 'idle' | 'starting' | 'playing' | 'stopping';
type Glide = { x: number; v: number };
type Flight = { disc: Disc; parent: THREE.Object3D; pos: THREE.Vector3; quat: THREE.Quaternion; from: THREE.Vector3; fromQ: THREE.Quaternion; t: number; dur: number; arc: number; done?: () => void };

// Adele · 30, Columbia 2LP 19439937971 side split (Discogs). Seconds match the encoded side files.
const SIDES: Record<Side, [string, number][]> = {
  A: [['Strangers By Nature', 182.16], ['Easy On Me', 224.69], ['My Little Love', 389.11]],
  B: [['Cry Your Heart Out', 255.28], ['Oh My God', 225.15], ['Can I Get It', 210.38]],
  C: [['I Drink Wine', 376.17], ['All Night Parking (with Erroll Garner) Interlude', 161.83], ['Woman Like Me', 300.25]],
  D: [['Hold On', 366], ['To Be Loved', 403.96], ['Love Is A Game', 403.04]],
};
// Track start offsets measured with ffmpeg silencedetect on the encoded side files, not derived from LEAD + GAP.
const STARTS: Record<Side, number[]> = { A: [2.726, 186.936, 413.587], B: [2.733, 259.995, 487.158], C: [2.719, 380.909, 544.726], D: [2.721, 370.720, 776.739] };
const starts = (side: Side) => STARTS[side];
const length = (side: Side) => { const s = starts(side), t = SIDES[side]; return s[s.length - 1] + t[t.length - 1][1]; };
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
const upFor = (side: Side) => new THREE.Quaternion().setFromEuler(new THREE.Euler(side === 'A' || side === 'C' ? -Math.PI / 2 : Math.PI / 2, 0, 0));
const smooth = (x: number) => x * x * (3 - 2 * x);
const toward = (value: number, goal: number, step: number) => value + THREE.MathUtils.clamp(goal - value, -step, step);
// A critically damped follow: it eases in and out, and a goal that changes on the way turns the motion around with no jump.
const glide = (g: Glide, goal: number, time: number, dt: number) => {
  const w = 2 / time, d = g.x - goal, k = (g.v + w * d) * dt, e = Math.exp(-w * dt);
  g.v = (g.v - w * k) * e;
  g.x = goal + (d + k) * e;
  if (Math.abs(g.x - goal) < 1e-4 && Math.abs(g.v) < 1e-3) { g.x = goal; g.v = 0; }
};
const icon = (name: keyof typeof DECK_ICONS) => `<svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="${DECK_ICONS[name]}"/></svg>`;
const put = (node: Element, name: string, value: string) => { if (node.getAttribute(name) !== value) node.setAttribute(name, value); };
const say = (node: Element, text: string) => { if (node.textContent !== text) node.textContent = text; };

export const turntableFeature: FeatureFactory = (ctx) => {
  const node = (name: string) => ctx.model.getObjectByName(name);
  const deck = node('turntable');
  const record = node('vinyl_record');
  const platter = node('platter');
  const arm = node('tonearm');
  const armLift = node('tonearm_lift');
  const stylus = node('lpa2_stylus');
  const armRest = arm?.rotation.y ?? 0;
  const caps = { power: node('power_button_physical_cap'), start: node('start_button_physical_cap'), 33: node('lpa2_speed_33_physical_cap'), 45: node('lpa2_speed_45_physical_cap') };
  const ledNames = { power: 'power_led', 33: 'lpa2_speed_33_led', 45: 'lpa2_speed_45_led' } as const;
  [...Object.values(caps), ...Object.values(ledNames).map(node), armLift].forEach((part) => part && ctx.keep(part));

  ctx.model.updateMatrixWorld(true);
  const pivot = arm?.position ?? ZERO, spindle = record?.position ?? ZERO;
  const tip = stylus && arm ? arm.worldToLocal(stylus.getWorldPosition(new THREE.Vector3())) : new THREE.Vector3(0, 0, 0.2);
  const radiusAt = (angle: number) => {
    const a = armRest + angle, c = Math.cos(a), s = Math.sin(a);
    return Math.hypot(pivot.x + tip.x * c + tip.z * s - spindle.x, pivot.z - tip.x * s + tip.z * c - spindle.z);
  };
  const angleFor = (radius: number) => {
    let lo = -0.8, hi = 0;
    if (radius >= radiusAt(hi)) return hi;
    for (let i = 0; i < 24; i++) { const mid = (lo + hi) / 2; if (radiusAt(mid) > radius) hi = mid; else lo = mid; }
    return (lo + hi) / 2;
  };

  const holder = new THREE.Group();
  holder.position.copy(spindle).y += 0.0009;
  deck?.add(holder);

  const set = node('vinyl_set');
  const mount = node('vinyl_wall_mount');
  const discs: Disc[] = [];
  if (set && mount) {
    set.position.copy(ctx.model.worldToLocal(mount.getWorldPosition(new THREE.Vector3())));
    set.rotation.y = -Math.PI / 2;
    const shelf = node('Walnut_ledge');
    if (shelf) shelf.visible = false;
    const jacket = node('Adele_30_Jacket');
    if (jacket) jacket.position.x = -0.345;
    set.traverse((part) => {
      if (!(part instanceof THREE.Mesh) || !(part.material instanceof THREE.MeshStandardMaterial) || !part.material.map) return;
      part.material.emissive.set(0xffffff);
      part.material.emissiveMap = part.material.map;
      part.material.emissiveIntensity = 0.12;
    });
    ([[1, ['A', 'B']], [2, ['C', 'D']]] as const).forEach(([n, sides]) => {
      const lp = node(`LP${n}`);
      if (!lp) return;
      lp.position.x = (n - 1) * 0.345;
      ctx.keep(lp);
      discs.push({ node: lp, n, sides: [...sides], pos: lp.position.clone(), quat: lp.quaternion.clone(), parent: set });
    });
  }

  let onDeck: Disc | Single | null = null, held: Disc | null = null, side: Side = 'A';
  // The singles the visitor has: those the play feature has named as claimed (ctx.shared.records, syncRecords). The deck reads no save and knows no other record, so a locked one cannot go on.
  let singles: Single[] = [];
  const newest = () => singles[singles.length - 1];
  const single = () => onDeck && !isLp(onDeck) ? onDeck : null;
  // What is on the platter, as tracks and their start offsets: the side of an LP that is up, or the one song of a single.
  const tracks = () => single()?.tracks ?? SIDES[side];
  const offsets = () => single() ? SINGLE_STARTS : starts(side);
  const what = () => single() ? tracks()[0][0] : `side ${side}`;
  let power = false, rpm: 33 | 45 = 33, motor = false, pos = 0;
  // parked: the arm is on its rest. park: this stop ends on the rest, and a start that is reversed goes back there.
  // cue: the arm must lift before it may land again. hands: the visitor started this sequence, not the deck.
  // hand: seconds that the hand of the character still stays at the deck, so that a short sequence is also one whole reach.
  let phase: Phase = 'idle', parked = true, park = false, cue = false, hands = false, after: (() => void) | null = null;
  let tapped = 0, quiet = 0, lull = 0, runs = 0, startFor = 0, took = 0, hand = 0, ticked = 0, pump = 0, reachSide: number | null = null;
  let playbackBlocked = false, playPending = false, playAttempt = 0, disposed = false;
  const lyricRequests = new Set<AbortController>(), lyricRetries = new Set<number>();
  // spin is the speed of the platter in rpm, lift the cue lever from 0 to 1, swing the angle of the arm from its rest.
  const spin: Glide = { x: 0, v: 0 }, lift: Glide = { x: 0, v: 0 }, swing: Glide = { x: 0, v: 0 };
  let panelSoon = false, exploring = false, failed = false;
  const flights = new Map<Disc, Flight>();
  const pressed = new Map<THREE.Object3D, number>();

  const audio = new Audio();
  audio.preload = 'none';
  audio.preservesPitch = false;
  (audio as HTMLAudioElement & { webkitPreservesPitch?: boolean }).webkitPreservesPitch = false;
  const onAudioError = () => { if (!disposed && audio.getAttribute('src')) { failed = true; ctx.start(); report(); } };
  audio.addEventListener('error', onAudioError);
  const speakers = createSpeakers(ctx, audio);
  // The sound opens when the audio really runs, not when play() is called: a start that buffers must not open on silence and then cut in.
  const onSound = () => speakers.fade(phase === 'playing');
  audio.addEventListener('playing', onSound);
  const ear = new THREE.Vector3();
  const load = (next: Side, preload = true) => {
    side = next;
    failed = false;
    pos = 0;
    audio.preload = preload ? 'auto' : 'none';
    audio.src = new URL(`media/vinyl/adele-30-${next.toLowerCase()}.m4a`, ctx.base).href;
  };

  const press = (cap: THREE.Object3D | undefined) => {
    if (!cap) return;
    if (!pressed.has(cap)) cap.position.z -= 0.0012;
    pressed.set(cap, 0.16);
  };

  // The one state machine of the deck. Every way to start or stop music calls play(), halt() or toggle().
  // There is no queue: an action during a sequence changes where the sequence goes, and the glides turn around.
  const moving = () => phase === 'starting' || phase === 'stopping';
  // The room does not draw when it is out of view. The deck must still finish what the page badge started, so a timer steps it then.
  function wake() {
    if (!pump) pump = window.setInterval(() => {
      if (!moving() && !flights.size && (phase === 'playing' || audio.paused)) { clearInterval(pump); pump = 0; return; }
      const late = (performance.now() - ticked) / 1000;
      if (late > 0.3) tick(Math.min(late, 0.5), true);
    }, 100);
    ctx.start();
  }
  const live = () => phase === 'starting' || phase === 'playing' && !playbackBlocked;
  function begin(next: 'starting' | 'stopping', byHand: boolean) {
    if (!moving()) { runs++; hands = byHand; startFor = 0; }
    playAttempt++; playPending = false;
    if (byHand) hand = Math.max(hand, 0.5);
    if (phase === 'playing') speakers.fade(false);
    phase = next;
    tapped = 0;
    wake();
    report();
  }
  function play(at?: number) {
    const disc = onDeck;
    if (!disc || isLp(disc) && flights.has(disc)) return;
    speakers.connect();
    if (phase === 'playing' && at === undefined) {
      if (!playbackBlocked) return;
      playbackBlocked = false;
      startAudio();
      report();
      return;
    }
    if (phase === 'playing') cue = true;
    playbackBlocked = false;
    if (!moving()) park = parked;
    pos = (at ?? pos) >= end() ? 0 : at ?? pos;
    after = null;
    begin('starting', true);
  }
  function halt(toRest: boolean, then: (() => void) | null = null, byHand = true) {
    if (phase === 'idle' && (parked || !toRest)) { then?.(); return; }
    if (phase === 'playing' && !audio.paused) pos = audio.currentTime;
    park = toRest;
    after = then;
    begin('stopping', byHand);
  }
  // A start that is reversed goes back to where it came from. A stop that is reversed lands again.
  const toggle = () => { if (live()) halt(phase === 'starting' && park); else play(); };
  const status = () => failed ? `Couldn't load ${what()}`
    : playbackBlocked ? 'Tap Play to allow audio'
    : phase === 'starting' ? 'Starting'
    : phase === 'stopping' ? (park ? 'Stopping' : 'Paused')
    : phase === 'idle' ? (parked ? 'Stopped' : 'Paused')
    : !single() && pos < LEAD - 0.5 ? 'Lead-in groove' : pos >= end() ? 'Run-out groove' : 'Playing';

  const end = () => single() ? tracks()[0][1] : length(side);
  const endRadius = () => R_LEAD - 0.088 * Math.min(1, end() / 1200);
  function groove(at: number) {
    const total = end(), last = endRadius();
    return at <= total ? R_LEAD - (R_LEAD - last) * at / total : last - (last - R_LOCK) * Math.min(1, (at - total) / RUNOUT);
  }
  const track = () => trackAt(phase === 'playing' && !audio.paused ? audio.currentTime : pos);

  function fly(disc: Disc, parent: THREE.Object3D, at: THREE.Vector3, quat: THREE.Quaternion, dur: number, done?: () => void, arc = 0.08) {
    const from = disc.node.getWorldPosition(new THREE.Vector3()), fromQ = disc.node.getWorldQuaternion(new THREE.Quaternion());
    ctx.model.attach(disc.node);
    flights.set(disc, { disc, parent, pos: at.clone(), quat: quat.clone(), from, fromQ, t: 0, dur, arc, done });
    wake();
  }
  const setWorld = (object: THREE.Object3D, at: THREE.Vector3, quat: THREE.Quaternion) => {
    object.parent!.updateWorldMatrix(true, false);
    new THREE.Matrix4().compose(at, quat, new THREE.Vector3(1, 1, 1)).premultiply(object.parent!.matrixWorld.clone().invert()).decompose(object.position, object.quaternion, object.scale);
  };
  // Takes disc off the platter at once, if it is the one there: the arm goes to its rest and the motor stops.
  const unload = (disc: Disc | Single) => {
    if (onDeck !== disc) return;
    onDeck = null;
    phase = 'idle';
    parked = true;
    after = null;
    if (motor) { press(caps.start); motor = false; }
    speakers.fade(false);
    report();
  };
  const shelve = (disc: Disc, instant = false) => {
    unload(disc);
    if (held === disc) { held = null; ctx.carry(false); }
    fly(disc, disc.parent, disc.pos, disc.quat, instant ? 0 : 0.7, () => { if (!isLp(onDeck) && record) record.visible = true; });
  };
  const takeOff = (disc: Disc | Single) => { if (isLp(disc)) shelve(disc); else unload(disc); };
  function place(disc: Disc, fromHands = exploring, startPlaying = true) {
    if (held === disc) { held = null; ctx.carry(false); }
    if (onDeck && onDeck !== disc) takeOff(onDeck);
    onDeck = disc;
    speakers.connect();
    if (record) record.visible = false;
    load(disc.sides[0], startPlaying);
    if (fromHands) ctx.gesture('place');
    fly(disc, holder, HOVER, upFor(side), fromHands ? 0.55 : 0.35, () => {
      fly(disc, holder, ZERO, upFor(side), fromHands ? 0.4 : 0.2, () => { if (startPlaying) play(0); else report(); }, 0);
    }, fromHands ? 0.02 : 0.06);
  }
  // A single goes on when the visitor chooses it, in the HUD or by a use of the empty deck, and it plays then. One that is not among the singles is no choice.
  // Nothing of its file is fetched before the needle is down: the source is set here without preload, and play() of the audio asks for it.
  function putOn(next: Single | undefined) {
    if (!next) return;
    if (onDeck === next && !failed) { play(0); return; }
    if (onDeck && onDeck !== next) takeOff(onDeck);
    onDeck = next;
    speakers.connect();
    failed = false;
    audio.preload = 'none';
    audio.src = next.url;
    play(0);
  }
  function pick(disc: Disc) {
    if (disc === onDeck) return `LP ${disc.n} is on the turntable`;
    if (disc === held) { shelve(disc); return `LP ${disc.n} · back on the ledge`; }
    if (!exploring) { place(disc); return `LP ${disc.n} · side ${disc.sides[0]} on the platter`; }
    if (held) shelve(held);
    const body = ctx.carry(true);
    if (!body) { place(disc); return `LP ${disc.n} · side ${disc.sides[0]} on the platter`; }
    held = disc;
    fly(disc, body, CARRY, IDENTITY, 0.45, () => { if (held === disc && deck) ctx.walkTo(deck); });
    return `LP ${disc.n} · taking it to the turntable`;
  }
  function flip() {
    const disc = onDeck;
    // A single has one side.
    if (!isLp(disc) || flights.has(disc)) return;
    const next = disc.sides[disc.sides[0] === side ? 1 : 0];
    halt(true, () => {
      load(next);
      ctx.gesture('place');
      fly(disc, holder, HOVER.clone().setY(0.1), disc.node.quaternion, 0.35, () => fly(disc, holder, HOVER, upFor(next), 0.45, () => fly(disc, holder, ZERO, upFor(next), 0.35, () => play(0), 0), 0), 0);
    });
  }
  // Previous goes to the start of the track first, as players do. A track that is chosen plays.
  function skip(by: -1 | 1) {
    const s = offsets(), at = phase === 'playing' && !audio.paused ? audio.currentTime : pos, i = trackAt(at);
    const to = by < 0 && (at - s[i] > 3 || !i) ? i : i + by;
    if (to < s.length) play(Math.max(0, s[to] - 0.3));
  }
  function seekTo(at: number) {
    if (live()) play(at);
    else { pos = at; report(); ctx.start(); }
  }

  const trackAt = (at: number) => { const s = offsets(); let i = 0; while (i + 1 < s.length && at >= s[i + 1] - 0.5) i++; return i; };
  const lyrics = new Map<string, Lyrics | null>();
  const silent = { line: null as Line | null, sung: 0, key: '', at: 0, lineEnd: 0 };
  function lyricLine() {
    if (!onDeck || single() || phase !== 'playing' || audio.paused || failed) return silent;
    const at = audio.currentTime, i = trackAt(at), t = at - starts(side)[i];
    if (t < 0 || t > SIDES[side][i][1]) return silent;
    const code = `${side}${i + 1}`;
    if (!lyrics.has(code)) {
      lyrics.set(code, null);
      const controller = new AbortController();
      lyricRequests.add(controller);
      fetch(new URL(`media/vinyl/lyrics/${code}.lrc`, ctx.base), { signal: controller.signal })
        .then((response) => response.ok ? response.text() : response.status === 404 ? '' : Promise.reject(response.status))
        .then((text) => {
          if (disposed) return;
          const lines = /^\s*</.test(text) ? [] : parseLrc(text);
          if (lines.length) { lyrics.set(code, lines); ctx.start(); }
        })
        .catch(() => {
          if (disposed || controller.signal.aborted) return;
          const retry = window.setTimeout(() => { lyricRetries.delete(retry); if (!disposed) lyrics.delete(code); }, 15000);
          lyricRetries.add(retry);
        })
        .finally(() => lyricRequests.delete(controller));
    }
    const lines = lyrics.get(code), line = lines ? lineAtTime(lines, t) : null;
    return line?.text ? { line, sung: wordsSung(line, t), key: `${code}:${line.t}`, at: t, lineEnd: line.end } : silent;
  }
  const lyricWords = () => { const { line, sung, key, at, lineEnd } = lyricLine(); return { line: line?.text ?? '', words: line?.words ?? [], sung, lyricKey: key, lyricAt: at, wordTimes: line?.times ?? [], lineEnd }; };
  // What plays, in the words that the studio HUD and the page badge both show.
  const playingNow = () => {
    const at = phase === 'playing' && !audio.paused ? audio.currentTime : pos, i = trackAt(at), list = tracks(), [title, dur] = list[i];
    return { title, where: single() ? ORIGINAL : `${ALBUM} · Side ${side} · Track ${i + 1} of ${list.length}`, status: status(), cur: THREE.MathUtils.clamp(at - offsets()[i], 0, dur), dur };
  };
  function report() {
    if (!onDeck) { ctx.reportVinyl(null); return; }
    ctx.reportVinyl({ ...playingNow(), playing: live(), muted: speakers.state.muted, ...lyricWords() });
  }
  function startAudio() {
    if (disposed || playbackBlocked || playPending || !audio.paused || phase !== 'playing') return;
    if (Math.abs(audio.currentTime - pos) > 0.25) audio.currentTime = pos;
    playPending = true;
    const attempt = ++playAttempt;
    let request: Promise<void>;
    try { request = audio.play(); }
    catch { playbackBlocked = true; playPending = false; report(); ctx.start(); return; }
    void request.then(() => {
      if (disposed || attempt !== playAttempt) return;
      playPending = false;
      playbackBlocked = false;
      report();
      ctx.start();
    }, () => {
      if (disposed || attempt !== playAttempt) return;
      playPending = false;
      playbackBlocked = true;
      report();
      ctx.start();
    });
  }
  for (const type of ['play', 'pause', 'timeupdate', 'seeked', 'emptied', 'loadstart']) audio.addEventListener(type, report);
  // The needle is the only thing that moves. Each step of the room, and the pump when the room does not draw, calls this.
  function tick(dt: number, animate: boolean) {
    ticked = performance.now();
    for (const flight of flights.values()) {
      flight.t = animate && flight.dur > 0 ? Math.min(1, flight.t + dt / flight.dur) : 1;
      const e = smooth(flight.t);
      flight.parent.updateWorldMatrix(true, false);
      const goal = flight.pos.clone().applyMatrix4(flight.parent.matrixWorld);
      const goalQ = flight.parent.getWorldQuaternion(new THREE.Quaternion()).multiply(flight.quat);
      setWorld(flight.disc.node, flight.from.clone().lerp(goal, e).setY(THREE.MathUtils.lerp(flight.from.y, goal.y, e) + Math.sin(Math.PI * e) * flight.arc), flight.fromQ.clone().slerp(goalQ, e));
      if (flight.t >= 1) {
        flights.delete(flight.disc);
        flight.parent.add(flight.disc.node);
        flight.disc.node.position.copy(flight.pos);
        flight.disc.node.quaternion.copy(flight.quat);
        flight.disc.node.scale.setScalar(1);
        flight.done?.();
      }
    }
    tapped += dt;
    if (phase === 'starting') startFor += dt;
    if (phase === 'starting' && tapped >= TAP) {
      if (!power) { press(caps.power); power = true; tapped = 0; }
      else if (!motor) { press(caps.start); motor = true; tapped = 0; }
    }
    const ready = phase !== 'starting' || (power && motor);
    const rest = phase === 'stopping' ? park : phase === 'idle' && parked;
    const goal = rest ? 0 : angleFor(groove(pos));
    const there = Math.abs(swing.x - goal) < 0.004;
    const down = there && !cue && (rest || live());
    const target = power && motor ? rpm : 0;
    if (!animate) {
      spin.x = target;
      if (ready) { lift.x = down ? 0 : 1; swing.x = goal; }
      spin.v = lift.v = swing.v = 0;
    } else {
      glide(spin, target, SPIN, dt);
      // The arm waits on its rest until the platter turns, and it travels only when the cue lever holds it up.
      if (ready) glide(lift, down ? 0 : 1, down ? DOWN : UP, dt);
      if (ready && (there || lift.x > 0.9)) glide(swing, goal, ARM, dt);
    }
    if (lift.x > 0.9) cue = false;

    if (phase === 'starting' && ready && down && lift.x < 0.02) {
      phase = 'playing';
      parked = false;
      took = startFor;
      if (Math.abs(audio.currentTime - pos) > 0.25) audio.currentTime = pos;
      if (!audio.paused) speakers.fade(true);
      report();
    } else if (phase === 'stopping' && there && (park ? lift.x < 0.02 : lift.x > 0.98)) {
      if (park && motor) { press(caps.start); motor = false; }
      phase = 'idle';
      parked = park;
      const then = after;
      after = null;
      then?.();
      report();
    }

    // The song of a single is over, by its length or because its file ended: the arm goes back to its rest. Without this, play() on the ended file would begin it again.
    if (phase === 'playing' && single() && (audio.ended || pos >= end())) { pos = end(); halt(true, null, false); }
    if (phase === 'playing' && onDeck) {
      const audible = spin.x > 2.5 && pos < end() && !failed;
      if (audible) {
        const rate = spin.x / (100 / 3);
        if (Math.abs(audio.playbackRate - rate) > 0.005) audio.playbackRate = rate;
        if (audio.paused) startAudio();
        else pos = Math.max(pos, audio.currentTime);
      } else {
        if (!audio.paused) audio.pause();
        if (!playbackBlocked && (pos >= end() || failed)) pos += dt * spin.x / (100 / 3);
      }
      quiet = 0;
    } else if (!audio.paused && (quiet += dt) >= FADE) audio.pause();

    lull = motor && audio.paused && !moving() && !flights.size ? lull + dt : 0;
    if (lull > STANDBY) halt(true, null, false);
  }

  ctx.shared.deck = {
    toggle,
    seek: (seconds) => seekTo(offsets()[track()] + seconds),
    skip,
    flip,
    mute: () => { speakers.mute(); report(); },
  };

  const make = <K extends keyof HTMLElementTagNameMap>(tag: K, into: Element, className = '', text = '') => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    into.append(node);
    return node;
  };
  // An icon button has its name in aria-label and title. A text button has it as text.
  const button = (into: Element, act: string, label: string, drawn?: keyof typeof DECK_ICONS) => {
    const node = make('button', into, drawn ? 'vinyl-btn' : 'deck-hud-text', drawn ? '' : label);
    node.type = 'button';
    node.dataset.deck = act;
    if (drawn) { node.innerHTML = icon(drawn); node.setAttribute('aria-label', label); node.title = label; }
    return node;
  };
  const range = (into: Element, act: string, max: number, step: number, label?: string) => {
    const node = make('input', into, 'vinyl-range');
    node.type = 'range';
    node.dataset.deck = act;
    node.min = '0';
    node.max = String(max);
    node.step = String(step);
    if (label) node.setAttribute('aria-label', label);
    return node;
  };
  const slide = (node: HTMLInputElement, value: number, max: number, text: string) => {
    if (Number(node.max) !== max) node.max = String(max);
    if (Math.abs(node.valueAsNumber - value) >= Number(node.step) / 2) node.value = String(value);
    const fill = `${(max ? value / max * 100 : 0).toFixed(1)}%`;
    if (node.style.getPropertyValue('--track-progress') !== fill) node.style.setProperty('--track-progress', fill);
    put(node, 'aria-valuetext', text);
  };

  // The HUD is built one time. syncHud() changes text and attributes only, so focus and transitions survive every state change.
  const hud = make('section', ctx.stage, 'deck-hud');
  hud.setAttribute('role', 'group');
  hud.setAttribute('aria-label', 'Record player');
  hud.hidden = true;
  const nowBox = make('div', hud, 'deck-hud-now');
  const titleText = make('strong', nowBox), whereText = make('span', nowBox);
  const statusText = make('span', nowBox, 'deck-hud-status');
  button(hud, 'done', 'Close the player', 'close').classList.add('deck-hud-close');
  const scrub = make('div', hud, 'deck-hud-scrub');
  const curText = make('span', scrub, 'vinyl-time');
  const seekRange = range(scrub, 'seek', 1, 0.1, 'Seek');
  const durText = make('span', scrub, 'vinyl-time');
  const transport = make('div', hud, 'deck-hud-transport');
  button(transport, 'prev', 'Previous track', 'prev');
  const playButton = button(transport, 'play', 'Play', 'play');
  playButton.classList.add('vinyl-play');
  const nextButton = button(transport, 'next', 'Next track', 'next');
  const tools = make('div', hud, 'deck-hud-tools');
  const flipButton = button(tools, 'flip', 'Flip the record', 'flip');
  const muteButton = button(tools, 'mute', 'Mute', 'volume');
  const volumeRange = range(tools, 'volume', 1, 0.05, 'Volume');
  const moreButton = button(tools, 'more', 'Deck controls', 'more');
  const more = make('div', hud, 'deck-hud-more');
  more.id = 'deck-hud-more';
  more.hidden = true;
  moreButton.setAttribute('aria-controls', more.id);
  const trackRow = make('div', more, 'deck-hud-row');
  trackRow.setAttribute('role', 'group');
  trackRow.setAttribute('aria-label', 'Tracks on this side');
  const trackButtons = [0, 1, 2].map((i) => button(trackRow, `track-${i}`, ' '));
  // The row of the singles: out of sight until the visitor has one. Its buttons are made anew only when the claimed records change, which is on the mainland, away from the HUD.
  const recordRow = make('div', more, 'deck-hud-row');
  recordRow.setAttribute('role', 'group');
  recordRow.setAttribute('aria-label', 'Records from the mainland');
  recordRow.hidden = true;
  let recordButtons: HTMLButtonElement[] = [], offered: readonly ClaimedRecord[] | undefined;
  function syncRecords() {
    if (ctx.shared.records === offered) return;
    offered = ctx.shared.records;
    // The single on the platter stays the same object, so it stays the one that plays.
    singles = (offered ?? []).map(({ id, song, title, seconds }) => singles.find((entry) => entry.id === id) ?? { id, url: new URL(`media/records/${song}.m4a`, ctx.base).href, tracks: [[title, seconds]] });
    recordRow.replaceChildren();
    recordButtons = singles.map(({ id, tracks: [[title]] }) => button(recordRow, `record-${id}`, title));
    recordRow.hidden = !singles.length;
  }
  const deckRow = make('div', more, 'deck-hud-row');
  const powerButton = button(deckRow, 'power', 'Power');
  const speedButtons = { 33: button(deckRow, '33', '33⅓ rpm'), 45: button(deckRow, '45', '45 rpm') };
  const cueButton = button(deckRow, 'cue', 'Lift the needle');
  const shelveButton = button(deckRow, 'shelve', 'Return the record to the ledge');
  const ampRow = make('div', more, 'deck-hud-row');
  const knob = (act: 'bass' | 'treble', label: string) => {
    const box = make('label', ampRow, 'deck-hud-knob');
    make('span', box, '', label);
    return [range(box, act, 1, 0.05), make('output', box, 'vinyl-time')] as const;
  };
  const [bassRange, bassText] = knob('bass', 'Bass'), [trebleRange, trebleText] = knob('treble', 'Treble');
  let openNear: string | undefined;
  // A fresh HUD opens with every control showing; the more button only collapses it.
  const openHud = () => { if (openNear === undefined) more.hidden = false; openNear = ctx.host.dataset.roomNear ?? ''; };
  const closeHud = () => {
    openNear = undefined;
    if (hud.contains(document.activeElement)) ctx.stage.focus({ preventScroll: true });
    hud.hidden = more.hidden = true;
    delete ctx.stage.dataset.deck;
  };
  function syncHud() {
    const now = playingNow(), sp = speakers.state, i = track(), list = tracks(), one = single();
    say(titleText, now.title);
    say(whereText, now.where);
    say(statusText, now.status);
    say(curText, clock(now.cur));
    say(durText, clock(now.dur));
    slide(seekRange, Math.round(now.cur * 10) / 10, now.dur, `${clock(now.cur)} of ${clock(now.dur)}`);
    put(playButton, 'aria-label', live() ? 'Pause' : 'Play');
    put(playButton, 'title', live() ? 'Pause' : 'Play');
    put(playButton.querySelector('path')!, 'd', DECK_ICONS[live() ? 'pause' : 'play']);
    put(muteButton.querySelector('path')!, 'd', DECK_ICONS[sp.muted ? 'muted' : 'volume']);
    put(muteButton, 'aria-pressed', String(sp.muted));
    put(nextButton, 'aria-disabled', String(i === list.length - 1));
    put(flipButton, 'aria-disabled', String(!!one));
    slide(volumeRange, sp.volume, 1, `${Math.round(sp.volume * 100)}%`);
    put(moreButton, 'aria-expanded', String(!more.hidden));
    put(moreButton, 'title', more.hidden ? 'Deck controls' : 'Collapse deck controls');
    put(moreButton.querySelector('path')!, 'd', DECK_ICONS[more.hidden ? 'more' : 'collapse']);
    trackButtons.forEach((node, n) => {
      const spare = n >= list.length;
      if (node.hidden !== spare) node.hidden = spare;
      if (spare) return;
      say(node, one ? list[n][0] : `${side}${n + 1} · ${list[n][0]}`);
      put(node, 'aria-current', String(n === i));
    });
    recordButtons.forEach((node, n) => put(node, 'aria-pressed', String(onDeck === singles[n])));
    say(shelveButton, one ? 'Take the record off' : 'Return the record to the ledge');
    put(powerButton, 'aria-pressed', String(power));
    for (const speed of [33, 45] as const) {
      put(speedButtons[speed], 'aria-pressed', String(rpm === speed));
      put(speedButtons[speed], 'aria-disabled', String(!power));
    }
    say(cueButton, live() ? 'Lift the needle' : 'Lower the needle');
    for (const [node, text, value] of [[bassRange, bassText, sp.bass], [trebleRange, trebleText, sp.treble]] as const) {
      const db = Math.round((value - 0.5) * 24), label = `${db > 0 ? '+' : ''}${db} dB`;
      slide(node, value, 1, label);
      say(text, label);
    }
    const flag = more.hidden ? '' : 'more';
    if (ctx.stage.dataset.deck !== flag) ctx.stage.dataset.deck = flag;
    if (hud.hidden) hud.hidden = false;
  }
  hud.addEventListener('click', (event) => {
    const control = (event.target as Element).closest<HTMLElement>('button[data-deck]');
    if (!control || control.getAttribute('aria-disabled') === 'true') return;
    const act = control.dataset.deck!;
    if (act === 'done') closeHud();
    else if (act === 'more') more.hidden = !more.hidden;
    else if (act.startsWith('record-')) putOn(singles.find(({ id }) => act === `record-${id}`));
    else if (!onDeck) return;
    else if (act === 'play' || act === 'cue') toggle();
    else if (act === 'prev' || act === 'next') skip(act === 'prev' ? -1 : 1);
    else if (act === 'flip') flip();
    else if (act === 'mute') speakers.mute();
    else if (act === 'power') {
      hand = 0.6;
      if (power) halt(true, () => { press(caps.power); power = false; });
      else { press(caps.power); power = true; }
    } else if (act === '33' || act === '45') { hand = 0.6; press(caps[act]); rpm = act === '33' ? 33 : 45; }
    else if (act.startsWith('track-')) { const at = offsets()[Number(act.slice(6))]; if (at !== undefined) play(Math.max(0, at - 0.3)); }
    else if (act === 'shelve') { const disc = onDeck; halt(true, () => takeOff(disc)); }
    ctx.start();
    report();
  });
  hud.addEventListener('input', (event) => {
    const control = event.target as HTMLInputElement, act = control.dataset.deck;
    if (!onDeck) return;
    if (act === 'seek') seekTo(offsets()[track()] + control.valueAsNumber);
    else if (act === 'volume' || act === 'bass' || act === 'treble') speakers.nudge(act, control.valueAsNumber - speakers.state[act]);
    ctx.start();
    report();
  });
  const onEscape = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || hud.hidden) return;
    event.stopImmediatePropagation();
    closeHud();
  };
  window.addEventListener('keydown', onEscape, true);

  const canvas = ctx.renderer.domElement;
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0));
  let drag: { disc: Disc; id: number; x: number; y: number; moved: boolean; snap: boolean } | null = null, swallow = false;
  const aim = (event: PointerEvent) => {
    const rect = canvas.getBoundingClientRect();
    ndc.set((event.clientX - rect.left) / rect.width * 2 - 1, 1 - (event.clientY - rect.top) / rect.height * 2);
    ray.setFromCamera(ndc, ctx.camera);
  };
  const onDown = (event: PointerEvent) => {
    if (!exploring || event.button !== 0 || drag || ctx.host.dataset.roomActivity) return;
    aim(event);
    const free = discs.filter((disc) => disc !== onDeck && disc !== held && !flights.has(disc));
    const hit = ray.intersectObjects(free.map((disc) => disc.node), true)[0];
    const disc = hit && free.find((entry) => { let part: THREE.Object3D | null = hit.object; while (part && part !== entry.node) part = part.parent; return !!part; });
    if (!disc) return;
    event.stopImmediatePropagation();
    try { canvas.setPointerCapture(event.pointerId); } catch {}
    drag = { disc, id: event.pointerId, x: event.clientX, y: event.clientY, moved: false, snap: false };
  };
  const onMove = (event: PointerEvent) => {
    if (!drag || event.pointerId !== drag.id) return;
    event.stopImmediatePropagation();
    if (!drag.moved && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 6) return;
    if (!drag.moved) { drag.moved = true; ctx.model.attach(drag.disc.node); }
    aim(event);
    const center = holder.getWorldPosition(new THREE.Vector3());
    plane.constant = -(center.y + 0.06);
    const point = ray.ray.intersectPlane(plane, new THREE.Vector3());
    if (!point) return;
    drag.snap = Math.hypot(point.x - center.x, point.z - center.z) < 0.24;
    const quat = holder.getWorldQuaternion(new THREE.Quaternion()).multiply(upFor(drag.disc.sides[0]));
    setWorld(drag.disc.node, drag.snap ? center.setY(center.y + 0.06) : point, quat);
    ctx.host.style.cursor = 'grabbing';
    ctx.start();
  };
  const onUp = (event: PointerEvent) => {
    if (!drag || event.pointerId !== drag.id) return;
    event.stopImmediatePropagation();
    try { canvas.releasePointerCapture(event.pointerId); } catch {}
    const { disc, moved, snap } = drag;
    drag = null;
    ctx.host.style.cursor = '';
    if (!moved) return;
    swallow = true;
    if (snap) { place(disc, false); openHud(); } else shelve(disc);
  };
  const onClick = (event: MouseEvent) => { if (swallow) { swallow = false; event.stopImmediatePropagation(); } };
  canvas.addEventListener('pointerdown', onDown, true);
  canvas.addEventListener('pointermove', onMove, true);
  canvas.addEventListener('pointerup', onUp, true);
  canvas.addEventListener('pointercancel', onUp, true);
  canvas.addEventListener('click', onClick, true);

  const sideOf = (disc: Disc) => onDeck === disc ? side : disc.sides[0];
  if (deck) ctx.addTarget({
    object: deck,
    label: DECK,
    detail: 'Record player',
    zone: 2,
    hover: () => held ? 'Record player · put the record on' : !onDeck ? 'Record player · no record on the platter' : `Record player · ${tracks()[track()][0]} · ${status().toLowerCase()}`,
    action: () => held ? 'Put the record on' : !onDeck ? (newest() ? `Play ${newest().tracks[0][0]}` : 'Check the platter') : live() ? 'Pause' : `Play ${what()}`,
    // The deck holds the hand of the character itself (ctx.reach) for as long as a sequence runs. A gesture here would be a second arm motion.
    gesture: () => held || onDeck ? null : 'inspect',
    use: () => {
      if (held) { const disc = held; place(disc); panelSoon = exploring; return `LP ${disc.n} · side ${disc.sides[0]} on the platter`; }
      if (!onDeck) {
        // The newest single the visitor has, if any: the use of the deck is the choice to play it.
        const next = newest();
        if (!next) return 'No record on the platter · take an Adele · 30 LP from the ledge';
        if (exploring) openHud();
        putOn(next);
        return `${next.tracks[0][0]} · on the platter`;
      }
      if (exploring) openHud();
      toggle();
      return `${single() ? what() : `Side ${side}`} · ${live() ? 'playing' : 'paused'}`;
    },
  });
  for (const disc of discs) ctx.addTarget({
    object: disc.node,
    label: `Adele · 30 · LP ${disc.n}`,
    detail: `Sides ${disc.sides.join(' / ')}`,
    hover: () => `Adele · 30 · LP ${disc.n} · ${disc === held ? 'in your hands' : `side ${sideOf(disc)} · drag it onto the turntable`}`,
    action: () => disc === held ? 'Put the record back' : `Take out LP ${disc.n}`,
    gesture: () => disc === onDeck ? null : 'press',
    use: () => pick(disc),
  });
  const jacket = node('Adele_30_Jacket');
  if (jacket) ctx.addTarget({ object: jacket, label: 'Adele · 30', detail: 'Columbia · 2021 · 2LP · 12 tracks · take out an LP to play it' });
  const first = discs.find((disc) => disc.n === 1);
  if (jacket && deck && first) ctx.shared.vinylTour = {
    shelf: jacket,
    deck,
    state() {
      if (held || onDeck && onDeck !== first) return 'occupied';
      if (flights.has(first) || phase === 'stopping') return 'moving';
      if (!onDeck) return 'empty';
      if (failed) return 'error';
      if (playbackBlocked) return 'blocked';
      if (!audio.paused && phase === 'playing') return 'playing';
      if (live()) return 'starting';
      return 'cued';
    },
    cue() {
      // Only cue when there is nothing to replace, and never start music from a route arrival.
      const state = ctx.shared.vinylTour?.state();
      if (state === 'empty') place(first, true, false);
      else if (!onDeck || onDeck !== first) return false;
      return true;
    },
    play() {
      if (onDeck !== first || held || flights.has(first)) return false;
      if (failed) { load(side, false); play(0); }
      else play();
      return true;
    },
  };

  const canvasSprite = document.createElement('canvas');
  canvasSprite.width = 1024;
  canvasSprite.height = 160;
  const context = canvasSprite.getContext('2d')!;
  const texture = new THREE.CanvasTexture(canvasSprite);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.SpriteMaterial({ map: texture, depthWrite: false, depthTest: false, transparent: true });
  const sprite = new THREE.Sprite(material);
  sprite.renderOrder = 10;
  sprite.scale.set(0.96, 0.15, 1);
  sprite.visible = false;
  sprite.raycast = () => {};
  ctx.world.add(sprite);
  const origin = new THREE.Vector3();
  record?.getWorldPosition(origin);
  let lastLine: Line | null = null, lastSung = -1, since = 0, ledKey = '';
  const drawLine = (words: string[], sung: number) => {
    context.clearRect(0, 0, 1024, 160);
    const fit = (text: string[]) => { let size = 56; context.font = `600 ${size}px 'Hanken Grotesk', system-ui, sans-serif`; const wide = Math.max(...text.map((row) => context.measureText(row).width)); if (wide > 990) size = Math.floor(size * 990 / wide); context.font = `600 ${size}px 'Hanken Grotesk', system-ui, sans-serif`; return size; };
    let rows = [words];
    if (words.length > 1 && fit([words.join(' ')]) < 38) {
      const half = words.join(' ').length / 2;
      let cut = 1;
      while (cut < words.length - 1 && words.slice(0, cut + 1).join(' ').length <= half) cut++;
      rows = [words.slice(0, cut), words.slice(cut)];
    }
    const size = fit(rows.map((row) => row.join(' ')));
    const space = context.measureText(' ').width;
    context.textAlign = 'left';
    context.textBaseline = 'middle';
    context.shadowColor = `#${ctx.accent.getHexString()}`;
    let k = 0;
    rows.forEach((row, i) => {
      let x = 512 - context.measureText(row.join(' ')).width / 2;
      const y = 80 + (i - (rows.length - 1) / 2) * size * 1.15;
      for (const word of row) {
        const on = k++ < sung;
        context.fillStyle = on ? '#ffffff' : 'rgba(226, 230, 255, 0.4)';
        context.shadowBlur = on ? 18 : 0;
        context.fillText(word, x, y);
        x += context.measureText(word).width + space;
      }
    });
    texture.needsUpdate = true;
  };
  const leds: Partial<Record<keyof typeof ledNames, THREE.MeshStandardMaterial>> = {};

  return {
    ready() {
      speakers.ready();
      for (const [key, name] of Object.entries(ledNames) as [keyof typeof ledNames, string][]) {
        const mesh = node(name);
        if (mesh instanceof THREE.Mesh && mesh.material instanceof THREE.MeshStandardMaterial) leds[key] = mesh.material = mesh.material.clone();
      }
    },
    frame({ now: time, dt, animate, exploring: inside }) {
      exploring = inside;
      let busy = false;
      if (!exploring) panelSoon = false;
      if (!exploring && held) shelve(held, true);
      if (!exploring && openNear !== undefined) closeHud();
      syncRecords();

      for (const [cap, left] of pressed) {
        if (left - dt > 0) pressed.set(cap, left - dt);
        else { cap.position.z += 0.0012; pressed.delete(cap); }
        busy = true;
      }
      if (drag || flights.size) busy = true;
      if (panelSoon && !flights.size) { panelSoon = false; if (onDeck) openHud(); }

      tick(dt, animate);
      if (animate) {
        const turn = dt * spin.x * Math.PI / 30;
        holder.rotation.y -= turn;
        if (platter) platter.rotation.y -= turn;
      }
      if (spin.x > 0 || spin.v || lift.v || swing.v || moving()) busy = true;
      if (arm) arm.rotation.y = armRest + swing.x;
      if (armLift) armLift.rotation.x = -0.05 * lift.x;
      // The hand stays at the deck for the whole sequence, and only when the character stands there. It moves once from the buttons to the arm.
      const reach = exploring && ctx.host.dataset.roomNear === DECK && ((moving() && hands) || hand > 0)
        ? (!moving() ? reachSide ?? -1 : phase === 'starting' && !(power && motor) ? -1 : 1) : null;
      if (reach !== reachSide) ctx.reach(reachSide = reach);
      if (hand > 0) hand -= dt;
      const state = `${phase} ${runs} ${took.toFixed(2)}`;
      if (ctx.host.dataset.roomDeck !== state) ctx.host.dataset.roomDeck = state;
      ctx.shared.vinyl = !audio.paused;
      const nowPlaying = onDeck && !audio.paused ? `${single() ? 'Studio 808' : 'Adele'} · ${tracks()[track()][0]} · ${speakers.state.muted ? 'muted' : `volume ${Math.round(speakers.state.volume * 100)}%`}` : '';
      if (ctx.shared.nowPlaying !== nowPlaying) ctx.shared.nowPlaying = nowPlaying;
      if (speakers.frame(dt, animate, !audio.paused, exploring ? ctx.player.getWorldPosition(ear) : null)) busy = true;
      const tag = onDeck ? `${single()?.id ?? side} ${phase !== 'playing' || audio.paused ? 'stopped' : 'playing'}` : '';
      if (ctx.host.dataset.roomVinyl !== tag) ctx.host.dataset.roomVinyl = tag;

      const key = `${power}${rpm}`;
      if (key !== ledKey) {
        ledKey = key;
        for (const [name, led] of Object.entries(leds)) {
          const on = power && (name === 'power' || name === String(rpm));
          led.emissive.set(on ? 0xcfe6ff : 0x000000);
          led.emissiveIntensity = on ? 2.4 : 0;
        }
      }

      if (ctx.shared.vinyl) busy = true;
      const { line, sung } = lyricLine();
      const text = line?.text ?? '';
      ctx.shared.lyric = sung ? `${text}#${sung}` : text;
      if (ctx.host.dataset.roomLyric !== text) ctx.host.dataset.roomLyric = text;
      if (ctx.host.dataset.roomSung !== String(sung)) ctx.host.dataset.roomSung = String(sung);
      if (line !== lastLine || sung !== lastSung) report();
      if (line && line !== lastLine) { since = time; material.opacity = animate ? 0 : 1; }
      if (line && (line !== lastLine || sung !== lastSung)) drawLine(line.words, sung);
      lastLine = line;
      lastSung = sung;
      const fade = line ? 1 : 0;
      material.opacity = animate ? toward(material.opacity, fade, dt * 3) : fade;
      sprite.visible = material.opacity > 0.01;
      sprite.position.copy(origin);
      sprite.position.y += 0.2 + (animate ? Math.min((time - since) / 1000, 4) * 0.01 : 0);
      if (material.opacity !== fade) busy = true;

      if (openNear !== undefined && (!onDeck || ctx.host.dataset.roomNear !== openNear)) closeHud();
      if (openNear !== undefined && onDeck) syncHud();
      return busy;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      ctx.reach(null);
      window.removeEventListener('keydown', onEscape, true);
      canvas.removeEventListener('pointerdown', onDown, true);
      canvas.removeEventListener('pointermove', onMove, true);
      canvas.removeEventListener('pointerup', onUp, true);
      canvas.removeEventListener('pointercancel', onUp, true);
      canvas.removeEventListener('click', onClick, true);
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
      audio.removeEventListener('error', onAudioError);
      for (const type of ['play', 'pause', 'timeupdate', 'seeked', 'emptied', 'loadstart']) audio.removeEventListener(type, report);
      audio.removeEventListener('playing', onSound);
      playAttempt++;
      for (const request of lyricRequests) request.abort();
      lyricRequests.clear();
      for (const retry of lyricRetries) clearTimeout(retry);
      lyricRetries.clear();
      clearInterval(pump);
      delete ctx.shared.vinylTour;
      if (ctx.shared.deck) delete ctx.shared.deck;
      ctx.reportVinyl(null);
      ctx.shared.vinyl = false;
      ctx.shared.nowPlaying = '';
      speakers.dispose();
      closeHud();
      hud.remove();
      sprite.removeFromParent();
      texture.dispose();
      material.dispose();
      Object.values(leds).forEach((led) => led.dispose());
    },
  };
};
