import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createCombat, tick, TICK } from '../src/components/rpg/combat.ts';
import { createCombatView, HIT_LABEL_LIFETIME, projectHitLabel, scenePoint } from '../src/components/rpg/combat-view.ts';
import { advance, chunkSpawns, createCombatWorld, createEncounters } from '../src/components/rpg/encounters.ts';
import { chunkKey, chunkOf, LANDMARKS, reserved, World } from '../src/components/rpg/world.ts';

const PLAYER_RADIUS = 0.17, BUG_RADIUS = 0.2;
const arrival = LANDMARKS[0].entrance;
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const residentSpawns = (world) => [...world.chunks.values()].flatMap((chunk) => chunkSpawns(world, chunk));

{
  const mainland = new World(808, PLAYER_RADIUS), reverse = new World(808, PLAYER_RADIUS);
  mainland.update(0, 0);
  const first = mainland.chunks.get('-1,0'), starter = chunkSpawns(mainland, first);
  assert.equal(starter.length, 1);
  assert.equal(starter[0].hp, 2);
  assert.ok(distance(starter[0], arrival) <= 20);
  const farther = chunkSpawns(mainland, mainland.chunks.get('-1,1'));
  assert.equal(farther.length, 3);
  assert.ok(farther.every((bug) => distance(bug, arrival) > 20));
  assert.deepEqual(new Set(farther.map((bug) => bug.hp)), new Set([3, 4]));
  reverse.update(2, 0);
  reverse.update(0, 0);
  for (const chunk of mainland.chunks.values()) {
    const spawns = chunkSpawns(mainland, chunk);
    assert.deepEqual(spawns, chunkSpawns(reverse, reverse.chunks.get(chunkKey(chunk.cx, chunk.cz))));
    for (const bug of spawns) {
      assert.equal(reserved(bug.x, bug.z, BUG_RADIUS), false, 'outside trails, benches, landmark footprints and interaction aprons');
      assert.equal(mainland.blocked(bug.x, bug.z, BUG_RADIUS), false, 'outside water and props');
    }
  }
  const authored = mainland.chunks.get('0,0');
  authored.enemySlots = [LANDMARKS[0].bench, { x: 8, z: 6 }, { x: 8, z: 12 }];
  assert.deepEqual(chunkSpawns(mainland, authored), [], 'reject even a supplied slot in a bench apron, footprint, or trail');
  const noStarter = new World(0, PLAYER_RADIUS);
  noStarter.update(0, 0);
  assert.deepEqual(residentSpawns(noStarter), [], 'a seed without a near clearing adds no synthetic starter');
  noStarter.update(2, 0);
  const farOnly = residentSpawns(noStarter);
  assert.ok(farOnly.length > 0 && farOnly.every((bug) => distance(bug, arrival) > 20 && [3, 4].includes(bug.hp)));
  mainland.update(5, 5);
  assert.deepEqual(chunkSpawns(mainland, first), [], 'an evicted descriptor cannot spawn');
}

{
  const world = new World(1, PLAYER_RADIUS);
  world.update(4, 4);
  const player = { x: 77.429, z: 81.084 };
  const nearby = residentSpawns(world).filter((bug) => distance(bug, player) <= 10);
  assert.ok(nearby.length > 6 && nearby.length < residentSpawns(world).length, 'fixture has a crowd and out-of-range bugs');
  const farther = residentSpawns(world).find((bug) => distance(bug, player) > 10);
  const encounters = createEncounters(world), start = createCombat(player);
  let spawnChecks = 0;
  const blocked = world.blocked.bind(world);
  world.blocked = (x, z, radius) => {
    if (radius === BUG_RADIUS) spawnChecks++;
    return blocked(x, z, radius);
  };
  const synced = encounters.sync(start);
  assert.ok(spawnChecks > 0, 'collision-check slots on the first sync');
  assert.deepEqual(synced.enemies.map(({ id }) => id), nearby.sort((a, b) => distance(a, player) - distance(b, player)).slice(0, 6).map(({ id }) => id));
  spawnChecks = 0;
  world.update(4, 4);
  assert.strictEqual(encounters.sync(synced), synced, 'sync retains the active combat state');
  assert.ok(encounters.sync(createCombat(farther)).enemies.some((bug) => bug.id === farther.id), 'activation changes with distance inside the same window');
  const { state } = encounters.tick(start, {}, false, 'garden');
  assert.equal(state.enemies.length, 6);
  assert.equal(spawnChecks, 0, 'unchanged residents do not recheck spawn collisions');
  world.update(100, -100);
  assert.deepEqual(encounters.sync(state).enemies, []);
  world.update(4, 4);
  spawnChecks = 0;
  assert.equal(encounters.sync(start).enemies.length, 6);
  assert.ok(spawnChecks > 0, 'recheck slots after the resident window changes');
}

