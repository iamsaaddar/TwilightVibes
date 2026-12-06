import { MOOD_PRESETS } from '../../config/moods.js';
import { SIMULATION_DEFAULTS } from '../../config/settings.js';
import { ENV_STATE } from '../../world/JourneyRegistry.js';
import { createCrossCardGeometry } from '../Vegetation.js';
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
    this._silhouetteMats = [];
    this._dummy = new THREE.Object3D();
    this._disposables = [];
    this._localTextures = [];
    this._caveSpec = null;
  }

  init() {
    if (this.state !== ENV_STATE.UNINITIALIZED) return;
    if (!this.root.parent) {
      this.scene.add(this.root);
    }
    this.root.visible = false;

    this.buildTerrain();
    this.buildTrailAndRocks();
    this.buildSummitWallAndCave();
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
    this._silhouetteMats = [];
    this.windUniforms = [];
    this.mistPlanes = [];
    this.mistMat = null;
    this.caveMistPlanes = [];
    this.caveMistMat = null;
    this.caveLight = null;
    this._caveSpec = null;
    this.drizzlePoints = null;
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
        targetId: null,
        badge: 'SUMMIT CAVERN · TRANSFORMATION POINT',
        title: 'Beyond the Mountain Cave',
        description: 'You have crossed through the vegetation wall and entered the mountain cave threshold. The separate destination realm will load exclusively into memory from this gate.',
        primaryLabel: 'Step Back Out to Summit Ridge',
        retreatEntry: { s: UPHILL_CAVE_RETREAT_S, lookS: UPHILL_CAVE_MOUTH_S + 1.5 }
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

  buildSummitWallAndCave() {
    const g = this.textures;
    const rand = createSeededRandom(64219);
    const mouth = sampleUphillAtS(UPHILL_CAVE_MOUTH_S);
    const floorY = getUphillTerrainHeight(mouth.x, mouth.z);
    const caveYaw = Math.atan2(-mouth.tx, -mouth.tz);

    const caveLength = 8.4;
    this._caveSpec = {
      x: mouth.x,
      y: floorY,
      z: mouth.z,
      tx: mouth.tx,
      tz: mouth.tz,
      yaw: caveYaw,
      length: caveLength
    };

    const caveGroup = new THREE.Group();
    caveGroup.name = 'SummitCaveStructure';
    caveGroup.position.set(mouth.x, floorY, mouth.z);
    caveGroup.rotation.y = caveYaw;
    this.root.add(caveGroup);

    const zFront = 0.55;
    const zBack = -caveLength;
    const zSegs = 22;
    const tSegs = 20;

    // 1. Inner stone cavern tunnel vault (normals face INWARD toward tunnel centerline)
    const innerPos = [];
    const innerUvs = [];
    const innerCols = [];
    const innerIdx = [];

    for (let iz = 0; iz <= zSegs; iz++) {
      const tz = iz / zSegs;
      const lz = zFront + (zBack - zFront) * tz;
      const taper = 1.0 - tz * 0.14;
      const halfSpan = 1.62 * taper;
      const archH = 2.96 * taper;

      for (let it = 0; it <= tSegs; it++) {
        const tt = it / tSegs;
        const theta = tt * Math.PI;
        const crag =
          Math.sin(lz * 1.4 + theta * 3.0) * 0.11
          + Math.cos(lz * 2.7 - theta * 5.0) * 0.055;
        const rMod = 1.0 + crag * Math.sin(theta * 0.9 + 0.15);

        const lx = Math.cos(theta) * halfSpan * rMod;
        const ly = Math.sin(theta) * archH * rMod - 0.18;

        innerPos.push(lx, ly, lz);
        innerUvs.push(tt * 2.2, tz * 2.8);

        // Darken progressively deeper into the tunnel for realistic cave shadow depth
        const depthDark = THREE.MathUtils.lerp(0.68, 0.22, smoothstep(tz, 0.05, 0.85));
        const rimShade = 0.82 + 0.18 * Math.sin(theta);
        innerCols.push(depthDark * rimShade * 0.9, depthDark * rimShade * 0.96, depthDark * rimShade);

        if (iz > 0 && it > 0) {
          const row = tSegs + 1;
          const a = (iz - 1) * row + (it - 1);
          const b = iz * row + (it - 1);
          const c = (iz - 1) * row + it;
          const d = iz * row + it;
          // Inward-facing winding: (c - a) x (b - a) points into the cave interior
          innerIdx.push(a, c, b, c, d, b);
        }
      }
    }

    const caveInnerGeo = new THREE.BufferGeometry();
    caveInnerGeo.setAttribute('position', new THREE.Float32BufferAttribute(innerPos, 3));
    caveInnerGeo.setAttribute('uv', new THREE.Float32BufferAttribute(innerUvs, 2));
    caveInnerGeo.setAttribute('color', new THREE.Float32BufferAttribute(innerCols, 3));
    caveInnerGeo.setIndex(innerIdx);
    caveInnerGeo.computeVertexNormals();
    caveInnerGeo.computeBoundingSphere();

    const caveInnerMat = new THREE.MeshStandardMaterial({
      map: g['rock-map'],
      normalMap: g['rock-nor'],
      normalScale: new THREE.Vector2(1.35, 1.35),
      roughnessMap: g['rock-rough'],
      roughness: 0.78,
      metalness: 0.06,
      vertexColors: true,
      color: 0x9aa4aa
    });
    const caveInnerMesh = new THREE.Mesh(caveInnerGeo, caveInnerMat);
    caveInnerMesh.receiveShadow = true;
    caveInnerMesh.castShadow = true;
    caveGroup.add(caveInnerMesh);

    // 2. Outer rocky mountain cliff mound housing the cave (normals face OUTWARD)
    const outerPos = [];
    const outerUvs = [];
    const outerCols = [];
    const outerIdx = [];

    for (let iz = 0; iz <= zSegs; iz++) {
      const tz = iz / zSegs;
      const lz = (zFront + 0.1) + (zBack - 0.6 - (zFront + 0.1)) * tz;
      const halfSpan = THREE.MathUtils.lerp(3.2, 4.9, smoothstep(tz, 0.0, 0.75));
      const archH = THREE.MathUtils.lerp(4.0, 5.8, smoothstep(tz, 0.0, 0.75));

      for (let it = 0; it <= tSegs; it++) {
        const tt = it / tSegs;
        const theta = tt * Math.PI;
        const crag =
          Math.sin(lz * 0.85 + theta * 4.0) * 0.16
          + Math.cos(lz * 1.9 - theta * 6.0) * 0.08;
        const lx = Math.cos(theta) * halfSpan * (1.0 + crag * 0.65);
        const ly = Math.sin(theta) * archH * (1.0 + crag * 0.55) - 0.65;

        outerPos.push(lx, ly, lz);
        outerUvs.push(tt * 3.0, tz * 3.0);

        const mossFactor = smoothstep(Math.sin(theta), 0.35, 0.95) * 0.38;
        const r = THREE.MathUtils.lerp(0.56, 0.36, mossFactor);
        const gg = THREE.MathUtils.lerp(0.58, 0.50, mossFactor);
        const b = THREE.MathUtils.lerp(0.60, 0.39, mossFactor);
        outerCols.push(r, gg, b);

        if (iz > 0 && it > 0) {
          const row = tSegs + 1;
          const a = (iz - 1) * row + (it - 1);
          const b = iz * row + (it - 1);
          const c = (iz - 1) * row + it;
          const d = iz * row + it;
          // Outward-facing winding: (b - a) x (c - a) points outward
          outerIdx.push(a, b, c, b, d, c);
        }
      }
    }

    const caveOuterGeo = new THREE.BufferGeometry();
    caveOuterGeo.setAttribute('position', new THREE.Float32BufferAttribute(outerPos, 3));
    caveOuterGeo.setAttribute('uv', new THREE.Float32BufferAttribute(outerUvs, 2));
    caveOuterGeo.setAttribute('color', new THREE.Float32BufferAttribute(outerCols, 3));
    caveOuterGeo.setIndex(outerIdx);
    caveOuterGeo.computeVertexNormals();
    caveOuterGeo.computeBoundingSphere();

    const caveOuterMat = new THREE.MeshStandardMaterial({
      map: g['rock-map'],
      normalMap: g['rock-nor'],
      normalScale: new THREE.Vector2(1.25, 1.25),
      roughnessMap: g['rock-rough'],
      roughness: 0.92,
      metalness: 0.04,
      vertexColors: true,
      color: 0xffffff
    });
    const caveOuterMesh = new THREE.Mesh(caveOuterGeo, caveOuterMat);
    caveOuterMesh.castShadow = true;
    caveOuterMesh.receiveShadow = true;
    caveGroup.add(caveOuterMesh);

    // 3. Front stone portal lip connecting inner arch to outer cliff shell (faces +Z toward player)
    const lipPos = [];
    const lipUvs = [];
    const lipIdx = [];
    for (let it = 0; it <= tSegs; it++) {
      const tt = it / tSegs;
      const theta = tt * Math.PI;
      const cragIn = Math.sin(zFront * 1.4 + theta * 3.0) * 0.11 + Math.cos(zFront * 2.7 - theta * 5.0) * 0.055;
      const rModIn = 1.0 + cragIn * Math.sin(theta * 0.9 + 0.15);
      const inX = Math.cos(theta) * 1.62 * rModIn;
      const inY = Math.sin(theta) * 2.96 * rModIn - 0.18;

      const cragOut = Math.sin((zFront + 0.1) * 0.85 + theta * 4.0) * 0.16 + Math.cos((zFront + 0.1) * 1.9 - theta * 6.0) * 0.08;
      const outX = Math.cos(theta) * 3.2 * (1.0 + cragOut * 0.65);
      const outY = Math.sin(theta) * 4.0 * (1.0 + cragOut * 0.55) - 0.65;

      lipPos.push(inX, inY, zFront, outX, outY, zFront + 0.1);
      lipUvs.push(tt * 2.5, 0, tt * 2.5, 1);

      if (it > 0) {
        const prev = (it - 1) * 2;
        const curr = it * 2;
        lipIdx.push(prev, prev + 1, curr, prev + 1, curr + 1, curr);
      }
    }

    const lipGeo = new THREE.BufferGeometry();
    lipGeo.setAttribute('position', new THREE.Float32BufferAttribute(lipPos, 3));
    lipGeo.setAttribute('uv', new THREE.Float32BufferAttribute(lipUvs, 2));
    lipGeo.setIndex(lipIdx);
    lipGeo.computeVertexNormals();
    lipGeo.computeBoundingSphere();

    const lipMesh = new THREE.Mesh(lipGeo, caveOuterMat);
    lipMesh.castShadow = true;
    lipMesh.receiveShadow = true;
    caveGroup.add(lipMesh);

    // 4. Deep back cavern rock closure wall at zBack so zero outside sky peeks through
    const backWallGeo = new THREE.CircleGeometry(3.4, 18);
    backWallGeo.computeBoundingSphere();
    const backWallMat = new THREE.MeshStandardMaterial({
      map: g['rock-map'],
      normalMap: g['rock-nor'],
      roughness: 0.95,
      color: 0x10161a
    });
    const backWallMesh = new THREE.Mesh(backWallGeo, backWallMat);
    backWallMesh.position.set(0, 1.3, zBack + 0.15);
    caveGroup.add(backWallMesh);

    // 5. Layered jagged arch framing stones & buttress rocks flanking the cave mouth
    const archRockGeo = createBoulderGeometry();
    const archRocks = [];
    for (let i = 0; i <= 14; i++) {
      const tt = i / 14;
      const theta = tt * Math.PI;
      const ringR = 1.95 + (i % 2) * 0.32;
      const rx = Math.cos(theta) * ringR * 1.08;
      const ry = Math.sin(theta) * 3.12 - 0.1;
      const rz = zFront + 0.12 - (i % 3) * 0.24;
      const sc = i === 0 || i === 14 ? 1.45 : 0.88 + rand() * 0.42;
      archRocks.push({
        x: rx,
        y: ry,
        z: rz,
        sx: sc * 1.15,
        sy: sc * 0.85,
        sz: sc * 0.95,
        rotX: (rand() - 0.5) * 0.4,
        rotY: rand() * Math.PI * 2,
        rotZ: theta - Math.PI * 0.5 + (rand() - 0.5) * 0.35
      });
    }
    // Side rock buttress cheeks pinning the cave mouth into the canyon walls
    for (const side of [-1, 1]) {
      for (let k = 0; k < 4; k++) {
        archRocks.push({
          x: side * (2.6 + k * 0.85),
          y: 0.35 + k * 0.55,
          z: zFront + 0.45 - k * 0.7,
          sx: 1.45 + rand() * 0.55,
          sy: 1.15 + rand() * 0.55,
          sz: 1.35 + rand() * 0.45,
          rotX: (rand() - 0.5) * 0.3,
          rotY: rand() * Math.PI * 2,
          rotZ: (rand() - 0.5) * 0.3
        });
      }
    }

    const archRockInst = new THREE.InstancedMesh(archRockGeo, caveOuterMat, archRocks.length);
    archRockInst.castShadow = true;
    archRockInst.receiveShadow = true;
    const d = this._dummy;
    const col = new THREE.Color();
    archRocks.forEach((it, idx) => {
      d.position.set(it.x, it.y, it.z);
      d.rotation.set(it.rotX, it.rotY, it.rotZ);
      d.scale.set(it.sx, it.sy, it.sz);
      d.updateMatrix();
      archRockInst.setMatrixAt(idx, d.matrix);
      col.setHSL(0.32 + (idx % 3) * 0.08, 0.09, 0.58 + (idx % 4) * 0.06);
      archRockInst.setColorAt(idx, col);
    });
    archRockInst.instanceMatrix.needsUpdate = true;
    archRockInst.instanceColor.needsUpdate = true;
    archRockInst.frustumCulled = false;
    caveGroup.add(archRockInst);

    // 6. Gnarled tree roots gripping over the cave brow
    const rootMat = new THREE.MeshStandardMaterial({
      map: g['bark-map'],
      normalMap: g['bark-nor'],
      roughnessMap: g['bark-rough'],
      roughness: 0.94,
      metalness: 0.0,
      color: 0x9aa39b
    });
    const rootCurves = [
      [new THREE.Vector3(-0.9, 4.1, -0.4), new THREE.Vector3(-1.45, 3.2, 0.45), new THREE.Vector3(-1.95, 2.05, 0.65), new THREE.Vector3(-2.35, 0.65, 0.55)],
      [new THREE.Vector3(0.85, 4.2, -0.5), new THREE.Vector3(1.5, 3.3, 0.42), new THREE.Vector3(2.05, 1.95, 0.62), new THREE.Vector3(2.45, 0.55, 0.52)],
      [new THREE.Vector3(-0.2, 3.85, 0.1), new THREE.Vector3(-0.65, 3.15, 0.62), new THREE.Vector3(-1.25, 2.55, 0.68)],
      [new THREE.Vector3(0.35, 3.9, 0.0), new THREE.Vector3(0.85, 3.22, 0.58), new THREE.Vector3(1.42, 2.6, 0.66)]
    ];
    rootCurves.forEach((pts, idx) => {
      const curve = new THREE.CatmullRomCurve3(pts);
      const rGeo = new THREE.TubeGeometry(curve, 14, idx < 2 ? 0.12 : 0.075, 6, false);
      rGeo.computeBoundingSphere();
      const rMesh = new THREE.Mesh(rGeo, rootMat);
      rMesh.castShadow = true;
      rMesh.receiveShadow = true;
      caveGroup.add(rMesh);
      this._disposables.push(rGeo);
    });

    // 7. Draped overhanging ferns & foliage crowning the cave entrance brow
    const browFernGeo = createFernGeometry();
    const browFernMat = new THREE.MeshStandardMaterial({
      map: g['fern-map'],
      alphaMap: g['fern-alpha'],
      alphaTest: 0.38,
      side: THREE.DoubleSide,
      roughness: 0.78,
      color: 0xc2d8c4
    });
    this.injectWind(browFernMat, 1.1, 0.1);
    const browFernCount = 12;
    const browFerns = new THREE.InstancedMesh(browFernGeo, browFernMat, browFernCount);
    for (let i = 0; i < browFernCount; i++) {
      const tt = i / (browFernCount - 1);
      const theta = 0.28 * Math.PI + tt * 0.44 * Math.PI;
      const fx = Math.cos(theta) * 2.25;
      const fy = Math.sin(theta) * 3.32 - 0.15;
      d.position.set(fx, fy, zFront + 0.15 + (i % 2) * 0.18);
      d.rotation.set(0.45 + (i % 3) * 0.12, (tt - 0.5) * 1.1, (i % 2 === 0 ? 1 : -1) * 0.25);
      d.scale.setScalar(0.75 + (i % 3) * 0.18);
      d.updateMatrix();
      browFerns.setMatrixAt(i, d.matrix);
    }
    browFerns.instanceMatrix.needsUpdate = true;
    browFerns.frustumCulled = false;
    caveGroup.add(browFerns);

    // 8. Soft swirling threshold mist veil inside the cave tunnel + subtle cavern rim light
    const mistCanvas = document.createElement('canvas');
    mistCanvas.width = mistCanvas.height = 256;
    const mctx = mistCanvas.getContext('2d');
    const mg = mctx.createRadialGradient(128, 128, 10, 128, 128, 128);
    mg.addColorStop(0, 'rgba(175, 212, 224, 0.36)');
    mg.addColorStop(0.48, 'rgba(130, 178, 198, 0.18)');
    mg.addColorStop(1, 'rgba(70, 110, 130, 0)');
    mctx.fillStyle = mg;
    mctx.fillRect(0, 0, 256, 256);
    const caveMistTex = new THREE.CanvasTexture(mistCanvas);
    this._localTextures.push(caveMistTex);

    this.caveMistMat = new THREE.MeshBasicMaterial({
      map: caveMistTex,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    const caveMistGeo = new THREE.PlaneGeometry(3.8, 3.2);
    this.caveMistPlanes = [];
    const mistZOffsets = [-3.9, -5.3, -6.7];
    mistZOffsets.forEach((mz, idx) => {
      const mp = new THREE.Mesh(caveMistGeo, this.caveMistMat);
      mp.position.set(0, 1.35, mz);
      mp.userData = { baseX: 0, phase: idx * 1.7 };
      caveGroup.add(mp);
      this.caveMistPlanes.push(mp);
    });

    // Single lightweight rim light inside the cave mouth to catch wet rock relief
    this.caveLight = new THREE.PointLight(0x88b4c8, 0.85, 11.5, 2.0);
    this.caveLight.position.set(0, 2.15, -1.6);
    caveGroup.add(this.caveLight);

    this._disposables.push(
      caveInnerGeo, caveInnerMat,
      caveOuterGeo, caveOuterMat,
      lipGeo, backWallGeo, backWallMat,
      archRockGeo, rootMat,
      browFernGeo, browFernMat,
      this.caveMistMat, caveMistGeo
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

    // Towering conifer wall arching behind and above the cave roof so the summit terminates in deep forest
    for (let row = 0; row < 3; row++) {
      const alongBack = 4.8 + row * 4.4;
      const span = 18.0 + row * 4.0;
      const step = 2.6;
      for (let across = -span; across <= span; across += step) {
        const tx = mouth.x + nxMouth * across + mouth.tx * (alongBack + (rand() - 0.5) * 1.6);
        const tz = mouth.z + nzMouth * across + mouth.tz * (alongBack + (rand() - 0.5) * 1.6);
        const onCaveRoof = row === 0 && Math.abs(across) < 3.6;
        if (onCaveRoof) {
          // Trees rooted naturally atop the curved outer rocky cave bluff
          const archCurve = Math.sqrt(Math.max(0.12, 1.0 - Math.pow(across / 4.4, 2)));
          const roofY = mouth.y + archCurve * 4.55 - 0.52;
          treeItems.push({
            x: tx,
            yOverride: roofY,
            z: tz,
            scale: 0.72 + rand() * 0.48,
            rotY: rand() * Math.PI * 2
          });
          bushItems.push({
            x: tx - mouth.tx * 0.9,
            yOverride: roofY - 0.2,
            z: tz - mouth.tz * 0.9,
            scale: 0.85 + rand() * 0.45,
            rotY: rand() * Math.PI * 2
          });
        } else if (!hasNearby(treeItems, tx, tz, 2.35 * 2.35)) {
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
    const firMat = new THREE.MeshStandardMaterial({
      map: g['fir-map'],
      alphaMap: g['fir-alpha'],
      alphaTest: 0.42,
      side: THREE.DoubleSide,
      roughness: 0.72,
      metalness: 0.04,
      color: 0xdfe8e0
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

    this.injectWind(bushMat, 1.4, 0.1);
    this.injectWind(bushDepthMat, 1.4, 0.1);
    this.injectWind(fernMat, 1.2, 0.14);

    const trunkGeo = new THREE.CylinderGeometry(0.14, 0.52, 26, 10);
    trunkGeo.translate(0, 13, 0);
    trunkGeo.computeBoundingSphere();
    const crownGeo = createCrossCardGeometry(3.5, 4.5, 6);
    crownGeo.computeBoundingSphere();

    const sapTrunkGeo = new THREE.CylinderGeometry(0.05, 0.14, 8, 6);
    sapTrunkGeo.translate(0, 4, 0);
    sapTrunkGeo.computeBoundingSphere();
    const sapCrownGeo = createCrossCardGeometry(1.8, 2.5, 4, 2, 7);
    sapCrownGeo.computeBoundingSphere();

    const bushGeo = createUnderstoryBushGeometry();
    const fernGeo = createFernGeometry();
    const logGeo = new THREE.CylinderGeometry(0.2, 0.28, 4.4, 8);
    logGeo.rotateZ(Math.PI / 2);
    logGeo.computeBoundingSphere();

    this._disposables.push(
      barkMat, firMat, bushMat, bushDepthMat, fernMat,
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
    const grad = ctx.createRadialGradient(h, h, 10, h, h, h);
    grad.addColorStop(0, 'rgba(190,212,225,0.22)');
    grad.addColorStop(0.45, 'rgba(160,188,205,0.10)');
    grad.addColorStop(1, 'rgba(130,160,180,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
    const mistTex = new THREE.CanvasTexture(canvas);
    this._localTextures.push(mistTex);

    this.mistMat = new THREE.MeshBasicMaterial({
      map: mistTex,
      transparent: true,
      opacity: MOOD_PRESETS[this.initialMood].mistOpacity,
      depthWrite: false,
      blending: THREE.NormalBlending
    });

    const mg = new THREE.PlaneGeometry(20, 9);
    this._disposables.push(this.mistMat, mg);
    this.mistPlanes = [];

    for (let i = 0; i < 24; i++) {
      const m = new THREE.Mesh(mg, this.mistMat);
      const z = UPHILL_START_Z - (i / 24) * 112;
      const x = getUphillCenterX(z) + (Math.random() - 0.5) * 18;
      const y = getUphillTerrainHeight(x, z) + 1.5 + Math.random() * 2.4;
      m.position.set(x, y, z);
      m.userData = { baseX: x, phase: Math.random() * Math.PI * 2 };
      this.root.add(m);
      this.mistPlanes.push(m);
    }

    // Side-banked fog wisps nestled among the flanking trees and silhouette curtains
    for (let i = 0; i < 28; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const z = UPHILL_START_Z + 4 - (i / 28) * 116;
      const halfW = getUphillTrailHalfWidth(z);
      const x = getUphillCenterX(z) + side * (halfW + 6.5 + (i % 3) * 3.2);
      const y = getUphillTerrainHeight(x, z) + 1.8 + (i % 4) * 1.1;
      const m = new THREE.Mesh(mg, this.mistMat);
      m.position.set(x, y, z);
      m.scale.set(1.25, 1.35, 1);
      m.userData = { baseX: x, phase: Math.random() * Math.PI * 2 };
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
      color: 0xa8c7d8,
      size: 0.05,
      transparent: true,
      opacity: 0.3,
      depthWrite: false
    });
    this.drizzlePoints = new THREE.Points(pGeo, pMat);
    this.drizzlePoints.frustumCulled = false;
    this.root.add(this.drizzlePoints);
    this._disposables.push(pGeo, pMat);
  }

  updateWind(elapsed) {
    if (this.state !== ENV_STATE.ACTIVE) return;
    for (let i = 0; i < this.windUniforms.length; i++) {
      this.windUniforms[i].uTime.value = elapsed;
    }
  }

  update(playerPos, camera, dt, elapsed) {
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
  }

  setMood(mood) {
    if (this.mistMat) {
      this.mistMat.opacity = mood.mistOpacity;
    }
    if (this.caveMistMat) {
      this.caveMistMat.opacity = Math.min(0.62, Math.max(0.32, mood.mistOpacity * 0.72));
    }
    if (this.caveLight && mood && mood.dirColor !== undefined) {
      const c = new THREE.Color(mood.dirColor);
      c.lerp(new THREE.Color(0x9ed4e6), 0.55);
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
