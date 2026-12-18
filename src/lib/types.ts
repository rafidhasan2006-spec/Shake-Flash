import type { EnginePhase, ShakeGesture } from './shakeEngine';

export type MotionStatus =
  | 'listening'
  | 'waiting'
  | 'paused'
  | 'needs-permission'
  | 'denied'
  | 'unsupported';

export interface GestureLogEntry {
  id: string;
  gesture: ShakeGesture;
  timeLabel: string;
  actionTaken: string;
  source: 'sensor' | 'test';
}

export interface LiveMotionReadout {
  currentG: number;
  peakG: number;
  phase: EnginePhase;
}
