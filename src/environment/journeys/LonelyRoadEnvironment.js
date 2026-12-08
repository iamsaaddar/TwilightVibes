import { MOOD_PRESETS } from '../../config/moods.js';
import { SIMULATION_DEFAULTS } from '../../config/settings.js';
import { ENV_STATE } from '../../world/JourneyRegistry.js';
import { preloadBellaHouseAssets } from '../destinations/BellaHouseAssets.js';
import { buildBellaHouseYardIntoGroup } from '../destinations/BellaHouseYardBuilder.js';
import { createRainSystem, updateRainSystem } from '../Atmosphere.js';
import { createCrossCardGeometry, getCrownTextures } from '../Vegetation.js';
import { LonelyRoadNavigation } from './LonelyRoadNavigation.js';
import {
  CURB_HEIGHT,
  getLonelyRoadCenterX,
  getLonelyRoadCrossSectionHeight,
  getLonelyRoadElevation,
  getLonelyRoadGroundMeshHeight,
  getLonelyRoadTerrainHeight,
  getSidewalkCurbScaleAtWorldZ,
  isInsideLonelyRoadHouseClearing,
  LONELY_ROAD_END_Z,
  LONELY_ROAD_ENTRY_SPAWN_S,
  LONELY_ROAD_PATH,
  LONELY_ROAD_RETURN_PORTAL_S,
  LONELY_ROAD_RIBBON_END_Z,
  LONELY_ROAD_START_Z,
  LONELY_ROAD_YARD_ORIGIN,
  LONELY_ROAD_Z_MAX,
  LONELY_ROAD_Z_MIN,
  projectToLonelyRoad,
  ROAD_HALF_WIDTH,
  sampleLonelyRoadAtS,
  SIDEWALK_INNER,
  SIDEWALK_OUTER,
  WALKABLE_HALF_WIDTH,
  worldToHouseLocal
} from './LonelyRoadSpec.js';

const THREE = window.THREE;

function createSeededRandom(seed = 94187) {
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
  const size = 1.32;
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
      arr.setXYZ(
        i,
        x * Math.cos(ang) - tz * Math.sin(ang),
        ty,
        x * Math.sin(ang) + tz * Math.cos(ang)
      );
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
  const geo = new THREE.IcosahedronGeometry(0.54, 1);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const len = Math.hypot(vx, vy, vz) || 1;
    const nx = vx / len;
    const ny = vy / len;
    const nz = vz / len;
    const ridge = Math.sin(nx * 4.5 + ny * 2.9) * Math.cos(nz * 4.1 - nx * 2.2) * 0.18;
    const bump = Math.sin(nx * 8.0 - nz * 5.8) * 0.08;
    const radial = 1.0 + ridge + bump;
    let py = vy * radial * 0.62;
    if (py < -0.2) py = -0.2 + (py + 0.2) * 0.25;
    pos.setXYZ(i, vx * radial, py, vz * radial);
  }
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

export class LonelyRoadEnvironment {
  constructor(scene, renderer, textures, initialMood = SIMULATION_DEFAULTS.currentMood) {
    this.id = 'lonely-road';
    this.title = 'The Lonely Concrete Road';
    this.scene = scene;
    this.renderer = renderer;
    this.textures = textures;
    this.initialMood = initialMood;
    this.state = ENV_STATE.UNINITIALIZED;

    this.root = new THREE.Group();
    this.root.name = 'LonelyRoadEnvironment';
    this.root.visible = false;

    this.navigation = new LonelyRoadNavigation();
    this.windUniforms = [];
    this.mistMat = null;
    this.mistPlanes = [];
    this.drizzlePoints = null;
    this.rain = null;
    this.houseYardGroup = null;
    this.houseModelGroup = null;
    this.porchLight = null;
    this.windowEmissiveMats = [];
    this._wettableMats = [];
    this._silhouetteMats = [];
    this._dummy = new THREE.Object3D();
    this._disposables = [];
    this._localTextures = [];
  }

  static async preload(renderer, sharedTextures, onProgress) {
    return preloadBellaHouseAssets(renderer, sharedTextures, onProgress);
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
    this.buildRoadAndSidewalks();
    this.buildHouseAtRoadEnd();
    this.buildRoadsideVegetation();
    this.buildSideBackdropCurtains();
    this.buildAtmosphere();

    this.state = ENV_STATE.INITIALIZED;
  }

