import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { TILE, TopDownWorld, WorldProp, isWaterTile } from './topDownWorld';
import { BoatSpec, Country, GroundTile, HouseState, TreeStyle, WaterBody } from './types';

export const WORLD_UNIT = 1 / TILE; // 1 tile (16 px) = 1.0 3D meter

export function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

export function getTerrainHeightAtTile(world: TopDownWorld, tx: number, ty: number): number {
  const cx = Math.max(0, Math.min(world.cols - 1, Math.floor(tx)));
  const cy = Math.max(0, Math.min(world.rows - 1, Math.floor(ty)));
  const t = world.tiles[cy * world.cols + cx] as GroundTile;
  if (t === GroundTile.WATER_DEEP) return -1.55;
  if (t === GroundTile.WATER_MID) return -0.88;
  if (t === GroundTile.WATER_SHALLOW) return -0.3;
  if (t === GroundTile.SAND) return 0.16;
  if (t === GroundTile.PIER_PLANK || t === GroundTile.PIER_EDGE || t === GroundTile.BRIDGE_POST) {
    return 0.56;
  }
  if (t === GroundTile.PATH) return 0.36;
  const ripple =
    Math.sin(tx * 0.14 + ty * 0.09) * 0.08 +
    Math.cos(tx * 0.07 - ty * 0.13) * 0.06;
  return 0.38 + Math.max(0, ripple);
}

export function getWalkSurfaceY(world: TopDownWorld, wx: number, wy: number): number {
  const tx = wx / TILE;
  const ty = wy / TILE;
  const t =
    world.tiles[
      Math.max(0, Math.min(world.rows - 1, Math.floor(ty))) * world.cols +
        Math.max(0, Math.min(world.cols - 1, Math.floor(tx)))
    ] as GroundTile;
  if (t === GroundTile.PIER_PLANK || t === GroundTile.PIER_EDGE) return 0.58;
  if (isWaterTile(t)) return 0.06;
  return getTerrainHeightAtTile(world, tx, ty);
}

