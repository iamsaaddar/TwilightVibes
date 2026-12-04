import { WORLD_SETTINGS } from '../config/settings.js';
import { createFirTreeVariant, FIR_ARCHETYPES } from './FirBuilder.js';
import { getTerrainHeight } from './Terrain.js';
import { getTrailCenterX } from './Trails.js';

const THREE = window.THREE;

export class Trees {
  constructor(scene, textures) {
    this.scene = scene;
    this.textures = textures;
    this.chunkLength = WORLD_SETTINGS.chunkLength;
    this.treesPerChunk = WORLD_SETTINGS.treesPerChunk;
    this.logsPerChunk = WORLD_SETTINGS.logsPerChunk;

    this.variantPools = [];
    this.windUniforms = [];
    this.logInstanced = null;
    this.treeItems = [];
    this.logItems = [];
  }

  injectCanopyWind(material) {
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
        float tipMask = clamp((length(position.xz) - 0.35) / 2.8, 0.0, 1.0);
        float hMask = clamp(position.y / 22.0, 0.15, 1.0);
        #ifdef USE_INSTANCING
          vec2 worldXZ = (instanceMatrix * vec4(position, 1.0)).xz;
        #else
          vec2 worldXZ = position.xz;
        #endif
        float wt = uTime * 0.65;
        float sway = sin(dot(worldXZ, uWindDir) * 0.45 + wt) * 0.65
                   + sin(dot(worldXZ, uWindDir * 1.9) + wt * 1.6) * 0.25;
        float amp = tipMask * tipMask * hMask * 0.12;
        transformed.x += uWindDir.x * sway * amp;
        transformed.z += uWindDir.y * sway * amp;
        transformed.y -= abs(sway) * amp * 0.14;
        `
      );
    };
  }

  build() {
    const g = this.textures;
    g['bark-map'].repeat.set(1.5, 4);
    g['bark-nor'].repeat.set(1.5, 4);
    g['bark-rough'].repeat.set(1.5, 4);

    const barkMat = new THREE.MeshStandardMaterial({
      map: g['bark-map'],
      normalMap: g['bark-nor'],
      normalScale: new THREE.Vector2(1.2, 1.2),
      roughnessMap: g['bark-rough'],
      roughness: 0.95,
      metalness: 0.0,
      color: 0xe6ddd4
    });

    const foliageMat = new THREE.MeshStandardMaterial({
      map: g['fir-map'],
      alphaMap: g['fir-alpha'],
      alphaTest: 0.36,
      side: THREE.DoubleSide,
      roughness: 0.78,
      metalness: 0.02,
      vertexColors: true,
      color: 0xdbe6dc
    });
    this.injectCanopyWind(foliageMat);

    const foliageDepthMat = new THREE.MeshDepthMaterial({
      depthPacking: THREE.RGBADepthPacking,
      alphaMap: g['fir-alpha'],
      alphaTest: 0.36
    });
    this.injectCanopyWind(foliageDepthMat);

    const variantCount = FIR_ARCHETYPES.length;
    const maxPerVariant = Math.ceil(this.treesPerChunk / variantCount) + 4;
    this.variantPools = [];

    for (let v = 0; v < variantCount; v++) {
      const { woodGeo, foliageGeo } = createFirTreeVariant(FIR_ARCHETYPES[v]);
      woodGeo.computeBoundingSphere();
      foliageGeo.computeBoundingSphere();

      const woodMesh = new THREE.InstancedMesh(woodGeo, barkMat, maxPerVariant);
      woodMesh.castShadow = true;
      woodMesh.receiveShadow = true;
      woodMesh.count = 0;

      const foliageMesh = new THREE.InstancedMesh(foliageGeo, foliageMat, maxPerVariant);
      foliageMesh.castShadow = true;
      foliageMesh.receiveShadow = true;
      foliageMesh.customDepthMaterial = foliageDepthMat;
      foliageMesh.count = 0;

      this.scene.add(woodMesh, foliageMesh);
      this.variantPools.push({
        woodMesh,
        foliageMesh,
        max: maxPerVariant,
        activeCount: 0
      });
    }

    const logGeo = new THREE.CylinderGeometry(0.18, 0.26, 4.6, 8);
    logGeo.rotateZ(Math.PI / 2);
    logGeo.computeBoundingSphere();
    this.logInstanced = new THREE.InstancedMesh(logGeo, barkMat, this.logsPerChunk);
    this.logInstanced.castShadow = true;
    this.logInstanced.receiveShadow = true;
    this.scene.add(this.logInstanced);

    this.treeItems = [];
    const color = new THREE.Color();
    for (let i = 0; i < this.treesPerChunk; i++) {
      const z = -WORLD_SETTINGS.frontExtent + (i / this.treesPerChunk) * this.chunkLength;
      const trailX = getTrailCenterX(z);
      const side = Math.random() > 0.5 ? 1 : -1;
      const offset = 2.0 + Math.pow(Math.random(), 0.85) * 22;
      color.setHSL(
        0.28 + Math.random() * 0.08,
        0.16 + Math.random() * 0.14,
        0.72 + Math.random() * 0.24
      );
      this.treeItems.push({
        x: trailX + side * offset,
        z,
        scale: 0.78 + Math.random() * 0.52,
        scaleYFactor: 0.94 + Math.random() * 0.14,
        rotY: Math.random() * Math.PI * 2,
        variantIndex: i % variantCount,
        color: color.clone()
      });
    }

    this.logItems = [];
    for (let i = 0; i < this.logsPerChunk; i++) {
      const z = -WORLD_SETTINGS.frontExtent + Math.random() * this.chunkLength;
      const tx = getTrailCenterX(z);
      const side = Math.random() > 0.5 ? 1 : -1;
      this.logItems.push({
        x: tx + side * (1.8 + Math.random() * 18),
        z,
        scale: 0.65 + Math.random() * 0.7,
        rotY: Math.random() * Math.PI
      });
    }
  }

  updateBounds(mesh, x, y, z, radius) {
    const bs = mesh.geometry.boundingSphere;
    if (bs) {
      bs.center.set(x, y, z);
      bs.radius = radius;
    }
  }

  updateWind(elapsed) {
    for (const u of this.windUniforms) {
      u.uTime.value = elapsed;
    }
  }

  updateTrees(playerZ, highDetail) {
    const d = new THREE.Object3D();
    const front = playerZ - WORLD_SETTINGS.frontExtent;
    const back = playerZ + WORLD_SETTINGS.backExtent;
    const tLimit = highDetail ? this.treesPerChunk : Math.floor(this.treesPerChunk * 0.7);

    for (const pool of this.variantPools) {
      pool.activeCount = 0;
    }

    const centerTrailX = getTrailCenterX(playerZ);

    for (let i = 0; i < tLimit; i++) {
      const it = this.treeItems[i];
      if (it.z > back || it.z < front) {
        const prevTrailX = getTrailCenterX(it.z);
        while (it.z > back) it.z -= this.chunkLength;
        while (it.z < front) it.z += this.chunkLength;
        const tx = getTrailCenterX(it.z);
        const side = it.x >= prevTrailX ? 1 : -1;
        it.x = tx + side * (2.0 + Math.pow(Math.random(), 0.85) * 22);
      }

      const pool = this.variantPools[it.variantIndex];
      if (!pool || pool.activeCount >= pool.max) continue;

      const y = getTerrainHeight(it.x, it.z) - 0.18;
      d.position.set(it.x, y, it.z);
      d.rotation.set(0, it.rotY, 0);
      d.scale.set(it.scale, it.scale * it.scaleYFactor, it.scale);
      d.updateMatrix();

      const slot = pool.activeCount++;
      pool.woodMesh.setMatrixAt(slot, d.matrix);
      pool.foliageMesh.setMatrixAt(slot, d.matrix);
      pool.foliageMesh.setColorAt(slot, it.color);
    }

    for (const pool of this.variantPools) {
      pool.woodMesh.count = pool.activeCount;
      pool.foliageMesh.count = pool.activeCount;
      pool.woodMesh.instanceMatrix.needsUpdate = true;
      pool.foliageMesh.instanceMatrix.needsUpdate = true;
      if (pool.foliageMesh.instanceColor) {
        pool.foliageMesh.instanceColor.needsUpdate = true;
      }
      this.updateBounds(pool.woodMesh, centerTrailX, 13, playerZ, 70);
      this.updateBounds(pool.foliageMesh, centerTrailX, 14, playerZ, 72);
    }

    return tLimit;
  }

  updateLogs(playerZ) {
    const d = new THREE.Object3D();
    const front = playerZ - WORLD_SETTINGS.frontExtent;
    const back = playerZ + WORLD_SETTINGS.backExtent;

    this.logInstanced.count = this.logsPerChunk;

    for (let i = 0; i < this.logsPerChunk; i++) {
      const it = this.logItems[i];
      if (it.z > back || it.z < front) {
        while (it.z > back) it.z -= this.chunkLength;
        while (it.z < front) it.z += this.chunkLength;
        const tx = getTrailCenterX(it.z);
        const side = Math.random() > 0.5 ? 1 : -1;
        it.x = tx + side * (1.8 + Math.random() * 18);
      }
      const y = getTerrainHeight(it.x, it.z) + 0.1;
      d.position.set(it.x, y, it.z);
      d.rotation.set(0.05, it.rotY, 0.04);
      d.scale.setScalar(it.scale);
      d.updateMatrix();
      this.logInstanced.setMatrixAt(i, d.matrix);
    }

    this.updateBounds(this.logInstanced, getTrailCenterX(playerZ), 1, playerZ, 58);
    this.logInstanced.instanceMatrix.needsUpdate = true;
  }
}
