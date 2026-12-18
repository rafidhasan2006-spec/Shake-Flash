import { useState, type RefObject } from 'react';
import { Check, Play, RotateCcw, X } from 'lucide-react';
import {
  sensitivityLabel,
  sliderToThreshold,
  THRESHOLD_MAX_G,
  THRESHOLD_MIN_G,
  thresholdToSlider,
  type AppSettings,
} from '../lib/settings';
import {
  runAllVerificationScenarios,
  type EnginePhase,
  type VerificationResult,
} from '../lib/shakeEngine';
import type { GestureLogEntry, MotionStatus } from '../lib/types';
import { AccelerometerCanvas, type WaveSample } from './AccelerometerCanvas';

interface CalibrateViewProps {
  samplesRef: RefObject<WaveSample[]>;
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  motionStatus: MotionStatus;
  liveG: number;
  peakG: number;
  enginePhase: EnginePhase;
  onResetPeak: () => void;
  onRequestMotion: () => void;
  onSimulateBurst: (count: 1 | 2 | 3 | 4, forceG: number) => void;
  events: GestureLogEntry[];
  onClearEvents: () => void;
}

const TEST_FORCES = [
  { label: 'Light', value: 1.9 },
  { label: 'Normal', value: 2.9 },
  { label: 'Firm', value: 3.7 },
] as const;

function phaseLabel(phase: EnginePhase): { text: string; tone: string } {
  switch (phase) {
    case 'shake_1':
      return { text: 'Shake 1', tone: 'text-torch' };
    case 'cooldown':
      return { text: 'Cooldown', tone: 'text-sky-300' };
    default:
      return { text: 'Idle', tone: 'text-ink-muted' };
  }
}