{
  assert.deepEqual(advance(0, TICK * 0.5), { acc: TICK * 0.5, ticks: 0 });
  assert.deepEqual(advance(TICK * 0.5, TICK * 0.5), { acc: 0, ticks: 1 });
  assert.deepEqual(advance(0, TICK * 3.5), { acc: TICK * 3.5 - TICK * 3, ticks: 3 });
  const stalled = advance(TICK / 2, 10);
  assert.deepEqual(stalled, { acc: 0, ticks: 3 });
  assert.deepEqual(advance(stalled.acc, 0), { acc: 0, ticks: 0 }, 'no catch-up debt after a stall');
  for (const invalid of [NaN, -1, Infinity, -Infinity]) {
    assert.deepEqual(advance(invalid, TICK), { acc: 0, ticks: 1 }, 'invalid accumulator starts from zero');
    assert.deepEqual(advance(TICK / 2, invalid), { acc: TICK / 2, ticks: 0 }, 'invalid dt contributes zero');
  }
  assert.deepEqual(advance(0, NaN), { acc: 0, ticks: 0 });
}

const fixture = (solids = []) => {
  const world = new World(808, PLAYER_RADIUS);
  world.update(5, 5);
  const chunk = world.chunks.get('5,5');
  chunk.solids = solids;
  chunk.water = [];
  chunk.enemySlots = [{ x: 88, z: 88 }];
  return world;
};

{
  const wall = { x0: 88.44, z0: 86, x1: 88.46, z1: 90 };
  const world = fixture([wall]), adapter = createCombatWorld(world, true);
  const chunk = world.chunks.get('5,5');
  chunk.enemySlots.push({ x: 88.45, z: 88 });
  assert.equal(chunkSpawns(world, chunk).length, 1, 'reject a slot occupied by a solid');
  const right = { x: 89, z: 88 }, left = { x: 88, z: 88 };
  assert.equal(adapter.peaceful, true);
  assert.equal(createCombatWorld(world).peaceful, false);
  assert.equal(adapter.rng(0), 1013904223);
  assert.equal(adapter.rng(0xffffffff), adapter.rng(-1));
  assert.equal(adapter.losBlocked(left, right), true);
  assert.equal(adapter.losBlocked(left, { x: left.x, z: left.z + 1 }), false);
  const [x, z] = adapter.move(right.x, right.z, -2, 0);
  assert.ok(x >= wall.x1 + PLAYER_RADIUS && x < right.x && z === right.z, 'player reaches but does not tunnel through a thin solid');
  const radiusCalls = [], step = world.step.bind(world);
  world.step = (x, z, dx, dz, radius) => {
    radiusCalls.push(radius);
    return step(x, z, dx, dz, radius);
  };
  const encounter = createEncounters(world);
  let { state } = encounter.tick(createCombat(right), {}, false, 'garden');
  for (let i = 0; i < 30; i++) {
    radiusCalls.length = 0;
    ({ state } = encounter.tick(state, { walk: { x: -0.03, z: 0 } }, false, 'garden'));
    assert.deepEqual(radiusCalls, [PLAYER_RADIUS, BUG_RADIUS]);
    assert.ok(state.player.x >= wall.x1 + PLAYER_RADIUS);
    assert.ok(state.enemies[0].x <= wall.x0 - BUG_RADIUS);
  }
  assert.ok(state.enemies[0].x > left.x, 'bug approaches and stops at its side of the solid');
  radiusCalls.length = 0;
  encounter.tick(state, { walk: { x: NaN, z: 0 } }, false, 'garden');
  assert.deepEqual(radiusCalls, [BUG_RADIUS], 'ignored input does not consume the player move');
  radiusCalls.length = 0;
  ({ state } = encounter.tick(state, { dodge: true }, false, 'garden'));
  assert.deepEqual(radiusCalls, [PLAYER_RADIUS, BUG_RADIUS], 'dodge uses the player footprint without walk input');
  assert.ok(state.player.dodgeTicks > 1);
  for (let remaining = state.player.dodgeTicks; remaining > 0; remaining--) {
    radiusCalls.length = 0;
    ({ state } = encounter.tick(state, {}, false, 'garden'));
    assert.deepEqual(radiusCalls, [PLAYER_RADIUS, BUG_RADIUS], 'ongoing dodge sweeps the player first on every tick');
  }
  assert.equal(state.player.dodgeTicks, 0);
  assert.ok(state.player.dodgeCooldown > 1);
  radiusCalls.length = 0;
  const rejected = encounter.tick(state, { dodge: true }, false, 'garden');
  assert.equal(rejected.events.some((event) => event.type === 'dodge'), false);
  assert.deepEqual(radiusCalls, [BUG_RADIUS], 'a cooldown-rejected dodge does not consume a player move');
}

