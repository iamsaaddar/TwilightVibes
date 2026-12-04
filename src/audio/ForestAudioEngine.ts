import { AudioChannel, AudioVolumes, DEFAULT_VOLUMES } from '../types/forest';

export class ForestAudioEngine {
  private ctx: AudioContext | null = null;
  public initialized = false;
  public isMuted = false;
  public volumes: AudioVolumes = { ...DEFAULT_VOLUMES };

  private masterGain: GainNode | null = null;
  private lofiGain: GainNode | null = null;
  private natureGain: GainNode | null = null;
  private stepsGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private chordTimer: number | null = null;
  private chordStep = 0;

  private readonly progressions: number[][] = [
    [174.61, 220.0, 261.63, 329.63, 392.0],
    [164.81, 196.0, 246.94, 293.66, 392.0],
    [146.83, 174.61, 220.0, 261.63, 329.63],
    [130.81, 196.0, 246.94, 293.66, 329.63],
  ];

  public init(): void {
    if (this.initialized) return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 18;
    comp.ratio.value = 4;
    comp.attack.value = 0.02;
    comp.release.value = 0.25;

    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.isMuted ? 0 : this.volumes.master;

    this.lofiGain = this.ctx.createGain();
    this.lofiGain.gain.value = this.volumes.lofi;

    this.natureGain = this.ctx.createGain();
    this.natureGain.gain.value = this.volumes.nature;

    this.stepsGain = this.ctx.createGain();
    this.stepsGain.gain.value = this.volumes.steps;

    this.lofiGain.connect(comp);
    this.natureGain.connect(comp);
    this.stepsGain.connect(comp);
    comp.connect(this.masterGain);
    this.masterGain.connect(this.ctx.destination);

    this.noiseBuffer = this.createNoiseBuffer(4.0);
    this.startRainAndWind();
    this.startVinylCrackle();
    this.startLofiChords();
    this.initialized = true;
  }

