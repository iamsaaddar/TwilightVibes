import { ASSETS } from '../config/assets.js';
import { MOOD_PRESETS } from '../config/moods.js';
import { CAMERA_SETTINGS, RENDER_SETTINGS } from '../config/settings.js';

const THREE = window.THREE;

export class SceneManager {
  constructor(container, initialMoodKey) {
    this.container = container;
    this.textures = {};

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

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setSize(innerWidth, innerHeight);
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, RENDER_SETTINGS.maxPixelRatio));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = RENDER_SETTINGS.toneMappingExposure;
    this.renderer.outputEncoding = THREE.sRGBEncoding;
    this.container.appendChild(this.renderer.domElement);
  }

  async loadAssets(hud = null) {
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
      ['fern-alpha', ASSETS.fern.alpha]
    ];

    for (let i = 0; i < steps.length; i++) {
      const [key, url, srgb] = steps[i];
      const msg = `Loading ${key}… (${i + 1}/${steps.length})`;
      if (hud) hud.setLoadingProgress(undefined, msg);
      else if (label) label.textContent = msg;
      this.textures[key] = await load(url, srgb);
      const pct = Math.round(((i + 1) / steps.length) * 100);
      if (hud) hud.setLoadingProgress(pct);
      else if (bar) bar.style.width = `${pct}%`;
    }

    if (hud) hud.setLoadingProgress(100, 'Assets ready');
    else if (label) label.textContent = 'Assets ready';
  }

  applyMood(mood) {
    this.scene.background.setHex(mood.sky);
    this.scene.fog.color.setHex(mood.fog);
    this.scene.fog.density = mood.fogDensity;
  }

  setQualityPixelRatio(highDetail) {
    this.renderer.setPixelRatio(
      highDetail ? Math.min(devicePixelRatio, RENDER_SETTINGS.maxPixelRatio) : RENDER_SETTINGS.perfPixelRatio
    );
  }

  bindResize(onAfterResize) {
    addEventListener('resize', () => {
      this.camera.aspect = innerWidth / innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(innerWidth, innerHeight);
      if (onAfterResize) onAfterResize();
    });
  }
}
