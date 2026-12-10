import * as THREE from 'three';

export function createAcousticShell(group: THREE.Group, wallX: number) {
  group.position.x = wallX - 2.821;
  const finishes = new Map<THREE.MeshStandardMaterial, { night: THREE.Color; day: THREE.Color }>();
  group.traverse((node) => {
    if (!(node instanceof THREE.Mesh) || !(node.material instanceof THREE.MeshStandardMaterial)) return;
    const day = node.material.userData.day_color;
    if (Array.isArray(day) && day.length === 3) {
      finishes.set(node.material, { night: node.material.color.clone(), day: new THREE.Color().fromArray(day) });
    }
  });
  const mural = group.getObjectByName('acoustic_shell_mural')!.getWorldPosition(new THREE.Vector3());
  return {
    group,
    mural,
    theme(light: boolean) {
      for (const [material, { night, day }] of finishes) material.color.copy(light ? day : night);
    },
  };
}

export function shellSign(model: THREE.Object3D) {
  return model.getObjectByName('acoustic_shell_sign')?.getWorldPosition(new THREE.Vector3());
}
