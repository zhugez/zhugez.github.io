import * as THREE from 'three';
import { combatMarks, strikeWarning } from './combat-marks.ts';
import { starfall } from './starfall.ts';
import { moth } from './guardians.ts';
import { DUMMY } from './world.ts';
import { TICK, type CombatState, type Point } from './combat.ts';
import { MAX_ACTIVE_BUGS, type EncounterEvent } from './encounters.ts';

const DISSOLVE_TICKS = 12;
export const HIT_LABEL_LIFETIME = 0.8;

export type HitLabel = { text: string; worldPoint: Point; age: number; target: 'bug' | 'player' | 'dummy' };

export const scenePoint = ({ x, z }: Point): Point => ({ x, z: -z });
const isTelegraph = (bug: CombatState['enemies'][number]) => bug.phase === 'telegraph';

/** Writes NDC into out; false for expired or offscreen labels. */
export function projectHitLabel(label: HitLabel, camera: THREE.Camera, still: boolean, out: THREE.Vector3): boolean {
  if (label.age >= HIT_LABEL_LIFETIME) return false;
  const { x, z } = label.worldPoint;
  const height = label.target === 'bug' ? .63 : label.target === 'dummy' ? 1.62 : 1.35;
  out.set(x, height + (still ? 0 : 0.35 * label.age / HIT_LABEL_LIFETIME), -z).project(camera);
  return Math.abs(out.x) <= 1 && Math.abs(out.y) <= 1 && Math.abs(out.z) <= 1;
}

/** Attach to an unmirrored parent: positions are already in scene space. */
export function createCombatView(accent: THREE.ColorRepresentation) {
  const group = new THREE.Group();
  group.name = 'rpg_combat';
  const glow = new THREE.Color(accent);
  const body = new THREE.Color(), fading = new THREE.Color(), flash = new THREE.Color();
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, emissive: glow, roughness: .68, flatShading: true });
  const beat = { value: 0 };
  material.onBeforeCompile = (shader) => {
    shader.uniforms.beat = beat;
    shader.vertexShader = 'uniform float beat;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      float wing = max(0.,abs(position.x)-.135);
      float flap = sin(beat + instanceMatrix[3].x);
      transformed.y += wing*(flap*.52);
      transformed.z += wing*(.2-.52*flap*flap);`);
  };
  const bugs = new THREE.InstancedMesh(moth(), material, MAX_ACTIVE_BUGS);
  bugs.name = 'rpg_bug';
  bugs.castShadow = true;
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
    marks.tick(player, events);
    for (const label of hitLabels) label.age = Math.min(HIT_LABEL_LIFETIME, label.age + TICK);
    for (const event of events) {
      if (event.type !== 'hit' && event.type !== 'damage') continue;
      const label = hitLabels[nextHitLabel];
      nextHitLabel = (nextHitLabel + 1) % hitLabels.length;
      const at = event.type === 'hit' ? event.at : player;
      label.worldPoint.x = at.x;
      label.worldPoint.z = at.z;
      label.age = 0;
      label.target = event.type === 'damage' ? 'player' : event.enemyId === DUMMY.id ? 'dummy' : 'bug';
      label.text = '−' + (event.type === 'hit' ? event.damage ?? 1 : 1);
    }
  }

  function clearHitLabels() {
    marks.clear();
    for (const label of hitLabels) label.age = HIT_LABEL_LIFETIME;
    nextHitLabel = 0;
  }

  const { mesh: incoming, uniforms: warning } = strikeWarning();
  const { mesh: pulse, frame: swing } = starfall();
  const marks = combatMarks();
  group.add(bugs, incoming, pulse, marks.mesh);

  function theme(light: boolean) {
    material.emissiveIntensity = light ? 0.12 : 0.45;
    body.setScalar(light ? 1 : 1.35);
    fading.set(light ? '#514a65' : '#605477');
    flash.setRGB(1.8, 1.22, .84);
    marks.daylight.value = warning.daylight.value = Number(light);
  }
  theme(false);

  function frame(state: CombatState, events: readonly EncounterEvent[], still: boolean, previous: CombatState | null = null, fraction = 0, clock = 0, lean = false) {
    beat.value = still ? 0 : clock * 25;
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
      const from = previous?.enemies.find((old) => old.id === bug.id);
      const windup = isTelegraph(bug) ? 1 - bug.ticks / 20 : 0;
      const depth = bug.phase === 'strike' ? .18 : -.13 * windup;
      const angle = Math.atan2(state.player.x - bug.x, bug.z - state.player.z);
      dummy.position.set(
        from ? THREE.MathUtils.lerp(from.x, bug.x, fraction) : bug.x,
        (.36 + (hit && !still ? .11 : 0)) * scale,
        from ? -THREE.MathUtils.lerp(from.z, bug.z, fraction) : -bug.z);
      if (!still) {
        dummy.position.y += (.042 * Math.sin(clock * 6 + i) + .18 * windup) * scale;
        dummy.position.x += Math.sin(angle) * depth;
        dummy.position.z += Math.cos(angle) * depth;
      }
      dummy.rotation.set(still ? 0 : hit ? -.55 : -.42 * windup, angle, still ? 0 : dissolving ? scale * 4 : 0);
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();
      bugs.setMatrixAt(i, dummy.matrix);
      bugs.setColorAt(i, hit ? flash : dissolving ? fading : body);
    }
    bugs.instanceMatrix.needsUpdate = bugs.instanceColor!.needsUpdate = true;

    const telegraph = state.enemies.find(isTelegraph), area = telegraph?.strikeArea;
    incoming.visible = !!area;
    if (area) {
      incoming.position.set(area.x, 0.016, -area.z);
      incoming.scale.setScalar(area.radius);
      warning.progress.value = still ? .65 : Math.max(0, Math.min(1, 1 - (telegraph!.ticks - fraction) / 20));
    }

    swing(state.player, still, fraction, lean);
    marks.frame(state.player, still, fraction);
  }

  function release() {
    bugs.dispose();
    marks.mesh.dispose();
    for (const mesh of [bugs, incoming, pulse, marks.mesh]) {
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
