import { useEffect, useRef } from 'react';

interface ForegroundCoilProps {
  visible: boolean;
  parallaxX: number;
  parallaxY: number;
  reducedMotion: boolean;
}

/**
 * Separate foreground serpent coil layer that physically passes over
 * the lower edge of Theme B's tall rounded glass panel (Section 7.1 & B08).
 * Procedurally rendered onto a HiDPI canvas using the locked palette
 * (#1C1110, #35201C, #D65B35, #FFB15C) with zero cutout halos.
 */
export function ForegroundCoil({ visible, parallaxX, parallaxY, reducedMotion }: ForegroundCoilProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = 520;
    const h = 220;
    canvas.width = w * dpr;
    canvas.height = h * dpr;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, h);

    // Helper: cubic Bezier point & tangent
    const p0 = { x: -34, y: 158 };
    const p1 = { x: 140, y: 66 };
    const p2 = { x: 332, y: 148 };
    const p3 = { x: 554, y: 92 };

    const sample = (t: number) => {
      const mt = 1 - t;
      const x = mt * mt * mt * p0.x + 3 * mt * mt * t * p1.x + 3 * mt * t * t * p2.x + t * t * t * p3.x;
      const y = mt * mt * mt * p0.y + 3 * mt * mt * t * p1.y + 3 * mt * t * t * p2.y + t * t * t * p3.y;
      const dx = 3 * mt * mt * (p1.x - p0.x) + 6 * mt * t * (p2.x - p1.x) + 3 * t * t * (p3.x - p2.x);
      const dy = 3 * mt * mt * (p1.y - p0.y) + 6 * mt * t * (p2.y - p1.y) + 3 * t * t * (p3.y - p2.y);
      const len = Math.hypot(dx, dy) || 1;
      return { x, y, tx: dx / len, ty: dy / len, nx: -dy / len, ny: dx / len };
    };

    const drawCoilPath = (offsetY = 0) => {
      const steps = 64;
      const upper: { x: number; y: number }[] = [];
      const lower: { x: number; y: number }[] = [];
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const s = sample(t);
        const radius = 34 + Math.sin(t * Math.PI) * 14;
        upper.push({ x: s.x + s.nx * -radius, y: s.y + s.ny * -radius + offsetY });
        lower.push({ x: s.x + s.nx * radius, y: s.y + s.ny * radius + offsetY });
      }
      ctx.beginPath();
      ctx.moveTo(upper[0].x, upper[0].y);
      for (let i = 1; i < upper.length; i++) ctx.lineTo(upper[i].x, upper[i].y);
      for (let i = lower.length - 1; i >= 0; i--) ctx.lineTo(lower[i].x, lower[i].y);
      ctx.closePath();
    };

    // 1. Soft contact shadow cast onto the glass panel edge beneath the coil
    ctx.save();
    ctx.filter = 'blur(14px)';
    drawCoilPath(16);
    ctx.fillStyle = 'rgba(12, 6, 6, 0.72)';
    ctx.fill();
    ctx.restore();

    // 2. Clip to organic curved serpent body silhouette
    ctx.save();
    drawCoilPath(0);
    ctx.clip();

    // Base dark obsidian body gradient illuminated softly from upper-right
    const bodyGrad = ctx.createLinearGradient(0, 48, 0, 186);
    bodyGrad.addColorStop(0.0, '#FFB15C');
    bodyGrad.addColorStop(0.09, '#D65B35');
    bodyGrad.addColorStop(0.24, '#35201C');
    bodyGrad.addColorStop(0.58, '#1C1110');
    bodyGrad.addColorStop(0.90, '#140B0A');
    bodyGrad.addColorStop(1.0, '#35201C');
    ctx.fillStyle = bodyGrad;
    ctx.fillRect(0, 0, w, h);

    // 3. Overlapping hexagonal copper-edged scales aligned along coil tangent
    const cols = 42;
    const rows = 9;
    for (let c = 0; c <= cols; c++) {
      const t = c / cols;
      const s = sample(t);
      const radius = 35 + Math.sin(t * Math.PI) * 14;
      const stagger = c % 2 === 0 ? 0 : 0.5;
      const angle = Math.atan2(s.ty, s.tx);

      for (let r = 0; r < rows; r++) {
        const v = ((r + stagger) / rows) * 2 - 1; // -1 (top rim) -> +1 (underside)
        const offset = v * radius * 0.96;
        const sx = s.x + s.nx * offset;
        const sy = s.y + s.ny * offset;

        const scaleW = 11.5;
        const scaleH = 7.4 * (1 - 0.25 * Math.abs(v));
        const rimFactor = Math.max(0, 1 - (v + 1) * 0.72); // bright on upper edge
        const warmFactor = Math.max(0, 1 - Math.abs(v + 0.55) * 1.15);

        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(angle);

        // Diamond-hex reptile scale silhouette
        ctx.beginPath();
        ctx.moveTo(-scaleW * 0.62, 0);
        ctx.lineTo(-scaleW * 0.14, -scaleH);
        ctx.lineTo(scaleW * 0.55, -scaleH * 0.56);
        ctx.lineTo(scaleW * 0.72, 0);
        ctx.lineTo(scaleW * 0.55, scaleH * 0.56);
        ctx.lineTo(-scaleW * 0.14, scaleH);
        ctx.closePath();

        // Dark glossy scale core
        const scGrad = ctx.createRadialGradient(-2, -scaleH * 0.45, 0.5, 0, 0, scaleW * 0.9);
        scGrad.addColorStop(0, `rgba(255, 177, 92, ${0.06 + rimFactor * 0.42})`);
        scGrad.addColorStop(0.42, `rgba(53, 32, 28, ${0.95})`);
        scGrad.addColorStop(1, '#1C1110');
        ctx.fillStyle = scGrad;
        ctx.fill();

        // Burnished copper bevel edge
        ctx.lineWidth = 0.85 + rimFactor * 0.55;
        if (rimFactor > 0.58) {
          ctx.strokeStyle = `rgba(255, 177, 92, ${0.32 + rimFactor * 0.62})`;
        } else {
          ctx.strokeStyle = `rgba(214, 91, 53, ${0.14 + warmFactor * 0.48})`;
        }
        ctx.stroke();

        ctx.restore();
      }
    }

    // 4. Strong specular warm rim sweep across upper crest
    const rimGrad = ctx.createLinearGradient(0, 46, 0, 118);
    rimGrad.addColorStop(0, 'rgba(255, 177, 92, 0.52)');
    rimGrad.addColorStop(0.35, 'rgba(214, 91, 53, 0.16)');
    rimGrad.addColorStop(1, 'rgba(28, 17, 16, 0)');
    ctx.globalCompositeOperation = 'screen';
    ctx.fillStyle = rimGrad;
    ctx.fillRect(0, 0, w, h);

    // Subtle soft atmospheric fade at extreme left & right ends so it dissolves naturally into darkness
    ctx.globalCompositeOperation = 'destination-in';
    const endFade = ctx.createLinearGradient(0, 0, w, 0);
    endFade.addColorStop(0.0, 'rgba(0,0,0,0)');
    endFade.addColorStop(0.14, 'rgba(0,0,0,1)');
    endFade.addColorStop(0.84, 'rgba(0,0,0,1)');
    endFade.addColorStop(1.0, 'rgba(0,0,0,0)');
    ctx.fillStyle = endFade;
    ctx.fillRect(0, 0, w, h);

    ctx.restore();
  }, []);

  const transform = reducedMotion
    ? 'translate3d(0, 0, 0)'
    : `translate3d(${parallaxX * -14}px, ${parallaxY * 8}px, 0)`;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none select-none absolute z-30 hidden lg:block transition-all duration-700"
      style={{
        insetInlineStart: '-24px',
        insetBlockStart: 'calc(clamp(84px, 12vh, 118px) + clamp(360px, 62vh, 520px) - 122px)',
        inlineSize: 'clamp(340px, 28vw, 430px)',
        blockSize: '182px',
        opacity: visible ? 1 : 0,
        transform: visible ? transform : 'translate3d(-34px, 28px, 0)',
        transitionTimingFunction: 'cubic-bezier(0.16, 1, 0.3, 1)',
      }}
    >
      <canvas ref={canvasRef} className="w-full h-full block" />
    </div>
  );
}
