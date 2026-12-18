import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

export type FlashlightMode = 'off' | 'led' | 'screen';
export type TorchSupport = 'unknown' | 'supported' | 'unsupported';
export type CameraPermissionState = 'granted' | 'denied' | 'prompt' | 'unsupported';

export interface TorchActionResult {
  ok: boolean;
  mode: FlashlightMode;
  message?: string;
}

interface UseFlashlightOptions {
  instantTorch?: boolean;
  batteryFriendly?: boolean;
  /** When true (e.g. Dark Standby), never drop warm standby while the screen stays visible. */
  keepWarmIndefinitely?: boolean;
  onExternalStop?: () => void;
  onStatusMessage?: (message: string, tone: 'default' | 'error') => void;
}

interface TorchCapabilities extends MediaTrackCapabilities {
  torch?: boolean;
}

interface TorchConstraintSet extends MediaTrackConstraintSet {
  torch?: boolean;
}

const DEVICE_ID_KEY = 'shake-flash:torch-device-id';
const SUPPORT_CACHE_KEY = 'shake-flash:torch-support';

function readCachedDeviceId(): string | null {
  try {
    return window.localStorage.getItem(DEVICE_ID_KEY);
  } catch {
    return null;
  }
}

function writeCachedDeviceId(id: string | null): void {
  try {
    if (id) window.localStorage.setItem(DEVICE_ID_KEY, id);
    else window.localStorage.removeItem(DEVICE_ID_KEY);
  } catch {
    // Ignore restricted storage.
  }
}

function readCachedSupport(): TorchSupport {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    return 'unsupported';
  }
  try {
    const cached = window.sessionStorage.getItem(SUPPORT_CACHE_KEY);
    if (cached === 'supported' || cached === 'unsupported') return cached;
  } catch {
    // Ignore restricted sessionStorage.
  }
  return 'unknown';
}

function writeCachedSupport(support: TorchSupport): void {
  try {
    if (support === 'unknown') window.sessionStorage.removeItem(SUPPORT_CACHE_KEY);
    else window.sessionStorage.setItem(SUPPORT_CACHE_KEY, support);
  } catch {
    // Ignore restricted sessionStorage.
  }
}

function detectTorchCapability(track: MediaStreamTrack): boolean {
  if (typeof track.getCapabilities !== 'function') return false;
  try {
    const caps = track.getCapabilities() as TorchCapabilities;
    return Boolean(caps && 'torch' in caps && caps.torch);
  } catch {
    return false;
  }
}

