import React, { useCallback, useState } from 'react';
import {
  Activity,
  Bell,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Compass,
  Grid,
  Layers,
  Palette,
  Pause,
  Play,
  SlidersHorizontal,
  User,
} from 'lucide-react';
import type { ThemeConfig, ThemeId } from '../themes/types';
import { HERO_THEMES } from '../themes/registry';
import { ForegroundCoil } from './ForegroundCoil';

export interface UiRevealState {
  sidebar: boolean;
  topBar: boolean;
  panelLeft: boolean;
  panelRight: boolean;
  bottomStrip: boolean;
  tallPanel: boolean;
  stackPanels: boolean;
  roundPanel: boolean;
  dock: boolean;
  foregroundCoil: boolean;
  icons: boolean;
  glassSweep: boolean;
}

interface GlassUIProps {
  theme: ThemeConfig;
  activeThemeId: ThemeId;
  switching: boolean;
  fadingOut: boolean;
  reveal: UiRevealState;
  dimmed: boolean;
  paused: boolean;
  reducedMotion: boolean;
  parallaxNorm: { x: number; y: number };
  onSwitchTheme: (id: ThemeId) => void;
  onStepTheme: (delta: -1 | 1) => void;
  onOpenCatalog: () => void;
  onTogglePause: () => void;
  onPanelAttract: (normX: number, normY: number) => void;
  onPanelLeave: () => void;
}

const SIDEBAR_ICONS = [
  { id: 'nav-compass', Icon: Compass, label: 'Explore' },
  { id: 'nav-grid', Icon: Grid, label: 'Overview' },
  { id: 'nav-activity', Icon: Activity, label: 'Activity' },
  { id: 'nav-layers', Icon: Layers, label: 'Layers' },
  { id: 'nav-bookmark', Icon: Bookmark, label: 'Saved' },
  { id: 'nav-sliders', Icon: SlidersHorizontal, label: 'Controls' },
];

const TOPBAR_ACTION_ICONS = [
  { id: 'top-bell', Icon: Bell, label: 'Alerts' },
  { id: 'top-layers', Icon: Layers, label: 'Views' },
  { id: 'top-user', Icon: User, label: 'Profile' },
];

interface InteractivePanelProps {
  isMenLayout: boolean;
  reducedMotion?: boolean;
  className?: string;
  style?: React.CSSProperties;
  ariaLabel: string;
  glassSweep?: boolean;
  onAttract?: (nx: number, ny: number) => void;
  onLeave?: () => void;
  children?: React.ReactNode;
}

