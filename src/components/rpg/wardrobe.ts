import * as THREE from 'three';
import type { RoomContext } from '../room-feature.ts';
import { sculpture } from './guardians.ts';
import { loadEquipment, original, saveEquipment, weaponNames, type Loadout } from './loadout.ts';

// Keep the avatar's own textures, toon ramp, skin weights and rim lighting. The
// original charcoal garment maps are dark; tint them in linear light, not sRGB.
const dyes = {
  jade: { hoodie: ['#51efce', 17], jeans: ['#7091c4', 3], tee: ['#feeed3', 1] },
  sunset: { hoodie: ['#ff5f58', 22], jeans: ['#997ac8', 3], tee: ['#ffdf97', 1] },
} as const;
type Cloth = keyof typeof dyes.jade;
type Piece = Exclude<Loadout['weapon'] | Loadout['hair'] | Loadout['back'], 'unarmed' | 'short' | 'mantle'>;

// Small, stylised silhouettes in the same vertex-coloured language as the
// original mantle. A variant is built only on first use, as one draw call.
function shape(piece: Piece) {
  const { sweep: s, finish } = sculpture();
  const ink = '#1e2036', blue = '#49598e', gold = '#ffc46d', mint = '#73faf1';
  if (piece === 'knot' || piece === 'ponytail') {
    s(gold, 10, [0,.153,-.081,.034], [0,.176,-.118,.036]);
    if (piece === 'knot') {
      s(ink, 14, [0,.161,-.105,.027], [0,.184,-.121,.071], [0,.237,-.117,.068], [0,.264,-.112,.025]);
      s(blue, 12, [0,.185,-.121,.073], [0,.195,-.12,.075]);
    } else {
      s(ink, 12, [0,.17,-.106,.027], [0,.194,-.177,.06], [.012,.11,-.229,.055], [.026,-.011,-.235,.044], [.06,-.105,-.266,.004]);
      s('#353652', 8, [.01,.179,-.195,.028], [-.028,.081,-.257,.042], [-.047,-.01,-.256,.02], [-.08,-.078,-.277,.002]);
    }
  } else if (piece === 'daypack' || piece === 'lantern') {
    // Echo the dark bag, front pocket and keychain in the studio.
    s(ink, 12, [0,-.01,-.184,.115,.063], [0,.062,-.192,.17,.085], [0,.32,-.18,.16,.089], [0,.395,-.153,.102,.062]);
    s(blue, 10, [0,.035,-.269,.107,.019], [0,.153,-.267,.126,.033], [0,.179,-.256,.102,.02]);
    s(gold, 6, [-.1,.143,-.296,.007], [.1,.143,-.296,.007]);
    for (const side of [-1,1]) {
      const x = side*.132;
      s(ink, 8, [x,.19,-.214,.023], [x,.391,-.13,.025], [x,.423,.032,.021], [x,.26,.104,.022], [x,.08,.04,.016]);
    }
    s(mint, 4, [0,.208,-.268,.001], [0,.254,-.273,.049,.012], [0,.298,-.263,.001]);
    if (piece === 'lantern') {
      s(gold, 6, [.136,.23,-.226,.009], [.194,.146,-.262,.008]);
      s('#ffac5f', 8, [.194,.006,-.262,.026], [.194,.037,-.262,.066], [.194,.115,-.262,.066], [.194,.146,-.262,.026]);
      s('#fff3b8', 8, [.194,.045,-.262,.067], [.194,.103,-.262,.067]);
      s('#ff5c57', 6, [.194,.006,-.262,.009], [.194,-.066,-.262,.025]);
    }
  } else if (piece === 'staff') {
    // Fantasy trail emblems live on the avatar, never in collision geometry.
    s('#7876e7', 8, [-.46,-.48,-.31,.021], [.46,.78,-.31,.021]);
    for (const d of [-1,1]) {
      s(mint, 6, [d*.398,.15+d*.545,-.31,.032], [d*.457,.15+d*.626,-.31,.043], [d*.49,.15+d*.67,-.31,.006]);
    }
  } else {
    for (const d of [-1,1]) {
      s('#9a79ff', 8, [d*.024,.31,-.311,.021], [d*.125,-.072,-.311,.028]);
      s(gold, 6, [d*.115,-.04,-.312,.032], [d*.133,-.095,-.312,.033]);
    }
    s('#ffe9a8', 4, [-.024,.31,-.311,.009], [0,.352,-.311,.014], [.024,.31,-.311,.009]);
  }
  return finish();
}

