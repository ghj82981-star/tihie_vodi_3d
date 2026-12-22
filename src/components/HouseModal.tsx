import { BedDouble, Check, Flame, Home, Lamp, Moon, Package, Trees, Utensils, X } from 'lucide-react';
import { HouseState, SaveData } from '../game/types';

interface Props {
  save: SaveData;
  isNightDanger: boolean;
  onClose: () => void;
  onBuildStage: (nextStage: 1 | 2, costWood: number) => void;
  onCraftFurniture: (key: keyof Omit<HouseState, 'stage'>, costWood: number) => void;
  onSleep: () => void;
  onEnterHouse: () => void;
}

const FURNITURE_ITEMS: {
  key: keyof Omit<HouseState, 'stage'>;
  label: string;
  cost: number;
  desc: string;
  icon: typeof BedDouble;
}[] = [
  {
    key: 'hasBed',
    label: 'Кровать',
    cost: 8,
    desc: 'Позволяет спать до утра (06:30) и спасаться от ночных волков.',
    icon: BedDouble,
  },
  {
    key: 'hasTable',
    label: 'Стол и стулья',
    cost: 6,
    desc: 'Дубовый обеденный стол у окна.',
    icon: Utensils,
  },
  {
    key: 'hasChest',
    label: 'Сундук',
    cost: 5,
    desc: 'Крепкий сундук для снастей и припасов.',
    icon: Package,
  },
  {
    key: 'hasStove',
    label: 'Печка',
    cost: 10,
    desc: 'Кирпичная печь — из трубы дома пойдёт тёплый дымок.',
    icon: Flame,
  },
  {
    key: 'hasLamp',
    label: 'Ковёр и лампа',
    cost: 4,
    desc: 'Уютный свет в окнах дома ярче разгоняет ночную тьму.',
    icon: Lamp,
  },
];

