import { useEffect, useRef } from 'react';
import type { EnginePhase } from '../lib/shakeEngine';

export interface WaveSample {
  timeMs: number;
  gForce: number;
  isPeak?: boolean;
  phase: EnginePhase;
}

interface AccelerometerCanvasProps {
  samplesRef: React.MutableRefObject<WaveSample[]>;
  thresholdG: number;
  isListening: boolean;
}

const WINDOW_MS = 4500;
const MAX_G = 4.4;

export function AccelerometerCanvas({
  samplesRef,
  thresholdG,
  isListening,
}: AccelerometerCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = container.clientWidth || 600;
    const height = 168;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = Math.max(240, container.clientWidth);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(container);

    let rafId = 0;

    const draw = () => {
      const now = performance.now();
      const samples = samplesRef.current;

      // Prune samples older than visible window
      const cutoff = now - WINDOW_MS - 300;
      while (samples.length > 0 && samples[0].timeMs < cutoff) {
        samples.shift();
      }

      const padLeft = 34;
      const padRight = 10;
      const padTop = 12;
      const padBottom = 18;
      const plotW = Math.max(10, width - padLeft - padRight);
      const plotH = Math.max(10, height - padTop - padBottom);

      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = '#0F1115';
      ctx.fillRect(0, 0, width, height);

      // Horizontal reference grid lines
      ctx.font = '11px "JetBrains Mono", monospace';
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'right';
      for (let g = 0; g <= 4; g += 1) {
        const y = padTop + plotH - (g / MAX_G) * plotH;
        ctx.strokeStyle = '#1D2129';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(padLeft, y);
        ctx.lineTo(padLeft + plotW, y);
        ctx.stroke();

        ctx.fillStyle = '#6E7787';
        ctx.fillText(`${g}g`, padLeft - 6, y);
      }

      const toX = (t: number) => padLeft + ((t - (now - WINDOW_MS)) / WINDOW_MS) * plotW;
      const toY = (g: number) =>
        padTop + plotH - (Math.min(MAX_G, Math.max(0, g)) / MAX_G) * plotH;

      // Shade post-trigger cooldown lockout regions
      for (let i = 1; i < samples.length; i++) {
        const prev = samples[i - 1];
        const curr = samples[i];
        if (curr.phase === 'cooldown') {
          const x1 = Math.max(padLeft, toX(prev.timeMs));
          const x2 = Math.min(padLeft + plotW, toX(curr.timeMs));
          if (x2 > x1) {
            ctx.fillStyle = 'rgba(147, 197, 253, 0.08)';
            ctx.fillRect(x1, padTop, x2 - x1, plotH);
          }
        }
      }

      // Threshold dashed amber line
      const threshY = toY(thresholdG);
      ctx.save();
      ctx.setLineDash([5, 4]);
      ctx.strokeStyle = 'rgba(245, 166, 35, 0.72)';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(padLeft, threshY);
      ctx.lineTo(padLeft + plotW, threshY);
      ctx.stroke();
      ctx.restore();

      ctx.textAlign = 'left';
      ctx.fillStyle = '#F5A623';
      ctx.fillText(`threshold ${thresholdG.toFixed(1)}g`, padLeft + 6, Math.max(padTop + 8, threshY - 9));

      // Waveform polyline
      if (samples.length > 1) {
        ctx.strokeStyle = isListening ? '#E2E6EE' : '#555E6D';
        ctx.lineWidth = 1.75;
        ctx.lineJoin = 'round';
        ctx.beginPath();
        let started = false;
        for (let i = 0; i < samples.length; i++) {
          const s = samples[i];
          const x = toX(s.timeMs);
          if (x < padLeft - 4) continue;
          const y = toY(s.gForce);
          if (!started) {
            ctx.moveTo(Math.max(padLeft, x), y);
            started = true;
          } else {
            ctx.lineTo(x, y);
          }
        }
        ctx.stroke();

        // Accepted peak markers
        for (let i = 0; i < samples.length; i++) {
          const s = samples[i];
          if (!s.isPeak) continue;
          const x = toX(s.timeMs);
          if (x < padLeft || x > padLeft + plotW) continue;
          const y = toY(s.gForce);
          ctx.fillStyle = '#F5A623';
          ctx.beginPath();
          ctx.arc(x, y, 3.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Subtle bottom time label
      ctx.textAlign = 'right';
      ctx.fillStyle = '#6E7787';
      ctx.fillText('now', padLeft + plotW, height - 6);
      ctx.textAlign = 'left';
      ctx.fillText('-4.5 s', padLeft, height - 6);

      rafId = window.requestAnimationFrame(draw);
    };

    rafId = window.requestAnimationFrame(draw);
    return () => {
      window.cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, [samplesRef, thresholdG, isListening]);

  return (
    <div
      ref={containerRef}
      className="w-full overflow-hidden rounded-lg border border-hairline"
      aria-label="Live high-pass filtered accelerometer g-force waveform"
    >
      <canvas ref={canvasRef} className="block w-full" />
    </div>
  );
}
