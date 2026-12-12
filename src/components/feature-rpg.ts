import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { PlayFeature, RoomContext } from './room-feature';
import { BENCH_REST, SIGN_SPOT } from './feature-garden';
import { maxHp, openProgress, type BenchId } from './rpg/progress';
import { createMainland, type CardContent } from './rpg/mainland';
import { createErrands, journalOf, type ErrandCard } from './rpg/errands';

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
    },
  });
  const models = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const errands = createErrands(ctx, mainland.view, {
    state: () => store.progress.save,
    dispatch(action) {
      const { save } = store.dispatch(action);
      sync();
      return save;
    },
    load: (giver) => models.loadAsync(new URL(`models/${giver}.glb`, ctx.base).href).then((gltf) => gltf.scene),
    posterUrl,
    card: cardExtra,
  });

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
    for (const record of data.records) parts.push(el('p', 'room-rpg-sleeve', `${record.name} · song ${record.song}`));
    journal.replaceChildren(...parts);
  }
  /** Opens or closes the journal. True when that changed anything. Focus goes to its Close button, and back to the Journal button unless play mode ends. */
  function setJournal(open: boolean, refocus = true) {
    if (open === !journal.hidden) return false;
    if (open) renderJournal();
    journal.hidden = !open;
    journalButton.setAttribute('aria-expanded', String(open));
    if (open) journal.querySelector('button')?.focus({ preventScroll: true });
    else if (refocus) journalButton.focus({ preventScroll: true });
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
      const more = mainland.frame();
      return (mainland.active && errands.frame(info)) || more;
    },
    back: () => setJournal(false),
    dispose() {
      disposed = true;
      mainland.dispose();
      errands.dispose();
      notice.remove();
      journalButton.remove();
      journal.remove();
    },
  };
}
