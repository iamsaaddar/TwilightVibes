import { MOOD_PRESETS } from '../config/moods.js';
import { SIMULATION_DEFAULTS } from '../config/settings.js';
import { ForestAudioEngine } from '../audio/ForestAudioEngine.js';
import { InputController } from '../controls/InputController.js';
import { EnvironmentBuilder } from '../environment/EnvironmentBuilder.js';
import { Lighting } from '../rendering/Lighting.js';
import { PostProcessing } from '../rendering/PostProcessing.js';
import { PlayerController } from './PlayerController.js';
import { SceneManager } from './SceneManager.js';

export class ForestSimulation {
  constructor(hud = null) {
    this.container = document.getElementById('canvas-container');
    this.hud = hud;
    this.audio = new ForestAudioEngine();
    this.ready = false;

    this.highDetail = SIMULATION_DEFAULTS.highDetail;
    this.currentMood = SIMULATION_DEFAULTS.currentMood;

    this.sceneManager = new SceneManager(this.container, this.currentMood);
    this.lighting = new Lighting(this.sceneManager.scene, this.currentMood);
    this.input = new InputController();
    this.player = new PlayerController(this.sceneManager.camera, this.input, this.audio);

    this.environment = null;
    this.postProcessing = null;

    this.sceneManager.loadAssets(this.hud).then(() => {
      this.environment = new EnvironmentBuilder(
        this.sceneManager.scene,
        this.sceneManager.renderer,
        this.sceneManager.textures,
        this.currentMood
      );
      this.environment.build();

      this.postProcessing = new PostProcessing(
        this.sceneManager.scene,
        this.sceneManager.camera,
        this.sceneManager.renderer,
        this.highDetail
      );

      this.input.bind(
        this.sceneManager.renderer.domElement,
        () => (this.hud ? this.hud.toggle() : window.toggleHUD && window.toggleHUD())
      );
      this.sceneManager.bindResize(() => this.postProcessing.resize());

      this.ready = true;
      this.environment.updateInstances(0, this.highDetail);
      window.dispatchEvent(new Event('forest-ready'));
    });
  }

  get camera() {
    return this.sceneManager.camera;
  }

  get scene() {
    return this.sceneManager.scene;
  }

  get renderer() {
    return this.sceneManager.renderer;
  }

  get isWalking() {
    return this.player.isWalking;
  }

  set isWalking(val) {
    this.player.isWalking = val;
  }

  get isAutoWalk() {
    return this.player.isAutoWalk;
  }

  set isAutoWalk(val) {
    this.player.isAutoWalk = val;
  }

  get walkSpeed() {
    return this.player.walkSpeed;
  }

  set walkSpeed(val) {
    this.player.walkSpeed = val;
  }

  setMood(key) {
    if (!MOOD_PRESETS[key]) return;
    this.currentMood = key;
    const m = MOOD_PRESETS[key];
    this.sceneManager.applyMood(m);
    this.lighting.applyMood(m);
    if (this.environment) this.environment.setMood(m);
    if (this.hud) this.hud.setStatusSubtitle(m.label);
    else {
      const el = document.getElementById('status-subtitle');
      if (el) el.textContent = m.label;
    }
  }

  toggleQuality() {
    this.highDetail = !this.highDetail;
    this.lighting.setCastShadow(this.highDetail);
    this.sceneManager.setQualityPixelRatio(this.highDetail);
    if (this.postProcessing) this.postProcessing.setQuality(this.highDetail);
    if (this.hud) this.hud.setQualityLabel(this.highDetail);
    else {
      const el = document.getElementById('quality-label');
      if (el) el.textContent = this.highDetail ? 'High' : 'Perf';
    }
  }

  update(dt, elapsed) {
    if (!this.ready) return;

    this.environment.updateWind(elapsed);
    this.player.update(dt, elapsed);
    this.lighting.updatePosition(this.player.playerPos);
    this.environment.update(
      this.player.playerPos,
      this.sceneManager.camera.position,
      dt,
      elapsed,
      this.highDetail
    );
    this.postProcessing.update(this.player.playerPos, elapsed);
    this.postProcessing.render();
  }
}