function makeWoodTexture(baseHex: string, darkHex: string, plankGap = 32): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = darkHex;
  for (let i = 0; i < 20; i++) {
    ctx.globalAlpha = 0.12 + (i % 3) * 0.07;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    const y = (i * 6.5) % 128;
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(40, y + ((i % 2) * 3 - 1.5), 85, y - ((i % 2) * 3 - 1.5), 128, y);
    ctx.stroke();
  }
  ctx.globalAlpha = 0.28;
  ctx.fillStyle = darkHex;
  for (let y = 0; y < 128; y += plankGap) {
    ctx.fillRect(0, y, 128, 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeShingleTexture(baseHex: string, darkHex: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = darkHex;
  ctx.lineWidth = 2;
  ctx.globalAlpha = 0.35;
  for (let row = 0; row < 8; row++) {
    const y = row * 16;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(128, y);
    ctx.stroke();
    const off = (row % 2) * 16;
    for (let x = off; x < 128; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, y + 16);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeGroundTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#f2f2f0';
  ctx.fillRect(0, 0, 256, 256);
  // Soft painterly patches for natural meadow variation
  for (let i = 0; i < 90; i++) {
    const x = (i * 97) % 256;
    const y = (i * 53) % 256;
    const r = 10 + (i % 18);
    const v = 224 + (i % 24);
    ctx.fillStyle = `rgba(${v},${v},${v - 4},0.22)`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  // Crisp grass-blade micro detail
  for (let i = 0; i < 1600; i++) {
    const x = (i * 73 + (i >> 3) * 19) % 256;
    const y = (i * 41 + (i >> 2) * 31) % 256;
    const v = 198 + (i % 48);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(x, y, 2, 3 + (i % 3));
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(34, 34);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeBarkTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#e8e8e8';
  ctx.fillRect(0, 0, 128, 128);
  for (let x = 0; x < 128; x += 6) {
    const v = 155 + ((x * 23) % 70);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(x, 0, 3 + (x % 2), 128);
    ctx.fillStyle = `rgba(40,32,26,0.32)`;
    ctx.fillRect(x + 4, (x * 17) % 64, 1.5, 42 + (x % 28));
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeStoneTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#dadada';
  ctx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 420; i++) {
    const x = (i * 59) % 128;
    const y = (i * 83) % 128;
    const w = 3 + (i % 7);
    const v = 150 + (i % 85);
    ctx.fillStyle = `rgba(${v},${v},${v},0.42)`;
    ctx.fillRect(x, y, w, w);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeGlowSpriteTexture(innerHex: string, midHex: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
  g.addColorStop(0, innerHex);
  g.addColorStop(0.28, midHex);
  g.addColorStop(1, 'rgba(255,220,150,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeContactShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0, 'rgba(0,0,0,0.45)');
  g.addColorStop(0.55, 'rgba(0,0,0,0.18)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createWorldLabelSprite(text: string, accentHex: string): THREE.Sprite {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 64);

  // Crisp wood-framed sign badge
  ctx.fillStyle = 'rgba(24, 18, 14, 0.88)';
  ctx.beginPath();
  ctx.roundRect(12, 8, 232, 46, 10);
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = accentHex;
  ctx.stroke();

  ctx.fillStyle = '#faf3e3';
  ctx.font = 'bold 26px "Rubik", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 32);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: true,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(3.2, 0.8, 1);
  return sprite;
}

function createGabledRoofGeometry(width: number, depth: number, height: number, overhang = 0.45): THREE.BufferGeometry {
  const hw = width / 2 + overhang;
  const shape = new THREE.Shape();
  shape.moveTo(-hw, 0);
  shape.lineTo(0, height);
  shape.lineTo(hw, 0);
  shape.lineTo(hw - 0.14, -0.12);
  shape.lineTo(0, height - 0.16);
  shape.lineTo(-hw + 0.14, -0.12);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: depth + overhang * 2,
    bevelEnabled: false,
  });
  geo.translate(0, 0, -(depth + overhang * 2) / 2);
  return geo;
}

function normalizeForMerge(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const out = g.index ? g.toNonIndexed() : g.clone();
  if (!out.getAttribute('normal')) out.computeVertexNormals();
  return out;
}

function buildTreeCanopyGeometry(style: TreeStyle): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  if (style === 'pine') {
    // Realistic 3-tier Russian/Nordic spruce (ель)!
    const t1 = new THREE.ConeGeometry(1.75, 2.2, 7);
    t1.translate(0, -0.55, 0);
    const t2 = new THREE.ConeGeometry(1.32, 2.0, 7);
    t2.translate(0, 0.72, 0);
    const t3 = new THREE.ConeGeometry(0.84, 1.75, 7);
    t3.translate(0, 1.88, 0);
    parts.push(t1, t2, t3);
  } else if (style === 'cypress') {
    const t1 = new THREE.ConeGeometry(0.95, 2.6, 7);
    t1.translate(0, -0.2, 0);
    const t2 = new THREE.ConeGeometry(0.75, 2.4, 7);
    t2.translate(0, 1.3, 0);
    const t3 = new THREE.ConeGeometry(0.45, 1.7, 7);
    t3.translate(0, 2.6, 0);
    parts.push(t1, t2, t3);
  } else if (style === 'palm') {
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const frond = new THREE.BoxGeometry(0.46, 0.12, 2.35);
      frond.translate(0, 0, 1.1);
      frond.rotateX(0.38);
      frond.rotateY(a);
      parts.push(frond);
    }
    const top = new THREE.DodecahedronGeometry(0.42, 0);
    parts.push(top);
  } else if (style === 'bamboo') {
    const p1 = new THREE.DodecahedronGeometry(0.72, 0);
    p1.translate(0.28, 0.3, 0);
    const p2 = new THREE.DodecahedronGeometry(0.65, 0);
    p2.translate(-0.25, -0.1, 0.25);
    const p3 = new THREE.DodecahedronGeometry(0.58, 0);
    p3.translate(0, 0.85, -0.18);
    parts.push(p1, p2, p3);
  } else if (style === 'cactus') {
    const arm1 = new THREE.CylinderGeometry(0.18, 0.2, 1.0, 6);
    arm1.rotateZ(Math.PI / 2);
    arm1.translate(0.48, -0.35, 0);
    const arm1Up = new THREE.CylinderGeometry(0.17, 0.19, 0.9, 6);
    arm1Up.translate(0.92, 0.08, 0);
    const arm2 = new THREE.CylinderGeometry(0.17, 0.19, 0.78, 6);
    arm2.rotateZ(-Math.PI / 2);
    arm2.translate(-0.42, -0.05, 0);
    const arm2Up = new THREE.CylinderGeometry(0.16, 0.18, 0.72, 6);
    arm2Up.translate(-0.78, 0.3, 0);
    parts.push(arm1, arm1Up, arm2, arm2Up);
  } else {
    // Rich clustered foliage canopy (birch, sakura, willow, baobab, autumn)
    const c1 = new THREE.DodecahedronGeometry(1.18, 0);
    c1.translate(0, 0.25, 0);
    const c2 = new THREE.DodecahedronGeometry(0.92, 0);
    c2.translate(0.72, -0.12, 0.32);
    const c3 = new THREE.DodecahedronGeometry(0.88, 0);
    c3.translate(-0.68, -0.15, -0.35);
    const c4 = new THREE.DodecahedronGeometry(0.74, 0);
    c4.translate(0.05, 0.92, 0.15);
    parts.push(c1, c2, c3, c4);
  }

  const normalized = parts.map(normalizeForMerge);
  const merged = mergeGeometries(normalized, false);
  for (const p of parts) p.dispose();
  for (const n of normalized) n.dispose();
  if (!merged) return new THREE.ConeGeometry(1.4, 3.2, 7);
  merged.computeVertexNormals();
  return merged;
}

export interface TreeInstanceRecord {
  prop: WorldProp;
  trunkIndex: number;
  canopyIndex: number;
  stumpIndex: number;
  baseScale: number;
  x: number;
  y: number;
  z: number;
  rotY: number;
  chopped: boolean;
}

export interface SolidCollider {
  x: number; // world px
  y: number;
  r: number; // world px
}

export interface BuiltWorld {
  root: THREE.Group;
  waterMesh: THREE.Mesh;
  waterUniforms: {
    uTime: { value: number };
    uSunDir: { value: THREE.Vector3 };
    uSunColor: { value: THREE.Color };
    uHorizonColor: { value: THREE.Color };
    uSkyTopColor: { value: THREE.Color };
  };
  skyUniforms: {
    uTime: { value: number };
    uTopColor: { value: THREE.Color };
    uHorizonColor: { value: THREE.Color };
    uNightFactor: { value: number };
    uAurora: { value: number };
    uSunDir: { value: THREE.Vector3 };
    uSunColor: { value: THREE.Color };
  };
  skyDome: THREE.Mesh;
  skyDisc: THREE.Mesh;
  sunGlow: THREE.Sprite;
  cloudsGroup: THREE.Group;
  birdsGroup: THREE.Group;
  ambientMotes: THREE.Points;
  ambientMoteBase: Float32Array;
  campfireLight: THREE.PointLight | null;
  campfireFlames: THREE.Mesh[];
  smokePuffs: THREE.Mesh[];
  chimneyPos: THREE.Vector3;
  lanternLights: THREE.PointLight[];
  lanternGlows: THREE.Sprite[];
  houseGroup: THREE.Group;
  houseStage0: THREE.Group;
  houseStage1: THREE.Group;
  houseStage2: THREE.Group;
  houseDoorPivot: THREE.Group;
  houseLabel: THREE.Sprite;
  treeRecords: TreeInstanceRecord[];
  treeTrunkMesh: THREE.InstancedMesh | null;
  treeCanopyMesh: THREE.InstancedMesh | null;
  treeStumpMesh: THREE.InstancedMesh | null;
  colliders: SolidCollider[];
  promptRing: THREE.Mesh;
  dispose: () => void;
}

export function buildWorld3D(
  world: TopDownWorld,
  country: Country,
  water: WaterBody,
  maxAnisotropy: number,
  isSoftwareGl: boolean,
  initialHouse: HouseState,
): BuiltWorld {
  const root = new THREE.Group();
  const colliders: SolidCollider[] = [];
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(obj: T): T => {
    disposables.push(obj);
    return obj;
  };

  const pal = country.palette;
  const colGrass = new THREE.Color(pal.grass);
  const colGrassDark = new THREE.Color(pal.grassDark);
  const colSand = new THREE.Color(pal.sand);
  const colSoil = new THREE.Color(pal.soil);
  const colWaterBedDeep = new THREE.Color(pal.waterDeep).multiplyScalar(0.5);
  const colWaterBedShallow = new THREE.Color(pal.sand).lerp(new THREE.Color(pal.waterTop), 0.35);
  const colStone = new THREE.Color(pal.stone);
  const colStoneDark = new THREE.Color(pal.stoneDark);
  const colMountainFar = new THREE.Color(pal.mountainFar);
  const colMountainNear = new THREE.Color(pal.mountainNear);

  const groundTex = track(makeGroundTexture());
  groundTex.anisotropy = maxAnisotropy;
  const barkTex = track(makeBarkTexture());
  barkTex.anisotropy = maxAnisotropy;
  const stoneTex = track(makeStoneTexture());
  stoneTex.anisotropy = maxAnisotropy;
  const woodTex = track(makeWoodTexture('#8f633b', '#4d321c', 26));
  woodTex.anisotropy = maxAnisotropy;
  const logTex = track(makeWoodTexture('#78502e', '#3c2514', 20));
  logTex.anisotropy = maxAnisotropy;
  const roofShingle = track(makeShingleTexture('#633a27', '#2f1a10'));
  roofShingle.anisotropy = maxAnisotropy;
  const greenShingle = track(makeShingleTexture('#2c5944', '#163024'));
  greenShingle.anisotropy = maxAnisotropy;
  const sunGlowTex = track(makeGlowSpriteTexture('rgba(255,250,220,0.95)', 'rgba(255,204,112,0.42)'));
  const lanternGlowTex = track(makeGlowSpriteTexture('rgba(255,235,175,0.85)', 'rgba(255,168,68,0.34)'));

  // --- 1. Heightmapped Terrain Mesh ---
  const segX = Math.floor((world.cols - 1) / 2);
  const segZ = Math.floor((world.rows - 1) / 2);
  const tGeo = track(new THREE.PlaneGeometry(world.cols, world.rows, segX, segZ));
  tGeo.rotateX(-Math.PI / 2);
  tGeo.translate(world.cols / 2, 0, world.rows / 2);

  const posAttr = tGeo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(posAttr.count * 3);
  const tmpColor = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const tx = Math.max(0, Math.min(world.cols - 1, Math.floor(x)));
    const tz = Math.max(0, Math.min(world.rows - 1, Math.floor(z)));
    const tile = world.tiles[tz * world.cols + tx] as GroundTile;
    let h = getTerrainHeightAtTile(world, x, z);

    const edgeDist = Math.min(x, world.cols - x, z, world.rows - z);
    if (!isWaterTile(tile) && edgeDist < 12) {
      const lift = (1 - edgeDist / 12) * 4.4;
      h += lift * (0.65 + 0.35 * Math.sin(x * 0.25 + z * 0.2));
    }
    posAttr.setY(i, h);

    if (tile === GroundTile.WATER_DEEP) tmpColor.copy(colWaterBedDeep);
    else if (tile === GroundTile.WATER_MID) tmpColor.copy(colWaterBedShallow).lerp(colWaterBedDeep, 0.55);
    else if (tile === GroundTile.WATER_SHALLOW) tmpColor.copy(colWaterBedShallow);
    else if (tile === GroundTile.SAND) tmpColor.copy(colSand);
    else if (tile === GroundTile.PATH || tile === GroundTile.PIER_PLANK || tile === GroundTile.PIER_EDGE) {
      tmpColor.copy(colSoil);
    } else if (tile === GroundTile.GRASS_ALT) {
      tmpColor.copy(colGrassDark);
    } else {
      const mix = (Math.sin(x * 0.35) * Math.cos(z * 0.31) + 1) * 0.5;
      tmpColor.copy(colGrass).lerp(colGrassDark, mix * 0.45);
    }
    if (edgeDist < 5 && !isWaterTile(tile)) {
      tmpColor.lerp(colStoneDark, (1 - edgeDist / 5) * 0.45);
    }
    colors[i * 3] = tmpColor.r;
    colors[i * 3 + 1] = tmpColor.g;
    colors[i * 3 + 2] = tmpColor.b;
  }
  tGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  tGeo.computeVertexNormals();

  const tMat = track(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: groundTex,
      bumpMap: groundTex,
      bumpScale: 0.08,
      roughness: 0.9,
      metalness: 0.02,
      flatShading: false,
    }),
  );
  const terrainMesh = new THREE.Mesh(tGeo, tMat);
  terrainMesh.receiveShadow = true;
  root.add(terrainMesh);

  // Outer perimeter ground & rolling mountain range
  const outerGeo = track(
    new THREE.RingGeometry(Math.max(world.cols, world.rows) * 0.45, Math.max(world.cols, world.rows) * 1.45, 36),
  );
  outerGeo.rotateX(-Math.PI / 2);
  const outerMat = track(new THREE.MeshStandardMaterial({ color: colGrassDark, roughness: 0.96 }));
  const outerPlane = new THREE.Mesh(outerGeo, outerMat);
  outerPlane.position.set(world.cols / 2, 0.25, world.rows / 2);
  root.add(outerPlane);

  // Two-layered snow-capped alpine / fjord mountain ranges around the horizon!
  const makeMountainGeo = (r: number, h: number, segs: number, snowLine: number, baseCol: THREE.Color, peakCol: THREE.Color) => {
    const g = track(new THREE.ConeGeometry(r, h, segs, 3));
    const p = g.attributes.position as THREE.BufferAttribute;
    const cols = new Float32Array(p.count * 3);
    const tc = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const vx = p.getX(i);
      const vy = p.getY(i);
      const vz = p.getZ(i);
      const nh = (vy + h * 0.5) / h;
      // Subtle craggy silhouette displacement on mid-vertices
      if (nh > 0.05 && nh < 0.96) {
        const crag = 1 + Math.sin(vx * 0.22 + vz * 0.19) * 0.16;
        p.setX(i, vx * crag);
        p.setZ(i, vz * crag);
      }
      if (nh > snowLine) {
        tc.copy(baseCol).lerp(peakCol, Math.min(1, (nh - snowLine) / 0.24));
      } else {
        tc.copy(baseCol).multiplyScalar(0.84 + nh * 0.24);
      }
      cols[i * 3] = tc.r;
      cols[i * 3 + 1] = tc.g;
      cols[i * 3 + 2] = tc.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    g.computeVertexNormals();
    return g;
  };
  const snowCol = new THREE.Color(country.id === 'eg' ? 0xd9be8c : country.id === 'br' ? colMountainNear : 0xeef5fc);
  const mtnCount = 38;
  const mtnGeo = makeMountainGeo(34, 52, 8, country.id === 'no' || country.id === 'ca' ? 0.58 : 0.72, colMountainNear, snowCol);
  const mtnMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      map: stoneTex,
      bumpMap: stoneTex,
      bumpScale: 0.25,
      roughness: 0.92,
      flatShading: true,
    }),
  );
  const mtnMesh = new THREE.InstancedMesh(mtnGeo, mtnMat, mtnCount);
  const dummy = new THREE.Object3D();
  const radiusX = world.cols * 0.72;
  const radiusZ = world.rows * 0.72;
  for (let i = 0; i < mtnCount; i++) {
    const a = (i / mtnCount) * Math.PI * 2 + (water.seed % 7) * 0.1;
    const isFar = i % 2 === 0;
    const distScale = isFar ? 1.18 + (i % 3) * 0.12 : 0.96 + (i % 3) * 0.08;
    const mx = world.cols / 2 + Math.cos(a) * radiusX * distScale;
    const mz = world.rows / 2 + Math.sin(a) * radiusZ * distScale;
    const sy = (isFar ? 1.15 : 0.78) + ((i * 19 + water.seed) % 10) * 0.11;
    const sx = (isFar ? 1.15 : 0.95) + ((i * 11) % 7) * 0.16;
    dummy.position.set(mx, 17 * sy - 4, mz);
    dummy.rotation.set(0, a * 1.7, 0);
    dummy.scale.set(sx, sy, sx * 0.85);
    dummy.updateMatrix();
    mtnMesh.setMatrixAt(i, dummy.matrix);
    mtnMesh.setColorAt(i, isFar ? new THREE.Color(0xffffff).lerp(colMountainFar, 0.22) : new THREE.Color(0xffffff));
  }
  mtnMesh.instanceMatrix.needsUpdate = true;
  if (mtnMesh.instanceColor) mtnMesh.instanceColor.needsUpdate = true;
  mtnMesh.computeBoundingSphere();
  root.add(mtnMesh);

  // Procedural Atmospheric Sky Dome (gradient + sunset band + twinkling stars + aurora!)
  const skyUniforms = {
    uTime: { value: 0 },
    uTopColor: { value: new THREE.Color(pal.skyDayTop) },
    uHorizonColor: { value: new THREE.Color(pal.skyDayBot) },
    uNightFactor: { value: 0.0 },
    uAurora: { value: pal.aurora ? 1.0 : 0.0 },
    uSunDir: { value: new THREE.Vector3(0.4, 0.5, -0.7).normalize() },
    uSunColor: { value: new THREE.Color(0xfff0c2) },
  };
  const skyDomeGeo = track(new THREE.SphereGeometry(Math.max(world.cols, world.rows) * 1.45, 24, 16));
  const skyDomeMat = track(
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: skyUniforms,
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uTopColor;
        uniform vec3 uHorizonColor;
        uniform float uNightFactor;
        uniform float uAurora;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        varying vec3 vWorldDir;

        float hash21(vec2 p) {
          p = fract(p * vec2(234.34, 435.345));
          p += dot(p, p + 34.23);
          return fract(p.x * p.y);
        }

        float vnoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
            mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }

        float fbm(vec2 p) {
          float s = 0.0;
          float a = 0.52;
          for (int i = 0; i < 4; i++) {
            s += a * vnoise(p);
            p = p * 2.06 + vec2(1.7, 9.2);
            a *= 0.5;
          }
          return s;
        }

        void main() {
          vec3 dir = normalize(vWorldDir);
          float h = clamp(dir.y, 0.0, 1.0);
          vec3 col = mix(uHorizonColor, uTopColor, pow(h, 0.52));

          // Soft atmospheric golden-hour scattering near horizon & sun halo
          vec3 sDir = normalize(uSunDir);
          float sunDot = max(0.0, dot(dir, sDir));
          float horizonBand = pow(1.0 - h, 4.0);
          col += mix(uHorizonColor, uSunColor, 0.65) * horizonBand * (0.28 + sunDot * 0.25);
          col += uSunColor * pow(sunDot, 8.0) * 0.34;
          col += uSunColor * pow(sunDot, 92.0) * 0.85;

          // Layered drifting procedural FBM clouds lit warmly by the sun!
          if (dir.y > 0.03) {
            vec2 cloudUv = dir.xz / (dir.y + 0.19) * 1.45 + vec2(uTime * 0.012, uTime * 0.005);
            float cl = fbm(cloudUv);
            float cl2 = fbm(cloudUv * 2.1 - vec2(uTime * 0.008, 0.0));
            float density = smoothstep(0.47, 0.78, cl * 0.72 + cl2 * 0.32) * smoothstep(0.03, 0.18, dir.y);
            vec3 cloudDay = mix(vec3(0.76, 0.84, 0.94), vec3(1.0, 0.98, 0.94), smoothstep(0.45, 0.85, cl + sunDot * 0.28));
            vec3 cloudNight = vec3(0.16, 0.22, 0.36);
            vec3 cloudCol = mix(cloudDay, cloudNight, uNightFactor * 0.88);
            cloudCol += uSunColor * pow(sunDot, 4.0) * 0.38 * (1.0 - uNightFactor * 0.8);
            col = mix(col, cloudCol, density * (0.76 - uNightFactor * 0.32));
          }

          // Twinkling night stars & subtle Milky Way dust glow
          if (uNightFactor > 0.05 && dir.y > 0.06) {
            float mw = exp(-pow(dir.x * 1.6 - dir.z * 0.8 + 0.15, 2.0) * 6.0) * smoothstep(0.06, 0.55, dir.y);
            col += vec3(0.18, 0.26, 0.45) * mw * uNightFactor * 0.36;
            vec2 starUv = floor(dir.xz / max(0.14, dir.y) * 110.0);
            float n = hash21(starUv);
            if (n > 0.990) {
              float tw = 0.52 + 0.48 * sin(uTime * 3.1 + n * 420.0);
              vec3 stCol = n > 0.997 ? vec3(1.0, 0.92, 0.78) : vec3(0.84, 0.93, 1.0);
              col += stCol * tw * uNightFactor * smoothstep(0.06, 0.42, dir.y);
            }
          }

          // Shimmering dual-curtain Northern Lights in Norway at dusk/night!
          if (uAurora > 0.5 && uNightFactor > 0.15 && dir.y > 0.1 && dir.y < 0.78) {
            float wave = sin(dir.x * 4.8 + uTime * 0.36) * 0.08 + sin(dir.z * 6.8 - uTime * 0.22) * 0.05;
            float band = smoothstep(0.2, 0.37, dir.y + wave) * (1.0 - smoothstep(0.46, 0.74, dir.y + wave));
            float curtain = 0.45 + 0.55 * sin(dir.x * 14.0 + dir.z * 6.0 + uTime * 0.82);
            vec3 aCol = mix(vec3(0.12, 0.98, 0.62), vec3(0.48, 0.48, 1.0), smoothstep(0.26, 0.64, dir.y));
            col += aCol * band * curtain * uNightFactor * 0.58;
          }

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    }),
  );
  const skyDome = new THREE.Mesh(skyDomeGeo, skyDomeMat);
  skyDome.position.set(world.cols / 2, 0, world.rows / 2);
  root.add(skyDome);

  // Sun / Moon Disc + Additive Golden Bloom Halo Sprite
  const skyDisc = new THREE.Mesh(
    track(new THREE.SphereGeometry(5.2, 16, 16)),
    track(new THREE.MeshBasicMaterial({ color: 0xfff5d4, fog: false })),
  );
  const sunGlow = new THREE.Sprite(
    track(
      new THREE.SpriteMaterial({
        map: sunGlowTex,
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      }),
    ),
  );
  sunGlow.scale.set(34, 34, 1);
  skyDisc.add(sunGlow);
  root.add(skyDisc);

  const cloudsGroup = new THREE.Group();
  const cloudMat = track(new THREE.MeshStandardMaterial({ color: 0xf7fbff, roughness: 0.98, fog: true }));
  const cloudGeo = track(new THREE.DodecahedronGeometry(3.2, 0));
  for (let i = 0; i < 14; i++) {
    const cg = new THREE.Group();
    const a = (i / 14) * Math.PI * 2;
    const dist = 42 + (i % 4) * 24;
    cg.position.set(world.cols / 2 + Math.cos(a) * dist, 28 + (i % 3) * 6, world.rows / 2 + Math.sin(a) * dist);
    const p1 = new THREE.Mesh(cloudGeo, cloudMat);
    p1.scale.set(1.6, 0.45, 1.0);
    const p2 = new THREE.Mesh(cloudGeo, cloudMat);
    p2.position.set(2.8, 0.5, 0.4);
    p2.scale.set(1.1, 0.5, 0.9);
    const p3 = new THREE.Mesh(cloudGeo, cloudMat);
    p3.position.set(-2.6, 0.3, -0.3);
    p3.scale.set(1.0, 0.42, 0.85);
    cg.add(p1, p2, p3);
    cloudsGroup.add(cg);
  }
  root.add(cloudsGroup);

  // Lightweight circling shore birds (5 low-poly gulls soaring high above the water)
  const birdsGroup = new THREE.Group();
  const birdMat = track(new THREE.MeshBasicMaterial({ color: 0xf5f5f2, side: THREE.DoubleSide }));
  const wingGeo = track(new THREE.BoxGeometry(0.95, 0.04, 0.28));
  wingGeo.translate(0.47, 0, 0);
  for (let i = 0; i < 5; i++) {
    const bg = new THREE.Group();
    const body = new THREE.Mesh(track(new THREE.BoxGeometry(0.22, 0.14, 0.52)), birdMat);
    const wL = new THREE.Mesh(wingGeo, birdMat);
    const wR = new THREE.Mesh(wingGeo, birdMat);
    wR.rotation.y = Math.PI;
    bg.add(body, wL, wR);
    bg.userData = {
      angle: (i / 5) * Math.PI * 2,
      radius: 22 + (i % 3) * 14,
      height: 15 + (i % 3) * 4.5,
      speed: 0.16 + (i % 3) * 0.04,
      flapOffset: i * 1.3,
      wL,
      wR,
    };
    birdsGroup.add(bg);
  }
  root.add(birdsGroup);

  // --- 2. Animated PBR Water Surface ---
  const wSegX = Math.min(82, Math.floor(world.cols / 3));
  const wSegZ = Math.min(62, Math.floor(world.rows / 3));
  const wGeo = track(new THREE.PlaneGeometry(world.cols + 24, world.rows + 24, wSegX, wSegZ));
  wGeo.rotateX(-Math.PI / 2);
  wGeo.translate(world.cols / 2, 0.0, world.rows / 2);

  const waterUniforms = {
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0.4, 0.5, -0.7).normalize() },
    uSunColor: { value: new THREE.Color(0xfff0c2) },
    uHorizonColor: { value: new THREE.Color(pal.skyDayBot) },
    uSkyTopColor: { value: new THREE.Color(pal.skyDayTop) },
  };
  const wColor = new THREE.Color(pal.waterTop).lerp(new THREE.Color(pal.waterDeep), 0.25);
  const wMat = track(
    new THREE.MeshStandardMaterial({
      color: wColor,
      roughness: water.clarity === 'crystal' ? 0.05 : water.clarity === 'clear' ? 0.09 : 0.2,
      metalness: 0.42,
      transparent: true,
      opacity: water.clarity === 'crystal' ? 0.72 : water.clarity === 'clear' ? 0.8 : 0.88,
      depthWrite: false,
    }),
  );
  wMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = waterUniforms.uTime;
    shader.uniforms.uSunDir = waterUniforms.uSunDir;
    shader.uniforms.uSunColor = waterUniforms.uSunColor;
    shader.uniforms.uHorizonColor = waterUniforms.uHorizonColor;
    shader.uniforms.uSkyTopColor = waterUniforms.uSkyTopColor;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nvarying float vWaveH;\nvarying vec2 vWaterUv;\nvarying vec3 vWorldPosW;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float wave = sin(position.x * 0.62 + uTime * 1.55) * 0.072
                   + cos(position.z * 0.54 - uTime * 1.25) * 0.058
                   + sin((position.x + position.z) * 0.34 + uTime * 0.95) * 0.042
                   + cos((position.x - position.z) * 0.75 + uTime * 2.05) * 0.02;
        vWaveH = wave;
        vWaterUv = position.xz;
        transformed.y += wave;
        vWorldPosW = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform vec3 uSunDir;\nuniform vec3 uSunColor;\nuniform vec3 uHorizonColor;\nuniform vec3 uSkyTopColor;\nvarying float vWaveH;\nvarying vec2 vWaterUv;\nvarying vec3 vWorldPosW;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        // Dual-layer animated underwater caustics shimmer
        float ca1 = sin(vWaterUv.x * 1.7 + uTime * 1.3 + sin(vWaterUv.y * 1.3 - uTime * 0.9));
        float ca2 = cos(vWaterUv.y * 1.9 - uTime * 1.1 + cos(vWaterUv.x * 1.5 + uTime * 0.8));
        float caustics = smoothstep(0.65, 1.85, ca1 * ca2 + 0.95);
        diffuseColor.rgb += vec3(0.22, 0.45, 0.48) * caustics * 0.16;

        // Crisp wave crest foam highlights
        float glint = sin(vWaterUv.x * 2.3 + uTime * 2.35) * cos(vWaterUv.y * 2.5 - uTime * 1.85);
        float crest = smoothstep(0.062, 0.155, vWaveH + glint * 0.042);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.92, 0.98, 1.0), crest * 0.3);

        // Balanced Fresnel sky reflection so water stays rich & glassy instead of washing out pale grey
        vec3 viewW = normalize(cameraPosition - vWorldPosW);
        float fresnel = pow(1.0 - max(0.0, viewW.y), 3.2);
        vec3 skyRefl = mix(uSkyTopColor * 0.85, uHorizonColor * 0.92, fresnel);
        diffuseColor.rgb = mix(diffuseColor.rgb, skyRefl, fresnel * 0.34);

        // Deep teal water absorption so midground looks vibrant and rich
        float distFade = clamp(length(cameraPosition - vWorldPosW) / 95.0, 0.0, 1.0);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.84, 0.95, 1.05), (1.0 - distFade) * 0.32);

        // Dual-lobe sparkling sun/moon glitter path across ripples
        vec3 rippleN = normalize(vec3(
          cos(vWaterUv.x * 1.2 + uTime * 1.75) * 0.16 + sin(vWaterUv.y * 2.6 - uTime * 2.15) * 0.06,
          1.0,
          sin(vWaterUv.y * 1.05 - uTime * 1.45) * 0.16 + cos(vWaterUv.x * 2.4 + uTime * 1.95) * 0.06
        ));
        vec3 halfV = normalize(normalize(uSunDir) + viewW);
        float ndh = max(0.0, dot(rippleN, halfV));
        float specBroad = pow(ndh, 44.0);
        float specPinpoint = pow(ndh, 210.0);
        diffuseColor.rgb += uSunColor * (specBroad * 0.38 + specPinpoint * 1.35);`,
      );
  };
  const waterMesh = new THREE.Mesh(wGeo, wMat);
  waterMesh.receiveShadow = true;
  waterMesh.renderOrder = 2;
  root.add(waterMesh);

  // --- 3. Detailed Pier Planks & Support Pilings ---
  const pierMat = track(new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.82, metalness: 0.03 }));
  const logMat = track(new THREE.MeshStandardMaterial({ map: logTex, roughness: 0.88, metalness: 0.03 }));
  const plankGeo = track(new THREE.BoxGeometry(1.02, 0.16, 1.02));
  const pilingGeo = track(new THREE.CylinderGeometry(0.11, 0.13, 2.0, 6));

  if (world.pierTiles.length > 0) {
    const pierInst = new THREE.InstancedMesh(plankGeo, pierMat, world.pierTiles.length);
    pierInst.castShadow = !isSoftwareGl;
    pierInst.receiveShadow = true;
    const pilingPositions: { x: number; z: number }[] = [];
    for (let i = 0; i < world.pierTiles.length; i++) {
      const pt = world.pierTiles[i];
      dummy.position.set(pt.x + 0.5, 0.5, pt.y + 0.5);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      pierInst.setMatrixAt(i, dummy.matrix);
      if ((pt.x + pt.y) % 2 === 0) pilingPositions.push({ x: pt.x + 0.5, z: pt.y + 0.5 });
    }
    pierInst.instanceMatrix.needsUpdate = true;
    pierInst.computeBoundingSphere();
    root.add(pierInst);

    if (pilingPositions.length > 0) {
      const pilings = new THREE.InstancedMesh(pilingGeo, logMat, pilingPositions.length);
      for (let i = 0; i < pilingPositions.length; i++) {
        dummy.position.set(pilingPositions[i].x, -0.35, pilingPositions[i].z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        pilings.setMatrixAt(i, dummy.matrix);
      }
      pilings.instanceMatrix.needsUpdate = true;
      pilings.computeBoundingSphere();
      root.add(pilings);
    }

    // Pier mooring bollards along outer pier edges
    const bollardGeo = track(new THREE.CylinderGeometry(0.14, 0.16, 0.62, 6));
    const bollardStep = Math.max(1, Math.floor(world.pierTiles.length / 8));
    const bollards = world.pierTiles.filter((_, idx) => idx % bollardStep === 0).slice(0, 8);
    if (bollards.length > 0) {
      const bMesh = new THREE.InstancedMesh(bollardGeo, logMat, bollards.length);
      for (let i = 0; i < bollards.length; i++) {
        dummy.position.set(bollards[i].x + 0.5, 0.84, bollards[i].y + 0.5);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        bMesh.setMatrixAt(i, dummy.matrix);
      }
      bMesh.instanceMatrix.needsUpdate = true;
      bMesh.computeBoundingSphere();
      root.add(bMesh);
    }
  }

  // Shared materials
  const ironMat = track(new THREE.MeshStandardMaterial({ color: 0x353b42, roughness: 0.34, metalness: 0.85 }));
  const brassMat = track(new THREE.MeshStandardMaterial({ color: 0xd9a84e, roughness: 0.28, metalness: 0.88 }));
  const stoneMat = track(
    new THREE.MeshStandardMaterial({
      color: colStone,
      map: stoneTex,
      bumpMap: stoneTex,
      bumpScale: 0.12,
      roughness: 0.88,
      flatShading: true,
    }),
  );
  const clothRedMat = track(new THREE.MeshStandardMaterial({ color: 0xb84637, roughness: 0.82 }));
  const clothCreamMat = track(new THREE.MeshStandardMaterial({ color: 0xf2e7ce, roughness: 0.85 }));
  const roofMat = track(new THREE.MeshStandardMaterial({ map: roofShingle, bumpMap: roofShingle, bumpScale: 0.1, roughness: 0.78, side: THREE.DoubleSide }));
  const roofGreenMat = track(new THREE.MeshStandardMaterial({ map: greenShingle, bumpMap: greenShingle, bumpScale: 0.1, roughness: 0.76, side: THREE.DoubleSide }));
  const glowWindowMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffe29c,
      emissive: 0xffa438,
      emissiveIntensity: 1.5,
      roughness: 0.2,
    }),
  );

  const attachWindSway = (mat: THREE.MeshStandardMaterial, freq: number, amp: number, yBias = 0.0) => {
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = waterUniforms.uTime;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          #ifdef USE_INSTANCING
            float wPhase = instanceMatrix[3].x * 0.31 + instanceMatrix[3].z * 0.27;
          #else
            float wPhase = 0.0;
          #endif
          float wFactor = max(0.0, transformed.y + ${yBias.toFixed(2)});
          transformed.x += sin(uTime * ${freq.toFixed(2)} + wPhase) * ${amp.toFixed(3)} * wFactor;
          transformed.z += cos(uTime * ${(freq * 0.82).toFixed(2)} + wPhase * 1.13) * ${(amp * 0.72).toFixed(3)} * wFactor;`,
        );
    };
  };

  const lanternLights: THREE.PointLight[] = [];
  const lanternGlows: THREE.Sprite[] = [];
  const makeLanternPost = (x: number, z: number, yBase: number) => {
    const g = new THREE.Group();
    g.position.set(x, yBase, z);
    const pole = new THREE.Mesh(track(new THREE.CylinderGeometry(0.06, 0.085, 2.0, 6)), logMat);
    pole.position.y = 1.0;
    pole.castShadow = !isSoftwareGl;
    g.add(pole);
    const arm = new THREE.Mesh(track(new THREE.BoxGeometry(0.46, 0.08, 0.08)), ironMat);
    arm.position.set(0.2, 1.92, 0);
    g.add(arm);
    const cap = new THREE.Mesh(track(new THREE.ConeGeometry(0.17, 0.14, 4)), ironMat);
    cap.position.set(0.36, 1.78, 0);
    g.add(cap);
    const bulb = new THREE.Mesh(track(new THREE.BoxGeometry(0.17, 0.22, 0.17)), glowWindowMat);
    bulb.position.set(0.36, 1.62, 0);
    g.add(bulb);
    const glow = new THREE.Sprite(
      track(
        new THREE.SpriteMaterial({
          map: lanternGlowTex,
          transparent: true,
          opacity: 0.45,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      ),
    );
    glow.position.set(0.36, 1.62, 0);
    glow.scale.set(2.4, 2.4, 1);
    g.add(glow);
    lanternGlows.push(glow);
    root.add(g);
    if (!isSoftwareGl && lanternLights.length < 4) {
      const l = new THREE.PointLight(0xffb454, 7.0, 14, 2);
      l.position.set(x + 0.36, yBase + 1.6, z);
      root.add(l);
      lanternLights.push(l);
    }
  };

  // Helper to add a framed glowing window with mullions
  const makeWindow = (parent: THREE.Group, wx: number, wy: number, wz: number, rotY = 0) => {
    const wg = new THREE.Group();
    wg.position.set(wx, wy, wz);
    wg.rotation.y = rotY;
    const frame = new THREE.Mesh(track(new THREE.BoxGeometry(1.06, 0.88, 0.14)), logMat);
    const pane = new THREE.Mesh(track(new THREE.BoxGeometry(0.86, 0.68, 0.16)), glowWindowMat);
    const barV = new THREE.Mesh(track(new THREE.BoxGeometry(0.06, 0.72, 0.18)), logMat);
    const barH = new THREE.Mesh(track(new THREE.BoxGeometry(0.9, 0.06, 0.18)), logMat);
    wg.add(frame, pane, barV, barH);
    parent.add(wg);
  };

  // Helper to add soft ambient ground contact shadow disc beneath buildings & props
  const contactShadowTex = track(makeContactShadowTexture());
  const addContactShadow = (parent: THREE.Group, rx: number, rz: number, opacity = 0.42) => {
    const sm = new THREE.Mesh(
      track(new THREE.PlaneGeometry(rx, rz)),
      track(
        new THREE.MeshBasicMaterial({
          map: contactShadowTex,
          transparent: true,
          opacity,
          depthWrite: false,
        }),
      ),
    );
    sm.rotation.x = -Math.PI / 2;
    sm.position.y = 0.03;
    parent.add(sm);
  };

  // --- 4. Upgraded Composite Buildings & Crisp 3D Floating Labels ---
  // Market Stall
  {
    const x = world.marketZone.x * WORLD_UNIT;
    const z = world.marketZone.y * WORLD_UNIT;
    const y = getWalkSurfaceY(world, world.marketZone.x, world.marketZone.y);
    const g = new THREE.Group();
    g.position.set(x, y, z);

    const floor = new THREE.Mesh(track(new THREE.BoxGeometry(3.8, 0.18, 2.5)), logMat);
    floor.position.y = 0.09;
    floor.receiveShadow = true;
    g.add(floor);
    for (const [px, pz] of [[-1.65, -1.05], [1.65, -1.05], [-1.65, 1.05], [1.65, 1.05]]) {
      const p = new THREE.Mesh(track(new THREE.BoxGeometry(0.18, 2.3, 0.18)), logMat);
      p.position.set(px, 1.15, pz);
      p.castShadow = !isSoftwareGl;
      g.add(p);
    }
    const counter = new THREE.Mesh(track(new THREE.BoxGeometry(3.3, 0.9, 0.82)), pierMat);
    counter.position.set(0, 0.54, 0.52);
    counter.castShadow = !isSoftwareGl;
    g.add(counter);

    // Striped canopy awning
    for (let s = -2; s <= 2; s++) {
      const seg = new THREE.Mesh(
        track(new THREE.BoxGeometry(0.82, 0.14, 2.9)),
        Math.abs(s) % 2 === 0 ? clothRedMat : clothCreamMat,
      );
      seg.position.set(s * 0.82, 2.42, 0.05);
      seg.rotation.x = 0.18;
      seg.castShadow = !isSoftwareGl;
      g.add(seg);
    }
    // Crates & fish display
    const crate1 = new THREE.Mesh(track(new THREE.BoxGeometry(0.82, 0.45, 0.62)), pierMat);
    crate1.position.set(-0.9, 1.2, 0.5);
    const crate2 = new THREE.Mesh(track(new THREE.BoxGeometry(0.76, 0.45, 0.62)), pierMat);
    crate2.position.set(0.85, 1.2, 0.5);
    const fish1 = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.42, 0.12, 0.18)),
      track(new THREE.MeshStandardMaterial({ color: 0x6ea8d6, roughness: 0.3, metalness: 0.4 })),
    );
    fish1.position.set(-0.9, 1.46, 0.5);
    const fish2 = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.42, 0.12, 0.18)),
      track(new THREE.MeshStandardMaterial({ color: 0xd99b43, roughness: 0.3, metalness: 0.4 })),
    );
    fish2.position.set(0.85, 1.46, 0.5);
    g.add(crate1, crate2, fish1, fish2);

    const lbl = createWorldLabelSprite('РЫНОК', '#e08b63');
    lbl.position.set(0, 3.65, 0);
    g.add(lbl);
    addContactShadow(g, 5.4, 4.2, 0.45);
    root.add(g);
    colliders.push({ x: world.marketZone.x, y: world.marketZone.y, r: 36 });
  }

  // Tackle Shop (GRAND Expanded Two-Bay Timber Store with Porch, Rod Racks, Barrels & Lantern!)
  {
    const x = world.tackleZone.x * WORLD_UNIT;
    const z = world.tackleZone.y * WORLD_UNIT;
    const y = getWalkSurfaceY(world, world.tackleZone.x, world.tackleZone.y);
    const g = new THREE.Group();
    g.position.set(x, y, z);

    addContactShadow(g, 8.8, 6.8, 0.5);

    const base = new THREE.Mesh(track(new THREE.BoxGeometry(6.8, 0.42, 4.8)), stoneMat);
    base.position.y = 0.21;
    base.receiveShadow = true;
    g.add(base);
    const walls = new THREE.Mesh(track(new THREE.BoxGeometry(6.2, 2.85, 4.1)), pierMat);
    walls.position.y = 1.82;
    walls.castShadow = !isSoftwareGl;
    walls.receiveShadow = true;
    g.add(walls);

    // Horizontal log ribs for handcrafted cabin texture
    for (const cy of [0.95, 1.75, 2.55, 3.15]) {
      const rib = new THREE.Mesh(track(new THREE.BoxGeometry(6.42, 0.14, 4.32)), logMat);
      rib.position.y = cy;
      g.add(rib);
    }

    // Overhanging gabled green-shingle roof + ridge beam
    const roof = new THREE.Mesh(track(createGabledRoofGeometry(6.6, 4.4, 2.15, 0.65)), roofGreenMat);
    roof.position.y = 3.25;
    roof.castShadow = !isSoftwareGl;
    g.add(roof);
    const shopRidge = new THREE.Mesh(track(new THREE.BoxGeometry(0.24, 0.24, 5.75)), logMat);
    shopRidge.position.y = 5.38;
    g.add(shopRidge);

    // Covered front porch with wooden steps, posts, railings & striped awning
    const porchDeck = new THREE.Mesh(track(new THREE.BoxGeometry(6.4, 0.24, 1.7)), logMat);
    porchDeck.position.set(0, 0.42, 2.85);
    porchDeck.receiveShadow = true;
    const porchSteps = new THREE.Mesh(track(new THREE.BoxGeometry(2.1, 0.22, 0.65)), logMat);
    porchSteps.position.set(0, 0.22, 3.92);
    g.add(porchDeck, porchSteps);
    for (const px of [-2.9, -1.15, 1.15, 2.9]) {
      const post = new THREE.Mesh(track(new THREE.BoxGeometry(0.18, 2.55, 0.18)), logMat);
      post.position.set(px, 1.72, 3.55);
      post.castShadow = !isSoftwareGl;
      g.add(post);
    }
    const railL = new THREE.Mesh(track(new THREE.BoxGeometry(1.75, 0.12, 0.12)), logMat);
    railL.position.set(-2.02, 1.25, 3.55);
    const railR = new THREE.Mesh(track(new THREE.BoxGeometry(1.75, 0.12, 0.12)), logMat);
    railR.position.set(2.02, 1.25, 3.55);
    g.add(railL, railR);

    for (let s = -4; s <= 4; s++) {
      const seg = new THREE.Mesh(
        track(new THREE.BoxGeometry(0.76, 0.14, 2.15)),
        Math.abs(s) % 2 === 0 ? clothCreamMat : roofGreenMat,
      );
      seg.position.set(s * 0.76, 2.95, 2.9);
      seg.rotation.x = 0.24;
      seg.castShadow = !isSoftwareGl;
      g.add(seg);
    }

    // Wide double entrance doors
    const doorFrame = new THREE.Mesh(track(new THREE.BoxGeometry(1.56, 2.02, 0.18)), logMat);
    doorFrame.position.set(0, 1.42, 2.08);
    const doorL = new THREE.Mesh(track(new THREE.BoxGeometry(0.64, 1.86, 0.2)), pierMat);
    doorL.position.set(-0.34, 1.38, 2.1);
    const doorR = new THREE.Mesh(track(new THREE.BoxGeometry(0.64, 1.86, 0.2)), pierMat);
    doorR.position.set(0.34, 1.38, 2.1);
    const knobL = new THREE.Mesh(track(new THREE.SphereGeometry(0.06, 6, 6)), brassMat);
    knobL.position.set(-0.1, 1.26, 2.22);
    const knobR = new THREE.Mesh(track(new THREE.SphereGeometry(0.06, 6, 6)), brassMat);
    knobR.position.set(0.1, 1.26, 2.22);
    g.add(doorFrame, doorL, doorR, knobL, knobR);

    // Rich glowing display windows all around
    makeWindow(g, -1.9, 1.72, 2.08);
    makeWindow(g, 1.9, 1.72, 2.08);
    makeWindow(g, -1.8, 1.72, -2.08);
    makeWindow(g, 1.8, 1.72, -2.08);
    makeWindow(g, 3.12, 1.72, 0, Math.PI / 2);
    makeWindow(g, -3.12, 1.72, 0, Math.PI / 2);

    // Double rod racks outside displaying rods & colorful lures
    const rodColors = [0xd4a448, 0x4ca66f, 0x4f88c2, 0xd45a4a, 0xe8d5b0];
    for (let i = 0; i < 5; i++) {
      const rod = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.02, 0.038, 2.5, 5)),
        track(new THREE.MeshStandardMaterial({ color: rodColors[i], roughness: 0.35 })),
      );
      rod.position.set(-2.55 + i * 0.22, 1.55, 2.45);
      rod.rotation.x = -0.18;
      g.add(rod);
    }

    // Wooden tackle crates & barrel on the porch
    const barrel = new THREE.Mesh(track(new THREE.CylinderGeometry(0.38, 0.34, 0.86, 8)), logMat);
    barrel.position.set(2.35, 0.96, 2.75);
    const crate1 = new THREE.Mesh(track(new THREE.BoxGeometry(0.75, 0.56, 0.65)), pierMat);
    crate1.position.set(1.55, 0.82, 2.85);
    const porchBulb = new THREE.Mesh(track(new THREE.BoxGeometry(0.24, 0.3, 0.24)), glowWindowMat);
    porchBulb.position.set(0, 2.48, 3.55);
    g.add(barrel, crate1, porchBulb);

    const chimney = new THREE.Mesh(track(new THREE.BoxGeometry(0.68, 2.0, 0.68)), stoneMat);
    chimney.position.set(1.9, 4.15, -0.95);
    g.add(chimney);

    const lbl = createWorldLabelSprite('МАГАЗИН СНАСТЕЙ', '#78bd86');
    lbl.position.set(0, 6.2, 0);
    lbl.scale.set(4.1, 1.0, 1);
    g.add(lbl);
    root.add(g);
    colliders.push({ x: world.tackleZone.x, y: world.tackleZone.y, r: 62 });
  }

  // Atlas Signpost
  {
    const x = world.atlasZone.x * WORLD_UNIT;
    const z = world.atlasZone.y * WORLD_UNIT;
    const y = getWalkSurfaceY(world, world.atlasZone.x, world.atlasZone.y);
    const g = new THREE.Group();
    g.position.set(x, y, z);

    const plinth = new THREE.Mesh(track(new THREE.CylinderGeometry(0.62, 0.78, 0.36, 6)), stoneMat);
    plinth.position.y = 0.18;
    g.add(plinth);
    const p1 = new THREE.Mesh(track(new THREE.BoxGeometry(0.16, 1.8, 0.16)), logMat);
    p1.position.set(-0.78, 1.05, 0);
    const p2 = new THREE.Mesh(track(new THREE.BoxGeometry(0.16, 1.8, 0.16)), logMat);
    p2.position.set(0.78, 1.05, 0);
    const board = new THREE.Mesh(track(new THREE.BoxGeometry(1.9, 1.25, 0.16)), clothCreamMat);
    board.position.set(0, 1.55, 0);
    board.castShadow = !isSoftwareGl;
    const mapBlue = new THREE.Mesh(
      track(new THREE.BoxGeometry(1.56, 0.9, 0.18)),
      track(new THREE.MeshStandardMaterial({ color: 0x3b7fa8, roughness: 0.65 })),
    );
    mapBlue.position.set(0, 1.55, 0);
    const mapLand = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.65, 0.42, 0.2)),
      track(new THREE.MeshStandardMaterial({ color: 0x5c9c56, roughness: 0.8 })),
    );
    mapLand.position.set(-0.22, 1.62, 0);
    const roofCap = new THREE.Mesh(track(createGabledRoofGeometry(2.1, 0.55, 0.42, 0.18)), roofMat);
    roofCap.position.set(0, 2.22, 0);
    g.add(p1, p2, board, mapBlue, mapLand, roofCap);

    const lbl = createWorldLabelSprite('КАРТА МИРА', '#75b6f0');
    lbl.position.set(0, 3.35, 0);
    g.add(lbl);
    root.add(g);
    colliders.push({ x: world.atlasZone.x, y: world.atlasZone.y, r: 16 });
  }

  // Worm Patch
  {
    const x = world.wormZone.x * WORLD_UNIT;
    const z = world.wormZone.y * WORLD_UNIT;
    const y = getWalkSurfaceY(world, world.wormZone.x, world.wormZone.y);
    const g = new THREE.Group();
    g.position.set(x, y, z);
    const dirt = new THREE.Mesh(
      track(new THREE.CylinderGeometry(1.35, 1.55, 0.26, 9)),
      track(new THREE.MeshStandardMaterial({ color: 0x4b3322, roughness: 0.98 })),
    );
    dirt.position.y = 0.08;
    dirt.receiveShadow = true;
    g.add(dirt);
    const shovelHandle = new THREE.Mesh(track(new THREE.CylinderGeometry(0.045, 0.045, 1.2, 5)), pierMat);
    shovelHandle.position.set(0.35, 0.58, 0.1);
    shovelHandle.rotation.z = 0.25;
    const shovelBlade = new THREE.Mesh(track(new THREE.BoxGeometry(0.26, 0.3, 0.05)), ironMat);
    shovelBlade.position.set(0.5, 0.2, 0.1);
    shovelBlade.rotation.z = 0.25;
    g.add(shovelHandle, shovelBlade);

    const lbl = createWorldLabelSprite('ЧЕРВИ', '#d6a46f');
    lbl.position.set(0, 2.05, 0);
    g.add(lbl);
    root.add(g);
  }

  // --- Player Log Cabin / House (Detailed 3 Stages + Chimney Smoke!) ---
  const houseGroup = new THREE.Group();
  const hx3 = world.houseZone.x * WORLD_UNIT;
  const hz3 = world.houseZone.y * WORLD_UNIT;
  const hy3 = getWalkSurfaceY(world, world.houseZone.x, world.houseZone.y);
  houseGroup.position.set(hx3, hy3, hz3);

  const houseStage0 = new THREE.Group();
  const houseStage1 = new THREE.Group();
  const houseStage2 = new THREE.Group();

  // Stage 0: foundation stakes + timber log pile
  for (const [sx, sz] of [[-2.0, -1.6], [2.0, -1.6], [-2.0, 1.6], [2.0, 1.6]]) {
    const stake = new THREE.Mesh(track(new THREE.BoxGeometry(0.24, 0.72, 0.24)), logMat);
    stake.position.set(sx, 0.36, sz);
    houseStage0.add(stake);
  }
  const pile1 = new THREE.Mesh(track(new THREE.CylinderGeometry(0.28, 0.28, 2.1, 7)), pierMat);
  pile1.rotation.z = Math.PI / 2;
  pile1.position.set(-0.2, 0.26, -0.2);
  const pile2 = new THREE.Mesh(track(new THREE.CylinderGeometry(0.26, 0.26, 2.1, 7)), logMat);
  pile2.rotation.z = Math.PI / 2;
  pile2.position.set(0.1, 0.58, -0.1);
  houseStage0.add(pile1, pile2);

  // Stage 1: stone plinth + timber walls & corner beams
  const h1Base = new THREE.Mesh(track(new THREE.BoxGeometry(4.5, 0.38, 3.7)), stoneMat);
  h1Base.position.y = 0.19;
  houseStage1.add(h1Base);
  const h1Walls = new THREE.Mesh(track(new THREE.BoxGeometry(4.1, 1.45, 3.3)), pierMat);
  h1Walls.position.y = 1.05;
  h1Walls.castShadow = !isSoftwareGl;
  houseStage1.add(h1Walls);
  for (const [px, pz] of [[-2.0, -1.6], [2.0, -1.6], [-2.0, 1.6], [2.0, 1.6]]) {
    const post = new THREE.Mesh(track(new THREE.BoxGeometry(0.24, 2.75, 0.24)), logMat);
    post.position.set(px, 1.55, pz);
    houseStage1.add(post);
  }

  // Stage 2: Cozy Log Cabin with Gabled Roof, Porch, Mullion Windows & Chimney
  const h2Base = new THREE.Mesh(track(new THREE.BoxGeometry(4.9, 0.42, 4.1)), stoneMat);
  h2Base.position.y = 0.21;
  h2Base.receiveShadow = true;
  houseStage2.add(h2Base);
  const h2Walls = new THREE.Mesh(track(new THREE.BoxGeometry(4.4, 2.55, 3.6)), pierMat);
  h2Walls.position.y = 1.65;
  h2Walls.castShadow = !isSoftwareGl;
  h2Walls.receiveShadow = true;
  houseStage2.add(h2Walls);
  for (const ly of [0.85, 1.45, 2.05, 2.65]) {
    const logRib = new THREE.Mesh(track(new THREE.BoxGeometry(4.62, 0.15, 3.82)), logMat);
    logRib.position.y = ly;
    houseStage2.add(logRib);
  }
  const h2Roof = new THREE.Mesh(track(createGabledRoofGeometry(4.6, 3.8, 1.85, 0.58)), roofMat);
  h2Roof.position.y = 2.9;
  h2Roof.castShadow = !isSoftwareGl;
  houseStage2.add(h2Roof);

  const ridgeBeam = new THREE.Mesh(track(new THREE.BoxGeometry(0.22, 0.22, 4.98)), logMat);
  ridgeBeam.position.y = 4.72;
  houseStage2.add(ridgeBeam);

  const h2Chimney = new THREE.Mesh(track(new THREE.BoxGeometry(0.62, 1.75, 0.62)), stoneMat);
  h2Chimney.position.set(-1.35, 3.9, -0.75);
  houseStage2.add(h2Chimney);

  const h2DoorFrame = new THREE.Mesh(track(new THREE.BoxGeometry(1.12, 1.8, 0.16)), logMat);
  h2DoorFrame.position.set(-0.68, 1.25, 1.82);
  const houseDoorPivot = new THREE.Group();
  houseDoorPivot.position.set(-1.14, 1.19, 1.83);
  const h2Door = new THREE.Mesh(track(new THREE.BoxGeometry(0.92, 1.64, 0.16)), logMat);
  h2Door.position.set(0.46, 0, 0);
  const h2Knob = new THREE.Mesh(track(new THREE.SphereGeometry(0.06, 6, 6)), brassMat);
  h2Knob.position.set(0.78, -0.07, 0.12);
  houseDoorPivot.add(h2Door, h2Knob);
  // Dark doorway backdrop visible when door swings open
  const h2DoorBacking = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.94, 1.66, 0.08)),
    track(new THREE.MeshBasicMaterial({ color: 0x160e08 })),
  );
  h2DoorBacking.position.set(-0.68, 1.19, 1.79);
  houseStage2.add(h2DoorFrame, h2DoorBacking, houseDoorPivot);

  makeWindow(houseStage2, 1.05, 1.65, 1.82);
  makeWindow(houseStage2, -1.05, 1.65, -1.82);
  makeWindow(houseStage2, 2.22, 1.65, 0, Math.PI / 2);

  const h2Porch = new THREE.Mesh(track(new THREE.BoxGeometry(2.6, 0.2, 1.25)), logMat);
  h2Porch.position.set(-0.4, 0.42, 2.42);
  const h2Step = new THREE.Mesh(track(new THREE.BoxGeometry(1.4, 0.2, 0.55)), logMat);
  h2Step.position.set(-0.68, 0.22, 3.2);
  const pLeft = new THREE.Mesh(track(new THREE.BoxGeometry(0.16, 2.2, 0.16)), logMat);
  pLeft.position.set(-1.55, 1.5, 2.9);
  const pRight = new THREE.Mesh(track(new THREE.BoxGeometry(0.16, 2.2, 0.16)), logMat);
  pRight.position.set(0.75, 1.5, 2.9);
  const pAwning = new THREE.Mesh(track(new THREE.BoxGeometry(2.75, 0.14, 1.4)), roofMat);
  pAwning.position.set(-0.4, 2.6, 2.45);
  pAwning.rotation.x = 0.22;
  houseStage2.add(h2Porch, h2Step, pLeft, pRight, pAwning);

  const houseLabelText = initialHouse.stage === 0 ? 'СТРОЙКА ДОМА' : initialHouse.stage === 1 ? 'ДОСТРОИТЬ ДОМ' : 'МОЙ ДОМ';
  const houseLabel = createWorldLabelSprite(houseLabelText, '#f5d27a');
  houseLabel.position.set(0, 5.55, 0);

  houseStage0.visible = initialHouse.stage === 0;
  houseStage1.visible = initialHouse.stage === 1;
  houseStage2.visible = initialHouse.stage === 2;
  addContactShadow(houseGroup, 6.2, 5.2, 0.45);
  houseGroup.add(houseStage0, houseStage1, houseStage2, houseLabel);
  root.add(houseGroup);
  colliders.push({ x: world.houseZone.x, y: world.houseZone.y, r: initialHouse.stage === 0 ? 22 : 48 });

  // Chimney smoke puffs
  const smokePuffs: THREE.Mesh[] = [];
  const smokeMat = track(new THREE.MeshBasicMaterial({ color: 0xe6e6ea, transparent: true, opacity: 0.42, depthWrite: false }));
  const smokeGeo = track(new THREE.DodecahedronGeometry(0.32, 0));
  for (let i = 0; i < 4; i++) {
    const puff = new THREE.Mesh(smokeGeo, smokeMat);
    puff.visible = initialHouse.stage === 2;
    root.add(puff);
    smokePuffs.push(puff);
  }
  const chimneyPos = new THREE.Vector3(hx3 - 1.35, hy3 + 4.9, hz3 - 0.75);

  // Special props
  let campfireLight: THREE.PointLight | null = null;
  const campfireFlames: THREE.Mesh[] = [];
  for (const sp of world.specialProps) {
    const x = sp.x * WORLD_UNIT;
    const z = sp.y * WORLD_UNIT;
    const y = getWalkSurfaceY(world, sp.x, sp.y);
    if (sp.kind === 'campfire') {
      const g = new THREE.Group();
      g.position.set(x, y, z);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const st = new THREE.Mesh(track(new THREE.DodecahedronGeometry(0.18, 0)), stoneMat);
        st.position.set(Math.cos(a) * 0.55, 0.1, Math.sin(a) * 0.55);
        g.add(st);
      }
      const fl1 = new THREE.Mesh(
        track(new THREE.ConeGeometry(0.28, 0.78, 5)),
        track(new THREE.MeshStandardMaterial({ color: 0xff9a2e, emissive: 0xff6200, emissiveIntensity: 2.2, roughness: 0.4 })),
      );
      fl1.position.y = 0.44;
      const fl2 = new THREE.Mesh(
        track(new THREE.ConeGeometry(0.16, 0.52, 5)),
        track(new THREE.MeshStandardMaterial({ color: 0xffe46b, emissive: 0xffbb24, emissiveIntensity: 2.5, roughness: 0.3 })),
      );
      fl2.position.y = 0.34;
      g.add(fl1, fl2);
      campfireFlames.push(fl1, fl2);
      root.add(g);
      if (!isSoftwareGl) {
        campfireLight = new THREE.PointLight(0xff8a30, 8, 16, 2);
        campfireLight.position.set(x, y + 1.0, z);
        root.add(campfireLight);
      }
    } else if (sp.kind === 'lantern' || sp.kind === 'stone_lantern') {
      makeLanternPost(x, z, y);
    } else if (sp.kind === 'torii') {
      const g = new THREE.Group();
      g.position.set(x, y, z);
      const tMatRed = track(new THREE.MeshStandardMaterial({ color: 0xc22b26, roughness: 0.58 }));
      for (const px of [-1.25, 1.25]) {
        const col = new THREE.Mesh(track(new THREE.CylinderGeometry(0.18, 0.22, 3.6, 8)), tMatRed);
        col.position.set(px, 1.8, 0);
        g.add(col);
      }
      const topBar = new THREE.Mesh(track(new THREE.BoxGeometry(4.0, 0.28, 0.4)), tMatRed);
      topBar.position.set(0, 3.65, 0);
      const subBar = new THREE.Mesh(track(new THREE.BoxGeometry(3.2, 0.18, 0.24)), tMatRed);
      subBar.position.set(0, 2.85, 0);
      g.add(topBar, subBar);
      root.add(g);
    } else if (sp.kind === 'lighthouse') {
      const g = new THREE.Group();
      g.position.set(x, y, z);
      const tower = new THREE.Mesh(track(new THREE.CylinderGeometry(0.85, 1.4, 6.4, 10)), clothCreamMat);
      tower.position.y = 3.2;
      tower.castShadow = !isSoftwareGl;
      const band = new THREE.Mesh(track(new THREE.CylinderGeometry(1.05, 1.2, 1.2, 10)), clothRedMat);
      band.position.y = 3.2;
      const lightBox = new THREE.Mesh(track(new THREE.CylinderGeometry(0.78, 0.78, 0.85, 8)), glowWindowMat);
      lightBox.position.y = 6.7;
      const dome = new THREE.Mesh(track(new THREE.ConeGeometry(1.0, 1.0, 8)), roofMat);
      dome.position.y = 7.6;
      g.add(tower, band, lightBox, dome);
      root.add(g);
    }
  }

  // Note: pier end already has a grounded lantern prop; skip floating water-side dock lantern.

  // --- 5. High-Craft Instanced Biome Trees (3-Tier Spruce / Multi-Cluster Canopies!) ---
  const rawTrees: WorldProp[] = [];
  const rawRocks: WorldProp[] = [];
  const rawReeds: WorldProp[] = [];
  const rawLilies: WorldProp[] = [];
  for (const pr of world.props) {
    if (pr.kind === 'tree') rawTrees.push(pr);
    else if (pr.kind === 'rock' || pr.kind === 'water_rock') rawRocks.push(pr);
    else if (pr.kind === 'reed') rawReeds.push(pr);
    else if (pr.kind === 'lily' || pr.kind === 'lily_flower') rawLilies.push(pr);
  }

  const sampleEvenly = <T,>(arr: T[], maxCount: number): T[] => {
    if (arr.length <= maxCount) return arr;
    const out: T[] = [];
    const stride = arr.length / maxCount;
    for (let i = 0; i < maxCount; i++) out.push(arr[Math.floor(i * stride)]);
    return out;
  };

  const trees = sampleEvenly(rawTrees, isSoftwareGl ? 320 : 620);
  const rocks = sampleEvenly(rawRocks, isSoftwareGl ? 120 : 200);
  const reeds = sampleEvenly(rawReeds, isSoftwareGl ? 120 : 240);
  const lilies = sampleEvenly(rawLilies, isSoftwareGl ? 80 : 140);

  const treeRecords: TreeInstanceRecord[] = [];
  let treeTrunkMesh: THREE.InstancedMesh | null = null;
  let treeCanopyMesh: THREE.InstancedMesh | null = null;
  let treeStumpMesh: THREE.InstancedMesh | null = null;

  if (trees.length > 0) {
    const style = country.treeStyle;
    const trunkGeo = track(
      style === 'bamboo'
        ? new THREE.CylinderGeometry(0.11, 0.14, 3.8, 6)
        : style === 'cactus'
          ? new THREE.CylinderGeometry(0.28, 0.34, 2.8, 7)
          : style === 'baobab'
            ? new THREE.CylinderGeometry(0.58, 0.9, 3.1, 7)
            : new THREE.CylinderGeometry(0.22, 0.36, 2.4, 6),
    );
    const canopyGeo = track(buildTreeCanopyGeometry(style));
    const stumpGeo = track(new THREE.CylinderGeometry(0.24, 0.36, 0.5, 6));

    const trunkColor = style === 'birch' ? 0xe8e2d5 : style === 'cactus' ? 0x3b6e3c : pal.treeTrunk;
    const trunkMat = track(
      new THREE.MeshStandardMaterial({
        color: trunkColor,
        map: barkTex,
        bumpMap: barkTex,
        bumpScale: 0.08,
        roughness: 0.9,
        flatShading: true,
      }),
    );
    const canopyMat = track(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, flatShading: true }));
    if (style !== 'cactus') attachWindSway(canopyMat, 1.05, 0.036, 1.0);
    const stumpMat = track(new THREE.MeshStandardMaterial({ color: pal.treeTrunk, map: barkTex, roughness: 0.92, flatShading: true }));

    treeTrunkMesh = new THREE.InstancedMesh(trunkGeo, trunkMat, trees.length);
    treeCanopyMesh = new THREE.InstancedMesh(canopyGeo, canopyMat, trees.length);
    treeStumpMesh = new THREE.InstancedMesh(stumpGeo, stumpMat, trees.length);
    treeTrunkMesh.castShadow = !isSoftwareGl;
    treeCanopyMesh.castShadow = !isSoftwareGl;
    treeCanopyMesh.receiveShadow = true;

    const leafA = new THREE.Color(pal.treeLeaf);
    const leafB = new THREE.Color(pal.treeLeafAlt);
    const tmpTint = new THREE.Color();

    for (let i = 0; i < trees.length; i++) {
      const pr = trees[i];
      const x = pr.x * WORLD_UNIT;
      const z = pr.y * WORLD_UNIT;
      const y = getWalkSurfaceY(world, pr.x, pr.y);
      const scale = 0.86 + ((i * 29 + water.seed) % 34) * 0.011;
      const rotY = ((i * 47 + water.seed) % 628) * 0.01;
      const chopped = Boolean(pr.stump);

      treeRecords.push({ prop: pr, trunkIndex: i, canopyIndex: i, stumpIndex: i, baseScale: scale, x, y, z, rotY, chopped });

      if (chopped) {
        dummy.position.set(x, -100, z);
        dummy.scale.set(0.001, 0.001, 0.001);
        dummy.updateMatrix();
        treeTrunkMesh.setMatrixAt(i, dummy.matrix);
        treeCanopyMesh.setMatrixAt(i, dummy.matrix);

        dummy.position.set(x, y + 0.22, z);
        dummy.rotation.set(0, rotY, 0);
        dummy.scale.setScalar(scale);
        dummy.updateMatrix();
        treeStumpMesh.setMatrixAt(i, dummy.matrix);
      } else {
        const tHalfH = style === 'bamboo' ? 1.9 : style === 'cactus' ? 1.4 : style === 'baobab' ? 1.55 : 1.15;
        dummy.position.set(x, y + tHalfH * scale - 0.12, z);
        dummy.rotation.set(0, rotY, 0);
        dummy.scale.setScalar(scale);
        dummy.updateMatrix();
        treeTrunkMesh.setMatrixAt(i, dummy.matrix);

        const cY =
          style === 'pine'
            ? 3.15
            : style === 'cypress'
              ? 2.8
              : style === 'palm'
                ? 2.45
                : style === 'bamboo'
                  ? 3.5
                  : style === 'cactus'
                    ? 1.75
                    : 2.95;
        dummy.position.set(x, y + cY * scale, z);
        dummy.rotation.set(0, rotY, 0);
        dummy.scale.setScalar(scale);
        dummy.updateMatrix();
        treeCanopyMesh.setMatrixAt(i, dummy.matrix);

        dummy.position.set(x, -100, z);
        dummy.scale.set(0.001, 0.001, 0.001);
        dummy.updateMatrix();
        treeStumpMesh.setMatrixAt(i, dummy.matrix);
      }

      tmpTint.copy(leafA).lerp(leafB, ((i * 17) % 100) / 100);
      if (style === 'cactus') tmpTint.setHex(0x478042);
      treeCanopyMesh.setColorAt(i, tmpTint);
    }

    treeTrunkMesh.instanceMatrix.needsUpdate = true;
    treeCanopyMesh.instanceMatrix.needsUpdate = true;
    if (treeCanopyMesh.instanceColor) treeCanopyMesh.instanceColor.needsUpdate = true;
    treeStumpMesh.instanceMatrix.needsUpdate = true;
    treeTrunkMesh.computeBoundingSphere();
    treeCanopyMesh.computeBoundingSphere();
    treeStumpMesh.computeBoundingSphere();
    root.add(treeTrunkMesh, treeCanopyMesh, treeStumpMesh);
  }

  if (rocks.length > 0) {
    const rGeo = track(new THREE.DodecahedronGeometry(0.68, 0));
    const rMat = track(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, flatShading: true }));
    const rMesh = new THREE.InstancedMesh(rGeo, rMat, rocks.length);
    rMesh.castShadow = !isSoftwareGl;
    rMesh.receiveShadow = true;
    for (let i = 0; i < rocks.length; i++) {
      const pr = rocks[i];
      const x = pr.x * WORLD_UNIT;
      const z = pr.y * WORLD_UNIT;
      const isWater = pr.kind === 'water_rock';
      const y = isWater ? 0.08 : getWalkSurfaceY(world, pr.x, pr.y);
      const s = 0.72 + ((i * 23 + water.seed) % 35) * 0.02;
      dummy.position.set(x, y + 0.16 * s, z);
      dummy.rotation.set(i * 0.4, i * 1.1, i * 0.25);
      dummy.scale.set(s * 1.18, s * 0.68, s * 0.95);
      dummy.updateMatrix();
      rMesh.setMatrixAt(i, dummy.matrix);
      rMesh.setColorAt(i, i % 2 === 0 ? colStone : colStoneDark);
    }
    rMesh.instanceMatrix.needsUpdate = true;
    if (rMesh.instanceColor) rMesh.instanceColor.needsUpdate = true;
    rMesh.computeBoundingSphere();
    root.add(rMesh);
  }

  if (reeds.length > 0) {
    const reedGeo = track(new THREE.CylinderGeometry(0.03, 0.055, 1.28, 4));
    const reedMat = track(new THREE.MeshStandardMaterial({ color: 0x5c7d3c, roughness: 0.86 }));
    attachWindSway(reedMat, 1.75, 0.095, 0.65);
    const reedMesh = new THREE.InstancedMesh(reedGeo, reedMat, reeds.length);
    const catGeo = track(new THREE.CylinderGeometry(0.065, 0.065, 0.28, 5));
    const catMat = track(new THREE.MeshStandardMaterial({ color: 0x4d311d, roughness: 0.92 }));
    attachWindSway(catMat, 1.75, 0.095, 1.05);
    const catCount = Math.floor(reeds.length / 2);
    const catMesh = catCount > 0 ? new THREE.InstancedMesh(catGeo, catMat, catCount) : null;
    let ci = 0;
    for (let i = 0; i < reeds.length; i++) {
      const pr = reeds[i];
      const sc = 0.8 + (i % 4) * 0.15;
      const rx = ((i % 5) - 2) * 0.08;
      const rz = ((i % 7) - 3) * 0.06;
      dummy.position.set(pr.x * WORLD_UNIT, 0.48, pr.y * WORLD_UNIT);
      dummy.rotation.set(rx, i * 1.3, rz);
      dummy.scale.set(1, sc, 1);
      dummy.updateMatrix();
      reedMesh.setMatrixAt(i, dummy.matrix);
      if (catMesh && i % 2 === 0 && ci < catCount) {
        dummy.position.set(pr.x * WORLD_UNIT, 0.48 + 0.56 * sc, pr.y * WORLD_UNIT);
        dummy.rotation.set(rx, i * 1.3, rz);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        catMesh.setMatrixAt(ci++, dummy.matrix);
      }
    }
    reedMesh.instanceMatrix.needsUpdate = true;
    reedMesh.computeBoundingSphere();
    root.add(reedMesh);
    if (catMesh) {
      catMesh.instanceMatrix.needsUpdate = true;
      catMesh.computeBoundingSphere();
      root.add(catMesh);
    }
  }

  if (lilies.length > 0) {
    const lGeo = track(new THREE.CylinderGeometry(0.42, 0.42, 0.04, 8));
    const lMat = track(new THREE.MeshStandardMaterial({ color: 0x3b7d45, roughness: 0.72 }));
    const lMesh = new THREE.InstancedMesh(lGeo, lMat, lilies.length);
    const lotusGeo = track(new THREE.ConeGeometry(0.14, 0.2, 6));
    const lotusMat = track(new THREE.MeshStandardMaterial({ color: 0xffd1e0, roughness: 0.55 }));
    const lotusCount = Math.floor(lilies.length / 2);
    const lotusMesh = lotusCount > 0 ? new THREE.InstancedMesh(lotusGeo, lotusMat, lotusCount) : null;
    let lIdx = 0;
    for (let i = 0; i < lilies.length; i++) {
      const pr = lilies[i];
      dummy.position.set(pr.x * WORLD_UNIT, 0.06, pr.y * WORLD_UNIT);
      dummy.rotation.set(0, i * 0.9, 0);
      dummy.scale.setScalar(0.75 + (i % 5) * 0.12);
      dummy.updateMatrix();
      lMesh.setMatrixAt(i, dummy.matrix);
      if (lotusMesh && i % 2 === 0 && lIdx < lotusCount) {
        dummy.position.set(pr.x * WORLD_UNIT, 0.16, pr.y * WORLD_UNIT);
        dummy.rotation.set(Math.PI, i * 1.1, 0);
        dummy.scale.setScalar(0.9 + (i % 3) * 0.18);
        dummy.updateMatrix();
        lotusMesh.setMatrixAt(lIdx++, dummy.matrix);
      }
    }
    lMesh.instanceMatrix.needsUpdate = true;
    lMesh.computeBoundingSphere();
    root.add(lMesh);
    if (lotusMesh) {
      lotusMesh.instanceMatrix.needsUpdate = true;
      lotusMesh.computeBoundingSphere();
      root.add(lotusMesh);
    }
  }

  // Lush Instanced Grass Tufts & Wildflowers across meadow tiles (1 draw call each!)
  {
    const maxTufts = isSoftwareGl ? 180 : 420;
    const tuftPositions: { x: number; z: number; y: number }[] = [];
    const step = 4;
    for (let ty = 3; ty < world.rows - 3; ty += step) {
      for (let tx = 3; tx < world.cols - 3; tx += step) {
        const hash = (tx * 73856093) ^ (ty * 19349663) ^ (water.seed * 83492791);
        if ((Math.abs(hash) % 100) > 28) continue;
        const tile = world.tiles[ty * world.cols + tx] as GroundTile;
        if (tile !== GroundTile.GRASS && tile !== GroundTile.GRASS_ALT) continue;
        const wx = (tx + 0.5) * TILE;
        const wy = (ty + 0.5) * TILE;
        if (Math.hypot(wx - world.houseZone.x, wy - world.houseZone.y) < 76) continue;
        if (Math.hypot(wx - world.marketZone.x, wy - world.marketZone.y) < 62) continue;
        if (Math.hypot(wx - world.tackleZone.x, wy - world.tackleZone.y) < 92) continue;
        if (Math.hypot(wx - world.atlasZone.x, wy - world.atlasZone.y) < 38) continue;
        if (Math.hypot(wx - world.wormZone.x, wy - world.wormZone.y) < 36) continue;
        tuftPositions.push({
          x: tx + 0.2 + ((Math.abs(hash) % 60) / 100),
          z: ty + 0.2 + ((Math.abs(hash >> 4) % 60) / 100),
          y: getWalkSurfaceY(world, wx, wy),
        });
      }
    }
    const chosen = sampleEvenly(tuftPositions, maxTufts);
    if (chosen.length > 0) {
      const tuftGeo = track(new THREE.ConeGeometry(0.18, 0.56, 4));
      const tuftMat = track(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88, flatShading: true }));
      attachWindSway(tuftMat, 2.0, 0.09, 0.28);
      const tuftMesh = new THREE.InstancedMesh(tuftGeo, tuftMat, chosen.length);
      const flowerGeo = track(new THREE.DodecahedronGeometry(0.12, 0));
      const flowerMat = track(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.65 }));
      const flowerCount = Math.floor(chosen.length / 4);
      const flowerMesh = flowerCount > 0 ? new THREE.InstancedMesh(flowerGeo, flowerMat, flowerCount) : null;
      const flowerColors = [new THREE.Color(0xffe166), new THREE.Color(0xfff5e6), new THREE.Color(0xff9ebd), new THREE.Color(0x9bd8ff)];
      let fi = 0;
      for (let i = 0; i < chosen.length; i++) {
        const p = chosen[i];
        dummy.position.set(p.x, p.y + 0.22, p.z);
        dummy.rotation.set(0, i * 1.15, (i % 3 - 1) * 0.14);
        const s = 0.72 + (i % 5) * 0.14;
        dummy.scale.set(s, s * 1.05, s);
        dummy.updateMatrix();
        tuftMesh.setMatrixAt(i, dummy.matrix);
        tuftMesh.setColorAt(i, i % 2 === 0 ? colGrass : colGrassDark);

        if (flowerMesh && i % 4 === 0 && fi < flowerCount) {
          dummy.position.set(p.x + 0.14, p.y + 0.42, p.z + 0.08);
          dummy.scale.setScalar(0.8 + (i % 3) * 0.18);
          dummy.updateMatrix();
          flowerMesh.setMatrixAt(fi, dummy.matrix);
          flowerMesh.setColorAt(fi, flowerColors[(i >> 2) % flowerColors.length]);
          fi++;
        }
      }
      tuftMesh.instanceMatrix.needsUpdate = true;
      if (tuftMesh.instanceColor) tuftMesh.instanceColor.needsUpdate = true;
      tuftMesh.computeBoundingSphere();
      root.add(tuftMesh);
      if (flowerMesh) {
        flowerMesh.instanceMatrix.needsUpdate = true;
        if (flowerMesh.instanceColor) flowerMesh.instanceColor.needsUpdate = true;
        flowerMesh.computeBoundingSphere();
        root.add(flowerMesh);
      }
    }
  }

  const promptRing = new THREE.Mesh(
    track(new THREE.RingGeometry(1.15, 1.42, 24)),
    track(
      new THREE.MeshBasicMaterial({
        color: 0xf5d27a,
        transparent: true,
        opacity: 0.82,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    ),
  );
  promptRing.rotation.x = -Math.PI / 2;
  promptRing.visible = false;
  root.add(promptRing);

  // Ambient living particles: warm golden sun-motes by day, glowing amber fireflies at dusk/night!
  const moteCount = isSoftwareGl ? 60 : 130;
  const motePos = new Float32Array(moteCount * 3);
  const ambientMoteBase = new Float32Array(moteCount * 3);
  for (let i = 0; i < moteCount; i++) {
    const a = ((i * 137.5 + water.seed * 17) % 360) * (Math.PI / 180);
    const rad = 8 + ((i * 29 + water.seed * 7) % 52);
    const mx = world.waterCenterX * WORLD_UNIT + Math.cos(a) * rad;
    const mz = world.waterCenterY * WORLD_UNIT + Math.sin(a) * rad;
    const my = 0.8 + ((i * 19) % 45) * 0.1;
    motePos[i * 3] = mx;
    motePos[i * 3 + 1] = my;
    motePos[i * 3 + 2] = mz;
    ambientMoteBase[i * 3] = mx;
    ambientMoteBase[i * 3 + 1] = my;
    ambientMoteBase[i * 3 + 2] = mz;
  }
  const moteGeo = track(new THREE.BufferGeometry());
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  const moteMat = track(
    new THREE.PointsMaterial({
      color: 0xffe484,
      map: lanternGlowTex,
      size: 0.82,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    }),
  );
  const ambientMotes = new THREE.Points(moteGeo, moteMat);
  root.add(ambientMotes);

  return {
    root,
    waterMesh,
    waterUniforms,
    skyUniforms,
    skyDome,
    skyDisc,
    sunGlow,
    cloudsGroup,
    birdsGroup,
    ambientMotes,
    ambientMoteBase,
    campfireLight,
    campfireFlames,
    smokePuffs,
    chimneyPos,
    lanternLights,
    lanternGlows,
    houseGroup,
    houseStage0,
    houseStage1,
    houseStage2,
    houseDoorPivot,
    houseLabel,
    treeRecords,
    treeTrunkMesh,
    treeCanopyMesh,
    treeStumpMesh,
    colliders,
    promptRing,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}

export interface FirstPersonRig {
  group: THREE.Group;
  rodGroup: THREE.Group;
  rodMat: THREE.MeshStandardMaterial;
  rodTipLocal: THREE.Vector3;
  rodTipAnchor: THREE.Object3D;
  reelCrankPivot: THREE.Group;
  reelRotorPivot: THREE.Group;
  axeGroup: THREE.Group;
  updateRodColor: (hex: string) => void;
  updateRodBend: (bendAmount: number, whipX?: number) => void;
}

export function buildFirstPersonRig(): FirstPersonRig {
  const group = new THREE.Group();

  // Anatomically accurate 3-segment flexible spinning/float rod aligned purely along local -Z!
  const rodGroup = new THREE.Group();
  rodGroup.position.set(0.36, -0.34, -0.5);
  rodGroup.rotation.set(0.18, -0.14, 0.05);

  const corkMat = new THREE.MeshStandardMaterial({ color: 0xb88954, roughness: 0.92 });
  const evaMat = new THREE.MeshStandardMaterial({ color: 0x26292e, roughness: 0.85 });
  const metalMat = new THREE.MeshStandardMaterial({ color: 0xc9d2da, roughness: 0.22, metalness: 0.9 });
  const darkMetalMat = new THREE.MeshStandardMaterial({ color: 0x2b313a, roughness: 0.34, metalness: 0.82 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xe3b149, roughness: 0.26, metalness: 0.9 });
  const ceramicMat = new THREE.MeshStandardMaterial({ color: 0x1e2228, roughness: 0.16, metalness: 0.4 });
  const rodMat = new THREE.MeshStandardMaterial({ color: 0x3b7285, roughness: 0.32, metalness: 0.28 });
  const lineSpoolMat = new THREE.MeshStandardMaterial({ color: 0xdcebf2, roughness: 0.35, metalness: 0.15 });

  // Helper to build a tapered cylinder along -Z from z=0 to z=-len
  const makeZTube = (rNear: number, rFar: number, len: number, radialSegs = 8) => {
    const geo = new THREE.CylinderGeometry(rFar, rNear, len, radialSegs);
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, 0, -len / 2);
    return geo;
  };

  // Helper to mount a realistic ceramic guide ring WITH metallic leg directly onto a blank segment!
  const makeGuideRing = (zPos: number, outerR: number, legH: number, blankR: number) => {
    const rg = new THREE.Group();
    rg.position.set(0, 0, zPos);
    // Metallic mounting foot wrapping onto the blank underside
    const wrap = new THREE.Mesh(makeZTube(blankR + 0.002, blankR + 0.002, 0.028, 7), goldMat);
    wrap.position.z = 0.014;
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.0045, legH, 0.008), darkMetalMat);
    leg.position.set(0, -(blankR + legH * 0.5), 0);
    // Slight diagonal strut forward like a real Fuji K-guide
    const strut = new THREE.Mesh(new THREE.BoxGeometry(0.0038, legH * 1.18, 0.005), darkMetalMat);
    strut.position.set(0, -(blankR + legH * 0.48), -0.01);
    strut.rotation.x = 0.42;
    const frame = new THREE.Mesh(new THREE.TorusGeometry(outerR, 0.0036, 6, 14), darkMetalMat);
    frame.position.set(0, -(blankR + legH + outerR * 0.72), -0.014);
    const insert = new THREE.Mesh(new THREE.TorusGeometry(outerR * 0.76, 0.0022, 6, 12), ceramicMat);
    insert.position.copy(frame.position);
    rg.add(wrap, leg, strut, frame, insert);
    return rg;
  };

  // Rear cork butt + cap + ergonomic handle + hooded reel seat (straight along -Z)
  const buttCap = new THREE.Mesh(makeZTube(0.026, 0.024, 0.03, 10), darkMetalMat);
  buttCap.position.z = 0.24;
  const buttTrim = new THREE.Mesh(makeZTube(0.025, 0.025, 0.014, 10), goldMat);
  buttTrim.position.z = 0.21;
  const rearGrip = new THREE.Mesh(makeZTube(0.023, 0.021, 0.26, 10), corkMat);
  rearGrip.position.z = 0.21;
  const reelSeat = new THREE.Mesh(makeZTube(0.022, 0.022, 0.14, 10), darkMetalMat);
  reelSeat.position.z = -0.05;
  const foreGrip = new THREE.Mesh(makeZTube(0.022, 0.017, 0.08, 10), evaMat);
  foreGrip.position.z = -0.19;
  const windingCheck = new THREE.Mesh(makeZTube(0.018, 0.016, 0.018, 10), goldMat);
  windingCheck.position.z = -0.27;
  rodGroup.add(buttCap, buttTrim, rearGrip, reelSeat, foreGrip, windingCheck);

  // Detailed Spinning Reel mounted cleanly UNDERNEATH the reel seat
  const reelGroup = new THREE.Group();
  reelGroup.position.set(0, -0.022, -0.11);
  const reelStem = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.075, 0.028), darkMetalMat);
  reelStem.position.set(0, -0.035, 0);
  const reelBody = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.056, 0.072), darkMetalMat);
  reelBody.position.set(0, -0.08, 0.012);
  // Rotor + bail wire + spool aligned along -Z
  const reelRotorPivot = new THREE.Group();
  reelRotorPivot.position.set(0, -0.076, -0.04);
  const rotorArmL = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.014, 0.058), metalMat);
  rotorArmL.position.set(-0.038, 0, -0.018);
  const rotorArmR = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.014, 0.058), metalMat);
  rotorArmR.position.set(0.038, 0, -0.018);
  const bailArc = new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.0028, 5, 14, Math.PI), metalMat);
  bailArc.position.set(0, 0.006, -0.045);
  bailArc.rotation.y = Math.PI / 2;
  bailArc.rotation.z = Math.PI / 2;
  reelRotorPivot.add(rotorArmL, rotorArmR, bailArc);

  const spool = new THREE.Mesh(makeZTube(0.03, 0.03, 0.046, 12), lineSpoolMat);
  spool.position.set(0, -0.076, -0.038);
  const spoolLip = new THREE.Mesh(makeZTube(0.033, 0.033, 0.009, 12), goldMat);
  spoolLip.position.set(0, -0.076, -0.078);
  const dragKnob = new THREE.Mesh(makeZTube(0.017, 0.012, 0.012, 10), darkMetalMat);
  dragKnob.position.set(0, -0.076, -0.088);

  // Rotating Crank Handle Pivot (on left side of reel)
  const reelCrankPivot = new THREE.Group();
  reelCrankPivot.position.set(-0.03, -0.082, 0.012);
  const crankAxle = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.036, 8), metalMat);
  crankAxle.rotation.z = Math.PI / 2;
  crankAxle.position.x = -0.014;
  const crankArm = new THREE.Mesh(new THREE.BoxGeometry(0.007, 0.058, 0.012), metalMat);
  crankArm.position.set(-0.032, 0.024, 0);
  const crankKnob = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.032, 8), evaMat);
  crankKnob.rotation.z = Math.PI / 2;
  crankKnob.position.set(-0.048, 0.05, 0);
  reelCrankPivot.add(crankAxle, crankArm, crankKnob);

  reelGroup.add(reelStem, reelBody, reelRotorPivot, spool, spoolLip, dragKnob, reelCrankPivot);
  rodGroup.add(reelGroup);

  // 3-Segment Flexible Blank Hierarchy (each guide ring is parented to its exact segment!)
  const baseSeg = new THREE.Group();
  baseSeg.position.set(0, 0, -0.28);
  const baseLen = 0.78;
  baseSeg.add(new THREE.Mesh(makeZTube(0.0145, 0.0112, baseLen, 8), rodMat));
  baseSeg.add(makeGuideRing(-0.42, 0.022, 0.026, 0.013));
  baseSeg.add(makeGuideRing(-0.74, 0.017, 0.02, 0.0115));

  const midSeg = new THREE.Group();
  midSeg.position.set(0, 0, -baseLen);
  const midLen = 0.72;
  midSeg.add(new THREE.Mesh(makeZTube(0.0112, 0.0078, midLen, 8), rodMat));
  midSeg.add(makeGuideRing(-0.34, 0.013, 0.016, 0.0096));
  midSeg.add(makeGuideRing(-0.68, 0.0105, 0.012, 0.008));

  const tipSeg = new THREE.Group();
  tipSeg.position.set(0, 0, -midLen);
  const tipLen = 0.62;
  tipSeg.add(new THREE.Mesh(makeZTube(0.0078, 0.0042, tipLen, 7), rodMat));
  tipSeg.add(makeGuideRing(-0.3, 0.0088, 0.009, 0.006));
  // Bright high-vis tip wrap + tip-top guide ring!
  const tipWrap = new THREE.Mesh(makeZTube(0.0052, 0.0046, 0.06, 7), new THREE.MeshStandardMaterial({ color: 0xff6f3d, emissive: 0xd9381e, emissiveIntensity: 0.35, roughness: 0.35 }));
  tipWrap.position.z = -(tipLen - 0.06);
  const tipRing = new THREE.Mesh(new THREE.TorusGeometry(0.0076, 0.0022, 6, 12), goldMat);
  tipRing.position.set(0, -0.008, -tipLen);
  const rodTipAnchor = new THREE.Object3D();
  rodTipAnchor.position.set(0, -0.008, -tipLen);
  tipSeg.add(tipWrap, tipRing, rodTipAnchor);

  midSeg.add(tipSeg);
  baseSeg.add(midSeg);
  rodGroup.add(baseSeg);
  group.add(rodGroup);

  // Upgraded First-Person Woodcutting Axe
  const axeGroup = new THREE.Group();
  axeGroup.position.set(0.42, -0.34, -0.52);
  axeGroup.rotation.set(0.24, 0.22, -0.08);
  const aHandle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.022, 0.032, 0.88, 8),
    new THREE.MeshStandardMaterial({ color: 0x8f623a, roughness: 0.84 }),
  );
  aHandle.position.set(0, 0.16, -0.18);
  aHandle.rotation.x = -0.36;
  const aGripWrap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.033, 0.034, 0.2, 8),
    new THREE.MeshStandardMaterial({ color: 0x3b2a1d, roughness: 0.92 }),
  );
  aGripWrap.position.set(0, -0.12, -0.08);
  aGripWrap.rotation.x = -0.36;
  const aBlade = new THREE.Mesh(
    new THREE.BoxGeometry(0.044, 0.25, 0.3),
    new THREE.MeshStandardMaterial({ color: 0xbcc7d1, roughness: 0.26, metalness: 0.88 }),
  );
  aBlade.position.set(0, 0.48, -0.34);
  aBlade.rotation.x = -0.36;
  const aEdge = new THREE.Mesh(
    new THREE.BoxGeometry(0.014, 0.26, 0.045),
    new THREE.MeshStandardMaterial({ color: 0xecf3f8, roughness: 0.16, metalness: 0.95 }),
  );
  aEdge.position.set(0, 0.43, -0.49);
  aEdge.rotation.x = -0.36;
  axeGroup.add(aHandle, aGripWrap, aBlade, aEdge);
  axeGroup.visible = false;
  group.add(axeGroup);

  const rodTipLocal = new THREE.Vector3(0.36, 0.02, -2.85);
  const updateRodColor = (hex: string) => rodMat.color.set(hex);
  const updateRodBend = (bendAmount: number, whipX = 0) => {
    const b = Math.max(-0.45, Math.min(1.15, bendAmount));
    // True progressive parabolic bend: tip bends MUCH more than mid, mid more than base!
    rodGroup.rotation.x = 0.18 - b * 0.14;
    baseSeg.rotation.x = -b * 0.12;
    midSeg.rotation.x = -b * 0.26;
    tipSeg.rotation.x = -b * 0.42;
    baseSeg.rotation.y = whipX * 0.08;
    midSeg.rotation.y = whipX * 0.16;
    tipSeg.rotation.y = whipX * 0.26;
    rodTipLocal.set(0.36, 0.02 - b * 0.52, -2.85 + Math.abs(b) * 0.28);
  };

  return { group, rodGroup, rodMat, rodTipLocal, rodTipAnchor, reelCrankPivot, reelRotorPivot, axeGroup, updateRodColor, updateRodBend };
}