  buildHouseAtRoadEnd() {
    this.houseYardGroup = new THREE.Group();
    this.houseYardGroup.name = 'LonelyRoadBellaYard';
    this.houseYardGroup.position.set(
      LONELY_ROAD_YARD_ORIGIN.x,
      LONELY_ROAD_YARD_ORIGIN.y,
      LONELY_ROAD_YARD_ORIGIN.z
    );
    this.houseYardGroup.rotation.y = LONELY_ROAD_YARD_ORIGIN.yaw;
    this.root.add(this.houseYardGroup);

    const yardRefs = buildBellaHouseYardIntoGroup({
      yardRoot: this.houseYardGroup,
      textures: this.textures,
      initialMood: this.initialMood,
      disposables: this._disposables,
      localTextures: this._localTextures,
      silhouetteMats: this._silhouetteMats,
      trackWetMat: (mat, wetRoughness, wetColorHex) => this._trackWetMat(mat, wetRoughness, wetColorHex),
      injectWind: (mat, heightDiv, strength) => this.injectWind(mat, heightDiv, strength)
    });

    this.houseModelGroup = yardRefs.houseModelGroup;
    this.porchLight = yardRefs.porchLight;
    this.windowEmissiveMats = yardRefs.windowEmissiveMats || [];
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
    [
      'ground-map',
      'ground-nor',
      'ground-rough',
      'rock-map',
      'rock-nor',
      'rock-rough',
      'bark-map',
      'bark-nor',
      'bark-rough',
      'bella-lawn-map',
      'bella-lawn-nor',
      'bella-road-map',
      'bella-road-rough',
      'bella-road-nor',
      'bella-concrete-map',
      'bella-wall-map',
      'bella-wall-nor'
    ].forEach((k) => {
      const t = this.textures[k];
      if (t && t.repeat) {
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
    this.drizzlePoints = null;
    this.rain = null;
    this.houseYardGroup = null;
    this.houseModelGroup = null;
    this.porchLight = null;
    this.windowEmissiveMats = [];
    this.root.visible = false;
    this.state = ENV_STATE.UNINITIALIZED;
  }

  getNavigation() {
    return this.navigation;
  }

  getTerrainHeight(x, z) {
    return getLonelyRoadTerrainHeight(x, z);
  }

  getEntrySpawn(entry = null) {
    const startS = entry && typeof entry.s === 'number' ? entry.s : LONELY_ROAD_ENTRY_SPAWN_S;
    const lookTargetS = entry && typeof entry.lookS === 'number' ? entry.lookS : startS + 7.5;
    const sample = sampleLonelyRoadAtS(startS);
    const look = sampleLonelyRoadAtS(Math.min(LONELY_ROAD_PATH.length, lookTargetS));
    const y = getLonelyRoadTerrainHeight(sample.x, sample.z) + SIMULATION_DEFAULTS.playerHeight;
    const dx = look.x - sample.x;
    const dz = look.z - sample.z;
    const horiz = Math.hypot(dx, dz) || 1;
    const yaw = Math.atan2(-dx, -dz);
    const pitch = Math.min(0.14, Math.max(-0.08, Math.atan2(look.y - sample.y, horiz) * 0.55 - 0.01));
    return {
      position: { x: sample.x, y, z: sample.z },
      yaw,
      pitch
    };
  }

  checkPortalTrigger(playerPos) {
    if (!playerPos) return null;
    const proj = projectToLonelyRoad(playerPos.x, playerPos.z, LONELY_ROAD_PATH.length);
    if (proj.s <= LONELY_ROAD_RETURN_PORTAL_S && proj.dist <= WALKABLE_HALF_WIDTH + 0.45) {
      return {
        targetId: 'forest',
        entryPoint: 'return',
        entry: { branchId: 'center', s: 7.8 }
      };
    }
    return null;
  }

  buildTerrain() {
    const g = this.textures;
    const width = 82;
    const xSegs = 74;
    const zSegs = 188;

    const positions = [];
    const uvs = [];
    const colors = [];
    const indices = [];

    for (let iz = 0; iz <= zSegs; iz++) {
      const tz = iz / zSegs;
      const wz = LONELY_ROAD_Z_MAX + (LONELY_ROAD_Z_MIN - LONELY_ROAD_Z_MAX) * tz;
      const cx = getLonelyRoadCenterX(wz);

      for (let ix = 0; ix <= xSegs; ix++) {
        const tx = ix / xSegs;
        const lx = (tx - 0.5) * width;
        const wx = cx + lx;
        const wy = getLonelyRoadGroundMeshHeight(wx, wz);

        positions.push(wx, wy, wz);
        uvs.push(wx * 0.22, -wz * 0.22);

        const d = Math.abs(wx - cx);
        const verge = smoothstep(d, SIDEWALK_OUTER - 0.2, SIDEWALK_OUTER + 2.2);
        const deepWoods = smoothstep(d, SIDEWALK_OUTER + 2.2, SIDEWALK_OUTER + 12.5);
        const shadowVar = 0.92 + Math.sin(wx * 0.45 + wz * 0.35) * 0.08;

        // Damp moss-covered roadside verge darkening cleanly under the dense flanking forest canopy
        let r = THREE.MathUtils.lerp(0.24, 0.36, verge);
        let gg = THREE.MathUtils.lerp(0.28, 0.46, verge);
        let b = THREE.MathUtils.lerp(0.26, 0.35, verge);

        r = THREE.MathUtils.lerp(r, 0.16, deepWoods * 0.72) * shadowVar;
        gg = THREE.MathUtils.lerp(gg, 0.23, deepWoods * 0.68) * shadowVar;
        b = THREE.MathUtils.lerp(b, 0.19, deepWoods * 0.70) * shadowVar;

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

    const terrainGeo = new THREE.BufferGeometry();
    terrainGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    terrainGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    terrainGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    terrainGeo.setIndex(indices);
    terrainGeo.computeVertexNormals();
    terrainGeo.computeBoundingSphere();

    const terrainMat = new THREE.MeshStandardMaterial({
      map: g['ground-map'],
      normalMap: g['ground-nor'],
      normalScale: new THREE.Vector2(1.05, 1.05),
      roughnessMap: g['ground-rough'],
      roughness: 0.88,
      metalness: 0.02,
      vertexColors: true,
      color: 0xffffff
    });

    const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
    terrainMesh.receiveShadow = true;
    terrainMesh.frustumCulled = false;
    this.root.add(terrainMesh);
    this._trackWetMat(terrainMat, 0.36, 0xc2cbc8);
    this._disposables.push(terrainGeo, terrainMat);
  }

  _buildNormalTextureFromHeight(heightField, w, h, strength = 2.0) {
    const normalCanvas = document.createElement('canvas');
    normalCanvas.width = w;
    normalCanvas.height = h;
    const nctx = normalCanvas.getContext('2d');
    const imgData = nctx.createImageData(w, h);
    const d = imgData.data;

    for (let y = 0; y < h; y++) {
      const ym = (y - 1 + h) % h;
      const yp = (y + 1) % h;
      for (let x = 0; x < w; x++) {
        const xm = (x - 1 + w) % w;
        const xp = (x + 1) % w;
        const dx = (heightField[y * w + xp] - heightField[y * w + xm]) * strength;
        const dy = (heightField[yp * w + x] - heightField[ym * w + x]) * strength;
        const inv = 1 / Math.hypot(dx, dy, 1);
        const nx = -dx * inv;
        const ny = -dy * inv;
        const nz = inv;
        const idx = (y * w + x) * 4;
        d[idx] = Math.round((nx * 0.5 + 0.5) * 255);
        d[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
        d[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
        d[idx + 3] = 255;
      }
    }
    nctx.putImageData(imgData, 0, 0);

    const tex = new THREE.CanvasTexture(normalCanvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    this._localTextures.push(tex);
    return tex;
  }

  createWetConcreteRoadTextures() {
    const w = 512;
    const h = 1024;
    const rand = createSeededRandom(31089);

    const albedoCanvas = document.createElement('canvas');
    albedoCanvas.width = w;
    albedoCanvas.height = h;
    const actx = albedoCanvas.getContext('2d');

    const roughCanvas = document.createElement('canvas');
    roughCanvas.width = w;
    roughCanvas.height = h;
    const rctx = roughCanvas.getContext('2d');

    // Dark wet slate-grey poured concrete base
    actx.fillStyle = '#32373b';
    actx.fillRect(0, 0, w, h);

    // Mid-damp concrete roughness baseline
    rctx.fillStyle = '#8e8e8e';
    rctx.fillRect(0, 0, w, h);

    // Subtle longitudinal worn damp wheel channels & darker gutter moisture bands
    const wheelGrad = actx.createLinearGradient(0, 0, w, 0);
    wheelGrad.addColorStop(0.0, 'rgba(18, 22, 23, 0.45)');
    wheelGrad.addColorStop(0.10, 'rgba(26, 30, 33, 0.20)');
    wheelGrad.addColorStop(0.28, 'rgba(20, 23, 26, 0.28)');
    wheelGrad.addColorStop(0.50, 'rgba(54, 59, 63, 0.14)');
    wheelGrad.addColorStop(0.72, 'rgba(20, 23, 26, 0.28)');
    wheelGrad.addColorStop(0.90, 'rgba(26, 30, 33, 0.20)');
    wheelGrad.addColorStop(1.0, 'rgba(18, 22, 23, 0.45)');
    actx.fillStyle = wheelGrad;
    actx.fillRect(0, 0, w, h);

    // Matching wet specular low-roughness channels along gutters and wheel tracks
    const roughBand = rctx.createLinearGradient(0, 0, w, 0);
    roughBand.addColorStop(0.0, 'rgba(28, 28, 28, 0.72)');
    roughBand.addColorStop(0.12, 'rgba(65, 65, 65, 0.35)');
    roughBand.addColorStop(0.28, 'rgba(34, 34, 34, 0.65)');
    roughBand.addColorStop(0.50, 'rgba(175, 175, 175, 0.25)');
    roughBand.addColorStop(0.72, 'rgba(34, 34, 34, 0.65)');
    roughBand.addColorStop(0.88, 'rgba(65, 65, 65, 0.35)');
    roughBand.addColorStop(1.0, 'rgba(28, 28, 28, 0.72)');
    rctx.fillStyle = roughBand;
    rctx.fillRect(0, 0, w, h);

    // Organic rain-slick puddle patches & damp concrete mottling (seamless vertical wrap)
    for (let i = 0; i < 85; i++) {
      const px = rand() * w;
      const py = rand() * h;
      const rx = 22 + rand() * 68;
      const ry = 35 + rand() * 110;
      const isWetSheen = rand() < 0.56;

      for (const dy of [0, -h, h]) {
        actx.save();
        actx.translate(px, py + dy);
        actx.scale(1, ry / rx);
        const ag = actx.createRadialGradient(0, 0, 2, 0, 0, rx);
        if (isWetSheen) {
          ag.addColorStop(0, 'rgba(22, 25, 28, 0.34)');
          ag.addColorStop(0.65, 'rgba(26, 29, 32, 0.16)');
          ag.addColorStop(1, 'rgba(26, 29, 32, 0)');
        } else {
          ag.addColorStop(0, 'rgba(68, 73, 77, 0.18)');
          ag.addColorStop(1, 'rgba(68, 73, 77, 0)');
        }
        actx.fillStyle = ag;
        actx.beginPath();
        actx.arc(0, 0, rx, 0, Math.PI * 2);
        actx.fill();
        actx.restore();

        rctx.save();
        rctx.translate(px, py + dy);
        rctx.scale(1, ry / rx);
        const rg = rctx.createRadialGradient(0, 0, 2, 0, 0, rx);
        if (isWetSheen) {
          rg.addColorStop(0, 'rgba(24, 24, 24, 0.72)');
          rg.addColorStop(0.6, 'rgba(42, 42, 42, 0.35)');
          rg.addColorStop(1, 'rgba(42, 42, 42, 0)');
        } else {
          rg.addColorStop(0, 'rgba(195, 195, 195, 0.32)');
          rg.addColorStop(1, 'rgba(195, 195, 195, 0)');
        }
        rctx.fillStyle = rg;
        rctx.beginPath();
        rctx.arc(0, 0, rx, 0, Math.PI * 2);
        rctx.fill();
        rctx.restore();
      }
    }

    // Fine concrete mineral aggregate & dark damp pore speckle
    for (let i = 0; i < 4200; i++) {
      const x = rand() * w;
      const y = rand() * h;
      const sz = 1 + rand() * 2.2;
      const dark = rand() < 0.55;
      actx.fillStyle = dark
        ? `rgba(18, 20, 22, ${(0.08 + rand() * 0.14).toFixed(2)})`
        : `rgba(88, 93, 98, ${(0.06 + rand() * 0.11).toFixed(2)})`;
      actx.fillRect(x, y, sz, sz);
    }

    // Faint damp moss / pine needle staining right next to left & right curbs
    for (let i = 0; i < 90; i++) {
      const sideX = rand() < 0.5 ? rand() * 34 : w - rand() * 34;
      const y = rand() * h;
      const r = 6 + rand() * 16;
      const mg = actx.createRadialGradient(sideX, y, 0, sideX, y, r);
      mg.addColorStop(0, 'rgba(38, 49, 36, 0.30)');
      mg.addColorStop(1, 'rgba(38, 49, 36, 0)');
      actx.fillStyle = mg;
      actx.beginPath();
      actx.arc(sideX, y, r, 0, Math.PI * 2);
      actx.fill();
    }

    // Subtle weathered expansion slab joints across concrete road (4 joints per tile)
    const jointRows = [128, 384, 640, 896];
    for (const jy of jointRows) {
      actx.fillStyle = 'rgba(14, 16, 18, 0.52)';
      actx.fillRect(0, jy - 1, w, 2.5);
      actx.fillStyle = 'rgba(72, 77, 81, 0.22)';
      actx.fillRect(0, jy + 2, w, 1.5);
    }

    // Subtle weathered centerline joint seam (typical two-slab rural concrete road)
    actx.fillStyle = 'rgba(18, 20, 22, 0.34)';
    actx.fillRect(w * 0.5 - 1.5, 0, 3, h);

    // Build micro-height field for crisp concrete aggregate + slab joint normal map
    const heightField = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let hv = (Math.sin(x * 0.37) * Math.cos(y * 0.29) + (rand() - 0.5) * 0.65) * 0.22;
        for (const jy of jointRows) {
          const d = Math.abs(y - jy);
          if (d < 3) hv -= (1 - d / 3) * 0.7;
        }
        const dc = Math.abs(x - w * 0.5);
        if (dc < 2.2) hv -= (1 - dc / 2.2) * 0.45;
        heightField[y * w + x] = hv;
      }
    }

    const maxAniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    const mapTex = new THREE.CanvasTexture(albedoCanvas);
    mapTex.wrapS = THREE.ClampToEdgeWrapping;
    mapTex.wrapT = THREE.RepeatWrapping;
    mapTex.encoding = THREE.sRGBEncoding;
    mapTex.anisotropy = maxAniso;

    const roughTex = new THREE.CanvasTexture(roughCanvas);
    roughTex.wrapS = THREE.ClampToEdgeWrapping;
    roughTex.wrapT = THREE.RepeatWrapping;
    roughTex.anisotropy = maxAniso;

    const normalTex = this._buildNormalTextureFromHeight(heightField, w, h, 1.8);
    normalTex.wrapS = THREE.ClampToEdgeWrapping;

    this._localTextures.push(mapTex, roughTex);
    return { map: mapTex, roughnessMap: roughTex, normalMap: normalTex };
  }

  createSidewalkTextures() {
    const w = 256;
    const h = 512;
    const rand = createSeededRandom(77421);

    const albedoCanvas = document.createElement('canvas');
    albedoCanvas.width = w;
    albedoCanvas.height = h;
    const actx = albedoCanvas.getContext('2d');

    const roughCanvas = document.createElement('canvas');
    roughCanvas.width = w;
    roughCanvas.height = h;
    const rctx = roughCanvas.getContext('2d');

    // Slightly lighter damp grey concrete walkway so both sidewalks stand out cleanly against dark road & forest
    actx.fillStyle = '#474c50';
    actx.fillRect(0, 0, w, h);

    rctx.fillStyle = '#9a9a9a';
    rctx.fillRect(0, 0, w, h);

    // Curb edge bevel shading on u=0 (road side) and mossy forest boundary dampness on u=1 (outer side)
    const edgeGrad = actx.createLinearGradient(0, 0, w, 0);
    edgeGrad.addColorStop(0.0, 'rgba(20, 22, 24, 0.36)');
    edgeGrad.addColorStop(0.11, 'rgba(72, 77, 82, 0.20)');
    edgeGrad.addColorStop(0.24, 'rgba(72, 77, 82, 0.04)');
    edgeGrad.addColorStop(0.78, 'rgba(42, 48, 42, 0.14)');
    edgeGrad.addColorStop(1.0, 'rgba(28, 38, 28, 0.48)');
    actx.fillStyle = edgeGrad;
    actx.fillRect(0, 0, w, h);

    // Wet walkway patches
    for (let i = 0; i < 42; i++) {
      const px = rand() * w;
      const py = rand() * h;
      const rx = 14 + rand() * 34;
      const ry = 22 + rand() * 58;
      for (const dy of [0, -h, h]) {
        actx.save();
        actx.translate(px, py + dy);
        actx.scale(1, ry / rx);
        const ag = actx.createRadialGradient(0, 0, 1, 0, 0, rx);
        ag.addColorStop(0, 'rgba(30, 34, 37, 0.26)');
        ag.addColorStop(1, 'rgba(30, 34, 37, 0)');
        actx.fillStyle = ag;
        actx.beginPath();
        actx.arc(0, 0, rx, 0, Math.PI * 2);
        actx.fill();
        actx.restore();

        rctx.save();
        rctx.translate(px, py + dy);
        rctx.scale(1, ry / rx);
        const rg = rctx.createRadialGradient(0, 0, 1, 0, 0, rx);
        rg.addColorStop(0, 'rgba(34, 34, 34, 0.65)');
        rg.addColorStop(1, 'rgba(34, 34, 34, 0)');
        rctx.fillStyle = rg;
        rctx.beginPath();
        rctx.arc(0, 0, rx, 0, Math.PI * 2);
        rctx.fill();
        rctx.restore();
      }
    }

    // Crisp concrete aggregate grain
    for (let i = 0; i < 1800; i++) {
      const x = rand() * w;
      const y = rand() * h;
      const sz = 1 + rand() * 1.6;
      actx.fillStyle = rand() < 0.5
        ? `rgba(22, 24, 26, ${(0.08 + rand() * 0.12).toFixed(2)})`
        : `rgba(110, 114, 118, ${(0.06 + rand() * 0.10).toFixed(2)})`;
      actx.fillRect(x, y, sz, sz);
    }

    // Sidewalk slab score joints (6 slabs per tile -> ~1.6m spacing along path)
    const joints = [];
    for (let k = 0; k < 6; k++) joints.push(Math.round(((k + 0.5) / 6) * h));
    for (const jy of joints) {
      actx.fillStyle = 'rgba(18, 20, 22, 0.56)';
      actx.fillRect(0, jy - 1, w, 2.2);
      actx.fillStyle = 'rgba(104, 108, 112, 0.24)';
      actx.fillRect(0, jy + 1.5, w, 1.2);
    }

    const heightField = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let hv = (rand() - 0.5) * 0.24;
        for (const jy of joints) {
          const d = Math.abs(y - jy);
          if (d < 2.5) hv -= (1 - d / 2.5) * 0.65;
        }
        heightField[y * w + x] = hv;
      }
    }

    const maxAniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    const mapTex = new THREE.CanvasTexture(albedoCanvas);
    mapTex.wrapS = THREE.ClampToEdgeWrapping;
    mapTex.wrapT = THREE.RepeatWrapping;
    mapTex.encoding = THREE.sRGBEncoding;
    mapTex.anisotropy = maxAniso;

    const roughTex = new THREE.CanvasTexture(roughCanvas);
    roughTex.wrapS = THREE.ClampToEdgeWrapping;
    roughTex.wrapT = THREE.RepeatWrapping;
    roughTex.anisotropy = maxAniso;

    const normalTex = this._buildNormalTextureFromHeight(heightField, w, h, 1.6);
    normalTex.wrapS = THREE.ClampToEdgeWrapping;

    this._localTextures.push(mapTex, roughTex);
    return { map: mapTex, roughnessMap: roughTex, normalMap: normalTex };
  }

  buildRoadAndSidewalks() {
    const pts = LONELY_ROAD_PATH.pts.filter((p) => p.z >= LONELY_ROAD_RIBBON_END_Z);
    const roadTex = this.createWetConcreteRoadTextures();
    const walkTex = this.createSidewalkTextures();

    // 1. Dark grey wet concrete roadbed ribbon (7 lateral samples across camber profile)
    const roadOffsets = [
      -ROAD_HALF_WIDTH,
      -ROAD_HALF_WIDTH * 0.62,
      -ROAD_HALF_WIDTH * 0.26,
      0,
      ROAD_HALF_WIDTH * 0.26,
      ROAD_HALF_WIDTH * 0.62,
      ROAD_HALF_WIDTH
    ];
    const roadCols = roadOffsets.length;
    const roadPos = [];
    const roadUvs = [];
    const roadIdx = [];

    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const next = pts[Math.min(pts.length - 1, i + 1)];
      const prev = pts[Math.max(0, i - 1)];
      const dx = next.x - prev.x;
      const dz = next.z - prev.z;
      const len = Math.hypot(dx, dz) || 1;
      const rx = -dz / len;
      const rz = dx / len;
      const v = p.s / 9.2;
      const { hz } = worldToHouseLocal(p.x, p.z);
      const curbScale = getSidewalkCurbScaleAtWorldZ(p.z);
      const underStreetDip = (1.0 - smoothstep(hz, 23.5, 24.45)) * 0.018;

      for (let j = 0; j < roadCols; j++) {
        const off = roadOffsets[j];
        const wx = p.x + rx * off;
        const wz = p.z + rz * off;
        const wy = getLonelyRoadCrossSectionHeight(p.y, Math.abs(off), curbScale) - underStreetDip;
        roadPos.push(wx, wy, wz);
        const u = (off + ROAD_HALF_WIDTH) / (ROAD_HALF_WIDTH * 2);
        roadUvs.push(u, v);

        if (i > 0 && j > 0) {
          const a = (i - 1) * roadCols + (j - 1);
          const b = a + 1;
          const c = i * roadCols + (j - 1);
          const dIdx = c + 1;
          roadIdx.push(a, b, c, b, dIdx, c);
        }
      }
    }

    const roadGeo = new THREE.BufferGeometry();
    roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(roadPos, 3));
    roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(roadUvs, 2));
    roadGeo.setIndex(roadIdx);
    roadGeo.computeVertexNormals();
    roadGeo.computeBoundingSphere();

    const roadMat = new THREE.MeshStandardMaterial({
      map: roadTex.map,
      normalMap: roadTex.normalMap,
      normalScale: new THREE.Vector2(0.7, 0.7),
      roughnessMap: roadTex.roughnessMap,
      roughness: 0.56,
      metalness: 0.08,
      color: 0xd8dee0
    });

    const roadMesh = new THREE.Mesh(roadGeo, roadMat);
    roadMesh.receiveShadow = true;
    roadMesh.frustumCulled = false;
    this.root.add(roadMesh);
    this._trackWetMat(roadMat, 0.25, 0xa8b4b8);
    this._disposables.push(roadGeo, roadMat);

    // 2. Twin concrete curb + pedestrian sidewalk pathways tapering smoothly onto Swan Street
    const sidewalkMat = new THREE.MeshStandardMaterial({
      map: walkTex.map,
      normalMap: walkTex.normalMap,
      normalScale: new THREE.Vector2(0.6, 0.6),
      roughnessMap: walkTex.roughnessMap,
      roughness: 0.64,
      metalness: 0.05,
      color: 0xd8ddde
    });
    this._trackWetMat(sidewalkMat, 0.30, 0xadb8bc);
    this._disposables.push(sidewalkMat);

    for (const side of [-1, 1]) {
      const rawProfile = [
        { d: ROAD_HALF_WIDTH - 0.04, yOff: -0.025, u: 0.0 },
        { d: ROAD_HALF_WIDTH + 0.01, yOff: 0.003, u: 0.05 },
        { d: SIDEWALK_INNER, yOff: CURB_HEIGHT, u: 0.14 },
        { d: SIDEWALK_OUTER, yOff: CURB_HEIGHT, u: 0.92 },
        { d: SIDEWALK_OUTER + 0.16, yOff: CURB_HEIGHT - 0.16, u: 1.0 }
      ];
      const profile = side < 0
        ? rawProfile.slice().reverse().map((p) => ({ signedOff: -p.d, yOff: p.yOff, u: p.u }))
        : rawProfile.map((p) => ({ signedOff: p.d, yOff: p.yOff, u: p.u }));

      const cols = profile.length;
      const swPos = [];
      const swUvs = [];
      const swIdx = [];

      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        const next = pts[Math.min(pts.length - 1, i + 1)];
        const prev = pts[Math.max(0, i - 1)];
        const dx = next.x - prev.x;
        const dz = next.z - prev.z;
        const len = Math.hypot(dx, dz) || 1;
        const rx = -dz / len;
        const rz = dx / len;
        const v = p.s / 9.2;
        const { hz } = worldToHouseLocal(p.x, p.z);
        const curbScale = getSidewalkCurbScaleAtWorldZ(p.z);
        const underStreetDip = (1.0 - smoothstep(hz, 23.5, 24.45)) * 0.018;

        for (let j = 0; j < cols; j++) {
          const prof = profile[j];
          const wx = p.x + rx * prof.signedOff;
          const wz = p.z + rz * prof.signedOff;
          const scaledOff = prof.yOff < 0 ? prof.yOff : prof.yOff * curbScale;
          const wy = p.y + scaledOff - underStreetDip;
          swPos.push(wx, wy, wz);
          swUvs.push(prof.u, v);

          if (i > 0 && j > 0) {
            const a = (i - 1) * cols + (j - 1);
            const b = a + 1;
            const c = i * cols + (j - 1);
            const dIdx = c + 1;
            swIdx.push(a, b, c, b, dIdx, c);
          }
        }
      }

      const swGeo = new THREE.BufferGeometry();
      swGeo.setAttribute('position', new THREE.Float32BufferAttribute(swPos, 3));
      swGeo.setAttribute('uv', new THREE.Float32BufferAttribute(swUvs, 2));
      swGeo.setIndex(swIdx);
      swGeo.computeVertexNormals();
      swGeo.computeBoundingSphere();

      const swMesh = new THREE.Mesh(swGeo, sidewalkMat);
      swMesh.castShadow = true;
      swMesh.receiveShadow = true;
      swMesh.frustumCulled = false;
      this.root.add(swMesh);
      this._disposables.push(swGeo);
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

  buildRoadsideVegetation() {
    const rand = createSeededRandom(55913);
    const g = this.textures;

    const treeItems = [];
    const lowFillerItems = [];
    const saplingItems = [];
    const bushItems = [];
    const fernItems = [];
    const boulderItems = [];
    const logItems = [];
    const staticShadowItems = [];

    const hasNearby = (list, x, z, minSepSq) => {
      for (let i = 0; i < list.length; i++) {
        const dx = list[i].x - x;
        const dz = list[i].z - z;
        if (dx * dx + dz * dz < minSepSq) return true;
      }
      return false;
    };

    const clearanceFromSidewalks = (x, z) => {
      const proj = projectToLonelyRoad(x, z, LONELY_ROAD_PATH.length);
      return proj.dist - SIDEWALK_OUTER;
    };

    for (let z = LONELY_ROAD_START_Z + 10; z >= LONELY_ROAD_Z_MIN + 14; z -= 1.15) {
      const cx = getLonelyRoadCenterX(z);

      for (const side of [-1, 1]) {
        // 1. Dense ferns & low ground cover kissing the outer edge of both sidewalks
        for (let k = 0; k < 2; k++) {
          const fernX = cx + side * (SIDEWALK_OUTER + 0.22 + rand() * 1.35);
          const fernZ = z + (rand() - 0.5) * 0.95;
          if (!isInsideLonelyRoadHouseClearing(fernX, fernZ) && clearanceFromSidewalks(fernX, fernZ) >= 0.14 && rand() < 0.90) {
            fernItems.push({
              x: fernX,
              z: fernZ,
              scale: 0.70 + rand() * 0.74,
              rotY: rand() * Math.PI * 2
            });
          }
        }

        // 2. Lush roadside bushes forming continuous woodland boundary walls on both sides
        const bushX = cx + side * (SIDEWALK_OUTER + 0.68 + rand() * 2.15);
        const bushZ = z + (rand() - 0.5) * 0.85;
        if (!isInsideLonelyRoadHouseClearing(bushX, bushZ) && clearanceFromSidewalks(bushX, bushZ) >= 0.45 && rand() < 0.88) {
          const bScale = 0.86 + rand() * 0.72;
          bushItems.push({
            x: bushX,
            z: bushZ,
            scale: bScale,
            rotY: rand() * Math.PI * 2
          });
          staticShadowItems.push({
            x: bushX,
            z: bushZ,
            radius: 1.15 * bScale,
            opacity: 0.56
          });
        }

        // 3. Young saplings tucked close behind the shrub edge
        const sapX = cx + side * (SIDEWALK_OUTER + 1.55 + rand() * 4.1);
        const sapZ = z + (rand() - 0.5) * 1.05;
        if (
          !isInsideLonelyRoadHouseClearing(sapX, sapZ) &&
          clearanceFromSidewalks(sapX, sapZ) >= 1.35 &&
          !hasNearby(saplingItems, sapX, sapZ, 1.55 * 1.55) &&
          rand() < 0.76
        ) {
          const sScale = 0.68 + rand() * 0.62;
          saplingItems.push({
            x: sapX,
            z: sapZ,
            scale: sScale,
            rotY: rand() * Math.PI * 2
          });
          staticShadowItems.push({
            x: sapX,
            z: sapZ,
            radius: 1.55 * sScale,
            opacity: 0.62
          });
        }

        // 3b. Low evergreen bough filler bridging the 1.2m-7.8m trunk gap zone for deep fullness
        const fillX = cx + side * (SIDEWALK_OUTER + 2.35 + rand() * 5.8);
        const fillZ = z + (rand() - 0.5) * 1.1;
        if (
          !isInsideLonelyRoadHouseClearing(fillX, fillZ) &&
          clearanceFromSidewalks(fillX, fillZ) >= 1.95 &&
          !hasNearby(lowFillerItems, fillX, fillZ, 2.0 * 2.0) &&
          rand() < 0.82
        ) {
          lowFillerItems.push({
            x: fillX,
            z: fillZ,
            scale: 0.92 + rand() * 0.62,
            rotY: rand() * Math.PI * 2
          });
        }

        // 4. Multi-depth bands of towering Douglas-firs enclosing both sides of the lonely road
        const depthBands = [2.45 + rand() * 3.1, 5.6 + rand() * 5.6, 11.4 + rand() * 8.2];
        for (const bandDist of depthBands) {
          const tx = cx + side * (SIDEWALK_OUTER + bandDist);
          const tz = z + (rand() - 0.5) * 1.15;
          if (
            !isInsideLonelyRoadHouseClearing(tx, tz) &&
            clearanceFromSidewalks(tx, tz) >= 2.05 &&
            !hasNearby(treeItems, tx, tz, 2.25 * 2.25) &&
            rand() < 0.86
          ) {
            const tScale = 0.80 + rand() * 0.74;
            treeItems.push({
              x: tx,
              z: tz,
              scale: tScale,
              rotY: rand() * Math.PI * 2
            });
            if (bandDist < 7.5) {
              staticShadowItems.push({
                x: tx,
                z: tz,
                radius: 2.55 * tScale,
                opacity: 0.74
              });
            }
          }
        }

        // 5. Occasional mossy roadside boulders & fallen logs along the woodland verge
        if (rand() < 0.22) {
          const rx = cx + side * (SIDEWALK_OUTER + 0.65 + rand() * 2.6);
          const rz = z + (rand() - 0.5) * 0.85;
          if (!isInsideLonelyRoadHouseClearing(rx, rz) && clearanceFromSidewalks(rx, rz) >= 0.45) {
            const sc = 0.48 + rand() * 0.75;
            boulderItems.push({
              x: rx,
              z: rz,
              sx: sc * (0.9 + rand() * 0.5),
              sy: sc * (0.65 + rand() * 0.45),
              sz: sc * (0.9 + rand() * 0.5),
              rotY: rand() * Math.PI * 2
            });
          }
        }

        if (rand() < 0.11) {
          const lx = cx + side * (SIDEWALK_OUTER + 2.1 + rand() * 4.6);
          const lz = z + (rand() - 0.5) * 0.85;
          if (!isInsideLonelyRoadHouseClearing(lx, lz) && clearanceFromSidewalks(lx, lz) >= 1.85) {
            logItems.push({
              x: lx,
              z: lz,
              scale: 0.75 + rand() * 0.48,
              rotY: rand() * Math.PI
            });
          }
        }
      }
    }

    // Extra distant conifer rows far behind Bella's rear woodland backdrop for skyline depth
    const farCx = getLonelyRoadCenterX(LONELY_ROAD_Z_MIN + 10);
    for (let row = 0; row < 2; row++) {
      const fz = LONELY_ROAD_Z_MIN + 8 + row * 4.5;
      for (let across = -28; across <= 28; across += 3.4) {
        const tx = farCx + across + (rand() - 0.5) * 1.4;
        const tz = fz + (rand() - 0.5) * 1.6;
        if (!isInsideLonelyRoadHouseClearing(tx, tz) && !hasNearby(treeItems, tx, tz, 2.3 * 2.3)) {
          treeItems.push({
            x: tx,
            z: tz,
            scale: 0.85 + rand() * 0.65,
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
    const rockMat = new THREE.MeshStandardMaterial({
      map: g['rock-map'],
      normalMap: g['rock-nor'],
      normalScale: new THREE.Vector2(1.1, 1.1),
      roughnessMap: g['rock-rough'],
      roughness: 0.88,
      metalness: 0.04
    });

    this._trackWetMat(barkMat, 0.44, 0xbfc7c4);
    this._trackWetMat(firMat, 0.42, 0xcadacb);
    this._trackWetMat(bushMat, 0.40, 0xbcd4c0);
    this._trackWetMat(fernMat, 0.38, 0xbcd4c0);
    this._trackWetMat(rockMat, 0.34, 0xbec8c6);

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
    const sapCrownGeo = createCrossCardGeometry(1.9, 2.6, 4, 1.4, 7.8);
    sapCrownGeo.computeBoundingSphere();
    const lowFillerCrownGeo = createCrossCardGeometry(2.8, 3.6, 5, 1.35, 8.2);
    lowFillerCrownGeo.computeBoundingSphere();

    const bushGeo = createUnderstoryBushGeometry();
    const fernGeo = createFernGeometry();
    const rockGeo = createBoulderGeometry();
    const logGeo = new THREE.CylinderGeometry(0.2, 0.28, 4.4, 8);
    logGeo.rotateZ(Math.PI / 2);
    logGeo.computeBoundingSphere();

    // Soft static ground-contact & canopy shadow disc texture (zero dynamic shadow-map overhead)
    const shCanvas = document.createElement('canvas');
    shCanvas.width = shCanvas.height = 128;
    const shCtx = shCanvas.getContext('2d');
    const shGrad = shCtx.createRadialGradient(64, 64, 4, 64, 64, 62);
    shGrad.addColorStop(0.0, 'rgba(6, 10, 12, 0.78)');
    shGrad.addColorStop(0.42, 'rgba(8, 13, 15, 0.46)');
    shGrad.addColorStop(0.78, 'rgba(9, 15, 17, 0.14)');
    shGrad.addColorStop(1.0, 'rgba(9, 15, 17, 0)');
    shCtx.fillStyle = shGrad;
    shCtx.fillRect(0, 0, 128, 128);
    const staticShadowTex = new THREE.CanvasTexture(shCanvas);
    this._localTextures.push(staticShadowTex);

    const staticShadowGeo = new THREE.PlaneGeometry(2.0, 2.0);
    staticShadowGeo.rotateX(-Math.PI / 2);
    staticShadowGeo.computeBoundingSphere();
    const staticShadowMat = new THREE.MeshBasicMaterial({
      map: staticShadowTex,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      fog: true
    });

    this._disposables.push(
      barkMat, firMat, firDepthMat, bushMat, bushDepthMat, fernMat, rockMat,
      trunkGeo, crownGeo, sapTrunkGeo, sapCrownGeo, lowFillerCrownGeo,
      bushGeo, fernGeo, rockGeo, logGeo, staticShadowGeo, staticShadowMat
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
        const y = getLonelyRoadTerrainHeight(it.x, it.z) - 0.25;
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
        const y = getLonelyRoadTerrainHeight(it.x, it.z) - 0.08;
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

    if (lowFillerItems.length > 0) {
      const lowFillers = new THREE.InstancedMesh(lowFillerCrownGeo, firMat, lowFillerItems.length);
      lowFillers.castShadow = true;
      lowFillers.receiveShadow = true;
      lowFillers.customDepthMaterial = firDepthMat;
      lowFillerItems.forEach((it, i) => {
        const y = getLonelyRoadTerrainHeight(it.x, it.z) - 0.12;
        d.position.set(it.x, y, it.z);
        d.rotation.set(0, it.rotY, 0);
        d.scale.setScalar(it.scale);
        d.updateMatrix();
        lowFillers.setMatrixAt(i, d.matrix);
        col.setHSL(0.28 + (i % 5) * 0.015, 0.22, 0.44 + (i % 4) * 0.05);
        lowFillers.setColorAt(i, col);
      });
      lowFillers.instanceMatrix.needsUpdate = true;
      lowFillers.instanceColor.needsUpdate = true;
      lowFillers.frustumCulled = false;
      this.root.add(lowFillers);
    }

    if (staticShadowItems.length > 0) {
      const staticShadows = new THREE.InstancedMesh(staticShadowGeo, staticShadowMat, staticShadowItems.length);
      staticShadowItems.forEach((it, i) => {
        const y = getLonelyRoadTerrainHeight(it.x, it.z) + 0.03;
        d.position.set(it.x, y, it.z);
        d.rotation.set(0, 0, 0);
        d.scale.set(it.radius, 1, it.radius);
        d.updateMatrix();
        staticShadows.setMatrixAt(i, d.matrix);
      });
      staticShadows.instanceMatrix.needsUpdate = true;
      staticShadows.frustumCulled = false;
      this.root.add(staticShadows);
    }

    if (bushItems.length > 0) {
      const bushes = new THREE.InstancedMesh(bushGeo, bushMat, bushItems.length);
      bushes.castShadow = true;
      bushes.receiveShadow = true;
      bushes.customDepthMaterial = bushDepthMat;
      bushItems.forEach((it, i) => {
        const y = getLonelyRoadTerrainHeight(it.x, it.z) - 0.04;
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
        const y = getLonelyRoadTerrainHeight(it.x, it.z) - 0.02;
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

    if (boulderItems.length > 0) {
      const boulders = new THREE.InstancedMesh(rockGeo, rockMat, boulderItems.length);
      boulders.castShadow = true;
      boulders.receiveShadow = true;
      boulderItems.forEach((it, i) => {
        const y = getLonelyRoadTerrainHeight(it.x, it.z) - 0.08;
        d.position.set(it.x, y, it.z);
        d.rotation.set(0, it.rotY, 0);
        d.scale.set(it.sx, it.sy, it.sz);
        d.updateMatrix();
        boulders.setMatrixAt(i, d.matrix);
        col.setHSL(0.28 + (i % 3) * 0.06, 0.06, 0.72 + (i % 4) * 0.05);
        boulders.setColorAt(i, col);
      });
      boulders.instanceMatrix.needsUpdate = true;
      boulders.instanceColor.needsUpdate = true;
      boulders.frustumCulled = false;
      this.root.add(boulders);
    }

    if (logItems.length > 0) {
      const logs = new THREE.InstancedMesh(logGeo, barkMat, logItems.length);
      logs.castShadow = true;
      logs.receiveShadow = true;
      logItems.forEach((it, i) => {
        const y = getLonelyRoadTerrainHeight(it.x, it.z) + 0.12;
        d.position.set(it.x, y, it.z);
        d.rotation.set(0.05, it.rotY, 0.04);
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
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, size, size);

    // Dense deep background evergreen thicket blocking sky gaps through trunks & lower boughs
    const midWallGrad = ctx.createLinearGradient(0, size * 0.28, 0, size);
    midWallGrad.addColorStop(0.0, 'rgba(13, 24, 23, 0.0)');
    midWallGrad.addColorStop(0.22, 'rgba(11, 21, 22, 0.64)');
    midWallGrad.addColorStop(0.48, 'rgba(8, 16, 18, 0.88)');
    midWallGrad.addColorStop(1.0, 'rgba(6, 12, 14, 0.98)');
    ctx.fillStyle = midWallGrad;
    ctx.fillRect(0, size * 0.28, size, size * 0.72);

    // 9 staggered, overlapping conifer crowns spanning full width seamlessly across wrap boundary
    const trees = [
      { cx: 18, top: 44, w: 92 },
      { cx: 74, top: 22, w: 108 },
      { cx: 132, top: 56, w: 96 },
      { cx: 192, top: 18, w: 112 },
      { cx: 252, top: 48, w: 98 },
      { cx: 312, top: 26, w: 106 },
      { cx: 372, top: 52, w: 94 },
      { cx: 432, top: 20, w: 110 },
      { cx: 488, top: 42, w: 96 }
    ];

    for (const tr of trees) {
      for (const offset of [0, -size, size]) {
        const cx = tr.cx + offset;
        const trunkGrad = ctx.createLinearGradient(0, tr.top + 28, 0, size);
        trunkGrad.addColorStop(0, 'rgba(12, 22, 24, 0.76)');
        trunkGrad.addColorStop(1, 'rgba(6, 12, 14, 0.98)');
        ctx.fillStyle = trunkGrad;
        ctx.fillRect(cx - 6, tr.top + 24, 12, size - tr.top - 24);

        const tiers = 11;
        for (let t = 0; t < tiers; t++) {
          const frac = t / (tiers - 1);
          const yTop = tr.top + frac * (size - tr.top - 36);
          const tierH = 44 + frac * 28;
          const halfW = (0.24 + frac * 0.76) * tr.w * 0.64;
          const alpha = 0.70 + frac * 0.26;
          ctx.fillStyle = `rgba(10, 19, 20, ${alpha.toFixed(2)})`;
          ctx.beginPath();
          ctx.moveTo(cx, yTop);
          ctx.lineTo(cx - halfW, yTop + tierH);
          ctx.lineTo(cx + halfW, yTop + tierH);
          ctx.closePath();
          ctx.fill();
        }
      }
    }

    // Feathered soft upper canopy edge so treetops melt gently into mist
    ctx.globalCompositeOperation = 'destination-in';
    const topFade = ctx.createLinearGradient(0, 0, 0, size);
    topFade.addColorStop(0.0, 'rgba(255,255,255,0)');
    topFade.addColorStop(0.14, 'rgba(255,255,255,0.78)');
    topFade.addColorStop(0.36, 'rgba(255,255,255,1)');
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
    const rand = createSeededRandom(83197);
    const silTex = this.createTreeSilhouetteTexture();

    const mood = MOOD_PRESETS[this.initialMood] || MOOD_PRESETS.twilight;
    const baseTint = new THREE.Color(0xffffff);
    baseTint.lerp(new THREE.Color(mood.fog), 0.22);

    // 1. Angled close-mid conifer shadow cards tucked right inside the roadside woods (zero edge-on gaps)
    const cardGeo = new THREE.PlaneGeometry(8.5, 22);
    cardGeo.translate(0, 10.2, 0);
    cardGeo.computeBoundingSphere();

    const cardMat = new THREE.MeshBasicMaterial({
      map: silTex,
      transparent: true,
      alphaTest: 0.14,
      opacity: 0.90,
      depthWrite: true,
      side: THREE.DoubleSide,
      fog: true,
      color: baseTint.clone()
    });
    this._silhouetteMats.push(cardMat);
    this._disposables.push(cardGeo, cardMat);

    const cardItems = [];
    let cardStep = 0;
    for (let z = LONELY_ROAD_START_Z + 12; z >= LONELY_ROAD_RIBBON_END_Z + 2.0; z -= 2.0) {
      const cx = getLonelyRoadCenterX(z);
      cardStep++;
      for (const side of [-1, 1]) {
        const dist = SIDEWALK_OUTER + 5.0 + rand() * 7.2;
        const sx = cx + side * dist;
        const sz = z + (rand() - 0.5) * 1.2;
        if (isInsideLonelyRoadHouseClearing(sx, sz, 1.5)) continue;
        const sc = 0.88 + rand() * 0.45;
        const baseYaw = side < 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
        const diagTilt = (cardStep % 2 === 0 ? 0.58 : -0.52) + (rand() - 0.5) * 0.35;
        cardItems.push({
          x: sx,
          z: sz,
          scaleX: sc,
          scaleY: sc * (0.92 + rand() * 0.28),
          rotY: baseYaw + diagTilt
        });
      }
    }

    if (cardItems.length > 0) {
      const shadowCards = new THREE.InstancedMesh(cardGeo, cardMat, cardItems.length);
      const d = this._dummy;
      cardItems.forEach((it, i) => {
        const y = getLonelyRoadTerrainHeight(it.x, it.z) - 1.2;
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

    // 2. Dual continuous forest curtains stopping right as the road opens into Bella's yard clearing
    const curtainMat = new THREE.MeshBasicMaterial({
      map: silTex,
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: true,
      color: baseTint.clone()
    });
    const nearCurtainMat = new THREE.MeshBasicMaterial({
      map: silTex,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: true,
      color: baseTint.clone()
    });
    this._silhouetteMats.push(curtainMat, nearCurtainMat);
    this._disposables.push(curtainMat, nearCurtainMat);

    const zStart = LONELY_ROAD_Z_MAX;
    const zEnd = LONELY_ROAD_RIBBON_END_Z + 1.8;
    const segs = 60;
    const curtainHeight = 25;

    const curtainLayers = [
      { lateralOffset: 7.8, mat: nearCurtainMat, uvRepeat: 12.0, height: 21 },
      { lateralOffset: 16.8, mat: curtainMat, uvRepeat: 10.0, height: curtainHeight }
    ];

    for (const layer of curtainLayers) {
      for (const side of [-1, 1]) {
        const positions = [];
        const uvs = [];
        const indices = [];

        for (let i = 0; i <= segs; i++) {
          const t = i / segs;
          const wz = zStart + (zEnd - zStart) * t;
          const cx = getLonelyRoadCenterX(wz);
          const wx = cx + side * (SIDEWALK_OUTER + layer.lateralOffset);
          const wy = getLonelyRoadTerrainHeight(wx, wz) - 2.2;

          positions.push(wx, wy, wz);
          positions.push(wx, wy + layer.height, wz);

          const u = t * layer.uvRepeat + (side < 0 ? 0.37 : 0);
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

        const curtainMesh = new THREE.Mesh(cGeo, layer.mat);
        curtainMesh.frustumCulled = false;
        this.root.add(curtainMesh);
        this._disposables.push(cGeo);
      }
    }
  }

  buildAtmosphere() {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    const ctx = canvas.getContext('2d');
    const h = 128;
    const grad = ctx.createRadialGradient(h, h, 4, h, h, h * 0.9);
    grad.addColorStop(0, 'rgba(182,199,197,0.28)');
    grad.addColorStop(0.32, 'rgba(162,182,180,0.15)');
    grad.addColorStop(0.65, 'rgba(136,156,156,0.05)');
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

    // Soft drifting mist ribbons hovering low along the lonely wet road corridor
    for (let i = 0; i < 24; i++) {
      const m = new THREE.Mesh(mg, this.mistMat);
      const z = LONELY_ROAD_START_Z - (i / 24) * 116 + (Math.random() - 0.5) * 2.5;
      const side = i % 2 === 0 ? 1 : -1;
      const x = getLonelyRoadCenterX(z) + side * (1.2 + Math.random() * 8.5);
      const baseY = getLonelyRoadElevation(z) + 0.85 + Math.random() * 1.9;
      m.position.set(x, baseY - (rainInt > 0 ? 0.35 : 0), z);
      m.scale.set(0.88 + Math.random() * 0.58, 0.78 + Math.random() * 0.5, 1);
      m.userData = { baseX: x, baseY, phase: Math.random() * Math.PI * 2 };
      this.root.add(m);
      this.mistPlanes.push(m);
    }

    // Side-banked fog wisps nestled among the flanking trees
    for (let i = 0; i < 30; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const z = LONELY_ROAD_START_Z + 4 - (i / 30) * 120;
      const x = getLonelyRoadCenterX(z) + side * (SIDEWALK_OUTER + 5.5 + (i % 3) * 3.4);
      const baseY = getLonelyRoadTerrainHeight(x, z) + 1.45 + (i % 4) * 1.1;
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

    if (this.houseModelGroup && playerPos) {
      const dx = playerPos.x - LONELY_ROAD_YARD_ORIGIN.x;
      const dz = playerPos.z - LONELY_ROAD_YARD_ORIGIN.z;
      this.houseModelGroup.visible = dx * dx + dz * dz < 115 * 115;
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
    const groundDrop = rainInt > 0 ? 0.35 : 0;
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
    if (this.porchLight) {
      const isWarmOvercast = mood && mood.key === 'overcast';
      this.porchLight.intensity = isWarmOvercast ? 0.28 : 0.46;
    }
    if (this._silhouetteMats.length > 0 && mood && mood.fog !== undefined) {
      const fogColor = new THREE.Color(mood.fog);
      for (const mat of this._silhouetteMats) {
        if (!mat || !mat.color) continue;
        if (mat.userData && mat.userData.baseHex !== undefined) {
          const blend = typeof mat.userData.fogBlend === 'number' ? mat.userData.fogBlend : 0.45;
          mat.color.setHex(mat.userData.baseHex).lerp(fogColor, blend);
        } else {
          mat.color.setHex(0xffffff).lerp(fogColor, 0.28);
        }
      }
    }
  }
}
