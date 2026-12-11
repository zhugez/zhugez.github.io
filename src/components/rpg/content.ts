import type { Landmark } from './world.ts';

export type LandmarkId = Landmark['id'];
export type GiverId = 'encore' | 'miku';
export type ObjectiveEvent = { event: 'inspect' | 'use'; id: string };

type QuestContent = {
  id: string;
  giver: GiverId;
  at: LandmarkId;
  title: string;
  all: readonly (ObjectiveEvent & { id: `${LandmarkId}:${string}` })[];
  reward: { xp: number; record: string };
};

export const content = {
  levelStarts: [0, 40, 100, 180, 280],
  quests: [
    { id: 'first-print', giver: 'encore', at: 'gallery', title: 'Hang the first print', all: [
      { event: 'inspect', id: 'gallery:break' },
    ], reward: { xp: 40, record: 'paper-side' } },
    { id: 'workbench-notes', giver: 'miku', at: 'workshop', title: 'Run a studio demo', all: [
      { event: 'inspect', id: 'workshop:shadowforge' },
      { event: 'use', id: 'workshop:test-console' },
    ], reward: { xp: 60, record: 'patch-notes' } },
    { id: 'light-on', giver: 'encore', at: 'lighthouse', title: 'Light the way home', all: [
      { event: 'inspect', id: 'lighthouse:contact-card' },
      { event: 'use', id: 'lighthouse:beacon' },
    ], reward: { xp: 80, record: 'night-signal' } },
  ],
  // Song IDs are reserved for original or cleared tracks to be supplied with playback.
  records: [
    { id: 'paper-side', song: 'paper-lantern' },
    { id: 'patch-notes', song: 'soft-reset' },
    { id: 'night-signal', song: 'harbour-light' },
  ],
} as const satisfies {
  levelStarts: readonly number[];
  quests: readonly QuestContent[];
  records: readonly { id: string; song: string }[];
};

export type Quest = (typeof content.quests)[number];
export type SongId = (typeof content.records)[number]['song'];
