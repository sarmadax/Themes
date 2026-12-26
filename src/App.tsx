import { useCallback, useEffect, useRef, useState } from 'react';
import { getAdjacentThemeId, getThemeConfig } from './themes/registry';
import type { ThemeId } from './themes/types';
import { StageEngine } from './scene/stageEngine';
import { GlassUI, type UiRevealState } from './components/GlassUI';
import { TongueLayer, type TongueState } from './components/TongueLayer';
import { TransitionWipe } from './components/TransitionWipe';
import { ThemeCatalogDrawer } from './components/ThemeCatalogDrawer';

const HIDDEN_REVEAL: UiRevealState = {
  sidebar: false,
  topBar: false,
  panelLeft: false,
  panelRight: false,
  bottomStrip: false,
  tallPanel: false,
  stackPanels: false,
  roundPanel: false,
  dock: false,
  foregroundCoil: false,
  icons: false,
  glassSweep: false,
};

function applyCssThemeTokens(id: ThemeId): void {
  const t = getThemeConfig(id);
  const root = document.documentElement;
  root.style.setProperty('--ap-light', t.palette.light);
  root.style.setProperty('--ap-core', t.palette.core);
  root.style.setProperty('--ap-deep', t.palette.deep);
  root.style.setProperty('--ap-base', t.palette.base);
  root.style.setProperty('--ap-light-rgb', t.palette.lightRgb);
  root.style.setProperty('--ap-core-rgb', t.palette.coreRgb);
  root.style.setProperty('--ap-deep-rgb', t.palette.deepRgb);
  root.style.setProperty('--ap-base-rgb', t.palette.baseRgb);
  root.classList.toggle('theme-light', t.isLight);
  root.style.colorScheme = t.isLight ? 'light' : 'dark';
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', t.palette.base);
}

