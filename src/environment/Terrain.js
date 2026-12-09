import { getJunctionGroundInfo, getStartingAreaGroundInfo } from './forest/ForestRoutes.js';
import { getTrailCenterX } from './Trails.js';

const THREE = window.THREE;

const CHUNK_WIDTH = 91;
const CHUNK_LENGTH = 8;
const SEGS_X = 104;
const SEGS_Z = 8;
const CHUNK_COUNT = 13;
const CHUNK_HALF_RADIUS = 6; // centerK - 6 .. centerK + 6 => 13 chunks (104m)
const STEP_X = CHUNK_WIDTH / SEGS_X; // 0.875m
const STEP_Z = CHUNK_LENGTH / SEGS_Z; // 1.0m
const HALF_WIDTH = CHUNK_WIDTH * 0.5;
const INV_2_STEP_X = 1 / (2 * STEP_X);
const INV_2_STEP_Z = 1 / (2 * STEP_Z);

export function getTerrainHeight(x, z) {
  const tx = getTrailCenterX(z);
  const d = Math.abs(x - tx);
  const u = Math.sin(x * 0.14) * Math.cos(z * 0.11) * 0.65 + Math.sin(x * 0.35 + z * 0.25) * 0.22;

  const jInfo = getJunctionGroundInfo(x, z);
  const sInfo = getStartingAreaGroundInfo(x, z);
  const mainFade = (jInfo ? jInfo.mainTrailFade : 1.0) * (sInfo ? sInfo.trailFade : 1.0);

  let blend = THREE.MathUtils.smoothstep(d, 1.1, 4.8);
  blend = THREE.MathUtils.lerp(1.0, blend, mainFade);
  let groove = (1.0 - THREE.MathUtils.smoothstep(d, 0.0, 1.5)) * -0.08 * mainFade;

  if (jInfo) {
    blend = Math.min(blend, 1.0 - jInfo.flatten);
    groove = Math.min(groove, jInfo.groove);
  }
  if (sInfo) {
    blend = Math.min(blend, 1.0 - sInfo.flatten);
  }

  return u * blend + groove;
}

export class Terrain {
  constructor(scene, textures) {
    this.scene = scene;
    this.textures = textures;
    this.groundMat = null;
    this.groundGroup = null;
    this.chunks = [];
    this.lastSnappedZ = null;
    this._hGrid = new Float32Array((SEGS_X + 3) * (SEGS_Z + 3));
  }

  build() {
    const g = this.textures;

    this.syncTextureRepeats();

    this.groundMat = new THREE.MeshStandardMaterial({
      map: g['ground-map'],
      normalMap: g['ground-nor'],
      roughnessMap: g['ground-rough'],
      roughness: 0.88,
      metalness: 0.02,
      vertexColors: true,
      color: 0xffffff
    });
    this.groundMat.normalScale.set(0.9, 0.9);

    this.groundGroup = new THREE.Group();
    this.groundGroup.name = 'ForestTerrainChunks';
    this.scene.add(this.groundGroup);

    this.chunks = [];
    for (let i = 0; i < CHUNK_COUNT; i++) {
      const geo = new THREE.PlaneGeometry(CHUNK_WIDTH, CHUNK_LENGTH, SEGS_X, SEGS_Z);
      geo.rotateX(-Math.PI / 2);
      const count = geo.attributes.position.count;
      geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
      geo.boundingBox = new THREE.Box3();
      geo.boundingSphere = new THREE.Sphere();

      const mesh = new THREE.Mesh(geo, this.groundMat);
      mesh.receiveShadow = true;
      this.groundGroup.add(mesh);
      this.chunks.push({ mesh, geo, k: null });
    }

    this.lastSnappedZ = null;
    this.update(0);
  }

