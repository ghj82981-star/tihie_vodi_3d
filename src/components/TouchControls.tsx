import { useCallback, useEffect, useRef, useState } from 'react';
import { Fish } from 'lucide-react';
import { FishingPhase } from '../game/types';

interface Props {
  fishingPhase: FishingPhase;
  onVector: (x: number, y: number) => void;
  onAction: (pressed: boolean) => void;
}

const MAX_RADIUS = 38;
const DEADZONE = 0.08;

export function TouchControls({ fishingPhase, onVector, onAction }: Props) {
  const actionLabel =
    fishingPhase === 'idle'
      ? 'Заброс'
      : fishingPhase === 'charging'
        ? 'Пуск!'
        : fishingPhase === 'bite'
          ? 'Подсечь!'
          : fishingPhase === 'fighting'
            ? 'Тяни'
            : 'Убрать';

  const zoneRef = useRef<HTMLDivElement | null>(null);
  const joyPointerId = useRef<number | null>(null);
  const actionPointerId = useRef<number | null>(null);
  const originRef = useRef<{ x: number; y: number } | null>(null);

  const [stick, setStick] = useState<{
    active: boolean;
    baseX: number;
    baseY: number;
    knobX: number;
    knobY: number;
  }>({ active: false, baseX: 0, baseY: 0, knobX: 0, knobY: 0 });

  const resetStick = useCallback(() => {
    joyPointerId.current = null;
    originRef.current = null;
    setStick({ active: false, baseX: 0, baseY: 0, knobX: 0, knobY: 0 });
    onVector(0, 0);
  }, [onVector]);

  useEffect(() => {
    return () => {
      onVector(0, 0);
      onAction(false);
    };
  }, [onVector, onAction]);

  const handleZoneDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerId.current !== null) return;
    e.stopPropagation();
    e.preventDefault();
    const rect = zoneRef.current?.getBoundingClientRect();
    if (!rect) return;
    joyPointerId.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture is unavailable in the WebView
    }
    const localX = e.clientX - rect.left;
    const localY = e.clientY - rect.top;
    originRef.current = { x: e.clientX, y: e.clientY };
    setStick({ active: true, baseX: localX, baseY: localY, knobX: 0, knobY: 0 });
    onVector(0, 0);
  };

  const handleZoneMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerId.current !== e.pointerId || !originRef.current) return;
    e.stopPropagation();
    e.preventDefault();
    const dx = e.clientX - originRef.current.x;
    const dy = e.clientY - originRef.current.y;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, MAX_RADIUS);
    const nx = dist > 0.001 ? dx / dist : 0;
    const ny = dist > 0.001 ? dy / dist : 0;
    const knobX = nx * clamped;
    const knobY = ny * clamped;
    setStick((prev) => ({ ...prev, knobX, knobY }));

    const mag = clamped / MAX_RADIUS;
    if (mag < DEADZONE) {
      onVector(0, 0);
    } else {
      const scaled = (mag - DEADZONE) / (1 - DEADZONE);
      onVector(nx * scaled, ny * scaled);
    }
  };

  const handleZoneUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerId.current !== e.pointerId) return;
    e.stopPropagation();
    resetStick();
  };

  const handleActionDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    e.preventDefault();
    actionPointerId.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
    onAction(true);
  };

  const handleActionUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (actionPointerId.current !== null && actionPointerId.current !== e.pointerId) return;
    e.stopPropagation();
    e.preventDefault();
    actionPointerId.current = null;
    onAction(false);
  };

  return (
    <>
      {/* Free-floating left thumb analog joystick zone */}
      <div
        ref={zoneRef}
        onPointerDown={handleZoneDown}
        onPointerMove={handleZoneMove}
        onPointerUp={handleZoneUp}
        onPointerCancel={handleZoneUp}
        onLostPointerCapture={resetStick}
        onContextMenu={(e) => e.preventDefault()}
        className="fixed left-0 z-20 w-[40vw] max-w-[260px] h-[52vh] max-h-[220px] touch-none select-none"
        style={{
          bottom: 'calc(2.9rem + env(safe-area-inset-bottom))',
          marginLeft: 'env(safe-area-inset-left)',
        }}
        aria-label="Сенсорный джойстик"
      >
        {stick.active ? (
          <div
            className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#f5d27a]/65 bg-[#1b1511]/45"
            style={{
              left: stick.baseX,
              top: stick.baseY,
              width: MAX_RADIUS * 2 + 12,
              height: MAX_RADIUS * 2 + 12,
            }}
          >
            <div
              className="absolute left-1/2 top-1/2 rounded-full border-2 border-[#fae099] bg-[#d99d43]/80 shadow-md"
              style={{
                width: 36,
                height: 36,
                transform: `translate(calc(-50% + ${stick.knobX}px), calc(-50% + ${stick.knobY}px))`,
              }}
            />
          </div>
        ) : (
          <div
            className="pointer-events-none absolute left-5 bottom-4 rounded-full border border-[#d9ccb8]/35 bg-[#1b1511]/30 flex items-center justify-center"
            style={{ width: 60, height: 60 }}
          >
            <div className="w-5 h-5 rounded-full border border-[#f5d27a]/50 bg-[#d99d43]/30" />
          </div>
        )}
      </div>

      {/* Compact right-thumb fishing button */}
      <button
        onPointerDown={handleActionDown}
        onPointerUp={handleActionUp}
        onPointerCancel={handleActionUp}
        onLostPointerCapture={() => {
          actionPointerId.current = null;
          onAction(false);
        }}
        onContextMenu={(e) => e.preventDefault()}
        className={`fixed z-20 w-[64px] h-[64px] sm:w-[72px] sm:h-[72px] rounded-full flex flex-col items-center justify-center gap-0.5 font-semibold text-[10px] sm:text-[11px] leading-none border-2 touch-none select-none active:scale-95 transition-transform ${
          fishingPhase === 'bite'
            ? 'bg-[#d99d43]/95 text-[#1c140a] border-[#fae099]'
            : fishingPhase === 'fighting'
              ? 'bg-[#3d7349]/95 text-white border-[#8ad198]'
              : 'bg-[#261f1a]/82 text-[#f5d27a] border-[#75583d]/90'
        }`}
        style={{
          right: 'max(0.75rem, env(safe-area-inset-right))',
          bottom: 'calc(3.4rem + env(safe-area-inset-bottom))',
        }}
        aria-label={actionLabel}
      >
        <Fish className="w-4 h-4 sm:w-5 sm:h-5" />
        <span>{actionLabel}</span>
      </button>
    </>
  );
}
