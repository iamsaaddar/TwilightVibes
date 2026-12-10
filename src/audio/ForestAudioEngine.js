import { AUDIO_DEFAULTS } from '../config/settings.js';

export class ForestAudioEngine {
  constructor() {
    this.ctx = null; this.initialized = false; this.isMuted = false;
    this.volumes = { ...AUDIO_DEFAULTS.volumes };
    this.masterGain = null; this.lofiGain = null; this.natureGain = null; this.stepsGain = null;
    this.noiseBuffer = null; this.chordTimer = null; this.chordStep = 0;
    this.rainGain = null; this.windGain = null; this.windFilter = null; this.vinylGain = null;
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
    this.lofiGain = this.ctx.createGain(); this.lofiGain.gain.value = this.volumes.lofi;
    this.natureGain = this.ctx.createGain(); this.natureGain.gain.value = this.volumes.nature;
    this.stepsGain = this.ctx.createGain(); this.stepsGain.gain.value = this.volumes.steps;
    this.lofiGain.connect(comp); this.natureGain.connect(comp); this.stepsGain.connect(comp);
    comp.connect(this.masterGain); this.masterGain.connect(this.ctx.destination);
    this.noiseBuffer = this.createNoiseBuffer(4.0);
    this.startRainAndWind(); this.startVinylCrackle(); this.startLofiChords();
    this.initialized = true;
    this.setEnvironmentProfile(this.envProfile);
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
    const g=this.ctx.createGain(); g.gain.value=0.25;
    this.vinylGain = g;
    src.connect(f); f.connect(g); g.connect(this.lofiGain); src.start();
  }
  setMood(mood) {
    this._rainMoodBoost = mood && mood.rainIntensity ? mood.rainIntensity : 0;
    this.setEnvironmentProfile(this.envProfile);
  }
  setEnvironmentProfile(profile = 'forest') {
    this.envProfile = profile;
    const isMeadow = profile === 'meadow';
    const isBella = profile === 'bella-house';
    const isLaPush = profile === 'la-push';
    this.progressions = (isMeadow || isBella) ? this.meadowProgressions : this.forestProgressions;
    if (!this.initialized || !this.ctx) return;
    const now = this.ctx.currentTime;
    const rainBase = isMeadow ? 0.02 : isLaPush ? 0.04 : isBella ? 0.14 : 0.42;
    const rainTarget = this._rainMoodBoost > 0
      ? (isMeadow ? 0.28 : isLaPush ? 0.48 : isBella ? 0.46 : 0.64)
      : rainBase;
    if (this.rainGain) {
      this.rainGain.gain.setTargetAtTime(rainTarget, now, 0.65);
    }
    if (this.windGain) {
      this.windGain.gain.setTargetAtTime(isMeadow ? 0.48 : isLaPush ? 0.96 : isBella ? 0.56 : 0.85, now, 0.65);
    }
    if (this.windFilter) {
      this.windFilter.frequency.setTargetAtTime(isMeadow ? 460 : isLaPush ? 390 : isBella ? 380 : 320, now, 0.65);
    }
    if (this.vinylGain) {
      this.vinylGain.gain.setTargetAtTime(isMeadow ? 0.14 : isLaPush ? 0.16 : isBella ? 0.18 : 0.25, now, 0.65);
    }
  }
  startLofiChords() {
    const play = () => {
      if(!this.ctx) return;
      const now=this.ctx.currentTime; const chord=this.progressions[this.chordStep%this.progressions.length]; this.chordStep++;
      const lp=this.ctx.createBiquadFilter(); lp.type='lowpass';
      lp.frequency.setValueAtTime(880,now); lp.frequency.exponentialRampToValueAtTime(420,now+4.4);
      lp.connect(this.lofiGain);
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
    };
    play(); this.chordTimer=setInterval(play,4600);
  }
  triggerFootstep() {
    if(!this.initialized||!this.ctx||this.isMuted) return;
    const now=this.ctx.currentTime;
    const isMeadow = this.envProfile === 'meadow';
    const isLaPush = this.envProfile === 'la-push';
    const isRoad = this.envProfile === 'lonely-road' || this.envProfile === 'bella-house';
    const isRocky = this.envProfile === 'downhill-path' || this.envProfile === 'uphill-path';
    const thud=this.ctx.createOscillator(); thud.type='sine';
    const bf=(isMeadow ? 56 : isLaPush ? 62 : isRoad ? 82 : isRocky ? 76 : 68)+Math.random()*14;
    thud.frequency.setValueAtTime(bf,now); thud.frequency.exponentialRampToValueAtTime(isRoad ? 34 : isRocky ? 32 : 28,now+0.11);
    const tg=this.ctx.createGain();
    tg.gain.setValueAtTime(0.001,now); tg.gain.linearRampToValueAtTime(isMeadow ? 0.11 : isLaPush ? 0.14 : isRoad ? 0.25 : 0.22,now+0.015);
    tg.gain.exponentialRampToValueAtTime(0.001,now+(isRoad ? 0.10 : 0.13));
    thud.connect(tg); tg.connect(this.stepsGain); thud.start(now); thud.stop(now+0.14);
    const cr=this.ctx.createBufferSource(); cr.buffer=this.noiseBuffer;
    const f=this.ctx.createBiquadFilter(); f.type='bandpass';
    f.frequency.value=(isMeadow ? 1700 : isLaPush ? 1450 : isRoad ? 1480 : isRocky ? 1360 : 1100)+Math.random()*650; f.Q.value=isMeadow ? 1.1 : isLaPush ? 1.0 : isRoad ? 1.8 : isRocky ? 1.65 : 1.4;
    const cg=this.ctx.createGain();
    cg.gain.setValueAtTime(0.001,now); cg.gain.linearRampToValueAtTime((isMeadow ? 0.18 : isLaPush ? 0.22 : isRoad ? 0.24 : 0.28)+Math.random()*0.07,now+0.025);
    cg.gain.exponentialRampToValueAtTime(0.001,now+(isRoad ? 0.14 : 0.19));
    cr.connect(f); f.connect(cg); cg.connect(this.stepsGain);
    cr.start(now,Math.random()*3.2,0.22);
  }
  setVolume(ch,v){
    this.volumes[ch]=v; if(!this.initialized) return;
    const now=this.ctx.currentTime;
    if(ch==='master'&&!this.isMuted) this.masterGain.gain.setTargetAtTime(v,now,0.05);
    else if(ch==='lofi') this.lofiGain.gain.setTargetAtTime(v,now,0.05);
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
