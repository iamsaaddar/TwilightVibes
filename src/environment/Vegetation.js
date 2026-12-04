import { WORLD_SETTINGS } from '../config/settings.js';
import { getTerrainHeight } from './Terrain.js';
import { getTrailCenterX } from './Trails.js';

const THREE = window.THREE;

export class Vegetation {
  constructor(scene, textures) {
    this.scene = scene;
    this.textures = textures;
    this.chunkLength = WORLD_SETTINGS.chunkLength;
    this.treesPerChunk = WORLD_SETTINGS.treesPerChunk;
    this.saplingsPerChunk = WORLD_SETTINGS.saplingsPerChunk;
    this.fernsPerChunk = WORLD_SETTINGS.fernsPerChunk;
    this.grassPerChunk = WORLD_SETTINGS.grassPerChunk;

    this.windUniforms = [];
    this.foliageInstanced = null;
    this.saplingTrunks = null;
    this.saplingFoliage = null;
    this.fernInstanced = null;
    this.grassInstanced = null;

    this.saplingItems = [];
    this.fernItems = [];
    this.grassItems = [];
  }

  build() {
    this.buildFoliage();
    this.buildSaplings();
    this.buildFernsAndGrass();
  }

  /* ==========================================================================
     IMPROVED FOLIAGE — 6 layers, 3-6 cards per layer, per-card UV flip,
     tilt & scale jitter, per-instance colour variation
     ========================================================================== */
  buildFoliage() {
    const g = this.textures;
    const mat = new THREE.MeshStandardMaterial({
      map: g['fir-map'],
      alphaMap: g['fir-alpha'],
      alphaTest: 0.42,
      side: THREE.DoubleSide,
      roughness: 0.7,
      metalness: 0.04,
      color: 0xdfe8e0
    });

    const geo = this.createCrossCardGeometry(3.5, 4.5, 6);
    this.foliageInstanced = new THREE.InstancedMesh(geo, mat, this.treesPerChunk);
    this.foliageInstanced.castShadow = true;
    this.foliageInstanced.receiveShadow = false;

    const color = new THREE.Color();
    for (let i = 0; i < this.treesPerChunk; i++) {
      color.setHSL(
        0.28 + Math.random() * 0.08,
        0.18 + Math.random() * 0.15,
        0.58 + Math.random() * 0.15
      );
      this.foliageInstanced.setColorAt(i, color);
    }
    this.foliageInstanced.instanceColor.needsUpdate = true;
    this.scene.add(this.foliageInstanced);
  }

  createCrossCardGeometry(w, h, layers, yMin = 6, yMax = 23) {
    const pos = [], nor = [], uv = [];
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
      }
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    return out;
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

    const foliageGeo = this.createCrossCardGeometry(1.8, 2.5, 4, 2, 7);
    const foliageMat = new THREE.MeshStandardMaterial({
      map: g['fir-map'],
      alphaMap: g['fir-alpha'],
      alphaTest: 0.42,
      side: THREE.DoubleSide,
      roughness: 0.72,
      metalness: 0.04,
      color: 0xdfe8e0
    });

    this.saplingTrunks = new THREE.InstancedMesh(trunkGeo, barkMat, this.saplingsPerChunk);
    this.saplingFoliage = new THREE.InstancedMesh(foliageGeo, foliageMat, this.saplingsPerChunk);
    this.saplingTrunks.castShadow = true;
    this.saplingFoliage.castShadow = true;
    this.scene.add(this.saplingTrunks);
    this.scene.add(this.saplingFoliage);

