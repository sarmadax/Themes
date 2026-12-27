import type { EyeLandmark, ImageFormat, NormalizedBox, ThemeConfig } from '../themes/types';

export interface ImagePlacementResult {
  /** Active viewport classification */
  format: ImageFormat;
  /** Whether the active image uses a dedicated mobile/vertical asset */
  usingMobileAsset: boolean;
  /** Screen-space normalized width/height of the drawn image (1.0 = full viewport width/height) */
  drawW: number;
  drawH: number;
  /** Screen-space normalized top-left origin of the drawn image */
  drawLeft: number;
  drawTop: number;
  /** Scale mapping centered screen offset to image UV offset (used by BOTH shaders & JS hit tests) */
  uvScaleX: number;
  uvScaleY: number;
  /** Image UV center corresponding to viewport center (top-left origin; shader flips Y) */
  uvCenterX: number;
  uvCenterY: number;
  /** True if we scaled down below cover to keep the entire safe box uncropped & clear of UI */
  usedSafeContain: boolean;
  /** Exact image aspect ratio used */
  imageAspect: number;
  /** CSS object-fit/position helpers for fallback <img> */
  cssWidthPct: number;
  cssHeightPct: number;
  cssLeftPct: number;
  cssTopPct: number;
}

/** Classify the current viewport into one of the four Section 3 composition buckets */
export function classifyViewport(width: number, height: number): ImageFormat {
  const aspect = width / Math.max(height, 1);
  if (width < 768 && aspect <= 0.85) return 'mobile'; // Portrait phone (e.g. 390x844)
  if (aspect >= 2.05) return 'ultrawide'; // 21:9 ultrawide (e.g. 2560x1080)
  if (aspect <= 0.92) return 'tablet'; // 4:5 portrait tablet (e.g. 820x1180)
  return 'desktop'; // 16:9 laptop/desktop & landscape phone
}

/**
 * Derive a conservative, accurate safe box (top-left origin, 0..1) around a theme's focal subject
 * when no explicit per-format safeBox is authored.
 */
export function getEffectiveSafeBox(
  theme: ThemeConfig,
  useMobileAsset: boolean
): NormalizedBox {
  const lm = useMobileAsset ? theme.landmarks?.mobile : theme.landmarks?.desktop;
  if (lm?.safeBox) return lm.safeBox;

  const hm = theme.heroMotion;
  const eyes: EyeLandmark[] = (useMobileAsset ? theme.landmarks?.mobile?.eyes : hm?.eyes ?? theme.landmarks?.desktop?.eyes) ?? [];

  if (eyes.length >= 2) {
    const minX = Math.min(...eyes.map((e) => e.u - e.ax * 1.45));
    const maxX = Math.max(...eyes.map((e) => e.u + e.ax * 1.45));
    const minY = Math.min(...eyes.map((e) => e.y - e.ay * 2.2));
    const maxY = Math.max(...eyes.map((e) => e.y + e.ay * 3.0));
    const padX = Math.max(0.06, (maxX - minX) * 0.16);
    const padY = Math.max(0.05, (maxY - minY) * 0.14);
    const x = Math.max(0.02, minX - padX);
    const y = Math.max(0.02, minY - padY);
    return {
      x,
      y,
      w: Math.min(0.96 - x, maxX - minX + padX * 2),
      h: Math.min(0.96 - y, maxY - minY + padY * 2),
    };
  }

  if (eyes.length === 1) {
    const e = eyes[0];
    const x = Math.max(0.05, e.u - 0.18);
    const y = Math.max(0.04, e.y - 0.16);
    return { x, y, w: Math.min(0.94 - x, 0.36), h: Math.min(0.92 - y, 0.38) };
  }

  const fx = lm?.focusX ?? 0.5;
  const fy = lm?.focusY ?? 0.42;
  const isMachine = hm?.archetype === 'machine';
  const w = useMobileAsset ? 0.84 : isMachine ? 0.62 : 0.52;
  const h = useMobileAsset ? 0.40 : isMachine ? 0.46 : 0.44;
  const x = Math.max(0.02, Math.min(0.98 - w, fx - w * 0.5));
  const y = Math.max(0.02, Math.min(0.98 - h, fy - h * 0.48));
  return { x, y, w, h };
}