{
  const world = fixture(), encounters = createEncounters(world), at = { x: 88, z: 88 };
  const moves = [], step = world.step.bind(world);
  world.step = (x, z, dx, dz, radius) => {
    moves.push([x, z, radius]);
    return step(x, z, dx, dz, radius);
  };
  const { state } = encounters.tick(createCombat(at), {}, false, 'garden');
  assert.deepEqual(moves, []);
  assert.equal(state.enemies[0].phase, 'approach');
  encounters.tick(state, { walk: { x: 1, z: 0 } }, false, 'garden');
  assert.deepEqual(moves, [[at.x, at.z, PLAYER_RADIUS], [at.x, at.z, BUG_RADIUS]], 'overlapping actors sweep from the same point with different radii');
}

{
  const world = fixture(), encounters = createEncounters(world);
  const player = { x: 88, z: 87.4, maxHp: 1 }, id = residentSpawns(world).find((bug) => bug.x === 88 && bug.z === 88).id;
  const start = createCombat(player, [], 123);
  let state = start;
  for (let i = 0; i < 45; i++) {
    const frame = encounters.tick(state, {}, true, 'workshop');
    state = frame.state;
    assert.deepEqual(frame.events, [], 'peaceful leaves a nearby bug idle');
    assert.equal(state.enemies.find((bug) => bug.id === id)?.phase, 'idle');
  }
  const paused = encounters.tick(state, { paused: true, attack: true, dodge: true }, false, 'workshop');
  assert.strictEqual(paused.state, state);
  let ko;
  for (let i = 0; i < 60 && !ko; i++) {
    const frame = encounters.tick(state, {}, false, 'workshop');
    state = frame.state;
    if (frame.respawnBench) ko = frame;
  }
  assert.ok(ko?.events.some((event) => event.type === 'ko'));
  assert.equal(ko.respawnBench, 'workshop');
  assert.equal(ko.state.player.hp, ko.state.player.maxHp);
  assert.deepEqual(ko.state.enemies, []);
}

