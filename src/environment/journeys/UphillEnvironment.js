import { MOOD_PRESETS } from '../../config/moods.js';
import { SIMULATION_DEFAULTS } from '../../config/settings.js';
import { ENV_STATE } from '../../world/JourneyRegistry.js';
import { createRainSystem, updateRainSystem } from '../Atmosphere.js';
import { createCrossCardGeometry, getCrownTextures } from '../Vegetation.js';
import { UphillNavigation } from './UphillNavigation.js';
import {
  getUphillCenterX,
  getUphillProgressS,
  getUphillRockiness,
  getUphillTerrainHeight,
  getUphillTrailHalfWidth,
  projectToUphillPath,
  sampleUphillAtS,
  UPHILL_CAVE_END_S,
  UPHILL_CAVE_MOUTH_S,
  UPHILL_CAVE_RETREAT_S,
  UPHILL_CAVE_TRIGGER_S,
  UPHILL_END_Z,
  UPHILL_ENTRY_SPAWN_S,
  UPHILL_PATH,
  UPHILL_RETURN_PORTAL_S,
  UPHILL_START_Z,
  UPHILL_Z_MAX,
  UPHILL_Z_MIN
} from './UphillPathSpec.js';

const THREE = window.THREE;

function createSeededRandom(seed = 82419) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function smoothstep(x, min, max) {
  if (x <= min) return 0;
  if (x >= max) return 1;
  const t = (x - min) / (max - min);
  return t * t * (3 - 2 * t);
}

