// The .ts extensions let node load this module for scripts/check-rpg-mainland.mjs.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { PALETTE } from '../feature-garden.ts';
import { CHUNK, GATES, GATE_HALF, LANDMARKS, MAX_PROPS, TRAIL, TRAIL_WIDTH, WORLD_GEN, chunkKey, biomeAt, hash, inWater, type Biome, type ChunkDescriptor, type Point } from './world.ts';

/**
 * The mainland drawn with three.js: one group, in mainland coordinates.
 * Every chunk in sight shares one InstancedMesh per shape, so the draw calls stay the same however much of the land is loaded.
 */

type Item = { x: number; y: number; z: number; sx: number; sy: number; sz: number; turn?: number; color: string };
type Part = { matrices: Float32Array; colors: Float32Array };
type Batch = { mesh: THREE.InstancedMesh; parts: Map<string, Part> };
type Shape = 'ground' | 'trunk' | 'cone' | 'blob' | 'rock' | 'water';

/** Chunks drawn at once: the resident window of World. */
const WINDOW = 9;
/** The side of one ground patch. A chunk is a grid of them. */
const PATCH = 4;
/** The most instances one chunk puts in each batch. A pine is three cones, a round tree three blobs, a flower three blossoms, a reed three stalks. */
const PER_CHUNK: Record<Shape, number> = { ground: (CHUNK / PATCH) ** 2, trunk: MAX_PROPS, cone: MAX_PROPS * 3, blob: MAX_PROPS * 3, rock: MAX_PROPS, water: 2 };
/** A random stream for the tone of a ground patch. It is outside CHANNEL of world.ts, so the look of the ground moves nothing that is generated. */
const TONE = 100;

const GROUND: Record<Biome, string[]> = {
  meadow: ['#6fae5f', '#79b866', '#65a658'],
  pine: ['#4c8058', '#56895d', '#447551'],
  coast: ['#b5c49a', '#c2cda3', '#a8bb92'],
};
const PINES = ['#2d6a52', '#3a7d5c', '#245a47', '#4a8a5f'], LEAVES = ['#408f84', '#a6c879', '#5fb78d'], ROCKS = ['#8f8a90', '#77727c', '#a29c9a'];
const PETALS = ['#f2c6d8', '#ffe08a', '#f4f1ea', '#c9b4f2'], REEDS = ['#8a9a55', '#a3a862', '#6f8a4e'];
const BARK = '#5a3c2a', WOOD = '#9a6b45', PLANK = '#c9a56e', STONE = '#a19c92', DARK = '#3a3d52', PATH = '#d8c9a3';
/** Night on the mainland: how far the tint of the garden goes toward its night sky, and where the fog begins. The open ground has no shade under it as the island has, and under the lights of the studio it reads as day without this. */
const NIGHT = { dim: .6, fog: 5 };
/** Where the fog begins by day: past the character, which stands 11 from the play camera of room.ts. */
const DAY_FOG = 8;
const pick = (list: string[], tone: number) => list[Math.floor(tone * list.length) % list.length];

function describe(seed: number, chunk: ChunkDescriptor) {
  const out: Record<Shape, Item[]> = { ground: [], trunk: [], cone: [], blob: [], rock: [], water: [] };
  for (let dz = PATCH / 2; dz < CHUNK; dz += PATCH) for (let dx = PATCH / 2; dx < CHUNK; dx += PATCH) {
    const x = chunk.cx * CHUNK + dx, z = chunk.cz * CHUNK + dz;
    // A patch takes the colour of the biome at its middle, so a biome ends in steps of a patch and not along the straight seam of a chunk.
    const shore = chunk.water.some(w => inWater(w, x, z, PATCH / Math.SQRT2 + .16));
    out.ground.push({ x, y: 0, z, sx: 1, sy: shore ? .01 : 1, sz: 1, color: pick(GROUND[biomeAt(seed, x, z)], hash(WORLD_GEN, seed, x, z, TONE) / 4294967296) });
  }
  for (const { kind, x, z, scale: s, turn, tone } of chunk.props) {
    if (kind === 'pine') {
      out.trunk.push({ x, y: 0, z, sx: s * 1.3, sy: s * 0.4, sz: s * 1.3, turn, color: BARK });
      for (let k = 0; k < 3; k++) out.cone.push({ x, y: s * (0.3 + k * 0.34), z, sx: s * (0.5 - k * 0.12), sy: s * 0.62, sz: s * (0.5 - k * 0.12), turn: turn + k * 0.6, color: pick(PINES, (tone + k * 0.11) % 1) });
    } else if (kind === 'round') {
      const r = s * 0.75;
      out.trunk.push({ x, y: 0, z, sx: s * 1.5, sy: r * 1.3, sz: s * 1.5, turn, color: BARK });
      [[0, 1.75, 0, 0.85], [0.45, 1.5, 0.2, 0.6], [-0.4, 1.55, -0.15, 0.62]].forEach(([ox, oy, oz, k], i) => out.blob.push({ x: x + ox * r, y: oy * r, z: z + oz * r, sx: k * r, sy: k * r * 0.9, sz: k * r, turn: turn + i, color: pick(tone < .48 ? ['#fc9cae','#e36f99','#ffbeaf'] : LEAVES, (tone + i * .3) % 1) }));
    } else if (kind === 'rock') {
      // ponytail: a turned stone over a square collider, as on the island (gardenSolids).
      out.rock.push({ x, y: s * 0.1, z, sx: s * 0.36, sy: s * 0.24, sz: s * 0.3, turn, color: pick(ROCKS, tone) });
    } else if (kind === 'bush') {
      out.blob.push({ x, y: s * 0.2, z, sx: s * 0.42, sy: s * 0.3, sz: s * 0.34, turn, color: pick(LEAVES, tone) });
    } else for (let k = 0; k < 3; k++) {
      const angle = turn + k * 2.1, px = x + Math.cos(angle) * 0.14 * k, pz = z + Math.sin(angle) * 0.14 * k;
      if (kind === 'flower') out.blob.push({ x: px, y: 0.07, z: pz, sx: s * 0.055, sy: s * 0.055, sz: s * 0.055, color: pick(PETALS, (tone + k * 0.27) % 1) });
      else out.cone.push({ x: px, y: 0, z: pz, sx: 0.035, sy: s * (0.9 - k * 0.15), sz: 0.035, color: pick(REEDS, (tone + k * 0.27) % 1) });
    }
  }
  for (const w of chunk.water) out.water.push({ x: w.x, y: 0.012, z: w.z, sx: w.rx, sy: 1, sz: w.rz, color: '#ffffff' });
  return out;
}

