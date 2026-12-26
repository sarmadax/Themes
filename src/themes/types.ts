export type ThemeId = string;

export type ThemeSection = 'men' | 'women';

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
  /** Eyes used for blinking / iris tracking / glint */
  eyes: EyeLandmark[];
  /** Primary head center in image space (u, y from top) */
  headCenter?: { u: number; y: number; rx: number; ry: number };
  /** Snout / mouth tip for serpent tongue flick */
  tongueOrigin?: { u: number; y: number; angleRad: number; length: number };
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
