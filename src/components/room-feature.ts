import type * as THREE from 'three';
import type { LedMode } from './room-lights';
import type { ActionPose, Gesture } from './room-character';
import type { PulseInput } from './room-pulse-input';
import type { Navigation, Surface } from './room-navigation';
import type { Weapon } from './rpg/loadout.ts';
import type { TourDeckState } from './room-vinyl-tour';

/** where: album, side and track position. status: the state of the deck in one or two words. playing: the visitor asked for music, also while the deck still starts. */
export type VinylState = { title: string; where: string; status: string; cur: number; dur: number; playing: boolean; muted: boolean; line?: string; words?: string[]; sung?: number; lyricKey?: string; lyricAt?: number; wordTimes?: number[]; lineEnd?: number };
export type DeckRemote = { toggle(): void; seek(seconds: number): void; skip(by: -1 | 1): void; flip(): void; mute(): void };
/** A record claimed on the mainland, as the deck plays it. song: the file public/media/records/<song>.m4a. seconds: the length of that file. */
export type ClaimedRecord = { id: string; song: string; title: string; seconds: number };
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
  /** The target stands on the mainland: it answers only while the character is there. */
  mainland?: boolean;
  /** Where the character stands to use it. Without one it walks up to the bounds of the object. */
  at?: { x: number; z: number };
  /** More for the card of this target, under its text: a picture or a link. */
  card?: () => Node | null;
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
  /**
   * level: the loudest speaker, 0 to 1, for anything that moves with the music.
   * records: the records claimed on the mainland, each with its song (rpg/content.ts). The play feature sets it when it loads and after each quest action, and the deck reads it; the embedded studio never sets it.
   */
  readonly shared: PulseInput & {
    action?: ActionPose; startMainland?: boolean; weapon?: Weapon;
    graphics?: 'auto' | 'detail' | 'eco';
    smooth?: boolean; lean?: boolean; sceneryLean?: boolean; shadowsDirty?: boolean;
    walkPhase?: number;
    renderX?: number; renderZ?: number;
    stopTime?: number;
    impact?: number;
    track?: (camera: THREE.PerspectiveCamera, interest: THREE.Vector3, dt: number) => void;
    ledMode: LedMode; vinyl: boolean; nowPlaying: string; lyric: string; level: number; deck?: DeckRemote; records?: readonly ClaimedRecord[];
    vinylTour?: {
      shelf: THREE.Object3D; deck: THREE.Object3D;
      state(): TourDeckState; cue(): boolean; play(): boolean;
    } };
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
  /** Takes a play-mode target away again, with its Go-to entry, its prompt and a walk that leads to it. */
  removeTarget(object: THREE.Object3D): void;
  /** Moves the character onto another walk surface at (x, z); null is the island. False, with nothing changed, when its footprint does not fit there or when play mode is over. */
  travel(surface: Surface | null, x: number, z: number): boolean;
  /** Puts the character at (x, z) when it still stands where it entered play mode and its footprint fits there. */
  spawn(x: number, z: number): boolean;
  /** The open floor in the room where the character first spawned. */
  home(): readonly [number, number];
  /** The position of the character and its route. Only the fixed tick of the mainland (rpg/fight.ts) moves the character through it; everything else reads. */
  readonly nav: Pick<Navigation, 'x' | 'z' | 'routing' | 'leg' | 'commit' | 'cancel'>;
  /** The route of a Go-to or a click ended on its target: the room turns the character to it and uses it. */
  arrive(): void;
  hideCard(): void;
  /** Lets go of every held key, the stick and the touches, and pauses the play feature. */
  clearInput(): void;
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

/**
 * exit: play mode ends; it runs before the embedded view comes back. frame: once per drawn frame in play mode; true asks for another frame. back: Esc was pressed; true when the feature closed a panel of its own.
 * step: once per drawn frame in play mode, before the room reads the position. (vx, vz) is the velocity the visitor asks for and speed the pace of a route; facing is read and written.
 * Null where the room moves the character itself; otherwise the feature has moved it, and the answer is whether it walks.
 * key: a key went down that the room has no use for; control: a button, link or field has the focus. True when the feature took the key. pause: input was let go of; nothing queued may act later.
 * modal: a panel of the feature lies over the play. The room uses no target and starts no walk until it is closed; the controls of the panel and Esc work as ever.
 */
export type PlayFeature = {
  enter(): void; exit?(): void; frame?(info: FrameInfo): boolean; back?(): boolean; modal?(): boolean; dispose(): void;
  step?(dt: number, vx: number, vz: number, speed: number, facing: { x: number; y: number }): boolean | null;
  key?(code: string, repeat: boolean, control: boolean): boolean;
  pause?(): void;
};