function InteractiveGlassPanel({
  isMenLayout,
  reducedMotion = false,
  className = '',
  style,
  ariaLabel,
  glassSweep = false,
  onAttract,
  onLeave,
  children,
}: InteractivePanelProps) {
  const [ripple, setRipple] = useState<{ id: number; x: number; y: number } | null>(null);
  const [tracing, setTracing] = useState(false);
  const [pulsing, setPulsing] = useState(false);

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const el = e.currentTarget;
      const rect = el.getBoundingClientRect();
      const lx = e.clientX - rect.left;
      const ly = e.clientY - rect.top;
      el.style.setProperty('--mx', `${lx}px`);
      el.style.setProperty('--my', `${ly}px`);
      el.style.setProperty('--hover-opacity', '1');
      if (!reducedMotion && rect.width > 0 && rect.height > 0) {
        // Max 3 degrees of tilt (Section 6)
        const nx = (lx / rect.width) * 2 - 1;
        const ny = (ly / rect.height) * 2 - 1;
        const rotY = (nx * 2.6).toFixed(2);
        const rotX = (-ny * 2.6).toFixed(2);
        el.style.transform = `perspective(900px) rotateX(${rotX}deg) rotateY(${rotY}deg) translate3d(0, -1px, 0)`;
      }
      if (!isMenLayout && onAttract) {
        onAttract(e.clientX / Math.max(window.innerWidth, 1), e.clientY / Math.max(window.innerHeight, 1));
      }
    },
    [isMenLayout, onAttract, reducedMotion]
  );

  const handlePointerEnter = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const el = e.currentTarget;
      const rect = el.getBoundingClientRect();
      el.style.setProperty('--hover-opacity', '1');
      if (isMenLayout) {
        setRipple({
          id: Date.now(),
          x: e.clientX - rect.left,
          y: e.clientY - rect.top,
        });
      }
      if (!reducedMotion) {
        setTracing(false);
        requestAnimationFrame(() => setTracing(true));
      }
    },
    [isMenLayout, reducedMotion]
  );

  const handlePointerLeave = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const el = e.currentTarget;
      el.style.setProperty('--hover-opacity', '0');
      if (!reducedMotion) {
        el.style.transform = '';
      }
      onLeave?.();
    },
    [onLeave, reducedMotion]
  );

  const handleKeyDown = useCallback((e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      setPulsing(false);
      requestAnimationFrame(() => setPulsing(true));
    }
  }, []);

  return (
    <div
      role="region"
      tabIndex={0}
      aria-label={ariaLabel}
      onPointerMove={handlePointerMove}
      onPointerEnter={handlePointerEnter}
      onPointerLeave={handlePointerLeave}
      onKeyDown={handleKeyDown}
      onAnimationEnd={(e) => {
        if (e.animationName === 'apPanelPulse') setPulsing(false);
      }}
      className={[
        'ap-glass pointer-events-auto',
        isMenLayout ? 'ap-panel-blue' : 'ap-panel-ember',
        glassSweep ? 'ap-sweep' : '',
        pulsing ? 'ap-panel-pulse' : '',
        className,
      ].join(' ')}
      style={style}
    >
      {isMenLayout && ripple && (
        <div key={ripple.id} className="ap-rain-ripple" aria-hidden="true">
          <span
            className="ap-rain-ripple-ring"
            style={{
              left: `${ripple.x}px`,
              top: `${ripple.y}px`,
              width: '180px',
              height: '180px',
            }}
          />
        </div>
      )}

      <div
        aria-hidden="true"
        className={`ap-ember-border-trace ${tracing ? 'is-tracing' : ''}`}
        onAnimationEnd={() => setTracing(false)}
      />

      {children}
    </div>
  );
}

/**
 * Icon-only Glass UI Shell for ALL 40 themes:
 * - Men Section (Levels 1-20): sharp 8px architectural layout (slim sidebar, top bar, 2 wide panels, bottom strip)
 * - Women Section (Levels 1-20): organic 28px asymmetric layout (no sidebar, no top bar, tall panel, stacked panels, round float, pill bottom dock)
 * - ForegroundCoil appears exclusively on Ember Coil (Women Level 16)
 */
