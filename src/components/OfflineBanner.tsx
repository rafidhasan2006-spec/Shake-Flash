import { WifiOff } from 'lucide-react';

interface OfflineBannerProps {
  isOnline: boolean;
}

export function OfflineBanner({ isOnline }: OfflineBannerProps) {
  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="border-b border-hairline bg-surface-raised px-4 py-2 text-center text-xs text-ink-muted"
    >
      <span className="inline-flex items-center gap-2">
        <WifiOff className="h-3.5 w-3.5 shrink-0 text-torch" aria-hidden="true" />
        <span>
          You are offline. Flashlight, shake detection, calibration, and settings work normally;
          Smart Search reconnects when online.
        </span>
      </span>
    </div>
  );
}
