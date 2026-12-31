import { DISPLAY_DEFAULTS } from '../config/settings.js';
import { FilmGrainShader, GodRaysShader } from './Shaders.js';

const THREE = window.THREE;

export class PostProcessing {
  constructor(scene, camera, renderer, highDetail = true) {
    this.scene = scene;
    this.camera = camera;
    this.renderer = renderer;
    this.highDetail = highDetail;

    this.composer = null;
    this.godRaysPass = null;
    this.bloomPass = null;
    this.grainPass = null;
    this._sunWorld = new THREE.Vector3();
    this._bloomStrength = 0.07;
    this._godRaysExposure = 0.05;
    this._godRaysTint = [0.80, 0.89, 0.89];
    this._gradeStrength = 0.0;
    this._newMoonStrength = 0.0;
    this._twilightStrength = 1.0;
    this._grainAmount = 0.014;
    this._displaySettings = { ...DISPLAY_DEFAULTS };

    this.init();
  }

  supportsDepthTexture() {
    return Boolean(
      this.renderer.capabilities.isWebGL2 ||
      this.renderer.extensions.get('WEBGL_depth_texture')
    );
  }

  buildComposer(width, height) {
    const hasDepth = this.supportsDepthTexture();
    const renderTarget = new THREE.WebGLRenderTarget(width, height, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat
    });
    if (hasDepth) {
      renderTarget.depthTexture = new THREE.DepthTexture(width, height);
      renderTarget.depthTexture.type = THREE.UnsignedIntType;
    }

    this.composer = new THREE.EffectComposer(this.renderer, renderTarget);
    this.composer.renderTarget1.depthTexture = null;
    this.composer.addPass(new THREE.RenderPass(this.scene, this.camera));

    if (hasDepth) {
      this.godRaysPass = new THREE.ShaderPass(GodRaysShader);
      this.godRaysPass.uniforms.tDepth.value = renderTarget.depthTexture;
      this.godRaysPass.uniforms.uCameraNear.value = this.camera.near;
      this.godRaysPass.uniforms.uCameraFar.value = this.camera.far;
      if (this.godRaysPass.uniforms.uTint) {
        this.godRaysPass.uniforms.uTint.value.set(...this._godRaysTint);
      }
      this.godRaysPass.enabled = this.highDetail;
      this.composer.addPass(this.godRaysPass);
    } else {
      this.godRaysPass = null;
    }

    this.bloomPass = new THREE.UnrealBloomPass(
      new THREE.Vector2(width, height), this._bloomStrength, 0.65, 0.86
    );
    this.bloomPass.enabled = this.highDetail;
    this.composer.addPass(this.bloomPass);

