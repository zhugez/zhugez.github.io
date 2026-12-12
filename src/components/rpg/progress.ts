// The .ts extension lets node load this module for the checks.
import { MAX_XP, maxHpOf, questReduce, validateQuestState, type QuestAction, type QuestState } from './quests.ts';

export const SAVE_KEY = 'zhugez.rpg.save';
// The garden bench on the island, then one bench at each landmark of the mainland (rpg/world.ts LANDMARKS).
const BENCHES = ['garden', 'arrival', 'gallery', 'workshop', 'lighthouse'] as const;

export type BenchId = (typeof BENCHES)[number];
export type Save = { v: 1; worldGen: 1; seed: number; bench: BenchId; peaceful: boolean } & QuestState;
export type Progress = { save: Save; hp: number };
/** xp: what a cleared bug is worth, a whole number above zero. peaceful: the setting in the journal. */
export type Action = { type: 'rest'; bench: BenchId } | { type: 'xp'; amount: number } | { type: 'peaceful'; on: boolean } | QuestAction;
export type Store = { getItem(key: string): string | null; setItem(key: string, value: string): void };

export const defaultSave = (): Save => ({ v: 1, worldGen: 1, seed: 808, bench: 'garden', xp: 0, quests: {}, records: [], peaceful: false });
export const maxHp = maxHpOf;
const isBench = (id: unknown): id is BenchId => BENCHES.includes(id as BenchId);
const whole = (value: unknown, max: number, fallback: number) => Number.isInteger(value) && (value as number) >= 0 && (value as number) <= max ? value as number : fallback;

/** An action that changes nothing returns the progress it was given, so the caller writes nothing. A claim is one transition: status, XP and record together. */
export function reduce(progress: Progress, action: Action): Progress {
  if (action.type === 'rest') {
    const hp = maxHp(progress.save.xp);
    return !isBench(action.bench) || (action.bench === progress.save.bench && hp === progress.hp) ? progress : { save: { ...progress.save, bench: action.bench }, hp };
  }
  if (action.type === 'xp') {
    const xp = Number.isSafeInteger(action.amount) && action.amount > 0 ? Math.min(MAX_XP, progress.save.xp + action.amount) : progress.save.xp;
    return xp === progress.save.xp ? progress : { save: { ...progress.save, xp }, hp: progress.hp };
  }
  if (action.type === 'peaceful') {
    const peaceful = action.on === true;
    return peaceful === progress.save.peaceful ? progress : { save: { ...progress.save, peaceful }, hp: progress.hp };
  }
  const quests = questReduce(progress.save, action);
  // A level gained raises the most HP, not the HP the character has now.
  return quests === progress.save ? progress : { save: { ...progress.save, ...quests }, hp: progress.hp };
}

export const encode = (save: Save) => JSON.stringify(save);

/** future: a save of a newer version, which must stay in storage untouched. resume: the save names a bench to come back to. */
export function decode(text: string | null): { save: Save; status: 'new' | 'saved' | 'corrupt' | 'future'; resume: boolean } {
  const save = defaultSave();
  if (text === null) return { save, status: 'new', resume: false };
  let raw: Record<string, unknown>;
  try { raw = JSON.parse(text); } catch { raw = null; }
  if (typeof raw !== 'object' || raw === null || !Number.isInteger(raw.v) || (raw.v as number) < 1) return { save, status: 'corrupt', resume: false };
  if (raw.v !== 1) return { save, status: 'future', resume: false };
  const resume = isBench(raw.bench);
  if (resume) save.bench = raw.bench as BenchId;
  save.seed = whole(raw.seed, 0xffffffff, save.seed);
  save.peaceful = raw.peaceful === true;
  // Quests, XP and records: known IDs only, and a claim that was paid stays paid (rpg/quests.ts).
  Object.assign(save, validateQuestState(raw));
  return { save, status: 'saved', resume };
}

/** Progress for one session. It writes after each change while storage works, and plays on without it when storage is denied, full or holds a newer save. */
export function openProgress(storage: () => Store) {
  let text: string | null = null, persistent = true;
  try { text = storage().getItem(SAVE_KEY); } catch { persistent = false; }
  const loaded = decode(text);
  if (loaded.status === 'future') persistent = false;
  let progress: Progress = { save: loaded.save, hp: maxHp(loaded.save.xp) }, resume = loaded.resume, rested = false;
  return {
    get progress() { return progress; },
    get persistent() { return persistent; },
    get resume() { return resume; },
    /** How the save read at the start of the session: 'saved' with resume false means it named an unknown bench. */
    status: loaded.status,
    dispatch(action: Action) {
      const next = reduce(progress, action);
      // The first rest of a session is its checkpoint: it is written even when it changes nothing. After it, a rest that changes nothing writes nothing.
      if (next === progress && (rested || action.type !== 'rest' || !isBench(action.bench))) return progress;
      if (action.type === 'rest') rested = true;
      progress = next;
      resume = true;
      // Another tab may have written a newer save since this one opened. Read before each write and leave a newer save alone.
      if (persistent) try {
        if (decode(storage().getItem(SAVE_KEY)).status === 'future') persistent = false;
        else storage().setItem(SAVE_KEY, encode(progress.save));
      } catch { persistent = false; }
      return progress;
    },
  };
}
