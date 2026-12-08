import { SIMULATION_DEFAULTS } from '../../config/settings.js';
import { ENV_STATE } from '../../world/JourneyRegistry.js';
import { createRainSystem, updateRainSystem } from '../Atmosphere.js';
import { createCrossCardGeometry, getCrownTextures } from '../Vegetation.js';
import { preloadMeadowTextures } from './MeadowAssets.js';
import { MeadowNavigation } from './MeadowNavigation.js';
import {
  getMeadowFlowerDensity,
  getMeadowRimInfo,
  getMeadowRimRadius,
  getMeadowTerrainHeight,
  MEADOW_ENTRY_SPAWN,
  MEADOW_RETURN_PASSAGE_END_Z,
  MEADOW_RETURN_PASSAGE_START_Z,
  MEADOW_RETURN_TRIGGER_Z,
  pickMeadowWildflowerSpecies,
  smoothstep
} from './MeadowSpec.js';

const THREE = window.THREE;

function createSeededRandom(seed = 73915) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function createCrossTuftGeometry(width, height, quads = 3, uvRect = null) {
  const pos = [];
  const nor = [];
  const uv = [];
  const u0 = uvRect ? uvRect[0] : 0;
  const v0 = uvRect ? uvRect[1] : 0;
  const u1 = uvRect ? uvRect[2] : 1;
  const v1 = uvRect ? uvRect[3] : 1;

  for (let q = 0; q < quads; q++) {
    const ang = (q / quads) * Math.PI;
    const plane = new THREE.PlaneGeometry(width, height, 1, 1);
    plane.translate(0, height * 0.48, 0);

    const pAttr = plane.attributes.position;
    const tilt = (q % 2 === 0 ? 1 : -1) * 0.14;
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
    for (let i = 0; i < uAttr.count; i++) {
      const uu = q % 2 === 1 ? 1 - uAttr.getX(i) : uAttr.getX(i);
      const vv = uAttr.getY(i);
      uAttr.setXY(i, u0 + uu * (u1 - u0), v0 + vv * (v1 - v0));
    }

    plane.computeVertexNormals();
    const np = plane.toNonIndexed();
    pos.push(...np.attributes.position.array);
    nor.push(...np.attributes.normal.array);
    uv.push(...np.attributes.uv.array);
    plane.dispose();
    np.dispose();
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
    const w = q < 3 ? 1.75 : 1.9;
    const h = q < 3 ? 1.55 : 1.25;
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
      p.setXYZ(i, lx * cosA - tz * sinA, ty - 0.03, lx * sinA + tz * cosA);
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
    const ridge = Math.sin(nx * 4.5 + ny * 3.0) * Math.cos(nz * 4.1 - nx * 2.1) * 0.17;
    const radial = 1.0 + ridge;
    let py = vy * radial * 0.62;
    if (py < -0.2) py = -0.2 + (py + 0.2) * 0.25;
    pos.setXYZ(i, vx * radial, py, vz * radial);
  }
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

function createMeadowBugGeometry() {
  // Tiny V-winged moth / meadow bug silhouette (~8cm span), pivot at body spine (y = 0)
  const positions = [
    // Left wing (2 triangles)
    0, 0, 0.018,
    -0.044, 0.022, 0.012,
    -0.036, 0.016, -0.022,
    0, 0, 0.018,
    -0.036, 0.016, -0.022,
    0, 0, -0.020,
    // Right wing (2 triangles)
    0, 0, 0.018,
    0.036, 0.016, -0.022,
    0.044, 0.022, 0.012,
    0, 0, 0.018,
    0, 0, -0.020,
    0.036, 0.016, -0.022
  ];
  const uvs = [
    0, 1, 1, 0.8, 1, 0.1,
    0, 1, 1, 0.1, 0, 0,
    0, 1, 1, 0.1, 1, 0.8,
    0, 1, 0, 0, 1, 0.1
  ];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

export class MeadowEnvironment {
  constructor(scene, renderer, textures, initialMood = SIMULATION_DEFAULTS.currentMood) {
    this.id = 'meadow';
    this.title = 'The Hidden Meadow';
    this.scene = scene;
    this.renderer = renderer;
    this.textures = textures;
    this.initialMood = initialMood;
    this.state = ENV_STATE.UNINITIALIZED;

    this.root = new THREE.Group();
    this.root.name = 'MeadowEnvironment';
    this.root.visible = false;

    this.navigation = new MeadowNavigation();
    this.windUniforms = [];
    this.mistMat = null;
    this.mistPlanes = [];
    this.shaftMat = null;
    this.shaftPlanes = [];
    this.motePoints = null;
    this.fireflyPoints = null;
    this.fireflyMat = null;
    this._fireflyHighCount = 0;
    this._bugMesh = null;
    this._bugItems = [];
    this._bugHighCount = 0;

    this._grassShortMesh = null;
    this._grassTallMesh = null;
    this._flowerMeshes = [];
    this._fernMesh = null;
    this._shrubMesh = null;

    this._grassShortHighCount = 0;
    this._grassTallHighCount = 0;
    this._flowerHighCounts = [];
    this._fernHighCount = 0;
    this._shrubHighCount = 0;
    this._silhouetteMats = [];
    this._wettableMats = [];
    this._lowerMistMat = null;
    this.rain = null;

    this._dummy = new THREE.Object3D();
    this._disposables = [];
    this._localTextures = [];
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

  static async preload(renderer, sharedTextures, onProgress) {
    return preloadMeadowTextures(renderer, sharedTextures, onProgress);
  }

  getVisualSettings(moodKey) {
    // Cool Pacific Northwest woodland clearing — Rainy Weather ('dawn'), New Moon ('overcast'), or Twilight
    if (moodKey === 'dawn') {
      return {
        sky: 0x2b393f,
        fog: 0x334247,
        fogDensity: 0.0215,
        dirColor: 0xbacbcc,
        dirIntensity: 0.72,
        hemiSky: 0x6c828a,
        hemiGround: 0x17211a,
        hemiIntensity: 0.76,
        mistOpacity: 0.35,
        shaftOpacity: 0.025,
        cameraFar: 98,
        bloomStrength: 0.065,
        godRaysExposure: 0.03,
        godRaysTint: [0.76, 0.85, 0.88],
        gradeStrength: 0.55,
        newMoonStrength: 0.0,
        grainAmount: 0.013,
        wetness: true,
        rainIntensity: 0.85
      };
    }
    if (moodKey === 'overcast') {
      return {
        sky: 0x979082,
        fog: 0x928a79,
        fogDensity: 0.0132,
        dirColor: 0xf7e3c4,
        dirIntensity: 1.24,
        hemiSky: 0xd2c7b2,
        hemiGround: 0x423727,
        hemiIntensity: 0.96,
        mistOpacity: 0.19,
        mistColor: 0xd8cbb6,
        shaftOpacity: 0.07,
        cameraFar: 98,
        bloomStrength: 0.095,
        godRaysExposure: 0.075,
        godRaysTint: [1.0, 0.89, 0.72],
        gradeStrength: 0.0,
        newMoonStrength: 1.0,
        twilightStrength: 0.0,
        grainAmount: 0.015
      };
    }
    // Default 'twilight' mood tuned specifically for the emerald-cool Twilight (2008) clearing
    return {
      sky: 0x2d4b4d,
      fog: 0x3b6564,
      fogDensity: 0.0215,
      dirColor: 0xbce3db,
      dirIntensity: 0.84,
      hemiSky: 0x76aca7,
      hemiGround: 0x152b1c,
      hemiIntensity: 0.88,
      mistOpacity: 0.32,
      mistColor: 0x8fc7c0,
      shaftOpacity: 0.055,
      cameraFar: 98,
      bloomStrength: 0.08,
      godRaysExposure: 0.05,
      godRaysTint: [0.68, 0.92, 0.90],
      gradeStrength: 0.0,
      newMoonStrength: 0.0,
      twilightStrength: 0.92,
      grainAmount: 0.013
    };
  }

  init() {
    if (this.state !== ENV_STATE.UNINITIALIZED) return;
    if (!this.root.parent) {
      this.scene.add(this.root);
    }
    this.root.visible = false;

    this.buildTerrain();
    this.buildMeadowGrass();
    this.buildWildflowers();
    this.buildWoodlandWall();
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
    ['meadow-composite-ground', 'meadow-ground-nor', 'meadow-ground-rough', 'rock-map', 'rock-nor', 'rock-rough', 'bark-map', 'bark-nor', 'bark-rough'].forEach((k) => {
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
    this.windUniforms = [];
    this.mistPlanes = [];
    this.mistMat = null;
    this.shaftPlanes = [];
    this.shaftMat = null;
    this.motePoints = null;
    this.rain = null;
    this.fireflyPoints = null;
    this.fireflyMat = null;
    this._fireflyHighCount = 0;
    this._bugMesh = null;
    this._bugItems = [];
    this._bugHighCount = 0;
    this._grassShortMesh = null;
    this._grassTallMesh = null;
    this._flowerMeshes = [];
    this._fernMesh = null;
    this._shrubMesh = null;
    this._silhouetteMats = [];
    this._lowerMistMat = null;
    this.root.visible = false;
    this.state = ENV_STATE.UNINITIALIZED;
  }

  getNavigation() {
    return this.navigation;
  }

  getTerrainHeight(x, z) {
    return getMeadowTerrainHeight(x, z);
  }

  getEntrySpawn(entry = null) {
    if (entry && entry.x !== undefined && entry.z !== undefined) {
      const y = getMeadowTerrainHeight(entry.x, entry.z) + SIMULATION_DEFAULTS.playerHeight;
      return {
        position: { x: entry.x, y, z: entry.z },
        yaw: typeof entry.yaw === 'number' ? entry.yaw : MEADOW_ENTRY_SPAWN.yaw,
        pitch: typeof entry.pitch === 'number' ? entry.pitch : MEADOW_ENTRY_SPAWN.pitch
      };
    }
    const y = getMeadowTerrainHeight(MEADOW_ENTRY_SPAWN.x, MEADOW_ENTRY_SPAWN.z) + SIMULATION_DEFAULTS.playerHeight;
    return {
      position: { x: MEADOW_ENTRY_SPAWN.x, y, z: MEADOW_ENTRY_SPAWN.z },
      yaw: MEADOW_ENTRY_SPAWN.yaw,
      pitch: MEADOW_ENTRY_SPAWN.pitch
    };
  }

  checkPortalTrigger(playerPos) {
    if (!playerPos) return null;
    if (playerPos.z >= MEADOW_RETURN_TRIGGER_Z && Math.abs(playerPos.x) <= 2.2) {
      return {
        targetId: 'uphill-path',
        entryPoint: 'retreat',
        entry: { s: 112.4, lookS: 105.0 }
      };
    }
    return null;
  }

  injectWind(material, heightDiv = 0.75, strength = 0.11) {
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = { value: 0 };
      shader.uniforms.uWindDir = { value: new THREE.Vector2(0.75, 0.35) };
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
        float t = uTime * 0.72;
        float wave = sin(dot(worldXZ, uWindDir) * 1.45 + t) * 0.55
                   + sin(dot(worldXZ, uWindDir * 2.9) + t * 1.65) * 0.18;
        transformed.x += uWindDir.x * wave * pow(windHeight, 1.8) * ${strength.toFixed(3)};
        transformed.z += uWindDir.y * wave * pow(windHeight, 1.8) * ${strength.toFixed(3)};
        transformed.y -= abs(wave) * pow(windHeight, 1.8) * 0.01;
        `
      );
    };
  }

  buildTerrain() {
    const g = this.textures;
    const size = 116;
    const segs = 98;

    const positions = [];
    const uvs = [];
    const colors = [];
    const indices = [];

    for (let iz = 0; iz <= segs; iz++) {
      const tz = iz / segs;
      const wz = (tz - 0.5) * size;

      for (let ix = 0; ix <= segs; ix++) {
        const tx = ix / segs;
        const wx = (tx - 0.5) * size;
        const wy = getMeadowTerrainHeight(wx, wz);

        positions.push(wx, wy, wz);
        uvs.push(wx * 0.23, wz * 0.23);

        const { r, rimR } = getMeadowRimInfo(wx, wz);
        const rimSkirt = smoothstep(r, rimR - 3.6, rimR + 1.8);
        const insideWoods = smoothstep(r, rimR - 1.8, rimR + 7.2);
        const dapple = 0.5 + 0.5 * Math.sin(wx * 0.44 + wz * 0.29) * Math.cos(wx * 0.31 - wz * 0.41);
        const sunlitCrest = Math.exp(-((wx + 1.8) ** 2 + (wz + 4.2) ** 2) / 62.0);
        const entryFootpath = smoothstep(wz, 18.0, 23.2) * (1.0 - smoothstep(Math.abs(wx), 0.75, 2.05));

        // Muted olive meadow turf fading organically through dappled canopy shade into deep woodland floor shadow
        let cr = THREE.MathUtils.lerp(0.64, 0.34, rimSkirt * (0.65 + dapple * 0.35));
        let cg = THREE.MathUtils.lerp(0.70, 0.42, rimSkirt * (0.65 + dapple * 0.35));
        let cb = THREE.MathUtils.lerp(0.50, 0.29, rimSkirt * (0.65 + dapple * 0.35));

        cr = THREE.MathUtils.lerp(cr, 0.13, insideWoods);
        cg = THREE.MathUtils.lerp(cg, 0.20, insideWoods);
        cb = THREE.MathUtils.lerp(cb, 0.14, insideWoods);

        cr = THREE.MathUtils.lerp(cr, 0.79, sunlitCrest * 0.42);
        cg = THREE.MathUtils.lerp(cg, 0.83, sunlitCrest * 0.42);
        cb = THREE.MathUtils.lerp(cb, 0.63, sunlitCrest * 0.35);

        // Worn mossy dirt path at the south bush passage
        cr = THREE.MathUtils.lerp(cr, 0.38, entryFootpath * 0.68);
        cg = THREE.MathUtils.lerp(cg, 0.38, entryFootpath * 0.68);
        cb = THREE.MathUtils.lerp(cb, 0.29, entryFootpath * 0.68);

        colors.push(cr, cg, cb);

        if (iz > 0 && ix > 0) {
          const row = segs + 1;
          const a = (iz - 1) * row + (ix - 1);
          const b = a + 1;
          const c = iz * row + (ix - 1);
          const d = c + 1;
          // CCW front-facing upward (+Y)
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
      map: g['meadow-composite-ground'] || g['meadow-ground-map'] || g['ground-map'],
      normalMap: g['meadow-ground-nor'] || g['ground-nor'],
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: g['meadow-ground-rough'] || g['ground-rough'],
      roughness: 0.94,
      metalness: 0.02,
      vertexColors: true,
      color: 0xffffff
    });

    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    this.root.add(mesh);
    this._trackWetMat(mat, 0.40, 0xc4cec8);
    this._disposables.push(geo, mat);
  }

  buildMeadowGrass() {
    const rand = createSeededRandom(91321);
    const g = this.textures;
    const d = this._dummy;
    const col = new THREE.Color();

    const shortItems = [];
    const tallItems = [];

    // Sample organic grass scatter across the entire clearing + feather slightly into the shrub skirt
    let attempts = 0;
    while (shortItems.length < 3600 && attempts < 14000) {
      attempts++;
      const angle = rand() * Math.PI * 2;
      const rimR = getMeadowRimRadius(angle);
      const radius = Math.sqrt(rand()) * (rimR - 0.6);
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;

      // Leave narrow worn path clear in the south entry passage
      if (z > 19.2 && Math.abs(x) < 0.85 && rand() < 0.78) continue;

      const edgeDist = rimR - radius;
      const sc = (0.68 + rand() * 0.56) * (0.72 + smoothstep(edgeDist, 0.2, 4.5) * 0.34);
      shortItems.push({ x, z, scale: sc, rotY: rand() * Math.PI * 2, edgeDist });
    }

    attempts = 0;
    while (tallItems.length < 1300 && attempts < 7000) {
      attempts++;
      const angle = rand() * Math.PI * 2;
      const rimR = getMeadowRimRadius(angle);
      const radius = Math.sqrt(rand()) * (rimR - 1.2);
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;

      if (z > 18.8 && Math.abs(x) < 1.1) continue;

      // Cluster tall wild grass naturally in patches
      const patch = Math.sin(x * 0.25 + z * 0.19) * 0.5 + 0.5;
      if (rand() > 0.35 + patch * 0.6) continue;

      tallItems.push({
        x,
        z,
        scale: 0.78 + rand() * 0.65,
        rotY: rand() * Math.PI * 2,
        edgeDist: rimR - radius
      });
    }

    const shortGeo = createCrossTuftGeometry(0.95, 0.48, 3);
    const shortMat = new THREE.MeshStandardMaterial({
      map: g['meadow-grass1-map'],
      alphaMap: g['meadow-grass1-alpha'],
      alphaTest: 0.36,
      side: THREE.DoubleSide,
      roughness: 0.76,
      metalness: 0.02,
      color: 0xd9e0c6
    });
    this.injectWind(shortMat, 0.55, 0.085);

    this._grassShortHighCount = shortItems.length;
    const shortMesh = new THREE.InstancedMesh(shortGeo, shortMat, shortItems.length);
    shortMesh.receiveShadow = true;
    shortItems.forEach((it, i) => {
      const y = getMeadowTerrainHeight(it.x, it.z) - 0.03;
      d.position.set(it.x, y, it.z);
      d.rotation.set(0, it.rotY, 0);
      d.scale.setScalar(it.scale);
      d.updateMatrix();
      shortMesh.setMatrixAt(i, d.matrix);

      const sunlit = Math.exp(-((it.x + 1.8) ** 2 + (it.z + 4.2) ** 2) / 70.0);
      const rimShade = smoothstep(it.edgeDist, 0.0, 5.5);
      col.setHSL(
        0.22 + (i % 7) * 0.008,
        0.24 + (i % 5) * 0.025,
        THREE.MathUtils.lerp(0.32, 0.58 + sunlit * 0.18, rimShade)
      );
      shortMesh.setColorAt(i, col);
    });
    shortMesh.instanceMatrix.needsUpdate = true;
    shortMesh.instanceColor.needsUpdate = true;
    shortMesh.frustumCulled = false;
    this.root.add(shortMesh);
    this._grassShortMesh = shortMesh;

    const tallGeo = createCrossTuftGeometry(0.92, 0.78, 3);
    const tallMat = new THREE.MeshStandardMaterial({
      map: g['meadow-grass2-map'] || g['meadow-grass1-map'],
      alphaMap: g['meadow-grass2-alpha'] || g['meadow-grass1-alpha'],
      alphaTest: 0.36,
      side: THREE.DoubleSide,
      roughness: 0.72,
      metalness: 0.02,
      color: 0xe3e6cb
    });
    this.injectWind(tallMat, 0.8, 0.125);

    this._grassTallHighCount = tallItems.length;
    const tallMesh = new THREE.InstancedMesh(tallGeo, tallMat, tallItems.length);
    tallMesh.receiveShadow = true;
    tallItems.forEach((it, i) => {
      const y = getMeadowTerrainHeight(it.x, it.z) - 0.03;
      d.position.set(it.x, y, it.z);
      d.rotation.set(0, it.rotY, 0);
      d.scale.setScalar(it.scale);
      d.updateMatrix();
      tallMesh.setMatrixAt(i, d.matrix);

      const sunlit = Math.exp(-((it.x + 1.8) ** 2 + (it.z + 4.2) ** 2) / 70.0);
      col.setHSL(
        0.20 + (i % 6) * 0.01,
        0.20 + (i % 4) * 0.025,
        0.48 + sunlit * 0.18 + (i % 3) * 0.04
      );
      tallMesh.setColorAt(i, col);
    });
    tallMesh.instanceMatrix.needsUpdate = true;
    tallMesh.instanceColor.needsUpdate = true;
    tallMesh.frustumCulled = false;
    this.root.add(tallMesh);
    this._grassTallMesh = tallMesh;

    this._trackWetMat(shortMat, 0.40, 0xc2d0b6);
    this._trackWetMat(tallMat, 0.38, 0xc8d2ba);
    this._disposables.push(shortGeo, shortMat, tallGeo, tallMat);
  }

  buildWildflowers() {
    const rand = createSeededRandom(51083);
    const g = this.textures;
    const atlas = g['meadow-wildflower-atlas'];
    if (!atlas) return;

    const flowerMat = new THREE.MeshStandardMaterial({
      map: atlas,
      alphaTest: 0.38,
      transparent: false,
      side: THREE.DoubleSide,
      roughness: 0.68,
      metalness: 0.01,
      color: 0xffffff
    });
    this.injectWind(flowerMat, 0.65, 0.105);
    this._trackWetMat(flowerMat, 0.36, 0xdfe4e2);
    this._disposables.push(flowerMat);

    // 4 quadrants of the 1024x1024 atlas (remember WebGL UV v=1 is canvas top)
    // Q(0,0) top-left [0..0.5, 0.5..1]: Lavender/Violet
    // Q(1,0) top-right [0.5..1, 0.5..1]: Soft White/Cream daisies
    // Q(0,1) bottom-left [0..0.5, 0..0.5]: Pale Pink/Plum-Magenta
    // Q(1,1) bottom-right [0.5..1, 0..0.5]: Ivory/Butter-Yellow
    const speciesRects = [
      [0.015, 0.515, 0.485, 0.985],
      [0.515, 0.515, 0.985, 0.985],
      [0.015, 0.015, 0.485, 0.485],
      [0.515, 0.015, 0.985, 0.485]
    ];

    const buckets = [[], [], [], []];
    const targetTotal = 2350;
    let gathered = 0;
    let attempts = 0;

    while (gathered < targetTotal && attempts < 22000) {
      attempts++;
      const angle = rand() * Math.PI * 2;
      const rimR = getMeadowRimRadius(angle);
      const radius = Math.sqrt(rand()) * (rimR - 1.5);
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;

      const density = getMeadowFlowerDensity(x, z);
      if (rand() > density) continue;

      const species = pickMeadowWildflowerSpecies(x, z, rand());
      // Slightly larger, fuller foreground detail along entry view & center drifts
      const nearEntryBoost = Math.exp(-((x) ** 2 + (z - 16.5) ** 2) / 36.0) * 0.16;
      const baseScale = species === 1 ? 0.72 : species === 3 ? 0.65 : 0.76;
      buckets[species].push({
        x,
        z,
        scale: baseScale + rand() * 0.44 + nearEntryBoost,
        rotX: (rand() - 0.5) * 0.16,
        rotY: rand() * Math.PI * 2,
        rotZ: (rand() - 0.5) * 0.16
      });
      gathered++;
    }

    const d = this._dummy;
    const col = new THREE.Color();
    this._flowerMeshes = [];
    this._flowerHighCounts = [];

    buckets.forEach((items, speciesIdx) => {
      if (items.length === 0) return;
      const h = speciesIdx === 0 ? 0.62 : speciesIdx === 1 ? 0.56 : speciesIdx === 2 ? 0.58 : 0.52;
      const w = h * 1.08;
      const geo = createCrossTuftGeometry(w, h, 3, speciesRects[speciesIdx]);
      const inst = new THREE.InstancedMesh(geo, flowerMat, items.length);
      inst.receiveShadow = true;

      items.forEach((it, i) => {
        const y = getMeadowTerrainHeight(it.x, it.z) - 0.02;
        d.position.set(it.x, y, it.z);
        d.rotation.set(it.rotX, it.rotY, it.rotZ);
        d.scale.setScalar(it.scale);
        d.updateMatrix();
        inst.setMatrixAt(i, d.matrix);

        const sunlit = Math.exp(-((it.x + 1.8) ** 2 + (it.z + 4.2) ** 2) / 68.0);
        const l = 0.82 + sunlit * 0.16 + ((i % 5) - 2) * 0.035;
        col.setRGB(l, l * (0.98 + (i % 3) * 0.01), l * (1.0 + (i % 4) * 0.01));
        inst.setColorAt(i, col);
      });

      inst.instanceMatrix.needsUpdate = true;
      inst.instanceColor.needsUpdate = true;
      inst.frustumCulled = false;
      this.root.add(inst);
      this._flowerMeshes.push(inst);
      this._flowerHighCounts.push(items.length);
      this._disposables.push(geo);
    });
  }

  buildWoodlandWall() {
    const rand = createSeededRandom(44201);
    const g = this.textures;
    const d = this._dummy;
    const col = new THREE.Color();

    const inReturnPassage = (x, z, pad = 2.0) => (
      z >= MEADOW_RETURN_PASSAGE_START_Z - 1.2 &&
      z <= MEADOW_RETURN_PASSAGE_END_Z + 6.5 &&
      Math.abs(x) < pad
    );

    // 1. Tier 1: Sword ferns hugging the irregular clearing skirt
    const fernItems = [];
    for (let i = 0; i < 480; i++) {
      const ang = (i / 480) * Math.PI * 2 + (rand() - 0.5) * 0.04;
      const rimR = getMeadowRimRadius(ang);
      const r = rimR - 1.2 + rand() * 5.2;
      const x = Math.cos(ang) * r;
      const z = Math.sin(ang) * r;
      if (inReturnPassage(x, z, 1.45)) continue;
      fernItems.push({ x, z, scale: 0.72 + rand() * 0.75, rotY: rand() * Math.PI * 2 });
    }
    // Line the south return passage cheeks with extra lush sword ferns
    for (let z = MEADOW_RETURN_PASSAGE_START_Z; z <= MEADOW_RETURN_PASSAGE_END_Z; z += 0.75) {
      for (const side of [-1, 1]) {
        fernItems.push({
          x: side * (1.28 + rand() * 0.65),
          z: z + (rand() - 0.5) * 0.35,
          scale: 0.78 + rand() * 0.45,
          rotY: rand() * Math.PI * 2
        });
      }
    }

    const fernGeo = createCrossTuftGeometry(1.32, 1.22, 3);
    const fernMat = new THREE.MeshStandardMaterial({
      map: g['fern-map'],
      alphaMap: g['fern-alpha'],
      alphaTest: 0.38,
      side: THREE.DoubleSide,
      roughness: 0.76,
      metalness: 0.03,
      color: 0xcbe0cb
    });
    this._trackWetMat(fernMat, 0.38, 0xbcd4c0);
    this.injectWind(fernMat, 1.15, 0.11);

    this._fernHighCount = fernItems.length;
    const fernMesh = new THREE.InstancedMesh(fernGeo, fernMat, fernItems.length);
    fernMesh.receiveShadow = true;
    fernItems.forEach((it, i) => {
      const y = getMeadowTerrainHeight(it.x, it.z) - 0.03;
      d.position.set(it.x, y, it.z);
      d.rotation.set(0, it.rotY, 0);
      d.scale.setScalar(it.scale);
      d.updateMatrix();
      fernMesh.setMatrixAt(i, d.matrix);
      col.setHSL(0.26 + (i % 5) * 0.014, 0.24, 0.52 + (i % 4) * 0.06);
      fernMesh.setColorAt(i, col);
    });
    fernMesh.instanceMatrix.needsUpdate = true;
    fernMesh.instanceColor.needsUpdate = true;
    fernMesh.frustumCulled = false;
    this.root.add(fernMesh);
    this._fernMesh = fernMesh;

    // 2. Tier 2: Dense broadleaf perimeter shrubs + lower evergreen shrubs blocking sightlines
    const shrubItems = [];
    for (let i = 0; i < 310; i++) {
      const ang = (i / 310) * Math.PI * 2 + (rand() - 0.5) * 0.05;
      const rimR = getMeadowRimRadius(ang);
      const r = rimR + 0.1 + rand() * 6.5;
      const x = Math.cos(ang) * r;
      const z = Math.sin(ang) * r;
      if (inReturnPassage(x, z, 1.55)) continue;
      shrubItems.push({
        x,
        z,
        sx: 0.9 + rand() * 0.65,
        sy: 0.95 + rand() * 0.75,
        sz: 0.9 + rand() * 0.65,
        rotY: rand() * Math.PI * 2
      });
    }
    for (let z = MEADOW_RETURN_PASSAGE_START_Z; z <= MEADOW_RETURN_PASSAGE_END_Z; z += 0.8) {
      for (const side of [-1, 1]) {
        shrubItems.push({
          x: side * (1.58 + rand() * 0.75),
          z: z + (rand() - 0.5) * 0.3,
          sx: 0.98 + rand() * 0.4,
          sy: 1.15 + rand() * 0.55,
          sz: 0.98 + rand() * 0.4,
          rotY: rand() * Math.PI * 2
        });
      }
    }

    const shrubGeo = createShrubClusterGeometry();
    const shrubMat = new THREE.MeshStandardMaterial({
      map: g['meadow-shrub-map'] || g['fir-map'],
      alphaTest: 0.38,
      side: THREE.DoubleSide,
      roughness: 0.78,
      metalness: 0.02,
      color: 0xd4e2d0
    });
    this._trackWetMat(shrubMat, 0.42, 0xbcd0bc);
    this.injectWind(shrubMat, 1.35, 0.08);

    this._shrubHighCount = shrubItems.length;
    const shrubMesh = new THREE.InstancedMesh(shrubGeo, shrubMat, shrubItems.length);
    shrubMesh.receiveShadow = true;
    shrubItems.forEach((it, i) => {
      const y = getMeadowTerrainHeight(it.x, it.z) - 0.04;
      d.position.set(it.x, y, it.z);
      d.rotation.set(0, it.rotY, 0);
      d.scale.set(it.sx, it.sy, it.sz);
      d.updateMatrix();
      shrubMesh.setMatrixAt(i, d.matrix);
      const { r, rimR } = getMeadowRimInfo(it.x, it.z);
      const depthShade = THREE.MathUtils.clamp((r - rimR) / 6.2, 0, 1);
      col.setHSL(0.27 + (i % 5) * 0.015, 0.22, 0.56 - depthShade * 0.2 + (i % 4) * 0.055);
      shrubMesh.setColorAt(i, col);
    });
    shrubMesh.instanceMatrix.needsUpdate = true;
    shrubMesh.instanceColor.needsUpdate = true;
    shrubMesh.frustumCulled = false;
    this.root.add(shrubMesh);
    this._shrubMesh = shrubMesh;

    // 3. Tier 2b & 3: Young irregular saplings + towering Pacific Northwest conifers (3 staggered rings)
    const sapItems = [];
    for (let i = 0; i < 128; i++) {
      const ang = (i / 128) * Math.PI * 2 + (rand() - 0.5) * 0.08;
      const rimR = getMeadowRimRadius(ang);
      const r = rimR + 0.9 + rand() * 7.6;
      const x = Math.cos(ang) * r;
      const z = Math.sin(ang) * r;
      if (inReturnPassage(x, z, 2.2)) continue;
      sapItems.push({ x, z, scale: 0.65 + rand() * 0.55, rotY: rand() * Math.PI * 2 });
    }

    const sapTrunkGeo = new THREE.CylinderGeometry(0.05, 0.15, 7.6, 6);
    sapTrunkGeo.translate(0, 3.8, 0);
    sapTrunkGeo.computeBoundingSphere();
    const crownTex = getCrownTextures(g);
    const sapCrownGeo = createCrossCardGeometry(2.25, 2.95, 5, 1.35, 7.4);
    sapCrownGeo.computeBoundingSphere();

    const barkMat = new THREE.MeshStandardMaterial({
      map: g['bark-map'],
      normalMap: g['bark-nor'],
      roughnessMap: g['bark-rough'],
      roughness: 0.94,
      metalness: 0.0
    });
    const firMat = new THREE.MeshStandardMaterial({
      map: crownTex.map,
      alphaMap: crownTex.alpha,
      alphaTest: 0.25,
      side: THREE.DoubleSide,
      vertexColors: true,
      roughness: 0.85,
      metalness: 0.02,
      color: 0xd0e2d0
    });
    this._trackWetMat(barkMat, 0.45, 0xbfc7c4);
    this._trackWetMat(firMat, 0.42, 0xc0d6c4);
    const firDepthMat = new THREE.MeshDepthMaterial({
      depthPacking: THREE.RGBADepthPacking,
      alphaMap: crownTex.alpha,
      alphaTest: 0.25,
      side: THREE.DoubleSide
    });

    const sapTrunks = new THREE.InstancedMesh(sapTrunkGeo, barkMat, sapItems.length);
    const sapCrowns = new THREE.InstancedMesh(sapCrownGeo, firMat, sapItems.length);
    sapCrowns.customDepthMaterial = firDepthMat;
    sapItems.forEach((it, i) => {
      const y = getMeadowTerrainHeight(it.x, it.z) - 0.1;
      d.position.set(it.x, y, it.z);
      d.rotation.set(0, it.rotY, 0);
      d.scale.setScalar(it.scale);
      d.updateMatrix();
      sapTrunks.setMatrixAt(i, d.matrix);
      sapCrowns.setMatrixAt(i, d.matrix);
      col.setHSL(0.28 + (i % 4) * 0.015, 0.22, 0.42 + (i % 3) * 0.055);
      sapCrowns.setColorAt(i, col);
    });
    sapTrunks.instanceMatrix.needsUpdate = true;
    sapCrowns.instanceMatrix.needsUpdate = true;
    sapCrowns.instanceColor.needsUpdate = true;
    sapTrunks.frustumCulled = false;
    sapCrowns.frustumCulled = false;
    this.root.add(sapTrunks, sapCrowns);

    const treeItems = [];
    const ringOffsets = [
      { count: 52, minOff: 2.2, span: 3.5, minScale: 0.86, ringIdx: 0 },
      { count: 56, minOff: 6.0, span: 5.5, minScale: 0.98, ringIdx: 1 },
      { count: 50, minOff: 11.8, span: 7.5, minScale: 1.08, ringIdx: 2 }
    ];
    ringOffsets.forEach((ring, rIdx) => {
      for (let i = 0; i < ring.count; i++) {
        const ang = ((i + rIdx * 0.37) / ring.count) * Math.PI * 2 + (rand() - 0.5) * 0.06;
        const rimR = getMeadowRimRadius(ang);
        const r = rimR + ring.minOff + rand() * ring.span;
        const x = Math.cos(ang) * r;
        const z = Math.sin(ang) * r;
        if (inReturnPassage(x, z, 2.55)) continue;
        treeItems.push({
          x,
          z,
          scale: ring.minScale + rand() * 0.55,
          rotY: rand() * Math.PI * 2,
          ringIdx: ring.ringIdx
        });
      }
    });

    const treeTrunkGeo = new THREE.CylinderGeometry(0.22, 0.48, 25, 7);
    treeTrunkGeo.translate(0, 12.5, 0);
    treeTrunkGeo.computeBoundingSphere();
    const treeCrownGeo = createCrossCardGeometry(4.65, 5.15, 7, 2.8, 24.8);
    treeCrownGeo.computeBoundingSphere();

    const treeTrunks = new THREE.InstancedMesh(treeTrunkGeo, barkMat, treeItems.length);
    const treeCrowns = new THREE.InstancedMesh(treeCrownGeo, firMat, treeItems.length);
    treeTrunks.castShadow = true;
    treeCrowns.castShadow = true;
    treeCrowns.customDepthMaterial = firDepthMat;
    treeItems.forEach((it, i) => {
      const y = getMeadowTerrainHeight(it.x, it.z) - 0.25;
      d.position.set(it.x, y, it.z);
      d.rotation.set(0, it.rotY, 0);
      d.scale.setScalar(it.scale);
      d.updateMatrix();
      treeTrunks.setMatrixAt(i, d.matrix);
      treeCrowns.setMatrixAt(i, d.matrix);
      // Deepen outer tree rings progressively so foreground conifers separate cleanly into deep forest shadow
      const ringDarken = it.ringIdx === 0 ? 0.38 : it.ringIdx === 1 ? 0.29 : 0.22;
      col.setHSL(0.28 + (i % 5) * 0.012, 0.2, ringDarken + (i % 4) * 0.04);
      treeCrowns.setColorAt(i, col);
    });
    treeTrunks.instanceMatrix.needsUpdate = true;
    treeCrowns.instanceMatrix.needsUpdate = true;
    treeCrowns.instanceColor.needsUpdate = true;
    treeTrunks.frustumCulled = false;
    treeCrowns.frustumCulled = false;
    this.root.add(treeTrunks, treeCrowns);

    // 4. Moss-covered perimeter rocks & fallen branches
    const rockItems = [];
    for (let i = 0; i < 52; i++) {
      const ang = (i / 52) * Math.PI * 2 + (rand() - 0.5) * 0.09;
      const rimR = getMeadowRimRadius(ang);
      const r = rimR - 0.6 + rand() * 4.5;
      const x = Math.cos(ang) * r;
      const z = Math.sin(ang) * r;
      if (inReturnPassage(x, z, 1.5)) continue;
      const sc = 0.6 + rand() * 0.9;
      rockItems.push({
        x,
        z,
        sx: sc * (0.9 + rand() * 0.45),
        sy: sc * (0.65 + rand() * 0.4),
        sz: sc * (0.9 + rand() * 0.45),
        rotY: rand() * Math.PI * 2
      });
    }
    const rockGeo = createBoulderGeometry();
    const rockMat = new THREE.MeshStandardMaterial({
      map: g['rock-map'],
      normalMap: g['rock-nor'],
      roughnessMap: g['rock-rough'],
      roughness: 0.92,
      metalness: 0.02
    });
    this._trackWetMat(rockMat, 0.36, 0xbec8c6);
    const rockMesh = new THREE.InstancedMesh(rockGeo, rockMat, rockItems.length);
    rockMesh.castShadow = true;
    rockMesh.receiveShadow = true;
    rockItems.forEach((it, i) => {
      const y = getMeadowTerrainHeight(it.x, it.z) - 0.1;
      d.position.set(it.x, y, it.z);
      d.rotation.set(0, it.rotY, 0);
      d.scale.set(it.sx, it.sy, it.sz);
      d.updateMatrix();
      rockMesh.setMatrixAt(i, d.matrix);
      col.setHSL(0.26 + (i % 4) * 0.04, 0.1, 0.56 + (i % 3) * 0.08);
      rockMesh.setColorAt(i, col);
    });
    rockMesh.instanceMatrix.needsUpdate = true;
    rockMesh.instanceColor.needsUpdate = true;
    rockMesh.frustumCulled = false;
    this.root.add(rockMesh);

    const logGeo = new THREE.CylinderGeometry(0.16, 0.22, 3.8, 7);
    logGeo.rotateZ(Math.PI / 2);
    const logMesh = new THREE.InstancedMesh(logGeo, barkMat, 16);
    for (let i = 0; i < 16; i++) {
      const ang = (i / 16) * Math.PI * 2 + 0.2;
      const rimR = getMeadowRimRadius(ang);
      const r = rimR - 0.4 + rand() * 2.8;
      const x = Math.cos(ang) * r;
      const z = Math.sin(ang) * r;
      const y = getMeadowTerrainHeight(x, z) + 0.06;
      d.position.set(x, y, z);
      d.rotation.set(0, ang + Math.PI * 0.5 + (rand() - 0.5) * 0.6, (rand() - 0.5) * 0.08);
      d.scale.setScalar(0.75 + rand() * 0.55);
      d.updateMatrix();
      logMesh.setMatrixAt(i, d.matrix);
    }
    logMesh.instanceMatrix.needsUpdate = true;
    logMesh.frustumCulled = false;
    this.root.add(logMesh);

    // 5. Tier 4: Lightweight static tree-shadow layers & contoured fog-blended silhouette curtains
    this.buildBoundaryShadowsAndCurtains(inReturnPassage);

    this._disposables.push(
      fernGeo, fernMat,
      shrubGeo, shrubMat,
      sapTrunkGeo, sapCrownGeo, barkMat, firMat, firDepthMat,
      treeTrunkGeo, treeCrownGeo,
      rockGeo, rockMat,
      logGeo
    );
  }

  createTreeSilhouetteTexture() {
    const w = 512;
    const h = 256;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, w, h);

    // Back-layer softer misty conifers for deep woodland layering
    const farTrees = [
      { cx: 26, top: 24, span: 48 },
      { cx: 92, top: 14, span: 54 },
      { cx: 162, top: 28, span: 50 },
      { cx: 234, top: 10, span: 58 },
      { cx: 306, top: 26, span: 52 },
      { cx: 376, top: 16, span: 56 },
      { cx: 448, top: 22, span: 54 },
      { cx: 500, top: 30, span: 46 }
    ];
    for (const tr of farTrees) {
      for (let t = 0; t < 10; t++) {
        const frac = t / 9;
        const yTop = tr.top + frac * (h - tr.top - 22);
        const tierH = 22 + frac * 14;
        const halfW = (0.18 + frac * 0.82) * tr.span * 0.58;
        ctx.fillStyle = `rgba(22, 34, 27, ${(0.48 + frac * 0.28).toFixed(2)})`;
        ctx.beginPath();
        ctx.moveTo(tr.cx, yTop);
        ctx.lineTo(tr.cx - halfW, yTop + tierH);
        ctx.lineTo(tr.cx - halfW * 0.25, yTop + tierH * 0.84);
        ctx.lineTo(tr.cx + halfW * 0.25, yTop + tierH * 0.84);
        ctx.lineTo(tr.cx + halfW, yTop + tierH);
        ctx.closePath();
        ctx.fill();
      }
    }

    // Foreground overlapping dark spruce/fir silhouettes with irregular boughs & trunks
    const nearTrees = [
      { cx: 58, top: 18, span: 56 },
      { cx: 128, top: 8, span: 62 },
      { cx: 198, top: 22, span: 54 },
      { cx: 270, top: 12, span: 64 },
      { cx: 342, top: 24, span: 54 },
      { cx: 414, top: 10, span: 60 },
      { cx: 480, top: 20, span: 52 }
    ];
    for (const tr of nearTrees) {
      const trunkGrad = ctx.createLinearGradient(0, tr.top + 18, 0, h);
      trunkGrad.addColorStop(0, 'rgba(13, 22, 16, 0.72)');
      trunkGrad.addColorStop(1, 'rgba(8, 15, 11, 0.96)');
      ctx.fillStyle = trunkGrad;
      ctx.fillRect(tr.cx - 4.5, tr.top + 16, 9, h - tr.top - 16);

      const tiers = 11;
      for (let t = 0; t < tiers; t++) {
        const frac = t / (tiers - 1);
        const yTop = tr.top + frac * (h - tr.top - 24);
        const tierH = 24 + frac * 15;
        const halfW = (0.16 + frac * 0.84) * tr.span * 0.62;
        const alpha = 0.66 + frac * 0.3;
        ctx.fillStyle = `rgba(11, 20, 15, ${alpha.toFixed(2)})`;
        ctx.beginPath();
        ctx.moveTo(tr.cx, yTop);
        ctx.lineTo(tr.cx - halfW * 0.68, yTop + tierH * 0.62);
        ctx.lineTo(tr.cx - halfW, yTop + tierH);
        ctx.lineTo(tr.cx - halfW * 0.22, yTop + tierH * 0.82);
        ctx.lineTo(tr.cx + halfW * 0.22, yTop + tierH * 0.82);
        ctx.lineTo(tr.cx + halfW, yTop + tierH);
        ctx.lineTo(tr.cx + halfW * 0.68, yTop + tierH * 0.62);
        ctx.closePath();
        ctx.fill();
      }
    }

    // Solid shadowed lower forest floor band so zero bright gaps appear between tree trunks
    const floorGrad = ctx.createLinearGradient(0, h * 0.56, 0, h);
    floorGrad.addColorStop(0, 'rgba(10, 18, 13, 0)');
    floorGrad.addColorStop(0.55, 'rgba(10, 17, 13, 0.76)');
    floorGrad.addColorStop(1, 'rgba(8, 14, 11, 0.98)');
    ctx.fillStyle = floorGrad;
    ctx.fillRect(0, h * 0.56, w, h * 0.44);

    // Feathered top fade so upper silhouettes dissolve organically into Pacific Northwest fog
    ctx.globalCompositeOperation = 'destination-in';
    const topFade = ctx.createLinearGradient(0, 0, 0, h);
    topFade.addColorStop(0.0, 'rgba(255,255,255,0)');
    topFade.addColorStop(0.16, 'rgba(255,255,255,0.68)');
    topFade.addColorStop(0.42, 'rgba(255,255,255,1)');
    topFade.addColorStop(1.0, 'rgba(255,255,255,1)');
    ctx.fillStyle = topFade;
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'source-over';

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.encoding = THREE.sRGBEncoding;
    this._localTextures.push(tex);
    return tex;
  }

  createLowerUndergrowthShadowTexture() {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, size, size);

    // Dark layered woodland fern & shrub shadow mounds masking lower-trunk & shrub gaps
    const mounds = [
      { cx: 28, rX: 44, rY: 105, alpha: 0.84 },
      { cx: 78, rX: 50, rY: 132, alpha: 0.9 },
      { cx: 132, rX: 56, rY: 120, alpha: 0.88 },
      { cx: 186, rX: 48, rY: 138, alpha: 0.92 },
      { cx: 232, rX: 44, rY: 108, alpha: 0.84 }
    ];
    for (const m of mounds) {
      const grad = ctx.createRadialGradient(m.cx, size - 18, 10, m.cx, size - 18, m.rY);
      grad.addColorStop(0, `rgba(11, 20, 14, ${m.alpha})`);
      grad.addColorStop(0.62, `rgba(15, 26, 18, ${(m.alpha * 0.82).toFixed(2)})`);
      grad.addColorStop(1, 'rgba(18, 30, 21, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(m.cx, size - 10, m.rX, m.rY, 0, Math.PI, Math.PI * 2);
      ctx.fill();

      // Subtle frond/bough spikes along upper shadow contour
      for (let f = -3; f <= 3; f++) {
        const fx = m.cx + f * 9;
        const fy = size - m.rY * (0.72 - Math.abs(f) * 0.08);
        ctx.fillStyle = 'rgba(12, 22, 15, 0.72)';
        ctx.beginPath();
        ctx.moveTo(fx - 7, size);
        ctx.lineTo(fx, fy);
        ctx.lineTo(fx + 7, size);
        ctx.closePath();
        ctx.fill();
      }
    }

    const floorGrad = ctx.createLinearGradient(0, size * 0.65, 0, size);
    floorGrad.addColorStop(0, 'rgba(9, 16, 11, 0)');
    floorGrad.addColorStop(1, 'rgba(8, 14, 10, 0.95)');
    ctx.fillStyle = floorGrad;
    ctx.fillRect(0, size * 0.65, size, size * 0.35);

    ctx.globalCompositeOperation = 'destination-in';
    const edgeFade = ctx.createLinearGradient(0, 0, size, 0);
    edgeFade.addColorStop(0.0, 'rgba(255,255,255,0)');
    edgeFade.addColorStop(0.14, 'rgba(255,255,255,0.95)');
    edgeFade.addColorStop(0.86, 'rgba(255,255,255,0.95)');
    edgeFade.addColorStop(1.0, 'rgba(255,255,255,0)');
    ctx.fillStyle = edgeFade;
    ctx.fillRect(0, 0, size, size);
    ctx.globalCompositeOperation = 'source-over';

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.encoding = THREE.sRGBEncoding;
    this._localTextures.push(tex);
    return tex;
  }

  buildBoundaryShadowsAndCurtains(inReturnPassage) {
    const rand = createSeededRandom(55913);
    const silTex = this.createTreeSilhouetteTexture();
    const skirtTex = this.createLowerUndergrowthShadowTexture();
    const d = this._dummy;
    const col = new THREE.Color();

    const visual = this.getVisualSettings(this.initialMood);
    const fogColor = new THREE.Color(visual.fog);
    const cardBaseTint = new THREE.Color(0xd2ddd4).lerp(fogColor, 0.42);
    const curtainBaseTint = new THREE.Color(0xc5d2ca).lerp(fogColor, 0.55);

    // A. Inner undergrowth & lower-trunk static shadow skirt (1 InstancedMesh draw call, fog: true)
    // Bridges between 1.6m shrubs and 2.5m+ conifer boughs, hiding cross-card seams and horizon peeks
    const skirtGeo = new THREE.PlaneGeometry(5.6, 5.8);
    skirtGeo.translate(0, 2.55, 0);
    skirtGeo.computeBoundingSphere();

    const skirtMat = new THREE.MeshBasicMaterial({
      map: skirtTex,
      transparent: true,
      alphaTest: 0.12,
      opacity: 0.9,
      depthWrite: true,
      side: THREE.DoubleSide,
      fog: true,
      color: cardBaseTint.clone()
    });
    skirtMat.userData = { fogBlend: 0.42, baseHex: 0xd2ddd4 };
    this._silhouetteMats.push(skirtMat);
    this._disposables.push(skirtGeo, skirtMat);

    const skirtItems = [];
    for (let i = 0; i < 108; i++) {
      const ang = (i / 108) * Math.PI * 2 + (rand() - 0.5) * 0.04;
      const rimR = getMeadowRimRadius(ang);
      const r = rimR + 2.8 + rand() * 3.8;
      const x = Math.cos(ang) * r;
      const z = Math.sin(ang) * r;
      if (inReturnPassage(x, z, 2.25)) continue;
      skirtItems.push({
        x,
        z,
        sx: 0.85 + rand() * 0.45,
        sy: 0.82 + rand() * 0.45,
        rotY: Math.atan2(-z, -x) + Math.PI * 0.5 + (rand() - 0.5) * 0.52
      });
    }

    if (skirtItems.length > 0) {
      const skirtMesh = new THREE.InstancedMesh(skirtGeo, skirtMat, skirtItems.length);
      skirtItems.forEach((it, i) => {
        const y = getMeadowTerrainHeight(it.x, it.z) - 0.55;
        d.position.set(it.x, y, it.z);
        d.rotation.set(0, it.rotY, 0);
        d.scale.set(it.sx, it.sy, 1);
        d.updateMatrix();
        skirtMesh.setMatrixAt(i, d.matrix);
        col.setHSL(0.32 + (i % 4) * 0.015, 0.12, 0.78 + (i % 3) * 0.08);
        skirtMesh.setColorAt(i, col);
      });
      skirtMesh.instanceMatrix.needsUpdate = true;
      skirtMesh.instanceColor.needsUpdate = true;
      skirtMesh.frustumCulled = false;
      this.root.add(skirtMesh);
    }

    // B. Mid-depth static conifer shadow cards behind tree rings 1 & 2 (1 InstancedMesh draw call, fog: true)
    const cardGeo = new THREE.PlaneGeometry(8.8, 24.5);
    cardGeo.translate(0, 11.2, 0);
    cardGeo.computeBoundingSphere();

    const cardMat = new THREE.MeshBasicMaterial({
      map: silTex,
      transparent: true,
      alphaTest: 0.12,
      opacity: 0.9,
      depthWrite: true,
      side: THREE.DoubleSide,
      fog: true,
      color: cardBaseTint.clone()
    });
    cardMat.userData = { fogBlend: 0.42, baseHex: 0xd2ddd4 };
    this._silhouetteMats.push(cardMat);
    this._disposables.push(cardGeo, cardMat);

    const cardItems = [];
    const shadowBands = [
      { count: 64, minOff: 6.8, span: 5.2, minScale: 0.84 },
      { count: 56, minOff: 12.4, span: 5.8, minScale: 0.96 }
    ];
    shadowBands.forEach((band, bIdx) => {
      for (let i = 0; i < band.count; i++) {
        const ang = ((i + bIdx * 0.45) / band.count) * Math.PI * 2 + (rand() - 0.5) * 0.05;
        const rimR = getMeadowRimRadius(ang);
        const r = rimR + band.minOff + rand() * band.span;
        const x = Math.cos(ang) * r;
        const z = Math.sin(ang) * r;
        if (inReturnPassage(x, z, 2.75)) continue;
        const sc = band.minScale + rand() * 0.44;
        cardItems.push({
          x,
          z,
          sx: sc,
          sy: sc * (0.9 + rand() * 0.28),
          rotY: Math.atan2(-z, -x) + Math.PI * 0.5 + (rand() - 0.5) * 0.58
        });
      }
    });

    if (cardItems.length > 0) {
      const shadowCards = new THREE.InstancedMesh(cardGeo, cardMat, cardItems.length);
      cardItems.forEach((it, i) => {
        const y = getMeadowTerrainHeight(it.x, it.z) - 1.25;
        d.position.set(it.x, y, it.z);
        d.rotation.set(0, it.rotY, 0);
        d.scale.set(it.sx, it.sy, 1);
        d.updateMatrix();
        shadowCards.setMatrixAt(i, d.matrix);
        col.setHSL(0.35 + (i % 5) * 0.012, 0.1, 0.74 + (i % 4) * 0.07);
        shadowCards.setColorAt(i, col);
      });
      shadowCards.instanceMatrix.needsUpdate = true;
      shadowCards.instanceColor.needsUpdate = true;
      shadowCards.frustumCulled = false;
      this.root.add(shadowCards);
    }

    // C. Dual contoured outer fog-blended silhouette curtains hugging the organic clearing rim
    const curtainMat = new THREE.MeshBasicMaterial({
      map: silTex,
      transparent: true,
      opacity: 0.94,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: true,
      color: curtainBaseTint.clone()
    });
    curtainMat.userData = { fogBlend: 0.55, baseHex: 0xc5d2ca };
    this._silhouetteMats.push(curtainMat);
    this._disposables.push(curtainMat);

    const buildCurtainRing = (offsetRadius, waveAmp, height, uTurns, skipSouthPassage) => {
      const segs = 112;
      const positions = [];
      const uvs = [];
      const indices = [];

      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        const ang = t * Math.PI * 2;
        const rimR = getMeadowRimRadius(ang);
        const r = rimR + offsetRadius + Math.sin(ang * 9.0 + offsetRadius) * waveAmp;
        const wx = Math.cos(ang) * r;
        const wz = Math.sin(ang) * r;
        const wy = getMeadowTerrainHeight(wx, wz) - 2.1;

        positions.push(wx, wy, wz);
        positions.push(wx, wy + height, wz);
        uvs.push(t * uTurns, 0, t * uTurns, 1);

        if (i > 0) {
          const prevT = (i - 1) / segs;
          const prevAng = prevT * Math.PI * 2;
          const midAng = (ang + prevAng) * 0.5;
          const midR = getMeadowRimRadius(midAng) + offsetRadius;
          const mx = Math.cos(midAng) * midR;
          const mz = Math.sin(midAng) * midR;
          if (skipSouthPassage && inReturnPassage(mx, mz, 2.75)) {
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

      const cMesh = new THREE.Mesh(cGeo, curtainMat);
      cMesh.frustumCulled = false;
      this.root.add(cMesh);
      this._disposables.push(cGeo);
    };

    // Inner mid-far curtain (opens at south passage so the exit corridor stays inviting)
    buildCurtainRing(17.8, 1.1, 26.5, 11, true);
    // Outer deep-horizon curtain (~49m+ out, seals 360 degrees behind trees & exit tunnel in mist)
    buildCurtainRing(24.5, 1.4, 32.0, 13, false);
  }

  buildAtmosphere() {
    // 1. Two-tier distant inter-tree & woodland-rim mist separating front conifers from shadow silhouettes
    const mistCanvas = document.createElement('canvas');
    mistCanvas.width = mistCanvas.height = 256;
    const mctx = mistCanvas.getContext('2d');
    const mg = mctx.createRadialGradient(128, 128, 4, 128, 128, 114);
    mg.addColorStop(0.0, 'rgba(218,228,224,0.32)');
    mg.addColorStop(0.32, 'rgba(196,210,206,0.16)');
    mg.addColorStop(0.65, 'rgba(170,188,184,0.05)');
    mg.addColorStop(1.0, 'rgba(160,180,176,0)');
    mctx.fillStyle = mg;
    mctx.fillRect(0, 0, 256, 256);
    const mistTex = new THREE.CanvasTexture(mistCanvas);
    this._localTextures.push(mistTex);

    const visual = this.getVisualSettings(this.initialMood);
    const mistTint = new THREE.Color(0xc8d6d2).lerp(new THREE.Color(visual.fog), 0.55);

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
      opacity: visual.mistOpacity * 0.78,
      depthWrite: false,
      fog: true
    });

    const rainInt = visual.rainIntensity || 0;
    const mistGeo = new THREE.PlaneGeometry(20, 8.2);
    const lowerMistGeo = new THREE.PlaneGeometry(22, 5.4);
    this.mistPlanes = [];

    // Mid-trunk inter-tree mist ribbons hovering between foreground 3D conifers and shadow silhouettes
    for (let i = 0; i < 24; i++) {
      const ang = (i / 24) * Math.PI * 2;
      const rimR = getMeadowRimRadius(ang);
      const r = rimR + 3.2 + (i % 3) * 3.1;
      const mx = Math.cos(ang) * r;
      const mz = Math.sin(ang) * r;
      const mp = new THREE.Mesh(mistGeo, this.mistMat);
      const baseY = getMeadowTerrainHeight(mx, mz) + 2.7 + (i % 3) * 1.1;
      mp.position.set(mx, baseY - (rainInt > 0 ? 0.35 : 0), mz);
      mp.userData = { baseX: mx, baseY, baseZ: mz, phase: i * 0.7 };
      this.root.add(mp);
      this.mistPlanes.push(mp);
    }

    // Low woodland-rim mist hugging the shaded shrub/fern edge (skipping the walkable center of south passage)
    for (let i = 0; i < 18; i++) {
      const ang = ((i + 0.5) / 18) * Math.PI * 2;
      const rimR = getMeadowRimRadius(ang);
      const r = rimR + 1.4 + (i % 2) * 3.4;
      const mx = Math.cos(ang) * r;
      const mz = Math.sin(ang) * r;
      if (mz > MEADOW_RETURN_PASSAGE_START_Z - 1.0 && Math.abs(mx) < 2.2) continue;
      const mp = new THREE.Mesh(lowerMistGeo, this._lowerMistMat);
      const baseY = getMeadowTerrainHeight(mx, mz) + 1.25 + (i % 2) * 0.55;
      mp.position.set(mx, baseY - (rainInt > 0 ? 0.25 : 0), mz);
      mp.userData = { baseX: mx, baseY, baseZ: mz, phase: i * 1.1 + 0.4 };
      this.root.add(mp);
      this.mistPlanes.push(mp);
    }

    // 2. Soft diffused canopy-break daylight shafts behind the central meadow crest (non-exaggerated)
    const shaftCanvas = document.createElement('canvas');
    shaftCanvas.width = 128;
    shaftCanvas.height = 256;
    const sctx = shaftCanvas.getContext('2d');
    const sGradX = sctx.createLinearGradient(0, 0, 128, 0);
    sGradX.addColorStop(0.0, 'rgba(226,236,232,0)');
    sGradX.addColorStop(0.5, 'rgba(226,236,232,0.78)');
    sGradX.addColorStop(1.0, 'rgba(226,236,232,0)');
    sctx.fillStyle = sGradX;
    sctx.fillRect(0, 0, 128, 256);
    sctx.globalCompositeOperation = 'destination-in';
    const sGradY = sctx.createLinearGradient(0, 0, 0, 256);
    sGradY.addColorStop(0.0, 'rgba(255,255,255,0.65)');
    sGradY.addColorStop(0.6, 'rgba(255,255,255,0.45)');
    sGradY.addColorStop(1.0, 'rgba(255,255,255,0)');
    sctx.fillStyle = sGradY;
    sctx.fillRect(0, 0, 128, 256);
    sctx.globalCompositeOperation = 'source-over';
    const shaftTex = new THREE.CanvasTexture(shaftCanvas);
    this._localTextures.push(shaftTex);

    this.shaftMat = new THREE.MeshBasicMaterial({
      map: shaftTex,
      transparent: true,
      opacity: visual.shaftOpacity,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide
    });
    const shaftGeo = new THREE.PlaneGeometry(5.6, 20);
    this.shaftPlanes = [];
    const shaftCoords = [
      [-4.2, -16.5, 0.14],
      [-1.1, -18.0, 0.11],
      [2.4, -17.0, 0.15]
    ];
    shaftCoords.forEach(([sx, sz, tiltZ], idx) => {
      const sp = new THREE.Mesh(shaftGeo, this.shaftMat);
      sp.position.set(sx, getMeadowTerrainHeight(sx, sz) + 9.4, sz);
      sp.rotation.set(0.08, idx * 0.25 - 0.25, tiltZ);
      sp.userData = { baseOpacity: visual.shaftOpacity, phase: idx * 1.4 };
      this.root.add(sp);
      this.shaftPlanes.push(sp);
    });

    // 3. Soft drifting meadow pollen motes suspended in the calm air
    const moteCount = 140;
    const mGeo = new THREE.BufferGeometry();
    const mPos = new Float32Array(moteCount * 3);
    const rand = createSeededRandom(61829);
    for (let i = 0; i < moteCount; i++) {
      const ang = rand() * Math.PI * 2;
      const rad = Math.sqrt(rand()) * 20;
      const mx = Math.cos(ang) * rad;
      const mz = Math.sin(ang) * rad;
      mPos[i * 3] = mx;
      mPos[i * 3 + 1] = getMeadowTerrainHeight(mx, mz) + 0.45 + rand() * 3.2;
      mPos[i * 3 + 2] = mz;
    }
    mGeo.setAttribute('position', new THREE.BufferAttribute(mPos, 3));
    mGeo.computeBoundingSphere();
    const moteMat = new THREE.PointsMaterial({
      color: 0xf4f0d8,
      size: 0.055,
      transparent: true,
      opacity: 0.24,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    this.motePoints = new THREE.Points(mGeo, moteMat);
    this.motePoints.frustumCulled = false;
    this.root.add(this.motePoints);

    this.rain = createRainSystem({
      count: 1500,
      spanX: 36,
      spanY: 14,
      spanZ: 48,
      size: 0.24,
      opacity: 0.46,
      initialIntensity: visual.rainIntensity || 0
    });
    this.root.add(this.rain.points);

    // 4. Bioluminescent meadow fireflies + little fluttering flower moths/bugs
    this.buildFirefliesAndBugs(visual);

    this._disposables.push(
      mistGeo, lowerMistGeo, this.mistMat, this._lowerMistMat,
      shaftGeo, this.shaftMat, mGeo, moteMat,
      this.rain.geo, this.rain.mat
    );
    this._localTextures.push(this.rain.tex);
  }

  buildFirefliesAndBugs(visual) {
    const rand = createSeededRandom(82419);

    // A. Bioluminescent fireflies hovering over wildflowers and near the shaded fern edge (1 draw call)
    const fireflyCount = 96;
    this._fireflyHighCount = fireflyCount;
    const fPos = new Float32Array(fireflyCount * 3);
    const fPhase = new Float32Array(fireflyCount);
    const fSpeed = new Float32Array(fireflyCount);
    const fSize = new Float32Array(fireflyCount);
    const fColorMix = new Float32Array(fireflyCount);

    let placed = 0;
    let guard = 0;
    while (placed < fireflyCount && guard < 2400) {
      guard++;
      const ang = rand() * Math.PI * 2;
      const rimR = getMeadowRimRadius(ang);
      // Mix central wildflower drifts and the shadowy fern/shrub rim
      const nearEdge = rand() < 0.42;
      const r = nearEdge
        ? rimR - 4.8 + rand() * 3.9
        : 1.8 + Math.sqrt(rand()) * Math.max(4, rimR - 4.2);
      const fx = Math.cos(ang) * r;
      const fz = Math.sin(ang) * r;
      if (fz > MEADOW_RETURN_PASSAGE_START_Z - 0.8 && Math.abs(fx) < 1.55) continue;

      const fy = getMeadowTerrainHeight(fx, fz) + (nearEdge ? 0.45 + rand() * 1.95 : 0.32 + rand() * 1.55);
      fPos[placed * 3] = fx;
      fPos[placed * 3 + 1] = fy;
      fPos[placed * 3 + 2] = fz;
      fPhase[placed] = rand() * Math.PI * 8.0;
      fSpeed[placed] = 0.55 + rand() * 0.65;
      fSize[placed] = 14.0 + rand() * 11.0;
      fColorMix[placed] = rand();
      placed++;
    }

    const fGeo = new THREE.BufferGeometry();
    fGeo.setAttribute('position', new THREE.BufferAttribute(fPos, 3));
    fGeo.setAttribute('aPhase', new THREE.BufferAttribute(fPhase, 1));
    fGeo.setAttribute('aSpeed', new THREE.BufferAttribute(fSpeed, 1));
    fGeo.setAttribute('aSize', new THREE.BufferAttribute(fSize, 1));
    fGeo.setAttribute('aColorMix', new THREE.BufferAttribute(fColorMix, 1));
    fGeo.computeBoundingSphere();

    const moodKey = this.initialMood || 'twilight';
    const baseIntensity = moodKey === 'overcast' ? 0.72 : moodKey === 'dawn' ? 0.36 : 1.05;

    this.fireflyMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uIntensity: { value: baseIntensity },
        uFogColor: { value: new THREE.Color(visual.fog) },
        uFogDensity: { value: visual.fogDensity }
      },
      vertexShader: `
        attribute float aPhase;
        attribute float aSpeed;
        attribute float aSize;
        attribute float aColorMix;

        uniform float uTime;
        uniform float uFogDensity;

        varying float vPulse;
        varying float vColorMix;
        varying float vFogFactor;

        void main() {
          float t = uTime * aSpeed;
          vec3 p = position;
          p.x += sin(t * 0.85 + aPhase) * 0.68 + cos(t * 0.37 + aPhase * 1.3) * 0.32;
          p.y += sin(t * 1.15 + aPhase * 1.7) * 0.26 + cos(t * 0.52 + aPhase) * 0.12;
          p.z += cos(t * 0.78 + aPhase * 0.9) * 0.68 + sin(t * 0.41 + aPhase * 1.5) * 0.32;

          float wave = sin(t * 0.95 + aPhase) * 0.62 + sin(t * 0.42 + aPhase * 1.73) * 0.42;
          vPulse = 0.05 + 0.95 * pow(clamp(wave, 0.0, 1.0), 1.8);
          vColorMix = aColorMix;

          vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
          float dist = length(mvPosition.xyz);
          vFogFactor = exp(-uFogDensity * uFogDensity * dist * dist);

          gl_PointSize = clamp(aSize * (0.62 + 0.68 * vPulse) * (16.0 / max(1.2, -mvPosition.z)), 2.5, 26.0);
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        uniform float uIntensity;
        uniform vec3 uFogColor;

        varying float vPulse;
        varying float vColorMix;
        varying float vFogFactor;

        void main() {
          vec2 c = gl_PointCoord - vec2(0.5);
          float r = length(c) * 2.0;
          if (r > 1.0) discard;

          float halo = exp(-r * r * 4.4);
          float core = smoothstep(0.45, 0.0, r);

          vec3 chartreuse = vec3(0.84, 0.96, 0.46);
          vec3 amber = vec3(1.0, 0.87, 0.44);
          vec3 baseCol = mix(chartreuse, amber, vColorMix);
          vec3 col = mix(baseCol, vec3(1.0, 0.98, 0.84), core * 0.65);

          float alpha = (halo * 0.78 + core * 0.55) * vPulse * uIntensity * vFogFactor;
          gl_FragColor = vec4(col * alpha + uFogColor * 0.02 * alpha, alpha);
        }
      `
    });

    this.fireflyPoints = new THREE.Points(fGeo, this.fireflyMat);
    this.fireflyPoints.frustumCulled = false;
    this.root.add(this.fireflyPoints);
    this._disposables.push(fGeo, this.fireflyMat);

    // B. Tiny fluttering meadow moths & flower bugs weaving over blooms (1 InstancedMesh draw call)
    const bugCount = 44;
    this._bugHighCount = bugCount;
    this._bugItems = [];
    let bugGuard = 0;
    while (this._bugItems.length < bugCount && bugGuard < 2000) {
      bugGuard++;
      const ang = rand() * Math.PI * 2;
      const rimR = getMeadowRimRadius(ang);
      const r = 1.4 + Math.sqrt(rand()) * Math.max(4, rimR - 3.0);
      const bx = Math.cos(ang) * r;
      const bz = Math.sin(ang) * r;
      if (bz > MEADOW_RETURN_PASSAGE_START_Z - 0.8 && Math.abs(bx) < 1.65) continue;
      if (getMeadowFlowerDensity(bx, bz) < 0.25 && rand() < 0.65) continue;

      const by = getMeadowTerrainHeight(bx, bz) + 0.42 + rand() * 1.15;
      this._bugItems.push({
        baseX: bx,
        baseY: by,
        baseZ: bz,
        radiusX: 0.38 + rand() * 0.78,
        radiusZ: 0.38 + rand() * 0.78,
        bobAmp: 0.09 + rand() * 0.16,
        speed: 0.75 + rand() * 0.95,
        flapSpeed: 22.0 + rand() * 14.0,
        phase: rand() * Math.PI * 2,
        scale: 0.72 + rand() * 0.55
      });
    }

    const bugGeo = createMeadowBugGeometry();
    const bugMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.7,
      metalness: 0.02,
      emissive: 0x3d4030,
      emissiveIntensity: 0.35,
      side: THREE.DoubleSide
    });
    const bugMesh = new THREE.InstancedMesh(bugGeo, bugMat, this._bugItems.length);
    const col = new THREE.Color();
    const bugPalette = [0xf2ecd8, 0xe2ebd8, 0xe8dff0, 0xecdab4];
    const d = this._dummy;
    this._bugItems.forEach((it, i) => {
      d.position.set(it.baseX, it.baseY, it.baseZ);
      d.rotation.set(0, it.phase, 0);
      d.scale.setScalar(it.scale);
      d.updateMatrix();
      bugMesh.setMatrixAt(i, d.matrix);
      col.setHex(bugPalette[i % bugPalette.length]);
      bugMesh.setColorAt(i, col);
    });
    bugMesh.instanceMatrix.needsUpdate = true;
    bugMesh.instanceColor.needsUpdate = true;
    bugMesh.frustumCulled = false;
    this.root.add(bugMesh);
    this._bugMesh = bugMesh;
    this._disposables.push(bugGeo, bugMat);
  }

  updateWind(elapsed) {
    if (this.state !== ENV_STATE.ACTIVE) return;
    for (const u of this.windUniforms) {
      u.uTime.value = elapsed;
    }
  }

  update(playerPos, camera, dt, elapsed, highDetail = true) {
    if (this.state !== ENV_STATE.ACTIVE) return;

    const detailScale = highDetail ? 1.0 : 0.58;
    if (this._grassShortMesh) {
      this._grassShortMesh.count = Math.floor(this._grassShortHighCount * detailScale);
    }
    if (this._grassTallMesh) {
      this._grassTallMesh.count = Math.floor(this._grassTallHighCount * detailScale);
    }
    if (this._fernMesh) {
      this._fernMesh.count = Math.floor(this._fernHighCount * (highDetail ? 1.0 : 0.65));
    }
    if (this._shrubMesh) {
      this._shrubMesh.count = Math.floor(this._shrubHighCount * (highDetail ? 1.0 : 0.7));
    }
    this._flowerMeshes.forEach((m, idx) => {
      if (m) m.count = Math.floor(this._flowerHighCounts[idx] * (highDetail ? 1.0 : 0.56));
    });

    if (this.fireflyMat && this.fireflyMat.uniforms) {
      this.fireflyMat.uniforms.uTime.value = elapsed;
      if (this.fireflyPoints && this.fireflyPoints.geometry && this.fireflyPoints.geometry.setDrawRange) {
        this.fireflyPoints.geometry.setDrawRange(
          0,
          Math.floor(this._fireflyHighCount * (highDetail ? 1.0 : 0.62))
        );
      }
    }

    if (this._bugMesh && this._bugItems.length > 0) {
      const activeBugs = Math.floor(this._bugItems.length * (highDetail ? 1.0 : 0.6));
      this._bugMesh.count = activeBugs;
      const d = this._dummy;
      for (let i = 0; i < activeBugs; i++) {
        const it = this._bugItems[i];
        const t = elapsed * it.speed + it.phase;
        const px = it.baseX + Math.sin(t) * it.radiusX + Math.cos(t * 2.1) * 0.14;
        const pz = it.baseZ + Math.sin(t * 0.78 + 0.9) * it.radiusZ + Math.sin(t * 1.9) * 0.14;
        const py = it.baseY + Math.sin(t * 2.4) * it.bobAmp;
        const vx = Math.cos(t) * it.radiusX * it.speed;
        const vz = Math.cos(t * 0.78 + 0.9) * it.radiusZ * it.speed * 0.78;
        const yaw = Math.atan2(vx, vz);
        const flap = 0.22 + Math.sin(elapsed * it.flapSpeed + it.phase) * 0.88;

        d.position.set(px, py, pz);
        d.rotation.set(Math.sin(t * 2.4) * 0.16, yaw, Math.cos(t * 1.7) * 0.18);
        d.scale.set(it.scale, it.scale * flap, it.scale);
        d.updateMatrix();
        this._bugMesh.setMatrixAt(i, d.matrix);
      }
      this._bugMesh.instanceMatrix.needsUpdate = true;
    }

    const camPos = camera && camera.position ? camera.position : playerPos;
    for (const mp of this.mistPlanes) {
      mp.position.x = mp.userData.baseX + Math.sin(elapsed * 0.16 + mp.userData.phase) * 0.85;
      mp.lookAt(camPos.x, mp.position.y, camPos.z);
    }

    if (this.motePoints && this.motePoints.geometry) {
      const attr = this.motePoints.geometry.attributes.position;
      for (let i = 0; i < attr.count; i++) {
        let my = attr.getY(i) + Math.sin(elapsed * 0.45 + i * 0.7) * dt * 0.04;
        const mx = attr.getX(i) + Math.cos(elapsed * 0.32 + i * 1.1) * dt * 0.035;
        attr.setXY(i, mx, my);
      }
      attr.needsUpdate = true;
    }

    updateRainSystem(this.rain, playerPos, dt, highDetail);
  }

  setMood(mood) {
    const key = mood && (mood.key === 'overcast' || mood.sky === 0x3b484b || mood.sky === 0x45555d || mood.sky === 0x2d3d47)
      ? 'overcast'
      : mood && (mood.key === 'dawn' || mood.sky === 0x243137 || mood.sky === 0x2f4048 || mood.sky === 0x1e303a)
        ? 'dawn'
        : 'twilight';
    const visual = this.getVisualSettings(key);
    const wet = Boolean(visual.wetness || (mood && mood.wetness));
    const rainInt = visual.rainIntensity || 0;
    const fogColor = new THREE.Color(visual.fog);
    const mistTint = new THREE.Color(0xc8d6d2).lerp(fogColor, 0.55);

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
      this._lowerMistMat.opacity = visual.mistOpacity * 0.78;
      this._lowerMistMat.color.copy(mistTint);
    }
    const groundDrop = rainInt > 0 ? 0.3 : 0;
    for (const mp of this.mistPlanes) {
      if (mp.userData && mp.userData.baseY !== undefined) {
        mp.position.y = mp.userData.baseY - groundDrop;
      }
    }
    if (this.rain) {
      this.rain.points.visible = rainInt > 0;
      this.rain.mat.opacity = this.rain.baseOpacity * rainInt;
    }
    if (this.shaftMat) {
      this.shaftMat.opacity = visual.shaftOpacity;
    }
    if (this.fireflyMat && this.fireflyMat.uniforms) {
      this.fireflyMat.uniforms.uFogColor.value.copy(fogColor);
      this.fireflyMat.uniforms.uFogDensity.value = visual.fogDensity;
      this.fireflyMat.uniforms.uIntensity.value = key === 'overcast' ? 0.72 : key === 'dawn' ? 0.36 : 1.05;
    }
    if (this._silhouetteMats.length > 0) {
      for (const mat of this._silhouetteMats) {
        if (!mat || !mat.color) continue;
        const blend = mat.userData && typeof mat.userData.fogBlend === 'number' ? mat.userData.fogBlend : 0.45;
        const baseHex = mat.userData && mat.userData.baseHex !== undefined ? mat.userData.baseHex : 0xd2ddd4;
        mat.color.setHex(baseHex).lerp(fogColor, blend);
      }
    }
  }
}