/**
 * Compute the safe visible viewport region (top-left normalized 0..1) that glass panels do not obscure.
 * On portrait phones, the subject occupies the upper 55% and panels stack below (Section 3.5).
 */
export function getViewportVisibleRegion(format: ImageFormat, width: number, height: number): NormalizedBox {
  if (format === 'mobile') {
    // Upper 55% clear of stacked bottom panels (reserve tiny top band for controls)
    return { x: 0.02, y: 0.05, w: 0.96, h: 0.50 };
  }
  if (format === 'tablet') {
    // Portrait tablet: upper 66% stays clear above bottom glass row
    return { x: 0.02, y: 0.06, w: 0.96, h: 0.60 };
  }
  if (height < 460 && width > height) {
    // Landscape phone (e.g. 844x390)
    return { x: 0.06, y: 0.06, w: 0.88, h: 0.66 };
  }
  // Desktop / ultrawide: full frame with subtle safe inset
  return { x: 0.0, y: 0.0, w: 1.0, h: 1.0 };
}

/**
 * Single shared placement function used by:
 * - Three.js GLSL shaders (heroFragmentShader & heroArtFragmentShader)
 * - HTML <img> poster fallback / WebGL-unavailable fallback
 * - JS landmark / blink / glint / tongue / ripple coordinate mapping
 *
 * Never stretches the image.
 * Starts from exact cover framing; if cover would clip any part of the subject's safeBox
 * outside the viewport's visible subject region, smoothly scales down to preserve the ENTIRE
 * safeBox inside the visible region so the shader can fill the extended area with a blurred,
 * palette-graded edge.
 */
