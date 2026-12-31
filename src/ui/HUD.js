export class HUD {
  constructor() {
    this.hudVisible = true;
    this.overlay = document.getElementById('welcome-overlay');
    this.loadingBar = document.getElementById('loading-bar');
    this.loadingLabel = document.getElementById('loading-label');
    this.startBtn = document.getElementById('start-btn');
    this.indicator = document.getElementById('audio-indicator');
    this.locationTitle = document.getElementById('location-title');
    this.statusSubtitle = document.getElementById('status-subtitle');
    this.qualityLabel = document.getElementById('quality-label');
    this.hudTop = document.getElementById('hud-top');
    this.hudBottom = document.getElementById('hud-bottom');
    this.restoreHudBtn = document.getElementById('restore-hud-btn');
    this.displayPanel = document.getElementById('display-settings-panel');
    this.displayPanelOpen = false;
    this._displayHideTimer = null;

    this.transformOverlay = document.getElementById('transformation-overlay');
    this.transformBadge = document.getElementById('transform-badge');
    this.transformTitle = document.getElementById('transform-title');
    this.transformDesc = document.getElementById('transform-desc');
    this.transformLoadingBar = document.getElementById('transform-loading-bar');
    this.transformLoadingLabel = document.getElementById('transform-loading-label');
    this.transformEnterBtn = document.getElementById('transform-enter-btn');
    this.transformHint = document.getElementById('transform-hint');
    this._onTransformConfirm = null;
    this._transformReady = false;
    this._transformKeyHandler = null;

    window.toggleHUD = () => this.toggle();
    window.toggleDisplayPanel = () => this.toggleDisplayPanel();
  }

  setLoadingProgress(percent, labelText) {
    if (this.loadingLabel && labelText !== undefined) {
      this.loadingLabel.textContent = labelText;
    }
    if (this.loadingBar && percent !== undefined) {
      this.loadingBar.style.width = `${percent}%`;
    }
  }

  setAssetsReady() {
    if (this.startBtn) {
      this.startBtn.disabled = false;
      this.startBtn.className = 'w-full py-4 px-8 rounded-lg bg-[#8B101B] hover:bg-[#a21320] active:scale-[0.99] border border-red-900/50 text-slate-100 font-serif tracking-wider text-base transition-all duration-300 shadow-[0_0_25px_rgba(139,16,27,0.35)] hover:shadow-[0_0_35px_rgba(139,16,27,0.65)] cursor-pointer';
      this.startBtn.textContent = 'Enter Forest';
    }
    if (this.loadingLabel) {
      this.loadingLabel.textContent = 'Ready · Press Enter to begin';
    }
  }

  setErrorState(message) {
    if (this.loadingBar) {
      this.loadingBar.style.width = '0%';
    }
    if (this.loadingLabel) {
      this.loadingLabel.textContent = message;
    }
    if (this.startBtn) {
      this.startBtn.disabled = true;
      this.startBtn.textContent = '3D Renderer Unavailable';
    }
  }

  setLocationTitle(text) {
    if (this.locationTitle && text) {
      this.locationTitle.textContent = text;
    }
  }

  setStatusSubtitle(text) {
    if (this.statusSubtitle) {
      this.statusSubtitle.textContent = text;
    }
  }

  setQualityLabel(highDetail) {
    if (this.qualityLabel) {
      this.qualityLabel.textContent = highDetail ? 'High' : 'Perf';
    }
  }

  syncWalkButton(isWalking) {
    const icon = document.getElementById('play-icon');
    const text = document.getElementById('play-text');
    if (icon) icon.textContent = isWalking ? '❚❚' : '▶';
    if (text) text.textContent = isWalking ? 'Pause Walk' : 'Resume Walk';
  }

  setTransformationProgress(percent, labelText) {
    if (this.transformLoadingLabel && labelText !== undefined) {
      this.transformLoadingLabel.textContent = labelText;
    }
    if (this.transformLoadingBar && percent !== undefined) {
      this.transformLoadingBar.style.width = `${percent}%`;
    }
  }

  setTransformationReady(portal = null) {
    this._transformReady = true;
    if (this.transformLoadingBar) {
      this.transformLoadingBar.style.width = '100%';
    }
    if (this.transformLoadingLabel) {
      this.transformLoadingLabel.textContent = 'Ready · Destination textures loaded';
    }
    if (this.transformEnterBtn) {
      this.transformEnterBtn.disabled = false;
      this.transformEnterBtn.className = 'w-full py-3.5 px-6 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 active:scale-[0.99] border border-emerald-400/30 text-emerald-100 font-medium text-sm tracking-wide transition-all shadow-lg shadow-emerald-950/50 cursor-pointer';
      this.transformEnterBtn.textContent = (portal && portal.primaryLabel) || 'Enter The Hidden Meadow';
    }
    if (this.transformHint) {
      this.transformHint.textContent = (portal && portal.readyHint) || 'Press [Enter] to step into the meadow';
    }
  }

  setTransformationError(message) {
    this._transformReady = false;
    if (this.transformLoadingBar) {
      this.transformLoadingBar.style.width = '0%';
    }
    if (this.transformLoadingLabel) {
      this.transformLoadingLabel.textContent = message;
    }
    if (this.transformEnterBtn) {
      this.transformEnterBtn.disabled = true;
      this.transformEnterBtn.textContent = 'Destination Unavailable';
    }
  }

  showTransformationGate(portal, onConfirm) {
    if (!this.transformOverlay) return;
    if (this.transformBadge && portal && portal.badge) {
      this.transformBadge.textContent = portal.badge;
    }
    if (this.transformTitle && portal && portal.title) {
      this.transformTitle.textContent = portal.title;
    }
    if (this.transformDesc && portal && portal.description) {
      this.transformDesc.textContent = portal.description;
    }

    this._transformReady = false;
    this._onTransformConfirm = onConfirm || null;

    if (this.transformLoadingBar) {
      this.transformLoadingBar.style.width = '0%';
    }
    if (this.transformLoadingLabel) {
      this.transformLoadingLabel.textContent = 'Loading destination textures…';
    }
    if (this.transformEnterBtn) {
      this.transformEnterBtn.disabled = true;
      this.transformEnterBtn.className = 'w-full py-3.5 px-6 rounded-xl bg-emerald-500/10 border border-emerald-400/20 text-emerald-200/50 font-medium text-sm tracking-wide cursor-not-allowed transition-all';
      this.transformEnterBtn.textContent = (portal && portal.preparingLabel) || 'Preparing Hidden Meadow…';
    }
    if (this.transformHint) {
      this.transformHint.textContent = 'Loading destination into memory…';
    }

    this.transformOverlay.classList.remove('hidden');
    this.transformOverlay.style.pointerEvents = 'auto';
    requestAnimationFrame(() => {
      if (this.transformOverlay) {
        this.transformOverlay.style.opacity = '1';
      }
    });

    if (this._transformKeyHandler) {
      window.removeEventListener('keydown', this._transformKeyHandler);
    }
    this._transformKeyHandler = (e) => {
      if (e.code === 'Enter' && !e.repeat && this._transformReady) {
        e.preventDefault();
        if (this._onTransformConfirm) this._onTransformConfirm();
      }
    };
    window.addEventListener('keydown', this._transformKeyHandler);
  }

  hideTransformationGate() {
    if (this._transformKeyHandler) {
      window.removeEventListener('keydown', this._transformKeyHandler);
      this._transformKeyHandler = null;
    }
    this._transformReady = false;
    this._onTransformConfirm = null;
    if (!this.transformOverlay) return;
    this.transformOverlay.style.pointerEvents = 'none';
    this.transformOverlay.style.opacity = '0';
    setTimeout(() => {
      if (this.transformOverlay && this.transformOverlay.style.opacity === '0') {
        this.transformOverlay.classList.add('hidden');
      }
    }, 350);
  }

  toggle() {
    this.hudVisible = !this.hudVisible;
    if (this.hudVisible) {
      this.hudTop.classList.remove('hud-hidden');
      this.hudBottom.classList.remove('hud-hidden');
      this.restoreHudBtn.classList.add('hidden');
    } else {
      this.hudTop.classList.add('hud-hidden');
      this.hudBottom.classList.add('hud-hidden');
      this.restoreHudBtn.classList.remove('hidden');
    }
  }

  toggleDisplayPanel() {
    if (this.displayPanelOpen) this.closeDisplayPanel();
    else this.openDisplayPanel();
  }

  openDisplayPanel() {
    if (!this.displayPanel) return;
    if (this._displayHideTimer) {
      clearTimeout(this._displayHideTimer);
      this._displayHideTimer = null;
    }
    this.displayPanelOpen = true;
    this.displayPanel.classList.remove('hidden');
    this.displayPanel.setAttribute('aria-hidden', 'false');
    requestAnimationFrame(() => {
      if (!this.displayPanel || !this.displayPanelOpen) return;
      this.displayPanel.classList.remove('opacity-0', 'pointer-events-none', 'translate-y-2');
      this.displayPanel.classList.add('opacity-100', 'pointer-events-auto', 'translate-y-0');
    });
  }

  closeDisplayPanel() {
    if (!this.displayPanel || !this.displayPanelOpen) return;
    this.displayPanelOpen = false;
    this.displayPanel.setAttribute('aria-hidden', 'true');
    this.displayPanel.classList.remove('opacity-100', 'pointer-events-auto', 'translate-y-0');
    this.displayPanel.classList.add('opacity-0', 'pointer-events-none', 'translate-y-2');
    this._displayHideTimer = setTimeout(() => {
      if (this.displayPanel && !this.displayPanelOpen) {
        this.displayPanel.classList.add('hidden');
      }
      this._displayHideTimer = null;
    }, 200);
  }

  bindSimulation(sim) {
    if (sim.ready) {
      this.setAssetsReady();
    } else {
      window.addEventListener('forest-ready', () => {
        this.setAssetsReady();
      });
    }

    let startDismissed = false;
    const onWelcomeEnter = (e) => {
      if (e.code === 'Enter' && !e.repeat && this.startBtn && !this.startBtn.disabled) {
        e.preventDefault();
        startExperience();
      }
    };
    const startExperience = () => {
      if (startDismissed || (this.startBtn && this.startBtn.disabled)) return;
      startDismissed = true;
      window.removeEventListener('keydown', onWelcomeEnter);
      if (typeof sim.beginFromStartMenu === 'function') {
        sim.beginFromStartMenu();
      }
      try {
        sim.audio.init();
        sim.audio.resume();
        this.indicator.classList.remove('bg-slate-500');
        this.indicator.classList.add('bg-emerald-400', 'animate-pulse');
      } catch {
        // Keep HUD accessible even if Web Audio initialization is blocked
      }
      if (this.overlay) {
        this.overlay.style.pointerEvents = 'none';
        this.overlay.style.opacity = '0';
        setTimeout(() => this.overlay && this.overlay.remove(), 700);
      }
    };

    if (this.startBtn) {
      this.startBtn.addEventListener('click', startExperience);
    }
    if (this.overlay) {
      window.addEventListener('keydown', onWelcomeEnter);
    }

    const pp = document.getElementById('play-pause-btn');
    pp.addEventListener('click', () => {
      sim.isWalking = !sim.isWalking;
      document.getElementById('play-icon').textContent = sim.isWalking ? '❚❚' : '▶';
      document.getElementById('play-text').textContent = sim.isWalking ? 'Pause Walk' : 'Resume Walk';
    });

    const mb = document.getElementById('mode-btn');
    const ml = document.getElementById('mode-label');
    const mh = document.getElementById('manual-hint');
    ml.textContent = sim.isAutoWalk ? 'Auto-Walk' : 'Manual WASD';
    ml.className = sim.isAutoWalk ? 'text-emerald-300' : 'text-amber-300';
    mh.classList.toggle('hidden', sim.isAutoWalk);

    mb.addEventListener('click', () => {
      sim.isAutoWalk = !sim.isAutoWalk;
      ml.textContent = sim.isAutoWalk ? 'Auto-Walk' : 'Manual WASD';
      ml.className = sim.isAutoWalk ? 'text-emerald-300' : 'text-amber-300';
      mh.classList.toggle('hidden', sim.isAutoWalk);
    });

    document.querySelectorAll('.mood-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.mood-btn').forEach(b => {
          b.classList.remove('active', 'bg-sky-500/25', 'text-sky-200', 'font-medium');
          b.classList.add('text-slate-400');
        });
        btn.classList.add('active', 'bg-sky-500/25', 'text-sky-200', 'font-medium');
        btn.classList.remove('text-slate-400');
        sim.setMood(btn.dataset.mood);
      });
    });

    const ss = document.getElementById('speed-slider');
    const sl = document.getElementById('speed-label');
    ss.addEventListener('input', e => {
      const v = parseFloat(e.target.value);
      sim.walkSpeed = v;
      let d = 'Normal';
      if (v < 0.75) d = 'Slow Stroll';
      else if (v > 1.35) d = 'Brisk';
      sl.textContent = `${d} (${v.toFixed(2)}x)`;
    });

    const fs = document.getElementById('fov-slider');
    const fl = document.getElementById('fov-label');
    fs.addEventListener('input', e => {
      const f = parseInt(e.target.value, 10);
      sim.camera.fov = f;
      sim.camera.updateProjectionMatrix();
      fl.textContent = `${Math.round(1900 / f)}mm (${f}°)`;
    });

    const bindVol = (sid, lid, ch) => {
      const s = document.getElementById(sid);
      const l = document.getElementById(lid);
      s.addEventListener('input', e => {
        const v = parseFloat(e.target.value);
        sim.audio.setVolume(ch, v);
        l.textContent = `${Math.round(v * 100)}%`;
      });
    };
    bindVol('vol-master', 'vol-master-val', 'master');
    bindVol('vol-music', 'vol-music-val', 'music');
    bindVol('vol-nature', 'vol-nature-val', 'nature');
    bindVol('vol-steps', 'vol-steps-val', 'steps');

    const musicToggle = document.getElementById('music-toggle-btn');
    if (musicToggle) {
      const syncMusicToggleUI = (enabled) => {
        musicToggle.textContent = enabled ? 'Music: On' : 'Music: Off';
        musicToggle.classList.toggle('bg-sky-500/20', enabled);
        musicToggle.classList.toggle('hover:bg-sky-500/30', enabled);
        musicToggle.classList.toggle('border-sky-400/30', enabled);
        musicToggle.classList.toggle('text-sky-200', enabled);
        musicToggle.classList.toggle('bg-amber-500/15', !enabled);
        musicToggle.classList.toggle('hover:bg-amber-500/25', !enabled);
        musicToggle.classList.toggle('border-amber-400/30', !enabled);
        musicToggle.classList.toggle('text-amber-200', !enabled);
      };
      syncMusicToggleUI(sim.audio.musicTrackEnabled !== false);
      musicToggle.addEventListener('click', () => {
        const next = typeof sim.audio.toggleMusicMode === 'function'
          ? sim.audio.toggleMusicMode()
          : !sim.audio.musicTrackEnabled;
        syncMusicToggleUI(next);
      });
    }

    const mute = document.getElementById('mute-btn');
    mute.addEventListener('click', () => {
      if (!sim.audio.initialized) sim.audio.init();
      const m = sim.audio.toggleMute();
      mute.textContent = m ? 'Unmute' : 'Mute All';
      mute.classList.toggle('text-rose-300', m);
      this.indicator.classList.toggle('bg-emerald-400', !m);
      this.indicator.classList.toggle('bg-rose-400', m);
    });

    const skipBtn = document.getElementById('skip-junction-btn');
    if (skipBtn) {
      skipBtn.addEventListener('click', () => sim.skipToJunction());
    }
    if (this.transformEnterBtn) {
      this.transformEnterBtn.addEventListener('click', () => {
        if (this._transformReady && this._onTransformConfirm) {
          this._onTransformConfirm();
        }
      });
    }
    document.getElementById('quality-btn').addEventListener('click', () => sim.toggleQuality());
    document.getElementById('toggle-hud-btn').addEventListener('click', () => this.toggle());
    this.restoreHudBtn.addEventListener('click', () => this.toggle());

    const formatSignedPct = (v) => {
      const pct = Math.round(v * 100);
      return pct > 0 ? `+${pct}%` : `${pct}%`;
    };
    const formatAbsPct = (v) => `${Math.round(v * 100)}%`;
    const displayFields = [
      { key: 'brightness', sid: 'disp-brightness', lid: 'disp-brightness-val', fmt: formatSignedPct },
      { key: 'contrast', sid: 'disp-contrast', lid: 'disp-contrast-val', fmt: formatAbsPct },
      { key: 'saturation', sid: 'disp-saturation', lid: 'disp-saturation-val', fmt: formatAbsPct },
      { key: 'shadows', sid: 'disp-shadows', lid: 'disp-shadows-val', fmt: formatSignedPct },
      { key: 'highlights', sid: 'disp-highlights', lid: 'disp-highlights-val', fmt: formatSignedPct }
    ];
    const syncDisplayUI = (values) => {
      for (const f of displayFields) {
        const input = document.getElementById(f.sid);
        const label = document.getElementById(f.lid);
        const val = values && typeof values[f.key] === 'number' ? values[f.key] : 0;
        if (input) input.value = String(val);
        if (label) label.textContent = f.fmt(val);
      }
    };
    if (typeof sim.getDisplaySettings === 'function') {
      syncDisplayUI(sim.getDisplaySettings());
    }
    for (const f of displayFields) {
      const input = document.getElementById(f.sid);
      const label = document.getElementById(f.lid);
      if (!input) continue;
      input.addEventListener('input', (e) => {
        const raw = parseFloat(e.target.value);
        if (typeof sim.setDisplaySetting === 'function') {
          const updated = sim.setDisplaySetting(f.key, raw);
          if (label) label.textContent = f.fmt(updated[f.key]);
        } else if (label) {
          label.textContent = f.fmt(raw);
        }
      });
    }
    const resetBtn = document.getElementById('disp-reset-btn');
    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        if (typeof sim.resetDisplaySettings === 'function') {
          syncDisplayUI(sim.resetDisplaySettings());
        }
      });
    }
  }
}
