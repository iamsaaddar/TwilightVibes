import { ASSETS } from '../config/assets.js';
import { MOOD_PRESETS } from '../config/moods.js';
import {
  CAMERA_SETTINGS,
  RENDER_SETTINGS,
  SIMULATION_DEFAULTS
} from '../config/settings.js';
import { ForestAudioEngine } from '../audio/ForestAudioEngine.js';
import { EnvironmentBuilder } from '../environment/EnvironmentBuilder.js';
import { getTerrainHeight } from '../environment/Terrain.js';
import { getTrailCenterX } from '../environment/Trails.js';
import { FilmGrainShader, GodRaysShader } from '../rendering/Shaders.js';

const THREE = window.THREE;

export class ForestSimulation {
  constructor(hud = null) {
    this.container = document.getElementById('canvas-container');
    this.hud = hud;
    this.audio = new ForestAudioEngine();
    this.ready = false;

    this.isWalking = SIMULATION_DEFAULTS.isWalking;
    this.isAutoWalk = SIMULATION_DEFAULTS.isAutoWalk;
    this.walkSpeed = SIMULATION_DEFAULTS.walkSpeed;
    this.highDetail = SIMULATION_DEFAULTS.highDetail;
    this.currentMood = SIMULATION_DEFAULTS.currentMood;

    this.playerPos = new THREE.Vector3(0, SIMULATION_DEFAULTS.playerHeight, 0);
    this.lookYaw = SIMULATION_DEFAULTS.initialYaw;
    this.lookPitch = SIMULATION_DEFAULTS.initialPitch;
    this.targetYaw = SIMULATION_DEFAULTS.initialYaw;
    this.targetPitch = SIMULATION_DEFAULTS.initialPitch;
    this.isDragging = false; this.prevMouse = {x:0,y:0};
    this.keys = {};

    this.walkCycle = 0; this.lastStepHalfCycle = 0;

    this.textures = {};
    this.environment = null;
    this.initThree();
    this.initLighting();
    this.loadAssets().then(()=>{
      this.environment = new EnvironmentBuilder(this.scene, this.renderer, this.textures, this.currentMood);
      this.environment.build();
      this.initPostProcessing();
      this.bindEvents();
      this.ready = true;
      this.environment.updateInstances(0, this.highDetail);
      window.dispatchEvent(new Event('forest-ready'));
    });
  }

