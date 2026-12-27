export const fullscreenVertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

export const heroFragmentShader = /* glsl */ `
  precision highp float;

  varying vec2 vUv;

  uniform sampler2D uMap;
  uniform vec2 uResolution;
  uniform float uImgAspect;
  uniform vec2 uFocus;
  uniform float uTime;
  uniform int uMode; // 0 = Blue Gaze, 1 = Ember Coil

  // Palette lock uniforms
  uniform vec3 uBaseColor;
  uniform vec3 uDeepColor;
  uniform vec3 uCoreColor;
  uniform vec3 uLightColor;

  // Motion & interaction
  uniform float uCameraScale;
  uniform vec2 uParallax;      // Normalized UV offset
  uniform vec2 uPointer;       // Normalized screen pointer (0..1, bottom-left origin)
  uniform float uReveal;       // Overall artwork visibility 0..1
  uniform float uSweepX;       // Theme A vertical light-line sweep position (-0.2..1.3)
  uniform float uSweepActive;  // Theme A sweep beam intensity 0..1
  uniform float uKeyLight;     // Theme A upper-right key light 0..1
  uniform float uRimLight;     // Theme A/B rim highlight 0..1
  uniform float uBlink;        // Theme A eyelids closure (0 open, 1 closed)
  uniform float uIrisGlow;     // Theme A iris ignition / pulse
  uniform float uIrisPulse;    // Theme A radial pulse at A05
  uniform vec2 uIrisOffset;    // Theme A gaze shift in image UV
  uniform float uDropletSharp; // Theme A droplet/sharpen clarity 0..1
  uniform float uBreath;       // Subtle breathing scale delta

  // Theme B specific
  uniform float uEmberSeedGlow;   // B00-B01 single warm ember glow
  uniform float uRimSweep;        // B02-B03 traveling coil rim highlight (-0.3..1.4)
  uniform float uFocusBlur;       // B04-B05 shallow focus blur amount (0..1)
  uniform float uHeadScale;       // B04-B05 head emerging zoom (0.92..1.0)
  uniform float uHeadLean;        // Up to +-4 deg in radians
  uniform float uEyeGlint;        // Amber eye glint intensity
  uniform float uEyeRecoil;       // Close-cursor eye brighten 0..1
  uniform vec4 uHeadBounds;       // u, v, rx, ry

  // Landmarks (u, v bottom-origin, ax, ay)
  uniform vec4 uEye0;
  uniform vec4 uEye1;
  uniform vec4 uIris0; // irx, iry, tilt, unused
  uniform vec4 uIris1;

  // Click ripple (Theme A)
  uniform vec2 uRipplePos;
  uniform float uRippleProgress; // 0..1 (0 = inactive)

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  vec2 rot2(vec2 p, float a) {
    float c = cos(a);
    float s = sin(a);
    return vec2(c * p.x - s * p.y, s * p.x + c * p.y);
  }

  // Unified placement uniforms from computeImagePlacement()
  uniform vec2 uPlacementScale;
  uniform vec2 uPlacementCenter;
  uniform float uReducedMotion;
  uniform float uIdleDrift;

  vec2 coverUv(vec2 screenUv, float _scale) {
    return (screenUv - 0.5) * uPlacementScale + uPlacementCenter;
  }

  // Soft depth estimation for 2.5D parallax (clamped so edges never tear)
  float estimateDepth(vec2 uv) {
    float luma = dot(texture2D(uMap, clamp(uv, 0.002, 0.998)).rgb, vec3(0.299, 0.587, 0.114));
    if (uMode == 0) {
      float faceOval = 1.0 - smoothstep(0.18, 0.62, length((uv - vec2(0.5, 0.48)) * vec2(1.05, 1.25)));
      return clamp(0.15 + faceOval * 0.65 + luma * 0.22, 0.0, 1.0);
    } else {
      vec2 hc = uHeadBounds.xy;
      vec2 hr = max(uHeadBounds.zw, vec2(0.08));
      float headMask = 1.0 - smoothstep(0.35, 1.15, length((uv - hc) / hr));
      float coilBand = smoothstep(0.55, 0.08, uv.y) * smoothstep(0.12, 0.85, uv.x) * 0.55;
      return clamp(0.08 + headMask * 0.72 + coilBand * 0.35 + luma * 0.18, 0.0, 1.0);
    }
  }

  vec3 sampleSoftBlur(vec2 uv, float amount) {
    if (amount <= 0.001) return texture2D(uMap, clamp(uv, 0.001, 0.999)).rgb;
    vec2 r = vec2(amount * 0.0085, amount * 0.0085 * uImgAspect);
    vec3 acc = texture2D(uMap, clamp(uv, 0.001, 0.999)).rgb * 0.28;
    acc += texture2D(uMap, clamp(uv + vec2(r.x, 0.0), 0.001, 0.999)).rgb * 0.12;
    acc += texture2D(uMap, clamp(uv - vec2(r.x, 0.0), 0.001, 0.999)).rgb * 0.12;
    acc += texture2D(uMap, clamp(uv + vec2(0.0, r.y), 0.001, 0.999)).rgb * 0.12;
    acc += texture2D(uMap, clamp(uv - vec2(0.0, r.y), 0.001, 0.999)).rgb * 0.12;
    acc += texture2D(uMap, clamp(uv + vec2(r.x, r.y) * 0.7, 0.001, 0.999)).rgb * 0.06;
    acc += texture2D(uMap, clamp(uv + vec2(-r.x, r.y) * 0.7, 0.001, 0.999)).rgb * 0.06;
    acc += texture2D(uMap, clamp(uv + vec2(r.x, -r.y) * 0.7, 0.001, 0.999)).rgb * 0.06;
    acc += texture2D(uMap, clamp(uv + vec2(-r.x, -r.y) * 0.7, 0.001, 0.999)).rgb * 0.06;
    return acc;
  }

  // Returns vec4(color.rgb, maskWeight) for eyelid blink overlay on Theme A
  vec4 applyEyeBlink(vec2 uv, vec4 eye, vec4 irisMeta, vec3 baseCol) {
    if (eye.z <= 0.001 || eye.w <= 0.001) return vec4(baseCol, 0.0);
    vec2 rel = uv - eye.xy;
    vec2 local = rot2(rel, irisMeta.z);
    // Normalize into ellipse coordinates
    vec2 en = local / eye.zw;
    float d = length(en);
    if (d > 1.38) return vec4(baseCol, 0.0);

    float arch = 1.0 - min(en.x * en.x, 1.0);
    // Upper aperture boundary descends as uBlink -> 1
    float topEdge = mix(1.02, -0.18, uBlink) * pow(max(arch, 0.0), 0.58);
    float botEdge = mix(-1.02, -0.18, uBlink) * pow(max(arch, 0.0), 0.58);

    // Mask inside eye horizontal span
    float horiz = 1.0 - smoothstep(0.86, 1.08, abs(en.x));
    float upperLidMask = smoothstep(topEdge - 0.14, topEdge + 0.08, en.y) * smoothstep(1.26, 0.88, en.y) * horiz;
    float lowerLidMask = smoothstep(botEdge + 0.14, botEdge - 0.08, en.y) * smoothstep(-1.26, -0.88, en.y) * horiz;
    float lidMask = clamp((upperLidMask + lowerLidMask) * smoothstep(0.02, 0.14, uBlink), 0.0, 1.0);

    // Sample local brow/skin color cleanly right above the eye to match portrait lighting
    vec3 skinSample = texture2D(uMap, clamp(eye.xy + vec2(0.0, eye.w * 1.48), 0.01, 0.99)).rgb;
    vec3 cheekSample = texture2D(uMap, clamp(eye.xy - vec2(0.0, eye.w * 1.45), 0.01, 0.99)).rgb;
    vec3 lidColor = mix(cheekSample, skinSample, smoothstep(-0.3, 0.5, en.y));
    // Soft anatomical shading on closed eyelid curving toward deep navy shadow
    float crease = smoothstep(0.08, 0.52, abs(en.y - topEdge));
    lidColor = mix(lidColor * 0.72, uDeepColor * 0.55 + lidColor * 0.45, 0.25 + 0.25 * (1.0 - arch));
    // Subtle dark eyelash line right along the meeting rim
    float lashLine = exp(-pow((en.y - topEdge) / 0.11, 2.0)) * horiz * smoothstep(0.06, 0.30, uBlink);
    lidColor = mix(lidColor, uBaseColor * 0.35, lashLine * 0.88);
    // Faint wet specular sheen on upper eyelid
    float wetSheen = exp(-pow((en.y - (topEdge + 0.24)) / 0.14, 2.0)) * horiz * smoothstep(0.3, 0.9, uBlink) * (0.5 + 0.5 * crease);
    lidColor += uLightColor * wetSheen * 0.11;

    return vec4(mix(baseCol, lidColor, lidMask), lidMask);
  }

  float irisMask(vec2 uv, vec4 eye, vec4 irisMeta) {
    if (irisMeta.x <= 0.001) return 0.0;
    vec2 local = rot2(uv - eye.xy, irisMeta.z);
    float d = length(local / max(irisMeta.xy, vec2(0.001)));
    return 1.0 - smoothstep(0.76, 1.04, d);
  }

  void main() {
    float activeScale = uCameraScale * (1.0 + uBreath);
    if (uMode == 1) {
      activeScale *= uHeadScale;
    }

    vec2 baseUv = coverUv(vUv, activeScale);

    // Clamp softly to base color if scale < 1.0 (e.g. Theme B B04 emerging from darkness)
    float outOfBounds = 0.0;
    if (baseUv.x < 0.0 || baseUv.x > 1.0 || baseUv.y < 0.0 || baseUv.y > 1.0) {
      outOfBounds = 1.0;
    }

    // Smooth 2.5D depth parallax
    float depth = estimateDepth(baseUv);
    vec2 parallaxShift = uParallax * (depth - 0.32);
    vec2 uv = baseUv + parallaxShift;

    // Click water ripple distortion for Theme A (450ms)
    float rippleRing = 0.0;
    if (uMode == 0 && uRippleProgress > 0.0 && uRippleProgress < 1.0) {
      vec2 aspectVec = vec2(uResolution.x / max(uResolution.y, 1.0), 1.0);
      vec2 diff = (vUv - uRipplePos) * aspectVec;
      float dist = length(diff);
      float radius = uRippleProgress * 0.42;
      float wave = exp(-pow((dist - radius) / 0.022, 2.0));
      float fade = 1.0 - uRippleProgress;
      uv += normalize(diff + vec2(0.0001)) * wave * fade * 0.0045;
      rippleRing = wave * fade * 0.32;
    }

    // Theme A subtle wet hair strand sway (2-4px in upper hair region, zero face distortion)
    if (uMode == 0) {
      float hairRegion = smoothstep(0.45, 0.88, uv.y);
      float sideHair = (smoothstep(0.28, 0.06, uv.x) + smoothstep(0.72, 0.94, uv.x)) * smoothstep(0.20, 0.65, uv.y);
      float swayMask = clamp(hairRegion + sideHair * 0.65, 0.0, 1.0);
      // Protect exact eye aperture zone from hair sway
      float eyeSafe0 = 1.0 - smoothstep(0.85, 1.35, length((uv - uEye0.xy) / max(uEye0.zw, vec2(0.01))));
      float eyeSafe1 = 1.0 - smoothstep(0.85, 1.35, length((uv - uEye1.xy) / max(uEye1.zw, vec2(0.01))));
      swayMask *= (1.0 - max(eyeSafe0, eyeSafe1));
      float n = noise(vec2(uv.x * 16.0, uv.y * 6.0 + uTime * 0.35));
      float sway = sin(uTime * 0.9 + uv.x * 14.0 + n * 2.5) * 0.0022 * swayMask;
      uv.x += sway;
    }

    // Theme B subtle head lean toward cursor (up to 4 deg, masked smoothly to head area)
    if (uMode == 1 && abs(uHeadLean) > 0.0005) {
      vec2 hc = uHeadBounds.xy;
      vec2 hr = max(uHeadBounds.zw, vec2(0.12));
      vec2 rel = uv - hc;
      float leanMask = 1.0 - smoothstep(0.38, 1.12, length(rel / hr));
      vec2 aspectCorrect = vec2(uImgAspect, 1.0);
      vec2 rotated = rot2(rel * aspectCorrect, uHeadLean * leanMask) / aspectCorrect;
      uv = hc + rotated;
    }

    vec3 color;
    if (uMode == 1 && uFocusBlur > 0.001) {
      color = sampleSoftBlur(uv, uFocusBlur);
    } else {
      color = texture2D(uMap, clamp(uv, 0.001, 0.999)).rgb;
    }

    // --- THEME A: BLUE GAZE ---
    if (uMode == 0) {
      // Iris tracking inside eye aperture (never drags eyelids)
      float m0 = irisMask(uv, uEye0, uIris0);
      float m1 = irisMask(uv, uEye1, uIris1);
      float eyeOpenFactor = 1.0 - smoothstep(0.25, 0.72, uBlink);
      float trackMask = max(m0, m1) * eyeOpenFactor;

      if (trackMask > 0.01) {
        vec2 shiftedUv = clamp(uv - uIrisOffset, 0.001, 0.999);
        vec3 shiftedIris = texture2D(uMap, shiftedUv).rgb;
        // Blend shifted blue-heavy pixels cleanly inside iris circle
        float blueDominance = smoothstep(0.02, 0.25, shiftedIris.b - shiftedIris.r * 0.7);
        color = mix(color, shiftedIris, trackMask * max(0.65, blueDominance));
      }

      // Luminous iris ignition + gentle 4s breathing glow
      float irisBlueMask = smoothstep(0.16, 0.52, color.b - color.r * 0.65);
      float inEyes = max(
        1.0 - smoothstep(0.65, 1.18, length((uv - uEye0.xy) / max(uEye0.zw, vec2(0.01)))),
        1.0 - smoothstep(0.65, 1.18, length((uv - uEye1.xy) / max(uEye1.zw, vec2(0.01))))
      );
      float glowAmount = irisBlueMask * inEyes * uIrisGlow * eyeOpenFactor;
      float pulseWave = 0.92 + 0.08 * sin(uTime * 1.57); // 4s cycle
      color += mix(uCoreColor, uLightColor, 0.55) * glowAmount * (0.42 * pulseWave);

      // Soft radial pulse at A05 ignition
      if (uIrisPulse > 0.001) {
        float dL = length((uv - uEye0.xy) * vec2(uImgAspect, 1.0));
        float dR = length((uv - uEye1.xy) * vec2(uImgAspect, 1.0));
        float ring = exp(-pow((min(dL, dR) - (1.0 - uIrisPulse) * 0.28) / 0.08, 2.0));
        color += uLightColor * ring * uIrisPulse * 0.28;
      }

      // Spill tiny cool iris illumination onto nearby wet hair & lower lashes
      float spill = max(
        exp(-pow(length((uv - uEye0.xy) * vec2(uImgAspect * 0.85, 1.1)) / 0.16, 2.0)),
        exp(-pow(length((uv - uEye1.xy) * vec2(uImgAspect * 0.85, 1.1)) / 0.16, 2.0))
      );
      color += uCoreColor * spill * uIrisGlow * eyeOpenFactor * 0.08;

      // Apply anatomical closed eyelids (A03-A05 & randomized idle blinks)
      if (uBlink > 0.002) {
        vec4 blink0 = applyEyeBlink(uv, uEye0, uIris0, color);
        color = blink0.rgb;
        vec4 blink1 = applyEyeBlink(uv, uEye1, uIris1, color);
        color = blink1.rgb;
      }

      // Subtle droplet/micro-contrast sharpen as camera settles (A04)
      if (uDropletSharp > 0.01) {
        float spec = smoothstep(0.62, 0.95, dot(color, vec3(0.3, 0.5, 0.2)));
        color += uLightColor * spec * uDropletSharp * 0.06;
      }

      // Cool key light from upper right fading in (A03-A04)
      float keyGrad = smoothstep(0.15, 1.0, vUv.x * 0.65 + vUv.y * 0.55);
      color = mix(color * (0.68 + 0.32 * uKeyLight), color, keyGrad * 0.45 + 0.55 * uKeyLight);
      color += uLightColor * smoothstep(0.55, 1.0, vUv.x * 0.5 + vUv.y * 0.55) * uRimLight * 0.08;

      // Subtle color grade lock: shadows -> #08192E, highlights -> #9CB9FF
      float luma = dot(color, vec3(0.299, 0.587, 0.114));
      color = mix(uBaseColor, color, smoothstep(0.0, 0.18, luma + 0.06));
      color = mix(color, color * 0.94 + uLightColor * 0.08, smoothstep(0.68, 1.0, luma));

      // Reveal mask (A00 solid #08192E -> A01-A02 line sweep left to right -> A03 full face)
      float behindSweep = 1.0 - smoothstep(uSweepX - 0.03, uSweepX + 0.02, vUv.x);
      float hairReveal = smoothstep(0.35, 0.90, vUv.y) * behindSweep;
      vec3 revealedArt = mix(uBaseColor, color, clamp(max(uReveal, hairReveal * 0.85), 0.0, 1.0));

      // 2px #9CB9FF scanning beam with #3A75DB trail (A01-A02)
      if (uSweepActive > 0.001) {
        float pxWidth = max(2.0 / max(uResolution.x, 1.0), 0.0018);
        float beam = exp(-pow((vUv.x - uSweepX) / pxWidth, 2.0));
        float trailDist = uSweepX - vUv.x;
        float trail = step(0.0, trailDist) * exp(-trailDist * 9.5);
        revealedArt += uLightColor * beam * uSweepActive * 0.95;
        revealedArt += uCoreColor * trail * uSweepActive * 0.28;
      }

      // Click water ripple ring highlight
      revealedArt += uLightColor * rippleRing;

      // Subtle cursor ambient light gliding across wet scene
      float pointerGlow = exp(-pow(length((vUv - uPointer) * vec2(uResolution.x / max(uResolution.y, 1.0), 1.0)) / 0.34, 2.0));
      revealedArt += uCoreColor * pointerGlow * 0.045 * uReveal;

      color = revealedArt;
    }

    // --- THEME B: EMBER COIL ---
    else {
      float luma = dot(color, vec3(0.299, 0.587, 0.114));

      // Detect copper/amber edges for traveling rim light
      vec2 eps = vec2(0.0022, 0.0022 * uImgAspect);
      float lx = dot(texture2D(uMap, clamp(uv + vec2(eps.x, 0.0), 0.0, 1.0)).rgb, vec3(0.3, 0.5, 0.2));
      float ly = dot(texture2D(uMap, clamp(uv + vec2(0.0, eps.y), 0.0, 1.0)).rgb, vec3(0.3, 0.5, 0.2));
      float edge = clamp(abs(luma - lx) + abs(luma - ly), 0.0, 1.0);
      float warmMask = smoothstep(0.04, 0.32, color.r - color.b * 0.9);

      // Traveling #FFB15C rim highlight along coils (B02-B03 & every 12s idle)
      float sweepCoord = uv.x * 0.72 + (1.0 - uv.y) * 0.38;
      float sweepBand = exp(-pow((sweepCoord - uRimSweep) / 0.14, 2.0));
      vec3 rimHighlight = uLightColor * sweepBand * (edge * 3.8 + warmMask * 0.75 + luma * 0.32) * 0.65;

      // Warm rim on jaw and brow fading in (B04)
      vec2 hc = uHeadBounds.xy;
      float headDist = length((uv - hc) / max(uHeadBounds.zw, vec2(0.1)));
      float headRim = smoothstep(1.3, 0.25, headDist) * (warmMask * 0.4 + edge * 2.2) * uRimLight;

      // Amber eye glint tracking pointer gently
      vec2 eyePos = uEye0.xy;
      float eyeDist = length((uv - eyePos) / max(uEye0.zw, vec2(0.01)));
      float inEye = 1.0 - smoothstep(0.25, 1.0, eyeDist);
      vec2 glintTarget = eyePos + (uPointer - eyePos) * 0.014;
      float glintSpec = exp(-pow(length((uv - glintTarget) * vec2(uImgAspect, 1.0)) / 0.014, 2.0)) * inEye;
      float glintCore = inEye * smoothstep(0.35, 0.9, color.r) * (uEyeGlint + uEyeRecoil * 0.8);

      vec3 graded = mix(uBaseColor, color, smoothstep(0.0, 0.14, luma + 0.05));
      graded = mix(graded, graded + uCoreColor * 0.06, warmMask * 0.35);
      graded += rimHighlight;
      graded += uLightColor * headRim * 0.16;
      graded += uLightColor * glintSpec * (0.48 * uEyeGlint + 0.38 * uEyeRecoil);
      graded += mix(uCoreColor, uLightColor, 0.65) * glintCore * 0.22;

      // Apply single soft #D65B35 ember glow at B00-B01
      float emberSpot = exp(-pow(length((vUv - vec2(0.62, 0.46)) * vec2(uResolution.x / max(uResolution.y, 1.0), 1.0)) / 0.18, 2.0));
      vec3 darkBase = uBaseColor + uCoreColor * emberSpot * uEmberSeedGlow * 0.42;
      darkBase += uLightColor * exp(-pow(length((vUv - vec2(0.62, 0.46)) * vec2(uResolution.x / max(uResolution.y, 1.0), 1.0)) / 0.025, 2.0)) * uEmberSeedGlow * 0.72;

      // Blend silhouette coil rim in smoothly before full reveal
      float silReveal = max(uReveal, sweepBand * smoothstep(0.08, 0.24, luma + edge * 1.4) * 0.85 * step(0.05, uRimSweep));
      color = mix(darkBase, graded, clamp(silReveal, 0.0, 1.0));
    }

    // Extended blurred palette-graded fill when imageUv lies outside [0, 1] (never stretches, never hard black bar!)
    if (outOfBounds > 0.5) {
      vec2 clampedEdge = clamp(baseUv, 0.002, 0.998);
      vec3 ext = sampleSoftBlur(clampedEdge, 2.2);
      ext = mix(uBaseColor, ext * 0.62 + uDeepColor * 0.30, 0.55);
      float edgeDist = max(max(-baseUv.x, baseUv.x - 1.0), max(-baseUv.y, baseUv.y - 1.0));
      color = mix(ext, uBaseColor, smoothstep(0.0, 0.45, edgeDist));
    } else {
      float edgeFade = smoothstep(0.0, 0.032, baseUv.x) * smoothstep(1.0, 0.968, baseUv.x)
                     * smoothstep(0.0, 0.032, baseUv.y) * smoothstep(1.0, 0.968, baseUv.y);
      if (edgeFade < 0.999) {
        vec3 ext = sampleSoftBlur(clamp(baseUv, 0.002, 0.998), 1.8);
        ext = mix(uBaseColor, ext * 0.62 + uDeepColor * 0.30, 0.55);
        color = mix(ext, color, edgeFade);
      }
    }

    // Subtle film grain + palette-locked vignette (Section 6)
    float grain = (hash21(gl_FragCoord.xy + fract(uTime * 17.0) * 91.0) - 0.5) * (uReducedMotion > 0.5 ? 0.0 : 0.022);
    color += vec3(grain);
    float vig = 1.0 - smoothstep(0.45, 1.14, length((vUv - vec2(0.5)) * vec2(1.18, 1.05)));
    color = mix(uBaseColor, color, 0.74 + 0.26 * vig);

    gl_FragColor = vec4(color, 1.0);
  }
`;

