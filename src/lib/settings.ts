export type AutoOffMinutes = 0 | 1 | 5 | 10 | 30;
export type ScreenLightTone = 'daylight' | 'warm';

export interface AppSettings {
  detectionEnabled: boolean;
  instantTorch: boolean;
  thresholdG: number;
  gestureWindowMs: number;
  cooldownMs: number;
  shakeSlopMs: number;
  screenLightFallback: boolean;
  screenLightTone: ScreenLightTone;
  autoOffMinutes: AutoOffMinutes;
  hapticEnabled: boolean;
  soundCueEnabled: boolean;
  batteryFriendly: boolean;
  keepScreenAwake: boolean;
}

export const THRESHOLD_MIN_G = 1.4;
export const THRESHOLD_MAX_G = 3.6;

export const AUTO_OFF_OPTIONS: readonly AutoOffMinutes[] = [0, 1, 5, 10, 30];

export const DEFAULT_SETTINGS: AppSettings = {
  detectionEnabled: true,
  instantTorch: true,
  thresholdG: 2.2,
  gestureWindowMs: 520,
  cooldownMs: 450,
  shakeSlopMs: 120,
  screenLightFallback: true,
  screenLightTone: 'daylight',
  autoOffMinutes: 10,
  hapticEnabled: true,
  soundCueEnabled: false,
  batteryFriendly: true,
  keepScreenAwake: false,
};

const STORAGE_KEY = 'shake-flash:settings:v4';
const LEGACY_KEYS = ['shake-flash:settings:v3', 'shake-flash:settings:v2'];

function clampNumber(value: unknown, fallback: number, min: number, max: number, step: number): number {
  const num = typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  const clamped = Math.min(max, Math.max(min, num));
  const snapped = Math.round(clamped / step) * step;
  return Number(snapped.toFixed(step < 1 ? 1 : 0));
}

function asBool(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

export function clampSettings(raw: Partial<AppSettings>): AppSettings {
  const batteryFriendly = asBool(raw.batteryFriendly, DEFAULT_SETTINGS.batteryFriendly);
  const keepScreenAwake = batteryFriendly
    ? false
    : asBool(raw.keepScreenAwake, DEFAULT_SETTINGS.keepScreenAwake);

  const rawAutoOff = raw.autoOffMinutes;
  const autoOffMinutes: AutoOffMinutes =
    rawAutoOff === 0 || rawAutoOff === 1 || rawAutoOff === 5 || rawAutoOff === 10 || rawAutoOff === 30
      ? rawAutoOff
      : DEFAULT_SETTINGS.autoOffMinutes;

  const screenLightTone: ScreenLightTone =
    raw.screenLightTone === 'warm' || raw.screenLightTone === 'daylight'
      ? raw.screenLightTone
      : DEFAULT_SETTINGS.screenLightTone;

  return {
    detectionEnabled: asBool(raw.detectionEnabled, DEFAULT_SETTINGS.detectionEnabled),
    instantTorch: asBool(raw.instantTorch, DEFAULT_SETTINGS.instantTorch),
    thresholdG: clampNumber(raw.thresholdG, DEFAULT_SETTINGS.thresholdG, THRESHOLD_MIN_G, THRESHOLD_MAX_G, 0.1),
    gestureWindowMs: clampNumber(raw.gestureWindowMs, DEFAULT_SETTINGS.gestureWindowMs, 300, 850, 10),
    cooldownMs: clampNumber(raw.cooldownMs, DEFAULT_SETTINGS.cooldownMs, 250, 1800, 50),
    shakeSlopMs: clampNumber(raw.shakeSlopMs, DEFAULT_SETTINGS.shakeSlopMs, 80, 260, 10),
    screenLightFallback: asBool(raw.screenLightFallback, DEFAULT_SETTINGS.screenLightFallback),
    screenLightTone,
    autoOffMinutes,
    hapticEnabled: asBool(raw.hapticEnabled, DEFAULT_SETTINGS.hapticEnabled),
    soundCueEnabled: asBool(raw.soundCueEnabled, DEFAULT_SETTINGS.soundCueEnabled),
    batteryFriendly,
    keepScreenAwake,
  };
}

export function patchSettings(prev: AppSettings, patch: Partial<AppSettings>): AppSettings {
  const next: Partial<AppSettings> = { ...prev, ...patch };

  if (patch.keepScreenAwake === true && patch.batteryFriendly === undefined) {
    next.batteryFriendly = false;
  } else if (patch.batteryFriendly === true && patch.keepScreenAwake === undefined) {
    next.keepScreenAwake = false;
  }

  return clampSettings(next);
}

export function loadSettings(): AppSettings {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AppSettings>;
      if (parsed && typeof parsed === 'object') return clampSettings(parsed);
    }

    for (const key of LEGACY_KEYS) {
      const legacyRaw = window.localStorage.getItem(key);
      if (!legacyRaw) continue;
      const legacy = JSON.parse(legacyRaw) as Partial<AppSettings>;
      if (!legacy || typeof legacy !== 'object') continue;
      const migrated = clampSettings({
        detectionEnabled: legacy.detectionEnabled,
        thresholdG: legacy.thresholdG,
        screenLightFallback: legacy.screenLightFallback,
        screenLightTone: legacy.screenLightTone,
        autoOffMinutes: legacy.autoOffMinutes,
        hapticEnabled: legacy.hapticEnabled,
        soundCueEnabled: legacy.soundCueEnabled,
        batteryFriendly: legacy.batteryFriendly,
        keepScreenAwake: legacy.keepScreenAwake,
        instantTorch: true,
      });
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(migrated));
      return migrated;
    }

    return { ...DEFAULT_SETTINGS };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: AppSettings): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Storage may be full or restricted in private browsing; ignore safely.
  }
}

/** Slider runs left = Firm (3.6g) to right = Light (1.4g). */
export function thresholdToSlider(thresholdG: number): number {
  return Number((THRESHOLD_MAX_G + THRESHOLD_MIN_G - thresholdG).toFixed(1));
}

export function sliderToThreshold(sliderValue: number): number {
  return Number((THRESHOLD_MAX_G + THRESHOLD_MIN_G - sliderValue).toFixed(1));
}

export function sensitivityLabel(thresholdG: number): string {
  if (thresholdG <= 1.9) return 'Light';
  if (thresholdG >= 2.8) return 'Firm';
  return 'Balanced';
}

export function formatCountdown(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
