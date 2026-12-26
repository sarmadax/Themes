/**
 * Universal 2.5D Procedural World Fragment Shader
 * Supports 12 bespoke art-directed motifs locked strictly to each theme's
 * 4-color palette (uBaseColor, uDeepColor, uCoreColor, uLightColor),
 * with full light/dark polarity support, depth parallax, directional rim light,
 * subtle breathing, intro light sweep reveal, and click shockwave ripple.
 */
export const proceduralWorldFragmentShader = /* glsl */ `
  precision highp float;

  varying vec2 vUv;

  uniform vec2 uResolution;
  uniform float uTime;
  uniform int uMotif;       // 0..11
  uniform float uSeed;
  uniform vec2 uFocal;      // 0..1 focal point
  uniform float uWaveSpeed;
  uniform float uRingCount;
  uniform float uIsLight;   // 1.0 = light/pastel palette, 0.0 = dark palette

  // Locked 4-hex palette
  uniform vec3 uBaseColor;
  uniform vec3 uDeepColor;
  uniform vec3 uCoreColor;
  uniform vec3 uLightColor;

  // Shared choreography & interaction uniforms
  uniform float uCameraScale;
  uniform vec2 uParallax;
  uniform vec2 uPointer;
  uniform float uReveal;
  uniform float uSweepX;
  uniform float uSweepActive;
  uniform float uBreath;
  uniform vec2 uRipplePos;
  uniform float uRippleProgress;

  float hash21(vec2 p) {
    p = fract(p * vec2(127.1, 311.7));
    p += dot(p, p + 34.23);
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

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p = rot * p * 2.02 + vec2(1.7, 9.2);
      a *= 0.5;
    }
    return v;
  }

  vec2 rot2(vec2 p, float a) {
    float c = cos(a);
    float s = sin(a);
    return vec2(c * p.x - s * p.y, s * p.x + c * p.y);
  }

  // Soft tone blend honoring light vs dark palette roles
  vec3 blendAccent(vec3 bg, vec3 col, float amount) {
    return mix(bg, col, clamp(amount, 0.0, 1.0));
  }

  vec3 addGlow(vec3 bg, vec3 col, float intensity) {
    if (uIsLight > 0.5) {
      // On light palettes, blend crisply toward core/light instead of washing out to pure white
      return mix(bg, col, clamp(intensity * 0.68, 0.0, 0.82));
    }
    return bg + col * intensity;
  }

  void main() {
    float aspect = uResolution.x / max(uResolution.y, 1.0);
    vec2 centered = (vUv - 0.5) / max(uCameraScale * (1.0 + uBreath), 0.35) + 0.5;
    vec2 uv = centered;
    vec2 p = (uv - uFocal) * vec2(aspect, 1.0);
    vec2 ptr = (uPointer - uFocal) * vec2(aspect, 1.0);
    vec2 par = uParallax * vec2(aspect, 1.0) * 1.4;
    float t = uTime * uWaveSpeed;

    // Click ripple wave offset
    float rippleGlow = 0.0;
    if (uRippleProgress > 0.0 && uRippleProgress < 1.0) {
      vec2 dVec = (vUv - uRipplePos) * vec2(aspect, 1.0);
      float d = length(dVec);
      float r = uRippleProgress * 0.65;
      float ring = exp(-pow((d - r) / 0.032, 2.0));
      float fade = 1.0 - uRippleProgress;
      uv += normalize(dVec + vec2(0.0001)) * ring * fade * 0.012;
      p += normalize(dVec + vec2(0.0001)) * ring * fade * 0.015;
      rippleGlow = ring * fade * 0.52;
    }

    // Subtle atmospheric backdrop gradient from base -> deep
    float backGrad = smoothstep(0.0, 1.0, uv.y * 0.65 + (1.0 - uv.x) * 0.35);
    vec3 col = mix(uBaseColor, uDeepColor, 0.25 + 0.45 * backGrad);

    // Subtle ambient focal aura following pointer lightly
    float focalGlow = exp(-pow(length(p - ptr * 0.14) / 0.85, 2.0));
    col = addGlow(col, uCoreColor, focalGlow * (uIsLight > 0.5 ? 0.20 : 0.22));

    // ---- 0: MONOLITH (Architectural beveled glass/stone slabs) ----
    if (uMotif == 0) {
      float slabs = 0.0;
      float edgeGlow = 0.0;
      for (int i = 0; i < 4; i++) {
        float fi = float(i);
        float depth = 0.4 + fi * 0.35;
        vec2 sp = p + par * depth * 0.8;
        float offsetX = (fi - 1.4) * 0.26 + sin(uSeed + fi * 2.1) * 0.08;
        float tilt = 0.08 + sin(uSeed * 0.7 + fi) * 0.05;
        vec2 rp = rot2(sp - vec2(offsetX, -0.05 + fi * 0.04), tilt);
        float w = 0.11 + mod(fi, 2.0) * 0.045;
        float h = 0.68 + sin(uSeed + fi * 1.3) * 0.16;
        vec2 d = abs(rp) - vec2(w, h);
        float sdf = length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
        float body = 1.0 - smoothstep(-0.005, 0.008, sdf);
        float shade = smoothstep(-w, w, rp.x) * 0.55 + smoothstep(-h, h, rp.y) * 0.45;
        vec3 slabCol = mix(uBaseColor, uDeepColor, 0.35 + shade * 0.45);
        slabCol = blendAccent(slabCol, uCoreColor, shade * (uIsLight > 0.5 ? 0.24 : 0.28));
        col = mix(col, slabCol, body * (0.72 + fi * 0.06));
        float rim = exp(-abs(sdf) / 0.012) * smoothstep(-0.4, 0.6, rp.y + rp.x * 0.6);
        float sheenSweep = exp(-pow((rp.y - sin(t * 0.65 + fi * 1.4) * 0.6) / 0.18, 2.0));
        edgeGlow += rim * (0.45 + 0.55 * sheenSweep);
        slabs += body;
      }
      col = addGlow(col, uLightColor, clamp(edgeGlow * 0.55, 0.0, 0.9));
      float mist = fbm(uv * vec2(3.0, 2.0) + vec2(t * 0.08, -t * 0.03));
      col = blendAccent(col, uDeepColor, mist * (1.0 - smoothstep(0.0, 0.65, uv.y)) * 0.35);
    }

    // ---- 1: HORIZON (Minimalist layered misty ridges & sky glow) ----
    else if (uMotif == 1) {
      float sunDist = length(p - vec2(0.05, 0.12) + par * 0.3);
      float sun = exp(-pow(sunDist / 0.38, 2.0));
      float sunCore = 1.0 - smoothstep(0.11, 0.125, sunDist);
      col = addGlow(col, uLightColor, sun * 0.55);
      col = blendAccent(col, uLightColor, sunCore * (uIsLight > 0.5 ? 0.42 : 0.65));

      for (int i = 0; i < 4; i++) {
        float fi = float(i);
        float depth = 0.25 + fi * 0.38;
        float x = (uv.x + par.x * depth * 0.5) * (2.4 + fi * 0.8) + uSeed + fi * 3.1;
        float ridgeY = 0.46 - fi * 0.10 + (fbm(vec2(x * 0.45, fi * 2.2)) - 0.5) * 0.18 + sin(x * 0.6 + t * 0.22) * 0.018;
        float mask = smoothstep(ridgeY + 0.008, ridgeY - 0.008, uv.y);
        float crestRim = exp(-pow((uv.y - ridgeY) / 0.018, 2.0));
        vec3 ridgeCol = mix(uDeepColor, uBaseColor, fi * 0.22);
        if (uIsLight > 0.5) {
          ridgeCol = mix(uDeepColor, uCoreColor, 0.16 + fi * 0.14);
        }
        col = mix(col, ridgeCol, mask * (0.76 + fi * 0.05));
        col = addGlow(col, uLightColor, crestRim * (0.35 + 0.12 * (3.0 - fi)));
      }
    }

    // ---- 2: DUNES (Sculptural flowing sand & champagne contours) ----
    else if (uMotif == 2) {
      for (int i = 0; i < 5; i++) {
        float fi = float(i);
        float depth = 0.2 + fi * 0.32;
        float ux = uv.x + par.x * depth * 0.55;
        float curve = 0.72 - fi * 0.135 + sin(ux * (2.8 + fi * 0.35) + uSeed + fi * 1.6 + t * 0.14) * 0.095
                    + cos(ux * 1.6 - fi * 0.9) * 0.04;
        float mask = smoothstep(curve + 0.006, curve - 0.006, uv.y);
        float slope = smoothstep(curve - 0.16, curve, uv.y);
        vec3 duneCol = mix(uBaseColor, uDeepColor, 0.35 + 0.55 * slope);
        duneCol = mix(duneCol, uCoreColor, (uIsLight > 0.5 ? 0.22 : 0.26) * slope * (0.4 + 0.15 * fi));
        col = mix(col, duneCol, mask);
        float rim = exp(-pow((uv.y - curve) / 0.012, 2.0));
        float litSide = smoothstep(0.15, 0.9, ux + sin(uSeed) * 0.2);
        col = addGlow(col, uLightColor, rim * (0.28 + 0.55 * litSide));
      }
      // Subtle angled sun shafts
      float beam = pow(max(0.0, sin((uv.x * 3.0 + uv.y * 1.4) + uSeed + t * 0.18)), 8.0);
      col = addGlow(col, uLightColor, beam * 0.09 * smoothstep(0.2, 1.0, uv.y));
    }

    // ---- 3: BOTANICAL (Soft curved overlapping leaf silhouettes & sunlit spores) ----
    else if (uMotif == 3) {
      float canopyLight = fbm(uv * 3.2 + vec2(t * 0.12, -t * 0.06) + uSeed);
      col = addGlow(col, uLightColor, canopyLight * (uIsLight > 0.5 ? 0.28 : 0.22));
      for (int i = 0; i < 6; i++) {
        float fi = float(i);
        float depth = 0.25 + fi * 0.28;
        vec2 origin = vec2(cos(fi * 1.45 + uSeed) * 0.48 + 0.18, -0.35 + mod(fi, 3.0) * 0.34);
        vec2 lp = rot2(p - origin + par * depth * 0.75, sin(t * 0.55 + fi * 1.2) * 0.06 + fi * 0.52);
        float leafLen = 0.42 + mod(fi, 2.0) * 0.14;
        float leafWid = 0.15 + sin(fi * 2.1) * 0.04;
        float q = lp.x / leafLen;
        float body = 1.0 - smoothstep(0.95, 1.06, length(vec2(q, lp.y / (leafWid * max(0.2, 1.0 - q * q * 0.65)))));
        float vein = exp(-abs(lp.y) / 0.0045) * body;
        vec3 leafCol = mix(uDeepColor, uCoreColor, 0.22 + (fi / 6.0) * 0.35);
        col = mix(col, leafCol, body * (uIsLight > 0.5 ? 0.42 : 0.52));
        col = addGlow(col, uLightColor, vein * 0.45);
      }
    }

    // ---- 4: SILK (Flowing multi-layer satin / velvet ribbons) ----
    else if (uMotif == 4) {
      for (int i = 0; i < 5; i++) {
        float fi = float(i);
        float depth = 0.25 + fi * 0.26;
        vec2 sp = uv + par * depth * 0.35;
        float wave = 0.5 + (fi - 2.0) * 0.12
                   + sin(sp.x * (2.6 + fi * 0.4) + t * (0.45 + fi * 0.06) + uSeed + fi * 1.4) * 0.13
                   + cos(sp.x * 1.4 - sp.y * 2.2 + t * 0.28 + fi) * 0.05;
        float band = exp(-pow((sp.y - wave) / (0.085 + 0.02 * sin(sp.x * 3.0 + fi)), 2.0));
        float sheen = exp(-pow((sp.y - (wave + 0.022)) / 0.014, 2.0));
        vec3 silkCol = mix(uDeepColor, uCoreColor, 0.42 + 0.35 * sin(sp.x * 2.2 + fi));
        col = mix(col, silkCol, band * (uIsLight > 0.5 ? 0.48 : 0.58));
        col = addGlow(col, uLightColor, sheen * (0.38 + 0.24 * sin(t * 0.7 + sp.x * 3.0)));
      }
    }

    // ---- 5: CAUSTICS (Deep underwater volumetric light shafts & refraction ripples) ----
    else if (uMotif == 5) {
      vec2 cp = p * 2.8 + par * 1.2;
      float n1 = fbm(cp + vec2(t * 0.18, -t * 0.22) + uSeed);
      float n2 = fbm(cp * 1.35 - vec2(t * 0.14, t * 0.16) + n1 * 1.6);
      float caustic = pow(max(0.0, 1.0 - abs(n1 - n2) * 3.2), 3.0);
      float shafts = pow(max(0.0, sin((uv.x + (1.0 - uv.y) * 0.38) * 14.0 + n1 * 2.0 + t * 0.3)), 4.0)
                   * smoothstep(0.0, 0.95, uv.y);
      col = addGlow(col, uCoreColor, caustic * 0.48 + shafts * 0.18);
      col = addGlow(col, uLightColor, pow(caustic, 2.0) * 0.55 + shafts * 0.14);
      // Soft undulating surface layer at bottom
      float floorWave = 0.24 + sin(uv.x * 4.2 + t * 0.5 + uSeed) * 0.04;
      col = mix(col, uBaseColor, smoothstep(floorWave + 0.08, 0.0, uv.y) * 0.65);
    }

    // ---- 6: ECLIPSE (Massive coronal sphere & orbiting gravitational rings) ----
    else if (uMotif == 6) {
      vec2 ep = p + par * 0.65;
      float r = length(ep);
      float coreR = 0.28;
      // Outer volumetric corona rays
      float ang = atan(ep.y, ep.x);
      float rays = 0.5 + 0.5 * sin(ang * uRingCount + t * 0.35 + fbm(vec2(ang * 2.0, t * 0.2)) * 3.0);
      float corona = exp(-max(0.0, r - coreR) / 0.26) * (0.65 + 0.35 * rays);
      col = addGlow(col, uCoreColor, corona * 0.65);
      col = addGlow(col, uLightColor, exp(-pow((r - coreR) / 0.025, 2.0)) * 0.95);
      // Tilted luminous rings
      for (int i = 0; i < 3; i++) {
        float fi = float(i);
        vec2 rp = rot2(ep, -0.35 + fi * 0.24 + sin(t * 0.22 + fi) * 0.03);
        rp.y *= 3.4 - fi * 0.55;
        float ringR = 0.42 + fi * 0.11;
        float ring = exp(-pow((length(rp) - ringR) / 0.0085, 2.0));
        col = addGlow(col, mix(uCoreColor, uLightColor, fi * 0.4), ring * 0.55);
      }
      // Crisp dark eclipse disk foreground
      float disk = 1.0 - smoothstep(coreR - 0.006, coreR + 0.006, r);
      vec3 diskCol = mix(uBaseColor, uDeepColor, smoothstep(-coreR, coreR, ep.x * 0.6 + ep.y * 0.6) * 0.32);
      col = mix(col, diskCol, disk);
    }

    // ---- 7: AURORA (Sweeping volumetric northern light curtains) ----
    else if (uMotif == 7) {
      float curtainTotal = 0.0;
      float lightTip = 0.0;
      for (int i = 0; i < 4; i++) {
        float fi = float(i);
        vec2 ap = uv + par * (0.25 + fi * 0.25) * 0.3;
        float wave = 0.52 + (fi - 1.5) * 0.08 + sin(ap.x * (3.2 + fi * 0.7) + t * 0.38 + uSeed + fi) * 0.11;
        float fold = fbm(vec2(ap.x * 4.5 + fi * 2.1, t * 0.16 + fi));
        float dist = ap.y - (wave + (fold - 0.5) * 0.14);
        float ribbon = smoothstep(-0.04, 0.02, dist) * exp(-max(0.0, dist) / 0.24);
        float verticalStreaks = 0.55 + 0.45 * sin(ap.x * 28.0 + fold * 6.0 + t * 0.5);
        curtainTotal += ribbon * verticalStreaks * 0.42;
        lightTip += exp(-pow(dist / 0.026, 2.0)) * verticalStreaks * 0.38;
      }
      col = addGlow(col, uCoreColor, curtainTotal);
      col = addGlow(col, uLightColor, lightTip * 0.85);
      // Dark silhouette horizon anchor
      float hill = 0.16 + fbm(vec2(uv.x * 3.8 + uSeed, 1.0)) * 0.08;
      col = mix(col, uBaseColor, smoothstep(hill + 0.02, hill - 0.01, uv.y) * 0.9);
    }

    // ---- 8: CYBER (Perspective neon horizon grid & luminous energy arcs) ----
    else if (uMotif == 8) {
      float horizon = 0.44 + par.y * 0.05;
      float horizonGlow = exp(-pow((uv.y - horizon) / 0.08, 2.0));
      col = addGlow(col, uCoreColor, horizonGlow * 0.45);
      col = addGlow(col, uLightColor, exp(-pow((uv.y - horizon) / 0.012, 2.0)) * 0.8);

      // Perspective floor grid
      if (uv.y < horizon) {
        float depth = 1.0 / max(horizon - uv.y, 0.015);
        vec2 gridUv = vec2((uv.x - 0.5 + par.x * 0.12) * depth * 1.4, depth * 0.6 + t * 0.85);
        vec2 g = abs(fract(gridUv - 0.5) - 0.5);
        float thickness = clamp(0.025 + depth * 0.006, 0.022, 0.085);
        float line = max(1.0 - smoothstep(0.0, thickness, g.x), 1.0 - smoothstep(0.0, thickness, g.y));
        float fade = smoothstep(0.0, 0.25, horizon - uv.y) * smoothstep(0.0, 0.6, uv.y);
        col = addGlow(col, mix(uCoreColor, uLightColor, 0.45), line * fade * 0.55);
      }

      // Sweeping holographic arcs above horizon
      vec2 hp = p + par * 0.6;
      for (int i = 0; i < 2; i++) {
        float fi = float(i);
        float rr = length(hp - vec2(0.0, -0.06));
        float arc = exp(-pow((rr - (0.30 + fi * 0.14)) / 0.008, 2.0)) * smoothstep(-0.08, 0.08, hp.y);
        col = addGlow(col, uLightColor, arc * (0.75 - fi * 0.25));
      }
    }

    // ---- 9: PRISM (Floating crystalline beveled glass facets) ----
    else if (uMotif == 9) {
      for (int i = 0; i < 5; i++) {
        float fi = float(i);
        float depth = 0.28 + fi * 0.30;
        vec2 offset = vec2(sin(uSeed + fi * 2.4) * 0.36, cos(uSeed + fi * 1.9) * 0.20);
        vec2 qp = rot2(p - offset + par * depth * 0.72, uSeed + fi * 0.75 + t * 0.12 * (mod(fi, 2.0) > 0.5 ? 1.0 : -1.0));
        // Rotated diamond / crystal polygon SDF
        vec2 d = abs(qp);
        float s = 0.14 + mod(fi, 3.0) * 0.045;
        float diamond = (d.x + d.y * 0.78) - s;
        float body = 1.0 - smoothstep(-0.005, 0.008, diamond);
        float bevel = exp(-abs(diamond) / 0.011);
        float facetSplit = smoothstep(-0.01, 0.01, qp.x * 0.8 + qp.y * 0.4);
        vec3 gemCol = mix(uDeepColor, uCoreColor, 0.25 + facetSplit * 0.42);
        col = mix(col, gemCol, body * (uIsLight > 0.5 ? 0.38 : 0.54));
        col = addGlow(col, uLightColor, bevel * 0.72);
      }
    }

    // ---- 10: ROSE (Layered sculptural velvet petals — Royal Black Rose MAX POWER & Rose Minimal) ----
    else if (uMotif == 10) {
      vec2 rp = p + par * 0.78;
      float r = length(rp);
      float ang = atan(rp.y, rp.x);
      float glow = 0.0;
      for (int i = 0; i < 6; i++) {
        float fi = float(i);
        float layerR = 0.08 + fi * 0.092;
        float petals = 4.0 + mod(fi, 3.0);
        float twist = uSeed + fi * 0.88 + sin(t * 0.28 + fi) * 0.08;
        float wave = sin(ang * petals + twist) * (0.022 + fi * 0.012);
        float shape = r - (layerR + wave);
        float body = 1.0 - smoothstep(-0.006, 0.012, shape);
        float rim = exp(-abs(shape) / 0.013) * smoothstep(-0.15, 0.85, cos(ang - 0.8 + fi * 0.25));
        float foldShade = 0.35 + 0.65 * smoothstep(-0.08, 0.08, shape);
        vec3 petalCol = mix(uBaseColor, uDeepColor, 0.45 + foldShade * 0.45);
        petalCol = mix(petalCol, uCoreColor, (1.0 - fi / 6.5) * (uIsLight > 0.5 ? 0.34 : 0.46));
        col = mix(col, petalCol, body * (0.85 - fi * 0.07));
        glow += rim * (0.55 + (1.0 - fi / 6.5) * 0.45);
      }
      col = addGlow(col, uLightColor, clamp(glow * 0.72, 0.0, 1.1));
    }

    // ---- 11: BLOOD (Volcanic obsidian fissure & pulsing crimson magma — Blood Obsidian MAX POWER) ----
    else {
      vec2 bp = p + par * 0.7;
      float warp = fbm(bp * 2.8 + uSeed + vec2(0.0, -t * 0.14));
      float cracks1 = abs(fbm(bp * 4.2 + warp * 1.4 + uSeed) - 0.5);
      float cracks2 = abs(fbm(bp * 7.6 - warp * 1.1 - t * 0.08) - 0.5);
      float vein = exp(-cracks1 / 0.036) * 0.85 + exp(-cracks2 / 0.022) * 0.55;
      float pulse = 0.78 + 0.22 * sin(t * 1.2 + length(bp) * 2.5);
      float focusMask = 1.0 - smoothstep(0.18, 0.92, length(bp));
      // Obsidian carved plate contrast
      float plates = smoothstep(0.15, 0.85, warp);
      col = mix(uBaseColor, uDeepColor, plates * 0.82);
      col = addGlow(col, uCoreColor, vein * focusMask * pulse * 0.95);
      col = addGlow(col, uLightColor, pow(vein * focusMask, 1.6) * pulse * 1.35);
      // Heavy drifting smoke veil over edges
      float smoke = fbm(uv * vec2(2.8, 2.2) + vec2(t * 0.05, -t * 0.09));
      col = mix(col, uBaseColor, smoke * (0.55 - focusMask * 0.35));
    }

    // Click ripple illumination highlight
    col = addGlow(col, uLightColor, rippleGlow);

    // Subtle film grain (anti-banding)
    float grain = (hash21(vUv * uResolution + fract(uTime) * 10.0) - 0.5) * 0.018;
    col += grain;

    // Gentle vignette locked strictly to base / deep
    float vig = 1.0 - smoothstep(0.45, 1.22, length((vUv - 0.5) * vec2(1.12, 1.02)));
    col = mix(uIsLight > 0.5 ? uDeepColor : uBaseColor, col, (uIsLight > 0.5 ? 0.88 : 0.70) + (uIsLight > 0.5 ? 0.12 : 0.30) * vig);

    // Intro sweep unveil (F0 -> F3)
    float behindSweep = 1.0 - smoothstep(uSweepX - 0.04, uSweepX + 0.03, vUv.x);
    col = mix(uBaseColor, col, clamp(max(uReveal, behindSweep * 0.9), 0.0, 1.0));
    if (uSweepActive > 0.001) {
      float pxWidth = max(2.0 / max(uResolution.x, 1.0), 0.0022);
      float beam = exp(-pow((vUv.x - uSweepX) / pxWidth, 2.0));
      float trailDist = uSweepX - vUv.x;
      float trail = step(0.0, trailDist) * exp(-trailDist * 8.5);
      col = addGlow(col, uLightColor, beam * uSweepActive * 0.95);
      col = addGlow(col, uCoreColor, trail * uSweepActive * 0.32);
    }

    gl_FragColor = vec4(col, 1.0);
  }
`;
