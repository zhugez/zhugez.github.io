// Shared with the game title; does not import the playable world or the save engine.
export type GameEntry = 'start' | 'continue' | 'training' | 'studio';
export type GameGraphics = 'auto' | 'detail' | 'eco';
export type GamePreferences = { graphics: GameGraphics; sound: boolean };
export type GameCheckpoint = { title: string; note: string; action: 'start' | 'continue' };
export type GameMenuData = {
  gameCheckpoint(storage: () => Pick<Storage, 'getItem'>): GameCheckpoint;
  loadPlayPreferences(storage: () => Pick<Storage, 'getItem'>): GamePreferences;
  savePlayPreferences(storage: () => Pick<Storage, 'setItem'>, preferences: GamePreferences): void;
};
