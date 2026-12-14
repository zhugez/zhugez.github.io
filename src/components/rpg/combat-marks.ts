import * as THREE from 'three';
import { DUMMY } from './world.ts';
import { GUARD_WINDOW, type CombatState, type Point } from './combat.ts';
import type { EncounterEvent } from './encounters.ts';

export function strikeWarning() {
  const uniforms = { progress: { value: 0 }, daylight: { value: 0 } };
  const material = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, toneMapped: false,
    vertexShader: `
      varying vec2 local;
      void main(){local=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
    `,
    fragmentShader: `
      varying vec2 local;
      uniform float progress, daylight;
      float line(float d,float size){return 1.-smoothstep(size,size+.026,abs(d));}
      void main(){
        float r=length(local);
        if(r>1.) discard;
        float a=atan(local.y,local.x+.00001);
        float marks=1.-smoothstep(.25,.4,abs(fract(a*1.2732395+.5)-.5));
        float border=line(r-.925,.039);
        float chevron=line(r-(.74+abs(fract(a*1.2732395)-.5)*.23),.022)*marks;
        float dial=line(r-mix(.74,.23,progress),.029);
        float cross=max(line(local.x,.009),line(local.y,.009))*(1.-smoothstep(.09,.17,r));
        float plate=(1.-smoothstep(.83,.98,r))*(.22+.37*progress);
        vec3 red=mix(vec3(1.,.096,.125),vec3(.57,.009,.038),daylight);
        vec3 color=mix(red,vec3(1.,.79,.53),max(chevron,cross)*.83+border*.12);
        gl_FragColor=vec4(color,max(plate*.56,max(border*.88,max(chevron*.92,max(dial*.65,cross*.8)))));
        #include <colorspace_fragment>
      }
    `,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), material);
  mesh.name = 'rpg_incoming';
  mesh.visible = false;
  return { mesh, uniforms };
}

const POOL = 8;
const LIFE = 12;
type Mark = { x: number; z: number; y: number; kind: number; ticks: number };

