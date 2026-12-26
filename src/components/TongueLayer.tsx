export interface TongueState {
  visible: boolean;
  progress: number;
  x: number;
  y: number;
  angleRad: number;
  lengthPx: number;
}

/**
 * Separate glossy dark-ember forked serpent tongue layer anchored directly
 * to the viewport-projected snout landmark from StageEngine.
 */
export function TongueLayer({ state }: { state: TongueState }) {
  if (!state.visible || state.progress <= 0) return null;

  // Quick dart out (0..0.32), rapid quiver flick (0.32..0.70), smooth retract (0.70..1.0)
  const p = state.progress;
  let ext = 0;
  let wag = 0;
  if (p < 0.32) {
    const t = p / 0.32;
    ext = 1 - Math.pow(1 - t, 3);
  } else if (p < 0.72) {
    const t = (p - 0.32) / 0.4;
    ext = 1.0 - 0.08 * Math.sin(t * Math.PI * 2);
    wag = Math.sin(t * Math.PI * 4) * 5.5;
  } else {
    const t = (p - 0.72) / 0.28;
    ext = 1 - t * t;
    wag = (1 - t) * 1.5;
  }

  const len = Math.max(24, state.lengthPx * ext);
  const angleDeg = (state.angleRad * 180) / Math.PI;
  const forkLen = len * 0.32;
  const forkSpread = 6.5 * ext;

  return (
    <svg
      aria-hidden="true"
      className="pointer-events-none fixed z-10 overflow-visible"
      style={{
        left: `${state.x}px`,
        top: `${state.y}px`,
        width: '1px',
        height: '1px',
        opacity: Math.min(1, ext * 1.4),
        transform: `rotate(${angleDeg}deg)`,
        transformOrigin: '0 0',
      }}
      viewBox="0 0 1 1"
    >
      <defs>
        <linearGradient id="apTongueGrad" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#1C1110" />
          <stop offset="45%" stopColor="#6D2719" />
          <stop offset="86%" stopColor="#D65B35" />
          <stop offset="100%" stopColor="#FFB15C" />
        </linearGradient>
      </defs>
      {/* Subtle dark stem & upper warm specular catchlight */}
      <path
        d={`M 0 0 Q ${len * 0.45} ${wag * 0.4} ${len - forkLen} ${wag * 0.8}`}
        fill="none"
        stroke="url(#apTongueGrad)"
        strokeWidth={2.6 * (0.65 + 0.35 * ext)}
        strokeLinecap="round"
      />
      <path
        d={`M ${len - forkLen} ${wag * 0.8} Q ${len - forkLen * 0.4} ${wag - forkSpread * 0.45} ${len} ${wag - forkSpread}`}
        fill="none"
        stroke="url(#apTongueGrad)"
        strokeWidth={1.3}
        strokeLinecap="round"
      />
      <path
        d={`M ${len - forkLen} ${wag * 0.8} Q ${len - forkLen * 0.4} ${wag + forkSpread * 0.45} ${len} ${wag + forkSpread}`}
        fill="none"
        stroke="url(#apTongueGrad)"
        strokeWidth={1.3}
        strokeLinecap="round"
      />
      {/* Wet rim highlight */}
      <path
        d={`M ${len * 0.1} -0.5 Q ${len * 0.48} ${wag * 0.4 - 0.5} ${len - forkLen} ${wag * 0.8 - 0.4}`}
        fill="none"
        stroke="rgba(255, 177, 92, 0.55)"
        strokeWidth={0.65}
        strokeLinecap="round"
      />
    </svg>
  );
}
