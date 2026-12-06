import { WORLD_SETTINGS } from '../config/settings.js';
import { getTerrainHeight } from './Terrain.js';
import { getTrailCenterX } from './Trails.js';

const THREE = window.THREE;

export function createCrossCardGeometry(w, h, layers, yMin = 6, yMax = 23) {
  const pos = [];
  const nor = [];
  const uv = [];
  const baseQuads = 6;
  for (let l = 0; l < layers; l++) {
    const t = l / Math.max(1, layers - 1);
    const yBase = yMin + t * (yMax - yMin);
    const layerScale = 1.0 - t * 0.65;
    const quadsPerLayer = Math.max(3, Math.round(baseQuads - t * 3));
    const layerYJitter = (Math.random() - 0.5) * 0.8;

    for (let q = 0; q < quadsPerLayer; q++) {
      const ang = (q / quadsPerLayer) * Math.PI * 2 + l * 0.7 + (Math.random() - 0.5) * 0.3;
      const cardScale = layerScale * (0.7 + Math.random() * 0.6);

      const plane = new THREE.PlaneGeometry(w * cardScale, h * cardScale, 1, 1);
      const p = plane.attributes.position;
      const u = plane.attributes.uv;

      const tiltX = (Math.random() - 0.5) * 0.5;
      const halfH = h * cardScale * 0.5;

      for (let i = 0; i < p.count; i++) {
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
      for (let i = 0; i < uArr.length; i += 2) {
        if (flipU) uArr[i] = 1 - uArr[i];
        if (flipV) uArr[i + 1] = 1 - uArr[i + 1];
      }

      plane.computeVertexNormals();
      const np = plane.toNonIndexed();
      pos.push(...np.attributes.position.array);
      nor.push(...np.attributes.normal.array);
      uv.push(...np.attributes.uv.array);
      plane.dispose();
      np.dispose();
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return out;
}

function appendSplayedQuad(pos, nor, uv, col, opts) {
  const {
    w,
    h,
    ang,
    tilt = 0,
    yOffset = 0,
    radialOffset = 0,
    uvRect = [0, 1, 0, 1],
    flipU = false,
    aoBottom = 0.5,
    aoTop = 1.0
  } = opts;

  const plane = new THREE.PlaneGeometry(w, h, 1, 1);
  plane.translate(0, h * 0.48, 0);

  const p = plane.attributes.position;
  const u = plane.attributes.uv;
  const cosT = Math.cos(tilt);
  const sinT = Math.sin(tilt);
  const cosA = Math.cos(ang);
  const sinA = Math.sin(ang);

  for (let i = 0; i < p.count; i++) {
    const lx = p.getX(i);
    const ly = p.getY(i);
    const ty = ly * cosT;
    const tz = ly * sinT + radialOffset;
    const rx = lx * cosA - tz * sinA;
    const rz = lx * sinA + tz * cosA;
    p.setXYZ(i, rx, ty + yOffset, rz);
  }

  const [uMin, uMax, vMin, vMax] = uvRect;
  const uArr = u.array;
  for (let i = 0; i < uArr.length; i += 2) {
    const rawU = flipU ? 1 - uArr[i] : uArr[i];
    const rawV = uArr[i + 1];
    uArr[i] = uMin + rawU * (uMax - uMin);
    uArr[i + 1] = vMin + rawV * (vMax - vMin);
  }

  plane.computeVertexNormals();
  const np = plane.toNonIndexed();
  const nPos = np.attributes.position.array;
  const nNor = np.attributes.normal.array;
  const nUv = np.attributes.uv.array;
  const maxY = Math.max(0.05, h * cosT + yOffset);

  for (let i = 0; i < nPos.length; i += 3) {
    const vy = nPos[i + 1];
    const t = Math.max(0, Math.min(1, vy / maxY));
    const shade = aoBottom + (aoTop - aoBottom) * Math.pow(t, 0.8);
    col.push(shade, shade, shade);
  }

  pos.push(...nPos);
  nor.push(...nNor);
  uv.push(...nUv);
  plane.dispose();
  np.dispose();
}

export class Vegetation {
  constructor(scene, textures) {
    this.scene = scene;
    this.textures = textures;
    this.chunkLength = WORLD_SETTINGS.chunkLength;
    this.saplingsPerChunk = WORLD_SETTINGS.saplingsPerChunk;
    this.fernsPerChunk = WORLD_SETTINGS.fernsPerChunk;
    this.grassPerChunk = WORLD_SETTINGS.grassPerChunk;
    this.shrubsPerChunk = WORLD_SETTINGS.shrubsPerChunk;
    this.nettlesPerChunk = WORLD_SETTINGS.nettlesPerChunk;
    this.mossPerChunk = WORLD_SETTINGS.mossPerChunk;
    this.rocksPerChunk = WORLD_SETTINGS.rocksPerChunk;

    this.windUniforms = [];
    this.saplingTrunks = null;
    this.saplingFoliage = null;
    this.fernInstanced = null;
    this.grassInstanced = null;
    this.shrubInstanced = null;
    this.nettleInstanced = null;
    this.mossInstanced = null;
    this.rockInstanced = null;

    this.saplingItems = [];
    this.fernItems = [];
    this.grassItems = [];
    this.shrubItems = [];
    this.nettleItems = [];
    this.mossItems = [];
    this.rockItems = [];
    this._dummy = new THREE.Object3D();
  }

  build() {
    this.buildSaplings();
    this.buildFernsAndGrass();
    this.buildShrubsAndNettles();
    this.buildMossAndRocks();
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

    const foliageGeo = createCrossCardGeometry(1.8, 2.5, 4, 2, 7);
    const foliageMat = new THREE.MeshStandardMaterial({
      map: g['fir-map'],
      alphaMap: g['fir-alpha'],
      alphaTest: 0.42,
      side: THREE.DoubleSide,
      roughness: 0.72,
      metalness: 0.04,
      color: 0xdfe8e0
    });

    trunkGeo.computeBoundingSphere();
    foliageGeo.computeBoundingSphere();

    this.saplingTrunks = new THREE.InstancedMesh(trunkGeo, barkMat, this.saplingsPerChunk);
    this.saplingFoliage = new THREE.InstancedMesh(foliageGeo, foliageMat, this.saplingsPerChunk);
    this.saplingTrunks.castShadow = true;
    this.saplingFoliage.castShadow = true;
    this.scene.add(this.saplingTrunks);
    this.scene.add(this.saplingFoliage);

    const saplingSpan = WORLD_SETTINGS.saplingSpan;
    this.saplingItems = [];
    for (let i = 0; i < this.saplingsPerChunk; i++) {
      const z = (i / this.saplingsPerChunk - 0.5) * saplingSpan;
      const tx = getTrailCenterX(z);
      const side = Math.random() > 0.5 ? 1 : -1;
      this.saplingItems.push({
        x: tx + side * (1.2 + Math.random() * 18),
        z,
        scale: 0.55 + Math.random() * 0.6,
        rotY: Math.random() * Math.PI * 2
      });
    }

    const color = new THREE.Color();
    for (let i = 0; i < this.saplingsPerChunk; i++) {
      color.setHSL(0.28 + Math.random() * 0.08, 0.2 + Math.random() * 0.15, 0.55 + Math.random() * 0.15);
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
      roughness: 0.74,
      metalness: 0.02,
      vertexColors: true,
      color: 0xd8e6d8
    });

    const grassMat = new THREE.MeshStandardMaterial({
      map: g['grass-map'],
      alphaMap: g['grass-alpha'],
      alphaTest: 0.36,
      side: THREE.DoubleSide,
      roughness: 0.72,
      metalness: 0.02,
      vertexColors: true,
      color: 0xdce6d6
    });

    this.injectWind(fernMat, 1.2, 0.16);
    this.injectWind(grassMat, 0.85, 0.15);

    const fernGeo = this.createFernCrossGeometry();
    fernGeo.computeBoundingSphere();
    this.fernInstanced = new THREE.InstancedMesh(fernGeo, fernMat, this.fernsPerChunk);
    this.fernInstanced.receiveShadow = true;
    this.scene.add(this.fernInstanced);

    const grassGeo = this.createGrassCrossGeometry();
    grassGeo.computeBoundingSphere();
    this.grassInstanced = new THREE.InstancedMesh(grassGeo, grassMat, this.grassPerChunk);
    this.grassInstanced.receiveShadow = true;
    this.scene.add(this.grassInstanced);

    const fernSpan = WORLD_SETTINGS.fernSpan;
    this.fernItems = [];
    for (let i = 0; i < this.fernsPerChunk; i++) {
      const z = (i / this.fernsPerChunk - 0.5) * fernSpan;
      const tx = getTrailCenterX(z);
      const side = Math.random() > 0.5 ? 1 : -1;
      this.fernItems.push({
        x: tx + side * (1.0 + Math.random() * 20),
        z,
        scale: 0.55 + Math.random() * 0.8,
        rotY: Math.random() * Math.PI * 2
      });
    }

    const grassSpan = WORLD_SETTINGS.grassSpan;
    this.grassItems = [];
    for (let i = 0; i < this.grassPerChunk; i++) {
      const z = (i / this.grassPerChunk - 0.5) * grassSpan;
      const tx = getTrailCenterX(z);
      const side = Math.random() > 0.5 ? 1 : -1;
      const encroach = Math.random() < 0.08 ? Math.random() * 0.6 : 0.7 + Math.random() * 20;
      this.grassItems.push({
        x: tx + side * encroach,
        z,
        scale: 0.65 + Math.random() * 0.75,
        rotY: Math.random() * Math.PI * 2
      });
    }

    const color = new THREE.Color();
    for (let i = 0; i < this.fernsPerChunk; i++) {
      color.setHSL(0.26 + Math.random() * 0.08, 0.16 + Math.random() * 0.18, 0.7 + Math.random() * 0.25);
      this.fernInstanced.setColorAt(i, color);
    }
    this.fernInstanced.instanceColor.needsUpdate = true;

    for (let i = 0; i < this.grassPerChunk; i++) {
      color.setHSL(0.24 + Math.random() * 0.09, 0.22 + Math.random() * 0.16, 0.64 + Math.random() * 0.22);
      this.grassInstanced.setColorAt(i, color);
    }
    this.grassInstanced.instanceColor.needsUpdate = true;
  }

  buildShrubsAndNettles() {
    const g = this.textures;

    const shrubMat = new THREE.MeshStandardMaterial({
      map: g['shrub-map'],
      alphaMap: g['shrub-alpha'],
      alphaTest: 0.36,
      side: THREE.DoubleSide,
      roughness: 0.76,
      metalness: 0.02,
      vertexColors: true,
      color: 0xe2ebde
    });

    const shrubDepthMat = new THREE.MeshDepthMaterial({
      depthPacking: THREE.RGBADepthPacking,
      alphaMap: g['shrub-alpha'],
      alphaTest: 0.36,
      side: THREE.DoubleSide
    });

    const nettleMat = new THREE.MeshStandardMaterial({
      map: g['nettle-map'],
      alphaMap: g['nettle-alpha'],
      alphaTest: 0.36,
      side: THREE.DoubleSide,
      roughness: 0.74,
      metalness: 0.02,
      vertexColors: true,
      color: 0xdce8d6
    });

    this.injectWind(shrubMat, 1.35, 0.11);
    this.injectWind(shrubDepthMat, 1.35, 0.11);
    this.injectWind(nettleMat, 0.9, 0.14);

    const shrubGeo = this.createBushGeometry();
    shrubGeo.computeBoundingSphere();
    this.shrubInstanced = new THREE.InstancedMesh(shrubGeo, shrubMat, this.shrubsPerChunk);
    this.shrubInstanced.castShadow = true;
    this.shrubInstanced.receiveShadow = true;
    this.shrubInstanced.customDepthMaterial = shrubDepthMat;
    this.scene.add(this.shrubInstanced);

    const nettleGeo = this.createNettleGeometry();
    nettleGeo.computeBoundingSphere();
    this.nettleInstanced = new THREE.InstancedMesh(nettleGeo, nettleMat, this.nettlesPerChunk);
    this.nettleInstanced.receiveShadow = true;
    this.scene.add(this.nettleInstanced);

    const shrubSpan = WORLD_SETTINGS.shrubSpan;
    this.shrubItems = [];
    for (let i = 0; i < this.shrubsPerChunk; i++) {
      const z = (i / this.shrubsPerChunk - 0.5) * shrubSpan;
      const tx = getTrailCenterX(z);
      const side = Math.random() > 0.5 ? 1 : -1;
      this.shrubItems.push({
        x: tx + side * (1.45 + Math.pow(Math.random(), 0.9) * 20.5),
        z,
        scale: 0.65 + Math.random() * 0.85,
        rotY: Math.random() * Math.PI * 2
      });
    }

    const nettleSpan = WORLD_SETTINGS.nettleSpan;
    this.nettleItems = [];
    for (let i = 0; i < this.nettlesPerChunk; i++) {
      const z = (i / this.nettlesPerChunk - 0.5) * nettleSpan;
      const tx = getTrailCenterX(z);
      const side = Math.random() > 0.5 ? 1 : -1;
      this.nettleItems.push({
        x: tx + side * (1.25 + Math.random() * 19.5),
        z,
        scale: 0.65 + Math.random() * 0.7,
        rotY: Math.random() * Math.PI * 2
      });
    }

    const color = new THREE.Color();
    for (let i = 0; i < this.shrubsPerChunk; i++) {
      color.setHSL(0.25 + Math.random() * 0.08, 0.18 + Math.random() * 0.16, 0.66 + Math.random() * 0.24);
      this.shrubInstanced.setColorAt(i, color);
    }
    this.shrubInstanced.instanceColor.needsUpdate = true;

    for (let i = 0; i < this.nettlesPerChunk; i++) {
      color.setHSL(0.26 + Math.random() * 0.07, 0.2 + Math.random() * 0.16, 0.68 + Math.random() * 0.24);
      this.nettleInstanced.setColorAt(i, color);
    }
    this.nettleInstanced.instanceColor.needsUpdate = true;
  }

  buildMossAndRocks() {
    const g = this.textures;

    const mossMat = new THREE.MeshStandardMaterial({
      map: g['moss-map'],
      alphaMap: g['moss-alpha'],
      alphaTest: 0.3,
      side: THREE.DoubleSide,
      roughness: 0.86,
      metalness: 0.01,
      vertexColors: true,
      color: 0xd8e8d0
    });

    const rockMat = new THREE.MeshStandardMaterial({
      map: g['rock-map'],
      normalMap: g['rock-nor'],
      normalScale: new THREE.Vector2(1.0, 1.0),
      roughnessMap: g['rock-rough'],
      roughness: 0.92,
      metalness: 0.02
    });

    const mossGeo = this.createMossCushionGeometry();
    mossGeo.computeBoundingSphere();
    this.mossInstanced = new THREE.InstancedMesh(mossGeo, mossMat, this.mossPerChunk);
    this.mossInstanced.receiveShadow = true;
    this.scene.add(this.mossInstanced);

    const rockGeo = this.createMossRockGeometry();
    rockGeo.computeBoundingSphere();
    this.rockInstanced = new THREE.InstancedMesh(rockGeo, rockMat, this.rocksPerChunk);
    this.rockInstanced.castShadow = true;
    this.rockInstanced.receiveShadow = true;
    this.scene.add(this.rockInstanced);

    const mossSpan = WORLD_SETTINGS.mossSpan;
    this.mossItems = [];
    for (let i = 0; i < this.mossPerChunk; i++) {
      const z = (i / this.mossPerChunk - 0.5) * mossSpan;
      const tx = getTrailCenterX(z);
      const side = Math.random() > 0.5 ? 1 : -1;
      this.mossItems.push({
        x: tx + side * (0.95 + Math.random() * 17.5),
        z,
        scale: 0.7 + Math.random() * 0.85,
        rotY: Math.random() * Math.PI * 2
      });
    }

    const rockSpan = WORLD_SETTINGS.rockSpan;
    this.rockItems = [];
    for (let i = 0; i < this.rocksPerChunk; i++) {
      const z = (i / this.rocksPerChunk - 0.5) * rockSpan;
      const tx = getTrailCenterX(z);
      const side = Math.random() > 0.5 ? 1 : -1;
      const baseScale = 0.5 + Math.pow(Math.random(), 1.3) * 1.1;
      this.rockItems.push({
        x: tx + side * (1.45 + Math.random() * 19.5),
        z,
        sx: baseScale * (0.85 + Math.random() * 0.45),
        sy: baseScale * (0.65 + Math.random() * 0.45),
        sz: baseScale * (0.85 + Math.random() * 0.45),
        rotX: (Math.random() - 0.5) * 0.24,
        rotY: Math.random() * Math.PI * 2,
        rotZ: (Math.random() - 0.5) * 0.24
      });
    }

    const color = new THREE.Color();
    for (let i = 0; i < this.mossPerChunk; i++) {
      color.setHSL(0.24 + Math.random() * 0.08, 0.24 + Math.random() * 0.16, 0.66 + Math.random() * 0.24);
      this.mossInstanced.setColorAt(i, color);
    }
    this.mossInstanced.instanceColor.needsUpdate = true;

    for (let i = 0; i < this.rocksPerChunk; i++) {
      color.setHSL(0.25 + Math.random() * 0.06, 0.04 + Math.random() * 0.08, 0.72 + Math.random() * 0.24);
      this.rockInstanced.setColorAt(i, color);
    }
    this.rockInstanced.instanceColor.needsUpdate = true;
  }

  injectWind(material, heightDiv = 1.2, strength = 0.16) {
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
        transformed.y -= abs(wave) * pow(windHeight, 2.0) * 0.018;
        `
      );
    };
  }

  createFernCrossGeometry() {
    const pos = [], nor = [], uv = [], col = [];
    const quads = 3;
    const size = 1.3;
    for (let q = 0; q < quads; q++) {
      appendSplayedQuad(pos, nor, uv, col, {
        w: size,
        h: size,
        ang: (q / quads) * Math.PI * 2,
        tilt: 0.18,
        flipU: q % 2 === 1,
        aoBottom: 0.55,
        aoTop: 1.0
      });
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    return g;
  }

  createGrassCrossGeometry() {
    const pos = [], nor = [], uv = [], col = [];
    const quads = 3;
    const w = 0.96;
    const h = 0.72;
    for (let q = 0; q < quads; q++) {
      appendSplayedQuad(pos, nor, uv, col, {
        w,
        h,
        ang: (q / quads) * Math.PI + (q % 2 === 0 ? 0.08 : -0.08),
        tilt: 0.16,
        flipU: q === 1,
        aoBottom: 0.58,
        aoTop: 1.0
      });
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    return g;
  }

  createBushGeometry() {
    const pos = [], nor = [], uv = [], col = [];
    // Verified Poly Haven shrub_03 UV regions (v=0 bottom, v=1 top)
    const regions = [
      [0.02, 0.48, 0.52, 0.98], // topLeft (densest leafy cluster)
      [0.02, 0.48, 0.02, 0.48], // bottomLeft
      [0.52, 0.98, 0.02, 0.48], // bottomRight
      [0.0, 1.0, 0.0, 1.0]      // full silhouette
    ];

    // 3 upright slightly outward-tilted radial core planes
    for (let q = 0; q < 3; q++) {
      appendSplayedQuad(pos, nor, uv, col, {
        w: 1.25,
        h: 1.05,
        ang: (q / 3) * Math.PI * 2 + 0.15,
        tilt: 0.34,
        yOffset: -0.03,
        radialOffset: 0.04,
        uvRect: regions[q % regions.length],
        flipU: q % 2 === 1,
        aoBottom: 0.46,
        aoTop: 0.98
      });
    }

    // 2 lower dome-pitched outward spray planes for layered bush volume
    for (let q = 0; q < 2; q++) {
      appendSplayedQuad(pos, nor, uv, col, {
        w: 1.35,
        h: 0.85,
        ang: q * Math.PI + Math.PI * 0.52,
        tilt: 0.85,
        yOffset: 0.04,
        radialOffset: 0.06,
        uvRect: regions[(q + 1) % regions.length],
        flipU: q === 0,
        aoBottom: 0.5,
        aoTop: 0.96
      });
    }

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    return g;
  }

  createNettleGeometry() {
    const pos = [], nor = [], uv = [], col = [];
    // Verified Poly Haven nettle_plant regions: dense broadleaf bottomRight + full stalks
    const regions = [
      [0.52, 0.98, 0.02, 0.48],
      [0.52, 0.98, 0.02, 0.48],
      [0.0, 1.0, 0.0, 1.0]
    ];

    for (let q = 0; q < 3; q++) {
      appendSplayedQuad(pos, nor, uv, col, {
        w: 0.88,
        h: 0.78,
        ang: (q / 3) * Math.PI * 2 + 0.25,
        tilt: 0.24,
        yOffset: -0.02,
        uvRect: regions[q],
        flipU: q === 1,
        aoBottom: 0.5,
        aoTop: 0.96
      });
    }

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    return g;
  }

  createMossCushionGeometry() {
    const pos = [], nor = [], uv = [], col = [];
    const regions = [
      [0.02, 0.48, 0.52, 0.98], // topLeft
      [0.52, 0.98, 0.52, 0.98], // topRight
      [0.0, 1.0, 0.0, 1.0]      // full
    ];

    for (let q = 0; q < 3; q++) {
      appendSplayedQuad(pos, nor, uv, col, {
        w: 0.74,
        h: 0.34,
        ang: (q / 3) * Math.PI * 2,
        tilt: 0.78,
        yOffset: 0.01,
        uvRect: regions[q],
        flipU: q === 1,
        aoBottom: 0.55,
        aoTop: 0.98
      });
    }

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    return g;
  }

  createMossRockGeometry() {
    const geo = new THREE.IcosahedronGeometry(0.46, 1);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const len = Math.hypot(vx, vy, vz) || 1;
      const nx = vx / len;
      const ny = vy / len;
      const nz = vz / len;

      // Deterministic displacement purely from direction vector avoids seams on non-indexed faces
      const ridge = Math.sin(nx * 4.7 + ny * 3.1) * Math.cos(nz * 4.3 - nx * 2.2) * 0.16;
      const bump = Math.sin(nx * 8.1 - nz * 6.4) * 0.07;
      const radial = 1.0 + ridge + bump;

      let px = vx * radial;
      let py = vy * radial * 0.6;
      const pz = vz * radial;
      if (py < -0.18) {
        py = -0.18 + (py + 0.18) * 0.25;
      }
      pos.setXYZ(i, px, py, pz);
    }
    geo.computeVertexNormals();
    return geo;
  }

  updateWind(elapsed) {
    for (const u of this.windUniforms) {
      u.uTime.value = elapsed;
    }
  }

  updateBounds(mesh, x, y, z, radius) {
    if (!mesh) return;
    const bs = mesh.geometry.boundingSphere;
    if (bs) {
      bs.center.set(x, y, z);
      bs.radius = radius;
    }
  }

  wrapFieldItems(items, playerZ, span, radius, mesh, limit, yOffset, minLateral, lateralRange, extraMesh = null, lateralPow = 1) {
    const d = this._dummy;
    const half = span * 0.5;
    mesh.count = limit;
    if (extraMesh) extraMesh.count = limit;

    for (let i = 0; i < limit; i++) {
      const it = items[i];
      if (it.z > playerZ + half || it.z < playerZ - half) {
        while (it.z > playerZ + half) it.z -= span;
        while (it.z < playerZ - half) it.z += span;
        const tx = getTrailCenterX(it.z);
        const side = Math.random() > 0.5 ? 1 : -1;
        const t = lateralPow === 1 ? Math.random() : Math.pow(Math.random(), lateralPow);
        it.x = tx + side * (minLateral + t * lateralRange);
      }
      const dist = Math.abs(it.z - playerZ);
      if (dist > radius) {
        d.scale.setScalar(0);
        d.updateMatrix();
        mesh.setMatrixAt(i, d.matrix);
        if (extraMesh) extraMesh.setMatrixAt(i, d.matrix);
        continue;
      }
      const y = getTerrainHeight(it.x, it.z) + yOffset;
      d.position.set(it.x, y, it.z);
      d.rotation.set(0, it.rotY, 0);
      d.scale.setScalar(it.scale);
      d.updateMatrix();
      mesh.setMatrixAt(i, d.matrix);
      if (extraMesh) extraMesh.setMatrixAt(i, d.matrix);
    }
  }

  update(playerZ, highDetail) {
    const d = this._dummy;

    const sLimit = highDetail ? this.saplingsPerChunk : Math.floor(this.saplingsPerChunk * 0.7);
    const fLimit = highDetail ? this.fernsPerChunk : Math.floor(this.fernsPerChunk * 0.55);
    const grLimit = highDetail ? this.grassPerChunk : Math.floor(this.grassPerChunk * 0.5);
    const shLimit = highDetail ? this.shrubsPerChunk : Math.floor(this.shrubsPerChunk * 0.6);
    const ntLimit = highDetail ? this.nettlesPerChunk : Math.floor(this.nettlesPerChunk * 0.55);
    const msLimit = highDetail ? this.mossPerChunk : Math.floor(this.mossPerChunk * 0.5);
    const rkLimit = highDetail ? this.rocksPerChunk : Math.floor(this.rocksPerChunk * 0.65);

    this.wrapFieldItems(
      this.saplingItems,
      playerZ,
      WORLD_SETTINGS.saplingSpan,
      WORLD_SETTINGS.saplingRadius,
      this.saplingTrunks,
      sLimit,
      -0.05,
      1.4,
      18,
      this.saplingFoliage
    );

    this.wrapFieldItems(
      this.fernItems,
      playerZ,
      WORLD_SETTINGS.fernSpan,
      WORLD_SETTINGS.fernRadius,
      this.fernInstanced,
      fLimit,
      -0.02,
      1.0,
      20
    );

    const gSpan = WORLD_SETTINGS.grassSpan;
    const gHalf = gSpan * 0.5;
    const gRadius = WORLD_SETTINGS.grassRadius;
    this.grassInstanced.count = grLimit;
    for (let i = 0; i < grLimit; i++) {
      const it = this.grassItems[i];
      if (it.z > playerZ + gHalf || it.z < playerZ - gHalf) {
        while (it.z > playerZ + gHalf) it.z -= gSpan;
        while (it.z < playerZ - gHalf) it.z += gSpan;
        const tx = getTrailCenterX(it.z);
        const side = Math.random() > 0.5 ? 1 : -1;
        const enc = Math.random() < 0.08 ? Math.random() * 0.6 : 0.7 + Math.random() * 20;
        it.x = tx + side * enc;
      }
      const dist = Math.abs(it.z - playerZ);
      if (dist > gRadius) {
        d.scale.setScalar(0);
        d.updateMatrix();
        this.grassInstanced.setMatrixAt(i, d.matrix);
        continue;
      }
      const y = getTerrainHeight(it.x, it.z) - 0.03;
      d.position.set(it.x, y, it.z);
      d.rotation.set(0, it.rotY, 0);
      d.scale.setScalar(it.scale);
      d.updateMatrix();
      this.grassInstanced.setMatrixAt(i, d.matrix);
    }

    this.wrapFieldItems(
      this.shrubItems,
      playerZ,
      WORLD_SETTINGS.shrubSpan,
      WORLD_SETTINGS.shrubRadius,
      this.shrubInstanced,
      shLimit,
      -0.04,
      1.45,
      20.5,
      null,
      0.9
    );

    this.wrapFieldItems(
      this.nettleItems,
      playerZ,
      WORLD_SETTINGS.nettleSpan,
      WORLD_SETTINGS.nettleRadius,
      this.nettleInstanced,
      ntLimit,
      -0.02,
      1.25,
      19.5
    );

    this.wrapFieldItems(
      this.mossItems,
      playerZ,
      WORLD_SETTINGS.mossSpan,
      WORLD_SETTINGS.mossRadius,
      this.mossInstanced,
      msLimit,
      -0.02,
      0.95,
      17.5
    );

    const rSpan = WORLD_SETTINGS.rockSpan;
    const rHalf = rSpan * 0.5;
    const rRadius = WORLD_SETTINGS.rockRadius;
    this.rockInstanced.count = rkLimit;
    for (let i = 0; i < rkLimit; i++) {
      const it = this.rockItems[i];
      if (it.z > playerZ + rHalf || it.z < playerZ - rHalf) {
        while (it.z > playerZ + rHalf) it.z -= rSpan;
        while (it.z < playerZ - rHalf) it.z += rSpan;
        const tx = getTrailCenterX(it.z);
        const side = Math.random() > 0.5 ? 1 : -1;
        it.x = tx + side * (1.45 + Math.random() * 19.5);
      }
      const dist = Math.abs(it.z - playerZ);
      if (dist > rRadius) {
        d.scale.setScalar(0);
        d.updateMatrix();
        this.rockInstanced.setMatrixAt(i, d.matrix);
        continue;
      }
      const y = getTerrainHeight(it.x, it.z) - 0.08;
      d.position.set(it.x, y, it.z);
      d.rotation.set(it.rotX, it.rotY, it.rotZ);
      d.scale.set(it.sx, it.sy, it.sz);
      d.updateMatrix();
      this.rockInstanced.setMatrixAt(i, d.matrix);
    }

    const trailX = getTrailCenterX(playerZ);
    this.updateBounds(this.saplingTrunks, trailX, 4, playerZ, 48);
    this.updateBounds(this.saplingFoliage, trailX, 4, playerZ, 48);
    this.updateBounds(this.fernInstanced, trailX, 0.7, playerZ, 42);
    this.updateBounds(this.grassInstanced, trailX, 0.4, playerZ, 36);
    this.updateBounds(this.shrubInstanced, trailX, 0.6, playerZ, 42);
    this.updateBounds(this.nettleInstanced, trailX, 0.45, playerZ, 38);
    this.updateBounds(this.mossInstanced, trailX, 0.2, playerZ, 32);
    this.updateBounds(this.rockInstanced, trailX, 0.35, playerZ, 44);

    this.saplingTrunks.instanceMatrix.needsUpdate = true;
    this.saplingFoliage.instanceMatrix.needsUpdate = true;
    this.fernInstanced.instanceMatrix.needsUpdate = true;
    this.grassInstanced.instanceMatrix.needsUpdate = true;
    this.shrubInstanced.instanceMatrix.needsUpdate = true;
    this.nettleInstanced.instanceMatrix.needsUpdate = true;
    this.mossInstanced.instanceMatrix.needsUpdate = true;
    this.rockInstanced.instanceMatrix.needsUpdate = true;
  }
}
