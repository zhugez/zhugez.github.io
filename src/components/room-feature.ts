import type * as THREE from 'three';
import type { LedMode } from './room-lights';
import type { Gesture } from './room-character';

/** where: album, side and track position. status: the state of the deck in one or two words. playing: the visitor asked for music, also while the deck still starts. */
export type VinylState = { title: string; where: string; status: string; cur: number; dur: number; playing: boolean; muted: boolean; line?: string; words?: string[]; sung?: number; lyricKey?: string; lyricAt?: number; wordTimes?: number[]; lineEnd?: number };
export type DeckRemote = { toggle(): void; seek(seconds: number): void; skip(by: -1 | 1): void; flip(): void; mute(): void };
/** The icons of the vinyl controls, one stroked path each on a 24 px grid. The studio HUD and the page badge draw the same set. */
export const DECK_ICONS = {
  play: 'M8.5 5.5v13l10-6.5z',
  pause: 'M9 5.5v13M15 5.5v13',
  prev: 'M18 6v12l-8.5-6zM6.5 6v12',
  next: 'M6 6v12l8.5-6zM17.5 6v12',
  flip: 'M4.5 10a7.8 7.8 0 0 1 14-3.2M19.5 3.5v4h-4M19.5 14a7.8 7.8 0 0 1-14 3.2M4.5 20.5v-4h4',
  volume: 'M4 9.5v5h3.5l4.5 3.5V6L7.5 9.5zM15.5 9.2a4 4 0 0 1 0 5.6M18.2 6.8a7.6 7.6 0 0 1 0 10.4',
  muted: 'M4 9.5v5h3.5l4.5 3.5V6L7.5 9.5zM16 9.5l5 5M21 9.5l-5 5',
  more: 'M5 8h6M15 8h4M13 6v4M5 16h2M11 16h8M9 14v4',
  collapse: 'M6 9l6 6 6-6',
  close: 'M6.5 6.5l11 11M17.5 6.5l-11 11',
} as const;

export type FeatureTarget = {
  object: THREE.Object3D;
  label: string;
  detail?: string;
  zone?: number;
  use?: () => string | void;
  hover?: () => string;
  action?: () => string;
  gesture?: () => Gesture | null;
};

export type FrameInfo = {
  now: number;
  dt: number;
  animate: boolean;
  playing: boolean;
  active: number;
  exploring: boolean;
  activity: string | null;
};

export type RoomContext = {
  readonly host: HTMLElement;
  readonly stage: HTMLElement;
  readonly screen: HTMLElement;
  readonly scene: THREE.Scene;
  readonly world: THREE.Group;
  readonly model: THREE.Group;
  readonly camera: THREE.OrthographicCamera | THREE.PerspectiveCamera;
  readonly renderer: THREE.WebGLRenderer;
  readonly base: URL;
  readonly accent: THREE.Color;
  readonly works: string[];
  readonly links: [string, string][];
  /** level: the loudest speaker, 0 to 1, for anything that moves with the music. */
  readonly shared: { ledMode: LedMode; vinyl: boolean; nowPlaying: string; lyric: string; level: number; deck?: DeckRemote };
  readonly player: THREE.Object3D;
  isLight(): boolean;
  still(): boolean;
  start(): void;
  walkTo(object: THREE.Object3D): void;
  carry(on: boolean): THREE.Object3D | undefined;
  gesture(name: Gesture): void;
  /** Holds the right hand of the character at a control (-1 to 1 across the controls) until null. */
  reach(side: number | null): void;
  /** After the studio has loaded this adds a play-mode target: plain pick bounds, no highlight, no hit in the embedded view. */
  addTarget(target: FeatureTarget): void;
  /** Puts the character at (x, z) when it still stands where it entered play mode and its footprint fits there. */
  spawn(x: number, z: number): boolean;
  /** The open floor in the room where the character first spawned. */
  home(): readonly [number, number];
  keep(object: THREE.Object3D): void;
  showCard(label: string, note: string): void;
  reportVinyl(state: VinylState | null): void;
};

export type RoomFeature = {
  ready?(): void;
  frame?(info: FrameInfo): boolean;
  theme?(): void;
  activity?(name: string | null): void;
  dispose?(): void;
};

export type FeatureFactory = (ctx: RoomContext) => RoomFeature;

export type PlayFeature = { enter(): void; dispose(): void };

/** Holds a feature that loads when the visitor first enters play mode. A load that ends after an exit, a new entry or the disposal attaches nothing. */
export function lazyFeature<T extends PlayFeature>() {
  let feature: T | undefined, visit = 0;
  return {
    enter(load: () => Promise<() => T>) {
      const mine = ++visit;
      (feature ? Promise.resolve() : load().then((make) => { if (mine === visit) feature ??= make(); }))
        .then(() => { if (mine === visit) feature?.enter(); })
        .catch((error) => console.error('Studio play feature:', error));
    },
    exit() { visit++; },
    dispose() {
      visit++;
      feature?.dispose();
      feature = undefined;
    },
  };
}
