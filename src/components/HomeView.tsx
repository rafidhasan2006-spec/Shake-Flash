import { useRef } from 'react';
import { Flashlight, Leaf, Moon, Sun, Vibrate } from 'lucide-react';
import {
  AUTO_OFF_OPTIONS,
  formatCountdown,
  sensitivityLabel,
  sliderToThreshold,
  THRESHOLD_MAX_G,
  THRESHOLD_MIN_G,
  thresholdToSlider,
  type AppSettings,
} from '../lib/settings';
import type { EnginePhase } from '../lib/shakeEngine';
import type { MotionStatus } from '../lib/types';
import type { CameraPermissionState, FlashlightMode, TorchSupport } from '../lib/useFlashlight';

interface HomeViewProps {
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  flashlightMode: FlashlightMode;
  flashlightBusy: boolean;
  flashlightWarm: boolean;
  torchSupport: TorchSupport;
  cameraPermission: CameraPermissionState;
  motionStatus: MotionStatus;
  liveG: number;
  enginePhase: EnginePhase;
  remainingSeconds: number | null;
  shakePulse: boolean;
  onToggleFlashlight: () => void;
  onOpenDarkStandby: () => void;
  onOpenScreenLight: () => void;
  onRequestLedAccess: () => void;
  onRequestMotion: () => void;
}

const MAX_BAR_G = 4.4;

function ledAccessStatusText(
  perm: CameraPermissionState,
  support: TorchSupport,
  isWarm: boolean
): { label: string; tone: string } {
  if (perm === 'unsupported') return { label: 'Unsupported', tone: 'text-ink-subtle' };
  if (perm === 'denied') return { label: 'Denied', tone: 'text-fault' };
  if (perm === 'granted' && support === 'supported') {
    return isWarm
      ? { label: 'Instant ready', tone: 'text-nominal' }
      : { label: 'Ready · Rear LED', tone: 'text-nominal' };
  }
  if (perm === 'granted' && support === 'unsupported') {
    return { label: 'Screen light only', tone: 'text-ink-muted' };
  }
  if (perm === 'granted') return { label: 'Allowed', tone: 'text-nominal' };
  if (support === 'unsupported') return { label: 'No rear LED', tone: 'text-ink-muted' };
  return { label: 'Needs access', tone: 'text-torch' };
}

function motionStatusText(status: MotionStatus): { label: string; tone: string } {
  switch (status) {
    case 'listening':
      return { label: 'Listening', tone: 'text-nominal' };
    case 'waiting':
      return { label: 'Ready', tone: 'text-ink-muted' };
    case 'paused':
      return { label: 'Paused', tone: 'text-ink-subtle' };
    case 'needs-permission':
      return { label: 'Needs access', tone: 'text-torch' };
    case 'denied':
      return { label: 'Denied', tone: 'text-fault' };
    case 'unsupported':
      return { label: 'Unavailable', tone: 'text-ink-subtle' };
  }
}

