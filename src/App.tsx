import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  Download,
  Flashlight,
  Moon,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type { WaveSample } from './components/AccelerometerCanvas';
import { CalibrateView } from './components/CalibrateView';
import { DarkStandbyOverlay } from './components/DarkStandbyOverlay';
import { HomeView } from './components/HomeView';
import { InstallModal } from './components/InstallModal';
import { OfflineBanner } from './components/OfflineBanner';
import { ScreenLightOverlay } from './components/ScreenLightOverlay';
import { SearchView, type SearchResultItem } from './components/SearchView';
import { SettingsView } from './components/SettingsView';
import { SplashScreen } from './components/SplashScreen';
import {
  DEFAULT_SETTINGS,
  loadSettings,
  patchSettings,
  saveSettings,
  type AppSettings,
} from './lib/settings';
import {
  browserScheduler,
  GRAVITY_EARTH,
  ShakeEngine,
  type EnginePhase,
} from './lib/shakeEngine';
import { playToggleCue, triggerHaptic } from './lib/soundCue';
import type { GestureLogEntry, MotionStatus } from './lib/types';
import { useFlashlight } from './lib/useFlashlight';
import { useOnlineStatus } from './lib/useOnlineStatus';
import { usePWAInstall } from './lib/usePWAInstall';
import { useWakeLock } from './lib/useWakeLock';
import type { AppTab, QuickActionId } from './shared/appKnowledge';

interface DeviceMotionEventWithPermission {
  requestPermission?: () => Promise<'granted' | 'denied'>;
}

interface ToastState {
  id: number;
  text: string;
  tone: 'default' | 'error';
}

const NAV_ITEMS: Array<{
  id: AppTab;
  label: string;
  headerTitle: string;
  icon: typeof Flashlight;
}> = [
  { id: 'home', label: 'Torch', headerTitle: 'Shake Flash', icon: Flashlight },
  { id: 'calibrate', label: 'Test', headerTitle: 'Calibrate', icon: Activity },
  { id: 'settings', label: 'Settings', headerTitle: 'Settings', icon: SlidersHorizontal },
  { id: 'search', label: 'Search', headerTitle: 'Smart Search', icon: Search },
];

function needsIOSMotionPermission(): boolean {
  if (typeof window === 'undefined' || typeof DeviceMotionEvent === 'undefined') return false;
  return (
    typeof (DeviceMotionEvent as unknown as DeviceMotionEventWithPermission).requestPermission ===
    'function'
  );
}

