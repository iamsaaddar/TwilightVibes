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

    window.toggleHUD = () => this.toggle();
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
      this.startBtn.className = 'w-full py-3.5 px-6 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 active:scale-[0.99] border border-emerald-400/30 text-emerald-100 font-medium text-sm tracking-wide transition-all shadow-lg shadow-emerald-950/50 cursor-pointer';
      this.startBtn.textContent = 'Begin Forest Walk & Enable Audio';
    }
    if (this.loadingLabel) {
      this.loadingLabel.textContent = 'Ready · CC0 Poly Haven assets loaded';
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

  bindSimulation(sim) {
    if (sim.ready) {
      this.setAssetsReady();
    } else {
      window.addEventListener('forest-ready', () => {
        this.setAssetsReady();
      });
    }

    this.startBtn.addEventListener('click', () => {
      try {
        sim.audio.init();
        sim.audio.resume();
        this.indicator.classList.remove('bg-slate-500');
        this.indicator.classList.add('bg-emerald-400', 'animate-pulse');
      } catch {
        // Keep HUD accessible even if Web Audio initialization is blocked
      }
      this.overlay.style.pointerEvents = 'none';
      this.overlay.style.opacity = '0';
      setTimeout(() => this.overlay.remove(), 700);
    });

    const pp = document.getElementById('play-pause-btn');
    pp.addEventListener('click', () => {
      sim.isWalking = !sim.isWalking;
      document.getElementById('play-icon').textContent = sim.isWalking ? '❚❚' : '▶';
      document.getElementById('play-text').textContent = sim.isWalking ? 'Pause Walk' : 'Resume Walk';
    });

    const mb = document.getElementById('mode-btn');
    const ml = document.getElementById('mode-label');
    const mh = document.getElementById('manual-hint');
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
    bindVol('vol-lofi', 'vol-lofi-val', 'lofi');
    bindVol('vol-nature', 'vol-nature-val', 'nature');
    bindVol('vol-steps', 'vol-steps-val', 'steps');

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
    document.getElementById('quality-btn').addEventListener('click', () => sim.toggleQuality());
    document.getElementById('toggle-hud-btn').addEventListener('click', () => this.toggle());
    this.restoreHudBtn.addEventListener('click', () => this.toggle());
  }
}
