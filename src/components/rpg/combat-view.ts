import * as THREE from 'three';
import { TICK, type CombatState, type Point } from './combat.ts';
import { MAX_ACTIVE_BUGS, type EncounterEvent } from './encounters.ts';

const DISSOLVE_TICKS = 12, SWING_COOLDOWN = Math.round(0.4 / TICK), SWING_TICKS = 3, SWING_REACH = 0.85;
const SWING_ARC = 100 * Math.PI / 180;
export const HIT_LABEL_LIFETIME = 0.8;

export type HitLabel = { text: '−1'; worldPoint: Point; age: number; target: 'bug' | 'player' };

export const scenePoint = ({ x, z }: Point): Point => ({ x, z: -z });
const isTelegraph = (bug: CombatState['enemies'][number]) => bug.phase === 'telegraph';

/** Writes NDC into out; false for expired or offscreen labels. */
export function projectHitLabel(label: HitLabel, camera: THREE.Camera, still: boolean, out: THREE.Vector3): boolean {
  if (label.age >= HIT_LABEL_LIFETIME) return false;
  const { x, z } = label.worldPoint;
  const height = label.target === 'bug' ? 0.45 : 1.35;
  out.set(x, height + (still ? 0 : 0.35 * label.age / HIT_LABEL_LIFETIME), -z).project(camera);
  return Math.abs(out.x) <= 1 && Math.abs(out.y) <= 1 && Math.abs(out.z) <= 1;
}

/** Attach to an unmirrored parent: positions are already in scene space. */
export function createCombatView(accent: THREE.ColorRepresentation) {
  const group = new THREE.Group();
  group.name = 'rpg_combat';
  const glow = new THREE.Color(accent);
  const body = new THREE.Color(), fading = new THREE.Color(), flash = new THREE.Color();
  const material = new THREE.MeshStandardMaterial({ emissive: glow, roughness: 0.8, flatShading: true });
  const cube = new THREE.BoxGeometry(0.33, 0.3, 0.33).rotateX(0.24).rotateZ(-0.32);
  const bugs = new THREE.InstancedMesh(cube, material, MAX_ACTIVE_BUGS);
  bugs.name = 'rpg_bug';
  bugs.count = 0;
  bugs.frustumCulled = false;
  bugs.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_ACTIVE_BUGS * 3), 3);
  bugs.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  bugs.instanceColor.setUsage(THREE.DynamicDrawUsage);
  const dummy = new THREE.Object3D();
  const hitLabels = Array.from({ length: 8 }, (): HitLabel => ({
    text: '−1', worldPoint: { x: 0, z: 0 }, age: HIT_LABEL_LIFETIME, target: 'bug',
  }));
  let nextHitLabel = 0;

  function tickHitLabels(player: Point, events: readonly EncounterEvent[]) {
    for (const label of hitLabels) label.age = Math.min(HIT_LABEL_LIFETIME, label.age + TICK);
    for (const event of events) {
      if (event.type !== 'hit' && event.type !== 'damage') continue;
      const label = hitLabels[nextHitLabel];
      nextHitLabel = (nextHitLabel + 1) % hitLabels.length;
      const at = event.type === 'hit' ? event.at : player;
      label.worldPoint.x = at.x;
      label.worldPoint.z = at.z;
      label.age = 0;
      label.target = event.type === 'hit' ? 'bug' : 'player';
    }
  }

  function clearHitLabels() {
    for (const label of hitLabels) label.age = HIT_LABEL_LIFETIME;
    nextHitLabel = 0;
  }

  function decal(name: string, geometry: THREE.RingGeometry) {
    const mesh = new THREE.Mesh(geometry.rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ depthWrite: false, toneMapped: false }));
    mesh.name = name;
    mesh.visible = false;
    return mesh;
  }
  const incoming = decal('rpg_incoming', new THREE.RingGeometry(0.82, 1, 32));
  const pulse = decal('rpg_swing', new THREE.RingGeometry(0.88, 1, 16, 1, Math.PI / 2 - SWING_ARC / 2, SWING_ARC));
  group.add(bugs, incoming, pulse);

  function theme(light: boolean) {
    material.emissiveIntensity = light ? 0.12 : 0.45;
    body.copy(glow).multiplyScalar(light ? 0.42 : 0.72);
    fading.set(light ? '#514a65' : '#605477');
    flash.set(light ? '#ffcf4b' : '#fff0a3');
    incoming.material.color.set(light ? '#b52228' : '#ff685a');
    pulse.material.color.copy(glow).lerp(new THREE.Color(light ? '#262039' : '#ffffff'), 0.55);
  }
  theme(false);

  function frame(state: CombatState, events: readonly EncounterEvent[], still: boolean) {
    bugs.count = Math.min(state.enemies.length, MAX_ACTIVE_BUGS);
    for (let i = 0; i < bugs.count; i++) {
      const bug = state.enemies[i];
      const dissolving = bug.phase === 'dissolve';
      const scale = !still && dissolving ? Math.max(0, bug.ticks / DISSOLVE_TICKS) : 1;
      let hit = bug.phase === 'stagger';
      for (let j = 0; !hit && j < events.length; j++) {
        const event = events[j];
        hit = event.type === 'hit' && event.enemyId === bug.id;
      }
      dummy.position.set(bug.x, 0.23 * scale, -bug.z);
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();
      bugs.setMatrixAt(i, dummy.matrix);
      bugs.setColorAt(i, hit ? flash : dissolving ? fading : body);
    }
    bugs.instanceMatrix.needsUpdate = bugs.instanceColor!.needsUpdate = true;

    const area = state.enemies.find(isTelegraph)?.strikeArea;
    incoming.visible = !!area;
    if (area) {
      incoming.position.set(area.x, 0.016, -area.z);
      incoming.scale.setScalar(area.radius);
    }

    const { player } = state, age = SWING_COOLDOWN - player.attackCooldown;
    pulse.visible = player.swingId > 0 && age >= 0 && age < SWING_TICKS;
    if (pulse.visible) {
      pulse.position.set(player.x, 0.02, -player.z);
      pulse.rotation.y = -player.swingFacing;
      pulse.scale.setScalar(SWING_REACH * (still ? 1 : 0.55 + 0.45 * age / (SWING_TICKS - 1)));
    }
  }

  /** Frees what the renderer holds of the view. Nothing here is lost: drawn again, three uploads it again. */
  function release() {
    bugs.dispose();
    for (const mesh of [bugs, incoming, pulse]) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  }

  return {
    group, frame, theme, hitLabels: hitLabels as readonly HitLabel[], tickHitLabels, clearHitLabels, release,
    dispose() {
      clearHitLabels();
      group.removeFromParent();
      release();
      group.clear();
    },
  };
}
