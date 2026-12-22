export type RegionId =
  | 'europe'
  | 'asia'
  | 'north_america'
  | 'south_america'
  | 'africa'
  | 'oceania';

export type WaterType =
  | 'lake'
  | 'river'
  | 'fjord'
  | 'pond'
  | 'lagoon'
  | 'oasis'
  | 'spring'
  | 'cenote'
  | 'marsh'
  | 'bay';

export type TreeStyle =
  | 'pine'
  | 'birch'
  | 'sakura'
  | 'palm'
  | 'bamboo'
  | 'willow'
  | 'baobab'
  | 'cypress'
  | 'cactus'
  | 'autumn';

export type WeatherKind = 'clear' | 'rain' | 'snow' | 'mist' | 'petals';

export interface BiomePalette {
  skyDayTop: string;
  skyDayBot: string;
  skySunsetTop: string;
  skySunsetBot: string;
  skyNightTop: string;
  skyNightBot: string;
  mountainFar: string;
  mountainNear: string;
  grass: string;
  grassDark: string;
  soil: string;
  soilDark: string;
  stone: string;
  stoneDark: string;
  sand: string;
  waterTop: string;
  waterDeep: string;
  treeTrunk: string;
  treeLeaf: string;
  treeLeafAlt: string;
  accent: string;
  aurora?: boolean;
}

export interface Country {
  id: string;
  code: string;
  name: string;
  region: RegionId;
  treeStyle: TreeStyle;
  defaultWeather: WeatherKind;
  palette: BiomePalette;
  travelCost: number;
  flavor: string;
  signatureFishIds: string[];
}

export type WaterLayout =
  | 'south_pier'
  | 'north_pier'
  | 'west_bank'
  | 'east_bank'
  | 'island_cove'
  | 'peninsula'
  | 'twin_coves'
  | 'delta_bridge';

export interface WaterBody {
  id: string;
  countryId: string;
  name: string;
  city: string;
  regionNote: string;
  layout: WaterLayout;
  type: WaterType;
  seed: number;
  depthMeters: number;
  tempC: number;
  salinity: 'fresh' | 'brackish' | 'salt';
  clarity: 'crystal' | 'clear' | 'murky';
  difficulty: 1 | 2 | 3 | 4 | 5;
  unlockCost: number;
  priceMult: number;
  fishIds: string[];
  description: string;
  trophyTargetKg: number;
  hasCave: boolean;
  weatherBias: WeatherKind;
}

export type FishRarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary';
export type FishTimePref = 'any' | 'day' | 'dusk' | 'night';
export type FishShape = 'slim' | 'round' | 'pike' | 'flat' | 'eel' | 'carp' | 'shark';

export interface FishSpecies {
  id: string;
  name: string;
  latin: string;
  rarity: FishRarity;
  baseWeightKg: number;
  maxWeightKg: number;
  baseValue: number;
  strength: number;
  shape: FishShape;
  primaryColor: string;
  secondaryColor: string;
  bellyColor: string;
  finColor: string;
  salinity: ('fresh' | 'brackish' | 'salt')[];
  waterTypes: WaterType[];
  regions?: RegionId[];
  timePref: FishTimePref;
  minTemp: number;
  maxTemp: number;
  minDepth: number;
  description: string;
}

export interface CaughtFish {
  uid: string;
  speciesId: string;
  weightKg: number;
  lengthCm: number;
  value: number;
  waterId: string;
  countryId: string;
  caughtAt: number;
  isRecord: boolean;
}

export enum GroundTile {
  GRASS = 0,
  GRASS_ALT = 1,
  PATH = 2,
  SAND = 3,
  WATER_SHALLOW = 4,
  WATER_MID = 5,
  WATER_DEEP = 6,
  PIER_PLANK = 7,
  PIER_EDGE = 8,
  BRIDGE_POST = 9,
}

export type RodKind = 'float' | 'spinning';

export interface RodSpec {
  id: string;
  name: string;
  kind: RodKind;
  castPower: number;
  control: number;
  maxFishKg: number;
  luckBonus: number;
  action?: 'slow' | 'medium' | 'fast' | 'extra_fast';
  testLabel?: string;
  price: number;
  color: string;
  accentColor: string;
  description: string;
}

export interface ReelSpec {
  id: string;
  name: string;
  reelPower: number;
  dragControl: number;
  maxDragKg?: number;
  gearRatio?: string;
  speedMult?: number;
  price: number;
  color: string;
  description: string;
}

export interface BoatSpec {
  id: string;
  name: string;
  speed: number; // world px/s
  stability: number; // reduces drift/shake from big fish fights
  depthAccess: 'all' | 'shallow_mid';
  engineKind: 'paddle' | 'oars' | 'motor' | 'cruiser';
  hullColor: string;
  trimColor: string;
  price: number;
  description: string;
}

