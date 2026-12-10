import { MOOD_PRESETS } from '../../config/moods.js';
import { SIMULATION_DEFAULTS } from '../../config/settings.js';
import { ENV_STATE } from '../../world/JourneyRegistry.js';
import { createRainSystem, updateRainSystem } from '../Atmosphere.js';
import { createCrossCardGeometry, getCrownTextures } from '../Vegetation.js';
import { DOWNHILL_ARCH_S } from '../journeys/DownhillPathSpec.js';
import { preloadLaPushTextures } from './LaPushAssets.js';
import { LaPushNavigation } from './LaPushNavigation.js';
import {
  getLaPushBeachWidth,
  getLaPushForestDepth,
  getLaPushForestEdgeX,
  getLaPushOverlookRampInfluence,
  getLaPushRockZoneDensity,
  getLaPushShorelineX,
  getLaPushTerrainHeight,
  getLaPushWaveScallop,
  LA_PUSH_COVE_HALF_SPAN_Z,
  LA_PUSH_ENTRY_SPAWN,
  LA_PUSH_RETURN_CORRIDOR,
  LA_PUSH_TERRAIN_X_MAX,
  LA_PUSH_TERRAIN_X_MIN,
  LA_PUSH_TERRAIN_Z_MAX,
  LA_PUSH_TERRAIN_Z_MIN,
  smoothstep
} from './LaPushSpec.js';

const THREE = window.THREE;