const choices = {
  weapon: { label: 'Fighting style', options: weaponNames },
  outfit: { label: 'Outfit', options: { studio: 'Studio', jade: 'Jade', sunset: 'Sunset' } },
  hair: { label: 'Hair', options: { short: 'Short', knot: 'Topknot', ponytail: 'Ponytail' } },
  back: { label: 'Back', options: { mantle: 'Mantle', daypack: 'Daypack', lantern: 'Lantern bag' } },
} satisfies { [K in keyof Loadout]: { label: string; options: Record<Loadout[K], string> } };

export function createWardrobe(ctx: RoomContext, cloak: THREE.Mesh) {
  const equipment = loadEquipment(() => localStorage);
  ctx.shared.weapon = equipment.weapon;
  const spine = ctx.player.getObjectByName('body'), head = ctx.player.getObjectByName('head');
  const cloth = new Map<THREE.MeshToonMaterial, { name: Cloth; color: THREE.Color; emissive: THREE.Color }>();
  ctx.player.traverse((node) => {
    if (!(node instanceof THREE.Mesh) || !(node.material instanceof THREE.MeshToonMaterial)) return;
    const { name, color, emissive } = node.material;
    if (name === 'hoodie' || name === 'jeans' || name === 'tee') {
      cloth.set(node.material, { name, color: color.clone(), emissive: emissive.clone() });
    }
  });
  const pieces = new Map<Piece, THREE.Mesh>();
  const fabric = new THREE.MeshToonMaterial({ vertexColors: true });
  function wear(piece: Piece, joint?: THREE.Object3D) {
    if (!joint) return;
    let mesh = pieces.get(piece);
    if (!mesh) {
      mesh = new THREE.Mesh(shape(piece), fabric);
      mesh.name = 'outfit_' + piece;
      pieces.set(piece, mesh);
    }
    joint.add(mesh);
  }
  let active = false;
  function zone(on: boolean) {
    active = on;
    cloak.removeFromParent();
    for (const mesh of pieces.values()) mesh.removeFromParent();
    for (const [material, base] of cloth) {
      material.color.copy(base.color);
      material.emissive.copy(base.emissive);
      if (on && equipment.outfit !== 'studio') {
        const [tint, boost] = dyes[equipment.outfit][base.name];
        material.color.set(tint).multiplyScalar(boost);
        material.emissive.copy(material.color).multiplyScalar(.35);
      }
    }
    if (!on) return;
    if (equipment.back === 'mantle') spine?.add(cloak);
    else wear(equipment.back, spine);
    if (equipment.hair !== 'short') wear(equipment.hair, head);
    if (equipment.weapon !== 'unarmed') wear(equipment.weapon, spine);
  }

  function panel() {
    const form = document.createElement('div');
    form.className = 'room-wardrobe';
    const notice = document.createElement('p');
    notice.setAttribute('role', 'status');
    notice.textContent = active ? 'Only your fighting style changes your moves.' : 'Your look and moves apply on the mainland.';
    const update: (() => void)[] = [];
    const equip = (patch: Partial<Loadout>) => {
      Object.assign(equipment, patch);
      ctx.shared.weapon = equipment.weapon;
      if (active) zone(true);
      ctx.shared.shadowsDirty = true;
      const saved = saveEquipment(() => localStorage, equipment);
      for (const paint of update) paint();
      notice.textContent = (saved ? 'Saved on this device' : 'For this visit only') + (active ? '.' : ' · Applies on the mainland.');
      ctx.start();
    };
    for (const key of Object.keys(choices) as (keyof Loadout)[]) {
      const group = document.createElement('div'), heading = document.createElement('h3');
      const { label, options } = choices[key];
      heading.textContent = label;
      group.setAttribute('role', 'group');
      group.setAttribute('aria-label', label);
      group.className = 'wardrobe-choices';
      group.append(heading);
      for (const [id, name] of Object.entries(options)) {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = name;
        button.dataset.choice = id;
        button.addEventListener('click', () => equip({ [key]: id }));
        update.push(() => button.setAttribute('aria-pressed', String(equipment[key] === id)));
        group.append(button);
      }
      form.append(group);
    }
    for (const paint of update) paint();
    const reset = document.createElement('button');
    reset.type = 'button';
    reset.textContent = 'Restore defaults';
    reset.addEventListener('click', () => equip(original));
    form.append(notice, reset);
    return form;
  }

  return {
    zone, panel,
    get current() { return weaponNames[equipment.weapon]; },
    dispose() {
      zone(false);
      for (const mesh of pieces.values()) mesh.geometry.dispose();
      pieces.clear();
      fabric.dispose();
      delete ctx.shared.weapon;
    },
  };
}