    this.grainPass = new THREE.ShaderPass(FilmGrainShader);
    if (this.grainPass.uniforms.uGradeStrength) {
      this.grainPass.uniforms.uGradeStrength.value = this._gradeStrength;
    }
    if (this.grainPass.uniforms.uNewMoonStrength) {
      this.grainPass.uniforms.uNewMoonStrength.value = this._newMoonStrength;
    }
    if (this.grainPass.uniforms.uTwilightStrength) {
      this.grainPass.uniforms.uTwilightStrength.value = this._twilightStrength;
    }
    if (this.grainPass.uniforms.uGrainAmount) {
      this.grainPass.uniforms.uGrainAmount.value = this._grainAmount;
    }
    this._applyDisplayUniforms();
    this.composer.addPass(this.grainPass);
  }

  _applyDisplayUniforms() {
    if (!this.grainPass || !this.grainPass.uniforms) return;
    const u = this.grainPass.uniforms;
    const d = this._displaySettings;
    if (u.uDisplayBrightness) u.uDisplayBrightness.value = d.brightness;
    if (u.uDisplayContrast) u.uDisplayContrast.value = d.contrast;
    if (u.uDisplaySaturation) u.uDisplaySaturation.value = d.saturation;
    if (u.uDisplayShadows) u.uDisplayShadows.value = d.shadows;
    if (u.uDisplayHighlights) u.uDisplayHighlights.value = d.highlights;
  }

  setDisplaySettings(settings = {}) {
    this._displaySettings = {
      ...DISPLAY_DEFAULTS,
      ...this._displaySettings,
      ...settings
    };
    this._applyDisplayUniforms();
  }

  init() {
    const dpr = this.renderer.getPixelRatio();
    const rtWidth = Math.max(1, Math.floor(innerWidth * dpr));
    const rtHeight = Math.max(1, Math.floor(innerHeight * dpr));
    this.buildComposer(rtWidth, rtHeight);
  }

  setQuality(highDetail) {
    this.highDetail = highDetail;
    if (this.bloomPass) this.bloomPass.enabled = this.highDetail;
    if (this.godRaysPass) this.godRaysPass.enabled = this.highDetail;
    this.resize();
  }

  /* ==========================================================================
     FIXED QUALITY TOGGLE — recreates depth texture after composer.setSize()
     so the god-rays depth mask stays valid
     ========================================================================== */
  resize() {
    const dpr = this.renderer.getPixelRatio();
    const w = Math.max(1, Math.floor(innerWidth * dpr));
    const h = Math.max(1, Math.floor(innerHeight * dpr));

    if (this.composer) {
      this.composer.renderTarget1.dispose();
      this.composer.renderTarget2.dispose();
    }
    this.buildComposer(w, h);
  }

  setEnvironmentTuning({
    bloomStrength = 0.07,
    godRaysExposure = 0.05,
    godRaysTint = [0.80, 0.89, 0.89],
    cameraFar = 56,
    gradeStrength = 0.0,
    newMoonStrength = 0.0,
    twilightStrength = 0.0,
    grainAmount = 0.014
  } = {}) {
    this._bloomStrength = bloomStrength;
    this._godRaysExposure = godRaysExposure;
    this._godRaysTint = godRaysTint;
    this._gradeStrength = gradeStrength;
    this._newMoonStrength = newMoonStrength;
    this._twilightStrength = twilightStrength;
    this._grainAmount = grainAmount;
    if (this.bloomPass) {
      this.bloomPass.strength = bloomStrength;
    }
    if (this.godRaysPass) {
      this.godRaysPass.uniforms.uCameraFar.value = cameraFar;
      if (this.godRaysPass.uniforms.uTint) {
        this.godRaysPass.uniforms.uTint.value.set(...godRaysTint);
      }
    }
    if (this.grainPass && this.grainPass.uniforms) {
      if (this.grainPass.uniforms.uGradeStrength) {
        this.grainPass.uniforms.uGradeStrength.value = gradeStrength;
      }
      if (this.grainPass.uniforms.uNewMoonStrength) {
        this.grainPass.uniforms.uNewMoonStrength.value = newMoonStrength;
      }
      if (this.grainPass.uniforms.uTwilightStrength) {
        this.grainPass.uniforms.uTwilightStrength.value = twilightStrength;
      }
      if (this.grainPass.uniforms.uGrainAmount) {
        this.grainPass.uniforms.uGrainAmount.value = grainAmount;
      }
    }
  }

  update(playerPos, elapsed) {
    // God-ray sun position + smooth off-screen guard
    if (this.godRaysPass) {
      const sunWorld = this._sunWorld.set(
        playerPos.x + 10, (playerPos.y || 0) + 26, playerPos.z - 14
      );
      sunWorld.project(this.camera);
      const visibility = THREE.MathUtils.smoothstep(-sunWorld.z, -1.1, -0.8);
      this.godRaysPass.uniforms.uExposure.value = this._godRaysExposure * visibility;
      this.godRaysPass.uniforms.uSunScreenPos.value.set(
        sunWorld.x * 0.5 + 0.5,
        sunWorld.y * 0.5 + 0.5
      );
    }

    if (this.grainPass) {
      this.grainPass.uniforms.uTime.value = elapsed;
    }
  }

  render() {
    this.composer.render();
  }
}
