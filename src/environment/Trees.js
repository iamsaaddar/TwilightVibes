import { WORLD_SETTINGS } from '../config/settings.js';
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
    this.trunkInstanced = null;
    this.logInstanced = null;
    this.treeItems = [];
    this.logItems = [];
  }

  build() {
    const g = this.textures;
    g['bark-map'].repeat.set(1, 3);
    g['bark-nor'].repeat.set(1, 3);
    g['bark-rough'].repeat.set(1, 3);

    const trunkGeo = new THREE.CylinderGeometry(0.14, 0.52, 26, 10);
    trunkGeo.translate(0, 13, 0);
    const barkMat = new THREE.MeshStandardMaterial({
      map: g['bark-map'],
      normalMap: g['bark-nor'],
      normalScale: new THREE.Vector2(1.2, 1.2),
      roughnessMap: g['bark-rough'],
      roughness: 0.95,
      metalness: 0.0,
      color: 0xffffff
    });

    this.trunkInstanced = new THREE.InstancedMesh(trunkGeo, barkMat, this.treesPerChunk);
    this.trunkInstanced.castShadow = true;
    this.trunkInstanced.receiveShadow = true;
    this.scene.add(this.trunkInstanced);

    const logGeo = new THREE.CylinderGeometry(0.18, 0.26, 4.6, 8);
    logGeo.rotateZ(Math.PI / 2);
    this.logInstanced = new THREE.InstancedMesh(logGeo, barkMat, this.logsPerChunk);
    this.logInstanced.castShadow = true;
    this.logInstanced.receiveShadow = true;
    this.scene.add(this.logInstanced);

    this.treeItems = [];
    for (let i = 0; i < this.treesPerChunk; i++) {
      const z = -46 + (i / this.treesPerChunk) * this.chunkLength;
      const trailX = getTrailCenterX(z);
      const side = Math.random() > 0.5 ? 1 : -1;
      const offset = 1.6 + Math.pow(Math.random(), 0.85) * 22;
      this.treeItems.push({
        x: trailX + side * offset,
        z,
        scale: 0.7 + Math.random() * 0.9,
        rotY: Math.random() * Math.PI * 2
      });
    }

    this.logItems = [];
    for (let i = 0; i < this.logsPerChunk; i++) {
      const z = -46 + Math.random() * this.chunkLength;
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

  updateTrunks(playerZ, highDetail) {
    const d = new THREE.Object3D();
    const front = playerZ - WORLD_SETTINGS.frontExtent;
    const back = playerZ + WORLD_SETTINGS.backExtent;
    const tLimit = highDetail ? this.treesPerChunk : Math.floor(this.treesPerChunk * 0.7);

    this.trunkInstanced.count = tLimit;

    for (let i = 0; i < tLimit; i++) {
      const it = this.treeItems[i];
      if (it.z > back) {
        it.z -= this.chunkLength;
        const tx = getTrailCenterX(it.z);
        const side = it.x >= getTrailCenterX(it.z + this.chunkLength) ? 1 : -1;
        it.x = tx + side * (1.6 + Math.pow(Math.random(), 0.85) * 22);
      } else if (it.z < front) {
        it.z += this.chunkLength;
      }
      const y = getTerrainHeight(it.x, it.z) - 0.2;
      d.position.set(it.x, y, it.z);
      d.rotation.set(0, it.rotY, 0);
      d.scale.set(it.scale, it.scale * (0.9 + (i % 4) * 0.1), it.scale);
      d.updateMatrix();
      this.trunkInstanced.setMatrixAt(i, d.matrix);
    }

    this.trunkInstanced.instanceMatrix.needsUpdate = true;
    return tLimit;
  }

  updateLogs(playerZ) {
    const d = new THREE.Object3D();
    const front = playerZ - WORLD_SETTINGS.frontExtent;
    const back = playerZ + WORLD_SETTINGS.backExtent;

    this.logInstanced.count = this.logsPerChunk;

    for (let i = 0; i < this.logsPerChunk; i++) {
      const it = this.logItems[i];
      if (it.z > back) {
        it.z -= this.chunkLength;
        const tx = getTrailCenterX(it.z);
        const side = Math.random() > 0.5 ? 1 : -1;
        it.x = tx + side * (1.8 + Math.random() * 18);
      } else if (it.z < front) {
        it.z += this.chunkLength;
      }
      const y = getTerrainHeight(it.x, it.z) + 0.1;
      d.position.set(it.x, y, it.z);
      d.rotation.set(0.05, it.rotY, 0.04);
      d.scale.setScalar(it.scale);
      d.updateMatrix();
      this.logInstanced.setMatrixAt(i, d.matrix);
    }

    this.logInstanced.instanceMatrix.needsUpdate = true;
  }
}