  public resume(): void {
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  private createNoiseBuffer(seconds: number): AudioBuffer {
    const ctx = this.ctx!;
    const n = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, n, ctx.sampleRate);
    const out = buf.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    for (let i = 0; i < n; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.969 * b2 + w * 0.153852;
      b3 = 0.8665 * b3 + w * 0.3104856;
      b4 = 0.55 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.016898;
      out[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.04;
      b6 = w * 0.115926;
    }
    return buf;
  }

  private startRainAndWind(): void {
    const ctx = this.ctx!;
    if (!this.noiseBuffer || !this.natureGain) return;

    const rain = ctx.createBufferSource();
    rain.buffer = this.noiseBuffer;
    rain.loop = true;
    const rf = ctx.createBiquadFilter();
    rf.type = 'bandpass';
    rf.frequency.value = 1650;
    rf.Q.value = 0.55;
    const rg = ctx.createGain();
    rg.gain.value = 0.42;
    rain.connect(rf);
    rf.connect(rg);
    rg.connect(this.natureGain);
    rain.start();

    const wind = ctx.createBufferSource();
    wind.buffer = this.noiseBuffer;
    wind.loop = true;
    const wf = ctx.createBiquadFilter();
    wf.type = 'lowpass';
    wf.frequency.value = 320;
    wf.Q.value = 2.4;

    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 0.09;
    const lg = ctx.createGain();
    lg.gain.value = 180;
    lfo.connect(lg);
    lg.connect(wf.frequency);

    const wg = ctx.createGain();
    wg.gain.value = 0.85;
    wind.connect(wf);
    wf.connect(wg);
    wg.connect(this.natureGain);
    wind.start();
    lfo.start();
  }

  private startVinylCrackle(): void {
    const ctx = this.ctx!;
    if (!this.lofiGain) return;
    const n = ctx.sampleRate * 5;
    const buf = ctx.createBuffer(1, n, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) {
      const r = Math.random();
      d[i] =
        r > 0.9988 ? (Math.random() * 2 - 1) * 0.28 : (Math.random() * 2 - 1) * 0.004;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 1800;
    const g = ctx.createGain();
    g.gain.value = 0.25;
    src.connect(f);
    f.connect(g);
    g.connect(this.lofiGain);
    src.start();
  }

  private startLofiChords(): void {
    const play = () => {
      if (!this.ctx || !this.lofiGain) return;
      const now = this.ctx.currentTime;
      const chord = this.progressions[this.chordStep % this.progressions.length];
      this.chordStep++;

      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(880, now);
      lp.frequency.exponentialRampToValueAtTime(420, now + 4.4);
      lp.connect(this.lofiGain);

      const wow = this.ctx.createOscillator();
      wow.frequency.value = 1.6;
      const wd = this.ctx.createGain();
      wd.gain.value = 2.8;
      wow.connect(wd);
      wow.start(now);
      wow.stop(now + 4.8);

      chord.forEach((freq, idx) => {
        const ctx = this.ctx!;
        const st = now + idx * 0.045;
        const o1 = ctx.createOscillator();
        const o2 = ctx.createOscillator();
        o1.type = 'triangle';
        o2.type = 'sine';
        o1.frequency.setValueAtTime(freq, st);
        o2.frequency.setValueAtTime(freq * 1.002, st);
        wd.connect(o1.detune);
        wd.connect(o2.detune);

        const env = ctx.createGain();
        env.gain.setValueAtTime(0.0001, st);
        env.gain.linearRampToValueAtTime(0.055, st + 0.18);
        env.gain.exponentialRampToValueAtTime(0.028, st + 1.8);
        env.gain.exponentialRampToValueAtTime(0.0001, st + 4.6);

        o1.connect(env);
        o2.connect(env);
        env.connect(lp);
        o1.start(st);
        o2.start(st);
        o1.stop(st + 4.7);
        o2.stop(st + 4.7);
      });
    };

    play();
    this.chordTimer = window.setInterval(play, 4600);
  }

  public triggerFootstep(): void {
    if (
      !this.initialized ||
      !this.ctx ||
      this.isMuted ||
      !this.stepsGain ||
      !this.noiseBuffer
    ) {
      return;
    }
    const now = this.ctx.currentTime;
    const thud = this.ctx.createOscillator();
    thud.type = 'sine';
    const bf = 68 + Math.random() * 14;
    thud.frequency.setValueAtTime(bf, now);
    thud.frequency.exponentialRampToValueAtTime(28, now + 0.11);

    const tg = this.ctx.createGain();
    tg.gain.setValueAtTime(0.001, now);
    tg.gain.linearRampToValueAtTime(0.22, now + 0.015);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    thud.connect(tg);
    tg.connect(this.stepsGain);
    thud.start(now);
    thud.stop(now + 0.14);

    const cr = this.ctx.createBufferSource();
    cr.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 1100 + Math.random() * 650;
    f.Q.value = 1.4;

    const cg = this.ctx.createGain();
    cg.gain.setValueAtTime(0.001, now);
    cg.gain.linearRampToValueAtTime(0.28 + Math.random() * 0.08, now + 0.035);
    cg.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
    cr.connect(f);
    f.connect(cg);
    cg.connect(this.stepsGain);
    cr.start(now, Math.random() * 3.2, 0.22);
  }

  public setVolume(ch: AudioChannel, v: number): void {
    this.volumes[ch] = v;
    if (!this.initialized || !this.ctx) return;
    const now = this.ctx.currentTime;
    if (ch === 'master' && !this.isMuted && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(v, now, 0.05);
    } else if (ch === 'lofi' && this.lofiGain) {
      this.lofiGain.gain.setTargetAtTime(v, now, 0.05);
    } else if (ch === 'nature' && this.natureGain) {
      this.natureGain.gain.setTargetAtTime(v, now, 0.05);
    } else if (ch === 'steps' && this.stepsGain) {
      this.stepsGain.gain.setTargetAtTime(v, now, 0.05);
    }
  }

  public toggleMute(): boolean {
    this.isMuted = !this.isMuted;
    if (this.initialized && this.ctx && this.masterGain) {
      const target = this.isMuted ? 0 : this.volumes.master;
      this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.05);
    }
    return this.isMuted;
  }

  public dispose(): void {
    if (this.chordTimer !== null) {
      window.clearInterval(this.chordTimer);
      this.chordTimer = null;
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.initialized = false;
  }
}
