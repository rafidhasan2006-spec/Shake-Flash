export type ShakeGesture = 'DOUBLE_SHAKE';

export interface ShakeConfig {
  /** Linear acceleration threshold in g (gravity removed). */
  thresholdG: number;
  /** Minimum gap (ms) between two counted peaks to collapse single-flick rebounds. */
  shakeSlopMs: number;
  /** Maximum gap (ms) allowed between shake #1 and shake #2. */
  gestureWindowMs: number;
  /** Lockout (ms) after triggering so extra peaks/rebounds never toggle right back. */
  cooldownMs: number;
  /** High-pass gravity estimator smoothing factor (0.5–0.95). */
  lowPassAlpha: number;
}

export const DEFAULT_SHAKE_CONFIG: ShakeConfig = {
  thresholdG: 2.2,
  shakeSlopMs: 120,
  gestureWindowMs: 520,
  cooldownMs: 450,
  lowPassAlpha: 0.8,
};

export const GRAVITY_EARTH = 9.80665;

/** Gap above which we assume the sensor paused (e.g. device slept/rotated) and re-seed gravity. */
const SENSOR_PAUSE_RESET_MS = 1200;

export interface Cancellable {
  cancel: () => void;
}

export interface GestureScheduler {
  schedule: (delayMs: number, action: () => void) => Cancellable;
}

export type EnginePhase = 'idle' | 'shake_1' | 'cooldown';

export interface EngineSnapshot {
  phase: EnginePhase;
  shakeCount: number;
  cooldownUntilMs: number;
}

/**
 * Zero-delay double-shake detector.
 * Shake #2 commits synchronously (0 ms wait) inside evaluateLinearGForce so the
 * flashlight switches ON or OFF immediately with no commit-window lag.
 */
export class ShakeEngine {
  private config: ShakeConfig;
  private scheduler: GestureScheduler;
  private onGesture: (gesture: ShakeGesture, timestampMs: number) => void;
  private onPeak?: (gForce: number, timestampMs: number, shakeCount: number) => void;

  private gravity: [number, number, number] = [0, 0, 0];
  private gravityInitialized = false;
  private lastSampleMs = 0;

  private shakeCount = 0;
  private lastShakeMs = 0;
  private cooldownUntilMs = 0;
  private pendingExpiry: Cancellable | null = null;

  constructor(
    initialConfig: ShakeConfig,
    scheduler: GestureScheduler,
    onGesture: (gesture: ShakeGesture, timestampMs: number) => void,
    onPeak?: (gForce: number, timestampMs: number, shakeCount: number) => void
  ) {
    this.config = { ...initialConfig };
    this.scheduler = scheduler;
    this.onGesture = onGesture;
    this.onPeak = onPeak;
  }

  updateConfig(newConfig: Partial<ShakeConfig>): void {
    this.config = { ...this.config, ...newConfig };
  }

  reset(): void {
    this.cancelExpiry();
    this.shakeCount = 0;
    this.lastShakeMs = 0;
    this.lastSampleMs = 0;
    this.cooldownUntilMs = 0;
    this.gravityInitialized = false;
  }

  getSnapshot(nowMs: number): EngineSnapshot {
    if (nowMs < this.cooldownUntilMs) {
      return {
        phase: 'cooldown',
        shakeCount: 0,
        cooldownUntilMs: this.cooldownUntilMs,
      };
    }
    if (this.shakeCount === 1) {
      return {
        phase: 'shake_1',
        shakeCount: 1,
        cooldownUntilMs: this.cooldownUntilMs,
      };
    }
    return {
      phase: 'idle',
      shakeCount: 0,
      cooldownUntilMs: this.cooldownUntilMs,
    };
  }