export function computeImagePlacement(
  theme: ThemeConfig,
  viewportW: number,
  viewportH: number,
  extraScale = 1.0
): ImagePlacementResult {
  const safeW = Math.max(viewportW, 1);
  const safeH = Math.max(viewportH, 1);
  const screenAspect = safeW / safeH;
  const format = classifyViewport(safeW, safeH);

  const hasDedicatedMobile = Boolean(
    theme.assets?.mobile && theme.assets.desktop && theme.assets.mobile !== theme.assets.desktop
  );
  const usingMobileAsset = format === 'mobile' && hasDedicatedMobile;

  const lm = usingMobileAsset ? theme.landmarks?.mobile : theme.landmarks?.desktop;
  const imageAspect = lm?.imageAspect ?? (usingMobileAsset ? 9 / 16 : 16 / 9);
  const focusX = lm?.focusX ?? 0.5;
  const focusY = lm?.focusY ?? 0.44;
  const cropZoom = usingMobileAsset ? 1.0 : (theme.heroMotion?.cropZoom ?? 1.0);
  const safeBox = getEffectiveSafeBox(theme, usingMobileAsset);
  const visRegion = getViewportVisibleRegion(format, safeW, safeH);

  // Base cover size in normalized screen units
  let baseDrawW: number;
  let baseDrawH: number;
  if (screenAspect > imageAspect) {
    baseDrawW = 1.0;
    baseDrawH = screenAspect / imageAspect;
  } else {
    baseDrawH = 1.0;
    baseDrawW = imageAspect / screenAspect;
  }

  // Apply cropZoom (used strictly to strip letterbox bars baked into M1 & M18 desktop art)
  let drawW = baseDrawW * cropZoom;
  let drawH = baseDrawH * cropZoom;
  let usedSafeContain = false;

  // Check if the safeBox fits inside the visible viewport region at cover size
  const minSafeBoxW = Math.max(safeBox.w, 0.05);
  const minSafeBoxH = Math.max(safeBox.h, 0.05);

  if (format === 'mobile' || format === 'tablet' || (safeH < 460 && safeW > safeH)) {
    const safePixelW = safeBox.w * drawW;
    const safePixelH = safeBox.h * drawH;
    const fitRatioW = visRegion.w / Math.max(safePixelW, 0.001);
    const fitRatioH = visRegion.h / Math.max(safePixelH, 0.001);
    const fitRatio = Math.min(1.0, fitRatioW, fitRatioH);

    // Only scale down when cover would genuinely clip the safe box on narrow/tall/short screens
    if (fitRatio < 0.985) {
      drawW *= fitRatio;
      drawH *= fitRatio;
      usedSafeContain = true;
    }
  } else if (format === 'ultrawide') {
    // Ensure ultrawide never chops the top/bottom of eyes or subject safe box
    const safeScreenH = minSafeBoxH * drawH;
    if (safeScreenH > 0.88) {
      const s = 0.88 / safeScreenH;
      drawW *= s;
      drawH *= s;
      usedSafeContain = true;
    }
  }

  // Apply camera animation zoom (intro push / breathing)
  const finalDrawW = drawW * Math.max(extraScale, 0.25);
  const finalDrawH = drawH * Math.max(extraScale, 0.25);

  // Target screen anchor for the safe box center
  const boxCenterU = safeBox.x + safeBox.w * 0.5;
  const boxCenterY = safeBox.y + safeBox.h * 0.5;
  const anchorU = usedSafeContain ? boxCenterU : focusX;
  const anchorY = usedSafeContain ? boxCenterY : focusY;

  const targetScreenX = usedSafeContain ? visRegion.x + visRegion.w * 0.5 : 0.5;
  const targetScreenY = usedSafeContain ? visRegion.y + visRegion.h * 0.5 : 0.5;

  let drawLeft = targetScreenX - anchorU * finalDrawW;
  let drawTop = targetScreenY - anchorY * finalDrawH;

  // When full-covering (no safe contain), clamp so edges never expose empty voids
  if (!usedSafeContain) {
    if (finalDrawW >= 1.0) {
      drawLeft = Math.min(0, Math.max(1 - finalDrawW, drawLeft));
    } else {
      drawLeft = (1 - finalDrawW) * 0.5;
    }
    if (finalDrawH >= 1.0) {
      drawTop = Math.min(0, Math.max(1 - finalDrawH, drawTop));
    } else {
      drawTop = (1 - finalDrawH) * 0.5;
    }
  } else {
    // Keep subject nicely centered horizontally and tucked softly inside upper zone vertically
    const safeMinLeft = 0.02 - safeBox.x * finalDrawW;
    const safeMaxLeft = 0.98 - (safeBox.x + safeBox.w) * finalDrawW;
    drawLeft = Math.max(Math.min(drawLeft, safeMaxLeft), safeMinLeft);
    // Avoid pushing image off top when width-fit makes it shorter than visRegion
    if (finalDrawW <= 1.001) {
      drawLeft = (1 - finalDrawW) * 0.5;
    }
    const maxTop = visRegion.y + visRegion.h - (safeBox.y + safeBox.h) * finalDrawH;
    const minTop = visRegion.y - safeBox.y * finalDrawH;
    if (maxTop >= minTop) {
      drawTop = Math.min(Math.max(drawTop, minTop), maxTop);
    } else {
      drawTop = (minTop + maxTop) * 0.5;
    }
  }

  // Convert to UV mapping:
  //   imageUv = (screenUv - 0.5) * (uvScaleX, uvScaleY) + (uvCenterX, uvCenterY)
  // Using top-left origin for (x, y); GLSL shader flips Y via (1.0 - uvCenterY).
  const uvScaleX = 1.0 / Math.max(finalDrawW, 0.001);
  const uvScaleY = 1.0 / Math.max(finalDrawH, 0.001);
  const uvCenterX = (0.5 - drawLeft) * uvScaleX;
  const uvCenterY = (0.5 - drawTop) * uvScaleY;

  return {
    format,
    usingMobileAsset,
    drawW: finalDrawW,
    drawH: finalDrawH,
    drawLeft,
    drawTop,
    uvScaleX,
    uvScaleY,
    uvCenterX,
    uvCenterY,
    usedSafeContain,
    imageAspect,
    cssWidthPct: finalDrawW * 100,
    cssHeightPct: finalDrawH * 100,
    cssLeftPct: drawLeft * 100,
    cssTopPct: drawTop * 100,
  };
}

