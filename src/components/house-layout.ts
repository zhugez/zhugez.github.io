import type { Rect } from './collide.ts';
import { SLAB } from './room-layout.ts';

export const HOUSE = { x0: -9.96, x1: 9.76, z0: SLAB.z0, z1: 3.62 };
export const UPPER = 3.28;
export const STAIR = { x0: 4.45, x1: 6.45, z0: HOUSE.z1, z1: 8.48 };
export const UPSTAIRS: Record<string, [number, number]> = {
  Penthouse: [-1.4, 1.48],
  'Game room': [1.74, -.66],
  'Tea room': [-6.18, 1.15],
  Rooftop: [5.45, 1.6],
};
export const BATH_WALL = -7.22;
export const WINGS = [
  { ...HOUSE, x1: SLAB.x0 },
  { ...HOUSE, x0: SLAB.x1 },
  { x0: SLAB.x0, x1: .04, z0: SLAB.z1, z1: HOUSE.z1 },
  { x0: 1.97, x1: SLAB.x1, z0: SLAB.z1, z1: HOUSE.z1 },
];

export const DESTINATIONS: Record<string, [number, number]> = {
  Studio: [1.4, -.6],
  Bedroom: [-5.38, 1.08],
  Bathroom: [-8.53, .1],
  Kitchen: [6.94, -1.03],
  'Dining room': [7.28, 1.8],
  Garden: [.95, 4.3],
  'Koi pond': [-1.22, 6.7],
};

export function footprint(x: number, z: number, w: number, d: number): Rect {
  return { x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2 };
}

export const UPPER_WALLS = [
  { ...HOUSE, z0: STAIR.z0, z1: STAIR.z1 + 1, x1: STAIR.x0 },
  { ...HOUSE, z0: STAIR.z0, z1: STAIR.z1 + 1, x0: STAIR.x1 },
  footprint(-3.2, -2.34, 12.4, .22),
  footprint(-9.22, .04, .24, 4.6),
  footprint(-4.42, -1.2, .18, 2.36),
  footprint(-6.78, -.63, 2.32, 1.74),
  footprint(-8.73, -1.8, .62, .6),
  footprint(3.55, .92, .11, .11),
  footprint(9.39, .92, .11, .11),
  footprint(3.55, -2.26, .11, .11),
  footprint(9.39, -2.26, .11, .11),
  footprint(-1.52, -1.69, 3.97, 1.13),
  footprint(-.95, -.45, 1.57, .65),
  footprint(.62, -1.13, .116, 2.26),
  footprint(1.74, -1.65, 1.83, 1.1),
  footprint(2.9, -1.14, .24, 2.54),
  footprint(6.61, -1.8, 5.34, 1.08),
  footprint(8.71, -.04, 1.14, 2.83),
  footprint(6.22, -.14, 2.52, 1.09),
  footprint(-8.8, 2.76, 1.41, 1.2),
  footprint(8.3, 2.86, 2.46, 1.04),
];

export const COURT = [
  { ...STAIR, z1: STAIR.z1 - .42 },
  footprint(-6.95, 6.36, 1.7, 1.84),
  footprint(-9.41, 6.32, .36, 5.64),
  footprint(-7.65, 9, 3.8, .32),
  footprint(8.64, 6.18, 1.72, 4.77),
  footprint(-5.49, 4.52, .57, .57),
  footprint(-6.95, 8.71, .57, .57),
  footprint(7.706, 8.102, .57, .57),
];
export const PARTITIONS = [
  footprint(-6.82, -2.525, 6.28, .17),
  footprint(6.62, -2.525, 6.28, .17),
  footprint(-9.88, .5, .16, 6.2),
  footprint(9.68, .5, .16, 6.2),
  footprint(BATH_WALL, .08, .14, 5.06),
  footprint(-9.42, 2.54, .8, .14),
  footprint(-7.51, 2.54, .67, .14),
  footprint(-6.58, 2.54, 1.22, .14),
  footprint(-4.22, 2.54, 1.08, .14),
  footprint(4.06, 2.54, 1.16, .14),
  footprint(6.99, 2.54, 1.86, .14),
  footprint(9.46, 2.54, .56, .14),
];

export const FURNITURE = {
  bed: footprint(-5.4, -1.1, 2.08, 2.57),
  nightstand: footprint(-6.76, -1.85, .56, .6),
  dresser: footprint(-4.06, 1.53, .62, 1.54),
  basket: footprint(-6.79, 1.83, .58, .58),
  tub: footprint(-8.55, -1.72, 2.15, 1.12),
  vanity: footprint(-9.47, .31, .61, 1.53),
  toilet: footprint(-7.79, 1.69, .93, .62),
  fridge: footprint(4.24, -1.98, 1, .88),
  counter: footprint(7.16, -2.02, 4.8, .8),
  sideboard: footprint(9.22, -.38, .69, 2.45),
  table: footprint(5.64, .74, 1.85, 1.1),
  chairNorth: footprint(5.64, -.115, .57, .58),
  chairSouth: footprint(5.64, 1.595, .57, .58),
  chairEast: footprint(6.86, .74, .56, .57),
  chairWest: footprint(4.42, .74, .56, .57),
  fern: footprint(9.21, 1.75, .59, .62),
};

export function wingAt(x: number, z: number) {
  if (z < HOUSE.z0 || z > SLAB.z1 || x < HOUSE.x0 || x > HOUSE.x1) return null;
  if (x < BATH_WALL) return 'bath';
  if (x < SLAB.x0) return 'bed';
  if (x > SLAB.x1) return 'kitchen';
  return null;
}