export interface PlayerRig {
  group: THREE.Group;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  rightArm: THREE.Group;
  rodGroup: THREE.Group;
  rodTipLocal: THREE.Vector3;
  axeGroup: THREE.Group;
  shadowPlane: THREE.Mesh;
  updateRodColor: (hex: string) => void;
  updateRodBend: (bendAmount: number) => void;
}

export function buildPlayerRig(isSoftwareGl: boolean): PlayerRig {
  const group = new THREE.Group();
  const shadowMat = new THREE.MeshBasicMaterial({
    map: makeContactShadowTexture(),
    transparent: true,
    depthWrite: false,
    opacity: 0.52,
  });
  const shadowPlane = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.3), shadowMat);
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.04;
  group.add(shadowPlane);

  const bootMat = new THREE.MeshStandardMaterial({ color: 0x3b2a1e, roughness: 0.88 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x364759, roughness: 0.85 });
  const jacketMat = new THREE.MeshStandardMaterial({ color: 0x4d7346, roughness: 0.72 });
  const vestMat = new THREE.MeshStandardMaterial({ color: 0xc29557, roughness: 0.78 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xeac096, roughness: 0.65 });
  const hatMat = new THREE.MeshStandardMaterial({ color: 0x6b4f32, roughness: 0.84 });

  const legGeo = new THREE.BoxGeometry(0.22, 0.58, 0.24);
  const leftLeg = new THREE.Mesh(legGeo, pantsMat);
  leftLeg.position.set(-0.15, 0.34, 0);
  leftLeg.castShadow = !isSoftwareGl;
  const lBoot = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.32), bootMat);
  lBoot.position.set(0, -0.25, 0.05);
  leftLeg.add(lBoot);
  group.add(leftLeg);

  const rightLeg = new THREE.Mesh(legGeo, pantsMat);
  rightLeg.position.set(0.15, 0.34, 0);
  rightLeg.castShadow = !isSoftwareGl;
  const rBoot = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.32), bootMat);
  rBoot.position.set(0, -0.25, 0.05);
  rightLeg.add(rBoot);
  group.add(rightLeg);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.66, 0.36), jacketMat);
  torso.position.y = 0.96;
  torso.castShadow = !isSoftwareGl;
  const vest = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.48, 0.4), vestMat);
  vest.position.y = 0.94;
  const leftArm = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.52, 0.2), jacketMat);
  leftArm.position.set(-0.39, 0.98, 0);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.42), skinMat);
  head.position.y = 1.52;
  const hatBrim = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.42, 0.08, 10), hatMat);
  hatBrim.position.y = 1.72;
  const hatTop = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.22, 10), hatMat);
  hatTop.position.y = 1.84;
  group.add(torso, vest, leftArm, head, hatBrim, hatTop);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.39, 1.16, 0);
  const armMesh = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.52, 0.2), jacketMat);
  armMesh.position.y = -0.18;
  rightArm.add(armMesh);

  const rodGroup = new THREE.Group();
  rodGroup.position.set(0, -0.32, 0.16);
  const rodMat = new THREE.MeshStandardMaterial({ color: 0xb07e46, roughness: 0.42, metalness: 0.15 });
  const rodGeo = new THREE.CylinderGeometry(0.018, 0.045, 2.8, 6);
  rodGeo.translate(0, 1.4, 0);
  rodGeo.rotateX(Math.PI * 0.34);
  rodGroup.add(new THREE.Mesh(rodGeo, rodMat));
  rightArm.add(rodGroup);

  const axeGroup = new THREE.Group();
  axeGroup.position.set(0, -0.32, 0.16);
  const axeHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.045, 1.05, 6), new THREE.MeshStandardMaterial({ color: 0x8a5f39, roughness: 0.82 }));
  axeHandle.position.set(0, 0.28, 0.22);
  axeHandle.rotation.x = Math.PI * 0.25;
  const axeBlade = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.32, 0.34), new THREE.MeshStandardMaterial({ color: 0xbfc7cf, roughness: 0.28, metalness: 0.86 }));
  axeBlade.position.set(0, 0.62, 0.62);
  axeGroup.add(axeHandle, axeBlade);
  axeGroup.visible = false;
  rightArm.add(axeGroup);
  group.add(rightArm);

  const rodTipLocal = new THREE.Vector3(0, 1.32, 2.45);
  return {
    group,
    leftLeg,
    rightLeg,
    rightArm,
    rodGroup,
    rodTipLocal,
    axeGroup,
    shadowPlane,
    updateRodColor: (hex: string) => rodMat.color.set(hex),
    updateRodBend: (b: number) => {
      const c = Math.max(-0.15, Math.min(1.0, b));
      rodGroup.rotation.x = c * 0.42;
      rodTipLocal.set(0, 1.32 - c * 0.72, 2.45 + c * 0.22);
    },
  };
}

