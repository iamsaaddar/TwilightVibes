import { MOOD_PRESETS } from '../config/moods.js';
import { ENV_STATE, getJourneyDefinition } from './JourneyRegistry.js';

export class EnvironmentManager {
  constructor(runtime, { maxCached = 2 } = {}) {
    this.runtime = runtime;
    this.maxCached = Math.max(1, maxCached);
    this.environments = new Map();
    this.lruOrder = [];
    this.activeEnv = null;
    this.activeDef = null;

    this.transitionState = 'idle'; // 'idle' | 'fading_out' | 'switching' | 'fading_in' | 'gate_fading_out' | 'awaiting_gate'
    this.veilAlpha = 0;
    this.portalCooldown = 0;
    this._pendingPortal = null;
    this._preparePromise = null;
    this._activeGatePortal = null;
    this._gatePreparePromise = null;
    this._veilEl = typeof document !== 'undefined' ? document.getElementById('transition-veil') : null;
  }

  _touchLru(id) {
    this.lruOrder = this.lruOrder.filter((item) => item !== id);
    this.lruOrder.push(id);
  }

  getLifecycleStates() {
    const out = {};
    for (const [id, env] of this.environments.entries()) {
      out[id] = env.state;
    }
    return out;
  }

  async prepareEnvironment(id, onProgress = null) {
    const existing = this.environments.get(id);
    if (existing) {
      if (existing.state === ENV_STATE.UNINITIALIZED) {
        existing.init();
      }
      if (onProgress) onProgress(100, 'Destination textures ready');
      return existing;
    }

    const def = getJourneyDefinition(id);
    if (!def) {
      throw new Error(`Unknown journey environment: ${id}`);
    }

    if (typeof def.preload === 'function') {
      await def.preload(this.runtime.renderer, this.runtime.textures, onProgress);
    }

    const instance = await def.create({
      scene: this.runtime.scene,
      renderer: this.runtime.renderer,
      textures: this.runtime.textures,
      mood: this.runtime.getMoodKey()
    });
    instance.init();
    this.environments.set(id, instance);
    this._touchLru(id);
    if (onProgress) onProgress(100, 'Destination ready');
    return instance;
  }

  _bindActiveToRuntime(env, def, entry = null, highDetail = true) {
    const spawn = env.getEntrySpawn(entry);
    const { player, input, lighting, camera, hud } = this.runtime;

    env.activate();
    const moodKey = this.runtime.getMoodKey();
    if (MOOD_PRESETS[moodKey]) {
      env.setMood(MOOD_PRESETS[moodKey]);
    }

    player.setNavigation(env.getNavigation());
    player.setHeightProvider((x, z) => env.getTerrainHeight(x, z));

    if (spawn) {
      player.playerPos.set(spawn.position.x, spawn.position.y, spawn.position.z);
      input.targetYaw = spawn.yaw;
      player.lookYaw = spawn.yaw;
      input.targetPitch = spawn.pitch;
      player.lookPitch = spawn.pitch;
      input.keys = {};
    }

    const nav = env.getNavigation();
    if (nav && typeof nav.reset === 'function') {
      nav.reset();
    }

    this.activeEnv = env;
    this.activeDef = def;
    this._touchLru(env.id);

    if (hud && typeof hud.setLocationTitle === 'function' && def) {
      hud.setLocationTitle(def.title);
    }
    if (typeof this.runtime.onEnvironmentActivated === 'function') {
      this.runtime.onEnvironmentActivated(env, def);
    }

    lighting.updatePosition(player.playerPos);
    env.update(player.playerPos, camera, 0.016, 0, highDetail);
    player.update(0, 0);
  }

  evictUnused({ includeKeepWarm = false } = {}) {
    const inactiveIds = this.lruOrder.filter((id) => {
      if (this.activeEnv && id === this.activeEnv.id) return false;
      const def = getJourneyDefinition(id);
      if (!includeKeepWarm && def && def.keepWarm) return false;
      return true;
    });

    while (this.environments.size > this.maxCached && inactiveIds.length > 0) {
      const oldestId = inactiveIds.shift();
      const env = this.environments.get(oldestId);
      if (env) {
        env.dispose();
        this.environments.delete(oldestId);
        this.lruOrder = this.lruOrder.filter((id) => id !== oldestId);
      }
    }
  }

