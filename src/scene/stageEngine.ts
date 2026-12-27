import * as THREE from 'three';
import gsap from 'gsap';
import { getThemeConfig } from '../themes/registry';
import type { ParticleStyle, ProceduralMotif, ThemeConfig, ThemeId, ThemeLandmarks } from '../themes/types';
import {
  emberFragmentShader,
  fullscreenVertexShader,
  heroArtFragmentShader,
  heroFragmentShader,
  particleVertexShader,
  smokeFragmentShader,
} from './shaders';
import { proceduralWorldFragmentShader } from './proceduralShader';
import {
  computeImagePlacement,
  getBestImageFormat,
  getThemeIntensityTier,
  imageUvToScreenPx,
  resolveAssetUrlForFormat,
} from './imagePlacement';

export interface StageEngineCallbacks {
  onPhaseChange?: (phase: 'intro' | 'idle') => void;
  onTongueUpdate?: (state: {
    visible: boolean;
    progress: number;
    x: number;
    y: number;
    angleRad: number;
    lengthPx: number;
  }) => void;
  onIntroTimelineStart?: (themeId: ThemeId, skipToB02OrA02: boolean) => void;
  onUiReveal?: (payload: {
    sidebar?: boolean;
    topBar?: boolean;
    panelLeft?: boolean;
    panelRight?: boolean;
    bottomStrip?: boolean;
    tallPanel?: boolean;
    stackPanels?: boolean;
    roundPanel?: boolean;
    dock?: boolean;
    foregroundCoil?: boolean;
    icons?: boolean;
    glassSweep?: boolean;
  }) => void;
  onWebGLUnavailable?: () => void;
}

interface RainDrop {
  x: number;
  y: number;
  speed: number;
  len: number;
  layer: number;
  alpha: number;
}

interface SoftParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  life: number;
  maxLife: number;
  depthLayer: 0 | 1 | 2;
  isBurst: boolean;
}

const MOTIF_INDEX: Record<ProceduralMotif, number> = {
  monolith: 0,
  horizon: 1,
  dunes: 2,
  botanical: 3,
  silk: 4,
  caustics: 5,
  eclipse: 6,
  aurora: 7,
  cyber: 8,
  prism: 9,
  rose: 10,
  blood: 11,
};

