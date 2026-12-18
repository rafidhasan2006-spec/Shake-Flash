import { useEffect, useState } from 'react';
import { Download, Moon, RotateCcw, Volume2 } from 'lucide-react';
import {
  AUTO_OFF_OPTIONS,
  sensitivityLabel,
  sliderToThreshold,
  THRESHOLD_MAX_G,
  THRESHOLD_MIN_G,
  thresholdToSlider,
  type AppSettings,
} from '../lib/settings';
import { playToggleCue } from '../lib/soundCue';
import type { MotionStatus } from '../lib/types';
import type { CameraPermissionState, TorchSupport } from '../lib/useFlashlight';
import type { PWAInstallState } from '../lib/usePWAInstall';
import type { WakeLockState } from '../lib/useWakeLock';
import { ToggleSwitch } from './ToggleSwitch';

interface SettingsViewProps {
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onResetSettings: () => void;
  highlightedSettingId: string | null;
  flashlightWarm: boolean;
  cameraPermission: CameraPermissionState;
  torchSupport: TorchSupport;
  motionStatus: MotionStatus;
  wakeLock: WakeLockState;
  pwa: PWAInstallState;
  onRequestLedAccess: () => void;
  onRequestMotion: () => void;
  onOpenDarkStandby: () => void;
  onOpenInstall: () => void;
}

