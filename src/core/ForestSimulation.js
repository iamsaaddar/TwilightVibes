import { ASSETS } from '../config/assets.js';
import { MOOD_PRESETS } from '../config/moods.js';
import {
  CAMERA_SETTINGS,
  RENDER_SETTINGS,
  SIMULATION_DEFAULTS,
  WORLD_SETTINGS
} from '../config/settings.js';
import { ForestAudioEngine } from '../audio/ForestAudioEngine.js';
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

    this.chunkLength = WORLD_SETTINGS.chunkLength;
    this.treesPerChunk = WORLD_SETTINGS.treesPerChunk;
    this.saplingsPerChunk = WORLD_SETTINGS.saplingsPerChunk;
    this.grassPerChunk = WORLD_SETTINGS.grassPerChunk;
    this.fernsPerChunk = WORLD_SETTINGS.fernsPerChunk;
    this.logsPerChunk = WORLD_SETTINGS.logsPerChunk;

    this.textures = {};
    this.initThree();
    this.initLighting();
    this.loadAssets().then(()=>{
      this.buildEnvironment();
      this.initPostProcessing();
      this.bindEvents();
      this.ready = true;
      this.updateInstances(0);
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
    const PI2 = Math.PI * 2;
    return Math.sin(z * (PI2 / 600)) * 6.5
         + Math.cos(z * (PI2 / 400)) * 4.2
         + Math.sin(z * (PI2 / 200)) * 2.6;
  }
  getTerrainHeight(x,z) {
    const tx=this.getTrailCenterX(z); const d=Math.abs(x-tx);
    const blend=THREE.MathUtils.smoothstep(d,1.1,4.8);
    const u=Math.sin(x*0.14)*Math.cos(z*0.11)*0.65 + Math.sin(x*0.35+z*0.25)*0.22;
    const groove=(1.0-THREE.MathUtils.smoothstep(d,0.0,1.5))*-0.08;
    return u*blend+groove;
  }

  buildEnvironment() {
    this.buildGround();
    this.buildTrunksAndLogs();
    this.buildFoliage();
    this.buildSaplings();
    this.buildFernsAndGrass();
    this.buildMistAndParticles();
    this.buildTrail();
  }

  buildGround() {
    const g = this.textures;
    g['ground-map'].repeat.set(7, 9);
    g['ground-nor'].repeat.set(7, 9);
    g['ground-rough'].repeat.set(7, 9);
    g['ground-height'].repeat.set(7, 9);

    this.groundMat = new THREE.MeshStandardMaterial({
      map: g['ground-map'],
      normalMap: g['ground-nor'],
      roughnessMap: g['ground-rough'],
      roughness: 0.88,
      metalness: 0.02,
      vertexColors: true,
      color: 0xffffff
    });
    this.groundMat.normalScale.set(0.9, 0.9);

    const geo = new THREE.PlaneGeometry(70, 90, 80, 100);
    geo.rotateX(-Math.PI/2);
    this.groundMesh = new THREE.Mesh(geo, this.groundMat);
    this.groundMesh.receiveShadow = true;
    this.scene.add(this.groundMesh);
    this.updateGroundGeometry(0);
  }

  buildTrail() {
    this.trailTexture = this.createTrailTexture();
    this.trailTexture.wrapS = THREE.ClampToEdgeWrapping;
    this.trailTexture.wrapT = THREE.RepeatWrapping;
    this.trailTexture.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    this.trailTexture.encoding = THREE.sRGBEncoding;

    this.trailMat = new THREE.MeshStandardMaterial({
      map: this.trailTexture,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      roughness: 0.95,
      metalness: 0.0,
      side: THREE.DoubleSide
    });

    this.trailGeo = new THREE.BufferGeometry();
    this.trailMesh = new THREE.Mesh(this.trailGeo, this.trailMat);
    this.trailMesh.frustumCulled = false;
    this.scene.add(this.trailMesh);

    this.lastTrailBuildZ = null;
  }

  createTrailTexture() {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');

    const img = this.textures['ground-map'] && this.textures['ground-map'].image;
    if (img && img.width > 0) {
      ctx.drawImage(img, 0, 0, size, size);
    } else {
      ctx.fillStyle = '#3a2e22';
      ctx.fillRect(0, 0, size, size);
    }

    for (let i = 0; i < 90; i++) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      const r = 4 + Math.random() * 18;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `rgba(20,12,6,${0.12 + Math.random() * 0.2})`);
      g.addColorStop(1, 'rgba(20,12,6,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.globalCompositeOperation = 'destination-in';
    const grad = ctx.createLinearGradient(0, 0, size, 0);
    grad.addColorStop(0.00, 'rgba(255,255,255,0)');
    grad.addColorStop(0.18, 'rgba(255,255,255,0.55)');
    grad.addColorStop(0.42, 'rgba(255,255,255,0.95)');
    grad.addColorStop(0.58, 'rgba(255,255,255,0.95)');
    grad.addColorStop(0.82, 'rgba(255,255,255,0.55)');
    grad.addColorStop(1.00, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    ctx.globalCompositeOperation = 'source-over';

    return new THREE.CanvasTexture(canvas);
  }

  updateTrailRibbon(centerZ) {
    if (this.lastTrailBuildZ !== null && Math.abs(centerZ - this.lastTrailBuildZ) < 4) return;
    this.lastTrailBuildZ = centerZ;

    const halfLen = 90;
    const segs = 180;
    const mainWidth = 3.1;

    const positions = [];
    const uvs = [];
    const indices = [];
    let offset = 0;

    this.addTrailSegment(positions, uvs, indices, offset,
      centerZ + halfLen, centerZ - halfLen,
      z => this.getTrailCenterX(z),
      () => mainWidth, segs);
    offset += (segs + 1) * 2;

    const forks = this.getForksInRange(centerZ - halfLen, centerZ + halfLen);
    for (const f of forks) {
      const fSegs = Math.max(18, Math.floor(segs * (f.zEnd - f.zStart) / (halfLen * 2)));
      const len = f.zEnd - f.zStart;
      this.addTrailSegment(positions, uvs, indices, offset,
        f.zStart, f.zEnd,
        z => this.getTrailCenterX(z) + f.side * (Math.sin(Math.PI * (z - f.zStart) / len) * f.amplitude + Math.sin(z * 0.12 + f.phase) * 1.5),
        (z, t) => f.width * (0.62 + 0.38 * Math.sin(Math.PI * t)),
        fSegs);
      offset += (fSegs + 1) * 2;
    }

    this.trailGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    this.trailGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    this.trailGeo.setIndex(indices);
    this.trailGeo.computeVertexNormals();
  }

  addTrailSegment(positions, uvs, indices, vertexOffset, zStart, zEnd, xFn, widthFn, segments) {
    const dZ = 0.1;
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const z = zStart + (zEnd - zStart) * t;
      const x = xFn(z);
      const width = widthFn(z, t);
      const halfW = width * 0.5;

      const xNext = xFn(z + dZ);
      const dxdz = (xNext - x) / dZ;
      const len = Math.hypot(1, dxdz);
      const nx = 1 / len;
      const nz = -dxdz / len;

      const lx = x + nx * halfW;
      const lz = z + nz * halfW;
      const ly = this.getTerrainHeight(lx, lz) + 0.06;

      const rx = x - nx * halfW;
      const rz = z - nz * halfW;
      const ry = this.getTerrainHeight(rx, rz) + 0.06;

      positions.push(lx, ly, lz, rx, ry, rz);

      const v = z / 2.5;
      uvs.push(0, v, 1, v);

      if (i > 0) {
        const a = vertexOffset + (i - 1) * 2;
        indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
  }

  getForksInRange(zMin, zMax) {
    const forks = [];
    const spacing = 34;
    const kStart = Math.floor(zMin / spacing) - 1;
    const kEnd = Math.ceil(zMax / spacing) + 1;

    for (let k = kStart; k <= kEnd; k++) {
      const zPos = k * spacing;
      const r1 = (Math.sin(k * 12.9898) * 43758.5453) % 1;
      const r2 = (Math.sin(k * 78.233) * 43758.5453) % 1;
      const r3 = (Math.sin(k * 43.332) * 43758.5453) % 1;
      const rand1 = (r1 + 1) % 1;
      const rand2 = (r2 + 1) % 1;
      const rand3 = (r3 + 1) % 1;

      if (rand1 < 0.30) continue;

      const length = 22 + rand2 * 18;
      const amplitude = 5.0 + rand3 * 5.5;
      const side = rand1 > 0.7 ? 1 : -1;
      const width = 2.2 + rand3 * 1.1;

      forks.push({
        zStart: zPos - length / 2,
        zEnd:   zPos + length / 2,
        side,
        amplitude,
        width,
        phase: k * 0.9
      });
    }
    return forks;
  }

  buildTrunksAndLogs() {
    const g = this.textures;
    g['bark-map'].repeat.set(1, 3);
    g['bark-nor'].repeat.set(1, 3);
    g['bark-rough'].repeat.set(1, 3);

    const trunkGeo = new THREE.CylinderGeometry(0.14, 0.52, 26, 10);
    trunkGeo.translate(0,13,0);
    const barkMat = new THREE.MeshStandardMaterial({
      map: g['bark-map'],
      normalMap: g['bark-nor'],
      normalScale: new THREE.Vector2(1.2, 1.2),
      roughnessMap: g['bark-rough'],
      roughness: 0.95,
      metalness: 0.0,
      color: 0xffffff
    });

    this.trunkInstanced = new THREE.InstancedMesh(trunkGeo, barkMat, this.treesPerChunk);
    this.trunkInstanced.castShadow = true;
    this.trunkInstanced.receiveShadow = true;
    this.scene.add(this.trunkInstanced);

    const logGeo = new THREE.CylinderGeometry(0.18,0.26,4.6,8);
    logGeo.rotateZ(Math.PI/2);
    this.logInstanced = new THREE.InstancedMesh(logGeo, barkMat, this.logsPerChunk);
    this.logInstanced.castShadow = true; this.logInstanced.receiveShadow = true;
    this.scene.add(this.logInstanced);

    this.treeItems = [];
    for (let i=0;i<this.treesPerChunk;i++){
      const z = -46 + (i/this.treesPerChunk)*this.chunkLength;
      const trailX = this.getTrailCenterX(z);
      const side = Math.random()>0.5?1:-1;
      const offset = 1.6 + Math.pow(Math.random(),0.85)*22;
      this.treeItems.push({
        x: trailX + side*offset, z,
        scale: 0.7 + Math.random()*0.9,
        rotY: Math.random()*Math.PI*2
      });
    }
    this.logItems = [];
    for (let i=0;i<this.logsPerChunk;i++){
      const z=-46+Math.random()*this.chunkLength;
      const tx=this.getTrailCenterX(z);
      const side=Math.random()>0.5?1:-1;
      this.logItems.push({
        x:tx+side*(1.8+Math.random()*18), z,
        scale:0.65+Math.random()*0.7,
        rotY:Math.random()*Math.PI
      });
    }
  }

  /* ==========================================================================
     IMPROVED FOLIAGE — 6 layers, 3-6 cards per layer, per-card UV flip,
     tilt & scale jitter, per-instance colour variation
     ========================================================================== */
  buildFoliage() {
    const g = this.textures;
    const mat = new THREE.MeshStandardMaterial({
      map: g['fir-map'],
      alphaMap: g['fir-alpha'],
      alphaTest: 0.42,
      side: THREE.DoubleSide,
      roughness: 0.7,
      metalness: 0.04,
      color: 0xdfe8e0
    });

    const geo = this.createCrossCardGeometry(3.5, 4.5, 6);
    this.foliageInstanced = new THREE.InstancedMesh(geo, mat, this.treesPerChunk);
    this.foliageInstanced.castShadow = true;
    this.foliageInstanced.receiveShadow = false;

    const color = new THREE.Color();
    for(let i=0;i<this.treesPerChunk;i++){
      color.setHSL(
        0.28 + Math.random()*0.08,
        0.18 + Math.random()*0.15,
        0.58 + Math.random()*0.15
      );
      this.foliageInstanced.setColorAt(i, color);
    }
    this.foliageInstanced.instanceColor.needsUpdate = true;
    this.scene.add(this.foliageInstanced);
  }

  createCrossCardGeometry(w, h, layers, yMin = 6, yMax = 23) {
    const pos=[], nor=[], uv=[];
    const baseQuads = 6;
    for(let l=0;l<layers;l++){
      const t = l / Math.max(1, layers - 1);
      const yBase = yMin + t * (yMax - yMin);
      const layerScale = 1.0 - t * 0.65;
      const quadsPerLayer = Math.max(3, Math.round(baseQuads - t * 3));
      const layerYJitter = (Math.random() - 0.5) * 0.8;

      for(let q=0;q<quadsPerLayer;q++){
        const ang = (q / quadsPerLayer) * Math.PI * 2 + l * 0.7 + (Math.random() - 0.5) * 0.3;
        const cardScale = layerScale * (0.7 + Math.random() * 0.6);

        const plane = new THREE.PlaneGeometry(w * cardScale, h * cardScale, 1, 1);
        const p = plane.attributes.position;
        const u = plane.attributes.uv;

        const tiltX = (Math.random() - 0.5) * 0.5;
        const halfH = h * cardScale * 0.5;

        for(let i=0;i<p.count;i++){
          const x = p.getX(i);
          const y = p.getY(i);
          const ty = y * Math.cos(tiltX);
          const tz = y * Math.sin(tiltX);
          const rx = x * Math.cos(ang) - tz * Math.sin(ang);
          const rz = x * Math.sin(ang) + tz * Math.cos(ang);
          const ry = ty + yBase + layerYJitter + halfH;
          p.setXYZ(i, rx, ry, rz);
        }

        const flipU = Math.random() < 0.5;
        const flipV = Math.random() < 0.5;
        const uArr = u.array;
        for(let i=0;i<uArr.length;i+=2){
          if(flipU) uArr[i] = 1 - uArr[i];
          if(flipV) uArr[i+1] = 1 - uArr[i+1];
        }

        plane.computeVertexNormals();
        const np = plane.toNonIndexed();
        pos.push(...np.attributes.position.array);
        nor.push(...np.attributes.normal.array);
        uv.push(...np.attributes.uv.array);
        plane.dispose();
      }
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(pos,3));
    out.setAttribute('normal', new THREE.Float32BufferAttribute(nor,3));
    out.setAttribute('uv', new THREE.Float32BufferAttribute(uv,2));
    return out;
  }

  buildSaplings() {
    const g = this.textures;
    const trunkGeo = new THREE.CylinderGeometry(0.05, 0.14, 8, 6);
    trunkGeo.translate(0, 4, 0);
    const barkMat = new THREE.MeshStandardMaterial({
      map: g['bark-map'],
      normalMap: g['bark-nor'],
      normalScale: new THREE.Vector2(1.0, 1.0),
      roughnessMap: g['bark-rough'],
      roughness: 0.95,
      metalness: 0.0
    });

    const foliageGeo = this.createCrossCardGeometry(1.8, 2.5, 4, 2, 7);
    const foliageMat = new THREE.MeshStandardMaterial({
      map: g['fir-map'],
      alphaMap: g['fir-alpha'],
      alphaTest: 0.42,
      side: THREE.DoubleSide,
      roughness: 0.72,
      metalness: 0.04,
      color: 0xdfe8e0
    });

    this.saplingTrunks = new THREE.InstancedMesh(trunkGeo, barkMat, this.saplingsPerChunk);
    this.saplingFoliage = new THREE.InstancedMesh(foliageGeo, foliageMat, this.saplingsPerChunk);
    this.saplingTrunks.castShadow = true;
    this.saplingFoliage.castShadow = true;
    this.scene.add(this.saplingTrunks);
    this.scene.add(this.saplingFoliage);

    this.saplingItems = [];
    for(let i=0;i<this.saplingsPerChunk;i++){
      const z = -46 + Math.random()*this.chunkLength;
      const tx = this.getTrailCenterX(z);
      const side = Math.random()>0.5?1:-1;
      this.saplingItems.push({
        x: tx + side * (1.2 + Math.random()*18),
        z,
        scale: 0.55 + Math.random()*0.6,
        rotY: Math.random()*Math.PI*2
      });
    }

    const color = new THREE.Color();
    for(let i=0;i<this.saplingsPerChunk;i++){
      color.setHSL(0.28 + Math.random()*0.08, 0.2 + Math.random()*0.15, 0.55 + Math.random()*0.15);
      this.saplingFoliage.setColorAt(i, color);
    }
    this.saplingFoliage.instanceColor.needsUpdate = true;
  }

  buildFernsAndGrass() {
    const g = this.textures;

    const fernMat = new THREE.MeshStandardMaterial({
      map: g['fern-map'],
      alphaMap: g['fern-alpha'],
      alphaTest: 0.4,
      side: THREE.DoubleSide,
      roughness: 0.75,
      metalness: 0.03,
      color: 0xd8e6d8
    });

    const grassTex = this.createGrassTexture();
    const grassMat = new THREE.MeshStandardMaterial({
      map: grassTex.map,
      alphaMap: grassTex.alpha,
      alphaTest: 0.38,
      side: THREE.DoubleSide,
      roughness: 0.7,
      metalness: 0.02,
      color: 0xc8dcc8
    });

    this.injectWind(fernMat);
    this.injectWind(grassMat);

    const fernGeo = this.createFernCrossGeometry();
    this.fernInstanced = new THREE.InstancedMesh(fernGeo, fernMat, this.fernsPerChunk);
    this.fernInstanced.receiveShadow = true;
    this.scene.add(this.fernInstanced);

    const grassGeo = this.createGrassCrossGeometry();
    this.grassInstanced = new THREE.InstancedMesh(grassGeo, grassMat, this.grassPerChunk);
    this.grassInstanced.receiveShadow = true;
    this.scene.add(this.grassInstanced);

    this.fernItems=[];
    for(let i=0;i<this.fernsPerChunk;i++){
      const z=-46+Math.random()*this.chunkLength;
      const tx=this.getTrailCenterX(z);
      const side=Math.random()>0.5?1:-1;
      this.fernItems.push({
        x:tx+side*(1.0+Math.random()*20), z,
        scale:0.55+Math.random()*0.8,
        rotY:Math.random()*Math.PI*2
      });
    }
    this.grassItems=[];
    for(let i=0;i<this.grassPerChunk;i++){
      const z=-46+Math.random()*this.chunkLength;
      const tx=this.getTrailCenterX(z);
      const side=Math.random()>0.5?1:-1;
      const encroach = Math.random()<0.08 ? Math.random()*0.6 : 0.7+Math.random()*20;
      this.grassItems.push({
        x:tx+side*encroach, z,
        scale:0.6+Math.random()*0.85,
        rotY:Math.random()*Math.PI*2
      });
    }
  }

  injectWind(material) {
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = { value: 0 };
      shader.uniforms.uWindDir = { value: new THREE.Vector2(0.7, 0.3) };
      this.windUniforms = this.windUniforms || [];
      this.windUniforms.push(shader.uniforms);

      shader.vertexShader = `
        uniform float uTime;
        uniform vec2 uWindDir;
      ` + shader.vertexShader;

      shader.vertexShader = shader.vertexShader.replace(
        `#include <begin_vertex>`,
        `
        #include <begin_vertex>
        float windHeight = clamp(position.y / 1.2, 0.0, 1.0);
        vec2 worldXZ = (instanceMatrix * vec4(position, 1.0)).xz;
        float t = uTime * 0.9;
        float wave = sin(dot(worldXZ, uWindDir) * 2.1 + t) * 0.5
                   + sin(dot(worldXZ, uWindDir * 3.7) + t * 1.8) * 0.18;
        transformed.x += uWindDir.x * wave * pow(windHeight, 2.0) * 0.16;
        transformed.z += uWindDir.y * wave * pow(windHeight, 2.0) * 0.16;
        transformed.y -= abs(wave) * pow(windHeight, 2.0) * 0.018;
        `
      );
    };
  }

  createFernCrossGeometry() {
    const pos=[],nor=[],uv=[];
    const quads=3; const size=1.3;
    for(let q=0;q<quads;q++){
      const ang=(q/quads)*Math.PI*2;
      const p=new THREE.PlaneGeometry(size,size,1,1);
      p.translate(0,size/2,0);
      const arr=p.attributes.position;
      for(let i=0;i<arr.count;i++){
        const x=arr.getX(i), y=arr.getY(i), z=arr.getZ(i);
        const rx=x*Math.cos(ang)-z*Math.sin(ang);
        const rz=x*Math.sin(ang)+z*Math.cos(ang);
        arr.setX(i,rx); arr.setZ(i,rz);
      }
      p.computeVertexNormals();
      const n=p.toNonIndexed();
      pos.push(...n.attributes.position.array);
      nor.push(...n.attributes.normal.array);
      uv.push(...n.attributes.uv.array);
      p.dispose();
    }
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    g.setAttribute('normal',new THREE.Float32BufferAttribute(nor,3));
    g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    return g;
  }

  createGrassCrossGeometry() {
    const pos=[],nor=[],uv=[];
    const quads=3; const w=0.8; const h=0.65;
    for(let q=0;q<quads;q++){
      const ang=(q/quads)*Math.PI;
      const p=new THREE.PlaneGeometry(w,h,1,1);
      p.translate(0,h/2,0);
      const arr=p.attributes.position;
      for(let i=0;i<arr.count;i++){
        const x=arr.getX(i), y=arr.getY(i), z=arr.getZ(i);
        const rx=x*Math.cos(ang)-z*Math.sin(ang);
        const rz=x*Math.sin(ang)+z*Math.cos(ang);
        arr.setX(i,rx); arr.setZ(i,rz);
      }
      p.computeVertexNormals();
      const n=p.toNonIndexed();
      pos.push(...n.attributes.position.array);
      nor.push(...n.attributes.normal.array);
      uv.push(...n.attributes.uv.array);
      p.dispose();
    }
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    g.setAttribute('normal',new THREE.Float32BufferAttribute(nor,3));
    g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    return g;
  }

  createGrassTexture() {
    const c=document.createElement('canvas'); c.width=c.height=128;
    const ctx=c.getContext('2d');
    const ac=document.createElement('canvas'); ac.width=ac.height=128;
    const actx=ac.getContext('2d');
    ctx.clearRect(0,0,128,128); actx.fillStyle='#000'; actx.fillRect(0,0,128,128);

    for(let i=0;i<30;i++){
      const bx=10+Math.random()*108;
      const bh=40+Math.random()*80;
      const bend=(Math.random()-0.5)*60;
      const tx=Math.max(4,Math.min(124,bx+bend));
      const ty=128-bh;
      const cx=bx+bend*0.35, cy=128-bh*0.55;
      const w=2+Math.random()*2.5;
      const g=40+Math.floor(Math.random()*40);

      ctx.fillStyle=`rgb(${18+Math.floor(Math.random()*14)}, ${g}, ${20+Math.floor(Math.random()*12)})`;
      ctx.beginPath();
      ctx.moveTo(bx-w,128);
      ctx.quadraticCurveTo(cx-w*0.4,cy,tx,ty);
      ctx.quadraticCurveTo(cx+w*0.4,cy,bx+w,128);
      ctx.closePath(); ctx.fill();

      actx.fillStyle='#fff';
      actx.beginPath();
      actx.moveTo(bx-w,128);
      actx.quadraticCurveTo(cx-w*0.4,cy,tx,ty);
      actx.quadraticCurveTo(cx+w*0.4,cy,bx+w,128);
      actx.closePath(); actx.fill();
    }
    const map=new THREE.CanvasTexture(c); map.anisotropy=4;
    const alpha=new THREE.CanvasTexture(ac); alpha.anisotropy=4;
    return {map,alpha};
  }

  buildMistAndParticles() {
    const canvas=document.createElement('canvas'); canvas.width=canvas.height=256;
    const ctx=canvas.getContext('2d'); const h=128;
    const grad=ctx.createRadialGradient(h,h,10,h,h,h);
    grad.addColorStop(0,'rgba(190,212,225,0.22)');
    grad.addColorStop(0.45,'rgba(160,188,205,0.10)');
    grad.addColorStop(1,'rgba(130,160,180,0)');
    ctx.fillStyle=grad; ctx.fillRect(0,0,256,256);
    const mistTex=new THREE.CanvasTexture(canvas);

    this.mistMat = new THREE.MeshBasicMaterial({
      map: mistTex, transparent:true,
      opacity: MOOD_PRESETS[this.currentMood].mistOpacity,
      depthWrite:false, blending:THREE.NormalBlending
    });
    this.mistPlanes=[];
    const mg=new THREE.PlaneGeometry(20,9);
    for(let i=0;i<24;i++){
      const m=new THREE.Mesh(mg,this.mistMat);
      const z=-50+Math.random()*58;
      const x=this.getTrailCenterX(z)+(Math.random()-0.5)*20;
      m.position.set(x,1.2+Math.random()*2.4,z);
      m.userData={baseX:x,phase:Math.random()*Math.PI*2};
      this.scene.add(m); this.mistPlanes.push(m);
    }

    const pCount=450; const pGeo=new THREE.BufferGeometry();
    const pPos=new Float32Array(pCount*3);
    for(let i=0;i<pCount;i++){
      pPos[i*3]=(Math.random()-0.5)*30;
      pPos[i*3+1]=Math.random()*12;
      pPos[i*3+2]=(Math.random()-0.5)*46;
    }
    pGeo.setAttribute('position',new THREE.BufferAttribute(pPos,3));
    this.drizzlePoints=new THREE.Points(pGeo,new THREE.PointsMaterial({
      color:0xa8c7d8,size:0.05,transparent:true,opacity:0.3,depthWrite:false
    }));
    this.scene.add(this.drizzlePoints);

    const mCount=180; const mGeo=new THREE.BufferGeometry();
    const mPos=new Float32Array(mCount*3);
    for(let i=0;i<mCount;i++){
      mPos[i*3]=(Math.random()-0.5)*26;
      mPos[i*3+1]=0.5+Math.random()*7;
      mPos[i*3+2]=(Math.random()-0.5)*40;
    }
    mGeo.setAttribute('position',new THREE.BufferAttribute(mPos,3));
    this.motePoints=new THREE.Points(mGeo,new THREE.PointsMaterial({
      color:0xffe8c0,size:0.07,transparent:true,opacity:0.16,
      blending:THREE.AdditiveBlending,depthWrite:false
    }));
    this.scene.add(this.motePoints);
  }

  updateGroundGeometry(centerZ) {
    const snapped = Math.floor(centerZ / 2) * 2;
    const snappedX = this.getTrailCenterX(snapped);
    this.groundMesh.position.z = snapped;
    this.groundMesh.position.x = snappedX;
    const off = -snapped * 0.165;
    ['ground-map','ground-nor','ground-rough','ground-height'].forEach(k => {
      const t = this.textures[k]; if (t) t.offset.y = off;
    });

    const pos = this.groundMesh.geometry.attributes.position;
    let col = this.groundMesh.geometry.attributes.color;
    if (!col) {
      col = new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3);
      this.groundMesh.geometry.setAttribute('color', col);
    }
    for (let i = 0; i < pos.count; i++) {
      const lx = pos.getX(i);
      const lz = pos.getZ(i);
      const wz = lz + snapped;
      const wx = lx + snappedX;
      pos.setY(i, this.getTerrainHeight(wx, wz));

      const trailX = this.getTrailCenterX(wz);
      const d = Math.abs(wx - trailX);
      const trail = 1.0 - THREE.MathUtils.smoothstep(d, 0.5, 2.2);
      const r  = THREE.MathUtils.lerp(0.52, 0.34, trail);
      const gg = THREE.MathUtils.lerp(0.64, 0.32, trail);
      const b  = THREE.MathUtils.lerp(0.56, 0.28, trail);
      col.setXYZ(i, r, gg, b);
    }
    pos.needsUpdate = true; col.needsUpdate = true;
    this.groundMesh.geometry.computeVertexNormals();
  }

  updateInstances(playerZ) {
    if(!this.ready) return;
    const d=new THREE.Object3D();
    const front=playerZ-50; const back=playerZ+6;

    const tLimit=this.highDetail?this.treesPerChunk:Math.floor(this.treesPerChunk*0.7);
    const sLimit=this.highDetail?this.saplingsPerChunk:Math.floor(this.saplingsPerChunk*0.7);
    const fLimit=this.highDetail?this.fernsPerChunk:Math.floor(this.fernsPerChunk*0.55);
    const grLimit=this.highDetail?this.grassPerChunk:Math.floor(this.grassPerChunk*0.5);

    this.trunkInstanced.count=tLimit;
    this.foliageInstanced.count=tLimit;
    this.saplingTrunks.count=sLimit;
    this.saplingFoliage.count=sLimit;
    this.fernInstanced.count=fLimit;
    this.grassInstanced.count=grLimit;
    this.logInstanced.count=this.logsPerChunk;

    for(let i=0;i<tLimit;i++){
      const it=this.treeItems[i];
      if(it.z>back){ it.z-=this.chunkLength;
        const tx=this.getTrailCenterX(it.z);
        const side=it.x>=this.getTrailCenterX(it.z+this.chunkLength)?1:-1;
        it.x=tx+side*(1.6+Math.pow(Math.random(),0.85)*22);
      } else if(it.z<front){ it.z+=this.chunkLength; }
      const y=this.getTerrainHeight(it.x,it.z)-0.2;
      d.position.set(it.x,y,it.z);
      d.rotation.set(0,it.rotY,0);
      d.scale.set(it.scale,it.scale*(0.9+(i%4)*0.1),it.scale);
      d.updateMatrix();
      this.trunkInstanced.setMatrixAt(i,d.matrix);
      this.foliageInstanced.setMatrixAt(i,d.matrix);
    }

    for(let i=0;i<sLimit;i++){
      const it=this.saplingItems[i];
      if(it.z>back){ it.z-=this.chunkLength;
        const tx=this.getTrailCenterX(it.z);
        const side=Math.random()>0.5?1:-1;
        it.x=tx+side*(1.2+Math.random()*18);
      } else if(it.z<front){ it.z+=this.chunkLength; }
      const dist=Math.abs(it.z-playerZ);
      if(dist>40){ d.scale.setScalar(0); d.updateMatrix();
        this.saplingTrunks.setMatrixAt(i,d.matrix);
        this.saplingFoliage.setMatrixAt(i,d.matrix); continue; }
      const y=this.getTerrainHeight(it.x,it.z)-0.05;
      d.position.set(it.x,y,it.z);
      d.rotation.set(0,it.rotY,0);
      d.scale.setScalar(it.scale);
      d.updateMatrix();
      this.saplingTrunks.setMatrixAt(i,d.matrix);
      this.saplingFoliage.setMatrixAt(i,d.matrix);
    }

    for(let i=0;i<fLimit;i++){
      const it=this.fernItems[i];
      if(it.z>back){ it.z-=this.chunkLength;
        const tx=this.getTrailCenterX(it.z);
        const side=Math.random()>0.5?1:-1;
        it.x=tx+side*(1.0+Math.random()*20);
      } else if(it.z<front){ it.z+=this.chunkLength; }
      const dist=Math.abs(it.z-playerZ);
      if(dist>32){ d.scale.setScalar(0); d.updateMatrix(); this.fernInstanced.setMatrixAt(i,d.matrix); continue; }
      const y=this.getTerrainHeight(it.x,it.z)-0.02;
      d.position.set(it.x,y,it.z);
      d.rotation.set(0,it.rotY,0);
      d.scale.setScalar(it.scale);
      d.updateMatrix();
      this.fernInstanced.setMatrixAt(i,d.matrix);
    }

    for(let i=0;i<grLimit;i++){
      const it=this.grassItems[i];
      if(it.z>back){ it.z-=this.chunkLength;
        const tx=this.getTrailCenterX(it.z);
        const side=Math.random()>0.5?1:-1;
        const enc=Math.random()<0.08?Math.random()*0.6:0.7+Math.random()*20;
        it.x=tx+side*enc;
      } else if(it.z<front){ it.z+=this.chunkLength; }
      const dist=Math.abs(it.z-playerZ);
      if(dist>26){ d.scale.setScalar(0); d.updateMatrix(); this.grassInstanced.setMatrixAt(i,d.matrix); continue; }
      const y=this.getTerrainHeight(it.x,it.z)-0.03;
      d.position.set(it.x,y,it.z);
      d.rotation.set(0,it.rotY,0);
      d.scale.setScalar(it.scale);
      d.updateMatrix();
      this.grassInstanced.setMatrixAt(i,d.matrix);
    }

    for(let i=0;i<this.logsPerChunk;i++){
      const it=this.logItems[i];
      if(it.z>back){ it.z-=this.chunkLength;
        const tx=this.getTrailCenterX(it.z);
        const side=Math.random()>0.5?1:-1;
        it.x=tx+side*(1.8+Math.random()*18);
      } else if(it.z<front){ it.z+=this.chunkLength; }
      const y=this.getTerrainHeight(it.x,it.z)+0.1;
      d.position.set(it.x,y,it.z);
      d.rotation.set(0.05,it.rotY,0.04);
      d.scale.setScalar(it.scale);
      d.updateMatrix();
      this.logInstanced.setMatrixAt(i,d.matrix);
    }

    this.trunkInstanced.instanceMatrix.needsUpdate=true;
    this.foliageInstanced.instanceMatrix.needsUpdate=true;
    this.saplingTrunks.instanceMatrix.needsUpdate=true;
    this.saplingFoliage.instanceMatrix.needsUpdate=true;
    this.fernInstanced.instanceMatrix.needsUpdate=true;
    this.grassInstanced.instanceMatrix.needsUpdate=true;
    this.logInstanced.instanceMatrix.needsUpdate=true;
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
    if(this.mistMat) this.mistMat.opacity=m.mistOpacity;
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

    if(this.windUniforms){
      for(const u of this.windUniforms) u.uTime.value = elapsed;
    }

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

    this.updateGroundGeometry(this.playerPos.z);
    this.updateInstances(this.playerPos.z);
    this.updateTrailRibbon(this.playerPos.z);

    for(const m of this.mistPlanes){
      if(m.position.z>this.playerPos.z+8){ m.position.z-=58;
        m.userData.baseX=this.getTrailCenterX(m.position.z)+(Math.random()-0.5)*20;
      } else if(m.position.z<this.playerPos.z-50){ m.position.z+=58; }
      m.position.x=m.userData.baseX+Math.sin(elapsed*0.25+m.userData.phase)*2.0;
      m.lookAt(this.camera.position);
    }

    const pa=this.drizzlePoints.geometry.attributes.position;
    for(let i=0;i<pa.count;i++){
      let py=pa.getY(i)-dt*2.6; let pz=pa.getZ(i);
      if(py<0) py=12;
      if(pz>this.playerPos.z+8) pz-=44;
      if(pz<this.playerPos.z-36) pz+=44;
      pa.setY(i,py); pa.setZ(i,pz);
    }
    this.drizzlePoints.position.x=this.playerPos.x;
    pa.needsUpdate=true;

    const ma=this.motePoints.geometry.attributes.position;
    for(let i=0;i<ma.count;i++){
      let mx=ma.getX(i), my=ma.getY(i), mz=ma.getZ(i);
      mx += Math.sin(elapsed*0.4+i)*dt*0.06;
      my += Math.cos(elapsed*0.3+i*1.7)*dt*0.04;
      mz += Math.cos(elapsed*0.35+i*0.9)*dt*0.05;
      if(my<0.3) my=7;
      if(my>8) my=0.5;
      ma.setXYZ(i,mx,my,mz);
    }
    this.motePoints.position.x=this.playerPos.x;
    ma.needsUpdate=true;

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
