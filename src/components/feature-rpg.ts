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
import { createCues } from './rpg/cues.ts';
import { pressPulsePointer, releasePulsePointer } from './room-pulse-input.ts';
import { graphicsNames, loadPlayPreferences, nextGraphics, savePlayPreferences } from './rpg/preferences.ts';
import { createWardrobe } from './rpg/wardrobe.ts';
import { mantle } from './rpg/guardians.ts';
import { rectDistance } from './collide.ts';
import { DUMMY, TRAIL, TRAIL_WIDTH } from './rpg/world.ts';
import { weaponNames } from './rpg/loadout.ts';
import { arts, beatAt, comboLinks, KITS, SLOTS, DODGE_TICKS, GUARD_WINDOW, GUARD_COOLDOWN, TAE_COMBO, RECOIL, TICK } from './rpg/combat.ts';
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
  const preferences = loadPlayPreferences(() => localStorage);
  const writePreferences = () => savePlayPreferences(() => localStorage, preferences);
  ctx.shared.graphics = preferences.graphics;
  const cues = createCues(ctx.base);
  if (!preferences.sound) cues.enable(false);
  const cloak = mantle(), wardrobe = createWardrobe(ctx, cloak.mesh);
  const details: THREE.Object3D[] = [];
  ctx.player.traverse((node) => {
    if (node instanceof THREE.Mesh && (/^pendant_chain|^code_pendant|^pendant_mark/.test(node.name) || node.name.endsWith('_outline'))) details.push(node);
  });
  let facingLast = 0, lastStep = 0;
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
      wardrobe.zone(on);
      if (on) {
        cues.prepare();
        facingLast = ctx.player.rotation.y;
        cloak.wind.set(0,0,0);
      }
      for (const node of details) node.visible = !on;
      fight.zone(on);
      ctx.shared.action = undefined;
      ctx.shared.track = on ? mainland.view.track : undefined;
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
  const equipped = () => ctx.shared.weapon ?? 'unarmed';
  const actions = el('div', 'room-rpg-actions'), attackButton = el('button', '', KITS[equipped()].pulse), dodgeButton = el('button', '', 'Dodge');
  const guardButton = el('button', 'art-guard', 'Block');
  guardButton.type = attackButton.type = dodgeButton.type = 'button';
  guardButton.dataset.key = 'L';
  guardButton.setAttribute('aria-keyshortcuts', 'L');
  guardButton.setAttribute('aria-label', 'Makgi · Block · L');
  guardButton.title = 'Makgi · Block just before the incoming hit, then press J to counter.';
  guardButton.addEventListener('click', () => fight.press('guard'));
  attackButton.addEventListener('click', (event) => { if (!event.detail) fight.press('attack'); });
  dodgeButton.addEventListener('click', () => fight.press('dodge'));
  attackButton.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || !mainland.active || !journal.hidden) return;
    if (!pressPulsePointer(ctx.shared, event.pointerId)) return;
    try { attackButton.setPointerCapture(event.pointerId); }
    catch { releasePulsePointer(ctx.shared, event.pointerId); }
    fight.press('attack');
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
    attackButton.addEventListener(type, (event) => releasePulsePointer(ctx.shared, event.pointerId));
  }
  actions.append(attackButton, dodgeButton, guardButton);
  attackButton.dataset.key = 'J';
  dodgeButton.dataset.key = 'K';
  attackButton.setAttribute('aria-keyshortcuts', 'J');
  dodgeButton.setAttribute('aria-keyshortcuts', 'K');
  const sigils = {
    gale: 'M4 19Q19 19 25 4Q25 23 4 24L11 20M6 15Q15 14 18 8',
    bloom: 'M15 26C3 20 9 11 15 4C21 11 27 20 15 26ZM15 26Q3 26 3 13L9 15M15 26Q27 26 27 13L21 15M15 14V23',
    spiral: 'M6 8C23 -1 33 21 18 25C7 28 2 14 12 11C20 8 23 18 16 19L13 17M6 8L12 6M6 8L7 3',
    nova: 'M15 1L18 11L28 15L18 18L15 29L12 18L2 15L12 11ZM6 6L9 9M24 6L21 9M6 24L9 21M21 21L24 24',
  };
  const skills = arts.map((art) => {
    const { key } = SLOTS[art], { name, title } = KITS[equipped()].moves[art];
    const button = el('button', 'art-' + art);
    button.type = 'button';
    button.dataset.key = key;
    button.setAttribute('aria-keyshortcuts', key);
    button.setAttribute('aria-label', title + ' · ' + key);
    button.innerHTML = `<svg aria-hidden="true" viewBox="0 0 30 30" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round" stroke-width="1.8"><path d="${sigils[art]}"/></svg>`;
    const label = el('span', '', name);
    button.append(label);
    button.addEventListener('click', () => fight.press(art));
    actions.append(button);
    return { art, button, label };
  });
  const practice = el('div', 'practice-tag', 'Training dummy');
  practice.hidden = true;
  const sound = el('button', 'rpg-sound', 'SFX');
  sound.type = 'button';
  sound.setAttribute('aria-label', 'Combat sound');
  sound.setAttribute('aria-pressed', String(preferences.sound));
  sound.addEventListener('click', () => {
    preferences.sound = !preferences.sound;
    sound.setAttribute('aria-pressed', String(preferences.sound));
    cues.enable(preferences.sound);
    writePreferences();
  });
  const quality = el('button', 'rpg-quality');
  quality.type = 'button';
  const updateQuality = () => {
    const current = graphicsNames[preferences.graphics], next = graphicsNames[nextGraphics(preferences.graphics)];
    quality.textContent = current;
    quality.title = 'Graphics: ' + current + ' (next: ' + next + ')';
    quality.setAttribute('aria-label', 'Graphics: ' + current + '. Switch to ' + next);
  };
  updateQuality();
  quality.addEventListener('click', (event) => {
    ctx.shared.graphics = preferences.graphics = nextGraphics(preferences.graphics);
    updateQuality();
    writePreferences();
    // A keyboard user must be able to cycle presets without tabbing back.
    if (event.detail) ctx.stage.focus({ preventScroll: true });
    ctx.start();
  });
  const chain = el('strong', 'rpg-chain'), foe = el('div', 'practice-tag rpg-foe');
  hud.append(sound, quality, chain);
  // The −1 of a hit, drawn over the canvas where it landed: for the eye only, one element for each label of the pool.
  const hits = el('div', 'room-rpg-hits'), ndc = new THREE.Vector3();
  hits.setAttribute('aria-hidden', 'true');
  hud.hidden = actions.hidden = hits.hidden = true;
  const help = ctx.stage.querySelector<HTMLDetailsElement>('.room-help'), card = ctx.stage.querySelector('.room-card');
  const keys = [[KITS[equipped()].pulse, 'J'], ['Dodge', 'K'], ['Makgi · Block', 'L']].map(([name, key]) => {
    const row = el('div'), value = el('dd');
    value.append(el('kbd', '', key), ' in the Lantern Quarter');
    row.append(el('dt', '', name), value);
    return row;
  });
  help?.querySelector('.room-help-keys')?.append(...keys);
  const fight = createFight(ctx, mainland, {
    cues,
    save: () => store.progress.save,
    xp(amount) {
      store.dispatch({ type: 'xp', amount });
      sync();
    },
    open: () => document.hasFocus() && !document.hidden && ctx.stage.contains(document.activeElement) && journal.hidden && !help?.open && !card?.classList.contains('on'),
    // A knock-out with the garden bench saved ends on the island, where this HUD is out of sight: the card says it there.
    say: (text) => { if (mainland.active) said.textContent = text; else ctx.showCard('Encounter', text); },
    garden: BENCH_REST,
    shared: ctx.shared,
    pan(dx, dz) {
      const right = ctx.camera.matrixWorld.elements;
      return (dx * right[0] - dz * right[2]) / Math.max(1, Math.hypot(dx, dz));
    },
  });
  for (const label of fight.view.hitLabels) hits.append(el('span', '', label.text));
  // Keep the controls themselves mounted so a focused button or captured J
  // pointer survives a wardrobe change.
  function syncKit() {
    const weapon = equipped();
    if (actions.dataset.kit === weapon) return false;
    actions.dataset.kit = weapon;
    const kit = KITS[weapon];
    attackButton.textContent = kit.pulse;
    guardButton.hidden = keys[2].hidden = weapon !== 'unarmed';
    keys[0].querySelector('dt')!.textContent = kit.pulse;
    for (const { button, art } of skills) {
      const { title, effect } = kit.moves[art];
      button.title = title + ' · ' + effect;
    }
    return true;
  }
  function drawFight() {
    const changed = syncKit();
    const state = fight.state;
    hud.hidden = actions.hidden = !state;
    practice.hidden = foe.hidden = true;
    const move = state?.player.cast?.art ?? '';
    if (ctx.stage.dataset.cast !== move) ctx.stage.dataset.cast = move;
    // A pause takes the labels out of sight; the HP and the buttons stay.
    hits.hidden = !state || fight.suspended;
    if (!state) return;
    const target = fight.target;
    const active = KITS[state.player.weapon], kit = KITS[equipped()];
    const { player } = state;
    const combo = move ? (move === 'nova' && player.cast?.linked ? 'Linked ' : '') + active.moves[move].title : player.guardTicks ? 'Makgi · Guard'
      : player.counter ? 'Counter ready · J'
      : player.chain ? (player.weapon === 'unarmed' ? TAE_COMBO[player.chain - 1] : active.pulse) + '  ' + '◆'.repeat(player.chain) : '';
    if (!guardButton.hidden) {
      const wait = Math.ceil(player.guardCooldown * TICK), ready = !wait;
      const label = player.guardTicks ? 'Guard' : ready ? 'Block' : wait + 's';
      if (player.guardCooldown || guardButton.textContent !== label)
        guardButton.style.setProperty('--wait', (player.guardCooldown / GUARD_COOLDOWN * 100).toFixed(1) + '%');
      if (changed || guardButton.textContent !== label) {
        guardButton.textContent = label;
        guardButton.setAttribute('aria-disabled', String(!ready));
        guardButton.setAttribute('aria-label', ready ? 'Makgi · Block · L' : 'Makgi · Block · recharging');
      }
    }
    const links = equipped() === 'unarmed' ? comboLinks(player) : [];
    const caption = [combo, equipped() === 'unarmed' && player.comboHits > 1 ? `${player.comboHits} hits` : '',
      links.length ? 'Next: ' + links.map(art => SLOTS[art].key).join(' / ') : ''].filter(Boolean).join(' · ');
    if (chain.textContent !== caption) chain.textContent = caption;
    const { hp, maxHp: most } = state.player, text = `HP ${hp}/${most}`;
    if (hpText.textContent !== text) {
      hpText.textContent = text;
      hpBar.style.setProperty('--hp', String(hp / most));
    }
    incoming.hidden = !state.enemies.some((bug) => bug.phase === 'telegraph');
    for (const { art, button, label } of skills) {
      const linked = links.includes(art);
      if ((button.dataset.link === 'yes') !== linked) button.dataset.link = linked ? 'yes' : '';
      const remaining = state.player.cooldown[art], wait = Math.ceil(remaining * TICK);
      const { name, title } = kit.moves[art];
      if (remaining || changed || label.textContent !== name)
        button.style.setProperty('--wait', (remaining / SLOTS[art].cooldown * 100).toFixed(1) + '%');
      const caption = wait ? wait + 's' : name;
      if (changed || label.textContent !== caption) {
        label.textContent = caption;
        button.setAttribute('aria-disabled', String(!!wait));
        button.setAttribute('aria-label', title + ' · ' + (wait ? wait + ' seconds' : SLOTS[art].key));
      }
    }
    if (hits.hidden) return;
    const { clientWidth, clientHeight } = ctx.renderer.domElement, still = ctx.still();
    if (target) {
      ndc.set(target.x, 1.04, -target.z).project(ctx.camera);
      if (Math.abs(ndc.x) < .82 && Math.abs(ndc.y) < .78 && Math.abs(ndc.z) <= 1) {
        foe.hidden = false;
        foe.style.translate = `${(ndc.x + 1) * clientWidth / 2}px ${(1 - ndc.y) * clientHeight / 2}px`;
        const name = target.phase === 'telegraph' ? 'Dodge' : 'Silk moth';
        foe.textContent = `${name} · ${target.hp}/${target.maxHp}`;
        foe.style.setProperty('--life', target.hp / target.maxHp * 100 + '%');
      }
    } else if (Math.hypot(state.player.x - DUMMY.x, state.player.z - DUMMY.z) < 5) {
      ndc.set(DUMMY.x, 1.96, -DUMMY.z).project(ctx.camera);
      if (Math.abs(ndc.x) < .78 && Math.abs(ndc.y) < .7 && Math.abs(ndc.z) <= 1) {
        practice.hidden = false;
        practice.style.translate = `${(ndc.x + 1) * clientWidth / 2}px ${(1 - ndc.y) * clientHeight / 2}px`;
      }
    }
    fight.view.hitLabels.forEach((label, i) => {
      const node = hits.children[i] as HTMLElement, on = projectHitLabel(label, ctx.camera, still, ndc);
      node.hidden = !on;
      if (on && node.textContent !== label.text) node.textContent = label.text;
      if (on && node.dataset.target !== label.target) node.dataset.target = label.target;
      if (on) node.style.translate = `${((ndc.x + 1) * clientWidth / 2).toFixed(1)}px ${((1 - ndc.y) * clientHeight / 2).toFixed(1)}px`;
    });
  }
  // The play resumes when the window has the focus again or the help closes: the frame loop of the studio does the rest.
  window.addEventListener('focus', ctx.start);
  help?.addEventListener('toggle', ctx.start);
  ctx.stage.querySelector('.room-nav')?.append(hud);
  ctx.stage.append(hits, actions, practice, foe);

  // The journal: a button in the row of the stage controls and a panel under it. Esc closes it through back().
  const journalButton = el('button');
  journalButton.type = 'button';
  journalButton.dataset.journal = '';
  journalButton.setAttribute('aria-expanded', 'false');
  journalButton.innerHTML = '<span>Journal</span><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M6 4.5h11a1.5 1.5 0 0 1 1.5 1.5v13.5H7.5A1.5 1.5 0 0 1 6 18zM6 18a1.5 1.5 0 0 1 1.5-1.5h11M9.5 8.5h5.5"/></svg>';
  const journal = el('section', 'room-journal');
  journal.setAttribute('aria-label', 'Journal');
  journal.hidden = true;
  function renderBackpack() {
    const head = el('header'), back = el('button', '', 'Journal'), close = el('button', '', 'Close');
    back.type = close.type = 'button';
    close.dataset.close = '';
    back.addEventListener('click', () => {
      renderJournal();
      journal.querySelector<HTMLButtonElement>('[data-pack]')?.focus({ preventScroll: true });
    });
    head.append(el('h2', '', 'Backpack'), back, close);
    journal.dataset.backpack = '';
    journal.replaceChildren(head, wardrobe.panel());
    journal.scrollTop = 0;
    back.focus({ preventScroll: true });
  }
  function renderJournal() {
    delete journal.dataset.backpack;
    journal.scrollTop = 0;
    const data = journalOf(store.progress.save), head = el('header'), close = el('button', '', 'Close');
    close.type = 'button';
    close.dataset.close = '';
    head.append(el('h2', '', 'Journal'), close);
    const next = data.toNext === null ? 'Top level' : `${data.toNext} XP to level ${data.level + 1}`;
    const pack = el('button', 'room-open-pack', 'Backpack · ' + wardrobe.current);
    pack.type = 'button';
    pack.dataset.pack = '';
    pack.setAttribute('aria-keyshortcuts', 'B');
    pack.append(el('kbd', '', 'B'));
    pack.addEventListener('click', renderBackpack);
    const stats = el('div', 'room-journal-record');
    stats.append(el('span', 'world-journal-eyebrow', 'Zhuge World · Field journal'),
      el('p', 'room-journal-stats', `Level ${data.level} · ${data.xp} XP · ${next} · Max HP ${data.maxHp}`), pack);
    const errandsLog = el('section', 'room-journal-sheet'), recordLog = el('section', 'room-journal-sheet');
    errandsLog.append(el('h3', '', 'Errands'));
    if (!data.errands.length) errandsLog.append(el('p', '', 'No errands yet. Encore waits by the gallery in the Lantern Quarter.'));
    for (const errand of data.errands) errandsLog.append(el('h4', '', errand.title),
      el('p', '', `${errand.from} · ${STATUS[errand.status]}`), stepList(errand.steps));
    recordLog.append(el('h3', '', 'Records'));
    if (!data.records.length) recordLog.append(el('p', '', 'No records yet. A mascot hands one over for each errand.'));
    for (const record of data.records) recordLog.append(el('p', 'room-rpg-sleeve',
      `${record.name} · “${record.song}” · plays on the turntable in the studio`));
    const toggle = el('label', 'room-rpg-peaceful'), box = el('input');
    box.type = 'checkbox';
    box.checked = store.progress.save.peaceful;
    toggle.append(box, 'Peaceful mode · the bugs leave you alone');
    const weapon = equipped(), kit = KITS[weapon];
    const name = weapon === 'unarmed' ? 'Taekwondo' : weaponNames[weapon];
    const guide = el('section', 'room-rpg-guide room-journal-sheet');
    guide.append(
      el('h3', '', name + ' · Skills'),
      el('p', '', 'Try the training guardian at Lantern Gate. Hold J or ' + kit.pulse + ' for a three-beat combo. K dodges. A perfect dodge sets up the finisher.'),
      ...(weapon === 'unarmed' ? [
        el('p', '', 'J · ' + TAE_COMBO.join(' → ')),
        el('p', '', 'L · Makgi. Time a block against the flashing moth attack, then press J to counter.'),
        el('h4', '', 'Combo routes'),
        el('p', '', 'J → 1 → 3 → R · Gale Spiral'),
        el('p', '', 'J → J → 2 → 3 or R · Bloom Branch'),
        el('p', '', 'L → J → R · Starfall Counter (after a successful block)'),
        el('p', '', 'Land each move and follow the highlighted key. Press a little early to queue it. Linked Starfall lands faster and deals +1 damage.'),
      ] : []),
      ...arts.map((art) => {
        const { title, effect } = kit.moves[art];
        return el('p', '', SLOTS[art].key + ' · ' + title + ' · ' + effect);
      }),
      el('p', '', 'R also shields you during its cast. Switching kits keeps your cooldowns.')
    );
    const encountersLog = el('section', 'room-journal-sheet');
    encountersLog.append(el('h3', '', 'Encounters'), toggle);
    journal.replaceChildren(head, stats, errandsLog, recordLog, guide, encountersLog);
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
    label: 'Signpost · Lantern Quarter',
    action: () => 'Cross to the Lantern Quarter',
    use: () => mainland.cross() ? 'You reached the Lantern Quarter. The trail leads to the gallery, the workshop and the lighthouse.' : 'The crossing is not ready yet.',
  });
  return {
    enter() {
      const newer = loadPlayPreferences(() => localStorage);
      preferences.graphics = newer.graphics;
      ctx.shared.graphics = newer.graphics;
      preferences.sound = newer.sound;
      sound.setAttribute('aria-pressed', String(newer.sound));
      cues.enable(newer.sound);
      updateQuality();
      sync();
      // A new visit begins with full HP, before the crossing places the character. A crossing within a visit keeps the HP it had.
      fight.refill();
      const { bench } = store.progress.save;
      // A save that names an unknown bench starts in the room, not wherever the last visit ended.
      if (ctx.shared.startStudio) {
        ctx.shared.startStudio = false;
        ctx.spawn(...ctx.home());
      } else if (ctx.shared.startMainland) {
        ctx.shared.startMainland = false;
        if (!ctx.spawn(...SIGN_SPOT) || !mainland.cross()) ctx.showCard('Lantern Quarter', 'Choose Signpost · Lantern Quarter in Go to… to cross from the garden.');
      } else if (!store.resume) { if (store.status === 'saved') ctx.spawn(...ctx.home()); }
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
      if (mainland.active && !ctx.still() && !fight.suspended) {
        mainland.view.breeze.value += info.dt;
        const foot = Math.floor((ctx.shared.walkPhase ?? 0) / Math.PI + .5);
        if (fight.moving && foot !== lastStep && !ctx.shared.action) {
          const stone = TRAIL.some(path => rectDistance(ctx.nav.x, -ctx.nav.z, path) <= TRAIL_WIDTH / 2);
          cues.play(stone ? 'step' : 'grass', foot % 2 ? 1.04 : .93, stone ? .22 : .32, foot % 2 ? .16 : -.16);
        }
        lastStep = foot;
        const delta = facingLast - ctx.player.rotation.y;
        facingLast = ctx.player.rotation.y;
        const speed = fight.moving ? .82 : ctx.shared.action ? .58 : 0;
        const wind = cloak.wind, ease = 1 - Math.exp(-info.dt * 7);
        wind.x += info.dt;
        wind.y += (speed - wind.y) * ease;
        wind.z += (THREE.MathUtils.clamp(Math.sin(delta) * 2, -.46, .46) - wind.z) * ease;
      }
      if (mainland.active && ctx.camera instanceof THREE.PerspectiveCamera &&
          mainland.view.cull(ctx.camera, !!ctx.shared.sceneryLean)) ctx.shared.shadowsDirty = true;
      drawFight();
      // While the play is paused the mascots stand still, and no model of one is asked for.
      return (mainland.active && !fight.suspended && errands.frame(info)) || more || busy;
    },
    back: () => setJournal(false),
    modal: () => !journal.hidden,
    step(dt, vx, vz, speed, facing) {
      const walks = fight.step(dt, vx, vz, speed, facing);
      const p = fight.state?.player;
      if (p) {
        const { cast, weapon } = p, kit = KITS[weapon];
        const f = fight.fraction;
        if (cast) {
          const { hits, end } = kit.moves[cast.art], age = cast.age + f;
          const beat = beatAt(hits, age);
          ctx.shared.action = { weapon, move: cast.art, age, impact: hits[beat], beat, end };
        } else {
          ctx.shared.action = p.dodgeTicks ? { move: 'dodge', age: DODGE_TICKS - 1 - p.dodgeTicks + f, impact: 1, end: DODGE_TICKS }
            : p.recoil ? { move: 'hurt', age: RECOIL - p.recoil + f, impact: 0, end: RECOIL }
            : p.guardTicks ? { move: 'guard', age: GUARD_WINDOW - p.guardTicks + f, impact: 0, end: GUARD_WINDOW }
            : p.attackCooldown ? { weapon, move: 'pulse', age: kit.duration - p.attackCooldown + f, impact: 0, end: kit.duration, chain: p.chain, follow: ctx.shared.chaining } : undefined;
        }
      }
      if (walks !== null || journal.hidden) return walks;
      // On the island the fight has no say, and the open journal pauses the play all the same: the room moves nothing, and a route waits.
      if (vx || vz) ctx.clearInput();
      return false;
    },
    key(code, repeat, control) {
      if (code === 'KeyB' && mainland.active && !help?.open && (!control || journal.contains(document.activeElement) || document.activeElement === journalButton)) {
        if (!repeat) {
          if (!journal.hidden && 'backpack' in journal.dataset) setJournal(false);
          else { setJournal(true); renderBackpack(); }
        }
        return true;
      }
      return fight.key(code, repeat, control);
    },
    pause: fight.pause,
    dispose() {
      disposed = true;
      window.removeEventListener('focus', ctx.start);
      help?.removeEventListener('toggle', ctx.start);
      mainland.dispose();
      errands.dispose();
      fight.dispose();
      cues.dispose();
      wardrobe.dispose();
      cloak.mesh.geometry.dispose();
      cloak.mesh.material.dispose();
      practice.remove();
      foe.remove();
      for (const node of [notice, journalButton, journal, hud, actions, hits, ...keys]) node.remove();
    },
  };
}
