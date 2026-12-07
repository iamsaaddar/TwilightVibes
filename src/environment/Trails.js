import { isForkNearJunction, isForkNearStart, JUNCTION_Z, START_TRAIL_END_Z } from './forest/ForestRoutes.js';

const THREE = window.THREE;

export function getTrailCenterX(z) {
  const PI2 = Math.PI * 2;
  return Math.sin(z * (PI2 / 600)) * 6.5
       + Math.cos(z * (PI2 / 400)) * 4.2
       + Math.sin(z * (PI2 / 200)) * 2.6;
}

export class Trails {
  constructor(scene, renderer, textures, getTerrainHeightFn) {
    this.scene = scene;
    this.renderer = renderer;
    this.textures = textures;
    this.getTerrainHeight = getTerrainHeightFn;
    this.trailTexture = null;
    this.trailMat = null;
    this.trailGeo = null;
    this.trailMesh = null;
    this.lastTrailBuildZ = null;
  }

  build() {
    this.trailTexture = this.createTrailTexture();
    this.trailTexture.wrapS = THREE.ClampToEdgeWrapping;
    this.trailTexture.wrapT = THREE.RepeatWrapping;
    this.trailTexture.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    this.trailTexture.encoding = THREE.sRGBEncoding;

    this.trailMat = new THREE.MeshStandardMaterial({
      map: this.trailTexture,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      roughness: 0.95,
      metalness: 0.0,
      side: THREE.DoubleSide
    });

    this.trailGeo = new THREE.BufferGeometry();
    this.trailMesh = new THREE.Mesh(this.trailGeo, this.trailMat);
    this.trailMesh.receiveShadow = true;
    this.trailMesh.frustumCulled = false;
    this.scene.add(this.trailMesh);

    this.lastTrailBuildZ = null;
  }

