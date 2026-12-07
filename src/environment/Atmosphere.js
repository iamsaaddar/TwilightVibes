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
    const grad = ctx.createRadialGradient(h, h, 4, h, h, h * 0.9);
    grad.addColorStop(0, 'rgba(182,199,197,0.26)');
    grad.addColorStop(0.32, 'rgba(162,182,180,0.14)');
    grad.addColorStop(0.65, 'rgba(136,156,156,0.045)');
    grad.addColorStop(1, 'rgba(116,136,136,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
    const mistTex = new THREE.CanvasTexture(canvas);
    this._mistTex = mistTex;

    const moodCfg = MOOD_PRESETS[this.initialMood];
    this.mistMat = new THREE.MeshBasicMaterial({
      map: mistTex,
      color: moodCfg.mistColor ?? 0xffffff,
      transparent: true,
      opacity: moodCfg.mistOpacity,
      depthWrite: false,
      blending: THREE.NormalBlending,
      fog: true
    });
    this.mistPlanes = [];
    const mg = new THREE.PlaneGeometry(20, 8.6);
    this._mistGeo = mg;
    for (let i = 0; i < 44; i++) {
      const m = new THREE.Mesh(mg, this.mistMat);
      const z = -44 + (i / 44) * 86 + (Math.random() - 0.5) * 2.2;
      // Offset unevenly into the flanking woodland and background so trees blur softly while the path stays clear
      const side = (i % 2 === 0 ? 1 : -1) * (i % 5 === 0 ? 0.55 : 1);
      const lateral = side * (3.2 + Math.random() * 13.5);
      const x = getTrailCenterX(z) + lateral;
      m.position.set(x, 0.85 + Math.random() * 2.5, z);
      const sx = 0.9 + Math.random() * 0.78;
      const sy = 0.8 + Math.random() * 0.68;
      m.scale.set(sx, sy, 1);
      m.userData = { baseX: x, phase: Math.random() * Math.PI * 2, sideSign: side };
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
        color: 0xb2c4c6,
        size: 0.048,
        transparent: true,
        opacity: 0.24,
        depthWrite: false
      })
    );
    this.scene.add(this.drizzlePoints);

    const mCount = 140;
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
        color: 0xcfdad6,
        size: 0.055,
        transparent: true,
        opacity: 0.11,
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

  setMood(mood) {
    if (!this.mistMat || !mood) return;
    this.mistMat.opacity = mood.mistOpacity;
    if (this.mistMat.color) {
      this.mistMat.color.setHex(mood.mistColor ?? 0xffffff);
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
        const side = m.userData.sideSign || 1;
        m.userData.baseX = getTrailCenterX(m.position.z) + side * (2.8 + Math.random() * 11.5);
      }
      m.position.x = m.userData.baseX + Math.sin(elapsed * 0.2 + m.userData.phase) * 1.6;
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
