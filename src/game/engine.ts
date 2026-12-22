import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { audio } from './audio';
import { BAIT_BY_ID, BOAT_BY_ID, FISH_BY_ID, LINE_BY_ID, REEL_BY_ID, ROD_BY_ID } from './catalogData';
import { getTargetFishPreview, rollFishCatch } from './saveAndFish';
import {
  BoatRig,
  BuiltWorld,
  FirstPersonRig,
  HouseInteriorRig,
  LureRig,
  PlayerRig,
  TreeInstanceRecord,
  WORLD_UNIT,
  buildBeastRig,
  buildBoatRig,
  buildFirstPersonRig,
  buildHouseInterior3D,
  buildLureRig,
  buildPlayerRig,
  buildSeaDevilRig,
  buildWorld3D,
  createWorldLabelSprite,
  detectSoftwareGl,
  getWalkSurfaceY,
} from './threeSceneBuilder';
import {
  TILE,
  TopDownWorld,
  WorldProp,
  generateTopDownWorld,
  isWalkableTile,
  isWaterTile,
} from './topDownWorld';
import {
  BaitSpec,
  BoatSpec,
  CaughtFish,
  Country,
  DepthZone,
  FishSpecies,
  FishingPhase,
  GroundTile,
  HudSnapshot,
  LineSpec,
  ReelSpec,
  RetrieveStyle,
  RodSpec,
  SaveData,
  WaterBody,
  WeatherKind,
} from './types';

export interface EngineCallbacks {
  onHudUpdate: (hud: HudSnapshot) => void;
  onFishCaught: (species: FishSpecies, caught: CaughtFish) => void;
  onFishEscaped: (reason: string) => void;
  onLineSnap: (lineId: string) => void;
  onRodBreak: (rodId: string) => void;
  onReelBreak: (reelId: string) => void;
  onBaitConsumed: (baitId: string) => void;
  onDigWorms: () => void;
  onChopWood: (amount: number) => void;
  onOpenMarket: () => void;
  onOpenTackle: () => void;
  onOpenAtlas: () => void;
  onOpenHouse: () => void;
  onBeastAttack: () => void;
  onSeaDevilAttack: () => void;
  onTimeSave: (day: number, timeOfDay: number) => void;
  onSleepComplete: () => void;
  onTransitionFade: (alpha: number, caption: string) => void;
}

interface Ripple3D {
  mesh: THREE.Mesh;
  age: number;
  maxAge: number;
  baseScale: number;
}

interface Drop3D {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  maxAge: number;
}

interface BeastEntity {
  mesh: THREE.Group;
  wx: number;
  wy: number;
  hitCd: number;
}

const _v3a = new THREE.Vector3();
const _v3b = new THREE.Vector3();
const _v3c = new THREE.Vector3();
const _v3d = new THREE.Vector3();
const _camTarget = new THREE.Vector3();
const _camDesired = new THREE.Vector3();
const _dummy = new THREE.Object3D();
const _skyDay = new THREE.Color();
const _skySunset = new THREE.Color();
const _skyNight = new THREE.Color();
const _skyOut = new THREE.Color();
const _sunColor = new THREE.Color();
const _hemiSky = new THREE.Color();
const _hemiGround = new THREE.Color();
const _waterPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

const LINE_SEGMENTS = 18;

export class QuietWatersEngine {
  private canvas: HTMLCanvasElement;
  private callbacks: EngineCallbacks;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private sunLight: THREE.DirectionalLight;
  private rimLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private fog: THREE.FogExp2;
  private isSoftwareGl: boolean;
  private maxAnisotropy: number;

  private builtWorld: BuiltWorld | null = null;
  private playerRig: PlayerRig;
  private fpRig: FirstPersonRig;
  private boatRig: BoatRig;
  private houseInterior: HouseInteriorRig;
  private lureRig: LureRig;
  private spinIdleTimer = 0;
  private isPointerLocked = false;
  private fishingLine: THREE.Line;
  private linePositions: Float32Array;
  private jumpFishMesh: THREE.Mesh;
  private seaDevilMesh: THREE.Group;
  private weatherPoints: THREE.Points;
  private weatherGeo: THREE.BufferGeometry;
  private weatherMat: THREE.PointsMaterial;
  private weatherPositions: Float32Array;
  private rippleGeo: THREE.RingGeometry;
  private rippleMat: THREE.MeshBasicMaterial;
  private dropGeo: THREE.BoxGeometry;
  private splashMat: THREE.MeshBasicMaterial;
  private chipMat: THREE.MeshBasicMaterial;
  private raycaster = new THREE.Raycaster();
  private ndc = new THREE.Vector2();

  private ripples: Ripple3D[] = [];
  private drops: Drop3D[] = [];
  private beasts: BeastEntity[] = [];
  private shakingTrees = new Map<TreeInstanceRecord, number>();
  private jumpFish: { x: number; y: number; sx: number; sy: number; t: number } | null = null;

  private rafId = 0;
  private lastTime = 0;
  private elapsed = 0;
  private hudTimer = 0;
  private timeSaveTimer = 0;
  private ambientSplashTimer = 3.5;
  private reelTickTimer = 0;
  private destroyed = false;

  private world!: TopDownWorld;
  private water!: WaterBody;
  private country!: Country;
  private save!: SaveData;

  private titleMode = true;
  private paused = false;
  private day = 1;
  private timeOfDay = 0.34;
  private weather: WeatherKind = 'clear';
  private toolMode: 'rod' | 'axe' = 'rod';
  private cameraMode: 'first_person' | 'third_person' = 'first_person';
  private lastHouseStage = -1;

  // Physics position (world px) + velocity for smooth weighty movement
  private px = 0;
  private py = 0;
  private vx = 0;
  private vy = 0;
  private playerYaw = Math.PI;
  private walkAnim = 0;
  private moving = false;
  private chopAnimTimer = 0;
  private nearSpot: HudSnapshot['nearSpot'] = 'none';
  private nearTreeRef: WorldProp | null = null;
  private wormCooldown = 0;
  private playerHp = 100;
  private beastSpawnTimer = 4;

  // Boat physics
  private inBoat = false;
  private boatX = 0;
  private boatY = 0;
  private boatVx = 0;
  private boatVy = 0;
  private boatYaw = Math.PI;
  private boatWakeTimer = 0;
  private canDisembark = false;

  // Input & camera look
  private keys = new Set<string>();
  private virtualInput = { left: false, right: false, up: false, down: false, action: false };
  private virtualVecX = 0;
  private virtualVecY = 0;
  private cameraYaw = 0.0; // radians (0 = looking toward -Z)
  private cameraPitch = -0.14; // slightly downward in 1st person so water & rod sit nicely in frame
  private cameraDist = 13.5;
  private camOrbitPointerId: number | null = null;
  private camOrbitLastX = 0;
  private camOrbitLastY = 0;
  private camOrbitStartX = 0;
  private camOrbitStartY = 0;
  private camOrbitMoved = false;
  private aimX = 0;
  private aimY = 1;
  private hasManualWaterAim = false;
  private manualAimX = 0;
  private manualAimY = 0;
  private lmbDown = false;

  // Fishing state machine
  private fishingPhase: FishingPhase = 'idle';
  private castPower = 0;
  private castDir = 1;
  private castFlightT = 0;
  private bobStartX = 0;
  private bobStartY = 0;
  private bobTargetX = 0;
  private bobTargetY = 0;
  private bobX = 0;
  private bobY = 0;
  private bobDip = 0;
  private waitTimer = 0;
  private nibbleCount = 0;
  private biteWindow = 0;
  private resultTimer = 0;
  private tension = 0;
  private fishProgress = 0;
  private fishPulling = false;
  private surgeTimer = 0;
  private hookedSpecies: FishSpecies | null = null;
  private hookedCatch: CaughtFish | null = null;
  private rodLoad = 0;
  private reelLoad = 0;
  private lineLoad = 0;
  private weakestPart: 'line' | 'rod' | 'reel' = 'line';
  private retrieveSpeed = 12;
  private retrieveProgress = 1;
  private retrieveStyle: RetrieveStyle = 'none';
  private lureDepthM = 1.2;
  private floatDepthM = 1.2;
  private didTwitchThisCast = false;

  // Notice banner (shown on BOTH mobile & desktop!)
  private noticeText = '';
  private noticeTimer = 0;

  // Sea devil
  private seaDevilAttackTimer = 0;
  private seaDevilCooldown = 0;
  private seaDevilActive = false;

  // Expressive fishing & tool animation state
  private castWhipTimer = 0;
  private castWhipPower = 0.6;
  private twitchKickTimer = 0;
  private reelCrankAngle = 0;

  // 3D House Interior & Sleep Animation State
  private houseSceneState: 'none' | 'entering' | 'inside' | 'sleeping' | 'waking' | 'exiting' = 'none';
  private houseAnimT = 0;
  private houseSavedFade = 0;
  private housePosX = 0;
  private housePosZ = 2.4;
  private nearHouseSpot: 'none' | 'bed' | 'door' | 'workbench' = 'none';
  private savedOutdoorYaw = 0;

