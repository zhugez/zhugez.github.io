import * as THREE from 'three';
import { GATES, GATE_HALF, LANDMARKS, TRAIL, TRAIL_WIDTH } from './world.ts';

// All positions here are in unmirrored mainland metres. These are finishes for the
// existing map, never an alternate source of solids, interaction points or travel.
type Box = (x: number, y: number, z: number, width: number, height: number, depth: number, color: string) => void;
type Pane = (x: number, y: number, z: number, width: number, height: number, depth: number, reach: number) => void;
const INK = '#29304b', TEAL = '#2c5962', RED = '#c54439', BRASS = '#efb768';
const CHALK = '#ffefd7', STONE = '#d5b893', SLATE = '#354061', IRON = '#24313f';
const CLAY = ['#dfc599', '#e8cea5', '#efd9b4', '#dbb78c'];

// Ground shading and actual paving share the very same centre lines. Bends are
// cosmetic, smaller than the trail margin (so the walkable route remains clear).
const wave = (v: number) => Math.sin(v * 1.12) * .078 + Math.sin(v * 2.4) * .036;
const segments = TRAIL.map(({ x0, x1, z0, z1 }) => {
  const alongX = x1 !== x0;
  return { alongX, from: alongX ? x0 : z0, to: alongX ? x1 : z1, across: alongX ? z0 : x0 };
});
export const trailGLSL = `
  float trailDistance(vec2 land) {
    float dist = 100.;
    ${segments.map(({ alongX, from, to, across }) => `{
      vec2 q = land.${alongX ? 'xy' : 'yx'};
      float v = clamp(q.x,${from.toFixed(2)},${to.toFixed(2)});
      dist = min(dist, length(q-vec2(v,${across.toFixed(2)}+.078*sin(v*1.12)+.036*sin(v*2.4))));
    }`).join('\n')}
    return dist - ${(TRAIL_WIDTH / 2).toFixed(2)};
  }`;

// Wrap three irregular silhouettes around the camera. The shader moves them
// together with the player so there is no end to the valley as the map streams.
function mountain(layer: number) {
  const n = 120, strip = new THREE.PlaneGeometry(1, 1, n, 1);
  const p = strip.attributes.position, radius = 31 + layer * 9;
  for (let i = 0; i <= n; i++) {
    const a = -2 * Math.PI * i / n, u = a + layer * 1.9;
    const ridge = 2.25 + layer * 3.5 + 1.6 * Math.cos(5*u) + .87 * Math.sin(11*u)
      + .48 * Math.cos(19*u) + .33 * Math.sin(43*u);
    const x = radius * Math.sin(a), z = radius * Math.cos(a);
    p.setXYZ(i, x, 100 + ridge, z);
    p.setXYZ(i + n + 1, x, 95, z);
  }
  strip.computeVertexNormals();
  return strip;
}

