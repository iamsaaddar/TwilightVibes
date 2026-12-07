import { WORLD_SETTINGS } from '../config/settings.js';
import { resolveJunctionExclusionX, resolveStartingAreaExclusionX } from './forest/ForestRoutes.js';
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

export class Vegetation {
  constructor(scene, textures) {
    this.scene = scene;
    this.textures = textures;
    this.chunkLength = WORLD_SETTINGS.chunkLength;
    this.saplingsPerChunk = WORLD_SETTINGS.saplingsPerChunk;
    this.fernsPerChunk = WORLD_SETTINGS.fernsPerChunk;
    this.grassPerChunk = WORLD_SETTINGS.grassPerChunk;
    this.rocksPerChunk = WORLD_SETTINGS.rocksPerChunk;

    this.windUniforms = [];
    this.saplingTrunks = null;
    this.saplingFoliage = null;
    this.fernInstanced = null;
    this.grassInstanced = null;
    this.rockInstanced = null;

    this._saplingBarkMat = null;
    this._saplingFoliageMat = null;
    this._fernMat = null;
    this._grassMat = null;
    this._rockMat = null;
    this._windScale = 1.0;

    this.saplingItems = [];
    this.fernItems = [];
    this.grassItems = [];
    this.rockItems = [];
    this._grassTex = null;
    this._dummy = new THREE.Object3D();
  }

