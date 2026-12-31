import { MOOD_PRESETS } from '../config/moods.js';
import {
  CAMERA_SETTINGS,
  DISPLAY_DEFAULTS,
  DISPLAY_LIMITS,
  DISPLAY_STORAGE_KEY,
  SIMULATION_DEFAULTS
} from '../config/settings.js';
import { ForestAudioEngine } from '../audio/ForestAudioEngine.js';
import { InputController } from '../controls/InputController.js';
import { JUNCTION_X, JUNCTION_Z, PLAZA_CENTER_Z } from '../environment/forest/ForestRoutes.js';
import { getTrailCenterX } from '../environment/Trails.js';
import { Lighting } from '../rendering/Lighting.js';
import { PostProcessing } from '../rendering/PostProcessing.js';
import { EnvironmentManager } from '../world/EnvironmentManager.js';
import { JourneyProgress } from '../world/JourneyProgress.js';
import {
  LONELY_ROAD_HOUSE_VIEW_S,
  LONELY_ROAD_YARD_ORIGIN
} from '../environment/journeys/LonelyRoadSpec.js';
import { PlayerController } from './PlayerController.js';
import { SceneManager } from './SceneManager.js';

export class ForestSimulation {
  constructor(hud = null) {
    this.container = document.getElementById('canvas-container');
    this.hud = hud;
    this.audio = new ForestAudioEngine();
    this.ready = false;
    this.awaitingStartMenu = Boolean(
      typeof document !== 'undefined' && document.getElementById('welcome-overlay')
    );

    this.highDetail = SIMULATION_DEFAULTS.highDetail;
    this.currentMood = SIMULATION_DEFAULTS.currentMood;
    this.displaySettings = this._loadDisplaySettings();

    this.sceneManager = new SceneManager(this.container, this.currentMood);
    this.lighting = new Lighting(this.sceneManager.scene, this.currentMood);
    this.input = new InputController();
    this.player = new PlayerController(this.sceneManager.camera, this.input, this.audio);
    this.journey = new JourneyProgress();
    this.journey.reset(this.player.playerPos);

    this.envManager = null;
    this.postProcessing = null;
    this.webglSupported = this.sceneManager.webglSupported;

    if (!this.webglSupported) {
      if (this.hud && typeof this.hud.setErrorState === 'function') {
        this.hud.setErrorState(
          this.sceneManager.webglError || 'WebGL is unavailable in this browser.'
        );
      } else {
        const label = document.getElementById('loading-label');
        const btn = document.getElementById('start-btn');
        if (label) label.textContent = 'WebGL is unavailable in this browser or GPU context.';
        if (btn) btn.textContent = 'WebGL Unavailable';
      }
      return;
    }

    this.sceneManager.loadAssets(this.hud).then(async (ok) => {
      if (!ok || !this.sceneManager.renderer) return;

      this.envManager = new EnvironmentManager({
        scene: this.sceneManager.scene,
        renderer: this.sceneManager.renderer,
        textures: this.sceneManager.textures,
        camera: this.sceneManager.camera,
        player: this.player,
        input: this.input,
        lighting: this.lighting,
        hud: this.hud,
        getMoodKey: () => this.currentMood,
        onEnvironmentActivated: (env) => {
          this._applyActiveEnvironmentVisuals(this.currentMood);
          if (this.audio && env) {
            if (
              env.id === 'la-push' &&
              this.sceneManager &&
              this.sceneManager.textures &&
              this.sceneManager.textures['lapush-waves-audio'] &&
              typeof this.audio.setOceanAudioData === 'function'
            ) {
              this.audio.setOceanAudioData(this.sceneManager.textures['lapush-waves-audio']);
            }
            if (
              env.id === 'meadow' &&
              this.sceneManager &&
              this.sceneManager.textures &&
              this.sceneManager.textures['meadow-audio'] &&
              typeof this.audio.setMeadowAudioData === 'function'
            ) {
              this.audio.setMeadowAudioData(this.sceneManager.textures['meadow-audio']);
            }
            this.audio.setEnvironmentProfile(env.id);
            if (typeof this.audio.setMood === 'function' && MOOD_PRESETS[this.currentMood]) {
              this.audio.setMood(MOOD_PRESETS[this.currentMood]);
            }
          }
        },
        onTransformationGate: (portal) => {
          if (!this.envManager) return;
          if (this.hud && typeof this.hud.showTransformationGate === 'function') {
            this.hud.showTransformationGate(
              portal,
              () => this.envManager && this.envManager.confirmTransformationGate(this.highDetail)
            );
            this.envManager.prepareGateDestination(portal, (pct, label) => {
              if (this.hud && typeof this.hud.setTransformationProgress === 'function') {
                this.hud.setTransformationProgress(pct, label);
              }
            }).then(() => {
              if (this.hud && typeof this.hud.setTransformationReady === 'function') {
                this.hud.setTransformationReady(portal);
              }
            }).catch((err) => {
              const msg = err instanceof Error ? err.message : 'Failed to load destination textures.';
              if (this.hud && typeof this.hud.setTransformationError === 'function') {
                this.hud.setTransformationError(msg);
              }
            });
          } else {
            this.envManager.prepareGateDestination(portal).then(() => {
              this.envManager.confirmTransformationGate(this.highDetail);
            });
          }
        }
      });

      if (
        this.audio &&
        this.sceneManager &&
        this.sceneManager.textures &&
        this.sceneManager.textures['forest-audio'] &&
        typeof this.audio.setForestAudioData === 'function'
      ) {
        this.audio.setForestAudioData(this.sceneManager.textures['forest-audio']);
      }
      await this.envManager.initializeDefault('forest', this.highDetail);
      this.journey.reset(this.player.playerPos);
      if (this.awaitingStartMenu) {
        this.player.setMovementLocked(true);
      }

      this.postProcessing = new PostProcessing(
        this.sceneManager.scene,
        this.sceneManager.camera,
        this.sceneManager.renderer,
        this.highDetail
      );
      this.postProcessing.setDisplaySettings(this.displaySettings);
      this._applyActiveEnvironmentVisuals(this.currentMood);

      this.input.bind(
        this.sceneManager.renderer.domElement,
        () => (this.hud ? this.hud.toggle() : window.toggleHUD && window.toggleHUD()),
        () => this.skipToJunction(),
        () => this.hud && typeof this.hud.toggleDisplayPanel === 'function' && this.hud.toggleDisplayPanel(),
        () => this.hud && typeof this.hud.closeDisplayPanel === 'function' && this.hud.closeDisplayPanel()
      );
      this.sceneManager.bindResize(() => this.postProcessing.resize());

      this.ready = true;
      window.skipToJunction = () => this.skipToJunction();
      window.skipToMountainEnd = () => this.skipToMountainEnd();
      window.skipToDownhillPath = () => this.skipToDownhillPath();
      window.skipToRavineEnd = () => this.skipToRavineEnd();
      window.skipToLonelyRoad = () => this.skipToLonelyRoad();
      window.skipToMeadow = () => this.skipToMeadow();
      window.skipToLaPush = () => this.skipToLaPush();
      window.skipToBellaHouse = () => this.skipToBellaHouse();
      window.dispatchEvent(new Event('forest-ready'));
    }).catch((err) => {
      const msg = err instanceof Error ? err.message : 'Failed to load forest assets.';
      if (this.hud && typeof this.hud.setErrorState === 'function') {
        this.hud.setErrorState(`Asset error: ${msg}`);
      }
    });
  }