export interface BoatRig {
  group: THREE.Group;
  hullMat: THREE.MeshStandardMaterial;
  trimMat: THREE.MeshStandardMaterial;
  motorGroup: THREE.Group;
  cabinMesh: THREE.Mesh;
  oarLeft: THREE.Mesh;
  oarRight: THREE.Mesh;
  applySpec: (spec: BoatSpec) => void;
}

export function buildBoatRig(isSoftwareGl: boolean): BoatRig {
  const group = new THREE.Group();
  const boatWoodTex = makeWoodTexture('#ffffff', '#756655', 22);
  const hullMat = new THREE.MeshStandardMaterial({ color: 0x7c4e2c, map: boatWoodTex, bumpMap: boatWoodTex, bumpScale: 0.06, roughness: 0.72, metalness: 0.06 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xd9c29c, map: boatWoodTex, roughness: 0.78, metalness: 0.04 });
  const metalMat = new THREE.MeshStandardMaterial({ color: 0x3b434f, roughness: 0.3, metalness: 0.86 });

  // Outer hollow-looking hull bottom + raised side gunwales so 1st-person boat view looks realistic!
  const bottom = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.22, 3.25), hullMat);
  bottom.position.y = 0.12;
  bottom.castShadow = !isSoftwareGl;
  bottom.receiveShadow = true;
  group.add(bottom);

  const sideGeo = new THREE.BoxGeometry(0.14, 0.42, 3.22);
  const sideL = new THREE.Mesh(sideGeo, hullMat);
  sideL.position.set(-0.84, 0.38, 0);
  const sideR = new THREE.Mesh(sideGeo, hullMat);
  sideR.position.set(0.84, 0.38, 0);
  const transom = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.46, 0.16), hullMat);
  transom.position.set(0, 0.38, -1.56);
  const railGeo = new THREE.BoxGeometry(0.18, 0.09, 3.28);
  const railL = new THREE.Mesh(railGeo, trimMat);
  railL.position.set(-0.84, 0.61, 0);
  const railR = new THREE.Mesh(railGeo, trimMat);
  railR.position.set(0.84, 0.61, 0);
  group.add(sideL, sideR, transom, railL, railR);

  // Tapered wooden bow deck with brass cleat
  const bow = new THREE.Mesh(new THREE.ConeGeometry(1.22, 1.18, 4), hullMat);
  bow.rotation.x = Math.PI / 2;
  bow.rotation.y = Math.PI / 4;
  bow.scale.set(1.02, 1.0, 0.38);
  bow.position.set(0, 0.36, 2.15);
  const bowDeck = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.1, 0.85), trimMat);
  bowDeck.position.set(0, 0.56, 1.32);
  const cleat = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.06, 0.08), metalMat);
  cleat.position.set(0, 0.63, 1.56);
  group.add(bow, bowDeck, cleat);

  // Slatted deck floor & benches
  const floor = new THREE.Mesh(new THREE.BoxGeometry(1.54, 0.08, 2.95), trimMat);
  floor.position.y = 0.26;
  const benchFront = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.09, 0.42), trimMat);
  benchFront.position.set(0, 0.46, 0.58);
  const benchBack = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.09, 0.42), trimMat);
  benchBack.position.set(0, 0.46, -0.82);
  group.add(floor, benchFront, benchBack);

  const motorGroup = new THREE.Group();
  const motorBox = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.48, 0.52), metalMat);
  motorBox.position.set(0, 0.72, -1.68);
  const motorShaft = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.78, 0.14), metalMat);
  motorShaft.position.set(0, 0.22, -1.72);
  motorGroup.add(motorBox, motorShaft);
  group.add(motorGroup);

  const cabinMesh = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.92, 1.2), trimMat);
  cabinMesh.position.set(0, 0.92, 0.78);
  cabinMesh.castShadow = !isSoftwareGl;
  group.add(cabinMesh);

  // Oarlocks + oars
  const lockGeo = new THREE.CylinderGeometry(0.035, 0.035, 0.14, 6);
  const lockL = new THREE.Mesh(lockGeo, metalMat);
  lockL.position.set(-0.84, 0.7, 0);
  const lockR = new THREE.Mesh(lockGeo, metalMat);
  lockR.position.set(0.84, 0.7, 0);
  const oarGeo = new THREE.BoxGeometry(1.35, 0.06, 0.14);
  const oarLeft = new THREE.Mesh(oarGeo, trimMat);
  oarLeft.position.set(-1.18, 0.64, 0);
  const oarRight = new THREE.Mesh(oarGeo, trimMat);
  oarRight.position.set(1.18, 0.64, 0);
  group.add(lockL, lockR, oarLeft, oarRight);

  const lbl = createWorldLabelSprite('ЛОДКА', '#75d5f0');
  lbl.position.set(0, 2.35, 0);
  lbl.scale.set(2.3, 0.58, 1);
  group.add(lbl);

  return {
    group,
    hullMat,
    trimMat,
    motorGroup,
    cabinMesh,
    oarLeft,
    oarRight,
    applySpec: (spec: BoatSpec) => {
      hullMat.color.set(spec.hullColor);
      trimMat.color.set(spec.trimColor);
      motorGroup.visible = spec.engineKind === 'motor' || spec.engineKind === 'cruiser';
      cabinMesh.visible = spec.engineKind === 'cruiser';
      oarLeft.visible = spec.engineKind === 'oars' || spec.engineKind === 'paddle';
      oarRight.visible = spec.engineKind === 'oars' || spec.engineKind === 'paddle';
    },
  };
}