  build() {
    this.buildSaplings();
    this.buildFernsAndGrass();
    this.buildRocks();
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
    this._saplingBarkMat = barkMat;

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
    this._saplingFoliageMat = foliageMat;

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
        x: resolveStartingAreaExclusionX(resolveJunctionExclusionX(tx + side * (1.2 + Math.random() * 18), z, 2.4), z, 2.4),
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
      roughness: 0.75,
      metalness: 0.03,
      color: 0xd8e6d8
    });
    this._fernMat = fernMat;

    const grassTex = this.createGrassTexture();
    this._grassTex = grassTex;
    const grassMat = new THREE.MeshStandardMaterial({
      map: grassTex.map,
      alphaMap: grassTex.alpha,
      alphaTest: 0.38,
      side: THREE.DoubleSide,
      roughness: 0.7,
      metalness: 0.02,
      color: 0xc8dcc8
    });
    this._grassMat = grassMat;

    this.injectWind(fernMat, 1.2, 0.16);
    this.injectWind(grassMat, 1.2, 0.16);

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
        x: resolveStartingAreaExclusionX(resolveJunctionExclusionX(tx + side * (1.0 + Math.random() * 20), z, 1.5), z, 1.5),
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
        x: resolveStartingAreaExclusionX(resolveJunctionExclusionX(tx + side * encroach, z, 0.9), z, 0.9),
        z,
        scale: 0.6 + Math.random() * 0.85,
        rotY: Math.random() * Math.PI * 2
      });
    }
  }

  buildRocks() {
    const g = this.textures;

    const rockMat = new THREE.MeshStandardMaterial({
      map: g['rock-map'],
      normalMap: g['rock-nor'],
      normalScale: new THREE.Vector2(1.0, 1.0),
      roughnessMap: g['rock-rough'],
      roughness: 0.92,
      metalness: 0.02
    });
    this._rockMat = rockMat;

    const rockGeo = this.createMossRockGeometry();
    rockGeo.computeBoundingSphere();
    this.rockInstanced = new THREE.InstancedMesh(rockGeo, rockMat, this.rocksPerChunk);
    this.rockInstanced.castShadow = true;
    this.rockInstanced.receiveShadow = true;
    this.scene.add(this.rockInstanced);

    const rockSpan = WORLD_SETTINGS.rockSpan;
    this.rockItems = [];
    for (let i = 0; i < this.rocksPerChunk; i++) {
      const z = (i / this.rocksPerChunk - 0.5) * rockSpan;
      const tx = getTrailCenterX(z);
      const side = Math.random() > 0.5 ? 1 : -1;
      const baseScale = 0.5 + Math.pow(Math.random(), 1.3) * 1.1;
      this.rockItems.push({
        x: resolveStartingAreaExclusionX(resolveJunctionExclusionX(tx + side * (1.45 + Math.random() * 19.5), z, 1.8), z, 1.8),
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
      shader.uniforms.uWindScale = { value: this._windScale };
      this.windUniforms.push(shader.uniforms);

      shader.vertexShader = `
        uniform float uTime;
        uniform vec2 uWindDir;
        uniform float uWindScale;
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
        transformed.x += uWindDir.x * wave * pow(windHeight, 2.0) * ${strength.toFixed(3)} * uWindScale;
        transformed.z += uWindDir.y * wave * pow(windHeight, 2.0) * ${strength.toFixed(3)} * uWindScale;
        transformed.y -= abs(wave) * pow(windHeight, 2.0) * 0.018 * uWindScale;
        `
      );
    };
  }

  createFernCrossGeometry() {
    const pos = [], nor = [], uv = [];
    const quads = 3;
    const size = 1.3;
    for (let q = 0; q < quads; q++) {
      const ang = (q / quads) * Math.PI * 2;
      const p = new THREE.PlaneGeometry(size, size, 1, 1);
      p.translate(0, size / 2, 0);
      const arr = p.attributes.position;
      for (let i = 0; i < arr.count; i++) {
        const x = arr.getX(i), y = arr.getY(i), z = arr.getZ(i);
        const rx = x * Math.cos(ang) - z * Math.sin(ang);
        const rz = x * Math.sin(ang) + z * Math.cos(ang);
        arr.setX(i, rx);
        arr.setZ(i, rz);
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
    return g;
  }

  createGrassCrossGeometry() {
    const pos = [], nor = [], uv = [];
    const quads = 3;
    const w = 0.8;
    const h = 0.65;
    for (let q = 0; q < quads; q++) {
      const ang = (q / quads) * Math.PI;
      const p = new THREE.PlaneGeometry(w, h, 1, 1);
      p.translate(0, h / 2, 0);
      const arr = p.attributes.position;
      for (let i = 0; i < arr.count; i++) {
        const x = arr.getX(i), y = arr.getY(i), z = arr.getZ(i);
        const rx = x * Math.cos(ang) - z * Math.sin(ang);
        const rz = x * Math.sin(ang) + z * Math.cos(ang);
        arr.setX(i, rx);
        arr.setZ(i, rz);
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
    return g;
  }

  createGrassTexture() {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const ctx = c.getContext('2d');
    const ac = document.createElement('canvas');
    ac.width = ac.height = 128;
    const actx = ac.getContext('2d');
    ctx.clearRect(0, 0, 128, 128);
    actx.fillStyle = '#000';
    actx.fillRect(0, 0, 128, 128);

    for (let i = 0; i < 30; i++) {
      const bx = 10 + Math.random() * 108;
      const bh = 40 + Math.random() * 80;
      const bend = (Math.random() - 0.5) * 60;
      const tx = Math.max(4, Math.min(124, bx + bend));
      const ty = 128 - bh;
      const cx = bx + bend * 0.35;
      const cy = 128 - bh * 0.55;
      const w = 2 + Math.random() * 2.5;
      const g = 40 + Math.floor(Math.random() * 40);

      ctx.fillStyle = `rgb(${18 + Math.floor(Math.random() * 14)}, ${g}, ${20 + Math.floor(Math.random() * 12)})`;
      ctx.beginPath();
      ctx.moveTo(bx - w, 128);
      ctx.quadraticCurveTo(cx - w * 0.4, cy, tx, ty);
      ctx.quadraticCurveTo(cx + w * 0.4, cy, bx + w, 128);
      ctx.closePath();
      ctx.fill();

      actx.fillStyle = '#fff';
      actx.beginPath();
      actx.moveTo(bx - w, 128);
      actx.quadraticCurveTo(cx - w * 0.4, cy, tx, ty);
      actx.quadraticCurveTo(cx + w * 0.4, cy, bx + w, 128);
      actx.closePath();
      actx.fill();
    }
    const map = new THREE.CanvasTexture(c);
    map.anisotropy = 4;
    const alpha = new THREE.CanvasTexture(ac);
    alpha.anisotropy = 4;
    return { map, alpha };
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

  setMood(mood) {
    const wet = Boolean(mood && mood.wetness);
    this._windScale = mood && mood.windScale !== undefined ? mood.windScale : 1.0;
    for (const u of this.windUniforms) {
      if (u.uWindScale) u.uWindScale.value = this._windScale;
    }
    if (this._saplingBarkMat) {
      this._saplingBarkMat.roughness = wet ? 0.45 : 0.95;
      this._saplingBarkMat.color.setHex(wet ? 0xbfc7c4 : 0xffffff);
    }
    if (this._saplingFoliageMat) {
      this._saplingFoliageMat.roughness = wet ? 0.38 : 0.72;
      this._saplingFoliageMat.color.setHex(wet ? 0xc6d8ca : 0xdfe8e0);
    }
    if (this._fernMat) {
      this._fernMat.roughness = wet ? 0.38 : 0.75;
      this._fernMat.color.setHex(wet ? 0xbcd4c0 : 0xd8e6d8);
    }
    if (this._grassMat) {
      this._grassMat.roughness = wet ? 0.36 : 0.7;
      this._grassMat.color.setHex(wet ? 0xb4ccb8 : 0xc8dcc8);
    }
    if (this._rockMat) {
      this._rockMat.roughness = wet ? 0.36 : 0.92;
      this._rockMat.color.setHex(wet ? 0xbec8c6 : 0xffffff);
    }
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

  update(playerZ, highDetail) {
    const d = this._dummy;
    const sSpan = WORLD_SETTINGS.saplingSpan;
    const sHalf = sSpan * 0.5;
    const sRadius = WORLD_SETTINGS.saplingRadius;
    const fSpan = WORLD_SETTINGS.fernSpan;
    const fHalf = fSpan * 0.5;
    const fRadius = WORLD_SETTINGS.fernRadius;
    const gSpan = WORLD_SETTINGS.grassSpan;
    const gHalf = gSpan * 0.5;
    const gRadius = WORLD_SETTINGS.grassRadius;
    const rSpan = WORLD_SETTINGS.rockSpan;
    const rHalf = rSpan * 0.5;
    const rRadius = WORLD_SETTINGS.rockRadius;

    const sLimit = highDetail ? this.saplingsPerChunk : Math.floor(this.saplingsPerChunk * 0.7);
    const fLimit = highDetail ? this.fernsPerChunk : Math.floor(this.fernsPerChunk * 0.55);
    const grLimit = highDetail ? this.grassPerChunk : Math.floor(this.grassPerChunk * 0.5);
    const rkLimit = highDetail ? this.rocksPerChunk : Math.floor(this.rocksPerChunk * 0.65);

    this.saplingTrunks.count = sLimit;
    this.saplingFoliage.count = sLimit;
    this.fernInstanced.count = fLimit;
    this.grassInstanced.count = grLimit;
    this.rockInstanced.count = rkLimit;

    for (let i = 0; i < sLimit; i++) {
      const it = this.saplingItems[i];
      if (it.z > playerZ + sHalf || it.z < playerZ - sHalf) {
        while (it.z > playerZ + sHalf) it.z -= sSpan;
        while (it.z < playerZ - sHalf) it.z += sSpan;
        const tx = getTrailCenterX(it.z);
        const side = Math.random() > 0.5 ? 1 : -1;
        it.x = resolveStartingAreaExclusionX(resolveJunctionExclusionX(tx + side * (1.4 + Math.random() * 18), it.z, 2.4), it.z, 2.4);
      }
      const dist = Math.abs(it.z - playerZ);
      if (dist > sRadius) {
        d.scale.setScalar(0);
        d.updateMatrix();
        this.saplingTrunks.setMatrixAt(i, d.matrix);
        this.saplingFoliage.setMatrixAt(i, d.matrix);
        continue;
      }
      const y = getTerrainHeight(it.x, it.z) - 0.05;
      d.position.set(it.x, y, it.z);
      d.rotation.set(0, it.rotY, 0);
      d.scale.setScalar(it.scale);
      d.updateMatrix();
      this.saplingTrunks.setMatrixAt(i, d.matrix);
      this.saplingFoliage.setMatrixAt(i, d.matrix);
    }

    for (let i = 0; i < fLimit; i++) {
      const it = this.fernItems[i];
      if (it.z > playerZ + fHalf || it.z < playerZ - fHalf) {
        while (it.z > playerZ + fHalf) it.z -= fSpan;
        while (it.z < playerZ - fHalf) it.z += fSpan;
        const tx = getTrailCenterX(it.z);
        const side = Math.random() > 0.5 ? 1 : -1;
        it.x = resolveStartingAreaExclusionX(resolveJunctionExclusionX(tx + side * (1.0 + Math.random() * 20), it.z, 1.5), it.z, 1.5);
      }
      const dist = Math.abs(it.z - playerZ);
      if (dist > fRadius) {
        d.scale.setScalar(0);
        d.updateMatrix();
        this.fernInstanced.setMatrixAt(i, d.matrix);
        continue;
      }
      const y = getTerrainHeight(it.x, it.z) - 0.02;
      d.position.set(it.x, y, it.z);
      d.rotation.set(0, it.rotY, 0);
      d.scale.setScalar(it.scale);
      d.updateMatrix();
      this.fernInstanced.setMatrixAt(i, d.matrix);
    }

    for (let i = 0; i < grLimit; i++) {
      const it = this.grassItems[i];
      if (it.z > playerZ + gHalf || it.z < playerZ - gHalf) {
        while (it.z > playerZ + gHalf) it.z -= gSpan;
        while (it.z < playerZ - gHalf) it.z += gSpan;
        const tx = getTrailCenterX(it.z);
        const side = Math.random() > 0.5 ? 1 : -1;
        const enc = Math.random() < 0.08 ? Math.random() * 0.6 : 0.7 + Math.random() * 20;
        it.x = resolveStartingAreaExclusionX(resolveJunctionExclusionX(tx + side * enc, it.z, 0.9), it.z, 0.9);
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

    for (let i = 0; i < rkLimit; i++) {
      const it = this.rockItems[i];
      if (it.z > playerZ + rHalf || it.z < playerZ - rHalf) {
        while (it.z > playerZ + rHalf) it.z -= rSpan;
        while (it.z < playerZ - rHalf) it.z += rSpan;
        const tx = getTrailCenterX(it.z);
        const side = Math.random() > 0.5 ? 1 : -1;
        it.x = resolveStartingAreaExclusionX(resolveJunctionExclusionX(tx + side * (1.45 + Math.random() * 19.5), it.z, 1.8), it.z, 1.8);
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
    this.updateBounds(this.rockInstanced, trailX, 0.35, playerZ, 44);

    this.saplingTrunks.instanceMatrix.needsUpdate = true;
    this.saplingFoliage.instanceMatrix.needsUpdate = true;
    this.fernInstanced.instanceMatrix.needsUpdate = true;
    this.grassInstanced.instanceMatrix.needsUpdate = true;
    this.rockInstanced.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    const meshes = [
      this.saplingTrunks,
      this.saplingFoliage,
      this.fernInstanced,
      this.grassInstanced,
      this.rockInstanced
    ];
    const disposed = new Set();
    for (const m of meshes) {
      if (!m) continue;
      this.scene.remove(m);
      if (m.geometry && !disposed.has(m.geometry)) {
        m.geometry.dispose();
        disposed.add(m.geometry);
      }
      if (m.material && !disposed.has(m.material)) {
        m.material.dispose();
        disposed.add(m.material);
      }
    }
    if (this._grassTex) {
      if (this._grassTex.map) this._grassTex.map.dispose();
      if (this._grassTex.alpha) this._grassTex.alpha.dispose();
      this._grassTex = null;
    }
    this.saplingTrunks = null;
    this.saplingFoliage = null;
    this.fernInstanced = null;
    this.grassInstanced = null;
    this.rockInstanced = null;
    this._saplingBarkMat = null;
    this._saplingFoliageMat = null;
    this._fernMat = null;
    this._grassMat = null;
    this._rockMat = null;
    this.windUniforms = [];
  }
}
