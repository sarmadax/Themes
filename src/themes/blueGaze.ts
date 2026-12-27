import type { ThemeConfig } from './types';

export const blueGazeTheme: ThemeConfig = {
  id: 'blue-gaze',
  section: 'men',
  level: 16,
  name: 'Quantum Blue',
  isLight: false,
  isHeroArt: true,
  shortcutKey: '1',
  ariaLabel: 'Men Level 16 Quantum Blue theme',
  shaderMode: 0,
  palette: {
    light: '#9CB9FF',
    core: '#3A75DB',
    deep: '#132F50',
    base: '#08192E',
    lightRgb: '156, 185, 255',
    coreRgb: '58, 117, 219',
    deepRgb: '19, 47, 80',
    baseRgb: '8, 25, 46',
  },
  assets: {
    desktop: '/src/assets/images/blue_gaze_desktop_1798307051033.jpg',
    mobile: '/src/assets/images/blue_gaze_mobile_1798307052686.jpg',
  },
  landmarks: {
    desktop: {
      imageAspect: 16 / 9,
      focusX: 0.5,
      focusY: 0.44,
      safeBox: { x: 0.14, y: 0.24, w: 0.72, h: 0.48 },
      eyes: [
        { u: 0.304, y: 0.474, ax: 0.088, ay: 0.056, irx: 0.044, iry: 0.068, tilt: 0.04 },
        { u: 0.694, y: 0.474, ax: 0.089, ay: 0.056, irx: 0.044, iry: 0.068, tilt: -0.04 },
      ],
    },
    mobile: {
      imageAspect: 9 / 16,
      focusX: 0.52,
      focusY: 0.28,
      safeBox: { x: 0.08, y: 0.14, w: 0.86, h: 0.38 },
      eyes: [
        { u: 0.352, y: 0.351, ax: 0.14, ay: 0.04, irx: 0.069, iry: 0.036, tilt: 0.04 },
        { u: 0.785, y: 0.339, ax: 0.118, ay: 0.036, irx: 0.061, iry: 0.032, tilt: -0.06 },
      ],
    },
  },
  layout: {
    cornerRadiusPx: 8,
    hasSidebar: true,
    hasTopBar: true,
    hasForegroundCoil: false,
  },
  interaction: {
    parallaxPx: 14,
    irisTrackPx: 6,
    headLeanDeg: 0,
    inactivityDimMs: 20000,
    inactivityOpacity: 0.7,
  },
  idle: {
    blinkMinMs: 6000,
    blinkMaxMs: 9000,
    blinkDurationMs: 160,
    breathScaleDelta: 0.005,
    breathCycleSec: 5,
    tongueMinMs: 0,
    tongueMaxMs: 0,
    scaleHighlightCycleSec: 0,
  },
  transition: {
    wipeType: 'rain',
    durationMs: 1200,
    swapAtMs: 650,
  },
};
