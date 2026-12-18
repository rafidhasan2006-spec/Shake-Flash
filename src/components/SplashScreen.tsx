import { useEffect, useState } from 'react';

interface SplashScreenProps {
  onDone: () => void;
}

export function SplashScreen({ onDone }: SplashScreenProps) {
  const [exiting, setExiting] = useState(false);

  useEffect(() => {
    const startExit = window.setTimeout(() => setExiting(true), 1250);
    const finish = window.setTimeout(() => onDone(), 1580);
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' || event.key === 'Enter' || event.key === ' ') {
        setExiting(true);
        window.setTimeout(onDone, 180);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      window.clearTimeout(startExit);
      window.clearTimeout(finish);
      window.removeEventListener('keydown', handleKey);
    };
  }, [onDone]);

  const handleSkip = () => {
    if (exiting) return;
    setExiting(true);
    window.setTimeout(onDone, 180);
  };

  return (
    <div
      role="status"
      aria-label="Shake Flash — Made by Rafid Hasan, KUET"
      onClick={handleSkip}
      className={`fixed inset-0 z-[100] flex cursor-pointer flex-col items-center justify-between bg-obsidian px-6 pt-[max(2.5rem,env(safe-area-inset-top))] pb-[max(2.75rem,env(safe-area-inset-bottom))] transition-all duration-300 ${
        exiting ? 'pointer-events-none scale-[1.03] opacity-0' : 'scale-100 opacity-100'
      }`}
    >
      <div aria-hidden="true" className="h-6" />

      {/* Center brand mark */}
      <div className="sf-splash-logo flex flex-col items-center text-center">
        <div className="relative flex h-28 w-28 items-center justify-center">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -inset-8 rounded-full bg-[radial-gradient(circle,rgba(245,166,35,0.28)_0%,rgba(245,166,35,0.06)_48%,transparent_72%)]"
          />
          <img
            src="/pwa-192x192.png"
            alt=""
            width={88}
            height={88}
            className="relative h-[88px] w-[88px] rounded-[24px] border border-hairline-strong shadow-[0_18px_50px_rgba(0,0,0,0.65)]"
          />
        </div>

        <h1 className="mt-5 font-display text-3xl font-semibold tracking-tight text-ink">
          Shake Flash
        </h1>

        <div
          aria-hidden="true"
          className="mt-6 h-[2px] w-28 overflow-hidden rounded-full bg-hairline"
        >
          <div className="sf-splash-bar h-full w-full origin-left rounded-full bg-torch" />
        </div>
      </div>

      {/* Bottom attribution */}
      <div className="sf-splash-credit text-center">
        <p className="text-[11px] font-medium tracking-[0.2em] text-ink-subtle uppercase">
          Made by
        </p>
        <p className="mt-1 font-display text-base font-semibold tracking-tight text-ink">
          Rafid Hasan, KUET
        </p>
      </div>
    </div>
  );
}
