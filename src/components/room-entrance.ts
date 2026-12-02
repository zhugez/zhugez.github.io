import * as THREE from 'three';

// The first time the studio comes into view, its pieces drop into place one by one and the lights come up.
// Tuning: SPAN is the delay between the first and the last piece, EACH is the fall of one piece, DROP its height in metres.
const SPAN = 0.9, EACH = 0.5, DROP = 0.45, LIGHTS = 0.7, DIM = 0.3;

const outCubic = (k: number) => 1 - (1 - k) ** 3;
const outBack = (k: number) => 1 + 2.4 * (k - 1) ** 3 + 1.4 * (k - 1) ** 2;

/** pieces start hidden. box is the world box of a piece. Call update(dt) once per frame until it returns false. */
export function createEntrance(pieces: { object: THREE.Object3D; box: THREE.Box3 }[], from: THREE.Vector3) {
  const basis = new THREE.Matrix3();
  const items = pieces.map(({ object, box }) => {
    // DROP is a world height. The parent of a piece can be rotated or scaled, so convert it to the space of that parent.
    const up = new THREE.Vector3(0, DROP, 0);
    if (object.parent) up.applyMatrix3(basis.setFromMatrix4(object.parent.matrixWorld).invert());
    // A piece grows from the middle of its base. Its own origin can be anywhere, often the origin of the room.
    const foot = box.getCenter(new THREE.Vector3()).setY(box.min.y);
    const far = foot.distanceTo(from);
    object.parent?.worldToLocal(foot);
    return { object, home: object.position.clone(), scale: object.scale.clone(), up, foot, far };
  }).sort((a, b) => a.far - b.far);
  const total = SPAN + EACH;
  let time = 0;

  const pose = () => {
    items.forEach(({ object, home, scale, up, foot }, index) => {
      const k = THREE.MathUtils.clamp((time - SPAN * index / Math.max(1, items.length - 1)) / EACH, 0, 1);
      // A piece at scale 0 has no matrix inverse. Keep a trace of it so three still draws it and the GPU warm-up sees it.
      const grow = Math.max(1e-4, outBack(k));
      object.position.copy(home).sub(foot).multiplyScalar(grow).add(foot).addScaledVector(up, 1 - outCubic(k));
      object.scale.copy(scale).multiplyScalar(grow);
    });
  };
  pose();

  return {
    /** Exposure factor: the room is dim, then the lights flicker on. */
    get light() {
      const k = THREE.MathUtils.clamp(time / LIGHTS, 0, 1);
      return k >= 1 ? 1 : k > 0.45 && k < 0.55 ? DIM : THREE.MathUtils.lerp(DIM, 1, outCubic(k));
    },
    update(dt: number) {
      time = Math.min(total, time + dt);
      pose();
      return time < total;
    },
  };
}
