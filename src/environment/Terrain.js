import { getTrailCenterX } from './Trails.js';

const THREE = window.THREE;

export function getTerrainHeight(x, z) {
  const tx = getTrailCenterX(z);
  const d = Math.abs(x - tx);
  const blend = THREE.MathUtils.smoothstep(d, 1.1, 4.8);
  const u = Math.sin(x * 0.14) * Math.cos(z * 0.11) * 0.65 + Math.sin(x * 0.35 + z * 0.25) * 0.22;
  const groove = (1.0 - THREE.MathUtils.smoothstep(d, 0.0, 1.5)) * -0.08;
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
    const width = 190;
    const length = 220;
    const segsX = 88;
    const segsZ = 110;

    const repeatX = width * 0.1;
    const repeatY = length * 0.1;
    g['ground-map'].repeat.set(repeatX, repeatY);
    g['ground-nor'].repeat.set(repeatX, repeatY);
    g['ground-rough'].repeat.set(repeatX, repeatY);
    g['ground-height'].repeat.set(repeatX, repeatY);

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

    // Concentrate horizontal resolution near the trail while covering ±95m smoothly
    const halfW = width * 0.5;
    const pos = geo.attributes.position;
    const uv = geo.attributes.uv;
    for (let i = 0; i < pos.count; i++) {
      const rawX = pos.getX(i);
      const u = rawX / halfW; // [-1, 1]
      const sign = u < 0 ? -1 : 1;
      const au = Math.abs(u);
      const warpedX = sign * halfW * (0.28 * au + 0.72 * Math.pow(au, 2.4));
      const lz = pos.getZ(i);
      pos.setX(i, warpedX);
      uv.setXY(i, warpedX / width + 0.5, -lz / length + 0.5);
    }
    pos.needsUpdate = true;
    uv.needsUpdate = true;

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

    const meshZ = snapped - 20;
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
      const trail = 1.0 - THREE.MathUtils.smoothstep(d, 0.5, 2.2);
      const outerFade = THREE.MathUtils.lerp(1.0, 0.42, THREE.MathUtils.smoothstep(d, 18, 58));
      const r  = THREE.MathUtils.lerp(0.52 * outerFade, 0.34, trail);
      const gg = THREE.MathUtils.lerp(0.64 * outerFade, 0.32, trail);
      const b  = THREE.MathUtils.lerp(0.56 * outerFade, 0.28, trail);
      col.setXYZ(i, r, gg, b);
    }
    pos.needsUpdate = true;
    col.needsUpdate = true;
    this.groundMesh.geometry.computeVertexNormals();
  }
}
