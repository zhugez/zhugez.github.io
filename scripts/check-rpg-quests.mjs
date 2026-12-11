import assert from 'node:assert/strict';
import { content } from '../src/components/rpg/content.ts';
import {
  journalEntries, knownQuestIds, knownRecordIds, levelOf, maxHpOf, questPrompts,
  questReduce, unlockedSongs, validateQuestState,
} from '../src/components/rpg/quests.ts';
import { LANDMARKS } from '../src/components/rpg/world.ts';

const givers = ['encore', 'miku'];
const landmarks = LANDMARKS.map(({ id }) => id);
assert.deepEqual(knownQuestIds, ['first-print', 'workbench-notes', 'light-on']);
assert.deepEqual(knownRecordIds, ['paper-side', 'patch-notes', 'night-signal']);
assert.deepEqual(content.records.map(({ song }) => song), ['paper-lantern', 'soft-reset', 'harbour-light']);
assert.deepEqual(content.quests.map(({ giver, at, all, reward }) => [giver, at, all.map(({ event, id }) => `${event}:${id}`), reward]), [
  ['encore', 'gallery', ['inspect:gallery:break'], { xp: 40, record: 'paper-side' }],
  ['miku', 'workshop', ['inspect:workshop:shadowforge', 'use:workshop:test-console'], { xp: 60, record: 'patch-notes' }],
  ['encore', 'lighthouse', ['inspect:lighthouse:contact-card', 'use:lighthouse:beacon'], { xp: 80, record: 'night-signal' }],
]);
assert.equal(new Set(content.quests.flatMap(({ all }) => all.map(({ id }) => id))).size, 5, 'Objective IDs are unique');
for (const quest of content.quests) {
  assert.ok(givers.includes(quest.giver), `${quest.id} has a known mascot`);
  assert.ok(landmarks.includes(quest.at), `${quest.id} has a known landmark`);
  assert.ok(knownRecordIds.includes(quest.reward.record), `${quest.id} has a known record`);
  for (const { id } of quest.all) assert.equal(id.split(':')[0], quest.at, `${id} is local to its quest giver`);
}

assert.deepEqual(content.levelStarts, [0, 40, 100, 180, 280]);
for (const [xp, level] of [[0, 1], [39, 1], [40, 2], [99, 2], [100, 3], [179, 3], [180, 4], [279, 4], [280, 5], [1e6, 5]]) {
  assert.equal(levelOf(xp), level, `XP ${xp} gives level ${level}`);
  assert.equal(maxHpOf(xp), 5 + level, `Level ${level} gives ${5 + level} max HP`);
}

