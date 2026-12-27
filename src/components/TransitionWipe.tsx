import { useEffect, useRef } from 'react';
import type { ParticleStyle, ThemeConfig } from '../themes/types';

interface TransitionWipeProps {
  active: boolean;
  wipeKey: number;
  targetTheme: ThemeConfig;
  onSwapPoint: () => void;
  onComplete: () => void;
}

function resolveMaterialStyle(theme: ThemeConfig): ParticleStyle {
  if (theme.shaderMode === 0) return 'rain';
  if (theme.shaderMode === 1) return 'embers';
  return theme.procedural?.particleStyle ?? 'dust';
}

/**
 * Material-specific theme transition wipe (<= 1.1s, strictly < 1.2s):
 * - rain / mist / snow sweep down from top
 * - embers / sparks / petals / dust / spores dissolve upward
 * Never flashes white (strictly uses target theme palette) and safely restarts on rapid clicks.
 */
export function TransitionWipe({
  active,
  wipeKey,
  targetTheme,
  onSwapPoint,
  onComplete,
}: TransitionWipeProps) {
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
    canvas.width = Math.max(1, Math.floor(w * dpr));
    canvas.height = Math.max(1, Math.floor(h * dpr));
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      swapRef.current();
      doneRef.current();
      return;
    }
    ctx.scale(dpr, dpr);

    const { base, deepRgb, coreRgb, lightRgb } = targetTheme.palette;
    const material = resolveMaterialStyle(targetTheme);
    const isFalling = material === 'rain' || material === 'snow' || material === 'mist';
    const isLight = targetTheme.isLight;

    const count = material === 'mist' ? 28 : material === 'petals' ? 54 : 84;
    const items = Array.from({ length: count }, () => ({
      x: Math.random() * w,
      offset: (Math.random() - 0.5) * 180,
      size:
        material === 'mist'
          ? 70 + Math.random() * 120
          : material === 'petals'
            ? 5 + Math.random() * 8
            : material === 'snow'
              ? 2 + Math.random() * 4.5
              : material === 'rain'
                ? 1 + Math.random() * 1.5
                : 2.2 + Math.random() * 5.2,
      len:
        material === 'rain'
          ? 44 + Math.random() * 92
          : material === 'sparks'
            ? 24 + Math.random() * 52
            : 18 + Math.random() * 34,
      angle: Math.random() * Math.PI * 2,
      alpha: 0.42 + Math.random() * 0.54,
    }));

    const startTime = performance.now();
    const duration = 1080; // strictly <= 1.2s
    const swapAt = 540;
    let swapped = false;
    let cancelled = false;
    let rafId = 0;

    const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

    const drawItem = (it: (typeof items)[number], x: number, y: number, alpha: number, p: number) => {
      if (alpha <= 0.01) return;
      const inkRgb = isLight ? coreRgb : lightRgb;
      if (material === 'rain') {
        ctx.strokeStyle = `rgba(${inkRgb}, ${alpha * 0.72})`;
        ctx.lineWidth = it.size;
        ctx.beginPath();
        ctx.moveTo(x, y - it.len * 0.5);
        ctx.lineTo(x - it.len * 0.14, y + it.len * 0.5);
        ctx.stroke();
      } else if (material === 'sparks') {
        ctx.strokeStyle = `rgba(${inkRgb}, ${alpha * 0.9})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + Math.sin(it.angle) * 14, y + it.len * 0.48);
        ctx.stroke();
      } else if (material === 'petals') {
        ctx.save();
        ctx.translate(x + Math.sin(p * 5 + it.angle) * 26, y);
        ctx.rotate(it.angle + p * 3.4);
        ctx.fillStyle = `rgba(${inkRgb}, ${alpha * 0.85})`;
        ctx.beginPath();
        ctx.ellipse(0, 0, it.size * 1.15, it.size * 0.56, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (material === 'mist') {
        const g = ctx.createRadialGradient(x, y, 0, x, y, it.size);
        g.addColorStop(0, `rgba(${inkRgb}, ${alpha * 0.24})`);
        g.addColorStop(1, `rgba(${deepRgb}, 0)`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, it.size, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // embers, snow, dust, spores
        ctx.fillStyle = `rgba(${inkRgb}, ${alpha})`;
        ctx.beginPath();
        ctx.arc(x, y, it.size * 0.55, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const frame = (now: number) => {
      if (cancelled) return;
      const elapsed = now - startTime;
      if (elapsed >= swapAt && !swapped) {
        swapped = true;
        swapRef.current();
      }

      ctx.clearRect(0, 0, w, h);

      if (elapsed < swapAt) {
        const p = Math.max(0, Math.min(1, (elapsed - 60) / (swapAt - 80)));
        const e = easeInOut(p);
        const frontY = isFalling ? h * e : h * (1 - e);

        ctx.fillStyle = base;
        if (isFalling) {
          ctx.fillRect(0, 0, w, frontY + 14);
          const grad = ctx.createLinearGradient(0, frontY - 40, 0, frontY + 140);
          grad.addColorStop(0, base);
          grad.addColorStop(0.5, `rgba(${coreRgb}, 0.34)`);
          grad.addColorStop(1, `rgba(${coreRgb}, 0)`);
          ctx.fillStyle = grad;
          ctx.fillRect(0, frontY - 40, w, 180);
        } else {
          ctx.fillRect(0, frontY, w, h - frontY + 14);
          const grad = ctx.createLinearGradient(0, frontY - 140, 0, frontY + 40);
          grad.addColorStop(0, `rgba(${coreRgb}, 0)`);
          grad.addColorStop(0.5, `rgba(${coreRgb}, 0.34)`);
          grad.addColorStop(1, base);
          ctx.fillStyle = grad;
          ctx.fillRect(0, frontY - 140, w, 180);
        }

        const env = Math.sin(p * Math.PI);
        for (const it of items) {
          const y = frontY + it.offset * (1 - p * 0.45);
          drawItem(it, it.x, y, it.alpha * env, p);
        }
      } else {
        const clearP = Math.max(0, Math.min(1, (elapsed - (swapAt + 20)) / (duration - swapAt - 40)));
        const e = easeInOut(clearP);
        ctx.globalAlpha = 1 - e;
        ctx.fillStyle = base;
        ctx.fillRect(0, 0, w, h);
        ctx.globalAlpha = 1;

        for (const it of items) {
          const travel = clearP * (isFalling ? 260 : -240);
          const y = (isFalling ? h * 0.52 : h * 0.48) + it.offset * 3.2 + travel;
          drawItem(it, it.x, y, it.alpha * (1 - clearP) * 0.78, clearP);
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
    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      ctx.clearRect(0, 0, w, h);
    };
  }, [active, wipeKey, targetTheme]);

  if (!active) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 z-50 w-full h-[100dvh] pointer-events-none"
    />
  );
}