{
  const world = new World(808, PLAYER_RADIUS);
  world.update(0, 0);
  const [starter] = chunkSpawns(world, world.chunks.get('-1,0'));
  const player = { x: starter.x, z: starter.z - 0.6 }, { id } = starter;
  const encounters = createEncounters(world), start = createCombat(player);
  const xp = [];
  let state = start;
  for (let i = 0; i < 60 && !xp.length; i++) {
    const frame = encounters.tick(state, { attack: i % 12 === 0 }, true, 'garden');
    state = frame.state;
    xp.push(...frame.events.filter((event) => event.type === 'xp'));
  }
  assert.deepEqual(xp, [{ type: 'xp', enemyId: id, xp: 2, cleared: true }], 'the only bug of a clearing clears it');
  assert.equal(state.enemies.find((bug) => bug.id === id).phase, 'dissolve');
  world.update(10, 10);
  state = encounters.sync(createCombat({ x: 168, z: 168 }));
  assert.ok(state.enemies.every((bug) => bug.id !== id));
  world.update(...chunkOf(player.x, player.z));
  const returned = encounters.sync(start);
  assert.ok(returned.enemies.every((bug) => bug.id !== id), 'a lethal hit persists even when leaving before dissolve ends');
  state = encounters.rest({ ...returned, player: { ...returned.player, hp: 1 } });
  assert.equal(state.player.hp, state.player.maxHp);
  assert.ok(encounters.sync(state).enemies.some((bug) => bug.id === id), 'rest makes the slot available again');
  const restedEvents = [];
  for (let i = 0; i < 30; i++) {
    const frame = encounters.tick(state, { attack: i % 12 === 0 }, true, 'garden');
    state = frame.state;
    restedEvents.push(...frame.events);
  }
  assert.equal(restedEvents.filter((event) => event.type === 'enemy-cleared' && event.enemyId === id).length, 1);
  assert.deepEqual(restedEvents.filter((event) => event.type === 'xp'), xp, 'dissolve completion does not award the same XP again');
}

{
  const world = fixture(), player = { x: 88, z: 87.4, maxHp: 1 };
  const chunk = world.chunks.get('5,5');
  chunk.enemySlots.push({ x: 88.6, z: player.z });
  const [target, attacker] = chunkSpawns(world, chunk), start = createCombat(player);
  const encounters = createEncounters(world), synced = encounters.sync(start);
  const ready = { ...synced, enemies: synced.enemies.map((bug) => {
    if (bug.id === target.id) return { ...bug, hp: 1 };
    if (bug.id === attacker.id) return { ...bug, phase: 'telegraph', ticks: 2, strikeArea: { ...player, radius: 0.43 } };
    return bug;
  }) };
  const lethal = encounters.tick(ready, { attack: true }, false, 'garden');
  assert.equal(lethal.respawnBench, null);
  const dissolving = lethal.state.enemies.find((bug) => bug.id === target.id);
  assert.equal(dissolving.phase, 'dissolve');
  assert.ok(dissolving.ticks > 1);
  const ko = encounters.tick(lethal.state, {}, false, 'garden');
  assert.equal(ko.respawnBench, 'garden');
  assert.ok(ko.events.some((event) => event.type === 'ko'));
  assert.equal(ko.events.some((event) => event.type === 'enemy-cleared'), false, 'KO interrupts the dissolve');
  const away = encounters.sync(createCombat({ x: 73, z: 88 }));
  assert.ok(away.enemies.every((bug) => bug.id !== target.id));
  const revisit = encounters.tick(start, { attack: true }, true, 'garden');
  assert.ok(revisit.state.enemies.every((bug) => bug.id !== target.id), 'KO does not reopen the defeated slot');
  assert.deepEqual([...lethal.events, ...ko.events, ...revisit.events].filter((event) => event.type === 'xp'),
    [{ type: 'xp', enemyId: target.id, xp: 2, cleared: false }], 'a clearing with a live bug left is not cleared');

  // The lethal hit and the knock-out in one tick: the clearing is judged on the bugs of that tick, before the knock-out returns none.
  const both = createEncounters(world).tick({ ...ready, enemies: ready.enemies.map((bug) => bug.id === attacker.id ? { ...bug, ticks: 1 } : bug) }, { attack: true }, false, 'garden');
  assert.deepEqual([both.respawnBench, both.state.enemies, both.events.filter((event) => event.type === 'xp' || event.type === 'ko')],
    ['garden', [], [{ type: 'xp', enemyId: target.id, xp: 2, cleared: false }, { type: 'ko' }]], 'a kill in the tick of a knock-out does not clear a clearing whose other bug lives');
}