function createSeededRandom(seed = 84127) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function createCrossTuftGeometry(width, height, quads = 3) {
  const pos = [];
  const nor = [];
  const uv = [];

  for (let q = 0; q < quads; q++) {
    const ang = (q / quads) * Math.PI;
    const plane = new THREE.PlaneGeometry(width, height, 1, 1);
    plane.translate(0, height * 0.48, 0);

    const pAttr = plane.attributes.position;
    const tilt = (q % 2 === 0 ? 1 : -1) * 0.16;
    const cosT = Math.cos(tilt);
    const sinT = Math.sin(tilt);
    const cosA = Math.cos(ang);
    const sinA = Math.sin(ang);

    for (let i = 0; i < pAttr.count; i++) {
      const lx = pAttr.getX(i);
      const ly = pAttr.getY(i);
      const ty = ly * cosT;
      const tz = ly * sinT;
      pAttr.setXYZ(i, lx * cosA - tz * sinA, ty, lx * sinA + tz * cosA);
    }

    const uAttr = plane.attributes.uv;
    if (q % 2 === 1) {
      for (let i = 0; i < uAttr.count; i++) {
        uAttr.setX(i, 1 - uAttr.getX(i));
      }
    }

    plane.computeVertexNormals();
    const np = plane.index ? plane.toNonIndexed() : plane;
    pos.push(...np.attributes.position.array);
    nor.push(...np.attributes.normal.array);
    uv.push(...np.attributes.uv.array);
    plane.dispose();
    if (np !== plane) np.dispose();
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  out.computeBoundingSphere();
  return out;
}

function createShrubClusterGeometry() {
  const pos = [];
  const nor = [];
  const uv = [];
  const quads = 5;

  for (let q = 0; q < quads; q++) {
    const ang = (q / quads) * Math.PI * 2 + 0.25;
    const tilt = q < 3 ? 0.34 : 0.72;
    const w = q < 3 ? 1.85 : 2.05;
    const h = q < 3 ? 1.65 : 1.32;
    const plane = new THREE.PlaneGeometry(w, h, 1, 1);
    plane.translate(0, h * 0.44, 0);

    const p = plane.attributes.position;
    const cosT = Math.cos(tilt);
    const sinT = Math.sin(tilt);
    const cosA = Math.cos(ang);
    const sinA = Math.sin(ang);

    for (let i = 0; i < p.count; i++) {
      const lx = p.getX(i);
      const ly = p.getY(i);
      const ty = ly * cosT;
      const tz = ly * sinT + 0.05;
      p.setXYZ(i, lx * cosA - tz * sinA, ty - 0.04, lx * sinA + tz * cosA);
    }

    const u = plane.attributes.uv;
    if (q % 2 === 1) {
      for (let i = 0; i < u.array.length; i += 2) {
        u.array[i] = 1 - u.array[i];
      }
    }

    plane.computeVertexNormals();
    const np = plane.index ? plane.toNonIndexed() : plane;
    pos.push(...np.attributes.position.array);
    nor.push(...np.attributes.normal.array);
    uv.push(...np.attributes.uv.array);
    plane.dispose();
    if (np !== plane) np.dispose();
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeBoundingSphere();
  return g;
}

function createMossRockGeometry() {
  const geo = new THREE.IcosahedronGeometry(0.62, 1);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const len = Math.hypot(vx, vy, vz) || 1;
    const nx = vx / len;
    const ny = vy / len;
    const nz = vz / len;
    const ridge = Math.sin(nx * 4.6 + ny * 3.1) * Math.cos(nz * 4.2 - nx * 2.2) * 0.20;
    const radial = 1.0 + ridge;
    let py = vy * radial * 0.64;
    if (py < -0.22) py = -0.22 + (py + 0.22) * 0.24;
    pos.setXYZ(i, vx * radial, py, vz * radial);
  }
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

function createCoastalBoulderGeometry(seedOffset = 0) {
  const geo = new THREE.IcosahedronGeometry(0.68, 1);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const len = Math.hypot(vx, vy, vz) || 1;
    const nx = vx / len;
    const ny = vy / len;
    const nz = vz / len;
    const strata = Math.sin(nx * 5.2 + ny * 3.8 + seedOffset) * Math.cos(nz * 4.7 - nx * 2.5) * 0.22;
    const crag = Math.sin(nx * 9.4 - nz * 7.2) * 0.11;
    const radial = 1.0 + strata + crag;
    let py = vy * radial * 0.68;
    if (py < -0.24) py = -0.24 + (py + 0.24) * 0.28;
    pos.setXYZ(i, vx * radial, py, vz * radial);
  }
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

function createDriftwoodTrunkGeometry() {
  // Gnarled tapered driftwood trunk along X axis with subtle organic bend & flared root butt
  const geo = new THREE.CylinderGeometry(0.11, 0.24, 4.6, 8, 8);
  geo.rotateZ(Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    const u = (x + 2.3) / 4.6; // 0 (thick butt) .. 1 (tapered tip)
    const bendY = Math.sin(u * Math.PI) * 0.08 + (u < 0.12 ? (0.12 - u) * 0.35 : 0);
    const bendZ = Math.sin(u * Math.PI * 1.4 + 0.5) * 0.14;
    const rib = 1.0 + Math.sin(Math.atan2(y, z) * 5.0 + x * 1.8) * 0.08;
    y = y * rib + bendY;
    z = z * rib + bendZ;
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

function createSeaStackGeometry() {
  const geo = new THREE.IcosahedronGeometry(1.0, 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const len = Math.hypot(vx, vy, vz) || 1;
    const nx = vx / len;
    const ny = vy / len;
    const nz = vz / len;

    // Tall craggy coastal sea stack: broad weathered pedestal tapering into jagged summit pinnacles
    const heightNorm = (ny + 1.0) * 0.5; // 0 bottom .. 1 summit
    const taper = THREE.MathUtils.lerp(1.22, 0.44, Math.pow(heightNorm, 1.15));
    const ridge = Math.sin(nx * 5.8 + nz * 4.4) * 0.16 + Math.cos(ny * 8.2 - nx * 4.1) * 0.11;
    const strata = Math.sin(ny * 14.0) * 0.05;
    const radial = taper * (1.0 + ridge + strata);

    let py = vy * 1.15;
    if (py < -0.55) py = -0.55 + (py + 0.55) * 0.25;
    pos.setXYZ(i, vx * radial, py, vz * radial * 0.88);
  }
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

export class LaPushEnvironment {
  constructor(scene, renderer, textures, initialMood = SIMULATION_DEFAULTS.currentMood) {
    this.id = 'la-push';
    this.title = 'La Push Coastal Cove';
    this.scene = scene;
    this.renderer = renderer;
    this.textures = textures || {};
    this.initialMood = initialMood;
    this.state = ENV_STATE.UNINITIALIZED;

    this.root = new THREE.Group();
    this.root.name = 'LaPushEnvironment';
    this.root.visible = false;

    // Three-phase modular hierarchy under one root coordinate frame:
    // Phase 1 active: vegetationGroup
    // Phase 2 active: beachGroup
    // Phase 3 active: waterGroup (ocean surf, offshore sea stack & overcast sky horizon)
    this.vegetationGroup = new THREE.Group();
    this.vegetationGroup.name = 'LaPushVegetationPhase1';
    this.beachGroup = new THREE.Group();
    this.beachGroup.name = 'LaPushBeachPhase2';
    this.waterGroup = new THREE.Group();
    this.waterGroup.name = 'LaPushOceanPhase3';
    this.root.add(this.vegetationGroup, this.beachGroup, this.waterGroup);

    this.navigation = new LaPushNavigation();
    this.windUniforms = [];
    this.mistMat = null;
    this._lowerMistMat = null;
    this.mistPlanes = [];
    this.rain = null;
    this._fernMesh = null;
    this._shrubMesh = null;
    this._fernHighCount = 0;
    this._shrubHighCount = 0;
    this._silhouetteMats = [];
    this._wettableMats = [];
    this._beachWetUniform = null;
    this._returnGlowMat = null;
    this._beachObstacles = [];
    this._waterFoamRocks = [];
    this._oceanUniforms = null;
    this._skyUniforms = null;
    this._skyDome = null;

    this._dummy = new THREE.Object3D();
    this._disposables = [];
    this._localTextures = [];
  }

  static async preload(renderer, sharedTextures, onProgress) {
    return preloadLaPushTextures(renderer, sharedTextures, onProgress);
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

  _resolveMoodKey(mood) {
    if (!mood) return this.initialMood || 'twilight';
    if (typeof mood === 'string') return MOOD_PRESETS[mood] ? mood : 'twilight';
    if (mood.key && MOOD_PRESETS[mood.key]) return mood.key;
    if (mood.rainIntensity > 0 || mood.sky === 0x243137) return 'dawn';
    if (mood.newMoonStrength > 0 || mood.sky === 0x8f887a) return 'overcast';
    return 'twilight';
  }

  getVisualSettings(moodKey) {
    const key = this._resolveMoodKey(moodKey);
    if (key === 'dawn') {
      return {
        sky: 0x455159,
        fog: 0x525e66,
        fogDensity: 0.0132,
        dirColor: 0xc2cfd6,
        dirIntensity: 0.72,
        hemiSky: 0x6f808a,
        hemiGround: 0x161f1b,
        hemiIntensity: 0.78,
        mistOpacity: 0.36,
        mistColor: 0xaab8bf,
        cameraFar: 245,
        bloomStrength: 0.06,
        godRaysExposure: 0.025,
        godRaysTint: [0.76, 0.85, 0.88],
        gradeStrength: 0.56,
        newMoonStrength: 0.0,
        twilightStrength: 0.0,
        grainAmount: 0.013,
        wetness: true,
        rainIntensity: 0.88,
        oceanDeep: 0x12191d,
        oceanShallow: 0x243036,
        oceanSkyReflect: 0x6f7e86,
        oceanSun: 0xa9b8c0,
        oceanFoam: 0xc9d3d6,
        waveAmp: 1.24,
        skyTop: 0x3b474f,
        skyHorizon: 0x5b676f,
        skyGlow: 0x7d8d95
      };
    }
    if (key === 'overcast') {
      return {
        sky: 0x8e8a80,
        fog: 0x898479,
        fogDensity: 0.0098,
        dirColor: 0xf2e1c7,
        dirIntensity: 1.05,
        hemiSky: 0xc8c0b2,
        hemiGround: 0x332c22,
        hemiIntensity: 0.88,
        mistOpacity: 0.24,
        mistColor: 0xcfc8ba,
        cameraFar: 245,
        bloomStrength: 0.08,
        godRaysExposure: 0.055,
        godRaysTint: [0.96, 0.90, 0.78],
        gradeStrength: 0.0,
        newMoonStrength: 0.88,
        twilightStrength: 0.0,
        grainAmount: 0.014,
        wetness: false,
        rainIntensity: 0.0,
        oceanDeep: 0x21272b,
        oceanShallow: 0x3d4344,
        oceanSkyReflect: 0xbcb5a8,
        oceanSun: 0xede0c9,
        oceanFoam: 0xdfd9ce,
        waveAmp: 0.94,
        skyTop: 0x75726a,
        skyHorizon: 0x9b958a,
        skyGlow: 0xd9cbb5
      };
    }
    // Default 'twilight' mood: overcast cool Pacific Northwest misty slate-teal
    return {
      sky: 0x3b4d51,
      fog: 0x4b5f62,
      fogDensity: 0.0124,
      dirColor: 0xc0d5d4,
      dirIntensity: 0.82,
      hemiSky: 0x7b9898,
      hemiGround: 0x16241c,
      hemiIntensity: 0.84,
      mistOpacity: 0.33,
      mistColor: 0x9ab5b5,
      cameraFar: 245,
      bloomStrength: 0.07,
      godRaysExposure: 0.04,
      godRaysTint: [0.72, 0.88, 0.90],
      gradeStrength: 0.0,
      newMoonStrength: 0.0,
      twilightStrength: 0.88,
      grainAmount: 0.013,
      wetness: false,
      rainIntensity: 0.0,
      oceanDeep: 0x132227,
      oceanShallow: 0x283e43,
      oceanSkyReflect: 0x7b9698,
      oceanSun: 0xb6cccb,
      oceanFoam: 0xd1dcda,
      waveAmp: 1.0,
      skyTop: 0x36484c,
      skyHorizon: 0x576b6e,
      skyGlow: 0x8da4a6
    };
  }

  init() {
    if (this.state !== ENV_STATE.UNINITIALIZED) return;
    if (!this.root.parent) {
      this.scene.add(this.root);
    }
    this.root.visible = false;

    this.buildForestTerrain();
    this.buildBeachTerrain();
    this.buildShorelineRocksAndDriftwood();
    this.buildForestWall();
    this.buildOffshoreSeaStack();
    this.buildOceanWater();
    this.buildOvercastSkyDome();
    this.buildAtmosphere();

    this.navigation.setObstacles(this._beachObstacles);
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
    [
      'lapush-forest-composite', 'lapush-floor-map', 'lapush-floor-nor', 'lapush-floor-rough',
      'lapush-rock-map', 'lapush-rock-nor', 'lapush-rock-rough',
      'lapush-bark-map', 'lapush-bark-nor',
      'lapush-sand-map', 'lapush-sand-nor', 'lapush-sand-rough', 'lapush-driftwood-map'
    ].forEach((k) => {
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
    while (this.vegetationGroup.children.length > 0) {
      this.vegetationGroup.remove(this.vegetationGroup.children[0]);
    }
    while (this.beachGroup.children.length > 0) {
      this.beachGroup.remove(this.beachGroup.children[0]);
    }
    while (this.waterGroup.children.length > 0) {
      this.waterGroup.remove(this.waterGroup.children[0]);
    }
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
    this._wettableMats = [];
    this._beachWetUniform = null;
    this._beachObstacles = [];
    this._waterFoamRocks = [];
    this._oceanUniforms = null;
    this._skyUniforms = null;
    this._skyDome = null;
    this.windUniforms = [];
    this.mistPlanes = [];
    this.mistMat = null;
    this._lowerMistMat = null;
    this.rain = null;
    this._fernMesh = null;
    this._shrubMesh = null;
    this._returnGlowMat = null;
    this.root.visible = false;
    this.state = ENV_STATE.UNINITIALIZED;
  }

  getNavigation() {
    return this.navigation;
  }

  getTerrainHeight(x, z) {
    return getLaPushTerrainHeight(x, z);
  }

  getEntrySpawn(entry = null) {
    if (entry && entry.x !== undefined && entry.z !== undefined) {
      const y = getLaPushTerrainHeight(entry.x, entry.z) + SIMULATION_DEFAULTS.playerHeight;
      const lookX = entry.lookX ?? LA_PUSH_ENTRY_SPAWN.lookX;
      const lookZ = entry.lookZ ?? LA_PUSH_ENTRY_SPAWN.lookZ;
      const lookY = entry.lookY ?? LA_PUSH_ENTRY_SPAWN.lookY;
      const dx = lookX - entry.x;
      const dz = lookZ - entry.z;
      const horiz = Math.hypot(dx, dz) || 1;
      const yaw = Math.atan2(-dx, -dz);
      const pitch = Math.max(-0.28, Math.min(0.12, Math.atan2(lookY - y, horiz) * 0.65));
      return {
        position: { x: entry.x, y, z: entry.z },
        yaw,
        pitch
      };
    }

    const sx = LA_PUSH_ENTRY_SPAWN.x;
    const sz = LA_PUSH_ENTRY_SPAWN.z;
    const sy = getLaPushTerrainHeight(sx, sz) + SIMULATION_DEFAULTS.playerHeight;
    const dx = LA_PUSH_ENTRY_SPAWN.lookX - sx;
    const dz = LA_PUSH_ENTRY_SPAWN.lookZ - sz;
    const horiz = Math.hypot(dx, dz) || 1;
    const yaw = Math.atan2(-dx, -dz);
    const pitch = Math.max(-0.22, Math.min(0.06, Math.atan2(LA_PUSH_ENTRY_SPAWN.lookY - sy, horiz) * 0.65));

    return {
      position: { x: sx, y: sy, z: sz },
      yaw,
      pitch
    };
  }

  checkPortalTrigger(playerPos) {
    if (!playerPos) return null;
    const dist = Math.hypot(
      playerPos.x - LA_PUSH_RETURN_CORRIDOR.triggerX,
      playerPos.z - LA_PUSH_RETURN_CORRIDOR.triggerZ
    );
    if (dist <= LA_PUSH_RETURN_CORRIDOR.triggerRadius) {
      return {
        targetId: 'downhill-path',
        entryPoint: 'return',
        entry: {
          s: DOWNHILL_ARCH_S - 3.6,
          lookS: DOWNHILL_ARCH_S - 11.5
        }
      };
    }
    return null;
  }

  injectWind(material, heightDiv = 1.0, strength = 0.085) {
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = { value: 0 };
      shader.uniforms.uWindDir = { value: new THREE.Vector2(0.82, 0.34) };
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
        float t = uTime * 0.85;
        float wave = sin(dot(worldXZ, uWindDir) * 1.1 + t) * 0.6
                   + sin(dot(worldXZ, uWindDir * 2.4) + t * 1.55) * 0.22;
        transformed.x += uWindDir.x * wave * pow(windHeight, 1.75) * ${strength.toFixed(3)};
        transformed.z += uWindDir.y * wave * pow(windHeight, 1.75) * ${strength.toFixed(3)};
        `
      );
    };
  }

  buildForestTerrain() {
    const g = this.textures;
    const xMin = LA_PUSH_TERRAIN_X_MIN;
    const xMax = LA_PUSH_TERRAIN_X_MAX;
    const zMin = LA_PUSH_TERRAIN_Z_MIN;
    const zMax = LA_PUSH_TERRAIN_Z_MAX;
    const segsX = 96;
    const segsZ = 112;

    const positions = [];
    const uvs = [];
    const colors = [];
    const indices = [];

    for (let iz = 0; iz <= segsZ; iz++) {
      const tz = iz / segsZ;
      const wz = zMin + (zMax - zMin) * tz;

      for (let ix = 0; ix <= segsX; ix++) {
        const tx = ix / segsX;
        const wx = xMin + (xMax - xMin) * tx;
        const forestDepth = getLaPushForestDepth(wx, wz);
        const { corridorMask } = getLaPushOverlookRampInfluence(wx, wz);

        // Keep exact spec height across the forest wall and overlook ramp; tuck forest mesh gently below the sculpted beach sand
        const rawY = getLaPushTerrainHeight(wx, wz);
        const beachDropMask = smoothstep(-forestDepth, 0.3, 1.8) * (1.0 - smoothstep(corridorMask, 0.14, 0.45));
        const wy = rawY - beachDropMask * 0.45;

        positions.push(wx, wy, wz);
        uvs.push(wx * 0.16, wz * 0.16);

        const deepForest = smoothstep(forestDepth, 0.2, 7.5);
        const bankRim = smoothstep(forestDepth, -0.6, 1.8);
        const trailMask = smoothstep(corridorMask, 0.25, 0.85);
        const mossTone = 0.5 + 0.5 * Math.sin(wx * 0.31 + wz * 0.27);

        let cr = THREE.MathUtils.lerp(0.32, 0.14, deepForest);
        let cg = THREE.MathUtils.lerp(0.35, 0.19 + mossTone * 0.04, deepForest);
        let cb = THREE.MathUtils.lerp(0.28, 0.13, deepForest);

        // Dark needle-rich forest bank edge transitioning into the overlook
        cr = THREE.MathUtils.lerp(cr, 0.22, bankRim * 0.35);
        cg = THREE.MathUtils.lerp(cg, 0.26, bankRim * 0.35);
        cb = THREE.MathUtils.lerp(cb, 0.19, bankRim * 0.35);

        // Worn damp earth & needle trail on the flank overlook + return path
        cr = THREE.MathUtils.lerp(cr, 0.36, trailMask * 0.72);
        cg = THREE.MathUtils.lerp(cg, 0.33, trailMask * 0.72);
        cb = THREE.MathUtils.lerp(cb, 0.26, trailMask * 0.72);

        colors.push(cr, cg, cb);

        if (iz > 0 && ix > 0) {
          const row = segsX + 1;
          const a = (iz - 1) * row + (ix - 1);
          const b = a + 1;
          const c = iz * row + (ix - 1);
          const d = c + 1;
          indices.push(a, c, b, b, c, d);
        }
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    geo.computeBoundingSphere();

    const mat = new THREE.MeshStandardMaterial({
      map: g['lapush-forest-composite'] || g['lapush-floor-map'] || g['ground-map'] || null,
      normalMap: g['lapush-floor-nor'] || g['ground-nor'] || null,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: g['lapush-floor-rough'] || g['ground-rough'] || null,
      roughness: 0.94,
      metalness: 0.02,
      vertexColors: true,
      color: 0xc8cfc5
    });

    const terrainMesh = new THREE.Mesh(geo, mat);
    terrainMesh.receiveShadow = true;
    terrainMesh.frustumCulled = false;
    this.vegetationGroup.add(terrainMesh);
    this._trackWetMat(mat, 0.42, 0xb2beb9);
    this._disposables.push(geo, mat);
  }

  buildBeachTerrain() {
    const g = this.textures;
    const segsZ = 128;
    const segsU = 38;
    const zStart = -LA_PUSH_COVE_HALF_SPAN_Z - 6.0;
    const zEnd = LA_PUSH_COVE_HALF_SPAN_Z + 6.0;

    const positions = [];
    const uvs = [];
    const colors = [];
    const wetness = [];
    const indices = [];

    for (let iz = 0; iz <= segsZ; iz++) {
      const tz = iz / segsZ;
      const wz = zStart + (zEnd - zStart) * tz;
      const fEdgeX = getLaPushForestEdgeX(wz) - 2.4;
      const shoreX = getLaPushShorelineX(wz);
      const xEnd = shoreX + 18.0; // Extend smoothly under the future waterline into shallow seabed
      const waveOffset = getLaPushWaveScallop(wz);

      for (let iu = 0; iu <= segsU; iu++) {
        const tu = iu / segsU;
        const wx = fEdgeX + (xEnd - fEdgeX) * tu;
        const { corridorMask } = getLaPushOverlookRampInfluence(wx, wz);

        // Tuck beach sand quietly under forest-rim earth and the elevated overlook trail
        const tuckForest = smoothstep(getLaPushForestEdgeX(wz) - wx, 0.25, 2.1);
        const tuckOverlook = smoothstep(corridorMask, 0.25, 0.72);
        const wy = getLaPushTerrainHeight(wx, wz) + 0.008 - tuckForest * 0.24 - tuckOverlook * 0.16;

        positions.push(wx, wy, wz);
        uvs.push(wx * 0.34, wz * 0.34);

        // Compute organic dry -> damp -> glossy wet shoreline sand transition
        const distFromWater = shoreX + waveOffset - wx; // >0 up beach, <=0 submerged
        const wetMask = 1.0 - smoothstep(distFromWater, 1.1, 5.4);
        const forestBlend = 1.0 - smoothstep(wx - getLaPushForestEdgeX(wz), -0.4, 2.8);
        const mottle = 0.5 + 0.5 * Math.sin(wx * 0.42 + wz * 0.31) * Math.cos(wx * 0.29 - wz * 0.47);

        // Muted Pacific Northwest grey-brown sand (cool charcoal-slate near waterline)
        let cr = THREE.MathUtils.lerp(0.68, 0.54, mottle * 0.55);
        let cg = THREE.MathUtils.lerp(0.66, 0.52, mottle * 0.55);
        let cb = THREE.MathUtils.lerp(0.61, 0.48, mottle * 0.55);

        // Darker humus-mixed sand near the forest shrubs/ferns
        cr = THREE.MathUtils.lerp(cr, 0.34, forestBlend * 0.72);
        cg = THREE.MathUtils.lerp(cg, 0.33, forestBlend * 0.72);
        cb = THREE.MathUtils.lerp(cb, 0.28, forestBlend * 0.72);

        // Darker, cooler wet sand along the foreshore wave zone
        cr = THREE.MathUtils.lerp(cr, 0.30, wetMask * 0.85);
        cg = THREE.MathUtils.lerp(cg, 0.32, wetMask * 0.85);
        cb = THREE.MathUtils.lerp(cb, 0.33, wetMask * 0.85);

        colors.push(cr, cg, cb);
        wetness.push(wetMask);

        if (iz > 0 && iu > 0) {
          const row = segsU + 1;
          const a = (iz - 1) * row + (iu - 1);
          const b = a + 1;
          const c = iz * row + (iu - 1);
          const d = c + 1;
          indices.push(a, c, b, b, c, d);
        }
      }
    }

    const beachGeo = new THREE.BufferGeometry();
    beachGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    beachGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    beachGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    beachGeo.setAttribute('aWetness', new THREE.Float32BufferAttribute(wetness, 1));
    beachGeo.setIndex(indices);
    beachGeo.computeVertexNormals();
    beachGeo.computeBoundingSphere();

    const visual = this.getVisualSettings(this.initialMood);
    const wetUniform = { value: visual.wetness ? 0.55 : 0.0 };
    this._beachWetUniform = wetUniform;

    const beachMat = new THREE.MeshStandardMaterial({
      map: g['lapush-sand-map'] || g['lapush-floor-map'] || null,
      normalMap: g['lapush-sand-nor'] || g['lapush-floor-nor'] || null,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: g['lapush-sand-rough'] || g['lapush-floor-rough'] || null,
      roughness: 0.92,
      metalness: 0.03,
      vertexColors: true,
      color: 0xd8d5ce
    });

    beachMat.onBeforeCompile = (shader) => {
      shader.uniforms.uGlobalWet = wetUniform;
      shader.vertexShader = `
        attribute float aWetness;
        varying float vBeachWet;
      ` + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        vBeachWet = aWetness;
        `
      );
      shader.fragmentShader = `
        uniform float uGlobalWet;
        varying float vBeachWet;
      ` + shader.fragmentShader;
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <roughnessmap_fragment>',
        `
        #include <roughnessmap_fragment>
        float combinedWet = clamp(max(vBeachWet, uGlobalWet * 0.68), 0.0, 1.0);
        roughnessFactor = mix(roughnessFactor, 0.18, combinedWet * 0.88);
        `
      );
    };

    const beachMesh = new THREE.Mesh(beachGeo, beachMat);
    beachMesh.receiveShadow = true;
    beachMesh.frustumCulled = false;
    this.beachGroup.add(beachMesh);
    this._trackWetMat(beachMat, 0.52, 0xbec2c4);
    this._disposables.push(beachGeo, beachMat);
  }

  buildShorelineRocksAndDriftwood() {
    const rand = createSeededRandom(59417);
    const g = this.textures;
    const d = this._dummy;
    const col = new THREE.Color();

    this._beachObstacles = [];
    this._waterFoamRocks = [];

    const isOnOverlookPath = (x, z, pad = 0.35) => {
      const { corridorMask } = getLaPushOverlookRampInfluence(x, z);
      return corridorMask > pad;
    };

    // 1. Irregular dark coastal boulders & headland outcrops along the shoreline & rocky pockets
    const boulderItems = [];
    let tries = 0;
    while (boulderItems.length < 96 && tries < 2400) {
      tries++;
      const z = -LA_PUSH_COVE_HALF_SPAN_Z - 2.0 + rand() * (LA_PUSH_COVE_HALF_SPAN_Z * 2 + 4.0);
      const zoneProb = getLaPushRockZoneDensity(z);
      if (rand() > zoneProb) continue;

      const shoreX = getLaPushShorelineX(z) + getLaPushWaveScallop(z);
      const beachW = getLaPushBeachWidth(z);
      // Mix waterline boulders, partially submerged reef shoals, and south/north rocky outcrops
      const roll = rand();
      let offsetFromShore;
      if (roll < 0.42) {
        // Waterline & partially submerged boulders
        offsetFromShore = -1.6 + rand() * 9.8;
      } else if (roll < 0.82) {
        // Wet-sand & lower-foreshore cluster stones
        offsetFromShore = -5.6 + rand() * 4.8;
      } else {
        // Occasional upper-beach rock pocket near curved ends / south flank bank
        offsetFromShore = -Math.min(beachW * 0.72, 9.5) + rand() * 3.8;
      }

      const x = shoreX + offsetFromShore;
      if (isOnOverlookPath(x, z, 0.34)) continue;

      const isSubmerged = offsetFromShore > 0.35;
      const sc = isSubmerged
        ? (0.95 + Math.pow(rand(), 0.7) * 2.15)
        : (0.62 + Math.pow(rand(), 0.85) * 1.65);

      const sx = sc * (0.95 + rand() * 0.62);
      const sy = sc * (0.52 + rand() * 0.56);
      const sz = sc * (0.92 + rand() * 0.58);

      boulderItems.push({
        x,
        z,
        sx,
        sy,
        sz,
        rotX: (rand() - 0.5) * 0.32,
        rotY: rand() * Math.PI * 2,
        rotZ: (rand() - 0.5) * 0.32,
        wetFactor: THREE.MathUtils.clamp(1.0 - (-offsetFromShore / 5.5), 0.15, 1.0)
      });

      if (offsetFromShore < 0.8 && sc > 1.05) {
        this._beachObstacles.push({ x, z, radius: Math.max(0.85, sc * 0.72) });
      }
      if (offsetFromShore > -2.2) {
        this._waterFoamRocks.push({ x, z, radius: Math.max(1.15, Math.max(sx, sz) * 0.96) });
      }
    }

    // Foreground south-flank coastal rocks directly framing the lower overlook edge (matching reference lower-center rocks)
    const fgFlankRocks = [
      { x: 1.6, z: 29.8, sx: 1.55, sy: 0.92, sz: 1.45, rotY: 0.8 },
      { x: 0.1, z: 31.4, sx: 1.35, sy: 0.85, sz: 1.25, rotY: 2.1 },
      { x: -1.4, z: 29.4, sx: 1.15, sy: 0.78, sz: 1.10, rotY: 1.4 },
      { x: 5.8, z: 29.2, sx: 1.85, sy: 0.98, sz: 1.65, rotY: 2.7 },
      { x: 7.4, z: 27.6, sx: 1.25, sy: 0.68, sz: 1.15, rotY: 0.3 }
    ];
    for (const r of fgFlankRocks) {
      if (isOnOverlookPath(r.x, r.z, 0.58)) continue;
      boulderItems.push({
        ...r,
        rotX: (rand() - 0.5) * 0.2,
        rotZ: (rand() - 0.5) * 0.2,
        wetFactor: 0.48
      });
    }

    const boulderGeo = createCoastalBoulderGeometry(0.4);
    const coastalRockMat = new THREE.MeshStandardMaterial({
      map: g['lapush-rock-map'] || g['rock-map'] || null,
      normalMap: g['lapush-rock-nor'] || g['rock-nor'] || null,
      normalScale: new THREE.Vector2(1.05, 1.05),
      roughnessMap: g['lapush-rock-rough'] || g['rock-rough'] || null,
      roughness: 0.72,
      metalness: 0.05,
      color: 0x72787a
    });
    this._trackWetMat(coastalRockMat, 0.28, 0x565d61);

    const boulderMesh = new THREE.InstancedMesh(boulderGeo, coastalRockMat, boulderItems.length);
    boulderMesh.castShadow = true;
    boulderMesh.receiveShadow = true;
    boulderItems.forEach((it, i) => {
      const groundY = getLaPushTerrainHeight(it.x, it.z);
      const y = groundY - it.sy * 0.18;
      d.position.set(it.x, y, it.z);
      d.rotation.set(it.rotX, it.rotY, it.rotZ);
      d.scale.set(it.sx, it.sy, it.sz);
      d.updateMatrix();
      boulderMesh.setMatrixAt(i, d.matrix);

      // Dark wet basalt tones along waterline, slightly lighter slate-moss further up
      const shade = THREE.MathUtils.lerp(0.54, 0.24, it.wetFactor) + (i % 4) * 0.03;
      col.setHSL(0.56, 0.06, shade);
      boulderMesh.setColorAt(i, col);
    });
    boulderMesh.instanceMatrix.needsUpdate = true;
    boulderMesh.instanceColor.needsUpdate = true;
    boulderMesh.frustumCulled = false;
    this.beachGroup.add(boulderMesh);

    // 2. Smaller coastal cobbles & scattered stones grounding boulders into the wet sand
    const cobbleItems = [];
    for (let i = 0; i < 235; i++) {
      let cx, cz;
      if (i < 145 && boulderItems.length > 0) {
        const host = boulderItems[i % boulderItems.length];
        const ang = rand() * Math.PI * 2;
        const dist = 0.8 + rand() * 2.4;
        cx = host.x + Math.cos(ang) * dist;
        cz = host.z + Math.sin(ang) * dist;
      } else {
        cz = -LA_PUSH_COVE_HALF_SPAN_Z + rand() * (LA_PUSH_COVE_HALF_SPAN_Z * 2);
        const shoreX = getLaPushShorelineX(cz) + getLaPushWaveScallop(cz);
        cx = shoreX - 4.8 + rand() * 7.2;
      }
      if (isOnOverlookPath(cx, cz, 0.42)) continue;
      const sc = 0.22 + rand() * 0.46;
      cobbleItems.push({
        x: cx,
        z: cz,
        sx: sc * (0.9 + rand() * 0.55),
        sy: sc * (0.45 + rand() * 0.42),
        sz: sc * (0.9 + rand() * 0.55),
        rotY: rand() * Math.PI * 2
      });
    }

    const cobbleGeo = createCoastalBoulderGeometry(2.1);
    const cobbleMesh = new THREE.InstancedMesh(cobbleGeo, coastalRockMat, cobbleItems.length);
    cobbleMesh.receiveShadow = true;
    cobbleItems.forEach((it, i) => {
      const y = getLaPushTerrainHeight(it.x, it.z) - it.sy * 0.16;
      d.position.set(it.x, y, it.z);
      d.rotation.set((rand() - 0.5) * 0.25, it.rotY, (rand() - 0.5) * 0.25);
      d.scale.set(it.sx, it.sy, it.sz);
      d.updateMatrix();
      cobbleMesh.setMatrixAt(i, d.matrix);
      col.setHSL(0.55, 0.05, 0.26 + (i % 5) * 0.05);
      cobbleMesh.setColorAt(i, col);
    });
    cobbleMesh.instanceMatrix.needsUpdate = true;
    cobbleMesh.instanceColor.needsUpdate = true;
    cobbleMesh.frustumCulled = false;
    this.beachGroup.add(cobbleMesh);

    // 3. Bleached weathered driftwood trunks along high-tide storm wrack line & south cove flank
    const trunkItems = [];
    const driftTargets = [
      // South foreground weathered driftwood matching the lower-left reference sweep
      { z: 28.4, frac: 0.24, rotY: 0.72, scale: 1.05 },
      { z: 25.8, frac: 0.31, rotY: -0.45, scale: 1.18 },
      { z: 22.1, frac: 0.18, rotY: 1.15, scale: 0.94 },
      { z: 18.2, frac: 0.22, rotY: 0.28, scale: 1.12 },
      // Mid-cove upper wrack logs (leaving wide central sand lane clear)
      { z: 10.6, frac: 0.14, rotY: -1.12, scale: 1.24 },
      { z: 4.5, frac: 0.12, rotY: 1.38, scale: 1.08 },
      { z: -2.8, frac: 0.15, rotY: -0.92, scale: 1.30 },
      { z: -9.4, frac: 0.18, rotY: 1.24, scale: 0.98 },
      { z: -15.6, frac: 0.20, rotY: -1.35, scale: 1.16 },
      { z: -23.5, frac: 0.16, rotY: 1.05, scale: 1.05 },
      { z: -31.0, frac: 0.22, rotY: -0.78, scale: 0.92 },
      { z: -38.4, frac: 0.25, rotY: 0.65, scale: 0.88 }
    ];
    for (const dt of driftTargets) {
      const fEdge = getLaPushForestEdgeX(dt.z);
      const bWidth = getLaPushBeachWidth(dt.z);
      const tx = fEdge + Math.max(1.8, bWidth * dt.frac);
      if (isOnOverlookPath(tx, dt.z, 0.36)) continue;
      trunkItems.push({ x: tx, z: dt.z, rotY: dt.rotY, scale: dt.scale });
      this._beachObstacles.push({ x: tx, z: dt.z, radius: 0.78 * dt.scale });
    }
    // Add 10 extra irregular storm-tossed logs
    for (let i = 0; i < 10; i++) {
      const rz = -36.0 + rand() * 68.0;
      const fEdge = getLaPushForestEdgeX(rz);
      const bWidth = getLaPushBeachWidth(rz);
      const rx = fEdge + 1.6 + rand() * Math.min(7.5, bWidth * 0.38);
      if (isOnOverlookPath(rx, rz, 0.36)) continue;
      const sc = 0.76 + rand() * 0.56;
      trunkItems.push({ x: rx, z: rz, rotY: (rand() - 0.5) * Math.PI, scale: sc });
    }

    const trunkGeo = createDriftwoodTrunkGeometry();
    const driftwoodMat = new THREE.MeshStandardMaterial({
      map: g['lapush-driftwood-map'] || g['lapush-bark-map'] || null,
      normalMap: g['lapush-bark-nor'] || g['bark-nor'] || null,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.90,
      metalness: 0.02,
      color: 0xd0cbc2
    });
    this._trackWetMat(driftwoodMat, 0.52, 0xa8a39b);

    const trunkMesh = new THREE.InstancedMesh(trunkGeo, driftwoodMat, trunkItems.length);
    trunkMesh.castShadow = true;
    trunkMesh.receiveShadow = true;
    trunkItems.forEach((it, i) => {
      const y = getLaPushTerrainHeight(it.x, it.z) + 0.02;
      d.position.set(it.x, y, it.z);
      d.rotation.set((rand() - 0.5) * 0.08, it.rotY, (rand() - 0.5) * 0.12);
      d.scale.set(it.scale, it.scale * (0.85 + rand() * 0.3), it.scale * (0.85 + rand() * 0.3));
      d.updateMatrix();
      trunkMesh.setMatrixAt(i, d.matrix);
      col.setHSL(0.09, 0.07, 0.76 + (i % 4) * 0.05);
      trunkMesh.setColorAt(i, col);
    });
    trunkMesh.instanceMatrix.needsUpdate = true;
    trunkMesh.instanceColor.needsUpdate = true;
    trunkMesh.frustumCulled = false;
    this.beachGroup.add(trunkMesh);

    // 4. Broken driftwood branches & washed-up wood piles around trunks & upper rock pockets
    const branchItems = [];
    for (let i = 0; i < 84; i++) {
      let bx, bz;
      if (i < 54 && trunkItems.length > 0) {
        const host = trunkItems[i % trunkItems.length];
        const ang = rand() * Math.PI * 2;
        const dist = 0.6 + rand() * 3.4;
        bx = host.x + Math.cos(ang) * dist;
        bz = host.z + Math.sin(ang) * dist;
      } else {
        bz = -42.0 + rand() * 78.0;
        const fEdge = getLaPushForestEdgeX(bz);
        const bWidth = getLaPushBeachWidth(bz);
        bx = fEdge + 1.2 + rand() * Math.min(8.5, bWidth * 0.45);
      }
      if (isOnOverlookPath(bx, bz, 0.38)) continue;
      branchItems.push({
        x: bx,
        z: bz,
        rotY: rand() * Math.PI * 2,
        scale: 0.28 + rand() * 0.38
      });
    }

    const branchMesh = new THREE.InstancedMesh(trunkGeo, driftwoodMat, branchItems.length);
    branchMesh.receiveShadow = true;
    branchItems.forEach((it, i) => {
      const y = getLaPushTerrainHeight(it.x, it.z) + 0.01;
      d.position.set(it.x, y, it.z);
      d.rotation.set((rand() - 0.5) * 0.14, it.rotY, (rand() - 0.5) * 0.16);
      d.scale.set(it.scale * 1.15, it.scale * 0.65, it.scale * 0.65);
      d.updateMatrix();
      branchMesh.setMatrixAt(i, d.matrix);
      col.setHSL(0.09, 0.08, 0.68 + (i % 5) * 0.05);
      branchMesh.setColorAt(i, col);
    });
    branchMesh.instanceMatrix.needsUpdate = true;
    branchMesh.instanceColor.needsUpdate = true;
    branchMesh.frustumCulled = false;
    this.beachGroup.add(branchMesh);

    this._disposables.push(boulderGeo, cobbleGeo, coastalRockMat, trunkGeo, driftwoodMat);
  }

  buildOffshoreSeaStack() {
    const g = this.textures;
    const d = this._dummy;
    const col = new THREE.Color();
    const crownTex = getCrownTextures(g);

    const stackGeo = createSeaStackGeometry();
    const stackMat = new THREE.MeshStandardMaterial({
      map: g['lapush-rock-map'] || g['rock-map'] || null,
      normalMap: g['lapush-rock-nor'] || g['rock-nor'] || null,
      roughnessMap: g['lapush-rock-rough'] || g['rock-rough'] || null,
      roughness: 0.78,
      metalness: 0.05,
      color: 0x3b4245
    });
    this._trackWetMat(stackMat, 0.34, 0x2e3539);

    // North headland basalt spur + dramatic La Push sea stack island + jagged offshore skerries
    const formations = [
      // North headland rocky point stepping into surf (connects forest arm cleanly to sea)
      { x: 24.5, y: 1.6, z: -51.5, sx: 8.6, sy: 6.2, sz: 7.4, rotY: 0.4, foamR: 9.2 },
      { x: 31.8, y: 0.2, z: -49.2, sx: 5.4, sy: 3.4, sz: 4.8, rotY: 1.8, foamR: 6.2 },
      // Iconic dramatic right-side La Push sea stack island (matching reference photo silhouette)
      { x: 59.0, y: 4.2, z: -44.2, sx: 8.2, sy: 10.6, sz: 7.2, rotY: 0.9, foamR: 11.4 },
      { x: 64.2, y: 1.4, z: -42.0, sx: 4.4, sy: 4.6, sz: 4.2, rotY: 2.3, foamR: 6.0 },
      // Low jagged coastal skerries & reef rocks catching wave break
      { x: 41.5, y: -0.35, z: -33.0, sx: 3.2, sy: 1.8, sz: 2.8, rotY: 1.2, foamR: 4.6 },
      { x: 47.8, y: -0.20, z: -46.2, sx: 3.6, sy: 2.1, sz: 3.2, rotY: 2.6, foamR: 4.8 },
      { x: 52.0, y: -0.42, z: -36.5, sx: 2.4, sy: 1.4, sz: 2.2, rotY: 0.5, foamR: 3.8 },
      { x: 73.5, y: -0.15, z: -34.5, sx: 3.5, sy: 2.2, sz: 3.0, rotY: 1.9, foamR: 4.8 }
    ];

    const stackMesh = new THREE.InstancedMesh(stackGeo, stackMat, formations.length);
    stackMesh.castShadow = true;
    stackMesh.receiveShadow = true;
    formations.forEach((it, i) => {
      d.position.set(it.x, it.y, it.z);
      d.rotation.set(0, it.rotY, 0);
      d.scale.set(it.sx, it.sy, it.sz);
      d.updateMatrix();
      stackMesh.setMatrixAt(i, d.matrix);
      col.setHSL(0.55, 0.08, i === 2 ? 0.28 : 0.24 + (i % 3) * 0.04);
      stackMesh.setColorAt(i, col);
      this._waterFoamRocks.push({ x: it.x, z: it.z, radius: it.foamR });
    });
    stackMesh.instanceMatrix.needsUpdate = true;
    stackMesh.instanceColor.needsUpdate = true;
    stackMesh.frustumCulled = false;
    this.waterGroup.add(stackMesh);

    // Small wind-sculpted evergreens perched on the summit of the main sea stack (matching reference)
    const capTrees = [
      { x: 57.6, y: 11.4, z: -45.0, s: 0.34, rotY: 0.4 },
      { x: 59.2, y: 12.1, z: -44.2, s: 0.42, rotY: 1.5 },
      { x: 60.4, y: 11.6, z: -43.5, s: 0.32, rotY: 2.6 },
      { x: 58.4, y: 11.1, z: -42.8, s: 0.28, rotY: 0.9 },
      { x: 61.1, y: 10.6, z: -44.9, s: 0.26, rotY: 2.1 }
    ];
    const capTrunkGeo = new THREE.CylinderGeometry(0.14, 0.34, 15.0, 5);
    capTrunkGeo.translate(0, 7.5, 0);
    const capCrownGeo = createCrossCardGeometry(3.8, 4.4, 5, 2.2, 15.0);
    const capBarkMat = new THREE.MeshStandardMaterial({
      map: g['lapush-bark-map'] || g['bark-map'] || null,
      roughness: 0.95,
      color: 0x262925
    });
    const capFirMat = new THREE.MeshStandardMaterial({
      map: crownTex.map || g['lapush-fir-map'] || g['fir-map'] || null,
      alphaMap: crownTex.alpha || g['lapush-fir-alpha'] || g['fir-alpha'] || null,
      alphaTest: 0.25,
      side: THREE.DoubleSide,
      roughness: 0.90,
      color: 0x3b4d3e
    });
    const capTrunks = new THREE.InstancedMesh(capTrunkGeo, capBarkMat, capTrees.length);
    const capCrowns = new THREE.InstancedMesh(capCrownGeo, capFirMat, capTrees.length);
    capTrees.forEach((t, i) => {
      d.position.set(t.x, t.y, t.z);
      d.rotation.set(0.03, t.rotY, -0.05);
      d.scale.setScalar(t.s);
      d.updateMatrix();
      capTrunks.setMatrixAt(i, d.matrix);
      capCrowns.setMatrixAt(i, d.matrix);
    });
    capTrunks.instanceMatrix.needsUpdate = true;
    capCrowns.instanceMatrix.needsUpdate = true;
    capTrunks.frustumCulled = false;
    capCrowns.frustumCulled = false;
    this.waterGroup.add(capTrunks, capCrowns);

    this._disposables.push(stackGeo, stackMat, capTrunkGeo, capCrownGeo, capBarkMat, capFirMat);
  }

  buildOceanWater() {
    const segsZ = 136;
    const segsX = 68;
    const zMin = -160.0;
    const zMax = 160.0;
    const oceanFarX = 225.0;

    const positions = [];
    const uvs = [];
    const shoreDists = [];
    const rockFoams = [];
    const indices = [];

    const rocks = this._waterFoamRocks || [];

    for (let iz = 0; iz <= segsZ; iz++) {
      const tz = iz / segsZ;
      const wz = zMin + (zMax - zMin) * tz;
      const clampedZ = THREE.MathUtils.clamp(wz, -LA_PUSH_COVE_HALF_SPAN_Z - 14.0, LA_PUSH_COVE_HALF_SPAN_Z + 14.0);
      const baseShoreX = getLaPushShorelineX(clampedZ) + getLaPushWaveScallop(wz);
      const xStart = baseShoreX - 3.2;

      for (let ix = 0; ix <= segsX; ix++) {
        const tx = ix / segsX;
        // Pack finer vertex resolution near the shoreline breaker zone (first ~24m), wider out at sea
        const nonLinear = Math.pow(tx, 1.85);
        const wx = xStart + (oceanFarX - xStart) * nonLinear;
        const shoreDist = wx - baseShoreX;

        positions.push(wx, 0.0, wz);
        uvs.push(wx * 0.05, wz * 0.05);
        shoreDists.push(shoreDist);

        // Precompute proximity to coastal boulders, reefs & sea stack bases for surf collar foam
        let rFoam = 0.0;
        if (shoreDist > -2.5 && shoreDist < 85.0) {
          for (let r = 0; r < rocks.length; r++) {
            const rk = rocks[r];
            const dz = wz - rk.z;
            if (Math.abs(dz) > rk.radius + 3.2) continue;
            const dx = wx - rk.x;
            if (Math.abs(dx) > rk.radius + 3.2) continue;
            const dist = Math.hypot(dx, dz);
            const band = 1.0 - smoothstep(Math.abs(dist - rk.radius * 0.85), 0.15, 2.35);
            if (band > rFoam) rFoam = band;
          }
        }
        rockFoams.push(rFoam);

        if (iz > 0 && ix > 0) {
          const row = segsX + 1;
          const a = (iz - 1) * row + (ix - 1);
          const b = a + 1;
          const c = iz * row + (ix - 1);
          const d = c + 1;
          indices.push(a, c, b, b, c, d);
        }
      }
    }

    const oceanGeo = new THREE.BufferGeometry();
    oceanGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    oceanGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    oceanGeo.setAttribute('aShoreDist', new THREE.Float32BufferAttribute(shoreDists, 1));
    oceanGeo.setAttribute('aRockFoam', new THREE.Float32BufferAttribute(rockFoams, 1));
    oceanGeo.setIndex(indices);
    oceanGeo.computeBoundingSphere();

    const visual = this.getVisualSettings(this.initialMood);
    this._oceanUniforms = {
      uTime: { value: 0 },
      uWaveAmp: { value: visual.waveAmp },
      uDeepColor: { value: new THREE.Color(visual.oceanDeep) },
      uShallowColor: { value: new THREE.Color(visual.oceanShallow) },
      uSkyReflectColor: { value: new THREE.Color(visual.oceanSkyReflect) },
      uSunColor: { value: new THREE.Color(visual.oceanSun) },
      uFoamColor: { value: new THREE.Color(visual.oceanFoam) },
      uFogColor: { value: new THREE.Color(visual.fog) },
      uFogDensity: { value: visual.fogDensity }
    };

    const oceanMat = new THREE.ShaderMaterial({
      uniforms: this._oceanUniforms,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      side: THREE.FrontSide,
      vertexShader: `
        attribute float aShoreDist;
        attribute float aRockFoam;
        uniform float uTime;
        uniform float uWaveAmp;

        varying vec3 vWorldPos;
        varying float vShoreDist;
        varying float vRockFoam;
        varying float vWaveElev;

        void main() {
          vec3 pos = position;
          float deepMask = smoothstep(0.35, 7.2, aShoreDist);

          // Rolling Pacific swell moving shoreward (-X) + subtle cross-sea chop
          float swell1 = sin(aShoreDist * 0.42 - uTime * 1.18 + sin(pos.z * 0.08) * 1.35) * 0.14;
          float swell2 = sin(aShoreDist * 0.86 - uTime * 1.62 + pos.z * 0.19) * 0.072;
          float crossChop = sin(pos.x * 0.34 + pos.z * 0.43 - uTime * 1.42) * 0.052;

          // Subtle near-shore swash lip surge synchronized with shoreline foam wash
          float swashMask = 1.0 - smoothstep(0.4, 4.4, abs(aShoreDist));
          float swashSurge = sin(uTime * 0.82 + pos.z * 0.068) * 0.032 * swashMask;

          float disp = (swell1 + swell2 + crossChop) * deepMask * uWaveAmp + swashSurge * uWaveAmp;
          pos.y += disp;

          vec4 worldPosition = modelMatrix * vec4(pos, 1.0);
          vWorldPos = worldPosition.xyz;
          vShoreDist = aShoreDist;
          vRockFoam = aRockFoam;
          vWaveElev = disp;

          gl_Position = projectionMatrix * viewMatrix * worldPosition;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uWaveAmp;
        uniform vec3 uDeepColor;
        uniform vec3 uShallowColor;
        uniform vec3 uSkyReflectColor;
        uniform vec3 uSunColor;
        uniform vec3 uFoamColor;
        uniform vec3 uFogColor;
        uniform float uFogDensity;

        varying vec3 vWorldPos;
        varying float vShoreDist;
        varying float vRockFoam;
        varying float vWaveElev;

        float wavePattern(vec2 p, float t) {
          float w1 = sin(p.x * 0.46 + p.y * 0.18 + t * 1.15);
          float w2 = cos(p.x * 0.82 - p.y * 0.64 + t * 1.48);
          float w3 = sin(p.x * 1.45 + p.y * 1.25 - t * 1.85);
          return w1 * 0.45 + w2 * 0.35 + w3 * 0.20;
        }

        void main() {
          vec2 p = vWorldPos.xz;
          float t = uTime;

          // Analytical surface ripple derivatives for crisp cloudy-sky reflections
          float gx = 0.0;
          float gz = 0.0;

          float p1 = p.x * 0.44 + p.y * 0.16 + t * 1.15;
          gx += cos(p1) * 0.44 * 0.095;
          gz += cos(p1) * 0.16 * 0.095;

          float p2 = p.x * 0.78 - p.y * 0.62 + t * 1.52;
          gx += cos(p2) * 0.78 * 0.068;
          gz += -cos(p2) * 0.62 * 0.068;

          float p3 = p.x * 1.55 + p.y * 1.28 - t * 2.05;
          gx += cos(p3) * 1.55 * 0.036;
          gz += cos(p3) * 1.28 * 0.036;

          float p4 = p.x * 2.95 - p.y * 2.35 + t * 2.45;
          gx += cos(p4) * 2.95 * 0.020;
          gz += -cos(p4) * 2.35 * 0.020;

          float dampNearShore = smoothstep(-0.3, 2.4, vShoreDist);
          float amp = mix(0.45, 1.15, clamp(uWaveAmp * 0.85, 0.0, 1.3)) * dampNearShore;
          vec3 N = normalize(vec3(-gx * amp, 1.0, -gz * amp));

          vec3 V = normalize(cameraPosition - vWorldPos);
          float ndotv = max(dot(N, V), 0.0);
          float fresnel = clamp(0.08 + pow(1.0 - ndotv, 3.4) * 0.86, 0.0, 0.94);

          // Cloudy Pacific overcast sky reflection + soft horizon break glint behind the sea stack
          vec3 R = reflect(-V, N);
          vec3 L = normalize(vec3(0.76, 0.30, -0.58));
          float spec = pow(max(dot(R, L), 0.0), 46.0) * 0.36 + pow(max(dot(R, L), 0.0), 9.0) * 0.11;

          float depthMix = smoothstep(-0.2, 12.5, vShoreDist);
          vec3 baseWater = mix(uShallowColor, uDeepColor, depthMix);
          vec3 waterCol = mix(baseWater, uSkyReflectColor, fresnel * (0.46 + depthMix * 0.34));
          waterCol += uSunColor * spec * smoothstep(-0.1, 3.0, vShoreDist);

          // Organic shoreline wave wash & frothy seafoam
          float tideCycle = sin(t * 0.82 + p.y * 0.072) * 0.78 + sin(t * 0.45 - p.y * 0.14) * 0.36;
          float effShore = vShoreDist + tideCycle;
          float lacy = wavePattern(p * 1.35, t * 0.72) * 0.5 + 0.5;
          float fineBubble = wavePattern(p * 3.1, -t * 1.1) * 0.5 + 0.5;
          float foamMaskNoise = clamp(lacy * 0.65 + fineBubble * 0.35, 0.0, 1.0);

          // Thin lacy swash lip gliding up the wet sand + incoming curling breaker rows
          float swashEdge = exp(-pow((effShore - 0.15) / 0.55, 2.0)) * smoothstep(0.20, 0.74, foamMaskNoise);
          float breaker1 = exp(-pow((effShore - 2.35) / 0.88, 2.0)) * smoothstep(0.18, 0.72, foamMaskNoise + 0.12);
          float breaker2 = exp(-pow((effShore - 6.2) / 1.15, 2.0)) * smoothstep(0.32, 0.82, foamMaskNoise);
          float breaker3 = exp(-pow((effShore - 11.4) / 1.45, 2.0)) * smoothstep(0.46, 0.88, foamMaskNoise);

          // Whitewater surf collars lapping around boulders, skerries & sea stack bases
          float rockPulse = 0.55 + 0.45 * sin(t * 1.35 + p.x * 0.3 + p.y * 0.35);
          float rockFoam = vRockFoam * rockPulse * smoothstep(0.18, 0.70, foamMaskNoise + 0.10);

          // Subtle offshore wave-crest whitecaps
          float whitecaps = smoothstep(0.10, 0.24, vWaveElev) * smoothstep(0.44, 0.84, foamMaskNoise) * 0.42;

          float foam = clamp(
            swashEdge * 0.94 + breaker1 * 0.86 + breaker2 * 0.56 + breaker3 * 0.34 + rockFoam * 0.88 + whitecaps,
            0.0,
            0.94
          );
          waterCol = mix(waterCol, uFoamColor, foam);

          // Seamless alpha feathering where thin swash water meets dark wet sand
          float shoreFeather = smoothstep(-0.34, 0.92, effShore);
          float bodyAlpha = mix(0.66, 0.985, smoothstep(0.0, 5.8, effShore));
          float alpha = clamp(max(shoreFeather * bodyAlpha, foam * 0.82 * smoothstep(-0.42, -0.04, effShore)), 0.0, 0.99);
          if (alpha < 0.01) discard;

          // Match Three.js FogExp2 atmospheric haze smoothly out to the horizon
          float fogDist = length(cameraPosition - vWorldPos);
          float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * fogDist * fogDist);
          vec3 finalCol = mix(waterCol, uFogColor, clamp(fogFactor, 0.0, 1.0));

          gl_FragColor = vec4(finalCol, alpha);
        }
      `
    });

    const oceanMesh = new THREE.Mesh(oceanGeo, oceanMat);
    oceanMesh.renderOrder = 1;
    oceanMesh.frustumCulled = false;
    this.waterGroup.add(oceanMesh);
    this._disposables.push(oceanGeo, oceanMat);
  }

  buildOvercastSkyDome() {
    const visual = this.getVisualSettings(this.initialMood);
    this._skyUniforms = {
      uTime: { value: 0 },
      uTopColor: { value: new THREE.Color(visual.skyTop) },
      uHorizonColor: { value: new THREE.Color(visual.skyHorizon) },
      uGlowColor: { value: new THREE.Color(visual.skyGlow) },
      uFogColor: { value: new THREE.Color(visual.fog) }
    };

    const skyGeo = new THREE.SphereGeometry(232, 32, 20);
    const skyMat = new THREE.ShaderMaterial({
      uniforms: this._skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: `
        varying vec3 vLocalDir;
        void main() {
          vLocalDir = normalize(position);
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uTopColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uGlowColor;
        uniform vec3 uFogColor;
        varying vec3 vLocalDir;

        void main() {
          vec3 dir = normalize(vLocalDir);
          float elev = clamp(dir.y, 0.0, 1.0);

          // Soft moody Pacific Northwest overcast cloud layers
          vec2 uv = dir.xz / (elev + 0.24);
          float c1 = sin(uv.x * 1.4 + uTime * 0.015) * cos(uv.y * 1.2 - uTime * 0.012);
          float c2 = sin(uv.x * 2.9 - uv.y * 2.4 + uTime * 0.022) * 0.5;
          float cloudBand = clamp((c1 + c2) * 0.35 + 0.5, 0.0, 1.0);

          vec3 skyCol = mix(uHorizonColor, uTopColor, pow(elev, 0.58));
          skyCol = mix(skyCol, uGlowColor, cloudBand * 0.24 * smoothstep(0.02, 0.55, elev));

          // Soft silver-amber horizon cloud break behind the offshore sea stack (+X, -Z)
          vec3 breakDir = normalize(vec3(0.76, 0.09, -0.64));
          float breakSpot = pow(max(dot(dir, breakDir), 0.0), 4.2);
          float lowHorizonBand = exp(-pow((elev - 0.065) / 0.11, 2.0));
          skyCol = mix(skyCol, uGlowColor, clamp(breakSpot * lowHorizonBand * 0.72, 0.0, 0.78));

          // Seamless blend into exact scene FogExp2 color at & below the sea horizon
          float fogRim = 1.0 - smoothstep(0.0, 0.16, dir.y);
          skyCol = mix(skyCol, uFogColor, fogRim);

          gl_FragColor = vec4(skyCol, 1.0);
        }
      `
    });

    const skyDome = new THREE.Mesh(skyGeo, skyMat);
    skyDome.renderOrder = -10;
    skyDome.frustumCulled = false;
    this._skyDome = skyDome;
    this.waterGroup.add(skyDome);
    this._disposables.push(skyGeo, skyMat);
  }

  buildForestWall() {
    const rand = createSeededRandom(77319);
    const g = this.textures;
    const d = this._dummy;
    const col = new THREE.Color();

    const isClearOfOverlookCorridor = (x, z, pad = 0.25) => {
      const { corridorMask } = getLaPushOverlookRampInfluence(x, z);
      return corridorMask <= pad;
    };

    const crownTex = getCrownTextures(g);

    const barkMat = new THREE.MeshStandardMaterial({
      map: g['lapush-bark-map'] || g['bark-map'] || null,
      normalMap: g['lapush-bark-nor'] || g['bark-nor'] || null,
      roughness: 0.94,
      metalness: 0.0
    });
    const firMat = new THREE.MeshStandardMaterial({
      map: crownTex.map || g['lapush-fir-map'] || g['fir-map'] || null,
      alphaMap: crownTex.alpha || g['lapush-fir-alpha'] || g['fir-alpha'] || null,
      alphaTest: 0.25,
      side: THREE.DoubleSide,
      vertexColors: true,
      roughness: 0.86,
      metalness: 0.02,
      color: 0xc2d5c4
    });
    const firDepthMat = new THREE.MeshDepthMaterial({
      depthPacking: THREE.RGBADepthPacking,
      alphaMap: crownTex.alpha || g['lapush-fir-alpha'] || g['fir-alpha'] || null,
      alphaTest: 0.25,
      side: THREE.DoubleSide
    });
    this._trackWetMat(barkMat, 0.48, 0xb2bcb9);
    this._trackWetMat(firMat, 0.44, 0xb0c9b8);

    // 1. Tall coastal conifers: light, performance-optimized inner conifer ring + hero framing
    const treeItems = [];

    // Hero foreground framing conifers on the left flank of the elevated overlook (matching reference)
    const heroFraming = [
      { x: -5.4, z: 31.6, scale: 0.96, rotY: 0.4, tier: 0 },
      { x: -8.6, z: 30.2, scale: 1.08, rotY: 1.9, tier: 0 },
      { x: -6.9, z: 27.6, scale: 0.88, rotY: 2.7, tier: 0 }
    ];
    for (const h of heroFraming) {
      treeItems.push(h);
    }

    // Light inner coastal conifer line (65 trees along the forest boundary)
    for (let i = 0; i < 65; i++) {
      const z = -54.0 + (i / 64) * 108.0 + (rand() - 0.5) * 0.8;
      const edgeX = getLaPushForestEdgeX(z);
      const depth = 1.4 + rand() * 3.6;
      const x = edgeX - depth;
      if (!isClearOfOverlookCorridor(x, z, 0.25)) continue;
      treeItems.push({
        x,
        z,
        scale: 0.76 + rand() * 0.48,
        rotY: rand() * Math.PI * 2,
        tier: 0
      });
    }

    const treeTrunkGeo = new THREE.CylinderGeometry(0.18, 0.44, 22, 7);
    treeTrunkGeo.translate(0, 11.0, 0);
    treeTrunkGeo.computeBoundingSphere();
    const treeCrownGeo = createCrossCardGeometry(4.45, 4.95, 7, 2.5, 22.0);
    treeCrownGeo.computeBoundingSphere();

    const treeTrunks = new THREE.InstancedMesh(treeTrunkGeo, barkMat, treeItems.length);
    const treeCrowns = new THREE.InstancedMesh(treeCrownGeo, firMat, treeItems.length);
    treeTrunks.castShadow = true;
    treeCrowns.castShadow = true;
    treeCrowns.customDepthMaterial = firDepthMat;

    treeItems.forEach((it, i) => {
      const y = getLaPushTerrainHeight(it.x, it.z) - 0.35;
      d.position.set(it.x, y, it.z);
      d.rotation.set((rand() - 0.5) * 0.04, it.rotY, (rand() - 0.5) * 0.04);
      d.scale.setScalar(it.scale);
      d.updateMatrix();
      treeTrunks.setMatrixAt(i, d.matrix);
      treeCrowns.setMatrixAt(i, d.matrix);

      col.setHSL(0.29 + (i % 5) * 0.012, 0.20, 0.32 + (i % 4) * 0.04);
      treeCrowns.setColorAt(i, col);
    });
    treeTrunks.instanceMatrix.needsUpdate = true;
    treeCrowns.instanceMatrix.needsUpdate = true;
    treeCrowns.instanceColor.needsUpdate = true;
    treeTrunks.frustumCulled = false;
    treeCrowns.frustumCulled = false;
    this.vegetationGroup.add(treeTrunks, treeCrowns);

    // 2. Young sub-canopy saplings filling lower trunk gaps near the front boundary & return corridor (lightweight)
    const sapItems = [];
    for (let i = 0; i < 92; i++) {
      const z = -54.0 + (i / 91) * 108.0 + (rand() - 0.5) * 0.9;
      const edgeX = getLaPushForestEdgeX(z);
      const x = edgeX - (0.65 + rand() * 5.2);
      if (!isClearOfOverlookCorridor(x, z, 0.22)) continue;
      sapItems.push({ x, z, scale: 0.65 + rand() * 0.52, rotY: rand() * Math.PI * 2 });
    }
    // Line the shaded return woodland trail cheeks tightly with saplings
    for (let step = 0; step <= 8; step++) {
      const t = step / 8;
      const cx = THREE.MathUtils.lerp(LA_PUSH_RETURN_CORRIDOR.entryX, LA_PUSH_RETURN_CORRIDOR.overlookX, t);
      const cz = THREE.MathUtils.lerp(LA_PUSH_RETURN_CORRIDOR.entryZ, LA_PUSH_RETURN_CORRIDOR.overlookZ, t);
      for (const side of [-1, 1]) {
        const sx = cx + side * (2.6 + rand() * 1.4);
        const sz = cz + side * (1.8 + rand() * 1.2);
        if (!isClearOfOverlookCorridor(sx, sz, 0.38)) continue;
        sapItems.push({ x: sx, z: sz, scale: 0.72 + rand() * 0.42, rotY: rand() * Math.PI * 2 });
      }
    }

    const sapTrunkGeo = new THREE.CylinderGeometry(0.05, 0.15, 7.8, 6);
    sapTrunkGeo.translate(0, 3.9, 0);
    sapTrunkGeo.computeBoundingSphere();
    const sapCrownGeo = createCrossCardGeometry(2.2, 2.9, 5, 1.3, 7.6);
    sapCrownGeo.computeBoundingSphere();

    const sapTrunks = new THREE.InstancedMesh(sapTrunkGeo, barkMat, sapItems.length);
    const sapCrowns = new THREE.InstancedMesh(sapCrownGeo, firMat, sapItems.length);
    sapCrowns.customDepthMaterial = firDepthMat;
    sapItems.forEach((it, i) => {
      const y = getLaPushTerrainHeight(it.x, it.z) - 0.12;
      d.position.set(it.x, y, it.z);
      d.rotation.set(0, it.rotY, 0);
      d.scale.setScalar(it.scale);
      d.updateMatrix();
      sapTrunks.setMatrixAt(i, d.matrix);
      sapCrowns.setMatrixAt(i, d.matrix);
      col.setHSL(0.28 + (i % 4) * 0.012, 0.22, 0.36 + (i % 3) * 0.045);
      sapCrowns.setColorAt(i, col);
    });
    sapTrunks.instanceMatrix.needsUpdate = true;
    sapCrowns.instanceMatrix.needsUpdate = true;
    sapCrowns.instanceColor.needsUpdate = true;
    sapTrunks.frustumCulled = false;
    sapCrowns.frustumCulled = false;
    this.vegetationGroup.add(sapTrunks, sapCrowns);

    // 3. Thick coastal salal & evergreen shrubs blending the forest edge naturally into the cove
    const shrubItems = [];
    for (let i = 0; i < 340; i++) {
      const z = -53.0 + (i / 339) * 106.0 + (rand() - 0.5) * 0.7;
      const edgeX = getLaPushForestEdgeX(z);
      const x = edgeX - (-0.35 + rand() * 6.5);
      if (!isClearOfOverlookCorridor(x, z, 0.25)) continue;
      shrubItems.push({
        x,
        z,
        sx: 0.88 + rand() * 0.72,
        sy: 0.85 + rand() * 0.78,
        sz: 0.88 + rand() * 0.72,
        rotY: rand() * Math.PI * 2
      });
    }
    // Wrap shrubs around the curved tips too
    for (const side of [-1, 1]) {
      const baseZ = side * (LA_PUSH_COVE_HALF_SPAN_Z - 1.5);
      for (let i = 0; i < 42; i++) {
        const tz = baseZ + side * rand() * 8.0;
        const edgeX = getLaPushForestEdgeX(tz);
        const shoreX = getLaPushShorelineX(tz);
        const x = edgeX - 2.0 + rand() * (shoreX - edgeX + 4.0);
        if (!isClearOfOverlookCorridor(x, tz, 0.25)) continue;
        shrubItems.push({
          x,
          z: tz,
          sx: 0.9 + rand() * 0.6,
          sy: 0.9 + rand() * 0.65,
          sz: 0.9 + rand() * 0.6,
          rotY: rand() * Math.PI * 2
        });
      }
    }

    const shrubGeo = createShrubClusterGeometry();
    const shrubMat = new THREE.MeshStandardMaterial({
      map: g['lapush-shrub-map'] || g['lapush-fir-map'] || g['fir-map'] || null,
      alphaMap: g['lapush-shrub-alpha'] || g['lapush-fir-alpha'] || g['fir-alpha'] || null,
      alphaTest: 0.36,
      side: THREE.DoubleSide,
      roughness: 0.80,
      metalness: 0.02,
      color: 0xc2d4bf
    });
    this._trackWetMat(shrubMat, 0.42, 0xb0c6b2);
    this.injectWind(shrubMat, 1.3, 0.08);

    this._shrubHighCount = shrubItems.length;
    const shrubMesh = new THREE.InstancedMesh(shrubGeo, shrubMat, shrubItems.length);
    shrubMesh.receiveShadow = true;
    shrubItems.forEach((it, i) => {
      const y = getLaPushTerrainHeight(it.x, it.z) - 0.05;
      d.position.set(it.x, y, it.z);
      d.rotation.set(0, it.rotY, 0);
      d.scale.set(it.sx, it.sy, it.sz);
      d.updateMatrix();
      shrubMesh.setMatrixAt(i, d.matrix);
      const depthShade = THREE.MathUtils.clamp(getLaPushForestDepth(it.x, it.z) / 7.0, 0, 1);
      col.setHSL(0.28 + (i % 5) * 0.012, 0.21, 0.50 - depthShade * 0.18 + (i % 3) * 0.04);
      shrubMesh.setColorAt(i, col);
    });
    shrubMesh.instanceMatrix.needsUpdate = true;
    shrubMesh.instanceColor.needsUpdate = true;
    shrubMesh.frustumCulled = false;
    this.vegetationGroup.add(shrubMesh);
    this._shrubMesh = shrubMesh;

    // 4. Sword ferns carpeting the forest-edge bank and framing the overlook hillside
    const fernItems = [];
    for (let i = 0; i < 420; i++) {
      const z = -51.0 + (i / 419) * 102.0 + (rand() - 0.5) * 0.6;
      const edgeX = getLaPushForestEdgeX(z);
      const x = edgeX - (-0.65 + rand() * 4.8);
      if (!isClearOfOverlookCorridor(x, z, 0.24)) continue;
      fernItems.push({ x, z, scale: 0.72 + rand() * 0.72, rotY: rand() * Math.PI * 2 });
    }
    // Foreground left-bank sword ferns matching the lower-left foliage in the reference composition
    const fgFernCenters = [
      [-4.9, 32.8], [-5.8, 31.4], [-4.2, 30.8], [-6.5, 33.4], [-3.8, 36.2]
    ];
    for (const [fx, fz] of fgFernCenters) {
      for (let k = 0; k < 6; k++) {
        const px = fx + (rand() - 0.5) * 1.9;
        const pz = fz + (rand() - 0.5) * 1.9;
        if (!isClearOfOverlookCorridor(px, pz, 0.34)) continue;
        fernItems.push({ x: px, z: pz, scale: 0.85 + rand() * 0.55, rotY: rand() * Math.PI * 2 });
      }
    }

    const fernGeo = createCrossTuftGeometry(1.28, 1.18, 3);
    const fernMat = new THREE.MeshStandardMaterial({
      map: g['lapush-fern-map'] || g['fern-map'] || null,
      alphaMap: g['lapush-fern-alpha'] || g['fern-alpha'] || null,
      alphaTest: 0.36,
      side: THREE.DoubleSide,
      roughness: 0.78,
      metalness: 0.02,
      color: 0xc2d8be
    });
    this._trackWetMat(fernMat, 0.38, 0xb2ccba);
    this.injectWind(fernMat, 1.1, 0.105);

    this._fernHighCount = fernItems.length;
    const fernMesh = new THREE.InstancedMesh(fernGeo, fernMat, fernItems.length);
    fernMesh.receiveShadow = true;
    fernItems.forEach((it, i) => {
      const y = getLaPushTerrainHeight(it.x, it.z) - 0.04;
      d.position.set(it.x, y, it.z);
      d.rotation.set(0, it.rotY, 0);
      d.scale.setScalar(it.scale);
      d.updateMatrix();
      fernMesh.setMatrixAt(i, d.matrix);
      col.setHSL(0.26 + (i % 5) * 0.013, 0.24, 0.48 + (i % 4) * 0.055);
      fernMesh.setColorAt(i, col);
    });
    fernMesh.instanceMatrix.needsUpdate = true;
    fernMesh.instanceColor.needsUpdate = true;
    fernMesh.frustumCulled = false;
    this.vegetationGroup.add(fernMesh);
    this._fernMesh = fernMesh;

    // 5. Moss-covered forest bank boulders & decaying mossy forest logs embedded along the vegetation rim
    const bankRockItems = [];
    for (let i = 0; i < 58; i++) {
      const z = -50.0 + (i / 57) * 100.0 + (rand() - 0.5) * 1.4;
      const edgeX = getLaPushForestEdgeX(z);
      const x = edgeX - (0.35 + rand() * 4.5);
      if (!isClearOfOverlookCorridor(x, z, 0.26)) continue;
      const sc = 0.65 + rand() * 1.15;
      bankRockItems.push({
        x,
        z,
        sx: sc * (0.9 + rand() * 0.45),
        sy: sc * (0.62 + rand() * 0.42),
        sz: sc * (0.9 + rand() * 0.45),
        rotY: rand() * Math.PI * 2
      });
    }

    const rockGeo = createMossRockGeometry();
    const rockMat = new THREE.MeshStandardMaterial({
      map: g['lapush-rock-map'] || g['rock-map'] || null,
      normalMap: g['lapush-rock-nor'] || g['rock-nor'] || null,
      roughness: 0.92,
      metalness: 0.02,
      color: 0xc8cec8
    });
    this._trackWetMat(rockMat, 0.36, 0xb2bec0);

    const bankRockMesh = new THREE.InstancedMesh(rockGeo, rockMat, bankRockItems.length);
    bankRockMesh.castShadow = true;
    bankRockMesh.receiveShadow = true;
    bankRockItems.forEach((it, i) => {
      const y = getLaPushTerrainHeight(it.x, it.z) - 0.14;
      d.position.set(it.x, y, it.z);
      d.rotation.set(0, it.rotY, 0);
      d.scale.set(it.sx, it.sy, it.sz);
      d.updateMatrix();
      bankRockMesh.setMatrixAt(i, d.matrix);
      col.setHSL(0.25 + (i % 4) * 0.03, 0.12, 0.50 + (i % 3) * 0.07);
      bankRockMesh.setColorAt(i, col);
    });
    bankRockMesh.instanceMatrix.needsUpdate = true;
    bankRockMesh.instanceColor.needsUpdate = true;
    bankRockMesh.frustumCulled = false;
    this.vegetationGroup.add(bankRockMesh);

    const logItems = [];
    for (let i = 0; i < 20; i++) {
      const z = -46.0 + (i / 19) * 92.0 + (rand() - 0.5) * 2.0;
      const edgeX = getLaPushForestEdgeX(z);
      const x = edgeX - (0.45 + rand() * 4.2);
      if (!isClearOfOverlookCorridor(x, z, 0.25)) continue;
      logItems.push({ x, z, rotY: (rand() - 0.5) * Math.PI, scale: 0.72 + rand() * 0.65 });
    }
    const logGeo = new THREE.CylinderGeometry(0.16, 0.22, 4.2, 7);
    logGeo.rotateZ(Math.PI / 2);
    const logMesh = new THREE.InstancedMesh(logGeo, barkMat, logItems.length);
    logItems.forEach((it, i) => {
      const y = getLaPushTerrainHeight(it.x, it.z) + 0.06;
      d.position.set(it.x, y, it.z);
      d.rotation.set((rand() - 0.5) * 0.06, it.rotY, (rand() - 0.5) * 0.1);
      d.scale.setScalar(it.scale);
      d.updateMatrix();
      logMesh.setMatrixAt(i, d.matrix);
    });
    logMesh.instanceMatrix.needsUpdate = true;
    logMesh.frustumCulled = false;
    this.vegetationGroup.add(logMesh);

    // 6. Three-layer dark Pacific Northwest evergreen backdrop (mid overlapping trunks + silhouette cards + far horizon curtains)
    this.buildForestSilhouetteBacking(isClearOfOverlookCorridor, barkMat);

    // 7. Soft warm-white return invitation beacon tucked inside the shaded flank return corridor
    this.buildReturnTrailBeacon();

    this._disposables.push(
      barkMat, firMat, firDepthMat,
      treeTrunkGeo, treeCrownGeo,
      sapTrunkGeo, sapCrownGeo,
      shrubGeo, shrubMat,
      fernGeo, fernMat,
      rockGeo, rockMat,
      logGeo
    );
  }

  createConiferSilhouetteTexture(variant = 'mid') {
    const w = 1024;
    const h = 512;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, w, h);

    const rand = createSeededRandom(variant === 'far' ? 19073 : 42019);

    // Back ridge spires (softer, cool dark charcoal-olive)
    const farCount = 16;
    for (let i = 0; i < farCount; i++) {
      const cx = (i / farCount) * w + (rand() - 0.5) * 32;
      const top = 16 + rand() * 58;
      const span = 58 + rand() * 34;
      const trunkTone = variant === 'far' ? 'rgba(20, 30, 27, 0.72)' : 'rgba(13, 21, 18, 0.86)';
      ctx.fillStyle = trunkTone;
      ctx.fillRect(cx - 3, top + 24, 6, h - top - 24);

      const tiers = 15;
      for (let t = 0; t < tiers; t++) {
        const frac = t / (tiers - 1);
        const yTop = top + frac * (h - top - 26);
        const tierH = 26 + frac * 18;
        const halfW = (0.10 + Math.pow(frac, 0.85) * 0.90) * span * 0.56;
        const alpha = (variant === 'far' ? 0.52 : 0.64) + frac * 0.30;
        ctx.fillStyle = variant === 'far'
          ? `rgba(22, 32, 29, ${alpha.toFixed(2)})`
          : `rgba(15, 24, 20, ${alpha.toFixed(2)})`;
        ctx.beginPath();
        ctx.moveTo(cx, yTop);
        ctx.lineTo(cx - halfW * 0.65, yTop + tierH * 0.62);
        ctx.lineTo(cx - halfW, yTop + tierH);
        ctx.lineTo(cx - halfW * 0.18, yTop + tierH * 0.78);
        ctx.lineTo(cx + halfW * 0.18, yTop + tierH * 0.78);
        ctx.lineTo(cx + halfW, yTop + tierH);
        ctx.lineTo(cx + halfW * 0.65, yTop + tierH * 0.62);
        ctx.closePath();
        ctx.fill();
      }
    }

    // Near mature Douglas fir & western hemlock layer with crisp drooping bough silhouettes & dark visible trunks
    const nearCount = 11;
    for (let i = 0; i < nearCount; i++) {
      const cx = ((i + 0.5) / nearCount) * w + (rand() - 0.5) * 28;
      const top = 8 + (i % 3) * 22 + rand() * 18;
      const span = 68 + rand() * 34;

      const trunkGrad = ctx.createLinearGradient(0, top + 20, 0, h);
      trunkGrad.addColorStop(0, 'rgba(11, 17, 14, 0.78)');
      trunkGrad.addColorStop(1, 'rgba(6, 10, 8, 0.96)');
      ctx.fillStyle = trunkGrad;
      ctx.fillRect(cx - 5, top + 20, 10, h - top - 20);

      const tiers = 16;
      for (let t = 0; t < tiers; t++) {
        const frac = t / (tiers - 1);
        const yTop = top + frac * (h - top - 20);
        const tierH = 28 + frac * 20;
        const halfW = (0.11 + Math.pow(frac, 0.82) * 0.89) * span * 0.62;
        const alpha = 0.72 + frac * 0.25;
        ctx.fillStyle = variant === 'far'
          ? `rgba(16, 25, 22, ${alpha.toFixed(2)})`
          : `rgba(10, 17, 14, ${alpha.toFixed(2)})`;
        ctx.beginPath();
        ctx.moveTo(cx, yTop);
        ctx.lineTo(cx - halfW * 0.72, yTop + tierH * 0.58);
        ctx.lineTo(cx - halfW, yTop + tierH);
        ctx.lineTo(cx - halfW * 0.20, yTop + tierH * 0.80);
        ctx.lineTo(cx + halfW * 0.20, yTop + tierH * 0.80);
        ctx.lineTo(cx + halfW, yTop + tierH);
        ctx.lineTo(cx + halfW * 0.72, yTop + tierH * 0.58);
        ctx.closePath();
        ctx.fill();
      }
    }

    // Shadowed lower woodland gloom blending seamlessly behind foreground shrubs without a flat black stripe
    const floorGrad = ctx.createLinearGradient(0, h * 0.48, 0, h);
    floorGrad.addColorStop(0, 'rgba(9, 15, 12, 0)');
    floorGrad.addColorStop(0.55, 'rgba(8, 14, 11, 0.78)');
    floorGrad.addColorStop(1, 'rgba(6, 11, 9, 0.97)');
    ctx.fillStyle = floorGrad;
    ctx.fillRect(0, h * 0.48, w, h * 0.52);

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.encoding = THREE.sRGBEncoding;
    this._localTextures.push(tex);
    return tex;
  }

  buildForestSilhouetteBacking(isClearOfOverlookCorridor, barkMat) {
    const rand = createSeededRandom(31947);
    const d = this._dummy;
    const col = new THREE.Color();
    const visual = this.getVisualSettings(this.initialMood);
    const fogColor = new THREE.Color(visual.fog);

    const midSilTex = this.createConiferSilhouetteTexture('mid');
    const farSilTex = this.createConiferSilhouetteTexture('far');

    // Layer 2a: Lightweight overlapping dark tree trunks behind inner coastal conifers (creates deep vertical trunk density)
    const darkTrunkItems = [];
    for (let i = 0; i < 115; i++) {
      const z = -58.0 + (i / 114) * 116.0 + (rand() - 0.5) * 1.1;
      const edgeX = getLaPushForestEdgeX(z);
      const depth = 4.6 + rand() * 11.2;
      const x = edgeX - depth;
      if (!isClearOfOverlookCorridor(x, z, 0.28)) continue;
      darkTrunkItems.push({ x, z, scale: 0.85 + rand() * 0.55, rotY: rand() * Math.PI * 2 });
    }
    const midTrunkGeo = new THREE.CylinderGeometry(0.14, 0.36, 24, 5);
    midTrunkGeo.translate(0, 12.0, 0);
    midTrunkGeo.computeBoundingSphere();

    const darkTrunkMat = new THREE.MeshStandardMaterial({
      map: barkMat && barkMat.map ? barkMat.map : null,
      roughness: 0.96,
      metalness: 0.0,
      color: 0x383c39
    });
    const midTrunkMesh = new THREE.InstancedMesh(midTrunkGeo, darkTrunkMat, darkTrunkItems.length);
    darkTrunkItems.forEach((it, i) => {
      const y = getLaPushTerrainHeight(it.x, it.z) - 0.5;
      d.position.set(it.x, y, it.z);
      d.rotation.set((rand() - 0.5) * 0.04, it.rotY, (rand() - 0.5) * 0.04);
      d.scale.setScalar(it.scale);
      d.updateMatrix();
      midTrunkMesh.setMatrixAt(i, d.matrix);
    });
    midTrunkMesh.instanceMatrix.needsUpdate = true;
    midTrunkMesh.frustumCulled = false;
    this.vegetationGroup.add(midTrunkMesh);

    // Layer 2b: Staggered instanced dark evergreen silhouette cards filling middle-distance canopy depth
    const midCardGeo = new THREE.PlaneGeometry(13.5, 25.0);
    midCardGeo.translate(0, 11.4, 0);
    midCardGeo.computeBoundingSphere();

    const midCardMat = new THREE.MeshBasicMaterial({
      map: midSilTex,
      transparent: true,
      alphaTest: 0.10,
      opacity: 0.94,
      depthWrite: true,
      side: THREE.DoubleSide,
      fog: true,
      color: new THREE.Color(0x9aa9a3).lerp(fogColor, 0.38)
    });
    midCardMat.userData = { fogBlend: 0.38, baseHex: 0x9aa9a3 };
    this._silhouetteMats.push(midCardMat);

    const midCardItems = [];
    for (let i = 0; i < 108; i++) {
      const z = -58.0 + (i / 107) * 116.0 + (rand() - 0.5) * 0.9;
      const edgeX = getLaPushForestEdgeX(z);
      const depth = 5.4 + rand() * 10.6;
      const x = edgeX - depth;
      if (!isClearOfOverlookCorridor(x, z, 0.28)) continue;
      // Orient mostly tangential to the cove arc with slight organic jitter
      const nextEdgeX = getLaPushForestEdgeX(z + 2.0);
      const tangentYaw = Math.atan2(nextEdgeX - edgeX, 2.0) + Math.PI * 0.5;
      midCardItems.push({
        x,
        z,
        sx: 0.88 + rand() * 0.44,
        sy: 0.86 + rand() * 0.42,
        rotY: tangentYaw + (rand() - 0.5) * 0.52
      });
    }
    const midCardMesh = new THREE.InstancedMesh(midCardGeo, midCardMat, midCardItems.length);
    midCardItems.forEach((it, i) => {
      const y = getLaPushTerrainHeight(it.x, it.z) - 1.5;
      d.position.set(it.x, y, it.z);
      d.rotation.set(0, it.rotY, 0);
      d.scale.set(it.sx, it.sy, 1);
      d.updateMatrix();
      midCardMesh.setMatrixAt(i, d.matrix);
      col.setHSL(0.36 + (i % 4) * 0.015, 0.10, 0.72 + (i % 5) * 0.06);
      midCardMesh.setColorAt(i, col);
    });
    midCardMesh.instanceMatrix.needsUpdate = true;
    midCardMesh.instanceColor.needsUpdate = true;
    midCardMesh.frustumCulled = false;
    this.vegetationGroup.add(midCardMesh);

    // Layer 3: Dual continuous misty horizon curtains sealing 100% of sky gaps in far atmospheric haze
    const buildCurtain = (depthOffset, baseHeight, baseHex, fogBlend, opacity, tex, skipReturnGap) => {
      const mat = new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        alphaTest: 0.06,
        opacity,
        depthWrite: !skipReturnGap,
        side: THREE.DoubleSide,
        fog: true,
        color: new THREE.Color(baseHex).lerp(fogColor, fogBlend)
      });
      mat.userData = { fogBlend, baseHex };
      this._silhouetteMats.push(mat);
      this._disposables.push(mat);

      const segs = 112;
      const positions = [];
      const uvs = [];
      const indices = [];

      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        const wz = -60.0 + t * 120.0;
        const edgeX = getLaPushForestEdgeX(wz);
        const endHook = smoothstep(Math.abs(wz), LA_PUSH_COVE_HALF_SPAN_Z - 1.5, LA_PUSH_COVE_HALF_SPAN_Z + 11.5);
        const wx = edgeX - depthOffset + endHook * (depthOffset + 13.0);
        const wy = getLaPushTerrainHeight(wx, wz) - 2.4;
        const h = baseHeight + smoothstep(-wz, 20.0, 50.0) * 6.5;

        positions.push(wx, wy, wz);
        positions.push(wx, wy + h, wz);
        uvs.push(t * 10.5, 0, t * 10.5, 1);

        if (i > 0) {
          const prevZ = -60.0 + ((i - 1) / segs) * 120.0;
          const midZ = (wz + prevZ) * 0.5;
          const midX = getLaPushForestEdgeX(midZ) - depthOffset;
          if (skipReturnGap && !isClearOfOverlookCorridor(midX, midZ, 0.25) && midZ > 36.0 && midZ < 45.0) {
            continue;
          }
          const b0 = (i - 1) * 2;
          const t0 = b0 + 1;
          const b1 = i * 2;
          const t1 = b1 + 1;
          indices.push(b0, b1, t0, t0, b1, t1);
        }
      }

      const cGeo = new THREE.BufferGeometry();
      cGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      cGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      cGeo.setIndex(indices);
      cGeo.computeBoundingSphere();

      const cMesh = new THREE.Mesh(cGeo, mat);
      cMesh.frustumCulled = false;
      this.vegetationGroup.add(cMesh);
      this._disposables.push(cGeo);
    };

    // Inner mid-far canopy ridge
    buildCurtain(16.8, 29.0, 0x8ea19c, 0.48, 0.96, midSilTex, true);
    // Outer deep forest silhouette fading into cool blue-grey mist
    buildCurtain(26.2, 35.5, 0xa8bab8, 0.68, 0.92, farSilTex, false);

    this._disposables.push(midTrunkGeo, darkTrunkMat, midCardGeo, midCardMat);
  }

  buildReturnTrailBeacon() {
    const glowCanvas = document.createElement('canvas');
    glowCanvas.width = glowCanvas.height = 128;
    const ctx = glowCanvas.getContext('2d');
    const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 60);
    grad.addColorStop(0.0, 'rgba(255, 249, 232, 0.92)');
    grad.addColorStop(0.42, 'rgba(248, 236, 206, 0.42)');
    grad.addColorStop(1.0, 'rgba(235, 224, 195, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);

    const glowTex = new THREE.CanvasTexture(glowCanvas);
    this._localTextures.push(glowTex);

    const glowGeo = new THREE.PlaneGeometry(3.2, 4.0);
    const glowMat = new THREE.MeshBasicMaterial({
      map: glowTex,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      fog: true
    });
    this._returnGlowMat = glowMat;

    const beacon = new THREE.Mesh(glowGeo, glowMat);
    const bx = LA_PUSH_RETURN_CORRIDOR.entryX;
    const bz = LA_PUSH_RETURN_CORRIDOR.entryZ;
    const by = getLaPushTerrainHeight(bx, bz) + 1.85;
    beacon.position.set(bx, by, bz);
    beacon.lookAt(LA_PUSH_RETURN_CORRIDOR.overlookX, by, LA_PUSH_RETURN_CORRIDOR.overlookZ);
    this.vegetationGroup.add(beacon);

    this._disposables.push(glowGeo, glowMat);
  }

  buildAtmosphere() {
    const mistCanvas = document.createElement('canvas');
    mistCanvas.width = mistCanvas.height = 256;
    const mctx = mistCanvas.getContext('2d');
    const mg = mctx.createRadialGradient(128, 128, 6, 128, 128, 118);
    mg.addColorStop(0.0, 'rgba(218, 226, 228, 0.34)');
    mg.addColorStop(0.36, 'rgba(196, 208, 212, 0.16)');
    mg.addColorStop(0.72, 'rgba(170, 184, 188, 0.05)');
    mg.addColorStop(1.0, 'rgba(160, 174, 178, 0)');
    mctx.fillStyle = mg;
    mctx.fillRect(0, 0, 256, 256);
    const mistTex = new THREE.CanvasTexture(mistCanvas);
    this._localTextures.push(mistTex);

    const visual = this.getVisualSettings(this.initialMood);
    const mistTint = new THREE.Color(visual.mistColor);

    this.mistMat = new THREE.MeshBasicMaterial({
      map: mistTex,
      color: mistTint.clone(),
      transparent: true,
      opacity: visual.mistOpacity,
      depthWrite: false,
      fog: true
    });
    this._lowerMistMat = new THREE.MeshBasicMaterial({
      map: mistTex,
      color: mistTint.clone(),
      transparent: true,
      opacity: visual.mistOpacity * 0.72,
      depthWrite: false,
      fog: true
    });

    const canopyMistGeo = new THREE.PlaneGeometry(26, 10.5);
    const rimMistGeo = new THREE.PlaneGeometry(22, 6.2);
    this.mistPlanes = [];

    // Woodline & headland canopy mist ribbons matching the reference image atmosphere
    for (let i = 0; i < 20; i++) {
      const t = i / 19;
      const wz = -50.0 + t * 98.0;
      const wx = getLaPushForestEdgeX(wz) - (2.8 + (i % 3) * 3.8);
      const mp = new THREE.Mesh(canopyMistGeo, this.mistMat);
      const baseY = getLaPushTerrainHeight(wx, wz) + 6.5 + (i % 3) * 2.2;
      mp.position.set(wx, baseY, wz);
      mp.renderOrder = 2;
      mp.userData = { baseX: wx, baseY, baseZ: wz, phase: i * 0.8 };
      this.vegetationGroup.add(mp);
      this.mistPlanes.push(mp);
    }

    for (let i = 0; i < 14; i++) {
      const t = (i + 0.5) / 14;
      const wz = -46.0 + t * 90.0;
      const wx = getLaPushForestEdgeX(wz) - (0.8 + (i % 2) * 2.4);
      const mp = new THREE.Mesh(rimMistGeo, this._lowerMistMat);
      const baseY = getLaPushTerrainHeight(wx, wz) + 2.1 + (i % 2) * 0.8;
      mp.position.set(wx, baseY, wz);
      mp.renderOrder = 2;
      mp.userData = { baseX: wx, baseY, baseZ: wz, phase: i * 1.15 + 0.5 };
      this.vegetationGroup.add(mp);
      this.mistPlanes.push(mp);
    }

    this.rain = createRainSystem({
      count: 1500,
      spanX: 44,
      spanY: 16,
      spanZ: 56,
      size: 0.24,
      opacity: 0.45,
      initialIntensity: visual.rainIntensity || 0
    });
    this.vegetationGroup.add(this.rain.points);

    this._disposables.push(
      canopyMistGeo, rimMistGeo,
      this.mistMat, this._lowerMistMat,
      this.rain.geo, this.rain.mat
    );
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

    const detailScale = highDetail ? 1.0 : 0.62;
    if (this._fernMesh) {
      this._fernMesh.count = Math.floor(this._fernHighCount * detailScale);
    }
    if (this._shrubMesh) {
      this._shrubMesh.count = Math.floor(this._shrubHighCount * detailScale);
    }

    const camPos = camera && camera.position ? camera.position : playerPos;
    if (camPos) {
      for (let i = 0; i < this.mistPlanes.length; i++) {
        const mp = this.mistPlanes[i];
        mp.position.x = mp.userData.baseX + Math.sin(elapsed * 0.14 + mp.userData.phase) * 1.15;
        mp.lookAt(camPos.x, mp.position.y, camPos.z);
      }
      if (this._skyDome) {
        this._skyDome.position.set(camPos.x, -4.0, camPos.z);
      }
    }

    if (this._oceanUniforms) {
      this._oceanUniforms.uTime.value = elapsed;
    }
    if (this._skyUniforms) {
      this._skyUniforms.uTime.value = elapsed;
    }

    if (this._returnGlowMat) {
      this._returnGlowMat.opacity = 0.44 + Math.sin(elapsed * 1.5) * 0.08;
    }

    updateRainSystem(this.rain, playerPos, dt, highDetail);
  }

  setMood(mood) {
    const key = this._resolveMoodKey(mood);
    const visual = this.getVisualSettings(key);
    const wet = Boolean(visual.wetness || (mood && mood.wetness));
    const rainInt = visual.rainIntensity || 0;
    const fogColor = new THREE.Color(visual.fog);
    const mistTint = new THREE.Color(visual.mistColor);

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
    if (this._beachWetUniform) {
      this._beachWetUniform.value = wet ? 0.65 : 0.0;
    }
    if (this._oceanUniforms) {
      this._oceanUniforms.uWaveAmp.value = visual.waveAmp;
      this._oceanUniforms.uDeepColor.value.setHex(visual.oceanDeep);
      this._oceanUniforms.uShallowColor.value.setHex(visual.oceanShallow);
      this._oceanUniforms.uSkyReflectColor.value.setHex(visual.oceanSkyReflect);
      this._oceanUniforms.uSunColor.value.setHex(visual.oceanSun);
      this._oceanUniforms.uFoamColor.value.setHex(visual.oceanFoam);
      this._oceanUniforms.uFogColor.value.setHex(visual.fog);
      this._oceanUniforms.uFogDensity.value = visual.fogDensity;
    }
    if (this._skyUniforms) {
      this._skyUniforms.uTopColor.value.setHex(visual.skyTop);
      this._skyUniforms.uHorizonColor.value.setHex(visual.skyHorizon);
      this._skyUniforms.uGlowColor.value.setHex(visual.skyGlow);
      this._skyUniforms.uFogColor.value.setHex(visual.fog);
    }

    if (this.mistMat) {
      this.mistMat.opacity = visual.mistOpacity;
      this.mistMat.color.copy(mistTint);
    }
    if (this._lowerMistMat) {
      this._lowerMistMat.opacity = visual.mistOpacity * 0.72;
      this._lowerMistMat.color.copy(mistTint);
    }
    const groundDrop = rainInt > 0 ? 0.35 : 0;
    for (const mp of this.mistPlanes) {
      if (mp.userData && mp.userData.baseY !== undefined) {
        mp.position.y = mp.userData.baseY - groundDrop;
      }
    }
    if (this.rain) {
      this.rain.points.visible = rainInt > 0;
      this.rain.mat.opacity = this.rain.baseOpacity * rainInt;
    }
    if (this._silhouetteMats.length > 0) {
      for (const mat of this._silhouetteMats) {
        if (!mat || !mat.color) continue;
        const blend = mat.userData && typeof mat.userData.fogBlend === 'number' ? mat.userData.fogBlend : 0.54;
        const baseHex = mat.userData && mat.userData.baseHex !== undefined ? mat.userData.baseHex : 0xc5d2ca;
        mat.color.setHex(baseHex).lerp(fogColor, blend);
      }
    }
  }
}