function detectSoftwareWebGL(): boolean {
  try {
    const testCanvas = document.createElement('canvas');
    const gl = testCanvas.getContext('webgl2') || testCanvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class StageEngine {
  private container: HTMLElement;
  private callbacks: StageEngineCallbacks;
  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene;
  private camera: THREE.OrthographicCamera;
  private isSoftwareGl = false;
  private disposed = false;

  // Meshes & materials
  private heroMesh: THREE.Mesh;
  private heroMaterial: THREE.ShaderMaterial;
  private heroArtMaterial: THREE.ShaderMaterial;
  private proceduralMaterial: THREE.ShaderMaterial;
  private smokeMesh: THREE.Mesh;
  private smokeMaterial: THREE.ShaderMaterial;
  private rainLines: THREE.LineSegments;
  private rainMaterial: THREE.LineBasicMaterial;
  private rainPositions: Float32Array;
  private rainDrops: RainDrop[] = [];
  private particlePoints: THREE.Points;
  private particleMaterial: THREE.ShaderMaterial;
  private particlePositions: Float32Array;
  private particleSizes: Float32Array;
  private particleAlphas: Float32Array;
  private particles: SoftParticle[] = [];

  // Texture management
  private activeTexture: THREE.Texture | null = null;
  private activeAssetUrl = '';
  private loader = new THREE.TextureLoader();

  // State
  private currentTheme: ThemeConfig;
  private isMobileLayout = false;
  private reducedMotion = false;
  private paused = false;
  private phase: 'intro' | 'idle' = 'intro';
  private width = 1;
  private height = 1;
  private pixelRatio = 1;

  // Loop
  private rafId = 0;
  private timeoutId = 0;
  private lastTime = 0;
  private elapsedTime = 0;
  private introTl: gsap.core.Timeline | null = null;

  // Pointer & keyboard pan state
  private targetPointer = { x: 0.5, y: 0.5 };
  private smoothPointer = { x: 0.5, y: 0.5 };
  private arrowPan = { x: 0, y: 0 };
  private smoothArrowPan = { x: 0, y: 0 };
  private panelAttract: { x: number; y: number } | null = null;

  // Idle timers
  private nextBlinkAt = 7.0;
  private blinkActive = false;
  private blinkElapsed = 0;
  private blinkDuration = 0.16;

  private nextTongueAt = 8.0;
  private tongueActive = false;
  private tongueElapsed = 0;
  private tongueDuration = 0.34;
  private tongueCooldownUntil = 0;

  private nextScaleSweepAt = 12.0;
  private scaleSweepProgress = -0.35;
  private scaleSweepActive = false;

  // Ripple
  private rippleActive = false;
  private rippleElapsed = 0;

  // Particle densities controlled by timeline
  private rainDensity = 0.2;
  private particleDensity = 0.0;

  // Animated scalar proxy for GSAP
  private anim = {
    cameraScale: 1.1,
    reveal: 0,
    sweepX: -0.2,
    sweepActive: 0,
    keyLight: 0,
    rimLight: 0,
    blink: 1,
    irisGlow: 0,
    irisPulse: 0,
    dropletSharp: 0,
    emberSeedGlow: 0,
    rimSweep: -0.35,
    rimIntensity: 0,
    focusGlow: 0,
    focusPulse: 0,
    focusBlur: 1,
    headScale: 0.92,
    eyeGlint: 0,
    smokeOpacity: 0,
    smokePart: 0,
    rainDensity: 0.2,
    particleDensity: 0,
  };

  private nextHeroSweepAt = 8.5;
  private heroSweepActive = false;
  private heroSweepProgress = -0.36;
  private smoothFocusBoost = 0;
  private smoothCameraTilt = 0;
  private nextMode3BlinkAt = 5.5;
  private mode3BlinkActive = false;
  private mode3BlinkElapsed = 0;
  private mode3BlinkDuration = 0.17;
  private nextLightningAt = 6.5;
  private lightningActive = false;
  private lightningElapsed = 0;
  private lightningDuration = 0.42;

  // Section 6 & 8: Idle drift + adaptive FPS governor + preferred image format
  private idleActive = false;
  private smoothIdleDrift = 0;
  private fpsWindowMs = 0;
  private fpsFrames = 0;
  private perfScale = 1.0;
  private preferredFormat: 'avif' | 'webp' | 'jpg' = 'webp';

  constructor(
    container: HTMLElement,
    initialThemeId: ThemeId,
    reducedMotion: boolean,
    callbacks: StageEngineCallbacks
  ) {
    this.container = container;
    this.currentTheme = getThemeConfig(initialThemeId);
    this.reducedMotion = reducedMotion;
    this.callbacks = callbacks;

    this.width = Math.max(container.clientWidth, 1);
    this.height = Math.max(container.clientHeight, 1);
    this.isMobileLayout = this.width < 768;

    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 10);
    this.camera.position.z = 1;

    this.isSoftwareGl = detectSoftwareWebGL();
    try {
      this.renderer = new THREE.WebGLRenderer({
        antialias: !this.isSoftwareGl,
        alpha: false,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: false,
      });
    } catch {
      this.renderer = null;
      this.callbacks.onWebGLUnavailable?.();
    }

    const planeGeo = new THREE.PlaneGeometry(2, 2);

    // 1. Bespoke Hero Artwork Shader (Themes A & B image masters)
    this.heroMaterial = new THREE.ShaderMaterial({
      vertexShader: fullscreenVertexShader,
      fragmentShader: heroFragmentShader,
      uniforms: {
        uMap: { value: this.createPlaceholderTexture(this.currentTheme.palette.base) },
        uResolution: { value: new THREE.Vector2(this.width, this.height) },
        uImgAspect: { value: 16 / 9 },
        uFocus: { value: new THREE.Vector2(0.5, 0.5) },
        uTime: { value: 0 },
        uMode: { value: this.currentTheme.shaderMode === 1 ? 1 : 0 },
        uBaseColor: { value: new THREE.Color(this.currentTheme.palette.base) },
        uDeepColor: { value: new THREE.Color(this.currentTheme.palette.deep) },
        uCoreColor: { value: new THREE.Color(this.currentTheme.palette.core) },
        uLightColor: { value: new THREE.Color(this.currentTheme.palette.light) },
        uCameraScale: { value: 1.0 },
        uParallax: { value: new THREE.Vector2(0, 0) },
        uPointer: { value: new THREE.Vector2(0.5, 0.5) },
        uReveal: { value: 0 },
        uSweepX: { value: -0.2 },
        uSweepActive: { value: 0 },
        uKeyLight: { value: 0 },
        uRimLight: { value: 0 },
        uBlink: { value: 1 },
        uIrisGlow: { value: 0 },
        uIrisPulse: { value: 0 },
        uIrisOffset: { value: new THREE.Vector2(0, 0) },
        uDropletSharp: { value: 0 },
        uBreath: { value: 0 },
        uEmberSeedGlow: { value: 0 },
        uRimSweep: { value: -0.35 },
        uFocusBlur: { value: 1 },
        uHeadScale: { value: 0.92 },
        uHeadLean: { value: 0 },
        uEyeGlint: { value: 0 },
        uEyeRecoil: { value: 0 },
        uHeadBounds: { value: new THREE.Vector4(0.65, 0.6, 0.2, 0.26) },
        uEye0: { value: new THREE.Vector4(0.3, 0.52, 0.088, 0.056) },
        uEye1: { value: new THREE.Vector4(0.7, 0.52, 0.088, 0.056) },
        uIris0: { value: new THREE.Vector4(0.044, 0.068, 0, 0) },
        uIris1: { value: new THREE.Vector4(0.044, 0.068, 0, 0) },
        uRipplePos: { value: new THREE.Vector2(0.5, 0.5) },
        uRippleProgress: { value: 0 },
        uPlacementScale: { value: new THREE.Vector2(1, 1) },
        uPlacementCenter: { value: new THREE.Vector2(0.5, 0.5) },
        uReducedMotion: { value: this.reducedMotion ? 1.0 : 0.0 },
        uIdleDrift: { value: 0.0 },
      },
      depthTest: false,
      depthWrite: false,
    });

    // 2. Universal 2.5D Procedural World Shader (All 38 additional palettes)
    this.proceduralMaterial = new THREE.ShaderMaterial({
      vertexShader: fullscreenVertexShader,
      fragmentShader: proceduralWorldFragmentShader,
      uniforms: {
        uResolution: { value: new THREE.Vector2(this.width, this.height) },
        uTime: { value: 0 },
        uMotif: { value: 0 },
        uSeed: { value: 1.0 },
        uFocal: { value: new THREE.Vector2(0.56, 0.58) },
        uWaveSpeed: { value: 0.3 },
        uRingCount: { value: 5.0 },
        uIsLight: { value: 0.0 },
        uBaseColor: { value: new THREE.Color(this.currentTheme.palette.base) },
        uDeepColor: { value: new THREE.Color(this.currentTheme.palette.deep) },
        uCoreColor: { value: new THREE.Color(this.currentTheme.palette.core) },
        uLightColor: { value: new THREE.Color(this.currentTheme.palette.light) },
        uCameraScale: { value: 1.0 },
        uParallax: { value: new THREE.Vector2(0, 0) },
        uPointer: { value: new THREE.Vector2(0.5, 0.5) },
        uReveal: { value: 0 },
        uSweepX: { value: -0.2 },
        uSweepActive: { value: 0 },
        uBreath: { value: 0 },
        uRipplePos: { value: new THREE.Vector2(0.5, 0.5) },
        uRippleProgress: { value: 0 },
      },
      depthTest: false,
      depthWrite: false,
    });

    // 2.5 Universal 2.5D Hero Artwork Shader (shaderMode === 3)
    this.heroArtMaterial = new THREE.ShaderMaterial({
      vertexShader: fullscreenVertexShader,
      fragmentShader: heroArtFragmentShader,
      uniforms: {
        uMap: { value: this.createPlaceholderTexture(this.currentTheme.palette.base) },
        uResolution: { value: new THREE.Vector2(this.width, this.height) },
        uImgAspect: { value: 16 / 9 },
        uFocus: { value: new THREE.Vector2(0.5, 0.5) },
        uTime: { value: 0 },
        uBaseColor: { value: new THREE.Color(this.currentTheme.palette.base) },
        uDeepColor: { value: new THREE.Color(this.currentTheme.palette.deep) },
        uCoreColor: { value: new THREE.Color(this.currentTheme.palette.core) },
        uLightColor: { value: new THREE.Color(this.currentTheme.palette.light) },
        uIsLight: { value: 0.0 },
        uArchetype: { value: 0 },
        uAquatic: { value: 0.0 },
        uCameraScale: { value: 1.0 },
        uCameraTilt: { value: 0.0 },
        uParallax: { value: new THREE.Vector2(0, 0) },
        uPointer: { value: new THREE.Vector2(0.5, 0.5) },
        uReveal: { value: 0 },
        uSweepX: { value: -0.2 },
        uSweepActive: { value: 0 },
        uRimSweep: { value: -0.4 },
        uRimIntensity: { value: 0.0 },
        uKeyLight: { value: 1.0 },
        uGlint0: { value: new THREE.Vector2(0.5, 0.5) },
        uGlint1: { value: new THREE.Vector2(0.5, 0.5) },
        uHasGlint2: { value: 0.0 },
        uFocusGlow: { value: 0.0 },
        uFocusPulse: { value: 0.0 },
        uFocusBoost: { value: 0.0 },
        uAnamorphic: { value: 0.0 },
        uBlink: { value: 0.0 },
        uMechanicalShutter: { value: 0.0 },
        uIrisOffset: { value: new THREE.Vector2(0, 0) },
        uEye0: { value: new THREE.Vector4(0, 0, 0, 0) },
        uEye1: { value: new THREE.Vector4(0, 0, 0, 0) },
        uIris0: { value: new THREE.Vector4(0, 0, 0, 0) },
        uIris1: { value: new THREE.Vector4(0, 0, 0, 0) },
        uBreath: { value: 0 },
        uHairSway: { value: 0.0 },
        uLightning: { value: 0.0 },
        uAuroraWave: { value: 0.0 },
        uWaterShimmer: { value: 0.0 },
        uLeftCleanMask: { value: 0 },
        uRipplePos: { value: new THREE.Vector2(0.5, 0.5) },
        uRippleProgress: { value: 0 },
        uPlacementScale: { value: new THREE.Vector2(1, 1) },
        uPlacementCenter: { value: new THREE.Vector2(0.5, 0.5) },
        uReducedMotion: { value: this.reducedMotion ? 1.0 : 0.0 },
        uExposure: { value: 1.0 },
        uShadowLift: { value: 0.0 },
        uRimBoost: { value: 1.0 },
        uTierIntensity: { value: 1.0 },
      },
      depthTest: false,
      depthWrite: false,
    });

    this.heroMesh = new THREE.Mesh(
      planeGeo,
      this.currentTheme.shaderMode === 2
        ? this.proceduralMaterial
        : this.currentTheme.shaderMode === 3
          ? this.heroArtMaterial
          : this.heroMaterial
    );
    this.heroMesh.renderOrder = 0;
    this.scene.add(this.heroMesh);

    // 3. Smoke plane (Ember Coil)
    this.smokeMaterial = new THREE.ShaderMaterial({
      vertexShader: fullscreenVertexShader,
      fragmentShader: smokeFragmentShader,
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0 },
        uPart: { value: 0 },
        uSmokeColor: { value: new THREE.Color('#35201C') },
        uWarmTint: { value: new THREE.Color('#D65B35') },
      },
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    this.smokeMesh = new THREE.Mesh(planeGeo, this.smokeMaterial);
    this.smokeMesh.renderOrder = 1;
    this.smokeMesh.visible = this.currentTheme.shaderMode === 1;
    this.scene.add(this.smokeMesh);

    // 4. Rain line system (Blue Gaze + rain-style procedural themes)
    const rainCount = this.isMobileLayout ? 95 : 190;
    this.rainPositions = new Float32Array(rainCount * 2 * 3);
    for (let i = 0; i < rainCount; i++) {
      const layer = i % 3 === 0 ? 1 : 0;
      this.rainDrops.push({
        x: Math.random() * 2.2 - 1.1,
        y: Math.random() * 2.4 - 1.2,
        speed: layer === 1 ? 1.8 + Math.random() * 0.9 : 0.95 + Math.random() * 0.55,
        len: layer === 1 ? 0.14 + Math.random() * 0.09 : 0.065 + Math.random() * 0.055,
        layer,
        alpha: layer === 1 ? 0.42 : 0.18,
      });
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(this.rainPositions, 3));
    this.rainMaterial = new THREE.LineBasicMaterial({
      color: new THREE.Color(this.currentTheme.palette.light),
      transparent: true,
      opacity: 0.46,
      blending: THREE.AdditiveBlending,
      depthTest: false,
      depthWrite: false,
    });
    this.rainLines = new THREE.LineSegments(rainGeo, this.rainMaterial);
    this.rainLines.renderOrder = 2;
    this.rainLines.frustumCulled = false;
    this.scene.add(this.rainLines);

    // 5. Soft multi-style particle system (embers, snow, dust, petals, spores, sparks, mist)
    const ambientCount = this.isMobileLayout ? 48 : 96;
    const burstPool = 24;
    const totalParticles = ambientCount + burstPool;
    this.particlePositions = new Float32Array(totalParticles * 3);
    this.particleSizes = new Float32Array(totalParticles);
    this.particleAlphas = new Float32Array(totalParticles);

    for (let i = 0; i < totalParticles; i++) {
      const isBurst = i >= ambientCount;
      const depthLayer = (i % 3) as 0 | 1 | 2;
      const layerSizeMult = depthLayer === 2 ? 1.35 : depthLayer === 1 ? 1.0 : 0.65;
      this.particles.push({
        x: Math.random() * 2 - 1,
        y: Math.random() * 2 - 1,
        vx: (Math.random() - 0.5) * 0.06,
        vy: 0.08 + Math.random() * 0.16,
        size: isBurst ? 4 + Math.random() * 5 : (2.4 + Math.random() * 4.4) * layerSizeMult,
        alpha: isBurst ? 0 : 0.3 + Math.random() * 0.55,
        life: Math.random() * 6,
        maxLife: 4 + Math.random() * 5,
        depthLayer,
        isBurst,
      });
    }

    const particleGeo = new THREE.BufferGeometry();
    particleGeo.setAttribute('position', new THREE.BufferAttribute(this.particlePositions, 3));
    particleGeo.setAttribute('aSize', new THREE.BufferAttribute(this.particleSizes, 1));
    particleGeo.setAttribute('aAlpha', new THREE.BufferAttribute(this.particleAlphas, 1));
    this.particleMaterial = new THREE.ShaderMaterial({
      vertexShader: particleVertexShader,
      fragmentShader: emberFragmentShader,
      uniforms: {
        uPixelRatio: { value: 1 },
        uCoreColor: { value: new THREE.Color(this.currentTheme.palette.core) },
        uLightColor: { value: new THREE.Color(this.currentTheme.palette.light) },
      },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthTest: false,
      depthWrite: false,
    });
    this.particlePoints = new THREE.Points(particleGeo, this.particleMaterial);
    this.particlePoints.renderOrder = 2;
    this.particlePoints.frustumCulled = false;
    this.scene.add(this.particlePoints);

    if (this.renderer) {
      this.renderer.outputColorSpace = THREE.SRGBColorSpace;
      this.updatePixelRatio();
      this.renderer.setSize(this.width, this.height, false);
      const canvas = this.renderer.domElement;
      canvas.style.width = '100%';
      canvas.style.height = '100%';
      canvas.style.display = 'block';
      container.appendChild(canvas);
    }

    this.applyThemeUniforms();
    this.updateLandmarksUniforms();

    if (this.currentTheme.shaderMode === 2) {
      this.playIntro(false);
    } else {
      this.loadThemeTexture(this.currentTheme, this.isMobileLayout).then((tex) => {
        if (this.disposed) {
          tex.dispose();
          return;
        }
        this.setHeroTexture(tex, this.getAssetUrl(this.currentTheme, this.isMobileLayout));
        this.playIntro(false);
      });
    }

    this.lastTime = performance.now();
    this.startLoop();
  }

  private getActiveParticleStyle(): ParticleStyle {
    if (this.currentTheme.shaderMode === 0) return 'rain';
    if (this.currentTheme.shaderMode === 1) return 'embers';
    return this.currentTheme.procedural?.particleStyle ?? 'dust';
  }

  private createPlaceholderTexture(hex: string): THREE.DataTexture {
    const c = new THREE.Color(hex);
    const data = new Uint8Array([
      Math.round(c.r * 255),
      Math.round(c.g * 255),
      Math.round(c.b * 255),
      255,
    ]);
    const tex = new THREE.DataTexture(data, 1, 1);
    tex.needsUpdate = true;
    return tex;
  }

  private getAssetUrl(theme: ThemeConfig, mobile: boolean): string {
    if (!theme.assets) return '';
    return mobile ? theme.assets.mobile : theme.assets.desktop;
  }

  private getLandmarks(theme: ThemeConfig, mobile: boolean): ThemeLandmarks | null {
    if (!theme.landmarks) return null;
    return mobile ? theme.landmarks.mobile : theme.landmarks.desktop;
  }

  private updatePixelRatio(): void {
    const maxCap = this.isMobileLayout ? 1.5 : 2;
    this.pixelRatio = this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, maxCap);
    if (this.renderer) {
      this.renderer.setPixelRatio(this.pixelRatio);
    }
    this.particleMaterial.uniforms.uPixelRatio.value = this.pixelRatio;
  }

  private loadTextureFromUrl(url: string): Promise<THREE.Texture> {
    return new Promise((resolve, reject) => {
      this.loader.load(
        url,
        (tex) => {
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.minFilter = THREE.LinearFilter;
          tex.magFilter = THREE.LinearFilter;
          tex.generateMipmaps = false;
          tex.wrapS = THREE.ClampToEdgeWrapping;
          tex.wrapT = THREE.ClampToEdgeWrapping;
          if (this.renderer) {
            tex.anisotropy = Math.min(4, this.renderer.capabilities.getMaxAnisotropy());
          }
          resolve(tex);
        },
        undefined,
        reject
      );
    });
  }

  private async loadThemeTexture(theme: ThemeConfig, mobile: boolean): Promise<THREE.Texture> {
    const baseUrl = this.getAssetUrl(theme, mobile);
    this.preferredFormat = await getBestImageFormat();
    const order: Array<'avif' | 'webp' | 'jpg'> =
      this.preferredFormat === 'avif'
        ? ['avif', 'webp', 'jpg']
        : this.preferredFormat === 'webp'
          ? ['webp', 'jpg']
          : ['jpg'];
    let lastErr: unknown;
    for (const fmt of order) {
      const candidate = resolveAssetUrlForFormat(baseUrl, fmt);
      try {
        return await this.loadTextureFromUrl(candidate);
      } catch (err) {
        lastErr = err;
      }
    }
    throw lastErr ?? new Error(`Failed to load asset: ${baseUrl}`);
  }

  /** Preload target theme texture (resolves immediately for procedural 2.5D worlds) */
  public async preloadTheme(themeId: ThemeId): Promise<THREE.Texture | null> {
    const theme = getThemeConfig(themeId);
    if (theme.shaderMode === 2 || !theme.assets) {
      return null;
    }
    return this.loadThemeTexture(theme, this.isMobileLayout);
  }

  private setHeroTexture(tex: THREE.Texture, url: string): void {
    const prev = this.activeTexture;
    this.heroMaterial.uniforms.uMap.value = tex;
    this.heroArtMaterial.uniforms.uMap.value = tex;
    this.activeTexture = tex;
    this.activeAssetUrl = url;
    if (prev && prev !== tex) {
      prev.dispose();
    }
  }

  private disposeActiveHeroTexture(): void {
    if (this.activeTexture) {
      this.activeTexture.dispose();
      this.activeTexture = null;
      this.activeAssetUrl = '';
      const ph = this.createPlaceholderTexture(this.currentTheme.palette.base);
      this.heroMaterial.uniforms.uMap.value = ph;
      this.heroArtMaterial.uniforms.uMap.value = ph;
    }
  }

  private applyThemeUniforms(): void {
    const p = this.currentTheme.palette;
    const mode = this.currentTheme.shaderMode;
    const style = this.getActiveParticleStyle();

    // Swap active mesh shader material
    this.heroMesh.material =
      mode === 2 ? this.proceduralMaterial : mode === 3 ? this.heroArtMaterial : this.heroMaterial;

    // Update hero shader uniforms
    this.heroMaterial.uniforms.uMode.value = mode === 1 ? 1 : 0;
    this.heroMaterial.uniforms.uBaseColor.value.set(p.base);
    this.heroMaterial.uniforms.uDeepColor.value.set(p.deep);
    this.heroMaterial.uniforms.uCoreColor.value.set(p.core);
    this.heroMaterial.uniforms.uLightColor.value.set(p.light);

    // Update universal hero artwork shader uniforms
    const hm = this.currentTheme.heroMotion;
    const archIdx =
      hm?.archetype === 'character' ? 1 : hm?.archetype === 'wildlife' ? 2 : hm?.archetype === 'landscape' ? 3 : 0;
    const au = this.heroArtMaterial.uniforms;
    const placement = computeImagePlacement(this.currentTheme, this.width, this.height, 1.0);
    const useMobile = placement.usingMobileAsset;
    const lmEyes = useMobile ? this.currentTheme.landmarks?.mobile?.eyes : hm?.eyes;

    au.uBaseColor.value.set(p.base);
    au.uDeepColor.value.set(p.deep);
    au.uCoreColor.value.set(p.core);
    au.uLightColor.value.set(p.light);
    au.uIsLight.value = this.currentTheme.isLight ? 1.0 : 0.0;
    au.uArchetype.value = archIdx;
    au.uAquatic.value = hm?.aquatic ? 1.0 : 0.0;
    au.uLeftCleanMask.value = this.currentTheme.leftCleanMask ?? 0;
    au.uExposure.value = hm?.exposure ?? 1.0;
    au.uShadowLift.value = hm?.shadowLift ?? 0.0;
    au.uRimBoost.value = hm?.rimBoost ?? 1.0;
    au.uTierIntensity.value = getThemeIntensityTier(this.currentTheme.level);
    au.uReducedMotion.value = this.reducedMotion ? 1.0 : 0.0;
    this.heroMaterial.uniforms.uReducedMotion.value = this.reducedMotion ? 1.0 : 0.0;

    if (useMobile && lmEyes && lmEyes.length > 0) {
      au.uGlint0.value.set(lmEyes[0].u, 1 - lmEyes[0].y);
      if (lmEyes.length > 1) {
        au.uGlint1.value.set(lmEyes[1].u, 1 - lmEyes[1].y);
        au.uHasGlint2.value = 1.0;
      } else {
        au.uHasGlint2.value = 0.0;
      }
    } else {
      au.uGlint0.value.set(hm?.glintX ?? 0.5, hm ? 1 - hm.glintY : 0.5);
      if (hm?.glint2X !== undefined && hm?.glint2Y !== undefined) {
        au.uGlint1.value.set(hm.glint2X, 1 - hm.glint2Y);
        au.uHasGlint2.value = 1.0;
      } else {
        au.uHasGlint2.value = 0.0;
      }
    }
    au.uAnamorphic.value = hm?.anamorphicFlare ? 1.0 : 0.0;
    au.uMechanicalShutter.value = hm?.mechanicalShutter ? 1.0 : 0.0;
    au.uBlink.value = 0.0;
    au.uIrisOffset.value.set(0, 0);
    if (lmEyes && lmEyes.length > 0) {
      const e0 = lmEyes[0];
      au.uEye0.value.set(e0.u, 1 - e0.y, e0.ax, e0.ay);
      au.uIris0.value.set(e0.irx, e0.iry, e0.tilt, 0);
      if (lmEyes.length > 1) {
        const e1 = lmEyes[1];
        au.uEye1.value.set(e1.u, 1 - e1.y, e1.ax, e1.ay);
        au.uIris1.value.set(e1.irx, e1.iry, e1.tilt, 0);
      } else {
        au.uEye1.value.set(0, 0, 0, 0);
        au.uIris1.value.set(0, 0, 0, 0);
      }
    } else {
      au.uEye0.value.set(0, 0, 0, 0);
      au.uEye1.value.set(0, 0, 0, 0);
      au.uIris0.value.set(0, 0, 0, 0);
      au.uIris1.value.set(0, 0, 0, 0);
    }
    au.uHairSway.value = hm?.hairSway ? 1.0 : 0.0;
    au.uAuroraWave.value = hm?.auroraWave ? 1.0 : 0.0;
    au.uWaterShimmer.value = hm?.waterShimmer ? 1.0 : 0.0;
    au.uLightning.value = 0.0;
    this.lightningActive = false;
    this.lightningElapsed = 0;
    this.nextLightningAt = this.elapsedTime + 5.5 + Math.random() * 4.0;
    this.mode3BlinkActive = false;
    this.mode3BlinkElapsed = 0;
    this.nextMode3BlinkAt = this.elapsedTime + (hm?.blinkIntervalSec ?? 6.0);
    this.heroSweepActive = false;
    this.heroSweepProgress = -0.36;
    this.smoothFocusBoost = 0;
    this.smoothCameraTilt = 0;
    au.uCameraTilt.value = 0;
    au.uFocusBoost.value = 0;

    // Update procedural world shader uniforms
    const proc = this.currentTheme.procedural;
    this.proceduralMaterial.uniforms.uBaseColor.value.set(p.base);
    this.proceduralMaterial.uniforms.uDeepColor.value.set(p.deep);
    this.proceduralMaterial.uniforms.uCoreColor.value.set(p.core);
    this.proceduralMaterial.uniforms.uLightColor.value.set(p.light);
    this.proceduralMaterial.uniforms.uIsLight.value = this.currentTheme.isLight ? 1.0 : 0.0;
    if (proc) {
      this.proceduralMaterial.uniforms.uMotif.value = MOTIF_INDEX[proc.motif];
      this.proceduralMaterial.uniforms.uSeed.value = proc.seed;
      this.proceduralMaterial.uniforms.uFocal.value.set(proc.focalX, proc.focalY);
      this.proceduralMaterial.uniforms.uWaveSpeed.value = proc.waveSpeed;
      this.proceduralMaterial.uniforms.uRingCount.value = proc.ringCount;
    }

    // Smoke plane ONLY on Ember Coil so artwork stays crystal-sharp & zero-haze
    this.smokeMesh.visible = mode === 1;
    this.smokeMaterial.uniforms.uSmokeColor.value.set('#35201C');
    this.smokeMaterial.uniforms.uWarmTint.value.set('#D65B35');

    // Tinted particles locked to active palette
    this.rainMaterial.color.set(this.currentTheme.isLight ? p.core : p.light);
    this.rainMaterial.blending = this.currentTheme.isLight ? THREE.NormalBlending : THREE.AdditiveBlending;
    this.particleMaterial.uniforms.uCoreColor.value.set(p.core);
    this.particleMaterial.uniforms.uLightColor.value.set(this.currentTheme.isLight ? p.core : p.light);
    this.particleMaterial.blending = this.currentTheme.isLight ? THREE.NormalBlending : THREE.AdditiveBlending;

    this.rainLines.visible = style === 'rain';
    this.particlePoints.visible = style !== 'rain';
    this.syncPlacementUniforms(this.anim.cameraScale);
  }

  private syncPlacementUniforms(extraScale: number): void {
    const mode = this.currentTheme.shaderMode;
    const baseCrop = mode === 3 ? (this.currentTheme.heroMotion?.cropZoom ?? 1.0) : 1.0;
    const relZoom = Math.max(0.25, extraScale / Math.max(baseCrop, 0.25));
    const placement = computeImagePlacement(this.currentTheme, this.width, this.height, relZoom);

    this.heroMaterial.uniforms.uPlacementScale.value.set(placement.uvScaleX, placement.uvScaleY);
    this.heroMaterial.uniforms.uPlacementCenter.value.set(placement.uvCenterX, 1 - placement.uvCenterY);
    this.heroMaterial.uniforms.uImgAspect.value = placement.imageAspect;

    this.heroArtMaterial.uniforms.uPlacementScale.value.set(placement.uvScaleX, placement.uvScaleY);
    this.heroArtMaterial.uniforms.uPlacementCenter.value.set(placement.uvCenterX, 1 - placement.uvCenterY);
    this.heroArtMaterial.uniforms.uImgAspect.value = placement.imageAspect;
  }

  private updateLandmarksUniforms(): void {
    const placement = computeImagePlacement(this.currentTheme, this.width, this.height, 1.0);
    const lm = this.getLandmarks(this.currentTheme, placement.usingMobileAsset);
    if (!lm) return;

    this.heroMaterial.uniforms.uImgAspect.value = lm.imageAspect;
    this.heroMaterial.uniforms.uFocus.value.set(lm.focusX, 1 - lm.focusY);
    this.heroArtMaterial.uniforms.uImgAspect.value = lm.imageAspect;
    this.heroArtMaterial.uniforms.uFocus.value.set(lm.focusX, 1 - lm.focusY);

    if (lm.eyes.length > 0) {
      const e0 = lm.eyes[0];
      const e1 = lm.eyes[1] || e0;
      this.heroMaterial.uniforms.uEye0.value.set(e0.u, 1 - e0.y, e0.ax, e0.ay);
      this.heroMaterial.uniforms.uIris0.value.set(e0.irx, e0.iry, e0.tilt, 0);
      this.heroMaterial.uniforms.uEye1.value.set(e1.u, 1 - e1.y, e1.ax, e1.ay);
      this.heroMaterial.uniforms.uIris1.value.set(e1.irx, e1.iry, e1.tilt, 0);
    }

    if (lm.headCenter) {
      this.heroMaterial.uniforms.uHeadBounds.value.set(
        lm.headCenter.u,
        1 - lm.headCenter.y,
        lm.headCenter.rx,
        lm.headCenter.ry
      );
    }
    this.syncPlacementUniforms(this.anim.cameraScale);
  }

  private imageUvToViewportPx(imgU: number, imgV: number, scale: number): { x: number; y: number } {
    const baseCrop = this.currentTheme.shaderMode === 3 ? (this.currentTheme.heroMotion?.cropZoom ?? 1.0) : 1.0;
    const relZoom = Math.max(0.25, scale / Math.max(baseCrop, 0.25));
    const placement = computeImagePlacement(this.currentTheme, this.width, this.height, relZoom);
    return imageUvToScreenPx(placement, imgU, imgV, this.width, this.height);
  }

  /** Swap theme assets cleanly under full switch wipe cover */
  public applySwitchedTheme(themeId: ThemeId, preloadedTex: THREE.Texture | null): void {
    this.currentTheme = getThemeConfig(themeId);
    if (preloadedTex) {
      this.setHeroTexture(preloadedTex, this.getAssetUrl(this.currentTheme, this.isMobileLayout));
    } else {
      // Free GPU memory when entering procedural world
      this.disposeActiveHeroTexture();
    }
    this.applyThemeUniforms();
    this.updateLandmarksUniforms();
    this.playIntro(true);
  }

  /** GSAP frame-by-frame intro timelines for Men (architectural) & Women (organic) themes */
  public playIntro(startAtFrame02 = false): void {
    this.introTl?.kill();
    this.callbacks.onIntroTimelineStart?.(this.currentTheme.id, startAtFrame02);

    if (this.reducedMotion) {
      this.jumpToFinalIntroState();
      return;
    }

    this.phase = 'intro';
    this.callbacks.onPhaseChange?.('intro');

    const a = this.anim;
    const isMen = this.currentTheme.section === 'men';
    const mode = this.currentTheme.shaderMode;

    if (mode === 0) {
      // Blue Gaze (A00 -> A10)
      Object.assign(a, {
        cameraScale: 1.1,
        reveal: 0,
        sweepX: -0.15,
        sweepActive: 0,
        keyLight: 0,
        rimLight: 0,
        blink: 1,
        irisGlow: 0,
        irisPulse: 0,
        dropletSharp: 0,
        rainDensity: 0.2,
        particleDensity: 0,
      });

      const tl = gsap.timeline({
        onComplete: () => {
          this.phase = 'idle';
          this.nextBlinkAt = this.elapsedTime + 6 + Math.random() * 3;
          this.callbacks.onPhaseChange?.('idle');
        },
      });

      tl.to(a, { sweepActive: 1, duration: 0.12, ease: 'power2.in' }, 0.25);
      tl.to(a, { sweepX: 1.18, duration: 0.65, ease: 'power2.out' }, 0.25);
      tl.to(a, { sweepActive: 0, duration: 0.25, ease: 'power2.out' }, 0.85);
      tl.to(a, { cameraScale: 1.07, reveal: 0.82, keyLight: 0.72, duration: 0.45, ease: 'power3.out' }, 0.8);
      tl.to(a, { cameraScale: 1.02, reveal: 1.0, rimLight: 1.0, dropletSharp: 1.0, duration: 0.35, ease: 'power3.out' }, 1.15);
      tl.to(a, { blink: 0, duration: 0.18, ease: 'expo.out' }, 1.4);
      tl.to(a, { cameraScale: 1.0, irisGlow: 1.0, duration: 0.28, ease: 'expo.out' }, 1.4);
      tl.fromTo(a, { irisPulse: 1.0 }, { irisPulse: 0.0, duration: 0.48, ease: 'power2.out' }, 1.42);
      tl.to(a, { rainDensity: 1.0, duration: 0.32, ease: 'power2.out' }, 1.6);

      tl.call(() => this.callbacks.onUiReveal?.({ sidebar: true }), [], 1.6);
      tl.call(() => this.callbacks.onUiReveal?.({ topBar: true, glassSweep: true }), [], 1.8);
      tl.call(() => this.callbacks.onUiReveal?.({ panelLeft: true }), [], 2.0);
      tl.call(() => this.callbacks.onUiReveal?.({ panelRight: true }), [], 2.15);
      tl.call(() => this.callbacks.onUiReveal?.({ bottomStrip: true }), [], 2.23);
      tl.call(() => this.callbacks.onUiReveal?.({ icons: true }), [], 2.48);

      if (startAtFrame02) tl.seek(0.55);
      this.introTl = tl;
    } else if (mode === 1) {
      // Ember Coil (B00 -> B10)
      Object.assign(a, {
        cameraScale: 1.0,
        reveal: 0,
        emberSeedGlow: 0.45,
        rimSweep: -0.35,
        rimLight: 0,
        headScale: 0.92,
        focusBlur: 1.0,
        eyeGlint: 0,
        smokeOpacity: 0.15,
        smokePart: 0,
        particleDensity: 0.0,
        rainDensity: 0.0,
      });

      const tl = gsap.timeline({
        onComplete: () => {
          this.phase = 'idle';
          this.nextTongueAt = this.elapsedTime + 7 + Math.random() * 3;
          this.nextScaleSweepAt = this.elapsedTime + 12;
          this.callbacks.onPhaseChange?.('idle');
        },
      });

      tl.to(a, { emberSeedGlow: 1.0, particleDensity: 0.55, smokeOpacity: 0.55, duration: 0.42, ease: 'sine.in' }, 0.25);
      tl.to(a, { rimSweep: 1.35, duration: 0.85, ease: 'power1.inOut' }, 0.55);
      tl.to(a, { emberSeedGlow: 0.0, duration: 0.45, ease: 'power2.out' }, 0.9);
      tl.to(a, { reveal: 1.0, headScale: 0.98, rimLight: 1.0, focusBlur: 0.42, particleDensity: 1.0, duration: 0.45, ease: 'power3.out' }, 1.15);
      tl.to(a, { headScale: 1.0, focusBlur: 0.0, eyeGlint: 1.0, duration: 0.35, ease: 'power3.out' }, 1.5);
      tl.to(a, { smokePart: 1.0, smokeOpacity: 0.88, duration: 0.55, ease: 'power2.out' }, 1.72);
      tl.call(() => this.triggerTongueFlick(true), [], 1.88);
      tl.call(() => this.callbacks.onUiReveal?.({ tallPanel: true }), [], 1.78);
      tl.call(() => this.callbacks.onUiReveal?.({ stackPanels: true }), [], 1.92);
      tl.call(() => this.callbacks.onUiReveal?.({ roundPanel: true, foregroundCoil: true }), [], 2.12);
      tl.call(() => this.callbacks.onUiReveal?.({ dock: true }), [], 2.38);
      tl.call(() => this.callbacks.onUiReveal?.({ icons: true }), [], 2.66);

      if (startAtFrame02) tl.seek(0.6);
      this.introTl = tl;
    } else if (mode === 3) {
      // Hero Artworks: 4 tailored, zero-blur GSAP + Three.js choreographies
      const arch = this.currentTheme.heroMotion?.archetype ?? 'machine';
      const baseScale = this.currentTheme.heroMotion?.cropZoom ?? (this.currentTheme.heroMotion?.tiltDeg ? 1.02 : 1.0);
      const sweepInterval = this.currentTheme.heroMotion?.sweepIntervalSec ?? 9.0;

      Object.assign(a, {
        cameraScale: baseScale + (arch === 'machine' ? 0.08 : arch === 'character' ? 0.09 : arch === 'wildlife' ? 0.06 : 0.07),
        reveal: 0,
        sweepX: -0.16,
        sweepActive: 0,
        keyLight: 0,
        rimSweep: -0.36,
        rimIntensity: 0,
        focusGlow: 0,
        focusPulse: 0,
        smokeOpacity: 0,
        smokePart: 0,
        rainDensity: 0.22,
        particleDensity: 0.25,
      });

      const tl = gsap.timeline({
        onComplete: () => {
          this.phase = 'idle';
          this.nextHeroSweepAt = this.elapsedTime + sweepInterval;
          this.nextMode3BlinkAt = this.elapsedTime + (this.currentTheme.heroMotion?.blinkIntervalSec ?? 5.5);
          this.nextLightningAt = this.elapsedTime + 4.5 + Math.random() * 4.0;
          this.callbacks.onPhaseChange?.('idle');
        },
      });

      if (arch === 'machine') {
        // Commercial studio reveal: laser contour scan -> headlight/visor ignition -> sharp settle
        tl.to(a, { sweepActive: 1, duration: 0.14, ease: 'power2.in' }, 0.14);
        tl.to(a, { sweepX: 1.24, duration: 0.62, ease: 'power2.out' }, 0.14);
        tl.to(a, { sweepActive: 0, duration: 0.22, ease: 'power2.out' }, 0.72);
        tl.to(a, { reveal: 1.0, keyLight: 0.85, rimIntensity: 1.0, duration: 0.55, ease: 'power3.out' }, 0.34);
        tl.to(a, { rimSweep: 1.4, duration: 0.88, ease: 'power1.inOut' }, 0.42);
        tl.to(a, { rimIntensity: 0.0, duration: 0.28, ease: 'power2.out' }, 1.22);
        tl.to(a, { cameraScale: baseScale, keyLight: 1.0, focusGlow: 1.0, rainDensity: 1.0, particleDensity: 1.0, duration: 0.55, ease: 'expo.out' }, 0.96);
        tl.fromTo(a, { focusPulse: 1.0 }, { focusPulse: 0.0, duration: 0.52, ease: 'power2.out' }, 1.02);
      } else if (arch === 'character') {
        // Hero portrait reveal (inspired by Blue Gaze): scan beam -> key rim -> visor/eye ignition
        tl.to(a, { sweepActive: 1, duration: 0.14, ease: 'power2.in' }, 0.18);
        tl.to(a, { sweepX: 1.2, duration: 0.68, ease: 'power2.out' }, 0.18);
        tl.to(a, { sweepActive: 0, duration: 0.24, ease: 'power2.out' }, 0.82);
        tl.to(a, { cameraScale: baseScale + 0.03, reveal: 0.92, keyLight: 0.78, rimIntensity: 0.9, duration: 0.5, ease: 'power3.out' }, 0.55);
        tl.to(a, { rimSweep: 1.38, duration: 0.82, ease: 'power1.inOut' }, 0.55);
        tl.to(a, { cameraScale: baseScale, reveal: 1.0, keyLight: 1.0, focusGlow: 1.0, rainDensity: 1.0, particleDensity: 1.0, duration: 0.42, ease: 'expo.out' }, 1.08);
        tl.to(a, { rimIntensity: 0.0, duration: 0.28, ease: 'power2.out' }, 1.32);
        tl.fromTo(a, { focusPulse: 1.0 }, { focusPulse: 0.0, duration: 0.55, ease: 'power2.out' }, 1.1);
      } else if (arch === 'wildlife') {
        // Creature reveal (inspired by Ember Coil): silhouette rim sweep -> eye/bio glint -> particles
        tl.to(a, { reveal: 0.45, rimIntensity: 1.0, particleDensity: 0.6, duration: 0.42, ease: 'sine.in' }, 0.18);
        tl.to(a, { rimSweep: 1.38, duration: 0.92, ease: 'power1.inOut' }, 0.28);
        tl.to(a, { reveal: 1.0, keyLight: 1.0, cameraScale: baseScale, particleDensity: 1.0, rainDensity: 1.0, duration: 0.65, ease: 'power3.out' }, 0.72);
        tl.to(a, { focusGlow: 1.0, duration: 0.36, ease: 'expo.out' }, 1.04);
        tl.fromTo(a, { focusPulse: 1.0 }, { focusPulse: 0.0, duration: 0.55, ease: 'power2.out' }, 1.06);
        tl.to(a, { rimIntensity: 0.0, duration: 0.3, ease: 'power2.out' }, 1.24);
      } else {
        // Landscape reveal: broad dawn sweep -> crisp crane settle -> atmospheric snow/petals/dust
        tl.to(a, { reveal: 1.0, keyLight: 1.0, cameraScale: baseScale, particleDensity: 1.0, rainDensity: 1.0, duration: 0.95, ease: 'power3.out' }, 0.18);
        tl.to(a, { rimIntensity: 0.75, duration: 0.25, ease: 'power2.in' }, 0.25);
        tl.to(a, { rimSweep: 1.35, duration: 1.1, ease: 'power1.inOut' }, 0.25);
        tl.to(a, { rimIntensity: 0.0, duration: 0.35, ease: 'power2.out' }, 1.22);
        tl.to(a, { focusGlow: 0.72, duration: 0.48, ease: 'power2.out' }, 0.95);
      }

      // Staggered glass UI choreography
      if (isMen) {
        tl.call(() => this.callbacks.onUiReveal?.({ sidebar: true }), [], 1.16);
        tl.call(() => this.callbacks.onUiReveal?.({ topBar: true, glassSweep: true }), [], 1.28);
        tl.call(() => this.callbacks.onUiReveal?.({ panelLeft: true }), [], 1.40);
        tl.call(() => this.callbacks.onUiReveal?.({ panelRight: true }), [], 1.50);
        tl.call(() => this.callbacks.onUiReveal?.({ bottomStrip: true }), [], 1.58);
        tl.call(() => this.callbacks.onUiReveal?.({ icons: true }), [], 1.72);
      } else {
        tl.call(() => this.callbacks.onUiReveal?.({ tallPanel: true }), [], 1.18);
        tl.call(() => this.callbacks.onUiReveal?.({ stackPanels: true }), [], 1.30);
        tl.call(() => this.callbacks.onUiReveal?.({ roundPanel: true }), [], 1.44);
        tl.call(() => this.callbacks.onUiReveal?.({ dock: true }), [], 1.58);
        tl.call(() => this.callbacks.onUiReveal?.({ icons: true }), [], 1.74);
      }

      if (startAtFrame02) tl.seek(0.32);
      this.introTl = tl;
    } else {
      // Procedural 2.5D world choreography (snappy, luminous, zero clutter)
      Object.assign(a, {
        cameraScale: isMen ? 1.08 : 0.96,
        reveal: 0,
        sweepX: -0.15,
        sweepActive: 0,
        rainDensity: 0.25,
        particleDensity: 0.25,
      });

      const tl = gsap.timeline({
        onComplete: () => {
          this.phase = 'idle';
          this.callbacks.onPhaseChange?.('idle');
        },
      });

      tl.to(a, { sweepActive: 1, duration: 0.14, ease: 'power2.in' }, 0.12);
      tl.to(a, { sweepX: 1.2, duration: 0.72, ease: 'power2.out' }, 0.12);
      tl.to(a, { sweepActive: 0, duration: 0.24, ease: 'power2.out' }, 0.78);
      tl.to(a, { cameraScale: 1.0, reveal: 1.0, rainDensity: 1.0, particleDensity: 1.0, duration: 0.7, ease: 'power3.out' }, 0.22);

      if (isMen) {
        tl.call(() => this.callbacks.onUiReveal?.({ sidebar: true }), [], 0.62);
        tl.call(() => this.callbacks.onUiReveal?.({ topBar: true, glassSweep: true }), [], 0.74);
        tl.call(() => this.callbacks.onUiReveal?.({ panelLeft: true }), [], 0.88);
        tl.call(() => this.callbacks.onUiReveal?.({ panelRight: true }), [], 0.98);
        tl.call(() => this.callbacks.onUiReveal?.({ bottomStrip: true }), [], 1.06);
        tl.call(() => this.callbacks.onUiReveal?.({ icons: true }), [], 1.18);
      } else {
        tl.call(() => this.callbacks.onUiReveal?.({ tallPanel: true }), [], 0.64);
        tl.call(() => this.callbacks.onUiReveal?.({ stackPanels: true }), [], 0.78);
        tl.call(() => this.callbacks.onUiReveal?.({ roundPanel: true }), [], 0.92);
        tl.call(() => this.callbacks.onUiReveal?.({ dock: true }), [], 1.06);
        tl.call(() => this.callbacks.onUiReveal?.({ icons: true }), [], 1.22);
      }

      if (startAtFrame02) tl.seek(0.22);
      this.introTl = tl;
    }

    this.syncUniformsFromAnim();
  }

  public skipIntroToFinal(): boolean {
    if (this.phase === 'intro' && this.introTl) {
      this.introTl.progress(1);
      return true;
    }
    return false;
  }

  private jumpToFinalIntroState(): void {
    this.introTl?.kill();
    const isBlue = this.currentTheme.shaderMode === 0;
    const isEmber = this.currentTheme.shaderMode === 1;
    const isHeroArt = this.currentTheme.shaderMode === 3;
    const baseScale = isHeroArt
      ? this.currentTheme.heroMotion?.cropZoom ?? (this.currentTheme.heroMotion?.tiltDeg ? 1.02 : 1.0)
      : 1.0;
    Object.assign(this.anim, {
      cameraScale: baseScale,
      reveal: 1.0,
      sweepX: 1.3,
      sweepActive: 0,
      keyLight: 1.0,
      rimLight: 1.0,
      blink: 0,
      irisGlow: isBlue ? 1.0 : 0,
      irisPulse: 0,
      dropletSharp: 1.0,
      emberSeedGlow: 0,
      rimSweep: 1.4,
      rimIntensity: 0,
      focusGlow: isHeroArt ? 0.92 : 0,
      focusPulse: 0,
      focusBlur: 0,
      headScale: 1.0,
      eyeGlint: isEmber ? 1.0 : 0,
      smokeOpacity: isEmber ? 0.75 : 0,
      smokePart: 1.0,
      rainDensity: this.reducedMotion ? 0 : 1.0,
      particleDensity: this.reducedMotion ? 0 : 1.0,
    });
    this.phase = 'idle';
    this.mode3BlinkActive = false;
    this.lightningActive = false;
    this.heroArtMaterial.uniforms.uBlink.value = 0;
    this.heroArtMaterial.uniforms.uLightning.value = 0;
    this.heroArtMaterial.uniforms.uIrisOffset.value.set(0, 0);
    this.syncUniformsFromAnim();
    this.callbacks.onUiReveal?.({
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
    });
    this.callbacks.onPhaseChange?.('idle');
    this.renderSingleFrame();
  }

  private syncUniformsFromAnim(): void {
    const a = this.anim;
    const u = this.heroMaterial.uniforms;
    u.uCameraScale.value = a.cameraScale;
    u.uReveal.value = a.reveal;
    u.uSweepX.value = a.sweepX;
    u.uSweepActive.value = a.sweepActive;
    u.uKeyLight.value = a.keyLight;
    u.uRimLight.value = a.rimLight;
    u.uBlink.value = a.blink;
    u.uIrisGlow.value = a.irisGlow;
    u.uIrisPulse.value = a.irisPulse;
    u.uDropletSharp.value = a.dropletSharp;
    u.uEmberSeedGlow.value = a.emberSeedGlow;
    u.uRimSweep.value = a.rimSweep;
    u.uFocusBlur.value = a.focusBlur;
    u.uHeadScale.value = a.headScale;
    u.uEyeGlint.value = a.eyeGlint;

    const pu = this.proceduralMaterial.uniforms;
    pu.uCameraScale.value = a.cameraScale;
    pu.uReveal.value = a.reveal;
    pu.uSweepX.value = a.sweepX;
    pu.uSweepActive.value = a.sweepActive;

    const au = this.heroArtMaterial.uniforms;
    au.uCameraScale.value = a.cameraScale;
    au.uReveal.value = a.reveal;
    au.uSweepX.value = a.sweepX;
    au.uSweepActive.value = a.sweepActive;
    au.uKeyLight.value = a.keyLight;
    au.uRimSweep.value = a.rimSweep;
    au.uRimIntensity.value = a.rimIntensity;
    au.uFocusGlow.value = a.focusGlow;
    au.uFocusPulse.value = a.focusPulse;

    this.smokeMaterial.uniforms.uOpacity.value = a.smokeOpacity;
    this.smokeMaterial.uniforms.uPart.value = a.smokePart;
    this.rainDensity = a.rainDensity;
    this.particleDensity = a.particleDensity;
  }

  public setPointer(clientX: number, clientY: number): void {
    const rect = this.container.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const nx = (clientX - rect.left) / rect.width;
    const ny = 1 - (clientY - rect.top) / rect.height;
    this.targetPointer.x = Math.min(Math.max(nx, 0), 1);
    this.targetPointer.y = Math.min(Math.max(ny, 0), 1);
  }

  public setArrowPan(x: number, y: number): void {
    this.arrowPan.x = Math.max(-1, Math.min(1, x));
    this.arrowPan.y = Math.max(-1, Math.min(1, y));
  }

  public setPanelAttract(normX: number, normY: number): void {
    this.panelAttract = { x: normX * 2 - 1, y: (1 - normY) * 2 - 1 };
  }

  public clearPanelAttract(): void {
    this.panelAttract = null;
  }

  public resetView(): void {
    this.arrowPan.x = 0;
    this.arrowPan.y = 0;
    this.targetPointer.x = 0.5;
    this.targetPointer.y = 0.5;
  }

  public triggerClick(clientX: number, clientY: number): void {
    const rect = this.container.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const nx = (clientX - rect.left) / rect.width;
    const ny = 1 - (clientY - rect.top) / rect.height;

    const style = this.getActiveParticleStyle();
    if (this.currentTheme.shaderMode !== 1) {
      this.heroMaterial.uniforms.uRipplePos.value.set(nx, ny);
      this.heroArtMaterial.uniforms.uRipplePos.value.set(nx, ny);
      this.proceduralMaterial.uniforms.uRipplePos.value.set(nx, ny);
      this.rippleActive = true;
      this.rippleElapsed = 0;
    }

    if (style !== 'rain' && !this.reducedMotion && !this.paused) {
      const ndcX = nx * 2 - 1;
      const ndcY = ny * 2 - 1;
      const count = 14 + Math.floor(Math.random() * 7);
      let spawned = 0;
      for (let i = 0; i < this.particles.length && spawned < count; i++) {
        const e = this.particles[i];
        if (!e.isBurst) continue;
        const angle = Math.random() * Math.PI * 2;
        const speed = 0.24 + Math.random() * 0.54;
        e.x = ndcX;
        e.y = ndcY;
        e.vx = Math.cos(angle) * speed * 0.65;
        e.vy = Math.sin(angle) * speed * 0.55 + (style === 'snow' || style === 'petals' ? -0.05 : 0.16);
        e.life = 0;
        e.maxLife = 0.55;
        e.alpha = 0.92;
        e.size = style === 'petals' ? 6 + Math.random() * 5 : 3.5 + Math.random() * 4.5;
        spawned++;
      }
    }
  }

  public triggerTongueFlick(force = false): void {
    if (this.currentTheme.shaderMode !== 1) return;
    if (this.reducedMotion || this.paused) return;
    if (!force && this.elapsedTime < this.tongueCooldownUntil) return;
    this.tongueActive = true;
    this.tongueElapsed = 0;
    this.tongueCooldownUntil = this.elapsedTime + 2.2;
  }

  public setIdleActive(value: boolean): void {
    this.idleActive = value;
  }

  public setReducedMotion(value: boolean): void {
    this.reducedMotion = value;
    this.heroMaterial.uniforms.uReducedMotion.value = value ? 1.0 : 0.0;
    this.heroArtMaterial.uniforms.uReducedMotion.value = value ? 1.0 : 0.0;
    if (value) {
      this.jumpToFinalIntroState();
    } else {
      this.rainDensity = 1.0;
      this.particleDensity = 1.0;
      this.syncUniformsFromAnim();
    }
  }

  public setPaused(value: boolean): void {
    this.paused = value;
    if (this.introTl) {
      if (value) this.introTl.pause();
      else this.introTl.resume();
    }
  }

  public resize(): void {
    this.width = Math.max(this.container.clientWidth, 1);
    this.height = Math.max(this.container.clientHeight, 1);
    const nextMobile = this.width < 768 && this.width / this.height <= 0.85;
    this.updatePixelRatio();
    this.heroMaterial.uniforms.uResolution.value.set(this.width, this.height);
    this.heroArtMaterial.uniforms.uResolution.value.set(this.width, this.height);
    this.proceduralMaterial.uniforms.uResolution.value.set(this.width, this.height);
    if (this.renderer) {
      this.renderer.setSize(this.width, this.height, false);
    }

    if (nextMobile !== this.isMobileLayout) {
      this.isMobileLayout = nextMobile;
      this.updateLandmarksUniforms();
      this.applyThemeUniforms();
      if (this.currentTheme.shaderMode !== 2) {
        const targetUrl = this.getAssetUrl(this.currentTheme, this.isMobileLayout);
        if (targetUrl && targetUrl !== this.activeAssetUrl) {
          this.loadThemeTexture(this.currentTheme, this.isMobileLayout).then((tex) => {
            if (!this.disposed) this.setHeroTexture(tex, targetUrl);
            else tex.dispose();
          });
        }
      }
    } else {
      this.syncPlacementUniforms(this.anim.cameraScale);
    }
    this.renderSingleFrame();
  }

  private updateRain(dt: number): void {
    const pos = this.rainPositions;
    const densityFactor = this.rainDensity;
    this.rainMaterial.opacity = Math.min(0.52, densityFactor * (this.currentTheme.isLight ? 0.34 : 0.48));

    for (let i = 0; i < this.rainDrops.length; i++) {
      const d = this.rainDrops[i];
      d.y -= d.speed * dt;
      d.x -= d.speed * 0.14 * dt;
      if (d.y < -1.2) {
        d.y = 1.15 + Math.random() * 0.35;
        d.x = Math.random() * 2.4 - 1.1;
      }
      const idx = i * 6;
      const active = i / this.rainDrops.length <= densityFactor;
      if (active) {
        pos[idx] = d.x;
        pos[idx + 1] = d.y;
        pos[idx + 2] = 0;
        pos[idx + 3] = d.x - d.len * 0.14;
        pos[idx + 4] = d.y - d.len;
        pos[idx + 5] = 0;
      } else {
        pos[idx] = pos[idx + 3] = 10;
        pos[idx + 1] = pos[idx + 4] = 10;
      }
    }
    this.rainLines.geometry.attributes.position.needsUpdate = true;
  }

  private updateSoftParticles(dt: number, style: ParticleStyle): void {
    const pBoost = this.currentTheme.heroMotion?.particleBoost ?? 1.0;
    const tier = getThemeIntensityTier(this.currentTheme.level);
    const density = Math.min(1.0, this.particleDensity * this.perfScale * Math.min(1.15, pBoost));
    const isFalling = style === 'snow' || style === 'petals';
    const isAmbientSlow = style === 'dust' || style === 'mist' || style === 'spores';
    const countBase = this.particles.length - 24;
    const ptrOffsetX = (this.smoothPointer.x - 0.5) * 0.14;
    const ptrOffsetY = (this.smoothPointer.y - 0.5) * 0.10;

    for (let i = 0; i < this.particles.length; i++) {
      const e = this.particles[i];
      const depthSpeed = e.depthLayer === 2 ? 1.32 : e.depthLayer === 1 ? 0.92 : 0.58;
      const depthParallax = e.depthLayer === 2 ? 1.0 : e.depthLayer === 1 ? 0.45 : 0.15;
      if (e.isBurst) {
        if (e.alpha > 0.005) {
          e.life += dt;
          e.x += e.vx * dt;
          e.y += e.vy * dt;
          e.vy += isFalling ? -0.18 * dt : 0.12 * dt;
          const t = Math.min(1, e.life / Math.max(e.maxLife, 0.01));
          e.alpha = (1 - t) * 0.92;
        } else {
          e.alpha = 0;
        }
      } else {
        e.life += dt;
        const active = i / Math.max(countBase, 1) <= density;
        if (!active) {
          this.particleAlphas[i] = 0;
          continue;
        }
        const speedScale = (style === 'sparks' ? 1.75 : isAmbientSlow ? 0.35 : 0.85) * depthSpeed;
        const dirY = isFalling ? -1 : 1;
        e.y += e.vy * speedScale * dirY * dt;
        const swayAmp = (style === 'petals' ? 0.095 : style === 'snow' ? 0.045 : 0.022) * depthSpeed;
        e.x += Math.sin(this.elapsedTime * 0.9 + i * 1.7) * swayAmp * dt;

        // Swirl gently toward hovered panel
        if (this.panelAttract) {
          const dx = this.panelAttract.x - e.x;
          const dy = this.panelAttract.y - e.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 0.72 && dist > 0.02) {
            const pull = (1 - dist / 0.72) * 0.32 * dt;
            e.x += (dx / dist) * pull - (dy / dist) * pull * 0.35;
            e.y += (dy / dist) * pull + (dx / dist) * pull * 0.2;
          }
        }

        if (isFalling ? e.y < -1.15 : e.y > 1.15 || e.life > e.maxLife) {
          e.y = isFalling ? 1.1 + Math.random() * 0.15 : -1.08 - Math.random() * 0.15;
          e.x = Math.random() * 2 - 1;
          e.life = 0;
        }

        const fadeIn = Math.min(1, e.life / 0.6);
        const fadeOut = isFalling ? Math.min(1, (e.y + 1.15) * 2.5) : Math.min(1, (1.15 - e.y) * 2.5);
        const layerAlpha = e.depthLayer === 2 ? 1.0 : e.depthLayer === 1 ? 0.76 : 0.48;
        const lightScale = (this.currentTheme.isLight ? 0.78 : 1.22) * Math.min(1.45, pBoost * (0.72 + tier * 0.26));
        e.alpha = Math.max(
          0,
          fadeIn * fadeOut * layerAlpha * (0.48 + 0.32 * Math.sin(this.elapsedTime * 2.4 + i)) * lightScale
        );
        if (style === 'petals' || style === 'mist') {
          this.particleSizes[i] = e.size * (style === 'mist' ? 2.5 : 1.85);
        } else if (style === 'embers' || style === 'sparks') {
          this.particleSizes[i] = e.size * 1.32;
        } else {
          this.particleSizes[i] = e.size * 1.15;
        }
      }

      this.particlePositions[i * 3] = e.x + (e.isBurst ? 0 : ptrOffsetX * depthParallax);
      this.particlePositions[i * 3 + 1] = e.y + (e.isBurst ? 0 : ptrOffsetY * depthParallax);
      this.particlePositions[i * 3 + 2] = 0;
      if (e.isBurst) this.particleSizes[i] = e.size;
      this.particleAlphas[i] = e.alpha;
    }

    this.particlePoints.geometry.attributes.position.needsUpdate = true;
    this.particlePoints.geometry.attributes.aSize.needsUpdate = true;
    this.particlePoints.geometry.attributes.aAlpha.needsUpdate = true;
  }

  private renderSingleFrame(): void {
    if (!this.renderer || this.disposed) return;
    this.renderer.render(this.scene, this.camera);
  }

  private scheduleNext(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      const gl = this.renderer?.getContext() as WebGL2RenderingContext | undefined;
      if (gl && typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (this.disposed) return;
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            this.timeoutId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            this.timeoutId = window.setTimeout(() => this.tick(), 65);
          }
        };
        this.timeoutId = window.setTimeout(poll, 5);
      } else {
        this.timeoutId = window.setTimeout(() => this.tick(), 65);
      }
    } else {
      this.rafId = requestAnimationFrame(() => this.tick());
    }
  }

  private startLoop(): void {
    this.lastTime = performance.now();
    this.tick();
  }

  private tick(): void {
    if (this.disposed) return;
    const now = performance.now();
    const dt = Math.min((now - this.lastTime) / 1000, 0.05);
    this.lastTime = now;

    if (!document.hidden && !this.paused) {
      this.elapsedTime += dt;
      this.heroMaterial.uniforms.uTime.value = this.elapsedTime;
      this.heroArtMaterial.uniforms.uTime.value = this.elapsedTime;
      this.proceduralMaterial.uniforms.uTime.value = this.elapsedTime;
      this.smokeMaterial.uniforms.uTime.value = this.elapsedTime;

      if (this.phase === 'intro') {
        this.syncUniformsFromAnim();
      }

      const damp = 1 - Math.exp(-7.5 * dt);
      this.smoothPointer.x += (this.targetPointer.x - this.smoothPointer.x) * damp;
      this.smoothPointer.y += (this.targetPointer.y - this.smoothPointer.y) * damp;
      this.smoothArrowPan.x += (this.arrowPan.x - this.smoothArrowPan.x) * damp;
      this.smoothArrowPan.y += (this.arrowPan.y - this.smoothArrowPan.y) * damp;

      this.heroMaterial.uniforms.uPointer.value.set(this.smoothPointer.x, this.smoothPointer.y);
      this.heroArtMaterial.uniforms.uPointer.value.set(this.smoothPointer.x, this.smoothPointer.y);
      this.proceduralMaterial.uniforms.uPointer.value.set(this.smoothPointer.x, this.smoothPointer.y);

      const maxPx = this.currentTheme.interaction.parallaxPx;
      const offsetX = (this.smoothPointer.x - 0.5) * 2 + this.smoothArrowPan.x * 0.9;
      const offsetY = (this.smoothPointer.y - 0.5) * 2 + this.smoothArrowPan.y * 0.9;
      const uvParallaxX = (Math.max(-1, Math.min(1, offsetX)) * maxPx) / Math.max(this.width, 1);
      const uvParallaxY = (Math.max(-1, Math.min(1, offsetY)) * maxPx) / Math.max(this.height, 1);

      if (!this.reducedMotion) {
        this.heroMaterial.uniforms.uParallax.value.set(uvParallaxX, uvParallaxY);
        this.heroArtMaterial.uniforms.uParallax.value.set(uvParallaxX, uvParallaxY);
        this.proceduralMaterial.uniforms.uParallax.value.set(uvParallaxX, uvParallaxY);
      } else {
        this.heroMaterial.uniforms.uParallax.value.set(0, 0);
        this.heroArtMaterial.uniforms.uParallax.value.set(0, 0);
        this.proceduralMaterial.uniforms.uParallax.value.set(0, 0);
      }

      // Adaptive FPS governor (Section 8): lowers particle density if FPS dips, recovers smoothly
      if (!this.isSoftwareGl) {
        this.fpsWindowMs += dt * 1000;
        this.fpsFrames++;
        if (this.fpsWindowMs >= 1500) {
          const avgFps = (this.fpsFrames * 1000) / this.fpsWindowMs;
          const minTarget = this.isMobileLayout ? 24 : 42;
          if (avgFps < minTarget && this.perfScale > 0.45) {
            this.perfScale = Math.max(0.45, this.perfScale - 0.15);
          } else if (avgFps > minTarget + 12 && this.perfScale < 1.0) {
            this.perfScale = Math.min(1.0, this.perfScale + 0.08);
          }
          this.fpsWindowMs = 0;
          this.fpsFrames = 0;
        }
      }

      // Smooth 20s idle cinematic camera drift (Section 6)
      const idleTarget = this.idleActive && !this.reducedMotion ? 1.0 : 0.0;
      this.smoothIdleDrift += (idleTarget - this.smoothIdleDrift) * Math.min(1, dt * 1.4);
      const driftX = Math.sin(this.elapsedTime * 0.22) * 0.012 * this.smoothIdleDrift;
      const driftY = Math.cos(this.elapsedTime * 0.18) * 0.008 * this.smoothIdleDrift;
      const driftZoom = Math.sin(this.elapsedTime * 0.15) * 0.018 * this.smoothIdleDrift;

      // Breathing cycle + idle drift synchronized through computeImagePlacement()
      const breath =
        !this.reducedMotion && this.phase === 'idle'
          ? (Math.sin((this.elapsedTime / this.currentTheme.idle.breathCycleSec) * Math.PI * 2) * 0.5 + 0.5) *
            this.currentTheme.idle.breathScaleDelta
          : 0;
      this.heroMaterial.uniforms.uBreath.value = breath;
      this.heroArtMaterial.uniforms.uBreath.value = breath;
      this.proceduralMaterial.uniforms.uBreath.value = breath;
      this.heroMaterial.uniforms.uIdleDrift.value = this.smoothIdleDrift;

      const totalScale = this.anim.cameraScale * (1.0 + breath + driftZoom);
      if (this.currentTheme.shaderMode === 0 || this.currentTheme.shaderMode === 1 || this.currentTheme.shaderMode === 3) {
        this.syncPlacementUniforms(totalScale);
        if (this.smoothIdleDrift > 0.005) {
          this.heroMaterial.uniforms.uPlacementCenter.value.x += driftX;
          this.heroMaterial.uniforms.uPlacementCenter.value.y += driftY;
          this.heroArtMaterial.uniforms.uPlacementCenter.value.x += driftX;
          this.heroArtMaterial.uniforms.uPlacementCenter.value.y += driftY;
        }
      }

      // Click ripple progression
      if (this.rippleActive) {
        this.rippleElapsed += dt;
        const p = this.rippleElapsed / 0.45;
        if (p >= 1) {
          this.rippleActive = false;
          this.heroMaterial.uniforms.uRippleProgress.value = 0;
          this.heroArtMaterial.uniforms.uRippleProgress.value = 0;
          this.proceduralMaterial.uniforms.uRippleProgress.value = 0;
        } else {
          this.heroMaterial.uniforms.uRippleProgress.value = p;
          this.heroArtMaterial.uniforms.uRippleProgress.value = p;
          this.proceduralMaterial.uniforms.uRippleProgress.value = p;
        }
      }

      // Theme A (Blue Gaze) hero eye interactions
      if (this.currentTheme.shaderMode === 0) {
        const irisPx = this.currentTheme.interaction.irisTrackPx;
        const gX = ((this.smoothPointer.x - 0.5) * 2 * irisPx) / Math.max(this.width, 1);
        const gY = ((this.smoothPointer.y - 0.5) * 2 * irisPx) / Math.max(this.height, 1);
        this.heroMaterial.uniforms.uIrisOffset.value.set(this.reducedMotion ? 0 : gX, this.reducedMotion ? 0 : gY);

        if (!this.reducedMotion && this.phase === 'idle') {
          if (!this.blinkActive && this.elapsedTime >= this.nextBlinkAt) {
            this.blinkActive = true;
            this.blinkElapsed = 0;
            this.blinkDuration = this.currentTheme.idle.blinkDurationMs / 1000;
          }
          if (this.blinkActive) {
            this.blinkElapsed += dt;
            const t = this.blinkElapsed / Math.max(this.blinkDuration, 0.08);
            if (t >= 1) {
              this.blinkActive = false;
              this.heroMaterial.uniforms.uBlink.value = 0;
              this.nextBlinkAt = this.elapsedTime + 6 + Math.random() * 3;
            } else {
              this.heroMaterial.uniforms.uBlink.value = Math.sin(t * Math.PI);
            }
          }
        }
      }

      // Theme B (Ember Coil) hero serpent interactions
      if (this.currentTheme.shaderMode === 1) {
        const lm = this.getLandmarks(this.currentTheme, this.isMobileLayout);
        const head = lm?.headCenter;
        let recoil = 0;
        if (!this.reducedMotion && head) {
          const headScreen = this.imageUvToViewportPx(head.u, 1 - head.y, this.anim.headScale);
          const pxX = this.smoothPointer.x * this.width;
          const pxY = (1 - this.smoothPointer.y) * this.height;
          const distToHead = Math.hypot(pxX - headScreen.x, pxY - headScreen.y) / Math.max(this.width, 1);
          const leanDeg =
            Math.max(-1, Math.min(1, (this.smoothPointer.x - head.u) * 2.2)) *
            this.currentTheme.interaction.headLeanDeg;
          this.heroMaterial.uniforms.uHeadLean.value = THREE.MathUtils.degToRad(leanDeg);

          if (distToHead < 0.14 && this.phase === 'idle') {
            recoil = 1 - distToHead / 0.14;
            if (distToHead < 0.095) this.triggerTongueFlick(false);
          }
        }
        const recoilScale = 1.0 - recoil * 0.01;
        this.heroMaterial.uniforms.uHeadScale.value = this.anim.headScale * recoilScale;
        this.heroMaterial.uniforms.uEyeRecoil.value = recoil;

        if (!this.reducedMotion && this.phase === 'idle') {
          if (!this.scaleSweepActive && this.elapsedTime >= this.nextScaleSweepAt) {
            this.scaleSweepActive = true;
            this.scaleSweepProgress = -0.35;
          }
          if (this.scaleSweepActive) {
            this.scaleSweepProgress += dt * 0.72;
            this.heroMaterial.uniforms.uRimSweep.value = this.scaleSweepProgress;
            if (this.scaleSweepProgress >= 1.45) {
              this.scaleSweepActive = false;
              this.nextScaleSweepAt = this.elapsedTime + this.currentTheme.idle.scaleHighlightCycleSec;
            }
          }
          if (!this.tongueActive && this.elapsedTime >= this.nextTongueAt) {
            this.triggerTongueFlick(true);
            this.nextTongueAt = this.elapsedTime + 7 + Math.random() * 3;
          }
        }

        if (this.tongueActive && lm?.tongueOrigin) {
          this.tongueElapsed += dt;
          const p = this.tongueElapsed / this.tongueDuration;
          if (p >= 1) {
            this.tongueActive = false;
            this.callbacks.onTongueUpdate?.({ visible: false, progress: 0, x: 0, y: 0, angleRad: 0, lengthPx: 0 });
          } else {
            const origin = this.imageUvToViewportPx(
              lm.tongueOrigin.u,
              1 - lm.tongueOrigin.y,
              this.anim.headScale * recoilScale
            );
            this.callbacks.onTongueUpdate?.({
              visible: true,
              progress: p,
              x: origin.x + uvParallaxX * this.width * -0.4,
              y: origin.y + uvParallaxY * this.height * 0.4,
              angleRad: lm.tongueOrigin.angleRad,
              lengthPx: lm.tongueOrigin.length * this.width,
            });
          }
        }
      }

      // Universal Hero Artworks (Mode 3): periodic rim sweep, rigid camera lean, proximity glint boost
      if (this.currentTheme.shaderMode === 3) {
        const hm = this.currentTheme.heroMotion;
        const au = this.heroArtMaterial.uniforms;

        // Rigid gimbal roll toward cursor (zero line distortion!)
        const targetTiltRad =
          !this.reducedMotion && hm?.tiltDeg
            ? THREE.MathUtils.degToRad((this.smoothPointer.x - 0.5) * 2 * hm.tiltDeg)
            : 0;
        this.smoothCameraTilt += (targetTiltRad - this.smoothCameraTilt) * damp;
        au.uCameraTilt.value = this.smoothCameraTilt;

        // Pointer proximity brighten near focal glint (eyes / headlights / visor / cockpit)
        let targetBoost = 0;
        if (!this.reducedMotion && hm && this.phase === 'idle') {
          const baseS = hm.cropZoom ?? (hm.tiltDeg ? 1.02 : 1.0);
          const p0 = this.imageUvToViewportPx(hm.glintX, 1 - hm.glintY, baseS);
          const pxX = this.smoothPointer.x * this.width;
          const pxY = (1 - this.smoothPointer.y) * this.height;
          let minD = Math.hypot(pxX - p0.x, pxY - p0.y) / Math.max(this.width, 1);
          if (hm.glint2X !== undefined && hm.glint2Y !== undefined) {
            const p1 = this.imageUvToViewportPx(hm.glint2X, 1 - hm.glint2Y, baseS);
            minD = Math.min(minD, Math.hypot(pxX - p1.x, pxY - p1.y) / Math.max(this.width, 1));
          }
          if (minD < 0.22) {
            targetBoost = 1 - minD / 0.22;
          }
        }
        this.smoothFocusBoost += (targetBoost - this.smoothFocusBoost) * damp;
        au.uFocusBoost.value = this.smoothFocusBoost;

        // Subtle iris gaze tracking & physical blinking (eyelids or mechanical shutter)
        const hasEyes = Boolean(hm?.eyes && hm.eyes.length > 0);
        if (hasEyes && !this.reducedMotion) {
          const irisPx = 6.5;
          const gX = ((this.smoothPointer.x - 0.5) * 2 * irisPx) / Math.max(this.width, 1);
          const gY = ((this.smoothPointer.y - 0.5) * 2 * irisPx) / Math.max(this.height, 1);
          au.uIrisOffset.value.set(gX, gY);

          if (this.phase === 'idle') {
            if (!this.mode3BlinkActive && this.elapsedTime >= this.nextMode3BlinkAt) {
              this.mode3BlinkActive = true;
              this.mode3BlinkElapsed = 0;
              this.mode3BlinkDuration = hm?.mechanicalShutter ? 0.24 : 0.17;
            }
            if (this.mode3BlinkActive) {
              this.mode3BlinkElapsed += dt;
              const t = this.mode3BlinkElapsed / Math.max(this.mode3BlinkDuration, 0.08);
              if (t >= 1) {
                this.mode3BlinkActive = false;
                au.uBlink.value = 0;
                const baseInt = hm?.blinkIntervalSec ?? 6.0;
                this.nextMode3BlinkAt = this.elapsedTime + Math.max(3.6, baseInt - 1.0 + Math.random() * 2.4);
              } else {
                au.uBlink.value = Math.sin(t * Math.PI);
              }
            }
          }
        } else {
          au.uIrisOffset.value.set(0, 0);
          au.uBlink.value = 0;
        }

        // Dramatic subtle periodic storm lightning flash (respects <3Hz flash safety)
        if (hm?.lightningFlash && !this.reducedMotion && this.phase === 'idle') {
          if (!this.lightningActive && this.elapsedTime >= this.nextLightningAt) {
            this.lightningActive = true;
            this.lightningElapsed = 0;
            this.lightningDuration = 0.48;
          }
          if (this.lightningActive) {
            this.lightningElapsed += dt;
            const lt = this.lightningElapsed / this.lightningDuration;
            if (lt >= 1) {
              this.lightningActive = false;
              au.uLightning.value = 0;
              this.nextLightningAt = this.elapsedTime + 6.5 + Math.random() * 4.5;
            } else {
              // Crisp primary flash + gentle secondary rumble echo
              const p1 = Math.exp(-Math.pow((lt - 0.18) / 0.09, 2));
              const p2 = 0.55 * Math.exp(-Math.pow((lt - 0.54) / 0.14, 2));
              au.uLightning.value = Math.min(1, p1 + p2);
            }
          }
        } else {
          au.uLightning.value = 0;
        }

        // Periodic traveling studio/contour rim-light sweep during idle
        if (!this.reducedMotion && this.phase === 'idle') {
          const interval = hm?.sweepIntervalSec ?? 5.8;
          if (!this.heroSweepActive && this.elapsedTime >= this.nextHeroSweepAt) {
            this.heroSweepActive = true;
            this.heroSweepProgress = -0.36;
          }
          if (this.heroSweepActive) {
            const speed = hm?.archetype === 'landscape' ? 0.56 : 0.88;
            this.heroSweepProgress += dt * speed;
            au.uRimSweep.value = this.heroSweepProgress;
            // Smooth fade-in and fade-out envelope so sweep enters gracefully
            const env =
              this.heroSweepProgress < -0.1
                ? Math.max(0, (this.heroSweepProgress + 0.36) / 0.26)
                : this.heroSweepProgress > 1.15
                  ? Math.max(0, (1.45 - this.heroSweepProgress) / 0.30)
                  : 1.0;
            au.uRimIntensity.value = env * (hm?.archetype === 'landscape' ? 0.72 : 1.0);
            if (this.heroSweepProgress >= 1.45) {
              this.heroSweepActive = false;
              au.uRimIntensity.value = 0;
              this.nextHeroSweepAt = this.elapsedTime + interval;
            }
          }
        }
      }

      // Update active atmospheric particle layer
      const pStyle = this.getActiveParticleStyle();
      if (pStyle === 'rain') {
        this.updateRain(dt);
      } else {
        this.updateSoftParticles(dt, pStyle);
      }

      this.renderSingleFrame();
    }

    this.scheduleNext();
  }

  public dispose(): void {
    this.disposed = true;
    this.introTl?.kill();
    cancelAnimationFrame(this.rafId);
    window.clearTimeout(this.timeoutId);

    if (this.activeTexture) this.activeTexture.dispose();
    const currentMap = this.heroMaterial.uniforms.uMap.value as THREE.Texture | null;
    if (currentMap && currentMap !== this.activeTexture) currentMap.dispose();

    this.heroMesh.geometry.dispose();
    this.heroMaterial.dispose();
    this.heroArtMaterial.dispose();
    this.proceduralMaterial.dispose();
    this.smokeMaterial.dispose();
    this.rainLines.geometry.dispose();
    this.rainMaterial.dispose();
    this.particlePoints.geometry.dispose();
    this.particleMaterial.dispose();

    if (this.renderer) {
      this.renderer.dispose();
      const canvas = this.renderer.domElement;
      if (canvas.parentElement === this.container) {
        this.container.removeChild(canvas);
      }
    }
  }
}