  _populateChunk(chunk, k) {
    chunk.k = k;
    const chunkStartZ = k * CHUNK_LENGTH;
    const chunkCenterZ = chunkStartZ + CHUNK_LENGTH * 0.5;
    chunk.mesh.position.set(0, 0, chunkCenterZ);

    const hGrid = this._hGrid;
    const hStride = SEGS_X + 3;
    const hRows = SEGS_Z + 3;

    for (let gz = 0; gz < hRows; gz++) {
      const wz = chunkStartZ + (gz - 1) * STEP_Z;
      const rowOff = gz * hStride;
      for (let gx = 0; gx < hStride; gx++) {
        const wx = (gx - 1) * STEP_X - HALF_WIDTH;
        hGrid[rowOff + gx] = getTerrainHeight(wx, wz);
      }
    }

    const { position: pos, normal: nor, uv, color: col } = chunk.geo.attributes;
    const cols = SEGS_X + 1;
    let minY = Infinity;
    let maxY = -Infinity;

    for (let iy = 0; iy <= SEGS_Z; iy++) {
      const wz = chunkStartZ + iy * STEP_Z;
      const vCoord = -wz * 0.1 + 5.2;
      const trailX = getTrailCenterX(wz);
      const gz = iy + 1;
      const rowCurr = gz * hStride;
      const rowPrev = (gz - 1) * hStride;
      const rowNext = (gz + 1) * hStride;

      for (let ix = 0; ix <= SEGS_X; ix++) {
        const idx = iy * cols + ix;
        const gx = ix + 1;
        const wx = ix * STEP_X - HALF_WIDTH;
        const h = hGrid[rowCurr + gx];

        pos.setY(idx, h);
        if (h < minY) minY = h;
        if (h > maxY) maxY = h;

        const dHx = (hGrid[rowCurr + gx + 1] - hGrid[rowCurr + gx - 1]) * INV_2_STEP_X;
        const dHz = (hGrid[rowNext + gx] - hGrid[rowPrev + gx]) * INV_2_STEP_Z;
        const invLen = 1 / Math.hypot(dHx, 1, dHz);
        nor.setXYZ(idx, -dHx * invLen, invLen, -dHz * invLen);

        uv.setXY(idx, wx * 0.1 + 3.5, vCoord);

        const d = Math.abs(wx - trailX);
        const jInfo = getJunctionGroundInfo(wx, wz);
        const sInfo = getStartingAreaGroundInfo(wx, wz);
        const mainFade = (jInfo ? jInfo.mainTrailFade : 1.0) * (sInfo ? sInfo.trailFade : 1.0);
        let trail = (1.0 - THREE.MathUtils.smoothstep(d, 0.5, 2.2)) * mainFade;
        if (jInfo) {
          trail = Math.max(trail, jInfo.dirt);
        }
        const r = THREE.MathUtils.lerp(0.52, 0.34, trail);
        const gg = THREE.MathUtils.lerp(0.64, 0.32, trail);
        const b = THREE.MathUtils.lerp(0.56, 0.28, trail);
        col.setXYZ(idx, r, gg, b);
      }
    }

    pos.needsUpdate = true;
    nor.needsUpdate = true;
    uv.needsUpdate = true;
    col.needsUpdate = true;

    const halfL = CHUNK_LENGTH * 0.5;
    chunk.geo.boundingBox.min.set(-HALF_WIDTH, minY - 0.1, -halfL);
    chunk.geo.boundingBox.max.set(HALF_WIDTH, maxY + 0.1, halfL);
    chunk.geo.boundingBox.getBoundingSphere(chunk.geo.boundingSphere);
  }

  update(centerZ) {
    const centerK = Math.floor((centerZ - 3) / CHUNK_LENGTH);
    if (this.lastSnappedZ === centerK) return;
    this.lastSnappedZ = centerK;

    const minK = centerK - CHUNK_HALF_RADIUS;
    const maxK = centerK + CHUNK_HALF_RADIUS;

    const present = new Set();
    const recycleQueue = [];

    for (let i = 0; i < this.chunks.length; i++) {
      const ch = this.chunks[i];
      if (ch.k !== null && ch.k >= minK && ch.k <= maxK && !present.has(ch.k)) {
        present.add(ch.k);
      } else {
        recycleQueue.push(ch);
      }
    }

    let rqIdx = 0;
    for (let k = minK; k <= maxK; k++) {
      if (!present.has(k) && rqIdx < recycleQueue.length) {
        this._populateChunk(recycleQueue[rqIdx++], k);
      }
    }
  }

  syncTextureRepeats() {
    const g = this.textures;
    ['ground-map', 'ground-nor', 'ground-rough', 'ground-height'].forEach((k) => {
      const t = g[k];
      if (t) {
        t.repeat.set(1, 1);
        t.offset.set(0, 0);
      }
    });
  }

  setMood(mood) {
    if (!this.groundMat) return;
    if (mood && mood.wetness) {
      this.groundMat.roughness = 0.34;
      this.groundMat.color.setHex(0xc2cbc8);
    } else {
      this.groundMat.roughness = 0.88;
      this.groundMat.color.setHex(0xffffff);
    }
  }

  dispose() {
    for (const ch of this.chunks) {
      if (ch.geo) ch.geo.dispose();
    }
    this.chunks = [];
    if (this.groundGroup) {
      this.scene.remove(this.groundGroup);
      this.groundGroup = null;
    }
    if (this.groundMat) {
      this.groundMat.dispose();
      this.groundMat = null;
    }
    this.lastSnappedZ = null;
  }
}