  async initializeDefault(id = 'forest', highDetail = true) {
    const def = getJourneyDefinition(id);
    const env = await this.prepareEnvironment(id);
    this._bindActiveToRuntime(env, def, null, highDetail);
    return env;
  }

  activateCachedImmediate(id, entry = null, highDetail = true) {
    const env = this.environments.get(id);
    const def = getJourneyDefinition(id);
    if (!env || !def || env.state === ENV_STATE.UNINITIALIZED) {
      return false;
    }

    this.transitionState = 'idle';
    this._pendingPortal = null;
    this._preparePromise = null;
    this._activeGatePortal = null;
    this._gatePreparePromise = null;
    if (this.runtime.hud && typeof this.runtime.hud.hideTransformationGate === 'function') {
      this.runtime.hud.hideTransformationGate();
    }
    this._setVeilStyle('mist');
    this._setVeilAlpha(0);
    this.runtime.player.setMovementLocked(false);

    if (this.activeEnv && this.activeEnv !== env) {
      this.activeEnv.deactivate();
    }
    this._bindActiveToRuntime(env, def, entry, highDetail);
    this.portalCooldown = 1.0;
    return true;
  }

  _beginTransition(portal) {
    if (this.transitionState !== 'idle' || !portal) return;
    if (portal.type === 'transformation-gate') {
      this.transitionState = 'gate_fading_out';
      this._activeGatePortal = portal;
      this.runtime.player.setMovementLocked(true);
      this._setVeilStyle(portal.veilStyle || 'cavern');
      return;
    }
    if (!portal.targetId) return;
    this.transitionState = 'fading_out';
    this._pendingPortal = portal;
    this.runtime.player.setMovementLocked(true);
    this._setVeilStyle('mist');
    this._preparePromise = this.prepareEnvironment(portal.targetId).catch((err) => {
      this.transitionState = 'idle';
      this._pendingPortal = null;
      this._setVeilAlpha(0);
      this.runtime.player.setMovementLocked(false);
      throw err;
    });
  }

  _unloadOutgoingSource(sourceId) {
    if (!sourceId) return;
    const srcEnv = this.environments.get(sourceId);
    if (!srcEnv) return;
    if (this.activeEnv === srcEnv) {
      this.activeEnv = null;
      this.activeDef = null;
    }
    srcEnv.dispose();
    this.environments.delete(sourceId);
    this.lruOrder = this.lruOrder.filter((id) => id !== sourceId);
  }

  prepareGateDestination(portal, onProgress = null) {
    if (!portal || !portal.targetId) return Promise.resolve(null);
    // Dispose the mountain trail right behind the dark passage veil so only the destination loads into memory
    if (portal.sourceId && portal.sourceId !== portal.targetId) {
      this._unloadOutgoingSource(portal.sourceId);
    }
    this._gatePreparePromise = this.prepareEnvironment(portal.targetId, onProgress);
    return this._gatePreparePromise;
  }

  async confirmTransformationGate(highDetail = true) {
    if (this.transitionState !== 'awaiting_gate' && this.transitionState !== 'gate_fading_out') {
      return false;
    }
    const portal = this._activeGatePortal;
    if (!portal || !portal.targetId) return false;

    const targetEnv = this._gatePreparePromise
      ? await this._gatePreparePromise
      : await this.prepareEnvironment(portal.targetId);
    const targetDef = getJourneyDefinition(portal.targetId);

    this._activeGatePortal = null;
    this._gatePreparePromise = null;

    if (this.runtime.hud && typeof this.runtime.hud.hideTransformationGate === 'function') {
      this.runtime.hud.hideTransformationGate();
    }

    if (this.activeEnv && this.activeEnv !== targetEnv) {
      this.activeEnv.deactivate();
    }
    this._bindActiveToRuntime(targetEnv, targetDef, portal.entry || null, highDetail);
    this.evictUnused();

    if (this.runtime.player && this.runtime.player.isAutoWalk) {
      this.runtime.player.isWalking = true;
      if (this.runtime.hud && typeof this.runtime.hud.syncWalkButton === 'function') {
        this.runtime.hud.syncWalkButton(true);
      }
    }

    this.portalCooldown = 1.4;
    this.transitionState = 'fading_in';
    this.runtime.player.setMovementLocked(false);
    return true;
  }