  constructor(canvas: HTMLCanvasElement, callbacks: EngineCallbacks) {
    this.canvas = canvas;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareGl();

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.14;
    const dprCap = window.innerWidth < 960 ? 1.5 : 2.0;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, dprCap));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.maxAnisotropy = Math.min(4, this.renderer.capabilities.getMaxAnisotropy() || 1);

    this.scene = new THREE.Scene();
    this.fog = new THREE.FogExp2(0x88b4d4, 0.0085);
    this.scene.fog = this.fog;
    this.scene.background = new THREE.Color(0x88b4d4);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const w = Math.max(1, canvas.clientWidth || window.innerWidth);
    const h = Math.max(1, canvas.clientHeight || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(68, w / h, 0.12, 340);
    this.scene.add(this.camera);

    // Attach First-Person rod/axe viewmodel directly to the camera!
    this.fpRig = buildFirstPersonRig();
    this.camera.add(this.fpRig.group);

    this.hemiLight = new THREE.HemisphereLight(0xb8dcff, 0x4f613f, 0.92);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff2d6, 2.05);
    this.sunLight.position.set(28, 36, 22);
    this.sunLight.castShadow = !this.isSoftwareGl;
    if (!this.isSoftwareGl) {
      const shRes = window.innerWidth < 960 ? 1024 : 2048;
      this.sunLight.shadow.mapSize.set(shRes, shRes);
      const d = 28;
      this.sunLight.shadow.camera.left = -d;
      this.sunLight.shadow.camera.right = d;
      this.sunLight.shadow.camera.top = d;
      this.sunLight.shadow.camera.bottom = -d;
      this.sunLight.shadow.camera.near = 2;
      this.sunLight.shadow.camera.far = 105;
      this.sunLight.shadow.bias = -0.0004;
      this.sunLight.shadow.normalBias = 0.025;
    }
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Subtle cool sky bounce / rim light opposite the sun for dimensional foliage & buildings
    this.rimLight = new THREE.DirectionalLight(0x9bc7ff, 0.42);
    this.rimLight.position.set(-24, 18, -22);
    this.scene.add(this.rimLight);

    this.playerRig = buildPlayerRig(this.isSoftwareGl);
    this.scene.add(this.playerRig.group);

    this.boatRig = buildBoatRig(this.isSoftwareGl);
    this.scene.add(this.boatRig.group);

    this.houseInterior = buildHouseInterior3D(this.isSoftwareGl);
    this.scene.add(this.houseInterior.group);

    // 3D Bobber / Spinning Lure Rig (wobbler, spinner, spoon, float)
    this.lureRig = buildLureRig();
    this.lureRig.group.visible = false;
    this.scene.add(this.lureRig.group);

    // Dynamic 3D Fishing Line
    this.linePositions = new Float32Array((LINE_SEGMENTS + 1) * 3);
    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute('position', new THREE.BufferAttribute(this.linePositions, 3));
    this.fishingLine = new THREE.Line(
      lineGeo,
      new THREE.LineBasicMaterial({ color: 0xeaf4ff, transparent: true, opacity: 0.88 }),
    );
    this.fishingLine.visible = false;
    this.fishingLine.frustumCulled = false;
    this.scene.add(this.fishingLine);

    this.jumpFishMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.24, 0.72),
      new THREE.MeshStandardMaterial({ color: 0x6ea8d6, roughness: 0.28, metalness: 0.35 }),
    );
    this.jumpFishMesh.visible = false;
    this.scene.add(this.jumpFishMesh);

    this.seaDevilMesh = buildSeaDevilRig();
    this.seaDevilMesh.visible = false;
    this.scene.add(this.seaDevilMesh);

    this.rippleGeo = new THREE.RingGeometry(0.32, 0.48, 20);
    this.rippleGeo.rotateX(-Math.PI / 2);
    this.rippleMat = new THREE.MeshBasicMaterial({
      color: 0xe8f7ff,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.dropGeo = new THREE.BoxGeometry(0.14, 0.14, 0.14);
    this.splashMat = new THREE.MeshBasicMaterial({ color: 0xdff6ff });
    this.chipMat = new THREE.MeshBasicMaterial({ color: 0xc99259 });

    const pCount = this.isSoftwareGl ? 100 : 210;
    this.weatherPositions = new Float32Array(pCount * 3);
    for (let i = 0; i < pCount; i++) {
      this.weatherPositions[i * 3] = (Math.random() - 0.5) * 44;
      this.weatherPositions[i * 3 + 1] = Math.random() * 18;
      this.weatherPositions[i * 3 + 2] = (Math.random() - 0.5) * 44;
    }
    this.weatherGeo = new THREE.BufferGeometry();
    this.weatherGeo.setAttribute('position', new THREE.BufferAttribute(this.weatherPositions, 3));
    this.weatherMat = new THREE.PointsMaterial({
      color: 0xcce8ff,
      size: 0.22,
      transparent: true,
      opacity: 0.75,
      depthWrite: false,
    });
    this.weatherPoints = new THREE.Points(this.weatherGeo, this.weatherMat);
    this.weatherPoints.frustumCulled = false;
    this.weatherPoints.visible = false;
    this.scene.add(this.weatherPoints);

    this.resize(w, h);
    this.bindEvents();
  }

  private showNotice(text: string, duration = 2.6) {
    this.noticeText = text;
    this.noticeTimer = duration;
    this.emitHud();
  }

  toggleCameraMode(): 'first_person' | 'third_person' {
    this.cameraMode = this.cameraMode === 'first_person' ? 'third_person' : 'first_person';
    if (this.cameraMode === 'first_person') {
      this.camera.fov = 68;
      this.cameraPitch = -0.14;
      this.showNotice('Вид от 1-го лица', 1.8);
    } else {
      this.camera.fov = 52;
      this.cameraPitch = 0.54;
      this.showNotice('Вид от 3-го лица', 1.8);
    }
    this.camera.updateProjectionMatrix();
    this.syncRodAppearance();
    return this.cameraMode;
  }

  getCameraMode(): 'first_person' | 'third_person' {
    return this.cameraMode;
  }

  private bindEvents() {
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    this.canvas.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerUp);
    window.addEventListener('mousemove', this.handleMouseMove);
    document.addEventListener('pointerlockchange', this.handlePointerLockChange);
    this.canvas.addEventListener('contextmenu', this.handleContextMenu);
  }

  requestPointerLock() {
    if (this.paused || this.titleMode || this.destroyed) return;
    if (typeof window !== 'undefined' && 'ontouchstart' in window && navigator.maxTouchPoints > 0 && window.matchMedia?.('(pointer: coarse)').matches) {
      return;
    }
    if (document.pointerLockElement === this.canvas) return;
    try {
      const req = this.canvas.requestPointerLock as unknown as (() => Promise<void> | void) | undefined;
      if (typeof req === 'function') {
        const res = req.call(this.canvas);
        if (res && typeof res.catch === 'function') res.catch(() => {});
      }
    } catch {
      // Ignore browser/iframe restrictions on pointer lock
    }
  }

  private handlePointerLockChange = () => {
    this.isPointerLocked = document.pointerLockElement === this.canvas;
  };

  private handleMouseMove = (e: MouseEvent) => {
    if (this.paused || this.titleMode) return;
    if (document.pointerLockElement !== this.canvas) return;
    this.cameraYaw -= e.movementX * 0.0028;
    if (this.cameraMode === 'first_person') {
      this.cameraPitch = Math.max(-0.78, Math.min(0.62, this.cameraPitch - e.movementY * 0.0024));
    } else {
      this.cameraPitch = Math.max(0.24, Math.min(1.05, this.cameraPitch + e.movementY * 0.0022));
    }
  };

  private handleContextMenu = (e: MouseEvent) => e.preventDefault();

  private handleKeyDown = (e: KeyboardEvent) => {
    if (this.paused || this.titleMode) return;
    if (e.code === 'ArrowUp' || e.code === 'ArrowDown' || e.code === 'ArrowLeft' || e.code === 'ArrowRight') {
      e.preventDefault();
    }
    this.keys.add(e.code);

    const k = e.key.toLowerCase();
    if (e.code === 'Digit1') this.setToolMode('rod');
    else if (e.code === 'Digit2') this.setToolMode('axe');
    else if (e.code === 'KeyV' || k === 'v' || k === 'м') this.toggleCameraMode();
    else if (e.code === 'KeyB' || k === 'b' || k === 'и') this.toggleBoat();
    else if (e.code === 'KeyF' || k === 'f' || k === 'а') this.triggerChop();
    else if (e.code === 'KeyE' || k === 'e' || k === 'у') this.handleInteract();
    else if (e.code === 'KeyQ' || k === 'q' || k === 'й') this.setRetrieveSpeed(this.retrieveSpeed - 2);
    else if (e.code === 'KeyR' || k === 'r' || k === 'к') this.setRetrieveSpeed(this.retrieveSpeed + 2);
  };

  private handleKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
  };

  private handlePointerDown = (e: PointerEvent) => {
    if (this.paused || this.titleMode) return;

    const isTouch = e.pointerType === 'touch';
    if (!isTouch) {
      if (document.pointerLockElement !== this.canvas) {
        this.requestPointerLock();
      }
      if (e.button === 2 || e.button === 1) return;

      // Always aim straight through the center crosshair when using Shift-Lock / mouse
      const aimed = this.isPointerLocked ? this.raycastWaterCenter() : this.raycastWater(e.clientX, e.clientY);
      if (aimed) {
        this.hasManualWaterAim = true;
        this.manualAimX = aimed.wx;
        this.manualAimY = aimed.wy;
      } else {
        this.hasManualWaterAim = false;
      }

      if (
        this.fishingPhase === 'waiting' ||
        this.fishingPhase === 'retrieving' ||
        this.fishingPhase === 'bite' ||
        this.fishingPhase === 'fighting' ||
        (this.fishingPhase === 'idle' && this.toolMode === 'rod')
      ) {
        this.lmbDown = true;
        this.camOrbitMoved = false;
        this.onFishingPress(true);
      } else if (this.fishingPhase === 'idle' && this.toolMode === 'axe') {
        this.triggerChop();
      }
      return;
    }

    // Touch swipe-to-look (mobile)
    this.camOrbitPointerId = e.pointerId;
    this.camOrbitLastX = e.clientX;
    this.camOrbitLastY = e.clientY;
    this.camOrbitStartX = e.clientX;
    this.camOrbitStartY = e.clientY;
    this.camOrbitMoved = false;

    const aimed = this.raycastWater(e.clientX, e.clientY);
    if (aimed) {
      this.hasManualWaterAim = true;
      this.manualAimX = aimed.wx;
      this.manualAimY = aimed.wy;
    } else {
      this.hasManualWaterAim = false;
    }

    if (this.fishingPhase === 'waiting' || this.fishingPhase === 'retrieving' || this.fishingPhase === 'bite' || this.fishingPhase === 'fighting' || (this.fishingPhase === 'idle' && this.toolMode === 'rod')) {
      this.lmbDown = true;
      this.onFishingPress(true);
    } else if (this.fishingPhase === 'idle' && this.toolMode === 'axe') {
      this.triggerChop();
    }
  };

  private handlePointerMove = (e: PointerEvent) => {
    if (e.pointerType !== 'touch') return;
    if (this.camOrbitPointerId !== e.pointerId) return;
    const dx = e.clientX - this.camOrbitLastX;
    const dy = e.clientY - this.camOrbitLastY;
    this.camOrbitLastX = e.clientX;
    this.camOrbitLastY = e.clientY;
    const totalMoved = Math.hypot(e.clientX - this.camOrbitStartX, e.clientY - this.camOrbitStartY);
    if (totalMoved > 10) {
      this.camOrbitMoved = true;
      if (this.fishingPhase === 'charging') {
        this.fishingPhase = 'idle';
        this.lmbDown = false;
      }
      this.cameraYaw -= dx * 0.0065;
      if (this.cameraMode === 'first_person') {
        this.cameraPitch = Math.max(-0.78, Math.min(0.62, this.cameraPitch - dy * 0.0052));
      } else {
        this.cameraPitch = Math.max(0.24, Math.min(1.05, this.cameraPitch + dy * 0.0045));
      }
    }
  };

  private handlePointerUp = (e: PointerEvent) => {
    if (this.camOrbitPointerId === e.pointerId) {
      this.camOrbitPointerId = null;
    }
    if (e.pointerType !== 'touch' && e.button !== 0) return;
    if (this.lmbDown) {
      this.lmbDown = false;
      if (this.isPointerLocked || e.pointerType !== 'touch' || !this.camOrbitMoved) {
        this.onFishingRelease();
      } else if (this.fishingPhase === 'charging') {
        this.fishingPhase = 'idle';
      }
    }
  };

  private raycastWaterCenter(): { wx: number; wy: number } | null {
    this.ndc.set(0, 0);
    this.raycaster.setFromCamera(this.ndc, this.camera);
    if (!this.raycaster.ray.intersectPlane(_waterPlane, _v3a)) return null;
    const wx = _v3a.x / WORLD_UNIT;
    const wy = _v3a.z / WORLD_UNIT;
    if (!isWaterTile(this.getTile(wx / TILE, wy / TILE))) return null;
    return { wx, wy };
  }

  private raycastWater(clientX: number, clientY: number): { wx: number; wy: number } | null {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    this.ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.ndc, this.camera);
    if (!this.raycaster.ray.intersectPlane(_waterPlane, _v3a)) return null;
    const wx = _v3a.x / WORLD_UNIT;
    const wy = _v3a.z / WORLD_UNIT;
    if (!isWaterTile(this.getTile(wx / TILE, wy / TILE))) return null;
    return { wx, wy };
  }

  private handleInteract() {
    if (this.houseSceneState === 'inside') {
      if (this.nearHouseSpot === 'door') {
        this.exitHouse();
      } else if (this.nearHouseSpot === 'bed') {
        if (this.save.house?.hasBed) this.startSleepInBed();
        else this.showNotice('Сначала смастерите кровать на верстаке!', 2.2);
      } else if (this.nearHouseSpot === 'workbench') {
        this.callbacks.onOpenHouse();
      } else {
        this.showNotice('Подойдите к кровати, верстаку или двери', 2.0);
      }
      return;
    }
    if (this.houseSceneState !== 'none') return;

    if (this.nearSpot === 'market') this.callbacks.onOpenMarket();
    else if (this.nearSpot === 'tackle') this.callbacks.onOpenTackle();
    else if (this.nearSpot === 'atlas') this.callbacks.onOpenAtlas();
    else if (this.nearSpot === 'house') {
      if ((this.save.house?.stage ?? 0) >= 1) this.enterHouse();
      else this.callbacks.onOpenHouse();
    } else if (this.nearSpot === 'worms') this.triggerWormDig();
    else if (this.nearSpot === 'boat') this.toggleBoat();
    else if (this.nearSpot === 'tree') this.triggerChop();
    else {
      this.showNotice('Подойдите ближе к дому, магазину, рынку или дереву', 2.0);
    }
  }

  enterHouse() {
    if (this.houseSceneState !== 'none') return;
    if ((this.save.house?.stage ?? 0) < 1) {
      this.callbacks.onOpenHouse();
      return;
    }
    this.resetFishing();
    this.inBoat = false;
    this.savedOutdoorYaw = this.cameraYaw;
    this.houseSceneState = 'entering';
    this.houseAnimT = 0;
    this.syncHouseInteriorState();
    audio.playClick();
    this.emitHud();
  }

  exitHouse() {
    if (this.houseSceneState !== 'inside') return;
    this.houseSceneState = 'exiting';
    this.houseAnimT = 0;
    audio.playClick();
    this.emitHud();
  }

  startSleepInBed() {
    if (this.houseSceneState === 'none') {
      if ((this.save.house?.stage ?? 0) >= 2 && this.save.house?.hasBed) {
        this.resetFishing();
        this.inBoat = false;
        this.syncHouseInteriorState();
        this.houseInterior.group.visible = true;
        if (this.builtWorld) this.builtWorld.root.visible = false;
        this.housePosX = -1.35;
        this.housePosZ = -1.35;
        this.cameraYaw = Math.PI * 0.35;
        this.houseSceneState = 'sleeping';
        this.houseAnimT = 0;
        this.syncRodAppearance();
        this.emitHud();
      }
      return;
    }
    if (this.houseSceneState !== 'inside' || !this.save.house?.hasBed) return;
    this.houseSceneState = 'sleeping';
    this.houseAnimT = 0;
    this.emitHud();
  }

  private syncHouseInteriorState() {
    const trophyColors = Object.entries(this.save.codex || {})
      .sort((a, b) => b[1].bestWeightKg - a[1].bestWeightKg)
      .slice(0, 4)
      .map(([spId]) => FISH_BY_ID[spId]?.primaryColor || '#6ea8d6');
    this.houseInterior.syncHouseState(this.save.house, trophyColors, this.isNightDangerTime());
  }

  private setFade(alpha: number, caption = '') {
    const clamped = Math.max(0, Math.min(1, alpha));
    if (Math.abs(clamped - this.houseSavedFade) > 0.008 || (clamped === 0 && this.houseSavedFade !== 0) || caption) {
      this.houseSavedFade = clamped;
      this.callbacks.onTransitionFade(clamped, caption);
    }
  }

  loadLocation(water: WaterBody, country: Country, save: SaveData) {
    this.water = water;
    this.country = country;
    this.save = save;
    this.day = save.day || 1;
    this.timeOfDay = save.timeOfDay ?? 0.34;
    this.weather = water.weatherBias || country.defaultWeather || 'clear';

    if (this.builtWorld) {
      this.scene.remove(this.builtWorld.root);
      this.builtWorld.dispose();
      this.builtWorld = null;
    }
    this.clearDynamicEntities();

    this.world = generateTopDownWorld(water);
    this.builtWorld = buildWorld3D(
      this.world,
      this.country,
      this.water,
      this.maxAnisotropy,
      this.isSoftwareGl,
      save.house,
    );
    this.scene.add(this.builtWorld.root);
    this.lastHouseStage = save.house?.stage ?? 0;

    this.px = this.world.spawnX;
    this.py = this.world.spawnY;
    this.vx = 0;
    this.vy = 0;
    this.boatX = this.world.boatDockX;
    this.boatY = this.world.boatDockY;
    this.boatVx = 0;
    this.boatVy = 0;
    this.inBoat = false;
    this.resetFishing();
    this.floatDepthM = Math.min(water.depthMeters, Math.max(0.6, water.depthMeters * 0.35));

    // Face out toward the water center cleanly
    const toWaterX = this.world.waterCenterX - this.px;
    const toWaterZ = this.world.waterCenterY - this.py;
    this.playerYaw = Math.atan2(toWaterX, toWaterZ);
    this.boatYaw = this.playerYaw;
    this.cameraYaw = Math.atan2(-toWaterX, -toWaterZ);
    this.cameraPitch = this.cameraMode === 'first_person' ? -0.14 : 0.54;

    this.syncBoatAppearance();
    this.syncRodAppearance();
    this.applyWeatherStyle();
    this.updateHouseVisuals();
    this.updateAtmosphere();
    this.updateTransforms(0);
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }
    this.emitHud();
  }

  private clearDynamicEntities() {
    for (const r of this.ripples) this.scene.remove(r.mesh);
    this.ripples = [];
    for (const d of this.drops) this.scene.remove(d.mesh);
    this.drops = [];
    for (const b of this.beasts) this.scene.remove(b.mesh);
    this.beasts = [];
    this.shakingTrees.clear();
    this.seaDevilMesh.visible = false;
    this.seaDevilActive = false;
    this.jumpFish = null;
    this.jumpFishMesh.visible = false;
  }

  syncSave(save: SaveData) {
    this.save = save;
    this.syncBoatAppearance();
    this.syncRodAppearance();
    this.updateHouseVisuals();
    this.emitHud();
  }

  private syncBoatAppearance() {
    const has = this.hasBoat();
    this.boatRig.group.visible = has;
    if (has) this.boatRig.applySpec(this.getBoat());
  }

  private syncRodAppearance() {
    const rod = this.getRod();
    const inside = this.houseSceneState !== 'none' && this.houseSceneState !== 'entering' && this.houseSceneState !== 'exiting';
    const isFp = this.cameraMode === 'first_person' && !this.titleMode;
    this.playerRig.group.visible = !isFp && !inside;
    this.fpRig.group.visible = isFp && !inside;

    this.playerRig.updateRodColor(rod.color);
    this.fpRig.updateRodColor(rod.color);

    const showAxe = this.toolMode === 'axe' && !this.inBoat && !inside;
    const showRod = !showAxe && this.hasEquippedRod() && !inside;
    this.playerRig.rodGroup.visible = showRod;
    this.playerRig.axeGroup.visible = showAxe;
    this.fpRig.rodGroup.visible = showRod;
    this.fpRig.axeGroup.visible = showAxe;
    this.syncLureAppearance();
    if (this.save?.house) {
      this.syncHouseInteriorState();
    }
  }

  private syncLureAppearance() {
    const rod = this.getRod();
    const bait = this.getActiveBait();
    if (rod.kind === 'spinning') {
      const lureKind =
        bait?.kind === 'wobbler' || bait?.kind === 'spinner' || bait?.kind === 'spoon' ? bait.kind : 'spoon';
      this.lureRig.updateKind(lureKind, bait?.color || '#d4b257');
    } else {
      this.lureRig.updateKind('bait', bait?.color || '#e6453a');
    }
  }

  private updateHouseVisuals() {
    if (!this.builtWorld) return;
    const st = this.save?.house?.stage ?? 0;
    this.builtWorld.houseStage0.visible = st === 0;
    this.builtWorld.houseStage1.visible = st === 1;
    this.builtWorld.houseStage2.visible = st === 2;
    for (const puff of this.builtWorld.smokePuffs) {
      puff.visible = st === 2;
    }
    if (st !== this.lastHouseStage) {
      this.lastHouseStage = st;
      this.builtWorld.houseGroup.remove(this.builtWorld.houseLabel);
      const oldMat = this.builtWorld.houseLabel.material as THREE.SpriteMaterial;
      oldMat.map?.dispose();
      oldMat.dispose();
      const text = st === 0 ? 'СТРОЙКА ДОМА' : st === 1 ? 'ДОСТРОИТЬ ДОМ' : 'МОЙ ДОМ';
      this.builtWorld.houseLabel = createWorldLabelSprite(text, '#f5d27a');
      this.builtWorld.houseLabel.position.set(0, 5.55, 0);
      this.builtWorld.houseGroup.add(this.builtWorld.houseLabel);
    }
  }

  setTitleMode(active: boolean) {
    this.titleMode = active;
    this.syncRodAppearance();
  }

  setPaused(paused: boolean) {
    this.paused = paused;
    if (paused) {
      this.lmbDown = false;
      this.keys.clear();
      this.virtualInput = { left: false, right: false, up: false, down: false, action: false };
      this.virtualVecX = 0;
      this.virtualVecY = 0;
      this.vx = 0;
      this.vy = 0;
      if (document.pointerLockElement === this.canvas) {
        try {
          document.exitPointerLock?.();
        } catch {
          // ignore
        }
      }
    }
  }

  setWeather(weather: WeatherKind) {
    this.weather = weather;
    this.applyWeatherStyle();
    this.emitHud();
  }

  private applyWeatherStyle() {
    const active = this.weather !== 'clear';
    this.weatherPoints.visible = active || this.isNightDangerTime();
    if (this.weather === 'rain') {
      this.weatherMat.color.setHex(0xb8dcff);
      this.weatherMat.size = 0.2;
      this.weatherMat.opacity = 0.72;
    } else if (this.weather === 'snow') {
      this.weatherMat.color.setHex(0xffffff);
      this.weatherMat.size = 0.28;
      this.weatherMat.opacity = 0.85;
    } else if (this.weather === 'petals') {
      this.weatherMat.color.setHex(0xffc4da);
      this.weatherMat.size = 0.3;
      this.weatherMat.opacity = 0.9;
    } else if (this.weather === 'mist') {
      this.weatherMat.color.setHex(0xd6e6f0);
      this.weatherMat.size = 0.45;
      this.weatherMat.opacity = 0.28;
    } else {
      this.weatherMat.color.setHex(0xffe67a);
      this.weatherMat.size = 0.26;
      this.weatherMat.opacity = 0.88;
    }
  }

  setTimeOfDay(tod: number) {
    this.timeOfDay = ((tod % 1) + 1) % 1;
    this.callbacks.onTimeSave(this.day, this.timeOfDay);
    this.applyWeatherStyle();
    this.updateAtmosphere();
    this.emitHud();
  }

  setRetrieveSpeed(speed: number) {
    this.retrieveSpeed = Math.max(1, Math.min(30, Math.round(speed)));
    this.emitHud();
  }

  setFloatDepth(depthM: number) {
    const maxD = Math.max(1.5, this.water?.depthMeters || 6);
    this.floatDepthM = Math.max(0.3, Math.min(maxD, Number(depthM.toFixed(1))));
    this.emitHud();
  }

  setToolMode(mode: 'rod' | 'axe') {
    if (this.fishingPhase !== 'idle' || this.toolMode === mode) return;
    this.toolMode = mode;
    audio.playClick();
    this.syncRodAppearance();
    this.showNotice(mode === 'axe' ? 'Топор в руках' : 'Удочка в руках', 1.6);
  }

  sleepAtHouse() {
    this.day += 1;
    this.timeOfDay = 0.27;
    for (const b of this.beasts) this.scene.remove(b.mesh);
    this.beasts = [];
    this.playerHp = 100;
    this.regrowStumps();
    this.resetFishing();
    this.callbacks.onTimeSave(this.day, this.timeOfDay);
    audio.playCatch('uncommon');
    this.updateAtmosphere();
    this.showNotice(`Утро дня ${this.day} — вы выспались!`, 3.2);
  }

  private regrowStumps() {
    if (!this.builtWorld || !this.builtWorld.treeTrunkMesh || !this.builtWorld.treeCanopyMesh || !this.builtWorld.treeStumpMesh) return;
    const style = this.country.treeStyle;
    let dirty = false;
    for (const rec of this.builtWorld.treeRecords) {
      if (!rec.chopped) continue;
      rec.chopped = false;
      rec.prop.stump = false;
      rec.prop.chopsLeft = 3;
      rec.prop.solid = true;
      const tHalfH = style === 'bamboo' ? 1.9 : style === 'cactus' ? 1.4 : style === 'baobab' ? 1.55 : 1.15;
      _dummy.position.set(rec.x, rec.y + tHalfH * rec.baseScale - 0.12, rec.z);
      _dummy.rotation.set(0, rec.rotY, 0);
      _dummy.scale.setScalar(rec.baseScale);
      _dummy.updateMatrix();
      this.builtWorld.treeTrunkMesh.setMatrixAt(rec.trunkIndex, _dummy.matrix);

      const cY = style === 'pine' ? 3.15 : style === 'cypress' ? 2.8 : style === 'palm' ? 2.45 : style === 'bamboo' ? 3.5 : style === 'cactus' ? 1.75 : 2.95;
      _dummy.position.set(rec.x, rec.y + cY * rec.baseScale, rec.z);
      _dummy.rotation.set(0, rec.rotY, 0);
      _dummy.scale.setScalar(rec.baseScale);
      _dummy.updateMatrix();
      this.builtWorld.treeCanopyMesh.setMatrixAt(rec.canopyIndex, _dummy.matrix);

      _dummy.position.set(rec.x, -100, rec.z);
      _dummy.scale.set(0.001, 0.001, 0.001);
      _dummy.updateMatrix();
      this.builtWorld.treeStumpMesh.setMatrixAt(rec.stumpIndex, _dummy.matrix);
      dirty = true;
    }
    if (dirty) {
      this.builtWorld.treeTrunkMesh.instanceMatrix.needsUpdate = true;
      this.builtWorld.treeCanopyMesh.instanceMatrix.needsUpdate = true;
      this.builtWorld.treeStumpMesh.instanceMatrix.needsUpdate = true;
    }
  }

  triggerChop(explicitTree?: WorldProp) {
    if (this.inBoat || this.fishingPhase !== 'idle' || this.paused || this.titleMode || !this.builtWorld) return;
    let targetRec: TreeInstanceRecord | null = null;
    let bestD = 54;
    for (const rec of this.builtWorld.treeRecords) {
      if (rec.chopped) continue;
      if (explicitTree && rec.prop === explicitTree) {
        targetRec = rec;
        break;
      }
      const d = Math.hypot(rec.prop.x - this.px, rec.prop.y - this.py);
      if (d < bestD) {
        bestD = d;
        targetRec = rec;
      }
    }
    if (!targetRec) {
      this.showNotice('Подойдите ближе к дереву', 1.8);
      return;
    }

    const dx = targetRec.prop.x - this.px;
    const dy = targetRec.prop.y - this.py;
    this.playerYaw = Math.atan2(dx, dy);
    this.chopAnimTimer = 0.28;
    this.shakingTrees.set(targetRec, 0.22);

    if (targetRec.prop.chopsLeft === undefined) targetRec.prop.chopsLeft = 3;
    targetRec.prop.chopsLeft -= 1;
    audio.playDig();
    this.spawnDrops(targetRec.x, targetRec.y + 1.1, targetRec.z, 6, this.chipMat);

    if (targetRec.prop.chopsLeft <= 0) {
      targetRec.chopped = true;
      targetRec.prop.stump = true;
      targetRec.prop.solid = false;
      if (this.builtWorld.treeTrunkMesh && this.builtWorld.treeCanopyMesh && this.builtWorld.treeStumpMesh) {
        _dummy.position.set(targetRec.x, -100, targetRec.z);
        _dummy.scale.set(0.001, 0.001, 0.001);
        _dummy.updateMatrix();
        this.builtWorld.treeTrunkMesh.setMatrixAt(targetRec.trunkIndex, _dummy.matrix);
        this.builtWorld.treeCanopyMesh.setMatrixAt(targetRec.canopyIndex, _dummy.matrix);

        _dummy.position.set(targetRec.x, targetRec.y + 0.22, targetRec.z);
        _dummy.rotation.set(0, targetRec.rotY, 0);
        _dummy.scale.setScalar(targetRec.baseScale);
        _dummy.updateMatrix();
        this.builtWorld.treeStumpMesh.setMatrixAt(targetRec.stumpIndex, _dummy.matrix);

        this.builtWorld.treeTrunkMesh.instanceMatrix.needsUpdate = true;
        this.builtWorld.treeCanopyMesh.instanceMatrix.needsUpdate = true;
        this.builtWorld.treeStumpMesh.instanceMatrix.needsUpdate = true;
      }
      const gain = 3 + Math.floor(Math.random() * 2);
      this.spawnDrops(targetRec.x, targetRec.y + 1.2, targetRec.z, 12, this.chipMat);
      this.callbacks.onChopWood(gain);
      this.showNotice(`+${gain} бревна`, 2.0);
    } else {
      this.showNotice(`Удар по дереву (${3 - targetRec.prop.chopsLeft}/3)`, 1.2);
    }
  }

  toggleBoat() {
    if (!this.hasBoat()) {
      this.showNotice('Нет лодки! Купите в магазине снастей', 2.4);
      return;
    }
    if (this.fishingPhase !== 'idle' || this.paused || this.titleMode) return;
    if (this.inBoat) {
      const land = this.findNearestLand(this.boatX, this.boatY);
      if (!land) {
        this.showNotice('Подплывите ближе к берегу!', 2.0);
        return;
      }
      this.inBoat = false;
      this.px = land.x;
      this.py = land.y;
      this.vx = 0;
      this.vy = 0;
      audio.playClick();
      this.syncRodAppearance();
      this.showNotice('Вы вышли на берег', 1.6);
    } else {
      const d = Math.hypot(this.px - this.boatX, this.py - this.boatY);
      if (d > 82) {
        this.showNotice('Подойдите ближе к лодке', 1.8);
        return;
      }
      this.inBoat = true;
      this.px = this.boatX;
      this.py = this.boatY;
      this.vx = 0;
      this.vy = 0;
      this.toolMode = 'rod';
      audio.playSplash(0.5);
      this.syncRodAppearance();
      this.showNotice(`Вы в лодке: ${this.getBoat().name}`, 1.8);
    }
  }

  triggerWormDig() {
    if (this.wormCooldown > 0) {
      this.showNotice(`Подождите ${Math.ceil(this.wormCooldown)} с`, 1.4);
      return;
    }
    this.wormCooldown = 18;
    audio.playDig();
    this.callbacks.onDigWorms();
    this.showNotice('+8 червей!', 2.2);
  }

  setVirtualInput(key: 'left' | 'right' | 'up' | 'down' | 'action', pressed: boolean) {
    const prev = this.virtualInput.action;
    this.virtualInput[key] = pressed;
    if (key === 'action') {
      if (pressed && !prev) {
        this.lmbDown = true;
        this.hasManualWaterAim = false;
        this.onFishingPress(false);
      } else if (!pressed && prev) {
        this.lmbDown = false;
        this.onFishingRelease();
      }
    }
  }

  setVirtualVector(x: number, y: number) {
    const len = Math.hypot(x, y);
    if (len > 1) {
      this.virtualVecX = x / len;
      this.virtualVecY = y / len;
    } else {
      this.virtualVecX = x;
      this.virtualVecY = y;
    }
  }

  resize(width: number, height: number) {
    const w = Math.max(1, width);
    const h = Math.max(1, height);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    const dprCap = w < 960 ? 1.5 : 2.0;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, dprCap));
  }

  start() {
    if (this.rafId) return;
    this.lastTime = performance.now();
    this.scheduleNext();
  }

  destroy() {
    this.destroyed = true;
    window.cancelAnimationFrame(this.rafId);
    window.clearTimeout(this.rafId);
    this.rafId = 0;

    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerUp);
    window.removeEventListener('mousemove', this.handleMouseMove);
    document.removeEventListener('pointerlockchange', this.handlePointerLockChange);
    this.canvas.removeEventListener('contextmenu', this.handleContextMenu);

    if (this.builtWorld) {
      this.scene.remove(this.builtWorld.root);
      this.builtWorld.dispose();
    }
    this.clearDynamicEntities();
    this.rippleGeo.dispose();
    this.rippleMat.dispose();
    this.dropGeo.dispose();
    this.splashMat.dispose();
    this.chipMat.dispose();
    this.weatherGeo.dispose();
    this.weatherMat.dispose();
    this.fishingLine.geometry.dispose();
    this.renderer.dispose();
  }

  private scheduleNext() {
    if (this.destroyed) return;
    if (this.isSoftwareGl) this.afterDraw(() => this.tick());
    else this.rafId = window.requestAnimationFrame(() => this.tick());
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || !gl.fenceSync) {
      this.rafId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.destroyed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) this.rafId = window.setTimeout(poll, 5);
      else {
        if (sync) gl.deleteSync(sync);
        this.rafId = window.setTimeout(cb, 80);
      }
    };
    this.rafId = window.setTimeout(poll, 5);
  }

  private tick() {
    if (this.destroyed) return;
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;
    this.elapsed += dt;

    if (!this.paused && this.builtWorld) {
      this.update(dt);
    }
    this.renderer.render(this.scene, this.camera);
    this.scheduleNext();
  }

  private update(dt: number) {
    if (this.wormCooldown > 0) this.wormCooldown = Math.max(0, this.wormCooldown - dt);
    if (this.chopAnimTimer > 0) this.chopAnimTimer = Math.max(0, this.chopAnimTimer - dt);
    if (this.castWhipTimer > 0) this.castWhipTimer = Math.max(0, this.castWhipTimer - dt);
    if (this.twitchKickTimer > 0) this.twitchKickTimer = Math.max(0, this.twitchKickTimer - dt);
    if (this.noticeTimer > 0) {
      this.noticeTimer = Math.max(0, this.noticeTimer - dt);
      if (this.noticeTimer === 0) this.noticeText = '';
    }

    if (!this.titleMode && this.houseSceneState !== 'sleeping' && this.houseSceneState !== 'waking') {
      const rate = this.isNightDangerTime() ? 1 / 170 : 1 / 460;
      this.timeOfDay = (this.timeOfDay + dt * rate) % 1;
      if (this.timeOfDay < 0.001 && dt > 0) this.day += 1;
      this.timeSaveTimer += dt;
      if (this.timeSaveTimer >= 4) {
        this.timeSaveTimer = 0;
        this.callbacks.onTimeSave(this.day, this.timeOfDay);
      }
    }

    // Handle 3D House Interior / Walk-in / Sleep / Exit animations
    if (this.houseSceneState !== 'none') {
      this.updateHouseScene(dt);
      this.hudTimer += dt;
      if (this.hudTimer >= 0.08) {
        this.hudTimer = 0;
        this.emitHud();
      }
      return;
    }

    if (this.builtWorld) {
      this.builtWorld.waterUniforms.uTime.value = this.elapsed;
      this.builtWorld.skyUniforms.uTime.value = this.elapsed;
      this.builtWorld.cloudsGroup.rotation.y += dt * 0.006;

      // Circling shore birds flapping above the water
      const wcx = this.world.waterCenterX * WORLD_UNIT;
      const wcz = this.world.waterCenterY * WORLD_UNIT;
      for (const b of this.builtWorld.birdsGroup.children) {
        const d = b.userData;
        d.angle += dt * d.speed;
        b.position.set(wcx + Math.cos(d.angle) * d.radius, d.height + Math.sin(this.elapsed * 1.1 + d.flapOffset) * 0.8, wcz + Math.sin(d.angle) * d.radius);
        b.rotation.y = -d.angle;
        const flap = Math.sin(this.elapsed * 6.5 + d.flapOffset) * 0.42;
        d.wL.rotation.z = flap;
        d.wR.rotation.z = -flap;
      }

      for (let i = 0; i < this.builtWorld.campfireFlames.length; i++) {
        const fl = this.builtWorld.campfireFlames[i];
        fl.scale.set(1, 0.85 + Math.sin(this.elapsed * (11 + i * 3)) * 0.22, 1);
      }
      if (this.builtWorld.campfireLight) {
        this.builtWorld.campfireLight.intensity = 7.5 + Math.sin(this.elapsed * 13) * 1.4;
      }

      // Animate floating ambient fireflies / golden pollen sun-motes
      const moteAttr = this.builtWorld.ambientMotes.geometry.attributes.position as THREE.BufferAttribute;
      const base = this.builtWorld.ambientMoteBase;
      const count = moteAttr.count;
      for (let i = 0; i < count; i++) {
        const bx = base[i * 3];
        const by = base[i * 3 + 1];
        const bz = base[i * 3 + 2];
        const p = i * 0.73;
        moteAttr.setXYZ(
          i,
          bx + Math.sin(this.elapsed * 0.48 + p) * 1.15,
          by + Math.sin(this.elapsed * 0.92 + p * 1.7) * 0.55,
          bz + Math.cos(this.elapsed * 0.44 + p * 1.2) * 1.15,
        );
      }
      moteAttr.needsUpdate = true;

      // Occasional distant jumping fish ripples so the lake feels alive
      this.ambientSplashTimer -= dt;
      if (this.ambientSplashTimer <= 0) {
        this.ambientSplashTimer = 2.6 + Math.random() * 3.8;
        const a = Math.random() * Math.PI * 2;
        const r = 45 + Math.random() * 190;
        const rx = this.world.waterCenterX + Math.cos(a) * r;
        const ry = this.world.waterCenterY + Math.sin(a) * r;
        const tx = Math.floor(rx / TILE);
        const ty = Math.floor(ry / TILE);
        if (tx >= 1 && tx < this.world.cols - 1 && ty >= 1 && ty < this.world.rows - 1) {
          if (isWaterTile(this.world.tiles[ty * this.world.cols + tx])) {
            this.spawnRipple(rx, ry, 1.35 + Math.random() * 0.7);
          }
        }
      }

      // Rising chimney smoke on finished house
      if (this.save.house?.stage === 2) {
        for (let i = 0; i < this.builtWorld.smokePuffs.length; i++) {
          const puff = this.builtWorld.smokePuffs[i];
          const phase = (this.elapsed * 0.35 + i * 0.25) % 1;
          puff.position.set(
            this.builtWorld.chimneyPos.x + Math.sin(phase * 6 + i) * 0.35 + phase * 1.2,
            this.builtWorld.chimneyPos.y + phase * 4.2,
            this.builtWorld.chimneyPos.z + Math.cos(phase * 5 + i) * 0.2,
          );
          puff.scale.setScalar(0.6 + phase * 1.45);
        }
      }
    }

    if (!this.titleMode) {
      this.updatePlayer(dt);
      this.updateFishing(dt);
      this.updateNightThreats(dt);
    }

    this.updateFX(dt);
    this.updateAtmosphere();
    this.updateTransforms(dt);
    this.updateCamera(dt);

    this.hudTimer += dt;
    if (this.hudTimer >= 0.08) {
      this.hudTimer = 0;
      this.emitHud();
    }
  }

  private updateHouseScene(dt: number) {
    // Flicker stove flame & warm light inside cabin
    for (let i = 0; i < this.houseInterior.stoveFlames.length; i++) {
      const f = this.houseInterior.stoveFlames[i];
      f.scale.set(1, 0.8 + Math.sin(this.elapsed * (13 + i * 4)) * 0.25, 1);
    }
    if (this.houseInterior.fireLight && this.save.house?.hasStove) {
      this.houseInterior.fireLight.intensity = 11.5 + Math.sin(this.elapsed * 14) * 1.8;
    }

    const ox = this.houseInterior.origin.x;
    const oz = this.houseInterior.origin.z;

    if (this.houseSceneState === 'entering') {
      this.houseAnimT += dt;
      // Phase 1 (0..0.55s): outside door swings open & camera glides toward doorway
      // Phase 2 (0.55..0.95s): fade to black, swap to interior
      // Phase 3 (0.95..1.4s): fade in inside cozy cabin
      if (this.builtWorld) {
        this.builtWorld.houseDoorPivot.rotation.y = -Math.min(1, this.houseAnimT / 0.5) * 1.45;
      }
      if (this.houseAnimT < 0.75) {
        const f = Math.max(0, (this.houseAnimT - 0.3) / 0.45);
        this.setFade(f, 'Заходите в дом...');
        const hx3 = this.world.houseZone.x * WORLD_UNIT - 0.68;
        const hz3 = this.world.houseZone.y * WORLD_UNIT + 3.4;
        this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, hx3, 6, dt);
        this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, hz3 - f * 1.1, 6, dt);
        this.camera.lookAt(hx3, getWalkSurfaceY(this.world, this.world.houseZone.x, this.world.houseZone.y) + 1.35, hz3 - 2.2);
      } else {
        if (!this.houseInterior.group.visible) {
          this.houseInterior.group.visible = true;
          if (this.builtWorld) this.builtWorld.root.visible = false;
          this.housePosX = 0;
          this.housePosZ = 2.35;
          this.cameraYaw = 0;
          this.cameraPitch = -0.08;
          this.syncHouseInteriorState();
          this.syncRodAppearance();
        }
        const fOut = Math.max(0, 1 - (this.houseAnimT - 0.75) / 0.45);
        this.setFade(fOut, '');
        this.camera.position.set(ox + this.housePosX, 1.62, oz + this.housePosZ);
        this.camera.lookAt(ox, 1.35, oz - 2.0);
        if (this.houseAnimT >= 1.25) {
          this.houseSceneState = 'inside';
          this.setFade(0, '');
          this.showNotice(
            this.save.house?.hasBed ? 'Вы дома! Подойдите к кровати [E]' : 'Подойдите к верстаку [E], чтобы обустроить дом',
            2.6,
          );
          this.emitHud();
        }
      }
      return;
    }

    if (this.houseSceneState === 'exiting') {
      this.houseAnimT += dt;
      this.houseInterior.doorPivot.rotation.y = Math.min(1, this.houseAnimT / 0.45) * 1.45;
      if (this.houseAnimT < 0.65) {
        this.setFade(Math.max(0, (this.houseAnimT - 0.2) / 0.45), 'Выходите на улицу...');
        this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, oz + 3.2, 6, dt);
      } else {
        if (this.houseInterior.group.visible) {
          this.houseInterior.group.visible = false;
          this.houseInterior.doorPivot.rotation.y = 0;
          if (this.builtWorld) {
            this.builtWorld.root.visible = true;
            this.builtWorld.houseDoorPivot.rotation.y = 0;
          }
          this.px = this.world.houseZone.x - 10;
          this.py = this.world.houseZone.y + 62;
          this.cameraYaw = this.savedOutdoorYaw;
          this.houseSceneState = 'none';
          this.syncRodAppearance();
        }
        this.setFade(0, '');
        this.emitHud();
      }
      return;
    }

    if (this.houseSceneState === 'sleeping') {
      this.houseAnimT += dt;
      const bedWorldX = ox + this.houseInterior.bedPos.x;
      const bedWorldZ = oz + this.houseInterior.bedPos.z;
      // Smooth lie-down onto pillow animation!
      const p = Math.min(1, this.houseAnimT / 1.1);
      const ease = 1 - Math.pow(1 - p, 3);
      this.camera.position.set(
        THREE.MathUtils.lerp(ox + this.housePosX, bedWorldX - 0.55, ease),
        THREE.MathUtils.lerp(1.62, 0.88, ease),
        THREE.MathUtils.lerp(oz + this.housePosZ, bedWorldZ + 0.05, ease),
      );
      this.camera.rotation.order = 'YXZ';
      this.camera.rotation.set(ease * 0.55, THREE.MathUtils.lerp(this.cameraYaw, -Math.PI * 0.35, ease), ease * 0.88);
      if (this.houseAnimT > 0.7) {
        this.setFade(Math.min(1, (this.houseAnimT - 0.7) / 0.9), 'Сладкий сон до рассвета...');
      }
      if (this.houseAnimT >= 2.2) {
        // Complete night sleep: advance day, restore HP, regrow trees!
        this.day += 1;
        this.timeOfDay = 0.27; // bright 06:30 morning
        this.playerHp = 100;
        for (const b of this.beasts) this.scene.remove(b.mesh);
        this.beasts = [];
        this.seaDevilActive = false;
        this.seaDevilMesh.visible = false;
        this.regrowStumps();
        this.updateAtmosphere();
        this.callbacks.onSleepComplete();
        audio.playCatch('uncommon');
        this.syncHouseInteriorState();
        this.houseSceneState = 'waking';
        this.houseAnimT = 0;
        this.emitHud();
      }
      return;
    }

    if (this.houseSceneState === 'waking') {
      this.houseAnimT += dt;
      const p = Math.min(1, this.houseAnimT / 1.1);
      const ease = 1 - Math.pow(1 - p, 3);
      this.housePosX = -1.2;
      this.housePosZ = -1.1;
      const bedWorldX = ox + this.houseInterior.bedPos.x;
      const bedWorldZ = oz + this.houseInterior.bedPos.z;
      this.camera.position.set(
        THREE.MathUtils.lerp(bedWorldX - 0.55, ox + this.housePosX, ease),
        THREE.MathUtils.lerp(0.88, 1.62, ease),
        THREE.MathUtils.lerp(bedWorldZ + 0.05, oz + this.housePosZ, ease),
      );
      this.camera.rotation.order = 'YXZ';
      this.camera.rotation.set((1 - ease) * 0.55 - ease * 0.05, Math.PI * 0.75, (1 - ease) * 0.88);
      this.setFade(Math.max(0, 1 - this.houseAnimT / 0.85), this.houseAnimT < 0.75 ? 'Утро! День ' + this.day : '');
      if (this.houseAnimT >= 1.2) {
        this.camera.rotation.set(0, 0, 0);
        this.cameraYaw = Math.PI * 0.75;
        this.cameraPitch = -0.05;
        this.houseSceneState = 'inside';
        this.setFade(0, '');
        this.showNotice(`Доброе утро! День ${this.day} — здоровье 100%`, 2.6);
        this.emitHud();
      }
      return;
    }

    // Normal walking inside the cozy 3D cabin (`houseSceneState === 'inside'`)
    const left = this.keys.has('KeyA') || this.keys.has('ArrowLeft') || this.virtualInput.left;
    const right = this.keys.has('KeyD') || this.keys.has('ArrowRight') || this.virtualInput.right;
    const up = this.keys.has('KeyW') || this.keys.has('ArrowUp') || this.virtualInput.up;
    const down = this.keys.has('KeyS') || this.keys.has('ArrowDown') || this.virtualInput.down;

    let sx = (right ? 1 : 0) - (left ? 1 : 0) + this.virtualVecX;
    let sy = (down ? 1 : 0) - (up ? 1 : 0) + this.virtualVecY;
    const len = Math.hypot(sx, sy);
    if (len > 1) {
      sx /= len;
      sy /= len;
    }
    const cosY = Math.cos(this.cameraYaw);
    const sinY = Math.sin(this.cameraYaw);
    const speed = 3.2;
    const nx = this.housePosX + (sx * cosY + sy * sinY) * speed * dt;
    const nz = this.housePosZ + (-sx * sinY + sy * cosY) * speed * dt;
    this.housePosX = Math.max(-3.6, Math.min(3.55, nx));
    this.housePosZ = Math.max(-2.85, Math.min(3.0, nz));
    this.moving = len > 0.05;
    if (this.moving) this.walkAnim += dt * 9;

    const bob = this.moving ? Math.abs(Math.sin(this.walkAnim)) * 0.055 : Math.sin(this.elapsed * 1.8) * 0.012;
    this.camera.position.set(ox + this.housePosX, 1.6 + bob, oz + this.housePosZ);
    _v3d.set(
      this.camera.position.x - Math.sin(this.cameraYaw) * Math.cos(this.cameraPitch) * 10,
      this.camera.position.y + Math.sin(this.cameraPitch) * 10,
      this.camera.position.z - Math.cos(this.cameraYaw) * Math.cos(this.cameraPitch) * 10,
    );
    this.camera.lookAt(_v3d);
    this.camera.updateMatrixWorld();

    // Update interactive proximity inside cabin
    const dBed = Math.hypot(this.housePosX - this.houseInterior.bedPos.x, this.housePosZ - this.houseInterior.bedPos.z);
    const dDoor = Math.hypot(this.housePosX - this.houseInterior.doorPos.x, this.housePosZ - this.houseInterior.doorPos.z);
    const dWb = Math.hypot(this.housePosX - this.houseInterior.workbenchPos.x, this.housePosZ - this.houseInterior.workbenchPos.z);
    if (this.save.house?.hasBed && dBed < 2.2) this.nearHouseSpot = 'bed';
    else if (dDoor < 1.9) this.nearHouseSpot = 'door';
    else if (dWb < 2.0) this.nearHouseSpot = 'workbench';
    else this.nearHouseSpot = 'none';
  }

  private isNightDangerTime(): boolean {
    return this.timeOfDay >= 0.86 || this.timeOfDay < 0.18;
  }

  private getTile(tx: number, ty: number): GroundTile {
    if (!this.world) return GroundTile.GRASS;
    const cx = Math.max(0, Math.min(this.world.cols - 1, Math.floor(tx)));
    const cy = Math.max(0, Math.min(this.world.rows - 1, Math.floor(ty)));
    return this.world.tiles[cy * this.world.cols + cx] as GroundTile;
  }

  private canStandAt(wx: number, wy: number): boolean {
    const pad = 6;
    if (wx < TILE * 2 || wy < TILE * 2 || wx > (this.world.cols - 2) * TILE || wy > (this.world.rows - 2) * TILE) {
      return false;
    }
    for (const [x, y] of [
      [wx - pad, wy - pad],
      [wx + pad, wy - pad],
      [wx - pad, wy + pad],
      [wx + pad, wy + pad],
    ]) {
      if (!isWalkableTile(this.getTile(x / TILE, y / TILE))) return false;
    }
    if (this.builtWorld) {
      for (const col of this.builtWorld.colliders) {
        if (Math.hypot(wx - col.x, wy - col.y) < col.r) return false;
      }
      // Subtle tree trunk collision
      for (const rec of this.builtWorld.treeRecords) {
        if (rec.chopped) continue;
        if (Math.hypot(wx - rec.prop.x, wy - rec.prop.y) < 11) return false;
      }
    }
    return true;
  }

  private canBoatFloatAt(wx: number, wy: number): boolean {
    for (const [x, y] of [
      [wx - 7, wy - 3],
      [wx + 7, wy - 3],
      [wx - 7, wy + 3],
      [wx + 7, wy + 3],
    ]) {
      if (!isWaterTile(this.getTile(x / TILE, y / TILE))) return false;
    }
    return true;
  }

  private updatePlayer(dt: number) {
    const left = this.keys.has('KeyA') || this.keys.has('ArrowLeft') || this.virtualInput.left;
    const right = this.keys.has('KeyD') || this.keys.has('ArrowRight') || this.virtualInput.right;
    const up = this.keys.has('KeyW') || this.keys.has('ArrowUp') || this.virtualInput.up;
    const down = this.keys.has('KeyS') || this.keys.has('ArrowDown') || this.virtualInput.down;

    let sx = (right ? 1 : 0) - (left ? 1 : 0) + this.virtualVecX;
    let sy = (down ? 1 : 0) - (up ? 1 : 0) + this.virtualVecY;
    const rawLen = Math.hypot(sx, sy);
    if (rawLen > 1) {
      sx /= rawLen;
      sy /= rawLen;
    }

    const cosY = Math.cos(this.cameraYaw);
    const sinY = Math.sin(this.cameraYaw);
    const ix = sx * cosY + sy * sinY;
    const iy = -sx * sinY + sy * cosY;

    const canMove = this.fishingPhase === 'idle';

    if (this.inBoat) {
      const boat = this.getBoat();
      const targetVx = canMove && rawLen > 0.04 ? ix * boat.speed : 0;
      const targetVy = canMove && rawLen > 0.04 ? iy * boat.speed : 0;
      this.boatVx = THREE.MathUtils.damp(this.boatVx, targetVx, 3.8, dt);
      this.boatVy = THREE.MathUtils.damp(this.boatVy, targetVy, 3.8, dt);

      const drift = this.water.type === 'river' && canMove ? 10 / boat.stability : 0;
      const nx = this.boatX + this.boatVx * dt;
      const ny = this.boatY + (this.boatVy + drift) * dt;
      if (this.canBoatFloatAt(nx, this.boatY)) this.boatX = nx;
      else this.boatVx *= -0.2;
      if (this.canBoatFloatAt(this.boatX, ny)) this.boatY = ny;
      else this.boatVy *= -0.2;

      const spd = Math.hypot(this.boatVx, this.boatVy);
      this.moving = spd > 6;
      if (this.moving) {
        this.boatYaw = this.dampAngle(this.boatYaw, Math.atan2(this.boatVx, this.boatVy), 5, dt);
        this.boatWakeTimer -= dt;
        if (this.boatWakeTimer <= 0) {
          this.boatWakeTimer = boat.engineKind === 'motor' || boat.engineKind === 'cruiser' ? 0.1 : 0.2;
          this.spawnRipple(this.boatX, this.boatY, boat.engineKind === 'cruiser' ? 1.4 : 0.95);
        }
      }
      this.px = this.boatX;
      this.py = this.boatY;
      this.canDisembark = this.findNearestLand(this.boatX, this.boatY) !== null;
      this.nearSpot = 'none';
      return;
    }

    // Smooth acceleration & friction walking physics!
    const walkSpeed = 82;
    const targetVx = canMove && rawLen > 0.04 ? ix * walkSpeed : 0;
    const targetVy = canMove && rawLen > 0.04 ? iy * walkSpeed : 0;
    this.vx = THREE.MathUtils.damp(this.vx, targetVx, 11, dt);
    this.vy = THREE.MathUtils.damp(this.vy, targetVy, 11, dt);

    const nx = this.px + this.vx * dt;
    const ny = this.py + this.vy * dt;
    if (this.canStandAt(nx, this.py)) this.px = nx;
    else this.vx = 0;
    if (this.canStandAt(this.px, ny)) this.py = ny;
    else this.vy = 0;

    const spd = Math.hypot(this.vx, this.vy);
    this.moving = spd > 6;
    if (this.moving) {
      this.playerYaw = this.dampAngle(this.playerYaw, Math.atan2(this.vx, this.vy), 12, dt);
      this.walkAnim += dt * (6.5 + (spd / walkSpeed) * 4.5);
    }

    // Generous interactive zone detection so E & touch buttons always trigger cleanly!
    const candidates: { id: HudSnapshot['nearSpot']; d: number; r: number }[] = [
      { id: 'house', d: Math.hypot(this.px - this.world.houseZone.x, this.py - this.world.houseZone.y), r: Math.max(this.world.houseZone.r, 92) },
      { id: 'market', d: Math.hypot(this.px - this.world.marketZone.x, this.py - this.world.marketZone.y), r: Math.max(this.world.marketZone.r, 82) },
      { id: 'tackle', d: Math.hypot(this.px - this.world.tackleZone.x, this.py - this.world.tackleZone.y), r: Math.max(this.world.tackleZone.r, 102) },
      { id: 'atlas', d: Math.hypot(this.px - this.world.atlasZone.x, this.py - this.world.atlasZone.y), r: Math.max(this.world.atlasZone.r, 74) },
      { id: 'worms', d: Math.hypot(this.px - this.world.wormZone.x, this.py - this.world.wormZone.y), r: Math.max(this.world.wormZone.r, 70) },
    ];
    if (this.hasBoat()) {
      candidates.push({ id: 'boat', d: Math.hypot(this.px - this.boatX, this.py - this.boatY), r: 80 });
    }
    let bestSpot: HudSnapshot['nearSpot'] = 'none';
    let bestD = Infinity;
    for (const c of candidates) {
      if (c.d <= c.r && c.d < bestD) {
        bestD = c.d;
        bestSpot = c.id;
      }
    }
    let nearTree: WorldProp | null = null;
    if (this.builtWorld) {
      let bestTD = 48;
      for (const rec of this.builtWorld.treeRecords) {
        if (rec.chopped) continue;
        const d = Math.hypot(rec.prop.x - this.px, rec.prop.y - this.py);
        if (d < bestTD) {
          bestTD = d;
          nearTree = rec.prop;
        }
      }
    }
    this.nearTreeRef = nearTree;
    if (bestSpot === 'none' && nearTree) bestSpot = 'tree';
    this.nearSpot = bestSpot;
  }

  private dampAngle(current: number, target: number, lambda: number, dt: number): number {
    let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (diff < -Math.PI) diff += Math.PI * 2;
    return current + diff * (1 - Math.exp(-lambda * dt));
  }

  // --- Gear helpers ---
  private hasEquippedRod(): boolean {
    return Boolean(this.save?.equippedRodId && ROD_BY_ID[this.save.equippedRodId] && this.save.ownedRodIds.includes(this.save.equippedRodId));
  }
  private getRod(): RodSpec {
    return ROD_BY_ID[this.save?.equippedRodId] || ROD_BY_ID['rod_bamboo'];
  }
  private hasEquippedReel(): boolean {
    return Boolean(this.save?.equippedReelId && REEL_BY_ID[this.save.equippedReelId] && this.save.ownedReelIds.includes(this.save.equippedReelId));
  }
  private getReel(): ReelSpec {
    return REEL_BY_ID[this.save?.equippedReelId] || REEL_BY_ID['reel_basic'];
  }
  private getActiveLine(): LineSpec | null {
    const id = this.save?.equippedLineId;
    if (!id || (this.save.lines[id] || 0) <= 0) return null;
    return LINE_BY_ID[id] || null;
  }
  private getActiveBait(): BaitSpec | null {
    const b = BAIT_BY_ID[this.save?.equippedBaitId];
    if (!b) return null;
    const rod = this.getRod();
    if (rod.kind === 'float') return b.kind === 'bait' && (this.save.baits[b.id] || 0) > 0 ? b : null;
    return b.kind !== 'bait' && this.save.ownedLureIds.includes(b.id) ? b : null;
  }
  private hasBoat(): boolean {
    const id = this.save?.equippedBoatId;
    return Boolean(id && BOAT_BY_ID[id] && this.save?.ownedBoatIds?.includes(id));
  }
  private getBoat(): BoatSpec {
    return BOAT_BY_ID[this.save?.equippedBoatId] || BOAT_BY_ID['boat_raft'];
  }

  // --- Fishing Physics & Explicit Missing-Gear Notices ---
  private onFishingPress(fromPointer: boolean) {
    if (this.toolMode === 'axe') {
      this.triggerChop();
      return;
    }
    if (this.fishingPhase === 'idle') {
      if (!this.hasEquippedRod()) {
        this.showNotice('Нет удилища! Купите в магазине снастей', 3.0);
        audio.playEscape();
        return;
      }
      if (!this.hasEquippedReel()) {
        this.showNotice('Нет катушки! Купите в магазине снастей', 3.0);
        audio.playEscape();
        return;
      }
      if (!this.getActiveLine()) {
        this.showNotice('Нет лески! Купите в магазине снастей', 3.0);
        audio.playEscape();
        return;
      }
      if (!this.getActiveBait()) {
        const rod = this.getRod();
        this.showNotice(
          rod.kind === 'spinning'
            ? 'Нужна блесна или воблер! Выберите в садке или купите'
            : 'Нет наживки! Купите в магазине или накопайте червей',
          3.2,
        );
        audio.playEscape();
        return;
      }
      this.computeAimDirection();
      this.fishingPhase = 'charging';
      this.castPower = 0.25;
      this.castDir = 1;
      this.emitHud();
    } else if (this.fishingPhase === 'waiting' || this.fishingPhase === 'nibble') {
      this.resetFishing();
    } else if (this.fishingPhase === 'retrieving') {
      this.didTwitchThisCast = true;
      this.twitchKickTimer = 0.24;
    } else if (this.fishingPhase === 'bite') {
      this.hookFish();
    }
  }

  private onFishingRelease() {
    if (this.fishingPhase === 'charging') {
      this.launchCast();
    }
  }

  private computeAimDirection() {
    if (this.hasManualWaterAim) {
      const dx = this.manualAimX - this.px;
      const dy = this.manualAimY - this.py;
      const len = Math.hypot(dx, dy);
      if (len > 4) {
        this.aimX = dx / len;
        this.aimY = dy / len;
        this.playerYaw = Math.atan2(this.aimX, this.aimY);
        return;
      }
    }
    // Cast along current camera look direction in 1st person (or forward in 3rd)
    let fx = -Math.sin(this.cameraYaw);
    let fy = -Math.cos(this.cameraYaw);
    if (this.cameraMode === 'third_person') {
      fx = Math.sin(this.playerYaw);
      fy = Math.cos(this.playerYaw);
    }
    const probeX = this.px + fx * 64;
    const probeY = this.py + fy * 64;
    if (!isWaterTile(this.getTile(probeX / TILE, probeY / TILE))) {
      const wx = this.world.waterCenterX - this.px;
      const wy = this.world.waterCenterY - this.py;
      const wl = Math.hypot(wx, wy) || 1;
      fx = wx / wl;
      fy = wy / wl;
    }
    this.aimX = fx;
    this.aimY = fy;
    this.playerYaw = Math.atan2(fx, fy);
  }

  private launchCast() {
    const rod = this.getRod();
    const dist = (48 + this.castPower * 104) * Math.min(1.45, rod.castPower);
    const tx = Math.max(TILE, Math.min((this.world.cols - 2) * TILE, this.px + this.aimX * dist));
    const ty = Math.max(TILE, Math.min((this.world.rows - 2) * TILE, this.py + this.aimY * dist));

    this.bobStartX = this.px;
    this.bobStartY = this.py;
    this.bobTargetX = tx;
    this.bobTargetY = ty;
    this.bobX = this.px;
    this.bobY = this.py;
    this.castFlightT = 0;
    this.didTwitchThisCast = false;
    this.spinIdleTimer = 0;
    this.castWhipPower = this.castPower;
    this.castWhipTimer = 0.42;
    this.syncLureAppearance();
    this.fishingPhase = 'casting';
    audio.playCast();
    this.emitHud();
  }

  private updateFishing(dt: number) {
    if (this.fishingPhase === 'charging') {
      this.castPower += this.castDir * dt * 1.15;
      if (this.castPower >= 1) {
        this.castPower = 1;
        this.castDir = -1;
      } else if (this.castPower <= 0.15) {
        this.castPower = 0.15;
        this.castDir = 1;
      }
      return;
    }

    if (this.fishingPhase === 'casting') {
      this.castFlightT += dt * 1.8;
      const t = Math.min(1, this.castFlightT);
      this.bobX = this.bobStartX + (this.bobTargetX - this.bobStartX) * t;
      this.bobY = this.bobStartY + (this.bobTargetY - this.bobStartY) * t;
      if (t >= 1) {
        if (!isWaterTile(this.getTile(this.bobX / TILE, this.bobY / TILE))) {
          this.showNotice('Бросайте в воду!', 2.0);
          this.resetFishing();
          return;
        }
        this.spawnRipple(this.bobX, this.bobY, 1.35);
        this.spawnDrops(this.bobX * WORLD_UNIT, 0.25, this.bobY * WORLD_UNIT, 8, this.splashMat);
        audio.playSplash(0.55);
        const rod = this.getRod();
        const bait = this.getActiveBait();
        if (rod.kind === 'spinning') {
          this.fishingPhase = 'retrieving';
          this.retrieveProgress = 1;
          this.lureDepthM = Math.min(this.water.depthMeters, Math.max(0.5, this.water.depthMeters * 0.45));
          this.waitTimer = 1.4 + Math.random() * 1.8;
        } else {
          this.fishingPhase = 'waiting';
          this.nibbleCount = 0;
          const bMult = bait?.biteSpeedMult || 1;
          this.waitTimer = (2.1 + Math.random() * 2.8) / bMult;
        }
        this.emitHud();
      }
      return;
    }

    if (this.fishingPhase === 'waiting') {
      this.bobDip = Math.sin(this.elapsed * 3.5) * 0.03;
      this.waitTimer -= dt;
      if (this.waitTimer <= 0) {
        if (this.nibbleCount < 1 && Math.random() < 0.65) {
          this.nibbleCount += 1;
          this.fishingPhase = 'nibble';
          this.waitTimer = 0.55 + Math.random() * 0.5;
          this.spawnRipple(this.bobX, this.bobY, 0.85);
          audio.playSplash(0.28);
        } else {
          this.fishingPhase = 'bite';
          this.biteWindow = 2.6;
          this.spawnRipple(this.bobX, this.bobY, 1.5);
          audio.playBiteAlert();
          this.showNotice('КЛЮЁТ! Подсекайте!', 2.2);
        }
        this.emitHud();
      }
      return;
    }

    if (this.fishingPhase === 'nibble') {
      this.bobDip = -0.09 + Math.sin(this.elapsed * 18) * 0.05;
      this.waitTimer -= dt;
      if (this.waitTimer <= 0) {
        this.fishingPhase = 'bite';
        this.biteWindow = 2.5;
        this.spawnRipple(this.bobX, this.bobY, 1.45);
        audio.playBiteAlert();
        this.showNotice('КЛЮЁТ! Подсекайте!', 2.2);
        this.emitHud();
      }
      return;
    }

    if (this.fishingPhase === 'retrieving') {
      const reel = this.getReel();
      const speedNorm = this.retrieveSpeed / 30;
      const activelyReeling = this.lmbDown;
      if (activelyReeling) {
        this.spinIdleTimer = 0;
        const moveBack = (0.08 + speedNorm * 0.24) * (reel.speedMult || 1);
        this.retrieveProgress -= moveBack * dt;
        this.retrieveStyle = this.retrieveSpeed > 22 ? 'surface' : this.retrieveSpeed < 7 ? 'bottom' : 'steady';
        this.bobX = this.px + (this.bobTargetX - this.px) * Math.max(0, this.retrieveProgress);
        this.bobY = this.py + (this.bobTargetY - this.py) * Math.max(0, this.retrieveProgress);
        const maxD = this.water.depthMeters;
        this.lureDepthM = Math.max(0.4, Math.min(maxD, maxD * (1 - speedNorm * 0.78)));
        this.waitTimer -= dt * (1.2 + speedNorm * 0.6);
        this.reelTickTimer -= dt;
        if (this.reelTickTimer <= 0) {
          this.reelTickTimer = 0.22 - speedNorm * 0.1;
          audio.playReelTick(0.18 + speedNorm * 0.2);
        }
        if (Math.random() < 0.08) this.spawnRipple(this.bobX, this.bobY, 0.55);

        // Animate active spinning lure
        const spinRate = 8 + speedNorm * 14;
        this.lureRig.spinnerBlade.rotation.z += dt * spinRate * 2.2;
        this.lureRig.spoonMesh.rotation.y = Math.sin(this.elapsed * spinRate) * 0.55;
        this.lureRig.wobblerGroup.rotation.y = Math.sin(this.elapsed * (spinRate * 0.85)) * 0.28;
        this.lureRig.wobblerGroup.rotation.z = Math.sin(this.elapsed * (spinRate * 1.1)) * 0.12;
      } else {
        // Spinning rule: no fish may bite while the lure sits still!
        this.retrieveStyle = 'pause';
        this.lureDepthM = Math.min(this.water.depthMeters, this.lureDepthM + dt * 0.55);
        this.spinIdleTimer += dt;
        if (this.spinIdleTimer >= 1.6) {
          this.spinIdleTimer = -2.2;
          this.showNotice('Тяните катушку (ЛКМ)! На стоячую приманку не клюёт', 2.4);
        }
        this.lureRig.wobblerGroup.rotation.y *= 0.9;
        this.lureRig.wobblerGroup.rotation.z *= 0.9;
        this.lureRig.spoonMesh.rotation.y *= 0.9;
      }

      if (this.retrieveProgress <= 0.08) {
        this.resetFishing();
        return;
      }
      if (activelyReeling && this.waitTimer <= 0) {
        this.fishingPhase = 'bite';
        this.biteWindow = 2.4;
        this.spawnRipple(this.bobX, this.bobY, 1.5);
        audio.playBiteAlert();
        this.showNotice('ПОКЛЁВКА! Подсекайте!', 2.2);
        this.emitHud();
      }
      return;
    }

    if (this.fishingPhase === 'bite') {
      this.bobDip = -0.22 + Math.sin(this.elapsed * 26) * 0.06;
      this.biteWindow -= dt;
      if (this.biteWindow <= 0) {
        this.showNotice('Упустили поклёвку', 1.5);
        this.resetFishing();
      }
      return;
    }

    if (this.fishingPhase === 'fighting') {
      const rod = this.getRod();
      const reel = this.getReel();
      const line = this.getActiveLine();
      const lineRes = line?.tensionResistance || 1.0;

      this.surgeTimer -= dt;
      if (this.surgeTimer <= 0) {
        this.fishPulling = !this.fishPulling;
        this.surgeTimer = this.fishPulling ? 0.65 + Math.random() * 0.95 : 1.0 + Math.random() * 1.1;
      }

      const maxLoad = Math.max(this.rodLoad, this.reelLoad, this.lineLoad);
      if (this.lmbDown) {
        const pullPower = (0.16 * reel.reelPower) / Math.max(0.7, maxLoad * 0.92);
        this.fishProgress += this.fishPulling ? pullPower * 0.18 * dt : pullPower * 0.85 * dt;
        this.tension += ((this.fishPulling ? 0.72 * Math.max(0.85, maxLoad * 0.65) : 0.16) / (lineRes * rod.control)) * dt;
        this.reelTickTimer -= dt;
        if (this.reelTickTimer <= 0) {
          this.reelTickTimer = 0.14;
          audio.playReelTick(this.tension);
        }
      } else {
        this.tension -= 0.44 * dt;
        this.fishProgress -= (this.fishPulling ? 0.11 : 0.025) * dt;
      }

      this.tension = Math.max(0, Math.min(1.05, this.tension));
      this.bobX = this.px + (this.bobTargetX - this.px) * Math.max(0.05, 1 - this.fishProgress * 0.88);
      this.bobY = this.py + (this.bobTargetY - this.py) * Math.max(0.05, 1 - this.fishProgress * 0.88);
      if (Math.random() < (this.fishPulling ? 0.2 : 0.07)) {
        this.spawnRipple(this.bobX, this.bobY, this.fishPulling ? 1.25 : 0.7);
      }

      if (this.tension >= 1.0) {
        if (this.weakestPart === 'line' && this.lineLoad > 1.05) this.snapLine();
        else if (this.weakestPart === 'rod' && this.rodLoad > 1.05) this.breakRod();
        else if (this.weakestPart === 'reel' && this.reelLoad > 1.05) this.breakReel();
        else this.escapeFish('Сход! Слишком сильное натяжение');
        return;
      }
      if (this.fishProgress <= 0) {
        this.escapeFish('Рыба ушла!');
        return;
      }
      if (this.fishProgress >= 1) this.finishCatch();
      return;
    }

    if (this.fishingPhase === 'caught' || this.fishingPhase === 'escaped') {
      this.resultTimer -= dt;
      if (this.resultTimer <= 0) this.resetFishing();
    }
  }

  private computeLoads(weightKg: number, strength: number) {
    const rod = this.getRod();
    const reel = this.getReel();
    const line = this.getActiveLine();
    const lineKg = line?.strengthKg || 3.5;
    const reelMaxKg = reel.maxDragKg ?? reel.reelPower * 6.5;
    this.rodLoad = Math.max(0, weightKg / Math.max(1, rod.maxFishKg));
    this.reelLoad = Math.max(0, (weightKg * 0.88 + strength * 0.55) / Math.max(2, reelMaxKg));
    this.lineLoad = Math.max(0, weightKg / Math.max(0.8, lineKg));
    this.weakestPart =
      this.lineLoad >= this.rodLoad && this.lineLoad >= this.reelLoad ? 'line' : this.rodLoad >= this.reelLoad ? 'rod' : 'reel';
  }

  private hookFish() {
    const bait = this.getActiveBait();
    const castTile = this.getTile(this.bobX / TILE, this.bobY / TILE);
    const depthRatio = castTile === GroundTile.WATER_DEEP ? 1.0 : castTile === GroundTile.WATER_MID ? 0.62 : 0.25;
    const rod = this.getRod();
    const targetDepthM = rod.kind === 'spinning' ? this.lureDepthM : this.floatDepthM;
    const shoreInfo = this.getShoreDistanceAtWorld(this.bobX, this.bobY);

    const roll = rollFishCatch(
      this.water,
      this.timeOfDay,
      this.save.equippedRodId,
      bait?.id || 'bait_worm',
      this.retrieveSpeed,
      this.getDepthZoneFromDepth(targetDepthM),
      this.didTwitchThisCast,
      depthRatio,
      shoreInfo.ratio,
    );
    const best = this.save.codex[roll.species.id]?.bestWeightKg || 0;
    roll.caught.isRecord = roll.caught.weightKg > best;

    this.hookedSpecies = roll.species;
    this.hookedCatch = roll.caught;
    this.computeLoads(roll.caught.weightKg, roll.species.strength);
    const maxLoad = Math.max(this.rodLoad, this.reelLoad, this.lineLoad);

    this.fishingPhase = 'fighting';
    this.tension = Math.min(0.62, 0.12 + maxLoad * 0.16);
    this.fishProgress = 0.24;
    this.fishPulling = maxLoad > 1.6;
    this.surgeTimer = 0.8 + Math.random() * 0.9;
    this.spawnRipple(this.bobX, this.bobY, 1.8);
    this.spawnDrops(this.bobX * WORLD_UNIT, 0.3, this.bobY * WORLD_UNIT, 10, this.splashMat);
    audio.playSplash(0.9);
    if (maxLoad > 1.35) this.showNotice(`Снасть перегружена! (${roll.caught.weightKg} кг)`, 2.4);
    this.emitHud();
  }

  private finishCatch() {
    if (!this.hookedSpecies || !this.hookedCatch) {
      this.resetFishing();
      return;
    }
    const bait = this.getActiveBait();
    if (bait && !bait.reusable) this.callbacks.onBaitConsumed(bait.id);

    const sp = this.hookedSpecies;
    const caught = this.hookedCatch;
    this.jumpFish = { x: this.bobX, y: this.bobY, sx: this.bobX, sy: this.bobY, t: 0 };
    (this.jumpFishMesh.material as THREE.MeshStandardMaterial).color.set(sp.primaryColor);
    this.spawnDrops(this.bobX * WORLD_UNIT, 0.35, this.bobY * WORLD_UNIT, 14, this.splashMat);
    audio.playCatch(sp.rarity);
    this.fishingPhase = 'caught';
    this.resultTimer = 0.65;
    this.callbacks.onFishCaught(sp, caught);
    this.showNotice(`Поймано: ${sp.name} (${caught.weightKg} кг)`, 2.6);
  }

  private snapLine() {
    const activeLine = this.getActiveLine();
    audio.playEscape();
    this.fishingPhase = 'escaped';
    this.resultTimer = 0.7;
    if (activeLine) this.callbacks.onLineSnap(activeLine.id);
    this.callbacks.onFishEscaped('Леска порвалась!');
    this.showNotice('Леска порвалась! Купите новую', 3.0);
  }

  private breakRod() {
    const rod = this.getRod();
    audio.playEscape();
    this.fishingPhase = 'escaped';
    this.resultTimer = 0.8;
    if (this.hasEquippedRod()) this.callbacks.onRodBreak(rod.id);
    this.callbacks.onFishEscaped('Удилище сломалось!');
    this.showNotice(`Сломалось удилище: ${rod.name}!`, 3.2);
  }

  private breakReel() {
    const reel = this.getReel();
    audio.playEscape();
    this.fishingPhase = 'escaped';
    this.resultTimer = 0.8;
    if (this.hasEquippedReel()) this.callbacks.onReelBreak(reel.id);
    this.callbacks.onFishEscaped('Катушка сломалась!');
    this.showNotice(`Сломалась катушка: ${reel.name}!`, 3.2);
  }

  private escapeFish(reason: string) {
    audio.playEscape();
    this.fishingPhase = 'escaped';
    this.resultTimer = 0.55;
    this.callbacks.onFishEscaped(reason);
    this.showNotice(reason, 2.2);
  }

  private resetFishing() {
    this.fishingPhase = 'idle';
    this.tension = 0;
    this.fishProgress = 0;
    this.fishPulling = false;
    this.hookedSpecies = null;
    this.hookedCatch = null;
    this.bobDip = 0;
    this.spinIdleTimer = 0;
    this.lureRig.group.visible = false;
    this.fishingLine.visible = false;
    this.playerRig.updateRodBend(0);
    this.fpRig.updateRodBend(0);
  }

  private updateNightThreats(dt: number) {
    if (this.seaDevilCooldown > 0) this.seaDevilCooldown = Math.max(0, this.seaDevilCooldown - dt);
    const danger = this.isNightDangerTime();

    if (this.inBoat && danger) {
      if (this.seaDevilCooldown <= 0 && !this.seaDevilActive) {
        const prevT = this.seaDevilAttackTimer;
        this.seaDevilAttackTimer += dt;
        if (prevT < 2.2 && this.seaDevilAttackTimer >= 2.2) {
          this.showNotice('Опасность! В темноте под лодкой мелькает Морской чёрт — срочно на берег!', 3.2);
          this.spawnRipple(this.px, this.py, 2.2);
        }
        if (this.seaDevilAttackTimer >= 5.5) {
          this.seaDevilActive = true;
          this.seaDevilMesh.visible = true;
          this.seaDevilMesh.position.set(this.px * WORLD_UNIT + 2.5, 0.25, this.py * WORLD_UNIT + 2.0);
          this.spawnRipple(this.px, this.py, 2.5);
          audio.playSplash(1.0);
        }
      } else if (this.seaDevilActive) {
        this.seaDevilMesh.position.y += dt * 1.1;
        this.seaDevilMesh.lookAt(this.px * WORLD_UNIT, 1.0, this.py * WORLD_UNIT);
        if (this.seaDevilMesh.position.y > 2.0) {
          this.seaDevilActive = false;
          this.seaDevilMesh.visible = false;
          this.seaDevilAttackTimer = 0;
          this.seaDevilCooldown = 10;
          this.inBoat = false;
          this.px = this.world.spawnX;
          this.py = this.world.spawnY;
          this.boatX = this.world.boatDockX;
          this.boatY = this.world.boatDockY;
          this.resetFishing();
          this.callbacks.onSeaDevilAttack();
          this.emitHud();
        }
      }
      return;
    } else {
      this.seaDevilAttackTimer = 0;
      this.seaDevilActive = false;
      this.seaDevilMesh.visible = false;
    }

    if (!danger) {
      if (this.beasts.length > 0) {
        for (const b of this.beasts) this.scene.remove(b.mesh);
        this.beasts = [];
      }
      this.playerHp = Math.min(100, this.playerHp + dt * 6);
      return;
    }

    this.beastSpawnTimer -= dt;
    if (this.beastSpawnTimer <= 0 && this.beasts.length < 2) {
      this.beastSpawnTimer = 6.5;
      const a = Math.random() * Math.PI * 2;
      const bx = this.px + Math.cos(a) * 190;
      const by = this.py + Math.sin(a) * 190;
      if (this.canStandAt(bx, by)) {
        const mesh = buildBeastRig();
        this.scene.add(mesh);
        this.beasts.push({ mesh, wx: bx, wy: by, hitCd: 0 });
      }
    }

    for (let i = this.beasts.length - 1; i >= 0; i--) {
      const b = this.beasts[i];
      if (b.hitCd > 0) b.hitCd -= dt;
      const dx = this.px - b.wx;
      const dy = this.py - b.wy;
      const d = Math.hypot(dx, dy) || 1;
      b.wx += (dx / d) * 58 * dt;
      b.wy += (dy / d) * 58 * dt;
      b.mesh.position.set(b.wx * WORLD_UNIT, getWalkSurfaceY(this.world, b.wx, b.wy), b.wy * WORLD_UNIT);
      b.mesh.rotation.y = Math.atan2(dx, dy);
      if (d < 20 && b.hitCd <= 0) {
        b.hitCd = 1.6;
        this.playerHp -= 24;
        audio.playEscape();
        if (this.playerHp <= 0) {
          this.playerHp = 100;
          this.px = this.world.spawnX;
          this.py = this.world.spawnY;
          for (const bb of this.beasts) this.scene.remove(bb.mesh);
          this.beasts = [];
          this.callbacks.onBeastAttack();
          this.emitHud();
          return;
        }
      }
    }
  }

  private spawnRipple(wx: number, wy: number, scale = 1.0) {
    if (this.ripples.length > 26) return;
    const mesh = new THREE.Mesh(this.rippleGeo, this.rippleMat);
    mesh.position.set(wx * WORLD_UNIT, 0.05, wy * WORLD_UNIT);
    mesh.scale.setScalar(scale * 0.4);
    this.scene.add(mesh);
    this.ripples.push({ mesh, age: 0, maxAge: 1.05, baseScale: scale });
  }

  private spawnDrops(x3: number, y3: number, z3: number, count: number, mat: THREE.MeshBasicMaterial) {
    for (let i = 0; i < count && this.drops.length < 70; i++) {
      const mesh = new THREE.Mesh(this.dropGeo, mat);
      mesh.position.set(x3, y3, z3);
      this.scene.add(mesh);
      this.drops.push({
        mesh,
        vx: (Math.random() - 0.5) * 4.5,
        vy: 2.8 + Math.random() * 3.5,
        vz: (Math.random() - 0.5) * 4.5,
        age: 0,
        maxAge: 0.45 + Math.random() * 0.25,
      });
    }
  }

  private updateFX(dt: number) {
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const r = this.ripples[i];
      r.age += dt;
      if (r.age >= r.maxAge) {
        this.scene.remove(r.mesh);
        this.ripples.splice(i, 1);
      } else {
        r.mesh.scale.setScalar(r.baseScale * (0.45 + (r.age / r.maxAge) * 2.2));
      }
    }
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i];
      d.age += dt;
      if (d.age >= d.maxAge) {
        this.scene.remove(d.mesh);
        this.drops.splice(i, 1);
      } else {
        d.vy -= 11 * dt;
        d.mesh.position.x += d.vx * dt;
        d.mesh.position.y += d.vy * dt;
        d.mesh.position.z += d.vz * dt;
        d.mesh.scale.setScalar(Math.max(0.05, 1 - d.age / d.maxAge));
      }
    }
    if (this.jumpFish) {
      this.jumpFish.t += dt * 1.9;
      if (this.jumpFish.t >= 1) {
        this.jumpFish = null;
        this.jumpFishMesh.visible = false;
      } else {
        const t = this.jumpFish.t;
        const wx = this.jumpFish.sx + (this.px - this.jumpFish.sx) * t;
        const wy = this.jumpFish.sy + (this.py - this.jumpFish.sy) * t;
        this.jumpFishMesh.visible = true;
        this.jumpFishMesh.position.set(wx * WORLD_UNIT, 0.25 + Math.sin(t * Math.PI) * 3.1, wy * WORLD_UNIT);
        this.jumpFishMesh.rotation.y += dt * 8;
        this.jumpFishMesh.rotation.x = Math.cos(t * Math.PI) * -0.9;
      }
    }

    if (this.shakingTrees.size > 0 && this.builtWorld?.treeCanopyMesh) {
      let dirty = false;
      const style = this.country.treeStyle;
      const cY = style === 'pine' ? 3.15 : style === 'cypress' ? 2.8 : style === 'palm' ? 2.45 : style === 'bamboo' ? 3.5 : style === 'cactus' ? 1.75 : 2.95;
      for (const [rec, t] of this.shakingTrees) {
        const next = t - dt;
        if (rec.chopped || next <= 0) {
          this.shakingTrees.delete(rec);
          if (!rec.chopped) {
            _dummy.position.set(rec.x, rec.y + cY * rec.baseScale, rec.z);
            _dummy.rotation.set(0, rec.rotY, 0);
            _dummy.scale.setScalar(rec.baseScale);
            _dummy.updateMatrix();
            this.builtWorld.treeCanopyMesh.setMatrixAt(rec.canopyIndex, _dummy.matrix);
            dirty = true;
          }
        } else {
          this.shakingTrees.set(rec, next);
          const wobble = Math.sin(next * 55) * 0.14;
          _dummy.position.set(rec.x + wobble, rec.y + cY * rec.baseScale, rec.z);
          _dummy.rotation.set(0, rec.rotY, wobble * 0.6);
          _dummy.scale.setScalar(rec.baseScale);
          _dummy.updateMatrix();
          this.builtWorld.treeCanopyMesh.setMatrixAt(rec.canopyIndex, _dummy.matrix);
          dirty = true;
        }
      }
      if (dirty) this.builtWorld.treeCanopyMesh.instanceMatrix.needsUpdate = true;
    }

    if (this.weatherPoints.visible) {
      const px3 = this.px * WORLD_UNIT;
      const pz3 = this.py * WORLD_UNIT;
      const pos = this.weatherGeo.attributes.position as THREE.BufferAttribute;
      const fall = this.weather === 'rain' ? 18 : this.weather === 'snow' ? 3.2 : this.weather === 'petals' ? 2.0 : 0.0;
      for (let i = 0; i < pos.count; i++) {
        let x = this.weatherPositions[i * 3];
        let y = this.weatherPositions[i * 3 + 1];
        let z = this.weatherPositions[i * 3 + 2];
        if (fall > 0) {
          y -= fall * dt;
          x += (this.weather === 'petals' ? Math.sin(this.elapsed * 2 + i) * 1.4 : this.weather === 'rain' ? -1.8 : 0.5) * dt;
          if (y < 0) y = 16;
        } else {
          x += Math.sin(this.elapsed * 0.8 + i) * 0.6 * dt;
          y += Math.cos(this.elapsed * 1.2 + i * 2) * 0.35 * dt;
          if (y < 0.8) y = 1.0;
          if (y > 6) y = 5.5;
        }
        if (x < -22) x += 44;
        if (x > 22) x -= 44;
        if (z < -22) z += 44;
        if (z > 22) z -= 44;
        this.weatherPositions[i * 3] = x;
        this.weatherPositions[i * 3 + 1] = y;
        this.weatherPositions[i * 3 + 2] = z;
        pos.setXYZ(i, px3 + x, y, pz3 + z);
      }
      pos.needsUpdate = true;
    }
  }

  private updateAtmosphere() {
    const pal = this.country.palette;
    _skyDay.set(pal.skyDayBot);
    _skySunset.set(pal.skySunsetBot);
    _skyNight.set(pal.skyNightBot);

    const t = this.timeOfDay;
    if (t >= 0.25 && t < 0.68) {
      _skyOut.copy(_skyDay);
      this.sunLight.intensity = 1.85;
      _sunColor.setHex(0xfff1d6);
      this.hemiLight.intensity = 0.86;
      _hemiSky.setHex(0xaed4ff);
      _hemiGround.setHex(0x4b5c3d);
    } else if (t >= 0.68 && t < 0.85) {
      const f = (t - 0.68) / 0.17;
      _skyOut.copy(_skyDay).lerp(_skySunset, f);
      this.sunLight.intensity = THREE.MathUtils.lerp(1.85, 1.05, f);
      _sunColor.setHex(0xffb470);
      this.hemiLight.intensity = THREE.MathUtils.lerp(0.86, 0.52, f);
      _hemiSky.setHex(0xffc99e);
      _hemiGround.setHex(0x3a2e2c);
    } else if (t >= 0.85 || t < 0.18) {
      _skyOut.copy(_skyNight);
      this.sunLight.intensity = 0.44;
      _sunColor.setHex(0x7ca2db);
      this.hemiLight.intensity = 0.38;
      _hemiSky.setHex(0x38507d);
      _hemiGround.setHex(0x141d26);
    } else {
      const f = (t - 0.18) / 0.07;
      _skyOut.copy(_skyNight).lerp(_skyDay, f);
      this.sunLight.intensity = THREE.MathUtils.lerp(0.44, 1.85, f);
      _sunColor.setHex(0xffd9a8);
      this.hemiLight.intensity = THREE.MathUtils.lerp(0.38, 0.86, f);
      _hemiSky.setHex(0x9bc4f2);
      _hemiGround.setHex(0x3d4d38);
    }

    if (this.weather === 'rain' || this.weather === 'mist') {
      _skyOut.lerp(new THREE.Color(0x526575), 0.35);
      this.fog.density = this.weather === 'mist' ? 0.017 : 0.0125;
    } else {
      this.fog.density = 0.0085;
    }

    (this.scene.background as THREE.Color).copy(_skyOut);
    this.fog.color.copy(_skyOut);
    this.sunLight.color.copy(_sunColor);
    this.hemiLight.color.copy(_hemiSky);
    this.hemiLight.groundColor.copy(_hemiGround);

    if (this.builtWorld) {
      const sunAngle = (t - 0.25) * Math.PI * 2;
      const cx = this.world.cols / 2;
      const cz = this.world.rows / 2;
      const skyR = Math.max(this.world.cols, this.world.rows) * 0.55;
      const sunX = Math.cos(sunAngle) * skyR;
      const sunY = Math.max(12, Math.sin(sunAngle) * 58 + 18);
      const sunZ = -skyR * 0.45;
      this.builtWorld.skyDisc.position.set(cx + sunX, sunY, cz + sunZ);
      const isNight = this.isNightDangerTime();
      (this.builtWorld.skyDisc.material as THREE.MeshBasicMaterial).color.setHex(
        isNight ? 0xdbe8ff : 0xfff0c2,
      );

      // Update sky dome gradient, clouds, stars, northern lights & water sky-reflection
      _v3b.set(sunX, sunY, sunZ).normalize();
      const skyU = this.builtWorld.skyUniforms;
      const topHex = isNight ? pal.skyNightTop : t >= 0.68 && t < 0.85 ? pal.skySunsetTop : pal.skyDayTop;
      const nightFactor = isNight ? 1.0 : t >= 0.68 && t < 0.85 ? (t - 0.68) / 0.17 : 0.0;
      skyU.uHorizonColor.value.copy(_skyOut);
      skyU.uTopColor.value.set(topHex);
      skyU.uNightFactor.value = nightFactor;
      skyU.uSunDir.value.copy(_v3b);
      skyU.uSunColor.value.copy(_sunColor);

      this.builtWorld.sunGlow.material.color.set(isNight ? 0x9ec0ff : _sunColor.getHex());
      this.builtWorld.sunGlow.material.opacity = isNight ? 0.45 : 0.82;
      this.builtWorld.sunGlow.scale.setScalar(isNight ? 24 : 38);

      // Dynamic golden glow on shore & pier lanterns (brighter at dusk/night!)
      const lBoost = 0.25 + nightFactor * 1.1;
      for (const lg of this.builtWorld.lanternGlows) {
        (lg.material as THREE.SpriteMaterial).opacity = Math.min(0.92, 0.18 + nightFactor * 0.72);
        const sc = 1.9 + nightFactor * 1.45;
        lg.scale.set(sc, sc, 1);
      }
      for (const ll of this.builtWorld.lanternLights) {
        ll.intensity = 2.0 + nightFactor * 14.0;
      }

      // Warm amber fireflies at dusk/night, subtle sunlit pollen motes by day
      const moteMat = this.builtWorld.ambientMotes.material as THREE.PointsMaterial;
      moteMat.color.setHex(nightFactor > 0.35 ? 0xd9ff73 : 0xfff0b0);
      moteMat.opacity = Math.min(0.92, 0.28 + nightFactor * 0.65);
      moteMat.size = 0.68 + nightFactor * 0.45;
      this.rimLight.intensity = 0.24 + (1 - nightFactor) * 0.28 * lBoost;

      const wu = this.builtWorld.waterUniforms;
      wu.uSunDir.value.copy(_v3b);
      wu.uSunColor.value.copy(_sunColor);
      wu.uHorizonColor.value.copy(_skyOut);
      wu.uSkyTopColor.value.set(topHex);
    }
  }

  private updateTransforms(_dt: number) {
    const px3 = this.px * WORLD_UNIT;
    const pz3 = this.py * WORLD_UNIT;
    const py3 = this.inBoat ? 0.56 + Math.sin(this.elapsed * 2.5) * 0.045 : getWalkSurfaceY(this.world, this.px, this.py);

    this.playerRig.group.position.set(px3, py3, pz3);
    this.playerRig.group.rotation.y = this.playerYaw;
    this.playerRig.shadowPlane.visible = !this.inBoat;

    const swing = this.moving && !this.inBoat ? Math.sin(this.walkAnim) * 0.55 : 0;
    this.playerRig.leftLeg.rotation.x = swing;
    this.playerRig.rightLeg.rotation.x = -swing;

    // Animate BOTH 3rd-person rig and 1st-person viewmodel with rich expressive kinematics!
    const bobWalkX = this.moving && !this.inBoat ? Math.sin(this.walkAnim * 0.5) * 0.022 : Math.sin(this.elapsed * 1.4) * 0.004;
    const bobWalkY = this.moving && !this.inBoat ? Math.abs(Math.cos(this.walkAnim)) * 0.022 : Math.sin(this.elapsed * 1.9) * 0.006;
    this.fpRig.group.position.set(bobWalkX, -bobWalkY, 0);

    // Reset lateral rod sway smoothly toward resting hand posture
    this.fpRig.rodGroup.rotation.y = THREE.MathUtils.damp(this.fpRig.rodGroup.rotation.y, -0.14, 12, 0.016);
    this.fpRig.rodGroup.rotation.z = THREE.MathUtils.damp(this.fpRig.rodGroup.rotation.z, 0.05, 12, 0.016);

    if (this.chopAnimTimer > 0) {
      const p = 1 - this.chopAnimTimer / 0.28;
      const swingA = p < 0.35 ? -Math.sin((p / 0.35) * (Math.PI / 2)) * 0.65 : Math.sin(((p - 0.35) / 0.65) * Math.PI) * 1.45 - 0.2;
      this.playerRig.rightArm.rotation.x = -swingA * 1.1;
      this.fpRig.axeGroup.rotation.x = 0.24 - swingA * 0.95;
      this.fpRig.axeGroup.rotation.z = -0.08 + swingA * 0.25;
    } else if (this.castWhipTimer > 0) {
      // Dynamic forward rod whip & overshoot harmonic rebound on cast release!
      const p = 1 - this.castWhipTimer / 0.42;
      const whip = p < 0.38
        ? THREE.MathUtils.lerp(-0.46 * this.castWhipPower, 0.78, p / 0.38)
        : Math.cos(((p - 0.38) / 0.62) * Math.PI * 1.8) * 0.48 * Math.pow(1 - p, 1.3);
      this.playerRig.rightArm.rotation.x = whip * 1.1;
      this.playerRig.updateRodBend(whip * 0.72);
      this.fpRig.updateRodBend(whip * 0.92, Math.sin(p * Math.PI) * 0.14);
      this.fpRig.rodGroup.rotation.z = 0.05 - whip * 0.1;
    } else if (this.fishingPhase === 'charging') {
      // Smooth wind-up anticipation pulling rod back & flexed with stored energy
      const wind = this.castPower;
      this.playerRig.rightArm.rotation.x = -wind * 1.05;
      this.playerRig.updateRodBend(-0.22 * wind);
      this.fpRig.updateRodBend(-0.38 * wind, -wind * 0.08);
      this.fpRig.rodGroup.rotation.y = -0.14 - wind * 0.16;
      this.fpRig.rodGroup.rotation.z = 0.05 - wind * 0.12;
      this.fpRig.axeGroup.rotation.x = 0.24;
    } else if (this.fishingPhase === 'retrieving') {
      if (this.lmbDown) {
        const spinRate = 7.5 + (this.retrieveSpeed / 30) * 16;
        this.reelCrankAngle += 0.016 * spinRate;
        this.fpRig.reelCrankPivot.rotation.x = this.reelCrankAngle;
        this.fpRig.reelRotorPivot.rotation.z = -this.reelCrankAngle * 1.6;
        const pulse = Math.sin(this.reelCrankAngle) * 0.048;
        const side = Math.cos(this.reelCrankAngle) * 0.032;
        this.playerRig.rightArm.rotation.x = -0.14 + pulse;
        this.playerRig.updateRodBend(0.16 + pulse);
        this.fpRig.updateRodBend(0.18 + pulse, side * 1.4);
        this.fpRig.rodGroup.rotation.y = -0.14 + side;
      } else {
        this.playerRig.rightArm.rotation.x = -0.06;
        this.playerRig.updateRodBend(0.06);
        this.fpRig.updateRodBend(0.07);
      }
      if (this.twitchKickTimer > 0) {
        const kick = Math.sin((this.twitchKickTimer / 0.24) * Math.PI);
        this.fpRig.rodGroup.rotation.y -= kick * 0.26;
        this.fpRig.updateRodBend(0.32 * kick, -kick * 0.42);
      }
    } else if (this.fishingPhase === 'fighting') {
      const surgeShake = this.fishPulling ? Math.sin(this.elapsed * 30) * 0.072 : Math.sin(this.elapsed * 9) * 0.018;
      const lateralPull = this.fishPulling ? Math.sin(this.elapsed * 5.2) * 0.34 : Math.sin(this.elapsed * 2.1) * 0.12;
      const bend = Math.min(1.08, 0.3 + this.tension * 0.8 + surgeShake);
      if (this.lmbDown && !this.fishPulling) {
        this.reelCrankAngle += 0.016 * 14;
        this.fpRig.reelCrankPivot.rotation.x = this.reelCrankAngle;
        this.fpRig.reelRotorPivot.rotation.z = -this.reelCrankAngle * 1.6;
      }
      this.playerRig.rightArm.rotation.x = -0.25 + surgeShake;
      this.playerRig.updateRodBend(bend);
      this.fpRig.updateRodBend(bend, lateralPull);
      this.fpRig.rodGroup.rotation.z = 0.05 + surgeShake * 0.32;
      this.fpRig.axeGroup.rotation.x = 0.24;
    } else if (this.fishingPhase === 'bite') {
      const shake = Math.sin(this.elapsed * 32) * 0.11;
      this.playerRig.rightArm.rotation.x = shake;
      this.playerRig.updateRodBend(0.4 + shake);
      this.fpRig.updateRodBend(0.42 + shake, Math.cos(this.elapsed * 24) * 0.18);
    } else {
      const idleWave = Math.sin(this.elapsed * 1.6) * 0.02;
      this.playerRig.rightArm.rotation.x = 0;
      this.playerRig.updateRodBend(idleWave);
      this.fpRig.updateRodBend(idleWave, Math.sin(this.elapsed * 1.1) * 0.025);
      this.fpRig.axeGroup.rotation.x = 0.24;
      this.fpRig.axeGroup.rotation.z = -0.08;
    }

    if (this.boatRig.group.visible) {
      const bx3 = this.boatX * WORLD_UNIT;
      const bz3 = this.boatY * WORLD_UNIT;
      const bob = Math.sin(bx3 * 0.62 + this.elapsed * 1.55) * 0.05 + Math.cos(bz3 * 0.54 - this.elapsed * 1.25) * 0.04;
      const pitch = Math.cos(bx3 * 0.62 + this.elapsed * 1.55) * 0.028 + (this.inBoat && this.moving ? -0.022 : 0);
      const roll = Math.sin(bz3 * 0.54 - this.elapsed * 1.25) * 0.042;
      this.boatRig.group.position.set(bx3, bob, bz3);
      this.boatRig.group.rotation.y = this.boatYaw;
      this.boatRig.group.rotation.x = pitch;
      this.boatRig.group.rotation.z = roll;
      if (this.inBoat && this.moving) {
        const oarSwing = Math.sin(this.elapsed * 6.2) * 0.38;
        this.boatRig.oarLeft.rotation.y = oarSwing;
        this.boatRig.oarRight.rotation.y = -oarSwing;
      }
    }

    this.sunLight.position.set(px3 + 24, 34, pz3 + 18);
    this.sunLight.target.position.set(px3, 0, pz3);

    if (this.builtWorld) {
      const ring = this.builtWorld.promptRing;
      let rx = 0;
      let rz = 0;
      let show = false;
      if (this.nearSpot === 'market') { rx = this.world.marketZone.x; rz = this.world.marketZone.y; show = true; }
      else if (this.nearSpot === 'tackle') { rx = this.world.tackleZone.x; rz = this.world.tackleZone.y; show = true; }
      else if (this.nearSpot === 'atlas') { rx = this.world.atlasZone.x; rz = this.world.atlasZone.y; show = true; }
      else if (this.nearSpot === 'worms') { rx = this.world.wormZone.x; rz = this.world.wormZone.y; show = true; }
      else if (this.nearSpot === 'house') { rx = this.world.houseZone.x; rz = this.world.houseZone.y; show = true; }
      else if (this.nearSpot === 'tree' && this.nearTreeRef) { rx = this.nearTreeRef.x; rz = this.nearTreeRef.y; show = true; }
      ring.visible = show && !this.titleMode && this.fishingPhase === 'idle';
      if (ring.visible) {
        ring.position.set(rx * WORLD_UNIT, getWalkSurfaceY(this.world, rx, rz) + 0.08, rz * WORLD_UNIT);
      }
    }
  }

  private updateCamera(dt: number) {
    if (this.titleMode) {
      const cx = this.world.waterCenterX * WORLD_UNIT;
      const cz = this.world.waterCenterY * WORLD_UNIT;
      const angle = this.elapsed * 0.14;
      this.camera.position.set(cx + Math.cos(angle) * 28, 12.5, cz + Math.sin(angle) * 28);
      this.camera.lookAt(this.px * WORLD_UNIT, 1.0, this.py * WORLD_UNIT);
      this.updateFishingLine();
      return;
    }

    const px3 = this.px * WORLD_UNIT;
    const pz3 = this.py * WORLD_UNIT;
    const groundY = this.inBoat ? 0.56 + Math.sin(this.elapsed * 2.5) * 0.045 : getWalkSurfaceY(this.world, this.px, this.py);

    if (this.cameraMode === 'first_person') {
      const headBob = this.moving && !this.inBoat ? Math.abs(Math.sin(this.walkAnim)) * 0.06 : 0;
      const eyeY = groundY + (this.inBoat ? 1.15 : 1.56) + headBob;
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, px3, 18, dt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, eyeY, 14, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, pz3, 18, dt);

      // Look direction from yaw + pitch
      _v3d.set(
        this.camera.position.x - Math.sin(this.cameraYaw) * Math.cos(this.cameraPitch) * 10,
        this.camera.position.y + Math.sin(this.cameraPitch) * 10,
        this.camera.position.z - Math.cos(this.cameraYaw) * Math.cos(this.cameraPitch) * 10,
      );
      this.camera.lookAt(_v3d);
      this.camera.updateMatrixWorld();
    } else {
      const targetDist = this.inBoat ? this.cameraDist + 3.5 : this.cameraDist;
      const horiz = Math.cos(this.cameraPitch) * targetDist;
      const vert = Math.sin(this.cameraPitch) * targetDist;
      _camDesired.set(px3 + Math.sin(this.cameraYaw) * horiz, vert + groundY + 0.6, pz3 + Math.cos(this.cameraYaw) * horiz);
      _camTarget.set(px3, groundY + 1.15, pz3);
      if (this.fishingPhase === 'waiting' || this.fishingPhase === 'retrieving' || this.fishingPhase === 'bite' || this.fishingPhase === 'fighting') {
        _camTarget.x = THREE.MathUtils.lerp(px3, this.bobX * WORLD_UNIT, 0.35);
        _camTarget.z = THREE.MathUtils.lerp(pz3, this.bobY * WORLD_UNIT, 0.35);
      }
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _camDesired.x, 7.5, dt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _camDesired.y, 7.5, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _camDesired.z, 7.5, dt);
      this.camera.lookAt(_camTarget);
      this.camera.updateMatrixWorld();
    }

    this.updateFishingLine();
  }

  private updateFishingLine() {
    const lineVisible =
      this.fishingPhase === 'casting' ||
      this.fishingPhase === 'waiting' ||
      this.fishingPhase === 'nibble' ||
      this.fishingPhase === 'retrieving' ||
      this.fishingPhase === 'bite' ||
      this.fishingPhase === 'fighting';

    this.lureRig.group.visible = lineVisible;
    this.fishingLine.visible = lineVisible;
    if (!lineVisible) return;

    const isSpinning = this.getRod().kind === 'spinning';
    this.syncLureAppearance();

    const bx3 = this.bobX * WORLD_UNIT;
    const bz3 = this.bobY * WORLD_UNIT;
    let by3 = isSpinning ? 0.03 + Math.sin(this.elapsed * 5.2) * 0.025 + this.bobDip * 0.5 : 0.06 + this.bobDip;
    if (this.fishingPhase === 'casting') {
      by3 = 1.0 + Math.sin(Math.min(1, this.castFlightT) * Math.PI) * 3.8;
    }
    this.lureRig.group.position.set(bx3, by3, bz3);
    if (isSpinning) {
      this.lureRig.group.lookAt(this.px * WORLD_UNIT, by3, this.py * WORLD_UNIT);
    } else {
      this.lureRig.group.rotation.set(0, 0, 0);
    }
    const biteGlow = this.fishingPhase === 'bite' ? 2.2 : 0.25;
    this.lureRig.floatTopMat.emissiveIntensity = biteGlow;
    this.lureRig.wobblerBodyMat.emissiveIntensity = this.fishingPhase === 'bite' ? 1.6 : 0.18;
    this.lureRig.spoonMat.emissiveIntensity = this.fishingPhase === 'bite' ? 1.8 : 0.22;
    this.lureRig.spinnerBladeMat.emissiveIntensity = this.fishingPhase === 'bite' ? 1.8 : 0.22;

    if (this.cameraMode === 'first_person' && !this.titleMode) {
      this.camera.updateMatrixWorld();
      this.fpRig.rodTipAnchor.updateWorldMatrix(true, false);
      this.fpRig.rodTipAnchor.getWorldPosition(_v3a);
    } else {
      this.playerRig.group.updateMatrixWorld();
      _v3a.copy(this.playerRig.rodTipLocal);
      this.playerRig.rodGroup.localToWorld(_v3a);
    }
    _v3b.set(bx3, by3 + 0.08, bz3);

    const linePos = this.fishingLine.geometry.attributes.position as THREE.BufferAttribute;
    const sag = this.fishingPhase === 'fighting' ? 0.02 : this.fishingPhase === 'casting' ? 0.25 : 0.45;
    for (let i = 0; i <= LINE_SEGMENTS; i++) {
      const t = i / LINE_SEGMENTS;
      _v3c.lerpVectors(_v3a, _v3b, t);
      _v3c.y -= Math.sin(t * Math.PI) * sag;
      linePos.setXYZ(i, _v3c.x, _v3c.y, _v3c.z);
    }
    linePos.needsUpdate = true;
  }

  private getDepthZoneFromDepth(depthM: number): DepthZone {
    const maxD = Math.max(2, this.water?.depthMeters || 6);
    const ratio = depthM / maxD;
    if (depthM <= 1.2 || ratio <= 0.25) return 'surface';
    if (ratio >= 0.68) return 'bottom';
    return 'mid';
  }

  private getShoreDistanceAtWorld(wx: number, wy: number): { distM: number; ratio: number; label: string } {
    if (!this.world || !this.world.shoreDist) return { distM: 0, ratio: 0, label: 'Прибрежье' };
    const tx = Math.max(0, Math.min(this.world.cols - 1, Math.floor(wx / TILE)));
    const ty = Math.max(0, Math.min(this.world.rows - 1, Math.floor(wy / TILE)));
    const tiles = this.world.shoreDist[ty * this.world.cols + tx] || 0;
    const clampedTiles = tiles >= 254 ? 0 : tiles;
    const ratio = Math.max(0, Math.min(1, clampedTiles / Math.max(1, this.world.maxShoreDist || 1)));
    const distM = Math.round(clampedTiles * 2);
    const label = ratio < 0.22 ? 'Прибрежье' : ratio < 0.52 ? 'Средняя вода' : ratio < 0.8 ? 'Дальний свал' : 'Открытая глубина';
    return { distM, ratio, label };
  }

  private getDepthAtWorld(wx: number, wy: number): number {
    const t = this.getTile(wx / TILE, wy / TILE);
    const maxD = Math.max(2, this.water?.depthMeters || 6);
    if (t === GroundTile.WATER_DEEP) return maxD;
    if (t === GroundTile.WATER_MID) return maxD * 0.62;
    if (t === GroundTile.WATER_SHALLOW) return Math.max(1.2, maxD * 0.28);
    return 1.0;
  }

  private findNearestLand(wx: number, wy: number): { x: number; y: number } | null {
    let best: { x: number; y: number } | null = null;
    let bestDist = 64;
    const baseTx = Math.floor(wx / TILE);
    const baseTy = Math.floor(wy / TILE);
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const tx = baseTx + dx;
        const ty = baseTy + dy;
        if (tx < 1 || tx >= this.world.cols - 1 || ty < 1 || ty >= this.world.rows - 1) continue;
        if (!isWalkableTile(this.getTile(tx, ty))) continue;
        const lx = (tx + 0.5) * TILE;
        const ly = (ty + 0.5) * TILE;
        if (!this.canStandAt(lx, ly)) continue;
        const d = Math.hypot(lx - wx, ly - wy);
        if (d < bestDist) {
          bestDist = d;
          best = { x: lx, y: ly };
        }
      }
    }
    return best;
  }

  private emitHud() {
    if (!this.world || !this.water || !this.save) return;
    const rod = this.getRod();
    const bait = this.getActiveBait();
    const isSpinning = rod.kind === 'spinning';
    const previewZone = isSpinning
      ? this.getDepthZoneFromDepth(this.lureDepthM)
      : this.getDepthZoneFromDepth(this.floatDepthM);
    const targetFishPreview =
      this.hasEquippedRod() && bait
        ? getTargetFishPreview(this.water, rod.kind, bait.id, previewZone)
        : [];
    const shore = this.getShoreDistanceAtWorld(this.px, this.py);
    const pdx = this.world.spawnX - this.px;
    const pdy = this.world.spawnY - this.py;
    const pierDistM = Math.round(Math.hypot(pdx, pdy) / 8);

    const hint = this.noticeText
      ? this.noticeText
      : this.houseSceneState === 'inside'
        ? this.nearHouseSpot === 'bed'
          ? 'Лечь спать [E]'
          : this.nearHouseSpot === 'door'
            ? 'Выйти на улицу [E]'
            : this.nearHouseSpot === 'workbench'
              ? 'Улучшить дом [E]'
              : ''
        : this.nearSpot === 'market'
          ? 'Рынок [E]'
          : this.nearSpot === 'tackle'
            ? 'Снасти [E]'
            : this.nearSpot === 'atlas'
              ? 'Карта мира [E]'
              : this.nearSpot === 'house'
                ? (this.save.house?.stage ?? 0) >= 1
                  ? 'Войти в дом [E]'
                  : 'Построить дом [E]'
                : this.nearSpot === 'worms'
                  ? 'Черви [E]'
                  : this.nearSpot === 'boat'
                    ? 'Лодка [B]'
                    : this.nearSpot === 'tree'
                      ? 'Дерево [F]'
                      : '';

    this.callbacks.onHudUpdate({
      day: this.day,
      timeOfDay: this.timeOfDay,
      weather: this.weather,
      fishingPhase: this.fishingPhase,
      castPower: this.castPower,
      tension: this.tension,
      fishProgress: this.fishProgress,
      fishPulling: this.fishPulling,
      hookedFishName: this.hookedSpecies?.name || null,
      nearSpot: this.nearSpot,
      hintText: hint,
      wormsCooldownSec: Math.ceil(this.wormCooldown),
      isSpinning,
      activeLureKind: bait?.kind || null,
      retrieveSpeed: this.retrieveSpeed,
      retrieveProgress: this.retrieveProgress,
      retrieveStyle: this.retrieveStyle,
      lureDepthM: this.lureDepthM,
      depthZone: this.getDepthZoneFromDepth(this.lureDepthM),
      activeLureSpeedRange: bait?.idealSpeed || null,
      floatDepthM: this.floatDepthM,
      floatDepthZone: this.getDepthZoneFromDepth(this.floatDepthM),
      floatMaxDepthM: Math.max(1.5, this.water.depthMeters || 6),
      targetFishPreview,
      rodLoad: this.rodLoad,
      reelLoad: this.reelLoad,
      lineLoad: this.lineLoad,
      weakestPart: this.weakestPart,
      hookedWeightKg: this.hookedCatch?.weightKg || null,
      overloaded: Math.max(this.rodLoad, this.reelLoad, this.lineLoad) > 1.05,
      inBoat: this.inBoat,
      hasBoat: this.hasBoat(),
      boatName: this.hasBoat() ? this.getBoat().name : null,
      canDisembark: this.canDisembark,
      shoreDistanceM: shore.distM,
      waterZoneLabel: shore.label,
      mapWaterType: this.water.type,
      currentDepthM: this.getDepthAtWorld(this.px, this.py),
      toolMode: this.toolMode,
      wood: this.save.wood || 0,
      houseStage: this.save.house?.stage ?? 0,
      houseHasBed: Boolean(this.save.house?.hasBed),
      insideHouse: this.houseSceneState === 'inside',
      houseSceneState: this.houseSceneState,
      nearHouseSpot: this.nearHouseSpot,
      isNightDanger: this.isNightDangerTime(),
      beastActive: this.beasts.length > 0 || this.seaDevilActive,
      playerHp: Math.max(0, Math.round(this.playerHp)),
      pierDistanceM: pierDistM,
      pierDirX: pierDistM > 0 ? pdx / (Math.hypot(pdx, pdy) || 1) : 0,
      pierDirY: pierDistM > 0 ? pdy / (Math.hypot(pdx, pdy) || 1) : 0,
    });
  }
}
