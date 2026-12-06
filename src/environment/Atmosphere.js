import { MOOD_PRESETS } from '../config/moods.js';
import { getTrailCenterX } from './Trails.js';

const THREE = window.THREE;

export class Atmosphere {
  constructor(scene, initialMood) {
    this.scene = scene;
    this.initialMood = initialMood;
    this.mistMat = null;
    this.mistPlanes = [];
    this._mistTex = null;
    this._mistGeo = null;
    this.drizzlePoints = null;
    this.motePoints = null;
  }

  build() {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    const ctx = canvas.getContext('2d');
    const h = 128;
    const grad = ctx.createRadialGradient(h, h, 10, h, h, h);
    grad.addColorStop(0, 'rgba(190,212,225,0.22)');
    grad.addColorStop(0.45, 'rgba(160,188,205,0.10)');
    grad.addColorStop(1, 'rgba(130,160,180,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
    const mistTex = new THREE.CanvasTexture(canvas);
    this._mistTex = mistTex;

    this.mistMat = new THREE.MeshBasicMaterial({
      map: mistTex,
      transparent: true,
      opacity: MOOD_PRESETS[this.initialMood].mistOpacity,
      depthWrite: false,
      blending: THREE.NormalBlending
    });
    this.mistPlanes = [];
    const mg = new THREE.PlaneGeometry(20, 9);
    this._mistGeo = mg;
    for (let i = 0; i < 36; i++) {
      const m = new THREE.Mesh(mg, this.mistMat);
      const z = -44 + (i / 36) * 86;
      const x = getTrailCenterX(z) + (Math.random() - 0.5) * 24;
      m.position.set(x, 1.2 + Math.random() * 2.4, z);
      m.userData = { baseX: x, phase: Math.random() * Math.PI * 2 };
      this.scene.add(m);
      this.mistPlanes.push(m);
    }

    const pCount = 540;
    const pGeo = new THREE.BufferGeometry();
    const pPos = new Float32Array(pCount * 3);
    for (let i = 0; i < pCount; i++) {
      pPos[i * 3] = (Math.random() - 0.5) * 34;
      pPos[i * 3 + 1] = Math.random() * 12;
      pPos[i * 3 + 2] = (Math.random() - 0.5) * 56;
    }
    pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
    pGeo.computeBoundingSphere();
    this.drizzlePoints = new THREE.Points(
      pGeo,
      new THREE.PointsMaterial({
        color: 0xa8c7d8,
        size: 0.05,
        transparent: true,
        opacity: 0.3,
        depthWrite: false
      })
    );
    this.scene.add(this.drizzlePoints);

    const mCount = 180;
    const mGeo = new THREE.BufferGeometry();
    const mPos = new Float32Array(mCount * 3);
    for (let i = 0; i < mCount; i++) {
      mPos[i * 3] = (Math.random() - 0.5) * 26;
      mPos[i * 3 + 1] = 0.5 + Math.random() * 7;
      mPos[i * 3 + 2] = (Math.random() - 0.5) * 40;
    }
    mGeo.setAttribute('position', new THREE.BufferAttribute(mPos, 3));
    mGeo.computeBoundingSphere();
    this.motePoints = new THREE.Points(
      mGeo,
      new THREE.PointsMaterial({
        color: 0xffe8c0,
        size: 0.07,
        transparent: true,
        opacity: 0.16,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );
    this.scene.add(this.motePoints);
  }

  setMistOpacity(opacity) {
    if (this.mistMat) {
      this.mistMat.opacity = opacity;
    }
  }

  update(playerPos, cameraPos, dt, elapsed) {
    const mistSpan = 86;
    const mistBack = playerPos.z + 42;
    const mistFront = playerPos.z - 44;
    for (const m of this.mistPlanes) {
      if (m.position.z > mistBack || m.position.z < mistFront) {
        while (m.position.z > mistBack) m.position.z -= mistSpan;
        while (m.position.z < mistFront) m.position.z += mistSpan;
        m.userData.baseX = getTrailCenterX(m.position.z) + (Math.random() - 0.5) * 24;
      }
      m.position.x = m.userData.baseX + Math.sin(elapsed * 0.25 + m.userData.phase) * 2.0;
      m.lookAt(cameraPos);
    }

    const pa = this.drizzlePoints.geometry.attributes.position;
    const drizzleFront = playerPos.z - 28;
    const drizzleBack = playerPos.z + 28;
    for (let i = 0; i < pa.count; i++) {
      let py = pa.getY(i) - dt * 2.6;
      let pz = pa.getZ(i);
      if (py < 0) py = 12;
      while (pz > drizzleBack) pz -= 56;
      while (pz < drizzleFront) pz += 56;
      pa.setY(i, py);
      pa.setZ(i, pz);
    }
    this.drizzlePoints.position.x = playerPos.x;
    pa.needsUpdate = true;
    if (this.drizzlePoints.geometry.boundingSphere) {
      this.drizzlePoints.geometry.boundingSphere.center.set(0, 6, playerPos.z);
      this.drizzlePoints.geometry.boundingSphere.radius = 35;
    }

    const ma = this.motePoints.geometry.attributes.position;
    const moteFront = playerPos.z - 20;
    const moteBack = playerPos.z + 20;
    for (let i = 0; i < ma.count; i++) {
      let mx = ma.getX(i), my = ma.getY(i), mz = ma.getZ(i);
      mx += Math.sin(elapsed * 0.4 + i) * dt * 0.06;
      my += Math.cos(elapsed * 0.3 + i * 1.7) * dt * 0.04;
      mz += Math.cos(elapsed * 0.35 + i * 0.9) * dt * 0.05;
      if (mx > 13) mx -= 26;
      if (mx < -13) mx += 26;
      if (my < 0.3) my = 7;
      if (my > 8) my = 0.5;
      while (mz > moteBack) mz -= 40;
      while (mz < moteFront) mz += 40;
      ma.setXYZ(i, mx, my, mz);
    }
    this.motePoints.position.x = playerPos.x;
    ma.needsUpdate = true;
    if (this.motePoints.geometry.boundingSphere) {
      this.motePoints.geometry.boundingSphere.center.set(0, 4, playerPos.z);
      this.motePoints.geometry.boundingSphere.radius = 26;
    }
  }

  dispose() {
    for (const m of this.mistPlanes) {
      this.scene.remove(m);
    }
    this.mistPlanes = [];
    if (this._mistGeo) {
      this._mistGeo.dispose();
      this._mistGeo = null;
    }
    if (this.mistMat) {
      this.mistMat.dispose();
      this.mistMat = null;
    }
    if (this._mistTex) {
      this._mistTex.dispose();
      this._mistTex = null;
    }
    for (const pts of [this.drizzlePoints, this.motePoints]) {
      if (!pts) continue;
      this.scene.remove(pts);
      if (pts.geometry) pts.geometry.dispose();
      if (pts.material) pts.material.dispose();
    }
    this.drizzlePoints = null;
    this.motePoints = null;
  }
}
