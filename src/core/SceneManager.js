import { ASSETS } from '../config/assets.js';
import { MOOD_PRESETS } from '../config/moods.js';
import { CAMERA_SETTINGS, RENDER_SETTINGS } from '../config/settings.js';
import { createNeedleSprayTextures } from '../environment/Vegetation.js';

const THREE = window.THREE;

export class SceneManager {
  constructor(container, initialMoodKey) {
    this.container = container;
    this.textures = {};
    this.webglSupported = false;
    this.webglError = null;
    this.renderer = null;

    this.scene = new THREE.Scene();
    const mood = MOOD_PRESETS[initialMoodKey];
    this.scene.background = new THREE.Color(mood.sky);
    this.scene.fog = new THREE.FogExp2(mood.fog, mood.fogDensity);

    this.camera = new THREE.PerspectiveCamera(
      CAMERA_SETTINGS.fov,
      innerWidth / innerHeight,
      CAMERA_SETTINGS.near,
      CAMERA_SETTINGS.far
    );

    this.renderer = this.createRenderer();
    if (this.renderer) {
      this.webglSupported = true;
      this.renderer.setSize(innerWidth, innerHeight);
      this.renderer.setPixelRatio(Math.min(devicePixelRatio, RENDER_SETTINGS.maxPixelRatio));
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = RENDER_SETTINGS.toneMappingExposure;
      this.renderer.outputEncoding = THREE.sRGBEncoding;
      if (this.container) {
        this.container.appendChild(this.renderer.domElement);
      }
    }
  }

  createRenderer() {
    const attempts = [
      { type: 'webgl2', attrs: { antialias: true, powerPreference: 'high-performance', alpha: false, depth: true, stencil: true } },
      { type: 'webgl2', attrs: { antialias: false, powerPreference: 'default', alpha: false, depth: true, stencil: true } },
      { type: 'webgl', attrs: { antialias: true, powerPreference: 'high-performance', alpha: false, depth: true, stencil: true } },
      { type: 'webgl', attrs: { antialias: false, powerPreference: 'default', alpha: false, depth: true, stencil: true } },
      { type: 'experimental-webgl', attrs: { antialias: false, alpha: false, depth: true, stencil: true } },
      { type: 'webgl2', attrs: { antialias: false, failIfMajorPerformanceCaveat: false } },
      { type: 'webgl', attrs: { antialias: false, failIfMajorPerformanceCaveat: false } }
    ];

    for (const attempt of attempts) {
      const canvas = document.createElement('canvas');
      let context = null;
      try {
        context = canvas.getContext(attempt.type, attempt.attrs);
      } catch {
        context = null;
      }
      if (!context || (typeof context.isContextLost === 'function' && context.isContextLost())) {
        continue;
      }

      try {
        const renderer = new THREE.WebGLRenderer({
          canvas,
          context,
          antialias: Boolean(attempt.attrs.antialias),
          powerPreference: attempt.attrs.powerPreference || 'default'
        });
        canvas.addEventListener('webglcontextlost', (event) => {
          event.preventDefault();
        });
        return renderer;
      } catch (err) {
        this.webglError = err instanceof Error ? err.message : String(err);
      }
    }

    if (!this.webglError) {
      this.webglError = 'WebGL context is unavailable in this browser or GPU environment.';
    }
    return null;
  }

  async loadAssets(hud = null) {
    if (!this.renderer) {
      if (hud) {
        hud.setLoadingProgress(0, 'WebGL is unavailable in this browser/GPU environment.');
      }
      return false;
    }

    const tl = new THREE.TextureLoader();
    tl.setCrossOrigin('anonymous');
    const load = (url, srgb = false) => new Promise((res, rej) => {
      tl.load(url, tex => {
        if (srgb) tex.encoding = THREE.sRGBEncoding;
        tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
        tex.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
        res(tex);
      }, undefined, rej);
    });

    const bar = document.getElementById('loading-bar');
    const label = document.getElementById('loading-label');
    const steps = [
      ['bark-map', ASSETS.bark.map, true],
      ['bark-nor', ASSETS.bark.normalMap],
      ['bark-rough', ASSETS.bark.roughnessMap],
      ['ground-map', ASSETS.ground.map, true],
      ['ground-nor', ASSETS.ground.normalMap],
      ['ground-rough', ASSETS.ground.roughnessMap],
      ['ground-height', ASSETS.ground.heightMap],
      ['fir-map', ASSETS.firTwig.map, true],
      ['fir-alpha', ASSETS.firTwig.alpha],
      ['fern-map', ASSETS.fern.map, true],
      ['fern-alpha', ASSETS.fern.alpha],
      ['rock-map', ASSETS.rock.map, true],
      ['rock-nor', ASSETS.rock.normalMap],
      ['rock-rough', ASSETS.rock.roughnessMap]
    ];

    let completed = 0;
    const total = steps.length;
    const concurrency = 6;
    let cursor = 0;

    const worker = async () => {
      while (cursor < total) {
        const idx = cursor++;
        const [key, url, srgb] = steps[idx];
        const msg = `Loading ${key}… (${completed + 1}/${total})`;
        if (hud) hud.setLoadingProgress(undefined, msg);
        else if (label) label.textContent = msg;

        this.textures[key] = await load(url, srgb);
        completed++;
        const pct = Math.round((completed / total) * 100);
        if (hud) hud.setLoadingProgress(pct, `Loaded ${key} (${completed}/${total})`);
        else {
          if (bar) bar.style.width = `${pct}%`;
          if (label) label.textContent = `Loaded ${key} (${completed}/${total})`;
        }
      }
    };

    await Promise.all(Array.from({ length: concurrency }, () => worker()));

    const crownTex = createNeedleSprayTextures();
    this.textures['crown-map'] = crownTex.map;
    this.textures['crown-alpha'] = crownTex.alpha;

    if (typeof fetch === 'function') {
      try {
        const res = await fetch('/assets/audio/forest.mp3');
        if (res.ok) {
          this.textures['forest-audio'] = await res.arrayBuffer();
        }
      } catch {
        // Handled lazily by ForestAudioEngine if network fetch deferred
      }
    }

    if (hud) hud.setLoadingProgress(100, 'Assets ready');
    else if (label) label.textContent = 'Assets ready';
    return true;
  }

  applyMood(mood) {
    this.scene.background.setHex(mood.sky);
    this.scene.fog.color.setHex(mood.fog);
    this.scene.fog.density = mood.fogDensity;
  }

  setQualityPixelRatio(highDetail) {
    if (!this.renderer) return;
    this.renderer.setPixelRatio(
      highDetail ? Math.min(devicePixelRatio, RENDER_SETTINGS.maxPixelRatio) : RENDER_SETTINGS.perfPixelRatio
    );
  }

  bindResize(onAfterResize) {
    if (!this.renderer) return;
    addEventListener('resize', () => {
      this.camera.aspect = innerWidth / innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(innerWidth, innerHeight);
      if (onAfterResize) onAfterResize();
    });
  }
}