export default function App() {
  const stageMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<StageEngine | null>(null);
  const pendingTexRef = useRef<import('three').Texture | null>(null);
  const inactivityTimerRef = useRef<number | null>(null);
  const pressedArrowsRef = useRef<Set<string>>(new Set());

  const [themeId, setThemeId] = useState<ThemeId>('blue-gaze');
  const [renderThemeId, setRenderThemeId] = useState<ThemeId>('blue-gaze');
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [webglFallback, setWebglFallback] = useState(false);
  const [paused, setPaused] = useState(false);
  const [dimmed, setDimmed] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [fadingOut, setFadingOut] = useState(false);
  const [wipeActive, setWipeActive] = useState(false);
  const [wipeTargetId, setWipeTargetId] = useState<ThemeId>('ember-coil');
  const [reveal, setReveal] = useState<UiRevealState>(HIDDEN_REVEAL);
  const [parallaxNorm, setParallaxNorm] = useState({ x: 0, y: 0 });
  const [tongueState, setTongueState] = useState<TongueState>({
    visible: false,
    progress: 0,
    x: 0,
    y: 0,
    angleRad: 0,
    lengthPx: 0,
  });
  const [stageRipples, setStageRipples] = useState<{ id: number; x: number; y: number }[]>([]);

  const [reducedMotion, setReducedMotion] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(prefers-reduced-motion: reduce)').matches : false
  );

  const activeTheme = getThemeConfig(renderThemeId);
  const wipeTargetTheme = getThemeConfig(wipeTargetId);
  const isMobilePoster = typeof window !== 'undefined' && window.innerWidth < 768;

  const touchActivity = useCallback(() => {
    setDimmed(false);
    if (inactivityTimerRef.current) {
      window.clearTimeout(inactivityTimerRef.current);
    }
    inactivityTimerRef.current = window.setTimeout(() => {
      setDimmed(true);
    }, 20000);
  }, []);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const handler = (e: MediaQueryListEvent) => {
      setReducedMotion(e.matches);
      engineRef.current?.setReducedMotion(e.matches);
    };
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  useEffect(() => {
    applyCssThemeTokens('blue-gaze');
    touchActivity();

    const mount = stageMountRef.current;
    if (!mount) return;

    const engine = new StageEngine(mount, 'blue-gaze', reducedMotion, {
      onIntroTimelineStart: () => {
        setReveal(HIDDEN_REVEAL);
      },
      onUiReveal: (patch) => {
        setReveal((prev) => ({ ...prev, ...patch }));
      },
      onTongueUpdate: (st) => {
        setTongueState(st);
      },
      onWebGLUnavailable: () => {
        setWebglFallback(true);
        setReveal({
          sidebar: true,
          topBar: true,
          panelLeft: true,
          panelRight: true,
          bottomStrip: true,
          tallPanel: true,
          stackPanels: true,
          roundPanel: true,
          dock: true,
          foregroundCoil: true,
          icons: true,
          glassSweep: false,
        });
      },
    });
    engineRef.current = engine;

    const onResize = () => engine.resize();
    window.addEventListener('resize', onResize);

    return () => {
      window.removeEventListener('resize', onResize);
      if (inactivityTimerRef.current) window.clearTimeout(inactivityTimerRef.current);
      engine.dispose();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSwitchTheme = useCallback(
    async (target: ThemeId) => {
      if (target === themeId || switching) return;
      touchActivity();
      setSwitching(true);
      setThemeId(target);

      const engine = engineRef.current;
      if (reducedMotion || !engine || webglFallback) {
        applyCssThemeTokens(target);
        setRenderThemeId(target);
        if (engine) {
          try {
            const tex = await engine.preloadTheme(target);
            engine.applySwitchedTheme(target, tex);
          } catch {
            // Keep clean backdrop
          }
        }
        setSwitching(false);
        return;
      }

      try {
        const preloaded = await engine.preloadTheme(target);
        pendingTexRef.current = preloaded;
      } catch {
        setSwitching(false);
        return;
      }

      setFadingOut(true);
      setWipeTargetId(target);
      setWipeActive(true);
    },
    [themeId, switching, reducedMotion, touchActivity, webglFallback]
  );

  const handleStepTheme = useCallback(
    (delta: -1 | 1) => {
      handleSwitchTheme(getAdjacentThemeId(themeId, delta));
    },
    [themeId, handleSwitchTheme]
  );

  const handleWipeSwap = useCallback(() => {
    applyCssThemeTokens(wipeTargetId);
    setRenderThemeId(wipeTargetId);
    setReveal(HIDDEN_REVEAL);
    setFadingOut(false);
    setTongueState((prev) => ({ ...prev, visible: false }));

    const tex = pendingTexRef.current;
    pendingTexRef.current = null;
    if (engineRef.current) {
      engineRef.current.applySwitchedTheme(wipeTargetId, tex);
    }
  }, [wipeTargetId]);

  const handleWipeComplete = useCallback(() => {
    setWipeActive(false);
    setSwitching(false);
  }, []);

  const handleTogglePause = useCallback(() => {
    touchActivity();
    setPaused((prev) => {
      const next = !prev;
      engineRef.current?.setPaused(next);
      return next;
    });
  }, [touchActivity]);

  // Global keyboard shortcuts
  useEffect(() => {
    const syncArrows = () => {
      const keys = pressedArrowsRef.current;
      let x = 0;
      let y = 0;
      if (keys.has('ArrowLeft')) x -= 1;
      if (keys.has('ArrowRight')) x += 1;
      if (keys.has('ArrowUp')) y += 1;
      if (keys.has('ArrowDown')) y -= 1;
      engineRef.current?.setArrowPan(x, y);
      setParallaxNorm({ x: x * 0.6, y: -y * 0.6 });
    };

    const onKeyDown = (e: KeyboardEvent) => {
      touchActivity();

      if (e.key === 'Escape') {
        if (catalogOpen) {
          setCatalogOpen(false);
          return;
        }
        setDimmed(false);
        pressedArrowsRef.current.clear();
        engineRef.current?.resetView();
        setParallaxNorm({ x: 0, y: 0 });
        return;
      }

      if (e.key === 'g' || e.key === 'G') {
        setCatalogOpen((prev) => !prev);
        return;
      }

      if (catalogOpen) return;

      if (!['Shift', 'Control', 'Alt', 'Meta', 'Tab'].includes(e.key)) {
        const skipped = engineRef.current?.skipIntroToFinal();
        if (skipped && e.key === ' ') return;
      }

      if (e.key === '1') {
        handleSwitchTheme('blue-gaze');
        return;
      }
      if (e.key === '2') {
        handleSwitchTheme('ember-coil');
        return;
      }
      if (e.key === '[') {
        handleStepTheme(-1);
        return;
      }
      if (e.key === ']') {
        handleStepTheme(1);
        return;
      }

      if (e.key === ' ') {
        const activeTag = document.activeElement?.tagName;
        if (activeTag !== 'BUTTON') {
          e.preventDefault();
          engineRef.current?.playIntro(false);
        }
        return;
      }

      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
        e.preventDefault();
        pressedArrowsRef.current.add(e.key);
        syncArrows();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (pressedArrowsRef.current.has(e.key)) {
        pressedArrowsRef.current.delete(e.key);
        syncArrows();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [catalogOpen, handleSwitchTheme, handleStepTheme, touchActivity]);

  // Optional device orientation parallax
  useEffect(() => {
    if (reducedMotion || typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) return;
    const onOrient = (e: DeviceOrientationEvent) => {
      if (e.gamma == null || e.beta == null) return;
      const nx = Math.max(-1, Math.min(1, e.gamma / 28));
      const ny = Math.max(-1, Math.min(1, (e.beta - 40) / 28));
      engineRef.current?.setPointer(
        (nx * 0.5 + 0.5) * window.innerWidth,
        (ny * 0.5 + 0.5) * window.innerHeight
      );
      setParallaxNorm({ x: nx, y: ny });
    };
    window.addEventListener('deviceorientation', onOrient, true);
    return () => window.removeEventListener('deviceorientation', onOrient, true);
  }, [reducedMotion]);

  const handleStagePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      touchActivity();
      engineRef.current?.setPointer(e.clientX, e.clientY);
      const nx = (e.clientX / Math.max(window.innerWidth, 1)) * 2 - 1;
      const ny = (e.clientY / Math.max(window.innerHeight, 1)) * 2 - 1;
      setParallaxNorm({ x: nx, y: ny });
    },
    [touchActivity]
  );

  const handleStagePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      touchActivity();
      if (catalogOpen) return;
      const skipped = engineRef.current?.skipIntroToFinal();
      if (skipped) return;
      engineRef.current?.triggerClick(e.clientX, e.clientY);

      if ((activeTheme.section === 'men' || activeTheme.shaderMode === 0) && !reducedMotion && !paused) {
        const id = Date.now() + Math.random();
        setStageRipples((prev) => [...prev.slice(-3), { id, x: e.clientX, y: e.clientY }]);
        window.setTimeout(() => {
          setStageRipples((prev) => prev.filter((r) => r.id !== id));
        }, 480);
      }
    },
    [catalogOpen, activeTheme, reducedMotion, paused, touchActivity]
  );

  const handlePanelAttract = useCallback((nx: number, ny: number) => {
    engineRef.current?.setPanelAttract(nx, ny);
  }, []);

  const handlePanelLeave = useCallback(() => {
    engineRef.current?.clearPanelAttract();
  }, []);

  const posterAsset = activeTheme.assets
    ? isMobilePoster
      ? activeTheme.assets.mobile
      : activeTheme.assets.desktop
    : '';
  const posterFocus = activeTheme.landmarks?.[isMobilePoster ? 'mobile' : 'desktop'];

  return (
    <div
      className="relative w-full h-full overflow-hidden touch-none"
      style={{ backgroundColor: activeTheme.palette.base }}
      onPointerMove={handleStagePointerMove}
      onPointerDown={handleStagePointerDown}
    >
      {/* Poster fallback layer (image themes & WebGL-unavailable fallback) */}
      {posterAsset && posterFocus && (
        <img
          src={posterAsset}
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover pointer-events-none select-none"
          style={{
            objectPosition: `${posterFocus.focusX * 100}% ${posterFocus.focusY * 100}%`,
            opacity: webglFallback ? 1 : 0.01,
          }}
        />
      )}

      {/* CSS gradient fallback for procedural themes if WebGL is unavailable */}
      {webglFallback && !posterAsset && (
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none"
          style={{
            background: `radial-gradient(circle at 62% 42%, ${activeTheme.palette.core}55, ${activeTheme.palette.deep} 52%, ${activeTheme.palette.base} 100%)`,
          }}
        />
      )}

      {/* Dedicated Three.js WebGL mount container */}
      <div
        ref={stageMountRef}
        aria-hidden="true"
        className="fixed inset-0 z-0 w-full h-full pointer-events-none"
      />

      {/* Click ripple rings */}
      {stageRipples.map((r) => (
        <span
          key={r.id}
          aria-hidden="true"
          className="ap-stage-ripple z-10"
          style={{
            left: `${r.x}px`,
            top: `${r.y}px`,
            width: '180px',
            height: '180px',
            borderColor: `rgba(${activeTheme.palette.lightRgb}, 0.68)`,
            boxShadow: `inset 0 0 18px rgba(${activeTheme.palette.coreRgb}, 0.25), 0 0 18px rgba(${activeTheme.palette.coreRgb}, 0.28)`,
          }}
        />
      ))}

      {/* Forked tongue layer exclusively for Ember Coil */}
      {activeTheme.shaderMode === 1 && <TongueLayer state={tongueState} />}

      {/* Glass Interface Shell */}
      <GlassUI
        theme={activeTheme}
        activeThemeId={themeId}
        switching={switching}
        fadingOut={fadingOut}
        reveal={reveal}
        dimmed={dimmed}
        paused={paused}
        reducedMotion={reducedMotion}
        parallaxNorm={parallaxNorm}
        onSwitchTheme={handleSwitchTheme}
        onStepTheme={handleStepTheme}
        onOpenCatalog={() => setCatalogOpen(true)}
        onTogglePause={handleTogglePause}
        onPanelAttract={handlePanelAttract}
        onPanelLeave={handlePanelLeave}
      />

      {/* Full 40-Level Palette Gallery Drawer */}
      <ThemeCatalogDrawer
        open={catalogOpen}
        activeTheme={activeTheme}
        onSelect={handleSwitchTheme}
        onClose={() => setCatalogOpen(false)}
      />

      {/* 1.2s Palette-Locked Switch Transition Wipe */}
      <TransitionWipe
        active={wipeActive}
        targetTheme={wipeTargetTheme}
        onSwapPoint={handleWipeSwap}
        onComplete={handleWipeComplete}
      />
    </div>
  );
}