{
  const view = createCombatView('#b96aff'), scene = new THREE.Scene();
  scene.add(view.group);
  const pool = view.group.getObjectByName('rpg_bug'), incoming = view.group.getObjectByName('rpg_incoming'), pulse = view.group.getObjectByName('rpg_swing');
  let meshes = 0;
  view.group.traverse((node) => { if (node.isMesh) meshes++; });
  const marks = view.group.getObjectByName('rpg_contact_marks');
  assert.ok(pool.isInstancedMesh && marks.isInstancedMesh && meshes === 4, 'one bounded batch for contact marks; DOM labels add no Three meshes');
  assert.equal(marks.count, 0);
  assert.deepEqual(scenePoint({ x: 2, z: 3 }), { x: 2, z: -3 });
  const open = { move: (x, z, dx, dz) => [x + dx, z + dz], losBlocked: () => false, rng: (n) => n };
  const start = createCombat({ x: 2, z: 3 }, [{ id: 'flash', x: 2, z: 3.7, hp: 1 }]);
  let state = tick(start, {}, open).state;
  state = tick(state, {}, open).state;
  view.frame(state, [], true);
  assert.equal(incoming.visible, true);
  const strikeCenter = incoming.position.toArray(), strikeScale = incoming.scale.toArray();
  view.frame(tick(state, { walk: { x: 0.05, z: 0 } }, open).state, [], true);
  assert.deepEqual(incoming.position.toArray(), strikeCenter, 'telegraph does not follow the player');
  assert.deepEqual(incoming.scale.toArray(), strikeScale);
  assert.equal(strikeCenter[2], -3);
  const hit = tick(state, { attack: true }, open), next = tick(hit.state, {}, open);
  const matrix = new THREE.Matrix4(), color = new THREE.Color();
  const scales = () => {
    pool.getMatrixAt(0, matrix);
    return [new THREE.Vector3().setFromMatrixScale(matrix).toArray(), pulse.scale.toArray()];
  };
  view.tickHitLabels(hit.state.player, hit.events);
  view.frame(hit.state, hit.events, true);
  assert.equal(marks.count, 1);
  assert.equal(marks.material.uniforms.reduced.value, 1);
  assert.equal(incoming.visible, false, 'interrupt ends the telegraph');
  assert.equal(pulse.visible, true, 'still shows the swing arc');
  assert.equal(pulse.position.z, -hit.state.player.z);
  pool.getMatrixAt(0, matrix);
  assert.ok(Math.abs(matrix.elements[14] + hit.state.enemies[0].z) < 1e-6, 'bug instance mirrors Z once');
  const still = scales();
  pool.getColorAt(0, color);
  const hitHex = color.getHex();
  view.frame(next.state, next.events, true);
  pool.getColorAt(0, color);
  assert.notEqual(hitHex, color.getHex(), 'hit flashes via the instance colour without scaling');
  assert.deepEqual(scales(), still);
  view.frame(hit.state, hit.events, false);
  const moving = scales();
  view.frame(next.state, next.events, false);
  assert.ok(scales()[0][0] < moving[0][0] && scales()[1][0] > moving[1][0], 'motion shrinks a dissolve and expands the swing ring');
  view.clearHitLabels();
  assert.equal(marks.count, 0);
  view.tickHitLabels(hit.state.player, [{ type: 'guard', enemyId: 'flash' }, { type: 'dodge' }]);
  view.frame(hit.state, [], false);
  assert.equal(marks.count, 2, 'a block and a dodge share one draw');
  assert.equal(marks.geometry.getAttribute('markData').getX(0), 5);
  view.frame(hit.state, [], true);
  assert.equal(marks.count, 1, 'reduced motion retains the block confirmation but skips the dodge streak');
  for (let i = 0; i < 14; i++) view.tickHitLabels(hit.state.player, hit.events);
  view.frame(hit.state, [], false);
  assert.equal(marks.count, 8, 'impact marks are bounded, even when events arrive every tick');
  for (let i = 0; i < 12; i++) view.tickHitLabels(hit.state.player, []);
  view.frame(hit.state, [], false);
  assert.equal(marks.visible, false, 'expired effects cost no draws');
  const night = pool.material.emissiveIntensity;
  view.theme(true);
  assert.ok(pool.material.emissiveIntensity < night);
  let disposed = 0;
  for (const mesh of [pool, incoming, pulse, marks]) {
    mesh.geometry.addEventListener('dispose', () => disposed++);
    mesh.material.addEventListener('dispose', () => disposed++);
  }
  pool.addEventListener('dispose', () => disposed++);
  marks.addEventListener('dispose', () => disposed++);
  view.dispose();
  assert.equal(disposed, 10, 'all geometry, materials, and both instance buffer owners are disposed');
  assert.equal(view.group.parent, null);
  assert.equal(view.group.children.length, 0);
}