export function SettingsView({
  settings,
  onUpdateSettings,
  onResetSettings,
  highlightedSettingId,
  flashlightWarm,
  cameraPermission,
  torchSupport,
  motionStatus,
  wakeLock,
  pwa,
  onRequestLedAccess,
  onRequestMotion,
  onOpenDarkStandby,
  onOpenInstall,
}: SettingsViewProps) {
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    if (!highlightedSettingId) return;
    const el = document.getElementById(highlightedSettingId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [highlightedSettingId]);

  const rowHighlight = (id: string) =>
    highlightedSettingId === id
      ? 'bg-torch-soft ring-1 ring-inset ring-torch/60 transition-colors duration-300'
      : 'transition-colors duration-300';

  const vibrateSupported =
    typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';

  return (
    <section aria-label="App settings" className="space-y-6 px-4 pt-2 pb-4">
      <p className="text-xs text-ink-muted">
        Preferences save automatically on this device and work offline.
      </p>

      {/* Speed & torch */}
      <div className="space-y-2">
        <h2 className="px-1 text-[11px] font-medium tracking-wider text-ink-subtle uppercase">
          Speed &amp; torch
        </h2>
        <div className="divide-y divide-hairline overflow-hidden rounded-[20px] border border-hairline bg-surface">
          <div
            id="setting-instant-torch"
            className={`scroll-mt-16 flex items-center justify-between gap-4 px-4 py-3.5 ${rowHighlight('setting-instant-torch')}`}
          >
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <label htmlFor="set-instant-torch" className="text-sm font-medium text-ink">
                  Instant Torch Standby
                </label>
                {flashlightWarm && (
                  <span className="text-[11px] font-medium text-nominal">Armed</span>
                )}
              </div>
              <p className="mt-0.5 text-xs leading-relaxed text-ink-muted">
                Keeps the rear LED flash link warm while the app is open (and wakes it on shake #1)
                so double-shake ON/OFF toggles in milliseconds. Releases automatically when you
                leave the app.
              </p>
            </div>
            <ToggleSwitch
              id="set-instant-torch"
              checked={settings.instantTorch}
              onChange={(checked) => onUpdateSettings({ instantTorch: checked })}
              label="Enable instant torch standby"
            />
          </div>
        </div>
      </div>

      {/* Double-shake timing */}
      <div className="space-y-2">
        <h2 className="px-1 text-[11px] font-medium tracking-wider text-ink-subtle uppercase">
          Double-shake timing · 0 ms trigger
        </h2>
        <div className="divide-y divide-hairline overflow-hidden rounded-[20px] border border-hairline bg-surface">
          <div
            id="setting-sensitivity"
            className={`scroll-mt-16 px-4 py-3.5 ${rowHighlight('setting-sensitivity')}`}
          >
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="set-sensitivity-input" className="text-sm font-medium text-ink">
                Shake Sensitivity
              </label>
              <span className="font-mono text-xs text-torch tabular-nums">
                {sensitivityLabel(settings.thresholdG)} · {settings.thresholdG.toFixed(1)} g
              </span>
            </div>
            <p className="mt-0.5 text-xs text-ink-muted">
              Left prevents accidental triggers while walking; right responds to lighter flicks.
            </p>
            <div className="mt-3">
              <input
                id="set-sensitivity-input"
                type="range"
                min={THRESHOLD_MIN_G}
                max={THRESHOLD_MAX_G}
                step={0.1}
                value={thresholdToSlider(settings.thresholdG)}
                onChange={(e) =>
                  onUpdateSettings({ thresholdG: sliderToThreshold(parseFloat(e.target.value)) })
                }
                aria-valuetext={`${sensitivityLabel(settings.thresholdG)}, ${settings.thresholdG.toFixed(1)} g`}
                className="sf-slider"
              />
            </div>
            <div className="mt-1.5 flex items-center justify-between text-[11px] text-ink-subtle">
              <span>Firm (3.6 g)</span>
              <span>Default 2.2 g</span>
              <span>Light (1.4 g)</span>
            </div>
          </div>

          <div
            id="setting-gesture-window"
            className={`scroll-mt-16 px-4 py-3.5 ${rowHighlight('setting-gesture-window')}`}
          >
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="set-gesture-window-input" className="text-sm font-medium text-ink">
                Double-Shake Window
              </label>
              <span className="font-mono text-xs text-ink-muted tabular-nums">
                {settings.gestureWindowMs} ms
              </span>
            </div>
            <p className="mt-0.5 text-xs text-ink-muted">
              Max gap between shake #1 and shake #2. The flashlight switches immediately the instant
              shake #2 lands.
            </p>
            <div className="mt-3">
              <input
                id="set-gesture-window-input"
                type="range"
                min={300}
                max={850}
                step={10}
                value={settings.gestureWindowMs}
                onChange={(e) => onUpdateSettings({ gestureWindowMs: Number(e.target.value) })}
                className="sf-slider"
              />
            </div>
            <div className="mt-1.5 flex items-center justify-between text-[11px] text-ink-subtle">
              <span>300 ms</span>
              <span>Default 520 ms</span>
              <span>850 ms</span>
            </div>
          </div>

          <div
            id="setting-cooldown"
            className={`scroll-mt-16 px-4 py-3.5 ${rowHighlight('setting-cooldown')}`}
          >
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="set-cooldown-input" className="text-sm font-medium text-ink">
                Post-Toggle Cooldown
              </label>
              <span className="font-mono text-xs text-ink-muted tabular-nums">
                {settings.cooldownMs} ms
              </span>
            </div>
            <p className="mt-0.5 text-xs text-ink-muted">
              Brief lockout after toggling so rebound motion or extra shakes never flip the light
              right back.
            </p>
            <div className="mt-3">
              <input
                id="set-cooldown-input"
                type="range"
                min={250}
                max={1800}
                step={50}
                value={settings.cooldownMs}
                onChange={(e) => onUpdateSettings({ cooldownMs: Number(e.target.value) })}
                className="sf-slider"
              />
            </div>
            <div className="mt-1.5 flex items-center justify-between text-[11px] text-ink-subtle">
              <span>250 ms</span>
              <span>Default 450 ms</span>
              <span>1800 ms</span>
            </div>
          </div>

          <div
            id="setting-debounce"
            className={`scroll-mt-16 px-4 py-3.5 ${rowHighlight('setting-debounce')}`}
          >
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="set-debounce-input" className="text-sm font-medium text-ink">
                Debounce (Peak Slop)
              </label>
              <span className="font-mono text-xs text-ink-muted tabular-nums">
                {settings.shakeSlopMs} ms
              </span>
            </div>
            <p className="mt-0.5 text-xs text-ink-muted">
              Minimum gap between counted peaks so one sharp bump is never counted twice.
            </p>
            <div className="mt-3">
              <input
                id="set-debounce-input"
                type="range"
                min={80}
                max={260}
                step={10}
                value={settings.shakeSlopMs}
                onChange={(e) => onUpdateSettings({ shakeSlopMs: Number(e.target.value) })}
                className="sf-slider"
              />
            </div>
            <div className="mt-1.5 flex items-center justify-between text-[11px] text-ink-subtle">
              <span>80 ms</span>
              <span>Default 120 ms</span>
              <span>260 ms</span>
            </div>
          </div>
        </div>
      </div>

      {/* Gesture & feedback */}
      <div className="space-y-2">
        <h2 className="px-1 text-[11px] font-medium tracking-wider text-ink-subtle uppercase">
          Gesture &amp; feedback
        </h2>
        <div className="divide-y divide-hairline overflow-hidden rounded-[20px] border border-hairline bg-surface">
          <div
            id="setting-actions"
            className={`scroll-mt-16 flex items-center justify-between gap-4 px-4 py-3.5 ${rowHighlight('setting-actions')}`}
          >
            <div>
              <label htmlFor="set-double-enabled" className="text-sm font-medium text-ink">
                Double-Shake Flashlight
              </label>
              <p className="mt-0.5 text-xs text-ink-muted">
                Shake twice to turn the flashlight ON, shake twice again to turn it OFF.
              </p>
            </div>
            <ToggleSwitch
              id="set-double-enabled"
              checked={settings.detectionEnabled}
              onChange={(checked) => onUpdateSettings({ detectionEnabled: checked })}
              label="Enable double-shake flashlight"
            />
          </div>

          <div
            id="setting-screen-light"
            className={`scroll-mt-16 space-y-3.5 px-4 py-3.5 ${rowHighlight('setting-screen-light')}`}
          >
            <div className="flex items-center justify-between gap-4">
              <div>
                <label htmlFor="set-screen-fallback" className="text-sm font-medium text-ink">
                  Screen Light Fallback
                </label>
                <p className="mt-0.5 text-xs text-ink-muted">
                  Use a bright full-screen lamp automatically if the rear LED is unavailable.
                </p>
              </div>
              <ToggleSwitch
                id="set-screen-fallback"
                checked={settings.screenLightFallback}
                onChange={(checked) => onUpdateSettings({ screenLightFallback: checked })}
                label="Enable screen light fallback"
              />
            </div>

            <div className="flex items-center justify-between gap-4">
              <span className="text-xs text-ink-muted">Screen light tone</span>
              <div
                role="radiogroup"
                aria-label="Screen light color tone"
                className="grid w-44 grid-cols-2 gap-1 rounded-xl border border-hairline bg-obsidian p-1"
              >
                {(
                  [
                    { value: 'daylight', label: 'Daylight' },
                    { value: 'warm', label: 'Warm' },
                  ] as const
                ).map((opt) => {
                  const active = settings.screenLightTone === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => onUpdateSettings({ screenLightTone: opt.value })}
                      className={`min-h-8 cursor-pointer rounded-lg text-xs font-medium transition-colors ${
                        active ? 'bg-surface-raised text-torch' : 'text-ink-muted hover:text-ink'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div
            id="setting-auto-off"
            className={`scroll-mt-16 px-4 py-3.5 ${rowHighlight('setting-auto-off')}`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium text-ink">Auto-Off Timer</span>
              <span className="text-xs text-ink-subtle">
                {settings.autoOffMinutes === 0 ? 'Never' : `After ${settings.autoOffMinutes} min`}
              </span>
            </div>
            <div
              role="radiogroup"
              aria-label="Auto-off timer duration"
              className="mt-2.5 grid grid-cols-5 gap-1 rounded-xl border border-hairline bg-obsidian p-1"
            >
              {AUTO_OFF_OPTIONS.map((minutes) => {
                const active = settings.autoOffMinutes === minutes;
                return (
                  <button
                    key={minutes}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => onUpdateSettings({ autoOffMinutes: minutes })}
                    className={`min-h-8 cursor-pointer rounded-lg text-xs font-medium transition-colors ${
                      active ? 'bg-surface-raised text-torch' : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    {minutes === 0 ? 'Off' : `${minutes}m`}
                  </button>
                );
              })}
            </div>
          </div>

          <div
            id="setting-feedback"
            className={`scroll-mt-16 divide-y divide-hairline/70 ${rowHighlight('setting-feedback')}`}
          >
            <div className="flex items-center justify-between gap-4 px-4 py-3.5">
              <div>
                <label htmlFor="set-haptic" className="text-sm font-medium text-ink">
                  Haptic Vibration
                </label>
                <p className="mt-0.5 text-xs text-ink-muted">
                  {vibrateSupported
                    ? 'Crisp vibration pulse on taps and double-shake toggles.'
                    : 'Not supported by this browser.'}
                </p>
              </div>
              <ToggleSwitch
                id="set-haptic"
                checked={settings.hapticEnabled}
                onChange={(checked) => onUpdateSettings({ hapticEnabled: checked })}
                label="Enable haptic vibration feedback"
                disabled={!vibrateSupported}
              />
            </div>

            <div className="flex items-center justify-between gap-4 px-4 py-3.5">
              <div>
                <label htmlFor="set-sound" className="text-sm font-medium text-ink">
                  Sound Cue
                </label>
                <p className="mt-0.5 text-xs text-ink-muted">
                  Subtle click sound when double shake toggles the flashlight ON or OFF.
                </p>
              </div>
              <div className="flex items-center gap-2">
                {settings.soundCueEnabled && (
                  <button
                    type="button"
                    onClick={() => playToggleCue(true)}
                    aria-label="Preview sound cue"
                    className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-hairline-strong text-ink-muted hover:bg-surface-raised hover:text-ink"
                  >
                    <Volume2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
                <ToggleSwitch
                  id="set-sound"
                  checked={settings.soundCueEnabled}
                  onChange={(checked) => {
                    onUpdateSettings({ soundCueEnabled: checked });
                    if (checked) playToggleCue(true);
                  }}
                  label="Enable sound cue feedback"
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Battery & screen */}
      <div className="space-y-2">
        <h2 className="px-1 text-[11px] font-medium tracking-wider text-ink-subtle uppercase">
          Battery &amp; screen
        </h2>
        <div
          id="setting-battery"
          className={`scroll-mt-16 divide-y divide-hairline overflow-hidden rounded-[20px] border border-hairline bg-surface ${rowHighlight('setting-battery')}`}
        >
          <div className="flex items-center justify-between gap-3 px-4 py-3.5">
            <div className="min-w-0">
              <p className="text-sm font-medium text-ink">Dark Standby Mode</p>
              <p className="mt-0.5 text-xs text-ink-muted">
                Pure black screen (OLED pixels off) that ignores single touches while keeping
                instant double-shake live. Double-tap to wake.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenDarkStandby}
              className="inline-flex min-h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-hairline-strong px-3 text-xs font-medium text-ink hover:bg-surface-raised"
            >
              <Moon className="h-3.5 w-3.5 text-torch" aria-hidden="true" />
              <span>Start</span>
            </button>
          </div>

          <div className="flex items-center justify-between gap-4 px-4 py-3.5">
            <div>
              <label htmlFor="set-battery-friendly" className="text-sm font-medium text-ink">
                Battery-Friendly Mode
              </label>
              <p className="mt-0.5 text-xs text-ink-muted">
                Slightly lower sensor sampling, 90 s idle warm standby, and wake lock off.
              </p>
            </div>
            <ToggleSwitch
              id="set-battery-friendly"
              checked={settings.batteryFriendly}
              onChange={(checked) => onUpdateSettings({ batteryFriendly: checked })}
              label="Enable battery-friendly mode"
            />
          </div>

          <div className="flex items-center justify-between gap-4 px-4 py-3.5">
            <div>
              <label htmlFor="set-wake-lock" className="text-sm font-medium text-ink">
                Keep Screen Awake
              </label>
              <p className="mt-0.5 text-xs text-ink-muted">
                {!wakeLock.supported
                  ? 'Screen Wake Lock is not supported by this browser.'
                  : settings.keepScreenAwake && wakeLock.active
                    ? 'Active — screen stays awake while Shake Flash is visible.'
                    : 'Prevents the display from sleeping so double shake stays ready.'}
              </p>
            </div>
            <ToggleSwitch
              id="set-wake-lock"
              checked={settings.keepScreenAwake}
              onChange={(checked) => onUpdateSettings({ keepScreenAwake: checked })}
              label="Keep screen awake while listening"
              disabled={!wakeLock.supported}
            />
          </div>

          <p className="bg-obsidian/50 px-4 py-3 text-xs leading-relaxed text-ink-muted">
            Hardware lock-screen note: Android Chrome and iPhone Safari always pause motion sensors
            when you press the physical power button to lock the screen, even for installed web
            apps. Use <span className="text-ink">Dark Standby</span> whenever you want a black
            screen with instant double-shake ready. True shake detection while hardware-locked
            requires installing the native Android APK (included in this project with screen-off
            detection; compile it in Android Studio or GitHub Actions).
          </p>
        </div>
      </div>

      {/* Permissions & install */}
      <div className="space-y-2">
        <h2 className="px-1 text-[11px] font-medium tracking-wider text-ink-subtle uppercase">
          Permissions &amp; device
        </h2>
        <div
          id="setting-permissions"
          className={`scroll-mt-16 divide-y divide-hairline overflow-hidden rounded-[20px] border border-hairline bg-surface ${rowHighlight('setting-permissions')}`}
        >
          <div className="flex items-center justify-between gap-3 px-4 py-3.5">
            <div className="min-w-0">
              <p className="text-sm font-medium text-ink">Flashlight LED Access</p>
              <p className="mt-0.5 text-xs text-ink-muted">
                {cameraPermission} ·{' '}
                {torchSupport === 'supported'
                  ? flashlightWarm
                    ? 'rear LED armed'
                    : 'rear LED ready'
                  : torchSupport === 'unsupported'
                    ? 'unavailable (Screen Light)'
                    : 'not checked yet'}
                . Browser uses camera permission strictly to drive the rear LED flash.
              </p>
            </div>
            {cameraPermission !== 'unsupported' && (
              <button
                type="button"
                onClick={onRequestLedAccess}
                className="min-h-8 shrink-0 cursor-pointer rounded-lg border border-hairline-strong px-3 text-xs font-medium text-ink hover:bg-surface-raised"
              >
                {cameraPermission === 'granted' ? 'Check LED' : 'Allow'}
              </button>
            )}
          </div>

          <div className="flex items-center justify-between gap-3 px-4 py-3.5">
            <div className="min-w-0">
              <p className="text-sm font-medium text-ink">Motion Sensor</p>
              <p className="mt-0.5 text-xs text-ink-muted">
                {motionStatus === 'listening'
                  ? 'Receiving live samples'
                  : motionStatus === 'waiting'
                    ? 'Ready'
                    : motionStatus === 'needs-permission'
                      ? 'Tap Enable to allow access'
                      : motionStatus}
              </p>
            </div>
            {(motionStatus === 'needs-permission' || motionStatus === 'paused') && (
              <button
                type="button"
                onClick={onRequestMotion}
                className="min-h-8 shrink-0 cursor-pointer rounded-lg border border-hairline-strong px-3 text-xs font-medium text-ink hover:bg-surface-raised"
              >
                Enable
              </button>
            )}
          </div>

          <div className="flex items-center justify-between gap-3 px-4 py-3.5">
            <div className="min-w-0">
              <p className="text-sm font-medium text-ink">Home Screen App</p>
              <p className="mt-0.5 text-xs text-ink-muted">
                {pwa.isInstalled
                  ? 'Installed in standalone mode.'
                  : 'Install for full-screen launch and offline use.'}
              </p>
            </div>
            {!pwa.isInstalled && (
              <button
                type="button"
                onClick={onOpenInstall}
                className="inline-flex min-h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg bg-torch px-3 text-xs font-semibold text-obsidian hover:bg-torch-hover"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Install</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* About */}
      <div className="space-y-2">
        <h2 className="px-1 text-[11px] font-medium tracking-wider text-ink-subtle uppercase">
          About
        </h2>
        <div
          id="setting-about"
          className={`scroll-mt-16 space-y-2.5 rounded-[20px] border border-hairline bg-surface px-4 py-4 text-xs leading-relaxed text-ink-muted ${rowHighlight('setting-about')}`}
        >
          <div className="flex items-center gap-3 pb-1">
            <img
              src="/pwa-192x192.png"
              alt=""
              width={40}
              height={40}
              className="h-10 w-10 rounded-xl border border-hairline"
            />
            <div>
              <p className="font-display text-sm font-semibold text-ink">Shake Flash</p>
              <p className="text-xs font-medium text-torch">Made by Rafid Hasan, KUET</p>
            </div>
          </div>
          <p>
            Ad-free, offline-ready instant flashlight app. Double shake toggles the flashlight ON
            and OFF with zero commit delay — no camera-launching gestures or unnecessary
            permissions.
          </p>
        </div>
      </div>

      {/* Reset */}
      <div
        id="setting-reset"
        className={`scroll-mt-16 flex flex-col gap-3 rounded-[20px] border border-hairline bg-surface px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between ${rowHighlight('setting-reset')}`}
      >
        <div>
          <p className="text-sm font-medium text-ink">Reset all settings</p>
          <p className="mt-0.5 text-xs text-ink-muted">
            Restore 2.2 g sensitivity, instant defaults, and Instant Torch Standby.
          </p>
        </div>

        {confirmReset ? (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setConfirmReset(false)}
              className="min-h-9 cursor-pointer rounded-xl border border-hairline-strong px-3.5 text-xs font-medium text-ink-muted hover:bg-surface-raised hover:text-ink"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                onResetSettings();
                setConfirmReset(false);
              }}
              className="min-h-9 cursor-pointer rounded-xl bg-fault px-3.5 text-xs font-semibold text-obsidian hover:opacity-90"
            >
              Confirm
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmReset(true)}
            className="inline-flex min-h-9 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-hairline-strong px-3.5 text-xs font-medium text-ink hover:border-fault/60 hover:text-fault"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Reset defaults</span>
          </button>
        )}
      </div>
    </section>
  );
}
