import { decode, SAVE_KEY, type BenchId } from './progress.ts';
import { levelOf } from './quests.ts';
import type { GameCheckpoint } from '../game-entry.ts';
export { loadPlayPreferences, savePlayPreferences } from './preferences.ts';
const benches: Record<BenchId, string> = {
  garden: 'Studio garden', arrival: 'Lantern Gate', gallery: 'Gallery', workshop: 'Workshop', lighthouse: 'Lighthouse',
};
export function gameCheckpoint(storage: () => Pick<Storage, 'getItem'>): GameCheckpoint {
  try {
    const { save, status, resume } = decode(storage().getItem(SAVE_KEY));
    if (status === 'saved' && resume) return { title: 'Continue', note: `${benches[save.bench]} · Level ${levelOf(save.xp)}`, action: 'continue' as const };
    if (status === 'future') return { title: 'Enter world', note: 'Newer save stays untouched', action: 'start' as const };
  } catch { /* Playing still works if storage is disabled. */ }
  return { title: 'Enter world', note: 'Begin at the Lantern Gate', action: 'start' as const };
}