export function GlassUI({
  theme,
  activeThemeId,
  switching,
  fadingOut,
  reveal,
  dimmed,
  paused,
  reducedMotion,
  parallaxNorm,
  onSwitchTheme,
  onStepTheme,
  onOpenCatalog,
  onTogglePause,
  onPanelAttract,
  onPanelLeave,
}: GlassUIProps) {
  const [activeNav, setActiveNav] = useState(0);
  const isMen = theme.section === 'men';
  const isLight = theme.isLight;
  const uiOpacity = fadingOut ? 0 : dimmed ? theme.interaction.inactivityOpacity : 1;

  const switcherControls = (
    <div className="flex items-center gap-1.5" role="group" aria-label="Theme switcher">
      {/* Hero quick-switch dots (Blue Gaze / Ember Coil) */}
      <div className="flex items-center gap-2 pe-1">
        {HERO_THEMES.map((t) => {
          const selected = activeThemeId === t.id;
          return (
            <button
              key={t.id}
              type="button"
              aria-label={`Switch to ${t.ariaLabel}`}
              aria-pressed={selected}
              disabled={switching}
              onClick={(e) => {
                e.stopPropagation();
                onSwitchTheme(t.id);
              }}
              className="ap-theme-dot relative inline-flex items-center justify-center rounded-full cursor-pointer transition-transform duration-200 hover:scale-110 disabled:opacity-60"
              style={{
                inlineSize: '18px',
                blockSize: '18px',
                backgroundColor: selected ? t.palette.light : t.palette.core,
                border: selected
                  ? `1.5px solid ${isLight ? '#181C24' : '#FFFFFF'}`
                  : `1px solid ${t.palette.light}88`,
                boxShadow: selected
                  ? `0 0 12px ${t.palette.light}99`
                  : `0 0 6px ${t.palette.core}44`,
              }}
            />
          );
        })}
      </div>

      {/* Previous theme chevron */}
      <button
        type="button"
        aria-label="Previous color level"
        disabled={switching}
        onClick={(e) => {
          e.stopPropagation();
          onStepTheme(-1);
        }}
        className="ap-icon-btn rounded-full"
        style={{ inlineSize: '28px', blockSize: '28px' }}
      >
        <ChevronLeft size={14} strokeWidth={1.6} />
      </button>

      {/* Open 40-Level Theme Gallery Drawer */}
      <button
        type="button"
        aria-label={`Open all 40 color levels (current: ${theme.ariaLabel})`}
        onClick={(e) => {
          e.stopPropagation();
          onOpenCatalog();
        }}
        className="ap-icon-btn rounded-full"
        style={{
          inlineSize: '30px',
          blockSize: '30px',
          border: `1px solid rgba(${isLight ? theme.palette.coreRgb : theme.palette.lightRgb}, 0.28)`,
        }}
      >
        <Palette size={14} strokeWidth={1.6} />
      </button>

      {/* Next theme chevron */}
      <button
        type="button"
        aria-label="Next color level"
        disabled={switching}
        onClick={(e) => {
          e.stopPropagation();
          onStepTheme(1);
        }}
        className="ap-icon-btn rounded-full"
        style={{ inlineSize: '28px', blockSize: '28px' }}
      >
        <ChevronRight size={14} strokeWidth={1.6} />
      </button>

      {/* Pause / Play Motion */}
      <button
        type="button"
        aria-label={paused ? 'Resume motion' : 'Pause motion'}
        aria-pressed={paused}
        onClick={(e) => {
          e.stopPropagation();
          onTogglePause();
        }}
        className="ap-icon-btn rounded-full"
        style={{ inlineSize: '28px', blockSize: '28px' }}
      >
        {paused ? <Play size={13} strokeWidth={1.6} /> : <Pause size={13} strokeWidth={1.6} />}
      </button>
    </div>
  );

  /* ===================== MEN SECTION (SHARP ARCHITECTURAL) ===================== */
  if (isMen) {
    return (
      <div
        className="fixed inset-0 z-20 pointer-events-none transition-opacity duration-500"
        style={{ opacity: uiOpacity }}
      >
        {/* DESKTOP (lg >= 1024px) */}
        <div className="hidden lg:block w-full h-full relative">
          <aside
            aria-label="Primary navigation"
            className="ap-glass ap-glass-sidebar pointer-events-auto absolute flex flex-col items-center justify-between py-5"
            style={{
              insetInlineStart: '16px',
              insetBlockStart: '16px',
              insetBlockEnd: '16px',
              inlineSize: '72px',
              borderRadius: '8px',
              opacity: reveal.sidebar ? 1 : 0,
              transform: reveal.sidebar ? 'translate3d(0, 0, 0)' : 'translate3d(-24px, 0, 0)',
              transitionDuration: fadingOut ? '260ms' : '520ms',
            }}
          >
            <div
              aria-hidden="true"
              className="rounded-sm"
              style={{
                inlineSize: '24px',
                blockSize: '24px',
                border: `1.5px solid rgba(${isLight ? theme.palette.coreRgb : theme.palette.lightRgb}, 0.80)`,
                boxShadow: `inset 0 0 10px rgba(${theme.palette.coreRgb}, 0.28)`,
                transform: 'rotate(45deg)',
              }}
            />

            <nav className="flex flex-col items-center gap-3">
              {SIDEBAR_ICONS.map(({ id, Icon, label }, idx) => (
                <button
                  key={id}
                  type="button"
                  aria-label={label}
                  aria-pressed={activeNav === idx}
                  onClick={() => setActiveNav(idx)}
                  className={`ap-icon-btn rounded-lg ${activeNav === idx ? 'is-active' : ''}`}
                  style={{
                    inlineSize: '42px',
                    blockSize: '42px',
                    opacity: reveal.icons ? 1 : 0,
                    transform: reveal.icons ? 'translate3d(0, 0, 0)' : 'translate3d(0, 6px, 0)',
                    transitionDelay: `${idx * 40}ms`,
                  }}
                >
                  <Icon size={18} strokeWidth={1.5} />
                </button>
              ))}
            </nav>

            <div className="h-4" aria-hidden="true" />
          </aside>

          <header
            className="ap-glass ap-glass-topbar pointer-events-auto absolute flex items-center justify-between px-5"
            style={{
              insetInlineStart: '104px',
              insetInlineEnd: '16px',
              insetBlockStart: '16px',
              blockSize: '56px',
              borderRadius: '8px',
              opacity: reveal.topBar ? 1 : 0,
              transform: reveal.topBar ? 'translate3d(0, 0, 0)' : 'translate3d(0, -16px, 0)',
              transitionDuration: fadingOut ? '240ms' : '480ms',
            }}
          >
            {switcherControls}

            <div className="flex items-center gap-2.5">
              {TOPBAR_ACTION_ICONS.map(({ id, Icon, label }, idx) => (
                <button
                  key={id}
                  type="button"
                  aria-label={label}
                  className="ap-icon-btn rounded-full"
                  style={{
                    inlineSize: '36px',
                    blockSize: '36px',
                    border: `1px solid rgba(${isLight ? theme.palette.coreRgb : theme.palette.lightRgb}, 0.24)`,
                    backgroundColor: isLight
                      ? 'rgba(255, 255, 255, 0.36)'
                      : `rgba(${theme.palette.deepRgb}, 0.42)`,
                    opacity: reveal.icons ? 1 : 0,
                    transitionDelay: `${(idx + 6) * 40}ms`,
                  }}
                >
                  <Icon size={15} strokeWidth={1.5} />
                </button>
              ))}
            </div>
          </header>

          <main
            className="absolute flex flex-col justify-end gap-4"
            style={{
              insetInlineStart: '104px',
              insetInlineEnd: '24px',
              insetBlockEnd: '16px',
              maxInlineSize: '1320px',
              marginInline: 'auto',
            }}
          >
            <div className="grid grid-cols-2 gap-4">
              <InteractiveGlassPanel
                isMenLayout={true}
                reducedMotion={reducedMotion}
                ariaLabel="Primary surface left"
                glassSweep={reveal.glassSweep}
                className="ap-glass-large"
                style={{
                  borderRadius: '8px',
                  blockSize: 'clamp(150px, 21dvh, 210px)',
                  opacity: reveal.panelLeft ? 1 : 0,
                  transform: reveal.panelLeft ? 'translate3d(0, 0, 0)' : 'translate3d(0, 20px, 0)',
                  backdropFilter: reveal.panelLeft ? 'blur(20px) saturate(1.18)' : 'blur(0px)',
                  WebkitBackdropFilter: reveal.panelLeft ? 'blur(20px) saturate(1.18)' : 'blur(0px)',
                  transitionDuration: fadingOut ? '260ms' : '540ms',
                }}
              />

              <InteractiveGlassPanel
                isMenLayout={true}
                reducedMotion={reducedMotion}
                ariaLabel="Primary surface right"
                glassSweep={reveal.glassSweep}
                className="ap-glass-large"
                style={{
                  borderRadius: '8px',
                  blockSize: 'clamp(150px, 21dvh, 210px)',
                  opacity: reveal.panelRight ? 1 : 0,
                  transform: reveal.panelRight ? 'translate3d(0, 0, 0)' : 'translate3d(0, 20px, 0)',
                  backdropFilter: reveal.panelRight ? 'blur(20px) saturate(1.18)' : 'blur(0px)',
                  WebkitBackdropFilter: reveal.panelRight ? 'blur(20px) saturate(1.18)' : 'blur(0px)',
                  transitionDelay: fadingOut ? '40ms' : '0ms',
                  transitionDuration: fadingOut ? '260ms' : '540ms',
                }}
              />
            </div>

            <InteractiveGlassPanel
              isMenLayout={true}
              reducedMotion={reducedMotion}
              ariaLabel="Lower summary strip"
              glassSweep={reveal.glassSweep}
              className="ap-glass-large"
              style={{
                borderRadius: '8px',
                blockSize: 'clamp(52px, 7.2dvh, 72px)',
                opacity: reveal.bottomStrip ? 1 : 0,
                transform: reveal.bottomStrip ? 'translate3d(0, 0, 0)' : 'translate3d(0, 20px, 0)',
                backdropFilter: reveal.bottomStrip ? 'blur(20px) saturate(1.18)' : 'blur(0px)',
                WebkitBackdropFilter: reveal.bottomStrip ? 'blur(20px) saturate(1.18)' : 'blur(0px)',
                transitionDelay: fadingOut ? '80ms' : '0ms',
                transitionDuration: fadingOut ? '260ms' : '540ms',
              }}
            />
          </main>
        </div>

        {/* TABLET (768px to 1023px) */}
        <div className="hidden md:flex lg:hidden flex-col justify-between w-full h-full p-4">
          <div className="ap-glass ap-glass-topbar pointer-events-auto flex items-center justify-between px-4 h-12 rounded-lg">
            {switcherControls}
            <div className="flex items-center gap-2">
              {TOPBAR_ACTION_ICONS.map(({ id, Icon, label }) => (
                <button
                  key={id}
                  type="button"
                  aria-label={label}
                  className="ap-icon-btn rounded-full"
                  style={{ inlineSize: '34px', blockSize: '34px' }}
                >
                  <Icon size={15} strokeWidth={1.5} />
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-3 mt-auto">
            <div className="grid grid-cols-2 gap-3">
              <InteractiveGlassPanel
                isMenLayout={true}
                ariaLabel="Tablet surface left"
                className="ap-glass-large rounded-lg h-36"
                style={{ opacity: reveal.panelLeft ? 1 : 0 }}
              />
              <InteractiveGlassPanel
                isMenLayout={true}
                ariaLabel="Tablet surface right"
                className="ap-glass-large rounded-lg h-36"
                style={{ opacity: reveal.panelRight ? 1 : 0 }}
              />
            </div>
            <InteractiveGlassPanel
              isMenLayout={true}
              ariaLabel="Tablet bottom strip"
              className="ap-glass-large rounded-lg h-14 flex items-center justify-around px-4"
              style={{ opacity: reveal.bottomStrip ? 1 : 0 }}
            >
              {SIDEBAR_ICONS.map(({ id, Icon, label }, idx) => (
                <button
                  key={id}
                  type="button"
                  aria-label={label}
                  aria-pressed={activeNav === idx}
                  onClick={() => setActiveNav(idx)}
                  className={`ap-icon-btn rounded-lg ${activeNav === idx ? 'is-active' : ''}`}
                  style={{ inlineSize: '40px', blockSize: '40px' }}
                >
                  <Icon size={17} strokeWidth={1.5} />
                </button>
              ))}
            </InteractiveGlassPanel>
          </div>
        </div>

        {/* MOBILE (< 768px): subject takes upper 55%, glass panels stack cleanly below with safe-area insets */}
        <div className="flex md:hidden flex-col justify-between w-full h-[100dvh] ap-safe-top ap-safe-bottom ap-safe-x">
          <div className="flex items-center justify-between">
            <div className="ap-glass ap-glass-topbar pointer-events-auto px-3 py-1.5 rounded-full">
              {switcherControls}
            </div>
          </div>

          <div className="flex flex-col gap-2 mt-auto max-h-[40dvh]">
            <div className="grid grid-cols-2 gap-2">
              <InteractiveGlassPanel
                isMenLayout={true}
                reducedMotion={reducedMotion}
                ariaLabel="Mobile surface upper left"
                className="ap-glass-large rounded-lg h-20"
                style={{ opacity: reveal.panelLeft ? 1 : 0 }}
              />
              <InteractiveGlassPanel
                isMenLayout={true}
                reducedMotion={reducedMotion}
                ariaLabel="Mobile surface upper right"
                className="ap-glass-large rounded-lg h-20"
                style={{ opacity: reveal.panelRight ? 1 : 0 }}
              />
            </div>
            <InteractiveGlassPanel
              isMenLayout={true}
              reducedMotion={reducedMotion}
              ariaLabel="Mobile surface lower"
              className="ap-glass-large rounded-lg h-12"
              style={{ opacity: reveal.bottomStrip ? 1 : 0 }}
            />
            <nav
              aria-label="Mobile navigation dock"
              className="ap-glass ap-glass-sidebar pointer-events-auto rounded-full flex items-center justify-around px-2 h-13"
              style={{ opacity: reveal.sidebar ? 1 : 0 }}
            >
              {SIDEBAR_ICONS.map(({ id, Icon, label }, idx) => (
                <button
                  key={id}
                  type="button"
                  aria-label={label}
                  aria-pressed={activeNav === idx}
                  onClick={() => setActiveNav(idx)}
                  className={`ap-icon-btn rounded-full ${activeNav === idx ? 'is-active' : ''}`}
                  style={{ inlineSize: '40px', blockSize: '40px' }}
                >
                  <Icon size={17} strokeWidth={1.6} />
                </button>
              ))}
            </nav>
          </div>
        </div>
      </div>
    );
  }

  /* ===================== WOMEN SECTION (ORGANIC ASYMMETRIC) ===================== */
  return (
    <div
      className="fixed inset-0 z-20 pointer-events-none transition-opacity duration-500"
      style={{ opacity: uiOpacity }}
    >
      {/* DESKTOP (lg >= 1024px) */}
      <div className="hidden lg:block w-full h-full relative">
        {/* Floating switcher pill — guarantees >= 3:1 icon contrast on light & busy backgrounds */}
        <div
          className="ap-glass ap-glass-topbar pointer-events-auto absolute z-30 px-2.5 py-1.5 rounded-full"
          style={{
            insetInlineStart: '28px',
            insetBlockStart: '22px',
          }}
        >
          {switcherControls}
        </div>

        <InteractiveGlassPanel
          isMenLayout={false}
          reducedMotion={reducedMotion}
          ariaLabel="Floating circular surface"
          className="ap-glass-small absolute"
          onAttract={onPanelAttract}
          onLeave={onPanelLeave}
          style={{
            insetInlineStart: 'clamp(286px, 23vw, 354px)',
            insetBlockStart: 'clamp(44px, 7dvh, 72px)',
            inlineSize: 'clamp(82px, 6.8vw, 102px)',
            blockSize: 'clamp(82px, 6.8vw, 102px)',
            borderRadius: '9999px',
            opacity: reveal.roundPanel ? 1 : 0,
            transform: reveal.roundPanel ? 'scale(1)' : 'scale(0.92)',
            transitionDuration: fadingOut ? '240ms' : '520ms',
          }}
        />

        <InteractiveGlassPanel
          isMenLayout={false}
          ariaLabel="Tall primary surface"
          className="ap-glass-large absolute z-20"
          onAttract={onPanelAttract}
          onLeave={onPanelLeave}
          style={{
            insetInlineStart: '28px',
            insetBlockStart: 'clamp(84px, 12vh, 118px)',
            inlineSize: 'clamp(228px, 18.5vw, 278px)',
            blockSize: 'clamp(360px, 62vh, 520px)',
            borderRadius: '28px',
            opacity: reveal.tallPanel ? 1 : 0,
            transform: reveal.tallPanel ? 'scale(1)' : 'scale(0.96)',
            transitionTimingFunction: fadingOut ? 'ease-in' : 'cubic-bezier(0.34, 1.56, 0.64, 1)',
            transitionDuration: fadingOut ? '240ms' : '580ms',
          }}
        />

        {/* Foreground serpent coil exclusively for Ember Coil (Women Level 16) */}
        {theme.layout.hasForegroundCoil && (
          <ForegroundCoil
            visible={reveal.foregroundCoil && !fadingOut}
            parallaxX={parallaxNorm.x}
            parallaxY={parallaxNorm.y}
            reducedMotion={reducedMotion}
          />
        )}

        <InteractiveGlassPanel
          isMenLayout={false}
          ariaLabel="Secondary surface upper"
          className="ap-glass-small absolute"
          onAttract={onPanelAttract}
          onLeave={onPanelLeave}
          style={{
            insetInlineStart: 'clamp(278px, 22vw, 336px)',
            insetBlockStart: 'clamp(192px, 27vh, 250px)',
            inlineSize: 'clamp(176px, 14.5vw, 228px)',
            blockSize: 'clamp(124px, 18vh, 166px)',
            borderRadius: '28px',
            opacity: reveal.stackPanels ? 1 : 0,
            transform: reveal.stackPanels ? 'scale(1)' : 'scale(0.96)',
            transitionTimingFunction: fadingOut ? 'ease-in' : 'cubic-bezier(0.34, 1.56, 0.64, 1)',
            transitionDuration: fadingOut ? '240ms' : '560ms',
          }}
        />

        <InteractiveGlassPanel
          isMenLayout={false}
          ariaLabel="Secondary surface lower"
          className="ap-glass-small absolute"
          onAttract={onPanelAttract}
          onLeave={onPanelLeave}
          style={{
            insetInlineStart: 'clamp(306px, 24.5vw, 372px)',
            insetBlockStart: 'clamp(344px, 49vh, 456px)',
            inlineSize: 'clamp(158px, 12.8vw, 204px)',
            blockSize: 'clamp(108px, 15.5vh, 146px)',
            borderRadius: '28px',
            opacity: reveal.stackPanels ? 1 : 0,
            transform: reveal.stackPanels ? 'scale(1)' : 'scale(0.96)',
            transitionDelay: fadingOut ? '40ms' : '100ms',
            transitionTimingFunction: fadingOut ? 'ease-in' : 'cubic-bezier(0.34, 1.56, 0.64, 1)',
            transitionDuration: fadingOut ? '240ms' : '560ms',
          }}
        />

        <nav
          aria-label="Floating dock navigation"
          className="ap-glass ap-glass-sidebar pointer-events-auto absolute z-40 flex items-center gap-2.5 px-4"
          style={{
            insetInlineStart: '50%',
            insetBlockEnd: '24px',
            blockSize: '60px',
            borderRadius: '9999px',
            opacity: reveal.dock ? 1 : 0,
            transform: reveal.dock ? 'translate3d(-50%, 0, 0)' : 'translate3d(-50%, 24px, 0)',
            transitionDuration: fadingOut ? '240ms' : '520ms',
          }}
        >
          {SIDEBAR_ICONS.map(({ id, Icon, label }, idx) => (
            <button
              key={id}
              type="button"
              aria-label={label}
              aria-pressed={activeNav === idx}
              onClick={() => setActiveNav(idx)}
              className={`ap-icon-btn rounded-full ${activeNav === idx ? 'is-active' : ''}`}
              style={{
                inlineSize: '42px',
                blockSize: '42px',
                opacity: reveal.icons ? 1 : 0,
                transform: reveal.icons ? 'translate3d(0, 0, 0)' : 'translate3d(0, 6px, 0)',
                transitionDelay: `${idx * 40}ms`,
              }}
            >
              <Icon size={18} strokeWidth={1.5} />
            </button>
          ))}
        </nav>
      </div>

      {/* TABLET (768px to 1023px) */}
      <div className="hidden md:flex lg:hidden flex-col justify-between w-full h-[100dvh] ap-safe-top ap-safe-bottom ap-safe-x">
        <div className="ap-glass ap-glass-topbar pointer-events-auto self-start px-3 py-1.5 rounded-full">
          {switcherControls}
        </div>
        <div className="flex flex-col gap-3 mt-auto">
          <div className="grid grid-cols-2 gap-3">
            <InteractiveGlassPanel
              isMenLayout={false}
              reducedMotion={reducedMotion}
              ariaLabel="Tablet organic surface left"
              className="ap-glass-large h-32"
              style={{ borderRadius: '28px', opacity: reveal.tallPanel ? 1 : 0 }}
            />
            <InteractiveGlassPanel
              isMenLayout={false}
              reducedMotion={reducedMotion}
              ariaLabel="Tablet organic surface right"
              className="ap-glass-small h-32"
              style={{ borderRadius: '28px', opacity: reveal.stackPanels ? 1 : 0 }}
            />
          </div>
          <nav
            aria-label="Tablet floating dock"
            className="ap-glass ap-glass-sidebar pointer-events-auto mx-auto rounded-full flex items-center gap-2 px-4 h-14"
            style={{ opacity: reveal.dock ? 1 : 0 }}
          >
            {SIDEBAR_ICONS.map(({ id, Icon, label }, idx) => (
              <button
                key={id}
                type="button"
                aria-label={label}
                aria-pressed={activeNav === idx}
                onClick={() => setActiveNav(idx)}
                className={`ap-icon-btn rounded-full ${activeNav === idx ? 'is-active' : ''}`}
                style={{ inlineSize: '42px', blockSize: '42px' }}
              >
                <Icon size={18} strokeWidth={1.6} />
              </button>
            ))}
          </nav>
        </div>
      </div>

      {/* MOBILE (< 768px): subject takes upper 55%, glass panels stack cleanly below with safe-area insets */}
      <div className="flex md:hidden flex-col justify-between w-full h-[100dvh] ap-safe-top ap-safe-bottom ap-safe-x">
        <div className="ap-glass ap-glass-topbar pointer-events-auto self-start px-3 py-1.5 rounded-full">
          {switcherControls}
        </div>

        <div className="flex flex-col gap-2 mt-auto max-h-[40dvh]">
          <div className="grid grid-cols-[1fr_72px] gap-2 items-end">
            <InteractiveGlassPanel
              isMenLayout={false}
              reducedMotion={reducedMotion}
              ariaLabel="Mobile tall organic surface"
              className="ap-glass-large h-20"
              style={{ borderRadius: '24px', opacity: reveal.tallPanel ? 1 : 0 }}
            />
            <InteractiveGlassPanel
              isMenLayout={false}
              reducedMotion={reducedMotion}
              ariaLabel="Mobile round floating surface"
              className="ap-glass-small h-[72px] w-[72px]"
              style={{ borderRadius: '9999px', opacity: reveal.roundPanel ? 1 : 0 }}
            />
          </div>
          <InteractiveGlassPanel
            isMenLayout={false}
            reducedMotion={reducedMotion}
            ariaLabel="Mobile secondary organic surface"
            className="ap-glass-small h-12"
            style={{ borderRadius: '24px', opacity: reveal.stackPanels ? 1 : 0 }}
          />
          <nav
            aria-label="Mobile floating dock"
            className="ap-glass ap-glass-sidebar pointer-events-auto rounded-full flex items-center justify-around px-2 h-13"
            style={{ opacity: reveal.dock ? 1 : 0 }}
          >
            {SIDEBAR_ICONS.map(({ id, Icon, label }, idx) => (
              <button
                key={id}
                type="button"
                aria-label={label}
                aria-pressed={activeNav === idx}
                onClick={() => setActiveNav(idx)}
                className={`ap-icon-btn rounded-full ${activeNav === idx ? 'is-active' : ''}`}
                style={{ inlineSize: '40px', blockSize: '40px' }}
              >
                <Icon size={17} strokeWidth={1.6} />
              </button>
            ))}
          </nav>
        </div>
      </div>
    </div>
  );
}