    this.saplingItems = [];
    for (let i = 0; i < this.saplingsPerChunk; i++) {
      const z = -46 + Math.random() * this.chunkLength;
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
      roughness: 0.75,
      metalness: 0.03,
      color: 0xd8e6d8
    });

    const grassTex = this.createGrassTexture();
    const grassMat = new THREE.MeshStandardMaterial({
      map: grassTex.map,
      alphaMap: grassTex.alpha,
      alphaTest: 0.38,
      side: THREE.DoubleSide,
      roughness: 0.7,
      metalness: 0.02,
      color: 0xc8dcc8
    });

    this.injectWind(fernMat);
    this.injectWind(grassMat);

    const fernGeo = this.createFernCrossGeometry();
    this.fernInstanced = new THREE.InstancedMesh(fernGeo, fernMat, this.fernsPerChunk);
    this.fernInstanced.receiveShadow = true;
    this.scene.add(this.fernInstanced);

    const grassGeo = this.createGrassCrossGeometry();
    this.grassInstanced = new THREE.InstancedMesh(grassGeo, grassMat, this.grassPerChunk);
    this.grassInstanced.receiveShadow = true;
    this.scene.add(this.grassInstanced);

    this.fernItems = [];
    for (let i = 0; i < this.fernsPerChunk; i++) {
      const z = -46 + Math.random() * this.chunkLength;
      const tx = getTrailCenterX(z);
      const side = Math.random() > 0.5 ? 1 : -1;
      this.fernItems.push({
        x: tx + side * (1.0 + Math.random() * 20),
        z,
        scale: 0.55 + Math.random() * 0.8,
        rotY: Math.random() * Math.PI * 2
      });
    }

    this.grassItems = [];
    for (let i = 0; i < this.grassPerChunk; i++) {
      const z = -46 + Math.random() * this.chunkLength;
      const tx = getTrailCenterX(z);
      const side = Math.random() > 0.5 ? 1 : -1;
      const encroach = Math.random() < 0.08 ? Math.random() * 0.6 : 0.7 + Math.random() * 20;
      this.grassItems.push({
        x: tx + side * encroach,
        z,
        scale: 0.6 + Math.random() * 0.85,
        rotY: Math.random() * Math.PI * 2
      });
    }
  }

  injectWind(material) {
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
        float windHeight = clamp(position.y / 1.2, 0.0, 1.0);
        vec2 worldXZ = (instanceMatrix * vec4(position, 1.0)).xz;
        float t = uTime * 0.9;
        float wave = sin(dot(worldXZ, uWindDir) * 2.1 + t) * 0.5
                   + sin(dot(worldXZ, uWindDir * 3.7) + t * 1.8) * 0.18;
        transformed.x += uWindDir.x * wave * pow(windHeight, 2.0) * 0.16;
        transformed.z += uWindDir.y * wave * pow(windHeight, 2.0) * 0.16;
        transformed.y -= abs(wave) * pow(windHeight, 2.0) * 0.018;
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

  updateWind(elapsed) {
    for (const u of this.windUniforms) {
      u.uTime.value = elapsed;
    }
  }

  update(playerZ, highDetail, trunkInstanced, treeLimit) {
    const d = new THREE.Object3D();
    const front = playerZ - WORLD_SETTINGS.frontExtent;
    const back = playerZ + WORLD_SETTINGS.backExtent;

    const sLimit = highDetail ? this.saplingsPerChunk : Math.floor(this.saplingsPerChunk * 0.7);
    const fLimit = highDetail ? this.fernsPerChunk : Math.floor(this.fernsPerChunk * 0.55);
    const grLimit = highDetail ? this.grassPerChunk : Math.floor(this.grassPerChunk * 0.5);

    this.foliageInstanced.count = treeLimit;
    this.saplingTrunks.count = sLimit;
    this.saplingFoliage.count = sLimit;
    this.fernInstanced.count = fLimit;
    this.grassInstanced.count = grLimit;

    const m = new THREE.Matrix4();
    for (let i = 0; i < treeLimit; i++) {
      trunkInstanced.getMatrixAt(i, m);
      this.foliageInstanced.setMatrixAt(i, m);
    }

    for (let i = 0; i < sLimit; i++) {
      const it = this.saplingItems[i];
      if (it.z > back) {
        it.z -= this.chunkLength;
        const tx = getTrailCenterX(it.z);
        const side = Math.random() > 0.5 ? 1 : -1;
        it.x = tx + side * (1.2 + Math.random() * 18);
      } else if (it.z < front) {
        it.z += this.chunkLength;
      }
      const dist = Math.abs(it.z - playerZ);
      if (dist > 40) {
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
      if (it.z > back) {
        it.z -= this.chunkLength;
        const tx = getTrailCenterX(it.z);
        const side = Math.random() > 0.5 ? 1 : -1;
        it.x = tx + side * (1.0 + Math.random() * 20);
      } else if (it.z < front) {
        it.z += this.chunkLength;
      }
      const dist = Math.abs(it.z - playerZ);
      if (dist > 32) {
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
      if (it.z > back) {
        it.z -= this.chunkLength;
        const tx = getTrailCenterX(it.z);
        const side = Math.random() > 0.5 ? 1 : -1;
        const enc = Math.random() < 0.08 ? Math.random() * 0.6 : 0.7 + Math.random() * 20;
        it.x = tx + side * enc;
      } else if (it.z < front) {
        it.z += this.chunkLength;
      }
      const dist = Math.abs(it.z - playerZ);
      if (dist > 26) {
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

    this.foliageInstanced.instanceMatrix.needsUpdate = true;
    this.saplingTrunks.instanceMatrix.needsUpdate = true;
    this.saplingFoliage.instanceMatrix.needsUpdate = true;
    this.fernInstanced.instanceMatrix.needsUpdate = true;
    this.grassInstanced.instanceMatrix.needsUpdate = true;
  }
}
