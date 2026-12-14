export type { GameGraphics as GraphicsMode, GamePreferences as PlayPreferences } from '../game-entry.ts';
import type { GameGraphics as GraphicsMode, GamePreferences as PlayPreferences } from '../game-entry.ts';

export const PREFERENCES_KEY = 'zhugez.rpg.preferences.v1';

export const graphicsNames: Record<GraphicsMode, string> = { auto: 'Auto', detail: 'Detail', eco: 'Eco' };
export const nextGraphics = (mode: GraphicsMode): GraphicsMode => mode === 'auto' ? 'detail' : mode === 'detail' ? 'eco' : 'auto';

// Keep device-specific presentation settings separate from the mainland save.
export function loadPlayPreferences(storage: () => Pick<Storage, 'getItem'>): PlayPreferences {
  try {
    const value: unknown = JSON.parse(storage().getItem(PREFERENCES_KEY) ?? 'null');
    if (value && typeof value === 'object') {
      const { graphics, sound } = value as Partial<PlayPreferences>;
      return {
        graphics: graphics === 'detail' || graphics === 'eco' ? graphics : 'auto',
        sound: typeof sound === 'boolean' ? sound : true,
      };
    }
  } catch { /* Storage may be unavailable or contain an older format. */ }
  return { graphics: 'auto', sound: true };
}

export function savePlayPreferences(storage: () => Pick<Storage, 'setItem'>, preferences: PlayPreferences) {
  try { storage().setItem(PREFERENCES_KEY, JSON.stringify(preferences)); }
  catch { /* The controls still work for this visit. */ }
}