export function buildBeastRig(): THREE.Group {
  const g = new THREE.Group();
  const furMat = new THREE.MeshStandardMaterial({ color: 0x1e1918, roughness: 0.92 });
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xff3b2f });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.72, 1.5), furMat);
  body.position.y = 0.65;
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.55, 0.62), furMat);
  head.position.set(0, 0.85, 0.85);
  g.add(body, head);
  for (const ex of [-0.18, 0.18]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 6), eyeMat);
    eye.position.set(ex, 0.92, 1.15);
    g.add(eye);
  }
  return g;
}

export function buildSeaDevilRig(): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x121c29, roughness: 0.35, metalness: 0.25 });
  const lureMat = new THREE.MeshBasicMaterial({ color: 0x62f5ff });
  const toothMat = new THREE.MeshBasicMaterial({ color: 0xe8f4f8 });
  const body = new THREE.Mesh(new THREE.SphereGeometry(1.15, 10, 8), bodyMat);
  body.position.y = 0.15;
  const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.35, 5), bodyMat);
  stalk.position.set(0, 1.25, 0.75);
  stalk.rotation.x = 0.65;
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), lureMat);
  bulb.position.set(0, 1.65, 1.28);
  g.add(body, stalk, bulb);
  for (const tx of [-0.45, -0.15, 0.15, 0.45]) {
    const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.35, 4), toothMat);
    tooth.position.set(tx, 0.3, 1.08);
    tooth.rotation.x = Math.PI * 0.4;
    g.add(tooth);
  }
  return g;
}

