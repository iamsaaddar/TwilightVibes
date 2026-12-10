import { AUDIO_DEFAULTS } from '../config/settings.js';

export class ForestAudioEngine {
  constructor() {
    this.ctx = null; this.initialized = false; this.isMuted = false;
    this.volumes = { ...AUDIO_DEFAULTS.volumes };
    this.masterGain = null; this.musicGain = null; this.natureGain = null; this.stepsGain = null;
    this.noiseBuffer = null; this.chordTimer = null; this.chordStep = 0;
    this.rainGain = null; this.windGain = null; this.windFilter = null;
    this.vinylGain = null; this.chordBusGain = null;
    this.musicTrackEnabled = AUDIO_DEFAULTS.musicTrackEnabled !== false;
    this.forestTrackGain = null; this.meadowTrackGain = null;
    this._tracks = {
      forest: { url: '/assets/audio/forest.mp3', rawData: null, buffer: null, source: null, gainNode: null, decoding: false, fetching: false },
      meadow: { url: '/assets/audio/meadow.mp3', rawData: null, buffer: null, source: null, gainNode: null, decoding: false, fetching: false }
    };
    this.oceanMasterGain = null; this.oceanFilter = null;
    this.oceanSampleGain = null; this.oceanFallbackGain = null;
    this.oceanBuffer = null; this.oceanRawData = null; this.oceanSource = null;
    this._oceanDecoding = false; this._oceanFetching = false;
    this._oceanTargetGain = 0.72; this._oceanTargetCutoff = 6200;
    this.laPushAmbientGain = null;
    this.thunderBedGain = null;
    this._birdTimer = null;
    this._thunderTimer = null;
    this.envProfile = 'forest';
    this._rainMoodBoost = 0;
    this.forestProgressions = [
      [174.61, 220.00, 261.63, 329.63, 392.00],
      [164.81, 196.00, 246.94, 293.66, 392.00],
      [146.83, 174.61, 220.00, 261.63, 329.63],
      [130.81, 196.00, 246.94, 293.66, 329.63]
    ];
    this.meadowProgressions = [
      [196.00, 246.94, 293.66, 369.99, 440.00],
      [174.61, 220.00, 261.63, 329.63, 440.00],
      [146.83, 220.00, 261.63, 329.63, 392.00],
      [164.81, 246.94, 293.66, 369.99, 440.00]
    ];
    this.progressions = this.forestProgressions;
  }
  init() {
    if (this.initialized) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AC();
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.knee.value = 18; comp.ratio.value = 4;
    comp.attack.value = 0.02; comp.release.value = 0.25;
    this.masterGain = this.ctx.createGain(); this.masterGain.gain.value = this.volumes.master;
    this.musicGain = this.ctx.createGain(); this.musicGain.gain.value = this.volumes.music ?? 0.7;
    this.natureGain = this.ctx.createGain(); this.natureGain.gain.value = this.volumes.nature;
    this.stepsGain = this.ctx.createGain(); this.stepsGain.gain.value = this.volumes.steps;
    this.musicGain.connect(comp); this.natureGain.connect(comp); this.stepsGain.connect(comp);
    this.chordBusGain = this.ctx.createGain(); this.chordBusGain.gain.value = 0.0;
    this.chordBusGain.connect(this.musicGain);
    comp.connect(this.masterGain); this.masterGain.connect(this.ctx.destination);
    this.noiseBuffer = this.createNoiseBuffer(4.0);
    this.startRainAndWind(); this.startMusicTrackNodes(); this.startVinylCrackle(); this.startOceanSurfNodes(); this.startLaPushAmbientNodes();
    this.initialized = true;
    this.setEnvironmentProfile(this.envProfile);
    if (this._tracks.forest.rawData && !this._tracks.forest.buffer) {
      this._decodeTrackBuffer('forest', this._tracks.forest.rawData);
    }
    if (this._tracks.meadow.rawData && !this._tracks.meadow.buffer) {
      this._decodeTrackBuffer('meadow', this._tracks.meadow.rawData);
    }
    if (this.oceanRawData && !this.oceanBuffer) {
      this._decodeOceanBuffer(this.oceanRawData);
    }
  }
  resume() { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); }
  createNoiseBuffer(seconds) {
    const n = this.ctx.sampleRate * seconds;
    const buf = this.ctx.createBuffer(1, n, this.ctx.sampleRate);
    const out = buf.getChannelData(0);
    let b0=0,b1=0,b2=0,b3=0,b4=0,b5=0,b6=0;
    for (let i=0;i<n;i++){
      const w = Math.random()*2-1;
      b0=0.99886*b0+w*0.0555179; b1=0.99332*b1+w*0.0750759;
      b2=0.96900*b2+w*0.1538520; b3=0.86650*b3+w*0.3104856;
      b4=0.55000*b4+w*0.5329522; b5=-0.7616*b5-w*0.0168980;
      out[i]=(b0+b1+b2+b3+b4+b5+b6+w*0.5362)*0.04; b6=w*0.115926;
    }
    return buf;
  }
  startRainAndWind() {
    const rain = this.ctx.createBufferSource(); rain.buffer=this.noiseBuffer; rain.loop=true;
    const rf = this.ctx.createBiquadFilter(); rf.type='bandpass'; rf.frequency.value=1650; rf.Q.value=0.55;
    const rg = this.ctx.createGain(); rg.gain.value=0.42;
    this.rainGain = rg;
    rain.connect(rf); rf.connect(rg); rg.connect(this.natureGain); rain.start();
    const wind = this.ctx.createBufferSource(); wind.buffer=this.noiseBuffer; wind.loop=true;
    const wf = this.ctx.createBiquadFilter(); wf.type='lowpass'; wf.frequency.value=320; wf.Q.value=2.4;
    this.windFilter = wf;
    const lfo = this.ctx.createOscillator(); lfo.type='sine'; lfo.frequency.value=0.09;
    const lg = this.ctx.createGain(); lg.gain.value=180;
    lfo.connect(lg); lg.connect(wf.frequency);
    const wg = this.ctx.createGain(); wg.gain.value=0.85;
    this.windGain = wg;
    wind.connect(wf); wf.connect(wg); wg.connect(this.natureGain);
    wind.start(); lfo.start();
  }
  startVinylCrackle() {
    const n=this.ctx.sampleRate*5; const buf=this.ctx.createBuffer(1,n,this.ctx.sampleRate);
    const d=buf.getChannelData(0);
    for(let i=0;i<n;i++){ const r=Math.random(); d[i]=r>0.9988?(Math.random()*2-1)*0.28:(Math.random()*2-1)*0.004; }
    const src=this.ctx.createBufferSource(); src.buffer=buf; src.loop=true;
    const f=this.ctx.createBiquadFilter(); f.type='bandpass'; f.frequency.value=1800;
    const g = this.ctx.createGain(); g.gain.value = 0.0;
    this.vinylGain = g;
    src.connect(f); f.connect(g); g.connect(this.musicGain); src.start();
  }
  startMusicTrackNodes() {
    this.forestTrackGain = this.ctx.createGain();
    this.forestTrackGain.gain.value = 0.0;
    this.forestTrackGain.connect(this.musicGain);
    this._tracks.forest.gainNode = this.forestTrackGain;

    this.meadowTrackGain = this.ctx.createGain();
    this.meadowTrackGain.gain.value = 0.0;
    this.meadowTrackGain.connect(this.musicGain);
    this._tracks.meadow.gainNode = this.meadowTrackGain;
  }
  setForestAudioData(arrayBuffer) {
    this.setTrackAudioData('forest', arrayBuffer);
  }
  setMeadowAudioData(arrayBuffer) {
    this.setTrackAudioData('meadow', arrayBuffer);
  }
  setTrackAudioData(kind, arrayBuffer) {
    const track = this._tracks[kind];
    if (!track || !arrayBuffer) return;
    track.rawData = arrayBuffer;
    if (this.initialized && this.ctx && !track.buffer && !track.decoding) {
      this._decodeTrackBuffer(kind, arrayBuffer);
    }
  }
  _ensureTrackAudioLoaded(kind) {
    const track = this._tracks[kind];
    if (!track || track.buffer || track.decoding) return;
    if (track.rawData) {
      this._decodeTrackBuffer(kind, track.rawData);
      return;
    }
    if (track.fetching || typeof fetch !== 'function') return;
    track.fetching = true;
    fetch(track.url)
      .then((res) => (res.ok ? res.arrayBuffer() : null))
      .then((buf) => {
        track.fetching = false;
        if (buf) this.setTrackAudioData(kind, buf);
      })
      .catch(() => {
        track.fetching = false;
      });
  }
  _decodeTrackBuffer(kind, arrayBuffer) {
    const track = this._tracks[kind];
    if (!track || !this.ctx || !arrayBuffer || track.decoding) return;
    track.decoding = true;
    const copy = typeof arrayBuffer.slice === 'function' ? arrayBuffer.slice(0) : arrayBuffer;
    try {
      const result = this.ctx.decodeAudioData(
        copy,
        (decoded) => {
          track.decoding = false;
          if (!decoded) return;
          track.buffer = decoded;
          this._startTrackLoop(kind);
        },
        () => {
          track.decoding = false;
        }
      );
      if (result && typeof result.then === 'function') {
        result.then((decoded) => {
          if (!track.buffer && decoded) {
            track.decoding = false;
            track.buffer = decoded;
            this._startTrackLoop(kind);
          }
        }).catch(() => {
          track.decoding = false;
        });
      }
    } catch {
      track.decoding = false;
    }
  }
  _startTrackLoop(kind) {
    const track = this._tracks[kind];
    if (!track || !this.ctx || !track.buffer || !track.gainNode) return;
    if (track.source) {
      try {
        track.source.stop();
      } catch {
        // Ignore already-stopped source
      }
    }
    const src = this.ctx.createBufferSource();
    src.buffer = track.buffer;
    src.loop = true;
    src.connect(track.gainNode);
    src.start(0);
    track.source = src;

    const isActiveForProfile =
      this.musicTrackEnabled &&
      (kind === 'meadow'
        ? this.envProfile === 'meadow'
        : this.envProfile !== 'meadow' && this.envProfile !== 'la-push');
    if (isActiveForProfile) {
      track.gainNode.gain.setTargetAtTime(1.0, this.ctx.currentTime, 0.75);
    }
  }
  startOceanSurfNodes() {
    this.oceanFilter = this.ctx.createBiquadFilter();
    this.oceanFilter.type = 'lowpass';
    this.oceanFilter.frequency.value = 6200;
    this.oceanFilter.Q.value = 0.55;

    this.oceanMasterGain = this.ctx.createGain();
    this.oceanMasterGain.gain.value = 0.0;
    this.oceanFilter.connect(this.oceanMasterGain);
    this.oceanMasterGain.connect(this.natureGain);

    this.oceanSampleGain = this.ctx.createGain();
    this.oceanSampleGain.gain.value = 0.0;
    this.oceanSampleGain.connect(this.oceanFilter);

    // Gentle warm procedural surf bed active only while MP3 sample loads or if offline
    this.oceanFallbackGain = this.ctx.createGain();
    this.oceanFallbackGain.gain.value = 0.45;
    this.oceanFallbackGain.connect(this.oceanFilter);

    const surfSrc = this.ctx.createBufferSource();
    surfSrc.buffer = this.noiseBuffer;
    surfSrc.loop = true;
    const surfFilter = this.ctx.createBiquadFilter();
    surfFilter.type = 'lowpass';
    surfFilter.frequency.value = 340;
    surfFilter.Q.value = 0.7;

    const swellLfo = this.ctx.createOscillator();
    swellLfo.type = 'sine';
    swellLfo.frequency.value = 0.13; // ~7.7s peaceful wave cycle
    const swellDepth = this.ctx.createGain();
    swellDepth.gain.value = 210;
    swellLfo.connect(swellDepth);
    swellDepth.connect(surfFilter.frequency);

    const surfBodyGain = this.ctx.createGain();
    surfBodyGain.gain.value = 0.52;
    surfSrc.connect(surfFilter);
    surfFilter.connect(surfBodyGain);
    surfBodyGain.connect(this.oceanFallbackGain);
    surfSrc.start();
    swellLfo.start();
  }
  setOceanAudioData(arrayBuffer) {
    if (!arrayBuffer) return;
    this.oceanRawData = arrayBuffer;
    if (this.initialized && this.ctx && !this.oceanBuffer && !this._oceanDecoding) {
      this._decodeOceanBuffer(arrayBuffer);
    }
  }
  _ensureOceanAudioLoaded() {
    if (this.oceanBuffer || this._oceanDecoding) return;
    if (this.oceanRawData) {
      this._decodeOceanBuffer(this.oceanRawData);
      return;
    }
    if (this._oceanFetching || typeof fetch !== 'function') return;
    this._oceanFetching = true;
    fetch('/assets/audio/lapush-waves.mp3')
      .then((res) => (res.ok ? res.arrayBuffer() : null))
      .then((buf) => {
        this._oceanFetching = false;
        if (buf) this.setOceanAudioData(buf);
      })
      .catch(() => {
        this._oceanFetching = false;
      });
  }
  _decodeOceanBuffer(arrayBuffer) {
    if (!this.ctx || !arrayBuffer || this._oceanDecoding) return;
    this._oceanDecoding = true;
    const copy = typeof arrayBuffer.slice === 'function' ? arrayBuffer.slice(0) : arrayBuffer;
    try {
      const result = this.ctx.decodeAudioData(
        copy,
        (decoded) => {
          this._oceanDecoding = false;
          if (!decoded) return;
          this.oceanBuffer = decoded;
          this._startOceanSampleLoop();
        },
        () => {
          this._oceanDecoding = false;
        }
      );
      if (result && typeof result.then === 'function') {
        result.then((decoded) => {
          if (!this.oceanBuffer && decoded) {
            this._oceanDecoding = false;
            this.oceanBuffer = decoded;
            this._startOceanSampleLoop();
          }
        }).catch(() => {
          this._oceanDecoding = false;
        });
      }
    } catch {
      this._oceanDecoding = false;
    }
  }
  _startOceanSampleLoop() {
    if (!this.ctx || !this.oceanBuffer || !this.oceanSampleGain) return;
    if (this.oceanSource) {
      try {
        this.oceanSource.stop();
      } catch {
        // Ignore already-stopped source
      }
    }
    const src = this.ctx.createBufferSource();
    src.buffer = this.oceanBuffer;
    src.loop = true;
    src.connect(this.oceanSampleGain);
    src.start(0);
    this.oceanSource = src;

    const now = this.ctx.currentTime;
    this.oceanSampleGain.gain.setTargetAtTime(1.0, now, 0.75);
    if (this.oceanFallbackGain) {
      this.oceanFallbackGain.gain.setTargetAtTime(0.0, now, 0.75);
    }
  }
  setOceanProximity(shoreDist = 12.0, waveAmp = 1.0) {
    const prox = Math.max(0, Math.min(1, 1.0 - shoreDist / 34.0));
    const smoothProx = prox * prox * (3.0 - 2.0 * prox);
    const moodWave = 0.90 + 0.14 * Math.max(0.8, Math.min(1.3, waveAmp));
    const rainLift = this._rainMoodBoost > 0 ? 0.06 : 0.0;
    this._oceanTargetGain = Math.min(1.0, (0.38 + smoothProx * 0.54) * moodWave + rainLift);
    this._oceanTargetCutoff = 2500 + smoothProx * 5600;
    if (!this.initialized || !this.ctx || this.envProfile !== 'la-push') return;
    const now = this.ctx.currentTime;
    if (this.oceanMasterGain) {
      this.oceanMasterGain.gain.setTargetAtTime(this._oceanTargetGain, now, 0.28);
    }
    if (this.oceanFilter) {
      this.oceanFilter.frequency.setTargetAtTime(this._oceanTargetCutoff, now, 0.28);
    }
  }
  setMood(mood) {
    this._rainMoodBoost = mood && mood.rainIntensity ? mood.rainIntensity : 0;
    this.setEnvironmentProfile(this.envProfile);
  }
  startLaPushAmbientNodes() {
    this.laPushAmbientGain = this.ctx.createGain();
    this.laPushAmbientGain.gain.value = 0.0;
    this.laPushAmbientGain.connect(this.natureGain);

    // Subtle deep storm-cloud sky undertone blending smoothly behind ocean waves
    const cloudSrc = this.ctx.createBufferSource();
    cloudSrc.buffer = this.noiseBuffer;
    cloudSrc.loop = true;
    const cloudLp = this.ctx.createBiquadFilter();
    cloudLp.type = 'lowpass';
    cloudLp.frequency.value = 88;
    cloudLp.Q.value = 0.85;

    const cloudLfo = this.ctx.createOscillator();
    cloudLfo.type = 'sine';
    cloudLfo.frequency.value = 0.055; // Slow ~18s cloud drift
    const cloudDepth = this.ctx.createGain();
    cloudDepth.gain.value = 34;
    cloudLfo.connect(cloudDepth);
    cloudDepth.connect(cloudLp.frequency);

    this.thunderBedGain = this.ctx.createGain();
    this.thunderBedGain.gain.value = 0.55;
    cloudSrc.connect(cloudLp);
    cloudLp.connect(this.thunderBedGain);
    this.thunderBedGain.connect(this.laPushAmbientGain);
    cloudSrc.start();
    cloudLfo.start();
  }
  _clearLaPushAmbientTimers() {
    if (this._birdTimer) {
      clearTimeout(this._birdTimer);
      this._birdTimer = null;
    }
    if (this._thunderTimer) {
      clearTimeout(this._thunderTimer);
      this._thunderTimer = null;
    }
  }
  _startLaPushAmbientSchedulers() {
    if (!this._birdTimer) {
      const initialBirdMs = 4200 + Math.random() * 4500;
      this._birdTimer = setTimeout(() => this._tickLaPushSeabirds(), initialBirdMs);
    }
    if (!this._thunderTimer) {
      const initialThunderMs = 6800 + Math.random() * 5200;
      this._thunderTimer = setTimeout(() => this._tickLaPushThunder(), initialThunderMs);
    }
  }
  _tickLaPushSeabirds() {
    this._birdTimer = null;
    if (!this.initialized || !this.ctx || this.envProfile !== 'la-push') return;
    if (!this.isMuted && this.ctx.state === 'running') {
      this._playDistantSeabirdCall();
    }
    const nextMs = 13500 + Math.random() * 14500;
    this._birdTimer = setTimeout(() => this._tickLaPushSeabirds(), nextMs);
  }
  _playDistantSeabirdCall() {
    if (!this.ctx || !this.laPushAmbientGain) return;
    const now = this.ctx.currentTime;
    const calls = Math.random() < 0.45 ? 1 : Math.random() < 0.78 ? 2 : 3;
    const pan = (Math.random() * 1.45 - 0.72); // Spread across left/right offshore horizon

    const distFilter = this.ctx.createBiquadFilter();
    distFilter.type = 'lowpass';
    distFilter.frequency.value = 2150 + Math.random() * 600; // Fog-softened distance air rolloff
    distFilter.Q.value = 0.6;

    const wetBus = this.ctx.createGain();
    wetBus.gain.value = 0.36;
    const echoDelay = this.ctx.createDelay(0.6);
    echoDelay.delayTime.value = 0.24 + Math.random() * 0.12;
    const echoLp = this.ctx.createBiquadFilter();
    echoLp.type = 'lowpass';
    echoLp.frequency.value = 1350;
    const echoFb = this.ctx.createGain();
    echoFb.gain.value = 0.28;

    distFilter.connect(echoDelay);
    echoDelay.connect(echoLp);
    echoLp.connect(echoFb);
    echoFb.connect(echoDelay);
    echoLp.connect(wetBus);

    let outNode = distFilter;
    if (typeof this.ctx.createStereoPanner === 'function') {
      const panner = this.ctx.createStereoPanner();
      panner.pan.value = pan;
      distFilter.connect(panner);
      wetBus.connect(panner);
      outNode = panner;
    } else {
      wetBus.connect(this.laPushAmbientGain);
    }
    outNode.connect(this.laPushAmbientGain);

    for (let c = 0; c < calls; c++) {
      const start = now + c * (0.48 + Math.random() * 0.22);
      const dur = 0.42 + Math.random() * 0.24 - c * 0.04;
      const baseFreq = 620 + Math.random() * 170 - c * 28;

      const osc1 = this.ctx.createOscillator();
      osc1.type = 'triangle';
      osc1.frequency.setValueAtTime(baseFreq * 0.88, start);
      osc1.frequency.linearRampToValueAtTime(baseFreq * 1.16, start + dur * 0.26);
      osc1.frequency.exponentialRampToValueAtTime(baseFreq * 0.72, start + dur);

      const osc2 = this.ctx.createOscillator();
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(baseFreq * 1.76, start);
      osc2.frequency.linearRampToValueAtTime(baseFreq * 2.30, start + dur * 0.26);
      osc2.frequency.exponentialRampToValueAtTime(baseFreq * 1.40, start + dur);

      // Gentle raspy gull syrinx modulation
      const rasp = this.ctx.createOscillator();
      rasp.type = 'sine';
      rasp.frequency.value = 26 + Math.random() * 8;
      const raspGain = this.ctx.createGain();
      raspGain.gain.value = 16;
      rasp.connect(raspGain);
      raspGain.connect(osc1.frequency);

      const formant = this.ctx.createBiquadFilter();
      formant.type = 'bandpass';
      formant.frequency.value = baseFreq * 1.85;
      formant.Q.value = 1.65;

      const breath = this.ctx.createBufferSource();
      breath.buffer = this.noiseBuffer;
      const breathGain = this.ctx.createGain();
      breathGain.gain.value = 0.09;
      breath.connect(breathGain);
      breathGain.connect(formant);

      const g2 = this.ctx.createGain();
      g2.gain.value = 0.30;
      osc1.connect(formant);
      osc2.connect(g2);
      g2.connect(formant);

      const env = this.ctx.createGain();
      const peak = (0.036 + Math.random() * 0.018) * (c === 0 ? 1.0 : 0.82);
      env.gain.setValueAtTime(0.0001, start);
      env.gain.linearRampToValueAtTime(peak, start + 0.075);
      env.gain.setValueAtTime(peak * 0.88, start + dur * 0.45);
      env.gain.exponentialRampToValueAtTime(0.0001, start + dur);

      formant.connect(env);
      env.connect(distFilter);

      osc1.start(start);
      osc2.start(start);
      rasp.start(start);
      breath.start(start, Math.random() * 2.8, dur + 0.05);

      osc1.stop(start + dur + 0.04);
      osc2.stop(start + dur + 0.04);
      rasp.stop(start + dur + 0.04);
      breath.stop(start + dur + 0.05);
    }
  }
  _tickLaPushThunder() {
    this._thunderTimer = null;
    if (!this.initialized || !this.ctx || this.envProfile !== 'la-push') return;
    if (!this.isMuted && this.ctx.state === 'running') {
      this._playSoothingThunderRoll();
    }
    const baseWait = this._rainMoodBoost > 0 ? 15000 : 21000;
    const jitter = this._rainMoodBoost > 0 ? 12000 : 16000;
    this._thunderTimer = setTimeout(() => this._tickLaPushThunder(), baseWait + Math.random() * jitter);
  }
  _playSoothingThunderRoll() {
    if (!this.ctx || !this.laPushAmbientGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const pan = (Math.random() * 1.15 - 0.575);
    const stormScale = this._rainMoodBoost > 0 ? 1.25 : 0.92;
    const swells = 2 + (Math.random() < 0.6 ? 1 : 0);

    let dest = this.laPushAmbientGain;
    if (typeof this.ctx.createStereoPanner === 'function') {
      const panner = this.ctx.createStereoPanner();
      panner.pan.value = pan;
      panner.connect(this.laPushAmbientGain);
      dest = panner;
    }

    for (let s = 0; s < swells; s++) {
      const start = now + s * (0.85 + Math.random() * 0.75);
      const attack = 0.75 + Math.random() * 0.55;
      const tail = 3.6 + Math.random() * 2.8;
      const total = attack + tail;

      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.loop = true;

      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      const startCut = (185 + Math.random() * 65) * (s === 0 ? 1.0 : 0.84);
      lp.frequency.setValueAtTime(startCut, start);
      lp.frequency.exponentialRampToValueAtTime(52 + Math.random() * 18, start + total);
      lp.Q.value = 1.1;

      const env = this.ctx.createGain();
      const peak = (1.05 + Math.random() * 0.45) * stormScale * (s === 0 ? 1.0 : 0.78);
      env.gain.setValueAtTime(0.0001, start);
      env.gain.linearRampToValueAtTime(peak, start + attack);
      env.gain.exponentialRampToValueAtTime(Math.max(0.0001, peak * 0.36), start + attack + tail * 0.45);
      env.gain.exponentialRampToValueAtTime(0.0001, start + total);

      src.connect(lp);
      lp.connect(env);
      env.connect(dest);

      src.start(start, Math.random() * 2.5);
      src.stop(start + total + 0.1);
    }
  }
  setMusicTrackEnabled(enabled) {
    this.musicTrackEnabled = Boolean(enabled);
    if (this.initialized && this.ctx) {
      this.setEnvironmentProfile(this.envProfile);
    }
    return this.musicTrackEnabled;
  }
  toggleMusicMode() {
    return this.setMusicTrackEnabled(!this.musicTrackEnabled);
  }
  _playNextLofiChord() {
    if (!this.ctx || this.musicTrackEnabled || this.envProfile === 'la-push') return;
    const now=this.ctx.currentTime; const chord=this.progressions[this.chordStep%this.progressions.length]; this.chordStep++;
    const lp=this.ctx.createBiquadFilter(); lp.type='lowpass';
    lp.frequency.setValueAtTime(880,now); lp.frequency.exponentialRampToValueAtTime(420,now+4.4);
    lp.connect(this.chordBusGain || this.musicGain);
    const wow=this.ctx.createOscillator(); wow.frequency.value=1.6;
    const wd=this.ctx.createGain(); wd.gain.value=2.8;
    wow.connect(wd); wow.start(now); wow.stop(now+4.8);
    chord.forEach((freq,idx)=>{
      const st=now+idx*0.045;
      const o1=this.ctx.createOscillator(); const o2=this.ctx.createOscillator();
      o1.type='triangle'; o2.type='sine';
      o1.frequency.setValueAtTime(freq,st); o2.frequency.setValueAtTime(freq*1.002,st);
      wd.connect(o1.detune); wd.connect(o2.detune);
      const env=this.ctx.createGain();
      env.gain.setValueAtTime(0.0001,st);
      env.gain.linearRampToValueAtTime(0.055,st+0.18);
      env.gain.exponentialRampToValueAtTime(0.028,st+1.8);
      env.gain.exponentialRampToValueAtTime(0.0001,st+4.6);
      o1.connect(env); o2.connect(env); env.connect(lp);
      o1.start(st); o2.start(st); o1.stop(st+4.7); o2.stop(st+4.7);
    });
  }
  startLofiChords() {
    if (this.chordTimer) return;
    this._playNextLofiChord();
    this.chordTimer = setInterval(() => this._playNextLofiChord(), 4600);
  }
  stopLofiChords() {
    if (this.chordTimer) {
      clearInterval(this.chordTimer);
      this.chordTimer = null;
    }
  }
  setEnvironmentProfile(profile = 'forest') {
    this.envProfile = profile;
    const isMeadow = profile === 'meadow';
    const isBella = profile === 'bella-house';
    const isLaPush = profile === 'la-push';
    this.progressions = (isMeadow || isBella) ? this.meadowProgressions : this.forestProgressions;
    if (!this.initialized || !this.ctx) return;
    const now = this.ctx.currentTime;
    const rainBase = isMeadow ? 0.02 : isLaPush ? 0.02 : isBella ? 0.14 : 0.42;
    const rainTarget = this._rainMoodBoost > 0
      ? (isMeadow ? 0.28 : isLaPush ? 0.36 : isBella ? 0.46 : 0.64)
      : rainBase;
    if (this.rainGain) {
      this.rainGain.gain.setTargetAtTime(rainTarget, now, 0.65);
    }
    if (this.windGain) {
      this.windGain.gain.setTargetAtTime(isMeadow ? 0.48 : isLaPush ? 0.34 : isBella ? 0.56 : 0.85, now, 0.65);
    }
    if (this.windFilter) {
      this.windFilter.frequency.setTargetAtTime(isMeadow ? 460 : isLaPush ? 310 : isBella ? 380 : 320, now, 0.65);
    }
    if (this.musicTrackEnabled) {
      if (this.vinylGain) {
        this.vinylGain.gain.setTargetAtTime(0.0, now, 0.45);
      }
      if (this.chordBusGain) {
        this.chordBusGain.gain.setTargetAtTime(0.0, now, 0.45);
      }
      this.stopLofiChords();
      if (this.forestTrackGain && this.meadowTrackGain) {
        if (isLaPush) {
          this.forestTrackGain.gain.setTargetAtTime(0.0, now, 0.55);
          this.meadowTrackGain.gain.setTargetAtTime(0.0, now, 0.55);
        } else if (isMeadow) {
          this._ensureTrackAudioLoaded('meadow');
          if (this._tracks.meadow.buffer && !this._tracks.meadow.source) {
            this._startTrackLoop('meadow');
          }
          this.meadowTrackGain.gain.setTargetAtTime(1.0, now, 0.75);
          this.forestTrackGain.gain.setTargetAtTime(0.0, now, 0.55);
        } else {
          this._ensureTrackAudioLoaded('forest');
          if (this._tracks.forest.buffer && !this._tracks.forest.source) {
            this._startTrackLoop('forest');
          }
          this.forestTrackGain.gain.setTargetAtTime(1.0, now, 0.75);
          this.meadowTrackGain.gain.setTargetAtTime(0.0, now, 0.55);
        }
      }
    } else {
      if (this.forestTrackGain) {
        this.forestTrackGain.gain.setTargetAtTime(0.0, now, 0.45);
      }
      if (this.meadowTrackGain) {
        this.meadowTrackGain.gain.setTargetAtTime(0.0, now, 0.45);
      }
      if (this.vinylGain) {
        this.vinylGain.gain.setTargetAtTime(isMeadow ? 0.14 : isLaPush ? 0.12 : isBella ? 0.18 : 0.25, now, 0.65);
      }
      if (this.chordBusGain) {
        this.chordBusGain.gain.setTargetAtTime(isLaPush ? 0.0 : 1.0, now, 0.55);
      }
      this.startLofiChords();
    }
    if (this.oceanMasterGain) {
      if (isLaPush) {
        this._ensureOceanAudioLoaded();
        if (this.oceanBuffer && !this.oceanSource) {
          this._startOceanSampleLoop();
        }
        this.oceanMasterGain.gain.setTargetAtTime(this._oceanTargetGain, now, 0.95);
        if (this.oceanFilter) {
          this.oceanFilter.frequency.setTargetAtTime(this._oceanTargetCutoff, now, 0.5);
        }
      } else {
        this.oceanMasterGain.gain.setTargetAtTime(0.0, now, 0.55);
      }
    }
    if (this.laPushAmbientGain) {
      if (isLaPush) {
        this.laPushAmbientGain.gain.setTargetAtTime(1.0, now, 1.1);
        if (this.thunderBedGain) {
          this.thunderBedGain.gain.setTargetAtTime(this._rainMoodBoost > 0 ? 0.95 : 0.55, now, 0.9);
        }
        this._startLaPushAmbientSchedulers();
      } else {
        this.laPushAmbientGain.gain.setTargetAtTime(0.0, now, 0.55);
        this._clearLaPushAmbientTimers();
      }
    }
  }
  triggerFootstep() {
    if(!this.initialized||!this.ctx||this.isMuted) return;
    const now=this.ctx.currentTime;
    const isMeadow = this.envProfile === 'meadow';
    const isLaPush = this.envProfile === 'la-push';
    const isRoad = this.envProfile === 'lonely-road' || this.envProfile === 'bella-house';
    const isRocky = this.envProfile === 'downhill-path' || this.envProfile === 'uphill-path';

    if (isLaPush) {
      // Calm, unhurried soft damp-sand step: cushion sub-thump + hushed warm sand brush
      const thud = this.ctx.createOscillator();
      thud.type = 'sine';
      const bf = 42 + Math.random() * 8;
      thud.frequency.setValueAtTime(bf, now);
      thud.frequency.exponentialRampToValueAtTime(24, now + 0.14);
      const tg = this.ctx.createGain();
      tg.gain.setValueAtTime(0.0001, now);
      tg.gain.linearRampToValueAtTime(0.048, now + 0.036);
      tg.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
      thud.connect(tg);
      tg.connect(this.stepsGain);
      thud.start(now);
      thud.stop(now + 0.17);

      const sand = this.ctx.createBufferSource();
      sand.buffer = this.noiseBuffer;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 840 + Math.random() * 240;
      lp.Q.value = 0.65;
      const sg = this.ctx.createGain();
      sg.gain.setValueAtTime(0.0001, now);
      sg.gain.linearRampToValueAtTime(0.15 + Math.random() * 0.03, now + 0.048);
      sg.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);
      sand.connect(lp);
      lp.connect(sg);
      sg.connect(this.stepsGain);
      sand.start(now, Math.random() * 3.1, 0.26);
      return;
    }

    const thud=this.ctx.createOscillator(); thud.type='sine';
    const bf=(isMeadow ? 56 : isRoad ? 82 : isRocky ? 76 : 68)+Math.random()*14;
    thud.frequency.setValueAtTime(bf,now); thud.frequency.exponentialRampToValueAtTime(isRoad ? 34 : isRocky ? 32 : 28,now+0.11);
    const tg=this.ctx.createGain();
    tg.gain.setValueAtTime(0.001,now); tg.gain.linearRampToValueAtTime(isMeadow ? 0.11 : isRoad ? 0.25 : 0.22,now+0.015);
    tg.gain.exponentialRampToValueAtTime(0.001,now+(isRoad ? 0.10 : 0.13));
    thud.connect(tg); tg.connect(this.stepsGain); thud.start(now); thud.stop(now+0.14);
    const cr=this.ctx.createBufferSource(); cr.buffer=this.noiseBuffer;
    const f=this.ctx.createBiquadFilter(); f.type='bandpass';
    f.frequency.value=(isMeadow ? 1700 : isRoad ? 1480 : isRocky ? 1360 : 1100)+Math.random()*650; f.Q.value=isMeadow ? 1.1 : isRoad ? 1.8 : isRocky ? 1.65 : 1.4;
    const cg=this.ctx.createGain();
    cg.gain.setValueAtTime(0.001,now); cg.gain.linearRampToValueAtTime((isMeadow ? 0.18 : isRoad ? 0.24 : 0.28)+Math.random()*0.07,now+0.025);
    cg.gain.exponentialRampToValueAtTime(0.001,now+(isRoad ? 0.14 : 0.19));
    cr.connect(f); f.connect(cg); cg.connect(this.stepsGain);
    cr.start(now,Math.random()*3.2,0.22);
  }
  setVolume(ch,v){
    this.volumes[ch]=v; if(!this.initialized) return;
    const now=this.ctx.currentTime;
    if(ch==='master'&&!this.isMuted) this.masterGain.gain.setTargetAtTime(v,now,0.05);
    else if(ch==='music'||ch==='lofi') this.musicGain.gain.setTargetAtTime(v,now,0.05);
    else if(ch==='nature') this.natureGain.gain.setTargetAtTime(v,now,0.05);
    else if(ch==='steps') this.stepsGain.gain.setTargetAtTime(v,now,0.05);
  }
  toggleMute(){
    this.isMuted=!this.isMuted;
    if(this.initialized){
      const t=this.isMuted?0:this.volumes.master;
      this.masterGain.gain.setTargetAtTime(t,this.ctx.currentTime,0.05);
    }
    return this.isMuted;
  }
}