export function CalibrateView({
  samplesRef,
  settings,
  onUpdateSettings,
  motionStatus,
  liveG,
  peakG,
  enginePhase,
  onResetPeak,
  onRequestMotion,
  onSimulateBurst,
  events,
  onClearEvents,
}: CalibrateViewProps) {
  const [testForceG, setTestForceG] = useState<number>(2.9);
  const [checks, setChecks] = useState<VerificationResult[]>(() => runAllVerificationScenarios());
  const [lastCheckedAt, setLastCheckedAt] = useState<string | null>(null);

  const passedCount = checks.filter((c) => c.passed).length;
  const phase = phaseLabel(enginePhase);

  const handleRunChecks = () => {
    setChecks(runAllVerificationScenarios());
    setLastCheckedAt(
      new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    );
  };

  return (
    <section
      aria-label="Calibrate and test double-shake detection"
      className="space-y-4 px-4 pt-2 pb-4"
    >
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs leading-relaxed text-ink-muted">
          Watch live accelerometer spikes against your threshold. Shake #2 toggles the flashlight
          instantly (0 ms wait).
        </p>
        {motionStatus === 'needs-permission' && (
          <button
            type="button"
            onClick={onRequestMotion}
            className="inline-flex min-h-9 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-torch px-3 text-xs font-semibold text-obsidian transition-colors hover:bg-torch-hover"
          >
            Enable
          </button>
        )}
        {motionStatus === 'paused' && (
          <button
            type="button"
            onClick={() => onUpdateSettings({ detectionEnabled: true })}
            className="inline-flex min-h-9 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-hairline-strong bg-surface px-3 text-xs font-medium text-ink"
          >
            Resume
          </button>
        )}
      </div>

      {/* Live accelerometer waveform */}
      <div className="rounded-[20px] border border-hairline bg-surface p-4">
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-1 text-[11px] text-ink-subtle">
          <span className="text-ink-muted">
            {motionStatus === 'listening'
              ? 'Live accelerometer'
              : motionStatus === 'waiting'
                ? 'Ready — shake or send a test pulse'
                : motionStatus === 'paused'
                  ? 'Detection paused'
                  : motionStatus === 'needs-permission'
                    ? 'Permission required'
                    : motionStatus === 'denied'
                      ? 'Permission denied'
                      : 'No accelerometer reported'}
          </span>
          <span>Blue band: cooldown lockout</span>
        </div>

        <AccelerometerCanvas
          samplesRef={samplesRef}
          thresholdG={settings.thresholdG}
          isListening={settings.detectionEnabled}
        />

        <dl className="mt-3.5 grid grid-cols-4 gap-2 border-t border-hairline pt-3.5">
          <div>
            <dt className="text-[11px] text-ink-subtle">State</dt>
            <dd className={`mt-0.5 font-display text-sm font-semibold tabular-nums ${phase.tone}`}>
              {phase.text}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] text-ink-subtle">Live</dt>
            <dd className="mt-0.5 font-mono text-sm font-medium text-ink tabular-nums">
              {liveG.toFixed(2)} g
            </dd>
          </div>
          <div>
            <dt className="flex items-center gap-1.5 text-[11px] text-ink-subtle">
              <span>Peak</span>
              {peakG > 0.05 && (
                <button
                  type="button"
                  onClick={onResetPeak}
                  className="cursor-pointer text-[10px] text-torch hover:underline"
                >
                  Clear
                </button>
              )}
            </dt>
            <dd className="mt-0.5 font-mono text-sm font-medium text-ink tabular-nums">
              {peakG.toFixed(2)} g
            </dd>
          </div>
          <div>
            <dt className="text-[11px] text-ink-subtle">Trigger</dt>
            <dd className="mt-0.5 font-mono text-sm font-medium text-torch tabular-nums">
              {settings.thresholdG.toFixed(1)} g
            </dd>
          </div>
        </dl>

        <div className="mt-3.5 border-t border-hairline pt-3.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <label htmlFor="calibrate-sensitivity" className="font-medium text-ink">
              Threshold Sensitivity
            </label>
            <span className="font-mono text-ink-muted tabular-nums">
              {sensitivityLabel(settings.thresholdG)} · {settings.thresholdG.toFixed(1)} g
            </span>
          </div>
          <div className="mt-2.5">
            <input
              id="calibrate-sensitivity"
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
          <div className="mt-1 flex items-center justify-between text-[11px] text-ink-subtle">
            <span>Firm (3.6 g)</span>
            <span>Light (1.4 g)</span>
          </div>
        </div>
      </div>

      {/* Manual test shake injector */}
      <div className="rounded-[20px] border border-hairline bg-surface p-4">
        <h2 className="text-sm font-semibold text-ink">Manual shake test</h2>
        <p className="mt-0.5 text-xs text-ink-muted">
          Send timed peaks to confirm instant ON/OFF and verify extra shakes are ignored.
        </p>

        <div
          role="radiogroup"
          aria-label="Test shake force"
          className="mt-3 grid grid-cols-3 gap-1 rounded-xl border border-hairline bg-obsidian p-1"
        >
          {TEST_FORCES.map((opt) => {
            const active = testForceG === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setTestForceG(opt.value)}
                className={`min-h-8 cursor-pointer rounded-lg px-2 text-xs font-medium tabular-nums transition-colors ${
                  active ? 'bg-surface-raised text-torch' : 'text-ink-muted hover:text-ink'
                }`}
              >
                {opt.label} {opt.value.toFixed(1)}g
              </button>
            );
          })}
        </div>

        <div className="mt-3 grid grid-cols-4 gap-2">
          {(
            [
              { count: 1, label: '1×', hint: 'Ignore' },
              { count: 2, label: '2×', hint: 'Toggle' },
              { count: 3, label: '3×', hint: 'Once only' },
              { count: 4, label: '4×', hint: 'Once only' },
            ] as const
          ).map((btn) => (
            <button
              key={btn.count}
              type="button"
              onClick={() => onSimulateBurst(btn.count, testForceG)}
              className="flex min-h-14 cursor-pointer flex-col items-center justify-center rounded-xl border border-hairline-strong bg-obsidian px-2 py-2 text-center transition-all duration-75 hover:border-torch/60 active:scale-[0.96]"
            >
              <span className="font-display text-sm font-semibold text-ink">{btn.label}</span>
              <span className="mt-0.5 text-[11px] text-ink-subtle">{btn.hint}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Recent gesture log */}
      <div className="rounded-[20px] border border-hairline bg-surface p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-ink">Recent toggles</h2>
          {events.length > 0 && (
            <button
              type="button"
              onClick={onClearEvents}
              className="inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-lg px-2 text-xs text-ink-muted hover:bg-surface-raised hover:text-ink"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              <span>Clear</span>
            </button>
          )}
        </div>

        {events.length === 0 ? (
          <p className="mt-4 py-4 text-center text-xs text-ink-subtle">
            No toggles yet. Shake twice or tap 2× above.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-hairline">
            {events.map((entry) => (
              <li
                key={entry.id}
                className="flex items-start justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
              >
                <div className="min-w-0">
                  <p className="text-xs font-medium text-ink">
                    Double shake
                    <span className="mx-1.5 text-ink-subtle" aria-hidden="true">
                      ·
                    </span>
                    <span className="font-normal text-ink-muted">{entry.actionTaken}</span>
                  </p>
                  <p className="mt-0.5 text-[11px] text-ink-subtle">
                    {entry.source === 'test' ? 'Manual test' : 'Accelerometer'}
                  </p>
                </div>
                <span className="shrink-0 font-mono text-[11px] text-ink-subtle tabular-nums">
                  {entry.timeLabel}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Diagnostic checks */}
      <div className="rounded-[20px] border border-hairline bg-surface p-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-ink">Engine diagnostics</h2>
            <p className="mt-0.5 text-xs text-ink-muted tabular-nums">
              {passedCount} of {checks.length} passed
              {lastCheckedAt ? ` · ${lastCheckedAt}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={handleRunChecks}
            className="inline-flex min-h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-hairline-strong bg-obsidian px-3 text-xs font-medium text-ink transition-colors hover:bg-surface-raised"
          >
            <Play className="h-3 w-3 text-torch" aria-hidden="true" />
            <span>Run {checks.length}</span>
          </button>
        </div>

        <ul className="mt-3 divide-y divide-hairline">
          {checks.map((item) => (
            <li key={item.id} className="flex items-start gap-2.5 py-2 first:pt-0 last:pb-0">
              {item.passed ? (
                <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-nominal" aria-hidden="true" />
              ) : (
                <X className="mt-0.5 h-3.5 w-3.5 shrink-0 text-fault" aria-hidden="true" />
              )}
              <div className="min-w-0">
                <p className="text-xs font-medium text-ink">{item.title}</p>
                <p className="text-[11px] text-ink-subtle">{item.detail}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
