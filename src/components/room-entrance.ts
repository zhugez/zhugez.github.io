import { Vector3, type Object3D, type PerspectiveCamera } from 'three';

const up = new Vector3(0, 1, 0);

export function frameInterior(camera: PerspectiveCamera, yaw: number, rise: number, zoom: number, approach: number) {
  camera.fov = 66 - approach * 33;
  camera.zoom = Math.min(1, camera.aspect / 1.5) * zoom;
  camera.position.set(-.44, 1.7 + rise + approach * 6, 3.86 + approach * 9).applyAxisAngle(up, yaw);
  camera.lookAt(.09 * (1 - approach), .86 - approach * .75, -1.68 + approach * 2);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}

const DURATION = 2.6;
const STAGES = [
  { name: 'floor', from: 0, to: 0.22, lift: 0.13 },
  { name: 'walls', from: 0.22, to: 0.51, lift: 0.32 },
  { name: 'furniture', from: 0.51, to: 0.81, lift: 0.23 },
  { name: 'equipment', from: 0.81, to: 1, lift: 0.12 },
] as const;

export function createEntrance(floor: Object3D, room: Object3D, contact: Object3D | null) {
  const selected = new Map<Object3D, number>();
  const split = new Set<Object3D>();
  for (const [stage, names] of [
    [1, ['acoustic_shell', 'wall_art', 'Cube031', 'Cube032', 'Cube035', 'pegboard', 'decor_clock']],
    [3, ['turntable', 'vinyl_set', 'lg_24gs60f_b', 'keylab_essential_88_mk3', 'Plane002', 'skydimo_wall_glow']],
  ] as const) {
    for (const name of names) {
      const node = room.getObjectByName(name);
      if (!node) continue;
      selected.set(node, stage);
      for (let parent = node.parent; parent && parent !== room.parent; parent = parent.parent) split.add(parent);
    }
  }

  const layers: Object3D[][] = [[floor], [], [], []];
  function collect(node: Object3D) {
    if (node === floor || !node.visible) return;
    const stage = selected.get(node);
    if (stage !== undefined) layers[stage].push(node);
    else if (split.has(node)) node.children.forEach(collect);
    else layers[2].push(node);
  }
  room.children.forEach(collect);

  const parts = layers.map((nodes, i) => nodes.map((node) => {
    const home = node.position.clone();
    const above = node.getWorldPosition(new Vector3());
    above.y += STAGES[i].lift;
    node.parent?.worldToLocal(above);
    return { node, home, delta: above.sub(home) };
  }));
  const contactVisible = contact?.visible;
  let time = 0;
  let stage: string = 'pending';
  let remaining = 1;
  function seek(progress: number) {
    time = Math.max(0, Math.min(1, progress));
    remaining = (1 - time) ** 3;
    stage = time === 1 ? 'complete' : STAGES.find(({ to }) => time < to)!.name;
    for (const [i, { from, to }] of STAGES.entries()) {
      const unseated = (1 - Math.max(0, Math.min(1, (time - from) / (to - from)))) ** 3;
      for (const { node, home, delta } of parts[i]) {
        node.visible = time >= from;
        node.position.copy(home).addScaledVector(delta, unseated);
      }
    }
    if (contact) contact.visible = !!contactVisible && time >= STAGES[2].to;
  }
  return {
    get stage() { return stage; },
    get approach() { return 1 - time * time * (3 - 2 * time); },
    get yaw() { return -0.17 * remaining; },
    get zoom() { return 1 - 0.13 * remaining; },
    get light() { return 1 - 0.08 * remaining; },
    seek,
    update(dt: number) {
      seek(time + dt / DURATION);
      return time < 1;
    },
  };
}