/** Tints go into the one merged architecture mesh. No new draws or textures. */
export function stoneAndTimber(box: Box, pane: Pane) {
  const parts: THREE.BufferGeometry[] = [], tint = new THREE.Color();
  function add(geo: THREE.BufferGeometry, color: string) {
    const shades = new Float32Array(geo.attributes.position.count * 3);
    tint.set(color);
    for (let j = 0; j < shades.length; j += 3) tint.toArray(shades, j);
    parts.push(geo.setAttribute('color', new THREE.BufferAttribute(shades, 3)));
  }
  for (let i = 0; i < 3; i++) add(mountain(i), '#ffffff');

  function drum(x: number, y: number, z: number, top: number, base: number, h: number, color: string, n = 12) {
    add(new THREE.CylinderGeometry(top, base, h, n).rotateY(Math.PI / n).translate(x,y,z), color);
  }
  function slat(x: number, y: number, z: number, w: number, h: number, d: number, angle: number, color: string) {
    add(new THREE.BoxGeometry(w,h,d).rotateZ(angle).translate(x,y,z), color);
  }
  // A swept, hipped roof. Bend a row of cross sections instead of stacking
  // dozens of narrow tiles. The slightly raised tips catch the light in profile.
  function eave(x: number, y: number, z: number, w: number, d: number, h: number, rise: number, color: string) {
    const roof = new THREE.BoxGeometry(w,h,d,10,1,2);
    const p = roof.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i) * 2 / w, v = p.getZ(i) * 2 / d, high = p.getY(i) > 0;
      const lift = rise * (u ** 4 + .34 * v ** 2);
      p.setXYZ(i, x + p.getX(i) * (high ? .84 : 1),
        y + lift + (high ? h * (1-.88*Math.abs(v)) : 0), z + p.getZ(i) * (high ? .93 : 1));
    }
    roof.computeVertexNormals();
    add(roof, color);
  }
  // Each fanlight has one luminous pane, trimmed to an arch by a stone
  // spandrel. All arch faces point toward low z, even when the land is mirrored.
  function arch(x: number, bottom: number, z: number, w: number, h: number, frame: string, reach: number) {
    const r = w/2, sill = bottom+h-r;
    pane(x,bottom+h/2,z,w,h,.076,reach);
    const cap = new THREE.PlaneGeometry(w,r,12,1);
    const p = cap.attributes.position;
    for (let i=0; i<p.count; i++) {
      const u = p.getX(i);
      p.setY(i,p.getY(i)>0 ? r+.05 : Math.sqrt(Math.max(0,r*r-u*u)));
    }
    add(cap.rotateY(Math.PI).translate(x,sill,z-.052),CHALK);
    add(new THREE.RingGeometry(r-.009,r+.061,12,1,0,Math.PI).rotateY(Math.PI).translate(x,sill,z-.066),frame);
    for (const side of [-1,1]) box(x+side*(r+.025),(sill+bottom)/2,z-.049,.068,h-r+.03,.091,frame);
    box(x,sill,z-.064,w,.04,.042,IRON);
    box(x,bottom+h/2,z-.065,.035,h,.041,IRON);
    box(x,bottom,z-.052,w+.22,.065,.16,frame);
    box(x,sill+r+.018,z-.081,.112,.127,.062,STONE);
  }
  // Paired cast-iron lamp standards alternate with the suspended paper
  // lanterns. Keep them in the existing trail shoulders, outside the path.
  function lamp(x: number, z: number) {
    box(x,.17,z,.19,.34,.19,STONE);
    box(x,.35,z,.24,.065,.24,CHALK);
    drum(x,.92,z,.024,.048,1.12,IRON,5);
    drum(x,1.48,z,.186,.058,.13,IRON,4);
    pane(x,1.722,z,.22,.35,.22,1.6);
    for (const side of [-1,1]) {
      slat(x+side*.108,1.727,z-.119,.027,.38,.034,-side*.075,IRON);
      add(new THREE.RingGeometry(.066,.091,8,1,0,Math.PI).rotateY(Math.PI).translate(x+side*.084,1.32,z-.013),IRON);
    }
    drum(x,1.933,z,.19,.227,.075,IRON,4);
    drum(x,2.019,z,.031,.19,.115,SLATE,4);
    drum(x,2.123,z,.019,.045,.112,BRASS,5);
  }
  for (const z of [10.72, 16.12, 20.25]) for (const side of [-1,1]) lamp(8+side*.98,z);
  // Start beyond the gallery bench so the lamp never hides a resting player.
  [13.35,16.18,20.56,24.94,29.32,33.7,38.08].forEach((x,i) => lamp(x,22+(i%2 ? -.87 : .87)));
  // Rosette of pale cobbles at the arrival: the paving and the brass inlay
  // stay below both the shadow and the lit rings of a technique.
  const plaza = (g: THREE.BufferGeometry, y: number, color: string) => add(g.rotateX(-Math.PI/2).translate(8.16,y,8.14),color);
  plaza(new THREE.CircleGeometry(1.64,32),.001,STONE);
  plaza(new THREE.RingGeometry(1.46,1.61,32),.0018,CHALK);
  plaza(new THREE.RingGeometry(1.39,1.425,32),.0018,SLATE);
  for (let i=0; i<24; i++) {
    plaza(new THREE.RingGeometry(.86,1.33,2,1,i*Math.PI/12,.244),.0018,CLAY[i%4]);
  }
  // Slabs are only a few mm above grade. Even the highest stone stays
  // underneath the character's contact shadow at y=.006.
  function slab(x: number, z: number, w: number, d: number, turn: number, color: string, height: number) {
    const tile = new THREE.CircleGeometry(1, 7).rotateX(-Math.PI/2);
    const p = tile.attributes.position;
    for (let i = 1; i < p.count; i++) {
      const soften = (v: number) => Math.sign(v) * Math.sqrt(Math.abs(v));
      p.setXYZ(i, soften(p.getX(i))*w, 0, soften(p.getZ(i))*d);
    }
    add(tile.rotateY(turn).translate(x,height,z), color);
  }
  // Small drifts of blossom under the gates. A single indexed sheet of
  // slivers keeps them out of the movement and scatter systems altogether.
  const petals: number[] = [], indices: number[] = [];
  for (const { alongX, from, to, across } of segments) {
    const n = Math.ceil((to-from)/.56);
    for (let i = 0; i < n; i++) {
      const v = from + (i + .5) * (to-from) / n;
      if (alongX && (i === 0 || i === n-1 || Math.abs(v-24) < .56)) continue;
      const acrossV = across + wave(v) + .038*Math.sin(i*7.8);
      const x = alongX ? v : acrossV, z = alongX ? acrossV : v;
      const w = .53 + .052*Math.cos(i*2.4), d = .46 * (to-from) / n;
      slab(x,z,w,d,(alongX ? Math.PI/2 : 0) + .044*Math.sin(i*8),CLAY[(i*7)%4],.003);
      const side = i%2 ? -1 : 1;
      slab(x + (alongX ? 0 : .62*side),z + (alongX ? .62*side : 0),.09,.06,i,CLAY[i%4],.002);
      for (let j = 0; j < 5; j++) {
        const a = (i * 5 + j) * 2.39, u = Math.sin(a), v = Math.cos(a);
        const reach = .69 + .27 * (1 + Math.sin(a * .44));
        const cx = x + (alongX ? .32 * u : side*reach), cz = z + (alongX ? side*reach : .32 * v);
        const k = petals.length / 3, r = .035 + .021 * u;
        petals.push(cx-u*r,.004,cz-v*r, cx+v*r*.46,.005,cz-u*r*.46,
                    cx+u*r,.004,cz+v*r, cx-v*r*.46,.005,cz+u*r*.46);
        indices.push(k,k+2,k+1,k,k+3,k+2);
      }
    }
  }
  const drift = new THREE.BufferGeometry();
  drift.setAttribute('position',new THREE.Float32BufferAttribute(petals,3));
  drift.setAttribute('uv',new THREE.Float32BufferAttribute(new Float32Array(petals.length / 3 * 2),2));
  drift.setIndex(indices);
  drift.computeVertexNormals();
  add(drift,'#ffc2b5');

  // Lacquered gates, a brass medallion, draped cord and paper lights.
  for (const z of GATES) {
    for (const side of [-1,1]) {
      const x = 8 + side*GATE_HALF;
      drum(x,1.48,z,.084,.105,2.96,RED,8);
      box(x,.18,z,.287,.36,.287,STONE);
      box(x,.38,z,.34,.07,.34,CHALK);
      for (const y of [.43,2.24,2.84]) drum(x,y,z,.118,.118,.055,BRASS,8);
      slat(x-side*.18,2.68,z,.67,.10,.18,-side*.81,RED);
      const lx = x + side*.37;
      box(lx,2.84,z,.025,.44,.025,BRASS);
      pane(lx,2.47,z,.25,.39,.25,1.32);
      for (const y of [2.25,2.68]) drum(lx,y,z,.19,.19,.058,INK,8);
      box(lx,2.12,z,.051,.22,.051,RED);
    }
    box(8,2.44,z,2.88,.124,.18,RED);
    box(8,2.94,z,3.7,.22,.37,RED);
    eave(8,3.02,z,4.15,.61,.08,.24,BRASS);
    eave(8,3.06,z,4.25,.68,.19,.24,INK);
    box(8,2.72,z-.11,.42,.58,.17,INK);
    slat(8,2.72,z-.206,.23,.23,.026,Math.PI/4,BRASS);
    slat(8,2.72,z-.226,.125,.125,.022,Math.PI/4,RED);
    for (let i = -4; i <= 4; i++) {
      slat(8+i*.26,2.16+.012*i*i,z-.09,.275,.026,.026,Math.atan(.092*i),BRASS);
      if (i%2) slat(8+i*.26,2.05+.012*i*i,z-.09,.072,.18,.024,.18,'#fff0cd');
    }
  }

  for (const { id, footprint: f } of LANDMARKS) {
    const x = (f.x0+f.x1)/2, z = (f.z0+f.z1)/2;
    if (id === 'arrival') continue;
    if (id === 'lighthouse') {
      // Tapered masonry, two coral bands, a projecting gallery and copper dome.
      const ivory = '#fff0d6';
      drum(x,.44,z,1.46,1.52,.46,STONE);
      drum(x,1.37,z,1.09,1.32,1.46,ivory);
      drum(x,2.42,z,.997,1.09,.65,RED);
      drum(x,3.32,z,.833,.997,1.16,ivory);
      drum(x,4.19,z,.75,.833,.59,RED);
      drum(x,4.57,z,1.18,.73,.23,INK);
      drum(x,4.72,z,1.17,1.2,.087,BRASS);
      for (let i=0; i<8; i++) {
        const a = i*Math.PI/4;
        box(x+.794*Math.sin(a),5.2,z+.794*Math.cos(a),.063,.96,.063,INK);
      }
      // The lantern room sits inside a continuous iron lookout balcony.
      for (let i=0; i<12; i++) {
        const a = i*Math.PI/6;
        box(x+1.139*Math.sin(a),4.96,z+1.139*Math.cos(a),.034,.47,.034,IRON);
      }
      add(new THREE.CylinderGeometry(1.164,1.164,.055,12,1,true).translate(x,5.19,z),IRON);
      drum(x,5.64,z,1.025,1.12,.16,INK);
      drum(x,5.99,z,.17,1.07,.59,SLATE);
      drum(x,6.45,z,.025,.143,.48,BRASS,8);
      box(x,1.16,z-1.25,.71,1.04,.14,TEAL);
      arch(x,1.33,z-1.33,.55,.61,IRON,.91);
      for (const side of [-1,1]) box(x+side*.39,1.18,z-1.25,.085,1.09,.19,STONE);
      box(x,.35,f.z0-.05,1.1,.21,.37,CHALK);
      box(x,.54,f.z0+.035,.92,.18,.31,STONE);
      pane(x,3.31,z-.895,.36,.51,.075,1.35);
      continue;
    }
    const gallery = id === 'gallery', h = gallery ? 2.48 : 2.23;
    const trim = gallery ? STONE : TEAL, tile = '#bd593b';
    box(x,.154,z,6.14,.31,5.14,trim);
    box(x,h-.2,f.z0-.11,6.25,.15,.26,trim);
    for (const side of [-1,1]) {
      const post = x+side*2.89;
      box(post,h*.5,f.z0-.13,.19,h,.22,trim);
      box(post,.17,f.z0-.13,.27,.34,.28,INK);
      box(x+side*.54,1,f.z0-.08,.085,2,.14,trim);
      box(x+side*2.97,h/2,f.z1,.13,h,.14,trim);
      for (const i of [0,1,2,3]) box(post,.42+i*.45,f.z0-.135,.29,.215,.25,STONE);
      if (!gallery) slat(post-side*.24,h-.43,f.z0-.2,.72,.094,.11,-side*.83,trim);
      // Side-facing screens make the buildings readable along the east trail.
      pane(x+side*3.013,1.37,z,.064,1.04,2.84,1.48);
      for (let i=-3; i<=3; i++) box(x+side*3.056,1.37,z+i*.47,.057,1.1,.057,trim);
      for (const y of [.83,1.43,1.9]) box(x+side*3.056,y,z,.081,.073,2.93,trim);
      if (gallery) {
        const wx = x+side*2.36;
        arch(wx,.53,f.z0-.042,.687,1.47,SLATE,1.23);
        box(wx,1.25,f.z0-.11,.68,.046,.043,IRON);
        // Brass-capped Juliet balcony against the warm French window.
        box(wx,.48,f.z0-.21,.927,.085,.431,STONE);
        for (let i=-3; i<=3; i++) box(wx+i*.136,.744,f.z0-.38,.028,.45,.035,IRON);
        box(wx,.97,f.z0-.38,.925,.062,.061,IRON);
        box(wx,1.013,f.z0-.38,.947,.027,.062,BRASS);
      } else {
        const stack = x + side*1.91;
        drum(stack,3.08,z+1,.21,.32,1.92,'#9c5641',8);
        drum(stack,4.05,z+1,.29,.31,.14,BRASS,8);
        drum(stack,4.2,z+1,.13,.4,.19,SLATE,8);
        // Striped canvas over a teal iron frame under swept East Asian eaves.
        for (let i=-2; i<=2; i++) {
          const stripe = i%2 ? CHALK : '#b3443a', sx = x+side*1.76+i*.448;
          add(new THREE.BoxGeometry(.45,.069,.71).rotateX(-.34).translate(sx,1.91,f.z0-.36),stripe);
          box(sx,1.71,f.z0-.69,.44,.185,.043,stripe);
        }
      }
    }
    if (gallery) {
      // Slate mansard with three limestone dormers, above the curved portico.
      box(x,h-.087,z,6.5,.18,5.47,STONE);
      box(x,h,z,6.63,.094,5.56,CHALK);
      const roof = new THREE.BoxGeometry(6.52,1.07,5.45), p = roof.attributes.position;
      for (let i=0; i<p.count; i++) if (p.getY(i)>0) p.setXYZ(i,p.getX(i)*.82,p.getY(i),p.getZ(i)*.72);
      roof.computeVertexNormals();
      add(roof.translate(x,h+.54,z),SLATE);
      box(x,h+1.09,z,5.43,.075,4.02,INK);
      box(x+1.97,h+1.17,z+.95,.39,.69,.54,STONE);
      box(x+1.97,h+1.53,z+.95,.5,.091,.63,INK);
      for (const dx of [-2,0,2]) {
        box(x+dx,h+.43,f.z0+.117,.78,.73,.64,CHALK);
        arch(x+dx,h+.153,f.z0-.22,.48,.58,IRON,.72);
        box(x+dx,h+.83,f.z0+.069,.882,.086,.7,SLATE);
      }
      arch(x,.34,f.z0-.112,.9,1.692,IRON,1.4);
      box(x,.86,f.z0-.17,.92,.052,.063,IRON);
      eave(x,h-.36,f.z0-.39,2.54,1.07,.364,.157,SLATE);
      for (const side of [-1,1]) pane(x+side*.587,1.89,f.z0-.6,.126,.28,.126,.72);
    } else {
      eave(x,h-.12,z,6.99,5.98,.17,.22,trim);
      eave(x,h,z,7.24,6.16,.91,.26,tile);
      eave(x,h+.85,z,6.36,.27,.15,.25,trim);
      for (let i=-1; i<=1; i++) box(x-1.9+i*.36,1.22,f.z0-.112,.062,.96,.061,trim);
      box(x,1.85,f.z0-.12,1.16,.21,.23,trim);
      // Enamel station clock in its copper surround.
      add(new THREE.CircleGeometry(.213,16).rotateY(Math.PI).translate(x,1.838,f.z0-.327),CHALK);
      add(new THREE.RingGeometry(.206,.248,16).rotateY(Math.PI).translate(x,1.838,f.z0-.33),BRASS);
      slat(x-.042,1.88,f.z0-.344,.133,.024,.015,-.72,INK);
      slat(x+.066,1.875,f.z0-.344,.162,.021,.015,.45,INK);
    }
  }
  return parts;
}
