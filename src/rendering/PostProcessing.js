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

    this.init();
  }

  init() {
    const dpr = this.renderer.getPixelRatio();
    const rtWidth = Math.floor(innerWidth * dpr);
    const rtHeight = Math.floor(innerHeight * dpr);

    const renderTarget = new THREE.WebGLRenderTarget(rtWidth, rtHeight, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat
    });
    renderTarget.depthTexture = new THREE.DepthTexture(rtWidth, rtHeight);
    renderTarget.depthTexture.type = THREE.UnsignedIntType;

    this.composer = new THREE.EffectComposer(this.renderer, renderTarget);
    this.composer.renderTarget1.depthTexture = null;
    this.composer.addPass(new THREE.RenderPass(this.scene, this.camera));

    this.godRaysPass = new THREE.ShaderPass(GodRaysShader);
    this.godRaysPass.uniforms.tDepth.value = renderTarget.depthTexture;
    this.godRaysPass.uniforms.uCameraNear.value = this.camera.near;
    this.godRaysPass.uniforms.uCameraFar.value = this.camera.far;
    this.composer.addPass(this.godRaysPass);

    this.bloomPass = new THREE.UnrealBloomPass(
      new THREE.Vector2(rtWidth, rtHeight), 0.24, 0.8, 0.82
    );
    this.composer.addPass(this.bloomPass);

    this.grainPass = new THREE.ShaderPass(FilmGrainShader);
    this.composer.addPass(this.grainPass);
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
    const w = Math.floor(innerWidth * dpr);
    const h = Math.floor(innerHeight * dpr);

    // Nuke the entire composer — this is the only reliable way to reset
    // the depth attachment cache that three.js keeps per render target
    if (this.composer) {
      this.composer.renderTarget1.dispose();
      this.composer.renderTarget2.dispose();
    }
    const newRT = new THREE.WebGLRenderTarget(w, h, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat
    });
    // UnsignedIntType (24-bit) is universally supported; UnsignedShortType
    // can silently fail to attach on some drivers, producing incomplete FBOs
    newRT.depthTexture = new THREE.DepthTexture(w, h);
    newRT.depthTexture.type = THREE.UnsignedIntType;

    this.composer = new THREE.EffectComposer(this.renderer, newRT);
    this.composer.renderTarget1.depthTexture = null;
    this.composer.addPass(new THREE.RenderPass(this.scene, this.camera));

    this.godRaysPass = new THREE.ShaderPass(GodRaysShader);
    this.godRaysPass.uniforms.tDepth.value = newRT.depthTexture;
    this.godRaysPass.uniforms.uCameraNear.value = this.camera.near;
    this.godRaysPass.uniforms.uCameraFar.value = this.camera.far;
    this.godRaysPass.enabled = this.highDetail;
    this.composer.addPass(this.godRaysPass);

    this.bloomPass = new THREE.UnrealBloomPass(
      new THREE.Vector2(w, h), 0.24, 0.8, 0.82
    );
    this.bloomPass.enabled = this.highDetail;
    this.composer.addPass(this.bloomPass);

    this.grainPass = new THREE.ShaderPass(FilmGrainShader);
    this.composer.addPass(this.grainPass);
  }

  update(playerPos, elapsed) {
    // God-ray sun position + smooth off-screen guard
    if (this.godRaysPass) {
      const sunWorld = new THREE.Vector3(
        playerPos.x + 10, 26, playerPos.z - 14
      );
      sunWorld.project(this.camera);
      const visibility = THREE.MathUtils.smoothstep(-sunWorld.z, -1.1, -0.8);
      this.godRaysPass.uniforms.uExposure.value = 0.28 * visibility;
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
