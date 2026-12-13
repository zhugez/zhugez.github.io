// The .ts extensions let node load this module for scripts/check-rpg-errands.mjs.
import * as THREE from 'three';
import type { FeatureTarget, FrameInfo, RoomContext } from '../room-feature.ts';
import { content, type GiverId, type Quest } from './content.ts';
import type { CardContent } from './mainland.ts';
import { journalEntries, levelOf, maxHpOf, questPrompts, type QuestAction, type QuestState } from './quests.ts';
import type { createWorldView } from './world-view.ts';

/** The errand on the card of a mascot: its steps, and the sleeve of its record once that is claimed. */
export type ErrandCard = { errand: string; steps: { text: string; done: boolean }[]; sleeve?: string };
type Context = Pick<RoomContext, 'player' | 'addTarget' | 'removeTarget' | 'start'>;
type Options = {
  state(): QuestState;
  /** Applies a quest action and returns the state after it: the same object when nothing changed. */
  dispatch(action: QuestAction): QuestState;
  /** Fetches the model of a mascot. When it fails her stand-in stays, and her target with it. */
  load(giver: GiverId): Promise<THREE.Object3D>;
  posterUrl: string;
  card(content: CardContent | ErrandCard): Node | null;
};

/** A mascot gets her model while the character is this near. Two of them stand 16 apart, so never two at once. */
const RANGE = 7;
/** How far the beam of the beacon is seen to turn. */
const SIGHT = 16;
const HEIGHT = 1.2;
/** A mascot looks a little toward the trail at her side. */
const TURN = 0.3;
/** What each step of an errand asks for, by the ID of its objective in content.ts. */
export const STEPS: Record<string, string> = {
  'gallery:break': 'Look at the print “Break the code”',
  'workshop:shadowforge': 'Read the ShadowForge card',
  'workshop:test-console': 'Run the test console',
  'lighthouse:contact-card': 'Read the contact card',
  'lighthouse:beacon': 'Light the beacon',
};
/** What a mascot says: with the errand to offer, while it waits, with the record to hand over, and ever after. */
const LINES: Record<Quest['id'], { offer: string; wait: string; claim: string; done: string }> = {
  'first-print': {
    offer: 'This wall needs its first print! Have a look at “Break the code”, left of the door.',
    wait: 'The print hangs left of the door. Go on, have a look!',
    claim: 'You saw it? Then it is hung! Here, a record for you.',
    done: 'The gallery looks happier already.',
  },
  'workbench-notes': {
    offer: 'Mic check, one, two! Read the ShadowForge card, then run the test console by the door.',
    wait: 'Two things: the ShadowForge card and the test console by the door.',
    claim: 'The demo ran! Take the patch notes with you, on vinyl.',
    done: 'Everything here is in tune. Thank you!',
  },
  'light-on': {
    offer: 'It gets dark out here. Read the contact card, then light the beacon at the switch by the steps.',
    wait: 'The contact card is on its post, and the switch of the beacon is by the steps.',
    claim: 'Now everyone finds the way home! This record is yours.',
    done: 'Look how far the light goes!',
  },
};
/** The name of a mascot, a landmark or a record is its ID in title case. */
const title = (id: string) => id.split('-').map((word) => word[0].toUpperCase() + word.slice(1)).join(' ');

export function journalOf(state: QuestState) {
  const level = levelOf(state.xp), next: number | undefined = content.levelStarts[level];
  return {
    level,
    xp: state.xp,
    maxHp: maxHpOf(state.xp),
    /** XP still missing for the next level; null at the last one. */
    toNext: next === undefined ? null : next - state.xp,
    errands: journalEntries(state).map(({ quest, status, objectives }) => ({
      title: quest.title,
      status,
      from: `${title(quest.giver)} · ${title(quest.at)}`,
      steps: objectives.map(({ id, done }) => ({ text: STEPS[id], done: done || status === 'claimed' })),
    })),
    // No track ships yet (content.ts), so a record says so and unlocks nothing.
    records: content.records.filter(({ id }) => state.records.includes(id)).map(({ id }) => ({ name: title(id), song: 'coming soon' })),
  };
}

function release(object: THREE.Object3D) {
  // A skeleton is shared by the skinned meshes of a mascot: its bone texture is released once.
  const textures = new Set<THREE.Texture>(), skeletons = new Set<THREE.Skeleton>();
  object.removeFromParent();
  object.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    if (node instanceof THREE.SkinnedMesh) skeletons.add(node.skeleton);
    node.geometry.dispose();
    for (const material of [node.material].flat() as THREE.Material[]) {
      for (const value of Object.values(material)) if (value instanceof THREE.Texture) textures.add(value);
      material.dispose();
    }
  });
  textures.forEach((texture) => texture.dispose());
  skeletons.forEach((skeleton) => skeleton.dispose());
}