  onAccelerometerSample(x: number, y: number, z: number, timestampMs: number): number {
    const gapAfterPause =
      this.lastSampleMs > 0 &&
      (timestampMs < this.lastSampleMs || timestampMs - this.lastSampleMs > SENSOR_PAUSE_RESET_MS);
    this.lastSampleMs = timestampMs;

    // Seed gravity on first sample or after a sensor pause.
    // Near-1g samples (resting/rotated phone) re-seed silently to 0 g; strong
    // spikes (waking directly mid-shake) keep unit-scaled prior gravity so shake #1 counts.
    if (!this.gravityInitialized || gapAfterPause) {
      const magnitude = Math.sqrt(x * x + y * y + z * z);
      const isNearOneG = magnitude >= 7.0 && magnitude <= 13.0;

      if (gapAfterPause && this.shakeCount > 0) {
        this.cancelExpiry();
        this.shakeCount = 0;
        this.lastShakeMs = 0;
      }

      if (isNearOneG || (!this.gravityInitialized && magnitude < 0.001)) {
        this.gravity = [x, y, z];
        this.gravityInitialized = true;
        return 0;
      }

      if (this.gravityInitialized) {
        const prevMag = Math.sqrt(
          this.gravity[0] * this.gravity[0] +
            this.gravity[1] * this.gravity[1] +
            this.gravity[2] * this.gravity[2]
        );
        if (prevMag > 0.001) {
          const scale = GRAVITY_EARTH / prevMag;
          this.gravity[0] *= scale;
          this.gravity[1] *= scale;
          this.gravity[2] *= scale;
        }
      } else {
        const scale = GRAVITY_EARTH / magnitude;
        this.gravity = [x * scale, y * scale, z * scale];
        this.gravityInitialized = true;
      }
    }
    const alpha = Math.min(0.95, Math.max(0.5, this.config.lowPassAlpha));
    this.gravity[0] = alpha * this.gravity[0] + (1 - alpha) * x;
    this.gravity[1] = alpha * this.gravity[1] + (1 - alpha) * y;
    this.gravity[2] = alpha * this.gravity[2] + (1 - alpha) * z;

    const lx = x - this.gravity[0];
    const ly = y - this.gravity[1];
    const lz = z - this.gravity[2];
    const gForce = Math.sqrt(lx * lx + ly * ly + lz * lz) / GRAVITY_EARTH;
    this.evaluateLinearGForce(gForce, timestampMs);
    return gForce;
  }

  evaluateLinearGForce(gForce: number, timestampMs: number): boolean {
    if (timestampMs < this.cooldownUntilMs) return false;
    if (gForce < this.config.thresholdG) return false;

    // Collapse rebound peaks from a single wrist flick.
    if (this.lastShakeMs > 0 && timestampMs - this.lastShakeMs < this.config.shakeSlopMs) {
      return false;
    }

    // Expire stale first shake if pause exceeded the gesture window.
    if (this.lastShakeMs > 0 && timestampMs - this.lastShakeMs > this.config.gestureWindowMs) {
      this.cancelExpiry();
      this.shakeCount = 0;
    }

    this.lastShakeMs = timestampMs;
    this.shakeCount += 1;
    this.onPeak?.(gForce, timestampMs, this.shakeCount);

    if (this.shakeCount === 1) {
      this.cancelExpiry();
      this.pendingExpiry = this.scheduler.schedule(this.config.gestureWindowMs, () => {
        if (this.shakeCount === 1) {
          this.shakeCount = 0;
          this.pendingExpiry = null;
        }
      });
    } else {
      // Commit DOUBLE_SHAKE synchronously on shake #2 (0 ms delay).
      this.cancelExpiry();
      this.shakeCount = 0;
      this.cooldownUntilMs = timestampMs + this.config.cooldownMs;
      this.onGesture('DOUBLE_SHAKE', timestampMs);
    }

    return true;
  }

  private cancelExpiry(): void {
    this.pendingExpiry?.cancel();
    this.pendingExpiry = null;
  }
}

export const browserScheduler: GestureScheduler = {
  schedule(delayMs, action) {
    const id = window.setTimeout(action, delayMs);
    return { cancel: () => window.clearTimeout(id) };
  },
};

class VirtualScheduler implements GestureScheduler {
  nowMs = 0;
  private tasks: Array<{ runAt: number; action: () => void; cancelled: boolean }> = [];

  schedule(delayMs: number, action: () => void): Cancellable {
    const task = { runAt: this.nowMs + delayMs, action, cancelled: false };
    this.tasks.push(task);
    return {
      cancel: () => {
        task.cancelled = true;
      },
    };
  }

  advanceTo(targetMs: number): void {
    while (true) {
      let nextIdx = -1;
      for (let i = 0; i < this.tasks.length; i++) {
        const t = this.tasks[i];
        if (!t.cancelled && t.runAt <= targetMs) {
          if (nextIdx === -1 || t.runAt < this.tasks[nextIdx].runAt) {
            nextIdx = i;
          }
        }
      }
      if (nextIdx === -1) break;
      const [next] = this.tasks.splice(nextIdx, 1);
      this.nowMs = next.runAt;
      next.action();
    }
    this.nowMs = targetMs;
  }

