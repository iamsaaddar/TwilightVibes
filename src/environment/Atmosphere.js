import { MOOD_PRESETS } from '../config/moods.js';
import { getTrailCenterX } from './Trails.js';

const THREE = window.THREE;

export function createRainStreakTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 64, 64);

  ctx.save();
  ctx.translate(32, 32);
  ctx.rotate(-0.07);
  const grad = ctx.createLinearGradient(0, -28, 0, 28);
  grad.addColorStop(0.0, 'rgba(210,226,232,0)');
  grad.addColorStop(0.22, 'rgba(216,232,238,0.45)');
  grad.addColorStop(0.55, 'rgba(228,240,245,0.92)');
  grad.addColorStop(0.88, 'rgba(216,232,238,0.5)');
  grad.addColorStop(1.0, 'rgba(210,226,232,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(-1.5, -28, 3.0, 56);
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  return tex;
}

export function createRainSystem({
  count = 1850,
  spanX = 32,
  spanY = 14,
  spanZ = 44,
  size = 0.25,
  opacity = 0.50,
  initialIntensity = 0
} = {}) {
  const tex = createRainStreakTexture();
  const geo = new THREE.BufferGeometry();
  const positions = new Float32Array(count * 3);
  const speeds = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    const i3 = i * 3;
    positions[i3] = (Math.random() - 0.5) * spanX;
    positions[i3 + 1] = Math.random() * spanY;
    positions[i3 + 2] = (Math.random() - 0.5) * spanZ;
    speeds[i] = 10.8 + Math.random() * 4.2;
  }

  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.computeBoundingSphere();

  const mat = new THREE.PointsMaterial({
    map: tex,
    color: 0xc4d8de,
    size,
    transparent: true,
    opacity: opacity * initialIntensity,
    depthWrite: false,
    blending: THREE.NormalBlending
  });

  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.visible = initialIntensity > 0;

  return {
    points,
    geo,
    mat,
    tex,
    count,
    spanX,
    spanY,
    spanZ,
    speeds,
    baseOpacity: opacity
  };
}

export function updateRainSystem(rain, playerPos, dt, highDetail = true) {
  if (!rain || !rain.points || !rain.points.visible) return;
  const activeCount = highDetail ? rain.count : Math.floor(rain.count * 0.58);
  if (typeof rain.geo.setDrawRange === 'function') {
    rain.geo.setDrawRange(0, activeCount);
  }

  const posAttr = rain.geo.attributes.position;
  const arr = posAttr.array;
  const speeds = rain.speeds;
  const stepDt = Math.min(Math.max(dt || 0.016, 0.001), 0.05);
  const halfX = rain.spanX * 0.5;
  const halfZ = rain.spanZ * 0.5;
  const px = playerPos.x || 0;
  const pyBase = (playerPos.y || 0) - 2.2;
  const pz = playerPos.z || 0;
  const minX = px - halfX;
  const maxX = px + halfX;
  const minZ = pz - halfZ;
  const maxZ = pz + halfZ;
  const driftX = stepDt * 1.15;

  rain.points.position.set(0, pyBase, 0);

  for (let i = 0; i < activeCount; i++) {
    const i3 = i * 3;
    let rx = arr[i3] + driftX;
    let ry = arr[i3 + 1] - speeds[i] * stepDt;
    let rz = arr[i3 + 2];

    if (rx > maxX) {
      rx = rx - rain.spanX > maxX ? px + (Math.random() - 0.5) * rain.spanX : rx - rain.spanX;
    } else if (rx < minX) {
      rx = rx + rain.spanX < minX ? px + (Math.random() - 0.5) * rain.spanX : rx + rain.spanX;
    }

    if (ry < 0) ry += rain.spanY;

    if (rz > maxZ) {
      rz = rz - rain.spanZ > maxZ ? pz + (Math.random() - 0.5) * rain.spanZ : rz - rain.spanZ;
    } else if (rz < minZ) {
      rz = rz + rain.spanZ < minZ ? pz + (Math.random() - 0.5) * rain.spanZ : rz + rain.spanZ;
    }

    arr[i3] = rx;
    arr[i3 + 1] = ry;
    arr[i3 + 2] = rz;
  }

  posAttr.needsUpdate = true;
}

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
    this.rain = null;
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
    const rainInt = moodCfg.rainIntensity || 0;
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
      const baseY = 0.85 + Math.random() * 2.5;
      m.position.set(x, baseY - (rainInt > 0 ? 0.45 : 0), z);
      const sx = 0.9 + Math.random() * 0.78;
      const sy = 0.8 + Math.random() * 0.68;
      m.scale.set(sx, sy, 1);
      m.userData = { baseX: x, baseY, phase: Math.random() * Math.PI * 2, sideSign: side };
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
        opacity: rainInt > 0 ? 0.34 : 0.24,
        depthWrite: false
      })
    );
    this.scene.add(this.drizzlePoints);

    this.rain = createRainSystem({
      count: 1850,
      spanX: 32,
      spanY: 14,
      spanZ: 44,
      size: 0.25,
      opacity: 0.50,
      initialIntensity: rainInt
    });
    this.scene.add(this.rain.points);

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
    if (!mood) return;
    const rainInt = mood.rainIntensity || 0;
    if (this.mistMat) {
      this.mistMat.opacity = mood.mistOpacity;
      if (this.mistMat.color) {
        this.mistMat.color.setHex(mood.mistColor ?? 0xffffff);
      }
    }
    const groundDrop = rainInt > 0 ? 0.45 : 0;
    for (const m of this.mistPlanes) {
      if (m.userData && m.userData.baseY !== undefined) {
        m.position.y = m.userData.baseY - groundDrop;
      }
    }
    if (this.drizzlePoints && this.drizzlePoints.material) {
      this.drizzlePoints.material.opacity = rainInt > 0 ? 0.34 : 0.24;
    }
    if (this.rain) {
      this.rain.points.visible = rainInt > 0;
      this.rain.mat.opacity = this.rain.baseOpacity * rainInt;
    }
  }

  update(playerPos, cameraPos, dt, elapsed, highDetail = true) {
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

    updateRainSystem(this.rain, playerPos, dt, highDetail);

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
    if (this.rain) {
      this.scene.remove(this.rain.points);
      this.rain.geo.dispose();
      this.rain.mat.dispose();
      this.rain.tex.dispose();
      this.rain = null;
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