{
  const view = createCombatView('#b96aff');
  const camera = new THREE.OrthographicCamera(-4, 4, 4, -4, 0.1, 20), out = new THREE.Vector3();
  camera.updateMatrixWorld();
  const player = { x: 1, z: 3 }, at = { x: 2, z: 4 };
  const hit = { type: 'hit', enemyId: 'bug', swingId: 1, hp: 2, at };
  const damage = { type: 'damage', enemyId: 'bug', hp: 5 };
  const active = () => view.hitLabels.filter((label) => label.age < HIT_LABEL_LIFETIME);
  view.tickHitLabels(player, [hit, damage, { type: 'miss', swingId: 2 }]);
  const [bugLabel, playerLabel] = active();
  assert.deepEqual(active(), [
    { text: '−1', worldPoint: at, age: 0, target: 'bug' },
    { text: '−1', worldPoint: player, age: 0, target: 'player' },
  ]);
  assert.equal(projectHitLabel(playerLabel, camera, true, out), true);
  const stationary = out.toArray();
  assert.equal(stationary[0], 0.25);
  assert.equal(projectHitLabel(bugLabel, camera, true, out), true);
  assert.equal(out.x, 0.5);
  for (let i = 0; i < 23; i++) view.tickHitLabels({ x: -1, z: 5 }, []);
  assert.equal(projectHitLabel(playerLabel, camera, true, out), true);
  assert.deepEqual(out.toArray(), stationary, 'still labels remain anchored at the hit, not the moving actor');
  assert.equal(projectHitLabel(playerLabel, camera, false, out), true);
  assert.ok(out.y > stationary[1], 'animated labels rise above the anchor');
  for (let i = 0; i < 2; i++) view.tickHitLabels(player, []);
  assert.equal(projectHitLabel(playerLabel, camera, true, out), false);
  assert.deepEqual(active(), [], 'labels expire after about 0.8 seconds');

  const records = [...view.hitLabels];
  for (let i = 0; i < 12; i++) view.tickHitLabels(player, [{ ...hit, at: { x: i, z: at.z } }]);
  assert.ok(records.length > 0 && records.length <= 8);
  assert.equal(active().length, records.length);
  assert.ok(view.hitLabels.every((label, i) => label === records[i]), 'pool reuses record identity on overflow');
  assert.deepEqual(active().map((label) => label.worldPoint.x).sort((a, b) => a - b),
    Array.from({ length: records.length }, (_, i) => 12 - records.length + i), 'overflow evicts oldest hit labels');
  view.clearHitLabels();
  assert.deepEqual(active(), []);
  view.dispose();
}

console.log('PASS check-rpg-encounters: deterministic cached spawns, safe clearings, activation cap, rest and XP through KO, bounded ticks, swept collision and LOS, peaceful, pooled view and hit labels.');