  createTrailTexture() {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');

    const img = this.textures['ground-map'] && this.textures['ground-map'].image;
    if (img && img.width > 0) {
      ctx.drawImage(img, 0, 0, size, size);
    } else {
      ctx.fillStyle = '#3a2e22';
      ctx.fillRect(0, 0, size, size);
    }

    for (let i = 0; i < 90; i++) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      const r = 4 + Math.random() * 18;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `rgba(20,12,6,${0.12 + Math.random() * 0.2})`);
      g.addColorStop(1, 'rgba(20,12,6,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.globalCompositeOperation = 'destination-in';
    const grad = ctx.createLinearGradient(0, 0, size, 0);
    grad.addColorStop(0.00, 'rgba(255,255,255,0)');
    grad.addColorStop(0.18, 'rgba(255,255,255,0.55)');
    grad.addColorStop(0.42, 'rgba(255,255,255,0.95)');
    grad.addColorStop(0.58, 'rgba(255,255,255,0.95)');
    grad.addColorStop(0.82, 'rgba(255,255,255,0.55)');
    grad.addColorStop(1.00, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    ctx.globalCompositeOperation = 'source-over';

    return new THREE.CanvasTexture(canvas);
  }

  update(centerZ) {
    if (this.lastTrailBuildZ !== null && Math.abs(centerZ - this.lastTrailBuildZ) < 4) return;
    this.lastTrailBuildZ = centerZ;

    const halfLen = 90;
    const segs = 180;
    const mainWidth = 3.1;

    const positions = [];
    const uvs = [];
    const indices = [];
    let offset = 0;

    const zStart = Math.min(centerZ + halfLen, START_TRAIL_END_Z);
    const zEnd = Math.max(centerZ - halfLen, JUNCTION_Z + 1.8);
    if (zStart > zEnd + 0.5) {
      const mainSegs = Math.max(12, Math.round(segs * (zStart - zEnd) / (halfLen * 2)));
      this.addTrailSegment(
        positions,
        uvs,
        indices,
        offset,
        zStart,
        zEnd,
        z => getTrailCenterX(z),
        () => mainWidth,
        mainSegs
      );
      offset += (mainSegs + 1) * 2;
    }

    const forks = this.getForksInRange(centerZ - halfLen, centerZ + halfLen);
    for (const f of forks) {
      if (isForkNearJunction(f.zStart, f.zEnd) || isForkNearStart(f.zStart, f.zEnd)) continue;
      const fSegs = Math.max(18, Math.floor(segs * (f.zEnd - f.zStart) / (halfLen * 2)));
      const len = f.zEnd - f.zStart;
      this.addTrailSegment(
        positions,
        uvs,
        indices,
        offset,
        f.zStart,
        f.zEnd,
        z => getTrailCenterX(z) + f.side * (Math.sin(Math.PI * (z - f.zStart) / len) * f.amplitude + Math.sin(z * 0.12 + f.phase) * 1.5),
        (z, t) => f.width * (0.62 + 0.38 * Math.sin(Math.PI * t)),
        fSegs
      );
      offset += (fSegs + 1) * 2;
    }

    if (positions.length === 0) {
      this.trailMesh.visible = false;
      return;
    }
    this.trailMesh.visible = true;
    this.trailGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    this.trailGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    this.trailGeo.setIndex(indices);
    this.trailGeo.computeVertexNormals();
  }

  addTrailSegment(positions, uvs, indices, vertexOffset, zStart, zEnd, xFn, widthFn, segments) {
    const dZ = 0.1;
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const z = zStart + (zEnd - zStart) * t;
      const x = xFn(z);
      const width = widthFn(z, t);
      const halfW = width * 0.5;

      const xNext = xFn(z + dZ);
      const dxdz = (xNext - x) / dZ;
      const len = Math.hypot(1, dxdz);
      const nx = 1 / len;
      const nz = -dxdz / len;

      const lx = x + nx * halfW;
      const lz = z + nz * halfW;
      const ly = this.getTerrainHeight(lx, lz) + 0.06;

      const rx = x - nx * halfW;
      const rz = z - nz * halfW;
      const ry = this.getTerrainHeight(rx, rz) + 0.06;

      positions.push(lx, ly, lz, rx, ry, rz);

      const v = z / 2.5;
      uvs.push(0, v, 1, v);

      if (i > 0) {
        const a = vertexOffset + (i - 1) * 2;
        indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
  }

  getForksInRange(zMin, zMax) {
    const forks = [];
    const spacing = 34;
    const kStart = Math.floor(zMin / spacing) - 1;
    const kEnd = Math.ceil(zMax / spacing) + 1;

    for (let k = kStart; k <= kEnd; k++) {
      const zPos = k * spacing;
      const r1 = (Math.sin(k * 12.9898) * 43758.5453) % 1;
      const r2 = (Math.sin(k * 78.233) * 43758.5453) % 1;
      const r3 = (Math.sin(k * 43.332) * 43758.5453) % 1;
      const rand1 = (r1 + 1) % 1;
      const rand2 = (r2 + 1) % 1;
      const rand3 = (r3 + 1) % 1;

      if (rand1 < 0.30) continue;

      const length = 22 + rand2 * 18;
      const amplitude = 5.0 + rand3 * 5.5;
      const side = rand1 > 0.7 ? 1 : -1;
      const width = 2.2 + rand3 * 1.1;

      forks.push({
        zStart: zPos - length / 2,
        zEnd: zPos + length / 2,
        side,
        amplitude,
        width,
        phase: k * 0.9
      });
    }
    return forks;
  }

  setMood(mood) {
    if (!this.trailMat) return;
    if (mood && mood.wetness) {
      this.trailMat.roughness = 0.28;
      this.trailMat.color.setHex(0xb0bab6);
    } else {
      this.trailMat.roughness = 0.95;
      this.trailMat.color.setHex(0xffffff);
    }
  }

  dispose() {
    if (this.trailMesh) {
      this.scene.remove(this.trailMesh);
      this.trailMesh = null;
    }
    if (this.trailGeo) {
      this.trailGeo.dispose();
      this.trailGeo = null;
    }
    if (this.trailMat) {
      this.trailMat.dispose();
      this.trailMat = null;
    }
    if (this.trailTexture) {
      this.trailTexture.dispose();
      this.trailTexture = null;
    }
    this.lastTrailBuildZ = null;
  }
}