export interface LureRig {
  group: THREE.Group;
  floatGroup: THREE.Group;
  floatTopMat: THREE.MeshStandardMaterial;
  wobblerGroup: THREE.Group;
  wobblerBodyMat: THREE.MeshStandardMaterial;
  spinnerGroup: THREE.Group;
  spinnerBlade: THREE.Mesh;
  spinnerBladeMat: THREE.MeshStandardMaterial;
  spoonGroup: THREE.Group;
  spoonMesh: THREE.Mesh;
  spoonMat: THREE.MeshStandardMaterial;
  updateKind: (kind: 'bait' | 'wobbler' | 'spinner' | 'spoon', colorHex: string) => void;
}

export function buildLureRig(): LureRig {
  const group = new THREE.Group();
  const metalMat = new THREE.MeshStandardMaterial({ color: 0xc8d2dc, roughness: 0.2, metalness: 0.92 });

  // 1. Float / Bobber (ONLY for float rods!)
  const floatGroup = new THREE.Group();
  const bobBot = new THREE.Mesh(
    new THREE.SphereGeometry(0.16, 10, 10),
    new THREE.MeshStandardMaterial({ color: 0xf4efe6, roughness: 0.28 }),
  );
  const floatTopMat = new THREE.MeshStandardMaterial({
    color: 0xe6453a,
    emissive: 0x3b0806,
    roughness: 0.24,
  });
  const bobTop = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.28, 10), floatTopMat);
  bobTop.position.y = 0.15;
  const bobAntenna = new THREE.Mesh(
    new THREE.CylinderGeometry(0.024, 0.024, 0.42, 6),
    new THREE.MeshBasicMaterial({ color: 0xffd24c }),
  );
  bobAntenna.position.y = 0.36;
  floatGroup.add(bobBot, bobTop, bobAntenna);

  // 2. Wobbler / Minnow Plug (angled diving lip + fish body + tail hook)
  const wobblerGroup = new THREE.Group();
  const wobblerBodyMat = new THREE.MeshStandardMaterial({
    color: 0x73b37a,
    emissive: 0x1a281d,
    roughness: 0.22,
    metalness: 0.45,
  });
  const wBody = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.22, 0.72), wobblerBodyMat);
  wBody.position.y = 0.04;
  const wBack = new THREE.Mesh(
    new THREE.BoxGeometry(0.14, 0.08, 0.62),
    new THREE.MeshStandardMaterial({ color: 0x22332a, roughness: 0.3 }),
  );
  wBack.position.set(0, 0.16, 0);
  const wLip = new THREE.Mesh(
    new THREE.BoxGeometry(0.18, 0.03, 0.28),
    new THREE.MeshStandardMaterial({ color: 0xd9f2ff, transparent: true, opacity: 0.72, roughness: 0.1 }),
  );
  wLip.position.set(0, -0.04, 0.42);
  wLip.rotation.x = 0.58;
  const wEyeL = new THREE.Mesh(new THREE.SphereGeometry(0.035, 6, 6), new THREE.MeshBasicMaterial({ color: 0xffe45c }));
  wEyeL.position.set(-0.09, 0.08, 0.24);
  const wEyeR = wEyeL.clone();
  wEyeR.position.x = 0.09;
  const wHook = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.015, 5, 8, Math.PI * 1.4), metalMat);
  wHook.position.set(0, -0.06, -0.4);
  wobblerGroup.add(wBody, wBack, wLip, wEyeL, wEyeR, wHook);
  wobblerGroup.visible = false;

  // 3. Spinner (wire shaft + spinning oval blade + red feathered treble)
  const spinnerGroup = new THREE.Group();
  const sShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.85, 5), metalMat);
  sShaft.rotation.x = Math.PI / 2;
  const sBead = new THREE.Mesh(
    new THREE.SphereGeometry(0.08, 8, 8),
    new THREE.MeshStandardMaterial({ color: 0xe6b84c, roughness: 0.22, metalness: 0.88 }),
  );
  sBead.position.set(0, 0, -0.06);
  const spinnerBladeMat = new THREE.MeshStandardMaterial({
    color: 0xe8edf2,
    emissive: 0x1a2026,
    roughness: 0.14,
    metalness: 0.94,
    side: THREE.DoubleSide,
  });
  const spinnerBlade = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.02, 0.44), spinnerBladeMat);
  spinnerBlade.position.set(0, 0.11, 0.16);
  spinnerBlade.rotation.x = 0.35;
  const sTuft = new THREE.Mesh(
    new THREE.ConeGeometry(0.09, 0.24, 6),
    new THREE.MeshStandardMaterial({ color: 0xe03d31, roughness: 0.78 }),
  );
  sTuft.rotation.x = -Math.PI / 2;
  sTuft.position.set(0, 0, -0.46);
  spinnerGroup.add(sShaft, sBead, spinnerBlade, sTuft);
  spinnerGroup.visible = false;

  // 4. Spoon / Блесна (curved oscillating shiny metal spoon + red bead + hook)
  const spoonGroup = new THREE.Group();
  const spoonMat = new THREE.MeshStandardMaterial({
    color: 0xd4b257,
    emissive: 0x241d08,
    roughness: 0.16,
    metalness: 0.92,
    side: THREE.DoubleSide,
  });
  const spoonMesh = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.035, 0.76), spoonMat);
  spoonMesh.rotation.x = 0.12;
  const spTail = new THREE.Mesh(
    new THREE.BoxGeometry(0.14, 0.05, 0.18),
    new THREE.MeshStandardMaterial({ color: 0xd9382e, roughness: 0.4 }),
  );
  spTail.position.set(0, 0, -0.42);
  const spHook = new THREE.Mesh(new THREE.TorusGeometry(0.065, 0.015, 5, 8, Math.PI * 1.4), metalMat);
  spHook.position.set(0, -0.05, -0.5);
  spoonMesh.add(spTail, spHook);
  spoonGroup.add(spoonMesh);
  spoonGroup.visible = false;

  group.add(floatGroup, wobblerGroup, spinnerGroup, spoonGroup);

  const updateKind = (kind: 'bait' | 'wobbler' | 'spinner' | 'spoon', colorHex: string) => {
    floatGroup.visible = kind === 'bait';
    wobblerGroup.visible = kind === 'wobbler';
    spinnerGroup.visible = kind === 'spinner';
    spoonGroup.visible = kind === 'spoon';
    if (kind === 'wobbler') wobblerBodyMat.color.set(colorHex);
    else if (kind === 'spinner') spinnerBladeMat.color.set(colorHex);
    else if (kind === 'spoon') spoonMat.color.set(colorHex);
  };

  return {
    group,
    floatGroup,
    floatTopMat,
    wobblerGroup,
    wobblerBodyMat,
    spinnerGroup,
    spinnerBlade,
    spinnerBladeMat,
    spoonGroup,
    spoonMesh,
    spoonMat,
    updateKind,
  };
}

