import { useCallback, useEffect, useRef, useState } from 'react';
import { getAdjacentThemeId, getThemeConfig, THEME_REGISTRY } from './themes/registry';
import type { ThemeId } from './themes/types';
import { StageEngine } from './scene/stageEngine';
import {
  computeImagePlacement,
  getContrastingInk,
  resolveAssetUrlForFormat,
} from './scene/imagePlacement';
import { GlassUI, type UiRevealState } from './components/GlassUI';
import { TongueLayer, type TongueState } from './components/TongueLayer';
import { TransitionWipe } from './components/TransitionWipe';
import { ThemeCatalogDrawer } from './components/ThemeCatalogDrawer';

const LAST_THEME_STORAGE_KEY = 'alphapips-last-theme-v1';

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

function getInitialThemeId(): ThemeId {
  try {
    const saved = window.localStorage.getItem(LAST_THEME_STORAGE_KEY);
    if (saved && THEME_REGISTRY[saved]) return saved;
  } catch {
    // Ignore storage access errors
  }
  return 'blue-gaze';
}

function saveLastThemeId(id: ThemeId): void {
  try {
    window.localStorage.setItem(LAST_THEME_STORAGE_KEY, id);
  } catch {
    // Ignore storage access errors
  }
}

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
  root.style.setProperty('--ap-active-ink', getContrastingInk(t.palette.core));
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
  const switchSeqRef = useRef(0);
  const wipeTargetRef = useRef<ThemeId>('blue-gaze');

  const [themeId, setThemeId] = useState<ThemeId>(() =>
    typeof window !== 'undefined' ? getInitialThemeId() : 'blue-gaze'
  );
  const [renderThemeId, setRenderThemeId] = useState<ThemeId>(themeId);
  const [viewport, setViewport] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1440,
    h: typeof window !== 'undefined' ? window.innerHeight : 900,
  }));
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [webglFallback, setWebglFallback] = useState(false);
  const [paused, setPaused] = useState(false);
  const [dimmed, setDimmed] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [fadingOut, setFadingOut] = useState(false);
  const [wipeActive, setWipeActive] = useState(false);
  const [wipeKey, setWipeKey] = useState(0);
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

  const touchActivity = useCallback(() => {
    setDimmed(false);
    engineRef.current?.setIdleActive(false);
    if (inactivityTimerRef.current) {
      window.clearTimeout(inactivityTimerRef.current);
    }
    inactivityTimerRef.current = window.setTimeout(() => {
      setDimmed(true);
      engineRef.current?.setIdleActive(true);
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
    applyCssThemeTokens(themeId);
    touchActivity();

    const mount = stageMountRef.current;
    if (!mount) return;

    const engine = new StageEngine(mount, themeId, reducedMotion, {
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

    const onResize = () => {
      const vw = window.visualViewport?.width ?? window.innerWidth;
      const vh = window.visualViewport?.height ?? window.innerHeight;
      setViewport({ w: Math.round(vw), h: Math.round(vh) });
      engine.resize();
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    window.visualViewport?.addEventListener('resize', onResize);

    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
      window.visualViewport?.removeEventListener('resize', onResize);
      if (inactivityTimerRef.current) window.clearTimeout(inactivityTimerRef.current);
      if (pendingTexRef.current) {
        pendingTexRef.current.dispose();
        pendingTexRef.current = null;
      }
      engine.dispose();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSwitchTheme = useCallback(
    async (target: ThemeId) => {
      if (target === themeId && !switching) return;
      touchActivity();
      // Bump sequence so rapid repeated clicks cleanly cancel stale preloads/wipes (Section 7)
      const seq = ++switchSeqRef.current;
      setSwitching(true);
      setThemeId(target);
      saveLastThemeId(target);

      const engine = engineRef.current;
      if (reducedMotion || !engine || webglFallback) {
        setWipeActive(false);
        setFadingOut(false);
        applyCssThemeTokens(target);
        setRenderThemeId(target);
        if (engine) {
          try {
            const tex = await engine.preloadTheme(target);
            if (seq !== switchSeqRef.current) {
              tex?.dispose();
              return;
            }
            engine.applySwitchedTheme(target, tex);
          } catch {
            // Keep clean palette backdrop
          }
        }
        if (seq === switchSeqRef.current) setSwitching(false);
        return;
      }

      // Free any unused superseded pending texture immediately
      if (pendingTexRef.current) {
        pendingTexRef.current.dispose();
        pendingTexRef.current = null;
      }

      let preloaded: import('three').Texture | null = null;
      try {
        preloaded = await engine.preloadTheme(target);
      } catch {
        if (seq === switchSeqRef.current) setSwitching(false);
        return;
      }

      if (seq !== switchSeqRef.current) {
        preloaded?.dispose();
        return;
      }

      pendingTexRef.current = preloaded;
      wipeTargetRef.current = target;
      setFadingOut(true);
      setWipeTargetId(target);
      setWipeKey((k) => k + 1);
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
    const target = wipeTargetRef.current;
    applyCssThemeTokens(target);
    setRenderThemeId(target);
    setReveal(HIDDEN_REVEAL);
    setFadingOut(false);
    setTongueState((prev) => ({ ...prev, visible: false }));

    const tex = pendingTexRef.current;
    pendingTexRef.current = null;
    if (engineRef.current) {
      engineRef.current.applySwitchedTheme(target, tex);
    }
  }, []);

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
        engineRef.current?.setIdleActive(false);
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

      if (!reducedMotion && !paused) {
        const id = Date.now() + Math.random();
        setStageRipples((prev) => [...prev.slice(-3), { id, x: e.clientX, y: e.clientY }]);
        window.setTimeout(() => {
          setStageRipples((prev) => prev.filter((r) => r.id !== id));
        }, 480);
      }
    },
    [catalogOpen, reducedMotion, paused, touchActivity]
  );

  const handlePanelAttract = useCallback((nx: number, ny: number) => {
    engineRef.current?.setPanelAttract(nx, ny);
  }, []);

  const handlePanelLeave = useCallback(() => {
    engineRef.current?.clearPanelAttract();
  }, []);

  // Unified placement for HTML poster fallback (identical coordinates to GLSL shaders)
  const posterPlacement = computeImagePlacement(activeTheme, viewport.w, viewport.h, 1.0);
  const posterAsset = activeTheme.assets
    ? posterPlacement.usingMobileAsset
      ? activeTheme.assets.mobile
      : activeTheme.assets.desktop
    : '';
  const posterAvif = resolveAssetUrlForFormat(posterAsset, 'avif');
  const posterWebp = resolveAssetUrlForFormat(posterAsset, 'webp');

  return (
    <div
      className="relative w-full h-[100dvh] overflow-hidden touch-none"
      style={{ backgroundColor: activeTheme.palette.base }}
      onPointerMove={handleStagePointerMove}
      onPointerDown={handleStagePointerDown}
    >
      {/* Unified Poster Fallback (WebGL-unavailable & zero-flash initial load) */}
      {posterAsset && (
        <div
          aria-hidden="true"
          className="absolute inset-0 overflow-hidden pointer-events-none select-none"
          style={{ opacity: webglFallback ? 1 : 0.01 }}
        >
          {/* Blurred extended background fill when scaled down to protect safe box */}
          {posterPlacement.usedSafeContain && (
            <picture>
              <source srcSet={posterAvif} type="image/avif" />
              <source srcSet={posterWebp} type="image/webp" />
              <img
                src={posterAsset}
                alt=""
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover blur-2xl scale-110 opacity-60"
              />
            </picture>
          )}
          <picture>
            <source srcSet={posterAvif} type="image/avif" />
            <source srcSet={posterWebp} type="image/webp" />
            <img
              src={posterAsset}
              alt=""
              referrerPolicy="no-referrer"
              style={{
                position: 'absolute',
                width: `${posterPlacement.cssWidthPct}%`,
                height: `${posterPlacement.cssHeightPct}%`,
                left: `${posterPlacement.cssLeftPct}%`,
                top: `${posterPlacement.cssTopPct}%`,
                maxWidth: 'none',
                maxHeight: 'none',
                pointerEvents: 'none',
                userSelect: 'none',
              }}
            />
          </picture>
        </div>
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
        className="fixed inset-0 z-0 w-full h-[100dvh] pointer-events-none"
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
            borderColor: `rgba(${activeTheme.isLight ? activeTheme.palette.coreRgb : activeTheme.palette.lightRgb}, 0.68)`,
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

      {/* Full 40-Level Theme Gallery Drawer */}
      <ThemeCatalogDrawer
        open={catalogOpen}
        activeTheme={activeTheme}
        onSelect={handleSwitchTheme}
        onClose={() => setCatalogOpen(false)}
      />

      {/* Material-Aware Switch Transition Wipe (<= 1.08s) */}
      <TransitionWipe
        active={wipeActive}
        wipeKey={wipeKey}
        targetTheme={wipeTargetTheme}
        onSwapPoint={handleWipeSwap}
        onComplete={handleWipeComplete}
      />
    </div>
  );
}
