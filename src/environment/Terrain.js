import { getJunctionGroundInfo, getStartingAreaGroundInfo } from './forest/ForestRoutes.js';
import { getTrailCenterX } from './Trails.js';

const THREE = window.THREE;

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
    this.groundMesh = null;
    this.lastSnappedZ = null;
  }

  build() {
    const g = this.textures;
    const width = 70;
    const length = 104;
    const segsX = 80;
    const segsZ = 104;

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

    const geo = new THREE.PlaneGeometry(width, length, segsX, segsZ);
    geo.rotateX(-Math.PI / 2);

    this.groundMesh = new THREE.Mesh(geo, this.groundMat);
    this.groundMesh.receiveShadow = true;
    this.scene.add(this.groundMesh);
    this.lastSnappedZ = null;
    this.update(0);
  }

  update(centerZ) {
    const snapped = Math.floor(centerZ / 2) * 2;
    if (this.lastSnappedZ === snapped) return;
    this.lastSnappedZ = snapped;

    const meshZ = snapped - 3;
    const snappedX = getTrailCenterX(snapped);
    this.groundMesh.position.z = meshZ;
    this.groundMesh.position.x = snappedX;

    const offX = snappedX * 0.1;
    const offY = -meshZ * 0.1;
    ['ground-map', 'ground-nor', 'ground-rough', 'ground-height'].forEach(k => {
      const t = this.textures[k];
      if (t) {
        t.offset.x = offX;
        t.offset.y = offY;
      }
    });

    const pos = this.groundMesh.geometry.attributes.position;
    let col = this.groundMesh.geometry.attributes.color;
    if (!col) {
      col = new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3);
      this.groundMesh.geometry.setAttribute('color', col);
    }
    for (let i = 0; i < pos.count; i++) {
      const lx = pos.getX(i);
      const lz = pos.getZ(i);
      const wz = lz + meshZ;
      const wx = lx + snappedX;
      pos.setY(i, getTerrainHeight(wx, wz));

      const trailX = getTrailCenterX(wz);
      const d = Math.abs(wx - trailX);
      const jInfo = getJunctionGroundInfo(wx, wz);
      const sInfo = getStartingAreaGroundInfo(wx, wz);
      const mainFade = (jInfo ? jInfo.mainTrailFade : 1.0) * (sInfo ? sInfo.trailFade : 1.0);
      let trail = (1.0 - THREE.MathUtils.smoothstep(d, 0.5, 2.2)) * mainFade;
      if (jInfo) {
        trail = Math.max(trail, jInfo.dirt);
      }
      const r  = THREE.MathUtils.lerp(0.52, 0.34, trail);
      const gg = THREE.MathUtils.lerp(0.64, 0.32, trail);
      const b  = THREE.MathUtils.lerp(0.56, 0.28, trail);
      col.setXYZ(i, r, gg, b);
    }
    pos.needsUpdate = true;
    col.needsUpdate = true;
    this.groundMesh.geometry.computeVertexNormals();
  }

  syncTextureRepeats() {
    const g = this.textures;
    const repeatX = 70 * 0.1;
    const repeatY = 104 * 0.1;
    ['ground-map', 'ground-nor', 'ground-rough', 'ground-height'].forEach((k) => {
      const t = g[k];
      if (t) {
        t.repeat.set(repeatX, repeatY);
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
    if (this.groundMesh) {
      this.scene.remove(this.groundMesh);
      if (this.groundMesh.geometry) this.groundMesh.geometry.dispose();
      this.groundMesh = null;
    }
    if (this.groundMat) {
      this.groundMat.dispose();
      this.groundMat = null;
    }
    this.lastSnappedZ = null;
  }
}
