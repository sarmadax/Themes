import type { ThemeConfig } from './types';

export const emberCoilTheme: ThemeConfig = {
  id: 'ember-coil',
  section: 'women',
  level: 16,
  name: 'Plasma Orange',
  isLight: false,
  isHeroArt: true,
  shortcutKey: '2',
  ariaLabel: 'Women Level 16 Plasma Orange theme',
  shaderMode: 1,
  palette: {
    light: '#FFB15C',
    core: '#D65B35',
    deep: '#35201C',
    base: '#1C1110',
    lightRgb: '255, 177, 92',
    coreRgb: '214, 91, 53',
    deepRgb: '53, 32, 28',
    baseRgb: '28, 17, 16',
  },
  assets: {
    desktop: '/src/assets/images/ember_coil_desktop_1798307053523.jpg',
    mobile: '/src/assets/images/ember_coil_mobile_1798307053787.jpg',
  },
  landmarks: {
    desktop: {
      imageAspect: 16 / 9,
      focusX: 0.56,
      focusY: 0.45,
      eyes: [
        { u: 0.677, y: 0.354, ax: 0.033, ay: 0.062, irx: 0.025, iry: 0.052, tilt: 0.0 },
        { u: 0.677, y: 0.354, ax: 0.0, ay: 0.0, irx: 0.0, iry: 0.0, tilt: 0.0 },
      ],
      headCenter: { u: 0.65, y: 0.4, rx: 0.2, ry: 0.26 },
      tongueOrigin: { u: 0.494, y: 0.542, angleRad: Math.PI * 0.91, length: 0.072 },
    },
    mobile: {
      imageAspect: 9 / 16,
      focusX: 0.48,
      focusY: 0.3,
      eyes: [
        { u: 0.558, y: 0.358, ax: 0.058, ay: 0.034, irx: 0.048, iry: 0.028, tilt: -0.05 },
        { u: 0.232, y: 0.326, ax: 0.028, ay: 0.022, irx: 0.02, iry: 0.018, tilt: 0.08 },
      ],
      headCenter: { u: 0.46, y: 0.37, rx: 0.34, ry: 0.17 },
      tongueOrigin: { u: 0.212, y: 0.486, angleRad: Math.PI * 0.8, length: 0.085 },
    },
  },
  layout: {
    cornerRadiusPx: 28,
    hasSidebar: false,
    hasTopBar: false,
    hasForegroundCoil: true,
  },
  interaction: {
    parallaxPx: 18,
    irisTrackPx: 4,
    headLeanDeg: 4,
    inactivityDimMs: 20000,
    inactivityOpacity: 0.7,
  },
  idle: {
    blinkMinMs: 0,
    blinkMaxMs: 0,
    blinkDurationMs: 0,
    breathScaleDelta: 0.0055,
    breathCycleSec: 6,
    tongueMinMs: 7000,
    tongueMaxMs: 10000,
    scaleHighlightCycleSec: 12,
  },
  transition: {
    wipeType: 'embers',
    durationMs: 1200,
    swapAtMs: 650,
  },
};
