import { MOOD_PRESETS } from '../../config/moods.js';
import { SIMULATION_DEFAULTS } from '../../config/settings.js';
import { ENV_STATE } from '../../world/JourneyRegistry.js';
import { LONELY_ROAD_HOUSE_TRIGGER_S } from '../journeys/LonelyRoadSpec.js';
import { createRainSystem, updateRainSystem } from '../Atmosphere.js';
import { createCrossCardGeometry, getCrownTextures } from '../Vegetation.js';
import { preloadBellaHouseAssets } from './BellaHouseAssets.js';
import { BellaHouseNavigation } from './BellaHouseNavigation.js';
import {
  BELLA_ENTRY_SPAWN,
  BELLA_HOUSE_ANCHOR,
  BELLA_RETURN_TRIGGER_Z,
  DRIVEWAY_GARAGE_Z,
  DRIVEWAY_MAX_X,
  DRIVEWAY_MIN_X,
  DRIVEWAY_STREET_Z,
  getBellaDrivewayHeight,
  getBellaTerrainHeight,
  getBellaTerrainMeshHeight,
  STREET_CURB_Z,
  STREET_Y,
  WALKWAY_END_Z,
  WALKWAY_HALF_W,
  WALKWAY_START_Z
} from './BellaHouseSpec.js';

const THREE = window.THREE;

