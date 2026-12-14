import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { rectDistance, type Rect } from './collide';
import { createPiano, type Piano } from './room-piano';
import { createMovie } from './room-movie';
import { createTvApp } from './room-tv';
import { keyLegend, noteName } from './piano/input';
import { EARLY, FRAME, bufferRatio, mainlandQuality, mainlandRatio, mainlandShadowGap, studioProbeQuality, studioShadowSize, frameDue, frameGap, lazyFeature, type FeatureTarget, type PlayFeature, type RoomContext, type RoomFeature, type VinylState } from './room-feature';
import type { LedMode } from './room-lights';
import { FEATURES } from './room-features';
import { clearPulse, setPulseKey } from './room-pulse-input';
import { toonify } from './toon';
import { combatTurn, createRig, type Gesture } from './room-character';
import { rigSkinned, type SkinnedRig } from './room-skin';
import { nextPaint, presented } from './studio-readiness';
import { createEntrance, frameInterior } from './room-entrance';
import { fitStudio, FLOOR, ROOM, WALLS } from './room-layout';
import { createNavigation, RADIUS, REACH } from './room-navigation';
import { createStudioFinishes } from './room-acoustic-shell';
import { buildHouse } from './room-house';
import { DESTINATIONS, UPSTAIRS, STAIR, wingAt } from './house-layout';
import { furnishLoft } from './room-loft';
import { createVinylTour } from './room-vinyl-tour';
import './room-vinyl-tour.css';

type Opts = {
  /** active: the zone to highlight. cam: the zone that the embedded camera frames, -1 for the whole room. */
  get: () => { active: number; cam?: number };
  onHover: (zone: number) => void;
  art?: string;
  gear?: string[];
  details?: Record<string, string>;
  works?: string[];
  links?: [string, string][];
  onVinyl?: (state: VinylState | null) => void;
  onProgress?: (percent: number, stage: string) => void;
  /** Called once: the complete room and entry controls are ready, or setup failed. */
  onReady?: () => void;
};

type Kind = 'deck' | 'lamp' | 'gear' | 'solid' | 'piano' | 'computer' | 'seat' | 'tv' | 'laptop' | 'light' | 'speaker' | 'rack' | 'plant';
type Activity = 'piano' | 'computer' | 'tv';
type Seat = { x: number; z: number; y: number; heading: number; activities: Activity[] };

type Target = {
  object: THREE.Object3D;
  meshes: THREE.Mesh[];
  box: THREE.Box3;
  label: string;
  detail: string;
  kind: Kind;
  rect: Rect;
  zone: number;
  deck: boolean;
  loose: boolean;
  /** Added after the load: a hit in play mode only. */
  play?: boolean;
  /** From FeatureTarget. A mainland target answers only while the character is there, and an island target only on the island. */
  mainland?: boolean; at?: { x: number; z: number }; card?: () => Node | null;
  glow: number;
  off: boolean;
  dirty: boolean;
  seat?: Seat;
  use?: () => string | void;
  hover?: () => string;
  actionText?: () => string;
  gesture?: () => Gesture | null;
  materials: { material: THREE.MeshStandardMaterial; color: THREE.Color }[];
};

const range = (prefix: string, from: number, to: number, pad = 3) => Array.from({ length: to - from + 1 }, (_, i) => prefix + String(from + i).padStart(pad, '0'));
const ITEMS: [string, string, number, string, Kind, string[]?][] = [
  ['lg_24gs60f_b', 'LG 24GS60F-B', 0, '', 'computer'],
  ['obsbot_meet_2', 'OBSBOT Meet 2', 0, '', 'gear'],
  ['xppen_deco_01_v3', 'XPPen Deco 01 V3', 0, '', 'gear'],
  ['hyperwork_t6_pro_2025', 'HyperWork T6 Pro 2025', 0, 'Monitor arm', 'gear'],
  ['atk_ace68_air', 'ATK ACE68 Air', 1, '', 'gear'],
  ['atk_x1_ultimate', 'ATK Blazing Sky X1 Ultimate', 1, '', 'gear'],
  ['nj81', 'NJ81', 1, '', 'gear'],
  ['pegboard', 'Pegboard', 1, 'Wall pegboard with TANCHJIM RITA headphones', 'gear'],
  ['decor_monstera', 'Monstera', -1, 'By the harbor window', 'gear'],
  ['decor_snake_plant', 'Snake plant', -1, 'By the right wall', 'gear'],
  ['decor_floor_lamp', 'Floor lamp', -1, 'Warm light between the sofas', 'gear'],
  ['decor_clock', 'Wall clock', -1, 'Shows your local time', 'gear'],
  ['secondary_laptop', 'MSI Modern 14', 1, 'Secondary laptop', 'laptop'],
  ['asus_nuc_15_pro_plus', 'ASUS NUC 15 Pro+', 1, 'Mini PC under the monitor', 'gear'],
  ['keylab_essential_88_mk3', 'Arturia KeyLab Essential 88 mk3', 2, '', 'piano'],
  ['arturia_minifuse_2', 'Arturia MiniFuse 2', 2, '', 'gear'],
  ['epz_tp35_pro', 'EPZ TP35 PRO', 2, '', 'gear'],
  ['ath_m50x', 'Audio-Technica ATH-M50x', 2, '', 'gear'],
  ['razer_seiren_v3_chroma', 'Razer Seiren V3 Chroma', 2, '', 'gear'],
  ['turntable', 'Audio-Technica AT-LPA2', 2, 'Record player', 'deck'],
  ['studio_desk', 'Studio desk', -1, 'Desk with a slide-out MIDI tray', 'gear'],
  ['record_cabinet', 'Record cabinet', -1, 'Holds the record player and the record collection', 'gear'],
  ['studio_chair', 'Studio chair', -1, 'Sit here to play the KeyLab or use the computer', 'seat'],
  ['secondary_workstation', 'Laptop station', -1, 'Laptop desk with the MSI Modern 14 and the lamp', 'laptop'],
  ['room_sofa', 'Sofa', -1, 'Looks across the listening room', 'seat', ['Cube005', 'Cube006', 'Cube007']],
  ['room_side_sofa', 'Side sofa', -1, 'Along the left wall', 'seat', ['Cube075', 'Cube076', 'Cube077']],
  ['Plane002', 'TV', -1, 'Wall-mounted TV', 'tv'],
  ['room_tv_console', 'TV console', -1, 'Two game consoles and a controller', 'gear', ['Plane007', 'Plane008', 'Plane009', 'Cube008', 'Cube009', 'Cylinder004', 'Cylinder048', 'Cube129', 'Cylinder005', 'Cylinder014', 'Cylinder021', 'Cylinder017', 'Cylinder018', 'Cylinder026', 'Cylinder028', 'Cylinder037', 'Cylinder038', 'Sphere002', 'Sphere003', ...range('Cube', 37, 47)]],
  ['room_coffee_table', 'Coffee table', -1, 'A controller, a book, a mug and the TV remote', 'tv', ['Cylinder002', 'Cube026', 'Cube036', 'Cube078', 'Cylinder045', 'Sphere', 'Sphere001', ...range('Cube', 10, 20), ...range('Cylinder', 6, 11)]],
  ['room_books', 'Books', -1, 'A row of books on the lower shelf', 'gear', ['Cube062', 'Cube143', ...range('Cube', 64, 72)]],
  ['room_shelves', 'Wall shelves', -1, 'Books and keepsakes', 'gear', ['Cube059', 'Cube060', 'Cube073', 'Cube074', 'Cube146', 'Cylinder019', 'Cylinder055', ...range('Cube', 132, 136)]],
  ['Text', 'Neon sign', -1, 'On the top shelf', 'light'],
  ['room_pendants', 'Pendant lights', -1, 'Three paper lanterns above the coffee table', 'light', ['Cylinder051', 'Cylinder052', 'Cylinder053', ...range('Sphere', 6, 11)]],
  ['room_record_sleeves', 'Record sleeves', -1, 'Thirteen records in the cabinet', 'gear', range('record_sleeve_', 1, 13, 2)],
];
const SEATS: Record<string, [string, string, Activity[]]> = {
  studio_chair: ['chair_seat', 'chair_back', ['piano', 'computer']],
  room_sofa: ['Cube006', 'Cube007', ['tv']],
  room_side_sofa: ['Cube076', 'Cube077', ['tv']],
};
const ACTIVITY_LABEL: Record<Activity, string> = { piano: 'Play the piano', computer: 'Use the computer', tv: 'Watch TV' };
const OCCLUDERS = ['studio_chair', 'studio_desk', 'secondary_workstation', 'record_cabinet'];
const ANIMATED = ['midi_tray', 'msi_display_lid', 'vinyl_record', 'platter', 'tonearm', 'c7_woofer_left', 'c7_woofer_right'];
const OFFSET = new THREE.Vector3(-1.8, 6.1, 9);
const UP = new THREE.Vector3(0, 1, 0);
const YAW = 0.45;
const SPEED = 1.5;
const KEY = new THREE.Vector3(-2.8, 4.9, 5.4);
const ROAM_GESTURES: Gesture[] = ['wave', 'stretch', 'inspect', 'cheer'];
const SHADOW_MS = 500;
const SWAY = [0.06, 0.05];
// Rim light on the character, in linear RGB. It stands in for the cool glow of the screens.
const RIM = new THREE.Color(0.12, 0.14, 0.26);
// Added to the colour of the character in light and in shadow, so its shadows turn cool, not grey.
const SHADE = new THREE.Color(0.2, 0.2, 0.33);
// The same for materials named skin*: the shadow of skin is warm, as in cel animation.
const SKIN_SHADE = new THREE.Color(0.3, 0.2, 0.2);
// The pegboard hangs on the back wall above the laptop station. Room metres: centre x, bottom y, front z.
const PEGBOARD = new THREE.Vector3(1.09, 1.02, -1.866);
const MOVES: Record<string, string> = { KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right' };

export function mountRoom(host: HTMLElement, opts: Opts) {
  const restart = () => {
    room.dispose();
    room = mountRoomScene(host, opts, restart, true);
  };
  let room = mountRoomScene(host, opts, restart, false);
  return { deck: () => room.deck?.(), replay: () => room.replay?.(), dispose: () => room.dispose() };
}

function slotTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#262626';
  g.fillRect(0, 0, 256, 256);
  g.translate(128, 128);
  g.rotate(-0.36);
  const band = g.createLinearGradient(0, -62, 0, 62);
  for (const [stop, color] of [[0, '#262626'], [0.14, '#777'], [0.26, '#fff'], [0.75, '#fff'], [0.89, '#777'], [1, '#262626']] as const) band.addColorStop(stop, color);
  g.fillStyle = band;
  g.fillRect(-196, -62, 392, 124);
  return new THREE.CanvasTexture(canvas);
}

