// The .ts extensions let node load this module for scripts/check-rpg-mainland.mjs.
import * as THREE from 'three';
import type { FeatureTarget, RoomContext } from '../room-feature.ts';
import { RADIUS, type Surface } from '../room-navigation.ts';
import { CHUNK, LANDMARKS, World, chunkKey, chunkOf, type Landmark, type Point, type Search } from './world.ts';
import { createWorldView } from './world-view.ts';

export type LandmarkId = Landmark['id'];
/** What a card shows under its text. The caller turns it into DOM, so this module runs without a document. */
export type CardContent = { image: string; alt: string } | { link: [string, string] };
type Context = Pick<RoomContext, 'scene' | 'world' | 'player' | 'works' | 'links' | 'isLight' | 'addTarget' | 'removeTarget' | 'travel' | 'home'>;
type Options = {
  seed: number;
  /** Where the character stands on the island after it crosses back. */
  island: readonly [number, number];
  /** Rests at a bench and returns the words for its card. */
  rest(bench: LandmarkId): string;
  card(content: CardContent): Node | null;
  /** A card of a landmark was read. The answer is the news of the errands for that card, or nothing. */
  read?(id: string): string;
  /** True after a crossing, false before the way back: what else lives on the mainland comes and goes with it. */
  zone?(on: boolean): void;
};

/** Milliseconds of route and collision work per frame. A search or a new window that needs more goes on in the next frame. */
const SLICE = 2;
const NAME: Record<LandmarkId, string> = { arrival: 'Arrival', gallery: 'Gallery', workshop: 'Workshop', lighthouse: 'Lighthouse' };

/**
 * The mainland as a zone of the studio walk: its walk surface, its view and its interaction targets.
 * World counts z away from the camera. The scene counts it toward the camera, so every point is mirrored here, (x, z) to (x, -z), and nowhere else.
 */
