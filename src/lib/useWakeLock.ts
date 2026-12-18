import { useEffect, useRef, useState } from 'react';

export interface WakeLockState {
  supported: boolean;
  active: boolean;
}

export function useWakeLock(enabled: boolean): WakeLockState {
  const supported = typeof navigator !== 'undefined' && 'wakeLock' in navigator;
  const [active, setActive] = useState(false);
  const sentinelRef = useRef<WakeLockSentinel | null>(null);

  useEffect(() => {
    if (!supported) return;
    let cancelled = false;

    const release = async () => {
      const current = sentinelRef.current;
      sentinelRef.current = null;
      if (current && !current.released) {
        try {
          await current.release();
        } catch {
          // Ignore release errors when document is already backgrounded.
        }
      }
      if (!cancelled) setActive(false);
    };

    const acquire = async () => {
      if (!enabled || document.visibilityState !== 'visible') return;
      if (sentinelRef.current && !sentinelRef.current.released) return;
      try {
        const sentinel = await navigator.wakeLock.request('screen');
        if (cancelled) {
          void sentinel.release();
          return;
        }
        sentinelRef.current = sentinel;
        setActive(true);
        sentinel.addEventListener(
          'release',
          () => {
            if (sentinelRef.current === sentinel) {
              sentinelRef.current = null;
            }
            if (!cancelled) setActive(false);
          },
          { once: true }
        );
      } catch {
        if (!cancelled) setActive(false);
      }
    };

    if (enabled) {
      void acquire();
    } else {
      void release();
    }

    const handleResume = () => {
      if (document.visibilityState === 'visible' && enabled) {
        void acquire();
      }
    };

    document.addEventListener('visibilitychange', handleResume);
    window.addEventListener('focus', handleResume);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleResume);
      window.removeEventListener('focus', handleResume);
      void release();
    };
  }, [enabled, supported]);

  return { supported, active };
}
