import { SIMULATION_DEFAULTS } from '../../config/settings.js';
import { ENV_STATE } from '../../world/JourneyRegistry.js';
import { createCrossCardGeometry } from '../Vegetation.js';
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

    this._dummy = new THREE.Object3D();
    this._disposables = [];
    this._localTextures = [];
  }

  static async preload(renderer, sharedTextures, onProgress) {
    return preloadMeadowTextures(renderer, sharedTextures, onProgress);
  }

  getVisualSettings(moodKey) {
    // Cool overcast Pacific Northwest woodland clearing — luminous open meadow framed by deep shadows
    if (moodKey === 'dawn') {
      return {
        sky: 0x42535a,
        fog: 0x4b5c61,
        fogDensity: 0.0135,
        dirColor: 0xe6e5d8,
        dirIntensity: 1.08,
        hemiSky: 0x8ea6aa,
        hemiGround: 0x263222,
        hemiIntensity: 0.96,
        mistOpacity: 0.22,
        shaftOpacity: 0.085,
        cameraFar: 94,
        bloomStrength: 0.14,
        godRaysExposure: 0.14
      };
    }
    if (moodKey === 'overcast') {
      return {
        sky: 0x526369,
        fog: 0x5a6b6e,
        fogDensity: 0.0098,
        dirColor: 0xf4f1e3,
        dirIntensity: 1.28,
        hemiSky: 0xa7bcbc,
        hemiGround: 0x303e29,
        hemiIntensity: 1.08,
        mistOpacity: 0.16,
        shaftOpacity: 0.105,
        cameraFar: 94,
        bloomStrength: 0.15,
        godRaysExposure: 0.15
      };
    }
    // Default 'twilight' mood tuned specifically for the Twilight-inspired clearing
    return {
      sky: 0x47595f,
      fog: 0x4e6063,
      fogDensity: 0.0112,
      dirColor: 0xf0ede0,
      dirIntensity: 1.22,
      hemiSky: 0x99b0b0,
      hemiGround: 0x2b3824,
      hemiIntensity: 1.02,
      mistOpacity: 0.18,
      shaftOpacity: 0.095,
      cameraFar: 94,
      bloomStrength: 0.15,
      godRaysExposure: 0.15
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
    this.windUniforms = [];
    this.mistPlanes = [];
    this.mistMat = null;
    this.shaftPlanes = [];
    this.shaftMat = null;
    this.motePoints = null;
    this._grassShortMesh = null;
    this._grassTallMesh = null;
    this._flowerMeshes = [];
    this._fernMesh = null;
    this._shrubMesh = null;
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
    const size = 104;
    const segs = 90;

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
        const insideWoods = smoothstep(r, rimR - 3.0, rimR + 4.5);
        const sunlitCrest = Math.exp(-((wx + 1.8) ** 2 + (wz + 4.2) ** 2) / 62.0);
        const entryFootpath = smoothstep(wz, 18.0, 23.0) * (1.0 - smoothstep(Math.abs(wx), 0.75, 2.0));

        // Muted olive meadow turf fading organically into darker mossy woodland earth under perimeter trees
        let cr = THREE.MathUtils.lerp(0.62, 0.25, insideWoods);
        let cg = THREE.MathUtils.lerp(0.68, 0.34, insideWoods);
        let cb = THREE.MathUtils.lerp(0.49, 0.24, insideWoods);

        cr = THREE.MathUtils.lerp(cr, 0.78, sunlitCrest * 0.42);
        cg = THREE.MathUtils.lerp(cg, 0.82, sunlitCrest * 0.42);
        cb = THREE.MathUtils.lerp(cb, 0.62, sunlitCrest * 0.35);

        // Worn mossy dirt path at the south bush passage
        cr = THREE.MathUtils.lerp(cr, 0.42, entryFootpath * 0.65);
        cg = THREE.MathUtils.lerp(cg, 0.41, entryFootpath * 0.65);
        cb = THREE.MathUtils.lerp(cb, 0.32, entryFootpath * 0.65);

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
      z <= MEADOW_RETURN_PASSAGE_END_Z + 4.5 &&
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
      col.setHSL(0.27 + (i % 5) * 0.015, 0.22, 0.55 + (i % 4) * 0.07);
      shrubMesh.setColorAt(i, col);
    });
    shrubMesh.instanceMatrix.needsUpdate = true;
    shrubMesh.instanceColor.needsUpdate = true;
    shrubMesh.frustumCulled = false;
    this.root.add(shrubMesh);
    this._shrubMesh = shrubMesh;

    // 3. Tier 2b & 3: Young irregular saplings + towering Pacific Northwest conifers (3 staggered rings)
    const sapItems = [];
    for (let i = 0; i < 120; i++) {
      const ang = (i / 120) * Math.PI * 2 + (rand() - 0.5) * 0.08;
      const rimR = getMeadowRimRadius(ang);
      const r = rimR + 1.0 + rand() * 7.5;
      const x = Math.cos(ang) * r;
      const z = Math.sin(ang) * r;
      if (inReturnPassage(x, z, 2.2)) continue;
      sapItems.push({ x, z, scale: 0.65 + rand() * 0.55, rotY: rand() * Math.PI * 2 });
    }

    const sapTrunkGeo = new THREE.CylinderGeometry(0.05, 0.15, 7.6, 6);
    sapTrunkGeo.translate(0, 3.8, 0);
    sapTrunkGeo.computeBoundingSphere();
    const sapCrownGeo = createCrossCardGeometry(2.1, 2.8, 4, 1.8, 6.8);
    sapCrownGeo.computeBoundingSphere();

    const barkMat = new THREE.MeshStandardMaterial({
      map: g['bark-map'],
      normalMap: g['bark-nor'],
      roughnessMap: g['bark-rough'],
      roughness: 0.94,
      metalness: 0.0
    });
    const firMat = new THREE.MeshStandardMaterial({
      map: g['fir-map'],
      alphaMap: g['fir-alpha'],
      alphaTest: 0.4,
      side: THREE.DoubleSide,
      roughness: 0.76,
      metalness: 0.03,
      color: 0xcfe0ce
    });
    const firDepthMat = new THREE.MeshDepthMaterial({
      depthPacking: THREE.RGBADepthPacking,
      alphaMap: g['fir-alpha'],
      alphaTest: 0.4,
      side: THREE.DoubleSide
    });

    const sapTrunks = new THREE.InstancedMesh(sapTrunkGeo, barkMat, sapItems.length);
    const sapCrowns = new THREE.InstancedMesh(sapCrownGeo, firMat, sapItems.length);
    sapItems.forEach((it, i) => {
      const y = getMeadowTerrainHeight(it.x, it.z) - 0.1;
      d.position.set(it.x, y, it.z);
      d.rotation.set(0, it.rotY, 0);
      d.scale.setScalar(it.scale);
      d.updateMatrix();
      sapTrunks.setMatrixAt(i, d.matrix);
      sapCrowns.setMatrixAt(i, d.matrix);
      col.setHSL(0.28 + (i % 4) * 0.015, 0.22, 0.48 + (i % 3) * 0.06);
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
      { count: 48, minOff: 2.3, span: 3.4, minScale: 0.85 },
      { count: 54, minOff: 6.0, span: 5.5, minScale: 0.98 },
      { count: 48, minOff: 11.8, span: 7.5, minScale: 1.08 }
    ];
    ringOffsets.forEach((ring, rIdx) => {
      for (let i = 0; i < ring.count; i++) {
        const ang = ((i + rIdx * 0.37) / ring.count) * Math.PI * 2 + (rand() - 0.5) * 0.06;
        const rimR = getMeadowRimRadius(ang);
        const r = rimR + ring.minOff + rand() * ring.span;
        const x = Math.cos(ang) * r;
        const z = Math.sin(ang) * r;
        if (inReturnPassage(x, z, 2.55)) continue;
        treeItems.push({ x, z, scale: ring.minScale + rand() * 0.55, rotY: rand() * Math.PI * 2 });
      }
    });

    const treeTrunkGeo = new THREE.CylinderGeometry(0.22, 0.48, 25, 7);
    treeTrunkGeo.translate(0, 12.5, 0);
    treeTrunkGeo.computeBoundingSphere();
    const treeCrownGeo = createCrossCardGeometry(4.4, 4.9, 6, 3.8, 22.8);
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
      col.setHSL(0.28 + (i % 5) * 0.012, 0.2, 0.36 + (i % 4) * 0.055);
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

    // 5. Tier 4: Deep conifer silhouette wall ring sealing the horizon cleanly behind trees
    const curtainCanvas = document.createElement('canvas');
    curtainCanvas.width = 512;
    curtainCanvas.height = 256;
    const cctx = curtainCanvas.getContext('2d');
    const cGrad = cctx.createLinearGradient(0, 0, 0, 256);
    cGrad.addColorStop(0.0, 'rgba(18,28,20,0.45)');
    cGrad.addColorStop(0.35, 'rgba(15,24,16,0.92)');
    cGrad.addColorStop(1.0, 'rgba(12,20,13,1.0)');
    cctx.fillStyle = cGrad;
    cctx.fillRect(0, 0, 512, 256);
    for (let t = 0; t < 28; t++) {
      const tx = (t / 28) * 512;
      const tw = 12 + (t % 4) * 5;
      cctx.fillStyle = t % 2 === 0 ? 'rgba(10,18,12,0.85)' : 'rgba(20,31,21,0.75)';
      cctx.beginPath();
      cctx.moveTo(tx - tw, 256);
      cctx.lineTo(tx, 14 + (t % 5) * 14);
      cctx.lineTo(tx + tw, 256);
      cctx.closePath();
      cctx.fill();
    }
    const curtainTex = new THREE.CanvasTexture(curtainCanvas);
    curtainTex.wrapS = THREE.RepeatWrapping;
    curtainTex.wrapT = THREE.ClampToEdgeWrapping;
    curtainTex.repeat.set(8, 1);
    curtainTex.encoding = THREE.sRGBEncoding;
    this._localTextures.push(curtainTex);

    const curtainGeo = new THREE.CylinderGeometry(45, 45, 32, 36, 1, true);
    curtainGeo.translate(0, 14.5, 0);
    const curtainMat = new THREE.MeshBasicMaterial({
      map: curtainTex,
      transparent: true,
      side: THREE.BackSide,
      depthWrite: false
    });
    const curtainMesh = new THREE.Mesh(curtainGeo, curtainMat);
    this.root.add(curtainMesh);

    this._disposables.push(
      fernGeo, fernMat,
      shrubGeo, shrubMat,
      sapTrunkGeo, sapCrownGeo, barkMat, firMat, firDepthMat,
      treeTrunkGeo, treeCrownGeo,
      rockGeo, rockMat,
      logGeo,
      curtainGeo, curtainMat
    );
  }

  buildAtmosphere() {
    // 1. Subtle distant inter-tree woodland mist
    const mistCanvas = document.createElement('canvas');
    mistCanvas.width = mistCanvas.height = 256;
    const mctx = mistCanvas.getContext('2d');
    const mg = mctx.createRadialGradient(128, 128, 10, 128, 128, 128);
    mg.addColorStop(0.0, 'rgba(198,210,198,0.24)');
    mg.addColorStop(0.5, 'rgba(176,192,184,0.11)');
    mg.addColorStop(1.0, 'rgba(140,160,154,0)');
    mctx.fillStyle = mg;
    mctx.fillRect(0, 0, 256, 256);
    const mistTex = new THREE.CanvasTexture(mistCanvas);
    this._localTextures.push(mistTex);

    const visual = this.getVisualSettings(this.initialMood);
    this.mistMat = new THREE.MeshBasicMaterial({
      map: mistTex,
      transparent: true,
      opacity: visual.mistOpacity,
      depthWrite: false
    });

    const mistGeo = new THREE.PlaneGeometry(18, 7.5);
    this.mistPlanes = [];
    for (let i = 0; i < 24; i++) {
      const ang = (i / 24) * Math.PI * 2;
      const rimR = getMeadowRimRadius(ang);
      const r = rimR + 2.5 + (i % 3) * 3.0;
      const mx = Math.cos(ang) * r;
      const mz = Math.sin(ang) * r;
      const mp = new THREE.Mesh(mistGeo, this.mistMat);
      mp.position.set(mx, getMeadowTerrainHeight(mx, mz) + 2.6 + (i % 3) * 0.9, mz);
      mp.userData = { baseX: mx, baseZ: mz, phase: i * 0.7 };
      this.root.add(mp);
      this.mistPlanes.push(mp);
    }

    // 2. Soft diffused canopy-break daylight shafts behind the central meadow crest (non-exaggerated)
    const shaftCanvas = document.createElement('canvas');
    shaftCanvas.width = 128;
    shaftCanvas.height = 256;
    const sctx = shaftCanvas.getContext('2d');
    const sGradX = sctx.createLinearGradient(0, 0, 128, 0);
    sGradX.addColorStop(0.0, 'rgba(244,242,224,0)');
    sGradX.addColorStop(0.5, 'rgba(244,242,224,0.85)');
    sGradX.addColorStop(1.0, 'rgba(244,242,224,0)');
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

    this._disposables.push(mistGeo, this.mistMat, shaftGeo, this.shaftMat, mGeo, moteMat);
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
  }

  setMood(mood) {
    const key = mood && mood.sky === 0x2d3d47 ? 'overcast' : mood && mood.sky === 0x1e303a ? 'dawn' : 'twilight';
    const visual = this.getVisualSettings(key);
    if (this.mistMat) {
      this.mistMat.opacity = visual.mistOpacity;
    }
    if (this.shaftMat) {
      this.shaftMat.opacity = visual.shaftOpacity;
    }
  }
}