/** Convert an image UV point (u, vBottomOrigin) to exact screen pixel coordinates using the shared placement */
export function imageUvToScreenPx(
  placement: ImagePlacementResult,
  imgU: number,
  imgVBottom: number,
  viewportW: number,
  viewportH: number
): { x: number; y: number } {
  const imgYTop = 1 - imgVBottom;
  const screenX = placement.drawLeft + imgU * placement.drawW;
  const screenY = placement.drawTop + imgYTop * placement.drawH;
  return {
    x: screenX * viewportW,
    y: screenY * viewportH,
  };
}

/** Detect best supported raster format once per session (AVIF -> WebP -> JPG) */
let cachedBestFormat: 'avif' | 'webp' | 'jpg' | null = null;
let detectingFormatPromise: Promise<'avif' | 'webp' | 'jpg'> | null = null;

function canDecodeDataUrl(dataUrl: string): Promise<boolean> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img.width > 0);
    img.onerror = () => resolve(false);
    img.src = dataUrl;
  });
}

export async function getBestImageFormat(): Promise<'avif' | 'webp' | 'jpg'> {
  if (cachedBestFormat) return cachedBestFormat;
  if (detectingFormatPromise) return detectingFormatPromise;
  detectingFormatPromise = (async () => {
    if (typeof Image === 'undefined') return 'jpg';
    const avifOk = await canDecodeDataUrl(
      'data:image/avif;base64,AAAAIGZ0eXBhdmlmAAAAAGF2aWZtaWYxbWlhZk1BMUIAAADybWV0YQAAAAAAAAAoaGRscnAAAAAAAAAAcGljdAAAAAAAAAAAAAAAAGxpYmF2aWYAAAAADnBpdG0AAAAAAAEAAAAeaWxvYwAAAABEAAABAAEAAAABAAABGgAAAB0AAAAoaWluZgAAAAAAAQAAABppbmZlAgAAAAABAABhdjAxQ29sb3IAAAAAamlwcnAAAABLaXBjbwAAABRpc3BlAAAAAAAAAAEAAAABAAAAEHBpeGkAAAAAAwgICAAAAAxhdjFDgQ0MAAAAABNjb2xybmNseAACAAIAAYAAAAAXaXBtYQAAAAAAAAABAAEEAQKDBAAAACVtZGF0EgAKCBgANogQEAwgMg8f8D///8WfhwB8+ErK42A='
    );
    if (avifOk) {
      cachedBestFormat = 'avif';
      return 'avif';
    }
    const webpOk = await canDecodeDataUrl(
      'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA='
    );
    cachedBestFormat = webpOk ? 'webp' : 'jpg';
    return cachedBestFormat;
  })();
  return detectingFormatPromise;
}

/** Build ordered candidate URLs (AVIF -> WebP -> JPG) from a theme asset path */
export function resolveAssetUrlForFormat(assetPath: string, format: 'avif' | 'webp' | 'jpg'): string {
  if (!assetPath) return '';
  if (format === 'jpg') return assetPath;
  const match = assetPath.match(/\/([^/]+)\.(jpg|jpeg|png)$/i);
  if (!match) return assetPath;
  const base = match[1];
  return `/src/assets/${format}/${base}.${format}`;
}

/** Lightweight lazy thumbnail URL (~6KB WebP) for the Theme Gallery (Section 5) */
export function getThemeThumbnailUrl(themeId: string): string {
  return `/src/assets/thumbs/${themeId}.webp`;
}

/** Return accessible foreground ink (#FFFFFF or #11151E) with >= 4.5:1 contrast over a hex color */
export function getContrastingInk(hex: string): string {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  const L = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  return L > 0.40 ? '#11151E' : '#FFFFFF';
}

/** Intensity tier by level (Section 6: 1-7 calm, 8-15 richer, 16-19 strong, 20 showpiece) */
export function getThemeIntensityTier(level: number): number {
  if (level >= 20) return 1.38;
  if (level >= 16) return 1.15;
  if (level >= 8) return 0.96;
  return 0.72;
}
