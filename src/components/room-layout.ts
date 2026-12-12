import * as THREE from 'three';

export const FLOOR = 0.037;
export const ROOM = { x0: -3.51, x1: 3.31, z0: -2.44, z1: 2.62 };
export const WALLS = ['wall_back', 'wall_left', 'wall_right', 'studio_ceiling'];
/** The raised floor slab and its walls. On it the character stands at FLOOR; off it, on the island lawn. */
export const SLAB = { x0: -3.68, x1: 3.48, z0: -2.61, z1: 2.62 };
/** The back, left and right walls. The front of the room is open onto the garden. */
export const WALL_RECTS = [
  { x0: SLAB.x0, x1: SLAB.x1, z0: SLAB.z0, z1: ROOM.z0 },
  { x0: SLAB.x0, x1: ROOM.x0, z0: SLAB.z0, z1: SLAB.z1 },
  { x0: ROOM.x1, x1: SLAB.x1, z0: SLAB.z0, z1: SLAB.z1 },
];

export function fitStudio(model: THREE.Group, shell: THREE.Group, parts: (name: string) => string[]) {
  const get = (name: string) => model.getObjectByName(name);
  const remove = (names: string[]) => names.forEach((name) => get(name)?.removeFromParent());
  function pose(names: string[], x: number, y: number, z: number, turn = 0) {
    const transform = new THREE.Matrix4().makeRotationY(turn).setPosition(x, y, z);
    for (const name of names) {
      const node = get(name);
      if (!node?.parent) continue;
      node.parent.updateWorldMatrix(true, false);
      const parent = node.parent.matrixWorld;
      node.applyMatrix4(parent.clone().invert().multiply(transform).multiply(parent));
    }
  }

  remove([
    'Plane', 'Cube145', 'Text', 'Cube061', 'Cube130',
    'Cube005', 'Cube006', 'Cube007', 'Cylinder003', 'Plane007', 'Cylinder002',
    'decor_fairy_lights', 'decor_rug', 'cushion_cream', 'cushion_mustard', 'cushion_teal',
    'record_cabinet001',
  ]);
  const quarter = Math.PI / 2;
  pose(['Plane002'], -1.655, .01, -.61, quarter);
  pose([...parts('room_tv_console'), 'Cylinder046', 'Cylinder049', 'Cylinder050'], -1.63, -.015, -.65, quarter);
  pose(parts('room_coffee_table'), -2.51, .013, -.45, quarter);
  pose([...parts('room_side_sofa'), 'Cylinder054', 'cushion_clay'], -2.30, -.02, -.28, quarter);
  pose(['studio_desk', 'studio_chair'], -.39, -.016, .34, quarter);
  // The monitor's backlight halo sits just in front of the acoustic panels, not inside the wall.
  pose(['skydimo_wall_glow'], -.39, -.016, .38, quarter);
  pose(['record_cabinet'], .562, .001, 1.411);
  pose(['secondary_workstation'], .44, 0, -.55);
  pose(['home_lab_rack'], .52, 0, -.56);
  pose(['pegboard'], .69, -.025, -.57);
  pose(['Cube031', 'Cube032', 'Cube035'], .3, -.005, -.546);
  pose(['decor_clock'], .13, -.23, -.58);
  pose([...parts('room_shelves'), ...parts('room_books')], 1.386, -.10, .555, -quarter);
  // The pendants hang over the lounge coffee table, off the desk and clear of the sofa-to-TV sightline.
  pose(parts('room_pendants'), -3.12, -.05, 2.30);
  pose(['decor_monstera'], -.87, 0, -.41);
  pose(['decor_floor_lamp'], -.55, 0, 3.35);
  pose(['decor_snake_plant'], .53, .54, -.20);

  const install = (name: string, parent: THREE.Object3D = model) => {
    const part = shell.getObjectByName(name);
    if (!part) throw new Error(`Studio model is missing ${name}`);
    parent.attach(part);
    return part;
  };
  for (const name of ['Cube005', 'Cube006', 'Cube007', 'Plane007', 'Cylinder002']) install(name);
  // Keep the owner's sculpted oak desk; the shell's boxy desk_facing stand-in is dropped.
  shell.getObjectByName('desk_facing')?.removeFromParent();
  install('record_facing', get('record_cabinet'));
  shell.name = 'acoustic_shell';
  model.add(shell);

  const floor = new THREE.Group();
  floor.name = 'studio_floor_assembly';
  model.add(floor);
  for (const name of ['studio_floor', 'studio_planks', 'lounge_rug']) install(name, floor);
  return floor;
}
