/** These are in-game style IDs, not part of the versioned quest save. */
import type { Weapon } from '../room-pulse-input.ts';
export type { Weapon };
export const weaponNames: Record<Weapon, string> = {
  unarmed: 'Unarmed', staff: 'Trường côn', nunchaku: 'Côn nhị khúc',
};

export type Loadout = {
  weapon: Weapon;
  outfit: 'studio' | 'jade' | 'sunset';
  hair: 'short' | 'knot' | 'ponytail';
  back: 'mantle' | 'daypack' | 'lantern';
};

export const LOADOUT_KEY = 'zhugez.rpg.loadout.v1';
export const original: Readonly<Loadout> = { weapon: 'unarmed', outfit: 'studio', hair: 'short', back: 'mantle' };

export function loadEquipment(storage: () => Pick<Storage, 'getItem'>): Loadout {
  try {
    const { weapon, outfit, hair, back } = JSON.parse(storage().getItem(LOADOUT_KEY) ?? 'null') as Partial<Loadout>;
    return {
      weapon: weapon === 'staff' || weapon === 'nunchaku' ? weapon : original.weapon,
      outfit: outfit === 'jade' || outfit === 'sunset' ? outfit : original.outfit,
      hair: hair === 'knot' || hair === 'ponytail' ? hair : original.hair,
      back: back === 'daypack' || back === 'lantern' ? back : original.back,
    };
  } catch { return { ...original }; }
}

export function saveEquipment(storage: () => Pick<Storage, 'setItem'>, equipment: Loadout): boolean {
  try {
    storage().setItem(LOADOUT_KEY, JSON.stringify(equipment));
    return true;
  } catch { return false; }
}