  initThree() {
    this.scene = new THREE.Scene();
    const mood = MOOD_PRESETS[this.currentMood];
    this.scene.background = new THREE.Color(mood.sky);
    this.scene.fog = new THREE.FogExp2(mood.fog, mood.fogDensity);

    this.camera = new THREE.PerspectiveCamera(
      CAMERA_SETTINGS.fov,
      innerWidth/innerHeight,
      CAMERA_SETTINGS.near,
      CAMERA_SETTINGS.far
    );
    this.camera.position.copy(this.playerPos);

    this.renderer = new THREE.WebGLRenderer({ antialias:true, powerPreference:'high-performance' });
    this.renderer.setSize(innerWidth, innerHeight);
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, RENDER_SETTINGS.maxPixelRatio));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = RENDER_SETTINGS.toneMappingExposure;
    this.renderer.outputEncoding = THREE.sRGBEncoding;
    this.container.appendChild(this.renderer.domElement);
  }

  initLighting() {
    const m = MOOD_PRESETS[this.currentMood];
    this.hemiLight = new THREE.HemisphereLight(m.hemiSky, m.hemiGround, m.hemiIntensity);
    this.scene.add(this.hemiLight);

    this.dirLight = new THREE.DirectionalLight(m.dirColor, m.dirIntensity);
    this.dirLight.position.set(10, 26, -14);
    this.dirLight.castShadow = true;
    this.dirLight.shadow.mapSize.set(RENDER_SETTINGS.shadowMapSize, RENDER_SETTINGS.shadowMapSize);
    this.dirLight.shadow.camera.near = 2;
    this.dirLight.shadow.camera.far = 52;
    const d = 12;
    this.dirLight.shadow.camera.left = -d;
    this.dirLight.shadow.camera.right = d;
    this.dirLight.shadow.camera.top = d;
    this.dirLight.shadow.camera.bottom = -d;
    this.dirLight.shadow.bias = -0.0008;
    this.dirLight.shadow.radius = 2.0;
    this.scene.add(this.dirLight, this.dirLight.target);
  }

  async loadAssets() {
    const tl = new THREE.TextureLoader();
    tl.setCrossOrigin('anonymous');
    const load = (url, srgb=false) => new Promise((res,rej)=>{
      tl.load(url, tex=>{
        if(srgb) tex.encoding = THREE.sRGBEncoding;
        tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
        tex.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
        res(tex);
      }, undefined, rej);
    });
    const bar = document.getElementById('loading-bar');
    const label = document.getElementById('loading-label');
    const steps = [
      ['bark-map', ASSETS.bark.map, true], ['bark-nor', ASSETS.bark.normalMap],
      ['bark-rough', ASSETS.bark.roughnessMap],
      ['ground-map', ASSETS.ground.map, true], ['ground-nor', ASSETS.ground.normalMap],
      ['ground-rough', ASSETS.ground.roughnessMap], ['ground-height', ASSETS.ground.heightMap],
      ['fir-map', ASSETS.firTwig.map, true], ['fir-alpha', ASSETS.firTwig.alpha],
      ['fern-map', ASSETS.fern.map, true], ['fern-alpha', ASSETS.fern.alpha]
    ];
    for(let i=0;i<steps.length;i++){
      const [key,url,srgb] = steps[i];
      const msg = `Loading ${key}… (${i+1}/${steps.length})`;
      if (this.hud) this.hud.setLoadingProgress(undefined, msg);
      else if (label) label.textContent = msg;
      this.textures[key] = await load(url, srgb);
      const pct = Math.round(((i+1)/steps.length)*100);
      if (this.hud) this.hud.setLoadingProgress(pct);
      else if (bar) bar.style.width = `${pct}%`;
    }
    if (this.hud) this.hud.setLoadingProgress(100, 'Assets ready');
    else if (label) label.textContent = 'Assets ready';
  }

  getTrailCenterX(z) {
    return getTrailCenterX(z);
  }

  getTerrainHeight(x, z) {
    return getTerrainHeight(x, z);
  }

  initPostProcessing() {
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

  setMood(key) {
    if(!MOOD_PRESETS[key]) return;
    this.currentMood=key; const m=MOOD_PRESETS[key];
    this.scene.background.setHex(m.sky);
    this.scene.fog.color.setHex(m.fog);
    this.scene.fog.density=m.fogDensity;
    this.dirLight.color.setHex(m.dirColor);
    this.dirLight.intensity=m.dirIntensity;
    this.hemiLight.color.setHex(m.hemiSky);
    this.hemiLight.groundColor.setHex(m.hemiGround);
    this.hemiLight.intensity=m.hemiIntensity;
    if (this.environment) this.environment.setMood(m);
    if (this.hud) this.hud.setStatusSubtitle(m.label);
    else {
      const el = document.getElementById('status-subtitle');
      if (el) el.textContent = m.label;
    }
  }

  /* ==========================================================================
     FIXED QUALITY TOGGLE — recreates depth texture after composer.setSize()
     so the god-rays depth mask stays valid
     ========================================================================== */
  toggleQuality() {
    this.highDetail = !this.highDetail;
    this.dirLight.castShadow = this.highDetail;
    if (this.bloomPass) this.bloomPass.enabled = this.highDetail;
    if (this.godRaysPass) this.godRaysPass.enabled = this.highDetail;
    this.renderer.setPixelRatio(
      this.highDetail ? Math.min(devicePixelRatio, RENDER_SETTINGS.maxPixelRatio) : RENDER_SETTINGS.perfPixelRatio
    );
    this.resizePostProcessing();
    if (this.hud) this.hud.setQualityLabel(this.highDetail);
    else {
      const el = document.getElementById('quality-label');
      if (el) el.textContent = this.highDetail ? 'High' : 'Perf';
    }
  }

  resizePostProcessing() {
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

  bindEvents() {
    addEventListener('resize',()=>{
      this.camera.aspect=innerWidth/innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(innerWidth,innerHeight);
      this.resizePostProcessing();
    });

    const down=(x,y)=>{ this.isDragging=true; this.prevMouse={x,y}; };
    const move=(x,y)=>{
      if(!this.isDragging) return;
      const dx=x-this.prevMouse.x, dy=y-this.prevMouse.y;
      this.prevMouse={x,y};
      this.targetYaw-=dx*0.0032;
      this.targetPitch=THREE.MathUtils.clamp(this.targetPitch-dy*0.0025,-0.55,0.65);
    };
    const up=()=>{ this.isDragging=false; };

    this.renderer.domElement.addEventListener('mousedown',e=>down(e.clientX,e.clientY));
    addEventListener('mousemove',e=>move(e.clientX,e.clientY));
    addEventListener('mouseup',up);
    this.renderer.domElement.addEventListener('touchstart',e=>{
      if(e.touches.length===1) down(e.touches[0].clientX,e.touches[0].clientY);
    },{passive:true});
    addEventListener('touchmove',e=>{
      if(e.touches.length===1) move(e.touches[0].clientX,e.touches[0].clientY);
    },{passive:true});
    addEventListener('touchend',up);

    addEventListener('keydown',e=>{
      this.keys[e.code]=true;
      if(e.code==='KeyH' && window.toggleHUD) window.toggleHUD();
    });
    addEventListener('keyup',e=>{ this.keys[e.code]=false; });
  }

  update(dt,elapsed) {
    if(!this.ready) return;

    this.environment.updateWind(elapsed);

    let fwd=0, str=0;
    if(this.isAutoWalk){
      if(this.isWalking) fwd=1.95*this.walkSpeed;
      const tx=this.getTrailCenterX(this.playerPos.z);
      this.playerPos.x=THREE.MathUtils.lerp(this.playerPos.x,tx,dt*2.5);
      if(!this.isDragging){
        const ah=this.getTrailCenterX(this.playerPos.z-8);
        const cy=Math.atan2(-(ah-this.playerPos.x),8)*0.65;
        this.targetYaw=THREE.MathUtils.lerp(this.targetYaw,cy,dt*1.4);
        this.targetPitch=THREE.MathUtils.lerp(this.targetPitch,0.01,dt*1.2);
      }
    } else {
      const sp=2.4*this.walkSpeed;
      if(this.keys['KeyW']||this.keys['ArrowUp']) fwd+=sp;
      if(this.keys['KeyS']||this.keys['ArrowDown']) fwd-=sp*0.7;
      if(this.keys['KeyA']||this.keys['ArrowLeft']) str-=sp*0.8;
      if(this.keys['KeyD']||this.keys['ArrowRight']) str+=sp*0.8;
    }

    if(Math.abs(fwd)>0.01||Math.abs(str)>0.01){
      if(this.isAutoWalk){ this.playerPos.z-=fwd*dt; }
      else{
        const f=new THREE.Vector3(-Math.sin(this.lookYaw),0,-Math.cos(this.lookYaw));
        const r=new THREE.Vector3(Math.cos(this.lookYaw),0,-Math.sin(this.lookYaw));
        this.playerPos.addScaledVector(f,fwd*dt);
        this.playerPos.addScaledVector(r,str*dt);
      }
    }

    const gy=this.getTerrainHeight(this.playerPos.x,this.playerPos.z);
    const spd=Math.hypot(fwd,str);
    let by=0,bx=0,roll=0;
    if(spd>0.1){
      const sf=3.1*(spd/1.95); this.walkCycle+=dt*sf*Math.PI;
      by=Math.abs(Math.sin(this.walkCycle))*-0.052;
      bx=Math.cos(this.walkCycle)*0.026;
      roll=Math.cos(this.walkCycle)*0.008;
      const hc=Math.floor(this.walkCycle/Math.PI);
      if(hc!==this.lastStepHalfCycle){ this.lastStepHalfCycle=hc; this.audio.triggerFootstep(); }
    } else {
      by=Math.sin(elapsed*1.4)*0.011; roll=Math.cos(elapsed*0.9)*0.003;
    }

    this.lookYaw=THREE.MathUtils.lerp(this.lookYaw,this.targetYaw,Math.min(1,dt*8));
    this.lookPitch=THREE.MathUtils.lerp(this.lookPitch,this.targetPitch,Math.min(1,dt*8));
    this.camera.position.set(this.playerPos.x+bx,gy+1.72+by,this.playerPos.z);
    this.camera.quaternion.setFromEuler(new THREE.Euler(this.lookPitch,this.lookYaw,roll,'YXZ'));

    this.dirLight.position.set(this.playerPos.x+10,26,this.playerPos.z-14);
    this.dirLight.target.position.set(this.playerPos.x,0,this.playerPos.z-10);
    this.dirLight.target.updateMatrixWorld();

    this.environment.update(this.playerPos, this.camera.position, dt, elapsed, this.highDetail);

    // God-ray sun position + smooth off-screen guard
    if(this.godRaysPass){
      const sunWorld = new THREE.Vector3(
        this.playerPos.x + 10, 26, this.playerPos.z - 14
      );
      sunWorld.project(this.camera);
      const visibility = THREE.MathUtils.smoothstep(-sunWorld.z, -1.1, -0.8);
      this.godRaysPass.uniforms.uExposure.value = 0.28 * visibility;
      this.godRaysPass.uniforms.uSunScreenPos.value.set(
        sunWorld.x * 0.5 + 0.5,
        sunWorld.y * 0.5 + 0.5
      );
    }

    if(this.grainPass) this.grainPass.uniforms.uTime.value=elapsed;
    this.composer.render();
  }
}