export const smokeFragmentShader = /* glsl */ `
  precision highp float;
  varying vec2 vUv;

  uniform float uTime;
  uniform float uOpacity;
  uniform float uPart; // 0..1 sideways parting at B06
  uniform vec3 uSmokeColor;
  uniform vec3 uWarmTint;

  float hash21(vec2 p) {
    p = fract(p * vec2(234.34, 435.345));
    p += dot(p, p + 34.23);
    return fract(p.x * p.y);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
      mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p = p * 2.04 + vec2(3.1, -1.7);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec2 uv = vUv;
    // Two drifting smoke layers
    vec2 p1 = uv * vec2(2.6, 1.8) + vec2(-uTime * 0.022, -uTime * 0.008);
    vec2 p2 = uv * vec2(4.2, 2.8) + vec2(uTime * 0.015, -uTime * 0.014);
    float s1 = fbm(p1);
    float s2 = fbm(p2);
    float smoke = smoothstep(0.36, 0.78, s1 * 0.65 + s2 * 0.45);

    // Part sideways from center-right head during B06
    float distFromHead = abs(uv.x - 0.62);
    float partMask = smoothstep(0.0, 0.24 + uPart * 0.28, distFromHead);
    float heightMask = smoothstep(0.0, 0.28, uv.y) * smoothstep(1.0, 0.32, uv.y);

    float alpha = smoke * partMask * heightMask * uOpacity * 0.30;
    vec3 col = mix(uSmokeColor, uWarmTint, smoothstep(0.45, 0.92, s2) * 0.28);
    gl_FragColor = vec4(col, alpha);
  }
`;

