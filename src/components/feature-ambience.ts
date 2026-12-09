import * as THREE from 'three';
import type { FeatureFactory } from './room-feature';

// Atmosphere that the room model does not carry: cones of light under the hanging bulbs and the lamps, a pool of light
// on what is below each one, the glow of the TV on the floor, a strip of accent light around the base of the room and one
// under the beam of the back wall, and the hands of the wall clock, which show the time of the visitor.
// Tuning: CONE and POOL are the opacity of a lit cone and of its pool. FLOOR_GLOW is the TV glow with the TV off and on.
const BULBS = ['Sphere006', 'Sphere008', 'Sphere010'];
const CONE = 0.31, POOL = 0.23, FLOOR_GLOW = [0.16, 0.4], STRIP = 0.9, WASH = 0.42;
const WARM = 0xffc48a;

type Lamp = { level: number; cones: THREE.ShaderMaterial[]; pools: THREE.MeshBasicMaterial[]; lit: () => boolean };

function canvasTexture(size: number, draw: (context: CanvasRenderingContext2D, size: number) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  draw(canvas.getContext('2d')!, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export const ambienceFeature: FeatureFactory = (ctx) => {
  const { model } = ctx;
  model.updateMatrixWorld(true);
  const group = new THREE.Group();
  group.name = 'ambience';
  const bounds = new THREE.Box3().setFromObject(model);
  const middle = bounds.getCenter(new THREE.Vector3());
  const down = new THREE.Raycaster();
  const below = (from: THREE.Vector3) => {
    down.set(from, new THREE.Vector3(0, -1, 0));
    down.near = 0.08;
    return down.intersectObject(model, true)[0]?.point.y ?? bounds.min.y;
  };

  const spot = canvasTexture(64, (context, size) => {
    const fill = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    fill.addColorStop(0, 'rgba(255,255,255,1)');
    fill.addColorStop(0.45, 'rgba(255,255,255,.35)');
    fill.addColorStop(1, 'rgba(255,255,255,0)');
    context.fillStyle = fill;
    context.fillRect(0, 0, size, size);
  });
  const lamps: Lamp[] = [];
  // A cone of light: bright at the bulb, gone at the bottom, and faint where the side of the cone turns away from the eye.
  const shine = (lamp: Lamp, from: THREE.Vector3, spread: number, probe = from) => {
    const floor = below(probe);
    const height = from.y - floor;
    if (height < 0.1) return;
    const cone = new THREE.ShaderMaterial({
      uniforms: { tint: { value: new THREE.Color(WARM) }, strength: { value: 0 } },
      vertexShader: 'varying float rise; varying vec3 facing;\nvoid main() { rise = uv.y; facing = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform vec3 tint; uniform float strength; varying float rise; varying vec3 facing;\nvoid main() { float glow = strength * pow(rise, 1.7) * pow(abs(facing.z), 1.6); gl_FragColor = vec4(tint * glow, glow);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}',
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.1 + spread * height, height, 28, 1, true), cone);
    beam.position.set(from.x, from.y - height / 2, from.z);
    const pool = new THREE.MeshBasicMaterial({ map: spot, color: WARM, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2 });
    const disc = new THREE.Mesh(new THREE.CircleGeometry(0.16 + spread * height * 1.5, 32).rotateX(-Math.PI / 2), pool);
    disc.position.set(from.x, floor + 0.004, from.z);
    for (const mesh of [beam, disc]) { mesh.raycast = () => {}; group.add(mesh); }
    lamp.cones.push(cone);
    lamp.pools.push(pool);
  };

  const pendants: Lamp = { level: 1, cones: [], pools: [], lit: () => true };
  for (const name of BULBS) {
    const bulb = model.getObjectByName(name);
    if (!bulb) continue;
    const box = new THREE.Box3().setFromObject(bulb);
    shine(pendants, new THREE.Vector3((box.min.x + box.max.x) / 2, box.min.y, (box.min.z + box.max.z) / 2), 0.24);
  }
  lamps.push(pendants);
  const lamp: Lamp = { level: 1, cones: [], pools: [], lit: () => true };
  const desk = model.getObjectByName('desk_lamp');
  if (desk) {
    const box = new THREE.Box3().setFromObject(desk);
    shine(lamp, new THREE.Vector3((box.min.x + box.max.x) / 2, box.max.y - 0.03, box.max.z - 0.03), 0.5);
  }
  lamps.push(lamp);
  const floorLamp = model.getObjectByName('decor_floor_lamp');
  if (floorLamp) {
    const box = new THREE.Box3().setFromObject(floorLamp), at = box.getCenter(new THREE.Vector3());
    const standing: Lamp = { level: 1, cones: [], pools: [], lit: () => true };
    // The probe is beside the pole: straight down from the shade the ray meets the lamp itself.
    shine(standing, new THREE.Vector3(at.x, box.max.y - 0.27, at.z), 0.55, new THREE.Vector3(at.x + 0.25, box.max.y - 0.27, at.z - 0.2));
    lamps.push(standing);
    const glow = new THREE.PointLight(WARM, 2.2, 3.4, 2);
    glow.position.set(at.x, box.max.y - 0.2, at.z);
    group.add(glow);
  }

  // The wall clock shows the time of the visitor. Its hands are nodes of their own and turn about the middle of the clock.
  const hands = [model.getObjectByName('clock_hour'), model.getObjectByName('clock_minute')];
  hands.forEach((hand) => hand && ctx.keep(hand));
  const tell = () => {
    const now = new Date(), minutes = now.getMinutes() + now.getSeconds() / 60;
    if (hands[0]) hands[0].rotation.z = -((now.getHours() % 12) + minutes / 60) / 12 * Math.PI * 2;
    if (hands[1]) hands[1].rotation.z = -minutes / 60 * Math.PI * 2;
  };
  tell();
  const tick = window.setInterval(() => { tell(); ctx.start(); }, 30000);

  // The TV throws its colours on the floor in front of it.
  let floorGlow: THREE.MeshBasicMaterial | undefined;
  const tv = model.getObjectByName('Plane002');
  if (tv) {
    const box = new THREE.Box3().setFromObject(tv), size = box.getSize(new THREE.Vector3()), at = box.getCenter(new THREE.Vector3());
    const alongZ = size.x < size.z, width = alongZ ? size.z : size.x;
    const out = alongZ ? new THREE.Vector3(Math.sign(middle.x - at.x) || 1, 0, 0) : new THREE.Vector3(0, 0, Math.sign(middle.z - at.z) || 1);
    const reach = 1.5, start = 0.55;
    const middleOfGlow = at.clone().addScaledVector(out, start + reach / 2);
    const fall = canvasTexture(64, (context, sizePx) => {
      const fill = context.createLinearGradient(0, 0, 0, sizePx);
      fill.addColorStop(0, 'rgba(255,255,255,0)');
      fill.addColorStop(0.25, 'rgba(255,255,255,.9)');
      fill.addColorStop(1, 'rgba(255,255,255,0)');
      context.fillStyle = fill;
      context.fillRect(0, 0, sizePx, sizePx);
      const sides = context.createLinearGradient(0, 0, sizePx, 0);
      sides.addColorStop(0, 'rgba(0,0,0,1)');
      sides.addColorStop(0.3, 'rgba(0,0,0,0)');
      sides.addColorStop(0.7, 'rgba(0,0,0,0)');
      sides.addColorStop(1, 'rgba(0,0,0,1)');
      context.globalCompositeOperation = 'destination-out';
      context.fillStyle = sides;
      context.fillRect(0, 0, sizePx, sizePx);
    });
    floorGlow = new THREE.MeshBasicMaterial({ map: fall, color: 0x9fb2ff, transparent: true, opacity: FLOOR_GLOW[0], depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2 });
    const sheet = new THREE.Mesh(new THREE.PlaneGeometry(width * 1.15, reach).rotateX(-Math.PI / 2), floorGlow);
    // The top of the texture is the edge at the TV.
    sheet.rotation.y = Math.atan2(-out.x, -out.z);
    sheet.position.set(middleOfGlow.x, below(new THREE.Vector3(middleOfGlow.x, at.y, middleOfGlow.z)) + 0.005, middleOfGlow.z);
    sheet.raycast = () => {};
    group.add(sheet);
  }

  // A strip of accent light around the base, and its spill below the room.
  const strip = new THREE.MeshBasicMaterial({ color: ctx.accent.clone(), transparent: true, opacity: STRIP });
  const size = bounds.getSize(new THREE.Vector3());
  const base = bounds.min.y + 0.012;
  for (const [x, z, w, d] of [[middle.x, bounds.max.z + 0.012, size.x + 0.05, 0.024], [middle.x, bounds.min.z - 0.012, size.x + 0.05, 0.024],
    [bounds.min.x - 0.012, middle.z, 0.024, size.z + 0.05], [bounds.max.x + 0.012, middle.z, 0.024, size.z + 0.05]]) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(w, 0.024, d), strip);
    bar.position.set(x, base, z);
    bar.raycast = () => {};
    group.add(bar);
  }
  // The same accent light under the beam of the back wall, and its wash down the wall.
  let wash: THREE.MeshBasicMaterial | undefined, washMap: THREE.Texture | undefined;
  const beam = model.getObjectByName('Cube145');
  if (beam) {
    // The camera of the room looks down, so the beam hides the wall just under it. The strip sits on the front edge of the beam,
    // and the wash starts where the wall comes into view.
    const box = new THREE.Box3().setFromObject(beam), span = box.max.x - box.min.x, wall = box.min.z + 0.07, drop = 0.9, hidden = 0.34;
    const led = new THREE.Mesh(new THREE.BoxGeometry(span - 0.1, 0.014, 0.014), strip);
    led.position.set((box.min.x + box.max.x) / 2, box.min.y + 0.007, box.max.z + 0.007);
    washMap = canvasTexture(64, (context, sizePx) => {
      const fill = context.createLinearGradient(0, 0, 0, sizePx);
      fill.addColorStop(0, 'rgba(255,255,255,1)');
      fill.addColorStop(0.35, 'rgba(255,255,255,.35)');
      fill.addColorStop(1, 'rgba(255,255,255,0)');
      context.fillStyle = fill;
      context.fillRect(0, 0, sizePx, sizePx);
    });
    wash = new THREE.MeshBasicMaterial({ map: washMap, color: ctx.accent.clone(), transparent: true, opacity: WASH, depthWrite: false, blending: THREE.AdditiveBlending });
    const sheet = new THREE.Mesh(new THREE.PlaneGeometry(span, drop), wash);
    sheet.position.set((box.min.x + box.max.x) / 2, box.min.y - hidden - drop / 2, wall);
    for (const mesh of [led, sheet]) { mesh.raycast = () => {}; group.add(mesh); }
  }
  const margin = 0.7;
  const spillMap = canvasTexture(256, (context, sizePx) => {
    const inset = sizePx * margin / (Math.max(size.x, size.z) + margin * 2);
    context.filter = 'blur(' + Math.round(inset * 0.42) + 'px)';
    context.strokeStyle = '#fff';
    context.lineWidth = inset * 0.5;
    context.strokeRect(inset, inset, sizePx - inset * 2, sizePx - inset * 2);
  });
  const spill = new THREE.MeshBasicMaterial({ map: spillMap, color: ctx.accent.clone(), transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending });
  const under = new THREE.Mesh(new THREE.PlaneGeometry(size.x + margin * 2, size.z + margin * 2).rotateX(-Math.PI / 2), spill);
  under.position.set(middle.x, bounds.min.y - 0.01, middle.z);
  under.raycast = () => {};
  group.add(under);
  ctx.scene.add(group);

  return {
    ready() {
      // The bulbs go dark when the user turns a light off. Their materials are the switch that this feature reads.
      const bulbs: { material: THREE.MeshStandardMaterial; full: number }[] = [];
      model.getObjectByName('room_pendants')?.traverse((node) => {
        if (!(node instanceof THREE.Mesh)) return;
        for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
          if (!(material instanceof THREE.MeshStandardMaterial)) continue;
          const full = Math.max(material.emissive.r, material.emissive.g, material.emissive.b);
          if (full > 0.05) bulbs.push({ material, full });
        }
      });
      if (bulbs.length) pendants.lit = () => bulbs.some(({ material, full }) => Math.max(material.emissive.r, material.emissive.g, material.emissive.b) > full * 0.3);
      const shades: THREE.MeshStandardMaterial[] = [];
      model.getObjectByName('desk_lamp')?.traverse((node) => {
        if (node instanceof THREE.Mesh && /bulb/.test(node.name) && node.material instanceof THREE.MeshStandardMaterial) shades.push(node.material);
      });
      if (shades.length) lamp.lit = () => shades.some((material) => material.emissiveIntensity > 0.01);
    },
    frame({ dt, animate }) {
      const dim = ctx.isLight() ? 0.35 : 1;
      let busy = false;
      for (const source of lamps) {
        const goal = source.lit() ? 1 : 0;
        source.level = animate ? source.level + (goal - source.level) * (1 - Math.exp(-dt * 8)) : goal;
        if (Math.abs(goal - source.level) < 0.01) source.level = goal;
        else busy = true;
        source.cones.forEach((material) => { material.uniforms.strength.value = CONE * source.level * dim; });
        source.pools.forEach((material) => { material.opacity = POOL * source.level * dim; });
      }
      if (floorGlow) floorGlow.opacity = FLOOR_GLOW[ctx.host.dataset.roomTv === 'on' ? 1 : 0] * dim;
      return busy;
    },
    theme() {
      strip.color.copy(ctx.accent);
      spill.color.copy(ctx.accent);
      spill.opacity = ctx.isLight() ? 0.25 : 0.55;
      if (wash) { wash.color.copy(ctx.accent); wash.opacity = ctx.isLight() ? WASH * 0.4 : WASH; }
      ctx.start();
    },
    dispose() {
      clearInterval(tick);
      group.removeFromParent();
      group.traverse((node) => {
        if (!(node instanceof THREE.Mesh)) return;
        node.geometry.dispose();
        (node.material as THREE.Material).dispose();
      });
      [spot, spillMap, washMap, floorGlow?.map].forEach((texture) => texture?.dispose());
    },
  };
};
