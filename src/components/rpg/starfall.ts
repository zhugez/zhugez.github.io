import * as THREE from 'three';
import { beatAt, KITS, TICK, type CombatState } from './combat.ts';

const FIRST = [0];
const COLORS = { pulse: 0xffbf66, gale: 0x59ddff, bloom: 0x63ffb0, spiral: 0xfb84d1, nova: 0xffad4c };

export function starfall() {
  const vertices: number[] = [], faces: number[] = [], sparse: number[] = [];
  const counts = [0], reduced = [0];
  // One indexed surface per stroke. The shader sweeps the cross sections along the changing trajectory.
  for (let stroke = 0; stroke < 148; stroke++) {
    const span = stroke < 12 ? 56 : stroke < 36 ? 14 : 4;
    const start = vertices.length / 3;
    for (let i = 0; i <= span; i++) for (let j = 0; j < 6; j++) {
      vertices.push(i / span, j * Math.PI / 3, stroke);
      const a = start + i * 6 + j, b = start + i * 6 + (j + 1) % 6;
      if (i) faces.push(a - 6, b - 6, b, a - 6, b, a);
      if (i && i % 2 === 0 && j % 2 === 0) {
        const c = start + i * 6 + (j+2) % 6;
        sparse.push(a-12, c-12, c, a-12, c, a);
      }
    }
    counts.push(faces.length);
    reduced.push(sparse.length);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(faces.concat(sparse));
  const uniforms = {
    tint: { value: new THREE.Color() }, phase: { value: new THREE.Vector4() }, kind: { value: 0 }, kit: { value: 0 },
  };
  const material = new THREE.ShaderMaterial({
    uniforms, side: THREE.DoubleSide, transparent: true, depthWrite: false, toneMapped: false,
    vertexShader: `
      uniform vec4 phase;
      uniform float kind, kit;
      varying vec4 ink;
      const float TAU=6.2831853;
      void main() {
        float u=position.x, v=position.y, id=position.z;
        float t=phase.x, after=phase.y, reach=phase.z, fade=phase.w;
        float k=fract(id*.618034), q=fract(id*.324718);
        bool nova=kind==4., wave=kind<=1., spiral=kind==3.;
        bool punch=kind==0. && kit==3.;
        float flare=smoothstep(-.14,.06,after);
        float front=1.-pow(1.-smoothstep(-.10,nova?.4:.15,after),3.);
        float power=nova?1.55:1.;
        float theta=(u-.5)*(wave?1.86:3.84)+k*TAU;
        float r=.37+.28*k, h=.6;
        float width=.026;
        float alpha=fade;
        float glow=.5+.5*cos(v);
        float envelope=sin(3.14159*u);
        if(id<12.){
          float band=mod(id,3.);
          if(wave) theta=(u-.5)*(kind==0.?1.8:kit==1.?1.15:kit==2.?2.32:1.75)+(k-.5)*.16;
          else theta+=t*(spiral?9.:3.)+cos(u*4.)*.12;
          float gather=.72+.22*sin(t*6.+id);
          r=mix(gather,reach*(.95-.22*k),front);
          h=.64+(u-.5)*(.8+q)*cos(id*3.)+.14*sin(5.*u+id)+.21*q;
          if(nova) h+=mix(t*(u+.46),q*.65,flare);
          if(kit==1.){
            // Long, level orbits around a constellation.
            if(!wave) theta=u*TAU+t*2.+k*TAU;
            h=.76+.3*sin(theta+band*2.)+.08*q;
          } else if(kit==2.){
            // Paired ripples, out of phase, using the same indexed surface.
            float pair=mod(id,2.);
            if(!wave) theta=theta*(pair*2.-1.)+t*6.;
            r*=.8+.2*pair;
            h=.53+.5*pair+.24*sin(u*TAU+t*9.);
          } else if(punch){
            theta=(u-.5)*1.02+(k-.5)*.15;
            h=.82+.18*envelope+.1*q;
          } else if(wave){
            // Trace the rising kick rather than a flat hand-height slash.
            h=.39+.78*u+.19*envelope+.07*q;
          } else if(spiral) h+=.4*sin(id+u*4.+t*10.);
          else if(!nova) h=.4+.8*envelope+.18*q;
          width=(band==0.?.089:.024)*power*(.48+flare);
          alpha*=band==0.?.95:.61;
          if(id>5. && wave) alpha=0.;
          if(nova) alpha*=.28+.63*flare;
          r+=sin(v)*width*envelope*1.65;
          h+=cos(v)*width*envelope;
          if(nova && id>=6.) {
            float f=clamp(after*1.32-q*.15,0.,1.);
            theta=TAU*(u+.04*k);
            r=.25+reach*(1.-pow(1.-f,3.))*(.83+.22*q)+sin(v)*(.032+.12*k);
            h=.09+cos(v)*.047+.07*sin(theta*6.+k*TAU);
            alpha=fade*flare*(1.-f);
          }
        } else if(id<36.) {
          float count=nova?12.:8.;
          float petal=mod(id,count);
          theta=petal*TAU/count+t*1.25+.52*u;
          if(wave) theta=(petal/count-.5)*1.65+.26*u;
          float arc=sin(3.14159*u);
          float shoot=smoothstep(-.07,.23,after-.06*q);
          r=.21+u*mix(.69,reach*(.55+.38*q),shoot);
          h=.22+u*.19+arc*(.34+k)*power;
          if(nova) h+=mix(1.8*t*u,2.45*u*u*(.32+k),shoot);
          theta+=sin(v)*arc*.11;
          h+=cos(v)*arc*.058*power;
          alpha*=.77;
          if(nova) alpha*=.08+.92*flare;
          if(kind==0. || (wave && id>19.)) alpha=0.;
          if(nova && id<21.) {
            float descent=smoothstep(-.52,-.012,after+.045*k);
            float melt=smoothstep(.015,.43,after);
            h=mix(9.,.07,descent)+u*8.+melt*3.;
            theta=id*2.4+u*.58;
            r=.18+k*1.35+u*(.56+q)+sin(v)*(.045+.165*k)*(1.-melt)*envelope;
            alpha=fade*descent*(1.-melt);
            glow=.84+.14*cos(v);
          }
        } else {
          float life=clamp(after*(nova?1.38:2.65)-q*.24,0.,1.);
          float travel=1.-(1.-life)*(1.-life);
          theta=k*TAU+id;
          if(wave) theta=(k-.5)*1.99;
          float speed=.32+.85*fract(id*.14159);
          r=.25+.58*q+travel*reach*speed;
          h=.42+sin(life*3.14159)*power*2.*speed;
          float shard=.024*power*(.42+k);
          if(nova && after<0.){
            h=fract(t*.85+k)*3.8;
            r=1.+q-t*.34;
            theta+=t*2.;
          } else alpha*=smoothstep(-.03,.033,after)*(1.-life);
          h+=sin(v)*shard*envelope+(u-.5)*shard*6.;
          r+=cos(v)*shard*envelope+u*shard*(nova?11.:6.);
          glow=q;
        }
        vec3 p=vec3(r*sin(theta),max(.03,h),-r*cos(theta));
        if(nova && after<0. && id>=36.) alpha*=.65;
        ink=vec4(u,glow,alpha,id);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }
    `,
    fragmentShader: `
      varying vec4 ink;
      uniform vec3 tint;
      uniform vec4 phase;
      void main() {
        float silk=sin(ink.x*48.-phase.x*32.+ink.w)*.5+.5;
        float filament=smoothstep(.5,.95,ink.y+.14*silk);
        vec3 base = mix(tint*.54, vec3(.36,.085,.9), (1.-smoothstep(-.3,.08,phase.y))*.76);
        vec3 c=mix(base,vec3(1.,.985,.86),filament);
        float opacity=ink.z*smoothstep(0.,.21,min(ink.x,1.-ink.x));
        if(opacity<.025) discard;
        gl_FragColor=vec4(c,opacity);
        #include <colorspace_fragment>
      }
    `,
  });
  material.forceSinglePass = true;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'rpg_swing';
  mesh.visible = mesh.frustumCulled = false;
  const names = Object.keys(COLORS);
  function frame(p: CombatState['player'], still: boolean, fraction: number, lean: boolean) {
    const name = p.cast?.art ?? 'pulse';
    mesh.visible = !!p.cast || p.attackCooldown > 2;
    if (!mesh.visible) return;
    const kit = KITS[p.weapon];
    const age = (p.cast?.age ?? kit.duration - p.attackCooldown) + fraction;
    const skill = p.cast && kit.moves[p.cast.art];
    const hits = skill?.hits ?? FIRST;
    const end = skill?.end ?? kit.duration - 2, range = skill?.range ?? kit.reach + .19;
    const last = hits[hits.length - 1];
    const simple = name === 'pulse';
    const strokes = simple ? 6 : name === 'nova' ? 148 : 86;
    geometry.setDrawRange(lean ? faces.length : 0, lean ? reduced[strokes] : counts[strokes]);
    const impact = hits[beatAt(hits, age)];
    const after = still ? .12 : (age - impact) * TICK;
    mesh.position.set(p.x, 0, -p.z);
    mesh.rotation.y = -p.swingFacing;
    mesh.scale.setScalar(still || p.cast ? 1 : (p.chain === 3 ? 1.2 : 1) * (.85 + .15 * Math.min(1, age / 2)));
    if (simple && p.chain === 2) mesh.scale.x *= -1;
    uniforms.kind.value = names.indexOf(name);
    uniforms.kit.value = p.weapon === 'staff' ? 1 : p.weapon === 'nunchaku' ? 2 : simple && p.chain > 0 && p.chain < 3 ? 3 : 0;
    uniforms.tint.value.setHex(simple && p.chain === 3 ? 0xff5445 : COLORS[name]);
    uniforms.phase.value.set(still ? 0 : age * TICK, after, range, still ? .68 : 1 - THREE.MathUtils.smoothstep(age, last + 2, end));
  }
  return { mesh, frame };
}