function mountRoomScene(host: HTMLElement, opts: Opts, restart: () => void, lowQuality: boolean) {
  const handheld = matchMedia('(pointer:coarse),(max-width:700px)');
  const canvas = document.createElement('canvas');
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: !lowQuality, powerPreference: 'high-performance' });
  } catch {
    host.dataset.roomState = 'error';
    host.classList.add('room-off');
    opts.onReady?.();
    return { dispose() {} };
  }
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  // Real shadows from the key light. A device that the frame-rate probe marks slow drops them.
  // ponytail: the shadow map redraws every SHADOW_MS, not every frame, because a redraw doubles the draw calls.
  // A small moving part (tonearm, laptop lid) can show a shadow that is SHADOW_MS old. Lower SHADOW_MS if that shows.
  const parallel = renderer.extensions.has('KHR_parallel_shader_compile');
  renderer.shadowMap.enabled = parallel && !lowQuality;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  host.appendChild(canvas);
  host.dataset.roomState = 'loading';

  const status = document.createElement('div');
  status.className = 'room-load';
  status.setAttribute('role', 'status');
  status.textContent = 'Loading your studio…';
  const tip = document.createElement('div');
  tip.className = 'room-tip';
  tip.setAttribute('aria-hidden', 'true');
  const enter = document.createElement('button');
  enter.type = 'button';
  enter.className = 'room-enter';
  enter.textContent = 'Walk around';
  enter.hidden = true;
  const tour = document.createElement('button');
  tour.type = 'button';
  tour.className = 'house-tour';
  tour.textContent = 'Full house';
  tour.hidden = true;
  const play = document.createElement('button');
  play.type = 'button';
  play.className = 'house-tour mainland-play';
  play.textContent = 'Play Zhuge World';
  play.setAttribute('aria-haspopup', 'dialog');
  play.hidden = true;
  const stage = document.createElement('div');
  stage.className = 'room-stage';
  stage.tabIndex = -1;
  stage.setAttribute('role', 'dialog');
  stage.setAttribute('aria-modal', 'true');
  stage.setAttribute('aria-label', 'Zhuge World');
  stage.innerHTML = `
    <div class="world-scene-brand" aria-hidden="true"><span>◈</span> ZHUGE WORLD <i></i></div>
    <div class="room-hud" role="group" aria-label="Game controls">
      <div class="room-nav">
        <label class="room-goto"><span class="sr-only">Destination</span><select><option value="" disabled selected>Go to…</option></select></label>
        <div class="room-route"><p role="status"></p><button type="button" data-stop-route hidden>Stop<span class="sr-only"> walking</span></button></div>
        <details class="room-help">
          <summary>
            <span>Controls</span>
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 4 2c-1 .7-1.5 1.2-1.5 2.5M12 17h.01"/>
            </svg>
          </summary>
          <div class="room-help-panel">
            <dl class="room-help-keys">
              <div><dt>Walk</dt><dd><kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd></dd></div>
              <div><dt>Run</dt><dd><kbd>Shift</kbd> + move</dd></div>
              <div><dt>Jump</dt><dd><kbd>Space</kbd></dd></div>
              <div><dt>Wave</dt><dd><kbd>Q</kbd></dd></div>
              <div><dt>Use object</dt><dd><kbd>E</kbd></dd></div>
              <div><dt>Back</dt><dd><kbd>Esc</kbd></dd></div>
            </dl>
            <p class="room-help-touch">Drag the stick to walk. Tap an object to go to it. Pinch to zoom.</p>
          </div>
        </details>
      </div>
      <div class="room-hud-actions">
        <button type="button" data-zoom="-1" aria-label="Zoom out">−</button>
        <button type="button" data-zoom="1" aria-label="Zoom in">+</button>
        <button type="button" data-exit>Exit</button>
      </div>
    </div>
    <div class="house-rooms" role="group" aria-label="Walk to a room">
      <strong>Walk to</strong>
    </div>
    <div class="house-views" role="group" aria-label="House views" hidden>
      <button type="button" data-view="roof">Exterior</button>
      <button type="button" data-view="plan">Ground</button>
      <button type="button" data-view="upper">Upstairs</button>
      <button type="button" data-view="walk">Walk</button>
    </div>
    <button type="button" class="room-prompt" hidden></button>
    <div class="room-card" role="status" aria-live="polite"></div>
    <div class="room-screen" role="region" aria-label="Studio computer" hidden></div>
    <div class="room-tv" role="region" aria-label="Studio TV" hidden></div>
    <div class="room-seat" role="group" aria-label="Seat controls" hidden></div>
    <div class="room-stick" aria-hidden="true"><span></span></div>`;
  const prompt = stage.querySelector<HTMLButtonElement>('.room-prompt')!;
  const card = stage.querySelector<HTMLElement>('.room-card')!;
  const goto = stage.querySelector<HTMLSelectElement>('.room-goto select')!;
  const views = stage.querySelector<HTMLElement>('.house-views')!;
  const rooms = document.createElement('optgroup');
  rooms.label = 'House';
  rooms.append(new Option('Full house', 'roof'), new Option('Ground floor', 'plan'), new Option('Upstairs', 'upper'));
  const stops = { ...DESTINATIONS, ...UPSTAIRS };
  const shortcuts = stage.querySelector<HTMLElement>('.house-rooms')!;
  for (const name of Object.keys(stops)) {
    rooms.append(new Option(name, name));
    if (name === 'Dining room' || name === 'Penthouse') continue;
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = name;
    button.onclick = () => walkTo(null, stops[name], name in UPSTAIRS);
    shortcuts.append(button);
  }
  goto.append(rooms);
  const routeStatus = stage.querySelector<HTMLElement>('.room-route p')!;
  const stopRoute = stage.querySelector<HTMLButtonElement>('[data-stop-route]')!;
  const help = stage.querySelector<HTMLDetailsElement>('.room-help')!;
  const helpToggle = help.querySelector('summary')!;
  const screen = stage.querySelector<HTMLElement>('.room-screen')!;
  const tvFrame = stage.querySelector<HTMLElement>('.room-tv')!;
  let tvCorners: THREE.Vector3[] = [];
  const seatPanel = stage.querySelector<HTMLElement>('.room-seat')!;
  const stickPad = stage.querySelector<HTMLElement>('.room-stick')!;
  const knob = stickPad.firstElementChild as HTMLElement;
  const recovery = document.createElement('div');
  recovery.className = 'room-recovery';
  const recoveryMessage = document.createElement('p');
  recoveryMessage.setAttribute('role', 'status');
  const restartButton = document.createElement('button');
  restartButton.type = 'button';
  restartButton.textContent = 'Restart studio';
  restartButton.addEventListener('click', restart);
  recovery.append(recoveryMessage, restartButton);
  host.append(status, tip, enter, tour, play);
  if (lowQuality && document.activeElement === document.body) {
    status.tabIndex = -1;
    status.focus({ preventScroll: true });
  }
  host.dataset.roomMode = 'embed';
  host.dataset.roomQuality = lowQuality ? 'still' : '';

  const scene = new THREE.Scene();
  let environment: THREE.WebGLRenderTarget | undefined;
  function buildEnvironment() {
    if (!renderer.shadowMap.enabled) return;
    const pmrem = new THREE.PMREMGenerator(renderer);
    const source = new RoomEnvironment();
    try {
      environment?.dispose();
      environment = pmrem.fromScene(source, 0.04);
      scene.environment = environment.texture;
    } finally {
      source.dispose();
      pmrem.dispose();
    }
  }
  scene.environmentIntensity = 0.24;
  const camera = new THREE.OrthographicCamera(-4, 4, 4, -4, 0.01, 100);
  const interior = new THREE.PerspectiveCamera(66, 1, 0.06, 80);
  const exterior = new THREE.PerspectiveCamera(34, 1, .1, 140);
  const view = () => nav.away || overview === 'roof' ? exterior : !exploring && camZone === -1 && !focused ? interior : camera;
  const world = new THREE.Group();
  scene.add(world);
  const sky = new THREE.HemisphereLight();
  scene.add(sky);
  const [keyShadow, recordShadow] = studioShadowSize(handheld.matches, lowQuality || !parallel);
  const key = new THREE.DirectionalLight();
  key.position.copy(KEY);
  key.castShadow = renderer.shadowMap.enabled;
  key.shadow.mapSize.set(keyShadow, keyShadow);
  key.shadow.bias = -0.0005;
  key.shadow.normalBias = 0.014;
  key.shadow.intensity = 0.76;
  key.shadow.autoUpdate = false;
  scene.add(key, key.target);
  const pendants = new THREE.PointLight(0xe5e8fb, 0, 4.2, 2);
  const screenGlow = new THREE.PointLight(0x9fb2ff, 0, 2.6, 2);
  const deskGlow = new THREE.PointLight(0x9f8cff, 0, 2, 2);
  const deskKey = new THREE.SpotLight(0xeaf0ff, 0, 3.2, 0.98, 0.65, 2);
  // A warm, angled slot of light over the record rail. Its gobo needs castShadow.
  const recordKey = new THREE.SpotLight(0xffdfa7, 0, 4.5, 0.53, 0.52, 2);
  recordKey.castShadow = renderer.shadowMap.enabled;
  recordKey.shadow.mapSize.set(recordShadow, recordShadow);
  recordKey.shadow.bias = -0.00025;
  recordKey.shadow.normalBias = 0.008;
  recordKey.shadow.autoUpdate = false;
  recordKey.map = slotTexture();
  scene.add(pendants, screenGlow, deskGlow, deskKey, deskKey.target, recordKey, recordKey.target);
  const blob = document.createElement('canvas');
  blob.width = blob.height = 64;
  const blobContext = blob.getContext('2d')!;
  const blobGradient = blobContext.createRadialGradient(32, 32, 0, 32, 32, 32);
  blobGradient.addColorStop(0, 'rgba(0,0,0,1)');
  blobGradient.addColorStop(0.5, 'rgba(0,0,0,.55)');
  blobGradient.addColorStop(1, 'rgba(0,0,0,0)');
  blobContext.fillStyle = blobGradient;
  blobContext.fillRect(0, 0, 64, 64);
  const blobTexture = new THREE.CanvasTexture(blob);

  const motion = matchMedia('(prefers-reduced-motion:reduce)');
  // Its own manager, so dispose() can abort the requests of the studio and of nothing else.
  const loader = new GLTFLoader(new THREE.LoadingManager()).setMeshoptDecoder(MeshoptDecoder);
  const targets: Target[] = [];
  const bounds = new THREE.Box3();
  const center = new THREE.Vector3(), studioLight = new THREE.Vector3();
  const pointer = new THREE.Vector2();
  const ray = new THREE.Raycaster();
  const accent = new THREE.Color(0x7d97ec), tint = new THREE.Color();
  const look = new THREE.Vector3(), lookGoal = new THREE.Vector3();
  let yaw = 0, yawGoal = 0, zoom = 1, zoomGoal = 1;
  // The embedded room leans a little toward the mouse, so it reads as a real space. SWAY is the largest lean: yaw in radians, height as a factor.
  const sway = new THREE.Vector2(), swayGoal = new THREE.Vector2();
  let disposed = false, loaded = false, preparing = false, visible = false, slow = lowQuality, balanced = false, graphicsPaused = false;
  const quality = mainlandQuality();
  let rescue = lowQuality, tier = 0, walkLimit = 880;
  let frame = 0, drawn = 0, due = 0, lastTime = 0, probeStart = lowQuality ? -1 : 0, probeFrames = 0;
  const frameSize = new THREE.Vector2(), bufferSize = new THREE.Vector2();
  let exposure = 1, pendantBase = 0, deskKeyBase = 0, camZone = -1, roamTimer = 0, roamUntil = 0, shadowAt = -Infinity;
  // seen: half of the studio has been in the viewport. The entrance waits for that, so it does not play below the fold.
  let entrance: ReturnType<typeof createEntrance> | null = null, prepareEntrance: (() => ReturnType<typeof createEntrance>) | undefined, seen = false;
  let lastPlaying = false, lastActive = -1, lastNote = '';
  let hovered: Target | null = null, focused: Target | null = null, hoverAt: { x: number; y: number } | null = null;
  let press: { id: number; x: number; y: number; yaw: number } | null = null, dragging = false, suppressClick = false;
  let model: THREE.Group | undefined;
  let exploring = false, viewZoom = 1.18, hadCursor = false;
  let restoreFocus: HTMLElement | null = null, inertState: [HTMLElement, boolean][] = [];
  const held = new Set<string>();
  const stick = { id: -1, x: 0, y: 0 };
  const touches = new Map<number, { x: number; y: number }>();
  let pinchStart = 0, pinchZoom = 0;
  const nav = createNavigation();
  const here = (target: Target) => !!target.mainland === nav.away;
  // The mainland is loaded nav.reach around the character: the play camera never zooms out to ground past that.
  const zoomFloor = () => Math.max(1, Math.hypot(camera.right, camera.top * OFFSET.length() / OFFSET.y) / nav.reach);
  let stride = 0, heading = 0, bodyRest = 0, standY = FLOOR, enteredAt = [0, 0];
  const facing = new THREE.Vector2(0, 1);
  // routeTarget: where the route of nav leads. It is read only while nav.routing.
  let routeTarget: Target | null = null, near: Target | null = null, carded: Target | null = null;
  let tourRoute: { arrive(): void; cancel(): void } | undefined;
  let context: RoomContext | undefined;
  const rpg = lazyFeature<PlayFeature>();
  const baseUrl = new URL(import.meta.env.BASE_URL, location.origin);
  let pinned: Target | null = null, seat: Target | null = null, activity: Activity | null = null, chair: Target | undefined, tv: Target | undefined;
  // hip and shin: the heights of the hip joint and of the knee joint above the feet of the character.
  let sitting = 0, sitGoal = 0, hip = 0.2, shin = 0, lift = 1, liftGoal = 1, yawBefore = 0, tvOn = false, glowBase = 0;
  let laptopState: 'open' | 'closed' | 'carried' = 'open', lidT = 0, lidGoal = 0, lidY = 0;
  let lid: THREE.Object3D | undefined, handLaptop: THREE.Object3D | undefined, handLaptopContact: THREE.Vector3 | undefined;
  const lidOpen = new THREE.Quaternion(), lidShut = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);
  let piano: Piano | undefined, tvScreen: { material: THREE.MeshStandardMaterial; map: THREE.Texture | null; intensity: number } | undefined;
  const pianoPointers = new Set<number>();
  const movie = createMovie([...(opts.works ?? []), new URL('media/scene.webp', baseUrl).href], 'ZHUGEZ · ARTWORKS');
  let features: RoomFeature[] = [];
  const shared: RoomContext['shared'] = { ledMode: 'sync', vinyl: false, nowPlaying: '', lyric: '', level: 0 };
  const vinylGuide = createVinylTour(stage, {
    walk(stop, arrive, cancel) {
      const guide = shared.vinylTour;
      const target = guide && targets.find((target) => target.object === guide[stop]);
      return !!target && !!walkTo(target, undefined, false, { arrive, cancel });
    },
    stop: stopTourWalk,
    deck: () => shared.vinylTour?.state() ?? 'occupied',
    cue: () => shared.vinylTour?.cue() ?? false,
    play: () => shared.vinylTour?.play() ?? false,
    mainland: () => targets.some((target) => target.label === 'Signpost · Lantern Quarter' && here(target)),
  }, () => { help.open = false; });
  function updateVinylGuide() {
    vinylGuide.update(exploring && !!shared.vinylTour && !nav.away && !overview && !activity && !rpg.modal());
  }
  let carrying = false, framePending = false, reachHold: number | null = null, reaches = 0;
  const themed = host.closest<HTMLElement>('[data-theme]');
  const isLight = () => themed?.dataset.theme === 'light';
  let architecture: THREE.Group;
  let house: ReturnType<typeof buildHouse> | undefined;
  let overview = '';
  let loft: ReturnType<typeof furnishLoft> | undefined;
  let applyFinishes: ReturnType<typeof createStudioFinishes> | undefined;

  const player = new THREE.Group();
  const joints: Record<string, THREE.Object3D | undefined> = {};
  let rig: ReturnType<typeof createRig> | null = null, skin: SkinnedRig | null = null, carrier: THREE.Object3D | undefined, running = false, typedAt = 0;
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.7).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: blobTexture, transparent: true, opacity: 0.5, depthWrite: false }));
  shadow.position.y = 0.006;
  player.add(shadow);
  player.visible = false;
  world.add(player);
  const syncEnter = () => {
    const canEnter = nav.ready && !!joints.body;
    player.visible = canEnter && (!entrance || entrance.stage === 'pending');
    play.hidden = tour.hidden = enter.hidden = !loaded || !canEnter || recovery.isConnected;
  };
  function finishEntrance() {
    if (!entrance) return;
    entrance.seek(1);
    entrance = null;
    host.dataset.roomBuild = 'complete';
    shadowAt = -Infinity;
    syncEnter();
  }
  // File transfer takes the first half of the meter. Each model contributes
  // once, with or without a Content-Length, the rest tracks actual setup steps.
  let requested = 0, parsed = 0;
  const loadModel = (file: string) => {
    requested++;
    return loader.loadAsync(new URL('models/' + file, baseUrl).href)
      .finally(() => opts.onProgress?.(8 + Math.floor(42 * ++parsed / requested), 'Unpacking the models'));
  };
  opts.onProgress?.(8, 'Loading the studio');
  const character = loadModel('character.glb').then((gltf) => {
    if (disposed) { release(gltf.scene); return; }
    // A skinned mesh keeps the bounds of its rest pose, so a raised arm could be culled.
    gltf.scene.traverse((node) => {
      if (node instanceof THREE.SkinnedMesh) {
        node.frustumCulled = false;
        node.castShadow = true;
      }
    });
    toonify(gltf.scene, { rim: RIM, outline: 0.0026, ramp: [120, 255] });
    gltf.scene.traverse((node) => {
      if (!(node instanceof THREE.Mesh) || !(node.material instanceof THREE.MeshToonMaterial)) return;
      node.material.emissive.copy(node.material.color).multiply(/^skin/.test(node.material.name) ? SKIN_SHADE : SHADE);
      node.material.emissiveMap = node.material.map;
    });
    player.add(gltf.scene);
    if (gltf.animations.length) {
      skin = rigSkinned(gltf.scene, gltf.animations);
      Object.assign(joints, skin.joints);
      carrier = skin.carrier;
      const held = gltf.scene.getObjectByName('Laptop');
      if (held) {
        const scale = held.scale.clone();
        held.scale.setScalar(1);
        gltf.scene.updateMatrixWorld(true);
        handLaptopContact = gltf.scene.worldToLocal(new THREE.Box3().setFromObject(held).getCenter(new THREE.Vector3()));
        held.scale.copy(scale);
      }
    } else {
      for (const name of ['body', 'head', 'leg_l', 'leg_r', 'knee_l', 'knee_r', 'arm_l', 'arm_r', 'elbow_l', 'elbow_r', 'tail_l', 'tail_r']) joints[name] = gltf.scene.getObjectByName(name);
      carrier = joints.body;
    }
    bodyRest = joints.body?.position.y ?? 0;
    handLaptop = gltf.scene.getObjectByName('laptop');
    if (handLaptop) handLaptop.visible = laptopState === 'carried';
    rig = createRig(joints);
    const thigh = skin ? gltf.scene.getObjectByName('ThighL') : joints.leg_l;
    if (thigh instanceof THREE.Object3D) {
      player.updateMatrixWorld(true);
      hip = thigh.getWorldPosition(new THREE.Vector3()).y - player.getWorldPosition(new THREE.Vector3()).y;
    }
    if (joints.knee_l) shin = joints.knee_l.getWorldPosition(new THREE.Vector3()).y - player.getWorldPosition(new THREE.Vector3()).y;
    syncEnter();
    start();
  }).catch((error) => console.error('Studio character:', error));

  const colorContext = document.createElement('canvas').getContext('2d')!;

  function cssColor(name: string, fallback: string) {
    colorContext.fillStyle = fallback;
    colorContext.fillStyle = getComputedStyle(host).getPropertyValue(name).trim() || fallback;
    return colorContext.fillStyle as string;
  }

  const deskIntensity = (light: boolean) => shared.ledMode === 'off' ? 0 : light ? 0.4 : 1.2;

  function syncStageTheme() {
    if (!themed) return;
    stage.dataset.theme = themed.dataset.theme;
    for (const name of ['--accent', '--accent2', '--accent-soft', '--accent-ring']) stage.style.setProperty(name, themed.style.getPropertyValue(name));
  }

  function readAccent() {
    accent.set(cssColor('--accent', '#7d97ec'));
    if (exploring) syncStageTheme();
    const hsl = accent.getHSL({ h: 0, s: 0, l: 0 }, THREE.SRGBColorSpace);
    const h = hsl.h, srgb = THREE.SRGBColorSpace;
    const light = isLight();
    applyFinishes?.(accent, light);
    loft?.theme(light);
    exposure = light ? 1.08 : 1.02;
    sky.color.setHex(light ? 0xfff4e1 : 0xd2deff);
    sky.groundColor.setHex(light ? 0xb49080 : 0x926269);
    sky.intensity = nav.away ? (light ? 1.65 : 1.45) : (light ? 1.04 : .48) + (environment ? 0 : .3);
    key.color.setHex(light ? 0xffe5bd : 0xc5bbff);
    key.intensity = nav.away ? (light ? 2.45 : 1.75) : light ? 1.98 : .58;
    targets.forEach((target) => { target.dirty = true; });
    screenGlow.color.setHSL(h, 0.32, 0.73, srgb);
    deskGlow.color.copy(screenGlow.color);
    pendants.color.setHex(0xffb364);
    pendants.intensity = pendantBase = light ? 1.9 : 5;
    deskKey.color.setHex(0xffd296);
    deskKey.intensity = deskKeyBase = light ? 1.6 : 2.8;
    recordKey.intensity = light ? 26 : 46;
    glowBase = light ? 0.12 : 0.24;
    screenGlow.intensity = glowBase * (tvOn ? 2 : 1);
    deskGlow.intensity = deskIntensity(light);
    features.forEach((feature) => feature.theme?.());
  }

  function aim(angle: number, height = lift) {
    camera.position.set(OFFSET.x, OFFSET.y * height, OFFSET.z).applyAxisAngle(UP, angle).add(look);
    camera.lookAt(look);
    camera.updateMatrixWorld();
  }

  const interest = new THREE.Vector3();
  function followMainland(dt: number) {
    const shot = shared.action;
    const smooth = THREE.MathUtils.smoothstep;
    const accent = !motion.matches && shot?.move === 'nova'
      ? smooth(shot.age, 0, 12) * (1 - smooth(shot.age, shot.impact + 3, shot.end)) : 0;
    const portrait = 1 - smooth(interior.aspect, .46, .85);
    const distance = THREE.MathUtils.clamp((5.25 + 2 * portrait) / zoom, 2.65, 5.2) + accent * .32;
    const direction = yaw + sway.x + Math.atan2(OFFSET.x, OFFSET.z);
    exterior.aspect = interior.aspect;
    exterior.fov = 51 + Math.max(0, 1 - exterior.aspect) * 28;
    exterior.position.set(
      look.x + Math.sin(direction) * distance,
      .86 + distance * .42 + accent * .16,
      look.z + Math.cos(direction) * distance);
    const shoulder = .35 + .1 * portrait;
    interest.set(look.x + shoulder * Math.cos(direction), 1.1 + accent * .17, look.z - shoulder * Math.sin(direction));
    shared.track?.(exterior, interest, dt);
    exterior.lookAt(interest);
    exterior.updateProjectionMatrix();
    exterior.updateMatrixWorld();
  }

  function place(dt = 0) {
    aim(yaw + sway.x, lift + sway.y);
    camera.zoom = zoom;
    if (camera.view?.enabled) camera.clearViewOffset();
    if (nav.away) followMainland(dt);
    else if (overview === 'roof') {
      exterior.aspect = interior.aspect;
      exterior.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.max(.29, .49 / exterior.aspect)));
      exterior.position.set(12.8, 9.5, 24.5);
      exterior.lookAt(0, 2.63, 2.83);
      if (interior.aspect <= 2 / 3) exterior.setViewOffset(frameSize.x, frameSize.y, 0, frameSize.y * .09, frameSize.x, frameSize.y);
      else exterior.clearViewOffset();
      exterior.updateProjectionMatrix();
      exterior.updateMatrixWorld();
    } else if (overview) {
      const high = overview === 'upper';
      camera.position.set(-5, 24, 21);
      camera.lookAt(-.1, high ? 3.25 : .85, high ? 1.02 : 2.5);
      if (interior.aspect <= 2 / 3) camera.setViewOffset(frameSize.x, frameSize.y, 0, frameSize.y * .09, frameSize.x, frameSize.y);
      camera.zoom = Math.min(camera.right / 12.3, camera.top / 8.1);
      camera.updateMatrixWorld();
    }
    camera.updateProjectionMatrix();
    if (view() === interior) frameInterior(interior, yaw + sway.x, sway.y, zoom, entrance?.approach ?? 0);
    const eye = view().position;
    if (house) {
      house.home.visible = exploring && !nav.away && !activity;
      if (house.home.visible) house.show(overview, nav.upstairs, eye);
    }
    if (!loft) return;
    loft.roof.visible = view() === interior && eye.y < 2.65;
    // A wall between the camera and the character outside the room steps aside.
    loft.left.visible = !!overview || eye.x >= ROOM.x0 && !(exploring && nav.x < ROOM.x0);
    loft.right.visible = !!overview || eye.x <= ROOM.x1 && !(exploring && nav.x > ROOM.x1);
    loft.back.visible = !!overview || !(exploring && nav.z < ROOM.z0);
  }

  function resize() {
    const frameEl = exploring ? stage : host;
    const width = frameEl.clientWidth, height = frameEl.clientHeight;
    frameSize.set(width, height);
    if (!width || !height) return;
    interior.aspect = width / height;
    if (loaded || preparing) {
      const saved = look.clone();
      look.copy(center);
      let x = 0, y = 0;
      for (const angle of [-YAW, 0, YAW]) {
        aim(angle, 1);
        const inverse = camera.matrixWorldInverse;
        const middle = center.clone().applyMatrix4(inverse);
        for (const bx of [bounds.min.x, bounds.max.x]) for (const by of [bounds.min.y, bounds.max.y]) for (const bz of [bounds.min.z, bounds.max.z]) {
          const point = new THREE.Vector3(bx, by, bz).applyMatrix4(inverse).sub(middle);
          x = Math.max(x, Math.abs(point.x));
          y = Math.max(y, Math.abs(point.y));
        }
      }
      look.copy(saved);
      const aspect = width / height;
      const half = Math.max(y, x / aspect) * 1.04;
      camera.left = -half * aspect;
      camera.right = half * aspect;
      camera.top = half;
      camera.bottom = -half;
      if (activity) frameActivity();
      else if (!exploring && !focused && camZone >= 0) frameZone(camZone);
      place();
    }
    if (nav.away) zoomBy(1);
    start();
  }

  function drawingRatio(width: number, height: number) {
    const ratio = bufferRatio(devicePixelRatio, width, height, slow, handheld.matches || (!nav.away && balanced));
    if (!nav.away && balanced) return Math.min(ratio, (exploring ? walkLimit : 880) / Math.max(width, height));
    if (!nav.away || rescue) return ratio;
    if (shared.graphics === 'detail') return Math.min(1.5, devicePixelRatio);
    if (shared.graphics === 'eco') return Math.min(ratio, 800 / Math.max(width, height));
    return mainlandRatio(devicePixelRatio, width, height, tier, handheld.matches);
  }

  function renderFrame() {
    const { x: width, y: height } = frameSize;
    if (!width || !height || graphicsPaused || renderer.getContext().isContextLost()) return false;
    const ratio = drawingRatio(width, height);
    renderer.getSize(bufferSize);
    try {
      // Resizing clears the canvas. Present a new frame in the same callback.
      if (width !== bufferSize.x || height !== bufferSize.y || ratio !== renderer.getPixelRatio()) {
        renderer.setDrawingBufferSize(width, height, ratio);
      }
      renderer.render(scene, view());
    } catch (error) {
      console.error('Studio graphics:', error);
      pauseGraphics('The 3D studio stopped drawing.');
      return false;
    }
    if (renderer.getContext().isContextLost()) return false;
    if (recovery.isConnected) {
      const hadFocus = recovery.contains(document.activeElement);
      recovery.remove();
      syncEnter();
      if (hadFocus) (exploring ? stage : enter).focus({ preventScroll: true });
    }
    return true;
  }

  function schedule() {
    if (!frame && (visible || exploring) && !document.hidden && !disposed && loaded && !graphicsPaused) frame = requestAnimationFrame(render);
  }
  const start = schedule;

  function pauseGraphics(message: string) {
    finishEntrance();
    graphicsPaused = true;
    cancelAnimationFrame(frame);
    frame = lastTime = 0;
    clearInput();
    recoveryMessage.textContent = message;
    (exploring ? stage : host).append(recovery);
    syncEnter();
  }

  const onContextLost = (event: Event) => {
    event.preventDefault();
    pauseGraphics('The browser paused 3D graphics.');
  };
  const onContextRestored = () => {
    try {
      buildEnvironment();
      rescue = slow = true;
      key.castShadow = recordKey.castShadow = false;
      probeStart = -1;
      drawn = -Infinity;
      host.dataset.roomQuality = 'still';
      graphicsPaused = false;
      resize();
    } catch (error) {
      console.error('Studio graphics recovery:', error);
      pauseGraphics('The 3D studio could not recover.');
    }
  };
  canvas.addEventListener('webglcontextlost', onContextLost);
  canvas.addEventListener('webglcontextrestored', onContextRestored);

  function pickAt(clientX: number, clientY: number) {
    const rect = canvas.getBoundingClientRect();
    pointer.set((clientX - rect.left) / rect.width * 2 - 1, 1 - (clientY - rect.top) / rect.height * 2);
    ray.setFromCamera(pointer, view());
    if (overview === 'roof' || overview === 'upper' || (!overview && nav.upstairs)) return null;
    const entry = new THREE.Vector3();
    const candidates: { target: Target; distance: number }[] = [];
    for (const target of targets) {
      if ((exploring || !target.play) && here(target) && ray.ray.intersectBox(target.box, entry)) candidates.push({ target, distance: entry.distanceTo(ray.ray.origin) });
    }
    candidates.sort((a, b) => a.distance - b.distance);
    let best: Target | null = null, nearest = Infinity;
    for (const { target, distance } of candidates) {
      if (distance > nearest) break;
      const hit = target.loose ? distance : ray.intersectObjects(target.meshes, false)[0]?.distance;
      if (hit !== undefined && hit < nearest) { nearest = hit; best = target; }
    }
    return best?.label ? best : null;
  }

  function label(target: Target | null) {
    if (!target) return '';
    if (target.hover) return target.hover();
    if (!exploring) return target.label;
    if (target.kind === 'light') return `${target.label} · turn ${target.off ? 'on' : 'off'}`;
    if (target.kind === 'tv') return `${target.label} · ${tvOn ? 'TV off' : 'TV on'}`;
    return target.label;
  }

  function action(target: Target) {
    if (target.actionText) return target.actionText();
    if (target.kind === 'piano' || target.kind === 'computer') return 'Sit and ' + ACTIVITY_LABEL[target.kind].toLowerCase();
    if (target.kind === 'seat') return target.seat?.activities.includes('tv') ? 'Sit and watch TV' : 'Sit down';
    if (target.kind === 'tv') return tvOn ? 'Turn the TV off' : 'Turn the TV on';
    if (target.kind === 'laptop') return laptopState === 'open' ? 'Close the laptop' : laptopState === 'closed' ? 'Pick up the laptop' : 'Put the laptop down';
    if (target.kind === 'light') return `Turn ${target.off ? 'on' : 'off'} the ${target.label.toLowerCase()}`;
    return 'Inspect ' + target.label;
  }

  function showNote(label: string, text: string) {
    const title = document.createElement('strong');
    title.textContent = label;
    const body = document.createElement('span');
    body.textContent = text;
    card.classList.toggle('house-note', !nav.away && !!wingAt(nav.x, nav.z));
    card.replaceChildren(title, body);
    card.classList.add('on');
  }

  function showCard(target: Target, note = '') {
    showNote(target.label, note || opts.details?.[target.label] || opts.details?.[target.label.split(' · ')[0]] || target.detail);
    const extra = target.card?.();
    if (extra) card.append(extra);
    carded = target;
  }

  function hideCard() {
    card.classList.remove('on');
    carded = null;
  }

  const laptop = () => targets.find((target) => target.object.name === 'secondary_laptop');

  function setOff(target: Target, off: boolean) {
    target.off = off;
    target.dirty = true;
    for (const { material } of target.materials) if (target.kind === 'laptop' && material.emissiveMap) material.color.setScalar(off ? 0.06 : 1);
    if (target.object.name === 'room_pendants') {
      // Zero intensity keeps the light count (and shader cache keys) stable.
      pendants.intensity = off ? 0 : pendantBase;
      if (loft) loft.halo.visible = !off;
    }
  }

  function setTv(on: boolean) {
    if (!tvScreen || tvOn === on) return;
    tvOn = on;
    if (on) movie.start(performance.now());
    tvScreen.material.emissiveMap = on ? movie.texture : tvScreen.map;
    tvScreen.material.emissiveIntensity = on ? Math.max(1.2, tvScreen.intensity * 0.8) : tvScreen.intensity;
    tvScreen.material.needsUpdate = true;
    screenGlow.intensity = glowBase * (on ? 2 : 1);
    host.dataset.roomTv = on ? 'on' : 'off';
    syncYoutube();
    if (seat) renderSeat();
    start();
  }

  // The TV app is DOM pinned over the TV glass; WebGL cannot draw a cross-origin video.
  let tvApp: ReturnType<typeof createTvApp> | null = null;
  function syncYoutube() {
    const show = tvOn && activity === 'tv' && tvCorners.length > 0;
    if (show === !tvFrame.hidden) return;
    tvFrame.hidden = !show;
    delete tvFrame.dataset.key;
    if (!show && tvFrame.contains(document.activeElement)) stage.focus({ preventScroll: true });
    tvApp?.dispose();
    tvApp = show ? createTvApp(tvFrame, baseUrl, () => { if (shared.vinyl) shared.deck?.toggle(); }) : null;
  }

  function use(target: Target) {
    // Under an open panel of the RPG (its journal) nothing of the world is used: no rest and no crossing behind it.
    if (rpg.modal()) return;
    if (overview) houseView('walk');
    const kind = target.kind;
    const move = kind !== 'seat' && kind !== 'piano' && kind !== 'computer' && !(skin && kind === 'laptop') ? gestureFor(target) : null;
    if (move) rig?.trigger(move);
    if (target.use) {
      showCard(target, target.use() || '');
      start();
      return;
    }
    if ((kind === 'piano' || kind === 'computer') && chair) sit(chair, kind);
    else if (kind === 'seat') sit(target, target.seat?.activities.includes('tv') ? 'tv' : null);
    else if (kind === 'tv') {
      setTv(!tvOn);
      showCard(target, tvOn ? 'TV on · a slideshow of the artworks from this page' : 'TV off');
    } else if (kind === 'laptop') {
      const desk = laptop();
      const was = laptopState;
      laptopState = laptopState === 'open' ? 'closed' : laptopState === 'closed' ? 'carried' : 'open';
      if (skin && desk && (laptopState === 'carried' || was === 'carried')) {
        const carry = laptopState === 'carried';
        if (carry) setOff(desk, true);
        else lidGoal = 1;
        alignForLaptop(desk);
        skin.laptop(carry, () => {
          desk.object.visible = !carry;
          if (!carry) { setOff(desk, false); lidGoal = 0; }
          start();
        });
      } else {
        if (desk) { setOff(desk, laptopState !== 'open'); desk.object.visible = laptopState !== 'carried'; }
        if (handLaptop) handLaptop.visible = laptopState === 'carried';
        lidGoal = laptopState === 'open' ? 0 : 1;
      }
      showCard(target, laptopState === 'open' ? 'MSI Modern 14 · open and awake' : laptopState === 'closed' ? 'MSI Modern 14 · lid closed' : 'MSI Modern 14 · in your hand');
    } else if (kind === 'light') {
      setOff(target, !target.off);
      showCard(target, target.off ? 'Off' : 'On');
    } else showCard(target);
    start();
  }

  function returnLaptop() {
    if (laptopState !== 'carried' && !skin?.busy) return;
    laptopState = 'open';
    skin?.drop();
    const desk = laptop();
    if (desk) { desk.object.visible = true; setOff(desk, false); }
    if (handLaptop) handLaptop.visible = false;
    lidGoal = 0;
  }

  function alignForLaptop(desk: Target) {
    const grip = skin && handLaptopContact;
    if (!grip) return;
    const cx = (desk.rect.x0 + desk.rect.x1) / 2, cz = (desk.rect.z0 + desk.rect.z1) / 2;
    const yaw = Math.atan2(cx - nav.x, cz - nav.z) - Math.atan2(grip.x, grip.z);
    const s = Math.sin(yaw), c = Math.cos(yaw);
    facing.set(s, c);
    if (nav.warp(cx - (grip.x * c + grip.z * s), cz - (-grip.x * s + grip.z * c))) heading = yaw;
  }

  function gestureFor(target: Target): Gesture | null {
    if (target.gesture) return target.gesture();
    if (/plant/i.test(target.label ?? '')) return 'water';
    if (target.deck) return 'press';
    if (target.kind === 'light' || target.kind === 'tv' || target.kind === 'laptop' || /lamp|light|switch/i.test(target.label ?? '')) return 'press';
    return 'inspect';
  }

  function face(x: number, z: number) {
    if (Math.hypot(x - nav.x, z - nav.z) > 1e-3) facing.set(x - nav.x, z - nav.z).normalize();
  }

  function yawFacing(x: number, z: number) {
    return Math.atan2(x, z) - Math.atan2(OFFSET.x, OFFSET.z);
  }

  function renderSeat() {
    const active = seatPanel.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.act : undefined;
    if (!seat?.seat || sitGoal === 0) {
      seatPanel.hidden = true;
      if (active) stage.focus({ preventScroll: true });
      return;
    }
    const head = document.createElement('header');
    const title = document.createElement('strong');
    const status = document.createElement('small');
    const row = document.createElement('div');
    row.className = 'room-seat-actions';
    let keys: HTMLElement | undefined;
    const button = (text: string, act: string, pressed?: boolean, into: HTMLElement = row) => {
      const element = document.createElement('button');
      element.type = 'button';
      element.dataset.act = act;
      element.textContent = text;
      if (pressed !== undefined) element.setAttribute('aria-pressed', String(pressed));
      into.append(element);
      return element;
    };
    if (activity === 'piano' && piano) {
      title.textContent = 'Piano';
      status.textContent = `${noteName(piano.base)}–${noteName(piano.base + 16)} · Sustain ${piano.pedal ? 'on' : 'off'}`;
      keys = document.createElement('div');
      keys.className = 'room-seat-keys';
      const down = piano.down();
      for (const { key, midi } of keyLegend(piano.base)) {
        const cell = document.createElement('kbd');
        cell.textContent = key;
        cell.title = noteName(midi);
        cell.dataset.midi = String(midi);
        if ([1, 3, 6, 8, 10].includes(midi % 12)) cell.className = 'sharp';
        if (down.includes(midi)) cell.classList.add('on');
        keys.append(cell);
      }
      const tips = document.createElement('span');
      tips.textContent = 'Z/X change octave · Space holds sustain';
      keys.append(tips);
      const octave = document.createElement('span');
      octave.className = 'room-seat-group';
      octave.setAttribute('role', 'group');
      octave.setAttribute('aria-label', 'Octave');
      button('Oct −', 'octave-down', undefined, octave).setAttribute('aria-label', 'Octave down');
      button('Oct +', 'octave-up', undefined, octave).setAttribute('aria-label', 'Octave up');
      row.append(octave);
      button('Sustain', 'sustain', piano.pedal);
    } else if (activity === 'computer') {
      title.textContent = 'Computer';
      status.textContent = 'Double-click or press Enter to open apps';
    } else if (activity === 'tv') {
      title.textContent = 'TV';
      status.textContent = tvOn ? 'YouTube' : 'Off';
      const power = button(tvOn ? 'Turn off' : 'Turn on', 'tv-toggle');
      power.className = 'primary';
      power.setAttribute('aria-label', tvOn ? 'Turn off TV' : 'Turn on TV');
    } else {
      title.textContent = seat.label;
      for (const [index, option] of seat.seat.activities.entries()) {
        const action = button(ACTIVITY_LABEL[option], option);
        if (index === 0) action.className = 'primary';
      }
    }
    if (activity) button('Back', 'back-to-seat').setAttribute('aria-label', 'Back to seat');
    button('Stand up', 'stand');
    head.append(title);
    if (status.textContent) head.append(status);
    seatPanel.replaceChildren(head, row, ...(keys ? [keys] : []));
    seatPanel.hidden = false;
    if (active) (seatPanel.querySelector<HTMLElement>(`[data-act="${active}"]`) ?? seatPanel.querySelector<HTMLElement>('button'))?.focus({ preventScroll: true });
  }

  let pianoKey = '';
  function onPiano() {
    if (!piano) return;
    host.dataset.roomSustain = piano.pedal ? 'on' : 'off';
    const next = `${piano.base}:${piano.pedal}`;
    if (next !== pianoKey) {
      pianoKey = next;
      if (activity === 'piano') renderSeat();
    }
    start();
  }

  function frameActivity() {
    if (!activity || !model) {
      yawGoal = yawBefore;
      liftGoal = 1;
      zoomGoal = viewZoom;
      return;
    }
    const box = new THREE.Box3();
    if (activity === 'piano') { if (piano) box.copy(piano.bounds()); }
    else {
      const node = activity === 'computer' ? model.getObjectByName('lg_screen') : tv?.object;
      if (node) box.setFromObject(node);
    }
    box.getCenter(lookGoal);
    const size = box.getSize(new THREE.Vector3());
    const width = Math.hypot(size.x, size.z), height = Math.max(size.y, 0.05);
    const narrow = stage.clientWidth < 700;
    const fill = activity === 'computer' ? (narrow ? 0.92 : 0.62) : activity === 'piano' ? (narrow ? 0.96 : 0.8) : (narrow ? 0.9 : 0.56);
    zoomGoal = Math.min((camera.right - camera.left) * fill / width, (camera.top - camera.bottom) * 0.62 / height, 14);
    const back = seat?.seat;
    yawGoal = back ? yawFacing(-Math.sin(back.heading), -Math.cos(back.heading)) : yawFacing(0, 1);
    liftGoal = activity === 'piano' ? 5 : 1;
  }

  function setActivity(next: Activity | null) {
    if (next === activity) return;
    if (activity === 'piano') { piano?.releaseAll(); pianoPointers.clear(); }
    if (!activity) yawBefore = yawGoal;
    activity = next;
    features.forEach((feature) => feature.activity?.(next));
    piano?.show(next === 'piano');
    if (next === 'tv') setTv(true);
    screen.hidden = next !== 'computer';
    delete screen.dataset.key;
    syncYoutube();
    host.dataset.roomActivity = next ?? '';
    stage.dataset.activity = next ?? '';
    setHover(null, 0, 0);
    framePending = next === 'piano' && !!piano && !piano.extended;
    if (!framePending) frameActivity();
    renderSeat();
    if (next === 'piano') stage.focus({ preventScroll: true });
    start();
  }

  function sit(target: Target, next: Activity | null) {
    if (!target.seat) return;
    if (seat !== target) {
      if (seat) standUp(true);
      seat = target;
      sitGoal = 1;
      stopTourWalk();
      nav.cancel();
      pinned = null;
      facing.set(Math.sin(target.seat.heading), Math.cos(target.seat.heading));
      host.dataset.roomSeat = target.label;
      stage.dataset.seated = '';
      releaseStick();
      stickPad.hidden = true;
      prompt.hidden = true;
      prompt.dataset.text = '';
    }
    hideCard();
    setActivity(next);
    renderSeat();
  }

  function standUp(instant = false) {
    if (!seat) return;
    setActivity(null);
    sitGoal = 0;
    if (instant) { sitting = 0; seat = null; }
    host.dataset.roomSeat = '';
    delete stage.dataset.seated;
    stickPad.hidden = false;
    renderSeat();
    start();
  }

  function stopTourWalk() {
    if (!tourRoute) return;
    const route = tourRoute;
    tourRoute = undefined;
    routeTarget = null;
    nav.cancel();
    route.cancel();
    start();
  }

  function walkTo(target: Target | null, point?: [number, number], upstairs = false, guide?: typeof tourRoute) {
    if (!nav.ready || rpg.modal()) return;
    stopTourWalk();
    if (overview) houseView('walk');
    hideCard();
    if (seat) standUp();
    pinned = null;
    const destination = target && (target.kind === 'piano' || target.kind === 'computer') && chair ? chair : target;
    if (!(destination ? nav.routeToTarget(destination.rect, destination.seat ?? destination.at) : nav.routeToPoint(...point!, upstairs))) {
      if (target && !guide) showCard(target, 'No way to reach that from here');
      return false;
    }
    routeTarget = target;
    tourRoute = guide;
    if (!nav.routing && target) arrive(target);
    start();
    return true;
  }

  function arrive(target: Target) {
    const guide = tourRoute;
    tourRoute = undefined;
    routeTarget = null;
    if (guide && (rectDistance(nav.x, nav.z, target.rect) > REACH + 0.66 || !nav.canApproach(target.rect))) {
      guide.cancel();
      return;
    }
    pinned = target;
    near = target;
    face((target.rect.x0 + target.rect.x1) / 2, (target.rect.z0 + target.rect.z1) / 2);
    if (guide) guide.arrive();
    else use(target);
  }

  // On a seat that is lower than the shin is long, the thighs point up so that the feet stay on the floor.
  function sitFold() {
    if (!seat?.seat || !shin || hip <= shin) return undefined;
    const height = seat.seat.y + 0.01 - FLOOR;
    return Math.PI / 2 + Math.asin(THREE.MathUtils.clamp((shin - height) / (hip - shin), -0.2, 0.6));
  }

  /** Where the stick and the held keys point across the ground, as the camera sees it: at most 1 long, and nothing inside the dead zone of the stick. */
  function intent(): [number, number] {
    const fx = look.x - camera.position.x, fz = look.z - camera.position.z, fl = Math.hypot(fx, fz) || 1;
    const ux = fx / fl, uz = fz / fl;
    let ix = stick.x, iy = stick.y;
    if (held.has('right')) ix += 1;
    if (held.has('left')) ix -= 1;
    if (held.has('up')) iy += 1;
    if (held.has('down')) iy -= 1;
    const amount = Math.hypot(ix, iy), k = amount > 0.08 ? Math.min(1, amount) / amount : 0;
    return [(ux * iy - uz * ix) * k, (uz * iy + ux * ix) * k];
  }

  let arcade = false, roundStart = 0, result = '', bestTiming = Infinity, streak = 0;
  function playArcade() {
    if (!arcade || rpg.modal()) return;
    const now = performance.now();
    if (!roundStart) roundStart = now;
    else {
      const seconds = (now - roundStart) / 1000;
      const error = Math.abs(seconds - 3);
      bestTiming = Math.min(bestTiming, error);
      streak = error <= .15 ? streak + 1 : 0;
      result = seconds.toFixed(2) + ' s · ' + (streak ? 'Win! ×' + streak : seconds < 3 ? 'Early' : 'Late') + ' · Best ±' + bestTiming.toFixed(2) + ' s';
      roundStart = 0;
    }
    start();
  }

  /** fought: on the mainland the fixed tick of the RPG has moved the character already (rpg/fight.ts) and says whether it walks. Null: the character is moved here. */
  function updateExplore(dt: number, animate: boolean, fought: boolean | null = null) {
    const [ax, az] = fought === null ? intent() : [0, 0], amount = Math.hypot(ax, az);
    const blend = (rate: number) => animate ? 1 - Math.exp(-dt * rate) : 1;
    let mx = 0, mz = 0, distance = SPEED * dt * (running ? 1.7 : 1);
    if (amount && overview) houseView('walk');
    if (amount && seat && sitGoal === 1) standUp();
    if (seat) {
      sitting += (sitGoal - sitting) * blend(7);
      if (Math.abs(sitGoal - sitting) < 0.01) sitting = sitGoal;
      if (sitting === 0 && sitGoal === 0) seat = null;
    } else if (amount) {
      stopTourWalk();
      nav.cancel();
      [mx, mz] = [ax, az];
      distance *= amount;
    } else if (nav.routing && fought === null) {
      const leg = nav.leg(distance);
      if (leg) [mx, mz, distance] = leg;
      if (!nav.routing && routeTarget) arrive(routeTarget);
    }
    let moving = !!fought;
    if (moving) pinned = null;
    const length = Math.hypot(mx, mz);
    if (length > 1e-6 && distance > 0) {
      moving = nav.move(mx / length * distance, mz / length * distance);
      if (moving) pinned = null;
      if (!nav.routing) stopTourWalk();
      facing.set(mx, mz).normalize();
    }
    const px = nav.x, pz = nav.z;
    const turn = Math.atan2(facing.x, facing.y), delta = Math.atan2(Math.sin(turn - heading), Math.cos(turn - heading));
    heading += delta * blend(shared.action ? 29 : 14);
    stride += ((moving && animate ? 1 : 0) - stride) * blend(12);
    const k = sitting * sitting * (3 - 2 * sitting);
    const down = activity === 'piano' ? piano?.down() ?? [] : [];
    const aimAt = near && !seat ? Math.atan2((near.rect.x0 + near.rect.x1) / 2 - px, (near.rect.z0 + near.rect.z1) / 2 - pz) - heading : 0;
    const pose = rig?.update({
      dt, now: performance.now() / 1000, animate, action: shared.action, speed: moving ? (running ? 2 : 1) : 0, sitting,
      recline: !!seat?.seat?.activities.includes('tv'), activity, keys: down.length,
      keySide: down.length ? Math.max(-1, Math.min(1, (down.reduce((a, b) => a + b, 0) / down.length - 64) / 44)) : 0,
      typing: activity === 'computer' && performance.now() - typedAt < 400, playing: shared.vinyl, carry: carrying, reach: reachHold,
      look: Math.atan2(Math.sin(aimAt), Math.cos(aimAt)), clip: !!skin, fold: sitFold(),
    });
    shared.walkPhase = pose?.walkPhase;
    skin?.update(animate ? dt : 1, moving && animate, running);
    player.rotation.y = heading + combatTurn(shared.action, animate);
    const anchor = seat?.seat;
    // Stepping off the open front of the slab drops the character onto the lawn.
    standY += (nav.height() - standY) * blend(16);
    const ground = standY;
    if (anchor) player.position.set(THREE.MathUtils.lerp(px, anchor.x, k), THREE.MathUtils.lerp(ground, anchor.y + 0.01 - hip, k), THREE.MathUtils.lerp(pz, anchor.z, k));
    else player.position.set(shared.renderX ?? px, ground + (pose?.lift ?? 0), shared.renderZ ?? pz);
    shadow.position.y = .006 - (pose?.lift ?? 0);
    shadow.visible = k < 0.5;
    const settling = Math.abs(delta) > 0.01 || stride > 0.01 || (!!seat && sitting !== sitGoal) || !!pose?.busy;
    // Idle life in the embedded view moves the character only. The prompt and the camera follow belong to play mode.
    // The idle breath of the rig does not count as motion here: a still room must stop drawing.
    if (!exploring) return moving || Math.abs(delta) > 0.01 || stride > 0.01 || nav.routing || performance.now() < roamUntil;

    let best: Target | null = null;
    if (!seat) {
      const reachX = px + facing.x * 0.3, reachZ = pz + facing.y * 0.3;
      let bestScore = Infinity;
      for (const target of targets) {
        if (!target.label || !here(target) || !nav.canApproach(target.rect)) continue;
        const d = rectDistance(reachX, reachZ, target.rect);
        const score = d + 0.1 * Math.sqrt((target.rect.x1 - target.rect.x0) * (target.rect.z1 - target.rect.z0));
        if (d < REACH && score < bestScore) { bestScore = score; best = target; }
      }
      best = pinned ?? best;
    }
    if (best !== near) {
      near = best;
      if (carded && carded !== near && !nav.routing) hideCard();
    }
    const [gx, gz] = UPSTAIRS['Game room'];
    arcade = nav.upstairs && !overview && !nav.routing && Math.hypot(px - gx, pz - gz) < .85;
    if (!arcade) { roundStart = 0; result = ''; }
    const text = arcade ? (roundStart ? 'Stop at 3 seconds' : result || 'Play · Count to 3')
      : near && !seat && !nav.routing ? action(near) : '';
    if (prompt.dataset.text !== text) {
      prompt.dataset.text = text;
      const key = document.createElement('kbd');
      key.textContent = 'E';
      prompt.replaceChildren(key, text);
      prompt.hidden = !text;
    }
    host.dataset.roomNear = arcade ? 'Game room' : near?.label ?? '';
    host.dataset.roomFloor = nav.away ? 'mainland' : nav.upstairs ? 'upper' : 'ground';
    host.dataset.roomPlayer = `${px.toFixed(2)},${pz.toFixed(2)}`;
    if (!focused && !activity) {
      lookGoal.set(player.position.x, ground + 0.9, player.position.z);
      if (nav.upstairs) {
        lookGoal.z -= .4;
      } else if (!nav.away && wingAt(nav.x, nav.z)) {
        lookGoal.x = THREE.MathUtils.lerp(nav.x, nav.x < 0 ? (nav.x < -7.22 ? -8.5 : -5.4) : 6.6, .45);
      } else if (!nav.away) {
        const wide = THREE.MathUtils.smoothstep(interior.aspect, .65, 1.35) * (1 - THREE.MathUtils.smoothstep(viewZoom, 1.25, 2));
        lookGoal.x -= THREE.MathUtils.clamp(nav.x, -1.5, 1.5) * wide * .85;
        lookGoal.z -= THREE.MathUtils.clamp(nav.z, -1, 1) * wide * .8;
        lookGoal.y += wide * .23;
      }
    }
    return moving || settling || held.size > 0 || stick.id >= 0 || nav.routing;
  }

  function zoomBy(factor: number) {
    if (overview) houseView('walk');
    viewZoom = THREE.MathUtils.clamp(viewZoom * factor, zoomFloor(), 4.5);
    host.dataset.roomZoom = viewZoom.toFixed(2);
    if (activity) zoomGoal = THREE.MathUtils.clamp(zoomGoal * factor, 1, 16);
    else if (!focused) zoomGoal = viewZoom;
    start();
  }

  function releaseStick() {
    if (stick.id >= 0) running = false;
    stick.id = -1;
    stick.x = stick.y = 0;
    knob.style.translate = '';
  }

  const momentum = new THREE.Vector2();
  function clearInput() {
    momentum.set(0, 0);
    held.clear();
    clearPulse(shared);
    running = false;
    releaseStick();
    touches.clear();
    pianoPointers.clear();
    piano?.releaseAll();
    rpg.pause();
  }

  function stopWalking() {
    stopTourWalk();
    nav.cancel();
    start();
  }

  function back() {
    if (rpg.back()) return;
    if (!help.open && tvApp?.back()) return;
    if (!help.open && vinylGuide.back()) return;
    if (help.open) {
      help.open = false;
      helpToggle.focus({ preventScroll: true });
    } else if (overview) houseView('walk');
    else if (activity) setActivity(null);
    else if (seat) standUp();
    else if (nav.routing) stopWalking();
    else if (focused) focus(null);
    // On the mainland an open card pauses the play (rpg/fight.ts): the frame asked for here takes it up again.
    else if (carded) { hideCard(); start(); }
    else exitExplore();
  }

  function houseView(mode: string) {
    if (!exploring || nav.away || rpg.modal()) return;
    overview = mode === 'walk' ? '' : mode;
    if (overview) {
      if (seat) standUp(true);
      stopTourWalk();
      nav.cancel();
      hideCard();
      setHover(null, 0, 0);
    }
    views.hidden = !overview;
    for (const button of views.querySelectorAll('button')) button.setAttribute('aria-pressed', String(button.dataset.view === mode));
    stage.focus({ preventScroll: true });
    start();
  }

  let fromGameTitle = false;
  function enterExplore() {
    if (!loaded || exploring || !nav.ready || recovery.isConnected) return;
    exploring = true;
    if (probeStart > 0) probeStart = probeFrames = 0;
    nav.cancel();
    enteredAt = [nav.x, nav.z];
    finishEntrance();
    restoreFocus = document.activeElement as HTMLElement | null;
    syncStageTheme();
    stage.dataset.gameEdition = fromGameTitle ? 'world' : 'walk';
    stage.dataset.worldPlace = 'studio';
    stage.querySelector<HTMLButtonElement>('[data-exit]')!.textContent = fromGameTitle ? 'Menu' : 'Exit';
    document.body.append(stage);
    stage.prepend(canvas, tip);
    inertState = [...document.body.children].filter((el): el is HTMLElement => el !== stage && el instanceof HTMLElement).map((el) => [el, el.inert]);
    inertState.forEach(([el]) => { el.inert = true; });
    const root = document.documentElement;
    hadCursor = root.classList.contains('dc-cursor-on');
    root.classList.remove('dc-cursor-on');
    root.classList.add('room-locked');
    host.dataset.roomMode = 'play';
    updateVinylGuide();
    help.open = false;
    setHover(null, 0, 0);
    focused = null;
    host.classList.remove('room-focused');
    host.dataset.roomFocus = '';
    yaw = yawGoal = 0;
    if (!host.dataset.roomZoom && stage.clientWidth < stage.clientHeight) viewZoom = 1.85;
    host.dataset.roomZoom = viewZoom.toFixed(2);
    zoom = zoomGoal = viewZoom;
    look.copy(lookGoal.set(nav.x, FLOOR + 0.9, nav.z));
    window.addEventListener('keydown', onPlayKey, true);
    window.addEventListener('keyup', onPlayKey, true);
    window.addEventListener('blur', clearInput);
    resize();
    stage.focus({ preventScroll: true });
    // The RPG loads here and nowhere else: the embedded studio never fetches it. If it fails, the studio walk goes on without it.
    rpg.enter(() => import('./feature-rpg').then((module) => () => module.rpgFeature(context!)));
  }

  function exitExplore() {
    if (!exploring) return;
    overview = '';
    views.hidden = true;
    exploring = false;
    vinylGuide.close(false);
    updateVinylGuide();
    shared.startMainland = shared.startStudio = false;
    rpg.exit();
    window.removeEventListener('keydown', onPlayKey, true);
    window.removeEventListener('keyup', onPlayKey, true);
    window.removeEventListener('blur', clearInput);
    clearInput();
    standUp(true);
    returnLaptop();
    // Cancel first: a last waypoint within reach would otherwise arrive, and use its target, after the exit began.
    nav.cancel();
    if (nav.upstairs || wingAt(nav.x, nav.z)) nav.warp(...nav.home);
    updateExplore(0, false);
    setTv(false);
    near = null;
    pinned = null;
    hideCard();
    prompt.hidden = true;
    prompt.dataset.text = '';
    host.prepend(canvas);
    host.insertBefore(tip, enter);
    if (recovery.isConnected) host.append(recovery);
    stage.remove();
    inertState.forEach(([el, was]) => { el.inert = was; });
    inertState = [];
    const root = document.documentElement;
    root.classList.remove('room-locked');
    if (hadCursor) root.classList.add('dc-cursor-on');
    host.dataset.roomMode = 'embed';
    host.dataset.roomNear = '';
    focus(null);
    resize();
    (recovery.isConnected ? restartButton : restoreFocus?.isConnected ? restoreFocus : enter).focus({ preventScroll: true });
    if (fromGameTitle && !recovery.isConnected) {
      fromGameTitle = false;
      window.dispatchEvent(new Event('zhugezgametitle'));
    } else fromGameTitle = false;
  }

  const onPlayKey = (event: KeyboardEvent) => {
    if (event.type === 'keyup' && event.code === 'KeyJ') setPulseKey(shared, false);
    if (event.key === 'Tab' || (graphicsPaused && event.key !== 'Escape')) return;
    running = event.shiftKey;
    if (event.key === 'Escape' && screen.querySelector('[aria-expanded="true"]')) return;
    if (event.key !== 'Escape' && (event.target as Element | null)?.closest?.('.room-screen,.room-tv')) {
      if (event.type === 'keydown') typedAt = performance.now();
      return;
    }
    const control = (event.target as Element | null)?.closest?.('button, a, select, input, summary');
    if (nav.away && event.type === 'keydown' && (event.metaKey || event.ctrlKey || event.altKey)) return;
    if (control?.matches('select, input, summary') && event.key !== 'Escape') return;
    if (activity === 'piano' && piano && !(control && event.code === 'Space') && !event.ctrlKey && !event.metaKey && !event.altKey && piano.key(event)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    const move = MOVES[event.code];
    if (event.type === 'keyup') {
      if (move) held.delete(move);
      return;
    }
    let handled = true;
    // A repeat holds nothing: a key that clearInput let go of stays let go of until it is pressed again.
    if (move) { if (!event.repeat) held.add(move); start(); }
    else if (event.key === 'Escape') back();
    else if (event.code === 'Space' && !control && !seat && !near) { if (!event.repeat && rig?.trigger('jump')) start(); }
    else if (event.code === 'KeyQ' && !seat) { if (!event.repeat && rig?.trigger('wave')) start(); }
    else if (event.code === 'KeyE' || (!control && (event.key === 'Enter' || event.key === ' '))) {
      if (!event.repeat) {
        if (seat) standUp();
        else if (near) use(near);
        else if (arcade) playArcade();
      }
    }
    else if (event.key === '+' || event.key === '=') zoomBy(1.25);
    else if (event.key === '-' || event.key === '_') zoomBy(0.8);
    else {
      handled = rpg.key(event.code, event.repeat, !!control);
      if (handled && event.code === 'KeyJ' && !event.repeat && !rpg.modal()) setPulseKey(shared, true);
    }
    if (handled) event.preventDefault();
    if (handled || !control) event.stopImmediatePropagation();
  };

  const onStageClick = (event: MouseEvent) => {
    const button = (event.target as Element).closest('button');
    if (!button) return;
    if (event.detail && button.closest('.room-rpg-actions,.room-rpg-fight')) stage.focus({ preventScroll: true });
    if (button.dataset.view) houseView(button.dataset.view);
    else if (button.dataset.zoom) zoomBy(button.dataset.zoom === '1' ? 1.25 : 0.8);
    else if (button.hasAttribute('data-exit')) exitExplore();
    else if (button === stopRoute) stopWalking();
    else if (button === prompt && near) use(near);
    else if (button === prompt && arcade) playArcade();
    const act = button.dataset.act;
    if (act === 'stand') standUp();
    else if (act === 'back-to-seat') setActivity(null);
    else if (act === 'piano' || act === 'computer' || act === 'tv') setActivity(act);
    else if (act === 'octave-down' || act === 'octave-up') piano?.octave(act === 'octave-up' ? 1 : -1);
    else if (act === 'sustain') piano?.sustain(!piano.pedal);
    else if (act === 'tv-toggle') setTv(!tvOn);
  };
  const onGoto = () => {
    if (!goto.value) return;
    const value = goto.value;
    const target = targets[Number(value)];
    goto.value = '';
    help.open = false;
    if (value === 'plan' || value === 'roof' || value === 'upper') houseView(value);
    else if (Object.hasOwn(stops, value)) {
      stage.focus({ preventScroll: true });
      walkTo(null, stops[value], value in UPSTAIRS);
    }
    else if (target) walkTo(target);
  };
  const onWheel = (event: WheelEvent) => {
    if ((event.target as Element).closest('.room-screen,.room-tv,.room-hud,.room-vinyl-tour')) return;
    event.preventDefault();
    zoomBy(Math.exp(-event.deltaY * 0.0015));
  };
  const onStick = (event: PointerEvent) => {
    if (event.type === 'pointerdown') {
      if (stick.id >= 0) return;
      stick.id = event.pointerId;
      try { stickPad.setPointerCapture(event.pointerId); } catch {}
    } else if (event.pointerId !== stick.id) return;
    if (event.type !== 'pointerdown' && event.type !== 'pointermove') { releaseStick(); return; }
    const rect = stickPad.getBoundingClientRect();
    const radius = rect.width / 2;
    let dx = (event.clientX - rect.left - radius) / radius, dy = (event.clientY - rect.top - radius) / radius;
    const length = Math.hypot(dx, dy);
    if (length > 1) { dx /= length; dy /= length; }
    running = length > .92;
    stick.x = dx;
    stick.y = -dy;
    knob.style.translate = `${dx * radius * 0.55}px ${dy * radius * 0.55}px`;
    event.preventDefault();
    start();
  };
  const STICK_EVENTS = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'lostpointercapture'];
  STICK_EVENTS.forEach((type) => stickPad.addEventListener(type, onStick as EventListener));
  stage.addEventListener('click', onStageClick);
  stage.addEventListener('wheel', onWheel, { passive: false });
  goto.addEventListener('change', onGoto);
  play.onclick = () => {
    const mode = play.dataset.gameEntry;
    delete play.dataset.gameEntry;
    if (!mode) {
      window.dispatchEvent(new Event('zhugezgametitle'));
      return;
    }
    fromGameTitle = mode !== 'play';
    shared.startMainland = mode !== 'continue';
    enterExplore();
  };
  tour.onclick = () => { enterExplore(); houseView('roof'); };
  const onWalkEntry = () => {
    const mode = enter.dataset.gameEntry;
    delete enter.dataset.gameEntry;
    fromGameTitle = mode === 'studio';
    shared.startStudio = true;
    enterExplore();
  };
  enter.addEventListener('click', onWalkEntry);

  function showTip(text: string, clientX: number, clientY: number) {
    if (tip.textContent !== text) tip.textContent = text;
    tip.classList.toggle('on', !!text);
    if (!text) return;
    const rect = canvas.getBoundingClientRect();
    const x = THREE.MathUtils.clamp(clientX - rect.left + 14, 6, Math.max(6, rect.width - tip.offsetWidth - 6));
    const y = THREE.MathUtils.clamp(clientY - rect.top + 14, 6, Math.max(6, rect.height - tip.offsetHeight - 6));
    tip.style.transform = `translate(${x}px,${y}px)`;
  }

  function setHover(target: Target | null, clientX: number, clientY: number) {
    const zone = target?.zone ?? -1;
    if ((hovered?.zone ?? -1) !== zone) opts.onHover(zone);
    hovered = target;
    showTip(label(target), clientX, clientY);
    canvas.style.cursor = dragging ? 'grabbing' : target ? 'pointer' : 'grab';
  }

  const screenBox = new THREE.Box3();
  /** Pins an element over a screen given its top-left, top-right and bottom-left corners in world space. */
  function placeScreen(element: HTMLElement, [topLeft, topRight, bottomLeft]: THREE.Vector3[]) {
    const rect = canvas.getBoundingClientRect();
    const project = (corner: THREE.Vector3) => {
      const point = corner.clone().project(camera);
      return [(point.x + 1) / 2 * rect.width, (1 - point.y) / 2 * rect.height];
    };
    const [ax, ay] = project(topLeft), [bx, by] = project(topRight), [cx, cy] = project(bottomLeft);
    const w = Math.hypot(bx - ax, by - ay), h = Math.hypot(cx - ax, cy - ay);
    const key = [ax, ay, bx, by, cx, cy].map((value) => value.toFixed(1)).join();
    if (key === element.dataset.key || w < 1 || h < 1) return;
    element.dataset.key = key;
    element.style.width = `${w}px`;
    element.style.height = `${h}px`;
    element.style.transform = `matrix(${(bx - ax) / w},${(by - ay) / w},${(cx - ax) / h},${(cy - ay) / h},${ax},${ay})`;
  }

  /** The corners of the TV glass, ordered as the room sees them. */
  function glassCorners(mesh: THREE.Mesh) {
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    const { min, max } = mesh.geometry.boundingBox!;
    const size = max.clone().sub(min);
    const thin = [size.x, size.y, size.z].indexOf(Math.min(size.x, size.y, size.z));
    const corners: THREE.Vector3[] = [];
    for (const a of [0, 1]) for (const b of [0, 1]) {
      const local = min.clone();
      const [u, v] = [0, 1, 2].filter((axis) => axis !== thin);
      local.setComponent(u, a ? max.getComponent(u) : min.getComponent(u));
      local.setComponent(v, b ? max.getComponent(v) : min.getComponent(v));
      local.setComponent(thin, max.getComponent(thin));
      corners.push(local.applyMatrix4(mesh.matrixWorld));
    }
    const middle = corners.reduce((sum, corner) => sum.add(corner), new THREE.Vector3()).multiplyScalar(0.25);
    const normal = new THREE.Vector3().setComponent(thin, 1).transformDirection(mesh.matrixWorld);
    if (normal.dot(center.clone().sub(middle)) < 0) normal.negate();
    const right = UP.clone().cross(normal);
    const top = [...corners].sort((p, q) => q.y - p.y).slice(0, 2).sort((p, q) => p.dot(right) - q.dot(right));
    const bottomLeft = corners.filter((corner) => !top.includes(corner)).sort((p, q) => p.dot(right) - q.dot(right))[0];
    return [top[0], top[1], bottomLeft];
  }

  function frameZone(zone: number) {
    const name = ['lg_screen', 'studio_desk', 'record_cabinet', 'home_lab_rack'][zone];
    const object = name && model?.getObjectByName(name);
    if (!object) { lookGoal.copy(center); zoomGoal = 1; yawGoal = 0; return; }
    new THREE.Box3().setFromObject(object).getCenter(lookGoal);
    const vinyl = zone === 2;
    lookGoal.y = vinyl ? .96 : zone === 3 ? .85 : 1.12;
    yawGoal = vinyl ? yawFacing(-1, .28) : yawFacing(zone === 3 ? .83 : .24, 1);
    const width = zone === 3 ? 1.88 : vinyl ? 2.8 : 3.45;
    zoomGoal = Math.min((camera.right - camera.left) / width, 2 * camera.top / 1.92);
  }

  const roams = () => nav.ready && !!rig && !motion.matches && !slow;
  // A gesture in the embedded view: keep drawing for as long as the longest gesture lasts.
  const act = (gesture: Gesture) => { if (rig?.trigger(gesture)) roamUntil = performance.now() + 1800; start(); };

  // Idle life: in the embedded view the character does a gesture or walks to a free spot now and then.
  function roam() {
    roamTimer = window.setTimeout(roam, 7000 + Math.random() * 7000);
    if (!visible || exploring || document.hidden || entrance || !roams()) return;
    if (Math.random() < 0.4) { act(ROAM_GESTURES[Math.floor(Math.random() * ROAM_GESTURES.length)]); return; }
    const spot = nav.roomSpot();
    if (spot) walkTo(null, spot);
  }

  function focus(target: Target | null) {
    focused = target;
    if (target) {
      const size = target.box.getSize(new THREE.Vector3());
      target.box.getCenter(lookGoal);
      zoomGoal = THREE.MathUtils.clamp(camera.top / (Math.max(size.x, size.y, size.z) * 1.5), 1.25, 3);
    } else if (exploring) {
      zoomGoal = viewZoom;
    } else {
      camZone = opts.get().cam ?? -1;
      frameZone(camZone);
    }
    host.classList.toggle('room-focused', !!target);
    host.dataset.roomFocus = target?.label ?? '';
    start();
  }

  function render(now: number) {
    frame = 0;
    if (!(visible || exploring) || document.hidden || disposed || !loaded || graphicsPaused) return;
    const paced = exploring && nav.away;
    if (paced ? now < due - EARLY : now - drawn < frameGap(exploring, dragging, slow)) { schedule(); return; }
    const elapsed = lastTime ? Math.min(0.5, (now - lastTime) / 1000) : 0;
    if (paced) {
      const auto = !shared.graphics || shared.graphics === 'auto';
      if (!auto || rescue || !lastTime || !document.hasFocus() || !stage.contains(document.activeElement) ||
          rpg.modal() || help.open || card.classList.contains('on')) quality.reset();
      else quality.sample(now - lastTime, !!shared.smooth, handheld.matches);
      const next = quality.level(shared.graphics, handheld.matches, rescue);
      if (next !== tier) {
        tier = next;
        shadowAt = -Infinity;
      }
      if (stage.dataset.rpgTier !== String(tier)) stage.dataset.rpgTier = String(tier);
    }
    shared.sceneryLean = paced && tier < 4;
    const lean = paced && (tier <= 1 || (handheld.matches && shared.graphics !== 'detail'));
    if (lean !== shared.lean) {
      shared.lean = lean;
      stage.classList.toggle('rpg-lean', lean);
    }
    shared.smooth = paced && !motion.matches && !lean;
    const stop = Math.min(shared.stopTime ?? 0, elapsed);
    shared.stopTime = (shared.stopTime ?? 0) - stop;
    const dt = elapsed - stop;
    lastTime = now;
    const { active, cam = -1 } = opts.get();
    const playing = shared.vinyl;
    const animate = !motion.matches && (!slow || paced);
    const ease = animate ? 1 - Math.exp(-dt * 10) : 1;
    let busy = false;

    if (cam !== camZone) {
      finishEntrance();
      camZone = cam;
      if (!exploring && !focused && !activity) {
        frameZone(cam);
        look.copy(lookGoal);
        yaw = yawGoal;
        zoom = zoomGoal;
      }
    }
    if (exploring || (!entrance && roams())) {
      // The fixed tick of the mainland runs once per drawn frame, outside the substeps, before updateExplore reads where the character stands.
      let [ax, az] = intent();
      const pace = SPEED * (running ? 1.7 : 1);
      if (paced && !nav.routing && !shared.action && !rpg.modal()) {
        const gain = 1 - Math.exp(-Math.max(dt, .008) * (ax || az ? 24 : 35));
        momentum.x += (ax - momentum.x) * gain;
        momentum.y += (az - momentum.y) * gain;
        if (momentum.lengthSq() < .001) momentum.set(0, 0);
        ax = momentum.x;
        az = momentum.y;
      } else momentum.set(0, 0);
      const fought = exploring ? rpg.step(dt, ax * pace, az * pace, pace, facing) : null;
      const steps = Math.max(1, Math.ceil(dt / 0.05));
      for (let i = 0; i < steps; i++) if (updateExplore(dt / steps, animate, fought)) busy = true;
    }

    const walking = exploring && nav.routing;
    const routeText = walking ? (routeTarget ? `Walking to ${routeTarget.label}` : 'Walking') : '';
    if (routeText !== routeStatus.textContent) {
      routeStatus.textContent = routeText;
      if (!walking && document.activeElement === stopRoute) goto.focus({ preventScroll: true });
      stopRoute.hidden = !walking;
    }
    if (entrance && !animate) finishEntrance();
    if (entrance || exploring || dragging || activity || focused || !animate) swayGoal.set(0, 0);
    sway.lerp(swayGoal, animate ? 1 - Math.exp(-dt * 4) : 1);
    if (sway.distanceToSquared(swayGoal) > 1e-7) busy = true;
    else sway.copy(swayGoal);
    if (entrance) {
      if (seen) {
        const previous = entrance.stage;
        if (!entrance.update(dt)) {
          finishEntrance();
          if (roams()) act('wave');
        } else if (entrance.stage !== previous) {
          host.dataset.roomBuild = entrance.stage;
          shadowAt = -Infinity;
          syncEnter();
        }
      }
      yaw = entrance?.yaw ?? yawGoal;
      zoom = entrance?.zoom ?? zoomGoal;
      busy ||= !!entrance && seen;
    } else {
      yaw += (yawGoal - yaw) * ease;
      zoom += (zoomGoal - zoom) * ease;
    }
    lift += (liftGoal - lift) * ease;
    look.lerp(lookGoal, ease);
    if (!entrance) {
      if (Math.abs(yawGoal - yaw) > 1e-4 || Math.abs(zoomGoal - zoom) > 1e-4) busy = true;
      else { yaw = yawGoal; zoom = zoomGoal; }
    }
    if (Math.abs(liftGoal - lift) > 1e-4 || look.distanceToSquared(lookGoal) > 1e-8) busy = true;
    else { lift = liftGoal; look.copy(lookGoal); }
    place(dt);
    if (activity === 'computer') placeScreen(screen, [new THREE.Vector3(screenBox.min.x, screenBox.max.y, screenBox.max.z), screenBox.max.clone(), new THREE.Vector3(screenBox.min.x, screenBox.min.y, screenBox.max.z)]);
    if (!tvFrame.hidden) placeScreen(tvFrame, tvCorners);

    if (hoverAt && !dragging && !activity) {
      setHover(entrance ? null : pickAt(hoverAt.x, hoverAt.y), hoverAt.x, hoverAt.y);
      hoverAt = null;
    }

    for (const target of targets) {
      const goal = target === hovered || target === focused ? 1 : active >= 0 && target.zone === active ? 0.3 : 0;
      if (Math.abs(goal - target.glow) < 0.004) {
        if (target.glow === goal && !target.dirty) continue;
        target.glow = goal;
      } else {
        target.glow += (goal - target.glow) * (animate ? 1 - Math.exp(-dt * 14) : 1);
        busy = true;
      }
      target.dirty = false;
      for (const { material, color } of target.materials) material.emissive.copy(color).multiplyScalar(target.off ? 0.04 : 1).add(tint.copy(accent).multiplyScalar(target.glow * 0.32));
    }
    if (piano) {
      if (piano.update(dt, animate, !motion.matches)) busy = true;
      if (framePending && piano.extended) { framePending = false; if (activity === 'piano') { frameActivity(); busy = true; } }
      const keys = piano.down().join(' ');
      if (host.dataset.roomKeys !== keys) {
        host.dataset.roomKeys = keys;
        const held = new Set(keys.split(' '));
        seatPanel.querySelectorAll<HTMLElement>('kbd[data-midi]').forEach((cell) => cell.classList.toggle('on', held.has(cell.dataset.midi!)));
      }
      host.dataset.roomVoices = String(piano.voices);
    }
    if (lid && lidT !== lidGoal) {
      lidT = animate ? lidT + Math.sign(lidGoal - lidT) * Math.min(Math.abs(lidGoal - lidT), dt * 2.5) : lidGoal;
      const e = lidT * lidT * (3 - 2 * lidT);
      lid.quaternion.slerpQuaternions(lidOpen, lidShut, e);
      lid.position.y = lidY + 0.011 * e;
      busy = true;
    }
    if (tvOn) {
      movie.draw(now, animate);
      busy = true;
    }
    const desk = deskIntensity(isLight());
    if (deskGlow.intensity !== desk) deskGlow.intensity = desk;
    const info = { now, dt, animate, playing, active, exploring, activity };
    for (const feature of features) if (feature.frame?.(info)) busy = true;
    if (exploring) updateVinylGuide();
    if (house?.home.visible && house.frame(now, animate)) busy = true;
    if (rpg.frame(info)) busy = true;
    if (paced) key.castShadow = renderer.shadowMap.enabled && !slow && tier >= 3;
    const movingShadow = shared.shadowsDirty || key.target.position.distanceToSquared(player.position) > .01;
    const shadowGap = paced ? mainlandShadowGap(!!shared.action, movingShadow) : SHADOW_MS;
    if (key.castShadow && now - shadowAt >= shadowGap) {
      if (paced) {
        shared.shadowsDirty = false;
        key.target.position.copy(player.position);
        key.position.subVectors(studioLight, center).add(player.position);
      }
      key.shadow.needsUpdate = recordKey.shadow.needsUpdate = true;
      shadowAt = now;
    }
    renderer.toneMappingExposure = exposure * (entrance?.light ?? 1);
    // The room breathes with the music: the speakers report the level, the warm lights follow it.
    const beat = animate && playing ? shared.level : 0;
    loft?.meter(beat);
    pendants.intensity = loft?.halo.visible === false ? 0 : pendantBase * (1 + 0.5 * beat);
    deskKey.intensity = deskKeyBase * (1 + 0.3 * beat);
    const continuous = playing && animate;
    if (hovered?.deck && playing !== lastPlaying) tip.textContent = label(hovered);

    // A short walk followed by a long pause is not a low frame rate.
    // Re-sample during interaction, never counting the still time in between.
    if (!paced && probeStart >= 0) {
      if (!busy && !continuous && !dragging) {
        probeStart = probeFrames = 0;
      } else if (!probeStart) probeStart = now;
      else {
        probeFrames++;
        if (now - probeStart >= 1200) {
          const studioQuality = studioProbeQuality(probeFrames * 1000 / (now - probeStart));
          probeFrames = 0;
          probeStart = now;
          if (studioQuality === 'still' && balanced) {
            slow = true;
            key.castShadow = recordKey.castShadow = false;
            host.dataset.roomQuality = 'still';
            probeStart = -1;
          } else if (studioQuality !== 'detail') {
            balanced = true;
            host.dataset.roomQuality = 'balanced';
          }
        }
      }
    }
    if (!renderFrame()) return;
    drawn = now;
    if (paced) due = frameDue(due, now, shared.smooth ? FRAME / 2 : FRAME);
    lastPlaying = playing;
    lastActive = active;
    host.dataset.roomDrawCalls = String(renderer.info.render.calls);
    host.dataset.roomTriangles = String(renderer.info.render.triangles);
    if (busy) schedule();
    else lastTime = 0;
  }

  const pollState = window.setInterval(() => {
    const { active, cam = -1 } = opts.get();
    if (active !== lastActive || cam !== camZone) start();
  }, 100);
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  const intersection = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (entry.intersectionRatio >= 0.5) seen = true;
    lastTime = 0;
    if (probeStart > 0) { probeStart = 0; probeFrames = 0; }
    if (visible) start();
    else if (!exploring) { cancelAnimationFrame(frame); frame = 0; }
  }, { threshold: [0, 0.5] });
  intersection.observe(host);
  let themeKey = '';
  const themeObserver = new MutationObserver(() => {
    const next = cssColor('--accent', '#7d97ec') + themed?.dataset.theme;
    if (next === themeKey) return;
    themeKey = next;
    readAccent();
    start();
  });
  if (themed) themeObserver.observe(themed, { attributes: true, attributeFilter: ['data-theme', 'style'] });
  const onVisibility = () => {
    lastTime = 0;
    if (probeStart > 0) { probeStart = 0; probeFrames = 0; }
    if (document.hidden) { cancelAnimationFrame(frame); frame = 0; clearInput(); }
    else start();
  };
  document.addEventListener('visibilitychange', onVisibility);
  motion.addEventListener('change', start);

  const endPress = (event: PointerEvent, cancelled: boolean) => {
    if (pianoPointers.delete(event.pointerId)) piano?.lift(event.pointerId);
    touches.delete(event.pointerId);
    if (!press || event.pointerId !== press.id) return;
    suppressClick = dragging && !cancelled;
    press = null;
    if (dragging) {
      dragging = false;
      host.classList.remove('room-dragging');
      canvas.style.cursor = 'grab';
      start();
    }
  };
  const pianoAt = (clientX: number, clientY: number) => {
    const rect = canvas.getBoundingClientRect();
    pointer.set((clientX - rect.left) / rect.width * 2 - 1, 1 - (clientY - rect.top) / rect.height * 2);
    ray.setFromCamera(pointer, camera);
    return piano?.pick(ray) ?? null;
  };
  const onDown = (event: PointerEvent) => {
    if (!loaded || event.button !== 0) return;
    if (activity === 'piano' && piano) {
      const midi = pianoAt(event.clientX, event.clientY);
      if (midi === null) return;
      pianoPointers.add(event.pointerId);
      try { canvas.setPointerCapture(event.pointerId); } catch {}
      piano.touch(event.pointerId, midi);
      event.preventDefault();
      return;
    }
    if (activity) return;
    if (exploring && event.pointerType === 'touch') {
      touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (touches.size === 2) {
        const [a, b] = [...touches.values()];
        pinchStart = Math.hypot(a.x - b.x, a.y - b.y) || 1;
        if (overview) houseView('walk');
        pinchZoom = viewZoom;
        press = null;
        dragging = false;
        suppressClick = true;
        return;
      }
    }
    if (press) return;
    suppressClick = false;
    if (overview) return;
    press = { id: event.pointerId, x: event.clientX, y: event.clientY, yaw: entrance ? yaw : yawGoal };
  };
  const onMove = (event: PointerEvent) => {
    if (!loaded) return;
    if (pianoPointers.has(event.pointerId)) {
      piano?.touch(event.pointerId, pianoAt(event.clientX, event.clientY));
      return;
    }
    if (activity) return;
    if (touches.has(event.pointerId)) {
      touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (touches.size === 2) {
        const [a, b] = [...touches.values()];
        viewZoom = THREE.MathUtils.clamp(pinchZoom * Math.hypot(a.x - b.x, a.y - b.y) / pinchStart, zoomFloor(), 4.5);
        host.dataset.roomZoom = viewZoom.toFixed(2);
        if (!focused) zoomGoal = viewZoom;
        start();
        return;
      }
    }
    if (press && event.pointerId === press.id) {
      const dx = event.clientX - press.x, dy = event.clientY - press.y;
      if (!dragging && Math.abs(dx) > 6 && Math.abs(dx) > Math.abs(dy)) {
        dragging = true;
        finishEntrance();
        canvas.setPointerCapture(event.pointerId);
        host.classList.add('room-dragging');
        setHover(null, event.clientX, event.clientY);
      }
      if (dragging) {
        yawGoal = nav.away ? press.yaw - dx * .008 : THREE.MathUtils.clamp(press.yaw - dx * 0.005, -YAW, YAW);
        start();
        return;
      }
    }
    if (event.pointerType === 'touch') return;
    hoverAt = { x: event.clientX, y: event.clientY };
    start();
  };
  const onUp = (event: PointerEvent) => endPress(event, false);
  const onCancel = (event: PointerEvent) => endPress(event, true);
  const onLeave = (event: PointerEvent) => {
    if (dragging) return;
    hoverAt = null;
    swayGoal.set(0, 0);
    setHover(null, event.clientX, event.clientY);
    start();
  };
  let tipTimer = 0;
  const onClick = (event: MouseEvent) => {
    if (!loaded) return;
    if (suppressClick) { suppressClick = false; return; }
    if (activity) return;
    if (overview === 'roof') { houseView('plan'); return; }
    if (entrance) { finishEntrance(); start(); return; }
    place();
    const target = pickAt(event.clientX, event.clientY);
    if (exploring) {
      const high = overview === 'upper' || (!overview && nav.upstairs);
      const ground = !target && nav.pick(ray.ray.origin, ray.ray.direction, high);
      if (target || ground) walkTo(target, ground || undefined, !!ground && high && ground[1] <= STAIR.z0);
      return;
    }
    let note = '';
    if (target?.use) { note = target.use() || label(target); start(); }
    else focus(target && target !== focused ? target : null);
    const touch = (event as PointerEvent).pointerType === 'touch';
    if (touch || target?.deck || note) {
      showTip(note || (target?.deck ? label(target) : target?.label ?? ''), event.clientX, event.clientY);
      clearTimeout(tipTimer);
      if (touch) tipTimer = window.setTimeout(() => tip.classList.remove('on'), 1800);
    }
  };
  const onSway = (event: PointerEvent) => {
    if (event.pointerType !== 'mouse' || !loaded || !visible || exploring || slow || motion.matches) return;
    const box = host.getBoundingClientRect();
    const x = THREE.MathUtils.clamp((event.clientX - box.left - box.width / 2) / innerWidth, -0.5, 0.5);
    const y = THREE.MathUtils.clamp((event.clientY - box.top - box.height / 2) / innerHeight, -0.5, 0.5);
    swayGoal.set(-x * SWAY[0] * 2, y * SWAY[1] * 2);
    start();
  };
  canvas.addEventListener('pointermove', onSway, { passive: true });
  const onKey = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && focused && !exploring) focus(null);
  };
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onCancel);
  canvas.addEventListener('lostpointercapture', onUp);
  canvas.addEventListener('pointerleave', onLeave);
  canvas.addEventListener('pointerenter', readAccent);
  canvas.addEventListener('click', onClick);
  window.addEventListener('keydown', onKey);

  function release(object: THREE.Object3D) {
    const materials = new Set<THREE.Material>();
    const textures = new Set<THREE.Texture>();
    object.traverse((node) => {
      if (!(node instanceof THREE.Mesh || node instanceof THREE.Sprite)) return;
      if (node instanceof THREE.InstancedMesh) node.dispose();
      if (node instanceof THREE.Mesh) node.geometry.dispose();
      for (const material of Array.isArray(node.material) ? node.material : [node.material]) materials.add(material);
    });
    materials.forEach((material) => {
      for (const value of Object.values(material)) if (value instanceof THREE.Texture) textures.add(value);
      material.dispose();
    });
    textures.forEach((texture) => {
      if (texture.image instanceof ImageBitmap) texture.image.close();
      texture.dispose();
    });
  }

  function batch(root: THREE.Object3D, boundaries: Set<THREE.Object3D>) {
    const discarded = new Set<THREE.BufferGeometry>();
    for (const group of [root, ...boundaries]) {
      const inverse = group.matrixWorld.clone().invert();
      const batches = new Map<string, { material: THREE.Material; meshes: THREE.Mesh[] }>();
      const visit = (node: THREE.Object3D) => {
        if (!node.visible || (node !== group && boundaries.has(node))) return;
        if (node !== group && node instanceof THREE.Mesh && !Array.isArray(node.material) && node.children.length === 0) {
          const geometry = node.geometry;
          const signature = Object.keys(geometry.attributes).map((name) => {
            const attribute = geometry.getAttribute(name);
            return `${name}:${attribute.itemSize}:${attribute.normalized}`;
          }).sort().join(',');
          const key = `${node.material.uuid}:${signature}`;
          if (!batches.has(key)) batches.set(key, { material: node.material, meshes: [] });
          batches.get(key)!.meshes.push(node);
        }
        node.children.forEach(visit);
      };
      visit(group);
      for (const { material, meshes } of batches.values()) {
        if (meshes.length < 2) continue;
        const indexed = meshes.every((mesh) => mesh.geometry.index !== null);
        const pieces = meshes.map((mesh) => {
          const geometry = !indexed && mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
          for (const name of ['position', 'normal', 'tangent']) {
            const attribute = geometry.getAttribute(name);
            if (!attribute || attribute.array instanceof Float32Array) continue;
            const values = new Float32Array(attribute.count * attribute.itemSize);
            for (let i = 0; i < attribute.count; i++) {
              for (let k = 0; k < attribute.itemSize; k++) values[i * attribute.itemSize + k] = attribute.getComponent(i, k);
            }
            geometry.setAttribute(name, new THREE.BufferAttribute(values, attribute.itemSize));
          }
          geometry.applyMatrix4(inverse.clone().multiply(mesh.matrixWorld));
          return geometry;
        });
        const geometry = mergeGeometries(pieces);
        pieces.forEach((piece) => piece.dispose());
        if (!geometry) continue;
        const merged = new THREE.Mesh(geometry, material);
        merged.name = `${group.name}_static`;
        group.add(merged);
        meshes.forEach((mesh) => {
          discarded.add(mesh.geometry);
          mesh.removeFromParent();
        });
      }
    }
    return discarded;
  }

  Promise.allSettled([
      loadModel('studio-room.glb'),
      loadModel('studio-shell.glb'),
      loadModel('courtyard.glb'),
      loadModel('adele-30.glb').catch((error) => { console.error('Vinyl set:', error); return null; }),
      // Props in their own files (scripts/prepare-props.sh): a new prop does not need a new export of the room.
      ...['nj81-kana.glb', 'pegboard.glb', 'studio-decor.glb'].map((file) => loadModel(file).catch((error) => { console.error('Studio prop:', error); return null; })),
    ])
    .then(async (results) => {
      const [gltf, shell, villa, vinyl, keyboard, pegboard, decor] = results.map((result) => result.status === 'fulfilled' ? result.value : null);
      // Settle every request before releasing: optional models can finish after the studio fails or is disposed.
      if (disposed || !gltf || !shell || !villa) {
        for (const loaded of [gltf, shell, villa, vinyl, keyboard, pegboard, decor]) if (loaded) release(loaded.scene);
        if (!disposed) for (const result of results.slice(0, 3)) if (result.status === 'rejected') throw result.reason;
        return;
      }
      opts.onProgress?.(52, 'Building the studio');
      architecture = villa.scene;
      architecture.visible = false;
      world.add(architecture);
      model = gltf.scene;
      const required = ['studio_desk', 'turntable', 'vinyl_record', 'tonearm', 'lg_screen'];
      if (required.some((name) => !model!.getObjectByName(name))) throw new Error('Room asset is missing interaction targets');
      // ponytail: the old NJ81 stays in studio-room.glb and is emptied here. Delete it from the room source at the next room export.
      const nj81 = model.getObjectByName('nj81');
      if (keyboard && nj81) {
        model.updateMatrixWorld(true);
        const was = new THREE.Box3().setFromObject(nj81);
        nj81.clear();
        nj81.add(keyboard.scene);
        nj81.updateMatrixWorld(true);
        const now = new THREE.Box3().setFromObject(keyboard.scene);
        // Same centre and the same desk height as the keyboard that it replaces.
        const shift = was.getCenter(new THREE.Vector3()).sub(now.getCenter(new THREE.Vector3())).setY(was.min.y - now.min.y);
        keyboard.scene.position.copy(nj81.worldToLocal(shift.add(nj81.getWorldPosition(new THREE.Vector3()))));
      }
      if (pegboard) {
        pegboard.scene.name = 'pegboard';
        pegboard.scene.position.copy(PEGBOARD);
        model.add(pegboard.scene);
      }
      // The decor is modelled in room coordinates (scripts/blender/decor.py).
      if (decor) model.add(decor.scene);
      world.add(model);
      const parts = (name: string) => ITEMS.find(([key]) => key === name)?.[5] ?? [];
      const floor = fitStudio(model, shell.scene, parts);
      loft = furnishLoft(model, floor);
      model.updateMatrixWorld(true);
      bounds.setFromObject(model);
      bounds.getCenter(center);
      look.copy(center);
      lookGoal.copy(center);

      const footprint = new THREE.Box3(), rects: Rect[] = [];
      function collectFootprints(node: THREE.Object3D) {
        if (node === shell!.scene || node === floor || !node.visible) return;
        if (node instanceof THREE.Mesh) {
          if (!node.geometry.boundingBox) node.geometry.computeBoundingBox();
          footprint.copy(node.geometry.boundingBox!).applyMatrix4(node.matrixWorld);
          const w = footprint.max.x - footprint.min.x, d = footprint.max.z - footprint.min.z;
          if (footprint.min.y <= FLOOR + 0.95 && footprint.max.y >= FLOOR + 0.085 && w * d >= 0.0009) {
            rects.push({ x0: footprint.min.x, z0: footprint.min.z, x1: footprint.max.x, z1: footprint.max.z });
          }
        }
        node.children.forEach(collectFootprints);
      }
      collectFootprints(model);

      const footprints: THREE.BufferGeometry[] = [];
      for (const name of [...OCCLUDERS, 'home_lab_rack', 'Cube005', 'Cube075', 'Cylinder002', 'Plane007']) {
        const object = model.getObjectByName(name);
        if (!object) continue;
        const box = new THREE.Box3().setFromObject(object);
        const x0 = Math.max(ROOM.x0 - 0.03, box.min.x - 0.12), x1 = Math.min(ROOM.x1 + 0.03, box.max.x + 0.12);
        const z0 = Math.max(ROOM.z0 - 0.03, box.min.z - 0.12), z1 = Math.min(ROOM.z1 + 0.03, box.max.z + 0.12);
        const x = (x0 + x1) / 2, z = (z0 + z1) / 2;
        if (x1 > x0 && z1 > z0) footprints.push(new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2).translate(x, FLOOR + 0.012, z));
      }
      const grounding = footprints.length ? mergeGeometries(footprints) : null;
      footprints.forEach((geometry) => geometry.dispose());
      const contact = grounding ? new THREE.Mesh(grounding, new THREE.MeshBasicMaterial({ map: blobTexture, transparent: true, opacity: 0.65, depthWrite: false })) : null;
      if (contact) {
        contact.raycast = () => {};
        world.add(contact);
      }
      const practical = (light: THREE.PointLight | THREE.SpotLight, names: string[], pull: number, lift = 0) => {
        const box = new THREE.Box3();
        for (const name of names) {
          const object = model!.getObjectByName(name);
          if (object) box.union(new THREE.Box3().setFromObject(object));
        }
        if (box.isEmpty()) { light.visible = false; return; }
        box.getCenter(light.position);
        if (light instanceof THREE.SpotLight) light.target.position.copy(light.position);
        light.position.lerp(center, pull).y += lift;
      };
      pendants.position.set(-2.54, 1.56, .45);
      practical(screenGlow, ['Plane002'], 0.22);
      practical(deskGlow, ['lg_screen', 'skydimo_wall_glow'], 0.2);
      practical(deskKey, ['studio_desk'], 0.12, 0.95);
      recordKey.position.set(1.62, 2.63, -0.30);
      recordKey.target.position.set(3.12, 1.04, 0.69);

      for (const [name, , , , , parts] of ITEMS) {
        const nodes = (parts ?? []).map((part) => model!.getObjectByName(part)).filter((node): node is THREE.Object3D => !!node);
        if (!nodes.length) continue;
        const group = new THREE.Group();
        group.name = name;
        (nodes[0].parent ?? model).add(group);
        nodes.forEach((node) => group.attach(node));
      }
      if (vinyl) {
        vinyl.scene.name = 'vinyl_set';
        model.add(vinyl.scene);
      }
      const featureTargets: FeatureTarget[] = [], kept = new Set<THREE.Object3D>();
      const ctx: RoomContext = context = {
        host, stage, screen, scene, world, model: gltf.scene, get camera() { return view(); }, renderer, base: baseUrl, accent, player,
        works: opts.works ?? [], links: opts.links ?? [], shared, isLight,
        still: () => motion.matches || (slow && !nav.away),
        start,
        walkTo: (object) => { const target = targets.find((entry) => entry.object === object); if (target && exploring) walkTo(target); },
        carry: (on) => { carrying = on; start(); return carrier; },
        gesture: (name) => { if (exploring && rig?.trigger(name)) start(); },
        // data-room-reach counts the arm motions that started, for the checks.
        reach: (side) => { if (side !== null && reachHold === null) host.dataset.roomReach = String(++reaches); reachHold = side; start(); },
        addTarget: (extra) => {
          if (!loaded && !preparing) { featureTargets.push(extra); return; }
          const box = new THREE.Box3().setFromObject(extra.object);
          targets.push({ object: extra.object, meshes: [], box, label: extra.label, detail: extra.detail ?? '', kind: 'gear', rect: { x0: box.min.x, z0: box.min.z, x1: box.max.x, z1: box.max.z }, zone: -1, deck: false, loose: true, play: true, glow: 0, off: false, dirty: false, materials: [], use: extra.use, hover: extra.hover, actionText: extra.action, gesture: extra.gesture, mainland: extra.mainland, at: extra.at, card: extra.card });
          goto.add(new Option(extra.label, String(targets.length - 1)), [...goto.options].find((option) => option.value && option.parentElement === goto && option.text.localeCompare(extra.label) > 0) ?? null);
          // A still room draws no frames: wake it so a visitor already standing at the new target sees its prompt.
          start();
        },
        removeTarget: (object) => {
          const index = targets.findIndex((target) => target.play && target.object === object);
          if (index < 0) return;
          const [gone] = targets.splice(index, 1);
          // A Go-to entry holds the index of its target.
          for (const option of [...goto.options]) {
            if (option.value && Number(option.value) === index) option.remove();
            else if (Number(option.value) > index) option.value = String(Number(option.value) - 1);
          }
          if (routeTarget === gone) { stopTourWalk(); routeTarget = null; nav.cancel(); }
          if (near === gone) near = null;
          if (pinned === gone) pinned = null;
          start();
        },
        travel: (surface, x, z) => {
          if ((surface && !exploring) || !nav.travel(surface, x, z)) return false;
          stopTourWalk();
          if (surface) vinylGuide.close(false);
          pinned = near = routeTarget = null;
          hideCard();
          setHover(null, 0, 0);
          standY = nav.height();
          look.copy(lookGoal.set(x, standY + 0.9, z));
          key.castShadow = recordKey.castShadow = !surface && !slow && renderer.shadowMap.enabled;
          key.position.copy(studioLight);
          key.target.position.copy(center);
          momentum.set(0, 0);
          if (probeStart > 0) probeStart = probeFrames = 0;
          shadowAt = -Infinity;
          if (surface) {
            quality.enter(slow || !parallel, handheld.matches);
            yawGoal = yaw = .53;
            facing.set(.82, -.57).normalize();
            heading = Math.atan2(facing.x, facing.y);
          } else {
            delete stage.dataset.rpgTier;
            yaw = yawGoal = 0;
          }
          readAccent();
          rooms.hidden = rooms.disabled = !!surface;
          for (const option of goto.options) if (option.value && option.parentElement === goto) option.hidden = option.disabled = !here(targets[Number(option.value)]);
          host.dataset.roomZone = surface ? 'mainland' : 'island';
          stage.dataset.worldPlace = surface ? 'quarter' : 'studio';
          zoomBy(1);
          return true;
        },
        home: () => nav.home,
        nav, hideCard, clearInput,
        arrive: () => { if (routeTarget) arrive(routeTarget); },
        spawn: (x, z) => {
          if (!exploring || seat || nav.routing || nav.x !== enteredAt[0] || nav.z !== enteredAt[1] || !nav.warp(x, z)) return false;
          standY = nav.height();
          look.copy(lookGoal.set(x, standY + 0.9, z));
          start();
          return true;
        },
        keep: (object) => { kept.add(object); },
        showCard: (title, text) => { if (exploring) showNote(title, text); },
        reportVinyl: (state) => opts.onVinyl?.(state),
      };
      if (!shell.scene.getObjectByName('vinyl_wall_mount')) throw new Error('The studio shell is missing the record display mount');
      features = FEATURES.flatMap((make) => {
        try { return [make(ctx)]; } catch (error) { console.error('Studio feature:', error); return []; }
      });
      model.updateMatrixWorld(true);
      for (const extra of featureTargets) extra.object.userData.roomLabel = extra.label;
      const labelled = ITEMS.map(([name, text]) => {
        const object = model!.getObjectByName(name);
        if (object) object.userData.roomLabel = text;
        return object;
      });

      opts.onProgress?.(58, 'Placing the instruments');
      await nextPaint();
      if (disposed) return;
      const replaced = new Set<THREE.Material>();
      const build = (object: THREE.Object3D, name: string, text: string, zone: number, detail: string, kind: Kind) => {
        const target: Target = { object, meshes: [], box: new THREE.Box3(), label: text, detail, kind, rect: { x0: 0, z0: 0, x1: 0, z1: 0 }, zone, deck: kind === 'deck', loose: false, glow: 0, off: false, dirty: false, materials: [] };
        const copies = new Map<string, THREE.Material>();
        const visit = (child: THREE.Object3D) => {
          if (child !== object && child.userData.roomLabel) return;
          child.children.forEach(visit);
          if (!(child instanceof THREE.Mesh)) return;
          const materials = (Array.isArray(child.material) ? child.material : [child.material]).map((material) => {
            if (copies.has(material.uuid)) return copies.get(material.uuid)!;
            const copy = material.clone();
            replaced.add(material);
            copies.set(material.uuid, copy);
            if (copy instanceof THREE.MeshStandardMaterial) {
              if (name === 'room_shelves' && copy.name === 'Material.013') copy.color.setHex(0x744532);
              const entry = { material: copy, color: copy.emissive.clone() };
              target.materials.push(entry);
            }
            return copy;
          });
          child.material = Array.isArray(child.material) ? materials : materials[0];
        };
        visit(object);
        const spec = SEATS[name];
        const cushion = spec && model!.getObjectByName(spec[0]), rest = spec && model!.getObjectByName(spec[1]);
        if (cushion && rest) {
          const box = new THREE.Box3().setFromObject(cushion), middle = box.getCenter(new THREE.Vector3());
          const back = new THREE.Box3().setFromObject(rest).getCenter(new THREE.Vector3());
          target.seat = { x: middle.x, z: middle.z, y: box.max.y, heading: Math.atan2(middle.x - back.x, middle.z - back.z), activities: spec[2] };
        }
        targets.push(target);
        return target;
      };
      ITEMS.forEach(([name, text, zone, detail, kind], index) => {
        const object = labelled[index];
        if (object) build(object, name, text, zone, detail, kind);
      });
      for (const extra of featureTargets) {
        const target = targets.find((entry) => entry.object === extra.object) ?? build(extra.object, extra.object.name, extra.label, extra.zone ?? -1, extra.detail ?? '', 'gear');
        target.use = extra.use;
        target.hover = extra.hover;
        target.actionText = extra.action;
        target.gesture = extra.gesture;
      }
      chair = targets.find((target) => target.object.name === 'studio_chair' && target.seat);
      tv = targets.find((target) => target.object.name === 'Plane002');
      const keylab = model.getObjectByName('keylab_essential_88_mk3');
      if (keylab) piano = createPiano(keylab, accent, onPiano);
      lid = model.getObjectByName('msi_display_lid');
      if (lid) { lidOpen.copy(lid.quaternion); lidY = lid.position.y; }
      const panel = model.getObjectByName('lg_screen');
      if (panel) screenBox.setFromObject(panel);

      const boundaries = new Set<THREE.Object3D>([...targets.map((target) => target.object), ...(piano?.nodes ?? []), ...kept]);
      for (const name of [...ANIMATED, ...OCCLUDERS, ...WALLS, 'lg_screen', 'game_room_architecture', floor.name]) {
        const object = model.getObjectByName(name);
        if (object) boundaries.add(object);
      }
      boundaries.add(loft.halo);
      boundaries.add(loft.bars);
      const discarded = batch(model, boundaries);
      const retained = new Set<THREE.BufferGeometry>();
      const retainedMaterials = new Set<THREE.Material>();
      model.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        retained.add(object.geometry);
        for (const material of Array.isArray(object.material) ? object.material : [object.material]) retainedMaterials.add(material);
      });
      discarded.forEach((geometry) => { if (!retained.has(geometry)) geometry.dispose(); });
      replaced.forEach((material) => { if (!retainedMaterials.has(material)) material.dispose(); });

      for (const name of OCCLUDERS) {
        const object = model.getObjectByName(name);
        if (object && !object.userData.roomLabel) targets.push({ object, meshes: [], box: new THREE.Box3(), label: '', detail: '', kind: 'solid', rect: { x0: 0, z0: 0, x1: 0, z1: 0 }, zone: -1, deck: false, loose: false, glow: 0, off: false, dirty: false, materials: [] });
      }
      model.updateMatrixWorld(true);
      const piece = new THREE.Box3();
      for (const target of targets) {
        const collect = (node: THREE.Object3D) => {
          if (node !== target.object && node.userData.roomLabel) return;
          if (node instanceof THREE.InstancedMesh) {
            node.computeBoundingBox();
            target.meshes.push(node);
            target.box.union(piece.copy(node.boundingBox!).applyMatrix4(node.matrixWorld));
          } else if (node instanceof THREE.Mesh) {
            if (!node.geometry.boundingBox) node.geometry.computeBoundingBox();
            target.meshes.push(node);
            target.box.union(piece.copy(node.geometry.boundingBox!).applyMatrix4(node.matrixWorld));
          }
          node.children.forEach(collect);
        };
        collect(target.object);
        target.rect = { x0: target.box.min.x, z0: target.box.min.z, x1: target.box.max.x, z1: target.box.max.z };
        const size = target.box.getSize(new THREE.Vector3());
        target.loose = target.deck || (!!target.label && Math.max(size.x, size.y, size.z) < 0.16);
      }

      const glowing = new Set<THREE.MeshStandardMaterial>();
      model.traverse((node) => {
        if (!(node instanceof THREE.Mesh)) return;
        for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
          if (material instanceof THREE.MeshStandardMaterial && material.emissive.getHex() !== 0) glowing.add(material);
        }
      });
      glowing.forEach((material) => { material.emissiveIntensity = Math.min(material.emissiveIntensity * 1.4, 2); });
      const tvEntry = tv?.materials.find(({ material }) => material.emissiveMap);
      if (tvEntry) tvScreen = { material: tvEntry.material, map: tvEntry.material.emissiveMap, intensity: tvEntry.material.emissiveIntensity };
      tv?.object.traverse((node) => {
        if (node instanceof THREE.Mesh && [node.material].flat().includes(tvEntry?.material)) tvCorners = glassCorners(node);
      });
      host.dataset.roomTv = 'off';
      targets.map((target, index) => [target.label, index] as const).filter(([text]) => text).sort(([a], [b]) => a.localeCompare(b)).forEach(([text, index]) => goto.add(new Option(text, String(index))));

      nav.build(rects);
      player.position.set(nav.x, FLOOR, nav.z);
      syncEnter();
      features.forEach((feature) => feature.ready?.());
      applyFinishes = createStudioFinishes(model);
      readAccent();

      const ceiling = shell.scene.getObjectByName('studio_ceiling');
      if (ceiling) ceiling.visible = false;
      model.traverse((node) => {
        if (!(node instanceof THREE.Mesh)) return;
        node.receiveShadow = true;
        // A see-through glow plane must not put a solid shadow on the wall.
        node.castShadow = node.parent !== ceiling && !(Array.isArray(node.material) ? node.material : [node.material]).some((material) => material.transparent);
      });
      const reach = bounds.getBoundingSphere(new THREE.Sphere()).radius;
      key.target.position.copy(center);
      key.position.copy(center).add(KEY.clone().setLength(reach * 2));
      studioLight.copy(key.position);
      Object.assign(key.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 0.1, far: reach * 4 });
      key.shadow.camera.updateProjectionMatrix();

      // Character, navigation and house must all exist before Walk is enabled.
      // Keep the normal render loop asleep until the warmed, fully furnished
      // room is presented. The optional assembly animation is a replay now.
      opts.onProgress?.(63, 'Preparing the character');
      await character;
      if (disposed) return;
      if (!nav.ready || !joints.body) throw new Error('Studio entry is unavailable');
      preparing = true;
      resize();
      await nextPaint();
      if (disposed) return;
      opts.onProgress?.(68, 'Building the house');
      house = buildHouse(ctx, loft.glass, architecture);
      buildEnvironment();
      readAccent();
      renderer.toneMappingExposure = exposure;
      // Walk uses different lights and a different projection. A shader warmup
      // of the embedded room alone still stalls the very first walk. Fit a
      // low-pixel, real walk draw behind the placeholder without entering play,
      // changing focus, starting audio, opening the RPG or moving the character.
      const walking = camera.clone();
      walking.zoom = 1;
      walking.updateProjectionMatrix();
      house.show('', false, walking.position);
      house.frame(performance.now(), false);
      key.shadow.needsUpdate = recordKey.shadow.needsUpdate = true;
      opts.onProgress?.(74, 'Warming up Walk');
      await nextPaint();
      if (disposed) return;
      await renderer.compileAsync(scene, walking);
      if (disposed) return;
      renderer.setDrawingBufferSize(160, 120, 1);
      renderer.render(scene, walking);
      await presented(renderer.getContext(), () => disposed);
      if (disposed) return;
      // Test *settled* Walk frames, never shader compilation or network time.
      // A slow software renderer can queue seconds of full-screen work before
      // the regular moving-frame probe has any samples. Give it an earlier,
      // intermediate pixel budget. Only start *Walk* in the emergency
      // budget if even a tiny warmed frame consistently takes over 250ms.
      let fastest = Infinity;
      for (let sample = 0; sample < 2; sample++) {
        const before = performance.now();
        renderer.render(scene, walking);
        await presented(renderer.getContext(), () => disposed);
        if (disposed) return;
        fastest = Math.min(fastest, performance.now() - before);
        if (fastest < 64 || graphicsPaused || slow) break;
        if (sample === 1) {
          balanced = true;
          if (fastest > 250) walkLimit = 320;
          host.dataset.roomQuality = 'balanced';
        }
      }
      house.home.visible = false;
      // Set initial LED, lyric, speaker and prop states once, rather than
      // scheduling a burst of animated catch-up frames during the reveal.
      for (const feature of features) feature.frame?.({
        now: performance.now(), dt: 0, animate: false, playing: false,
        active: opts.get().active, exploring: false, activity: null,
      });

      opts.onProgress?.(87, 'Lighting the studio');
      resize();
      await renderer.compileAsync(scene, view());
      if (disposed) return;
      await nextPaint();
      if (disposed) return;
      opts.onProgress?.(94, 'Drawing the room');
      key.shadow.needsUpdate = recordKey.shadow.needsUpdate = true;
      if (!renderFrame()) throw new Error('Studio frame unavailable');
      await presented(renderer.getContext(), () => disposed);
      if (disposed) return;
      if (graphicsPaused || renderer.getContext().isContextLost()) throw new Error('Studio graphics interrupted');

      prepareEntrance = () => createEntrance(floor, gltf.scene, contact);
      preparing = false;
      loaded = true;
      canvas.style.cursor = 'grab';
      host.dataset.roomBuild = 'complete';
      host.dataset.roomState = 'ready';
      syncEnter();
      if (status === document.activeElement && !enter.hidden) enter.focus({ preventScroll: true });
      status.remove();
      host.dataset.roomDrawCalls = String(renderer.info.render.calls);
      host.dataset.roomTriangles = String(renderer.info.render.triangles);
      shadowAt = performance.now();
      opts.onReady?.();
      roamTimer = window.setTimeout(roam, 9000);
    })
    .catch((error: Error) => {
      if (disposed || error.name === 'AbortError') return;
      host.dataset.roomState = 'error';
      status.textContent = 'The 3D studio could not load.';
      console.error('Studio room:', error);
      opts.onReady?.();
    });
  resize();

  return {
    deck: () => shared.deck,
    replay() {
      if (disposed || !loaded || exploring || !prepareEntrance || slow || motion.matches) return;
      finishEntrance();
      focus(null);
      camZone = -1;
      frameZone(-1);
      look.copy(lookGoal);
      entrance = prepareEntrance();
      host.dataset.roomBuild = entrance.stage;
      seen = true;
      lastTime = 0;
      start();
    },
    dispose() {
      exitExplore();
      disposed = true;
      loader.manager.abort();
      observer.disconnect();
      intersection.disconnect();
      themeObserver.disconnect();
      cancelAnimationFrame(frame);
      clearInterval(pollState);
      clearTimeout(tipTimer);
      clearTimeout(roamTimer);
      motion.removeEventListener('change', start);
      document.removeEventListener('visibilitychange', onVisibility);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      canvas.removeEventListener('webglcontextrestored', onContextRestored);
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onCancel);
      canvas.removeEventListener('lostpointercapture', onUp);
      canvas.removeEventListener('pointerleave', onLeave);
      canvas.removeEventListener('pointerenter', readAccent);
      canvas.removeEventListener('click', onClick);
      window.removeEventListener('keydown', onKey);
      canvas.removeEventListener('pointermove', onSway);
      STICK_EVENTS.forEach((type) => stickPad.removeEventListener(type, onStick as EventListener));
      stage.removeEventListener('click', onStageClick);
      goto.removeEventListener('change', onGoto);
      stage.removeEventListener('wheel', onWheel);
      enter.removeEventListener('click', onWalkEntry);
      rpg.dispose();
      features.forEach((feature) => feature.dispose?.());
      features = [];
      piano?.dispose();
      movie.dispose();
      release(scene);
      environment?.dispose();
      recordKey.map?.dispose();
      renderer.dispose();
      // dispose() frees the resources but keeps the WebGL context until the canvas is collected. A browser allows few contexts.
      renderer.forceContextLoss();
      canvas.remove(); status.remove(); tip.remove(); enter.remove(); tour.remove(); play.remove(); recovery.remove(); stage.remove();
    },
  };
}
