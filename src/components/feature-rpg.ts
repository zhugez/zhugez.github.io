import type { PlayFeature, RoomContext } from './room-feature';
import { BENCH_REST } from './feature-garden';
import { maxHp, openProgress, type BenchId } from './rpg/progress';

const RESPAWN: Record<BenchId, readonly [number, number]> = { garden: BENCH_REST };

/** The RPG layer over the studio walk. Loaded on entering play mode only (room.ts enterExplore), so the embedded studio reads no save. */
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
  const bench = ctx.scene.getObjectByName('garden_bench');
  if (bench) ctx.addTarget({
    object: bench,
    label: 'Garden bench',
    action: () => 'Rest on the bench',
    gesture: () => 'stretch',
    use: () => {
      const { hp, save } = store.dispatch({ type: 'rest', bench: 'garden' });
      sync();
      return `Rested · HP ${hp}/${maxHp(save.xp)} · ${store.persistent ? 'Progress saved' : 'Kept for this visit only'}`;
    },
  });
  return {
    enter() {
      sync();
      // A save that names an unknown bench starts in the room, not wherever the last visit ended.
      if (store.resume) ctx.spawn(...RESPAWN[store.progress.save.bench]);
      else if (store.status === 'saved') ctx.spawn(...ctx.home());
    },
    dispose() { notice.remove(); },
  };
}