const fresh = { quests: {}, xp: 0, records: [] };
const freeze = (value) => {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  }
  return value;
};
const step = (state, action) => questReduce(freeze(state), freeze(action));
const reload = (state) => {
  const loaded = validateQuestState(JSON.parse(JSON.stringify({ v: 1, ...state })));
  assert.deepEqual(loaded, state, 'The quest subset of a v1 save round-trips');
  return loaded;
};
assert.deepEqual(journalEntries(fresh), []);
assert.deepEqual(unlockedSongs(fresh.records), []);
for (const quest of content.quests) {
  const { id, giver, at, all, reward } = quest;
  const talk = { type: 'talk', giver, at };
  const wrongGiver = { ...talk, giver: givers.find((name) => name !== giver) };
  const wrongPlace = { ...talk, at: 'arrival' };
  const events = all.map((objective) => ({ type: 'objective', ...objective })).reverse();
  assert.deepEqual(questPrompts(fresh, giver, at), [{ quest, kind: 'accept' }]);
  assert.deepEqual(questPrompts(fresh, giver, wrongPlace.at), []);
  assert.equal(step(fresh, wrongGiver), fresh, 'The wrong giver cannot accept');
  assert.equal(step(fresh, wrongPlace), fresh, 'The wrong landmark cannot accept');
  for (const event of events) assert.equal(step(fresh, event), fresh, 'Objectives are ignored before accepting');
  let state = reload(step(fresh, talk));
  assert.deepEqual(state.quests[id], { status: 'accepted', seen: [] });
  assert.deepEqual(questPrompts(state, giver, at), []);
  assert.equal(step(state, talk), state, 'Talking before completion cannot claim');
  assert.equal(step(state, { type: 'objective', event: 'inspect', id: 'arrival:other' }), state, 'An unrelated objective is ignored');
  assert.equal(step(state, { ...events[0], event: events[0].event === 'use' ? 'inspect' : 'use' }), state, 'Event type and ID must both match');

  const seen = [];
  for (const event of events) {
    state = reload(step(state, event));
    seen.push(event.id);
    const status = seen.length === events.length ? 'complete' : 'accepted';
    assert.deepEqual(state, { ...fresh, quests: { [id]: { status, seen } } }, 'No reward is paid for marking objectives');
    assert.equal(step(state, event), state, 'Repeating an objective after reload is a no-op');
    if (status === 'accepted') assert.equal(step(state, talk), state, 'Partial completion still cannot claim');
    assert.deepEqual(journalEntries(state), [{ quest, status, objectives: all.map((objective) => ({ ...objective, done: seen.includes(objective.id) })) }]);
  }

  assert.deepEqual(questPrompts(state, giver, at), [{ quest, kind: 'claim' }]);
  assert.equal(step(state, wrongGiver), state, 'The wrong giver cannot pay the reward');
  assert.equal(step(state, wrongPlace), state, 'The wrong landmark cannot pay the reward');
  const preowned = step({ ...state, records: [reward.record], xp: 1e6 }, talk);
  assert.deepEqual(preowned, { quests: { [id]: { status: 'claimed', seen } }, xp: 1e6, records: [reward.record] }, 'Claim neither duplicates a record nor exceeds the v1 XP range');
  state = step(state, talk);
  assert.deepEqual(state, { quests: { [id]: { status: 'claimed', seen } }, xp: reward.xp, records: [reward.record] }, 'Claim, XP and record arrive together');
  assert.deepEqual(questPrompts(state, giver, at), []);
  assert.equal(journalEntries(state)[0].status, 'claimed');
  assert.deepEqual(unlockedSongs([reward.record, 'unknown', reward.record]), [content.records.find(({ id }) => id === reward.record).song]);
  assert.equal(step(state, talk), state, 'A duplicate claim does not pay');
  state = reload(state);
  assert.equal(step(state, talk), state, 'Reloading does not make the reward payable again');
  for (const event of events) assert.equal(step(state, event), state, 'Claimed quests ignore more objectives');
}

const dirty = freeze({ xp: 40, records: [...Array(10_000).fill('paper-side'), 'patch-notes', 'moon', 7], quests: {
  'first-print': { status: 'claimed', seen: ['moon', 'workshop:test-console', ...Array(10_000).fill('gallery:break')] },
  'workbench-notes': { status: 'complete', seen: ['workshop:test-console', 'gallery:break', 7] },
  'light-on': { status: 'offered', seen: [] },
  'unknown-quest': { status: 'accepted', seen: [] },
} });
assert.deepEqual(validateQuestState(dirty), { xp: 40, records: ['paper-side', 'patch-notes'], quests: {
  'first-print': { status: 'claimed', seen: ['gallery:break'] },
  'workbench-notes': { status: 'accepted', seen: ['workshop:test-console'] },
} }, 'Unknown IDs, invalid statuses, nonlocal objectives and oversized duplicate lists are normalized');
const damaged = validateQuestState({ xp: 40, quests: { 'first-print': { status: 'claimed' } }, records: ['paper-side'] });
assert.equal(step(damaged, { type: 'talk', giver: 'encore', at: 'gallery' }), damaged, 'Missing objective history cannot reopen a claim');
for (const xp of [-1, 0.5, Infinity, 1e6 + 1, '40']) assert.deepEqual(validateQuestState({ xp, quests: [], records: 'paper-side' }), fresh);
assert.deepEqual(validateQuestState(null), fresh);

console.log('PASS check-rpg-quests: content IDs, local quest lifecycle, single rewards, levels, validation and immutable updates');