export interface LineSpec {
  id: string;
  name: string;
  material?: 'nylon' | 'mono' | 'fluoro' | 'braid';
  diameterMm: string;
  strengthKg: number;
  tensionResistance: number;
  price: number;
  color: string;
  description: string;
}

export type LureKind = 'bait' | 'spoon' | 'wobbler' | 'spinner';
export type DepthZone = 'surface' | 'mid' | 'bottom';

export interface BaitSpec {
  id: string;
  name: string;
  kind: LureKind;
  biteSpeedMult: number;
  rarityBonus: number;
  predatorBonus: number;
  idealSpeed?: [number, number]; // 1..30 physical retrieve speed range
  depthZone?: DepthZone;
  sinkRate?: number; // m/s while paused
  targetFishIds?: string[]; // specific fish species attracted to this lure
  pricePerPack: number;
  packSize: number; // for lures = 1 (reusable)
  reusable: boolean;
  color: string;
  description: string;
}

export type RetrieveStyle = 'none' | 'steady' | 'twitch' | 'pause' | 'surface' | 'bottom';

export type FishingPhase =
  | 'idle'
  | 'charging'
  | 'casting'
  | 'waiting'
  | 'retrieving'
  | 'nibble'
  | 'bite'
  | 'fighting'
  | 'caught'
  | 'escaped';

export interface HudSnapshot {
  day: number;
  timeOfDay: number;
  weather: WeatherKind;
  fishingPhase: FishingPhase;
  castPower: number;
  tension: number;
  fishProgress: number;
  fishPulling: boolean;
  hookedFishName: string | null;
  nearSpot: 'none' | 'market' | 'tackle' | 'atlas' | 'worms' | 'boat' | 'house' | 'tree';
  hintText: string;
  wormsCooldownSec: number;
  isSpinning: boolean;
  activeLureKind: LureKind | null;
  retrieveSpeed: number; // 1..30 physical speed
  retrieveProgress: number; // 0 (at rod) .. 1 (far cast)
  retrieveStyle: RetrieveStyle;
  lureDepthM: number;
  depthZone: DepthZone;
  activeLureSpeedRange: [number, number] | null;
  floatDepthM: number;
  floatDepthZone: DepthZone;
  floatMaxDepthM: number;
  targetFishPreview: string[];
  rodLoad: number;
  reelLoad: number;
  lineLoad: number;
  weakestPart: 'line' | 'rod' | 'reel';
  hookedWeightKg: number | null;
  overloaded: boolean;
  inBoat: boolean;
  hasBoat: boolean;
  boatName: string | null;
  canDisembark: boolean;
  shoreDistanceM: number;
  waterZoneLabel: string;
  mapWaterType: WaterType;
  currentDepthM: number;
  toolMode: 'rod' | 'axe';
  wood: number;
  houseStage: 0 | 1 | 2;
  houseHasBed: boolean;
  insideHouse: boolean;
  houseSceneState: 'none' | 'entering' | 'inside' | 'sleeping' | 'waking' | 'exiting';
  nearHouseSpot: 'none' | 'bed' | 'door' | 'workbench';
  isNightDanger: boolean;
  beastActive: boolean;
  playerHp: number;
  pierDistanceM: number;
  pierDirX: number;
  pierDirY: number;
}

export interface HouseState {
  stage: 0 | 1 | 2; // 0 = empty plot, 1 = frame/walls, 2 = finished shelter
  hasBed: boolean;
  hasTable: boolean;
  hasChest: boolean;
  hasStove: boolean;
  hasLamp: boolean;
}

export interface CodexEntry {
  count: number;
  bestWeightKg: number;
  bestLengthCm: number;
  firstWaterId: string;
  lastCaughtAt: number;
}

export interface SaveData {
  version: number;
  coins: number;
  xp: number;
  day: number;
  timeOfDay: number;
  currentWaterId: string;
  unlockedCountryIds: string[];
  unlockedWaterIds: string[];
  visitedWaterIds: string[];
  ownedRodIds: string[];
  equippedRodId: string;
  ownedReelIds: string[];
  equippedReelId: string;
  lines: Record<string, number>;
  equippedLineId: string | null;
  ownedLureIds: string[];
  ownedBoatIds: string[];
  equippedBoatId: string;
  wood: number;
  hasAxe: boolean;
  house: HouseState;
  baits: Record<string, number>;
  equippedBaitId: string;
  keepnet: CaughtFish[];
  codex: Record<string, CodexEntry>;
  waterCatches: Record<string, number>;
  soundEnabled: boolean;
  showTouchControls: boolean | null;
}

export type ActiveModal = null | 'atlas' | 'keepnet' | 'market' | 'tackle' | 'codex' | 'settings' | 'house';