export function useFlashlight({
  instantTorch = true,
  batteryFriendly = true,
  keepWarmIndefinitely = false,
  onExternalStop,
  onStatusMessage,
}: UseFlashlightOptions = {}) {
  const [mode, setMode] = useState<FlashlightMode>('off');
  const [isWarm, setIsWarm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [torchSupport, setTorchSupport] = useState<TorchSupport>(readCachedSupport);
  const [cameraPermission, setCameraPermission] = useState<CameraPermissionState>(() =>
    typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia)
      ? 'prompt'
      : 'unsupported'
  );

  const modeRef = useRef<FlashlightMode>('off');
  const desiredModeRef = useRef<FlashlightMode>('off');
  const allowFallbackRef = useRef(true);
  const supportRef = useRef<TorchSupport>(torchSupport);
  const permissionRef = useRef<CameraPermissionState>(cameraPermission);
  const instantTorchRef = useRef(instantTorch);
  const batteryFriendlyRef = useRef(batteryFriendly);
  const keepWarmIndefinitelyRef = useRef(keepWarmIndefinitely);
  const cachedDeviceIdRef = useRef<string | null>(
    typeof window !== 'undefined' ? readCachedDeviceId() : null
  );

  const streamRef = useRef<MediaStream | null>(null);
  const trackRef = useRef<MediaStreamTrack | null>(null);
  const torchAppliedRef = useRef(false);
  const acquirePromiseRef = useRef<Promise<MediaStreamTrack> | null>(null);
  const syncRunningRef = useRef(false);
  const idleTimerRef = useRef<number | null>(null);
  const onExternalStopRef = useRef(onExternalStop);
  const onStatusMessageRef = useRef(onStatusMessage);

  useEffect(() => {
    onExternalStopRef.current = onExternalStop;
  }, [onExternalStop]);

  useEffect(() => {
    onStatusMessageRef.current = onStatusMessage;
  }, [onStatusMessage]);

  useEffect(() => {
    batteryFriendlyRef.current = batteryFriendly;
  }, [batteryFriendly]);

  useEffect(() => {
    keepWarmIndefinitelyRef.current = keepWarmIndefinitely;
  }, [keepWarmIndefinitely]);

  const updateMode = useCallback((next: FlashlightMode) => {
    if (modeRef.current === next) return;
    modeRef.current = next;
    setMode(next);
  }, []);

  const updateSupport = useCallback((next: TorchSupport) => {
    supportRef.current = next;
    setTorchSupport(next);
    writeCachedSupport(next);
  }, []);

  const updatePermission = useCallback((next: CameraPermissionState) => {
    permissionRef.current = next;
    setCameraPermission(next);
  }, []);

  const clearIdleTimer = useCallback(() => {
    if (idleTimerRef.current !== null) {
      window.clearTimeout(idleTimerRef.current);
      idleTimerRef.current = null;
    }
  }, []);

  const releaseTrackOnly = useCallback(() => {
    clearIdleTimer();
    const track = trackRef.current;
    const stream = streamRef.current;
    trackRef.current = null;
    streamRef.current = null;
    torchAppliedRef.current = false;
    setIsWarm(false);

    if (track) {
      try {
        void track
          .applyConstraints({ advanced: [{ torch: false } as TorchConstraintSet] })
          .catch(() => undefined);
      } catch {
        // Ignore constraint error if track already stopped.
      }
      try {
        track.stop();
      } catch {
        // Ignore already-stopped track.
      }
    }
    if (stream) {
      stream.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // Ignore already-stopped track.
        }
      });
    }
  }, [clearIdleTimer]);

  const scheduleIdleRelease = useCallback(() => {
    clearIdleTimer();
    if (!instantTorchRef.current) {
      releaseTrackOnly();
      return;
    }
    // Keep warm for the entire visible session when in Dark Standby or full-speed mode.
    if (keepWarmIndefinitelyRef.current || !batteryFriendlyRef.current) {
      return;
    }
    idleTimerRef.current = window.setTimeout(() => {
      if (desiredModeRef.current === 'off' && modeRef.current === 'off') {
        releaseTrackOnly();
      }
    }, 90_000);
  }, [clearIdleTimer, releaseTrackOnly]);

  const acquireRearTrack = useCallback(async (): Promise<MediaStreamTrack> => {
    const existing = trackRef.current;
    if (existing && existing.readyState === 'live') {
      return existing;
    }
    if (acquirePromiseRef.current) {
      return acquirePromiseRef.current;
    }

    const promise = (async () => {
      const tinyVideo = {
        width: { ideal: 64 },
        height: { ideal: 64 },
        frameRate: { ideal: 10 },
      };

      let stream: MediaStream | null = null;
      const savedId = cachedDeviceIdRef.current;

      if (savedId) {
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: { ...tinyVideo, deviceId: { exact: savedId } },
            audio: false,
          });
        } catch (err) {
          const name = (err as { name?: string })?.name ?? '';
          if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
            throw err;
          }
          // Cached device ID changed or is stale; fall back cleanly.
          cachedDeviceIdRef.current = null;
          writeCachedDeviceId(null);
        }
      }

      if (!stream) {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { ...tinyVideo, facingMode: { ideal: 'environment' } },
          audio: false,
        });
      }

      const [videoTrack] = stream.getVideoTracks();
      if (!videoTrack) {
        stream.getTracks().forEach((t) => t.stop());
        throw new Error('No rear camera video track was returned.');
      }

      streamRef.current = stream;
      trackRef.current = videoTrack;
      torchAppliedRef.current = false;
      updatePermission('granted');

      const hasTorch =
        supportRef.current === 'supported' ? true : detectTorchCapability(videoTrack);

      if (!hasTorch) {
        updateSupport('unsupported');
        stream.getTracks().forEach((t) => t.stop());
        trackRef.current = null;
        streamRef.current = null;
        setIsWarm(false);
        const err = new Error('NO_TORCH_CAPABILITY') as Error & { name: string };
        err.name = 'NoTorchCapability';
        throw err;
      }

      updateSupport('supported');
      const devId = typeof videoTrack.getSettings === 'function' ? videoTrack.getSettings().deviceId : undefined;
      if (devId) {
        cachedDeviceIdRef.current = devId;
        writeCachedDeviceId(devId);
      }
      setIsWarm(true);

      videoTrack.addEventListener(
        'ended',
        () => {
          if (trackRef.current !== videoTrack) return;
          trackRef.current = null;
          streamRef.current = null;
          torchAppliedRef.current = false;
          clearIdleTimer();
          setIsWarm(false);
          if (modeRef.current === 'led' || desiredModeRef.current === 'led') {
            desiredModeRef.current = 'off';
            updateMode('off');
            onExternalStopRef.current?.();
          }
        },
        { once: true }
      );

      return videoTrack;
    })().finally(() => {
      acquirePromiseRef.current = null;
    });

    acquirePromiseRef.current = promise;
    return promise;
  }, [clearIdleTimer, updateMode, updatePermission, updateSupport]);

  const syncHardware = useCallback(async () => {
    if (syncRunningRef.current) return;
    syncRunningRef.current = true;

    try {
      while (true) {
        const target = desiredModeRef.current;

        if (target === 'screen') {
          clearIdleTimer();
          if (trackRef.current && torchAppliedRef.current) {
            try {
              await trackRef.current.applyConstraints({
                advanced: [{ torch: false } as TorchConstraintSet],
              });
              torchAppliedRef.current = false;
            } catch {
              releaseTrackOnly();
            }
          }
          if (trackRef.current) {
            scheduleIdleRelease();
          }
          updateMode('screen');
        } else if (target === 'off') {
          const track = trackRef.current;
          if (track && track.readyState === 'live') {
            if (torchAppliedRef.current) {
              try {
                await track.applyConstraints({
                  advanced: [{ torch: false } as TorchConstraintSet],
                });
                torchAppliedRef.current = false;
              } catch {
                releaseTrackOnly();
              }
            }
            if (trackRef.current && document.visibilityState === 'visible') {
              scheduleIdleRelease();
            } else {
              releaseTrackOnly();
            }
          } else {
            releaseTrackOnly();
          }
          updateMode('off');
        } else {
          // target === 'led'
          clearIdleTimer();
          const hasMedia =
            typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia);

          if (!hasMedia || supportRef.current === 'unsupported') {
            if (allowFallbackRef.current) {
              desiredModeRef.current = 'screen';
              updateMode('screen');
              continue;
            }
            desiredModeRef.current = 'off';
            updateMode('off');
            onStatusMessageRef.current?.(
              'Rear LED torch is unavailable on this browser. Enable Screen Light Fallback in Settings.',
              'error'
            );
            break;
          }

          const needsAcquire = !trackRef.current || trackRef.current.readyState !== 'live';
          if (needsAcquire) setBusy(true);

          try {
            const track = await acquireRearTrack();
            setBusy(false);

            // If the user already tapped OFF or Screen Light while camera was booting, re-loop immediately.
            if (desiredModeRef.current !== 'led') {
              continue;
            }

            if (!torchAppliedRef.current) {
              await track.applyConstraints({
                advanced: [{ torch: true } as TorchConstraintSet],
              });
              torchAppliedRef.current = true;
            }

            if (desiredModeRef.current !== 'led') {
              continue;
            }
            updateMode('led');
          } catch (err) {
            setBusy(false);
            releaseTrackOnly();
            const name = (err as { name?: string })?.name ?? '';

            if (desiredModeRef.current !== 'led') {
              continue;
            }

            if (name === 'NoTorchCapability') {
              if (allowFallbackRef.current) {
                desiredModeRef.current = 'screen';
                updateMode('screen');
                onStatusMessageRef.current?.(
                  'Rear LED is not supported here — switched to Screen Light.',
                  'default'
                );
                continue;
              }
              desiredModeRef.current = 'off';
              updateMode('off');
              onStatusMessageRef.current?.(
                'No controllable rear LED flash found. Enable Screen Light Fallback in Settings.',
                'error'
              );
            } else if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
              updatePermission('denied');
              if (allowFallbackRef.current) {
                desiredModeRef.current = 'screen';
                updateMode('screen');
                onStatusMessageRef.current?.(
                  'Camera permission denied — using Screen Light instead.',
                  'default'
                );
                continue;
              }
              desiredModeRef.current = 'off';
              updateMode('off');
              onStatusMessageRef.current?.(
                'Camera permission is required to control the rear LED flashlight.',
                'error'
              );
            } else if (name === 'NotReadableError' || name === 'TrackStartError') {
              if (allowFallbackRef.current) {
                desiredModeRef.current = 'screen';
                updateMode('screen');
                onStatusMessageRef.current?.(
                  'Camera is busy in another app — using Screen Light.',
                  'default'
                );
                continue;
              }
              desiredModeRef.current = 'off';
              updateMode('off');
              onStatusMessageRef.current?.('Camera is currently in use by another app.', 'error');
            } else {
              if (name === 'OverconstrainedError' || name === 'NotFoundError' || name === 'TypeError') {
                updateSupport('unsupported');
              }
              if (allowFallbackRef.current) {
                desiredModeRef.current = 'screen';
                updateMode('screen');
                onStatusMessageRef.current?.(
                  'Rear LED unavailable — switched to Screen Light.',
                  'default'
                );
                continue;
              }
              desiredModeRef.current = 'off';
              updateMode('off');
              onStatusMessageRef.current?.(
                'Could not start the rear LED flashlight. Enable Screen Light Fallback in Settings.',
                'error'
              );
            }
          }
        }

        // Exit loop only when no newer desired state arrived mid-await.
        if (desiredModeRef.current === target) {
          break;
        }
      }
    } finally {
      setBusy(false);
      syncRunningRef.current = false;
    }
  }, [
    acquireRearTrack,
    clearIdleTimer,
    releaseTrackOnly,
    scheduleIdleRelease,
    updateMode,
    updatePermission,
    updateSupport,
  ]);

  const prewarm = useCallback(() => {
    if (!instantTorchRef.current) return;
    if (permissionRef.current !== 'granted') return;
    if (supportRef.current === 'unsupported') return;
    if (typeof document === 'undefined' || document.visibilityState !== 'visible') return;
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) return;
    if (trackRef.current && trackRef.current.readyState === 'live') {
      if (desiredModeRef.current === 'off') scheduleIdleRelease();
      return;
    }

    void acquireRearTrack()
      .then(() => {
        if (desiredModeRef.current === 'off' && document.visibilityState === 'visible') {
          scheduleIdleRelease();
        } else if (desiredModeRef.current === 'off') {
          releaseTrackOnly();
        }
      })
      .catch(() => {
        // Silent best-effort prewarm; real toggle handles and surfaces any error.
      });
  }, [acquireRearTrack, releaseTrackOnly, scheduleIdleRelease]);

  // React to instantTorch toggle changes
  useEffect(() => {
    instantTorchRef.current = instantTorch;
    if (!instantTorch) {
      if (desiredModeRef.current === 'off') {
        releaseTrackOnly();
      } else {
        clearIdleTimer();
      }
    } else if (permissionRef.current === 'granted' && desiredModeRef.current === 'off') {
      prewarm();
    }
  }, [clearIdleTimer, instantTorch, prewarm, releaseTrackOnly]);

  // Reschedule or clear idle warm release when Battery Mode or Dark Standby changes
  useEffect(() => {
    if (
      trackRef.current &&
      trackRef.current.readyState === 'live' &&
      desiredModeRef.current === 'off' &&
      typeof document !== 'undefined' &&
      document.visibilityState === 'visible'
    ) {
      scheduleIdleRelease();
    }
  }, [batteryFriendly, keepWarmIndefinitely, scheduleIdleRelease]);

  // Observe camera permission & pre-warm automatically when already granted
  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) return;
    let statusObj: PermissionStatus | null = null;
    let cancelled = false;

    const handleChange = () => {
      if (!statusObj || cancelled) return;
      const mapped: CameraPermissionState =
        statusObj.state === 'granted' || statusObj.state === 'denied' ? statusObj.state : 'prompt';
      updatePermission(mapped);
      if (mapped === 'granted') {
        prewarm();
      } else if (mapped === 'denied') {
        releaseTrackOnly();
      }
    };

    navigator.permissions
      ?.query({ name: 'camera' as PermissionName })
      .then((status) => {
        if (cancelled) return;
        statusObj = status;
        handleChange();
        status.addEventListener?.('change', handleChange);
      })
      .catch(() => {
        // permissions.query({ name: 'camera' }) unsupported on this browser.
      });

    return () => {
      cancelled = true;
      statusObj?.removeEventListener?.('change', handleChange);
    };
  }, [prewarm, releaseTrackOnly, updatePermission]);

  // Release idle warm track immediately when backgrounded (never kill an actively ON LED!)
  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        if (desiredModeRef.current === 'off') {
          releaseTrackOnly();
        }
      } else if (desiredModeRef.current === 'off' && permissionRef.current === 'granted') {
        prewarm();
      }
    };

    const handlePageHide = () => {
      if (desiredModeRef.current === 'off') {
        releaseTrackOnly();
      }
    };

    const handleFocus = () => {
      if (desiredModeRef.current === 'off' && permissionRef.current === 'granted') {
        prewarm();
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('focus', handleFocus);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('focus', handleFocus);
      releaseTrackOnly();
    };
  }, [prewarm, releaseTrackOnly]);

  const requestCameraAccess = useCallback(async (): Promise<{ ok: boolean; message: string }> => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      updatePermission('unsupported');
      updateSupport('unsupported');
      return { ok: false, message: 'This browser does not expose camera or rear LED controls.' };
    }
    // Re-probe cleanly when user explicitly taps Allow / Check LED.
    updateSupport('unknown');
    releaseTrackOnly();
    setBusy(true);
    try {
      await acquireRearTrack();
      if (instantTorchRef.current) {
        scheduleIdleRelease();
      } else {
        releaseTrackOnly();
      }
      return { ok: true, message: 'Camera allowed — rear LED is armed for instant toggle.' };
    } catch (err) {
      const name = (err as { name?: string })?.name ?? '';
      if (name === 'NoTorchCapability') {
        return {
          ok: true,
          message: 'Camera allowed, but this browser has no rear LED API. Screen Light is ready instead.',
        };
      }
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        updatePermission('denied');
        return {
          ok: false,
          message: 'Camera permission was denied. Allow it in browser site settings for the rear LED.',
        };
      }
      if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        updateSupport('unsupported');
        return { ok: false, message: 'No rear camera found on this device. Use Screen Light instead.' };
      }
      return { ok: false, message: 'Could not access the camera. Close any app using it and try again.' };
    } finally {
      setBusy(false);
    }
  }, [acquireRearTrack, releaseTrackOnly, scheduleIdleRelease, updatePermission, updateSupport]);

  const turnOn = useCallback(
    (allowScreenFallback: boolean): FlashlightMode => {
      allowFallbackRef.current = allowScreenFallback;
      const hasMedia =
        typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia);

      if (!hasMedia || supportRef.current === 'unsupported') {
        if (allowScreenFallback) {
          desiredModeRef.current = 'screen';
          updateMode('screen');
          void syncHardware();
          return 'screen';
        }
        desiredModeRef.current = 'off';
        updateMode('off');
        onStatusMessageRef.current?.(
          'Rear LED torch is unavailable on this browser. Enable Screen Light Fallback in Settings.',
          'error'
        );
        return 'off';
      }

      if (permissionRef.current === 'denied' && allowScreenFallback) {
        desiredModeRef.current = 'screen';
        updateMode('screen');
        void syncHardware();
        return 'screen';
      }

      desiredModeRef.current = 'led';
      // Flip UI optimistically only when permission is already granted or track is warm;
      // while waiting on the first-time browser permission popup, keep OFF + busy state.
      const hasLiveTrack = Boolean(trackRef.current && trackRef.current.readyState === 'live');
      if (hasLiveTrack || permissionRef.current === 'granted') {
        updateMode('led');
      } else {
        setBusy(true);
      }
      void syncHardware();
      return 'led';
    },
    [syncHardware, updateMode]
  );

  const turnOff = useCallback((): FlashlightMode => {
    desiredModeRef.current = 'off';
    updateMode('off');
    void syncHardware();
    return 'off';
  }, [syncHardware, updateMode]);

  const openScreenLight = useCallback((): FlashlightMode => {
    desiredModeRef.current = 'screen';
    updateMode('screen');
    void syncHardware();
    return 'screen';
  }, [syncHardware, updateMode]);

  const toggle = useCallback(
    (allowScreenFallback: boolean): FlashlightMode => {
      if (desiredModeRef.current !== 'off') {
        return turnOff();
      }
      return turnOn(allowScreenFallback);
    },
    [turnOff, turnOn]
  );

  const releaseHardware = useCallback(() => {
    desiredModeRef.current = 'off';
    releaseTrackOnly();
    updateMode('off');
  }, [releaseTrackOnly, updateMode]);

  const getMode = useCallback(() => desiredModeRef.current, []);

  return useMemo(
    () => ({
      mode,
      isOn: mode !== 'off',
      isWarm,
      busy,
      torchSupport,
      cameraPermission,
      toggle,
      turnOn,
      turnOff,
      openScreenLight,
      releaseHardware,
      prewarm,
      requestCameraAccess,
      getMode,
    }),
    [
      busy,
      cameraPermission,
      getMode,
      isWarm,
      mode,
      openScreenLight,
      prewarm,
      releaseHardware,
      requestCameraAccess,
      toggle,
      torchSupport,
      turnOff,
      turnOn,
    ]
  );
}
