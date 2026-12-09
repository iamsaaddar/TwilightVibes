import { WORLD_SETTINGS } from '../config/settings.js';
import { resolveJunctionExclusionX, resolveStartingAreaExclusionX } from './forest/ForestRoutes.js';
import { getTerrainHeight } from './Terrain.js';
import { getTrailCenterX } from './Trails.js';
import { createCrossCardGeometry, getCrownTextures } from './Vegetation.js';

const THREE = window.THREE;

export class Trees {
  constructor(scene, textures) {
    this.scene = scene;
    this.textures = textures;
    this.chunkLength = WORLD_SETTINGS.chunkLength;
    this.treesPerChunk = WORLD_SETTINGS.treesPerChunk;
    this.logsPerChunk = WORLD_SETTINGS.logsPerChunk;

    this.trunkInstanced = null;
    this.foliageInstanced = null;
    this.logInstanced = null;
    this._barkMat = null;
    this._foliageMat = null;
    this._foliageDepthMat = null;
    this._windUniforms = [];
    this._windScale = 1.0;
    this.treeItems = [];
    this.logItems = [];
    this._dummy = new THREE.Object3D();
    this._lastTreePlayerZ = null;
    this._lastTreeHighDetail = null;
    this._lastLogPlayerZ = null;
  }

  build() {
    const g = this.textures;
    g['bark-map'].repeat.set(1, 3);
    g['bark-nor'].repeat.set(1, 3);
    g['bark-rough'].repeat.set(1, 3);

    const trunkGeo = new THREE.CylinderGeometry(0.14, 0.52, 26, 10);
    trunkGeo.translate(0, 13, 0);
    trunkGeo.computeBoundingSphere();

    const barkMat = new THREE.MeshStandardMaterial({
      map: g['bark-map'],
      normalMap: g['bark-nor'],
      normalScale: new THREE.Vector2(1.2, 1.2),
      roughnessMap: g['bark-rough'],
      roughness: 0.95,
      metalness: 0.0,
      color: 0xffffff
    });
    this._barkMat = barkMat;

    this.trunkInstanced = new THREE.InstancedMesh(trunkGeo, barkMat, this.treesPerChunk);
    this.trunkInstanced.castShadow = true;
    this.trunkInstanced.receiveShadow = true;
    this.scene.add(this.trunkInstanced);

    const crownTex = getCrownTextures(g);
    const foliageMat = new THREE.MeshStandardMaterial({
      map: crownTex.map,
      alphaMap: crownTex.alpha,
      alphaTest: 0.25,
      side: THREE.DoubleSide,
      vertexColors: true,
      roughness: 0.85,
      metalness: 0.02,
      color: 0xe6efe6
    });
    const foliageDepthMat = new THREE.MeshDepthMaterial({
      depthPacking: THREE.RGBADepthPacking,
      alphaMap: crownTex.alpha,
      alphaTest: 0.25,
      side: THREE.DoubleSide
    });
    this._injectCrownWind(foliageMat);
    this._foliageMat = foliageMat;
    this._foliageDepthMat = foliageDepthMat;

    const foliageGeo = createCrossCardGeometry(3.5, 4.5, 6, 5.4, 25.4);
    foliageGeo.computeBoundingSphere();

    this.foliageInstanced = new THREE.InstancedMesh(foliageGeo, foliageMat, this.treesPerChunk);
    this.foliageInstanced.castShadow = true;
    this.foliageInstanced.receiveShadow = false;
    this.foliageInstanced.customDepthMaterial = foliageDepthMat;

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

    const logGeo = new THREE.CylinderGeometry(0.18, 0.26, 4.6, 8);
    logGeo.rotateZ(Math.PI / 2);
    logGeo.computeBoundingSphere();
    this.logInstanced = new THREE.InstancedMesh(logGeo, barkMat, this.logsPerChunk);
    this.logInstanced.castShadow = true;
    this.logInstanced.receiveShadow = true;
    this.scene.add(this.logInstanced);

    this.treeItems = [];
    for (let i = 0; i < this.treesPerChunk; i++) {
      const z = -WORLD_SETTINGS.frontExtent + (i / this.treesPerChunk) * this.chunkLength;
      const trailX = getTrailCenterX(z);
      const side = Math.random() > 0.5 ? 1 : -1;
      const offset = 1.6 + Math.pow(Math.random(), 0.85) * 22;
      const rawX = trailX + side * offset;
      this.treeItems.push({
        x: resolveStartingAreaExclusionX(resolveJunctionExclusionX(rawX, z, 3.2), z, 3.2),
        z,
        scale: 0.7 + Math.random() * 0.9,
        rotY: Math.random() * Math.PI * 2,
        matrixReady: false
      });
    }

    this.logItems = [];
    for (let i = 0; i < this.logsPerChunk; i++) {
      const z = -WORLD_SETTINGS.frontExtent + Math.random() * this.chunkLength;
      const tx = getTrailCenterX(z);
      const side = Math.random() > 0.5 ? 1 : -1;
      const rawX = tx + side * (1.8 + Math.random() * 18);
      this.logItems.push({
        x: resolveStartingAreaExclusionX(resolveJunctionExclusionX(rawX, z, 2.6), z, 2.6),
        z,
        scale: 0.65 + Math.random() * 0.7,
        rotY: Math.random() * Math.PI,
        matrixReady: false
      });
    }

    this._lastTreePlayerZ = null;
    this._lastTreeHighDetail = null;
    this._lastLogPlayerZ = null;
  }