export function createMainland(ctx: Context, opts: Options) {
  const world = new World(opts.seed, RADIUS), view = createWorldView(opts.seed);
  // ponytail: drawn in mainland coordinates, not relative to the chunk of the character. Float32 holds a millimetre to about 8,000 units from the arrival; rebase the group on the chunk if anyone walks that far.
  view.group.scale.z = -1;
  view.group.updateMatrixWorld(true);
  const place = (p: Point) => ({ x: p.x, z: -p.z });
  const landmark = (id: LandmarkId) => LANDMARKS.find((entry) => entry.id === id)!;

  let active = false, light: boolean | undefined, chunk = '', shown = -1;
  // The route still being searched for. A newer one that needs frames too takes its place.
  let search: Search | null = null;
  // The character in World coordinates.
  const at: Point = { x: 0, z: 0 };
  function follow(x: number, z: number) {
    at.x = x;
    at.z = z;
    const [cx, cz] = chunkOf(x, z), key = chunkKey(cx, cz);
    if (key === chunk) return;
    chunk = key;
    // Generation is synchronous: the collision of the new window is there before the next step asks for it. The cells that routes need follow in frame().
    world.update(cx, cz);
  }
  const surface: Surface = {
    height: 0,
    reach: CHUNK,
    blocked: (x, z, r) => world.blocked(x, -z, r),
    step(x, z, dx, dz, r) {
      const [nx, nz] = world.step(x, -z, dx, -dz, r);
      follow(nx, nz);
      return [nx, -nz];
    },
    path(fromX, fromZ, toX, toZ) {
      const job = world.plan(fromX, -fromZ, toX, -toZ);
      // The first slice runs at once: a short route on a warm window is there in the frame that asked for it.
      if (!job.run(performance.now() + SLICE)) search = job;
      return { get route() { return job.done ? job.route?.map(([x, z]): [number, number] => [x, -z]) ?? null : undefined; } };
    },
  };

  const hidden: THREE.Object3D[] = [];
  /** Takes the studio, its island and their lamps out of sight, or puts back what it took. The character, the sky light and the key light serve both sides. */
  function showStudio(on: boolean) {
    if (on) {
      for (const node of hidden) node.visible = true;
      hidden.length = 0;
      return;
    }
    for (const node of [...ctx.scene.children, ...ctx.world.children]) {
      if (!node.visible || node === ctx.world || node === ctx.player || node === view.group || node instanceof THREE.HemisphereLight || node instanceof THREE.DirectionalLight) continue;
      node.visible = false;
      hidden.push(node);
    }
  }

  function theme() {
    light = ctx.isLight();
    view.theme(light);
  }

  /** Crosses to the mainland: to the head of the trail, or to a bench to resume there. False, with nothing changed, when the far side will not take the character. */
  function cross(bench?: LandmarkId) {
    if (active) return true;
    const spot = bench ? landmark(bench).bench : landmark('arrival').entrance;
    follow(spot.x, spot.z);
    if (!ctx.travel(surface, spot.x, -spot.z)) return false;
    active = true;
    // The crossing is the loading point: the whole window is drawn before the first frame on the far side.
    view.sync(world.chunks, spot.x, spot.z, world.chunks.size);
    showStudio(false);
    ctx.scene.add(view.group);
    ctx.scene.fog = view.fog;
    theme();
    for (const target of targets) ctx.addTarget(target);
    opts.zone?.(true);
    return true;
  }

  /** Puts the character at a bench of the mainland it stands on already: where it comes to after a knock-out. A walk ends there. False, with the character where it was, when the bench will not take it. */
  function warp(bench: LandmarkId) {
    const spot = landmark(bench).bench, from = { ...at };
    follow(spot.x, spot.z);
    if (!active || !ctx.travel(surface, spot.x, -spot.z)) { follow(from.x, from.z); return false; }
    view.sync(world.chunks, spot.x, spot.z, world.chunks.size);
    return true;
  }

  /** Back to the island at spot, or at the room spawn when spot is taken. Everything of the studio is as it was before the character stands there. */
  function leave(spot: readonly [number, number] = opts.island) {
    if (!active) return;
    active = false;
    opts.zone?.(false);
    for (const target of targets) ctx.removeTarget(target.object);
    // Out of the scene, and out of the memory of the renderer: the next crossing is a loading point again.
    view.dispose();
    ctx.scene.fog = null;
    showStudio(true);
    if (!ctx.travel(null, spot[0], spot[1])) ctx.travel(null, ...ctx.home());
  }

  const forge = ctx.links.find(([, href]) => /shadowforge/i.test(href)), mail = ctx.links.find(([, href]) => href.startsWith('mailto:'));
  const target = (id: string, label: string, stand: Point, rest: Omit<FeatureTarget, 'object' | 'label' | 'mainland' | 'at'>): FeatureTarget => ({ object: view.marks[id], label, mainland: true, at: place(stand), ...rest });
  const targets: FeatureTarget[] = [
    target('arrival', 'Signpost · Studio Garden', landmark('arrival').interact, {
      action: () => 'Cross back to the island',
      use: () => { leave(); return 'Back in the Studio garden.'; },
    }),
    ...LANDMARKS.map(({ id, bench }) => target(id + ':bench', NAME[id] + ' bench', bench, { action: () => 'Rest on the bench', gesture: () => 'stretch', use: () => opts.rest(id) })),
    target('gallery', 'Gallery', landmark('gallery').interact, {
      action: () => shown < 0 ? 'Look at the artworks' : 'Next artwork',
      use: () => {
        if (!ctx.works.length) return 'The walls wait for the first print.';
        shown = (shown + 1) % ctx.works.length;
        return `Artwork ${shown + 1} of ${ctx.works.length}`;
      },
      card: () => ctx.works[shown] ? opts.card({ image: ctx.works[shown], alt: `Artwork ${shown + 1} of ${ctx.works.length} by ZhugeZ` }) : null,
    }),
    // Reading a card is the whole visit. Its link is an offer: nothing here opens a page or a mail by itself.
    target('workshop', 'Workshop', landmark('workshop').interact, {
      action: () => 'Look at the project',
      use: () => (forge ? 'ShadowForge is the project on this bench. The link opens it in a new tab.' : 'ShadowForge is the project on this bench.') + (opts.read?.('workshop:shadowforge') ?? ''),
      card: () => forge ? opts.card({ link: ['Open ShadowForge', forge[1]] }) : null,
    }),
    target('lighthouse', 'Lighthouse', landmark('lighthouse').interact, {
      action: () => 'Read the contact card',
      use: () => (mail ? `Say hello: ${mail[1].slice(7).split('?')[0]}` : 'The lamp is lit. The contact links are on the page.') + (opts.read?.('lighthouse:contact-card') ?? ''),
      card: () => mail ? opts.card({ link: ['Write an email', mail[1]] }) : null,
    }),
  ];

  return {
    get active() { return active; },
    /** For the checks: the surface, the generated land and what is drawn of it. */
    surface, world, view, targets,
    cross,
    warp,
    leave,
    /** The fixed tick (fight.ts) moves the character without surface.step: it reports each new position here, in World coordinates, so the window is loaded before the next tick. */
    follow,
    /** Once per drawn frame. True while a chunk still waits to be drawn. */
    frame() {
      if (!active) return false;
      if (light !== ctx.isLight()) theme();
      const deadline = performance.now() + SLICE;
      if (!search) world.warm(deadline);
      else if (search.run(deadline)) search = null;
      return view.sync(world.chunks, at.x, at.z) > 0;
    },
    dispose() {
      leave(ctx.home());
      view.dispose();
    },
  };
}