export default function App() {
  const [showSplash, setShowSplash] = useState(true);
  const [settings, setSettings] = useState<AppSettings>(loadSettings);
  const [activeTab, setActiveTab] = useState<AppTab>('home');
  const [highlightedSettingId, setHighlightedSettingId] = useState<string | null>(null);
  const [installModalOpen, setInstallModalOpen] = useState(false);
  const [darkStandbyOpen, setDarkStandbyOpen] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [events, setEvents] = useState<GestureLogEntry[]>([]);
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);
  const [shakePulse, setShakePulse] = useState(false);
  const [liveG, setLiveG] = useState(0);
  const [peakG, setPeakG] = useState(0);
  const [enginePhase, setEnginePhase] = useState<EnginePhase>('idle');
  const [motionGranted, setMotionGranted] = useState<boolean>(() => !needsIOSMotionPermission());
  const [motionDenied, setMotionDenied] = useState(false);
  const [hasReceivedSample, setHasReceivedSample] = useState(false);

  const settingsRef = useRef(settings);
  const activeTabRef = useRef(activeTab);
  const samplesRef = useRef<WaveSample[]>([]);
  const latestGRef = useRef(0);
  const lastSampleMsRef = useRef(0);
  const lastThrottleMsRef = useRef(0);
  const lastSourceRef = useRef<'sensor' | 'test'>('sensor');
  const burstTimersRef = useRef<number[]>([]);
  const pulseTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const highlightTimerRef = useRef<number | null>(null);
  const darkStandbyOpenRef = useRef(darkStandbyOpen);
  const enteredFullscreenRef = useRef(false);
  const hiddenInStandbyAtRef = useRef<number | null>(null);

  useEffect(() => {
    settingsRef.current = settings;
    saveSettings(settings);
  }, [settings]);

  useEffect(() => {
    activeTabRef.current = activeTab;
  }, [activeTab]);

  const showToast = useCallback((text: string, tone: 'default' | 'error' = 'default') => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast({ id: Date.now(), text, tone });
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 3200);
  }, []);

  const flashlight = useFlashlight({
    instantTorch: settings.instantTorch,
    batteryFriendly: settings.batteryFriendly,
    keepWarmIndefinitely: darkStandbyOpen,
    onExternalStop: () => {
      showToast('Flashlight turned off because another app took the flash.');
    },
    onStatusMessage: showToast,
  });

  // Keep torch standby freshly armed when entering Dark Standby or switching off Battery Mode.
  useEffect(() => {
    if ((darkStandbyOpen || !settings.batteryFriendly) && settings.instantTorch) {
      flashlight.prewarm();
    }
  }, [darkStandbyOpen, flashlight, settings.batteryFriendly, settings.instantTorch]);

  const isOnline = useOnlineStatus();
  const pwa = usePWAInstall();
  const wakeLock = useWakeLock(
    settings.keepScreenAwake || darkStandbyOpen || flashlight.mode === 'screen'
  );

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => patchSettings(prev, patch));
  }, []);

  const resetSettings = useCallback(() => {
    setSettings({ ...DEFAULT_SETTINGS });
    showToast('Settings restored to defaults.');
  }, [showToast]);

  const triggerOrbPulse = useCallback(() => {
    if (pulseTimerRef.current !== null) {
      window.clearTimeout(pulseTimerRef.current);
    }
    setShakePulse(false);
    window.requestAnimationFrame(() => {
      setShakePulse(true);
      pulseTimerRef.current = window.setTimeout(() => setShakePulse(false), 140);
    });
  }, []);

  const appendEvent = useCallback((actionTaken: string, source: 'sensor' | 'test') => {
    const entry: GestureLogEntry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      gesture: 'DOUBLE_SHAKE',
      actionTaken,
      source,
      timeLabel: new Date().toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }),
    };
    setEvents((prev) => [entry, ...prev].slice(0, 6));
  }, []);

  const handleToggleFlashlight = useCallback(() => {
    const current = settingsRef.current;
    if (current.hapticEnabled) triggerHaptic('tap');
    flashlight.toggle(current.screenLightFallback);
  }, [flashlight]);

  const handleOpenScreenLight = useCallback(() => {
    if (settingsRef.current.hapticEnabled) triggerHaptic('tap');
    flashlight.openScreenLight();
  }, [flashlight]);

  useEffect(() => {
    darkStandbyOpenRef.current = darkStandbyOpen;
  }, [darkStandbyOpen]);

  // Warn once if the user physically locked/backgrounded the phone while in Dark Standby.
  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        if (darkStandbyOpenRef.current) {
          hiddenInStandbyAtRef.current = Date.now();
        }
      } else if (hiddenInStandbyAtRef.current !== null) {
        const hiddenMs = Date.now() - hiddenInStandbyAtRef.current;
        hiddenInStandbyAtRef.current = null;
        if (darkStandbyOpenRef.current && hiddenMs >= 1500) {
          showToast(
            'Browser paused shake detection while locked. Leave Dark Standby open instead of pressing power.'
          );
        }
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [showToast]);

  const handleOpenDarkStandby = useCallback(() => {
    if (!settingsRef.current.detectionEnabled) {
      updateSettings({ detectionEnabled: true });
    }
    if (settingsRef.current.instantTorch) {
      flashlight.prewarm();
    }
    const el = document.documentElement;
    if (typeof el.requestFullscreen === 'function' && !document.fullscreenElement) {
      void el
        .requestFullscreen({ navigationUI: 'hide' })
        .then(() => {
          enteredFullscreenRef.current = true;
        })
        .catch(() => {
          enteredFullscreenRef.current = false;
        });
    }
    setDarkStandbyOpen(true);
  }, [flashlight, updateSettings]);

  const handleExitDarkStandby = useCallback(() => {
    setDarkStandbyOpen(false);
    hiddenInStandbyAtRef.current = null;
    if (
      enteredFullscreenRef.current &&
      document.fullscreenElement === document.documentElement &&
      typeof document.exitFullscreen === 'function'
    ) {
      void document.exitFullscreen().catch(() => undefined);
    }
    enteredFullscreenRef.current = false;
  }, []);

  const handleGestureRef = useRef<() => void>(() => undefined);
  const handlePeakRef = useRef<(gForce: number, timestampMs: number, shakeCount: number) => void>(
    () => undefined
  );

  useEffect(() => {
    handlePeakRef.current = (gForce: number, timestampMs: number, shakeCount: number) => {
      // Pre-warm rear LED on shake #1 so shake #2 toggles immediately even after idle sleep.
      if (shakeCount === 1 && settingsRef.current.instantTorch) {
        flashlight.prewarm();
      }
      samplesRef.current.push({
        timeMs: timestampMs,
        gForce,
        isPeak: true,
        phase: engineRef.current?.getSnapshot(timestampMs).phase ?? 'idle',
      });
      triggerOrbPulse();
    };

    handleGestureRef.current = () => {
      const current = settingsRef.current;
      const source = lastSourceRef.current;
      lastSourceRef.current = 'sensor';

      // Toggle synchronously first for minimum possible latency on shake #2.
      const nextMode = flashlight.toggle(current.screenLightFallback);

      if (current.hapticEnabled) triggerHaptic('double');
      if (current.soundCueEnabled) playToggleCue(nextMode !== 'off');

      const summary =
        nextMode === 'screen'
          ? 'Screen light switched on'
          : nextMode === 'led'
            ? 'Flashlight switched on'
            : 'Flashlight switched off';
      appendEvent(summary, source);
    };
  }, [appendEvent, flashlight, triggerOrbPulse]);

  const engineRef = useRef<ShakeEngine | null>(null);
  if (!engineRef.current) {
    engineRef.current = new ShakeEngine(
      {
        thresholdG: settings.thresholdG,
        shakeSlopMs: settings.shakeSlopMs,
        gestureWindowMs: settings.gestureWindowMs,
        cooldownMs: settings.cooldownMs,
        lowPassAlpha: settings.batteryFriendly ? 0.72 : 0.8,
      },
      browserScheduler,
      () => handleGestureRef.current(),
      (gForce, timestampMs, shakeCount) => handlePeakRef.current(gForce, timestampMs, shakeCount)
    );
  }

  // Sync detector config whenever settings change
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.updateConfig({
      thresholdG: settings.thresholdG,
      shakeSlopMs: settings.shakeSlopMs,
      gestureWindowMs: settings.gestureWindowMs,
      cooldownMs: settings.cooldownMs,
      lowPassAlpha: settings.batteryFriendly ? 0.72 : 0.8,
    });
    if (!settings.detectionEnabled) {
      engine.reset();
    }
  }, [
    settings.thresholdG,
    settings.shakeSlopMs,
    settings.gestureWindowMs,
    settings.cooldownMs,
    settings.batteryFriendly,
    settings.detectionEnabled,
  ]);

  // Real accelerometer listener (re-seeds gravity automatically after screen wake)
  useEffect(() => {
    if (
      !settings.detectionEnabled ||
      !motionGranted ||
      typeof window === 'undefined' ||
      typeof DeviceMotionEvent === 'undefined'
    ) {
      return;
    }

    const handleMotion = (event: DeviceMotionEvent) => {
      const now = performance.now();
      const minInterval = settingsRef.current.batteryFriendly ? 25 : 0;
      if (minInterval > 0 && now - lastThrottleMsRef.current < minInterval) {
        return;
      }

      const engine = engineRef.current;
      if (!engine) return;

      const ag = event.accelerationIncludingGravity;
      const al = event.acceleration;
      let gForce: number | null = null;

      if (ag && ag.x !== null && ag.y !== null && ag.z !== null) {
        lastSourceRef.current = 'sensor';
        gForce = engine.onAccelerometerSample(ag.x, ag.y, ag.z, now);
      } else if (al && al.x !== null && al.y !== null && al.z !== null) {
        lastSourceRef.current = 'sensor';
        gForce = Math.sqrt(al.x * al.x + al.y * al.y + al.z * al.z) / GRAVITY_EARTH;
        engine.evaluateLinearGForce(gForce, now);
      }

      if (gForce === null) return;
      lastThrottleMsRef.current = now;
      lastSampleMsRef.current = now;
      latestGRef.current = gForce;
      setHasReceivedSample((prev) => (prev ? prev : true));

      const phase = engine.getSnapshot(now).phase;
      samplesRef.current.push({ timeMs: now, gForce, phase });
    };

    window.addEventListener('devicemotion', handleMotion);
    return () => {
      window.removeEventListener('devicemotion', handleMotion);
    };
  }, [settings.detectionEnabled, motionGranted]);

  // Smooth UI readout & baseline waveform sampler
  useEffect(() => {
    const id = window.setInterval(() => {
      const now = performance.now();
      const engine = engineRef.current;
      const phase: EnginePhase =
        engine && settingsRef.current.detectionEnabled ? engine.getSnapshot(now).phase : 'idle';

      if (now - lastSampleMsRef.current > 100) {
        latestGRef.current = latestGRef.current > 0.04 ? latestGRef.current * 0.6 : 0;
        if (activeTabRef.current === 'calibrate') {
          samplesRef.current.push({ timeMs: now, gForce: latestGRef.current, phase });
        }
      }

      const displayG = Number(latestGRef.current.toFixed(2));
      setLiveG((prev) => (prev === displayG ? prev : displayG));
      setPeakG((prev) => (displayG > prev ? displayG : prev));
      setEnginePhase((prev) => (prev === phase ? prev : phase));
    }, 80);

    return () => window.clearInterval(id);
  }, []);

  // Auto-off countdown timer
  useEffect(() => {
    if (!flashlight.isOn || settings.autoOffMinutes === 0) {
      setRemainingSeconds(null);
      return;
    }

    const total = settings.autoOffMinutes * 60;
    const deadline = Date.now() + total * 1000;
    setRemainingSeconds(total);

    const id = window.setInterval(() => {
      const left = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setRemainingSeconds(left);
      if (left <= 0) {
        window.clearInterval(id);
        flashlight.turnOff();
        showToast('Flashlight switched off by auto-off timer.');
      }
    }, 1000);

    return () => window.clearInterval(id);
  }, [flashlight.isOn, settings.autoOffMinutes, flashlight.turnOff, showToast]);

  // Cleanup pending timers and engine on unmount
  useEffect(() => {
    return () => {
      burstTimersRef.current.forEach((t) => window.clearTimeout(t));
      if (pulseTimerRef.current !== null) window.clearTimeout(pulseTimerRef.current);
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      if (highlightTimerRef.current !== null) window.clearTimeout(highlightTimerRef.current);
      engineRef.current?.reset();
    };
  }, []);

  const handleRequestLedAccess = useCallback(async () => {
    const res = await flashlight.requestCameraAccess();
    showToast(res.message, res.ok ? 'default' : 'error');
  }, [flashlight, showToast]);

  const handleRequestMotion = useCallback(async () => {
    if (!settingsRef.current.detectionEnabled) {
      updateSettings({ detectionEnabled: true });
    }
    if (typeof DeviceMotionEvent === 'undefined') {
      showToast('Motion sensor is not available on this device.', 'error');
      return;
    }
    const req = (DeviceMotionEvent as unknown as DeviceMotionEventWithPermission).requestPermission;
    if (typeof req === 'function') {
      try {
        const result = await req();
        if (result === 'granted') {
          setMotionGranted(true);
          setMotionDenied(false);
          showToast('Motion sensor access granted.');
        } else {
          setMotionGranted(false);
          setMotionDenied(true);
          showToast('Motion sensor access was denied.', 'error');
        }
      } catch {
        showToast('Could not request motion sensor access.', 'error');
      }
      return;
    }
    setMotionGranted(true);
    setMotionDenied(false);
    showToast('Motion sensor is listening.');
  }, [showToast, updateSettings]);

  const handleSimulateBurst = useCallback(
    (count: 1 | 2 | 3 | 4, forceG: number) => {
      const current = settingsRef.current;
      if (!current.detectionEnabled) {
        showToast('Turn on Shake Detect to test gestures.', 'error');
        return;
      }
      burstTimersRef.current.forEach((t) => window.clearTimeout(t));
      burstTimersRef.current = [];

      const spacing = Math.min(200, Math.max(145, current.shakeSlopMs + 35));
      for (let i = 0; i < count; i++) {
        const timerId = window.setTimeout(() => {
          const engine = engineRef.current;
          if (!engine) return;
          const now = performance.now();
          lastSampleMsRef.current = now;
          latestGRef.current = forceG;
          lastSourceRef.current = 'test';

          samplesRef.current.push({
            timeMs: now - 16,
            gForce: 0.14,
            phase: engine.getSnapshot(now).phase,
          });
          const accepted = engine.evaluateLinearGForce(forceG, now);
          const phase = engine.getSnapshot(now).phase;
          if (!accepted) {
            samplesRef.current.push({ timeMs: now, gForce: forceG, phase });
          }
          setLiveG(forceG);
          setPeakG((prev) => Math.max(prev, forceG));
          setEnginePhase(phase);
        }, i * spacing);
        burstTimersRef.current.push(timerId);
      }
    },
    [showToast]
  );

  const handleInstallClick = useCallback(async () => {
    if (pwa.isInstallable) {
      const outcome = await pwa.install();
      if (outcome === 'accepted') {
        showToast('Shake Flash added to your device.');
      } else {
        setInstallModalOpen(true);
      }
      return;
    }
    setInstallModalOpen(true);
  }, [pwa, showToast]);

  const handleOpenSearchResult = useCallback((result: SearchResultItem) => {
    setActiveTab(result.targetTab);
    if (result.settingId) {
      setHighlightedSettingId(result.settingId);
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
      highlightTimerRef.current = window.setTimeout(() => {
        setHighlightedSettingId(null);
      }, 2400);
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, []);

  const handleQuickAction = useCallback(
    (action: QuickActionId) => {
      switch (action) {
        case 'toggle-torch':
          setActiveTab('home');
          handleToggleFlashlight();
          break;
        case 'dark-standby':
          handleOpenDarkStandby();
          break;
        case 'enable-motion':
          void handleRequestMotion();
          break;
        case 'install-app':
          void handleInstallClick();
          break;
        case 'screen-light':
          handleOpenScreenLight();
          break;
      }
    },
    [
      handleInstallClick,
      handleOpenDarkStandby,
      handleOpenScreenLight,
      handleRequestMotion,
      handleToggleFlashlight,
    ]
  );

  const motionStatus: MotionStatus =
    typeof window === 'undefined' || typeof DeviceMotionEvent === 'undefined'
      ? 'unsupported'
      : !settings.detectionEnabled
        ? 'paused'
        : motionDenied
          ? 'denied'
          : !motionGranted
            ? 'needs-permission'
            : hasReceivedSample
              ? 'listening'
              : 'waiting';

  const activeNav = NAV_ITEMS.find((item) => item.id === activeTab) ?? NAV_ITEMS[0];

  return (
    <div
      className={`min-h-dvh w-full bg-backdrop text-ink transition-colors duration-100 ${
        flashlight.mode === 'led'
          ? 'md:bg-[radial-gradient(circle_at_50%_26%,rgba(245,166,35,0.12)_0%,#060709_54%)]'
          : ''
      }`}
    >
      {showSplash && <SplashScreen onDone={() => setShowSplash(false)} />}

      {/* Focused single-column native app canvas */}
      <div className="mx-auto flex min-h-dvh w-full max-w-[540px] flex-col bg-obsidian md:border-x md:border-hairline/80 md:shadow-[0_0_120px_rgba(0,0,0,0.85)]">
        {/* Compact native app top bar (non-sticky so only bottom dock is fixed) */}
        <header className="px-4 pt-[env(safe-area-inset-top)]">
          <div className="flex h-14 items-center justify-between gap-3">
            {activeTab === 'home' ? (
              <div className="inline-flex min-w-0 items-center gap-2.5">
                <img
                  src="/icon.svg"
                  alt=""
                  width={26}
                  height={26}
                  className="h-[26px] w-[26px] shrink-0 rounded-lg"
                />
                <span className="truncate font-display text-lg font-semibold tracking-tight text-ink">
                  Shake Flash
                </span>
              </div>
            ) : (
              <h1 className="truncate font-display text-xl font-semibold tracking-tight text-ink">
                {activeNav.headerTitle}
              </h1>
            )}

            <div className="flex shrink-0 items-center gap-2">
              {!pwa.isInstalled ? (
                <button
                  type="button"
                  onClick={() => void handleInstallClick()}
                  className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-xl bg-torch px-3 text-xs font-semibold whitespace-nowrap text-obsidian transition-colors hover:bg-torch-hover active:scale-[0.97]"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Install</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleOpenDarkStandby}
                  aria-label="Enter Dark Standby mode"
                  className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-hairline bg-surface text-ink transition-colors hover:bg-surface-raised active:scale-[0.96]"
                >
                  <Moon className="h-4 w-4 text-torch" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        </header>

        <OfflineBanner isOnline={isOnline} />

        <main className="flex flex-1 flex-col pb-[calc(5.25rem+env(safe-area-inset-bottom))]">
          <div key={activeTab} className="sf-view-enter flex flex-1 flex-col">
            {activeTab === 'home' && (
              <HomeView
                settings={settings}
                onUpdateSettings={updateSettings}
                flashlightMode={flashlight.mode}
                flashlightBusy={flashlight.busy}
                flashlightWarm={flashlight.isWarm}
                torchSupport={flashlight.torchSupport}
                cameraPermission={flashlight.cameraPermission}
                motionStatus={motionStatus}
                liveG={liveG}
                enginePhase={enginePhase}
                remainingSeconds={remainingSeconds}
                shakePulse={shakePulse}
                onToggleFlashlight={handleToggleFlashlight}
                onOpenDarkStandby={handleOpenDarkStandby}
                onOpenScreenLight={handleOpenScreenLight}
                onRequestLedAccess={() => void handleRequestLedAccess()}
                onRequestMotion={() => void handleRequestMotion()}
              />
            )}

            {activeTab === 'calibrate' && (
              <CalibrateView
                samplesRef={samplesRef}
                settings={settings}
                onUpdateSettings={updateSettings}
                motionStatus={motionStatus}
                liveG={liveG}
                peakG={peakG}
                enginePhase={enginePhase}
                onResetPeak={() => setPeakG(0)}
                onRequestMotion={() => void handleRequestMotion()}
                onSimulateBurst={handleSimulateBurst}
                events={events}
                onClearEvents={() => setEvents([])}
              />
            )}

            {activeTab === 'settings' && (
              <SettingsView
                settings={settings}
                onUpdateSettings={updateSettings}
                onResetSettings={resetSettings}
                highlightedSettingId={highlightedSettingId}
                flashlightWarm={flashlight.isWarm}
                cameraPermission={flashlight.cameraPermission}
                torchSupport={flashlight.torchSupport}
                motionStatus={motionStatus}
                wakeLock={wakeLock}
                pwa={pwa}
                onRequestLedAccess={() => void handleRequestLedAccess()}
                onRequestMotion={() => void handleRequestMotion()}
                onOpenDarkStandby={handleOpenDarkStandby}
                onOpenInstall={() => void handleInstallClick()}
              />
            )}

            {activeTab === 'search' && (
              <SearchView
                isOnline={isOnline}
                onOpenResult={handleOpenSearchResult}
                onQuickAction={handleQuickAction}
              />
            )}
          </div>
        </main>
      </div>

      {/* Fixed native app bottom navigation dock */}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex justify-center">
        <nav
          aria-label="Primary"
          className="pointer-events-auto w-full max-w-[540px] border-t border-hairline bg-obsidian/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:border-x md:border-hairline/80"
        >
          <div className="grid h-16 grid-cols-4 px-2">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => {
                    if (activeTab !== item.id) {
                      setActiveTab(item.id);
                      window.scrollTo({ top: 0 });
                    }
                  }}
                  className="flex cursor-pointer flex-col items-center justify-center gap-1 transition-colors"
                >
                  <span
                    aria-hidden="true"
                    className={`flex h-7 w-14 items-center justify-center rounded-full transition-colors duration-100 ${
                      active ? 'bg-torch/18 text-torch' : 'text-ink-subtle'
                    }`}
                  >
                    <Icon className="h-[19px] w-[19px]" strokeWidth={active ? 2.2 : 1.8} />
                  </span>
                  <span
                    className={`text-[11px] leading-none ${
                      active ? 'font-semibold text-ink' : 'font-medium text-ink-subtle'
                    }`}
                  >
                    {item.label}
                  </span>
                </button>
              );
            })}
          </div>
        </nav>
      </div>

      {/* Quiet toast banner (moves to top while Screen Light is active) */}
      {toast && (
        <div
          key={toast.id}
          role="status"
          aria-live="polite"
          className={`fixed inset-x-4 z-[60] mx-auto flex max-w-[492px] items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm shadow-xl ${
            flashlight.mode === 'screen'
              ? 'top-[calc(3.5rem+env(safe-area-inset-top))]'
              : 'bottom-[calc(4.75rem+env(safe-area-inset-bottom))]'
          } ${
            toast.tone === 'error'
              ? 'border-fault/45 bg-surface text-ink'
              : 'border-hairline-strong bg-surface-raised text-ink'
          }`}
        >
          <span>{toast.text}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss notice"
            className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-ink-muted hover:text-ink"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      <DarkStandbyOverlay
        open={darkStandbyOpen}
        flashlightMode={flashlight.mode}
        remainingSeconds={remainingSeconds}
        wakeLockSupported={wakeLock.supported}
        wakeLockActive={wakeLock.active}
        onExit={handleExitDarkStandby}
      />

      <ScreenLightOverlay
        open={flashlight.mode === 'screen'}
        tone={settings.screenLightTone}
        remainingSeconds={remainingSeconds}
        onToggleTone={() =>
          updateSettings({
            screenLightTone: settings.screenLightTone === 'daylight' ? 'warm' : 'daylight',
          })
        }
        onTurnOff={() => flashlight.turnOff()}
      />

      <InstallModal
        open={installModalOpen}
        pwa={pwa}
        onClose={() => setInstallModalOpen(false)}
        onInstalledToast={(msg) => showToast(msg)}
      />
    </div>
  );
}
