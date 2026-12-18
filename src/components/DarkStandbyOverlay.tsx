import { useEffect, useRef, useState } from 'react';
import { Flashlight } from 'lucide-react';
import { formatCountdown } from '../lib/settings';
import type { FlashlightMode } from '../lib/useFlashlight';

interface DarkStandbyOverlayProps {
  open: boolean;
  flashlightMode: FlashlightMode;
  remainingSeconds: number | null;
  wakeLockSupported: boolean;
  wakeLockActive: boolean;
  onExit: () => void;
}

export function DarkStandbyOverlay({
  open,
  flashlightMode,
  remainingSeconds,
  wakeLockSupported,
  wakeLockActive,
  onExit,
}: DarkStandbyOverlayProps) {
  const lastTapRef = useRef(0);
  const hintTimerRef = useRef<number | null>(null);
  const [tapHint, setTapHint] = useState(false);

  useEffect(() => {
    if (!open) {
      setTapHint(false);
      return;
    }
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onExit();
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('keydown', handleKey);
      if (hintTimerRef.current !== null) {
        window.clearTimeout(hintTimerRef.current);
      }
    };
  }, [open, onExit]);

  if (!open) return null;

  const isLedOn = flashlightMode === 'led';

  const handleTap = () => {
    const now = performance.now();
    if (now - lastTapRef.current < 360) {
      lastTapRef.current = 0;
      onExit();
      return;
    }
    lastTapRef.current = now;
    setTapHint(true);
    if (hintTimerRef.current !== null) {
      window.clearTimeout(hintTimerRef.current);
    }
    hintTimerRef.current = window.setTimeout(() => setTapHint(false), 1200);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Dark Standby mode — double-shake keeps working; double-tap to wake"
      onClick={handleTap}
      className="fixed inset-0 z-[55] flex cursor-pointer flex-col items-center justify-between bg-black px-6 pt-[max(2.5rem,env(safe-area-inset-top))] pb-[max(2.5rem,env(safe-area-inset-bottom))] text-center select-none"
    >
      <p className="text-[11px] font-medium tracking-[0.2em] text-neutral-700 uppercase">
        Dark Standby
      </p>

      <div className="flex flex-col items-center gap-3">
        <Flashlight
          className={`h-8 w-8 transition-colors duration-75 ${
            isLedOn ? 'text-torch/65' : 'text-neutral-800'
          }`}
          strokeWidth={1.75}
          aria-hidden="true"
        />
        <p
          className={`font-display text-sm font-medium ${
            isLedOn ? 'text-torch/70' : 'text-neutral-600'
          }`}
        >
          {isLedOn ? 'Flashlight ON' : 'Shake twice for flashlight'}
        </p>
        {isLedOn && remainingSeconds !== null && (
          <p className="font-mono text-xs text-neutral-600 tabular-nums">
            Off in {formatCountdown(remainingSeconds)}
          </p>
        )}
        {!wakeLockSupported ? (
          <p className="max-w-xs text-[11px] text-neutral-700">
            This browser does not support Screen Wake Lock, so your display may still sleep on its
            own.
          </p>
        ) : !wakeLockActive ? (
          <p className="max-w-xs text-[11px] text-neutral-700">
            Keep this screen open — pressing the power button pauses browser shake detection.
          </p>
        ) : null}
      </div>

      <p
        aria-live="polite"
        className={`text-xs transition-colors duration-150 ${
          tapHint ? 'text-neutral-400' : 'text-neutral-700'
        }`}
      >
        {tapHint ? 'Tap once more to wake' : 'Double-tap anywhere to wake'}
      </p>
    </div>
  );
}