/**
 * The mascots of the mainland and their errands: who stands where, what she says, and the props that count as steps.
 * A mascot is a target whether or not her model ever arrives: the pick bounds and the stand-in are there from the start.
 */
export function createErrands(ctx: Context, view: ReturnType<typeof createWorldView>, opts: Options) {
  const group = new THREE.Group();
  group.name = 'rpg_errands';
  // The view is mirrored (mainland.ts). This turns it back, so a mascot is not her mirror image: in here z is the z of the scene.
  group.scale.z = -1;
  view.group.add(group);
  // The stand-in: a pawn in the colour of her hair, one draw call.
  const figure = new THREE.LatheGeometry([[0.24, 0], [0.09, 0.72], [0.2, 0.84], [0.21, 1], [0.12, 1.14], [0, 1.2]].map(([r, y]) => new THREE.Vector2(r, y)), 7);
  const paint: Record<GiverId, THREE.Material> = {
    encore: new THREE.MeshStandardMaterial({ color: '#f08fb0', roughness: 0.9, flatShading: true }),
    miku: new THREE.MeshStandardMaterial({ color: '#39c5bb', roughness: 0.9, flatShading: true }),
  };
  const npcs = content.quests.map((quest) => {
    const id = 'npc:' + quest.at, spot = new THREE.Group(), standIn = new THREE.Mesh(figure, paint[quest.giver]);
    spot.position.set(view.marks[id].position.x, 0, -view.marks[id].position.z);
    spot.rotation.y = TURN;
    spot.add(standIn);
    group.add(spot);
    return { quest, id, spot, standIn };
  });
  type Npc = (typeof npcs)[number];

  // resident: the mascot whose model is here or on its way. loading: a request is out; no other starts before it ends.
  // queued: the nearest mascot waits for that request to end; the room is woken then, so hers starts without a frame from elsewhere.
  let resident: Npc | null = null, model: THREE.Object3D | null = null, loading = false, queued = false;
  let pivots: Record<string, THREE.Object3D | undefined> = {};
  function dismiss() {
    // The pivots are those of the model: without one there is nothing to forget, and nothing is allocated.
    if (model) { release(model); pivots = {}; }
    if (resident) resident.standIn.visible = true;
    model = resident = null;
    queued = false;
  }
  /** Frees what the renderer holds of the stand-ins. Nothing here is lost: drawn again, three uploads them again. */
  function free() {
    figure.dispose();
    Object.values(paint).forEach((material) => material.dispose());
  }
  /** Gives npc her model: one model and one request at most. A load that ends after its mascot was dismissed is thrown away, and only then is the next one asked for. */
  function attend(npc: Npc) {
    if (npc === resident) return;
    dismiss();
    if (loading) { queued = true; return; }
    resident = npc;
    loading = true;
    opts.load(npc.quest.giver).then((object) => {
      if (resident !== npc) { release(object); return; }
      // The exact bounds: the skinned meshes of Encore keep none of their own.
      const box = new THREE.Box3().setFromObject(object, true), scale = HEIGHT / (box.max.y - box.min.y);
      object.scale.setScalar(scale);
      object.position.y = -box.min.y * scale;
      pivots = Object.fromEntries(['body', 'head', 'tail_l', 'tail_r'].map((name) => [name, object.getObjectByName(name)]));
      npc.spot.add(object);
      npc.standIn.visible = false;
      model = object;
      ctx.start();
      // A failed load is not asked for again while she stays the nearest: her stand-in serves.
    }).catch(() => {}).finally(() => {
      loading = false;
      if (queued) ctx.start();
    });
  }

  /** Reports an objective, and returns the news of it for the card: empty unless a step was newly done, so each is said once. */
  function objective(event: 'inspect' | 'use', id: string) {
    const before = opts.state(), after = opts.dispatch({ type: 'objective', event, id });
    const quest = content.quests.find((entry) => after.quests[entry.id] !== before.quests[entry.id]);
    if (!quest) return '';
    const { status, seen } = after.quests[quest.id];
    return status === 'complete' ? ` · Quest complete: ${quest.title}. Tell ${title(quest.giver)}.` : ` · Step ${seen.length} of ${quest.all.length} done: ${quest.title}`;
  }

  function talk({ quest }: Npc) {
    const before = opts.state(), kind = questPrompts(before, quest.giver, quest.at)[0]?.kind;
    const after = opts.dispatch({ type: 'talk', giver: quest.giver, at: quest.at }), words = LINES[quest.id];
    if (kind === 'accept') return `${words.offer} · Quest accepted: ${quest.title}`;
    if (kind !== 'claim') return before.quests[quest.id]?.status === 'claimed' ? words.done : words.wait;
    const level = levelOf(after.xp);
    return `${words.claim} · Quest claimed: ${quest.title} · +${quest.reward.xp} XP · Record: ${title(quest.reward.record)}`
      + (level > levelOf(before.xp) ? ` · Level ${level}: max HP ${maxHpOf(after.xp)}` : '');
  }

  function errandCard(quest: Quest): ErrandCard {
    const progress = opts.state().quests[quest.id], claimed = progress?.status === 'claimed';
    return {
      errand: quest.title,
      steps: quest.all.map(({ id }) => ({ text: STEPS[id], done: claimed || !!progress?.seen.includes(id) })),
      sleeve: claimed ? title(quest.reward.record) : undefined,
    };
  }

  const target = (id: string, label: string, rest: Omit<FeatureTarget, 'object' | 'label' | 'mainland' | 'at'>): FeatureTarget =>
    ({ object: view.marks[id], label, mainland: true, at: { x: view.stands[id].x, z: -view.stands[id].z }, ...rest });
  const targets: FeatureTarget[] = [
    ...npcs.map((npc) => target(npc.id, `${title(npc.quest.giver)} · ${title(npc.quest.at)}`, {
      action: () => 'Talk to ' + title(npc.quest.giver),
      gesture: () => 'wave',
      use: () => talk(npc),
      card: () => opts.card(errandCard(npc.quest)),
    })),
    target('gallery:break', 'Gallery print', {
      action: () => 'Look at the print',
      use: () => 'Break the code · a glitch print, the first on this wall.' + objective('inspect', 'gallery:break'),
      card: () => opts.card({ image: opts.posterUrl, alt: 'The poster “Break the code”' }),
    }),
    target('workshop:test-console', 'Workshop console', {
      action: () => 'Run the test console',
      gesture: () => 'press',
      use: () => 'All checks green: the studio demo runs.' + objective('use', 'workshop:test-console'),
    }),
    target('lighthouse:beacon', 'Lighthouse beacon', {
      action: () => view.beacon.visible ? 'Dim the beacon' : 'Light the beacon',
      gesture: () => 'press',
      use: () => {
        view.beacon.visible = !view.beacon.visible;
        // Only lighting it is the step: dimming a beacon that was lit before the errand began is none.
        return view.beacon.visible ? 'The beacon is lit: it shows the way home.' + objective('use', 'lighthouse:beacon') : 'The beacon is dimmed. The lamp stays on.';
      },
    }),
  ];

  return {
    targets, npcs,
    get model() { return model; },
    objective,
    /** The errands follow the crossing: their targets are there on the mainland only, and no model outlives the way back. */
    zone(on: boolean) {
      for (const entry of targets) {
        if (on) ctx.addTarget(entry);
        else ctx.removeTarget(entry.object);
      }
      if (!on) { dismiss(); free(); }
    },
    /** Once per drawn frame on the mainland. True while something of the errands moves. */
    frame({ now, animate }: Pick<FrameInfo, 'now' | 'animate'>) {
      const { x, z } = ctx.player.position, off = (at: THREE.Vector3, sign: number) => Math.hypot(at.x - x, at.z * sign - z);
      const near = npcs.find(({ spot }) => off(spot.position, 1) < RANGE);
      // Out of every range nobody keeps a model, and one still on its way is thrown away when it arrives. That is done once, on the way out of the range.
      if (near) attend(near);
      else if (resident || queued) dismiss();
      if (!animate) return false;
      const sweep = view.beacon.visible && off(view.beacon.position, -1) < SIGHT;
      if (sweep) view.beacon.rotation.y = now / 2400;
      if (!model || near !== resident) return sweep;
      // A light idle: she breathes, sways and her tails swing. The pivots rest at no rotation in both models.
      const t = now / 1000, breathe = Math.sin(t * 1.9), sway = Math.sin(t * 1.3), swing = Math.sin(t * 2.2) * 0.07;
      pivots.body?.scale.setY(1 + breathe * 0.012);
      pivots.body?.rotation.set(0, 0, sway * 0.025);
      pivots.head?.rotation.set(breathe * 0.02, 0, -sway * 0.03);
      pivots.tail_l?.rotation.set(0, 0, swing);
      pivots.tail_r?.rotation.set(0, 0, swing);
      return true;
    },
    dispose() {
      dismiss();
      group.removeFromParent();
      free();
    },
  };
}
