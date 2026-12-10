import { MOOD_PRESETS } from '../../config/moods.js';
import { SIMULATION_DEFAULTS } from '../../config/settings.js';
import { ENV_STATE } from '../../world/JourneyRegistry.js';
import { createCrossCardGeometry, getCrownTextures } from '../Vegetation.js';
import { DownhillNavigation } from './DownhillNavigation.js';
import {
  DOWNHILL_ARCH_S,
  DOWNHILL_ARCH_TRIGGER_S,
  DOWNHILL_END_Z,
  DOWNHILL_ENTRY_SPAWN_S,
  DOWNHILL_PATH,
  DOWNHILL_RETURN_PORTAL_S,
  DOWNHILL_START_Z,
  DOWNHILL_Z_MAX,
  DOWNHILL_Z_MIN,
  getDownhillCenterX,
  getDownhillProgressS,
  getDownhillRockiness,
  getDownhillTerrainHeight,
  getDownhillTrailHalfWidth,
  projectToDownhillPath,
  sampleDownhillAtS
} from './DownhillPathSpec.js';

const THREE = window.THREE;

function createSeededRandom(seed = 73913) {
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
    const ang = (q / quads) * Math.PI * 2 + 0.35;
    const tilt = q < 3 ? 0.34 : 0.78;
    const w = q < 3 ? 1.55 : 1.7;
    const h = q < 3 ? 1.38 : 1.12;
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
  const size = 1.25;
  for (let q = 0; q < quads; q++) {
    const ang = (q / quads) * Math.PI * 2;
    const p = new THREE.PlaneGeometry(size, size, 1, 1);
    p.translate(0, size * 0.48, 0);
    const arr = p.attributes.position;
    const cosA = Math.cos(ang);
    const sinA = Math.sin(ang);
    for (let i = 0; i < arr.count; i++) {
      const x = arr.getX(i);
      const y = arr.getY(i);
      const z = arr.getZ(i);
      const ty = y * Math.cos(0.2);
      const tz = y * Math.sin(0.2) + z;
      arr.setXYZ(i, x * cosA - tz * sinA, ty, x * sinA + tz * cosA);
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
    const ridge = Math.sin(nx * 5.0 + ny * 3.2) * Math.cos(nz * 4.4 - nx * 2.1) * 0.24;
    const bump = Math.sin(nx * 8.6 - nz * 6.4) * 0.11;
    const radial = 1.0 + ridge + bump;
    let py = vy * radial * 0.64;
    if (py < -0.20) py = -0.20 + (py + 0.20) * 0.25;
    pos.setXYZ(i, vx * radial, py, vz * radial);
  }
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

function createAngularRockSlabGeometry() {
  const geo = new THREE.IcosahedronGeometry(0.58, 1);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const len = Math.hypot(vx, vy, vz) || 1;
    const nx = vx / len;
    const ny = vy / len;
    const nz = vz / len;
    // Craggy asymmetric fracture facets for uneven descending trail rock plates
    const facet = Math.sin(nx * 4.2 - nz * 3.6) * 0.22 + Math.cos(ny * 5.5 + nx * 2.8) * 0.14;
    const rx = vx * (1.08 + facet);
    const rz = vz * (1.02 + facet * 0.8);
    let py = vy * (0.58 + Math.abs(Math.sin(nx * 3.1 + nz * 2.7)) * 0.28);
    if (py > 0.26) py = 0.22 + (py - 0.22) * 0.35;
    if (py < -0.18) py = -0.18 + (py + 0.18) * 0.22;
    pos.setXYZ(i, rx, py, rz);
  }
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

function createTaperedBranchGeometry(points, tubularSegs, radialSegs, radiusStart, radiusEnd, flareRoot = false) {
  const curve = new THREE.CatmullRomCurve3(points);
  const frames = curve.computeFrenetFrames(tubularSegs, false);
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];

  const vertex = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const curveLen = Math.max(0.5, curve.getLength());

  for (let i = 0; i <= tubularSegs; i++) {
    const t = i / tubularSegs;
    const pt = curve.getPointAt(t);
    const N = frames.normals[i];
    const B = frames.binormals[i];

    const baseR = THREE.MathUtils.lerp(radiusStart, radiusEnd, Math.pow(t, 0.85));
    const rootBoost = flareRoot ? Math.pow(Math.max(0, 1 - t * 4.5), 2.0) * radiusStart * 0.42 : 0;
    const r = baseR + rootBoost;

    for (let j = 0; j <= radialSegs; j++) {
      const v = (j / radialSegs) * Math.PI * 2;
      const sin = Math.sin(v);
      const cos = -Math.cos(v);
      // Subtle organic bark fluting at the root collar
      const flute = flareRoot && t < 0.28 ? (1.0 + Math.sin(v * 4.0) * 0.1 * (1 - t / 0.28)) : 1.0;

      normal.x = cos * N.x + sin * B.x;
      normal.y = cos * N.y + sin * B.y;
      normal.z = cos * N.z + sin * B.z;
      normal.normalize();

      vertex.x = pt.x + r * flute * normal.x;
      vertex.y = pt.y + r * flute * normal.y;
      vertex.z = pt.z + r * flute * normal.z;

      positions.push(vertex.x, vertex.y, vertex.z);
      normals.push(normal.x, normal.y, normal.z);
      uvs.push((j / radialSegs) * 2.0, t * (curveLen * 0.55));
    }
  }

  const row = radialSegs + 1;
  for (let i = 0; i < tubularSegs; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * row + j;
      const b = (i + 1) * row + j;
      const c = (i + 1) * row + (j + 1);
      const d = i * row + (j + 1);
      indices.push(a, b, d, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

export class DownhillEnvironment {
  constructor(scene, renderer, textures, initialMood = SIMULATION_DEFAULTS.currentMood) {
    this.id = 'downhill-path';
    this.title = 'Steep Rocky Ravine';
    this.scene = scene;
    this.renderer = renderer;
    this.textures = textures;
    this.initialMood = initialMood;
    this.state = ENV_STATE.UNINITIALIZED;

    this.root = new THREE.Group();
    this.root.name = 'DownhillPathEnvironment';
    this.root.visible = false;

    this.navigation = new DownhillNavigation();
    this.windUniforms = [];
    this.mistMat = null;
    this.mistPlanes = [];
    this.archGlowMats = [];
    this.archLight = null;
    this._silhouetteMats = [];
    this._dummy = new THREE.Object3D();
    this._disposables = [];
    this._localTextures = [];
    this._archSpec = null;
  }

  init() {
    if (this.state !== ENV_STATE.UNINITIALIZED) return;
    if (!this.root.parent) {
      this.scene.add(this.root);
    }
    this.root.visible = false;

    this.buildTerrain();
    this.buildTrailAndRocks();
    this.buildCloseAlleyVegetation();
    this.buildTreeArchEntrance();
    this.buildDarkStaticBackdrop();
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
    ['ground-map', 'ground-nor', 'ground-rough', 'rock-map', 'rock-nor', 'rock-rough', 'bark-map', 'bark-nor', 'bark-rough'].forEach((k) => {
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
    this.archGlowMats = [];
    this.archLight = null;
    this._archSpec = null;
    this.root.visible = false;
    this.state = ENV_STATE.UNINITIALIZED;
  }

  getNavigation() {
    return this.navigation;
  }

  getTerrainHeight(x, z) {
    return getDownhillTerrainHeight(x, z);
  }

  getEntrySpawn(entry = null) {
    const startS = entry && typeof entry.s === 'number' ? entry.s : DOWNHILL_ENTRY_SPAWN_S;
    const lookTargetS = entry && typeof entry.lookS === 'number' ? entry.lookS : startS + 6.5;
    const sample = sampleDownhillAtS(startS);
    const look = sampleDownhillAtS(Math.min(DOWNHILL_PATH.length, lookTargetS));
    const y = getDownhillTerrainHeight(sample.x, sample.z) + SIMULATION_DEFAULTS.playerHeight;
    const dx = look.x - sample.x;
    const dz = look.z - sample.z;
    const horiz = Math.hypot(dx, dz) || 1;
    const yaw = Math.atan2(-dx, -dz);
    const pitch = Math.max(-0.42, Math.min(0.06, Math.atan2(look.y - sample.y, horiz) * 0.72));
    return {
      position: { x: sample.x, y, z: sample.z },
      yaw,
      pitch
    };
  }

  checkPortalTrigger(playerPos) {
    if (!playerPos) return null;
    const proj = projectToDownhillPath(playerPos.x, playerPos.z, DOWNHILL_PATH.length);
    if (proj.s <= DOWNHILL_RETURN_PORTAL_S && proj.dist <= 2.4) {
      return {
        targetId: 'forest',
        entryPoint: 'return',
        entry: { branchId: 'right', s: 7.8 }
      };
    }
    if (proj.s >= DOWNHILL_ARCH_TRIGGER_S && proj.dist <= 2.1) {
      return {
        type: 'transformation-gate',
        veilStyle: 'bright',
        sourceId: this.id,
        targetId: 'la-push',
        entryPoint: 'entrance',
        badge: '47.90° N · Quileute Coastline',
        title: 'La Push Coastal Cove',
        description: 'Beyond the glowing archway lies a secluded Pacific Northwest C-shaped cove wrapped in dense evergreen rainforest. Coastal textures load into memory during this crossing.',
        preparingLabel: 'Preparing La Push Cove…',
        primaryLabel: 'Enter La Push Coastal Cove',
        readyHint: 'Press [Enter] to step onto the coastal overlook'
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
    grad.addColorStop(0.0, '#ffffff');
    grad.addColorStop(0.45, '#ffffff');
    grad.addColorStop(0.8, '#555555');
    grad.addColorStop(1.0, '#000000');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 16, 256);

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    this._localTextures.push(tex);
    return tex;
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
      for (let row = 0; row < 6; row++) {
        ctx.drawImage(img, 0, (row / 6) * h, w, h / 6);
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

  buildTerrain() {
    const g = this.textures;
    const width = 40;
    const xSegs = 54;
    const zSegs = 148;

    const positions = [];
    const uvs = [];
    const colors = [];
    const indices = [];

    for (let iz = 0; iz <= zSegs; iz++) {
      const tz = iz / zSegs;
      const wz = DOWNHILL_Z_MAX + (DOWNHILL_Z_MIN - DOWNHILL_Z_MAX) * tz;
      const cx = getDownhillCenterX(wz);
      const s = getDownhillProgressS(wz);
      const halfW = getDownhillTrailHalfWidth(wz);
      const rockiness = getDownhillRockiness(s);

      for (let ix = 0; ix <= xSegs; ix++) {
        const tx = ix / xSegs;
        const lx = (tx - 0.5) * width;
        const wx = cx + lx;
        const wy = getDownhillTerrainHeight(wx, wz);

        positions.push(wx, wy, wz);
        uvs.push(wx * 0.28, (-wz + wy * 0.48) * 0.28);

        const d = Math.abs(wx - cx);
        const onTrail = 1.0 - smoothstep(d, halfW * 0.35, halfW + 0.6);
        const sideWall = smoothstep(d, halfW + 0.25, halfW + 4.5);

        // Dry mossy woodland earth on sides flanking an uneven rocky stone trail bed
        const baseR = THREE.MathUtils.lerp(0.28, 0.25, rockiness);
        const baseG = THREE.MathUtils.lerp(0.42, 0.39, rockiness);
        const baseB = THREE.MathUtils.lerp(0.26, 0.24, rockiness);

        const trailR = THREE.MathUtils.lerp(0.36, 0.45, rockiness);
        const trailG = THREE.MathUtils.lerp(0.34, 0.44, rockiness);
        const trailB = THREE.MathUtils.lerp(0.30, 0.42, rockiness);

        let r = THREE.MathUtils.lerp(baseR, trailR, onTrail);
        let gg = THREE.MathUtils.lerp(baseG, trailG, onTrail);
        let b = THREE.MathUtils.lerp(baseB, trailB, onTrail);

        const mossTint = sideWall * 0.35;
        r = THREE.MathUtils.lerp(r, 0.22, mossTint);
        gg = THREE.MathUtils.lerp(gg, 0.38, mossTint);
        b = THREE.MathUtils.lerp(b, 0.22, mossTint);

        colors.push(r, gg, b);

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

    const groundTerrainGeo = new THREE.BufferGeometry();
    groundTerrainGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    groundTerrainGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    groundTerrainGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    groundTerrainGeo.setIndex(indices);
    groundTerrainGeo.computeVertexNormals();
    groundTerrainGeo.computeBoundingSphere();

    // Dry woodland earth & mossy side banks (zero wet gloss)
    const groundTerrainMat = new THREE.MeshStandardMaterial({
      map: g['ground-map'],
      normalMap: g['ground-nor'],
      roughnessMap: g['ground-rough'],
      roughness: 0.90,
      metalness: 0.02,
      vertexColors: true,
      color: 0xd6dcd2
    });
    groundTerrainMat.normalScale.set(1.25, 1.25);

    const groundTerrainMesh = new THREE.Mesh(groundTerrainGeo, groundTerrainMat);
    groundTerrainMesh.receiveShadow = true;
    groundTerrainMesh.frustumCulled = false;
    this.root.add(groundTerrainMesh);
    this._disposables.push(groundTerrainGeo, groundTerrainMat);

    // Brief woodland-floor entry apron blending smoothly into the wet rocky ravine
    const entryZMax = DOWNHILL_Z_MAX;
    const entryZMin = -14;
    const entryZSegs = 36;
    const entryPos = [];
    const entryUvs = [];
    const entryCols = [];
    const entryIdx = [];

    for (let iz = 0; iz <= entryZSegs; iz++) {
      const tz = iz / entryZSegs;
      const wz = entryZMax + (entryZMin - entryZMax) * tz;
      const cx = getDownhillCenterX(wz);
      const halfW = getDownhillTrailHalfWidth(wz);

      for (let ix = 0; ix <= xSegs; ix++) {
        const tx = ix / xSegs;
        const lx = (tx - 0.5) * width;
        const wx = cx + lx;
        const wy = getDownhillTerrainHeight(wx, wz) + 0.015;

        entryPos.push(wx, wy, wz);
        entryUvs.push(wx * 0.22, tz);

        const d = Math.abs(wx - cx);
        const onTrail = 1.0 - smoothstep(d, 0.45, halfW + 0.7);
        const r = THREE.MathUtils.lerp(0.50, 0.34, onTrail);
        const gg = THREE.MathUtils.lerp(0.62, 0.32, onTrail);
        const b = THREE.MathUtils.lerp(0.54, 0.28, onTrail);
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
        ctx.globalAlpha = 0.22;
        ctx.drawImage(groundImg, 0, 0, size, size);
        ctx.globalAlpha = 1.0;
      }
    } else if (groundImg && groundImg.width > 0) {
      ctx.drawImage(groundImg, 0, 0, size, size);
    } else {
      ctx.fillStyle = '#5c5a54';
      ctx.fillRect(0, 0, size, size);
    }

    // Dry fractured stone grain, gravel speckles, and rocky crevices (no wet puddles or water trickle)
    const rand = createSeededRandom(19841);
    for (let i = 0; i < 240; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const r = 3 + rand() * 14;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      const tone = i % 3 === 0 ? '42,40,38' : i % 3 === 1 ? '106,102,94' : '74,72,66';
      g.addColorStop(0, `rgba(${tone},${0.22 + rand() * 0.24})`);
      g.addColorStop(1, `rgba(${tone},0)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.globalCompositeOperation = 'destination-in';
    const grad = ctx.createLinearGradient(0, 0, size, 0);
    grad.addColorStop(0.0, 'rgba(255,255,255,0)');
    grad.addColorStop(0.14, 'rgba(255,255,255,0.68)');
    grad.addColorStop(0.35, 'rgba(255,255,255,0.98)');
    grad.addColorStop(0.65, 'rgba(255,255,255,0.98)');
    grad.addColorStop(0.86, 'rgba(255,255,255,0.68)');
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
    const rand = createSeededRandom(44201);
    const g = this.textures;
    const trailTex = this.createTrailTexture();

    const positions = [];
    const uvs = [];
    const colors = [];
    const indices = [];
    const pts = DOWNHILL_PATH.pts;
    const cols = 7;

    let rowCount = 0;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      if (p.s > DOWNHILL_ARCH_S + 0.6) break;
      const next = pts[Math.min(pts.length - 1, i + 1)];
      const prev = pts[Math.max(0, i - 1)];
      const dx = next.x - prev.x;
      const dz = next.z - prev.z;
      const len = Math.hypot(dx, dz) || 1;
      const nx = -dz / len;
      const nz = dx / len;
      const landingFade = 1.0 - smoothstep(p.s, DOWNHILL_ARCH_S - 6.0, DOWNHILL_ARCH_S - 1.0);
      const rock = p.rockiness;

      for (let c = 0; c < cols; c++) {
        const uFrac = c / (cols - 1); // 0..1 across width
        const latNorm = uFrac * 2 - 1; // -1..+1
        const edgeFade = 1.0 - Math.pow(Math.abs(latNorm), 2.2);
        const lat = latNorm * p.halfW * 1.14;

        const wx = p.x + nx * lat;
        const wz = p.z + nz * lat;
        const baseY = getDownhillTerrainHeight(wx, wz);

        // Multi-frequency rocky ground facets so the trail surface is visibly uneven instead of a flat plane
        const microRelief =
          (Math.sin(wx * 3.4 + wz * 2.1) * 0.06 + Math.cos(wx * 5.2 - wz * 3.9) * 0.045) *
          rock *
          landingFade *
          (0.35 + 0.65 * edgeFade);
        const wy = baseY + 0.045 + microRelief;

        positions.push(wx, wy, wz);
        const v = p.s / 2.2;
        uvs.push(uFrac, v);

        const toneVar = Math.sin(wx * 4.5 - wz * 3.3) * 0.08 + Math.cos(wx * 2.1 + wz * 5.1) * 0.05;
        const cr = THREE.MathUtils.lerp(0.66, 0.86, rock) + toneVar;
        const cg = THREE.MathUtils.lerp(0.62, 0.85, rock) + toneVar;
        const cb = THREE.MathUtils.lerp(0.56, 0.84, rock) + toneVar * 0.8;
        colors.push(cr, cg, cb);
      }

      if (rowCount > 0) {
        const prevRow = (rowCount - 1) * cols;
        const curRow = rowCount * cols;
        for (let c = 0; c < cols - 1; c++) {
          const a = prevRow + c;
          const b = prevRow + c + 1;
          const d = curRow + c;
          const e = curRow + c + 1;
          indices.push(a, d, b, b, d, e);
        }
      }
      rowCount++;
    }

    const trailGeo = new THREE.BufferGeometry();
    trailGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    trailGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    trailGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    trailGeo.setIndex(indices);
    trailGeo.computeVertexNormals();
    trailGeo.computeBoundingSphere();

    // Dry rugged stone footpath ribbon (no wet gloss)
    const trailMat = new THREE.MeshStandardMaterial({
      map: trailTex,
      normalMap: g['rock-nor'],
      normalScale: new THREE.Vector2(1.55, 1.55),
      roughnessMap: g['rock-rough'],
      transparent: true,
      opacity: 0.96,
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

    // Dense interlocking uneven rock slabs & protruding trail stones across the descending trail bed (zero side rock walls)
    const slabItems = [];
    const lumpItems = [];

    for (let s = 5.5; s <= DOWNHILL_ARCH_S - 1.4; s += 0.46) {
      const sample = sampleDownhillAtS(s);
      const ahead = sampleDownhillAtS(Math.min(DOWNHILL_ARCH_S, s + 1.2));
      const slopePitch = Math.atan2(ahead.y - sample.y, Math.max(0.2, Math.hypot(ahead.x - sample.x, ahead.z - sample.z)));
      const trailYaw = Math.atan2(sample.tx, sample.tz);
      const rockiness = sample.rockiness;
      const nx = -sample.tz;
      const nz = sample.tx;
      const landingFade = 1.0 - smoothstep(s, DOWNHILL_ARCH_S - 5.5, DOWNHILL_ARCH_S - 1.2);

      // Primary jagged rock step slabs across the trail bed
      const slabCount = rand() < 0.35 + rockiness * 0.45 ? 2 : 1;
      for (let k = 0; k < slabCount; k++) {
        if (rand() > 0.55 + rockiness * 0.42) continue;
        const lat = (rand() - 0.5) * sample.halfW * 1.38;
        const sx = sample.x + nx * lat;
        const sz = sample.z + nz * lat + (rand() - 0.5) * 0.18;
        const stepW = 0.46 + rand() * 0.54;
        slabItems.push({
          x: sx,
          z: sz,
          sx: stepW,
          sy: (0.14 + rockiness * 0.14 + rand() * 0.08) * (0.45 + 0.55 * landingFade),
          sz: stepW * (0.72 + rand() * 0.44),
          rotX: slopePitch * 0.65 + (rand() - 0.5) * 0.14,
          rotY: trailYaw + (rand() - 0.5) * 1.15,
          rotZ: (rand() - 0.5) * 0.18,
          ySink: -0.02 + rand() * 0.04
        });
      }

      // Smaller rugged protruding rocks embedded in the trail ground for uneven footing texture
      if (rand() < 0.48 + rockiness * 0.45) {
        const lat = (rand() - 0.5) * sample.halfW * 1.48;
        const rx = sample.x + nx * lat;
        const rz = sample.z + nz * lat + (rand() - 0.5) * 0.22;
        const sc = 0.26 + rand() * 0.32;
        lumpItems.push({
          x: rx,
          z: rz,
          sx: sc * (0.9 + rand() * 0.4),
          sy: sc * (0.45 + rand() * 0.35) * (0.5 + 0.5 * landingFade),
          sz: sc * (0.85 + rand() * 0.45),
          rotX: slopePitch * 0.5 + (rand() - 0.5) * 0.25,
          rotY: rand() * Math.PI * 2,
          rotZ: (rand() - 0.5) * 0.25,
          ySink: -0.01 + rand() * 0.04
        });
      }
    }

    const rockMat = new THREE.MeshStandardMaterial({
      map: g['rock-map'],
      normalMap: g['rock-nor'],
      normalScale: new THREE.Vector2(1.35, 1.35),
      roughnessMap: g['rock-rough'],
      roughness: 0.90,
      metalness: 0.04,
      color: 0xc6c8c4
    });
    this._disposables.push(rockMat);

    const d = this._dummy;
    const col = new THREE.Color();

    if (slabItems.length > 0) {
      const slabGeo = createAngularRockSlabGeometry();
      this._disposables.push(slabGeo);
      const slabs = new THREE.InstancedMesh(slabGeo, rockMat, slabItems.length);
      slabs.castShadow = true;
      slabs.receiveShadow = true;
      slabItems.forEach((it, i) => {
        const y = getDownhillTerrainHeight(it.x, it.z) + it.ySink;
        d.position.set(it.x, y, it.z);
        d.rotation.set(it.rotX, it.rotY, it.rotZ);
        d.scale.set(it.sx, it.sy, it.sz);
        d.updateMatrix();
        slabs.setMatrixAt(i, d.matrix);
        col.setHSL(0.10 + (i % 4) * 0.08, 0.06, 0.56 + (i % 5) * 0.06);
        slabs.setColorAt(i, col);
      });
      slabs.instanceMatrix.needsUpdate = true;
      slabs.instanceColor.needsUpdate = true;
      slabs.frustumCulled = false;
      this.root.add(slabs);
    }

    if (lumpItems.length > 0) {
      const lumpGeo = createBoulderGeometry();
      this._disposables.push(lumpGeo);
      const lumps = new THREE.InstancedMesh(lumpGeo, rockMat, lumpItems.length);
      lumps.castShadow = true;
      lumps.receiveShadow = true;
      lumpItems.forEach((it, i) => {
        const y = getDownhillTerrainHeight(it.x, it.z) + it.ySink;
        d.position.set(it.x, y, it.z);
        d.rotation.set(it.rotX, it.rotY, it.rotZ);
        d.scale.set(it.sx, it.sy, it.sz);
        d.updateMatrix();
        lumps.setMatrixAt(i, d.matrix);
        col.setHSL(0.14 + (i % 3) * 0.12, 0.07, 0.52 + (i % 5) * 0.06);
        lumps.setColorAt(i, col);
      });
      lumps.instanceMatrix.needsUpdate = true;
      lumps.instanceColor.needsUpdate = true;
      lumps.frustumCulled = false;
      this.root.add(lumps);
    }
  }

  injectWind(material, heightDiv = 1.2, strength = 0.12) {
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

  buildCloseAlleyVegetation() {
    // Lush, dense green vegetation tunnel on both sides and overarching overhead (no exposed rocky sides)
    const rand = createSeededRandom(51923);
    const g = this.textures;

    const fernItems = [];
    const bushItems = [];
    const upperWallItems = [];
    const canopyArchItems = [];
    const saplingItems = [];

    const arch = sampleDownhillAtS(DOWNHILL_ARCH_S);
    const clearanceFromTrail = (x, z) => {
      const proj = projectToDownhillPath(x, z, DOWNHILL_PATH.length);
      return proj.dist - proj.halfW;
    };
    const nearArchOpening = (x, z) => {
      const dx = x - arch.x;
      const dz = z - arch.z;
      const along = dx * arch.tx + dz * arch.tz;
      const across = Math.abs(-dx * arch.tz + dz * arch.tx);
      return along >= -2.0 && along <= 3.2 && across < 2.15;
    };

    // Place all vegetation strictly outside the clean footpath alongside the side trees
    for (let s = 0.5; s <= DOWNHILL_ARCH_S - 0.6; s += 0.52) {
      const sample = sampleDownhillAtS(s);
      const nx = -sample.tz;
      const nz = sample.tx;

      for (const side of [-1, 1]) {
        // 1. Low ferns hugging the outer grass/moss border outside the clean trail edge
        const fOffset = sample.halfW + 0.68 + rand() * 0.52;
        const fx = sample.x + nx * side * fOffset;
        const fz = sample.z + nz * side * fOffset + (rand() - 0.5) * 0.25;
        if (!nearArchOpening(fx, fz) && clearanceFromTrail(fx, fz) >= 0.64 && rand() < 0.90) {
          fernItems.push({
            x: fx,
            z: fz,
            scale: 0.62 + rand() * 0.30,
            rotY: rand() * Math.PI * 2
          });
        }

        // 2. Dense side bush wall sitting cleanly where the side trees are (zero overlap on trail)
        const bOffset = sample.halfW + 1.24 + rand() * 0.72;
        const bx = sample.x + nx * side * bOffset;
        const bz = sample.z + nz * side * bOffset + (rand() - 0.5) * 0.28;
        if (!nearArchOpening(bx, bz) && clearanceFromTrail(bx, bz) >= 1.16 && rand() < 0.94) {
          bushItems.push({
            x: bx,
            z: bz,
            sx: 0.86 + rand() * 0.30,
            sy: 1.18 + rand() * 0.62,
            sz: 0.86 + rand() * 0.30,
            rotY: rand() * Math.PI * 2,
            rotZ: -side * (0.03 + rand() * 0.05)
          });
        }

        // 3. Upper side foliage tier directly over the bush/tree line
        if (rand() < 0.78) {
          const uOffset = sample.halfW + 1.44 + rand() * 0.72;
          const ux = sample.x + nx * side * uOffset;
          const uz = sample.z + nz * side * uOffset + (rand() - 0.5) * 0.32;
          if (!nearArchOpening(ux, uz) && clearanceFromTrail(ux, uz) >= 1.32) {
            upperWallItems.push({
              x: ux,
              yOffset: 1.60 + rand() * 0.70,
              z: uz,
              sx: 0.95 + rand() * 0.36,
              sy: 1.10 + rand() * 0.48,
              sz: 0.95 + rand() * 0.36,
              rotY: rand() * Math.PI * 2,
              rotZ: -side * (0.06 + rand() * 0.10)
            });
          }
        }

        // 4. High overhead tree-crown foliage boughs arching high above the trail (y >= 3.6m)
        if (Math.floor(s * 10) % 11 < 5 && rand() < 0.84) {
          const oOffset = sample.halfW + 1.08 + rand() * 0.62;
          const ox = sample.x + nx * side * oOffset;
          const oz = sample.z + nz * side * oOffset + (rand() - 0.5) * 0.35;
          if (!nearArchOpening(ox, oz) && clearanceFromTrail(ox, oz) >= 0.98) {
            canopyArchItems.push({
              x: ox,
              yOffset: 4.15 + rand() * 0.75,
              z: oz,
              scale: 0.88 + rand() * 0.34,
              rotX: (rand() - 0.5) * 0.18,
              rotY: rand() * Math.PI * 2,
              rotZ: -side * (0.16 + rand() * 0.12)
            });
          }
        }

        // 5. Single close row of slender leaning saplings flanking the trail cleanly on both sides
        if (Math.floor(s * 10) % 12 < 5 && rand() < 0.90) {
          const sOffset = sample.halfW + 1.50 + rand() * 0.82;
          const sx = sample.x + nx * side * sOffset;
          const sz = sample.z + nz * side * sOffset + (rand() - 0.5) * 0.38;
          if (!nearArchOpening(sx, sz) && clearanceFromTrail(sx, sz) >= 1.40) {
            saplingItems.push({
              x: sx,
              z: sz,
              scale: 0.80 + rand() * 0.38,
              rotY: rand() * Math.PI * 2,
              rotZ: -side * (0.03 + rand() * 0.05)
            });
          }
        }
      }
    }

    const barkMat = new THREE.MeshStandardMaterial({
      map: g['bark-map'],
      normalMap: g['bark-nor'],
      normalScale: new THREE.Vector2(1.0, 1.0),
      roughnessMap: g['bark-rough'],
      roughness: 0.86,
      metalness: 0.02
    });
    const crownTex = getCrownTextures(g);
    const firMat = new THREE.MeshStandardMaterial({
      map: crownTex.map,
      alphaMap: crownTex.alpha,
      alphaTest: 0.24,
      side: THREE.DoubleSide,
      vertexColors: true,
      roughness: 0.78,
      metalness: 0.02,
      color: 0xd4e6cc
    });
    const firDepthMat = new THREE.MeshDepthMaterial({
      depthPacking: THREE.RGBADepthPacking,
      alphaMap: crownTex.alpha,
      alphaTest: 0.24,
      side: THREE.DoubleSide
    });
    const bushMat = new THREE.MeshStandardMaterial({
      map: g['fir-map'],
      alphaMap: g['fir-alpha'],
      alphaTest: 0.34,
      side: THREE.DoubleSide,
      roughness: 0.76,
      metalness: 0.02,
      color: 0xc2dec0
    });
    const bushDepthMat = new THREE.MeshDepthMaterial({
      depthPacking: THREE.RGBADepthPacking,
      alphaMap: g['fir-alpha'],
      alphaTest: 0.34,
      side: THREE.DoubleSide
    });
    const fernMat = new THREE.MeshStandardMaterial({
      map: g['fern-map'],
      alphaMap: g['fern-alpha'],
      alphaTest: 0.36,
      side: THREE.DoubleSide,
      roughness: 0.74,
      metalness: 0.02,
      color: 0xc8e2c4
    });

    this.injectWind(bushMat, 1.35, 0.10);
    this.injectWind(bushDepthMat, 1.35, 0.10);
    this.injectWind(fernMat, 1.15, 0.13);

    const fernGeo = createFernGeometry();
    const bushGeo = createUnderstoryBushGeometry();
    const canopyArchGeo = createCrossCardGeometry(2.4, 1.65, 3, -0.6, 0.8);
    canopyArchGeo.computeBoundingSphere();
    const sapTrunkGeo = new THREE.CylinderGeometry(0.05, 0.14, 9.2, 6);
    sapTrunkGeo.translate(0, 4.6, 0);
    sapTrunkGeo.computeBoundingSphere();
    const sapCrownGeo = createCrossCardGeometry(1.48, 2.9, 4, 3.6, 9.0);
    sapCrownGeo.computeBoundingSphere();

    this._disposables.push(
      barkMat, firMat, firDepthMat, bushMat, bushDepthMat, fernMat,
      fernGeo, bushGeo, canopyArchGeo, sapTrunkGeo, sapCrownGeo
    );

    const d = this._dummy;
    const col = new THREE.Color();

    if (fernItems.length > 0) {
      const ferns = new THREE.InstancedMesh(fernGeo, fernMat, fernItems.length);
      ferns.receiveShadow = true;
      fernItems.forEach((it, i) => {
        const y = getDownhillTerrainHeight(it.x, it.z) - 0.03;
        d.position.set(it.x, y, it.z);
        d.rotation.set(0, it.rotY, 0);
        d.scale.setScalar(it.scale);
        d.updateMatrix();
        ferns.setMatrixAt(i, d.matrix);
        col.setHSL(0.26 + (i % 5) * 0.014, 0.28, 0.62 + (i % 4) * 0.06);
        ferns.setColorAt(i, col);
      });
      ferns.instanceMatrix.needsUpdate = true;
      ferns.instanceColor.needsUpdate = true;
      ferns.frustumCulled = false;
      this.root.add(ferns);
    }

    const allBushes = [...bushItems, ...upperWallItems];
    if (allBushes.length > 0) {
      const bushes = new THREE.InstancedMesh(bushGeo, bushMat, allBushes.length);
      bushes.castShadow = true;
      bushes.receiveShadow = true;
      bushes.customDepthMaterial = bushDepthMat;
      allBushes.forEach((it, i) => {
        const y = getDownhillTerrainHeight(it.x, it.z) + (it.yOffset || -0.05);
        d.position.set(it.x, y, it.z);
        d.rotation.set(0, it.rotY, it.rotZ);
        d.scale.set(it.sx, it.sy, it.sz);
        d.updateMatrix();
        bushes.setMatrixAt(i, d.matrix);
        col.setHSL(0.26 + (i % 6) * 0.014, 0.28, 0.48 + (i % 5) * 0.06);
        bushes.setColorAt(i, col);
      });
      bushes.instanceMatrix.needsUpdate = true;
      bushes.instanceColor.needsUpdate = true;
      bushes.frustumCulled = false;
      this.root.add(bushes);
    }

    if (canopyArchItems.length > 0) {
      const archBoughs = new THREE.InstancedMesh(canopyArchGeo, bushMat, canopyArchItems.length);
      archBoughs.castShadow = true;
      archBoughs.customDepthMaterial = bushDepthMat;
      canopyArchItems.forEach((it, i) => {
        const y = getDownhillTerrainHeight(it.x, it.z) + it.yOffset;
        d.position.set(it.x, y, it.z);
        d.rotation.set(it.rotX, it.rotY, it.rotZ);
        d.scale.setScalar(it.scale);
        d.updateMatrix();
        archBoughs.setMatrixAt(i, d.matrix);
        col.setHSL(0.25 + (i % 5) * 0.015, 0.30, 0.50 + (i % 4) * 0.06);
        archBoughs.setColorAt(i, col);
      });
      archBoughs.instanceMatrix.needsUpdate = true;
      archBoughs.instanceColor.needsUpdate = true;
      archBoughs.frustumCulled = false;
      this.root.add(archBoughs);
    }

    if (saplingItems.length > 0) {
      const sTrunks = new THREE.InstancedMesh(sapTrunkGeo, barkMat, saplingItems.length);
      const sCrowns = new THREE.InstancedMesh(sapCrownGeo, firMat, saplingItems.length);
      sTrunks.castShadow = true;
      sTrunks.receiveShadow = true;
      sCrowns.castShadow = true;
      sCrowns.customDepthMaterial = firDepthMat;
      saplingItems.forEach((it, i) => {
        const y = getDownhillTerrainHeight(it.x, it.z) - 0.12;
        d.position.set(it.x, y, it.z);
        d.rotation.set(0, it.rotY, it.rotZ);
        d.scale.setScalar(it.scale);
        d.updateMatrix();
        sTrunks.setMatrixAt(i, d.matrix);
        sCrowns.setMatrixAt(i, d.matrix);
        col.setHSL(0.27 + (i % 4) * 0.016, 0.26, 0.52 + (i % 3) * 0.06);
        sCrowns.setColorAt(i, col);
      });
      sTrunks.instanceMatrix.needsUpdate = true;
      sCrowns.instanceMatrix.needsUpdate = true;
      sCrowns.instanceColor.needsUpdate = true;
      sTrunks.frustumCulled = false;
      sCrowns.frustumCulled = false;
      this.root.add(sTrunks, sCrowns);
    }
  }

  createArchGlowTexture() {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    const grad = ctx.createRadialGradient(128, 134, 14, 128, 128, 126);
    grad.addColorStop(0.0, 'rgba(255, 252, 238, 1.0)');
    grad.addColorStop(0.32, 'rgba(255, 245, 214, 0.84)');
    grad.addColorStop(0.68, 'rgba(235, 232, 198, 0.28)');
    grad.addColorStop(1.0, 'rgba(210, 218, 196, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    const tex = new THREE.CanvasTexture(canvas);
    tex.encoding = THREE.sRGBEncoding;
    this._localTextures.push(tex);
    return tex;
  }

  buildTreeArchEntrance() {
    const g = this.textures;
    const rand = createSeededRandom(88421);
    const arch = sampleDownhillAtS(DOWNHILL_ARCH_S);
    const floorY = getDownhillTerrainHeight(arch.x, arch.z);
    const archYaw = Math.atan2(-arch.tx, -arch.tz);

    this._archSpec = {
      x: arch.x,
      y: floorY,
      z: arch.z,
      yaw: archYaw
    };

    const archGroup = new THREE.Group();
    archGroup.name = 'TwinTreeArchEntrance';
    archGroup.position.set(arch.x, floorY, arch.z);
    archGroup.rotation.y = archYaw;
    this.root.add(archGroup);

    const barkMat = new THREE.MeshStandardMaterial({
      map: g['bark-map'],
      normalMap: g['bark-nor'],
      normalScale: new THREE.Vector2(1.25, 1.25),
      roughnessMap: g['bark-rough'],
      roughness: 0.86,
      metalness: 0.02,
      color: 0xc2b6a4
    });
    this._disposables.push(barkMat);

    // 1. Two leaning organic trees arching inward from opposite sides and interlacing overhead
    for (const side of [-1, 1]) {
      const trunkPts = [
        new THREE.Vector3(side * 1.62, -0.22, 0.08),
        new THREE.Vector3(side * 1.54, 0.95, 0.04),
        new THREE.Vector3(side * 1.32, 2.05, 0.0),
        new THREE.Vector3(side * 0.82, 2.98, -0.02),
        new THREE.Vector3(side * 0.18, 3.55, side * -0.05),
        new THREE.Vector3(-side * 0.48, 3.84, side * -0.08)
      ];
      const trunkGeo = createTaperedBranchGeometry(trunkPts, 24, 10, 0.36, 0.14, true);
      const trunkMesh = new THREE.Mesh(trunkGeo, barkMat);
      trunkMesh.castShadow = true;
      trunkMesh.receiveShadow = true;
      archGroup.add(trunkMesh);
      this._disposables.push(trunkGeo);

      // Intertwining inner upper limb crossing beneath/over the twin arch crown
      const innerLimbPts = [
        new THREE.Vector3(side * 1.08, 2.52, 0.02),
        new THREE.Vector3(side * 0.56, 3.16, side * 0.08),
        new THREE.Vector3(-side * 0.08, 3.44, side * 0.06),
        new THREE.Vector3(-side * 0.72, 3.68, side * 0.02)
      ];
      const innerLimbGeo = createTaperedBranchGeometry(innerLimbPts, 14, 7, 0.16, 0.06, false);
      const innerLimbMesh = new THREE.Mesh(innerLimbGeo, barkMat);
      innerLimbMesh.castShadow = true;
      archGroup.add(innerLimbMesh);
      this._disposables.push(innerLimbGeo);

      // Outer forked branches reaching up into the shared leafy canopy crown
      const outerLimbPts1 = [
        new THREE.Vector3(side * 1.44, 1.82, 0.06),
        new THREE.Vector3(side * 1.98, 2.75, 0.18),
        new THREE.Vector3(side * 2.48, 3.75, 0.25)
      ];
      const outerLimbGeo1 = createTaperedBranchGeometry(outerLimbPts1, 12, 7, 0.18, 0.06, false);
      const outerLimbMesh1 = new THREE.Mesh(outerLimbGeo1, barkMat);
      outerLimbMesh1.castShadow = true;
      archGroup.add(outerLimbMesh1);
      this._disposables.push(outerLimbGeo1);

      const outerLimbPts2 = [
        new THREE.Vector3(side * 1.14, 2.45, -0.02),
        new THREE.Vector3(side * 1.46, 3.55, -0.15),
        new THREE.Vector3(side * 1.68, 4.45, -0.18)
      ];
      const outerLimbGeo2 = createTaperedBranchGeometry(outerLimbPts2, 10, 6, 0.15, 0.05, false);
      const outerLimbMesh2 = new THREE.Mesh(outerLimbGeo2, barkMat);
      outerLimbMesh2.castShadow = true;
      archGroup.add(outerLimbMesh2);
      this._disposables.push(outerLimbGeo2);

      // Flared root buttresses anchoring each trunk into the wet stone landing
      const rootAngles = [0.4, -0.35, side < 0 ? 1.05 : -1.05];
      rootAngles.forEach((ang, rIdx) => {
        const dirX = Math.cos(ang) * side * -0.55 + Math.sin(ang) * 0.45;
        const dirZ = Math.cos(ang) * 0.65 + (rIdx === 1 ? -0.35 : 0.25);
        const rootPts = [
          new THREE.Vector3(side * 1.56, 0.34, 0.06),
          new THREE.Vector3(side * 1.56 + dirX * 0.36, 0.05, 0.06 + dirZ * 0.42),
          new THREE.Vector3(side * 1.56 + dirX * 0.72, -0.16, 0.06 + dirZ * 0.78)
        ];
        const rootGeo = createTaperedBranchGeometry(rootPts, 8, 6, 0.17, 0.05, false);
        const rootMesh = new THREE.Mesh(rootGeo, barkMat);
        rootMesh.castShadow = true;
        rootMesh.receiveShadow = true;
        archGroup.add(rootMesh);
        this._disposables.push(rootGeo);
      });
    }

    // 2. Lush twin-arch leafy canopy dome uniting both trees overhead
    const crownTex = getCrownTextures(g);
    const canopyMat = new THREE.MeshStandardMaterial({
      map: crownTex.map,
      alphaMap: crownTex.alpha,
      alphaTest: 0.22,
      side: THREE.DoubleSide,
      vertexColors: true,
      roughness: 0.78,
      metalness: 0.02,
      color: 0xd4e6c8
    });
    const twigCanopyMat = new THREE.MeshStandardMaterial({
      map: g['fir-map'],
      alphaMap: g['fir-alpha'],
      alphaTest: 0.28,
      side: THREE.DoubleSide,
      vertexColors: true,
      roughness: 0.76,
      metalness: 0.02,
      color: 0xcbe2be
    });
    this.injectWind(twigCanopyMat, 3.0, 0.08);

    const clusterGeo = createCrossCardGeometry(2.3, 1.85, 3, -0.9, 0.9);
    clusterGeo.computeBoundingSphere();
    this._disposables.push(canopyMat, twigCanopyMat, clusterGeo);

    const canopyNodes = [
      // Center keystone arch canopy bridge
      { x: 0.0, y: 4.15, z: 0.0, s: 1.15 },
      { x: -0.95, y: 4.05, z: 0.1, s: 1.12 },
      { x: 0.95, y: 4.05, z: 0.1, s: 1.12 },
      { x: 0.0, y: 4.75, z: -0.15, s: 1.25 },
      // Left & right full rounded shoulders matching reference illustration
      { x: -1.9, y: 3.75, z: 0.15, s: 1.22 },
      { x: 1.9, y: 3.75, z: 0.15, s: 1.22 },
      { x: -2.65, y: 3.15, z: 0.1, s: 1.12 },
      { x: 2.65, y: 3.15, z: 0.1, s: 1.12 },
      { x: -1.55, y: 4.65, z: -0.1, s: 1.18 },
      { x: 1.55, y: 4.65, z: -0.1, s: 1.18 },
      { x: -2.25, y: 4.1, z: -0.25, s: 1.08 },
      { x: 2.25, y: 4.1, z: -0.25, s: 1.08 },
      { x: 0.0, y: 4.35, z: 0.45, s: 0.98 },
      { x: -1.2, y: 3.55, z: 0.42, s: 0.92 },
      { x: 1.2, y: 3.55, z: 0.42, s: 0.92 }
    ];

    const canopyInst = new THREE.InstancedMesh(clusterGeo, canopyMat, canopyNodes.length);
    const twigInst = new THREE.InstancedMesh(clusterGeo, twigCanopyMat, canopyNodes.length);
    canopyInst.castShadow = true;
    canopyInst.receiveShadow = true;

    const d = this._dummy;
    const col = new THREE.Color();
    canopyNodes.forEach((n, idx) => {
      d.position.set(n.x, n.y, n.z);
      d.rotation.set((rand() - 0.5) * 0.25, rand() * Math.PI * 2, (rand() - 0.5) * 0.22);
      d.scale.setScalar(n.s);
      d.updateMatrix();
      canopyInst.setMatrixAt(idx, d.matrix);
      twigInst.setMatrixAt(idx, d.matrix);
      col.setHSL(0.25 + (idx % 4) * 0.018, 0.30, 0.56 + (idx % 3) * 0.06);
      canopyInst.setColorAt(idx, col);
      col.setHSL(0.24 + (idx % 3) * 0.02, 0.34, 0.58 + (idx % 4) * 0.05);
      twigInst.setColorAt(idx, col);
    });
    canopyInst.instanceMatrix.needsUpdate = true;
    canopyInst.instanceColor.needsUpdate = true;
    twigInst.instanceMatrix.needsUpdate = true;
    twigInst.instanceColor.needsUpdate = true;
    canopyInst.frustumCulled = false;
    twigInst.frustumCulled = false;
    archGroup.add(canopyInst, twigInst);

    // 3. Bright glowing arched doorway opening (edges tucked behind the leaning trunks, zero dark front wall)
    const doorShape = new THREE.Shape();
    doorShape.moveTo(-1.42, -0.2);
    doorShape.lineTo(1.42, -0.2);
    doorShape.quadraticCurveTo(1.36, 2.25, 0.56, 3.16);
    doorShape.quadraticCurveTo(0.0, 3.60, -0.56, 3.16);
    doorShape.quadraticCurveTo(-1.36, 2.25, -1.42, -0.2);

    const doorGeo = new THREE.ShapeGeometry(doorShape, 20);
    const doorMat = new THREE.MeshBasicMaterial({
      color: 0xfff8e8,
      fog: false,
      side: THREE.DoubleSide
    });
    const doorMesh = new THREE.Mesh(doorGeo, doorMat);
    doorMesh.position.set(0, 0, -0.24);
    archGroup.add(doorMesh);

    // Soft additive luminous mist spilling out from the bright arched entrance
    const glowTex = this.createArchGlowTexture();
    const glowMatInner = new THREE.MeshBasicMaterial({
      map: glowTex,
      color: 0xfff3d4,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
      side: THREE.DoubleSide
    });
    const glowMatOuter = new THREE.MeshBasicMaterial({
      map: glowTex,
      color: 0xffefd0,
      transparent: true,
      opacity: 0.40,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
      side: THREE.DoubleSide
    });
    const glowGeoInner = new THREE.PlaneGeometry(3.2, 4.1);
    const glowGeoOuter = new THREE.PlaneGeometry(4.4, 5.0);

    const glowInner = new THREE.Mesh(glowGeoInner, glowMatInner);
    glowInner.position.set(0, 1.75, 0.04);
    glowInner.userData = { baseOpacity: 0.72, phase: 0.0 };

    const glowOuter = new THREE.Mesh(glowGeoOuter, glowMatOuter);
    glowOuter.position.set(0, 1.85, 0.36);
    glowOuter.userData = { baseOpacity: 0.40, phase: 1.4 };

    archGroup.add(glowInner, glowOuter);
    this.archGlowMats.push({ mat: glowMatInner, baseOpacity: 0.72, phase: 0.0 });
    this.archGlowMats.push({ mat: glowMatOuter, baseOpacity: 0.40, phase: 1.4 });

    // Real spill illumination from the bright doorway onto the rocky landing & twin trunks
    this.archLight = new THREE.PointLight(0xfff1d4, 2.25, 13.0, 1.85);
    this.archLight.position.set(0, 1.9, 1.05);
    archGroup.add(this.archLight);

    this._disposables.push(
      doorGeo, doorMat,
      glowGeoInner, glowGeoOuter, glowMatInner, glowMatOuter
    );
  }

  createDarkBackdropTexture() {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');

    // Solid deep dark woodland base directly behind the single close vegetation layer
    ctx.fillStyle = '#070d10';
    ctx.fillRect(0, 0, size, size);

    // Subtle shadowed tree-trunk & foliage depth ribs so the dark backdrop reads as deep dense night woods
    const strips = [18, 56, 98, 142, 188, 228];
    strips.forEach((cx, i) => {
      const grad = ctx.createLinearGradient(0, 0, 0, size);
      grad.addColorStop(0, i % 2 === 0 ? '#111c20' : '#0c1518');
      grad.addColorStop(1, '#050a0c');
      ctx.fillStyle = grad;
      ctx.fillRect(cx - 10, 0, 20, size);
    });

    // Soft overhead canopy mist fade near the top edge so it meets the sky fog cleanly
    const topGrad = ctx.createLinearGradient(0, 0, 0, size * 0.25);
    topGrad.addColorStop(0, 'rgba(18, 28, 32, 0.55)');
    topGrad.addColorStop(1, 'rgba(7, 13, 16, 0)');
    ctx.fillStyle = topGrad;
    ctx.fillRect(0, 0, size, size * 0.25);

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.encoding = THREE.sRGBEncoding;
    this._localTextures.push(tex);
    return tex;
  }

  buildDarkStaticBackdrop() {
    const backdropTex = this.createDarkBackdropTexture();
    const mood = MOOD_PRESETS[this.initialMood] || MOOD_PRESETS.twilight;
    const baseTint = new THREE.Color(0xffffff);
    baseTint.lerp(new THREE.Color(mood.fog), 0.22);

    const curtainMat = new THREE.MeshBasicMaterial({
      map: backdropTex,
      side: THREE.DoubleSide,
      fog: true,
      color: baseTint.clone()
    });
    this._silhouetteMats.push(curtainMat);
    this._disposables.push(curtainMat);

    const basePts = DOWNHILL_PATH.pts;
    const entryLeadPts = [8.5, 6.8, 5.2].map((z) => ({
      x: getDownhillCenterX(z),
      z,
      s: Math.max(0, DOWNHILL_START_Z - z),
      halfW: getDownhillTrailHalfWidth(z)
    }));
    const pts = [...entryLeadPts, ...basePts];
    const curtainHeight = 19;

    // Continuous dark static backdrop curtain directly behind the side tree/vegetation wall using perpendicular path normals
    for (const side of [-1, 1]) {
      const positions = [];
      const uvs = [];
      const indices = [];
      const lateralOffset = 2.95;

      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        const next = pts[Math.min(pts.length - 1, i + 1)];
        const prev = pts[Math.max(0, i - 1)];
        const dx = next.x - prev.x;
        const dz = next.z - prev.z;
        const len = Math.hypot(dx, dz) || 1;
        const nx = -dz / len;
        const nz = dx / len;

        const wx = p.x + nx * side * (p.halfW + lateralOffset);
        const wz = p.z + nz * side * (p.halfW + lateralOffset);
        const wy = getDownhillTerrainHeight(wx, wz) - 2.4;

        positions.push(wx, wy, wz);
        positions.push(wx, wy + curtainHeight, wz);

        const u = (p.s / Math.max(1, DOWNHILL_PATH.length)) * 14.0;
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
  }

  buildAtmosphere() {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    const ctx = canvas.getContext('2d');
    const h = 128;
    const grad = ctx.createRadialGradient(h, h, 4, h, h, h * 0.9);
    grad.addColorStop(0, 'rgba(182,199,197,0.22)');
    grad.addColorStop(0.35, 'rgba(162,182,180,0.11)');
    grad.addColorStop(0.68, 'rgba(136,156,156,0.04)');
    grad.addColorStop(1, 'rgba(116,136,136,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
    const mistTex = new THREE.CanvasTexture(canvas);
    this._localTextures.push(mistTex);

    const moodCfg = MOOD_PRESETS[this.initialMood] || MOOD_PRESETS.twilight;
    this.mistMat = new THREE.MeshBasicMaterial({
      map: mistTex,
      color: moodCfg.mistColor ?? 0xffffff,
      transparent: true,
      opacity: moodCfg.mistOpacity * 0.80,
      depthWrite: false,
      blending: THREE.NormalBlending,
      fog: true
    });

    const mg = new THREE.PlaneGeometry(11, 5.2);
    this._disposables.push(this.mistMat, mg);
    this.mistPlanes = [];

    for (let i = 0; i < 20; i++) {
      const m = new THREE.Mesh(mg, this.mistMat);
      const z = DOWNHILL_START_Z - 4 - (i / 20) * 86;
      const side = i % 2 === 0 ? 1 : -1;
      const x = getDownhillCenterX(z) + side * (1.2 + Math.random() * 1.6);
      const baseY = getDownhillTerrainHeight(x, z) + 0.85 + Math.random() * 1.4;
      m.position.set(x, baseY, z);
      m.scale.set(0.75 + Math.random() * 0.4, 0.72 + Math.random() * 0.4, 1);
      m.userData = { baseX: x, baseY, phase: Math.random() * Math.PI * 2 };
      this.root.add(m);
      this.mistPlanes.push(m);
    }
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
      m.position.x = m.userData.baseX + Math.sin(elapsed * 0.28 + m.userData.phase) * 0.55;
      if (cameraPos) m.lookAt(cameraPos);
    }

    for (let i = 0; i < this.archGlowMats.length; i++) {
      const g = this.archGlowMats[i];
      g.mat.opacity = g.baseOpacity + Math.sin(elapsed * 1.45 + g.phase) * 0.06;
    }
  }

  setMood(mood) {
    if (this.mistMat && mood) {
      this.mistMat.opacity = (mood.mistOpacity ?? 0.3) * 0.80;
      if (this.mistMat.color) this.mistMat.color.setHex(mood.mistColor ?? 0xffffff);
    }
    if (this._silhouetteMats.length > 0 && mood && mood.fog !== undefined) {
      const c = new THREE.Color(0xffffff);
      c.lerp(new THREE.Color(mood.fog), 0.22);
      for (const mat of this._silhouetteMats) {
        if (mat && mat.color) mat.color.copy(c);
      }
    }
  }
}