  async _completeSwitch(highDetail) {
    const portal = this._pendingPortal;
    if (!portal) {
      this.transitionState = 'idle';
      this.runtime.player.setMovementLocked(false);
      return;
    }

    const targetEnv = await this._preparePromise;
    if (this.transitionState !== 'switching' || this._pendingPortal !== portal) {
      return;
    }
    const targetDef = getJourneyDefinition(portal.targetId);
    if (this.activeEnv && this.activeEnv !== targetEnv) {
      this.activeEnv.deactivate();
    }

    this._bindActiveToRuntime(targetEnv, targetDef, portal.entry || null, highDetail);
    this.evictUnused();

    this._pendingPortal = null;
    this._preparePromise = null;
    this.portalCooldown = 1.25;
    this.transitionState = 'fading_in';
    this.runtime.player.setMovementLocked(false);
  }

  _setVeilStyle(mode) {
    if (!this._veilEl) return;
    if (mode === 'cavern') {
      this._veilEl.style.background = 'radial-gradient(circle at center, rgba(18,30,38,0.96) 0%, rgba(10,18,24,0.98) 65%, rgba(6,10,14,1) 100%)';
    } else if (mode === 'bright') {
      this._veilEl.style.background = 'radial-gradient(circle at center, rgba(255,252,240,0.98) 0%, rgba(255,244,214,0.99) 58%, rgba(235,228,205,1) 100%)';
    } else {
      this._veilEl.style.background = 'radial-gradient(circle at center, rgba(226,238,244,0.96) 0%, rgba(186,210,224,0.98) 65%, rgba(145,174,192,1) 100%)';
    }
  }

  _setVeilAlpha(alpha) {
    this.veilAlpha = Math.max(0, Math.min(1, alpha));
    if (this._veilEl) {
      this._veilEl.style.opacity = this.veilAlpha.toFixed(3);
    }
  }

  update(playerPos, camera, dt, elapsed, highDetail) {
    if (this.portalCooldown > 0) {
      this.portalCooldown = Math.max(0, this.portalCooldown - dt);
    }

    if (this.transitionState === 'idle' && this.portalCooldown <= 0 && this.activeEnv) {
      const portal = this.activeEnv.checkPortalTrigger(playerPos);
      if (portal && (portal.type === 'transformation-gate' || getJourneyDefinition(portal.targetId))) {
        this._beginTransition(portal);
      }
    } else if (this.transitionState === 'fading_out') {
      this._setVeilAlpha(this.veilAlpha + dt * 1.9);
      if (this.veilAlpha >= 1) {
        this.transitionState = 'switching';
        this._completeSwitch(highDetail);
      }
    } else if (this.transitionState === 'gate_fading_out') {
      this._setVeilAlpha(this.veilAlpha + dt * 1.35);
      if (this.veilAlpha >= 1) {
        this.transitionState = 'awaiting_gate';
        if (typeof this.runtime.onTransformationGate === 'function') {
          this.runtime.onTransformationGate(this._activeGatePortal);
        }
      }
    } else if (this.transitionState === 'fading_in') {
      this._setVeilAlpha(this.veilAlpha - dt * 1.6);
      if (this.veilAlpha <= 0) {
        this.transitionState = 'idle';
      }
    }

    if (this.activeEnv) {
      this.activeEnv.updateWind(elapsed);
      this.activeEnv.update(playerPos, camera, dt, elapsed, highDetail);
    }
  }

  setMood(mood) {
    if (this.activeEnv) {
      this.activeEnv.setMood(mood);
    }
  }
}