export interface HouseInteriorRig {
  group: THREE.Group;
  origin: THREE.Vector3;
  bedGroup: THREE.Group;
  tableGroup: THREE.Group;
  chestGroup: THREE.Group;
  stoveGroup: THREE.Group;
  lampGroup: THREE.Group;
  ceilingGroup: THREE.Group;
  doorPivot: THREE.Group;
  windowMat: THREE.MeshStandardMaterial;
  fireLight: THREE.PointLight | null;
  lampLight: THREE.PointLight | null;
  stoveFlames: THREE.Mesh[];
  trophyMeshes: THREE.Mesh[];
  bedPos: THREE.Vector3;
  doorPos: THREE.Vector3;
  workbenchPos: THREE.Vector3;
  syncHouseState: (house: HouseState, trophyColors: string[], isNight: boolean) => void;
}

export const HOUSE_INTERIOR_OFFSET = new THREE.Vector3(600, 0, 600);

export function buildHouseInterior3D(isSoftwareGl: boolean): HouseInteriorRig {
  const group = new THREE.Group();
  group.position.copy(HOUSE_INTERIOR_OFFSET);
  group.visible = false;

  const floorTex = makeWoodTexture('#7c5636', '#4a2f1a', 20);
  floorTex.repeat.set(4, 4);
  const wallTex = makeWoodTexture('#8f633d', '#54351d', 24);
  wallTex.repeat.set(3, 2);

  const floorMat = new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.78, metalness: 0.04 });
  const wallMat = new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.86 });
  const beamMat = new THREE.MeshStandardMaterial({ color: 0x452b17, roughness: 0.9 });
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x6b6a67, roughness: 0.92, flatShading: true });
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x2f3338, roughness: 0.36, metalness: 0.85 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xd9a84e, roughness: 0.28, metalness: 0.88 });
  const windowMat = new THREE.MeshStandardMaterial({
    color: 0xcbe8ff,
    emissive: 0x8fc4f0,
    emissiveIntensity: 0.75,
    roughness: 0.15,
  });

  // Cabin room dimensions: 8.6m wide (X: -4.3..4.3) x 7.2m deep (Z: -3.6..3.6) x 3.2m tall
  const floor = new THREE.Mesh(new THREE.BoxGeometry(9.0, 0.2, 7.6), floorMat);
  floor.position.y = -0.1;
  floor.receiveShadow = true;
  group.add(floor);

  const makeWall = (w: number, h: number, d: number, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
    m.position.set(x, y, z);
    m.receiveShadow = true;
    group.add(m);
  };
  makeWall(9.0, 3.2, 0.28, 0, 1.6, -3.6); // North back wall
  makeWall(9.0, 3.2, 0.28, 0, 1.6, 3.6); // South front wall (door side)
  makeWall(0.28, 3.2, 7.6, -4.3, 1.6, 0); // West wall
  makeWall(0.28, 3.2, 7.6, 4.3, 1.6, 0); // East wall

  // Corner timber posts & ceiling rafters
  for (const [px, pz] of [[-4.15, -3.45], [4.15, -3.45], [-4.15, 3.45], [4.15, 3.45]]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.32, 3.3, 0.32), beamMat);
    post.position.set(px, 1.65, pz);
    group.add(post);
  }
  const ceilingGroup = new THREE.Group();
  const ceiling = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.18, 7.8), beamMat);
  ceiling.position.y = 3.28;
  ceilingGroup.add(ceiling);
  for (const bz of [-2.0, 0, 2.0]) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(8.8, 0.22, 0.22), beamMat);
    beam.position.set(0, 3.08, bz);
    ceilingGroup.add(beam);
  }
  group.add(ceilingGroup);

  // Back wall sunlit window with mullions
  const winPane = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.25, 0.08), windowMat);
  winPane.position.set(0.2, 1.9, -3.44);
  const winFrame = new THREE.Mesh(new THREE.BoxGeometry(1.98, 1.42, 0.14), beamMat);
  winFrame.position.set(0.2, 1.9, -3.47);
  const mullV = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.28, 0.14), beamMat);
  mullV.position.set(0.2, 1.9, -3.42);
  const mullH = new THREE.Mesh(new THREE.BoxGeometry(1.84, 0.08, 0.14), beamMat);
  mullH.position.set(0.2, 1.9, -3.42);
  group.add(winFrame, winPane, mullV, mullH);

  // Front Door (South wall at z=3.44)
  const doorPivot = new THREE.Group();
  doorPivot.position.set(-0.55, 1.15, 3.42);
  const doorPanel = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.2, 0.14), beamMat);
  doorPanel.position.set(0.55, 0, 0);
  const doorKnob = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), brassMat);
  doorKnob.position.set(0.95, -0.05, -0.1);
  doorPivot.add(doorPanel, doorKnob);
  group.add(doorPivot);

  const doorLabel = createWorldLabelSprite('E · ВЫЙТИ НА УЛИЦУ', '#f5d27a');
  doorLabel.position.set(0, 2.55, 3.1);
  doorLabel.scale.set(2.4, 0.6, 1);
  group.add(doorLabel);

  // Ambient interior warm light
  const interiorAmbient = new THREE.AmbientLight(0xffe6c2, 0.42);
  group.add(interiorAmbient);

  // Always-present Workbench to craft/upgrade cabin items from inside
  const workbench = new THREE.Group();
  workbench.position.set(3.25, 0, 1.35);
  const wbTop = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.12, 1.9), new THREE.MeshStandardMaterial({ color: 0x996d43, roughness: 0.8 }));
  wbTop.position.y = 0.86;
  workbench.add(wbTop);
  for (const [lx, lz] of [[-0.44, -0.82], [0.44, -0.82], [-0.44, 0.82], [0.44, 0.82]]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.84, 0.12), beamMat);
    leg.position.set(lx, 0.42, lz);
    workbench.add(leg);
  }
  const wbLabel = createWorldLabelSprite('E · УЛУЧШИТЬ ДОМ', '#9be8b0');
  wbLabel.position.set(0, 1.75, 0);
  wbLabel.scale.set(2.1, 0.52, 1);
  workbench.add(wbLabel);
  group.add(workbench);

  // --- Conditional Furniture: BED (North-West Corner) ---
  const bedGroup = new THREE.Group();
  bedGroup.position.set(-2.65, 0, -2.05);
  const bedFrame = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.36, 1.38), beamMat);
  bedFrame.position.y = 0.28;
  const headboard = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.95, 1.42), beamMat);
  headboard.position.set(-1.02, 0.58, 0);
  const mattress = new THREE.Mesh(
    new THREE.BoxGeometry(1.98, 0.24, 1.24),
    new THREE.MeshStandardMaterial({ color: 0xf2e9dc, roughness: 0.9 }),
  );
  mattress.position.set(0.04, 0.52, 0);
  const quilt = new THREE.Mesh(
    new THREE.BoxGeometry(1.42, 0.26, 1.28),
    new THREE.MeshStandardMaterial({ color: 0xb83c32, roughness: 0.88 }),
  );
  quilt.position.set(0.32, 0.54, 0);
  const pillow = new THREE.Mesh(
    new THREE.BoxGeometry(0.46, 0.16, 0.86),
    new THREE.MeshStandardMaterial({ color: 0xfaf6f0, roughness: 0.86 }),
  );
  pillow.position.set(-0.68, 0.68, 0);
  const bedLabel = createWorldLabelSprite('E · ЛЕЧЬ СПАТЬ', '#a8d1ff');
  bedLabel.position.set(0, 1.55, 0);
  bedLabel.scale.set(2.1, 0.52, 1);
  bedGroup.add(bedFrame, headboard, mattress, quilt, pillow, bedLabel);
  group.add(bedGroup);

  // --- Conditional Furniture: TABLE & CHAIRS (Center-South-East) ---
  const tableGroup = new THREE.Group();
  tableGroup.position.set(1.15, 0, -0.35);
  const tTop = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.1, 1.15), new THREE.MeshStandardMaterial({ color: 0xa17247, roughness: 0.72 }));
  tTop.position.y = 0.78;
  tableGroup.add(tTop);
  for (const [lx, lz] of [[-0.75, -0.45], [0.75, -0.45], [-0.75, 0.45], [0.75, 0.45]]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.76, 0.1), beamMat);
    leg.position.set(lx, 0.38, lz);
    tableGroup.add(leg);
  }
  const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.07, 0.16, 8), new THREE.MeshStandardMaterial({ color: 0xded6c5, roughness: 0.4 }));
  mug.position.set(0.35, 0.91, -0.15);
  tableGroup.add(mug);
  for (const cz of [-0.82, 0.82]) {
    const chair = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.44, 0.46), beamMat);
    chair.position.set(0, 0.22, cz);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.48, 0.08), beamMat);
    back.position.set(0, 0.64, cz + (cz > 0 ? 0.19 : -0.19));
    tableGroup.add(chair, back);
  }
  group.add(tableGroup);

  // --- Conditional Furniture: CHEST (West Wall) ---
  const chestGroup = new THREE.Group();
  chestGroup.position.set(-3.35, 0, 1.2);
  const cBody = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.62, 1.35), new THREE.MeshStandardMaterial({ color: 0x734b2b, roughness: 0.82 }));
  cBody.position.y = 0.31;
  const cLid = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.16, 1.38), beamMat);
  cLid.position.y = 0.68;
  const cStrap1 = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.68, 0.1), ironMat);
  cStrap1.position.set(0, 0.38, -0.38);
  const cStrap2 = cStrap1.clone();
  cStrap2.position.z = 0.38;
  const cLock = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.14, 0.12), brassMat);
  cLock.position.set(0.46, 0.56, 0);
  chestGroup.add(cBody, cLid, cStrap1, cStrap2, cLock);
  group.add(chestGroup);

  // --- Conditional Furniture: BRICK STOVE (North-East Corner) ---
  const stoveGroup = new THREE.Group();
  stoveGroup.position.set(2.95, 0, -2.5);
  const sBase = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.3, 1.35), stoneMat);
  sBase.position.y = 0.65;
  const sFlue = new THREE.Mesh(new THREE.BoxGeometry(0.65, 2.0, 0.65), stoneMat);
  sFlue.position.set(0.25, 2.25, -0.15);
  const sFireBox = new THREE.Mesh(
    new THREE.BoxGeometry(0.62, 0.45, 0.12),
    new THREE.MeshStandardMaterial({ color: 0xff8c26, emissive: 0xff5a00, emissiveIntensity: 2.0, roughness: 0.3 }),
  );
  sFireBox.position.set(-0.08, 0.45, 0.68);
  const sf1 = new THREE.Mesh(
    new THREE.ConeGeometry(0.14, 0.32, 5),
    new THREE.MeshBasicMaterial({ color: 0xffe46b }),
  );
  sf1.position.set(-0.08, 0.42, 0.72);
  stoveGroup.add(sBase, sFlue, sFireBox, sf1);
  const stoveFlames = [sf1];
  const fireLight = !isSoftwareGl ? new THREE.PointLight(0xff8c38, 12, 12, 2) : null;
  if (fireLight) {
    fireLight.position.set(2.85, 0.85, -1.65);
    group.add(fireLight);
  }
  group.add(stoveGroup);

  // --- Conditional Furniture: BRAIDED RUG & HANGING OIL LAMP ---
  const lampGroup = new THREE.Group();
  const rug = new THREE.Mesh(
    new THREE.BoxGeometry(3.2, 0.04, 2.2),
    new THREE.MeshStandardMaterial({ color: 0x8f342d, roughness: 0.96 }),
  );
  rug.position.set(-0.2, 0.025, 0.1);
  const rugTrim = new THREE.Mesh(
    new THREE.BoxGeometry(2.6, 0.045, 1.6),
    new THREE.MeshStandardMaterial({ color: 0xd9a84e, roughness: 0.95 }),
  );
  rugTrim.position.set(-0.2, 0.027, 0.1);
  const lampCord = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.95, 5), ironMat);
  lampCord.position.set(-0.2, 2.75, 0.1);
  const lampBulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.2, 10, 10),
    new THREE.MeshStandardMaterial({ color: 0xfff0b3, emissive: 0xffc857, emissiveIntensity: 2.2, roughness: 0.2 }),
  );
  lampBulb.position.set(-0.2, 2.2, 0.1);
  lampGroup.add(rug, rugTrim, lampCord, lampBulb);
  const lampLight = !isSoftwareGl ? new THREE.PointLight(0xffd27a, 14, 15, 2) : null;
  if (lampLight) {
    lampLight.position.set(-0.2, 2.1, 0.1);
    group.add(lampLight);
  }
  group.add(lampGroup);

  // --- 4 Real 3D Trophy Plaques on the Log Walls (shows top caught fish!) ---
  const trophyMeshes: THREE.Mesh[] = [];
  const plaquePositions: [number, number, number, number][] = [
    [-2.2, 2.05, -3.44, 0],
    [1.75, 2.05, -3.44, 0],
    [-4.14, 1.95, -0.5, Math.PI / 2],
    [4.14, 1.95, -0.5, -Math.PI / 2],
  ];
  for (const [px, py, pz, ry] of plaquePositions) {
    const pg = new THREE.Group();
    pg.position.set(px, py, pz);
    pg.rotation.y = ry;
    const plaque = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.44, 0.08), beamMat);
    const fishMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.68, 0.2, 0.12),
      new THREE.MeshStandardMaterial({ color: 0x6ea8d6, roughness: 0.35, metalness: 0.28 }),
    );
    fishMesh.position.z = 0.06;
    fishMesh.visible = false;
    pg.add(plaque, fishMesh);
    group.add(pg);
    trophyMeshes.push(fishMesh);
  }

  const syncHouseState = (house: HouseState, trophyColors: string[], isNight: boolean) => {
    bedGroup.visible = house.hasBed;
    tableGroup.visible = house.hasTable;
    chestGroup.visible = house.hasChest;
    stoveGroup.visible = house.hasStove;
    lampGroup.visible = house.hasLamp;
    ceilingGroup.visible = house.stage === 2;
    if (fireLight) fireLight.visible = house.hasStove;
    if (lampLight) lampLight.visible = house.hasLamp;

    windowMat.color.setHex(isNight ? 0x1b2b4a : 0xcbe8ff);
    windowMat.emissive.setHex(isNight ? 0x0f1a33 : 0x8fc4f0);
    windowMat.emissiveIntensity = isNight ? 0.35 : 0.75;

    for (let i = 0; i < trophyMeshes.length; i++) {
      const m = trophyMeshes[i];
      if (i < trophyColors.length) {
        m.visible = true;
        (m.material as THREE.MeshStandardMaterial).color.set(trophyColors[i]);
      } else {
        m.visible = false;
      }
    }
  };

  return {
    group,
    origin: HOUSE_INTERIOR_OFFSET.clone(),
    bedGroup,
    tableGroup,
    chestGroup,
    stoveGroup,
    lampGroup,
    ceilingGroup,
    doorPivot,
    windowMat,
    fireLight,
    lampLight,
    stoveFlames,
    trophyMeshes,
    bedPos: new THREE.Vector3(-2.65, 0, -2.05),
    doorPos: new THREE.Vector3(0, 0, 3.15),
    workbenchPos: new THREE.Vector3(3.25, 0, 1.35),
    syncHouseState,
  };
}