  advanceBy(deltaMs: number): void {
    this.advanceTo(this.nowMs + deltaMs);
  }
}

export interface VerificationResult {
  id: string;
  title: string;
  expectation: string;
  detail: string;
  passed: boolean;
}

export function runAllVerificationScenarios(): VerificationResult[] {
  const results: VerificationResult[] = [];

  // 1. Two shakes turn flashlight ON instantly (0 ms delay)
  {
    const clock = new VirtualScheduler();
    let torchOn = false;
    let firedAt = -1;
    const engine = new ShakeEngine(DEFAULT_SHAKE_CONFIG, clock, (_g, t) => {
      torchOn = !torchOn;
      firedAt = t;
    });
    clock.advanceTo(100);
    engine.evaluateLinearGForce(2.6, clock.nowMs);
    const afterOne = torchOn;
    clock.advanceTo(280);
    engine.evaluateLinearGForce(2.7, clock.nowMs);
    const passed = !afterOne && torchOn && firedAt === 280;
    results.push({
      id: 'double-on-instant',
      title: 'Two shakes turn flashlight ON with 0 ms delay',
      expectation: 'Ignores shake #1 and switches ON synchronously on shake #2.',
      detail: passed ? 'Triggered at 280 ms immediately (0 ms wait).' : 'Did not toggle synchronously.',
      passed,
    });
  }

  // 2. Two more shakes turn flashlight OFF after cooldown
  {
    const clock = new VirtualScheduler();
    let torchOn = false;
    const engine = new ShakeEngine(DEFAULT_SHAKE_CONFIG, clock, () => {
      torchOn = !torchOn;
    });
    clock.advanceTo(100);
    engine.evaluateLinearGForce(2.7, clock.nowMs);
    clock.advanceTo(280);
    engine.evaluateLinearGForce(2.7, clock.nowMs); // ON at 280, cooldown until 730
    const wasOn = torchOn;
    clock.advanceTo(800);
    engine.evaluateLinearGForce(2.7, clock.nowMs);
    clock.advanceTo(980);
    engine.evaluateLinearGForce(2.7, clock.nowMs); // OFF at 980
    const passed = wasOn && !torchOn;
    results.push({
      id: 'double-off',
      title: 'Two more shakes turn flashlight OFF',
      expectation: 'Second double shake after 450 ms cooldown switches torch OFF.',
      detail: passed ? 'Toggled ON at 280 ms, OFF at 980 ms.' : 'Second double shake failed to toggle OFF.',
      passed,
    });
  }

  // 3. Single shake is ignored and expires cleanly
  {
    const clock = new VirtualScheduler();
    let count = 0;
    const engine = new ShakeEngine(DEFAULT_SHAKE_CONFIG, clock, () => {
      count += 1;
    });
    clock.advanceTo(100);
    engine.evaluateLinearGForce(3.1, clock.nowMs);
    clock.advanceBy(800);
    const snap = engine.getSnapshot(clock.nowMs);
    const passed = count === 0 && snap.phase === 'idle';
    results.push({
      id: 'single-ignored',
      title: 'Single bump is ignored',
      expectation: 'Resets to idle after 520 ms gesture window without triggering.',
      detail: passed ? 'Expired back to idle with 0 triggers.' : 'Single bump triggered unexpectedly.',
      passed,
    });
  }

  // 4. Two unrelated bumps outside window do not trigger
  {
    const clock = new VirtualScheduler();
    let count = 0;
    const engine = new ShakeEngine(DEFAULT_SHAKE_CONFIG, clock, () => {
      count += 1;
    });
    clock.advanceTo(100);
    engine.evaluateLinearGForce(2.8, clock.nowMs);
    clock.advanceTo(900); // 800 ms > 520 ms window
    engine.evaluateLinearGForce(2.8, clock.nowMs);
    clock.advanceBy(700);
    const passed = count === 0;
    results.push({
      id: 'window-expiry',
      title: 'Slow unrelated bumps do not trigger',
      expectation: 'Two shakes 800 ms apart never combine into a double shake.',
      detail: passed ? 'Second bump started a fresh count; 0 triggers.' : 'Slow bumps triggered.',
      passed,
    });
  }

  // 5. Rebound spike & stray 3rd/4th shake trigger strictly ONCE
  {
    const clock = new VirtualScheduler();
    let count = 0;
    const engine = new ShakeEngine(DEFAULT_SHAKE_CONFIG, clock, () => {
      count += 1;
    });
    clock.advanceTo(100);
    engine.evaluateLinearGForce(3.0, clock.nowMs);
    clock.advanceTo(160); // 60 ms < 120 ms slop, rebound ignored
    engine.evaluateLinearGForce(3.2, clock.nowMs);
    clock.advanceTo(280); // 2nd valid peak -> triggers ON, cooldown until 730
    engine.evaluateLinearGForce(3.0, clock.nowMs);
    clock.advanceTo(440); // 3rd peak inside cooldown, ignored
    engine.evaluateLinearGForce(3.1, clock.nowMs);
    clock.advanceTo(600); // 4th peak inside cooldown, ignored
    engine.evaluateLinearGForce(3.2, clock.nowMs);
    const passed = count === 1;
    results.push({
      id: 'rebound-and-cooldown',
      title: 'Rebounds and extra 3rd/4th shakes ignored',
      expectation: 'Collapses 60 ms rebound and blocks stray peaks during 450 ms cooldown.',
      detail: passed ? 'Toggled exactly once (no double-flip).' : `Triggered ${count} times.`,
      passed,
    });
  }

  // 6. Sensitivity threshold filters weaker motion
  {
    const clock = new VirtualScheduler();
    let count = 0;
    const engine = new ShakeEngine(DEFAULT_SHAKE_CONFIG, clock, () => {
      count += 1;
    });
    clock.advanceTo(100);
    engine.evaluateLinearGForce(1.8, clock.nowMs);
    clock.advanceTo(280);
    engine.evaluateLinearGForce(1.8, clock.nowMs);
    const ignoredAtDefault = count === 0;
    engine.updateConfig({ thresholdG: 1.6 });
    clock.advanceTo(1000);
    engine.evaluateLinearGForce(1.8, clock.nowMs);
    clock.advanceTo(1180);
    engine.evaluateLinearGForce(1.8, clock.nowMs);
    const passed = ignoredAtDefault && count === 1;
    results.push({
      id: 'sensitivity',
      title: 'Sensitivity threshold filters weaker motion',
      expectation: '1.8 g ignored at 2.2 g default; accepted when lowered to 1.6 g.',
      detail: passed ? 'Filtered at 2.2 g; triggered at 1.6 g.' : 'Threshold update did not apply.',
      passed,
    });
  }

  // 7. Startup gravity sample returns 0 g (no false launch trigger)
  {
    const clock = new VirtualScheduler();
    let count = 0;
    const engine = new ShakeEngine(DEFAULT_SHAKE_CONFIG, clock, () => {
      count += 1;
    });
    const initialG = engine.onAccelerometerSample(0, 0, GRAVITY_EARTH, 10);
    const steadyG = engine.onAccelerometerSample(0, 0, GRAVITY_EARTH, 30);
    const passed = initialG === 0 && steadyG === 0 && count === 0;
    results.push({
      id: 'startup-gravity',
      title: 'Startup gravity never triggers a false shake',
      expectation: 'First sample seeds gravity (0.00 g); resting phone stays at 0.00 g.',
      detail: passed ? 'Seeded at 0.00 g with 0 false triggers.' : 'Startup gravity spiked.',
      passed,
    });
  }

  // 8. Re-seeds gravity after sensor pause / wake-up rotation
  {
    const clock = new VirtualScheduler();
    let count = 0;
    const engine = new ShakeEngine(DEFAULT_SHAKE_CONFIG, clock, () => {
      count += 1;
    });
    engine.onAccelerometerSample(0, 0, GRAVITY_EARTH, 100); // lying flat
    // 5 seconds later, sensor wakes with phone upright & rotated
    const wakeG = engine.onAccelerometerSample(GRAVITY_EARTH, 0, 0, 5100);
    const passed = wakeG === 0 && count === 0;
    results.push({
      id: 'wake-reseed',
      title: 'Wake-up rotation re-seeds gravity cleanly',
      expectation: 'After a >1.2 s sensor pause, rotated orientation returns 0.00 g.',
      detail: passed ? 'Wake sample returned 0.00 g; no pocket false trigger.' : `Wake spiked ${wakeG.toFixed(2)} g.`,
      passed,
    });
  }

  return results;
}
