import { useEffect, useRef } from 'react';
import type { ThemeConfig } from '../themes/types';

interface TransitionWipeProps {
  active: boolean;
  targetTheme: ThemeConfig;
  onSwapPoint: () => void;
  onComplete: () => void;
}

/**
 * 1.2s palette-locked switch wipe transition:
 * - Rising wipe (embers, sparks, petals, dust, spores) sweeps up from bottom
 * - Falling wipe (rain, snow, mist) sweeps down from top
 * Uses the exact target theme's base / core / light hexes with zero white flash.
 */
export function TransitionWipe({ active, targetTheme, onSwapPoint, onComplete }: TransitionWipeProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const swapRef = useRef(onSwapPoint);
  const doneRef = useRef(onComplete);
  swapRef.current = onSwapPoint;
  doneRef.current = onComplete;

  useEffect(() => {
    if (!active) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const w = window.innerWidth;
    const h = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);

    const { base, coreRgb, lightRgb } = targetTheme.palette;
    const isRising = targetTheme.transition.wipeType === 'embers';

    const count = 88;
    const items = Array.from({ length: count }, () => ({
      x: Math.random() * w,
      offset: (Math.random() - 0.5) * 160,
      size: isRising ? 2.5 + Math.random() * 6 : 1 + Math.random() * 1.6,
      len: isRising ? 18 + Math.random() * 44 : 42 + Math.random() * 96,
      alpha: 0.45 + Math.random() * 0.55,
    }));

    const startTime = performance.now();
    const duration = 1200;
    const swapAt = 650;
    let swapped = false;
    let rafId = 0;

    const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

    const frame = (now: number) => {
      const elapsed = now - startTime;
      if (elapsed >= swapAt && !swapped) {
        swapped = true;
        swapRef.current();
      }

      ctx.clearRect(0, 0, w, h);

      if (elapsed < 650) {
        const p = Math.max(0, Math.min(1, (elapsed - 140) / 480));
        const e = easeInOut(p);
        const frontY = isRising ? h * (1 - e) : h * e;

        ctx.fillStyle = base;
        if (isRising) {
          ctx.fillRect(0, frontY, w, h - frontY + 12);
          const grad = ctx.createLinearGradient(0, frontY - 120, 0, frontY + 40);
          grad.addColorStop(0, `rgba(${coreRgb}, 0)`);
          grad.addColorStop(0.55, `rgba(${coreRgb}, 0.34)`);
          grad.addColorStop(1, base);
          ctx.fillStyle = grad;
          ctx.fillRect(0, frontY - 120, w, 160);
        } else {
          ctx.fillRect(0, 0, w, frontY + 12);
          const grad = ctx.createLinearGradient(0, frontY - 40, 0, frontY + 130);
          grad.addColorStop(0, base);
          grad.addColorStop(0.45, `rgba(${coreRgb}, 0.30)`);
          grad.addColorStop(1, `rgba(${coreRgb}, 0)`);
          ctx.fillStyle = grad;
          ctx.fillRect(0, frontY - 40, w, 170);
        }

        for (const it of items) {
          const y = frontY + it.offset * (1 - p * 0.45);
          if (isRising) {
            ctx.fillStyle = `rgba(${lightRgb}, ${it.alpha * Math.sin(p * Math.PI)})`;
            ctx.beginPath();
            ctx.arc(it.x, y, it.size * 0.55, 0, Math.PI * 2);
            ctx.fill();
          } else {
            ctx.strokeStyle = `rgba(${lightRgb}, ${it.alpha * 0.72 * Math.sin(p * Math.PI)})`;
            ctx.lineWidth = it.size;
            ctx.beginPath();
            ctx.moveTo(it.x, y - it.len * 0.5);
            ctx.lineTo(it.x - it.len * 0.14, y + it.len * 0.5);
            ctx.stroke();
          }
        }
      } else {
        const clearP = Math.max(0, Math.min(1, (elapsed - 700) / 480));
        const e = easeInOut(clearP);
        ctx.globalAlpha = 1 - e;
        ctx.fillStyle = base;
        ctx.fillRect(0, 0, w, h);
        ctx.globalAlpha = 1;

        for (const it of items) {
          const travel = clearP * (isRising ? -220 : 260);
          const y = (isRising ? h * 0.45 : h * 0.55) + it.offset * 3.5 + travel;
          const a = it.alpha * (1 - clearP) * 0.72;
          if (isRising) {
            ctx.fillStyle = `rgba(${lightRgb}, ${a})`;
            ctx.beginPath();
            ctx.arc(it.x, y, it.size * 0.5, 0, Math.PI * 2);
            ctx.fill();
          } else {
            ctx.strokeStyle = `rgba(${lightRgb}, ${a * 0.7})`;
            ctx.lineWidth = it.size;
            ctx.beginPath();
            ctx.moveTo(it.x, y - it.len * 0.4);
            ctx.lineTo(it.x - it.len * 0.12, y + it.len * 0.4);
            ctx.stroke();
          }
        }
      }

      if (elapsed < duration) {
        rafId = requestAnimationFrame(frame);
      } else {
        ctx.clearRect(0, 0, w, h);
        doneRef.current();
      }
    };

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, [active, targetTheme]);

  if (!active) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 z-50 w-full h-full pointer-events-none"
    />
  );
}
