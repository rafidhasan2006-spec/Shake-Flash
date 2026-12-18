import { useEffect } from 'react';
import { Power, Sun } from 'lucide-react';
import { formatCountdown, type ScreenLightTone } from '../lib/settings';

interface ScreenLightOverlayProps {
  open: boolean;
  tone: ScreenLightTone;
  remainingSeconds: number | null;
  onToggleTone: () => void;
  onTurnOff: () => void;
}

export function ScreenLightOverlay({
  open,
  tone,
  remainingSeconds,
  onToggleTone,
  onTurnOff,
}: ScreenLightOverlayProps) {
  useEffect(() => {
    if (!open) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onTurnOff();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onTurnOff]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Full-screen emergency light"
      className={`fixed inset-0 z-[58] flex flex-col justify-between px-6 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))] transition-colors duration-200 ${
        tone === 'warm' ? 'bg-[#FFF1D6] text-neutral-900' : 'bg-white text-neutral-900'
      }`}
    >
      <div className="mx-auto flex w-full max-w-md items-center justify-between text-xs font-medium text-neutral-600">
        <span>Screen light · {tone === 'warm' ? 'Warm' : 'Daylight'}</span>
        {remainingSeconds !== null && (
          <span className="font-mono tabular-nums">Off in {formatCountdown(remainingSeconds)}</span>
        )}
      </div>

      <div className="mx-auto w-full max-w-sm">
        <p className="mb-3 text-center text-xs text-neutral-500">
          Raise your phone brightness for maximum output
        </p>
        <div className="flex items-center gap-2 rounded-2xl bg-neutral-950/90 p-2 text-white shadow-xl backdrop-blur-sm">
          <button
            type="button"
            onClick={onToggleTone}
            className="inline-flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/10 px-4 text-sm font-medium text-white transition-colors hover:bg-white/15"
          >
            <Sun className="h-4 w-4 text-torch" aria-hidden="true" />
            <span>{tone === 'warm' ? 'Daylight' : 'Warm'}</span>
          </button>
          <button
            type="button"
            onClick={onTurnOff}
            className="inline-flex min-h-12 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-torch px-5 text-sm font-semibold text-obsidian transition-colors hover:bg-torch-hover"
          >
            <Power className="h-4 w-4" aria-hidden="true" />
            <span>Turn Off</span>
          </button>
        </div>
      </div>
    </div>
  );
}