export const particleVertexShader = /* glsl */ `
  attribute float aSize;
  attribute float aAlpha;
  varying float vAlpha;
  uniform float uPixelRatio;

  void main() {
    vAlpha = aAlpha;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * uPixelRatio;
    gl_Position = projectionMatrix * mvPos;
  }
`;

export const emberFragmentShader = /* glsl */ `
  precision highp float;
  varying float vAlpha;
  uniform vec3 uCoreColor;
  uniform vec3 uLightColor;

  void main() {
    float d = length(gl_PointCoord - vec2(0.5));
    if (d > 0.5) discard;
    float glow = pow(1.0 - d * 2.0, 2.1);
    vec3 col = mix(uCoreColor, uLightColor, pow(1.0 - d * 2.0, 3.0));
    gl_FragColor = vec4(col, glow * vAlpha);
  }
`;

export const heroArtFragmentShader = /* glsl */ `
  precision highp float;

  varying vec2 vUv;

  uniform sampler2D uMap;
  uniform vec2 uResolution;
  uniform float uImgAspect;
  uniform vec2 uFocus;         // 0..1 bottom-origin focus point
  uniform float uTime;
  uniform vec3 uBaseColor;
  uniform vec3 uDeepColor;
  uniform vec3 uCoreColor;
  uniform vec3 uLightColor;
  uniform float uIsLight;      // 1.0 for light themes (keeps bright skies/snow crisp)
  uniform int uArchetype;      // 0=machine, 1=character, 2=wildlife, 3=landscape
  uniform float uAquatic;      // 1.0 only for underwater scenes
  uniform float uCameraScale;
  uniform float uCameraTilt;   // Rigid gimbal roll in radians (zero warping)
  uniform vec2 uParallax;
  uniform vec2 uPointer;
  uniform float uReveal;
  uniform float uSweepX;
  uniform float uSweepActive;
  uniform float uRimSweep;     // Traveling studio/contour rim sweep (-0.4..1.45)
  uniform float uRimIntensity; // Intensity of traveling rim light (0..1)
  uniform float uKeyLight;     // Directional studio key light fade-in (0..1)
  uniform vec2 uGlint0;        // Primary focal glint in image UV (bottom-origin)
  uniform vec2 uGlint1;        // Secondary focal glint in image UV (bottom-origin)
  uniform float uHasGlint2;    // 1.0 if secondary glint is active
  uniform float uFocusGlow;    // Focal ignition glow (0..1)
  uniform float uFocusPulse;   // Opening radial pulse (1..0)
  uniform float uFocusBoost;   // Proximity cursor brighten (0..1)
  uniform float uAnamorphic;   // 1.0 enables crisp horizontal anamorphic lens flare
  uniform float uBlink;        // Physical eyelid or shutter closure (0 open -> 1 closed)
  uniform float uMechanicalShutter; // 1.0 = radial concentric metal shutter blink (owl)
  uniform vec2 uIrisOffset;    // Subtle gaze shift in image UV
  uniform vec4 uEye0;          // u, v (bottom-origin), ax, ay
  uniform vec4 uEye1;
  uniform vec4 uIris0;         // irx, iry, tilt, unused
  uniform vec4 uIris1;
  uniform float uBreath;
  uniform float uHairSway;      // 1.0 enables protected outer hair-strand sway
  uniform float uLightning;     // 0..1 dramatic storm flash envelope
  uniform float uAuroraWave;    // 1.0 enables upper-sky aurora shimmer
  uniform float uWaterShimmer;  // 1.0 enables lower-horizon reflection sparkle
  uniform float uLeftCleanMask; // Optional smooth left negative-space veil
  uniform vec2 uRipplePos;
  uniform float uRippleProgress;
  // Unified placement + Section 6/10 upgrades
  uniform vec2 uPlacementScale;
  uniform vec2 uPlacementCenter;
  uniform float uReducedMotion;
  uniform float uExposure;       // Per-theme exposure lift (1.0 default, higher for W20/M20/W13)
  uniform float uShadowLift;     // Per-theme shadow floor lift (0.0 default)
  uniform float uRimBoost;       // Per-theme rim intensity boost (1.0 default)
  uniform float uTierIntensity;  // Level tier multiplier (1-7 calm, 8-15 richer, 16-19 strong, 20 showpiece)

  float h21Art(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float noiseArt(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(h21Art(i), h21Art(i + vec2(1.0, 0.0)), u.x),
      mix(h21Art(i + vec2(0.0, 1.0)), h21Art(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  vec2 rot2(vec2 p, float a) {
    float c = cos(a);
    float s = sin(a);
    return vec2(c * p.x - s * p.y, s * p.x + c * p.y);
  }

  vec2 coverUv(vec2 screenUv, float _scale) {
    vec2 local = screenUv - 0.5;
    if (abs(uCameraTilt) > 0.0001) {
      float screenAspect = uResolution.x / max(uResolution.y, 1.0);
      vec2 asp = vec2(screenAspect, 1.0);
      local = rot2(local * asp, uCameraTilt) / asp;
    }
    return local * uPlacementScale + uPlacementCenter;
  }

  vec3 sampleBlurredEdge(vec2 uv) {
    vec2 c = clamp(uv, 0.004, 0.996);
    vec2 r = vec2(0.018, 0.018 * uImgAspect);
    vec3 acc = texture2D(uMap, c).rgb * 0.24;
    acc += texture2D(uMap, clamp(c + vec2(r.x, 0.0), 0.004, 0.996)).rgb * 0.14;
    acc += texture2D(uMap, clamp(c - vec2(r.x, 0.0), 0.004, 0.996)).rgb * 0.14;
    acc += texture2D(uMap, clamp(c + vec2(0.0, r.y), 0.004, 0.996)).rgb * 0.14;
    acc += texture2D(uMap, clamp(c - vec2(0.0, r.y), 0.004, 0.996)).rgb * 0.14;
    acc += texture2D(uMap, clamp(c + r * 1.4, 0.004, 0.996)).rgb * 0.05;
    acc += texture2D(uMap, clamp(c - r * 1.4, 0.004, 0.996)).rgb * 0.05;
    acc += texture2D(uMap, clamp(c + vec2(r.x, -r.y) * 1.4, 0.004, 0.996)).rgb * 0.05;
    acc += texture2D(uMap, clamp(c + vec2(-r.x, r.y) * 1.4, 0.004, 0.996)).rgb * 0.05;
    return acc;
  }

  float lum(vec3 c) {
    return dot(c, vec3(0.299, 0.587, 0.114));
  }

  float mode3IrisMask(vec2 uv, vec4 eye, vec4 irisMeta) {
    if (irisMeta.x <= 0.001) return 0.0;
    vec2 local = rot2(uv - eye.xy, irisMeta.z);
    float d = length(local / max(irisMeta.xy, vec2(0.001)));
    return 1.0 - smoothstep(0.72, 1.02, d);
  }

  vec3 applyMode3Blink(vec2 uv, vec4 eye, vec4 irisMeta, vec3 baseCol) {
    if (eye.z <= 0.001 || eye.w <= 0.001 || uBlink <= 0.002) return baseCol;
    vec2 local = rot2(uv - eye.xy, irisMeta.z);
    vec2 en = local / eye.zw;
    float d = length(en);
    if (d > 1.38) return baseCol;

    if (uMechanicalShutter > 0.5) {
      // Concentric oxidized-metal mechanical camera shutter closing over iris lens
      float openRad = mix(1.02, 0.04, uBlink);
      float outerMask = 1.0 - smoothstep(0.94, 1.08, d);
      float shutterMask = smoothstep(openRad - 0.10, openRad + 0.04, d) * outerMask;
      vec3 bezelSample = texture2D(uMap, clamp(eye.xy + vec2(0.0, eye.w * 1.24), 0.01, 0.99)).rgb;
      float seg = abs(sin(atan(en.y, en.x) * 4.0 + uBlink * 2.2));
      vec3 bladeCol = mix(uBaseColor * 0.7 + bezelSample * 0.35, uDeepColor * 0.95 + uLightColor * 0.12, seg * 0.45);
      float rimEdge = exp(-pow((d - openRad) / 0.06, 2.0)) * outerMask;
      bladeCol += uLightColor * rimEdge * 0.42;
      return mix(baseCol, bladeCol, shutterMask);
    }

    float arch = 1.0 - min(en.x * en.x, 1.0);
    float topEdge = mix(1.02, -0.18, uBlink) * pow(max(arch, 0.0), 0.58);
    float botEdge = mix(-1.02, -0.18, uBlink) * pow(max(arch, 0.0), 0.58);

    float horiz = 1.0 - smoothstep(0.86, 1.08, abs(en.x));
    float upperLidMask = smoothstep(topEdge - 0.14, topEdge + 0.08, en.y) * smoothstep(1.26, 0.88, en.y) * horiz;
    float lowerLidMask = smoothstep(botEdge + 0.14, botEdge - 0.08, en.y) * smoothstep(-1.26, -0.88, en.y) * horiz;
    float lidMask = clamp((upperLidMask + lowerLidMask) * smoothstep(0.02, 0.14, uBlink), 0.0, 1.0);

    vec3 upperSample = texture2D(uMap, clamp(eye.xy + vec2(0.0, eye.w * 1.45), 0.01, 0.99)).rgb;
    vec3 lowerSample = texture2D(uMap, clamp(eye.xy - vec2(0.0, eye.w * 1.45), 0.01, 0.99)).rgb;
    vec3 lidColor = mix(lowerSample, upperSample, smoothstep(-0.3, 0.5, en.y));
    float crease = smoothstep(0.08, 0.52, abs(en.y - topEdge));
    lidColor = mix(lidColor * 0.72, uDeepColor * 0.52 + lidColor * 0.48, 0.25 + 0.25 * (1.0 - arch));
    float lashLine = exp(-pow((en.y - topEdge) / 0.11, 2.0)) * horiz * smoothstep(0.06, 0.30, uBlink);
    lidColor = mix(lidColor, uBaseColor * 0.30, lashLine * 0.90);
    float wetSheen = exp(-pow((en.y - (topEdge + 0.24)) / 0.14, 2.0)) * horiz * smoothstep(0.3, 0.9, uBlink) * (0.5 + 0.5 * crease);
    lidColor += uLightColor * wetSheen * 0.14;
    return mix(baseCol, lidColor, lidMask);
  }

  void main() {
    float scale = uCameraScale * (1.0 + uBreath);
    vec2 baseUv = coverUv(vUv, scale);
    bool outsideImg = baseUv.x < 0.0 || baseUv.x > 1.0 || baseUv.y < 0.0 || baseUv.y > 1.0;

    // Multi-scale depth estimate (safe-box center + local relief edge gradient, clamped small so edges never tear!)
    vec2 safeBaseUv = clamp(baseUv, 0.002, 0.998);
    float lumaEst = lum(texture2D(uMap, safeBaseUv).rgb);
    float lumaR = lum(texture2D(uMap, clamp(safeBaseUv + vec2(0.008, 0.0), 0.002, 0.998)).rgb);
    float lumaU = lum(texture2D(uMap, clamp(safeBaseUv + vec2(0.0, 0.008), 0.002, 0.998)).rgb);
    float relief = clamp(abs(lumaR - lumaEst) + abs(lumaU - lumaEst), 0.0, 0.45);
    float centerBoost = 1.0 - smoothstep(0.22, 0.85, length((safeBaseUv - uFocus) * vec2(0.95, 1.15)));
    float depth = clamp(0.16 + centerBoost * 0.50 + lumaEst * 0.16 + relief * 0.24, 0.0, 1.0);

    vec2 uv = baseUv + uParallax * (depth - 0.34);

    // Subtle Blue-Gaze-style hair-strand wind sway (strictly masked away from eyes & nose bridge!)
    if (uHairSway > 0.5) {
      float hairTop = smoothstep(0.56, 0.94, uv.y);
      float hairSide = (smoothstep(0.28, 0.04, uv.x) + smoothstep(0.74, 0.96, uv.x)) * smoothstep(0.18, 0.68, uv.y);
      float swayMask = clamp(hairTop + hairSide * 0.55, 0.0, 1.0);
      if (uEye0.z > 0.001) {
        float safe0 = 1.0 - smoothstep(0.95, 1.65, length((uv - uEye0.xy) / max(uEye0.zw, vec2(0.01))));
        swayMask *= (1.0 - safe0);
      }
      if (uEye1.z > 0.001) {
        float safe1 = 1.0 - smoothstep(0.95, 1.65, length((uv - uEye1.xy) / max(uEye1.zw, vec2(0.01))));
        swayMask *= (1.0 - safe1);
      }
      float n = noiseArt(vec2(uv.x * 14.0, uv.y * 5.0 + uTime * 0.42));
      uv.x += sin(uTime * 1.1 + uv.x * 12.0 + n * 2.4) * 0.0028 * swayMask;
    }

    // Crisp click ripple ring (ultra-subtle lens nudge, zero smeared RGB blur!)
    float rippleRing = 0.0;
    if (uRippleProgress > 0.0 && uRippleProgress < 1.0) {
      vec2 aspectVec = vec2(uResolution.x / max(uResolution.y, 1.0), 1.0);
      vec2 diff = (vUv - uRipplePos) * aspectVec;
      float dist = length(diff);
      float radius = uRippleProgress * 0.44;
      float wave = exp(-pow((dist - radius) / 0.020, 2.0));
      float fade = 1.0 - uRippleProgress;
      uv += normalize(diff + vec2(0.0001)) * wave * fade * 0.0032;
      rippleRing = wave * fade * 0.42;
    }

    vec3 color = texture2D(uMap, clamp(uv, 0.001, 0.999)).rgb;

    // Real iris gaze tracking inside eye aperture (only when eye landmarks exist)
    float eyeOpenFactor = 1.0 - smoothstep(0.22, 0.72, uBlink);
    if (uIris0.x > 0.001 || uIris1.x > 0.001) {
      float m0 = mode3IrisMask(uv, uEye0, uIris0);
      float m1 = mode3IrisMask(uv, uEye1, uIris1);
      float trackMask = max(m0, m1) * eyeOpenFactor;
      if (trackMask > 0.01) {
        vec2 shiftedUv = clamp(uv - uIrisOffset, 0.001, 0.999);
        vec3 shiftedIris = texture2D(uMap, shiftedUv).rgb;
        color = mix(color, shiftedIris, trackMask * 0.78);
      }
      // Vivid luminous iris ignition + breathing glow + subtle light spill onto lashes/brow
      float pulseWave = 0.80 + 0.20 * sin(uTime * 1.9);
      float irisGlow = trackMask * (uFocusGlow * 0.48 * pulseWave + uFocusBoost * 0.52) * smoothstep(0.08, 0.72, lum(color) + 0.14);
      color += mix(uCoreColor, uLightColor, 0.70) * irisGlow;
      float spill0 = exp(-pow(length((uv - uEye0.xy) * vec2(uImgAspect * 0.85, 1.15)) / 0.14, 2.0));
      float spill1 = uEye1.z > 0.001 ? exp(-pow(length((uv - uEye1.xy) * vec2(uImgAspect * 0.85, 1.15)) / 0.14, 2.0)) : 0.0;
      color += uCoreColor * max(spill0, spill1) * uFocusGlow * eyeOpenFactor * (0.11 + 0.05 * uFocusBoost);
    }

    float luma = lum(color);

    // Section 10 exposure / shadow lift for very dark showpieces (W20, M20, W13)
    if (uIsLight < 0.5) {
      color = color * max(uExposure, 1.0);
      if (uShadowLift > 0.001) {
        color += mix(uDeepColor, uCoreColor, 0.42) * uShadowLift * (1.0 - smoothstep(0.0, 0.42, luma));
      }
      luma = lum(color);
    }

    // Polarity-aware subtle palette lock (preserves crisp studio contrast!)
    if (uIsLight > 0.5) {
      color = mix(color, color * 0.96 + uLightColor * 0.05, smoothstep(0.76, 1.0, luma));
    } else {
      color = mix(uBaseColor, color, smoothstep(0.0, 0.12, luma + 0.05 + uShadowLift * 0.8));
      color = mix(color, color * 0.96 + uLightColor * 0.07, smoothstep(0.72, 1.0, luma));
    }

    // Optional clean left negative-space veil (keeps glass panels clear)
    if (uLeftCleanMask > 0.01) {
      float leftFade = (1.0 - smoothstep(0.32, 0.50, vUv.x)) * smoothstep(0.38, 0.92, vUv.y);
      float midLeftFade = (1.0 - smoothstep(0.18, 0.44, vUv.x)) * smoothstep(0.32, 0.55, vUv.y);
      color = mix(color, uBaseColor, clamp(max(leftFade, midLeftFade) * uLeftCleanMask, 0.0, 0.98));
    }

    // Directional key light reveal (like Blue Gaze A03-A04)
    float keyGrad = smoothstep(0.10, 1.0, vUv.x * 0.55 + vUv.y * 0.55);
    if (uIsLight < 0.5) {
      color = mix(color * (0.72 + 0.28 * uKeyLight), color, keyGrad * 0.38 + 0.62 * uKeyLight);
    }

    // Vivid archetype-aware traveling studio/contour rim-light sweep (like Ember Coil B02-B03 & idle)
    if (uRimIntensity > 0.005 && uRimSweep > -0.34 && uRimSweep < 1.44) {
      vec2 eps = vec2(0.0022, 0.0022 * uImgAspect);
      float lx1 = lum(texture2D(uMap, clamp(uv + vec2(eps.x, 0.0), 0.001, 0.999)).rgb);
      float lx0 = lum(texture2D(uMap, clamp(uv - vec2(eps.x, 0.0), 0.001, 0.999)).rgb);
      float ly1 = lum(texture2D(uMap, clamp(uv + vec2(0.0, eps.y), 0.001, 0.999)).rgb);
      float ly0 = lum(texture2D(uMap, clamp(uv - vec2(0.0, eps.y), 0.001, 0.999)).rgb);
      float edge = smoothstep(0.030, 0.20, length(vec2(lx1 - lx0, ly1 - ly0)));

      float sweepCoord;
      float bandWidth;
      float edgeGain;
      if (uArchetype == 0) {
        sweepCoord = uv.x * 0.78 + (1.0 - uv.y) * 0.34;
        bandWidth = 0.105;
        edgeGain = 0.72;
      } else if (uArchetype == 1) {
        sweepCoord = uv.x * 0.90 + uv.y * 0.16;
        bandWidth = 0.12;
        edgeGain = 0.62;
      } else if (uArchetype == 2) {
        sweepCoord = uv.x * 0.72 + (1.0 - uv.y) * 0.36;
        bandWidth = 0.135;
        edgeGain = 0.68;
      } else {
        sweepCoord = uv.x * 0.85 + uv.y * 0.25;
        bandWidth = 0.22;
        edgeGain = 0.30;
      }

      float sweepBand = exp(-pow((sweepCoord - uRimSweep) / bandWidth, 2.0));
      float sheen = uArchetype == 3
        ? sweepBand * (0.18 + smoothstep(0.45, 0.92, luma) * 0.28)
        : sweepBand * (edge * edgeGain + smoothstep(0.50, 0.98, luma) * 0.30);
      float lightScale = uIsLight > 0.5 ? 0.58 : 1.0;
      color += mix(uCoreColor, uLightColor, 0.78) * sheen * uRimIntensity * lightScale * max(uRimBoost, 1.0) * uTierIntensity;
    }

    // Subtle persistent contour rim light for dark showpieces (W20, M20, W13)
    if (uRimBoost > 1.05 && uIsLight < 0.5) {
      vec2 re = vec2(0.0024, 0.0024 * uImgAspect);
      float rx = lum(texture2D(uMap, clamp(uv + vec2(re.x, 0.0), 0.001, 0.999)).rgb) - luma;
      float ry = lum(texture2D(uMap, clamp(uv + vec2(0.0, re.y), 0.001, 0.999)).rgb) - luma;
      float cEdge = smoothstep(0.025, 0.16, length(vec2(rx, ry)));
      color += mix(uCoreColor, uLightColor, 0.68) * cEdge * (uRimBoost - 1.0) * 0.55;
    }

    // Apply physical blinking eyelids / mechanical shutter on top of irises
    if (uBlink > 0.002 && (uEye0.z > 0.001 || uEye1.z > 0.001)) {
      color = applyMode3Blink(uv, uEye0, uIris0, color);
      color = applyMode3Blink(uv, uEye1, uIris1, color);
    }

    // Dual focal glint ignition & breathing pulse (locked to eyes/headlights/cockpit/bell)
    vec2 aspectImg = vec2(uImgAspect, 1.0);
    float glintRadius = uArchetype == 0 ? 0.048 : uArchetype == 1 ? 0.040 : uArchetype == 2 ? 0.058 : 0.095;
    float d0 = length((uv - uGlint0) * aspectImg);
    float d1 = uHasGlint2 > 0.5 ? length((uv - uGlint1) * aspectImg) : 9.0;
    float g0 = exp(-pow(d0 / glintRadius, 2.0));
    float g1 = uHasGlint2 > 0.5 ? exp(-pow(d1 / glintRadius, 2.0)) : 0.0;
    float breathPulse = 0.80 + 0.20 * sin(uTime * 1.9);
    float focalAmp = (uFocusGlow * 0.32 * breathPulse + uFocusBoost * 0.34) * (uIsLight > 0.5 ? 0.45 : 1.0) * (uEye0.z > 0.001 ? eyeOpenFactor : 1.0);
    vec2 ptrShift = (uPointer - vec2(0.5)) * 0.014;
    float coreDot0 = exp(-pow(length((uv - (uGlint0 + ptrShift)) * aspectImg) / (glintRadius * 0.32), 2.0));
    float coreDot1 = uHasGlint2 > 0.5 ? exp(-pow(length((uv - (uGlint1 + ptrShift)) * aspectImg) / (glintRadius * 0.32), 2.0)) : 0.0;
    float glintMask = (g0 + g1) * smoothstep(0.14, 0.90, luma + 0.20);
    color += mix(uCoreColor, uLightColor, 0.65) * glintMask * focalAmp;
    color += uLightColor * (coreDot0 + coreDot1) * (uFocusGlow * 0.30 * breathPulse + uFocusBoost * 0.42) * (uIsLight > 0.5 ? 0.35 : 1.0) * (uEye0.z > 0.001 ? eyeOpenFactor : 1.0);

    // Section 10 fix: Horizontal anamorphic lens flare ONLY as a moving pulse (completely hidden in still/reduced-motion state!)
    if (uAnamorphic > 0.5 && uReducedMotion < 0.5) {
      float movingPulse = pow(max(sin(uTime * 1.15 - 0.8), 0.0), 8.0);
      float flareVis = (uFocusGlow * movingPulse * 0.68 + uFocusBoost * 0.62) * (uEye0.z > 0.001 ? eyeOpenFactor : 1.0);
      if (flareVis > 0.01) {
        float sweepShift = sin(uTime * 1.15) * 0.04;
        vec2 df0 = uv - (uGlint0 + ptrShift * 0.5 + vec2(sweepShift, 0.0));
        float streak0 = exp(-pow(df0.x / 0.13, 2.0)) * exp(-pow(df0.y / 0.0085, 2.0));
        float streak1 = 0.0;
        if (uHasGlint2 > 0.5) {
          vec2 df1 = uv - (uGlint1 + ptrShift * 0.5 + vec2(sweepShift, 0.0));
          streak1 = exp(-pow(df1.x / 0.13, 2.0)) * exp(-pow(df1.y / 0.0085, 2.0));
        }
        color += mix(uCoreColor, uLightColor, 0.85) * (streak0 + streak1) * flareVis * (uArchetype == 0 ? 0.52 : 0.34);
      }
    }

    // Opening radial ignition pulse ring (like Blue Gaze A05)
    if (uFocusPulse > 0.002) {
      float ringRadius = (1.0 - uFocusPulse) * 0.36;
      float ringDist = min(d0, d1);
      float ring = exp(-pow((ringDist - ringRadius) / 0.055, 2.0));
      color += uLightColor * ring * uFocusPulse * (uIsLight > 0.5 ? 0.22 : 0.42);
    }

    // Underwater-only gentle upper sunbeam caustics (zero fog on subject!)
    if (uAquatic > 0.5) {
      float upperWater = smoothstep(0.36, 0.95, vUv.y);
      float rays = pow(sin(vUv.x * 16.0 - vUv.y * 5.0 + uTime * 0.52) * 0.5 + 0.5, 4.0);
      float rays2 = pow(sin(vUv.x * 9.5 + vUv.y * 3.0 - uTime * 0.34) * 0.5 + 0.5, 3.0);
      float beam = (rays * 0.6 + rays2 * 0.4) * upperWater * (1.0 - centerBoost * 0.55);
      color += mix(uCoreColor, uLightColor, 0.5) * beam * 0.15;
    }

    // Animated shimmering Aurora Borealis waves (restricted strictly to upper sky!)
    if (uAuroraWave > 0.5) {
      float skyMask = smoothstep(0.42, 0.88, vUv.y) * smoothstep(0.16, 0.68, vUv.x);
      float wave1 = sin(vUv.x * 7.5 + sin(vUv.y * 4.5 + uTime * 0.45) * 1.6 - uTime * 0.35);
      float curtain = pow(max(wave1 * 0.5 + 0.5, 0.0), 4.0);
      float shimmer = 0.65 + 0.35 * sin(uTime * 1.4 + vUv.x * 11.0);
      color += mix(uCoreColor, uLightColor, 0.65) * curtain * skyMask * shimmer * 0.24;
    }

    // Crisp horizontal moonlight reflection shimmer on lower water plane (zero hull warp!)
    if (uWaterShimmer > 0.5) {
      float waterBand = smoothstep(0.48, 0.24, vUv.y);
      float glints = pow(sin(vUv.y * 120.0 + uTime * 2.2 + sin(vUv.x * 28.0 - uTime * 0.9) * 1.8) * 0.5 + 0.5, 6.0);
      float reflMask = smoothstep(0.08, 0.55, lum(color) + 0.06);
      color += mix(uCoreColor, uLightColor, 0.82) * glints * waterBand * reflMask * 0.22;
    }

    // Dramatic periodic atmospheric storm lightning flash
    if (uLightning > 0.005) {
      float skyGlow = smoothstep(0.15, 0.95, vUv.y * 0.72 + (1.0 - abs(vUv.x - 0.5)) * 0.28);
      color += mix(uCoreColor, uLightColor, 0.75) * skyGlow * uLightning * 0.34;
    }

    // Cursor detail light that reveals local edge/surface texture under pointer (Section 6)
    vec2 aspectVec = vec2(uResolution.x / max(uResolution.y, 1.0), 1.0);
    float softbox = exp(-pow(length((vUv - uPointer) * aspectVec) / 0.36, 2.0));
    float softboxStrength = uIsLight > 0.5 ? 0.036 : 0.088;
    float localSpec = softbox * (0.6 + 0.8 * relief);
    color += mix(uCoreColor, uLightColor, 0.58) * localSpec * softboxStrength * uReveal * uTierIntensity;

    // Soft selective bloom strictly on bright eyes, lights, and embers (Section 6)
    float bloomMask = smoothstep(0.68, 0.98, lum(color));
    if (uIsLight < 0.5 && bloomMask > 0.01) {
      color += mix(uCoreColor, uLightColor, 0.72) * bloomMask * 0.11 * uTierIntensity;
    }

    // Extended, soft-blurred, palette-graded edge fill when scaled down to preserve safe box (Section 3.4)
    if (outsideImg) {
      vec3 ext = sampleBlurredEdge(baseUv);
      ext = mix(uBaseColor, ext * (uIsLight > 0.5 ? 0.92 : 0.58) + uDeepColor * 0.24, 0.62);
      float outDist = max(max(-baseUv.x, baseUv.x - 1.0), max(-baseUv.y, baseUv.y - 1.0));
      color = mix(ext, uBaseColor, smoothstep(0.0, 0.52, outDist));
    } else {
      float edgeFade = smoothstep(0.0, 0.042, baseUv.x) * smoothstep(1.0, 0.958, baseUv.x)
                     * smoothstep(0.0, 0.042, baseUv.y) * smoothstep(1.0, 0.958, baseUv.y);
      if (edgeFade < 0.999) {
        vec3 ext = sampleBlurredEdge(baseUv);
        ext = mix(uBaseColor, ext * (uIsLight > 0.5 ? 0.92 : 0.58) + uDeepColor * 0.24, 0.62);
        color = mix(ext, color, edgeFade);
      }
    }

    // Gentle edge vignette anchored to base color (subtle on light themes) + light film grain
    float grain = (h21Art(gl_FragCoord.xy + fract(uTime * 13.0) * 73.0) - 0.5) * (uReducedMotion > 0.5 ? 0.0 : 0.018);
    color += vec3(grain);
    float vig = 1.0 - smoothstep(0.50, 1.24, length((vUv - vec2(0.5)) * vec2(1.12, 1.02)));
    float vigFloor = uIsLight > 0.5 ? 0.93 : 0.78;
    color = mix(uBaseColor, color, vigFloor + (1.0 - vigFloor) * vig);

    // Light-sweep unveil reveal (F0 -> F3)
    float behindSweep = 1.0 - smoothstep(uSweepX - 0.03, uSweepX + 0.025, vUv.x);
    color = mix(uBaseColor, color, clamp(max(uReveal, behindSweep * 0.90), 0.0, 1.0));
    if (uSweepActive > 0.001) {
      float pxWidth = max(2.0 / max(uResolution.x, 1.0), 0.0019);
      float beam = exp(-pow((vUv.x - uSweepX) / pxWidth, 2.0));
      float trailDist = uSweepX - vUv.x;
      float trail = step(0.0, trailDist) * exp(-trailDist * 9.5);
      color += uLightColor * beam * uSweepActive * (uIsLight > 0.5 ? 0.65 : 0.95);
      color += uCoreColor * trail * uSweepActive * (uIsLight > 0.5 ? 0.16 : 0.28);
    }

    color += uLightColor * rippleRing;
    gl_FragColor = vec4(color, 1.0);
  }
`;

