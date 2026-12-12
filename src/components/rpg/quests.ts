import { content, type GiverId, type LandmarkId, type ObjectiveEvent, type Quest, type SongId } from './content.ts';

export type QuestStatus = 'accepted' | 'complete' | 'claimed';
export type QuestProgress = { status: QuestStatus; seen: string[] };
export type QuestState = { quests: Record<string, QuestProgress>; xp: number; records: string[] };
export type QuestAction = { type: 'talk'; giver: GiverId; at: LandmarkId } | ({ type: 'objective' } & ObjectiveEvent);
export type QuestPrompt = { quest: Quest; kind: 'accept' | 'claim' };
export type JournalEntry = { quest: Quest; status: QuestStatus; objectives: (ObjectiveEvent & { done: boolean })[] };

export const MAX_XP = 1e6;
export const knownQuestIds: readonly string[] = content.quests.map(({ id }) => id);
export const knownRecordIds: readonly string[] = content.records.map(({ id }) => id);
export const levelOf = (xp: number): number => content.levelStarts.reduce((level, start, index) => xp >= start ? index + 1 : level, 1);
export const maxHpOf = (xp: number): number => 6 + (levelOf(xp) - 1);

export function questPrompts(state: QuestState, giver: GiverId, at: LandmarkId): QuestPrompt[] {
  const prompts: QuestPrompt[] = [];
  for (const quest of content.quests) {
    if (quest.giver !== giver || quest.at !== at) continue;
    const status = state.quests[quest.id]?.status;
    if (!status) prompts.push({ quest, kind: 'accept' });
    else if (status === 'complete') prompts.push({ quest, kind: 'claim' });
  }
  return prompts;
}

export function journalEntries(state: QuestState): JournalEntry[] {
  const entries: JournalEntry[] = [];
  for (const quest of content.quests) {
    const progress = state.quests[quest.id];
    if (!progress) continue;
    entries.push({ quest, status: progress.status, objectives: quest.all.map((objective) => ({ ...objective, done: progress.seen.includes(objective.id) })) });
  }
  return entries;
}

export const unlockedSongs = (records: readonly string[]): SongId[] =>
  content.records.filter(({ id }) => records.includes(id)).map(({ song }) => song);

export function questReduce(state: QuestState, action: QuestAction): QuestState {
  if (action.type === 'talk') {
    const prompt = questPrompts(state, action.giver, action.at)[0];
    if (!prompt) return state;
    const { id, reward } = prompt.quest;
    if (prompt.kind === 'accept') return { ...state, quests: { ...state.quests, [id]: { status: 'accepted', seen: [] } } };
    return {
      ...state,
      quests: { ...state.quests, [id]: { ...state.quests[id], status: 'claimed' } },
      xp: Math.min(MAX_XP, state.xp + reward.xp),
      records: state.records.includes(reward.record) ? state.records : [...state.records, reward.record],
    };
  }
  if (action.type !== 'objective') return state;
  let quests = state.quests;
  for (const quest of content.quests) {
    const progress = quests[quest.id];
    if (progress?.status !== 'accepted' || progress.seen.includes(action.id)) continue;
    if (!quest.all.some(({ event, id }) => event === action.event && id === action.id)) continue;
    const seen = [...progress.seen, action.id];
    quests = { ...quests, [quest.id]: { status: seen.length === quest.all.length ? 'complete' : 'accepted', seen } };
  }
  return quests === state.quests ? state : { ...state, quests };
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function knownIdsIn(raw: unknown, allowed: readonly string[]): string[] {
  if (!Array.isArray(raw)) return [];
  const ids = new Set<string>();
  for (const id of raw) {
    if (typeof id === 'string' && allowed.includes(id)) ids.add(id);
    if (ids.size === allowed.length) break;
  }
  return [...ids];
}

export function validateQuestState(raw: unknown): QuestState {
  const quests: QuestState['quests'] = {};
  if (!isObject(raw)) return { quests, xp: 0, records: [] };
  if (isObject(raw.quests)) for (const quest of content.quests) {
    const entry = raw.quests[quest.id];
    if (!isObject(entry) || (entry.status !== 'accepted' && entry.status !== 'complete' && entry.status !== 'claimed')) continue;
    const seen = knownIdsIn(entry.seen, quest.all.map(({ id }) => id));
    // A damaged objective list must not make an already paid claim payable again.
    const status = entry.status === 'claimed' ? 'claimed' : seen.length === quest.all.length ? 'complete' : 'accepted';
    quests[quest.id] = { status, seen };
  }
  const xp = typeof raw.xp === 'number' && Number.isInteger(raw.xp) && raw.xp >= 0 && raw.xp <= MAX_XP ? raw.xp : 0;
  return { quests, xp, records: knownIdsIn(raw.records, knownRecordIds) };
}