export function createWorldView(seed: number) {
  const group = new THREE.Group();
  group.name = 'rpg_mainland';
  const owned: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(thing: T) => { owned.push(thing); return thing; };
  const dummy = new THREE.Object3D(), color = new THREE.Color();
  // One material for everything solid: the theme tints it, as it tints the garden.
  const matte = keep(new THREE.MeshStandardMaterial({ roughness: 0.9, flatShading: true }));
  const water = keep(new THREE.MeshStandardMaterial({ roughness: 0.06, metalness: 0.3, envMapIntensity: 2.2 }));
  // Window panes and the lamp of the lighthouse: lit by nothing, so by night they glow in the colour of the garden lanterns.
  const lamp = keep(new THREE.MeshBasicMaterial({ toneMapped: false }));
  // Warm light on the ground by night. The falloff is in the vertex colours of a disc, so there is no texture and this module still runs without a document.
  const glow = keep(new THREE.MeshBasicMaterial({ vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: true, toneMapped: false }));
  /** Distance fog toward the sky, for the scene the group is in. The distances are for the play camera of room.ts: clear around the character, the colour of the sky where the loaded ground ends. */
  const fog = new THREE.Fog(0, DAY_FOG, 16);
  const focus = { value: new THREE.Vector3() }, wave = { value: new THREE.Vector2(-1, 0) };
  const breeze = { value: 0 }, lightWater = { value: false }, zenith = { value: new THREE.Color() };
  water.onBeforeCompile = (shader) => {
    shader.uniforms.breeze = breeze;
    shader.uniforms.lightWater = lightWater;
    shader.uniforms.zenith = zenith;
    shader.uniforms.horizon = { value: fog.color };
    shader.vertexShader = 'varying vec3 pond;\n' + shader.vertexShader.replace('#include <project_vertex>', `
      #include <project_vertex>
      pond = (modelMatrix * instanceMatrix * vec4(transformed,1.)).xyz;
    `);
    shader.fragmentShader = 'uniform float breeze; uniform bool lightWater; uniform vec3 horizon, zenith; varying vec3 pond;\n' +
      shader.fragmentShader.replace('#include <opaque_fragment>', `
        float swell = sin(pond.x*9.+pond.z*4.+breeze*1.6);
        if (lightWater) {
          outgoingLight = mix(outgoingLight, horizon, .46 + .09*swell);
        } else {
          float crest = cos(pond.z*14.-pond.x*2.-breeze);
          vec3 n = normalize(vec3(.052*swell,1.,.079*crest));
          vec3 eye = normalize(cameraPosition-pond);
          vec3 reflected = reflect(-eye,n);
          float rim = pow(1.-clamp(dot(eye,n),0.,1.),3.);
          vec3 sky = mix(horizon,zenith,smoothstep(.04,.82,reflected.y));
          outgoingLight = mix(outgoingLight, sky, .26 + rim*.68);
          outgoingLight += horizon * .55 * smoothstep(.68, 1., swell*crest);
          outgoingLight += vec3(.85,.76,.55)*pow(max(0.,dot(reflected,normalize(vec3(-.4,.62,-.7)))),140.);
        }
        #include <opaque_fragment>
      `);
  };
  function landscape(shader: THREE.WebGLProgramParametersWithUniforms) {
    shader.uniforms.focus = focus;
    shader.uniforms.wave = wave;
    shader.uniforms.breeze = breeze;
    shader.vertexShader = 'uniform float breeze; uniform vec3 focus; uniform vec2 wave; varying vec3 site; varying float grass;\n' + shader.vertexShader.replace('#include <project_vertex>', `
      #include <project_vertex>
      vec4 local = vec4(transformed, 1.);
      #ifdef USE_INSTANCING
        local = instanceMatrix * local;
      #endif
      site = (modelMatrix * local).xyz;
      #ifndef USE_INSTANCING
        if (position.y > 90.) {
          vec3 ridge = site + vec3(focus.x, -100., focus.z);
          gl_Position = projectionMatrix * viewMatrix * vec4(ridge,1.);
        }
      #endif
      grass = 0.;
      #ifdef FOLIAGE
        float sway = .038 * (position.y + .8) * sin(breeze*1.8 + site.x*.74 + site.z*.52);
        gl_Position = projectionMatrix * viewMatrix * vec4(site + vec3(sway,0.,.36*sway),1.);
      #endif
      #ifdef USE_INSTANCING
        if (instanceMatrix[3].y == 0. && instanceMatrix[1].y == 1. && position.y > 0.) {
          grass = 1.;
          vec2 p = site.xz;
          site.x += .036*sin(breeze*2.2 + p.x + p.y*.8);
          gl_Position = projectionMatrix * viewMatrix * vec4(site,1.);
          if(wave.y>0.) {
            vec2 direction = p-focus.xz;
            float bend = wave.y*exp(-4.*abs(length(direction)-wave.x));
            gl_Position = projectionMatrix * viewMatrix * vec4(site + vec3(direction.x,-2.,direction.y)*bend*.036,1.);
          }
          if (abs(p.x-8.) < .66 || abs(p.y+22.) < .66 || abs(p.x-24.) < .66 || abs(p.x-40.5) < .66)
            gl_Position = projectionMatrix * viewMatrix * vec4(site.x, -.01, site.z, 1.);
        }
      #endif
    `);
    shader.fragmentShader = (shader.instancing ? '#define SCATTER\n' : '') + 'varying vec3 site; varying float grass; uniform vec3 focus; uniform vec2 wave;\n' + shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      vec3 eye = cameraPosition - focus;
      float t = clamp(dot(site-focus,eye)/dot(eye,eye),0.,1.);
      float cover = length(site-focus-eye*t);
      #ifdef SCATTER
        if (site.y > .15 && t > .12 && cover < 1.9 &&
            fract(dot(gl_FragCoord.xy,vec2(.75488,.56984))) > smoothstep(1.44,1.9,cover)) discard;
      #endif
      if (site.y > .25 && t > .08 && cover < .82 && fract(dot(gl_FragCoord.xy,vec2(.75488,.56984))) > smoothstep(.48,.82,cover)) discard;
      vec2 p = site.xz;
      float fleck = fract(sin(dot(floor(p*14.),vec2(35.7,12.9)))*4211.);
      #ifdef SCATTER
        if (site.y>.26 && grass==0.) {
          float edge = smoothstep(.12,.92,1.-abs(dot(normalize(cameraPosition-site),normalize(cross(dFdx(site),dFdy(site))))));
          diffuseColor.rgb *= .86 + .32*smoothstep(.3,1.8,site.y) + .36*edge;
        }
      #endif
      float shade = sin(p.x*3. + cos(p.y*2.4)) * sin(p.y*3.2 + cos(p.x*4.));
      diffuseColor.rgb *= .94 + .14*shade + .13*fleck;
      if (grass > 0.) diffuseColor.rgb=mix(vec3(.035,.14,.11), vec3(.38,.78,.39), grass);
      else if (site.y < .006) {
        #ifdef SCATTER
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.048,.29,.26), .46 + .17*shade);
          diffuseColor.rgb *= .94 + .19*sin(p.x*12. + p.y*16. + fleck*7.);
        #else
          p.x += .01*sin(14.*p.y);
          vec2 tile = vec2(2.5,2.)*p;
          tile.x += .5*mod(floor(tile.y),2.);
          vec2 edge = abs(fract(tile)-.5);
          float seam = smoothstep(.45,.50,max(edge.x,edge.y));
          diffuseColor.rgb *= .84 + .16*cos(dot(floor(tile),vec2(9.,17.))) - .37*seam;
        #endif
      }
    `).replace('#include <fog_fragment>', `
      #include <fog_fragment>
      #ifdef USE_FOG
        float haze = smoothstep(fogNear, fogFar, vFogDepth);
        float mistBand = sin(haze*3.14159);
        gl_FragColor.rgb += vec3(.115,.09,.15) * mistBand;
        gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, .18*mistBand*(1.-smoothstep(0.,2.4,site.y)));
        if (site.y>90.) {
          float crest = smoothstep(99.,113.,site.y);
          float light = max(0.,dot(normalize(cross(dFdx(site),dFdy(site))),vec3(.52,.78,.26)));
          vec3 mist = gl_FragColor.rgb;
          gl_FragColor.rgb = mix(mist, mist*.54 + vec3(.16,.18,.29) + light*vec3(.21,.13,.14), crest);
        } else if(wave.y>0.) {
          float dist = length(site.xz-focus.xz);
          float edge = abs(dist-wave.x);
          gl_FragColor.rgb += wave.y * vec3(1.,.54,.22) * (.65*exp(-12.*edge) + .35*exp(-1.2*edge) + .36*exp(-.66*dist));
        }
      #endif
    `);
  }
  matte.onBeforeCompile = landscape;
  const foliage = keep(matte.clone());
  foliage.defines = { FOLIAGE: 1 };
  foliage.onBeforeCompile = landscape;

  function pack(items: Item[]): Part {
    const matrices = new Float32Array(items.length * 16), colors = new Float32Array(items.length * 3);
    items.forEach((item, i) => {
      dummy.position.set(item.x, item.y, item.z);
      dummy.rotation.set(0, item.turn ?? 0, 0);
      dummy.scale.set(item.sx, item.sy, item.sz);
      dummy.updateMatrix();
      dummy.matrix.toArray(matrices, i * 16);
      color.set(item.color).toArray(colors, i * 3);
    });
    return { matrices, colors };
  }

  function batch(geometry: THREE.BufferGeometry, material: THREE.Material, capacity: number): Batch {
    const mesh = new THREE.InstancedMesh(keep(geometry), material, capacity);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    mesh.castShadow = material !== water && geometry.index !== null;
    mesh.receiveShadow = material !== water;
    mesh.count = 0;
    // The instances follow the character. Bounds computed once would cull them.
    mesh.frustumCulled = false;
    group.add(mesh);
    return { mesh, parts: new Map() };
  }

  // Parts are written back to back, so a batch draws only the instances it holds.
  function fill({ mesh, parts }: Batch) {
    let count = 0;
    for (const part of parts.values()) {
      mesh.instanceMatrix.array.set(part.matrices, count * 16);
      mesh.instanceColor.array.set(part.colors, count * 3);
      count += part.colors.length / 3;
    }
    mesh.count = count;
    mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true;
  }

  function meadow() {
    const r = PATCH / 2, blades = [-r,0,-r, -r,0,r, r,0,-r, r,0,-r, -r,0,r, r,0,r];
    for (let tuft = 0; tuft < 28; tuft++) {
      const x = ((tuft + 1) * .75488 % 1 - .5) * PATCH, z = ((tuft + 1) * .56984 % 1 - .5) * PATCH;
      for (let i = -1; i <= 1; i++) {
        const h = .07 + .082 * ((tuft * 7 + i + 1) % 9) / 8;
        blades.push(x + .026, 0, z, x - .025, 0, z, x + i * h * .8, h, z - h * .34);
      }
    }
    const patch = new THREE.BufferGeometry();
    patch.setAttribute('position', new THREE.Float32BufferAttribute(blades, 3));
    patch.computeVertexNormals();
    return patch;
  }
  function canopy(pine: boolean) {
    const n = pine ? 8 : 7;
    const positions = [0, pine ? .16 : -.8, 0, 0, 1, 0], faces: number[] = [];
    for (let i = 0; i < n; i++) {
      const a = i * 2 * Math.PI / n;
      const outer = 1 + .14 * Math.sin(4 * a), inner = pine ? .45 : .86 + .12 * Math.cos(3 * a);
      positions.push(outer * Math.sin(a), (pine ? .04 : -.32) + .13 * Math.sin(3 * a), outer * Math.cos(a),
        inner * Math.sin(a + .39), (pine ? .32 : .41) + .08 * Math.cos(3 * a), inner * Math.cos(a + .39));
      const b = 2 + 2 * i, c = 2 + 2 * ((i + 1) % n);
      faces.push(0,c,b, b,c,b+1, b+1,c,c+1, b+1,c+1,1);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setIndex(faces);
    geo.computeVertexNormals();
    return geo;
  }
  const batches: Record<Shape, Batch> = {
    ground: batch(meadow(), matte, WINDOW * PER_CHUNK.ground),
    trunk: batch(new THREE.CylinderGeometry(0.06, 0.09, 1, 5, 1, true).translate(0, 0.5, 0), matte, WINDOW * PER_CHUNK.trunk),
    cone: batch(canopy(true), foliage, WINDOW * PER_CHUNK.cone),
    blob: batch(canopy(false), foliage, WINDOW * PER_CHUNK.blob),
    rock: batch(new THREE.DodecahedronGeometry(1, 0), matte, WINDOW * PER_CHUNK.rock),
    water: batch(new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2), water, WINDOW * PER_CHUNK.water),
  };
  const shapes = Object.keys(batches) as Shape[];
  const attached = new Set<string>();
  const frustum = new THREE.Frustum(), projection = new THREE.Matrix4(), bound = new THREE.Sphere();
  const lastView = new THREE.Vector3(Infinity, Infinity, Infinity), lastTurn = new THREE.Quaternion();
  let lastFov = 0, lastAspect = 0;
  function cull(camera: THREE.PerspectiveCamera, lean: boolean) {
    if (camera.position.distanceToSquared(lastView) < .04 && camera.quaternion.angleTo(lastTurn) < .025 &&
        camera.fov === lastFov && camera.aspect === lastAspect && lean === lightWater.value) return false;
    lightWater.value = lean;
    batches.ground.mesh.geometry.setDrawRange(0, lean ? 78 : Infinity);
    lastView.copy(camera.position);
    lastTurn.copy(camera.quaternion);
    lastFov = camera.fov;
    lastAspect = camera.aspect;
    frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const shape of shapes) {
      const { mesh, parts } = batches[shape];
      let count = 0;
      for (const { matrices, colors } of parts.values()) {
        for (let m = 0, c = 0; m < matrices.length; m += 16, c += 3) {
          bound.center.set(matrices[m+12], matrices[m+13], -matrices[m+14]);
          bound.radius = shape === 'ground' ? 3.6 : shape === 'water' ? 5 : Math.max(.1, matrices[m+5]) * 1.6 + .8;
          const distance2 = camera.position.distanceToSquared(bound.center);
          if (!frustum.intersectsSphere(bound) || distance2 > (fog.far + bound.radius + 3) ** 2) continue;
          if ((shape === 'cone' || shape === 'blob') && distance2 > (lean ? 7 : 12) ** 2
              && matrices[m] ** 2 + matrices[m+2] ** 2 < .01) continue;
          for (let j = 0; j < 16; j++) mesh.instanceMatrix.array[count*16+j] = matrices[m+j];
          for (let j = 0; j < 3; j++) mesh.instanceColor!.array[count*3+j] = colors[c+j];
          count++;
        }
      }
      mesh.count = count;
      mesh.instanceMatrix.needsUpdate = mesh.instanceColor!.needsUpdate = true;
    }
    return true;
  }

  const walls = LANDMARKS.slice(1).map(({ footprint: f, id }) => new THREE.Box3(
    new THREE.Vector3(f.x0 - .12, 0, -f.z1 - .12),
    new THREE.Vector3(f.x1 + .12, id === 'lighthouse' ? 6 : 3.8, -f.z0 + .12)));
  const ray = new THREE.Ray(), point = new THREE.Vector3();
  let extension = 1;
  function track(camera: THREE.PerspectiveCamera, interest: THREE.Vector3, dt: number) {
    ray.origin.copy(focus.value);
    ray.origin.y = interest.y;
    const length = ray.direction.subVectors(camera.position, ray.origin).length();
    ray.direction.normalize();
    let limit = 1;
    for (const wall of walls) {
      if (ray.intersectBox(wall, point)) limit = Math.min(limit, Math.max(.06, (point.distanceTo(ray.origin) - .16) / length));
    }
    extension = Math.min(limit, 1 - (1 - extension) * Math.exp(-dt * 6));
    if (extension < .999) {
      camera.position.lerpVectors(ray.origin, camera.position, extension);
      camera.position.y += 2.4 * (1 - extension) ** 2;
      interest.lerp(ray.origin, 1 - extension);
    }
  }

  function attach(chunk: ChunkDescriptor) {
    const key = chunkKey(chunk.cx, chunk.cz), items = describe(seed, chunk);
    for (const shape of shapes) {
      batches[shape].parts.set(key, pack(items[shape].slice(0, PER_CHUNK[shape])));
      fill(batches[shape]);
    }
    attached.add(key);
    lastFov = 0;
  }

  function release(key: string) {
    for (const shape of shapes) if (batches[shape].parts.delete(key)) fill(batches[shape]);
    attached.delete(key);
    lastFov = 0;
  }

  // The authored places: the trail, a sign, three buildings and a bench at each. They are few and they never move, so they are built once.
  // The play camera sees the low-z side of everything here (mainland.ts mirrors z into the scene), so fronts, doors and notices are on low z and bench backs on high z.
  const boxes: Item[] = [], roofs: Item[] = [], panes: Item[] = [], pools: Item[] = [];
  const unit = keep(new THREE.BoxGeometry(1, 1, 1));
  const box = (x: number, y: number, z: number, sx: number, sy: number, sz: number, color: string) => { boxes.push({ x, y, z, sx, sy, sz, color }); };
  const roof = (x: number, y: number, z: number, w: number, h: number, d: number, color: string) => { roofs.push({ x, y, z, sx: w / Math.SQRT2, sy: h, sz: d / Math.SQRT2, color }); };
  /** A lit pane, and the light it throws: a disc of radius reach, on the ground in front of it unless lift says otherwise. */
  const pane = (x: number, y: number, z: number, sx: number, sy: number, sz: number, reach: number, lift = 0.012) => {
    panes.push({ x, y, z, sx, sy, sz, color: '#ffffff' });
    pools.push({ x, y: lift, z: lift > 1 ? z : z - reach * 0.55, sx: reach, sy: 1, sz: reach, color: '#ffffff' });
  };
  // The print in its frame by the gallery, once hang() has its picture. Both sides are drawn, so the mirror of mainland.ts shows it the right way round.
  const picture = keep(new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  const print = new THREE.Mesh(keep(new THREE.PlaneGeometry(0.76, 1.1)), picture);
  print.visible = false;
  // The lit beacon of the lighthouse: a halo around the lamp and a beam through it. Hidden until the lamp is switched on.
  const beacon = new THREE.Group(), shine = keep(new THREE.MeshBasicMaterial({ color: PALETTE.dark.bulb, blending: THREE.AdditiveBlending, transparent: true, opacity: 0.4, depthWrite: false, fog: false, toneMapped: false }));
  beacon.add(new THREE.Mesh(keep(new THREE.IcosahedronGeometry(1.2, 1)), shine), new THREE.Mesh(unit, shine));
  beacon.children[1].scale.set(11, 0.3, 0.3);
  beacon.visible = false;
  group.add(print, beacon);
  /** Pick bounds of an interaction: never drawn, but a click and a walk can aim at them. */
  const marks: Record<string, THREE.Object3D> = {};
  function mark(id: string, x: number, y: number, z: number, sx: number, sy: number, sz: number) {
    const mesh = new THREE.Mesh(unit, matte);
    mesh.name = 'rpg_' + id;
    mesh.position.set(x, y, z);
    mesh.scale.set(sx, sy, sz);
    mesh.visible = false;
    group.add(mesh);
    marks[id] = mesh;
  }
  /** Where the character stands at a mark of the errands. Each is on the trail or within 0.97 of an entrance, where no seed puts a trunk, a rock or water. */
  const stands: Record<string, Point> = {};
  /** Pick bounds and a spot for a prop of the errands at x, against a front wall at z. */
  function prop(id: string, x: number, z: number) {
    mark(id, x, 0.7, z - 0.2, 0.9, 1.4, 0.5);
    stands[id] = { x: x + 0.25, z: z - 0.65 };
  }
  // A bench is drawn behind its rest spot. Its collider is benchSolid in world.ts: move the two together.
  function bench(id: string, spot: Point) {
    const z = spot.z + 0.45;
    box(spot.x, 0.4, z, 1, 0.05, 0.4, WOOD);
    box(spot.x, 0.62, z + 0.17, 1, 0.4, 0.05, WOOD);
    for (const side of [-0.4, 0.4]) box(spot.x + side, 0.19, z, 0.07, 0.38, 0.34, WOOD);
    mark(id + ':bench', spot.x, 0.4, z, 1, 0.8, 0.4);
  }
  function front(id: string, door: number, notice: number, z: number, color: string) {
    box(door, 0.85, z - 0.02, 1, 1.7, 0.08, DARK);
    box(notice, 1.25, z - 0.03, 1.1, 0.85, 0.08, PLANK);
    box(notice, 1.25, z - 0.06, 0.9, 0.65, 0.06, color);
    mark(id, notice, 0.9, z - 0.2, 1.4, 1.8, 0.5);
  }
  // Paving lies under the blob shadow of the character (0.006 over the ground in room.ts), or it would cover it.
  for (const line of TRAIL) box((line.x0 + line.x1) / 2, 0.002, (line.z0 + line.z1) / 2, line.x1 - line.x0 + TRAIL_WIDTH, 0.004, line.z1 - line.z0 + TRAIL_WIDTH, PATH);
  for (const { id, footprint: f, bench: seat, entrance, interact } of LANDMARKS) {
    const x = (f.x0 + f.x1) / 2, z = (f.z0 + f.z1) / 2, w = f.x1 - f.x0, d = f.z1 - f.z0;
    bench(id, seat);
    if (id !== 'arrival') {
      // A mascot waits beside the trail, a step before the door. rpg/errands.ts draws her there.
      mark('npc:' + id, entrance.x - 0.75, 0.6, entrance.z - 1.05, 0.5, 1.2, 0.5);
      stands['npc:' + id] = { x: entrance.x - 0.25, z: entrance.z - 1.05 };
    }
    if (id === 'arrival') {
      // The return sign: the twin of the one in the garden, on a slab that ends where the trail begins.
      box(x, 0.002, z, 2.2, 0.004, 1.2, STONE);
      box(x, 0.55, z, 0.085, 1.1, 0.085, '#7a5236');
      box(x + 0.08, 0.92, z, 0.5, 0.2, 0.05, PLANK);
      box(x + 0.04, 0.66, z, 0.36, 0.14, 0.05, '#b08d5c');
      mark(id, x, 0.6, z + 0.25, w, 1.2, d + 0.5);
    } else if (id === 'gallery') {
      box(x, 1.2, z, w, 2.4, d, '#e9e4d8');
      box(x, 2.49, z, w + 0.5, 0.18, d + 0.5, '#5b5f73');
      // The frame of the print. hang() puts the picture in it.
      box(entrance.x - 1.1, 1.4, f.z0 - 0.03, 0.9, 1.25, 0.08, PLANK);
      box(entrance.x - 1.1, 1.4, f.z0 - 0.06, 0.76, 1.1, 0.06, '#7d97ec');
      print.position.set(entrance.x - 1.1, 1.4, f.z0 - 0.1);
      prop('gallery:break', entrance.x - 1.1, f.z0);
      front(id, x, interact.x + 0.3, f.z0, '#f2c6d8');
      pane(x, 2.02, f.z0 - 0.03, 0.9, 0.36, 0.06, 1.7);
      pane(x + 2.55, 1.45, f.z0 - 0.03, 0.5, 0.8, 0.06, 1.1);
    } else if (id === 'workshop') {
      box(x, 1.1, z, w, 2.2, d, '#a9744a');
      roof(x, 2.2, z, w + 0.6, 1.5, d + 0.6, '#8c3f33');
      box(x + 1.6, 3, z + 1, 0.5, 1.2, 0.5, '#7b4a3f');
      front(id, x, interact.x + 0.3, f.z0, '#e6d7b0');
      pane(x - 1.8, 1.3, f.z0 - 0.03, 1.1, 0.8, 0.06, 1.6);
      // The test console: a lit screen on a post.
      box(entrance.x - 1, 0.45, f.z0 - 0.2, 0.08, 0.9, 0.08, DARK);
      box(entrance.x - 1, 1, f.z0 - 0.2, 0.5, 0.36, 0.3, DARK);
      pane(entrance.x - 1, 1, f.z0 - 0.36, 0.4, 0.26, 0.02, 0.6);
      prop('workshop:test-console', entrance.x - 1, f.z0);
    } else {
      box(x, 0.3, z, w, 0.6, d, STONE);
      box(x, 1.7, z, 2, 2.2, 2, '#f1efe8');
      box(x, 3.05, z, 1.8, 0.5, 1.8, '#b8483f');
      box(x, 4, z, 1.6, 1.4, 1.6, '#f1efe8');
      box(x, 4.76, z, 2.1, 0.12, 2.1, DARK);
      roof(x, 5.58, z, 1.4, 0.8, 1.4, '#b8483f');
      box(x, 1.2, z - 1.02, 0.7, 1.2, 0.08, DARK);
      box(interact.x + 0.2, 0.45, f.z0 - 0.15, 0.08, 0.9, 0.08, DARK);
      box(interact.x + 0.2, 1, f.z0 - 0.15, 0.42, 0.3, 0.3, '#4f6fd0');
      mark(id, interact.x + 0.2, 0.7, f.z0 - 0.2, 0.9, 1.4, 0.5);
      pane(x, 4, z - 0.82, 0.4, 0.6, 0.06, 1.5);
      // The lamp, and its halo level with it: the play camera looks down on both.
      pane(x, 5.2, z, 1, 0.76, 1, 2.6, 5.2);
      beacon.position.set(x, 5.2, z);
      // The switch of the beacon, on a post before the steps.
      box(entrance.x - 0.6, 0.4, f.z0 - 0.15, 0.08, 0.8, 0.08, DARK);
      box(entrance.x - 0.6, 0.86, f.z0 - 0.15, 0.24, 0.24, 0.16, '#e8c15a');
      prop('lighthouse:beacon', entrance.x - 0.6, f.z0);
    }
  }
  const fixed = (geometry: THREE.BufferGeometry, items: Item[], material: THREE.Material = matte) => {
    const part = pack(items), mesh = new THREE.InstancedMesh(keep(geometry), material, items.length);
    mesh.instanceMatrix.array.set(part.matrices);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(part.colors, 3);
    mesh.frustumCulled = false;
    group.add(mesh);
    return mesh;
  };
  for (let i = 0; i < 8; i++) {
    const x = 8 + (i % 2 ? 1 : -1) * .71, z = 10.8 + i * 1.77;
    box(x, .33, z, .055, .66, .055, DARK);
    box(x, .68, z, .27, .04, .27, WOOD);
    pane(x, .83, z, .174, .27, .174, 1.2);
    roof(x, .97, z, .32, .13, .32, '#963d37');
    for (const side of [-1,1]) box(x + side * .097, .82, z - .091, .02, .3, .02, WOOD);
  }
  const cap = new THREE.ConeGeometry(1, 1, 4).rotateY(Math.PI / 4).translate(0, .5, 0);
  for (const { id, footprint: f } of LANDMARKS) {
    if (id !== 'gallery' && id !== 'workshop') continue;
    const x = (f.x0+f.x1)/2, h = id === 'gallery' ? 2.57 : 2.22;
    for (const side of [-1,1]) {
      for (let i=0; i<7; i++) {
        const post = x+side*(1.52+i*.224);
        box(post,h*.48,f.z0-.14,.052,h*.96,.084,WOOD);
        box(post,h-.14,f.z0-.28,.072,.12,.62,PLANK);
      }
      box(x+side*2.89,h/2,f.z0-.13,.18,h,.21,WOOD);
      box(x+side*2.89,.17,f.z0-.13,.24,.34,.26,STONE);
    }
    for (let i=0; i<4; i++) box(x,h+i*.078,f.z0-.3+i*.09,6.84-i*.21,.085,.57,i===0?WOOD:'#35405c');
    if(id==='gallery') roof(x,h+.1,(f.z0+f.z1)/2,6.74,1.17,5.74,'#343559');
  }
  for (const z of GATES) {
    for (const side of [-1,1]) {
      const x = 8 + side*GATE_HALF;
      box(x,1.48,z,.154,2.96,.154,'#b93232');
      box(x,.23,z,.21,.46,.21,DARK);
      for(const y of [.49,2.24,2.54,2.86]) box(x,y,z,.19,.053,.19,'#ebb366');
      for(const i of [0,1,2]) box(x+side*(.22+i*.19),3.09+.03*i*i,z,.2,.102,.37,DARK);
    }
    box(8,2.43,z,3.52,.132,.18,'#cc4037');
    box(8,2.92,z,3.74,.19,.29,'#cc4037');
    box(8,3.064,z,3.13,.108,.37,DARK);
    box(8,2.69,z,.31,.49,.21,WOOD);
    box(8,2.69,z-.115,.22,.37,.02,'#ffc86a');
  }
  const ridges = new THREE.PlaneGeometry(1,1,128,4);
  const points = ridges.attributes.position;
  for (let i = 0; i < points.count; i++) {
    const a = -Math.PI*2*(i%129)/128, row = Math.floor(i/129);
    const r = 52 - 7*row + 2*Math.cos(a*13+row);
    const peak = 6.4 + 1.9*Math.cos(7*a) + 1.55*Math.sin(4*a) + .8*Math.cos(23*a) + .52*Math.sin(a*47);
    points.setXYZ(i,r*Math.sin(a),100 + peak*(1-row*.27),r*Math.cos(a));
  }
  ridges.computeVertexNormals();
  ridges.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(points.count*3).fill(1),3));
  const architecture = mergeGeometries([ridges, ...[...boxes, ...roofs].map((item, i) => {
    const geo = (i < boxes.length ? unit : cap).clone().scale(item.sx, item.sy, item.sz).translate(item.x, item.y, item.z);
    const tint = new Float32Array(geo.attributes.position.count * 3);
    color.set(item.color);
    for (let j = 0; j < tint.length; j += 3) color.toArray(tint, j);
    return geo.setAttribute('color', new THREE.BufferAttribute(tint, 3));
  })]);
  const masonry = keep(matte.clone());
  masonry.vertexColors = true;
  masonry.onBeforeCompile = landscape;
  const buildings = new THREE.Mesh(keep(architecture), masonry);
  buildings.castShadow = buildings.receiveShadow = true;
  buildings.frustumCulled = false;
  group.add(buildings);
  fixed(unit, panes, lamp);
  // The middle of the disc is the first vertex: it holds the warmth of a lantern, and the rim holds none.
  const disc = new THREE.CircleGeometry(1, 24).rotateX(-Math.PI / 2), warmth = new Float32Array(disc.getAttribute('position').count * 3);
  color.set(PALETTE.dark.bulb).multiplyScalar(0.42).toArray(warmth);
  disc.setAttribute('color', new THREE.BufferAttribute(warmth, 3));
  const glows = fixed(disc, pools, glow);
  glows.name = 'rpg_glow';

  return {
    group, track, cull, wave: wave.value, breeze,
    fog,
    marks,
    stands,
    beacon,
    /** Puts the picture in the frame by the gallery. The view owns the texture from here on. */
    hang(texture: THREE.Texture) {
      picture.map = keep(texture);
      picture.needsUpdate = true;
      print.visible = true;
    },
    attached: attached as ReadonlySet<string>,

    /** Follows the resident window around the character at (x, z): a chunk that left it is released at once, a new one is attached nearest first, at most limit per call. Returns how many still wait. */
    sync(chunks: ReadonlyMap<string, ChunkDescriptor>, x: number, z: number, limit = 1) {
      focus.value.set(x, 1, -z);
      for (const key of attached) if (!chunks.has(key)) release(key);
      if (attached.size === chunks.size) return 0;
      const off = (chunk: ChunkDescriptor) => Math.hypot((chunk.cx + 0.5) * CHUNK - x, (chunk.cz + 0.5) * CHUNK - z);
      const waiting = [...chunks.values()].filter((chunk) => !attached.has(chunkKey(chunk.cx, chunk.cz))).sort((a, b) => off(a) - off(b));
      waiting.slice(0, limit).forEach(attach);
      return Math.max(0, waiting.length - limit);
    },

    theme(light: boolean) {
      const palette = PALETTE[light ? 'light' : 'dark'];
      matte.color.set(palette.tint);
      if (!light) matte.color.lerp(color.set(palette.sky[1]), NIGHT.dim);
      masonry.color.copy(matte.color);
      foliage.color.copy(matte.color);
      zenith.value.set(palette.sky[0]);
      water.color.set(palette.water);
      lamp.color.set(palette.bulb);
      fog.color.set(palette.sky[1]);
      fog.near = light ? DAY_FOG : NIGHT.fog;
      glows.visible = !light;
      // Lit by nothing, the print would glow in the dark.
      picture.color.setScalar(light ? 1 : 0.5);
    },

    stats() {
      const meshes = group.children.filter((node): node is THREE.Mesh => node instanceof THREE.Mesh && node.visible);
      const count = (mesh: THREE.Mesh) => mesh instanceof THREE.InstancedMesh ? mesh.count : 1;
      const faces = ({ geometry }: THREE.Mesh) => (geometry.index ?? geometry.getAttribute('position')).count / 3;
      return {
        draws: meshes.filter((mesh) => count(mesh) > 0).length,
        instances: meshes.reduce((sum, mesh) => sum + count(mesh), 0),
        triangles: meshes.reduce((sum, mesh) => sum + count(mesh) * faces(mesh), 0),
      };
    },

    /** Takes the view out of its scene and frees what the renderer holds of it: buffers, programs and the print. Nothing here is lost: drawn again, three uploads it again. */
    dispose() {
      extension = 1;
      lastFov = 0;
      group.removeFromParent();
      for (const node of group.children) if (node instanceof THREE.InstancedMesh) node.dispose();
      owned.forEach((thing) => thing.dispose());
    },
  };
}