function createUnderstoryBushGeometry() {
  const pos = [];
  const nor = [];
  const uv = [];
  const quads = 5;
  for (let q = 0; q < quads; q++) {
    const ang = (q / quads) * Math.PI * 2 + 0.3;
    const tilt = q < 3 ? 0.38 : 0.82;
    const w = q < 3 ? 1.55 : 1.7;
    const h = q < 3 ? 1.35 : 1.1;
    const plane = new THREE.PlaneGeometry(w, h, 1, 1);
    plane.translate(0, h * 0.45, 0);
    const p = plane.attributes.position;
    const cosT = Math.cos(tilt);
    const sinT = Math.sin(tilt);
    const cosA = Math.cos(ang);
    const sinA = Math.sin(ang);
    for (let i = 0; i < p.count; i++) {
      const lx = p.getX(i);
      const ly = p.getY(i);
      const ty = ly * cosT;
      const tz = ly * sinT + 0.06;
      p.setXYZ(i, lx * cosA - tz * sinA, ty - 0.04, lx * sinA + tz * cosA);
    }
    const u = plane.attributes.uv;
    if (q % 2 === 1) {
      for (let i = 0; i < u.array.length; i += 2) u.array[i] = 1 - u.array[i];
    }
    plane.computeVertexNormals();
    const np = plane.toNonIndexed();
    pos.push(...np.attributes.position.array);
    nor.push(...np.attributes.normal.array);
    uv.push(...np.attributes.uv.array);
    plane.dispose();
    np.dispose();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeBoundingSphere();
  return g;
}

function createFernGeometry() {
  const pos = [];
  const nor = [];
  const uv = [];
  const quads = 3;
  const size = 1.3;
  for (let q = 0; q < quads; q++) {
    const ang = (q / quads) * Math.PI * 2;
    const p = new THREE.PlaneGeometry(size, size, 1, 1);
    p.translate(0, size * 0.48, 0);
    const arr = p.attributes.position;
    for (let i = 0; i < arr.count; i++) {
      const x = arr.getX(i);
      const y = arr.getY(i);
      const z = arr.getZ(i);
      const ty = y * Math.cos(0.18);
      const tz = y * Math.sin(0.18) + z;
      arr.setXYZ(i, x * Math.cos(ang) - tz * Math.sin(ang), ty, x * Math.sin(ang) + tz * cosA(ang));
    }
    p.computeVertexNormals();
    const n = p.toNonIndexed();
    pos.push(...n.attributes.position.array);
    nor.push(...n.attributes.normal.array);
    uv.push(...n.attributes.uv.array);
    p.dispose();
    n.dispose();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeBoundingSphere();
  return g;
}

function cosA(ang) {
  return Math.cos(ang);
}

function createBoulderGeometry() {
  const geo = new THREE.IcosahedronGeometry(0.56, 1);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const len = Math.hypot(vx, vy, vz) || 1;
    const nx = vx / len;
    const ny = vy / len;
    const nz = vz / len;
    const ridge = Math.sin(nx * 4.8 + ny * 3.1) * Math.cos(nz * 4.2 - nx * 2.4) * 0.19;
    const bump = Math.sin(nx * 8.4 - nz * 6.2) * 0.08;
    const radial = 1.0 + ridge + bump;
    let py = vy * radial * 0.65;
    if (py < -0.22) py = -0.22 + (py + 0.22) * 0.25;
    pos.setXYZ(i, vx * radial, py, vz * radial);
  }
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

export class UphillEnvironment {
  constructor(scene, renderer, textures, initialMood = SIMULATION_DEFAULTS.currentMood) {
    this.id = 'uphill-path';
    this.title = 'Rocky Ridge Ascent';
    this.scene = scene;
    this.renderer = renderer;
    this.textures = textures;
    this.initialMood = initialMood;
    this.state = ENV_STATE.UNINITIALIZED;

    this.root = new THREE.Group();
    this.root.name = 'UphillPathEnvironment';
    this.root.visible = false;

    this.navigation = new UphillNavigation();
    this.windUniforms = [];
    this.mistMat = null;
    this.mistPlanes = [];
    this.caveMistMat = null;
    this.caveMistPlanes = [];
    this.caveLight = null;
    this.drizzlePoints = null;
    this.rain = null;
    this._wettableMats = [];
    this._silhouetteMats = [];
    this._dummy = new THREE.Object3D();
    this._disposables = [];
    this._localTextures = [];
    this._caveSpec = null;
  }

  _trackWetMat(mat, wetRoughness, wetColorHex) {
    if (!mat) return mat;
    this._wettableMats.push({
      mat,
      dryRoughness: mat.roughness,
      dryColor: mat.color ? mat.color.clone() : null,
      wetRoughness,
      wetColorHex
    });
    return mat;
  }

  init() {
    if (this.state !== ENV_STATE.UNINITIALIZED) return;
    if (!this.root.parent) {
      this.scene.add(this.root);
    }
    this.root.visible = false;

    this.buildTerrain();
    this.buildTrailAndRocks();
    this.buildSummitVegetationPassage();
    this.buildForestBoundary();
    this.buildSideBackdropCurtains();
    this.buildAtmosphere();

    this.state = ENV_STATE.INITIALIZED;
  }

  build() {
    this.init();
    this.activate();
  }

  activate() {
    if (this.state === ENV_STATE.UNINITIALIZED) {
      this.init();
    }
    if (!this.root.parent) {
      this.scene.add(this.root);
    }
    // Uphill terrain encodes world-scale UVs directly in geometry, so ensure shared PBR maps are 1:1
    ['ground-map', 'ground-nor', 'ground-rough', 'rock-map', 'rock-nor', 'rock-rough'].forEach((k) => {
      const t = this.textures[k];
      if (t) {
        t.repeat.set(1, 1);
        t.offset.set(0, 0);
      }
    });
    this.root.visible = true;
    this.state = ENV_STATE.ACTIVE;
  }

  deactivate() {
    if (this.state === ENV_STATE.UNINITIALIZED) return;
    this.root.visible = false;
    this.state = ENV_STATE.INITIALIZED;
  }

  dispose() {
    if (this.state === ENV_STATE.UNINITIALIZED) return;
    this.scene.remove(this.root);
    while (this.root.children.length > 0) {
      this.root.remove(this.root.children[0]);
    }
    for (const item of this._disposables) {
      if (item && typeof item.dispose === 'function') item.dispose();
    }
    for (const tex of this._localTextures) {
      if (tex && typeof tex.dispose === 'function') tex.dispose();
    }
    this._disposables = [];
    this._localTextures = [];
    this._wettableMats = [];
    this._silhouetteMats = [];
    this.windUniforms = [];
    this.mistPlanes = [];
    this.mistMat = null;
    this.caveMistPlanes = [];
    this.caveMistMat = null;
    this.caveLight = null;
    this._caveSpec = null;
    this.drizzlePoints = null;
    this.rain = null;
    this.root.visible = false;
    this.state = ENV_STATE.UNINITIALIZED;
  }

  getNavigation() {
    return this.navigation;
  }

  getTerrainHeight(x, z) {
    return getUphillTerrainHeight(x, z);
  }

  getEntrySpawn(entry = null) {
    const startS = entry && typeof entry.s === 'number' ? entry.s : UPHILL_ENTRY_SPAWN_S;
    const lookTargetS = entry && typeof entry.lookS === 'number' ? entry.lookS : startS + 6.5;
    const sample = sampleUphillAtS(startS);
    const look = sampleUphillAtS(Math.min(UPHILL_PATH.length, lookTargetS));
    const y = getUphillTerrainHeight(sample.x, sample.z) + SIMULATION_DEFAULTS.playerHeight;
    const dx = look.x - sample.x;
    const dz = look.z - sample.z;
    const horiz = Math.hypot(dx, dz) || 1;
    const yaw = Math.atan2(-dx, -dz);
    const pitch = Math.min(0.24, Math.max(-0.04, Math.atan2(look.y - sample.y, horiz) * 0.65));
    return {
      position: { x: sample.x, y, z: sample.z },
      yaw,
      pitch
    };
  }

  checkPortalTrigger(playerPos) {
    if (!playerPos) return null;
    const proj = projectToUphillPath(playerPos.x, playerPos.z, UPHILL_PATH.length);
    if (proj.s <= UPHILL_RETURN_PORTAL_S && proj.dist <= 2.4) {
      return {
        targetId: 'forest',
        entryPoint: 'return',
        entry: { branchId: 'left', s: 7.8 }
      };
    }
    if (proj.s >= UPHILL_CAVE_TRIGGER_S && proj.dist <= 2.0) {
      return {
        type: 'transformation-gate',
        sourceId: this.id,
        targetId: 'meadow',
        entryPoint: 'entrance',
        badge: '47.94° N · Beyond the Summit Passage',
        title: 'The Hidden Meadow',
        description: 'Beyond the tangled undergrowth lies a secluded Pacific Northwest wildflower clearing. Destination textures load exclusively into memory during this crossing.',
        preparingLabel: 'Preparing Hidden Meadow…',
        primaryLabel: 'Enter The Hidden Meadow',
        readyHint: 'Press [Enter] to step into the meadow'
      };
    }
    return null;
  }

  createEntryFadeAlphaTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 16;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    // UV v=0 is entry (+Z), v=1 is uphill transition end (fade forest floor out to reveal mountain rock)
    grad.addColorStop(0.0, '#ffffff');
    grad.addColorStop(0.48, '#ffffff');
    grad.addColorStop(0.82, '#555555');
    grad.addColorStop(1.0, '#000000');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 16, 256);

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    this._localTextures.push(tex);
    return tex;
  }

  buildTerrain() {
    const g = this.textures;
    const width = 74;
    const xSegs = 68;
    const zSegs = 160;

    // 1. Primary mountain rock terrain covering the entire corridor (crisp Poly Haven PBR rock maps)
    const positions = [];
    const uvs = [];
    const colors = [];
    const indices = [];

    for (let iz = 0; iz <= zSegs; iz++) {
      const tz = iz / zSegs;
      const wz = UPHILL_Z_MAX + (UPHILL_Z_MIN - UPHILL_Z_MAX) * tz;
      const cx = getUphillCenterX(wz);
      const s = getUphillProgressS(wz);
      const halfW = getUphillTrailHalfWidth(wz);
      const rockiness = getUphillRockiness(s);

      for (let ix = 0; ix <= xSegs; ix++) {
        const tx = ix / xSegs;
        const lx = (tx - 0.5) * width;
        const wx = cx + lx;
        const wy = getUphillTerrainHeight(wx, wz);

        positions.push(wx, wy, wz);
        // World-space tiling (~4m per PBR tile) + slight Y projection so steep cliff walls stay crisp
        uvs.push(wx * 0.24, (-wz + wy * 0.45) * 0.24);

        const d = Math.abs(wx - cx);
        const onTrail = 1.0 - smoothstep(d, halfW * 0.4, halfW + 0.9);
        const sideWall = smoothstep(d, halfW + 0.5, halfW + 7.5);

        // Rich mossy granite / mountain rock shading
        const baseR = THREE.MathUtils.lerp(0.46, 0.58, rockiness);
        const baseG = THREE.MathUtils.lerp(0.56, 0.62, rockiness);
        const baseB = THREE.MathUtils.lerp(0.48, 0.64, rockiness);

        const trailR = THREE.MathUtils.lerp(0.42, 0.64, rockiness);
        const trailG = THREE.MathUtils.lerp(0.40, 0.63, rockiness);
        const trailB = THREE.MathUtils.lerp(0.36, 0.64, rockiness);

        let r = THREE.MathUtils.lerp(baseR, trailR, onTrail);
        let gg = THREE.MathUtils.lerp(baseG, trailG, onTrail);
        let b = THREE.MathUtils.lerp(baseB, trailB, onTrail);

        // Slight darker moss tint on lower canyon flanks
        const mossTint = sideWall * 0.22;
        r = THREE.MathUtils.lerp(r, 0.38, mossTint);
        gg = THREE.MathUtils.lerp(gg, 0.50, mossTint);
        b = THREE.MathUtils.lerp(b, 0.42, mossTint);

        colors.push(r, gg, b);

        // Counter-clockwise winding viewed from +Y so normals point UP (+Y) and mesh is FrontSide visible!
        if (iz > 0 && ix > 0) {
          const row = xSegs + 1;
          const a = (iz - 1) * row + (ix - 1);
          const bIdx = a + 1;
          const c = iz * row + (ix - 1);
          const dIdx = c + 1;
          indices.push(a, bIdx, c, bIdx, dIdx, c);
        }
      }
    }

    const rockTerrainGeo = new THREE.BufferGeometry();
    rockTerrainGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    rockTerrainGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    rockTerrainGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    rockTerrainGeo.setIndex(indices);
    rockTerrainGeo.computeVertexNormals();
    rockTerrainGeo.computeBoundingSphere();

    const rockTerrainMat = new THREE.MeshStandardMaterial({
      map: g['rock-map'],
      normalMap: g['rock-nor'],
      roughnessMap: g['rock-rough'],
      roughness: 0.9,
      metalness: 0.04,
      vertexColors: true,
      color: 0xffffff
    });
    rockTerrainMat.normalScale.set(1.15, 1.15);

    const rockTerrainMesh = new THREE.Mesh(rockTerrainGeo, rockTerrainMat);
    rockTerrainMesh.receiveShadow = true;
    rockTerrainMesh.frustumCulled = false;
    this.root.add(rockTerrainMesh);
    this._trackWetMat(rockTerrainMat, 0.38, 0xbec8c6);
    this._disposables.push(rockTerrainGeo, rockTerrainMat);

    // 2. Woodland forest-floor apron (z = +14 down to -24, s = 0..28m) fading cleanly into mountain rock
    const entryZMax = UPHILL_Z_MAX;
    const entryZMin = -24;
    const entryZSegs = 44;
    const entryPos = [];
    const entryUvs = [];
    const entryCols = [];
    const entryIdx = [];

    for (let iz = 0; iz <= entryZSegs; iz++) {
      const tz = iz / entryZSegs;
      const wz = entryZMax + (entryZMin - entryZMax) * tz;
      const cx = getUphillCenterX(wz);
      const halfW = getUphillTrailHalfWidth(wz);

      for (let ix = 0; ix <= xSegs; ix++) {
        const tx = ix / xSegs;
        const lx = (tx - 0.5) * width;
        const wx = cx + lx;
        const wy = getUphillTerrainHeight(wx, wz) + 0.015;

        entryPos.push(wx, wy, wz);
        // Repeat ground map every ~4.5m horizontally, alpha fade along Z via uv.y?
        // Wait: Three.js StandardMaterial shares UV for map & alphaMap!
        // So keep vertex colors for trail tint and modulate smoothly with rock terrain underneath:
        entryUvs.push(wx * 0.22, tz);

        const d = Math.abs(wx - cx);
        const onTrail = 1.0 - smoothstep(d, 0.5, halfW + 0.8);
        const r = THREE.MathUtils.lerp(0.52, 0.35, onTrail);
        const gg = THREE.MathUtils.lerp(0.64, 0.33, onTrail);
        const b = THREE.MathUtils.lerp(0.56, 0.29, onTrail);
        entryCols.push(r, gg, b);

        if (iz > 0 && ix > 0) {
          const row = xSegs + 1;
          const a = (iz - 1) * row + (ix - 1);
          const bIdx = a + 1;
          const c = iz * row + (ix - 1);
          const dIdx = c + 1;
          entryIdx.push(a, bIdx, c, bIdx, dIdx, c);
        }
      }
    }

    // Use separate UV attribute or scale alpha nicely; since ground-map tiles along X & Z,
    // scale entryUvs.y to 8x repeat? No, alphaMap reads same v0..v1!
    // Solution: use a crisp tiled canvas forest-ground texture for the 38m entry apron so map & alphaMap align 1:1!
    const apronTex = this.createEntryWoodlandTexture();
    const fadeAlpha = this.createEntryFadeAlphaTexture();

    const entryGeo = new THREE.BufferGeometry();
    entryGeo.setAttribute('position', new THREE.Float32BufferAttribute(entryPos, 3));
    entryGeo.setAttribute('uv', new THREE.Float32BufferAttribute(entryUvs, 2));
    entryGeo.setAttribute('color', new THREE.Float32BufferAttribute(entryCols, 3));
    entryGeo.setIndex(entryIdx);
    entryGeo.computeVertexNormals();
    entryGeo.computeBoundingSphere();

    const entryMat = new THREE.MeshStandardMaterial({
      map: apronTex,
      normalMap: g['ground-nor'],
      roughnessMap: g['ground-rough'],
      alphaMap: fadeAlpha,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      roughness: 0.88,
      metalness: 0.02,
      vertexColors: true,
      color: 0xffffff
    });

    const entryMesh = new THREE.Mesh(entryGeo, entryMat);
    entryMesh.receiveShadow = true;
    entryMesh.frustumCulled = false;
    this.root.add(entryMesh);
    this._trackWetMat(entryMat, 0.34, 0xc2cbc8);
    this._disposables.push(entryGeo, entryMat);
  }

  createEntryWoodlandTexture() {
    const w = 512;
    const h = 512;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    const img = this.textures['ground-map'] && this.textures['ground-map'].image;
    if (img && img.width > 0) {
      // Tile 8x vertically so v in [0..1] across 38m gives ~4.75m per tile (matches X scale 0.22!)
      for (let row = 0; row < 8; row++) {
        ctx.drawImage(img, 0, (row / 8) * h, w, h / 8);
      }
    } else {
      ctx.fillStyle = '#2d3828';
      ctx.fillRect(0, 0, w, h);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.encoding = THREE.sRGBEncoding;
    tex.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    this._localTextures.push(tex);
    return tex;
  }

  createTrailTexture() {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');

    const rockImg = this.textures['rock-map'] && this.textures['rock-map'].image;
    const groundImg = this.textures['ground-map'] && this.textures['ground-map'].image;
    if (rockImg && rockImg.width > 0) {
      ctx.drawImage(rockImg, 0, 0, size, size);
      if (groundImg && groundImg.width > 0) {
        ctx.globalAlpha = 0.42;
        ctx.drawImage(groundImg, 0, 0, size, size);
        ctx.globalAlpha = 1.0;
      }
    } else if (groundImg && groundImg.width > 0) {
      ctx.drawImage(groundImg, 0, 0, size, size);
    } else {
      ctx.fillStyle = '#484a4d';
      ctx.fillRect(0, 0, size, size);
    }

    // Crushed gravel & worn mountain-footpath stone speckles
    for (let i = 0; i < 160; i++) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      const r = 2 + Math.random() * 10;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      const tone = i % 3 === 0 ? '26,22,18' : i % 3 === 1 ? '105,108,112' : '74,78,80';
      g.addColorStop(0, `rgba(${tone},${0.18 + Math.random() * 0.2})`);
      g.addColorStop(1, `rgba(${tone},0)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.globalCompositeOperation = 'destination-in';
    const grad = ctx.createLinearGradient(0, 0, size, 0);
    grad.addColorStop(0.0, 'rgba(255,255,255,0)');
    grad.addColorStop(0.18, 'rgba(255,255,255,0.55)');
    grad.addColorStop(0.42, 'rgba(255,255,255,0.95)');
    grad.addColorStop(0.58, 'rgba(255,255,255,0.95)');
    grad.addColorStop(0.82, 'rgba(255,255,255,0.55)');
    grad.addColorStop(1.0, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    ctx.globalCompositeOperation = 'source-over';

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    tex.encoding = THREE.sRGBEncoding;
    this._localTextures.push(tex);
    return tex;
  }

  buildTrailAndRocks() {
    const rand = createSeededRandom(55107);
    const g = this.textures;
    const trailTex = this.createTrailTexture();

    const positions = [];
    const uvs = [];
    const colors = [];
    const indices = [];
    const pts = UPHILL_PATH.pts;

    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const next = pts[Math.min(pts.length - 1, i + 1)];
      const prev = pts[Math.max(0, i - 1)];
      const dx = next.x - prev.x;
      const dz = next.z - prev.z;
      const len = Math.hypot(dx, dz) || 1;
      const nx = -dz / len;
      const nz = dx / len;

      const lx = p.x + nx * p.halfW;
      const lz = p.z + nz * p.halfW;
      const ly = getUphillTerrainHeight(lx, lz) + 0.05;

      const rx = p.x - nx * p.halfW;
      const rz = p.z - nz * p.halfW;
      const ry = getUphillTerrainHeight(rx, rz) + 0.05;

      positions.push(lx, ly, lz, rx, ry, rz);
      const v = p.s / 2.4;
      uvs.push(0, v, 1, v);

      const rock = p.rockiness;
      const cr = THREE.MathUtils.lerp(0.76, 1.05, rock);
      const cg = THREE.MathUtils.lerp(0.68, 1.04, rock);
      const cb = THREE.MathUtils.lerp(0.60, 1.08, rock);
      colors.push(cr, cg, cb, cr, cg, cb);

      if (i > 0) {
        const a = (i - 1) * 2;
        indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }

    const trailGeo = new THREE.BufferGeometry();
    trailGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    trailGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    trailGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    trailGeo.setIndex(indices);
    trailGeo.computeVertexNormals();
    trailGeo.computeBoundingSphere();

    const trailMat = new THREE.MeshStandardMaterial({
      map: trailTex,
      normalMap: g['rock-nor'],
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: g['rock-rough'],
      transparent: true,
      opacity: 0.86,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      roughness: 0.92,
      metalness: 0.03,
      vertexColors: true,
      side: THREE.DoubleSide
    });

    const trailMesh = new THREE.Mesh(trailGeo, trailMat);
    trailMesh.receiveShadow = true;
    trailMesh.frustumCulled = false;
    this.root.add(trailMesh);
    this._trackWetMat(trailMat, 0.28, 0xb0bab6);
    this._disposables.push(trailGeo, trailMat);

    // 2. Stepped mountain-climbing rock slabs & rugged canyon crag boulders along the steep climb
    const slabItems = [];
    const boulderItems = [];

    for (let s = 15.5; s <= UPHILL_CAVE_END_S - 0.5; s += 0.75) {
      const sample = sampleUphillAtS(s);
      const ahead = sampleUphillAtS(Math.min(UPHILL_PATH.length, s + 1.2));
      const slopePitch = Math.atan2(ahead.y - sample.y, Math.max(0.2, Math.hypot(ahead.x - sample.x, ahead.z - sample.z)));
      const trailYaw = Math.atan2(sample.tx, sample.tz);
      const rockiness = sample.rockiness;
      const nx = -sample.tz;
      const nz = sample.tx;
      const insideCave = s >= UPHILL_CAVE_MOUTH_S - 0.5;

      // Natural rock steps & flat climbing flagstones embedded into the steep trail and cave floor
      if (!insideCave && rand() < 0.42 + rockiness * 0.56) {
        const count = rand() < 0.55 * rockiness ? 2 : 1;
        for (let k = 0; k < count; k++) {
          const lat = (rand() - 0.5) * sample.halfW * 1.2;
          const sx = sample.x + nx * lat;
          const sz = sample.z + nz * lat;
          const stepW = 0.55 + rand() * 0.65;
          slabItems.push({
            x: sx,
            z: sz,
            sx: stepW,
            sy: 0.22 + rockiness * 0.14,
            sz: stepW * (0.75 + rand() * 0.45),
            rotX: slopePitch * 0.35 + (rand() - 0.5) * 0.08,
            rotY: trailYaw + (rand() - 0.5) * 0.7,
            rotZ: (rand() - 0.5) * 0.12
          });
        }
      }

      // Flanking cliff boulders & rocky trail shoulders framing both sides of the mountain climb
      if (!insideCave) {
        for (const side of [-1, 1]) {
          if (rand() < 0.36 + rockiness * 0.62) {
            const edgeOffset = sample.halfW + 0.45 + rand() * (1.5 + rockiness * 3.8);
            const bx = sample.x + nx * side * edgeOffset;
            const bz = sample.z + nz * side * edgeOffset;
            const sc = 0.65 + rockiness * 1.15 + rand() * 0.85;
            boulderItems.push({
              x: bx,
              z: bz,
              sx: sc * (0.9 + rand() * 0.5),
              sy: sc * (0.68 + rand() * 0.55),
              sz: sc * (0.9 + rand() * 0.5),
              rotX: (rand() - 0.5) * 0.35,
              rotY: rand() * Math.PI * 2,
              rotZ: (rand() - 0.5) * 0.35
            });
          }
        }
      }
    }

    const rockGeo = createBoulderGeometry();
    const rockMat = new THREE.MeshStandardMaterial({
      map: g['rock-map'],
      normalMap: g['rock-nor'],
      normalScale: new THREE.Vector2(1.2, 1.2),
      roughnessMap: g['rock-rough'],
      roughness: 0.9,
      metalness: 0.04
    });
    this._trackWetMat(rockMat, 0.36, 0xbec8c6);
    this._disposables.push(rockGeo, rockMat);

    const d = this._dummy;
    const col = new THREE.Color();

    if (slabItems.length > 0) {
      const slabs = new THREE.InstancedMesh(rockGeo, rockMat, slabItems.length);
      slabs.receiveShadow = true;
      slabItems.forEach((it, i) => {
        const y = getUphillTerrainHeight(it.x, it.z) + 0.01;
        d.position.set(it.x, y, it.z);
        d.rotation.set(it.rotX, it.rotY, it.rotZ);
        d.scale.set(it.sx, it.sy, it.sz);
        d.updateMatrix();
        slabs.setMatrixAt(i, d.matrix);
        col.setHSL(0.58, 0.05, 0.68 + (i % 5) * 0.05);
        slabs.setColorAt(i, col);
      });
      slabs.instanceMatrix.needsUpdate = true;
      slabs.instanceColor.needsUpdate = true;
      slabs.frustumCulled = false;
      this.root.add(slabs);
    }

    if (boulderItems.length > 0) {
      const boulders = new THREE.InstancedMesh(rockGeo, rockMat, boulderItems.length);
      boulders.castShadow = true;
      boulders.receiveShadow = true;
      boulderItems.forEach((it, i) => {
        const y = getUphillTerrainHeight(it.x, it.z) - 0.1;
        d.position.set(it.x, y, it.z);
        d.rotation.set(it.rotX, it.rotY, it.rotZ);
        d.scale.set(it.sx, it.sy, it.sz);
        d.updateMatrix();
        boulders.setMatrixAt(i, d.matrix);
        col.setHSL(0.28 + (i % 3) * 0.08, 0.07, 0.72 + (i % 4) * 0.06);
        boulders.setColorAt(i, col);
      });
      boulders.instanceMatrix.needsUpdate = true;
      boulders.instanceColor.needsUpdate = true;
      boulders.frustumCulled = false;
      this.root.add(boulders);
    }
  }

  injectWind(material, heightDiv = 1.2, strength = 0.14) {
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = { value: 0 };
      shader.uniforms.uWindDir = { value: new THREE.Vector2(0.7, 0.3) };
      this.windUniforms.push(shader.uniforms);

      shader.vertexShader = `
        uniform float uTime;
        uniform vec2 uWindDir;
      ` + shader.vertexShader;

      shader.vertexShader = shader.vertexShader.replace(
        `#include <begin_vertex>`,
        `
        #include <begin_vertex>
        float windHeight = clamp(position.y / ${heightDiv.toFixed(2)}, 0.0, 1.0);
        #ifdef USE_INSTANCING
          vec2 worldXZ = (instanceMatrix * vec4(position, 1.0)).xz;
        #else
          vec2 worldXZ = position.xz;
        #endif
        float t = uTime * 0.9;
        float wave = sin(dot(worldXZ, uWindDir) * 2.1 + t) * 0.5
                   + sin(dot(worldXZ, uWindDir * 3.7) + t * 1.8) * 0.18;
        transformed.x += uWindDir.x * wave * pow(windHeight, 2.0) * ${strength.toFixed(3)};
        transformed.z += uWindDir.y * wave * pow(windHeight, 2.0) * ${strength.toFixed(3)};
        transformed.y -= abs(wave) * pow(windHeight, 2.0) * 0.015;
        `
      );
    };
  }

  buildSummitVegetationPassage() {
    const g = this.textures;
    const rand = createSeededRandom(64219);
    const mouth = sampleUphillAtS(UPHILL_CAVE_MOUTH_S);
    const floorY = getUphillTerrainHeight(mouth.x, mouth.z);
    const passageYaw = Math.atan2(-mouth.tx, -mouth.tz);

    const passageLength = 8.8;
    this._caveSpec = {
      x: mouth.x,
      y: floorY,
      z: mouth.z,
      tx: mouth.tx,
      tz: mouth.tz,
      yaw: passageYaw,
      length: passageLength
    };

    const passageGroup = new THREE.Group();
    passageGroup.name = 'SummitVegetationPassage';
    passageGroup.position.set(mouth.x, floorY, mouth.z);
    passageGroup.rotation.y = passageYaw;
    this.root.add(passageGroup);

    const d = this._dummy;
    const col = new THREE.Color();

    // 1. Soft mossy woodland footpath ribbon blending over the rocky summit inside the bush corridor
    const floorAlphaCanvas = document.createElement('canvas');
    floorAlphaCanvas.width = 64;
    floorAlphaCanvas.height = 64;
    const fctx = floorAlphaCanvas.getContext('2d');
    const fGradX = fctx.createLinearGradient(0, 0, 64, 0);
    fGradX.addColorStop(0.0, 'rgba(255,255,255,0)');
    fGradX.addColorStop(0.24, 'rgba(255,255,255,0.85)');
    fGradX.addColorStop(0.5, 'rgba(255,255,255,1)');
    fGradX.addColorStop(0.76, 'rgba(255,255,255,0.85)');
    fGradX.addColorStop(1.0, 'rgba(255,255,255,0)');
    fctx.fillStyle = fGradX;
    fctx.fillRect(0, 0, 64, 64);
    fctx.globalCompositeOperation = 'destination-in';
    const fGradY = fctx.createLinearGradient(0, 0, 0, 64);
    fGradY.addColorStop(0.0, 'rgba(255,255,255,1)');
    fGradY.addColorStop(0.84, 'rgba(255,255,255,0.95)');
    fGradY.addColorStop(1.0, 'rgba(255,255,255,0)');
    fctx.fillStyle = fGradY;
    fctx.fillRect(0, 0, 64, 64);
    fctx.globalCompositeOperation = 'source-over';
    const floorAlphaTex = new THREE.CanvasTexture(floorAlphaCanvas);
    this._localTextures.push(floorAlphaTex);

    const floorGeo = new THREE.PlaneGeometry(3.1, passageLength + 2.0, 4, 12);
    floorGeo.rotateX(-Math.PI / 2);
    floorGeo.translate(0, 0.03, -(passageLength * 0.5) + 0.4);
    floorGeo.computeBoundingSphere();
    const floorMat = new THREE.MeshStandardMaterial({
      map: g['ground-map'],
      normalMap: g['ground-nor'],
      roughnessMap: g['ground-rough'],
      alphaMap: floorAlphaTex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
      roughness: 0.9,
      metalness: 0.02,
      color: 0x9fb49c
    });
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.receiveShadow = true;
    passageGroup.add(floorMesh);
    this._trackWetMat(floorMat, 0.34, 0x8aa08b);

    // 2. Dense flanking bush walls forming a natural narrow trail corridor through thick undergrowth
    const bushGeo = createUnderstoryBushGeometry();
    const bushMat = new THREE.MeshStandardMaterial({
      map: g['fir-map'],
      alphaMap: g['fir-alpha'],
      alphaTest: 0.36,
      side: THREE.DoubleSide,
      roughness: 0.76,
      metalness: 0.03,
      color: 0xcbe0cb
    });
    this._trackWetMat(bushMat, 0.40, 0xb4ceb6);
    const bushDepthMat = new THREE.MeshDepthMaterial({
      depthPacking: THREE.RGBADepthPacking,
      alphaMap: g['fir-alpha'],
      alphaTest: 0.36,
      side: THREE.DoubleSide
    });
    this.injectWind(bushMat, 1.35, 0.11);
    this.injectWind(bushDepthMat, 1.35, 0.11);

    const hedgeEntries = [];
    for (let z = 1.2; z >= -passageLength - 0.8; z -= 0.72) {
      for (const side of [-1, 1]) {
        // Inner shrub wall hugging the clear walkable trail edge (|x| >= 1.48)
        hedgeEntries.push({
          x: side * (1.52 + rand() * 0.45),
          y: -0.05,
          z: z + (rand() - 0.5) * 0.32,
          sx: 0.92 + rand() * 0.42,
          sy: 1.05 + rand() * 0.48,
          sz: 0.95 + rand() * 0.42,
          rotX: (rand() - 0.5) * 0.12,
          rotY: rand() * Math.PI * 2,
          // Gently lean inward into the passage edge like wild untrimmed bushes
          rotZ: -side * (0.08 + rand() * 0.12)
        });
        // Taller second-tier backing shrubs filling out the thick green wall
        hedgeEntries.push({
          x: side * (2.35 + rand() * 1.15),
          y: 0.08 + rand() * 0.35,
          z: z + (rand() - 0.5) * 0.45,
          sx: 1.18 + rand() * 0.52,
          sy: 1.35 + rand() * 0.65,
          sz: 1.15 + rand() * 0.5,
          rotX: (rand() - 0.5) * 0.14,
          rotY: rand() * Math.PI * 2,
          rotZ: -side * (0.1 + rand() * 0.14)
        });
      }
    }

    // Thick green foliage closing off the far end of the passage behind the mist veil (z = -7.6..-9.6)
    for (let row = 0; row < 3; row++) {
      const bz = -7.6 - row * 0.85;
      for (let bx = -2.1; bx <= 2.1; bx += 0.72) {
        hedgeEntries.push({
          x: bx + (rand() - 0.5) * 0.3,
          y: row * 0.18 - 0.04,
          z: bz + (rand() - 0.5) * 0.3,
          sx: 1.05 + rand() * 0.45,
          sy: 1.2 + rand() * 0.55,
          sz: 1.05 + rand() * 0.45,
          rotX: (rand() - 0.5) * 0.12,
          rotY: rand() * Math.PI * 2,
          rotZ: (rand() - 0.5) * 0.15
        });
      }
    }

    const hedgeInst = new THREE.InstancedMesh(bushGeo, bushMat, hedgeEntries.length);
    hedgeInst.castShadow = true;
    hedgeInst.receiveShadow = true;
    hedgeInst.customDepthMaterial = bushDepthMat;
    hedgeEntries.forEach((it, idx) => {
      d.position.set(it.x, it.y, it.z);
      d.rotation.set(it.rotX, it.rotY, it.rotZ);
      d.scale.set(it.sx, it.sy, it.sz);
      d.updateMatrix();
      hedgeInst.setMatrixAt(idx, d.matrix);
      col.setHSL(0.27 + (idx % 6) * 0.012, 0.24, 0.52 + (idx % 5) * 0.06);
      hedgeInst.setColorAt(idx, col);
    });
    hedgeInst.instanceMatrix.needsUpdate = true;
    hedgeInst.instanceColor.needsUpdate = true;
    hedgeInst.frustumCulled = false;
    passageGroup.add(hedgeInst);

    // 3. Lush sword ferns lining the footpath ankles on both sides
    const fernGeo = createFernGeometry();
    const fernMat = new THREE.MeshStandardMaterial({
      map: g['fern-map'],
      alphaMap: g['fern-alpha'],
      alphaTest: 0.38,
      side: THREE.DoubleSide,
      roughness: 0.75,
      metalness: 0.03,
      color: 0xd0e2d0
    });
    this._trackWetMat(fernMat, 0.38, 0xbcd4c0);
    this.injectWind(fernMat, 1.15, 0.14);

    const fernEntries = [];
    for (let z = 1.4; z >= -7.4; z -= 0.65) {
      for (const side of [-1, 1]) {
        fernEntries.push({
          x: side * (1.16 + rand() * 0.55),
          y: -0.02,
          z: z + (rand() - 0.5) * 0.35,
          scale: 0.72 + rand() * 0.52,
          rotY: rand() * Math.PI * 2
        });
      }
    }
    const fernInst = new THREE.InstancedMesh(fernGeo, fernMat, fernEntries.length);
    fernInst.receiveShadow = true;
    fernEntries.forEach((it, idx) => {
      d.position.set(it.x, it.y, it.z);
      d.rotation.set(0, it.rotY, 0);
      d.scale.setScalar(it.scale);
      d.updateMatrix();
      fernInst.setMatrixAt(idx, d.matrix);
      col.setHSL(0.26 + (idx % 5) * 0.015, 0.25, 0.68 + (idx % 4) * 0.06);
      fernInst.setColorAt(idx, col);
    });
    fernInst.instanceMatrix.needsUpdate = true;
    fernInst.instanceColor.needsUpdate = true;
    fernInst.frustumCulled = false;
    passageGroup.add(fernInst);

    // 4. Overarching slender saplings & low conifer boughs framing the narrow foliage corridor overhead
    const sapTrunkGeo = new THREE.CylinderGeometry(0.04, 0.13, 7.2, 6);
    sapTrunkGeo.translate(0, 3.6, 0);
    sapTrunkGeo.computeBoundingSphere();
    const crownTex = getCrownTextures(g);
    const sapCrownGeo = createCrossCardGeometry(2.0, 2.7, 4, 1.8, 7.0);
    sapCrownGeo.computeBoundingSphere();

    const sapBarkMat = new THREE.MeshStandardMaterial({
      map: g['bark-map'],
      normalMap: g['bark-nor'],
      roughnessMap: g['bark-rough'],
      roughness: 0.94,
      metalness: 0.0
    });
    const sapFirMat = new THREE.MeshStandardMaterial({
      map: crownTex.map,
      alphaMap: crownTex.alpha,
      alphaTest: 0.25,
      side: THREE.DoubleSide,
      vertexColors: true,
      roughness: 0.85,
      metalness: 0.02,
      color: 0xdce8dc
    });
    const sapFirDepthMat = new THREE.MeshDepthMaterial({
      depthPacking: THREE.RGBADepthPacking,
      alphaMap: crownTex.alpha,
      alphaTest: 0.25,
      side: THREE.DoubleSide
    });
    this._disposables.push(sapFirDepthMat);
    this._trackWetMat(sapBarkMat, 0.45, 0xbfc7c4);
    this._trackWetMat(sapFirMat, 0.42, 0xc4d8c6);

    const sapEntries = [];
    for (let z = 0.6; z >= -8.0; z -= 1.35) {
      for (const side of [-1, 1]) {
        sapEntries.push({
          x: side * (2.05 + rand() * 0.95),
          y: -0.05,
          z: z + (rand() - 0.5) * 0.5,
          scale: 0.72 + rand() * 0.35,
          rotY: rand() * Math.PI * 2,
          // Gently arch inward high overhead without obstructing player height (1.65m)
          rotZ: -side * (0.14 + rand() * 0.1)
        });
      }
    }
    const sapTrunks = new THREE.InstancedMesh(sapTrunkGeo, sapBarkMat, sapEntries.length);
    const sapCrowns = new THREE.InstancedMesh(sapCrownGeo, sapFirMat, sapEntries.length);
    sapTrunks.castShadow = true;
    sapCrowns.castShadow = true;
    sapCrowns.customDepthMaterial = sapFirDepthMat;
    sapEntries.forEach((it, idx) => {
      d.position.set(it.x, it.y, it.z);
      d.rotation.set(0, it.rotY, it.rotZ);
      d.scale.setScalar(it.scale);
      d.updateMatrix();
      sapTrunks.setMatrixAt(idx, d.matrix);
      sapCrowns.setMatrixAt(idx, d.matrix);
      col.setHSL(0.28 + (idx % 4) * 0.016, 0.24, 0.56 + (idx % 3) * 0.06);
      sapCrowns.setColorAt(idx, col);
    });
    sapTrunks.instanceMatrix.needsUpdate = true;
    sapCrowns.instanceMatrix.needsUpdate = true;
    sapCrowns.instanceColor.needsUpdate = true;
    sapTrunks.frustumCulled = false;
    sapCrowns.frustumCulled = false;
    passageGroup.add(sapTrunks, sapCrowns);

    // 5. Overhead foliage canopy cluster crowning the green entrance & shading the passage
    const canopyBoughGeo = createCrossCardGeometry(2.4, 1.4, 3, 0, 1.8);
    canopyBoughGeo.computeBoundingSphere();
    const boughCount = 10;
    const canopyBoughs = new THREE.InstancedMesh(canopyBoughGeo, sapFirMat, boughCount);
    for (let i = 0; i < boughCount; i++) {
      const bz = 0.2 - i * 0.85;
      const side = i % 2 === 0 ? -1 : 1;
      d.position.set(side * (0.55 + rand() * 0.55), 2.55 + (i % 3) * 0.28, bz);
      d.rotation.set(0.18, rand() * Math.PI, -side * 0.28);
      d.scale.setScalar(0.82 + rand() * 0.35);
      d.updateMatrix();
      canopyBoughs.setMatrixAt(i, d.matrix);
      col.setHSL(0.28, 0.22, 0.54 + (i % 4) * 0.05);
      canopyBoughs.setColorAt(i, col);
    }
    canopyBoughs.instanceMatrix.needsUpdate = true;
    canopyBoughs.instanceColor.needsUpdate = true;
    canopyBoughs.frustumCulled = false;
    passageGroup.add(canopyBoughs);

    // 6. Soft drifting woodland mist & subtle twilight canopy glow deep inside the foliage passage
    const mistCanvas = document.createElement('canvas');
    mistCanvas.width = mistCanvas.height = 256;
    const mctx = mistCanvas.getContext('2d');
    const mg = mctx.createRadialGradient(128, 128, 10, 128, 128, 128);
    mg.addColorStop(0, 'rgba(182, 218, 212, 0.38)');
    mg.addColorStop(0.48, 'rgba(138, 186, 184, 0.20)');
    mg.addColorStop(1, 'rgba(72, 118, 116, 0)');
    mctx.fillStyle = mg;
    mctx.fillRect(0, 0, 256, 256);
    const passageMistTex = new THREE.CanvasTexture(mistCanvas);
    this._localTextures.push(passageMistTex);

    this.caveMistMat = new THREE.MeshBasicMaterial({
      map: passageMistTex,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    const passageMistGeo = new THREE.PlaneGeometry(3.8, 3.2);
    this.caveMistPlanes = [];
    const mistZOffsets = [-3.5, -5.1, -6.7];
    mistZOffsets.forEach((mz, idx) => {
      const mp = new THREE.Mesh(passageMistGeo, this.caveMistMat);
      mp.position.set(0, 1.35, mz);
      mp.userData = { baseX: 0, phase: idx * 1.7 };
      passageGroup.add(mp);
      this.caveMistPlanes.push(mp);
    });

    this.caveLight = new THREE.PointLight(0x88c4b8, 0.72, 11.5, 2.0);
    this.caveLight.position.set(0, 2.35, -3.2);
    passageGroup.add(this.caveLight);

    this._disposables.push(
      floorGeo, floorMat,
      bushGeo, bushMat, bushDepthMat,
      fernGeo, fernMat,
      sapTrunkGeo, sapCrownGeo, sapBarkMat, sapFirMat,
      canopyBoughGeo,
      this.caveMistMat, passageMistGeo
    );
  }

  buildForestBoundary() {
    const rand = createSeededRandom(31973);
    const g = this.textures;

    const treeItems = [];
    const saplingItems = [];
    const bushItems = [];
    const fernItems = [];
    const logItems = [];

    const hasNearby = (list, x, z, minSepSq) => {
      for (let i = 0; i < list.length; i++) {
        const dx = list[i].x - x;
        const dz = list[i].z - z;
        if (dx * dx + dz * dz < minSepSq) return true;
      }
      return false;
    };

    const clearanceFromTrail = (x, z) => {
      const proj = projectToUphillPath(x, z, UPHILL_PATH.length);
      return proj.dist - proj.halfW;
    };

    const mouth = sampleUphillAtS(UPHILL_CAVE_MOUTH_S);
    const insideCaveCorridor = (x, z, pad = 2.6) => {
      const dx = x - mouth.x;
      const dz = z - mouth.z;
      const along = dx * mouth.tx + dz * mouth.tz;
      const across = Math.abs(-dx * mouth.tz + dz * mouth.tx);
      return along >= -1.0 && along <= 10.2 && across < pad;
    };

    for (let z = UPHILL_START_Z + 7; z >= UPHILL_END_Z - 6; z -= 1.35) {
      const cx = getUphillCenterX(z);
      const halfW = getUphillTrailHalfWidth(z);
      const s = getUphillProgressS(z);
      const rockiness = getUphillRockiness(s);
      const pastMouth = s >= UPHILL_CAVE_MOUTH_S - 0.5;

      for (const side of [-1, 1]) {
        if (!pastMouth) {
          const fernX = cx + side * (halfW + 0.44 + rand() * 1.05);
          const fernZ = z + (rand() - 0.5) * 0.8;
          if (clearanceFromTrail(fernX, fernZ) >= 0.34 && rand() < (0.86 - rockiness * 0.26)) {
            fernItems.push({
              x: fernX,
              z: fernZ,
              scale: 0.65 + rand() * 0.72,
              rotY: rand() * Math.PI * 2
            });
          }

          const bushX = cx + side * (halfW + 0.95 + rand() * 2.2);
          const bushZ = z + (rand() - 0.5) * 0.9;
          if (clearanceFromTrail(bushX, bushZ) >= 0.72 && rand() < 0.72) {
            bushItems.push({
              x: bushX,
              z: bushZ,
              scale: 0.78 + rand() * 0.62,
              rotY: rand() * Math.PI * 2
            });
          }
        }

        const sapX = cx + side * (halfW + (pastMouth ? 2.1 : 1.85) + rand() * 4.5);
        const sapZ = z + (rand() - 0.5) * 1.1;
        if (!insideCaveCorridor(sapX, sapZ, 2.5) && clearanceFromTrail(sapX, sapZ) >= 1.55 && !hasNearby(saplingItems, sapX, sapZ, 1.9 * 1.9) && rand() < 0.58) {
          saplingItems.push({
            x: sapX,
            z: sapZ,
            scale: 0.6 + rand() * 0.55,
            rotY: rand() * Math.PI * 2
          });
        }

        const depthBands = [2.6 + rand() * 3.8, 6.8 + rand() * 6.5, 13.5 + rand() * 9.0];
        for (const bandDist of depthBands) {
          const tx = cx + side * (halfW + bandDist);
          const tz = z + (rand() - 0.5) * 1.2;
          if (!insideCaveCorridor(tx, tz, 3.0) && clearanceFromTrail(tx, tz) >= 2.35 && !hasNearby(treeItems, tx, tz, 2.7 * 2.7) && rand() < 0.7) {
            treeItems.push({
              x: tx,
              z: tz,
              scale: 0.75 + rand() * 0.75,
              rotY: rand() * Math.PI * 2
            });
          }
        }

        if (!pastMouth && rand() < 0.09) {
          const lx = cx + side * (halfW + 2.6 + rand() * 5.0);
          const lz = z + (rand() - 0.5) * 0.8;
          if (clearanceFromTrail(lx, lz) >= 2.2) {
            logItems.push({
              x: lx,
              z: lz,
              scale: 0.72 + rand() * 0.48,
              rotY: rand() * Math.PI
            });
          }
        }
      }
    }

    // Dense wall of trees, saplings, bushes, and ferns framing the cave mouth and sealing the summit ridge behind it
    const nxMouth = -mouth.tz;
    const nzMouth = mouth.tx;
    for (const side of [-1, 1]) {
      // Dense bushes & ferns pressed closely against left/right stone cheeks of the cave entrance
      for (let b = 0; b < 9; b++) {
        const across = side * (2.25 + b * 0.72 + rand() * 0.45);
        const along = -1.2 + rand() * 3.4;
        const bx = mouth.x + nxMouth * across + mouth.tx * along;
        const bz = mouth.z + nzMouth * across + mouth.tz * along;
        if (!insideCaveCorridor(bx, bz, 2.05)) {
          bushItems.push({ x: bx, z: bz, scale: 0.92 + rand() * 0.65, rotY: rand() * Math.PI * 2 });
          if (b < 6) {
            fernItems.push({ x: bx - mouth.tx * 0.55, z: bz - mouth.tz * 0.55, scale: 0.78 + rand() * 0.5, rotY: rand() * Math.PI * 2 });
          }
        }
      }
      // Flanking wall of saplings & mature firs sweeping out from the cave cheeks
      for (let f = 0; f < 6; f++) {
        const across = side * (3.15 + f * 1.15);
        const along = 0.6 + rand() * 3.8;
        const fx = mouth.x + nxMouth * across + mouth.tx * along;
        const fz = mouth.z + nzMouth * across + mouth.tz * along;
        if (!hasNearby(saplingItems, fx, fz, 1.5 * 1.5)) {
          saplingItems.push({ x: fx, z: fz, scale: 0.75 + rand() * 0.55, rotY: rand() * Math.PI * 2 });
        }
      }
    }

    // Towering conifer wall framing both flanks of the overgrown passage and sealing the forest behind it
    for (let row = 0; row < 3; row++) {
      const alongBack = 4.6 + row * 4.4;
      const span = 18.0 + row * 4.0;
      const step = 2.6;
      for (let across = -span; across <= span; across += step) {
        const tx = mouth.x + nxMouth * across + mouth.tx * (alongBack + (rand() - 0.5) * 1.6);
        const tz = mouth.z + nzMouth * across + mouth.tz * (alongBack + (rand() - 0.5) * 1.6);
        // Keep the open walkable bush passage corridor free of tree trunks until past its mist-shrouded end
        if (row === 0 && Math.abs(across) < 2.8) continue;
        if (row === 1 && Math.abs(across) < 1.8) {
          // Place a dense wall of conifers directly behind the closed thicket end (z <= -9m)
          const backTx = mouth.x + nxMouth * across + mouth.tx * (alongBack + 1.1);
          const backTz = mouth.z + nzMouth * across + mouth.tz * (alongBack + 1.1);
          if (!hasNearby(treeItems, backTx, backTz, 2.2 * 2.2)) {
            treeItems.push({
              x: backTx,
              z: backTz,
              scale: 0.85 + rand() * 0.65,
              rotY: rand() * Math.PI * 2
            });
          }
          continue;
        }
        if (!hasNearby(treeItems, tx, tz, 2.35 * 2.35)) {
          treeItems.push({
            x: tx,
            z: tz,
            scale: 0.82 + rand() * 0.68,
            rotY: rand() * Math.PI * 2
          });
        }
      }
    }

    const barkMat = new THREE.MeshStandardMaterial({
      map: g['bark-map'],
      normalMap: g['bark-nor'],
      normalScale: new THREE.Vector2(1.1, 1.1),
      roughnessMap: g['bark-rough'],
      roughness: 0.95,
      metalness: 0.0
    });
    const crownTexMain = getCrownTextures(g);
    const firMat = new THREE.MeshStandardMaterial({
      map: crownTexMain.map,
      alphaMap: crownTexMain.alpha,
      alphaTest: 0.25,
      side: THREE.DoubleSide,
      vertexColors: true,
      roughness: 0.85,
      metalness: 0.02,
      color: 0xe6efe6
    });
    const firDepthMat = new THREE.MeshDepthMaterial({
      depthPacking: THREE.RGBADepthPacking,
      alphaMap: crownTexMain.alpha,
      alphaTest: 0.25,
      side: THREE.DoubleSide
    });
    const bushMat = new THREE.MeshStandardMaterial({
      map: g['fir-map'],
      alphaMap: g['fir-alpha'],
      alphaTest: 0.38,
      side: THREE.DoubleSide,
      roughness: 0.76,
      metalness: 0.03,
      color: 0xd3e4d2
    });
    const bushDepthMat = new THREE.MeshDepthMaterial({
      depthPacking: THREE.RGBADepthPacking,
      alphaMap: g['fir-alpha'],
      alphaTest: 0.38,
      side: THREE.DoubleSide
    });
    const fernMat = new THREE.MeshStandardMaterial({
      map: g['fern-map'],
      alphaMap: g['fern-alpha'],
      alphaTest: 0.4,
      side: THREE.DoubleSide,
      roughness: 0.75,
      metalness: 0.03,
      color: 0xd8e6d8
    });

    this._trackWetMat(barkMat, 0.44, 0xbfc7c4);
    this._trackWetMat(firMat, 0.42, 0xcadacb);
    this._trackWetMat(bushMat, 0.40, 0xbcd4c0);
    this._trackWetMat(fernMat, 0.38, 0xbcd4c0);

    this.injectWind(bushMat, 1.4, 0.1);
    this.injectWind(bushDepthMat, 1.4, 0.1);
    this.injectWind(fernMat, 1.2, 0.14);

    const trunkGeo = new THREE.CylinderGeometry(0.14, 0.52, 26, 10);
    trunkGeo.translate(0, 13, 0);
    trunkGeo.computeBoundingSphere();
    const crownGeo = createCrossCardGeometry(3.5, 4.5, 6, 5.4, 25.4);
    crownGeo.computeBoundingSphere();

    const sapTrunkGeo = new THREE.CylinderGeometry(0.05, 0.14, 8, 6);
    sapTrunkGeo.translate(0, 4, 0);
    sapTrunkGeo.computeBoundingSphere();
    const sapCrownGeo = createCrossCardGeometry(1.8, 2.5, 4, 1.8, 7.6);
    sapCrownGeo.computeBoundingSphere();

    const bushGeo = createUnderstoryBushGeometry();
    const fernGeo = createFernGeometry();
    const logGeo = new THREE.CylinderGeometry(0.2, 0.28, 4.4, 8);
    logGeo.rotateZ(Math.PI / 2);
    logGeo.computeBoundingSphere();

    this._disposables.push(
      barkMat, firMat, firDepthMat, bushMat, bushDepthMat, fernMat,
      trunkGeo, crownGeo, sapTrunkGeo, sapCrownGeo, bushGeo, fernGeo, logGeo
    );

    const d = this._dummy;
    const col = new THREE.Color();

    if (treeItems.length > 0) {
      const trunks = new THREE.InstancedMesh(trunkGeo, barkMat, treeItems.length);
      const crowns = new THREE.InstancedMesh(crownGeo, firMat, treeItems.length);
      trunks.castShadow = true;
      trunks.receiveShadow = true;
      crowns.castShadow = true;
      crowns.customDepthMaterial = firDepthMat;
      treeItems.forEach((it, i) => {
        const y = typeof it.yOverride === 'number'
          ? it.yOverride
          : getUphillTerrainHeight(it.x, it.z) - 0.25;
        d.position.set(it.x, y, it.z);
        d.rotation.set(0, it.rotY, 0);
        d.scale.set(it.scale, it.scale * (0.92 + (i % 3) * 0.08), it.scale);
        d.updateMatrix();
        trunks.setMatrixAt(i, d.matrix);
        crowns.setMatrixAt(i, d.matrix);
        col.setHSL(0.28 + (i % 5) * 0.015, 0.22, 0.6 + (i % 4) * 0.05);
        crowns.setColorAt(i, col);
      });
      trunks.instanceMatrix.needsUpdate = true;
      crowns.instanceMatrix.needsUpdate = true;
      crowns.instanceColor.needsUpdate = true;
      trunks.frustumCulled = false;
      crowns.frustumCulled = false;
      this.root.add(trunks, crowns);
    }

    if (saplingItems.length > 0) {
      const sTrunks = new THREE.InstancedMesh(sapTrunkGeo, barkMat, saplingItems.length);
      const sCrowns = new THREE.InstancedMesh(sapCrownGeo, firMat, saplingItems.length);
      sTrunks.castShadow = true;
      sCrowns.castShadow = true;
      sCrowns.customDepthMaterial = firDepthMat;
      saplingItems.forEach((it, i) => {
        const y = getUphillTerrainHeight(it.x, it.z) - 0.08;
        d.position.set(it.x, y, it.z);
        d.rotation.set(0, it.rotY, 0);
        d.scale.setScalar(it.scale);
        d.updateMatrix();
        sTrunks.setMatrixAt(i, d.matrix);
        sCrowns.setMatrixAt(i, d.matrix);
        col.setHSL(0.28 + (i % 4) * 0.018, 0.24, 0.58 + (i % 3) * 0.06);
        sCrowns.setColorAt(i, col);
      });
      sTrunks.instanceMatrix.needsUpdate = true;
      sCrowns.instanceMatrix.needsUpdate = true;
      sCrowns.instanceColor.needsUpdate = true;
      sTrunks.frustumCulled = false;
      sCrowns.frustumCulled = false;
      this.root.add(sTrunks, sCrowns);
    }

    if (bushItems.length > 0) {
      const bushes = new THREE.InstancedMesh(bushGeo, bushMat, bushItems.length);
      bushes.castShadow = true;
      bushes.receiveShadow = true;
      bushes.customDepthMaterial = bushDepthMat;
      bushItems.forEach((it, i) => {
        const y = typeof it.yOverride === 'number'
          ? it.yOverride
          : getUphillTerrainHeight(it.x, it.z) - 0.04;
        d.position.set(it.x, y, it.z);
        d.rotation.set(0, it.rotY, 0);
        d.scale.setScalar(it.scale);
        d.updateMatrix();
        bushes.setMatrixAt(i, d.matrix);
        col.setHSL(0.27 + (i % 6) * 0.012, 0.24, 0.58 + (i % 5) * 0.06);
        bushes.setColorAt(i, col);
      });
      bushes.instanceMatrix.needsUpdate = true;
      bushes.instanceColor.needsUpdate = true;
      bushes.frustumCulled = false;
      this.root.add(bushes);
    }

    if (fernItems.length > 0) {
      const ferns = new THREE.InstancedMesh(fernGeo, fernMat, fernItems.length);
      ferns.receiveShadow = true;
      fernItems.forEach((it, i) => {
        const y = getUphillTerrainHeight(it.x, it.z) - 0.02;
        d.position.set(it.x, y, it.z);
        d.rotation.set(0, it.rotY, 0);
        d.scale.setScalar(it.scale);
        d.updateMatrix();
        ferns.setMatrixAt(i, d.matrix);
        col.setHSL(0.26 + (i % 5) * 0.015, 0.24, 0.72 + (i % 4) * 0.06);
        ferns.setColorAt(i, col);
      });
      ferns.instanceMatrix.needsUpdate = true;
      ferns.instanceColor.needsUpdate = true;
      ferns.frustumCulled = false;
      this.root.add(ferns);
    }

    if (logItems.length > 0) {
      const logs = new THREE.InstancedMesh(logGeo, barkMat, logItems.length);
      logs.castShadow = true;
      logs.receiveShadow = true;
      logItems.forEach((it, i) => {
        const y = getUphillTerrainHeight(it.x, it.z) + 0.12;
        d.position.set(it.x, y, it.z);
        d.rotation.set(0.06, it.rotY, 0.05);
        d.scale.setScalar(it.scale);
        d.updateMatrix();
        logs.setMatrixAt(i, d.matrix);
      });
      logs.instanceMatrix.needsUpdate = true;
      logs.frustumCulled = false;
      this.root.add(logs);
    }
  }

  createTreeSilhouetteTexture() {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, size, size);

    // Paint overlapping soft dark conifer silhouettes that fade smoothly into mist near the canopy crown
    const trees = [
      { cx: 28, top: 34, w: 46 },
      { cx: 82, top: 18, w: 54 },
      { cx: 138, top: 30, w: 48 },
      { cx: 194, top: 14, w: 56 },
      { cx: 240, top: 38, w: 44 }
    ];

    for (const tr of trees) {
      // Trunk shadow
      const trunkGrad = ctx.createLinearGradient(0, tr.top + 20, 0, size);
      trunkGrad.addColorStop(0, 'rgba(14, 24, 29, 0.72)');
      trunkGrad.addColorStop(1, 'rgba(9, 16, 20, 0.96)');
      ctx.fillStyle = trunkGrad;
      ctx.fillRect(tr.cx - 4, tr.top + 18, 8, size - tr.top - 18);

      // Tiered fir boughs
      const tiers = 9;
      for (let t = 0; t < tiers; t++) {
        const frac = t / (tiers - 1);
        const yTop = tr.top + frac * (size - tr.top - 26);
        const tierH = 26 + frac * 14;
        const halfW = (0.22 + frac * 0.78) * tr.w * 0.62;
        const alpha = 0.68 + frac * 0.28;
        ctx.fillStyle = `rgba(12, 22, 27, ${alpha.toFixed(2)})`;
        ctx.beginPath();
        ctx.moveTo(tr.cx, yTop);
        ctx.lineTo(tr.cx - halfW, yTop + tierH);
        ctx.lineTo(tr.cx + halfW, yTop + tierH);
        ctx.closePath();
        ctx.fill();
      }
    }

    // Solid shadowed lower forest floor band so zero bright gaps appear near the ground
    const floorGrad = ctx.createLinearGradient(0, size * 0.62, 0, size);
    floorGrad.addColorStop(0, 'rgba(10, 18, 22, 0)');
    floorGrad.addColorStop(1, 'rgba(8, 15, 19, 0.94)');
    ctx.fillStyle = floorGrad;
    ctx.fillRect(0, size * 0.62, size, size * 0.38);

    // Feathered top fade so upper silhouettes dissolve organically into twilight/dawn fog
    ctx.globalCompositeOperation = 'destination-in';
    const topFade = ctx.createLinearGradient(0, 0, 0, size);
    topFade.addColorStop(0.0, 'rgba(255,255,255,0)');
    topFade.addColorStop(0.18, 'rgba(255,255,255,0.72)');
    topFade.addColorStop(0.45, 'rgba(255,255,255,1)');
    topFade.addColorStop(1.0, 'rgba(255,255,255,1)');
    ctx.fillStyle = topFade;
    ctx.fillRect(0, 0, size, size);
    ctx.globalCompositeOperation = 'source-over';

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.encoding = THREE.sRGBEncoding;
    this._localTextures.push(tex);
    return tex;
  }

  buildSideBackdropCurtains() {
    const rand = createSeededRandom(91457);
    const silTex = this.createTreeSilhouetteTexture();

    const mood = MOOD_PRESETS[this.initialMood] || MOOD_PRESETS.twilight;
    const baseTint = new THREE.Color(0xffffff);
    baseTint.lerp(new THREE.Color(mood.fog), 0.25);

    // 1. Mid-depth static tree shadow cards (1 single InstancedMesh draw call, unlit + fogged)
    const cardGeo = new THREE.PlaneGeometry(7.5, 22);
    cardGeo.translate(0, 10.2, 0);
    cardGeo.computeBoundingSphere();

    const cardMat = new THREE.MeshBasicMaterial({
      map: silTex,
      transparent: true,
      alphaTest: 0.14,
      opacity: 0.88,
      depthWrite: true,
      side: THREE.DoubleSide,
      fog: true,
      color: baseTint.clone()
    });
    this._silhouetteMats.push(cardMat);
    this._disposables.push(cardGeo, cardMat);

    const cardItems = [];
    for (let z = UPHILL_START_Z + 9; z >= UPHILL_END_Z - 10; z -= 2.3) {
      const cx = getUphillCenterX(z);
      const halfW = getUphillTrailHalfWidth(z);
      for (const side of [-1, 1]) {
        const dist = halfW + 10.5 + rand() * 8.5;
        const sx = cx + side * dist;
        const sz = z + (rand() - 0.5) * 1.4;
        const sc = 0.82 + rand() * 0.45;
        cardItems.push({
          x: sx,
          z: sz,
          scaleX: sc,
          scaleY: sc * (0.9 + rand() * 0.3),
          // Angle roughly toward trail with subtle organic yaw variation
          rotY: (side < 0 ? Math.PI * 0.5 : -Math.PI * 0.5) + (rand() - 0.5) * 0.55
        });
      }
    }

    if (cardItems.length > 0) {
      const shadowCards = new THREE.InstancedMesh(cardGeo, cardMat, cardItems.length);
      const d = this._dummy;
      cardItems.forEach((it, i) => {
        const y = getUphillTerrainHeight(it.x, it.z) - 1.2;
        d.position.set(it.x, y, it.z);
        d.rotation.set(0, it.rotY, 0);
        d.scale.set(it.scaleX, it.scaleY, 1);
        d.updateMatrix();
        shadowCards.setMatrixAt(i, d.matrix);
      });
      shadowCards.instanceMatrix.needsUpdate = true;
      shadowCards.frustumCulled = false;
      this.root.add(shadowCards);
    }

    // 2. Continuous curved outer deep-woods silhouette curtains on BOTH sides (2 draw calls)
    // Completely closes off sideways sky gaps behind the trees while dissolving into scene fog
    const curtainMat = new THREE.MeshBasicMaterial({
      map: silTex,
      transparent: true,
      opacity: 0.94,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: true,
      color: baseTint.clone()
    });
    this._silhouetteMats.push(curtainMat);
    this._disposables.push(curtainMat);

    const zStart = UPHILL_Z_MAX;
    const zEnd = UPHILL_Z_MIN;
    const segs = 68;
    const curtainHeight = 25;

    for (const side of [-1, 1]) {
      const positions = [];
      const uvs = [];
      const indices = [];
      const lateralOffset = 22.5;

      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        const wz = zStart + (zEnd - zStart) * t;
        const cx = getUphillCenterX(wz);
        const halfW = getUphillTrailHalfWidth(wz);
        const wx = cx + side * (halfW + lateralOffset);
        const wy = getUphillTerrainHeight(wx, wz) - 2.0;

        positions.push(wx, wy, wz);
        positions.push(wx, wy + curtainHeight, wz);

        const u = t * 9.5;
        uvs.push(u, 0, u, 1);

        if (i > 0) {
          const a = (i - 1) * 2;
          indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
        }
      }

      const cGeo = new THREE.BufferGeometry();
      cGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      cGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      cGeo.setIndex(indices);
      cGeo.computeBoundingSphere();

      const curtainMesh = new THREE.Mesh(cGeo, curtainMat);
      curtainMesh.frustumCulled = false;
      this.root.add(curtainMesh);
      this._disposables.push(cGeo);
    }

    // 3. Curved summit back-wall forest silhouette curtain closing the horizon behind the cave & tree wall
    const backSegs = 28;
    const backPos = [];
    const backUvs = [];
    const backIdx = [];
    const backCx = getUphillCenterX(zEnd);
    const backHalfW = getUphillTrailHalfWidth(zEnd) + 22.5;
    for (let i = 0; i <= backSegs; i++) {
      const t = i / backSegs;
      const wx = backCx + (t - 0.5) * 2 * backHalfW;
      const curveBulge = Math.sin(t * Math.PI) * 5.0;
      const wz = zEnd - curveBulge;
      const wy = getUphillTerrainHeight(wx, wz) - 2.0;

      backPos.push(wx, wy, wz);
      backPos.push(wx, wy + curtainHeight + 4, wz);
      const u = t * 4.5;
      backUvs.push(u, 0, u, 1);

      if (i > 0) {
        const a = (i - 1) * 2;
        backIdx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    const backGeo = new THREE.BufferGeometry();
    backGeo.setAttribute('position', new THREE.Float32BufferAttribute(backPos, 3));
    backGeo.setAttribute('uv', new THREE.Float32BufferAttribute(backUvs, 2));
    backGeo.setIndex(backIdx);
    backGeo.computeBoundingSphere();
    const backCurtainMesh = new THREE.Mesh(backGeo, curtainMat);
    backCurtainMesh.frustumCulled = false;
    this.root.add(backCurtainMesh);
    this._disposables.push(backGeo);
  }

  buildAtmosphere() {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    const ctx = canvas.getContext('2d');
    const h = 128;
    const grad = ctx.createRadialGradient(h, h, 4, h, h, h * 0.9);
    grad.addColorStop(0, 'rgba(182,199,197,0.26)');
    grad.addColorStop(0.32, 'rgba(162,182,180,0.14)');
    grad.addColorStop(0.65, 'rgba(136,156,156,0.045)');
    grad.addColorStop(1, 'rgba(116,136,136,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
    const mistTex = new THREE.CanvasTexture(canvas);
    this._localTextures.push(mistTex);

    const moodCfg = MOOD_PRESETS[this.initialMood];
    const rainInt = moodCfg.rainIntensity || 0;
    this.mistMat = new THREE.MeshBasicMaterial({
      map: mistTex,
      color: moodCfg.mistColor ?? 0xffffff,
      transparent: true,
      opacity: moodCfg.mistOpacity,
      depthWrite: false,
      blending: THREE.NormalBlending,
      fog: true
    });

    const mg = new THREE.PlaneGeometry(20, 8.6);
    this._disposables.push(this.mistMat, mg);
    this.mistPlanes = [];

    for (let i = 0; i < 26; i++) {
      const m = new THREE.Mesh(mg, this.mistMat);
      const z = UPHILL_START_Z - (i / 26) * 112 + (Math.random() - 0.5) * 2.2;
      const side = i % 2 === 0 ? 1 : -1;
      const x = getUphillCenterX(z) + side * (2.8 + Math.random() * 9.5);
      const baseY = getUphillTerrainHeight(x, z) + 0.95 + Math.random() * 2.2;
      m.position.set(x, baseY - (rainInt > 0 ? 0.4 : 0), z);
      m.scale.set(0.88 + Math.random() * 0.58, 0.8 + Math.random() * 0.55, 1);
      m.userData = { baseX: x, baseY, phase: Math.random() * Math.PI * 2 };
      this.root.add(m);
      this.mistPlanes.push(m);
    }

    // Side-banked fog wisps nestled among the flanking trees and silhouette curtains
    for (let i = 0; i < 34; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const z = UPHILL_START_Z + 4 - (i / 34) * 116;
      const halfW = getUphillTrailHalfWidth(z);
      const x = getUphillCenterX(z) + side * (halfW + 6.0 + (i % 3) * 3.4);
      const baseY = getUphillTerrainHeight(x, z) + 1.5 + (i % 4) * 1.1;
      const m = new THREE.Mesh(mg, this.mistMat);
      m.position.set(x, baseY - (rainInt > 0 ? 0.4 : 0), z);
      m.scale.set(1.35, 1.45, 1);
      m.userData = { baseX: x, baseY, phase: Math.random() * Math.PI * 2 };
      this.root.add(m);
      this.mistPlanes.push(m);
    }

    const pCount = 380;
    const pGeo = new THREE.BufferGeometry();
    const pPos = new Float32Array(pCount * 3);
    for (let i = 0; i < pCount; i++) {
      pPos[i * 3] = (Math.random() - 0.5) * 30;
      pPos[i * 3 + 1] = Math.random() * 12;
      pPos[i * 3 + 2] = (Math.random() - 0.5) * 48;
    }
    pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
    pGeo.computeBoundingSphere();
    const pMat = new THREE.PointsMaterial({
      color: 0xb2c4c6,
      size: 0.048,
      transparent: true,
      opacity: rainInt > 0 ? 0.34 : 0.24,
      depthWrite: false
    });
    this.drizzlePoints = new THREE.Points(pGeo, pMat);
    this.drizzlePoints.frustumCulled = false;
    this.root.add(this.drizzlePoints);
    this._disposables.push(pGeo, pMat);

    this.rain = createRainSystem({
      count: 1650,
      spanX: 30,
      spanY: 14,
      spanZ: 42,
      size: 0.25,
      opacity: 0.50,
      initialIntensity: rainInt
    });
    this.root.add(this.rain.points);
    this._disposables.push(this.rain.geo, this.rain.mat);
    this._localTextures.push(this.rain.tex);
  }

  updateWind(elapsed) {
    if (this.state !== ENV_STATE.ACTIVE) return;
    for (let i = 0; i < this.windUniforms.length; i++) {
      this.windUniforms[i].uTime.value = elapsed;
    }
  }

  update(playerPos, camera, dt, elapsed, highDetail = true) {
    if (this.state !== ENV_STATE.ACTIVE) return;
    const cameraPos = camera && camera.position ? camera.position : camera;

    for (let i = 0; i < this.mistPlanes.length; i++) {
      const m = this.mistPlanes[i];
      m.position.x = m.userData.baseX + Math.sin(elapsed * 0.25 + m.userData.phase) * 1.8;
      if (cameraPos) m.lookAt(cameraPos);
    }

    for (let i = 0; i < this.caveMistPlanes.length; i++) {
      const m = this.caveMistPlanes[i];
      m.position.x = m.userData.baseX + Math.sin(elapsed * 0.55 + m.userData.phase) * 0.35;
      m.rotation.z = Math.sin(elapsed * 0.3 + m.userData.phase) * 0.14;
    }

    if (this.drizzlePoints) {
      const pa = this.drizzlePoints.geometry.attributes.position;
      const pyBase = (playerPos.y || 0) - SIMULATION_DEFAULTS.playerHeight;
      this.drizzlePoints.position.set(playerPos.x, pyBase, playerPos.z);
      for (let i = 0; i < pa.count; i++) {
        let py = pa.getY(i) - dt * 2.6;
        if (py < 0) py = 12;
        pa.setY(i, py);
      }
      pa.needsUpdate = true;
    }

    updateRainSystem(this.rain, playerPos, dt, highDetail);
  }

  setMood(mood) {
    const wet = Boolean(mood && mood.wetness);
    const rainInt = mood && mood.rainIntensity ? mood.rainIntensity : 0;

    for (const entry of this._wettableMats) {
      entry.mat.roughness = wet ? entry.wetRoughness : entry.dryRoughness;
      if (entry.mat.color) {
        if (wet && entry.wetColorHex !== undefined) {
          entry.mat.color.setHex(entry.wetColorHex);
        } else if (entry.dryColor) {
          entry.mat.color.copy(entry.dryColor);
        }
      }
    }

    if (this.mistMat) {
      this.mistMat.opacity = mood.mistOpacity;
      if (this.mistMat.color) this.mistMat.color.setHex(mood.mistColor ?? 0xffffff);
    }
    const groundDrop = rainInt > 0 ? 0.4 : 0;
    for (const m of this.mistPlanes) {
      if (m.userData && m.userData.baseY !== undefined) {
        m.position.y = m.userData.baseY - groundDrop;
      }
    }
    if (this.drizzlePoints && this.drizzlePoints.material) {
      this.drizzlePoints.material.opacity = rainInt > 0 ? 0.34 : 0.24;
    }
    if (this.rain) {
      this.rain.points.visible = rainInt > 0;
      this.rain.mat.opacity = this.rain.baseOpacity * rainInt;
    }
    if (this.caveMistMat) {
      this.caveMistMat.opacity = Math.min(0.62, Math.max(0.32, mood.mistOpacity * 0.72));
    }
    if (this.caveLight && mood && mood.dirColor !== undefined) {
      const c = new THREE.Color(mood.dirColor);
      c.lerp(new THREE.Color(0x8fb0b2), 0.45);
      this.caveLight.color.copy(c);
    }
    if (this._silhouetteMats.length > 0 && mood && mood.fog !== undefined) {
      const c = new THREE.Color(0xffffff);
      c.lerp(new THREE.Color(mood.fog), 0.28);
      for (const mat of this._silhouetteMats) {
        if (mat && mat.color) mat.color.copy(c);
      }
    }
  }
}
