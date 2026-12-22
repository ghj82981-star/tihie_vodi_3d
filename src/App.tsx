import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Axe,
  CloudRain,
  Coins,
  Compass,
  Eye,
  Fish,
  Heart,
  Home,
  Maximize,
  Minimize,
  Moon,
  RotateCcw,
  Settings,
  Sparkles,
  Sun,
  Trees,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { HouseModal } from './components/HouseModal';
import { InventoryDrawer } from './components/InventoryDrawer';
import { PixelFishIcon } from './components/PixelFishIcon';
import { TouchControls } from './components/TouchControls';
import { WorldAtlasModal } from './components/WorldAtlasModal';
import { COUNTRIES, COUNTRY_BY_ID, WATER_BY_ID, WATERS } from './game/atlasData';
import { audio } from './game/audio';
import {
  BAIT_BY_ID,
  BAITS,
  BOAT_BY_ID,
  FISH_SPECIES,
  LINE_BY_ID,
  RARITY_META,
  REEL_BY_ID,
  ROD_BY_ID,
} from './game/catalogData';
import { QuietWatersEngine } from './game/engine';
import {
  createInitialSave,
  exportSaveToJson,
  formatGameClock,
  getTimeLabel,
  loadSave,
  parseImportedSave,
  persistSave,
} from './game/saveAndFish';
import {
  ActiveModal,
  CaughtFish,
  FishSpecies,
  HouseState,
  HudSnapshot,
  SaveData,
  WaterBody,
  WeatherKind,
} from './game/types';

type GameState = 'TITLE_MENU' | 'PLAYING';

const INITIAL_HUD: HudSnapshot = {
  day: 1,
  timeOfDay: 0.34,
  weather: 'clear',
  fishingPhase: 'idle',
  castPower: 0,
  tension: 0,
  fishProgress: 0,
  fishPulling: false,
  hookedFishName: null,
  nearSpot: 'none',
  hintText: '',
  wormsCooldownSec: 0,
  isSpinning: false,
  activeLureKind: null,
  retrieveSpeed: 14,
  retrieveProgress: 0,
  retrieveStyle: 'none',
  lureDepthM: 0.5,
  depthZone: 'surface',
  activeLureSpeedRange: null,
  floatDepthM: 1.2,
  floatDepthZone: 'mid',
  floatMaxDepthM: 5,
  targetFishPreview: [],
  rodLoad: 0,
  reelLoad: 0,
  lineLoad: 0,
  weakestPart: 'line',
  hookedWeightKg: null,
  overloaded: false,
  inBoat: false,
  hasBoat: false,
  boatName: null,
  canDisembark: false,
  shoreDistanceM: 0,
  waterZoneLabel: 'Прибрежье',
  mapWaterType: 'pond',
  currentDepthM: 1.5,
  toolMode: 'rod',
  wood: 0,
  houseStage: 0,
  houseHasBed: false,
  insideHouse: false,
  houseSceneState: 'none',
  nearHouseSpot: 'none',
  isNightDanger: false,
  beastActive: false,
  playerHp: 100,
  pierDistanceM: 0,
  pierDirX: 0,
  pierDirY: 0,
};

const DEPTH_ZONE_LABELS = {
  surface: 'Поверхность',
  mid: 'Толща',
  bottom: 'У дна',
} as const;