export function HouseModal({
  save,
  isNightDanger,
  onClose,
  onBuildStage,
  onCraftFurniture,
  onSleep,
  onEnterHouse,
}: Props) {
  const { house, wood } = save;
  const stageCost = house.stage === 0 ? 12 : 10;
  const canSleep = house.stage === 2 && house.hasBed;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-6">
      <div className="pixel-panel w-full max-w-2xl max-h-[88vh] flex flex-col overflow-hidden text-[#f2ead8]">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b-2 border-[#473729] px-4 py-3 sm:px-5 bg-[#29211b]">
          <div className="inline-flex items-center gap-2 font-pixel text-lg text-[#f5d27a]">
            <Home className="w-5 h-5" />
            {house.stage === 0
              ? 'Участок под дом'
              : house.stage === 1
                ? 'Стройка дома'
                : 'Мой дом'}
          </div>
          <div className="flex items-center gap-3">
            <div className="inline-flex items-center gap-1.5 text-sm font-mono-num text-[#e6bd7c] font-bold">
              <Trees className="w-4 h-4 text-[#9be8b0]" />
              {wood} брёвен
            </div>
            <button
              onClick={onClose}
              className="pixel-btn p-1.5 bg-[#382d25] hover:bg-[#4a3b30] text-[#f2ead8] cursor-pointer"
              aria-label="Закрыть окно дома"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto pixel-scroll p-4 sm:p-5 bg-[#1c1713] space-y-4">
          {/* Danger reminder */}
          {!canSleep && (
            <div className="p-3 bg-[#301e1a] border-2 border-[#b85a47] text-xs text-[#ffd2c7] leading-relaxed">
              <b>Ночью опасно!</b> В темноте у берега выходят волки. Постройте дом и смастерите <b>кровать</b>, чтобы безопасно пережидать каждую ночь до утра. Брёвна добываются топором (клавиша <b>2</b> или <b>F</b> у любого дерева).
            </div>
          )}

          {/* Pixel schematic interior / construction preview */}
          <div className="relative h-36 bg-[#14100d] border-2 border-[#4d3c2d] overflow-hidden flex items-center justify-center">
            {house.stage === 0 && (
              <div className="text-center space-y-2 px-4">
                <div className="mx-auto w-32 h-16 border-2 border-dashed border-[#c9a368] bg-[#2e2318]/60 flex items-center justify-center">
                  <span className="text-[11px] text-[#e6c896]">Фундамент</span>
                </div>
                <p className="text-xs text-[#b5a38e]">
                  Свободная поляна у воды. Нарубите брёвен топором и заложите стены.
                </p>
              </div>
            )}

            {house.stage === 1 && (
              <div className="text-center space-y-2 px-4">
                <div className="mx-auto w-40 h-20 border-2 border-[#b8844c] bg-[#4a321e] relative flex items-center justify-center">
                  <div className="absolute -top-3 inset-x-3 h-3 border-x-2 border-t-2 border-[#d4a46a]" />
                  <span className="text-xs font-medium text-[#f5d8aa]">Сруб без крыши</span>
                </div>
                <p className="text-xs text-[#b5a38e]">
                  Стены уже стоят! Осталось накрыть крышу и вставить дверь.
                </p>
              </div>
            )}

            {house.stage === 2 && (
              <div className="relative w-full max-w-md h-full p-3 flex flex-col justify-between bg-[#2b2017]">
                <div
                  className="absolute inset-0 pointer-events-none"
                  style={{
                    background: house.hasLamp
                      ? 'radial-gradient(circle at 50% 45%, rgba(255,214,120,0.22), transparent 72%)'
                      : 'none',
                  }}
                />
                <div className="relative flex items-center justify-between text-[11px] text-[#d4c4ae]">
                  <span>Внутри избы</span>
                  {house.hasLamp && <span className="text-[#ffe28a]">Горит лампа</span>}
                </div>
                <div className="relative flex flex-wrap items-center justify-center gap-3">
                  <div
                    className={`px-2.5 py-1.5 border text-[11px] ${
                      house.hasBed
                        ? 'bg-[#5c3630] border-[#d98d7b] text-[#fff0eb]'
                        : 'bg-[#1a1410] border-dashed border-[#4d3d30] text-[#786857]'
                    }`}
                  >
                    {house.hasBed ? 'Кровать' : 'Нет кровати'}
                  </div>
                  <div
                    className={`px-2.5 py-1.5 border text-[11px] ${
                      house.hasTable
                        ? 'bg-[#4f3923] border-[#c4925e] text-[#fff0d9]'
                        : 'bg-[#1a1410] border-dashed border-[#4d3d30] text-[#786857]'
                    }`}
                  >
                    {house.hasTable ? 'Стол и стулья' : 'Нет стола'}
                  </div>
                  <div
                    className={`px-2.5 py-1.5 border text-[11px] ${
                      house.hasChest
                        ? 'bg-[#3d3020] border-[#b89a5c] text-[#fff5d6]'
                        : 'bg-[#1a1410] border-dashed border-[#4d3d30] text-[#786857]'
                    }`}
                  >
                    {house.hasChest ? 'Сундук' : 'Нет сундука'}
                  </div>
                  <div
                    className={`px-2.5 py-1.5 border text-[11px] ${
                      house.hasStove
                        ? 'bg-[#4d2f28] border-[#e08b55] text-[#ffe5cc]'
                        : 'bg-[#1a1410] border-dashed border-[#4d3d30] text-[#786857]'
                    }`}
                  >
                    {house.hasStove ? 'Печка (тепло)' : 'Нет печки'}
                  </div>
                </div>
                <div className="relative text-center text-[10px] text-[#ad9b86]">
                  {house.hasBed
                    ? 'Можно спокойно лечь спать до рассвета.'
                    : 'Смастерите кровать, чтобы ночевать в безопасности.'}
                </div>
              </div>
            )}
          </div>

          {/* Stage build action */}
          {house.stage < 2 && (
            <div className="p-4 bg-[#241d18] border-2 border-[#594636] flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-white">
                  {house.stage === 0 ? 'Этап 1: Возвести сруб' : 'Этап 2: Крыша и дверь'}
                </h3>
                <p className="text-xs text-[#ad9b86] mt-0.5">
                  {house.stage === 0
                    ? 'Первые бревенчатые стены вашего убежища.'
                    : 'Завершит строительство — внутри можно ставить мебель и спать.'}
                </p>
              </div>
              <button
                disabled={wood < stageCost}
                onClick={() => onBuildStage(house.stage === 0 ? 1 : 2, stageCost)}
                className="pixel-btn px-4 py-2 text-xs font-semibold bg-[#c98f38] hover:bg-[#de9f40] text-[#1c140a] border-[#f5d27a] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap font-mono-num"
              >
                Построить · {stageCost} брёвен
              </button>
            </div>
          )}

          {/* Enter built house action */}
          {house.stage >= 1 && (
            <div className="p-3.5 bg-[#232b24] border-2 border-[#6a8f63] flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-white inline-flex items-center gap-1.5">
                  <Home className="w-4 h-4 text-[#9be8b0]" />
                  {house.stage === 1 ? 'Зайти в недостроенный сруб' : 'Зайти внутрь дома'}
                </h3>
                <p className="text-xs text-[#b8c4b8] mt-0.5">
                  Посмотрите всю построенную мебель, трофеи на стенах и лягте на кровать.
                </p>
              </div>
              <button
                onClick={onEnterHouse}
                className="pixel-btn px-4 py-2 text-xs font-semibold bg-[#4d7d47] hover:bg-[#5c9455] text-white border-[#9be8b0] cursor-pointer whitespace-nowrap"
              >
                Войти в дом
              </button>
            </div>
          )}

          {/* Sleep button when house finished & bed built */}
          {canSleep && (
            <div
              className={`p-4 border-2 flex flex-wrap items-center justify-between gap-3 ${
                isNightDanger
                  ? 'bg-[#1f293d] border-[#82b1f5]'
                  : 'bg-[#241d18] border-[#594636]'
              }`}
            >
              <div>
                <h3 className="text-sm font-semibold text-white inline-flex items-center gap-1.5">
                  <Moon className="w-4 h-4 text-[#b5c9f5]" />
                  {isNightDanger ? 'Снаружи волки! Ложитесь спать' : 'Отдохнуть в доме'}
                </h3>
                <p className="text-xs text-[#ad9b86] mt-0.5">
                  Перемотает время на утро следующего дня (06:30), полностью восстановит здоровье и вырастит новые деревья.
                </p>
              </div>
              <button
                onClick={onSleep}
                className="pixel-btn px-4 py-2 text-xs font-semibold bg-[#3d7349] hover:bg-[#488756] text-white border-[#8ad198] cursor-pointer whitespace-nowrap"
              >
                Лечь спать до утра (06:30)
              </button>
            </div>
          )}

          {/* Furniture crafting list */}
          {house.stage === 2 && (
            <div className="space-y-2.5">
              <h3 className="text-xs font-semibold text-[#f5d27a]">Мебель и уют (из брёвен)</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {FURNITURE_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const crafted = house[item.key];
                  return (
                    <div
                      key={item.key}
                      className={`p-3 border-2 flex flex-col justify-between gap-2.5 ${
                        crafted
                          ? 'bg-[#222b23] border-[#5d8f66]'
                          : 'bg-[#241d18] border-[#453629]'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-white">
                            <Icon className="w-3.5 h-3.5 text-[#f5d27a]" />
                            {item.label}
                          </span>
                          {crafted && <Check className="w-4 h-4 text-[#8ad198]" />}
                        </div>
                        <p className="text-[11px] text-[#ad9b86] mt-1 leading-snug">{item.desc}</p>
                      </div>
                      {crafted ? (
                        <div className="text-[11px] text-[#8ad198] font-medium">Установлено</div>
                      ) : (
                        <button
                          disabled={wood < item.cost}
                          onClick={() => onCraftFurniture(item.key, item.cost)}
                          className="pixel-btn py-1.5 text-xs font-semibold bg-[#c98f38] hover:bg-[#de9f40] text-[#1c140a] border-[#f5d27a] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed font-mono-num"
                        >
                          Смастерить · {item.cost} брёвен
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