  updateBounds(mesh, x, y, z, radius) {
    const bs = mesh.geometry.boundingSphere;
    if (bs) {
      bs.center.set(x, y, z);
      bs.radius = radius;
    }
  }

  _injectCrownWind(material) {
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = { value: 0 };
      shader.uniforms.uWindDir = { value: new THREE.Vector2(0.7, 0.3) };
      shader.uniforms.uWindScale = { value: this._windScale };
      this._windUniforms.push(shader.uniforms);

      shader.vertexShader = `
        uniform float uTime;
        uniform vec2 uWindDir;
        uniform float uWindScale;
      ` + shader.vertexShader;

      shader.vertexShader = shader.vertexShader.replace(
        `#include <begin_vertex>`,
        `
        #include <begin_vertex>
        float radialAmt = clamp(length(position.xz) / 2.2, 0.0, 1.0);
        float heightAmt = clamp((position.y - 5.0) / 20.0, 0.0, 1.0);
        float crownMask = max(radialAmt * 0.8, pow(heightAmt, 1.8));
        #ifdef USE_INSTANCING
          vec3 crownWorld = (instanceMatrix * vec4(position, 1.0)).xyz;
        #else
          vec3 crownWorld = position;
        #endif
        float phase = crownWorld.x * 0.38 + crownWorld.z * 0.38 + crownWorld.y * 0.42;
        float wave = sin(uTime * 1.3 + phase) * 0.55 + sin(uTime * 2.15 + phase * 1.55 + 1.4) * 0.25;
        float flutter = sin(uTime * 3.4 + crownWorld.x * 2.1 + position.y * 2.8) * 0.25 * radialAmt;
        float sway = (wave + flutter) * 0.09 * crownMask * uWindScale;
        transformed.x += uWindDir.x * sway;
        transformed.z += uWindDir.y * sway;
        `
      );
    };
  }

  updateWind(elapsed) {
    for (let i = 0; i < this._windUniforms.length; i++) {
      this._windUniforms[i].uTime.value = elapsed;
    }
  }

  updateTrees(playerZ, highDetail) {
    const tLimit = highDetail ? this.treesPerChunk : Math.floor(this.treesPerChunk * 0.7);
    if (this._lastTreePlayerZ === playerZ && this._lastTreeHighDetail === highDetail) {
      return tLimit;
    }
    this._lastTreePlayerZ = playerZ;
    this._lastTreeHighDetail = highDetail;

    const d = this._dummy;
    const front = playerZ - WORLD_SETTINGS.frontExtent;
    const back = playerZ + WORLD_SETTINGS.backExtent;

    this.trunkInstanced.count = tLimit;
    this.foliageInstanced.count = tLimit;

    let anyChanged = false;
    for (let i = 0; i < tLimit; i++) {
      const it = this.treeItems[i];
      let wrapped = false;
      if (it.z > back || it.z < front) {
        const prevTrailX = getTrailCenterX(it.z);
        while (it.z > back) it.z -= this.chunkLength;
        while (it.z < front) it.z += this.chunkLength;
        const tx = getTrailCenterX(it.z);
        const side = it.x >= prevTrailX ? 1 : -1;
        const rawX = tx + side * (1.6 + Math.pow(Math.random(), 0.85) * 22);
        it.x = resolveStartingAreaExclusionX(resolveJunctionExclusionX(rawX, it.z, 3.2), it.z, 3.2);
        wrapped = true;
      }
      if (!it.matrixReady || wrapped) {
        const y = getTerrainHeight(it.x, it.z) - 0.2;
        d.position.set(it.x, y, it.z);
        d.rotation.set(0, it.rotY, 0);
        d.scale.set(it.scale, it.scale * (0.9 + (i % 4) * 0.1), it.scale);
        d.updateMatrix();
        this.trunkInstanced.setMatrixAt(i, d.matrix);
        this.foliageInstanced.setMatrixAt(i, d.matrix);
        it.matrixReady = true;
        anyChanged = true;
      }
    }

    const centerTrailX = getTrailCenterX(playerZ);
    this.updateBounds(this.trunkInstanced, centerTrailX, 13, playerZ, 70);
    this.updateBounds(this.foliageInstanced, centerTrailX, 14, playerZ, 70);
    if (anyChanged) {
      this.trunkInstanced.instanceMatrix.needsUpdate = true;
      this.foliageInstanced.instanceMatrix.needsUpdate = true;
    }
    return tLimit;
  }

  updateLogs(playerZ) {
    if (this._lastLogPlayerZ === playerZ) return;
    this._lastLogPlayerZ = playerZ;

    const d = this._dummy;
    const front = playerZ - WORLD_SETTINGS.frontExtent;
    const back = playerZ + WORLD_SETTINGS.backExtent;

    this.logInstanced.count = this.logsPerChunk;

    let anyChanged = false;
    for (let i = 0; i < this.logsPerChunk; i++) {
      const it = this.logItems[i];
      let wrapped = false;
      if (it.z > back || it.z < front) {
        while (it.z > back) it.z -= this.chunkLength;
        while (it.z < front) it.z += this.chunkLength;
        const tx = getTrailCenterX(it.z);
        const side = Math.random() > 0.5 ? 1 : -1;
        const rawX = tx + side * (1.8 + Math.random() * 18);
        it.x = resolveStartingAreaExclusionX(resolveJunctionExclusionX(rawX, it.z, 2.6), it.z, 2.6);
        wrapped = true;
      }
      if (!it.matrixReady || wrapped) {
        const y = getTerrainHeight(it.x, it.z) + 0.1;
        d.position.set(it.x, y, it.z);
        d.rotation.set(0.05, it.rotY, 0.04);
        d.scale.setScalar(it.scale);
        d.updateMatrix();
        this.logInstanced.setMatrixAt(i, d.matrix);
        it.matrixReady = true;
        anyChanged = true;
      }
    }

    this.updateBounds(this.logInstanced, getTrailCenterX(playerZ), 1, playerZ, 58);
    if (anyChanged) {
      this.logInstanced.instanceMatrix.needsUpdate = true;
    }
  }

  setMood(mood) {
    const wet = Boolean(mood && mood.wetness);
    this._windScale = mood && mood.windScale !== undefined ? mood.windScale : 1.0;
    for (let i = 0; i < this._windUniforms.length; i++) {
      if (this._windUniforms[i].uWindScale) {
        this._windUniforms[i].uWindScale.value = this._windScale;
      }
    }
    if (this._barkMat) {
      this._barkMat.roughness = wet ? 0.44 : 0.95;
      this._barkMat.color.setHex(wet ? 0xbfc7c4 : 0xffffff);
    }
    if (this._foliageMat) {
      this._foliageMat.roughness = wet ? 0.42 : 0.85;
      this._foliageMat.color.setHex(wet ? 0xcadacb : 0xe6efe6);
    }
  }

  dispose() {
    const meshes = [this.trunkInstanced, this.foliageInstanced, this.logInstanced];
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
    if (this._foliageDepthMat) {
      this._foliageDepthMat.dispose();
      this._foliageDepthMat = null;
    }
    this.trunkInstanced = null;
    this.foliageInstanced = null;
    this.logInstanced = null;
    this._barkMat = null;
    this._foliageMat = null;
    this._windUniforms = [];
    this._lastTreePlayerZ = null;
    this._lastTreeHighDetail = null;
    this._lastLogPlayerZ = null;
  }
}