const WEATHER_LABELS: Record<WeatherKind, string> = {
  clear: 'Ясно',
  rain: 'Дождь',
  snow: 'Снег',
  mist: 'Туман',
  petals: 'Лепестки',
};

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<QuietWatersEngine | null>(null);
  const saveRef = useRef<SaveData>(loadSave());

  const [gameState, setGameState] = useState<GameState>('TITLE_MENU');
  const [save, setSave] = useState<SaveData>(saveRef.current);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [modal, setModal] = useState<ActiveModal>(null);
  const [lastCatch, setLastCatch] = useState<{ species: FishSpecies; caught: CaughtFish } | null>(null);
  const [beastAlert, setBeastAlert] = useState<string | null>(null);
  const [isTouchDevice, setIsTouchDevice] = useState(false);
  const [isPortraitMobile, setIsPortraitMobile] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [cameraMode, setCameraMode] = useState<'first_person' | 'third_person'>('first_person');
  const [showLocationInfo, setShowLocationInfo] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [saveFileStatus, setSaveFileStatus] = useState<string | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const catchTimerRef = useRef<number | null>(null);
  const beastTimerRef = useRef<number | null>(null);
  const fadeDivRef = useRef<HTMLDivElement | null>(null);
  const fadeTextRef = useRef<HTMLDivElement | null>(null);

  const commitSave = useCallback((updater: (prev: SaveData) => SaveData) => {
    setSave((prev) => {
      const next = updater(prev);
      saveRef.current = next;
      persistSave(next);
      engineRef.current?.syncSave(next);
      return next;
    });
  }, []);

  const currentWater = useMemo(
    () => WATER_BY_ID[save.currentWaterId] || WATERS[0],
    [save.currentWaterId],
  );
  const currentCountry = useMemo(
    () => COUNTRY_BY_ID[currentWater.countryId] || COUNTRIES[0],
    [currentWater.countryId],
  );

  const lockLandscape = useCallback(async () => {
    try {
      const orientation = screen.orientation as ScreenOrientation & {
        lock?: (mode: string) => Promise<void>;
      };
      await orientation?.lock?.('landscape');
    } catch {
      // Orientation lock requires fullscreen or APK manifest support
    }
  }, []);

  useEffect(() => {
    const check = () => {
      const touch = window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 768;
      setIsTouchDevice(touch);
      setIsPortraitMobile(touch && window.innerHeight > window.innerWidth);
    };
    check();
    window.addEventListener('resize', check);
    window.addEventListener('orientationchange', check);
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    onFsChange();
    document.addEventListener('fullscreenchange', onFsChange);
    return () => {
      window.removeEventListener('resize', check);
      window.removeEventListener('orientationchange', check);
      document.removeEventListener('fullscreenchange', onFsChange);
    };
  }, []);

  // Crash-proof mobile save flush on app background, tab switch, or abrupt exit
  useEffect(() => {
    const flush = () => {
      persistSave(saveRef.current);
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', flush);
    window.addEventListener('beforeunload', flush);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', flush);
      window.removeEventListener('beforeunload', flush);
      flush();
    };
  }, []);

  const handleExportSaveFile = useCallback(() => {
    audio.playClick();
    try {
      const json = exportSaveToJson(saveRef.current);
      const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'quiet-waters-save.json';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setSaveFileStatus('Файл сохранения выгружен (quiet-waters-save.json)');
    } catch {
      setSaveFileStatus('Не удалось выгрузить файл в этом браузере.');
    }
  }, []);

  const handleImportSaveFile = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const parsed = parseImportedSave(String(reader.result || ''));
      if (!parsed) {
        setSaveFileStatus('Файл повреждён или не от игры «Тихие Воды».');
        return;
      }
      audio.playCoin();
      saveRef.current = parsed;
      persistSave(parsed);
      setSave(parsed);
      engineRef.current?.syncSave(parsed);
      const w = WATER_BY_ID[parsed.currentWaterId] || WATERS[0];
      const c = COUNTRY_BY_ID[w.countryId] || COUNTRIES[0];
      engineRef.current?.loadLocation(w, c, parsed);
      const totalCaught = Object.values(parsed.codex).reduce((sum, entry) => sum + (entry?.count || 0), 0);
      setSaveFileStatus(`Загружено: ${parsed.coins} мон., улов ${totalCaught} шт.`);
    };
    reader.onerror = () => {
      setSaveFileStatus('Ошибка чтения файла сохранения.');
    };
    reader.readAsText(file);
  }, []);

  const toggleFullscreen = useCallback(async () => {
    audio.playClick();
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen?.();
        await lockLandscape();
      } else {
        await document.exitFullscreen?.();
      }
    } catch {
      // Ignore if fullscreen API is unsupported in WebView
    }
  }, [lockLandscape]);

  const handleJoystickVector = useCallback((x: number, y: number) => {
    engineRef.current?.setVirtualVector(x, y);
  }, []);

  const handleTouchAction = useCallback((pressed: boolean) => {
    engineRef.current?.setVirtualInput('action', pressed);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    audio.setEnabled(saveRef.current.soundEnabled);

    const engine = new QuietWatersEngine(canvas, {
      onHudUpdate: (snapshot) => setHud(snapshot),
      onFishCaught: (species, caught) => {
        setLastCatch({ species, caught });
        if (catchTimerRef.current) window.clearTimeout(catchTimerRef.current);
        catchTimerRef.current = window.setTimeout(() => setLastCatch(null), 5500);

        commitSave((prev) => {
          const prevEntry = prev.codex[species.id];
          const bestWeightKg = Math.max(prevEntry?.bestWeightKg || 0, caught.weightKg);
          const bestLengthCm = Math.max(prevEntry?.bestLengthCm || 0, caught.lengthCm);
          const xpGain =
            species.rarity === 'legendary'
              ? 120
              : species.rarity === 'epic'
                ? 55
                : species.rarity === 'rare'
                  ? 28
                  : species.rarity === 'uncommon'
                    ? 14
                    : 8;
          return {
            ...prev,
            xp: prev.xp + xpGain,
            keepnet: [caught, ...prev.keepnet],
            codex: {
              ...prev.codex,
              [species.id]: {
                count: (prevEntry?.count || 0) + 1,
                bestWeightKg,
                bestLengthCm,
                firstWaterId: prevEntry?.firstWaterId || caught.waterId,
                lastCaughtAt: Date.now(),
              },
            },
            waterCatches: {
              ...prev.waterCatches,
              [caught.waterId]: (prev.waterCatches[caught.waterId] || 0) + 1,
            },
          };
        });
      },
      onFishEscaped: () => {},
      onLineSnap: (lineId) => {
        commitSave((prev) => {
          const nextQty = Math.max(0, (prev.lines[lineId] || 0) - 1);
          const nextLines = { ...prev.lines, [lineId]: nextQty };
          return {
            ...prev,
            lines: nextLines,
            equippedLineId: nextQty > 0 ? lineId : null,
          };
        });
      },
      onRodBreak: (rodId) => {
        commitSave((prev) => {
          const nextOwned = prev.ownedRodIds.filter((id) => id !== rodId);
          return {
            ...prev,
            ownedRodIds: nextOwned,
            equippedRodId: nextOwned[0] || '',
          };
        });
      },
      onReelBreak: (reelId) => {
        commitSave((prev) => {
          const nextOwned = prev.ownedReelIds.filter((id) => id !== reelId);
          return {
            ...prev,
            ownedReelIds: nextOwned,
            equippedReelId: nextOwned[0] || '',
          };
        });
      },
      onBaitConsumed: (baitId) => {
        commitSave((prev) => {
          const spec = BAIT_BY_ID[baitId];
          if (spec?.reusable) return prev;
          const nextCount = Math.max(0, (prev.baits[baitId] || 0) - 1);
          const nextBaits = { ...prev.baits, [baitId]: nextCount };
          let nextEquipped = prev.equippedBaitId;
          if (nextCount <= 0 && prev.equippedBaitId === baitId) {
            const fallback = Object.entries(nextBaits).find(([, qty]) => qty > 0);
            nextEquipped = fallback ? fallback[0] : 'bait_worm';
          }
          return {
            ...prev,
            baits: nextBaits,
            equippedBaitId: nextEquipped,
          };
        });
      },
      onDigWorms: () => {
        commitSave((prev) => ({
          ...prev,
          baits: { ...prev.baits, bait_worm: (prev.baits.bait_worm || 0) + 8 },
          equippedBaitId:
            prev.equippedRodId &&
            ROD_BY_ID[prev.equippedRodId]?.kind === 'float' &&
            (prev.baits[prev.equippedBaitId] || 0) <= 0
              ? 'bait_worm'
              : prev.equippedBaitId,
        }));
      },
      onChopWood: (amount) => {
        commitSave((prev) => ({
          ...prev,
          wood: (prev.wood || 0) + amount,
        }));
      },
      onOpenMarket: () => setModal('market'),
      onOpenTackle: () => setModal('tackle'),
      onOpenAtlas: () => setModal('atlas'),
      onOpenHouse: () => setModal('house'),
      onBeastAttack: () => {
        let lostCoins = 0;
        let lostFish = false;
        commitSave((prev) => {
          lostCoins = Math.min(30, Math.round(prev.coins * 0.15));
          lostFish = prev.keepnet.length > 0;
          return {
            ...prev,
            coins: Math.max(0, prev.coins - lostCoins),
            keepnet: lostFish ? prev.keepnet.slice(1) : prev.keepnet,
          };
        });
        const penalty =
          lostCoins > 0 && lostFish
            ? `Потеряно ${lostCoins} монет и 1 рыба из садка.`
            : lostCoins > 0
              ? `Потеряно ${lostCoins} монет.`
              : lostFish
                ? 'Потеряна 1 рыба из садка.'
                : 'Вы очнулись у пирса.';
        setBeastAlert(`Ночью напали волки! ${penalty} Спите в доме, чтобы защититься.`);
        if (beastTimerRef.current) window.clearTimeout(beastTimerRef.current);
        beastTimerRef.current = window.setTimeout(() => setBeastAlert(null), 7000);
      },
      onSeaDevilAttack: () => {
        let lostCoins = 0;
        let hadFish = false;
        commitSave((prev) => {
          lostCoins = Math.round(prev.coins * 0.2);
          hadFish = prev.keepnet.length > 0;
          return {
            ...prev,
            coins: Math.max(0, prev.coins - lostCoins),
            ownedRodIds: [],
            equippedRodId: '',
            ownedReelIds: [],
            equippedReelId: '',
            lines: {},
            equippedLineId: null,
            keepnet: [],
          };
        });
        const extras = [
          lostCoins > 0 ? `−${lostCoins} монет` : '',
          hadFish ? 'улов потерян' : '',
        ]
          .filter(Boolean)
          .join(', ');
        setBeastAlert(
          `Ночью на лодку выпрыгнул Морской чёрт! Вы очнулись на берегу без снастей${extras ? ` (${extras})` : ''}.`,
        );
        if (beastTimerRef.current) window.clearTimeout(beastTimerRef.current);
        beastTimerRef.current = window.setTimeout(() => setBeastAlert(null), 14000);
      },
      onTimeSave: (day, timeOfDay) => {
        commitSave((prev) => ({ ...prev, day, timeOfDay }));
      },
      onSleepComplete: () => {
        commitSave((prev) => ({ ...prev, day: prev.day + 1, timeOfDay: 0.27 }));
      },
      onTransitionFade: (alpha, caption) => {
        if (fadeDivRef.current) {
          fadeDivRef.current.style.opacity = String(alpha);
          fadeDivRef.current.style.display = alpha > 0.01 ? 'flex' : 'none';
        }
        if (fadeTextRef.current) {
          fadeTextRef.current.textContent = caption;
        }
      },
    });

    engineRef.current = engine;
    const initWater = WATER_BY_ID[saveRef.current.currentWaterId] || WATERS[0];
    const initCountry = COUNTRY_BY_ID[initWater.countryId] || COUNTRIES[0];
    engine.resize(window.innerWidth, window.innerHeight);
    engine.loadLocation(initWater, initCountry, saveRef.current);
    engine.setTitleMode(true);
    engine.start();

    const onResize = () => engine.resize(window.innerWidth, window.innerHeight);
    window.addEventListener('resize', onResize);

    return () => {
      window.removeEventListener('resize', onResize);
      if (catchTimerRef.current) window.clearTimeout(catchTimerRef.current);
      if (beastTimerRef.current) window.clearTimeout(beastTimerRef.current);
      engine.destroy();
      engineRef.current = null;
    };
  }, [commitSave]);

  useEffect(() => {
    engineRef.current?.setPaused(modal !== null);
    if (modal === null && gameState === 'PLAYING') {
      engineRef.current?.requestPointerLock();
    }
  }, [modal, gameState]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (gameState !== 'PLAYING') return;
      if (e.code === 'Escape') {
        setModal(null);
        return;
      }
      if (modal) return;
      if (e.code === 'KeyI' || e.code === 'Tab') {
        e.preventDefault();
        audio.playClick();
        setModal('keepnet');
      } else if (e.code === 'KeyV' || e.key.toLowerCase() === 'v' || e.key.toLowerCase() === 'м') {
        window.setTimeout(() => {
          const m = engineRef.current?.getCameraMode();
          if (m) setCameraMode(m);
        }, 0);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [gameState, modal]);

  const handleStartGame = () => {
    audio.unlock();
    audio.playClick();
    setGameState('PLAYING');
    engineRef.current?.setTitleMode(false);
    engineRef.current?.requestPointerLock();
    void lockLandscape();
  };

  const handleTravel = (water: WaterBody, unlockCost: number) => {
    if (save.coins < unlockCost) return;
    audio.playCoin();
    const country = COUNTRY_BY_ID[water.countryId];
    if (!country) return;

    let nextSave!: SaveData;
    commitSave((prev) => {
      nextSave = {
        ...prev,
        coins: prev.coins - unlockCost,
        currentWaterId: water.id,
        unlockedCountryIds: prev.unlockedCountryIds.includes(water.countryId)
          ? prev.unlockedCountryIds
          : [...prev.unlockedCountryIds, water.countryId],
        unlockedWaterIds: prev.unlockedWaterIds.includes(water.id)
          ? prev.unlockedWaterIds
          : [...prev.unlockedWaterIds, water.id],
        visitedWaterIds: prev.visitedWaterIds.includes(water.id)
          ? prev.visitedWaterIds
          : [...prev.visitedWaterIds, water.id],
      };
      return nextSave;
    });

    engineRef.current?.loadLocation(water, country, nextSave || saveRef.current);
    setModal(null);
    if (gameState === 'TITLE_MENU') {
      setGameState('PLAYING');
      engineRef.current?.setTitleMode(false);
    }
  };

  const handleReleaseFish = (uid: string) => {
    audio.playSplash(0.45);
    commitSave((prev) => ({
      ...prev,
      keepnet: prev.keepnet.filter((f) => f.uid !== uid),
    }));
  };

  const handleSellFish = (uid: string) => {
    audio.playCoin();
    commitSave((prev) => {
      const fish = prev.keepnet.find((f) => f.uid === uid);
      if (!fish) return prev;
      return {
        ...prev,
        coins: prev.coins + fish.value,
        keepnet: prev.keepnet.filter((f) => f.uid !== uid),
      };
    });
  };

  const handleSellAllFish = () => {
    if (save.keepnet.length === 0) return;
    audio.playCoin();
    commitSave((prev) => {
      const sum = prev.keepnet.reduce((a, f) => a + f.value, 0);
      return { ...prev, coins: prev.coins + sum, keepnet: [] };
    });
  };

  const pickCompatibleBaitForRod = (prev: SaveData, rodId: string): string => {
    const rod = ROD_BY_ID[rodId];
    if (!rod) return prev.equippedBaitId;
    const current = BAIT_BY_ID[prev.equippedBaitId];
    const currentOk =
      current &&
      (rod.kind === 'float'
        ? current.kind === 'bait' && (prev.baits[current.id] || 0) > 0
        : current.kind !== 'bait' && prev.ownedLureIds.includes(current.id));
    if (currentOk) return prev.equippedBaitId;

    const match = BAITS.find((b) =>
      rod.kind === 'float'
        ? b.kind === 'bait' && (prev.baits[b.id] || 0) > 0
        : b.kind !== 'bait' && prev.ownedLureIds.includes(b.id),
    );
    return match ? match.id : prev.equippedBaitId;
  };

  const handleEquipRod = (rodId: string) => {
    audio.playClick();
    commitSave((prev) => ({
      ...prev,
      equippedRodId: rodId,
      equippedBaitId: pickCompatibleBaitForRod(prev, rodId),
    }));
  };

  const handleBuyRod = (rodId: string) => {
    const rod = ROD_BY_ID[rodId];
    if (!rod || save.ownedRodIds.includes(rodId) || save.coins < rod.price) return;
    audio.playCoin();
    commitSave((prev) => ({
      ...prev,
      coins: prev.coins - rod.price,
      ownedRodIds: [...prev.ownedRodIds, rodId],
      equippedRodId: rodId,
      equippedBaitId: pickCompatibleBaitForRod(prev, rodId),
    }));
  };

  const handleBuyReel = (reelId: string) => {
    const reel = REEL_BY_ID[reelId];
    if (!reel || save.ownedReelIds.includes(reelId) || save.coins < reel.price) return;
    audio.playCoin();
    commitSave((prev) => ({
      ...prev,
      coins: prev.coins - reel.price,
      ownedReelIds: [...prev.ownedReelIds, reelId],
      equippedReelId: reelId,
    }));
  };

  const handleBuyLine = (lineId: string) => {
    const line = LINE_BY_ID[lineId];
    if (!line || save.coins < line.price) return;
    audio.playCoin();
    commitSave((prev) => ({
      ...prev,
      coins: prev.coins - line.price,
      lines: { ...prev.lines, [lineId]: (prev.lines[lineId] || 0) + 1 },
      equippedLineId: lineId,
    }));
  };

  const handleBuyBoat = (boatId: string) => {
    const boat = BOAT_BY_ID[boatId];
    if (!boat || save.ownedBoatIds.includes(boatId) || save.coins < boat.price) return;
    audio.playCoin();
    commitSave((prev) => ({
      ...prev,
      coins: prev.coins - boat.price,
      ownedBoatIds: [...prev.ownedBoatIds, boatId],
      equippedBoatId: boatId,
    }));
  };

  const handleBuyBaitOrLure = (baitId: string) => {
    const bait = BAIT_BY_ID[baitId];
    if (!bait || save.coins < bait.pricePerPack) return;
    if (bait.reusable && save.ownedLureIds.includes(baitId)) return;
    audio.playCoin();
    commitSave((prev) => {
      const rod = ROD_BY_ID[prev.equippedRodId];
      const matchesRod =
        rod && (rod.kind === 'float' ? bait.kind === 'bait' : bait.kind !== 'bait');
      if (bait.reusable) {
        return {
          ...prev,
          coins: prev.coins - bait.pricePerPack,
          ownedLureIds: [...prev.ownedLureIds, baitId],
          equippedBaitId: matchesRod ? baitId : prev.equippedBaitId,
        };
      }
      return {
        ...prev,
        coins: prev.coins - bait.pricePerPack,
        baits: { ...prev.baits, [baitId]: (prev.baits[baitId] || 0) + bait.packSize },
        equippedBaitId: matchesRod ? baitId : prev.equippedBaitId,
      };
    });
  };

  const handleGrantEmergencyLine = () => {
    audio.playClick();
    commitSave((prev) => {
      const totalLines = Object.values(prev.lines).reduce((s, n) => s + Math.max(0, n), 0);
      if (totalLines > 0 || prev.keepnet.length > 0 || prev.coins >= 14) return prev;
      return {
        ...prev,
        lines: { ...prev.lines, line_nylon_18: 1 },
        equippedLineId: 'line_nylon_18',
      };
    });
  };

  const handleGrantEmergencyRod = () => {
    audio.playClick();
    commitSave((prev) => {
      if (prev.ownedRodIds.length > 0 || prev.keepnet.length > 0 || prev.coins >= 45) return prev;
      return {
        ...prev,
        ownedRodIds: ['rod_bamboo'],
        equippedRodId: 'rod_bamboo',
        equippedBaitId: pickCompatibleBaitForRod(prev, 'rod_bamboo'),
      };
    });
  };

  const handleGrantEmergencyReel = () => {
    audio.playClick();
    commitSave((prev) => {
      if (prev.ownedReelIds.length > 0 || prev.keepnet.length > 0 || prev.coins >= 45) return prev;
      return {
        ...prev,
        ownedReelIds: ['reel_basic'],
        equippedReelId: 'reel_basic',
      };
    });
  };

  const handleGrantStarterKit = () => {
    audio.playCatch('uncommon');
    commitSave((prev) => {
      const nextRods = prev.ownedRodIds.includes('rod_bamboo')
        ? prev.ownedRodIds
        : [...prev.ownedRodIds, 'rod_bamboo'];
      const nextReels = prev.ownedReelIds.includes('reel_basic')
        ? prev.ownedReelIds
        : [...prev.ownedReelIds, 'reel_basic'];
      const nextLines = {
        ...prev.lines,
        line_nylon_18: Math.max(1, prev.lines.line_nylon_18 || 0),
      };
      const nextBaits = {
        ...prev.baits,
        bait_worm: Math.max(10, prev.baits.bait_worm || 0),
      };
      return {
        ...prev,
        ownedRodIds: nextRods,
        equippedRodId: prev.equippedRodId || 'rod_bamboo',
        ownedReelIds: nextReels,
        equippedReelId: prev.equippedReelId || 'reel_basic',
        lines: nextLines,
        equippedLineId: prev.equippedLineId || 'line_nylon_18',
        baits: nextBaits,
        equippedBaitId: 'bait_worm',
      };
    });
    setBeastAlert(null);
  };

  const handleBuildHouseStage = (nextStage: 1 | 2, costWood: number) => {
    if (save.wood < costWood || save.house.stage >= nextStage) return;
    audio.playCatch(nextStage === 2 ? 'rare' : 'uncommon');
    commitSave((prev) => ({
      ...prev,
      wood: prev.wood - costWood,
      house: { ...prev.house, stage: nextStage },
    }));
  };

  const handleCraftFurniture = (key: keyof Omit<HouseState, 'stage'>, costWood: number) => {
    if (save.wood < costWood || save.house.stage < 2 || save.house[key]) return;
    audio.playCoin();
    commitSave((prev) => ({
      ...prev,
      wood: prev.wood - costWood,
      house: { ...prev.house, [key]: true },
    }));
  };

  const handleSleepAtHouse = () => {
    setModal(null);
    engineRef.current?.startSleepInBed();
  };

  const toggleSound = () => {
    const next = !save.soundEnabled;
    audio.setEnabled(next);
    if (next) audio.playClick();
    commitSave((prev) => ({ ...prev, soundEnabled: next }));
  };

  const cycleWeather = () => {
    audio.playClick();
    const order: WeatherKind[] = ['clear', 'mist', 'rain', 'snow', 'petals'];
    const next = order[(order.indexOf(hud.weather) + 1) % order.length];
    engineRef.current?.setWeather(next);
  };

  const handleResetSave = () => {
    const fresh = createInitialSave();
    saveRef.current = fresh;
    persistSave(fresh);
    setSave(fresh);
    const w = WATER_BY_ID[fresh.currentWaterId] || WATERS[0];
    const c = COUNTRY_BY_ID[w.countryId] || COUNTRIES[0];
    engineRef.current?.loadLocation(w, c, fresh);
    setConfirmReset(false);
    setLastCatch(null);
    setModal(null);
  };

  const activeRod = save.equippedRodId ? ROD_BY_ID[save.equippedRodId] || null : null;
  const activeReel = save.equippedReelId ? REEL_BY_ID[save.equippedReelId] || null : null;
  const activeLine =
    save.equippedLineId && (save.lines[save.equippedLineId] || 0) > 0
      ? LINE_BY_ID[save.equippedLineId] || null
      : null;
  const activeBait = BAIT_BY_ID[save.equippedBaitId] || null;
  const baitCompatible =
    activeRod !== null &&
    activeBait !== null &&
    (activeRod.kind === 'float'
      ? activeBait.kind === 'bait' && (save.baits[activeBait.id] || 0) > 0
      : activeBait.kind !== 'bait' && save.ownedLureIds.includes(activeBait.id));
  const activeBaitQty = activeBait && !activeBait.reusable ? save.baits[activeBait.id] || 0 : 0;
  const showTouch =
    gameState === 'PLAYING' &&
    modal === null &&
    (save.showTouchControls === true || (save.showTouchControls === null && isTouchDevice));
  const totalLineSpools = Object.values(save.lines).reduce((s, n) => s + Math.max(0, n), 0);
  const isGearSoftlocked =
    save.keepnet.length === 0 &&
    save.coins < 100 &&
    (save.ownedRodIds.length === 0 || save.ownedReelIds.length === 0 || totalLineSpools === 0);
  const pierAngleDeg = Math.round((Math.atan2(hud.pierDirY, hud.pierDirX) * 180) / Math.PI);

  return (
    <div className="relative w-full h-[100dvh] overflow-hidden bg-[#0e151d]">
      <canvas
        ref={canvasRef}
        className="block w-full h-full cursor-crosshair touch-none"
      />

      {/* Zero-rerender cabin entry / sleep fade overlay */}
      <div
        ref={fadeDivRef}
        style={{ display: 'none', opacity: 0 }}
        className="fixed inset-0 z-40 items-center justify-center bg-[#090d16] pointer-events-none"
      >
        <div
          ref={fadeTextRef}
          className="font-pixel text-2xl sm:text-3xl text-[#f5e3be] tracking-wide px-6 text-center"
        />
      </div>

      {/* ================= TITLE SCREEN ================= */}
      {gameState === 'TITLE_MENU' && (
        <div className="fixed inset-0 z-30 flex flex-col items-center justify-between py-12 px-5 safe-top safe-bottom safe-x pointer-events-none">
          <div className="mt-6 text-center max-w-xl px-5 py-4 bg-[#1c1612]/80 border-2 border-[#75583d]">
            <h1 className="font-pixel text-4xl sm:text-6xl font-bold tracking-wide text-[#f7e7c0]">
              Тихие Воды 3D
            </h1>
            <p className="mt-2 text-xs sm:text-sm text-[#d9ccb8]">
              От 1-го лица · Shift-Lock активен
            </p>
            <p className="mt-1.5 text-[11px] text-[#b5a38e]">
              {COUNTRIES.length} стран · {WATERS.length} водоёмов · {FISH_SPECIES.length} видов рыб
            </p>
          </div>

          <div className="flex flex-col items-center gap-2.5 mb-4 pointer-events-auto">
            <button
              onClick={handleStartGame}
              className="pixel-btn px-10 py-3.5 text-lg font-pixel font-semibold tracking-wider bg-[#d99d43] hover:bg-[#e8ab4f] text-[#1c140a] border-[#fae099] cursor-pointer"
            >
              Играть
            </button>
          </div>
        </div>
      )}

      {/* ================= ACTIVE HUD ================= */}
      {gameState === 'PLAYING' && (
        <>
          {/* Compact Top Bar */}
          <div className="fixed inset-x-0 top-0 z-20 flex items-start justify-between gap-1.5 p-1.5 sm:p-2.5 safe-top safe-x pointer-events-none">
            <div className="relative flex flex-col items-start gap-1 pointer-events-auto min-w-0 max-w-[74vw]">
              <div className="pixel-panel px-2 py-1 sm:px-2.5 sm:py-1.5 flex items-center gap-x-2 text-[10px] sm:text-xs">
                <button
                  onClick={() => {
                    audio.playClick();
                    setShowLocationInfo((v) => !v);
                  }}
                  className="font-pixel text-[11px] sm:text-sm text-[#f7e7c0] hover:text-white leading-none truncate max-w-[115px] sm:max-w-[200px] cursor-pointer"
                  title="Подробнее о водоёме"
                >
                  {currentWater.name}
                </button>

                <span className="text-[#4a3a2d]">|</span>

                <span className="text-[#e3d7c5] font-mono-num whitespace-nowrap">
                  {formatGameClock(hud.timeOfDay)}
                </span>

                <button
                  onClick={cycleWeather}
                  className="text-[#cfc3b2] hover:text-white inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                  title={`Погода: ${WEATHER_LABELS[hud.weather]} (нажмите для смены)`}
                  aria-label="Сменить погоду"
                >
                  {hud.weather === 'rain' ? (
                    <CloudRain className="w-3.5 h-3.5 text-[#7ec8f2]" />
                  ) : hud.weather === 'snow' || hud.weather === 'petals' ? (
                    <Sparkles className="w-3.5 h-3.5 text-[#ffc9de]" />
                  ) : getTimeLabel(hud.timeOfDay) === 'Ночь' ? (
                    <Moon className="w-3.5 h-3.5 text-[#b5c9f5]" />
                  ) : (
                    <Sun className="w-3.5 h-3.5 text-[#f5d27a]" />
                  )}
                  <span className="hidden md:inline text-[11px]">{WEATHER_LABELS[hud.weather]}</span>
                </button>

                <span className="inline-flex items-center gap-0.5 font-mono-num text-[#f5d27a] font-bold whitespace-nowrap">
                  <Coins className="w-3 h-3" />
                  {save.coins}
                </span>

                <span className="inline-flex items-center gap-0.5 font-mono-num text-[#d6be96] whitespace-nowrap" title="Брёвна для дома и мебели">
                  <Trees className="w-3 h-3 text-[#8ad198]" />
                  {save.wood}
                </span>

                {hud.pierDistanceM > 18 && (
                  <span
                    className="inline-flex items-center gap-0.5 font-mono-num text-[#8be8ff] pl-1 border-l border-[#4a3a2d] whitespace-nowrap"
                    title="Направление к пирсу и дому"
                  >
                    <Compass className="w-3 h-3" />
                    <span
                      className="inline-block leading-none font-bold"
                      style={{ transform: `rotate(${pierAngleDeg}deg)` }}
                    >
                      →
                    </span>
                    <span>{hud.pierDistanceM}м</span>
                  </span>
                )}
              </div>

              {showLocationInfo && (
                <div className="pixel-panel px-2.5 py-1.5 text-[10px] sm:text-[11px] text-[#d9ccb8] space-y-0.5 max-w-[260px]">
                  <div className="font-semibold text-[#f7e7c0]">
                    {currentCountry.name} · {currentWater.name}
                  </div>
                  <div className="text-[#b5a38e]">
                    {currentWater.city} ({currentWater.regionNote})
                  </div>
                  <div className="font-mono-num text-[#cfc3b2]">
                    День {hud.day} ({getTimeLabel(hud.timeOfDay)}) · {currentWater.depthMeters} м · цена ×{currentWater.priceMult.toFixed(2)}
                  </div>
                </div>
              )}
            </div>

            {/* Compact Top Controls */}
            <div className="flex items-center gap-1 pointer-events-auto shrink-0">
              <button
                onClick={() => {
                  audio.playClick();
                  const next = engineRef.current?.toggleCameraMode();
                  if (next) setCameraMode(next);
                }}
                className="pixel-btn px-1.5 py-1.5 sm:px-2 sm:py-2 bg-[#261f1a] hover:bg-[#382d25] text-[#f2ead8] inline-flex items-center gap-1 cursor-pointer text-[10px] sm:text-xs font-mono-num"
                aria-label="Сменить вид камеры"
                title="Вид камеры: 1-е / 3-е лицо (V)"
              >
                <Eye className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#f5d27a]" />
                <span>{cameraMode === 'first_person' ? '1л' : '3л'}</span>
              </button>
              <button
                onClick={() => {
                  audio.playClick();
                  setModal('keepnet');
                }}
                className="pixel-btn px-2 py-1.5 sm:px-2.5 sm:py-2 text-[11px] sm:text-xs font-medium bg-[#261f1a] hover:bg-[#382d25] text-[#f2ead8] inline-flex items-center gap-1 cursor-pointer"
                title="Садок и снасти (I)"
              >
                <Fish className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                <span className="hidden md:inline">Садок</span>
                {save.keepnet.length > 0 && (
                  <span className="font-mono-num text-[10px] sm:text-[11px] text-[#f5d27a]">{save.keepnet.length}</span>
                )}
              </button>
              <button
                onClick={toggleSound}
                className="pixel-btn p-1.5 sm:p-2 bg-[#261f1a] hover:bg-[#382d25] text-[#e3d7c5] cursor-pointer"
                aria-label={save.soundEnabled ? 'Выключить звук' : 'Включить звук'}
              >
                {save.soundEnabled ? <Volume2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" /> : <VolumeX className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#9c8b78]" />}
              </button>
              <button
                onClick={toggleFullscreen}
                className="pixel-btn p-1.5 sm:p-2 bg-[#261f1a] hover:bg-[#382d25] text-[#e3d7c5] cursor-pointer"
                aria-label={isFullscreen ? 'Выйти из полноэкранного режима' : 'Полный экран'}
                title={isFullscreen ? 'Выйти из полноэкранного режима' : 'Полный экран'}
              >
                {isFullscreen ? <Minimize className="w-3.5 h-3.5 sm:w-4 sm:h-4" /> : <Maximize className="w-3.5 h-3.5 sm:w-4 sm:h-4" />}
              </button>
              <button
                onClick={() => {
                  audio.playClick();
                  setModal('settings');
                }}
                className="pixel-btn p-1.5 sm:p-2 bg-[#261f1a] hover:bg-[#382d25] text-[#e3d7c5] cursor-pointer"
                aria-label="Настройки"
              >
                <Settings className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              </button>
            </div>
          </div>

          {/* First-person subtle center aim crosshair */}
          {!modal && cameraMode === 'first_person' && (
            <div className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-10 pointer-events-none">
              <div className="w-1.5 h-1.5 rounded-full bg-white/60 ring-1 ring-black/45" />
            </div>
          )}

          {/* Always-visible compact action/warning notice toast (mobile + desktop) */}
          {!modal && hud.hintText && (
            <div
              className={`fixed left-1/2 -translate-x-1/2 z-20 pointer-events-none max-w-[88vw] ${
                hud.isNightDanger || hud.playerHp < 100
                  ? 'top-[6.25rem] sm:top-[7.25rem]'
                  : 'top-12 sm:top-14'
              }`}
            >
              <div className="px-3 py-1 bg-[#1c1612]/92 border-2 border-[#d99d43]/80 text-[11px] sm:text-xs text-[#fff1d4] font-medium text-center shadow-sm">
                {hud.hintText}
              </div>
            </div>
          )}

          {/* Night Beast Danger & HP Badge */}
          {!modal && (hud.isNightDanger || hud.playerHp < 100) && (
            <div className="fixed left-1/2 -translate-x-1/2 top-16 sm:top-20 z-20 pointer-events-none">
              <div
                className={`px-3 py-1.5 border-2 flex items-center gap-2.5 text-xs font-medium ${
                  hud.beastActive
                    ? 'bg-[#3d1714]/95 border-[#ff7066] text-[#ffd9d6]'
                    : hud.isNightDanger
                      ? 'bg-[#2a1d19]/90 border-[#d68c5e] text-[#ffdcb8]'
                      : 'bg-[#1c1713]/90 border-[#594636] text-[#f2ead8]'
                }`}
              >
                <span className="inline-flex items-center gap-1 font-mono-num font-bold">
                  <Heart className="w-3.5 h-3.5 text-[#ff6b5e]" />
                  {hud.playerHp}%
                </span>
                {hud.isNightDanger && (
                  <span>
                    {hud.inBoat
                      ? hud.beastActive
                        ? 'Морской чёрт рядом! Срочно на берег!'
                        : 'Ночь на воде — опасность! Плывите к берегу!'
                      : hud.beastActive
                        ? 'Волки рядом! Бегите в дом!'
                        : hud.houseStage === 2 && hud.houseHasBed
                          ? 'Ночь — ложитесь спать в доме!'
                          : 'Ночь — выходят волки! Постройте дом'}
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Wolf / Sea Devil aftermath banner + friendly free starter float kit button */}
          {beastAlert && !modal && (
            <div className="fixed left-1/2 -translate-x-1/2 top-28 z-30 max-w-[92vw] w-[440px] pointer-events-auto">
              <div className="p-3 bg-[#3d1714]/95 border-2 border-[#ff7066] text-xs text-[#ffe2df] space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <span className="leading-relaxed">{beastAlert}</span>
                  <button
                    onClick={() => setBeastAlert(null)}
                    className="p-0.5 hover:text-white cursor-pointer shrink-0"
                    aria-label="Закрыть предупреждение"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                {isGearSoftlocked && (
                  <button
                    onClick={handleGrantStarterKit}
                    className="pixel-btn w-full py-1.5 text-xs font-semibold bg-[#3d7349] hover:bg-[#488756] text-white border-[#9be8b0] cursor-pointer"
                  >
                    Получить бесплатную поплавочку и наживку
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Fishing Power / Spinning Retrieve / Fight 3-Part Load Meter */}
          {(hud.fishingPhase === 'charging' ||
            hud.fishingPhase === 'retrieving' ||
            hud.fishingPhase === 'fighting') && (
            <div className="fixed left-1/2 -translate-x-1/2 bottom-[3.6rem] sm:bottom-24 z-20 w-[min(86vw,340px)] pointer-events-none">
              <div className="pixel-panel px-3 py-2 sm:px-4 sm:py-3 space-y-2 sm:space-y-2.5">
                {hud.fishingPhase === 'charging' && (
                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="text-[#f5d27a] font-medium">Сила заброса</span>
                      <span className="font-mono-num text-white">{Math.round(hud.castPower * 100)}%</span>
                    </div>
                    <div className="h-3 bg-[#14100d] border-2 border-[#594636]">
                      <div
                        className="h-full bg-[#e3a849]"
                        style={{ width: `${Math.round(hud.castPower * 100)}%` }}
                      />
                    </div>
                  </div>
                )}

                {hud.fishingPhase === 'retrieving' && (
                  <>
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span
                        className={`font-semibold ${
                          hud.retrieveStyle === 'twitch'
                            ? 'text-[#7ef0a6]'
                            : hud.retrieveStyle === 'surface'
                              ? 'text-[#9bd8ff]'
                              : hud.retrieveStyle === 'bottom'
                                ? 'text-[#f2c47c]'
                                : hud.retrieveStyle === 'steady'
                                  ? 'text-[#7ec8f2]'
                                  : hud.retrieveStyle === 'pause'
                                    ? 'text-[#d9ccb8]'
                                    : 'text-[#cfc3b2]'
                        }`}
                      >
                        {hud.retrieveStyle === 'twitch'
                          ? 'Твичинг'
                          : hud.retrieveStyle === 'surface'
                            ? 'Поверхностная'
                            : hud.retrieveStyle === 'bottom'
                              ? 'У дна'
                              : hud.retrieveStyle === 'steady'
                                ? 'Равномерная'
                                : hud.retrieveStyle === 'pause'
                                  ? 'Стоит на месте — не клюёт! Держите ЛКМ'
                                  : hud.activeLureKind === 'wobbler'
                                    ? 'Держите ЛКМ — проводка воблера'
                                    : 'Держите ЛКМ — проводка'}
                      </span>
                      <span className="font-mono-num text-[11px] text-[#f5d27a] shrink-0">
                        {hud.retrieveSpeed}/30
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[10px] text-[#b5a38e] font-mono-num">
                      <span>Глубина: {hud.lureDepthM.toFixed(1)} м ({DEPTH_ZONE_LABELS[hud.depthZone]})</span>
                      {hud.activeLureSpeedRange && (
                        <span>
                          Раб.: {hud.activeLureSpeedRange[0]}–{hud.activeLureSpeedRange[1]}
                        </span>
                      )}
                    </div>
                    <div className="h-2.5 bg-[#14100d] border-2 border-[#4d3d2f]">
                      <div
                        className="h-full bg-[#69b8f5]"
                        style={{ width: `${Math.round((1 - hud.retrieveProgress) * 100)}%` }}
                      />
                    </div>
                  </>
                )}

                {hud.fishingPhase === 'fighting' && (
                  <>
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className={`font-semibold ${hud.overloaded ? 'text-[#ff7c6e]' : 'text-white'}`}>
                        {hud.overloaded
                          ? `Перегруз! ${hud.hookedWeightKg ? `${hud.hookedWeightKg} кг` : ''}`
                          : hud.fishPulling
                            ? 'Рывок! Отпустите ЛКМ'
                            : 'Держите ЛКМ — тянем'}
                      </span>
                      <span className="font-mono-num text-[#cfc3b2]">
                        {Math.round(hud.fishProgress * 100)}%
                      </span>
                    </div>
                    <div className="h-2.5 bg-[#14100d] border-2 border-[#4d3d2f]">
                      <div
                        className="h-full bg-[#68ba78]"
                        style={{ width: `${Math.round(hud.fishProgress * 100)}%` }}
                      />
                    </div>
                    <div>
                      <div className="flex justify-between text-[10px] text-[#b5a38e] mb-0.5">
                        <span>
                          Натяжение (
                          {hud.weakestPart === 'line'
                            ? 'слабее леска'
                            : hud.weakestPart === 'rod'
                              ? 'слабее удилище'
                              : 'слабее катушка'}
                          )
                        </span>
                        <span className="font-mono-num">{Math.round(hud.tension * 100)}%</span>
                      </div>
                      <div className="h-2.5 bg-[#14100d] border-2 border-[#4d3d2f]">
                        <div
                          className={`h-full ${
                            hud.tension > 0.78
                              ? 'bg-[#e05846]'
                              : hud.tension > 0.5
                                ? 'bg-[#e3a849]'
                                : 'bg-[#69b8f5]'
                          }`}
                          style={{ width: `${Math.round(hud.tension * 100)}%` }}
                        />
                      </div>
                    </div>
                    {/* 3-part gear load breakdown (shows real overload % above 100%!) */}
                    <div className="grid grid-cols-3 gap-2 pt-1 border-t border-[#3b2f25]">
                      {(
                        [
                          { id: 'rod', label: 'Удилище', val: hud.rodLoad },
                          { id: 'reel', label: 'Катушка', val: hud.reelLoad },
                          { id: 'line', label: 'Леска', val: hud.lineLoad },
                        ] as const
                      ).map((part) => {
                        const rawPct = Math.round(part.val * 100);
                        const barPct = Math.min(100, rawPct);
                        const isWeak = hud.weakestPart === part.id;
                        return (
                          <div key={part.id}>
                            <div
                              className={`flex justify-between text-[10px] mb-0.5 ${
                                rawPct > 115
                                  ? 'text-[#ff7c6e] font-bold'
                                  : isWeak
                                    ? 'text-[#f5d27a] font-semibold'
                                    : 'text-[#a89681]'
                              }`}
                            >
                              <span>{part.label}</span>
                              <span className="font-mono-num">{rawPct}%</span>
                            </div>
                            <div className="h-1.5 bg-[#14100d] border border-[#4d3d2f]">
                              <div
                                className={`h-full ${
                                  part.val >= 0.95
                                    ? 'bg-[#e05846]'
                                    : part.val >= 0.65
                                      ? 'bg-[#e3a849]'
                                      : 'bg-[#68ba78]'
                                }`}
                                style={{ width: `${barPct}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          {/* Catch Card — NO INSTANT SELL! Always goes to Keepnet */}
          {lastCatch && !modal && (
            <div className="fixed right-2 sm:right-3 top-12 sm:top-16 z-20 w-[238px] sm:w-72 max-w-[calc(100vw-16px)] pixel-panel p-2.5 sm:p-3.5 safe-x">
              <div className="flex items-start gap-2.5 sm:gap-3">
                <div className="bg-[#14100d] border-2 border-[#4a3a2d] p-1.5 sm:p-2 shrink-0 flex items-center justify-center">
                  <PixelFishIcon species={lastCatch.species} size={42} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-[10px] sm:text-[11px] font-medium truncate" style={{ color: RARITY_META[lastCatch.species.rarity].color }}>
                    {RARITY_META[lastCatch.species.rarity].label}
                    {lastCatch.caught.isRecord ? ' · Рекорд' : ''}
                  </div>
                  <div className="font-pixel text-sm sm:text-base text-white leading-tight mt-0.5 truncate">
                    {lastCatch.species.name}
                  </div>
                  <div className="text-[11px] sm:text-xs font-mono-num text-[#d9ccb8] mt-0.5 sm:mt-1">
                    {lastCatch.caught.weightKg} кг · {lastCatch.caught.lengthCm} см
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1.5 sm:gap-2 mt-2 sm:mt-3">
                <button
                  onClick={() => {
                    setLastCatch(null);
                    setModal('keepnet');
                  }}
                  className="pixel-btn flex-1 py-1 sm:py-1.5 text-[11px] sm:text-xs font-semibold bg-[#382d23] hover:bg-[#4a3b2e] text-[#f5d27a] cursor-pointer whitespace-nowrap"
                >
                  В садок
                </button>
                <button
                  onClick={() => setLastCatch(null)}
                  className="pixel-btn flex-1 py-1 sm:py-1.5 text-[11px] sm:text-xs font-medium bg-[#261f1a] hover:bg-[#332a23] text-[#cfc3b2] cursor-pointer whitespace-nowrap"
                >
                  Закрыть
                </button>
              </div>
            </div>
          )}

          {/* Mobile touch controls (free-floating analog joystick) */}
          {showTouch && (
            <TouchControls
              fishingPhase={hud.fishingPhase}
              onVector={handleJoystickVector}
              onAction={handleTouchAction}
            />
          )}

          {/* Compact bottom bar */}
          <div className="fixed inset-x-0 bottom-0 z-20 flex flex-col items-center gap-1 p-1.5 sm:p-2 safe-bottom safe-x pointer-events-none">
            {/* Contextual boat / house / tree button (compact single pill) */}
            {!modal && (hud.inBoat || hud.nearSpot === 'boat') && hud.fishingPhase === 'idle' && (
              <div className="pixel-panel px-2 py-1 flex items-center gap-1.5 pointer-events-auto text-[10px] sm:text-[11px] max-w-[94vw]">
                {hud.inBoat && (
                  <span className="text-[#8be8ff] font-mono-num whitespace-nowrap truncate">
                    {hud.currentDepthM.toFixed(1)} м · {hud.shoreDistanceM} м
                    <span className="hidden md:inline"> ({hud.waterZoneLabel})</span>
                  </span>
                )}
                <button
                  onClick={() => engineRef.current?.toggleBoat()}
                  disabled={hud.inBoat && !hud.canDisembark}
                  className="px-2 py-0.5 bg-[#254d5e] hover:bg-[#316378] disabled:opacity-45 disabled:cursor-not-allowed text-[#e8fbff] border border-[#75d5f0] cursor-pointer font-medium whitespace-nowrap shrink-0"
                >
                  {hud.inBoat ? 'На берег' : 'В лодку'}
                </button>
              </div>
            )}

            {!modal && hud.fishingPhase === 'idle' && hud.nearSpot === 'house' && !hud.inBoat && (
              <div className="pixel-panel px-2 py-1 pointer-events-auto text-[10px] sm:text-[11px]">
                <button
                  onClick={() => setModal('house')}
                  className="px-2 py-0.5 bg-[#4d3720] hover:bg-[#614528] text-[#fae6b9] border border-[#e3b354] cursor-pointer font-medium inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <Home className="w-3 h-3" />
                  {hud.houseStage === 0 ? 'Строить дом' : hud.houseStage === 1 ? 'Достроить дом' : 'Войти в дом'}
                </button>
              </div>
            )}

            {!modal && hud.fishingPhase === 'idle' && hud.nearSpot === 'market' && !hud.inBoat && (
              <div className="pixel-panel px-2 py-1 pointer-events-auto text-[10px] sm:text-[11px]">
                <button
                  onClick={() => setModal('market')}
                  className="px-2.5 py-0.5 bg-[#633229] hover:bg-[#7a3f34] text-[#ffe9d6] border border-[#e08b63] cursor-pointer font-medium whitespace-nowrap"
                >
                  Открыть рынок
                </button>
              </div>
            )}

            {!modal && hud.fishingPhase === 'idle' && hud.nearSpot === 'tackle' && !hud.inBoat && (
              <div className="pixel-panel px-2 py-1 pointer-events-auto text-[10px] sm:text-[11px]">
                <button
                  onClick={() => setModal('tackle')}
                  className="px-2.5 py-0.5 bg-[#294d3b] hover:bg-[#35634c] text-[#e3ffef] border border-[#78bd86] cursor-pointer font-medium whitespace-nowrap"
                >
                  Магазин снастей
                </button>
              </div>
            )}

            {!modal && hud.fishingPhase === 'idle' && hud.nearSpot === 'atlas' && !hud.inBoat && (
              <div className="pixel-panel px-2 py-1 pointer-events-auto text-[10px] sm:text-[11px]">
                <button
                  onClick={() => setModal('atlas')}
                  className="px-2.5 py-0.5 bg-[#25445e] hover:bg-[#305778] text-[#e6f5ff] border border-[#75b6f0] cursor-pointer font-medium whitespace-nowrap"
                >
                  Карта мира
                </button>
              </div>
            )}

            {!modal && hud.fishingPhase === 'idle' && hud.nearSpot === 'worms' && !hud.inBoat && (
              <div className="pixel-panel px-2 py-1 pointer-events-auto text-[10px] sm:text-[11px]">
                <button
                  onClick={() => engineRef.current?.triggerWormDig()}
                  disabled={hud.wormsCooldownSec > 0}
                  className="px-2.5 py-0.5 bg-[#4a3625] hover:bg-[#5e4530] disabled:opacity-45 text-[#fae6b9] border border-[#c99b63] cursor-pointer font-medium whitespace-nowrap"
                >
                  {hud.wormsCooldownSec > 0 ? `Черви (${hud.wormsCooldownSec}с)` : 'Копать червей'}
                </button>
              </div>
            )}

            {!modal && hud.fishingPhase === 'idle' && hud.nearSpot === 'tree' && !hud.inBoat && (
              <div className="pixel-panel px-2 py-1 pointer-events-auto text-[10px] sm:text-[11px]">
                <button
                  onClick={() => engineRef.current?.triggerChop()}
                  className="px-2 py-0.5 bg-[#4a3723] hover:bg-[#5e462c] text-[#f7dfb2] border border-[#d6a46f] cursor-pointer font-medium inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <Axe className="w-3 h-3" />
                  Срубить
                </button>
              </div>
            )}

            {/* Single-row compact controls bar */}
            <div className="w-full flex items-center justify-between gap-1.5">
              <div className="flex items-center gap-1 pointer-events-auto min-w-0">
                {/* Tool mode switcher: Rod / Axe */}
                <div className="pixel-panel p-0.5 flex items-center gap-0.5 shrink-0">
                  <button
                    onClick={() => engineRef.current?.setToolMode('rod')}
                    className={`px-1.5 py-1 text-[10px] sm:text-[11px] font-medium cursor-pointer inline-flex items-center gap-1 ${
                      hud.toolMode === 'rod'
                        ? 'bg-[#365c3e] text-[#e6ffeb] border border-[#78bd86]'
                        : 'text-[#cfc3b2] hover:bg-[#332920] border border-transparent'
                    }`}
                    title="Взять удочку (1)"
                  >
                    <Fish className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                    <span className="hidden md:inline">Удочка</span>
                  </button>
                  <button
                    onClick={() => engineRef.current?.setToolMode('axe')}
                    className={`px-1.5 py-1 text-[10px] sm:text-[11px] font-medium cursor-pointer inline-flex items-center gap-1 ${
                      hud.toolMode === 'axe'
                        ? 'bg-[#6b4827] text-[#ffefd4] border border-[#e3b354]'
                        : 'text-[#cfc3b2] hover:bg-[#332920] border border-transparent'
                    }`}
                    title="Взять топор (2)"
                  >
                    <Axe className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                    <span className="hidden md:inline">Топор</span>
                  </button>
                </div>

                {/* Compact gear summary button */}
                <button
                  onClick={() => {
                    audio.playClick();
                    setModal('keepnet');
                  }}
                  className="pixel-panel px-2 py-1 flex items-center gap-x-1.5 text-[10px] sm:text-[11px] cursor-pointer hover:brightness-110 min-w-0"
                  title="Открыть садок и сменить снасти (I)"
                >
                  {activeRod ? (
                    <span className="inline-flex items-center gap-1 truncate max-w-[95px] sm:max-w-[150px]">
                      <span className="w-2 h-2 shrink-0 border border-black/50" style={{ backgroundColor: activeRod.color }} />
                      <span className="text-[#f2ead8] font-medium truncate">{activeRod.name}</span>
                    </span>
                  ) : (
                    <span className="text-[#ff7c6e] font-semibold whitespace-nowrap">Нет удочки</span>
                  )}
                  <span className="text-[#594636] hidden lg:inline">·</span>
                  <span className={`hidden lg:inline whitespace-nowrap ${activeReel ? 'text-[#c7b8a3]' : 'text-[#ff7c6e] font-semibold'}`}>
                    {activeReel ? activeReel.name : 'Нет катушки'}
                  </span>
                  <span className="text-[#594636]">·</span>
                  <span className={`font-mono-num whitespace-nowrap ${activeLine ? 'text-[#d9e8f5]' : 'text-[#ff7c6e] font-semibold'}`}>
                    {activeLine ? `${activeLine.diameterMm}мм` : 'Нет'}
                  </span>
                  <span className="text-[#594636]">·</span>
                  {activeRod && baitCompatible && activeBait ? (
                    <span className="inline-flex items-center gap-1 whitespace-nowrap">
                      <span className="w-2 h-2 shrink-0 border border-black/50" style={{ backgroundColor: activeBait.color }} />
                      <span className="hidden md:inline text-[#d9ccb8]">{activeBait.name}</span>
                      <span className={`font-mono-num font-bold ${!activeBait.reusable && activeBaitQty <= 3 ? 'text-[#f28c79]' : 'text-[#f5d27a]'}`}>
                        {activeBait.reusable ? '∞' : activeBaitQty}
                      </span>
                    </span>
                  ) : (
                    <span className="text-[#f0a875] font-medium whitespace-nowrap">!</span>
                  )}
                </button>
              </div>

              {/* Compact inline depth / retrieve speed slider */}
              {hud.isSpinning && hud.toolMode === 'rod' && !modal && (
                <div className="pixel-panel px-1.5 py-0.5 sm:px-2 sm:py-1 flex items-center gap-1.5 pointer-events-auto text-[10px] sm:text-[11px] shrink-0">
                  <button
                    onClick={() => engineRef.current?.setRetrieveSpeed(hud.retrieveSpeed - 1)}
                    className="w-5 h-5 flex items-center justify-center bg-[#261f1a] hover:bg-[#382d25] text-[#f2ead8] border border-[#4d3d2f] cursor-pointer font-mono-num"
                    aria-label="Уменьшить скорость"
                  >
                    −
                  </button>
                  <input
                    type="range"
                    min={1}
                    max={30}
                    step={1}
                    value={hud.retrieveSpeed}
                    onChange={(e) => engineRef.current?.setRetrieveSpeed(Number(e.target.value))}
                    className="w-16 sm:w-24 md:w-32 accent-[#d99d43] cursor-pointer"
                    aria-label="Скорость проводки от 1 до 30"
                  />
                  <button
                    onClick={() => engineRef.current?.setRetrieveSpeed(hud.retrieveSpeed + 1)}
                    className="w-5 h-5 flex items-center justify-center bg-[#261f1a] hover:bg-[#382d25] text-[#f2ead8] border border-[#4d3d2f] cursor-pointer font-mono-num"
                    aria-label="Увеличить скорость"
                  >
                    +
                  </button>
                  <span
                    className={`font-mono-num font-bold whitespace-nowrap ${
                      hud.activeLureSpeedRange &&
                      hud.retrieveSpeed >= hud.activeLureSpeedRange[0] &&
                      hud.retrieveSpeed <= hud.activeLureSpeedRange[1]
                        ? 'text-[#7ef0a6]'
                        : 'text-[#f5d27a]'
                    }`}
                  >
                    {hud.retrieveSpeed}/30
                  </span>
                  {hud.targetFishPreview.length > 0 && (
                    <span className="hidden xl:inline text-[10px] text-[#9be8b0] pl-1.5 border-l border-[#4d3d2f] truncate max-w-[200px]">
                      {hud.targetFishPreview.join(', ')}
                    </span>
                  )}
                </div>
              )}

              {!hud.isSpinning && activeRod && hud.toolMode === 'rod' && !modal && (
                <div className="pixel-panel px-1.5 py-0.5 sm:px-2 sm:py-1 flex items-center gap-1.5 pointer-events-auto text-[10px] sm:text-[11px] shrink-0">
                  <button
                    onClick={() => engineRef.current?.setFloatDepth(hud.floatDepthM - 0.2)}
                    className="w-5 h-5 flex items-center justify-center bg-[#261f1a] hover:bg-[#382d25] text-[#f2ead8] border border-[#4d3d2f] cursor-pointer font-mono-num"
                    aria-label="Уменьшить глубину"
                  >
                    −
                  </button>
                  <input
                    type="range"
                    min={0.3}
                    max={hud.floatMaxDepthM}
                    step={0.1}
                    value={hud.floatDepthM}
                    onChange={(e) => engineRef.current?.setFloatDepth(Number(e.target.value))}
                    className="w-16 sm:w-24 md:w-28 accent-[#69b8f5] cursor-pointer"
                    aria-label="Глубина поплавка"
                  />
                  <button
                    onClick={() => engineRef.current?.setFloatDepth(hud.floatDepthM + 0.2)}
                    className="w-5 h-5 flex items-center justify-center bg-[#261f1a] hover:bg-[#382d25] text-[#f2ead8] border border-[#4d3d2f] cursor-pointer font-mono-num"
                    aria-label="Увеличить глубину"
                  >
                    +
                  </button>
                  <span className="font-mono-num font-bold text-[#8be8ff] whitespace-nowrap">
                    {hud.floatDepthM.toFixed(1)}м
                  </span>
                  <span className="hidden lg:inline text-[10px] text-[#cfc3b2] whitespace-nowrap">
                    {DEPTH_ZONE_LABELS[hud.floatDepthZone]}
                  </span>
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {/* Portrait mode rotate prompt for mobile browsers */}
      {isPortraitMobile && (
        <div className="fixed inset-0 z-[100] flex flex-col items-center justify-center gap-3 bg-[#0e151d]/95 p-6 text-center text-[#f2ead8]">
          <RotateCcw className="w-10 h-10 text-[#f5d27a]" />
          <div className="font-pixel text-xl text-[#f7e7c0]">Поверните экран</div>
          <p className="text-xs text-[#b5a38e] max-w-xs">
            Игра «Тихие Воды» работает только в горизонтальном режиме.
          </p>
        </div>
      )}

      {/* ================= MODALS ================= */}
      {modal === 'atlas' && (
        <WorldAtlasModal
          save={save}
          onClose={() => setModal(null)}
          onTravel={handleTravel}
        />
      )}

      {(modal === 'keepnet' || modal === 'market' || modal === 'tackle' || modal === 'codex') && (
        <InventoryDrawer
          tab={modal}
          save={save}
          onSwitchTab={(t) => setModal(t)}
          onClose={() => setModal(null)}
          onReleaseFish={handleReleaseFish}
          onSellFish={handleSellFish}
          onSellAllFish={handleSellAllFish}
          onEquipRod={handleEquipRod}
          onEquipReel={(reelId) => {
            audio.playClick();
            commitSave((prev) => ({ ...prev, equippedReelId: reelId }));
          }}
          onEquipLine={(lineId) => {
            audio.playClick();
            commitSave((prev) => ({ ...prev, equippedLineId: lineId }));
          }}
          onEquipBait={(baitId) => {
            audio.playClick();
            commitSave((prev) => ({ ...prev, equippedBaitId: baitId }));
          }}
          onEquipBoat={(boatId) => {
            audio.playClick();
            commitSave((prev) => ({ ...prev, equippedBoatId: boatId }));
          }}
          onBuyRod={handleBuyRod}
          onBuyReel={handleBuyReel}
          onBuyLine={handleBuyLine}
          onBuyBaitOrLure={handleBuyBaitOrLure}
          onBuyBoat={handleBuyBoat}
          onGrantEmergencyLine={handleGrantEmergencyLine}
          onGrantEmergencyRod={handleGrantEmergencyRod}
          onGrantEmergencyReel={handleGrantEmergencyReel}
          onGrantStarterKit={handleGrantStarterKit}
        />
      )}

      {modal === 'house' && (
        <HouseModal
          save={save}
          isNightDanger={hud.isNightDanger}
          onClose={() => setModal(null)}
          onBuildStage={handleBuildHouseStage}
          onCraftFurniture={handleCraftFurniture}
          onSleep={handleSleepAtHouse}
          onEnterHouse={() => {
            setModal(null);
            engineRef.current?.enterHouse();
          }}
        />
      )}

      {modal === 'settings' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-2 sm:p-4 overflow-y-auto">
          <div className="pixel-panel w-full max-w-md max-h-[92vh] overflow-y-auto p-4 sm:p-5 space-y-4 text-[#f2ead8]">
            <div className="flex items-center justify-between border-b-2 border-[#473729] pb-2.5">
              <h2 className="font-pixel text-lg sm:text-xl text-[#f5d27a]">Настройки</h2>
              <button
                onClick={() => {
                  setConfirmReset(false);
                  setSaveFileStatus(null);
                  setModal(null);
                }}
                className="pixel-btn p-1.5 bg-[#382d25] hover:bg-[#4a3b30] cursor-pointer"
                aria-label="Закрыть настройки"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <div className="text-xs text-[#b5a38e] mb-2">Время суток</div>
              <div className="grid grid-cols-4 gap-1.5">
                {[
                  ['Утро', 0.27],
                  ['День', 0.5],
                  ['Закат', 0.75],
                  ['Ночь', 0.94],
                ].map(([label, tod]) => (
                  <button
                    key={label as string}
                    onClick={() => {
                      audio.playClick();
                      engineRef.current?.setTimeOfDay(tod as number);
                    }}
                    className="pixel-btn py-1.5 text-xs bg-[#2e241d] hover:bg-[#42352a] cursor-pointer"
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="text-xs text-[#b5a38e] mb-2">Погода на водоёме</div>
              <div className="flex flex-wrap gap-1.5">
                {(['clear', 'mist', 'rain', 'snow', 'petals'] as WeatherKind[]).map((w) => (
                  <button
                    key={w}
                    onClick={() => {
                      audio.playClick();
                      engineRef.current?.setWeather(w);
                    }}
                    className={`px-2.5 py-1.5 text-xs border-2 cursor-pointer ${
                      hud.weather === w
                        ? 'bg-[#d99d43] text-[#1c140a] border-[#f7cf7c]'
                        : 'bg-[#2e241d] text-[#d6c9b8] border-[#524030]'
                    }`}
                  >
                    {WEATHER_LABELS[w]}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="text-xs text-[#b5a38e] mb-2">Экранные кнопки (телефон / APK)</div>
              <div className="grid grid-cols-3 gap-1.5">
                {[
                  { label: 'Авто', val: null },
                  { label: 'Вкл', val: true },
                  { label: 'Выкл', val: false },
                ].map((opt) => (
                  <button
                    key={opt.label}
                    onClick={() => {
                      audio.playClick();
                      commitSave((prev) => ({ ...prev, showTouchControls: opt.val }));
                    }}
                    className={`py-1.5 text-xs border-2 cursor-pointer ${
                      save.showTouchControls === opt.val
                        ? 'bg-[#3d7349] text-white border-[#8ad198]'
                        : 'bg-[#2e241d] text-[#d6c9b8] border-[#524030]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="pt-2.5 border-t-2 border-[#473729] space-y-2">
              <div className="text-xs text-[#b5a38e]">Файл сохранения (защита от вылетов)</div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  onClick={handleExportSaveFile}
                  className="pixel-btn py-1.5 text-xs font-medium bg-[#254d5e] hover:bg-[#316378] text-[#e8fbff] border-[#75d5f0] cursor-pointer"
                >
                  Сохранить файл
                </button>
                <button
                  onClick={() => importInputRef.current?.click()}
                  className="pixel-btn py-1.5 text-xs font-medium bg-[#2e4736] hover:bg-[#3a5c45] text-[#e3ffef] border-[#78bd86] cursor-pointer"
                >
                  Загрузить файл
                </button>
                <input
                  ref={importInputRef}
                  type="file"
                  accept="application/json,.json"
                  onChange={handleImportSaveFile}
                  className="hidden"
                />
              </div>
              {saveFileStatus && (
                <div className="text-[11px] text-[#f5d27a] leading-snug">{saveFileStatus}</div>
              )}
            </div>

            <div className="pt-3 border-t-2 border-[#473729] flex items-center justify-between gap-3">
              <div className="text-[11px] text-[#9c8b78]">
                Автосохранение каждые 4 сек + резервная копия.
              </div>
              {!confirmReset ? (
                <button
                  onClick={() => setConfirmReset(true)}
                  className="px-3 py-1.5 text-xs text-[#ff9f8f] border-2 border-[#6e3832] bg-[#2e1a18] hover:bg-[#422320] cursor-pointer whitespace-nowrap"
                >
                  Сброс прогресса
                </button>
              ) : (
                <button
                  onClick={handleResetSave}
                  className="px-3 py-1.5 text-xs font-semibold text-white bg-[#b83f33] hover:bg-[#d14a3d] border-2 border-[#ff9f8f] cursor-pointer whitespace-nowrap"
                >
                  Точно сбросить?
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
