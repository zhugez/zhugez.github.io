import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
// The .ts extensions let node load this module for scripts/check-rpg-fight.mjs.
import type { PlayFeature, RoomContext } from './room-feature.ts';
import { BENCH_REST, SIGN_SPOT } from './feature-garden.ts';
import { maxHp, openProgress, type BenchId } from './rpg/progress.ts';
import { createMainland, type CardContent } from './rpg/mainland.ts';
import { content } from './rpg/content.ts';
import { createErrands, journalOf, type ErrandCard } from './rpg/errands.ts';
import { createFight } from './rpg/fight.ts';
import { projectHitLabel } from './rpg/combat-view.ts';

const STATUS = { accepted: 'In progress', complete: 'Done · collect the record', claimed: 'Claimed' };

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

/** The steps of an errand. The mark is for the eye; a reader hears the words before each step. */
function stepList(steps: ErrandCard['steps']) {
  const list = el('ul', 'room-rpg-steps');
  for (const { text, done } of steps) {
    const item = el('li'), mark = el('span', 'room-rpg-mark', done ? '✓' : '○');
    mark.setAttribute('aria-hidden', 'true');
    item.append(mark, el('span', 'sr-only', done ? 'Done: ' : 'To do: '), text);
    list.append(item);
  }
  return list;
}

/** What a card shows under its text: a picture, a link that opens only when the visitor follows it, or an errand with its steps and its record sleeve. */
function cardExtra(content: CardContent | ErrandCard) {
  if ('errand' in content) {
    const errand = el('div', 'room-rpg-errand');
    errand.append(el('b', '', content.errand), stepList(content.steps));
    if (content.sleeve) errand.append(el('p', 'room-rpg-sleeve', `Record · ${content.sleeve}`));
    return errand;
  }
  if ('image' in content) {
    const image = document.createElement('img');
    image.className = 'room-rpg-art';
    image.src = content.image;
    image.alt = content.alt;
    image.decoding = 'async';
    return image;
  }
  const [text, href] = content.link;
  if (!/^(https?|mailto):/.test(href)) return null;
  const link = document.createElement('a');
  link.className = 'room-rpg-link';
  link.href = href;
  link.textContent = text;
  if (!href.startsWith('mailto:')) { link.target = '_blank'; link.rel = 'noopener'; }
  return link;
}

