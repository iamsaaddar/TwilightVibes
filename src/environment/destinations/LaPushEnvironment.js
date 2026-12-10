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
  getLaPushShorelineX,
  getLaPushTerrainHeight,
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
    // Phase 1 active: vegetationGroup + temporary guideGroup
    // Phase 2 future: beachGroup | Phase 3 future: waterGroup
    this.vegetationGroup = new THREE.Group();
    this.vegetationGroup.name = 'LaPushVegetationPhase1';
    this.guideGroup = new THREE.Group();
    this.guideGroup.name = 'LaPushGuidePhase1';
    this.root.add(this.vegetationGroup, this.guideGroup);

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
    this._returnGlowMat = null;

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
        fogDensity: 0.0155,
        dirColor: 0xc2cfd6,
        dirIntensity: 0.72,
        hemiSky: 0x6f808a,
        hemiGround: 0x161f1b,
        hemiIntensity: 0.78,
        mistOpacity: 0.36,
        mistColor: 0xaab8bf,
        cameraFar: 185,
        bloomStrength: 0.06,
        godRaysExposure: 0.025,
        godRaysTint: [0.76, 0.85, 0.88],
        gradeStrength: 0.56,
        newMoonStrength: 0.0,
        twilightStrength: 0.0,
        grainAmount: 0.013,
        wetness: true,
        rainIntensity: 0.88
      };
    }
    if (key === 'overcast') {
      return {
        sky: 0x8e8a80,
        fog: 0x898479,
        fogDensity: 0.0112,
        dirColor: 0xf2e1c7,
        dirIntensity: 1.05,
        hemiSky: 0xc8c0b2,
        hemiGround: 0x332c22,
        hemiIntensity: 0.88,
        mistOpacity: 0.24,
        mistColor: 0xcfc8ba,
        cameraFar: 185,
        bloomStrength: 0.08,
        godRaysExposure: 0.055,
        godRaysTint: [0.96, 0.90, 0.78],
        gradeStrength: 0.0,
        newMoonStrength: 0.88,
        twilightStrength: 0.0,
        grainAmount: 0.014,
        wetness: false,
        rainIntensity: 0.0
      };
    }
    // Default 'twilight' mood: overcast cool Pacific Northwest misty slate-teal
    return {
      sky: 0x3b4d51,
      fog: 0x4b5f62,
      fogDensity: 0.0142,
      dirColor: 0xc0d5d4,
      dirIntensity: 0.82,
      hemiSky: 0x7b9898,
      hemiGround: 0x16241c,
      hemiIntensity: 0.84,
      mistOpacity: 0.33,
      mistColor: 0x9ab5b5,
      cameraFar: 185,
      bloomStrength: 0.07,
      godRaysExposure: 0.04,
      godRaysTint: [0.72, 0.88, 0.90],
      gradeStrength: 0.0,
      newMoonStrength: 0.0,
      twilightStrength: 0.88,
      grainAmount: 0.013,
      wetness: false,
      rainIntensity: 0.0
    };
  }

  init() {
    if (this.state !== ENV_STATE.UNINITIALIZED) return;
    if (!this.root.parent) {
      this.scene.add(this.root);
    }
    this.root.visible = false;

    this.buildForestTerrain();
    this.buildPhase1GuideSurface();
    this.buildForestWall();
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
    ['lapush-forest-composite', 'lapush-floor-map', 'lapush-floor-nor', 'lapush-floor-rough', 'lapush-rock-map', 'lapush-rock-nor', 'lapush-bark-map', 'lapush-bark-nor', 'lapush-guide-surface'].forEach((k) => {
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
    while (this.guideGroup.children.length > 0) {
      this.guideGroup.remove(this.guideGroup.children[0]);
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

        // Keep exact spec height across the forest wall and overlook ramp; tuck interior beach slightly below the guide plane
        const rawY = getLaPushTerrainHeight(wx, wz);
        const beachDropMask = smoothstep(-forestDepth, 0.8, 2.2) * (1.0 - smoothstep(corridorMask, 0.08, 0.35));
        const wy = rawY - beachDropMask * 0.22;

        positions.push(wx, wy, wz);
        uvs.push(wx * 0.16, wz * 0.16);

        const deepForest = smoothstep(forestDepth, 0.2, 7.5);
        const bankRim = smoothstep(forestDepth, -0.6, 1.8);
        const trailMask = smoothstep(corridorMask, 0.25, 0.85);
        const mossTone = 0.5 + 0.5 * Math.sin(wx * 0.31 + wz * 0.27);

        let cr = THREE.MathUtils.lerp(0.32, 0.18, deepForest);
        let cg = THREE.MathUtils.lerp(0.36, 0.24 + mossTone * 0.05, deepForest);
        let cb = THREE.MathUtils.lerp(0.28, 0.16, deepForest);

        // Dark needle-rich forest bank edge transitioning into the overlook
        cr = THREE.MathUtils.lerp(cr, 0.24, bankRim * 0.35);
        cg = THREE.MathUtils.lerp(cg, 0.29, bankRim * 0.35);
        cb = THREE.MathUtils.lerp(cb, 0.21, bankRim * 0.35);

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
      color: 0xd0d6cc
    });

    const terrainMesh = new THREE.Mesh(geo, mat);
    terrainMesh.receiveShadow = true;
    terrainMesh.frustumCulled = false;
    this.vegetationGroup.add(terrainMesh);
    this._trackWetMat(mat, 0.42, 0xbec9c4);
    this._disposables.push(geo, mat);
  }

  buildPhase1GuideSurface() {
    const g = this.textures;

    // 1. Simple Phase 1 C-curve guide surface showing the beach area bounded by the forest edge & shoreline
    const segsZ = 96;
    const segsU = 18;
    const zStart = -LA_PUSH_COVE_HALF_SPAN_Z - 1.5;
    const zEnd = LA_PUSH_COVE_HALF_SPAN_Z + 1.5;

    const positions = [];
    const uvs = [];
    const colors = [];
    const indices = [];

    const forestLinePts = [];
    const shoreLinePts = [];

    for (let iz = 0; iz <= segsZ; iz++) {
      const tz = iz / segsZ;
      const wz = zStart + (zEnd - zStart) * tz;
      const fEdgeX = getLaPushForestEdgeX(wz) - 0.35;
      const sEdgeX = getLaPushShorelineX(wz);

      forestLinePts.push(new THREE.Vector3(fEdgeX + 0.35, getLaPushTerrainHeight(fEdgeX + 0.35, wz) + 0.055, wz));
      shoreLinePts.push(new THREE.Vector3(sEdgeX, getLaPushTerrainHeight(sEdgeX, wz) + 0.055, wz));

      for (let iu = 0; iu <= segsU; iu++) {
        const tu = iu / segsU;
        const wx = fEdgeX + (sEdgeX - fEdgeX) * tu;
        const wy = getLaPushTerrainHeight(wx, wz) + 0.015;
        positions.push(wx, wy, wz);
        uvs.push(wx * 0.22, wz * 0.22);

        // Subtle gradient across guide surface from forest side to shoreline curve so C-shape reads cleanly
        const cMix = smoothstep(tu, 0.0, 1.0);
        const cr = THREE.MathUtils.lerp(0.56, 0.45, cMix);
        const cg = THREE.MathUtils.lerp(0.57, 0.48, cMix);
        const cb = THREE.MathUtils.lerp(0.54, 0.49, cMix);
        colors.push(cr, cg, cb);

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

    const guideGeo = new THREE.BufferGeometry();
    guideGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    guideGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    guideGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    guideGeo.setIndex(indices);
    guideGeo.computeVertexNormals();
    guideGeo.computeBoundingSphere();

    const guideMat = new THREE.MeshStandardMaterial({
      map: g['lapush-guide-surface'] || null,
      roughness: 0.92,
      metalness: 0.02,
      vertexColors: true,
      color: 0xffffff
    });
    const guideMesh = new THREE.Mesh(guideGeo, guideMat);
    guideMesh.receiveShadow = true;
    guideMesh.frustumCulled = false;
    this.guideGroup.add(guideMesh);
    this._disposables.push(guideGeo, guideMat);

    // 2. Clean C-curve boundary lines tracing forest edge & future shoreline
    const forestLineGeo = new THREE.BufferGeometry().setFromPoints(forestLinePts);
    const shoreLineGeo = new THREE.BufferGeometry().setFromPoints(shoreLinePts);
    const forestLineMat = new THREE.LineBasicMaterial({ color: 0x7e9678, transparent: true, opacity: 0.65 });
    const shoreLineMat = new THREE.LineBasicMaterial({ color: 0x9eb8c2, transparent: true, opacity: 0.78 });

    const forestLine = new THREE.Line(forestLineGeo, forestLineMat);
    const shoreLine = new THREE.Line(shoreLineGeo, shoreLineMat);
    forestLine.frustumCulled = false;
    shoreLine.frustumCulled = false;
    this.guideGroup.add(forestLine, shoreLine);
    this._disposables.push(forestLineGeo, shoreLineGeo, forestLineMat, shoreLineMat);

    // 3. Muted flat placeholder sheet on the open ocean side (+X) for Phase 1 C-curve legibility
    const oceanGeo = new THREE.PlaneGeometry(240, 280);
    oceanGeo.rotateX(-Math.PI / 2);
    const oceanMat = new THREE.MeshBasicMaterial({
      color: 0x35444c,
      fog: true
    });
    const oceanSheet = new THREE.Mesh(oceanGeo, oceanMat);
    oceanSheet.position.set(112, -0.02, -2);
    oceanSheet.frustumCulled = false;
    this.guideGroup.add(oceanSheet);
    this._disposables.push(oceanGeo, oceanMat);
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

    // 1. Tall coastal conifers wrapping the entire C-arc + north headland ridge + south flank
    const treeItems = [];

    // Hero foreground framing conifers on the left flank of the elevated overlook (matching the reference frame)
    const heroFraming = [
      { x: -5.4, z: 31.6, scale: 0.96, rotY: 0.4, tier: 0 },
      { x: -8.6, z: 30.2, scale: 1.08, rotY: 1.9, tier: 0 },
      { x: -6.9, z: 27.6, scale: 0.88, rotY: 2.7, tier: 0 }
    ];
    for (const h of heroFraming) {
      treeItems.push(h);
    }

    // Inner dense coastal conifer wall (irregular depth 1.3..8.5m behind beach edge)
    for (let i = 0; i < 235; i++) {
      const z = -56.0 + (i / 234) * 112.0 + (rand() - 0.5) * 0.9;
      const edgeX = getLaPushForestEdgeX(z);
      const depth = 1.35 + Math.pow(rand(), 0.85) * 7.4;
      const x = edgeX - depth;
      if (!isClearOfOverlookCorridor(x, z, 0.24)) continue;
      treeItems.push({
        x,
        z,
        scale: 0.78 + rand() * 0.52,
        rotY: rand() * Math.PI * 2,
        tier: 0
      });
    }

    // Mid & deep outer conifer forest (depth 8.0..26.0m) + full north headland crown (-Z)
    for (let i = 0; i < 255; i++) {
      const z = -61.0 + (i / 254) * 120.0 + (rand() - 0.5) * 1.4;
      const edgeX = getLaPushForestEdgeX(z);
      const depth = 8.2 + rand() * 18.5;
      const x = edgeX - depth;
      if (!isClearOfOverlookCorridor(x, z, 0.28)) continue;
      treeItems.push({
        x,
        z,
        scale: 0.92 + rand() * 0.58,
        rotY: rand() * Math.PI * 2,
        tier: 1
      });
    }

    // Dense curving arm tips closing off both +Z south flank and -Z north headland cliff
    for (let side of [-1, 1]) {
      const tipStartZ = side * (LA_PUSH_COVE_HALF_SPAN_Z - 2.5);
      for (let i = 0; i < 58; i++) {
        const tz = tipStartZ + side * rand() * 13.5;
        const shoreX = getLaPushShorelineX(tz);
        const edgeX = getLaPushForestEdgeX(tz);
        // Wrap trees across the headland width on far ends
        const x = edgeX - 18.0 + rand() * Math.max(12.0, shoreX - edgeX + 16.0);
        if (!isClearOfOverlookCorridor(x, tz, 0.25)) continue;
        treeItems.push({
          x,
          z: tz,
          scale: 0.84 + rand() * 0.54,
          rotY: rand() * Math.PI * 2,
          tier: side < 0 ? 1 : 0
        });
      }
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

      const shade = it.tier === 0 ? 0.34 : 0.24;
      col.setHSL(0.29 + (i % 5) * 0.011, 0.20, shade + (i % 4) * 0.038);
      treeCrowns.setColorAt(i, col);
    });
    treeTrunks.instanceMatrix.needsUpdate = true;
    treeCrowns.instanceMatrix.needsUpdate = true;
    treeCrowns.instanceColor.needsUpdate = true;
    treeTrunks.frustumCulled = false;
    treeCrowns.frustumCulled = false;
    this.vegetationGroup.add(treeTrunks, treeCrowns);

    // 2. Young sub-canopy saplings filling lower trunk gaps along the forest boundary & return corridor
    const sapItems = [];
    for (let i = 0; i < 165; i++) {
      const z = -54.0 + (i / 164) * 108.0 + (rand() - 0.5) * 0.8;
      const edgeX = getLaPushForestEdgeX(z);
      const x = edgeX - (0.7 + rand() * 11.5);
      if (!isClearOfOverlookCorridor(x, z, 0.22)) continue;
      sapItems.push({ x, z, scale: 0.65 + rand() * 0.55, rotY: rand() * Math.PI * 2 });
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
      col.setHSL(0.28 + (i % 4) * 0.012, 0.22, 0.38 + (i % 3) * 0.045);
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

    // 5. Moss-covered forest bank boulders & decaying mossy forest logs embedded along the vegetation rim (never inside the beach guide)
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

    // 6. Continuous dark evergreen silhouette curtain behind the woods (seals 100% of gaps behind trees)
    this.buildForestSilhouetteBacking(isClearOfOverlookCorridor);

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

  createConiferSilhouetteTexture() {
    const w = 512;
    const h = 256;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, w, h);

    // Deep background spire layer
    const spires = [22, 78, 134, 192, 248, 306, 366, 424, 482];
    spires.forEach((cx, idx) => {
      const top = 12 + (idx % 3) * 14;
      const span = 52 + (idx % 2) * 10;
      for (let t = 0; t < 11; t++) {
        const frac = t / 10;
        const yTop = top + frac * (h - top - 16);
        const tierH = 22 + frac * 15;
        const halfW = (0.14 + frac * 0.86) * span * 0.62;
        ctx.fillStyle = `rgba(14, 24, 19, ${(0.58 + frac * 0.34).toFixed(2)})`;
        ctx.beginPath();
        ctx.moveTo(cx, yTop);
        ctx.lineTo(cx - halfW, yTop + tierH);
        ctx.lineTo(cx + halfW, yTop + tierH);
        ctx.closePath();
        ctx.fill();
      }
    });

    // Solid shadowed lower understory floor
    const floorGrad = ctx.createLinearGradient(0, h * 0.5, 0, h);
    floorGrad.addColorStop(0, 'rgba(10, 18, 14, 0)');
    floorGrad.addColorStop(0.55, 'rgba(9, 16, 13, 0.86)');
    floorGrad.addColorStop(1, 'rgba(7, 13, 10, 0.99)');
    ctx.fillStyle = floorGrad;
    ctx.fillRect(0, h * 0.5, w, h * 0.5);

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.encoding = THREE.sRGBEncoding;
    this._localTextures.push(tex);
    return tex;
  }

  buildForestSilhouetteBacking(isClearOfOverlookCorridor) {
    const silTex = this.createConiferSilhouetteTexture();
    const visual = this.getVisualSettings(this.initialMood);
    const fogColor = new THREE.Color(visual.fog);
    const tint = new THREE.Color(0xc5d2ca).lerp(fogColor, 0.54);

    const curtainMat = new THREE.MeshBasicMaterial({
      map: silTex,
      transparent: true,
      alphaTest: 0.08,
      opacity: 0.96,
      depthWrite: true,
      side: THREE.DoubleSide,
      fog: true,
      color: tint.clone()
    });
    curtainMat.userData = { fogBlend: 0.54, baseHex: 0xc5d2ca };
    this._silhouetteMats.push(curtainMat);
    this._disposables.push(curtainMat);

    // Build continuous C-arc curtain behind depth ~23.5m + curving across outer north & south ends
    const segs = 110;
    const positions = [];
    const uvs = [];
    const indices = [];

    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const wz = -59.0 + t * 118.0;
      const edgeX = getLaPushForestEdgeX(wz);
      const endHook = smoothstep(Math.abs(wz), LA_PUSH_COVE_HALF_SPAN_Z - 1.0, LA_PUSH_COVE_HALF_SPAN_Z + 11.0);
      const wx = edgeX - 23.5 + endHook * 36.0;
      const wy = getLaPushTerrainHeight(wx, wz) - 2.2;
      const h = 29.0 + smoothstep(-wz, 20.0, 50.0) * 6.0;

      positions.push(wx, wy, wz);
      positions.push(wx, wy + h, wz);
      uvs.push(t * 14.0, 0, t * 14.0, 1);

      if (i > 0) {
        const prevZ = -59.0 + ((i - 1) / segs) * 118.0;
        const midZ = (wz + prevZ) * 0.5;
        const midX = getLaPushForestEdgeX(midZ) - 23.5;
        // Leave an opening only where the rear return trail enters from the downhill arch
        if (!isClearOfOverlookCorridor(midX, midZ, 0.25) && midZ > 36.0 && midZ < 45.0) {
          continue;
        }
        const b0 = (i - 1) * 2;
        const t0 = b0 + 1;
        const b1 = i * 2;
        const t1 = b1 + 1;
        indices.push(b0, b1, t0, t0, b1, t1);
      }
    }

    const curtainGeo = new THREE.BufferGeometry();
    curtainGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    curtainGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    curtainGeo.setIndex(indices);
    curtainGeo.computeBoundingSphere();

    const curtainMesh = new THREE.Mesh(curtainGeo, curtainMat);
    curtainMesh.frustumCulled = false;
    this.vegetationGroup.add(curtainMesh);
    this._disposables.push(curtainGeo);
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