export function HomeView({
  settings,
  onUpdateSettings,
  flashlightMode,
  flashlightBusy,
  flashlightWarm,
  torchSupport,
  cameraPermission,
  motionStatus,
  liveG,
  enginePhase,
  remainingSeconds,
  shakePulse,
  onToggleFlashlight,
  onOpenDarkStandby,
  onOpenScreenLight,
  onRequestLedAccess,
  onRequestMotion,
}: HomeViewProps) {
  const pointerDownAtRef = useRef(0);

  const isOn = flashlightMode !== 'off';
  const fillWidth = Math.min(260, Math.max(0, (liveG / MAX_BAR_G) * 260));
  const threshX = Math.min(258, Math.max(2, (settings.thresholdG / MAX_BAR_G) * 260));
  const aboveThreshold = liveG >= settings.thresholdG;

  const ledInfo = ledAccessStatusText(cameraPermission, torchSupport, flashlightWarm);
  const motInfo = motionStatusText(motionStatus);

  const heading =
    flashlightMode === 'led'
      ? 'Flashlight On'
      : flashlightMode === 'screen'
        ? 'Screen Light On'
        : flashlightBusy
          ? 'Starting…'
          : 'Flashlight Off';

  const modeCaption =
    flashlightMode === 'led'
      ? 'Rear LED · Shake twice to turn off'
      : flashlightMode === 'screen'
        ? settings.screenLightTone === 'warm'
          ? 'Screen light · Warm'
          : 'Screen light · Daylight'
        : !settings.detectionEnabled
          ? 'Tap to switch on'
          : flashlightWarm && settings.instantTorch
            ? 'Instant ready · shake twice'
            : 'Tap or shake twice';

  // Trigger immediately on touch/mouse press for zero release lag; guard against duplicate click.
  const handleTorchPointerDown = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    pointerDownAtRef.current = performance.now();
    onToggleFlashlight();
  };

  const handleTorchClick = () => {
    if (performance.now() - pointerDownAtRef.current < 450) return;
    onToggleFlashlight();
  };

  return (
    <section aria-label="Flashlight home" className="flex flex-1 flex-col gap-5 px-4 pt-3 pb-4">
      {/* Hero tactile torch stage */}
      <div className="flex flex-1 flex-col items-center justify-center py-2 text-center">
        <div className="relative flex h-60 w-60 items-center justify-center">
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute -inset-6 rounded-full bg-[radial-gradient(circle,rgba(245,166,35,0.34)_0%,rgba(245,166,35,0.1)_44%,transparent_72%)] transition-opacity duration-75 ${
              isOn ? 'opacity-100' : 'opacity-0'
            }`}
          />

          {/* Machined outer ring housing */}
          <div
            className={`relative flex h-52 w-52 items-center justify-center rounded-full border p-3.5 transition-colors duration-75 ${
              isOn
                ? 'border-torch/45 bg-torch/10'
                : 'border-hairline bg-surface/65 shadow-[inset_0_2px_12px_rgba(0,0,0,0.55)]'
            }`}
          >
            <button
              type="button"
              aria-pressed={isOn}
              aria-busy={flashlightBusy}
              aria-label={isOn ? 'Turn flashlight off' : 'Turn flashlight on'}
              onPointerDown={handleTorchPointerDown}
              onClick={handleTorchClick}
              className={`relative flex h-full w-full cursor-pointer flex-col items-center justify-center gap-1.5 rounded-full border transition-[background-color,border-color,box-shadow,transform] duration-75 active:scale-[0.95] ${
                shakePulse ? 'animate-phone-shake' : ''
              } ${
                isOn
                  ? 'border-torch bg-torch text-obsidian shadow-[0_0_48px_-6px_rgba(245,166,35,0.75)]'
                  : 'border-hairline-strong bg-surface-raised text-ink shadow-[0_10px_28px_rgba(0,0,0,0.5),inset_0_1px_0_rgba(255,255,255,0.06)] hover:border-ink-subtle'
              }`}
            >
              <Flashlight
                className={`h-10 w-10 transition-colors duration-75 ${
                  isOn ? 'text-obsidian' : 'text-torch'
                }`}
                strokeWidth={2.1}
                aria-hidden="true"
              />
              <span className="font-display text-xs font-bold tracking-[0.2em] uppercase">
                {isOn ? 'ON' : flashlightBusy ? 'WAIT' : 'OFF'}
              </span>
            </button>
          </div>
        </div>

        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-ink">{heading}</h1>

        <p className="mt-1 text-xs text-ink-muted">
          <span>{modeCaption}</span>
          {isOn && remainingSeconds !== null && (
            <>
              <span aria-hidden="true" className="mx-1.5 text-ink-subtle">
                ·
              </span>
              <span className="font-mono text-torch tabular-nums">
                {formatCountdown(remainingSeconds)}
              </span>
            </>
          )}
        </p>

        {/* 2-segment live double-shake step bar */}
        <div aria-hidden="true" className="mt-3 flex items-center justify-center gap-2">
          {[1, 2].map((step) => {
            const colorClass =
              enginePhase === 'cooldown'
                ? 'bg-sky-300/75'
                : enginePhase === 'shake_1' && step === 1
                  ? 'bg-torch'
                  : 'bg-hairline';
            return (
              <span
                key={step}
                className={`h-1 w-10 rounded-full transition-colors duration-75 ${colorClass}`}
              />
            );
          })}
        </div>

        {/* Compact live motion bar */}
        <div className="mt-3 w-full max-w-[260px]">
          <svg
            viewBox="0 0 260 10"
            className="h-2.5 w-full overflow-visible"
            role="img"
            aria-label={`Live shake force ${liveG.toFixed(2)} g against ${settings.thresholdG.toFixed(1)} g threshold`}
          >
            <rect x={0} y={3} width={260} height={4} rx={2} fill="#181B21" />
            <rect
              x={0}
              y={3}
              width={fillWidth}
              height={4}
              rx={2}
              fill={aboveThreshold ? '#F5A623' : '#8E97A8'}
            />
            <rect x={threshX - 1} y={0} width={2} height={10} rx={1} fill="#F5A623" />
          </svg>
          <div className="mt-1 flex items-center justify-between font-mono text-[11px] text-ink-subtle tabular-nums">
            <span>{liveG.toFixed(2)} g</span>
            <span>Trigger {settings.thresholdG.toFixed(1)} g</span>
          </div>
        </div>
      </div>

      {/* Native 2x2 quick-settings tile grid (100% flashlight-focused) */}
      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          role="switch"
          aria-checked={settings.detectionEnabled}
          onClick={() => onUpdateSettings({ detectionEnabled: !settings.detectionEnabled })}
          className={`flex min-h-[82px] cursor-pointer flex-col justify-between rounded-[20px] border p-4 text-left transition-all duration-100 active:scale-[0.98] ${
            settings.detectionEnabled
              ? 'border-torch/45 bg-[#241C10] text-ink'
              : 'border-hairline bg-surface text-ink-muted hover:bg-surface-raised'
          }`}
        >
          <Vibrate
            className={`h-5 w-5 ${settings.detectionEnabled ? 'text-torch' : 'text-ink-subtle'}`}
            aria-hidden="true"
          />
          <div>
            <p className="text-sm font-semibold leading-tight text-ink">Shake Detect</p>
            <p className="mt-0.5 text-xs text-ink-muted">
              {settings.detectionEnabled ? 'Instant 2× · 0 ms' : 'Off'}
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={onOpenDarkStandby}
          className="flex min-h-[82px] cursor-pointer flex-col justify-between rounded-[20px] border border-hairline bg-surface p-4 text-left transition-all duration-100 hover:bg-surface-raised active:scale-[0.98]"
        >
          <Moon className="h-5 w-5 text-torch" aria-hidden="true" />
          <div>
            <p className="text-sm font-semibold leading-tight text-ink">Dark Standby</p>
            <p className="mt-0.5 text-xs text-ink-muted">Black screen · 2× live</p>
          </div>
        </button>

        <button
          type="button"
          onClick={onOpenScreenLight}
          className={`flex min-h-[82px] cursor-pointer flex-col justify-between rounded-[20px] border p-4 text-left transition-all duration-100 active:scale-[0.98] ${
            flashlightMode === 'screen'
              ? 'border-torch/45 bg-[#241C10]'
              : 'border-hairline bg-surface hover:bg-surface-raised'
          }`}
        >
          <Sun
            className={`h-5 w-5 ${flashlightMode === 'screen' ? 'text-torch' : 'text-ink-muted'}`}
            aria-hidden="true"
          />
          <div>
            <p className="text-sm font-semibold leading-tight text-ink">Screen Light</p>
            <p className="mt-0.5 text-xs text-ink-muted">
              {settings.screenLightTone === 'warm' ? 'Warm lamp' : 'Daylight lamp'}
            </p>
          </div>
        </button>

        <button
          type="button"
          role="switch"
          aria-checked={settings.batteryFriendly}
          onClick={() => onUpdateSettings({ batteryFriendly: !settings.batteryFriendly })}
          className={`flex min-h-[82px] cursor-pointer flex-col justify-between rounded-[20px] border p-4 text-left transition-all duration-100 active:scale-[0.98] ${
            settings.batteryFriendly
              ? 'border-nominal/35 bg-[#10201A]'
              : 'border-hairline bg-surface hover:bg-surface-raised'
          }`}
        >
          <Leaf
            className={`h-5 w-5 ${settings.batteryFriendly ? 'text-nominal' : 'text-ink-subtle'}`}
            aria-hidden="true"
          />
          <div>
            <p className="text-sm font-semibold leading-tight text-ink">Battery Mode</p>
            <p className="mt-0.5 text-xs text-ink-muted">
              {settings.batteryFriendly
                ? 'Eco · 90s warm'
                : settings.keepScreenAwake
                  ? 'Always warm · awake'
                  : 'Always warm'}
            </p>
          </div>
        </button>
      </div>

      {/* Grouped sensitivity, auto-off & permissions sheet */}
      <div className="divide-y divide-hairline overflow-hidden rounded-[20px] border border-hairline bg-surface">
        <div className="px-4 py-3.5">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="home-sensitivity" className="text-sm font-medium text-ink">
              Shake Sensitivity
            </label>
            <span className="font-mono text-xs text-ink-muted tabular-nums">
              {sensitivityLabel(settings.thresholdG)} · {settings.thresholdG.toFixed(1)} g
            </span>
          </div>
          <div className="mt-3">
            <input
              id="home-sensitivity"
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
            <span>Firm</span>
            <span>Light</span>
          </div>
        </div>

        <div className="px-4 py-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-medium text-ink">Auto-Off</span>
            <span className="text-xs text-ink-subtle">
              {settings.autoOffMinutes === 0 ? 'Never' : `${settings.autoOffMinutes} min`}
            </span>
          </div>
          <div
            role="radiogroup"
            aria-label="Flashlight auto-off timer"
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
                  className={`min-h-8 cursor-pointer rounded-lg text-xs font-medium transition-colors duration-100 ${
                    active ? 'bg-surface-raised text-torch' : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {minutes === 0 ? 'Off' : `${minutes}m`}
                </button>
              );
            })}
          </div>
        </div>

        <div className="px-4 py-3.5">
          <h2 className="text-[11px] font-medium tracking-wider text-ink-subtle uppercase">
            Permissions
          </h2>
          <div className="mt-2.5 divide-y divide-hairline/70">
            <div className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0">
              <div className="min-w-0">
                <p className="text-sm text-ink">Flashlight LED Access</p>
                <p className={`text-xs ${ledInfo.tone}`}>{ledInfo.label}</p>
              </div>
              {cameraPermission === 'prompt' || cameraPermission === 'denied' ? (
                <button
                  type="button"
                  onClick={onRequestLedAccess}
                  className="min-h-8 shrink-0 cursor-pointer rounded-lg border border-hairline-strong px-3 text-xs font-medium text-ink transition-colors hover:bg-surface-raised"
                >
                  {cameraPermission === 'denied' ? 'Retry' : 'Allow'}
                </button>
              ) : cameraPermission === 'granted' && torchSupport === 'unknown' ? (
                <button
                  type="button"
                  onClick={onRequestLedAccess}
                  className="min-h-8 shrink-0 cursor-pointer rounded-lg border border-hairline px-3 text-xs font-medium text-ink-muted transition-colors hover:bg-surface-raised hover:text-ink"
                >
                  Check
                </button>
              ) : null}
            </div>

            <div className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0">
              <div className="min-w-0">
                <p className="text-sm text-ink">Motion Sensor</p>
                <p className={`text-xs ${motInfo.tone}`}>{motInfo.label}</p>
              </div>
              {(motionStatus === 'needs-permission' || motionStatus === 'paused') && (
                <button
                  type="button"
                  onClick={onRequestMotion}
                  className="min-h-8 shrink-0 cursor-pointer rounded-lg border border-hairline-strong px-3 text-xs font-medium text-ink transition-colors hover:bg-surface-raised"
                >
                  Enable
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      <p className="pt-1 text-center text-[11px] text-ink-subtle">
        Shake Flash · Made by Rafid Hasan, KUET
      </p>
    </section>
  );
}