/** The RPG layer over the studio walk. Loaded on entering play mode only (room.ts enterExplore), so the embedded studio reads no save and loads no mainland. */
export function rpgFeature(ctx: RoomContext): PlayFeature {
  const store = openProgress(() => localStorage);
  // The deck plays the song of a claimed record (feature-turntable.ts). It reads no save and nothing of the RPG: it learns of the records here, and again after each quest action.
  const nameRecords = () => { ctx.shared.records = content.records.filter(({ id }) => store.progress.save.records.includes(id)); };
  nameRecords();
  const notice = document.createElement('p');
  notice.className = 'room-rpg-note';
  notice.setAttribute('role', 'status');
  // The live region changes only when saving starts or stops failing, so the warning is announced once, not on every rest or visit.
  let shown: boolean | undefined;
  const sync = () => {
    if (shown === store.persistent) return;
    shown = store.persistent;
    notice.hidden = shown;
    notice.textContent = shown ? '' : "Progress isn't being saved";
  };
  (ctx.stage.querySelector('.room-nav') ?? ctx.stage).append(notice);
  const rest = (bench: BenchId) => {
    const { hp, save } = store.dispatch({ type: 'rest', bench });
    sync();
    fight.rest();
    said.textContent = '';
    return `Rested · HP ${hp}/${maxHp(save.xp)} · ${store.persistent ? 'Progress saved' : 'Kept for this visit only'}`;
  };
  let disposed = false, hung = false;
  const posterUrl = new URL('media/wall/poster-break.webp', ctx.base).href;
  const mainland = createMainland(ctx, {
    seed: store.progress.save.seed, island: SIGN_SPOT, rest, card: cardExtra,
    read: (id) => errands.objective('inspect', id),
    zone(on) {
      // The print is fetched at the first crossing and hung once it is there: a failed fetch leaves the plain frame.
      if (on && !hung) {
        hung = true;
        new THREE.TextureLoader().load(posterUrl, (texture) => {
          if (disposed) { texture.dispose(); return; }
          texture.colorSpace = THREE.SRGBColorSpace;
          mainland.view.hang(texture);
          ctx.start();
        });
      }
      errands.zone(on);
      fight.zone(on);
      if (!on) said.textContent = '';
      drawFight();
    },
  });
  const models = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const errands = createErrands(ctx, mainland.view, {
    state: () => store.progress.save,
    dispatch(action) {
      const { save } = store.dispatch(action);
      sync();
      nameRecords();
      return save;
    },
    load: (giver) => models.loadAsync(new URL(`models/${giver}.glb`, ctx.base).href).then((gltf) => gltf.scene),
    posterUrl,
    card: cardExtra,
  });

  // The fight HUD, on the mainland only: the HP, the warning of a strike, the news of the fight, and two buttons at the right for touch.
  // Only the news is a live region: it speaks of low HP, a cleared clearing, a new level and a knock-out, never of a single hit.
  const hud = el('div', 'room-rpg-fight'), hpLine = el('p', 'room-rpg-hp'), hpText = el('span'), hpBar = el('i'), incoming = el('strong', 'room-rpg-incoming', 'Incoming'), said = el('p', 'room-rpg-say');
  hpBar.setAttribute('aria-hidden', 'true');
  said.setAttribute('role', 'status');
  hpLine.append(hpText, hpBar);
  hud.append(hpLine, incoming, said);
  const actions = el('div', 'room-rpg-actions'), attackButton = el('button', '', 'Pulse attack'), dodgeButton = el('button', '', 'Dodge');
  attackButton.type = dodgeButton.type = 'button';
  attackButton.addEventListener('click', () => fight.press('attack'));
  dodgeButton.addEventListener('click', () => fight.press('dodge'));
  actions.append(attackButton, dodgeButton);
  // The −1 of a hit, drawn over the canvas where it landed: for the eye only, one element for each label of the pool.
  const hits = el('div', 'room-rpg-hits'), ndc = new THREE.Vector3();
  hits.setAttribute('aria-hidden', 'true');
  hud.hidden = actions.hidden = hits.hidden = true;
  const help = ctx.stage.querySelector<HTMLDetailsElement>('.room-help'), card = ctx.stage.querySelector('.room-card');
  const keys = [['Pulse attack', 'J'], ['Dodge', 'K']].map(([name, key]) => {
    const row = el('div'), value = el('dd');
    value.append(el('kbd', '', key), ' on the mainland');
    row.append(el('dt', '', name), value);
    return row;
  });
  help?.querySelector('.room-help-keys')?.append(...keys);
  const fight = createFight(ctx, mainland, {
    save: () => store.progress.save,
    xp(amount) {
      store.dispatch({ type: 'xp', amount });
      sync();
    },
    open: () => document.hasFocus() && !document.hidden && ctx.stage.contains(document.activeElement) && journal.hidden && !help?.open && !card?.classList.contains('on'),
    // A knock-out with the garden bench saved ends on the island, where this HUD is out of sight: the card says it there.
    say: (text) => { if (mainland.active) said.textContent = text; else ctx.showCard('Encounter', text); },
    garden: BENCH_REST,
  });
  for (const label of fight.view.hitLabels) hits.append(el('span', '', label.text));
  function drawFight() {
    const state = fight.state;
    hud.hidden = actions.hidden = !state;
    // A pause takes the labels out of sight; the HP and the buttons stay.
    hits.hidden = !state || fight.suspended;
    if (!state) return;
    const { hp, maxHp: most } = state.player, text = `HP ${hp}/${most}`;
    if (hpText.textContent !== text) {
      hpText.textContent = text;
      hpBar.style.setProperty('--hp', String(hp / most));
    }
    incoming.hidden = !state.enemies.some((bug) => bug.phase === 'telegraph');
    if (hits.hidden) return;
    const { clientWidth, clientHeight } = ctx.renderer.domElement, still = ctx.still();
    fight.view.hitLabels.forEach((label, i) => {
      const node = hits.children[i] as HTMLElement, on = projectHitLabel(label, ctx.camera, still, ndc);
      node.hidden = !on;
      if (on) node.style.translate = `${((ndc.x + 1) * clientWidth / 2).toFixed(1)}px ${((1 - ndc.y) * clientHeight / 2).toFixed(1)}px`;
    });
  }
  // The play resumes when the window has the focus again or the help closes: the frame loop of the studio does the rest.
  window.addEventListener('focus', ctx.start);
  help?.addEventListener('toggle', ctx.start);
  ctx.stage.querySelector('.room-nav')?.append(hud);
  ctx.stage.append(hits, actions);

  // The journal: a button in the row of the stage controls and a panel under it. Esc closes it through back().
  const journalButton = el('button');
  journalButton.type = 'button';
  journalButton.dataset.journal = '';
  journalButton.setAttribute('aria-expanded', 'false');
  journalButton.innerHTML = '<span>Journal</span><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M6 4.5h11a1.5 1.5 0 0 1 1.5 1.5v13.5H7.5A1.5 1.5 0 0 1 6 18zM6 18a1.5 1.5 0 0 1 1.5-1.5h11M9.5 8.5h5.5"/></svg>';
  const journal = el('section', 'room-journal');
  journal.setAttribute('aria-label', 'Journal');
  journal.hidden = true;
  function renderJournal() {
    const data = journalOf(store.progress.save), head = el('header'), close = el('button', '', 'Close');
    close.type = 'button';
    close.dataset.close = '';
    head.append(el('h2', '', 'Journal'), close);
    const next = data.toNext === null ? 'Top level' : `${data.toNext} XP to level ${data.level + 1}`;
    const parts: Node[] = [head, el('p', 'room-journal-stats', `Level ${data.level} · ${data.xp} XP · ${next} · Max HP ${data.maxHp}`), el('h3', '', 'Errands')];
    if (!data.errands.length) parts.push(el('p', '', 'No errands yet. Encore waits by the gallery on the mainland.'));
    for (const errand of data.errands) parts.push(el('h4', '', errand.title), el('p', '', `${errand.from} · ${STATUS[errand.status]}`), stepList(errand.steps));
    parts.push(el('h3', '', 'Records'));
    if (!data.records.length) parts.push(el('p', '', 'No records yet. A mascot hands one over for each errand.'));
    for (const record of data.records) parts.push(el('p', 'room-rpg-sleeve', `${record.name} · “${record.song}” · plays on the turntable in the studio`));
    const toggle = el('label', 'room-rpg-peaceful'), box = el('input');
    box.type = 'checkbox';
    box.checked = store.progress.save.peaceful;
    toggle.append(box, 'Peaceful mode · the bugs leave you alone');
    parts.push(el('h3', '', 'Encounters'), toggle);
    journal.replaceChildren(...parts);
  }
  journal.addEventListener('change', (event) => {
    if (!(event.target instanceof HTMLInputElement)) return;
    store.dispatch({ type: 'peaceful', on: event.target.checked });
    sync();
  });
  /** Opens or closes the journal. True when that changed anything. Focus goes to its Close button, and back to the Journal button unless play mode ends. While it is open the play is paused: the fight runs no tick, and step() below keeps the island walk still. */
  function setJournal(open: boolean, refocus = true) {
    if (open === !journal.hidden) return false;
    if (open) renderJournal();
    journal.hidden = !open;
    journalButton.setAttribute('aria-expanded', String(open));
    if (open) journal.querySelector('button')?.focus({ preventScroll: true });
    else if (refocus) journalButton.focus({ preventScroll: true });
    ctx.start();
    return true;
  }
  journalButton.addEventListener('click', () => setJournal(!!journal.hidden));
  journal.addEventListener('click', (event) => { if ((event.target as Element).closest('[data-close]')) setJournal(false); });
  ctx.stage.querySelector('.room-hud-actions [data-exit]')?.before(journalButton);
  ctx.stage.querySelector('.room-hud')?.append(journal);

  const seat = ctx.scene.getObjectByName('garden_bench');
  if (seat) ctx.addTarget({ object: seat, label: 'Garden bench', action: () => 'Rest on the bench', gesture: () => 'stretch', use: () => rest('garden') });
  const sign = ctx.scene.getObjectByName('garden_sign');
  if (sign) ctx.addTarget({
    object: sign,
    label: 'Signpost · Mainland',
    action: () => 'Cross to the mainland',
    use: () => mainland.cross() ? 'You are on the mainland. The trail leads to the gallery, the workshop and the lighthouse.' : 'The crossing is not ready yet.',
  });
  return {
    enter() {
      sync();
      // A new visit begins with full HP, before the crossing places the character. A crossing within a visit keeps the HP it had.
      fight.refill();
      const { bench } = store.progress.save;
      // A save that names an unknown bench starts in the room, not wherever the last visit ended.
      if (!store.resume) { if (store.status === 'saved') ctx.spawn(...ctx.home()); }
      else if (bench === 'garden') ctx.spawn(...BENCH_REST);
      // spawn refuses once the character has moved since it entered play mode. Then it stays on the island.
      else if (ctx.spawn(...SIGN_SPOT)) mainland.cross(bench);
    },
    // Leaving play mode on the mainland puts the character back in the room. The next visit resumes at the saved bench.
    exit() {
      setJournal(false, false);
      mainland.leave(ctx.home());
    },
    frame(info) {
      const more = mainland.frame(), busy = fight.frame();
      drawFight();
      // While the play is paused the mascots stand still, and no model of one is asked for.
      return (mainland.active && !fight.suspended && errands.frame(info)) || more || busy;
    },
    back: () => setJournal(false),
    modal: () => !journal.hidden,
    step(dt, vx, vz, speed, facing) {
      const walks = fight.step(dt, vx, vz, speed, facing);
      if (walks !== null || journal.hidden) return walks;
      // On the island the fight has no say, and the open journal pauses the play all the same: the room moves nothing, and a route waits.
      if (vx || vz) ctx.clearInput();
      return false;
    },
    key: fight.key,
    pause: fight.pause,
    dispose() {
      disposed = true;
      window.removeEventListener('focus', ctx.start);
      help?.removeEventListener('toggle', ctx.start);
      mainland.dispose();
      errands.dispose();
      fight.dispose();
      for (const node of [notice, journalButton, journal, hud, actions, hits, ...keys]) node.remove();
    },
  };
}