/**
 * The least milliseconds between two drawn frames off the mainland. Play mode draws every frame of the display on the island; the embedded studio draws 30 a second, and 10 on a slow device.
 */
export const frameGap = (exploring: boolean, dragging: boolean, slow: boolean) => dragging || exploring ? 0 : slow ? 100 : 33;

/**
 * The mainland targets one frame per tick in Eco and two on faster displays.
 * The fixed tick of the mainland (rpg/encounters.ts advance) takes the time between drawn frames, so it runs 30 times a second whatever is drawn.
 * EARLY: the second frame of a 60 Hz display must pass also when it comes a little early.
 */
export const FRAME = 1000 / 30, EARLY = 3;
/**
 * When the frame after the one drawn at now is due. A frame that came late leaves the next one due on time, so a display of 40 Hz draws three frames in four and not every other one.
 * After a stall the count begins anew: no backlog is drawn in a burst.
 */
export const frameDue = (due: number, now: number, gap = FRAME) => now - due > gap ? now + gap : due + gap;

/** The pixel ratio of the drawing buffer: that of the device up to 1.5, up to 1 on a handheld or a busy desktop studio, and on a slow device no more than 320 px along the long side. */
export function bufferRatio(device: number, width: number, height: number, slow: boolean, lean: boolean) {
  const most = Math.min(device || 1, lean ? 1 : 1.5);
  return slow ? Math.min(most, 1, 320 / Math.max(width, height)) : most;
}

/** Evaluate only the existing settled, off-mainland performance sample. */
export const studioProbeQuality = (fps: number) => fps < 15 ? 'still' : fps < 24 ? 'balanced' : 'detail';

/** Choose before the first render so a handheld never allocates desktop shadow textures. */
export function studioShadowSize(handheld: boolean, slow: boolean) {
  return handheld || slow ? [1024, 512] as const : [2048, 1024] as const;
}

export function mainlandQuality() {
  let tier = 4, duration = 0, frames = 0, good = 0, cooldown = 0;
  function reset() {
    duration = frames = good = 0;
  }
  return {
    level(mode: RoomContext['shared']['graphics'], handheld: boolean, rescue: boolean) {
      if (rescue) return 0;
      if (mode === 'detail') return 4;
      if (mode === 'eco') return 1;
      return Math.min(tier, handheld ? 2 : 4);
    },
    reset,
    enter(slow: boolean, handheld: boolean) {
      reset();
      tier = slow ? 1 : handheld ? 2 : 4;
      cooldown = 0;
    },
    sample(ms: number, fast: boolean, handheld: boolean) {
      if (ms <= 0 || ms > 1000 || !Number.isFinite(ms)) return;
      if (handheld && tier > 2) tier = 2;
      duration += Math.min(ms, 300);
      frames++;
      if (duration < 3000) return;
      const rate = frames * 1000 / duration;
      duration = frames = 0;
      if (rate < (fast ? 46 : 24)) {
        if (tier) tier--;
        good = 0;
        cooldown = 3;
      } else if (cooldown) {
        cooldown--;
      } else if (rate >= (fast ? 56 : 29) && tier < (handheld ? 2 : 4)) {
        if (++good === 2) {
          tier++;
          good = 0;
        }
      } else good = 0;
    },
  };
}

export const mainlandShadowGap = (action: boolean, moving: boolean) => action ? 60 : moving ? 120 : 300;

const PIXELS = [0, 360_000, 1_000_000, 2_100_000, 2_100_000];
export function mainlandRatio(device: number, width: number, height: number, tier: number, handheld: boolean) {
  if (tier === 0) return bufferRatio(device, width, height, true, handheld);
  return Math.min(device || 1, handheld || tier === 1 ? 1 : 1.5, Math.sqrt(PIXELS[tier] / (width * height)));
}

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
    exit() {
      visit++;
      feature?.exit?.();
    },
    frame: (info: FrameInfo) => feature?.frame?.(info) ?? false,
    back: () => feature?.back?.() ?? false,
    modal: () => feature?.modal?.() ?? false,
    step: (...args: Parameters<NonNullable<PlayFeature['step']>>) => feature?.step?.(...args) ?? null,
    key: (...args: Parameters<NonNullable<PlayFeature['key']>>) => feature?.key?.(...args) ?? false,
    pause: () => feature?.pause?.(),
    dispose() {
      visit++;
      feature?.dispose();
      feature = undefined;
    },
  };
}
