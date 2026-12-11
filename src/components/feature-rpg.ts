import type { PlayFeature, RoomContext } from './room-feature';
import { BENCH_REST, SIGN_SPOT } from './feature-garden';
import { maxHp, openProgress, type BenchId } from './rpg/progress';
import { createMainland, type CardContent } from './rpg/mainland';

/** The picture or the link under the text of a card. A link opens only when the visitor follows it. */
function cardExtra(content: CardContent) {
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
  const mainland = createMainland(ctx, { seed: store.progress.save.seed, island: SIGN_SPOT, rest, card: cardExtra });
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
    exit() { mainland.leave(ctx.home()); },
    frame: () => mainland.frame(),
    dispose() {
      mainland.dispose();
      notice.remove();
    },
  };
}