  get environment() {
    return this.envManager ? this.envManager.activeEnv : null;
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

  get journeyProgress() {
    return this.journey.progress;
  }

  _clampDisplayValue(key, rawValue) {
    const limits = DISPLAY_LIMITS[key];
    const num = Number(rawValue);
    if (!limits || !Number.isFinite(num)) return DISPLAY_DEFAULTS[key];
    return Math.min(limits.max, Math.max(limits.min, num));
  }

  _loadDisplaySettings() {
    const out = { ...DISPLAY_DEFAULTS };
    try {
      const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(DISPLAY_STORAGE_KEY) : null;
      if (!saved) return out;
      const parsed = JSON.parse(saved);
      if (parsed && typeof parsed === 'object') {
        for (const key of Object.keys(DISPLAY_DEFAULTS)) {
          if (key in parsed) {
            out[key] = this._clampDisplayValue(key, parsed[key]);
          }
        }
      }
    } catch {
      // Ignore unavailable/corrupted localStorage and use neutral defaults
    }
    return out;
  }

  _saveDisplaySettings() {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(DISPLAY_STORAGE_KEY, JSON.stringify(this.displaySettings));
      }
    } catch {
      // Ignore storage quota or privacy-mode failures
    }
  }

  getDisplaySettings() {
    return { ...this.displaySettings };
  }

  setDisplaySetting(key, value) {
    if (!(key in DISPLAY_DEFAULTS)) return this.getDisplaySettings();
    this.displaySettings[key] = this._clampDisplayValue(key, value);
    if (this.postProcessing && typeof this.postProcessing.setDisplaySettings === 'function') {
      this.postProcessing.setDisplaySettings(this.displaySettings);
    }
    this._saveDisplaySettings();
    return this.getDisplaySettings();
  }

  resetDisplaySettings() {
    this.displaySettings = { ...DISPLAY_DEFAULTS };
    if (this.postProcessing && typeof this.postProcessing.setDisplaySettings === 'function') {
      this.postProcessing.setDisplaySettings(this.displaySettings);
    }
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(DISPLAY_STORAGE_KEY);
      }
    } catch {
      // Ignore storage errors
    }
    return this.getDisplaySettings();
  }

  _applyActiveEnvironmentVisuals(key) {
    const baseMood = MOOD_PRESETS[key] || MOOD_PRESETS.twilight;
    const active = this.environment;
    if (active && typeof active.getVisualSettings === 'function') {
      const visual = active.getVisualSettings(key);
      this.sceneManager.applyMood(visual);
      this.lighting.applyMood(visual);
      if (this.sceneManager.camera && visual.cameraFar) {
        this.sceneManager.camera.far = visual.cameraFar;
        this.sceneManager.camera.updateProjectionMatrix();
      }
      if (this.postProcessing) {
        this.postProcessing.setEnvironmentTuning({
          bloomStrength: visual.bloomStrength ?? baseMood.bloomStrength,
          godRaysExposure: visual.godRaysExposure ?? baseMood.godRaysExposure,
          godRaysTint: visual.godRaysTint ?? baseMood.godRaysTint ?? [0.80, 0.89, 0.89],
          cameraFar: visual.cameraFar || CAMERA_SETTINGS.far,
          gradeStrength: visual.gradeStrength ?? baseMood.gradeStrength,
          newMoonStrength: visual.newMoonStrength ?? baseMood.newMoonStrength ?? 0.0,
          twilightStrength: visual.twilightStrength ?? baseMood.twilightStrength ?? 0.0,
          grainAmount: visual.grainAmount ?? baseMood.grainAmount
        });
      }
      return;
    }

    this.sceneManager.applyMood(baseMood);
    this.lighting.applyMood(baseMood);
    if (this.sceneManager.camera) {
      this.sceneManager.camera.far = CAMERA_SETTINGS.far;
      this.sceneManager.camera.updateProjectionMatrix();
    }
    if (this.postProcessing) {
      this.postProcessing.setEnvironmentTuning({
        bloomStrength: baseMood.bloomStrength ?? 0.09,
        godRaysExposure: baseMood.godRaysExposure ?? 0.06,
        godRaysTint: baseMood.godRaysTint ?? [0.80, 0.89, 0.89],
        cameraFar: CAMERA_SETTINGS.far,
        gradeStrength: baseMood.gradeStrength ?? 0.0,
        newMoonStrength: baseMood.newMoonStrength ?? 0.0,
        twilightStrength: baseMood.twilightStrength ?? 0.0,
        grainAmount: baseMood.grainAmount ?? 0.013
      });
    }
  }

  setMood(key) {
    if (!MOOD_PRESETS[key]) return;
    this.currentMood = key;
    const m = MOOD_PRESETS[key];
    this._applyActiveEnvironmentVisuals(key);
    if (this.envManager) this.envManager.setMood(m);
    if (this.audio && typeof this.audio.setMood === 'function') this.audio.setMood(m);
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

  beginFromStartMenu() {
    this.awaitingStartMenu = false;
    if (this.player) {
      this.player.setMovementLocked(false);
    }
  }

  skipToJunction() {
    if (!this.ready || !this.envManager || !this.postProcessing) return false;
    this.beginFromStartMenu();

    if (!this.environment || this.environment.id !== 'forest') {
      const ok = this.envManager.activateCachedImmediate('forest', null, this.highDetail);
      if (!ok) {
        this.envManager.initializeDefault('forest', this.highDetail).then(() => {
          this.skipToJunction();
        });
        return true;
      }
    }

    const forest = this.environment;
    if (!forest) return false;

    const z = JUNCTION_Z + 9.5;
    const x = getTrailCenterX(z);
    const y = forest.getTerrainHeight(x, z) + SIMULATION_DEFAULTS.playerHeight;

    this.player.playerPos.set(x, y, z);
    const yaw = Math.atan2(-(JUNCTION_X - x), -(PLAZA_CENTER_Z - z));
    this.input.targetYaw = yaw;
    this.player.lookYaw = yaw;
    this.input.targetPitch = -0.04;
    this.player.lookPitch = -0.04;
    this.input.keys = {};

    if (forest.junctionNav) {
      forest.junctionNav.reset();
    }

    this.journey.distance = Math.max(0, -z);
    this.journey.lastZ = z;
    this.journey.progress = Math.min(1, this.journey.distance / this.journey.targetDistance);
    this.journey.completed = this.journey.distance >= this.journey.targetDistance;

    if (forest.terrain) forest.terrain.lastSnappedZ = null;
    if (forest.trails) forest.trails.lastTrailBuildZ = null;

    this.lighting.updatePosition(this.player.playerPos);
    forest.update(
      this.player.playerPos,
      this.sceneManager.camera,
      0.016,
      0,
      this.highDetail
    );
    this.player.update(0, 0);
    return true;
  }

  async skipToMountainEnd() {
    if (!this.ready || !this.envManager || !this.postProcessing) return false;
    this.beginFromStartMenu();
    await this.envManager.prepareEnvironment('uphill-path');
    this.envManager.activateCachedImmediate(
      'uphill-path',
      { s: 105.0, lookS: 118.0 },
      this.highDetail
    );
    return true;
  }

  async skipToDownhillPath() {
    if (!this.ready || !this.envManager || !this.postProcessing) return false;
    this.beginFromStartMenu();
    await this.envManager.prepareEnvironment('downhill-path');
    this.envManager.activateCachedImmediate('downhill-path', null, this.highDetail);
    return true;
  }

  async skipToRavineEnd() {
    if (!this.ready || !this.envManager || !this.postProcessing) return false;
    this.beginFromStartMenu();
    await this.envManager.prepareEnvironment('downhill-path');
    this.envManager.activateCachedImmediate(
      'downhill-path',
      { s: 88.0, lookS: 100.0 },
      this.highDetail
    );
    return true;
  }

  async skipToLonelyRoad() {
    if (!this.ready || !this.envManager || !this.postProcessing) return false;
    this.beginFromStartMenu();
    await this.envManager.prepareEnvironment('lonely-road');
    this.envManager.activateCachedImmediate('lonely-road', null, this.highDetail);
    return true;
  }

  async skipToMeadow() {
    if (!this.ready || !this.envManager || !this.postProcessing) return false;
    this.beginFromStartMenu();
    await this.envManager.prepareEnvironment('meadow');
    this.envManager.activateCachedImmediate('meadow', null, this.highDetail);
    return true;
  }

  async skipToLaPush() {
    if (!this.ready || !this.envManager || !this.postProcessing) return false;
    this.beginFromStartMenu();
    await this.envManager.prepareEnvironment('la-push');
    this.envManager.activateCachedImmediate('la-push', null, this.highDetail);
    return true;
  }

  async skipToBellaHouse() {
    if (!this.ready || !this.envManager || !this.postProcessing) return false;
    this.beginFromStartMenu();
    await this.envManager.prepareEnvironment('lonely-road');
    this.envManager.activateCachedImmediate(
      'lonely-road',
      {
        s: LONELY_ROAD_HOUSE_VIEW_S,
        lookS: LONELY_ROAD_YARD_ORIGIN.yardCenterS - 2.0
      },
      this.highDetail
    );
    return true;
  }

  update(dt, elapsed) {
    if (!this.ready || !this.envManager || !this.postProcessing) return;

    this.player.update(dt, elapsed);
    if (this.environment && this.environment.id === 'forest') {
      this.journey.update(this.player.playerPos);
    }
    this.lighting.updatePosition(this.player.playerPos);
    this.envManager.update(
      this.player.playerPos,
      this.sceneManager.camera,
      dt,
      elapsed,
      this.highDetail
    );
    if (
      this.environment &&
      this.environment.id === 'la-push' &&
      typeof this.environment.getWaveAudioParams === 'function' &&
      this.audio &&
      typeof this.audio.setOceanProximity === 'function'
    ) {
      const { shoreDist, waveAmp } = this.environment.getWaveAudioParams(this.player.playerPos);
      this.audio.setOceanProximity(shoreDist, waveAmp);
    }
    this.postProcessing.update(this.player.playerPos, elapsed);
    this.postProcessing.render();
  }
}
