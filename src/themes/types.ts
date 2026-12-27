export type ThemeId = string;

export type ThemeSection = 'men' | 'women';

export type ImageFormat = 'desktop' | 'ultrawide' | 'tablet' | 'mobile';

export interface NormalizedBox {
  /** Normalized top-left X (0..1) */
  x: number;
  /** Normalized top-left Y (0..1) */
  y: number;
  /** Normalized width (0..1) */
  w: number;
  /** Normalized height (0..1) */
  h: number;
}

export type ProceduralMotif =
  | 'monolith'
  | 'horizon'
  | 'dunes'
  | 'botanical'
  | 'silk'
  | 'caustics'
  | 'eclipse'
  | 'aurora'
  | 'cyber'
  | 'prism'
  | 'rose'
  | 'blood';

export type ParticleStyle = 'rain' | 'embers' | 'snow' | 'dust' | 'petals' | 'spores' | 'sparks' | 'mist';

export interface ProceduralThemeSpec {
  motif: ProceduralMotif;
  particleStyle: ParticleStyle;
  seed: number;
  focalX: number;
  focalY: number;
  waveSpeed: number;
  ringCount: number;
}

export interface ThemePalette {
  light: string;
  core: string;
  deep: string;
  base: string;
  lightRgb: string;
  coreRgb: string;
  deepRgb: string;
  baseRgb: string;
}

export interface EyeLandmark {
  /** Normalized horizontal coordinate in image space (0 left -> 1 right) */
  u: number;
  /** Normalized vertical coordinate in image space (0 top -> 1 bottom) */
  y: number;
  /** Horizontal aperture half-width in image UV */
  ax: number;
  /** Vertical aperture half-height in image UV */
  ay: number;
  /** Iris radius X in image UV */
  irx: number;
  /** Iris radius Y in image UV */
  iry: number;
  /** Eyelid tilt angle in radians */
  tilt: number;
}

export interface ThemeLandmarks {
  /** Image natural aspect ratio (width / height) */
  imageAspect: number;
  /** Focal point used for cover cropping (0..1 from top-left) */
  focusX: number;
  focusY: number;
  /** Optional explicit subject safe box (must never be cropped or covered by glass UI) */
  safeBox?: NormalizedBox;
  /** Eyes used for blinking / iris tracking / glint */
  eyes: EyeLandmark[];
  /** Primary head center in image space (u, y from top) */
  headCenter?: { u: number; y: number; rx: number; ry: number };
  /** Snout / mouth tip for serpent tongue flick */
  tongueOrigin?: { u: number; y: number; angleRad: number; length: number };
}

export type HeroMotionArchetype = 'machine' | 'character' | 'wildlife' | 'landscape';

export interface HeroMotionSpec {
  archetype: HeroMotionArchetype;
  /** Primary focal glint anchor in image UV (0..1 from top-left) */
  glintX: number;
  glintY: number;
  /** Optional secondary glint anchor in image UV (e.g. second headlight/eye) */
  glint2X?: number;
  glint2Y?: number;
  /** Exact eye / optical lens landmarks in image space for real physical blinking & gaze tracking */
  eyes?: EyeLandmark[];
  /** Blink interval in seconds (when eyes are provided) */
  blinkIntervalSec?: number;
  /** Use mechanical iris aperture shutter blink instead of organic eyelid */
  mechanicalShutter?: boolean;
  /** Render crisp horizontal anamorphic headlight/lens flare at focal glints (sweeping, hidden when motion reduced) */
  anamorphicFlare?: boolean;
  /** Optional base framing zoom (e.g. 1.28 to cleanly eliminate image letterbox bars) */
  cropZoom?: number;
  /** Subtle Blue-Gaze-style hair-strand wind sway outside protected eye apertures */
  hairSway?: boolean;
  /** Subtle periodic storm lightning rim/sky flash */
  lightningFlash?: boolean;
  /** Animated aurora ribbon shimmer in the upper sky */
  auroraWave?: boolean;
  /** Crisp horizontal moonlight/reflection shimmer on lower water plane */
  waterShimmer?: boolean;
  /** Restrictive underwater sunbeam caustics (only for aquatic scenes) */
  aquatic?: boolean;
  /** Rigid camera lean toward pointer in degrees (0 = locked horizon) */
  tiltDeg?: number;
  /** Interval in seconds between periodic rim-light sweeps during idle */
  sweepIntervalSec?: number;
  /** Exposure lift multiplier for dark artworks (default 1.0) */
  exposure?: number;
  /** Shadow lift floor for very dark themes like W20 / M20 / W13 (default 0.0) */
  shadowLift?: number;
  /** Rim highlight boost multiplier (default 1.0) */
  rimBoost?: number;
  /** Particle density/glow boost multiplier (default 1.0) */
  particleBoost?: number;
}

export interface ThemeConfig {
  id: ThemeId;
  section: ThemeSection;
  level: number;
  name: string;
  isLight: boolean;
  isHeroArt?: boolean;
  isMaxPower?: boolean;
  shortcutKey?: '1' | '2';
  /** Accessible-only name for screen readers */
  ariaLabel: string;
  /** Visual variant mode: 0 = Blue Gaze image, 1 = Ember Coil image, 2 = Procedural 2.5D world, 3 = Universal 2.5D hero artwork */
  shaderMode: 0 | 1 | 2 | 3;
  /** Optional smooth base-color fade mask across left negative space (0..1) */
  leftCleanMask?: number;
  /** Tailored GSAP + Three.js motion choreography for shaderMode 3 artworks */
  heroMotion?: HeroMotionSpec;
  palette: ThemePalette;
  assets?: {
    desktop: string;
    mobile: string;
  };
  landmarks?: {
    desktop: ThemeLandmarks;
    mobile: ThemeLandmarks;
  };
  procedural?: ProceduralThemeSpec;
  layout: {
    cornerRadiusPx: number;
    hasSidebar: boolean;
    hasTopBar: boolean;
    hasForegroundCoil: boolean;
  };
  interaction: {
    parallaxPx: number;
    irisTrackPx: number;
    headLeanDeg: number;
    inactivityDimMs: number;
    inactivityOpacity: number;
  };
  idle: {
    blinkMinMs: number;
    blinkMaxMs: number;
    blinkDurationMs: number;
    breathScaleDelta: number;
    breathCycleSec: number;
    tongueMinMs: number;
    tongueMaxMs: number;
    scaleHighlightCycleSec: number;
  };
  transition: {
    wipeType: 'rain' | 'embers';
    durationMs: number;
    swapAtMs: number;
  };
}
