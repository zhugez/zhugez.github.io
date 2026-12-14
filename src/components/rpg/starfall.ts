import * as THREE from 'three';
import { beatAt, KITS, TICK, type CombatState } from './combat.ts';

const COLORS = { pulse: 0xffb07c, gale: 0x67ddff, bloom: 0x73ffc6, spiral: 0xff87bb, nova: 0xffc371 };
const names = Object.keys(COLORS);
const FIRST = [0];
const LANES = 14, SPANS = 24;

/** A single indexed batch of flat ink ribbons for every authored contact. */
export function starfall() {
  const vertices: number[] = [], full: number[] = [], lean: number[] = [];
  const counts = [0], reduced = [0];
  function strip(index: number[], a: number, b: number) {
    index.push(a, b, a + 1, b, b + 1, a + 1);
  }
  for (let lane = 0; lane < LANES; lane++) {
    const first = vertices.length / 3;
    for (let x = 0; x <= SPANS; x++) {
      vertices.push(x / SPANS, -1, lane, x / SPANS, 1, lane);
      if (x) strip(full, first + (x - 1) * 2, first + x * 2);
      if (x && lane % 2 === 0 && x % 2 === 0) strip(lean, first + (x - 2) * 2, first + x * 2);
    }
    counts.push(full.length);
    reduced.push(lean.length);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(full.concat(lean));
  const uniforms = {
    tint: { value: new THREE.Color() }, phase: { value: new THREE.Vector4() },
    kind: { value: 0 }, kit: { value: 0 }, sideSign: { value: 1 }, held: { value: 0 },
  };
  const material = new THREE.ShaderMaterial({
    uniforms, side: THREE.DoubleSide, transparent: true, depthWrite: false, toneMapped: false,
    vertexShader: `
      uniform vec4 phase;
      uniform float kind, kit, sideSign, held;
      varying vec4 ink;
      const float PI=3.14159265;
      const float TAU=6.2831853;
      void main() {
        float u=position.x, edge=position.y, id=position.z;
        float t=phase.x, after=phase.y, reach=phase.z;
        float heat=smoothstep(-.13,.02,after), travel=smoothstep(-.045,.31,after);
        float grain=fract(id*.618034), side=mod(id,2.)*2.-1.;
        float primary=step(id,1.);
        float alpha=phase.w*(.32+.68*heat)*(primary*.36+.64);
        float taper=pow(max(0.,sin(u*PI)),.75), width=(primary*.08+.025)*taper;
        float radius=mix(.4,reach*.74,heat)+.16*grain, y=.65, theta=0.;
        bool staff=kit==1., twins=kit==2., hand=kit==3., ultimate=kind==4.;
        if (ultimate && id>=6.) {
          float wave=smoothstep(0.,.64,after);
          theta=u*TAU + side*.06;
          radius=.18+reach*wave*(.88+.1*grain);
          radius+=edge*(.025+.08*grain)*taper;
          y=.058+.09*grain+.016*sin(theta*8.);
          alpha*=smoothstep(-.02,.018,after)*(1.-wave)*.8;
        } else if (staff) {
          // A constellation orbit: long, level, broken by a thin gold rim.
          theta=(u-.5)*(kind<=1.?1.44:4.9)+grain*.42+t*.62;
          radius*=.82+.24*grain+.18*cos((u-.5)*PI);
          y=.56+grain*.23+.24*sin(u*PI)+edge*width;
          radius+=edge*width*.82;
          if(ultimate) y+=1.4*sin(u*PI)*(1.-travel);
          alpha*=id<4.?1.:.58;
        } else if (twins) {
          // Paired waveforms, crossing at their centre instead of one wide ring.
          theta=side*((u-.5)*(kind<=1.?1.45:2.8)+.22)+sideSign*.1;
          radius*=.73+.16*grain+.35*u;
          y=.53+.25*(side*.5+.5)+.19*sin(u*TAU+side*1.6)+edge*width;
          radius+=edge*width*.72;
          if(ultimate) y+=1.25*sin(u*PI)*(1.-travel);
          alpha*=id<4.?1.:.57;
        } else if (hand) {
          theta=(u-.5)*(.79+grain*.32)+sideSign*.19;
          radius=.44+u*(.43+travel*.35)+edge*width*.36;
          y=.73+grain*.21+(u-.5)*.27+edge*width;
        } else if (kind==1.) {
          // Front kick: a rising cyan blade, narrow at the bottom.
          theta=(u-.52)*(1.35+.22*grain)+side*.08;
          y=.31+u*1.03+.19*taper+edge*width*1.35;
          radius*=.61+.42*u;
          radius+=edge*width*.6;
        } else if (kind==2.) {
          // Side kick: a cut-jade petal for each lane.
          theta=(u-.5)*2.3 + id*.72;
          radius*=.6+.38*taper;
          y=.36+.24*taper+.44*u+.08*grain+edge*width;
          radius+=edge*width;
        } else if (ultimate) {
          // The axe drops in a close, drawn arc before the floor splits outward.
          theta=(u-.5)*.75 + (grain-.5)*.39;
          y=mix(2.64,.14,heat)*(.37+u*.81)+sin(u*PI)*.48+edge*width;
          radius=.33+u*mix(.52,1.62,heat)+edge*width;
          alpha*=1.-smoothstep(.12,.44,after);
        } else {
          // Roundhouse / back kick: successive, distinct slices of one circle.
          theta=(u-.54)*(kind==3.?2.02:2.3) * (kind==3.?sideSign:1.) + sideSign*.45 + grain*.54;
          if(kind==3. && held<.5) {
            alpha*=smoothstep(-.075,-.025,after)*(1.-smoothstep(.034,.09,after));
          }
          y=.65+.22*sin(u*PI*1.42)+.16*grain+edge*width*1.36;
          radius*=.86+.13*taper;
          radius+=edge*width*.76;
        }
        if (id>=4. && !ultimate) {
          theta+=(grain-.5)*.38;
          y+=side*(.06+travel*.21);
          radius+=travel*grain*.54;
          alpha*=.59;
        }
        // Late impact ribbons are static rather than expanding in reduced-motion mode.
        if (held>.5 && ultimate && id>=6.) {radius=.28+reach*.28+edge*.05;alpha=phase.w*.6;}
        ink=vec4(u,edge,alpha,id);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(radius*sin(theta),max(.032,y),-radius*cos(theta),1.);
      }
    `,
    fragmentShader: `
      varying vec4 ink;
      uniform vec3 tint;
      uniform float kit;
      void main() {
        float edge=abs(ink.y);
        float taper=smoothstep(0.,.14,min(ink.x,1.-ink.x));
        float opacity=(1.-smoothstep(.69,1.,edge))*taper*ink.z;
        float seam=1.-smoothstep(.025,.13,abs(ink.y-.36));
        float core=1.-smoothstep(.06,.61,edge);
        vec3 trim=kit==1.?vec3(1.,.64,.33):kit==2.?vec3(.53,.83,1.):vec3(.96,.94,1.);
        vec3 color=mix(tint*.44,tint,.35+.54*core);
        color=mix(color,trim,clamp(seam*.74+core*.34,0.,1.));
        if(opacity<.018) discard;
        gl_FragColor=vec4(color,opacity);
        #include <colorspace_fragment>
      }
    `,
  });
  material.forceSinglePass = true;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'rpg_swing';
  mesh.visible = mesh.frustumCulled = false;

  function frame(p: CombatState['player'], still: boolean, fraction: number, low: boolean) {
    const name = p.cast?.art ?? 'pulse';
    mesh.visible = !!p.cast || p.attackCooldown > 2;
    if (!mesh.visible) return;
    const kit = KITS[p.weapon], age = (p.cast?.age ?? kit.duration - p.attackCooldown) + fraction;
    const skill = p.cast && kit.moves[p.cast.art];
    const hits = skill?.hits ?? FIRST;
    const end = skill?.end ?? kit.duration - 2, range = skill?.range ?? kit.reach + .19;
    const last = hits[hits.length - 1], beat = beatAt(hits, age);
    const simple = name === 'pulse';
    const lanes = simple ? 4 : name === 'nova' ? LANES : 8;
    const sparse = low || still;
    geometry.setDrawRange(sparse ? full.length : 0, sparse ? reduced[lanes] : counts[lanes]);
    mesh.position.set(p.x, 0, -p.z);
    mesh.rotation.y = -p.swingFacing;
    mesh.scale.setScalar(still || p.cast ? 1 : (p.chain === 3 ? 1.13 : 1) * (.88 + .12 * Math.min(1, age / 3)));
    uniforms.kind.value = names.indexOf(name);
    uniforms.kit.value = p.weapon === 'staff' ? 1 : p.weapon === 'nunchaku' ? 2 : simple && p.chain > 0 && p.chain < 3 ? 3 : 0;
    uniforms.sideSign.value = (simple ? p.chain === 2 : p.weapon === 'unarmed' && name === 'spiral' ? beat % 2 === 1 : beat === 1) ? -1 : 1;
    uniforms.held.value = Number(still);
    const color = p.weapon === 'staff' ? (name === 'nova' ? 0xffc570 : 0xaa9bff)
      : p.weapon === 'nunchaku' ? (beat % 2 ? 0x7deaff : 0xe898ff) : COLORS[name];
    uniforms.tint.value.setHex(color);
    const after = (age - hits[beat]) * TICK;
    // In reduced motion keep the mark in the same place, including between beats, and avoid flashing per hit.
    uniforms.phase.value.set(still ? 0 : age * TICK, still ? .08 : after, range,
      still ? .54 : .94 * (1 - THREE.MathUtils.smoothstep(age, last + 2, end)));
  }
  return { mesh, frame };
}