function createSeededRandom(seed = 200801) {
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

function createCrossTuftGeometry(width = 1.0, height = 0.8, cards = 3, tiltAngle = 0.14) {
  const pos = [];
  const nor = [];
  const uv = [];
  for (let i = 0; i < cards; i++) {
    const ang = (i / cards) * Math.PI + (i * 0.23);
    const p = new THREE.PlaneGeometry(width, height, 1, 1);
    p.translate(0, height * 0.44, 0);
    const arr = p.attributes.position;
    const cosT = Math.cos(tiltAngle);
    const sinT = Math.sin(tiltAngle);
    const cosA = Math.cos(ang);
    const sinA = Math.sin(ang);
    for (let k = 0; k < arr.count; k++) {
      const lx = arr.getX(k);
      const ly = arr.getY(k);
      const lz = arr.getZ(k);
      const ty = ly * cosT;
      const tz = ly * sinT + lz;
      arr.setXYZ(k, lx * cosA - tz * sinA, ty, lx * sinA + tz * cosA);
    }
    p.computeVertexNormals();
    const n = p.toNonIndexed();
    pos.push(...n.attributes.position.array);
    nor.push(...n.attributes.normal.array);
    uv.push(...n.attributes.uv.array);
    p.dispose();
    n.dispose();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.computeBoundingSphere();
  return geo;
}

function createLimbMeshGeometry(points, rStart, rEnd, radialSegs = 8) {
  const curve = new THREE.CatmullRomCurve3(points);
  const segs = Math.max(8, points.length * 4);
  const geo = new THREE.TubeGeometry(curve, segs, 1.0, radialSegs, false);
  const pos = geo.attributes.position;
  const center = new THREE.Vector3();
  const v = new THREE.Vector3();
  const ringStride = radialSegs + 1;

  for (let s = 0; s <= segs; s++) {
    const t = s / segs;
    curve.getPointAt(t, center);
    const r = THREE.MathUtils.lerp(rStart, rEnd, Math.pow(t, 0.85));
    for (let k = 0; k < ringStride; k++) {
      const idx = s * ringStride + k;
      v.fromBufferAttribute(pos, idx).sub(center);
      const flare = t < 0.14 ? 1.0 + Math.pow(1.0 - t / 0.14, 2) * 0.24 : 1.0;
      const organic = 1.0 + Math.sin(k * 2.1 + t * 8.0) * 0.06;
      v.multiplyScalar(r * flare * organic).add(center);
      pos.setXYZ(idx, v.x, v.y, v.z);
    }
  }
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

export class BellaHouseEnvironment {
  constructor(scene, renderer, textures, initialMood = SIMULATION_DEFAULTS.currentMood) {
    this.id = 'bella-house';
    this.title = "Bella's House · Forks";
    this.scene = scene;
    this.renderer = renderer;
    this.textures = textures;
    this.initialMood = initialMood;
    this.state = ENV_STATE.UNINITIALIZED;

    this.root = new THREE.Group();
    this.root.name = 'BellaHouseEnvironment';
    this.root.visible = false;

    this.navigation = new BellaHouseNavigation();
    this.windUniforms = [];
    this.mistMat = null;
    this.mistPlanes = [];
    this.rain = null;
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

  injectWind(material, heightDiv = 1.5, strength = 0.09) {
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
        float t = uTime * 0.78;
        float wave = sin(dot(worldXZ, uWindDir) * 1.3 + t) * 0.52
                   + sin(dot(worldXZ, uWindDir * 2.5) + t * 1.7) * 0.22;
        transformed.x += uWindDir.x * wave * pow(windHeight, 1.4) * ${strength.toFixed(3)};
        transformed.z += uWindDir.y * wave * pow(windHeight, 1.4) * ${strength.toFixed(3)};
        `
      );
    };
  }

  init() {
    if (this.state !== ENV_STATE.UNINITIALIZED) return;
    if (!this.root.parent) {
      this.scene.add(this.root);
    }
    this.root.visible = false;

    this.buildHouseModel();
    this.buildYardTerrainAndHardscape();
    this.buildHedgesAndMulchBeds();
    this.buildHeroFrontMapleTrees();
    this.buildScatteredFallenLeaves();
    this.buildSurroundingPNWWoods();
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
    [
      'bella-lawn-map',
      'bella-lawn-nor',
      'bella-road-map',
      'bella-road-rough',
      'bella-road-nor',
      'bella-concrete-map',
      'bella-wall-map',
      'bella-wall-nor',
      'bark-map',
      'bark-nor',
      'bark-rough',
      'ground-map',
      'ground-nor',
      'ground-rough'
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
    this.rain = null;
    this.porchLight = null;
    this.windowEmissiveMats = [];
    this.root.visible = false;
    this.state = ENV_STATE.UNINITIALIZED;
  }

  getNavigation() {
    return this.navigation;
  }

  getTerrainHeight(x, z) {
    return getBellaTerrainHeight(x, z);
  }

  getEntrySpawn(entry = null) {
    if (entry && typeof entry.x === 'number' && typeof entry.z === 'number') {
      const y = getBellaTerrainHeight(entry.x, entry.z) + SIMULATION_DEFAULTS.playerHeight;
      return {
        position: { x: entry.x, y, z: entry.z },
        yaw: typeof entry.yaw === 'number' ? entry.yaw : BELLA_ENTRY_SPAWN.yaw,
        pitch: typeof entry.pitch === 'number' ? entry.pitch : BELLA_ENTRY_SPAWN.pitch
      };
    }
    const y = getBellaTerrainHeight(BELLA_ENTRY_SPAWN.x, BELLA_ENTRY_SPAWN.z) + SIMULATION_DEFAULTS.playerHeight;
    return {
      position: { x: BELLA_ENTRY_SPAWN.x, y, z: BELLA_ENTRY_SPAWN.z },
      yaw: BELLA_ENTRY_SPAWN.yaw,
      pitch: BELLA_ENTRY_SPAWN.pitch
    };
  }

  checkPortalTrigger(playerPos) {
    if (!playerPos) return null;
    if (playerPos.z >= BELLA_RETURN_TRIGGER_Z) {
      return {
        targetId: 'lonely-road',
        entryPoint: 'retreat',
        entry: {
          s: Math.max(12.0, LONELY_ROAD_HOUSE_TRIGGER_S - 6.5),
          lookS: Math.max(4.0, LONELY_ROAD_HOUSE_TRIGGER_S - 15.0)
        }
      };
    }
    return null;
  }

  buildHouseModel() {
    const sharedScene = this.textures['bella-house-glb'];
    if (!sharedScene) return;

    const houseClone = sharedScene.clone(true);
    const fullBox = this.textures['bella-house-fullbounds'];

    // Clone material instances cleanly so wetness / mood shading never mutates shared cached template
    const clonedMatMap = new Map();
    houseClone.traverse((obj) => {
      if (obj.name === 'SketchUp.658' || obj.name === 'SketchUp_658' || obj.name === 'SketchUp.097' || obj.name === 'SketchUp_097') {
        obj.visible = false;
        return;
      }
      if (!obj.isMesh) return;
      obj.castShadow = true;
      obj.receiveShadow = true;

      const cloneOne = (src) => {
        if (!src) return src;
        if (clonedMatMap.has(src)) return clonedMatMap.get(src);
        const c = src.clone();
        clonedMatMap.set(src, c);
        this._disposables.push(c);

        const mname = (c.name || '').toLowerCase();
        if (mname.includes('glass')) {
          c.emissive = new THREE.Color(0x4f3e26);
          c.emissiveIntensity = 0.24;
          this.windowEmissiveMats.push(c);
        } else {
          this._trackWetMat(c, Math.max(0.24, c.roughness * 0.56), c.color ? c.color.getHex() : 0xffffff);
        }
        return c;
      };

      if (Array.isArray(obj.material)) {
        obj.material = obj.material.map(cloneOne);
      } else if (obj.material) {
        obj.material = cloneOne(obj.material);
      }
    });

    if (fullBox && fullBox.min && fullBox.max) {
      const cx = (fullBox.min.x + fullBox.max.x) * 0.5;
      const cz = (fullBox.min.z + fullBox.max.z) * 0.5;
      houseClone.position.set(
        BELLA_HOUSE_ANCHOR.x - cx,
        BELLA_HOUSE_ANCHOR.y - fullBox.min.y,
        BELLA_HOUSE_ANCHOR.z - cz
      );
    } else {
      houseClone.position.set(-4.609, 0.297, 2.29);
    }

    this.root.add(houseClone);

    // Soft warm porch sconce accent light just inside front porch overhang
    this.porchLight = new THREE.PointLight(0xffcb8c, 0.42, 7.5, 1.8);
    this.porchLight.position.set(0.0, 2.55, 2.05);
    this.root.add(this.porchLight);

    // Subtle dark interior backing boxes behind the bay & upper windows so glass reflects & softly glows cleanly
    const backMat = new THREE.MeshBasicMaterial({ color: 0x161a18 });
    const warmWindowMat = new THREE.MeshBasicMaterial({ color: 0x2d261a });
    const bayBackGeo = new THREE.BoxGeometry(2.1, 1.35, 0.25);
    const upperBackGeo = new THREE.BoxGeometry(2.6, 1.25, 0.2);
    const doorBackGeo = new THREE.BoxGeometry(1.85, 2.1, 0.2);

    const bayBack = new THREE.Mesh(bayBackGeo, warmWindowMat);
    bayBack.position.set(-3.12, 2.25, 2.30);
    const upperBack = new THREE.Mesh(upperBackGeo, backMat);
    upperBack.position.set(-0.02, 5.15, 2.12);
    const doorBack = new THREE.Mesh(doorBackGeo, warmWindowMat);
    doorBack.position.set(0.0, 2.05, 0.28);

    this.root.add(bayBack, upperBack, doorBack);
    this._disposables.push(backMat, warmWindowMat, bayBackGeo, upperBackGeo, doorBackGeo);
  }

  buildYardTerrainAndHardscape() {
    const g = this.textures;

    // 1. Continuous PNW front/side lawn & woods ground terrain
    const sizeX = 66;
    const sizeZ = 54;
    const segsX = 112;
    const segsZ = 98;
    const zMin = -28;
    const zMax = zMin + sizeZ; // +26

    const positions = [];
    const uvs = [];
    const colors = [];
    const indices = [];

    for (let iz = 0; iz <= segsZ; iz++) {
      const tz = iz / segsZ;
      const wz = zMin + (zMax - zMin) * tz;

      for (let ix = 0; ix <= segsX; ix++) {
        const tx = ix / segsX;
        const wx = (tx - 0.5) * sizeX;
        const wy = getBellaTerrainMeshHeight(wx, wz);

        positions.push(wx, wy, wz);
        uvs.push(wx * 0.28, wz * 0.28);

        // Vertex color shading matching patchy wet Forks front lawn, dark mulch strips, curb shadow & outer woodland floor
        const patch = Math.sin(wx * 0.42 + wz * 0.31) * Math.cos(wx * 0.67 - wz * 0.44);
        const wornClover = Math.exp(-((wx + 2.6) ** 2 + (wz - 8.0) ** 2) / 14.0);
        const underTreeLeft = Math.exp(-((wx + 4.95) ** 2 + (wz - 10.25) ** 2) / 3.8);
        const underTreeRight = Math.exp(-((wx - 1.44) ** 2 + (wz - 9.35) ** 2) / 3.1);
        const mulchFront =
          smoothstep(wz, 2.2, 2.8) * (1.0 - smoothstep(wz, 4.4, 5.4)) *
          (1.0 - smoothstep(Math.abs(wx), 2.5, 3.6)) *
          smoothstep(Math.abs(wx), 0.58, 0.92);
        const rightMulchBed =
          smoothstep(wx, DRIVEWAY_MAX_X - 0.1, DRIVEWAY_MAX_X + 0.35) *
          (1.0 - smoothstep(wx, DRIVEWAY_MAX_X + 2.1, DRIVEWAY_MAX_X + 3.0)) *
          smoothstep(wz, 2.0, 2.8) * (1.0 - smoothstep(wz, 9.8, 11.4));
        const inStreet = smoothstep(wz, STREET_CURB_Z - 0.05, STREET_CURB_Z + 0.45);
        const deepWoods = Math.max(
          smoothstep(Math.abs(wx), 10.5, 22.0),
          smoothstep(-wz, 6.5, 19.0)
        );

        let cr = 0.62 + patch * 0.07;
        let cg = 0.69 + patch * 0.08;
        let cb = 0.44 + patch * 0.04;

        // Slightly worn dark earth/moss spot left-center of lawn (photo fidelity)
        cr = THREE.MathUtils.lerp(cr, 0.44, wornClover * 0.45);
        cg = THREE.MathUtils.lerp(cg, 0.45, wornClover * 0.42);
        cb = THREE.MathUtils.lerp(cb, 0.31, wornClover * 0.45);

        // Damp shaded earth under tree root collars & hedges
        const rootShade = Math.max(underTreeLeft, underTreeRight, mulchFront, rightMulchBed);
        cr = THREE.MathUtils.lerp(cr, 0.24, rootShade * 0.72);
        cg = THREE.MathUtils.lerp(cg, 0.23, rootShade * 0.70);
        cb = THREE.MathUtils.lerp(cb, 0.18, rootShade * 0.72);

        // Deep forest floor shadow behind & around yard
        cr = THREE.MathUtils.lerp(cr, 0.18, deepWoods * 0.75);
        cg = THREE.MathUtils.lerp(cg, 0.26, deepWoods * 0.72);
        cb = THREE.MathUtils.lerp(cb, 0.19, deepWoods * 0.72);

        // Darken under street band so transition at curb is crisp
        cr = THREE.MathUtils.lerp(cr, 0.16, inStreet * 0.82);
        cg = THREE.MathUtils.lerp(cg, 0.17, inStreet * 0.82);
        cb = THREE.MathUtils.lerp(cb, 0.17, inStreet * 0.82);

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

    const lawnGeo = new THREE.BufferGeometry();
    lawnGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    lawnGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    lawnGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    lawnGeo.setIndex(indices);
    lawnGeo.computeVertexNormals();
    lawnGeo.computeBoundingSphere();

    const lawnMat = new THREE.MeshStandardMaterial({
      map: g['bella-lawn-map'],
      normalMap: g['bella-lawn-nor'],
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.90,
      metalness: 0.02,
      vertexColors: true,
      color: 0xffffff
    });
    const lawnMesh = new THREE.Mesh(lawnGeo, lawnMat);
    lawnMesh.receiveShadow = true;
    lawnMesh.frustumCulled = false;
    this.root.add(lawnMesh);
    this._trackWetMat(lawnMat, 0.44, 0xd4dcd2);
    this._disposables.push(lawnGeo, lawnMat);

    // 2. Foreground wet dark aggregate/asphalt street (Z = +12.28 .. +24.0)
    const roadTex = g['bella-road-map'].clone();
    roadTex.needsUpdate = true;
    roadTex.repeat.set(9.0, 2.4);
    const roadNor = g['bella-road-nor'].clone();
    roadNor.needsUpdate = true;
    roadNor.repeat.set(9.0, 2.4);
    const roadRough = g['bella-road-rough'].clone();
    roadRough.needsUpdate = true;
    roadRough.repeat.set(6.0, 2.0);
    this._localTextures.push(roadTex, roadNor, roadRough);

    const roadGeo = new THREE.PlaneGeometry(56, 12.2, 40, 12);
    roadGeo.rotateX(-Math.PI * 0.5);
    const rPos = roadGeo.attributes.position;
    for (let i = 0; i < rPos.count; i++) {
      const wx = rPos.getX(i);
      const wz = rPos.getZ(i) + 18.35; // Z = +12.25 .. +24.45
      rPos.setZ(i, wz);
      const gutter = Math.sin(THREE.MathUtils.clamp((wz - 12.25) / 1.1, 0, 1) * Math.PI) * -0.022;
      const crown = smoothstep(wz, 13.5, 19.0) * 0.04;
      rPos.setY(i, STREET_Y + gutter + crown + Math.sin(wx * 0.3) * 0.008);
    }
    roadGeo.computeVertexNormals();
    const roadMat = new THREE.MeshStandardMaterial({
      map: roadTex,
      normalMap: roadNor,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: roadRough,
      roughness: 0.48,
      metalness: 0.05,
      color: 0xa4a9ab
    });
    const roadMesh = new THREE.Mesh(roadGeo, roadMat);
    roadMesh.receiveShadow = true;
    this.root.add(roadMesh);
    this._trackWetMat(roadMat, 0.24, 0x899094);
    this._disposables.push(roadGeo, roadMat);

    // 3. Weathered concrete front walkway + horizontal curb segments
    const concMap = g['bella-concrete-map'].clone();
    concMap.needsUpdate = true;
    concMap.repeat.set(1, 5);
    this._localTextures.push(concMap);

    const concreteMat = new THREE.MeshStandardMaterial({
      map: concMap,
      roughness: 0.78,
      metalness: 0.03,
      color: 0xb7bcb4
    });
    this._trackWetMat(concreteMat, 0.34, 0x959c97);
    this._disposables.push(concreteMat);

    // Center concrete walkway (Z = +3.05 .. +12.25)
    const walkLen = WALKWAY_START_Z - WALKWAY_END_Z;
    const walkGeo = new THREE.BoxGeometry(WALKWAY_HALF_W * 2, 0.09, walkLen);
    const walkMesh = new THREE.Mesh(walkGeo, concreteMat);
    walkMesh.position.set(0.0, 0.00, (WALKWAY_START_Z + WALKWAY_END_Z) * 0.5);
    walkMesh.receiveShadow = true;
    this.root.add(walkMesh);
    this._disposables.push(walkGeo);

    // Low concrete front yard curb along Z = STREET_CURB_Z (broken at driveway X = +2.08..+5.10)
    const leftCurbLen = (DRIVEWAY_MIN_X - 0.08) - (-18.0);
    const leftCurbGeo = new THREE.BoxGeometry(leftCurbLen, 0.25, 0.22);
    const leftCurb = new THREE.Mesh(leftCurbGeo, concreteMat);
    leftCurb.position.set((-18.0 + (DRIVEWAY_MIN_X - 0.08)) * 0.5, -0.09, STREET_CURB_Z);
    leftCurb.receiveShadow = true;
    leftCurb.castShadow = true;

    const rightCurbLen = 18.0 - (DRIVEWAY_MAX_X + 0.06);
    const rightCurbGeo = new THREE.BoxGeometry(rightCurbLen, 0.28, 0.22);
    const rightCurb = new THREE.Mesh(rightCurbGeo, concreteMat);
    rightCurb.position.set(((DRIVEWAY_MAX_X + 0.06) + 18.0) * 0.5, -0.05, STREET_CURB_Z);
    rightCurb.receiveShadow = true;
    rightCurb.castShadow = true;

    this.root.add(leftCurb, rightCurb);
    this._disposables.push(leftCurbGeo, rightCurbGeo);

    // Utility meter plate on left front lawn (photo detail!)
    const meterGeo = new THREE.BoxGeometry(0.40, 0.04, 0.40);
    const meterMat = new THREE.MeshStandardMaterial({ color: 0x8d8e84, roughness: 0.85 });
    const meterMesh = new THREE.Mesh(meterGeo, meterMat);
    meterMesh.position.set(-2.22, getBellaTerrainHeight(-2.22, 10.65) + 0.015, 10.65);
    meterMesh.receiveShadow = true;
    this.root.add(meterMesh);
    this._disposables.push(meterGeo, meterMat);

    // 4. Sunken sloped wet asphalt driveway on the right (Z = +2.22 garage -> +12.60 street)
    const dW = DRIVEWAY_MAX_X - DRIVEWAY_MIN_X;
    const dLen = DRIVEWAY_STREET_Z - DRIVEWAY_GARAGE_Z;
    const dSegZ = 18;
    const driveGeo = new THREE.PlaneGeometry(dW, dLen, 4, dSegZ);
    driveGeo.rotateX(-Math.PI * 0.5);
    const dPos = driveGeo.attributes.position;
    const dUvs = driveGeo.attributes.uv;
    for (let i = 0; i < dPos.count; i++) {
      const lx = dPos.getX(i);
      const lz = dPos.getZ(i);
      const wx = (DRIVEWAY_MIN_X + DRIVEWAY_MAX_X) * 0.5 + lx;
      const wz = (DRIVEWAY_GARAGE_Z + DRIVEWAY_STREET_Z) * 0.5 + lz;
      const wy = getBellaDrivewayHeight(wz) + 0.012;
      dPos.setXYZ(i, wx, wy, wz);
      dUvs.setXY(i, (wx - DRIVEWAY_MIN_X) * 0.55, (wz - DRIVEWAY_GARAGE_Z) * 0.32);
    }
    driveGeo.computeVertexNormals();

    const driveTex = g['bella-road-map'].clone();
    driveTex.needsUpdate = true;
    driveTex.repeat.set(1, 1);
    const driveRough = g['bella-road-rough'].clone();
    driveRough.needsUpdate = true;
    driveRough.repeat.set(1, 1);
    this._localTextures.push(driveTex, driveRough);

    const driveMat = new THREE.MeshStandardMaterial({
      map: driveTex,
      normalMap: g['bella-road-nor'],
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: driveRough,
      roughness: 0.42,
      metalness: 0.06,
      color: 0x9ea5a8
    });
    const driveMesh = new THREE.Mesh(driveGeo, driveMat);
    driveMesh.receiveShadow = true;
    this.root.add(driveMesh);
    this._trackWetMat(driveMat, 0.19, 0x858d91);
    this._disposables.push(driveGeo, driveMat);

    // 5. Left concrete cheek curb along sunken driveway + dry-stacked mossy fieldstone retaining wall on the right side
    const leftCheekGeo = new THREE.BoxGeometry(0.18, 0.92, dLen - 0.5);
    const leftCheek = new THREE.Mesh(leftCheekGeo, concreteMat);
    leftCheek.position.set(DRIVEWAY_MIN_X - 0.05, -0.35, (DRIVEWAY_GARAGE_Z + DRIVEWAY_STREET_Z) * 0.5 - 0.15);
    leftCheek.receiveShadow = true;
    leftCheek.castShadow = true;
    this.root.add(leftCheek);
    this._disposables.push(leftCheekGeo);

    const wallMap = g['bella-wall-map'].clone();
    wallMap.needsUpdate = true;
    wallMap.repeat.set(4.5, 1.0);
    const wallNor = g['bella-wall-nor'].clone();
    wallNor.needsUpdate = true;
    wallNor.repeat.set(4.5, 1.0);
    this._localTextures.push(wallMap, wallNor);

    const wallMat = new THREE.MeshStandardMaterial({
      map: wallMap,
      normalMap: wallNor,
      normalScale: new THREE.Vector2(1.4, 1.4),
      roughness: 0.92,
      metalness: 0.03,
      color: 0xb6beb4
    });
    this._trackWetMat(wallMat, 0.48, 0x95a096);
    this._disposables.push(wallMat);

    // Tapered mossy retaining wall rising neatly along driveway right bank (Z = +2.3 .. +11.9)
    const wallLen = 9.5;
    const wallGeo = new THREE.BoxGeometry(0.38, 1.08, wallLen, 1, 2, 16);
    const wPos = wallGeo.attributes.position;
    for (let i = 0; i < wPos.count; i++) {
      const ly = wPos.getY(i);
      const lz = wPos.getZ(i);
      const wz = 7.05 + lz;
      const driveY = getBellaDrivewayHeight(wz);
      const topY = getBellaTerrainHeight(DRIVEWAY_MAX_X + 0.55, wz) + 0.06;
      const tY = ly + 0.54; // 0..1.08
      const normY = tY / 1.08;
      wPos.setY(i, driveY - 0.12 + (topY - (driveY - 0.12)) * normY);
      // Slight rustic hand-laid stone irregularity
      wPos.setX(i, wPos.getX(i) + Math.sin(wz * 2.4 + normY * 3.1) * 0.025);
    }
    wallGeo.computeVertexNormals();
    const stoneWall = new THREE.Mesh(wallGeo, wallMat);
    stoneWall.position.set(DRIVEWAY_MAX_X + 0.16, 0, 7.05);
    stoneWall.castShadow = true;
    stoneWall.receiveShadow = true;
    this.root.add(stoneWall);
    this._disposables.push(wallGeo);
  }

  buildHedgesAndMulchBeds() {
    const g = this.textures;
    const rand = createSeededRandom(33409);

    const boxTex = g['bella-boxwood-map'].clone();
    boxTex.needsUpdate = true;
    boxTex.repeat.set(2.2, 1.2);
    this._localTextures.push(boxTex);

    const boxMat = new THREE.MeshStandardMaterial({
      map: boxTex,
      roughness: 0.84,
      metalness: 0.02,
      color: 0xa2b693
    });
    this._trackWetMat(boxMat, 0.44, 0x8ea682);
    this._disposables.push(boxMat);

    // Clipped boxwood blocks matching the exact foreground hedges around porch steps & right mulch bed
    const hedgeDefs = [
      // Left front horizontal hedge beneath bay window & left of porch steps
      { x: -1.92, z: 3.74, w: 1.98, h: 0.82, d: 0.66, r: 0.01 },
      // Left walkway elbow jutting toward walkway
      { x: -1.16, z: 4.58, w: 0.64, h: 0.68, d: 1.18, r: 0.03 },
      // Right hedge flanking front porch steps up toward green garage wall
      { x: 1.38, z: 3.82, w: 1.24, h: 0.88, d: 0.86, r: -0.02 },
      // Right driveway retaining-wall evergreen shrub
      { x: 6.45, z: 3.90, w: 1.45, h: 0.86, d: 1.05, r: 0.10 },
      // Background right evergreen boundary hedge visible across distant right yard
      { x: 13.8, z: -0.6, w: 12.5, h: 1.25, d: 1.2, r: 0.04 }
    ];

    hedgeDefs.forEach((hd) => {
      const geo = new THREE.BoxGeometry(hd.w, hd.h, hd.d, 5, 3, 4);
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const px = pos.getX(i);
        const py = pos.getY(i);
        const pz = pos.getZ(i);
        // Slightly round clipped top corners & organic leafy wobble
        const topFactor = smoothstep(py, 0.0, hd.h * 0.5);
        const bevel = 1.0 - topFactor * 0.06;
        const wob = Math.sin(px * 7.2 + py * 5.8 + pz * 6.5) * 0.028;
        pos.setXYZ(i, px * bevel + wob, py + wob * 0.4, pz * bevel + wob);
      }
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, boxMat);
      const groundY = getBellaTerrainHeight(hd.x, hd.z);
      mesh.position.set(hd.x, groundY + hd.h * 0.48 - 0.02, hd.z);
      mesh.rotation.y = hd.r;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.root.add(mesh);
      this._disposables.push(geo);
    });

    // Organic alpha-cut leafy foliage fluff wrapping clipped hedges + left wing bushes + right shrubs
    const bushCardGeo = createCrossTuftGeometry(0.95, 0.85, 3, 0.22);
    const bushCardMat = new THREE.MeshStandardMaterial({
      map: g['meadow-shrub-map'] || g['fir-map'],
      alphaTest: 0.36,
      side: THREE.DoubleSide,
      roughness: 0.82,
      metalness: 0.02,
      color: 0x99b18a
    });
    this._trackWetMat(bushCardMat, 0.42, 0x829c76);
    this.injectWind(bushCardMat, 0.9, 0.045);

    const cardItems = [];
    // Soft outer twig skirts along front boxwood hedges
    hedgeDefs.slice(0, 4).forEach((hd) => {
      const count = Math.round(hd.w * hd.d * 10);
      for (let i = 0; i < count; i++) {
        cardItems.push({
          x: hd.x + (rand() - 0.5) * hd.w * 1.02,
          yOff: (rand() * 0.65) * hd.h,
          z: hd.z + (rand() - 0.5) * hd.d * 1.02,
          s: 0.36 + rand() * 0.26,
          ry: rand() * Math.PI * 2
        });
      }
    });
    // Left house corner & neighbor edge shrubs
    for (let i = 0; i < 24; i++) {
      const sideX = -7.6 - rand() * 5.2;
      const sideZ = -1.5 + rand() * 5.0;
      cardItems.push({
        x: sideX,
        yOff: 0.0,
        z: sideZ,
        s: 0.85 + rand() * 0.8,
        ry: rand() * Math.PI * 2
      });
    }

    const bushMesh = new THREE.InstancedMesh(bushCardGeo, bushCardMat, cardItems.length);
    const d = this._dummy;
    const col = new THREE.Color();
    cardItems.forEach((it, idx) => {
      const gy = getBellaTerrainHeight(it.x, it.z);
      d.position.set(it.x, gy + it.yOff - 0.04, it.z);
      d.rotation.set(0, it.ry, 0);
      d.scale.setScalar(it.s);
      d.updateMatrix();
      bushMesh.setMatrixAt(idx, d.matrix);
      col.setHSL(0.26 + (idx % 5) * 0.012, 0.26, 0.34 + (idx % 4) * 0.045);
      bushMesh.setColorAt(idx, col);
    });
    bushMesh.instanceMatrix.needsUpdate = true;
    bushMesh.instanceColor.needsUpdate = true;
    bushMesh.castShadow = true;
    bushMesh.receiveShadow = true;
    this.root.add(bushMesh);
    this._disposables.push(bushCardGeo, bushCardMat);
  }

  buildHeroFrontMapleTrees() {
    const g = this.textures;
    const rand = createSeededRandom(200811);
    const d = this._dummy;
    const col = new THREE.Color();

    const barkMat = new THREE.MeshStandardMaterial({
      map: g['bark-map'],
      normalMap: g['bark-nor'],
      roughnessMap: g['bark-rough'],
      roughness: 0.94,
      metalness: 0.01,
      color: 0x767c68 // Mossy dark PNW Bigleaf Maple bark tint
    });
    this._trackWetMat(barkMat, 0.45, 0x5c6452);
    this._disposables.push(barkMat);

    // 1. Sculpted mossy branch trunks for both hero front trees
    const limbs = [
      // === LEFT HERO MAPLE (-4.95, 10.25) ===
      {
        pts: [
          new THREE.Vector3(-4.95, -0.15, 10.25),
          new THREE.Vector3(-4.92, 1.85, 10.22),
          new THREE.Vector3(-4.90, 4.10, 10.14),
          new THREE.Vector3(-4.72, 6.45, 9.95),
          new THREE.Vector3(-4.45, 8.95, 9.65)
        ],
        r0: 0.40,
        r1: 0.16
      },
      // Left upper overhanging arm reaching right across top-left over the bay window roof
      {
        pts: [
          new THREE.Vector3(-4.85, 4.35, 10.12),
          new THREE.Vector3(-3.60, 5.55, 9.72),
          new THREE.Vector3(-2.15, 6.45, 9.20),
          new THREE.Vector3(-0.75, 7.05, 8.65)
        ],
        r0: 0.18,
        r1: 0.04
      },
      // Left outer spreading arm toward left frame edge
      {
        pts: [
          new THREE.Vector3(-4.90, 3.85, 10.15),
          new THREE.Vector3(-6.05, 5.15, 10.30),
          new THREE.Vector3(-7.45, 6.35, 10.45)
        ],
        r0: 0.19,
        r1: 0.045
      },
      // Lower slender leafy bough hanging slightly left-front
      {
        pts: [
          new THREE.Vector3(-4.92, 3.15, 10.18),
          new THREE.Vector3(-5.85, 3.70, 10.70),
          new THREE.Vector3(-6.75, 4.05, 11.15)
        ],
        r0: 0.11,
        r1: 0.03
      },

      // === RIGHT-CENTER FORKED HERO MAPLE (+1.44, 9.35) ===
      // Main sturdy lower trunk
      {
        pts: [
          new THREE.Vector3(1.44, -0.15, 9.35),
          new THREE.Vector3(1.42, 1.35, 9.38),
          new THREE.Vector3(1.36, 2.55, 9.38)
        ],
        r0: 0.30,
        r1: 0.22
      },
      // Left fork sweeping up-left across porch / upper gable
      {
        pts: [
          new THREE.Vector3(1.36, 2.40, 9.38),
          new THREE.Vector3(0.96, 3.90, 9.48),
          new THREE.Vector3(0.58, 5.65, 9.52),
          new THREE.Vector3(0.18, 7.65, 9.45),
          new THREE.Vector3(-0.15, 9.25, 9.35)
        ],
        r0: 0.18,
        r1: 0.04
      },
      // Secondary twig arching horizontally off the left fork across porch roofline
      {
        pts: [
          new THREE.Vector3(0.88, 4.35, 9.48),
          new THREE.Vector3(0.08, 4.78, 9.35),
          new THREE.Vector3(-0.62, 5.15, 9.15)
        ],
        r0: 0.075,
        r1: 0.02
      },
      // Right fork ascending steeply up-right over driveway side
      {
        pts: [
          new THREE.Vector3(1.38, 2.42, 9.38),
          new THREE.Vector3(1.75, 4.10, 9.24),
          new THREE.Vector3(2.24, 6.05, 9.02),
          new THREE.Vector3(2.85, 8.20, 8.75),
          new THREE.Vector3(3.35, 9.65, 8.55)
        ],
        r0: 0.19,
        r1: 0.042
      },
      // Delicate right-side twig dipping near right porch roof
      {
        pts: [
          new THREE.Vector3(1.78, 4.25, 9.24),
          new THREE.Vector3(2.65, 4.72, 9.45),
          new THREE.Vector3(3.55, 5.15, 9.65)
        ],
        r0: 0.07,
        r1: 0.02
      }
    ];

    limbs.forEach((limb) => {
      const baseGroundY = getBellaTerrainHeight(limb.pts[0].x, limb.pts[0].z);
      const pts = limb.pts.map((p, idx) =>
        idx === 0 ? new THREE.Vector3(p.x, p.y + baseGroundY, p.z) : p
      );
      const geo = createLimbMeshGeometry(pts, limb.r0, limb.r1, 8);
      const mesh = new THREE.Mesh(geo, barkMat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.root.add(mesh);
      this._disposables.push(geo);
    });

    // Subtle white printed notice sign pinned on the lower right-center trunk (classic detail from photo!)
    const signGeo = new THREE.PlaneGeometry(0.24, 0.18);
    const signMat = new THREE.MeshStandardMaterial({ color: 0xdcdad2, roughness: 0.72 });
    const signMesh = new THREE.Mesh(signGeo, signMat);
    signMesh.position.set(1.40, getBellaTerrainHeight(1.44, 9.35) + 1.48, 9.64);
    signMesh.rotation.y = -0.05;
    this.root.add(signMesh);
    this._disposables.push(signGeo, signMat);

    // 2. Autumn Bigleaf Maple golden-yellow & olive foliage clusters
    const mapleMat = new THREE.MeshStandardMaterial({
      map: g['bella-maple-map'],
      alphaMap: g['bella-maple-alpha'],
      alphaTest: 0.24,
      side: THREE.DoubleSide,
      roughness: 0.74,
      metalness: 0.02,
      color: 0xffffff
    });
    this._trackWetMat(mapleMat, 0.36, 0xe8e8dc);
    this.injectWind(mapleMat, 1.35, 0.115);

    const mapleClusterGeo = createCrossTuftGeometry(1.75, 1.48, 3, 0.25);

    // Carefully positioned clusters so the upper-left forms a rich golden-olive archway
    // while the right-center forked maple stays airy with authentic sparse gold leaf sprays framing the house!
    const canopyClusters = [];

    // Left Maple lush crown canopy (dense overhead & outer left)
    const leftZones = [
      { cx: -5.4, cy: 5.2, cz: 10.2, rx: 2.8, ry: 1.6, rz: 2.2, count: 24, tint: 'mixed' },
      { cx: -3.2, cy: 6.4, cz: 9.6, rx: 2.5, ry: 1.3, rz: 1.8, count: 20, tint: 'gold' },
      { cx: -1.4, cy: 6.9, cz: 9.0, rx: 1.6, ry: 0.9, rz: 1.3, count: 12, tint: 'gold' },
      { cx: -6.4, cy: 4.1, cz: 10.9, rx: 1.4, ry: 0.85, rz: 1.1, count: 10, tint: 'olive' }
    ];
    leftZones.forEach((z) => {
      for (let i = 0; i < z.count; i++) {
        canopyClusters.push({
          x: z.cx + (rand() - 0.5) * z.rx * 2,
          y: z.cy + (rand() - 0.5) * z.ry * 2,
          z: z.cz + (rand() - 0.5) * z.rz * 2,
          s: 0.88 + rand() * 0.65,
          ry: rand() * Math.PI * 2,
          rx: (rand() - 0.5) * 0.38,
          tint: z.tint
        });
      }
    });

    // Right-Center Forked Maple airy autumn sprays (framing top & center twigs cleanly without hiding porch!)
    const rightForkSprays = [
      { cx: 1.1, cy: 4.85, cz: 9.35, rx: 1.45, ry: 0.65, rz: 0.9, count: 9, tint: 'gold' },
      { cx: 2.9, cy: 5.15, cz: 9.45, rx: 1.1, ry: 0.55, rz: 0.75, count: 7, tint: 'gold' },
      { cx: 0.1, cy: 7.45, cz: 9.30, rx: 1.8, ry: 1.1, rz: 1.3, count: 14, tint: 'gold' },
      { cx: 2.8, cy: 7.85, cz: 8.85, rx: 1.9, ry: 1.2, rz: 1.4, count: 15, tint: 'mixed' }
    ];
    rightForkSprays.forEach((z) => {
      for (let i = 0; i < z.count; i++) {
        canopyClusters.push({
          x: z.cx + (rand() - 0.5) * z.rx * 2,
          y: z.cy + (rand() - 0.5) * z.ry * 2,
          z: z.cz + (rand() - 0.5) * z.rz * 2,
          s: 0.66 + rand() * 0.50,
          ry: rand() * Math.PI * 2,
          rx: (rand() - 0.5) * 0.35,
          tint: z.tint
        });
      }
    });

    const mapleInst = new THREE.InstancedMesh(mapleClusterGeo, mapleMat, canopyClusters.length);
    mapleInst.castShadow = true;
    mapleInst.receiveShadow = true;
    canopyClusters.forEach((it, idx) => {
      d.position.set(it.x, it.y, it.z);
      d.rotation.set(it.rx, it.ry, 0);
      d.scale.setScalar(it.s);
      d.updateMatrix();
      mapleInst.setMatrixAt(idx, d.matrix);

      if (it.tint === 'gold') {
        col.setHSL(0.12 + (idx % 4) * 0.015, 0.72, 0.56 + (idx % 3) * 0.05);
      } else if (it.tint === 'olive') {
        col.setHSL(0.20 + (idx % 3) * 0.02, 0.45, 0.44 + (idx % 3) * 0.04);
      } else {
        col.setHSL(0.15 + (idx % 5) * 0.018, 0.58, 0.50 + (idx % 3) * 0.05);
      }
      mapleInst.setColorAt(idx, col);
    });
    mapleInst.instanceMatrix.needsUpdate = true;
    mapleInst.instanceColor.needsUpdate = true;
    mapleInst.frustumCulled = false;
    this.root.add(mapleInst);

    this._disposables.push(mapleClusterGeo, mapleMat);
  }

  buildScatteredFallenLeaves() {
    const g = this.textures;
    const rand = createSeededRandom(55194);
    const d = this._dummy;
    const col = new THREE.Color();

    const leafGeo = new THREE.PlaneGeometry(0.16, 0.16);
    leafGeo.rotateX(-Math.PI * 0.5);
    const leafMat = new THREE.MeshStandardMaterial({
      map: g['bella-fallen-leaf-map'],
      alphaTest: 0.4,
      transparent: true,
      roughness: 0.56,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      color: 0xffffff
    });
    this._trackWetMat(leafMat, 0.24, 0xd8d8cc);

    const leaves = [];
    // Front grass lawn fallen leaves (clustered denser under left & right maple drip lines)
    for (let i = 0; i < 210; i++) {
      const lx = -7.8 + rand() * 14.5;
      const lz = 4.2 + rand() * 8.0;
      if (Math.abs(lx) < WALKWAY_HALF_W + 0.05 && rand() < 0.75) continue;
      if (lx > DRIVEWAY_MIN_X - 0.1 && lx < DRIVEWAY_MAX_X + 0.1 && rand() < 0.8) continue;
      leaves.push({ x: lx, z: lz, s: 0.75 + rand() * 0.65, r: rand() * Math.PI * 2 });
    }
    // Scattered yellow leaves on foreground wet street & along curb gutter (exact photo vibe!)
    for (let i = 0; i < 190; i++) {
      const lx = -9.5 + rand() * 19.0;
      const lz = STREET_CURB_Z + 0.18 + rand() * 4.6;
      leaves.push({ x: lx, z: lz, s: 0.7 + rand() * 0.6, r: rand() * Math.PI * 2 });
    }
    // A few sparse leaves blown onto driveway & front walkway
    for (let i = 0; i < 42; i++) {
      const onDrive = rand() < 0.65;
      const lx = onDrive
        ? DRIVEWAY_MIN_X + 0.25 + rand() * (DRIVEWAY_MAX_X - DRIVEWAY_MIN_X - 0.5)
        : (rand() - 0.5) * (WALKWAY_HALF_W * 1.7);
      const lz = 4.0 + rand() * 8.0;
      leaves.push({ x: lx, z: lz, s: 0.68 + rand() * 0.48, r: rand() * Math.PI * 2 });
    }

    const leafInst = new THREE.InstancedMesh(leafGeo, leafMat, leaves.length);
    leafInst.receiveShadow = true;
    leaves.forEach((it, idx) => {
      const gy = getBellaTerrainHeight(it.x, it.z) + 0.014;
      d.position.set(it.x, gy, it.z);
      d.rotation.set(0, it.r, 0);
      d.scale.setScalar(it.s);
      d.updateMatrix();
      leafInst.setMatrixAt(idx, d.matrix);
      col.setHSL(0.11 + (idx % 5) * 0.015, 0.78, 0.54 + (idx % 4) * 0.05);
      leafInst.setColorAt(idx, col);
    });
    leafInst.instanceMatrix.needsUpdate = true;
    leafInst.instanceColor.needsUpdate = true;
    leafInst.frustumCulled = false;
    this.root.add(leafInst);
    this._disposables.push(leafGeo, leafMat);
  }

  buildSurroundingPNWWoods() {
    const g = this.textures;
    const rand = createSeededRandom(78312);
    const d = this._dummy;
    const col = new THREE.Color();

    const barkMat = new THREE.MeshStandardMaterial({
      map: g['bark-map'],
      normalMap: g['bark-nor'],
      roughnessMap: g['bark-rough'],
      roughness: 0.94,
      metalness: 0.0
    });
    this._trackWetMat(barkMat, 0.48, 0x9da5a2);

    // 1. Mid-ground Autumn-Rust Deciduous trees behind right side & roofline (exact match to photo background!)
    const rustTreePositions = [
      { x: 9.2, z: -6.8, s: 1.05 },
      { x: 13.8, z: -4.2, s: 1.15 },
      { x: 17.5, z: -9.5, s: 1.28 },
      { x: 6.2, z: -9.8, s: 1.12 },
      { x: -11.4, z: -6.4, s: 1.02 }
    ];
    const rustTrunkGeo = new THREE.CylinderGeometry(0.14, 0.34, 9.2, 6);
    rustTrunkGeo.translate(0, 4.6, 0);
    const rustCrownGeo = createCrossTuftGeometry(5.6, 6.2, 3, 0.24);
    rustCrownGeo.translate(0, 6.5, 0);
    const rustMat = new THREE.MeshStandardMaterial({
      map: g['bella-rust-map'],
      alphaMap: g['bella-rust-alpha'],
      alphaTest: 0.26,
      side: THREE.DoubleSide,
      roughness: 0.80,
      metalness: 0.02,
      color: 0xffffff
    });
    this._trackWetMat(rustMat, 0.44, 0xdfd8cf);

    const rustTrunks = new THREE.InstancedMesh(rustTrunkGeo, barkMat, rustTreePositions.length);
    const rustCrowns = new THREE.InstancedMesh(rustCrownGeo, rustMat, rustTreePositions.length);
    rustTreePositions.forEach((p, idx) => {
      const gy = getBellaTerrainHeight(p.x, p.z) - 0.15;
      d.position.set(p.x, gy, p.z);
      d.rotation.set(0, idx * 1.1, 0);
      d.scale.setScalar(p.s);
      d.updateMatrix();
      rustTrunks.setMatrixAt(idx, d.matrix);
      rustCrowns.setMatrixAt(idx, d.matrix);
      col.setHSL(0.065 + (idx % 3) * 0.015, 0.48, 0.48 + (idx % 3) * 0.06);
      rustCrowns.setColorAt(idx, col);
    });
    rustTrunks.instanceMatrix.needsUpdate = true;
    rustCrowns.instanceMatrix.needsUpdate = true;
    rustCrowns.instanceColor.needsUpdate = true;
    rustCrowns.frustumCulled = false;
    this.root.add(rustTrunks, rustCrowns);

    // 2. Tall Pacific Northwest Conifer perimeter ring behind house & wrapping side edges
    const coniferItems = [];
    for (let i = 0; i < 64; i++) {
      const ang = (i / 64) * Math.PI * 2;
      // Leave the south road viewing corridor open in front of camera while enclosing behind/sides
      if (Math.sin(ang) > 0.52 && Math.abs(Math.cos(ang)) < 0.68) continue;
      const rx = 14.5 + (Math.abs(Math.cos(ang)) * 6.0) + rand() * 8.5;
      const rz = 13.5 + (Math.sin(ang) < 0 ? 5.0 : 2.0) + rand() * 7.5;
      const wx = Math.cos(ang) * rx;
      const wz = Math.sin(ang) * rz - 1.5;
      if (wz > -5.5 && wz < 12.5 && Math.abs(wx) < 11.2) continue;
      coniferItems.push({ x: wx, z: wz, scale: 0.78 + rand() * 0.58, ry: rand() * Math.PI * 2 });
    }

    const crownTex = getCrownTextures(g);
    const firTrunkGeo = new THREE.CylinderGeometry(0.16, 0.38, 22, 6);
    firTrunkGeo.translate(0, 11, 0);
    const firCrownGeo = createCrossCardGeometry(4.2, 4.8, 7, 2.4, 21.8);
    const firMat = new THREE.MeshStandardMaterial({
      map: crownTex.map,
      alphaMap: crownTex.alpha,
      alphaTest: 0.25,
      side: THREE.DoubleSide,
      vertexColors: true,
      roughness: 0.85,
      metalness: 0.02,
      color: 0xc2d5c4
    });
    this._trackWetMat(firMat, 0.44, 0xb0c8b4);

    const firTrunks = new THREE.InstancedMesh(firTrunkGeo, barkMat, coniferItems.length);
    const firCrowns = new THREE.InstancedMesh(firCrownGeo, firMat, coniferItems.length);
    coniferItems.forEach((it, idx) => {
      const gy = getBellaTerrainHeight(it.x, it.z) - 0.2;
      d.position.set(it.x, gy, it.z);
      d.rotation.set(0, it.ry, 0);
      d.scale.setScalar(it.scale);
      d.updateMatrix();
      firTrunks.setMatrixAt(idx, d.matrix);
      firCrowns.setMatrixAt(idx, d.matrix);
      col.setHSL(0.28 + (idx % 4) * 0.012, 0.20, 0.34 + (idx % 4) * 0.045);
      firCrowns.setColorAt(idx, col);
    });
    firTrunks.instanceMatrix.needsUpdate = true;
    firCrowns.instanceMatrix.needsUpdate = true;
    firCrowns.instanceColor.needsUpdate = true;
    firTrunks.frustumCulled = false;
    firCrowns.frustumCulled = false;
    this.root.add(firTrunks, firCrowns);

    // 3. Soft continuous conifer silhouette horizon ring enclosing rear & sides cleanly into fog
    const silTex = crownTex.map;
    const silAlpha = crownTex.alpha;
    const silMat = new THREE.MeshBasicMaterial({
      map: silTex,
      alphaMap: silAlpha,
      alphaTest: 0.16,
      side: THREE.DoubleSide,
      color: 0x3b4d46,
      transparent: false,
      fog: true
    });
    silMat.userData = { baseHex: 0x3b4d46, fogBlend: 0.45 };
    this._silhouetteMats.push(silMat);

    const segs = 40;
    const positions = [];
    const uvs = [];
    const indices = [];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const ang = THREE.MathUtils.lerp(Math.PI * 0.24, Math.PI * 1.76, t) - Math.PI * 0.5;
      // Curve smoothly behind house & along east/west edges (open toward south arrival road)
      const wx = Math.cos(ang - Math.PI * 0.5) * 28.0;
      const wz = Math.sin(ang - Math.PI * 0.5) * 24.5 - 2.0;
      const wy = getBellaTerrainHeight(wx, wz) - 2.0;
      positions.push(wx, wy, wz);
      positions.push(wx, wy + 25.0, wz);
      uvs.push(t * 9.0, 0, t * 9.0, 1);
      if (i > 0) {
        const a = (i - 1) * 2;
        indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    const silGeo = new THREE.BufferGeometry();
    silGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    silGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    silGeo.setIndex(indices);
    silGeo.computeBoundingSphere();
    const silMesh = new THREE.Mesh(silGeo, silMat);
    silMesh.frustumCulled = false;
    this.root.add(silMesh);

    this._disposables.push(
      barkMat,
      rustTrunkGeo,
      rustCrownGeo,
      rustMat,
      firTrunkGeo,
      firCrownGeo,
      firMat,
      silMat,
      silGeo
    );
  }

  buildAtmosphere() {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    const ctx = canvas.getContext('2d');
    const h = 128;
    const grad = ctx.createRadialGradient(h, h, 4, h, h, h * 0.9);
    grad.addColorStop(0, 'rgba(182,199,197,0.22)');
    grad.addColorStop(0.35, 'rgba(162,182,180,0.11)');
    grad.addColorStop(0.7, 'rgba(136,156,156,0.03)');
    grad.addColorStop(1, 'rgba(116,136,136,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
    const mistTex = new THREE.CanvasTexture(canvas);
    this._localTextures.push(mistTex);

    const moodCfg = MOOD_PRESETS[this.initialMood] || MOOD_PRESETS.twilight;
    const rainInt = moodCfg.rainIntensity || 0;
    this.mistMat = new THREE.MeshBasicMaterial({
      map: mistTex,
      color: moodCfg.mistColor ?? 0xffffff,
      transparent: true,
      opacity: (moodCfg.mistOpacity || 0.25) * 0.72,
      depthWrite: false,
      blending: THREE.NormalBlending,
      fog: true
    });

    const mg = new THREE.PlaneGeometry(18, 7.2);
    const mistCoords = [
      [-10.5, 1.4, -7.5],
      [0.0, 1.8, -11.0],
      [11.0, 1.5, -6.5],
      [-12.5, 1.6, 4.0],
      [13.0, 1.5, 5.0],
      [-7.5, 1.2, 18.5],
      [7.8, 1.2, 18.5]
    ];
    this.mistPlanes = [];
    mistCoords.forEach(([mx, baseY, mz], idx) => {
      const m = new THREE.Mesh(mg, this.mistMat);
      m.position.set(mx, baseY - (rainInt > 0 ? 0.3 : 0), mz);
      m.userData = { baseX: mx, baseY, phase: idx * 1.15 };
      this.root.add(m);
      this.mistPlanes.push(m);
    });

    this.rain = createRainSystem({
      count: 1450,
      spanX: 30,
      spanY: 14,
      spanZ: 34,
      size: 0.24,
      opacity: 0.48,
      initialIntensity: rainInt
    });
    this.root.add(this.rain.points);

    this._disposables.push(this.mistMat, mg, this.rain.geo, this.rain.mat);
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
    const camPos = camera && camera.position ? camera.position : playerPos;
    for (let i = 0; i < this.mistPlanes.length; i++) {
      const mp = this.mistPlanes[i];
      mp.position.x = mp.userData.baseX + Math.sin(elapsed * 0.18 + mp.userData.phase) * 1.2;
      if (camPos) mp.lookAt(camPos.x, mp.position.y, camPos.z);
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
      this.mistMat.opacity = ((mood && mood.mistOpacity) || 0.25) * 0.72;
      if (this.mistMat.color) this.mistMat.color.setHex((mood && mood.mistColor) ?? 0xffffff);
    }
    const groundDrop = rainInt > 0 ? 0.3 : 0;
    for (const m of this.mistPlanes) {
      if (m.userData && m.userData.baseY !== undefined) {
        m.position.y = m.userData.baseY - groundDrop;
      }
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
        const blend = mat.userData && typeof mat.userData.fogBlend === 'number' ? mat.userData.fogBlend : 0.45;
        const baseHex = mat.userData && mat.userData.baseHex !== undefined ? mat.userData.baseHex : 0x3b4d46;
        mat.color.setHex(baseHex).lerp(fogColor, blend);
      }
    }
  }
}