export function combatMarks() {
  const pool: Mark[] = Array.from({ length: POOL }, () => ({ x: 0, z: 0, y: 0, kind: 0, ticks: 0 }));
  let cursor = 0;
  const geo = new THREE.PlaneGeometry(2, 2);
  const data = new THREE.InstancedBufferAttribute(new Float32Array((POOL + 1) * 2), 2).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('markData', data);
  const reduced = { value: 0 }, daylight = { value: 0 };
  const mat = new THREE.ShaderMaterial({
    uniforms: { reduced, daylight }, transparent: true, depthWrite: false, toneMapped: false,
    vertexShader: `
      attribute vec2 markData;
      varying vec2 local, mark;
      uniform float reduced;
      void main(){
        mark=markData;
        local=uv*2.-1.;
        vec4 centre=modelViewMatrix*instanceMatrix*vec4(0.,0.,0.,1.);
        float size=(mark.x==2.?.52:mark.x==3.?.44:mark.x==4.?.64:.58);
        size*=mix(.83+.34*mark.y,1.,reduced);
        centre.xy+=position.xy*size;
        gl_Position=projectionMatrix*centre;
      }
    `,
    fragmentShader: `
      varying vec2 local, mark;
      uniform float reduced, daylight;
      const float PI=3.1415926;
      float band(float d,float w){return 1.-smoothstep(w,w+.025,abs(d));}
      void main(){
        vec2 p=local;
        float k=mark.x,t=mark.y,r=length(p),a=atan(p.y,p.x+.00001);
        vec3 tint=vec3(.97,.65,.24);
        float mask=0., halo=0.;
        if(k==2. || k==5.) {
          // Raised guard and successful block use the same shield language, not a hit spark.
          p.y+=.19*pow(abs(p.x),1.55);
          float shield=max(abs(p.x)*1.25,abs(p.y)+abs(p.x)*.35);
          float rim=k==2.?.57:.56+t*.22;
          mask=band(shield-rim,.046);
          mask=max(mask, band(abs(p.x)+abs(p.y)-.23,.03)*(k==2.?.54:.93));
          halo=.19*(1.-smoothstep(.38,.64,shield));
          tint=k==2.?vec3(.48,.37,1.):vec3(.26,1.,.77);
        } else if(k==3.) {
          float slash=band(p.y-p.x*.28,.045)+.66*band(p.y-p.x*.28+.23,.029);
          mask=slash*(1.-smoothstep(.35,.81,abs(p.x)))*(1.-smoothstep(.18,.77,abs(p.y)));
          tint=vec3(.44,.72,1.);
        } else {
          float diamond=abs(p.x)+abs(p.y);
          float spokes=pow(abs(cos(a*(k==4.?3.:2.)+.78)),12.);
          mask=(1.-smoothstep(.08,.18+t*.1,diamond))*.93;
          float distance=mix(.29,.77,t);
          mask=max(mask,spokes*band(r-distance,.17-.08*t));
          halo=(1.-smoothstep(.1,.61,r))*.22;
          tint=k==1.?vec3(1.,.19,.29):k==4.?vec3(.77,.52,1.):vec3(1.,.71,.34);
        }
        float contrast=mix(1.,.79,daylight);
        float fade=mix(1.-smoothstep(.2,1.,t),.73,reduced);
        float alpha=clamp((mask+halo)*fade*contrast,0.,1.);
        if(alpha<.026) discard;
        gl_FragColor=vec4(mix(tint,vec3(1.,.94,.84),clamp(mask*.54,0.,1.)),alpha);
        #include <colorspace_fragment>
      }
    `,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, POOL + 1);
  mesh.name = 'rpg_contact_marks';
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.visible = mesh.frustumCulled = false;
  mesh.count = 0;
  const matrix = new THREE.Matrix4();

  function tick(player: Point, events: readonly EncounterEvent[]) {
    for (const mark of pool) mark.ticks = Math.max(0, mark.ticks - 1);
    for (const event of events) {
      const type = event.type;
      if (type !== 'hit' && type !== 'damage' && type !== 'guard' && type !== 'dodge' && type !== 'enemy-cleared') continue;
      const point = type === 'hit' || type === 'enemy-cleared' ? event.at : player;
      const mark = pool[cursor];
      cursor = (cursor + 1) % POOL;
      mark.x = point.x; mark.z = point.z; mark.ticks = LIFE;
      mark.y = type === 'hit' ? (event.enemyId === DUMMY.id ? 1.10 : .64)
        : type === 'dodge' ? .27 : type === 'enemy-cleared' ? .46 : .95;
      mark.kind = type === 'guard' ? 5 : type === 'enemy-cleared' ? 4 : type === 'dodge' ? 3 : type === 'damage' ? 1 : 0;
    }
  }

  function frame(player: CombatState['player'], still: boolean, fraction: number) {
    let count = 0;
    function put(x: number, y: number, z: number, kind: number, age: number) {
      mesh.setMatrixAt(count, matrix.makeTranslation(x, y, -z));
      data.setXY(count++, kind, still ? .27 : age);
    }
    if (player.guardTicks) put(player.x, 1.06, player.z, 2, (1 - player.guardTicks / GUARD_WINDOW) * .4);
    for (const mark of pool) {
      if (!mark.ticks) continue;
      if (still && (mark.kind === 3 || mark.kind === 4)) continue;
      put(mark.x, mark.y, mark.z, mark.kind, Math.min(1, 1 - (mark.ticks - fraction) / LIFE));
    }
    mesh.count = count;
    mesh.visible = !!count;
    if (count) mesh.instanceMatrix.needsUpdate = data.needsUpdate = true;
    reduced.value = Number(still);
  }
  function clear() {
    for (const mark of pool) mark.ticks = 0;
    cursor = 0;
    mesh.visible = false;
    mesh.count = 0;
  }
  return { mesh, tick, frame, clear, daylight };
}
