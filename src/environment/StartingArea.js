import { MOOD_PRESETS } from '../config/moods.js';
import { SIMULATION_DEFAULTS } from '../config/settings.js';
import {
  minClearanceFromStartingArea,
  START_BACK_LIMIT_Z,
  START_SIGN_POST_HALF_SPAN,
  START_SIGN_POSTS,
  START_SIGN_X,
  START_SIGN_YAW,
  START_SIGN_Z,
  START_TRAIL_END_Z,
  START_X,
  START_Z
} from './forest/ForestRoutes.js';
import { getTerrainHeight } from './Terrain.js';
import { getTrailCenterX } from './Trails.js';
import { createCrossCardGeometry } from './Vegetation.js';

const THREE = window.THREE;

function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createSeededRandom(seed = 200811) {
  return mulberry32(seed);
}

function fillRoundRect(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
  ctx.fill();
}

function createUnderstoryBushGeometry() {
  const pos = [];
  const nor = [];
  const uv = [];
  const quads = 5;
  for (let q = 0; q < quads; q++) {
    const ang = (q / quads) * Math.PI * 2 + 0.3;
    const tilt = q < 3 ? 0.38 : 0.82;
    const w = q < 3 ? 1.55 : 1.7;
    const h = q < 3 ? 1.35 : 1.1;
    const plane = new THREE.PlaneGeometry(w, h, 1, 1);
    plane.translate(0, h * 0.45, 0);
    const p = plane.attributes.position;
    const cosT = Math.cos(tilt);
    const sinT = Math.sin(tilt);
    const cosA = Math.cos(ang);
    const sinA = Math.sin(ang);
    for (let i = 0; i < p.count; i++) {
      const lx = p.getX(i);
      const ly = p.getY(i);
      const ty = ly * cosT;
      const tz = ly * sinT + 0.06;
      p.setXYZ(i, lx * cosA - tz * sinA, ty - 0.04, lx * sinA + tz * cosA);
    }
    const u = plane.attributes.uv;
    if (q % 2 === 1) {
      for (let i = 0; i < u.array.length; i += 2) u.array[i] = 1 - u.array[i];
    }
    plane.computeVertexNormals();
    const np = plane.toNonIndexed();
    pos.push(...np.attributes.position.array);
    nor.push(...np.attributes.normal.array);
    uv.push(...np.attributes.uv.array);
    plane.dispose();
    np.dispose();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeBoundingSphere();
  return g;
}

function createFernClumpGeometry() {
  const pos = [];
  const nor = [];
  const uv = [];
  const quads = 3;
  const size = 1.32;
  for (let q = 0; q < quads; q++) {
    const ang = (q / quads) * Math.PI * 2;
    const p = new THREE.PlaneGeometry(size, size, 1, 1);
    p.translate(0, size * 0.48, 0);
    const arr = p.attributes.position;
    for (let i = 0; i < arr.count; i++) {
      const x = arr.getX(i);
      const y = arr.getY(i);
      const z = arr.getZ(i);
      const ty = y * Math.cos(0.2);
      const tz = y * Math.sin(0.2) + z;
      arr.setXYZ(i, x * Math.cos(ang) - tz * Math.sin(ang), ty, x * Math.sin(ang) + tz * Math.cos(ang));
    }
    p.computeVertexNormals();
    const n = p.toNonIndexed();
    pos.push(...n.attributes.position.array);
    nor.push(...n.attributes.normal.array);
    uv.push(...n.attributes.uv.array);
    p.dispose();
    n.dispose();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeBoundingSphere();
  return g;
}

function createBoulderGeometry() {
  const geo = new THREE.IcosahedronGeometry(0.54, 1);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const len = Math.hypot(vx, vy, vz) || 1;
    const nx = vx / len;
    const ny = vy / len;
    const nz = vz / len;
    const ridge = Math.sin(nx * 4.9 + ny * 2.8) * Math.cos(nz * 4.1 - nx * 2.5) * 0.17;
    const bump = Math.sin(nx * 7.8 - nz * 6.1) * 0.06;
    const radial = 1.0 + ridge + bump;
    let py = vy * radial * 0.62;
    if (py < -0.2) py = -0.2 + (py + 0.2) * 0.25;
    pos.setXYZ(i, vx * radial, py, vz * radial);
  }
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/* ============================================================
   PROCEDURAL WOOD & POST TEXTURES (from prototype model)
   ============================================================ */
function makeWoodTexture(baseColor, darkColor, seed, anisotropy = 8) {
  const S = 512;
  const H = 128;
  const cv = document.createElement('canvas');
  cv.width = S;
  cv.height = H;
  const ctx = cv.getContext('2d');
  const rnd = mulberry32(seed);

  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, S, H);

  for (let i = 0; i < 60; i++) {
    const x = rnd() * S;
    const y = rnd() * H;
    const w = 20 + rnd() * 90;
    const h = 8 + rnd() * 30;
    ctx.fillStyle = darkColor;
    ctx.globalAlpha = 0.10 + rnd() * 0.18;
    ctx.beginPath();
    ctx.ellipse(x, y, w * 0.5, h * 0.5, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  for (let i = 0; i < 340; i++) {
    const y = rnd() * H;
    const len = 30 + rnd() * 300;
    const x = rnd() * S - 100;
    const v = rnd();
    ctx.strokeStyle = `rgba(${v < 0.6 ? '0,0,0' : '255,255,255'},${0.03 + rnd() * 0.14})`;
    ctx.lineWidth = 0.4 + rnd() * 1.6;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + len, y + (rnd() - 0.5) * 2.5);
    ctx.stroke();
  }

  for (let i = 0; i < 4; i++) {
    const x = rnd() * S;
    const y = rnd() * H;
    const r = 2 + rnd() * 4;
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 1;
    for (let k = 0; k < 3; k++) {
      ctx.beginPath();
      ctx.ellipse(x, y, r * (1 + k * 0.6), r * 0.5 * (1 + k * 0.6), 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  const img = ctx.getImageData(0, 0, S, H);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (rnd() - 0.5) * 16;
    d[i] += n;
    d[i + 1] += n * 0.9;
    d[i + 2] += n * 0.85;
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.encoding = THREE.sRGBEncoding;
  tex.anisotropy = anisotropy;
  return tex;
}

function makePostTexture(anisotropy = 8) {
  const S = 256;
  const H = 512;
  const cv = document.createElement('canvas');
  cv.width = S;
  cv.height = H;
  const ctx = cv.getContext('2d');
  const rnd = mulberry32(99173);

  ctx.fillStyle = '#74634e';
  ctx.fillRect(0, 0, S, H);

  for (let i = 0; i < 500; i++) {
    const x = rnd() * S;
    const y = rnd() * H;
    const len = 8 + rnd() * 90;
    const v = rnd();
    const dark = v < 0.55;
    const r = dark ? 38 + v * 25 : 118 + v * 48;
    const g = dark ? 30 + v * 20 : 102 + v * 42;
    const b = dark ? 22 + v * 15 : 82 + v * 34;
    ctx.strokeStyle = `rgba(${r | 0},${g | 0},${b | 0},${0.07 + rnd() * 0.20})`;
    ctx.lineWidth = 0.5 + rnd() * 1.8;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (rnd() - 0.5) * 3, y + len);
    ctx.stroke();
  }

  for (let i = 0; i < 30; i++) {
    const x = rnd() * S;
    const y = rnd() * H;
    ctx.fillStyle = `rgba(162,158,144,${0.06 + rnd() * 0.11})`;
    ctx.beginPath();
    ctx.ellipse(x, y, 10 + rnd() * 40, 20 + rnd() * 80, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.encoding = THREE.sRGBEncoding;
  tex.anisotropy = anisotropy;
  return tex;
}

/* ============================================================
   TEXT & EMBLEM TEXTURES (from prototype model)
   ============================================================ */
const TEXT_COLOR = '#f4faf7';

function makeLineTexture(text, fontSize = 110, letterSpacing = 8, anisotropy = 8) {
  const cv = document.createElement('canvas');
  const ctx = cv.getContext('2d');
  const font = `900 ${fontSize}px "Arial Narrow", "Impact", sans-serif`;

  ctx.font = font;
  const chars = text.split('');
  const widths = chars.map(ch => ctx.measureText(ch).width);
  const total = widths.reduce((a, b) => a + b, 0) + letterSpacing * (chars.length - 1);

  cv.width = Math.max(64, Math.ceil(total) + 60);
  cv.height = Math.ceil(fontSize * 1.45);

  ctx.font = font;
  ctx.fillStyle = TEXT_COLOR;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';

  let x = 30;
  const y = cv.height * 0.54;
  for (let i = 0; i < chars.length; i++) {
    ctx.fillText(chars[i], x, y);
    x += widths[i] + letterSpacing;
  }

  const tex = new THREE.CanvasTexture(cv);
  tex.encoding = THREE.sRGBEncoding;
  tex.anisotropy = anisotropy;
  return { texture: tex, aspect: cv.width / cv.height };
}

function makeLetterTexture(letter, fontSize = 110, anisotropy = 8) {
  const cv = document.createElement('canvas');
  const ctx = cv.getContext('2d');
  const font = `900 ${fontSize}px "Arial Narrow", "Impact", sans-serif`;

  ctx.font = font;
  const w = ctx.measureText(letter).width;
  cv.width = Math.max(48, Math.ceil(w) + 40);
  cv.height = Math.ceil(fontSize * 1.45);

  ctx.font = font;
  ctx.fillStyle = TEXT_COLOR;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.fillText(letter, cv.width / 2, cv.height * 0.54);

  const tex = new THREE.CanvasTexture(cv);
  tex.encoding = THREE.sRGBEncoding;
  tex.anisotropy = anisotropy;
  return { texture: tex, aspect: cv.width / cv.height };
}

function makeEmblemTexture(anisotropy = 8) {
  const S = 512;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const ctx = cv.getContext('2d');
  const cx = S / 2;
  const cy = S / 2;
  const R = S * 0.46;

  ctx.fillStyle = '#163a5f';
  ctx.fillRect(0, 0, S, S);

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.clip();

  const skyGrad = ctx.createLinearGradient(0, cy - R, 0, cy + R);
  skyGrad.addColorStop(0, '#7ec9eb');
  skyGrad.addColorStop(0.55, '#9ed7f0');
  skyGrad.addColorStop(1, '#c7ebfa');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(cx - R, cy - R, R * 2, R * 2);

  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  for (const c of [
    { x: 140, y: 150, rx: 42, ry: 16 },
    { x: 175, y: 138, rx: 30, ry: 12 },
    { x: 380, y: 175, rx: 36, ry: 14 },
    { x: 410, y: 165, rx: 26, ry: 10 }
  ]) {
    ctx.beginPath();
    ctx.ellipse(c.x, c.y, c.rx, c.ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = '#eef8fc';
  ctx.beginPath();
  ctx.moveTo(60, 300);
  ctx.lineTo(130, 200);
  ctx.lineTo(180, 250);
  ctx.lineTo(230, 190);
  ctx.lineTo(300, 260);
  ctx.lineTo(350, 210);
  ctx.lineTo(430, 290);
  ctx.lineTo(460, 300);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#6da2c6';
  ctx.beginPath();
  ctx.moveTo(50, 320);
  ctx.lineTo(110, 240);
  ctx.lineTo(160, 285);
  ctx.lineTo(210, 230);
  ctx.lineTo(270, 290);
  ctx.lineTo(330, 250);
  ctx.lineTo(390, 300);
  ctx.lineTo(470, 320);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = '#477294';
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(110, 240); ctx.lineTo(130, 265); ctx.lineTo(150, 255); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(210, 230); ctx.lineTo(230, 255); ctx.lineTo(250, 245); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(330, 250); ctx.lineTo(350, 270); ctx.lineTo(370, 262); ctx.stroke();

  ctx.fillStyle = '#175c8e';
  ctx.beginPath();
  ctx.moveTo(cx - R, cy + 100);
  ctx.quadraticCurveTo(cx - R * 0.4, cy + 80, cx, cy + 100);
  ctx.quadraticCurveTo(cx + R * 0.5, cy + 120, cx + R, cy + 100);
  ctx.lineTo(cx + R, cy + R);
  ctx.lineTo(cx - R, cy + R);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#4497c7';
  ctx.beginPath();
  ctx.moveTo(cx - R, cy + 150);
  ctx.quadraticCurveTo(cx - R * 0.3, cy + 130, cx, cy + 150);
  ctx.quadraticCurveTo(cx + R * 0.4, cy + 170, cx + R, cy + 150);
  ctx.lineTo(cx + R, cy + R);
  ctx.lineTo(cx - R, cy + R);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = 'rgba(255,255,255,0.92)';
  ctx.lineWidth = 3.5;
  ctx.lineCap = 'round';
  for (let i = 0; i < 6; i++) {
    const y = cy + 130 + i * 18;
    const off = (i % 2) * 20;
    ctx.beginPath();
    ctx.moveTo(cx - 160 + off, y);
    ctx.bezierCurveTo(cx - 120 + off, y - 6, cx - 80 + off, y + 6, cx - 40 + off, y);
    ctx.stroke();
  }

  ctx.fillStyle = '#123659';
  ctx.beginPath();
  ctx.ellipse(cx + 120, cy + 200, 90, 30, -0.15, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#1d6b45';
  ctx.beginPath(); ctx.moveTo(180, 250); ctx.lineTo(160, 300); ctx.lineTo(200, 300); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(180, 270); ctx.lineTo(155, 320); ctx.lineTo(205, 320); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#5c3921';
  ctx.fillRect(176, 318, 8, 20);

  ctx.fillStyle = '#8c4a33';
  fillRoundRect(ctx, 320, 300, 55, 20, 4);
  ctx.fillStyle = '#4d89ad';
  fillRoundRect(ctx, 330, 288, 32, 16, 4);
  ctx.fillStyle = '#d3effc';
  ctx.fillRect(334, 291, 10, 8);
  ctx.fillRect(348, 291, 10, 8);
  ctx.fillStyle = '#14191c';
  ctx.beginPath(); ctx.arc(332, 322, 6, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(362, 322, 6, 0, Math.PI * 2); ctx.fill();

  ctx.restore();

  ctx.strokeStyle = '#42b4d8';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(cx, cy, R - 2, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = '#163a5f';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.arc(cx, cy, R + 4, 0, Math.PI * 2);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(cv);
  tex.encoding = THREE.sRGBEncoding;
  tex.anisotropy = anisotropy;
  return tex;
}

function makePlankShape(width, height, rough, rnd) {
  const shape = new THREE.Shape();
  const pts = [];
  const W = width * 0.5;
  const H = height * 0.5;

  for (let i = 0; i <= 14; i++) pts.push([-W + width * (i / 14), H + (rnd() - 0.5) * rough]);
  for (let i = 1; i <= 3; i++) pts.push([W + (rnd() - 0.5) * rough, H - height * (i / 3)]);
  for (let i = 1; i <= 14; i++) pts.push([W - width * (i / 14), -H + (rnd() - 0.5) * rough]);
  for (let i = 1; i < 3; i++) pts.push([-W + (rnd() - 0.5) * rough, -H + height * (i / 3)]);

  shape.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], pts[i][1]);
  shape.closePath();
  return shape;
}

function remapPlankUVs(geo, width, height) {
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    uv.setXY(i, (x + width * 0.5) / width, (y + height * 0.5) / height);
  }
  uv.needsUpdate = true;
}

export class StartingArea {
  constructor(scene, renderer, textures, trails, initialMood = SIMULATION_DEFAULTS.currentMood) {
    this.scene = scene;
    this.renderer = renderer;
    this.textures = textures;
    this.trails = trails;
    this.initialMood = initialMood;

    this.root = new THREE.Group();
    this.root.name = 'ForksStartingArea';
    this.scene.add(this.root);

    this.windUniforms = [];
    this._windScale = 1.0;
    this._wettableMats = [];
    this._disposables = [];
    this._dummy = new THREE.Object3D();
  }

  _trackWetMat(mat, wetRoughness, wetColorHex) {
    if (!mat) return mat;
    this._wettableMats.push({
      mat,
      dryRoughness: mat.roughness,
      dryColor: mat.color ? mat.color.clone() : null,
      wetRoughness,
      wetColorHex
    });
    return mat;
  }

  _getMaxAnisotropy() {
    if (this.renderer && this.renderer.capabilities && typeof this.renderer.capabilities.getMaxAnisotropy === 'function') {
      return Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    }
    return 4;
  }

  _createTextMesh(texture, aspect, worldHeight, z, shadowOffset = 0.014) {
    const group = new THREE.Group();
    const w = worldHeight * aspect;

    const frontGeo = new THREE.PlaneGeometry(w, worldHeight);
    const frontMat = new THREE.MeshStandardMaterial({
      map: texture,
      transparent: true,
      alphaTest: 0.45,
      side: THREE.DoubleSide,
      depthWrite: true,
      roughness: 0.62,
      metalness: 0.02,
      color: 0xffffff,
      emissive: 0xdcece5,
      emissiveIntensity: 0.52
    });
    this._trackWetMat(frontMat, 0.36, 0xeef5f2);
    const front = new THREE.Mesh(frontGeo, frontMat);
    front.position.z = z;
    group.add(front);

    const shadowGeo = frontGeo.clone();
    const shadowMat = new THREE.MeshStandardMaterial({
      map: texture,
      transparent: true,
      alphaTest: 0.45,
      side: THREE.DoubleSide,
      color: 0x0a1a14,
      roughness: 0.92,
      metalness: 0.0,
      depthWrite: false
    });
    const shadow = new THREE.Mesh(shadowGeo, shadowMat);
    shadow.position.set(-shadowOffset, -shadowOffset, z - 0.012);
    group.add(shadow);

    this._disposables.push(frontGeo, shadowGeo, frontMat, shadowMat);
    return group;
  }

  build() {
    this.buildTrailheadApron();
    this.buildForksWelcomeSign();
    this.buildStartingScenery();
    this.setMood(this.initialMood);
  }

  buildTrailheadApron() {
    if (!this.trails || !this.trails.trailTexture) return;

    const positions = [];
    const uvs = [];
    const indices = [];

    const zStart = START_TRAIL_END_Z - 0.15;
    const zEnd = -3.6;
    const segs = 18;
    const dZ = 0.1;

    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const z = zStart + (zEnd - zStart) * t;
      const cx = getTrailCenterX(z);
      const padBell = Math.sin(Math.min(1, t * 1.15) * Math.PI);
      const tailTaper = t < 0.18 ? t / 0.18 : 1.0;
      const width = (2.9 + padBell * 1.65) * (0.65 + 0.35 * tailTaper);
      const halfW = width * 0.5;

      const xNext = getTrailCenterX(z + dZ);
      const dxdz = (xNext - cx) / dZ;
      const len = Math.hypot(1, dxdz) || 1;
      const nx = 1 / len;
      const nz = -dxdz / len;

      const lx = cx + nx * halfW;
      const lz = z + nz * halfW;
      const ly = getTerrainHeight(lx, lz) + 0.056;

      const rx = cx - nx * halfW;
      const rz = z - nz * halfW;
      const ry = getTerrainHeight(rx, rz) + 0.056;

      positions.push(lx, ly, lz, rx, ry, rz);
      const v = z / 2.5;
      uvs.push(0, v, 1, v);

      if (i > 0) {
        const a = (i - 1) * 2;
        indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }

    const apronGeo = new THREE.BufferGeometry();
    apronGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    apronGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    apronGeo.setIndex(indices);
    apronGeo.computeVertexNormals();
    apronGeo.computeBoundingSphere();

    const apronMat = new THREE.MeshStandardMaterial({
      map: this.trails.trailTexture,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      roughness: 0.95,
      metalness: 0.0,
      color: 0xe6eae7,
      side: THREE.DoubleSide
    });

    const apronMesh = new THREE.Mesh(apronGeo, apronMat);
    apronMesh.receiveShadow = true;
    apronMesh.frustumCulled = false;
    this.root.add(apronMesh);
    this._trackWetMat(apronMat, 0.28, 0xa8b2ae);
    this._disposables.push(apronGeo, apronMat);
  }

  /**
   * Builds the 3D Forks Welcome Sign adapted from the user's isolated prototype:
   * - 6 extruded rough-edged dark forest-green wooden planks
   * - Elevated bottom height (2.85m above ground) so the 1.72m player & camera pass underneath cleanly
   * - Support posts placed on the trail shoulders (±1.88m)
   * - Dimensional offset text ("THE CITY OF", diagonal "F O R K S", "WELCOMES YOU")
   * - Circular 3D emblem medallion + torus frame ring
   */
  buildForksWelcomeSign() {
    const signGroup = new THREE.Group();
    signGroup.name = 'ForksWelcomeSign';

    const centerGroundY = getTerrainHeight(START_SIGN_X, START_SIGN_Z);
    signGroup.position.set(START_SIGN_X, centerGroundY, START_SIGN_Z);
    signGroup.rotation.y = START_SIGN_YAW;

    const rnd = mulberry32(20240517);
    const rr = (a, b) => a + (b - a) * rnd();
    const aniso = this._getMaxAnisotropy();

    // Elevated high enough above ground (2.85m vs 1.72m camera) for unobstructed walk-through clearance
    const BOARD_BOTTOM_Y = 2.85;
    const BOARD_WIDTH = 5.5;
    const PLANK_COUNT = 6;
    const BOARD_HEIGHT = 3.72;
    const PLANK_HEIGHT = BOARD_HEIGHT / PLANK_COUNT;
    const BOARD_FRONT_Z = 0.10;

    const woodTextures = [
      makeWoodTexture('#1e5a4d', '#11342c', 101, aniso),
      makeWoodTexture('#226254', '#133930', 202, aniso),
      makeWoodTexture('#1b5246', '#0e2e27', 303, aniso),
      makeWoodTexture('#26695a', '#153d34', 404, aniso)
    ];
    this._disposables.push(...woodTextures);

    let cumulativeY = BOARD_BOTTOM_Y;
    for (let i = 0; i < PLANK_COUNT; i++) {
      const pw = BOARD_WIDTH + rr(-0.09, 0.06);
      const ph = PLANK_HEIGHT + rr(-0.015, 0.015);
      const pd = 0.18 + rr(-0.02, 0.02);

      const shape = makePlankShape(pw, ph, 0.012, rnd);
      const geo = new THREE.ExtrudeGeometry(shape, { depth: pd, bevelEnabled: false, curveSegments: 1 });
      remapPlankUVs(geo, pw, ph);
      geo.translate(0, cumulativeY + ph * 0.5, BOARD_FRONT_Z - pd);
      geo.computeBoundingSphere();

      const woodTex = woodTextures[i % woodTextures.length];
      const mat = new THREE.MeshStandardMaterial({
        map: woodTex,
        roughness: 0.78,
        metalness: 0.02,
        bumpMap: woodTex,
        bumpScale: 0.008,
        color: 0xffffff,
        emissive: 0x0d2b24,
        emissiveIntensity: 0.34
      });
      this._trackWetMat(mat, 0.38, 0xdce6e2);

      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      signGroup.add(mesh);

      this._disposables.push(geo, mat);
      cumulativeY += ph + 0.006;
    }

    const boardTopY = cumulativeY;
    const boardMidY = BOARD_BOTTOM_Y + (boardTopY - BOARD_BOTTOM_Y) * 0.5;

    // Two thick weathered timber support posts straddling the 3.1m trail cleanly at ±1.88m
    const postTex = makePostTexture(aniso);
    const postMat = new THREE.MeshStandardMaterial({
      map: postTex,
      roughness: 0.88,
      metalness: 0.0,
      color: 0xffffff,
      emissive: 0x1a140e,
      emissiveIntensity: 0.16
    });
    this._trackWetMat(postMat, 0.42, 0xd6dcd8);
    this._disposables.push(postTex, postMat);

    const postOffsets = [-START_SIGN_POST_HALF_SPAN, START_SIGN_POST_HALF_SPAN];
    for (let i = 0; i < postOffsets.length; i++) {
      const px = postOffsets[i];
      const worldPost = START_SIGN_POSTS[i];
      const postGroundLocalY = (worldPost ? getTerrainHeight(worldPost.x, worldPost.z) : centerGroundY) - centerGroundY;
      const baseY = postGroundLocalY - 0.55;
      const topY = boardTopY - 0.14;
      const postH = Math.max(5.8, topY - baseY);

      const pg = new THREE.CylinderGeometry(0.22, 0.28, postH, 10, 1);
      pg.translate(px, baseY + postH * 0.5, -0.22);
      pg.computeBoundingSphere();

      const pMesh = new THREE.Mesh(pg, postMat);
      pMesh.castShadow = true;
      pMesh.receiveShadow = true;
      signGroup.add(pMesh);
      this._disposables.push(pg);
    }

    // "THE CITY OF"
    {
      const { texture, aspect } = makeLineTexture('THE CITY OF', 110, 10, aniso);
      const mesh = this._createTextMesh(texture, aspect, 0.44, BOARD_FRONT_Z + 0.035);
      mesh.position.set(0.15, boardTopY - 0.50, 0);
      signGroup.add(mesh);
      this._disposables.push(texture);
    }

    // "WELCOMES YOU"
    {
      const { texture, aspect } = makeLineTexture('WELCOMES YOU', 110, 9, aniso);
      const mesh = this._createTextMesh(texture, aspect, 0.42, BOARD_FRONT_Z + 0.035);
      mesh.position.set(0.25, BOARD_BOTTOM_Y + PLANK_HEIGHT * 0.48, 0);
      signGroup.add(mesh);
      this._disposables.push(texture);
    }

    // "FORKS" — staggered diagonal cascade on the left side
    {
      const letters = ['F', 'O', 'R', 'K', 'S'];
      const startY = boardTopY - 1.02;
      const startX = -1.95;
      const stepY = -0.50;
      const stepX = 0.22;
      const letterH = 0.43;

      for (let i = 0; i < letters.length; i++) {
        const { texture, aspect } = makeLetterTexture(letters[i], 110, aniso);
        const mesh = this._createTextMesh(texture, aspect, letterH, BOARD_FRONT_Z + 0.035, 0.012);
        mesh.position.set(startX + i * stepX, startY + i * stepY, 0);
        signGroup.add(mesh);
        this._disposables.push(texture);
      }
    }

    // Circular Emblem + Torus Rim positioned on the right side
    {
      const emblemTex = makeEmblemTexture(aniso);
      const radius = 0.68;
      const depth = 0.08;
      const emblemX = 1.42;
      const emblemY = boardMidY + 0.04;

      const cylGeo = new THREE.CylinderGeometry(radius, radius, depth, 48, 1, false);
      cylGeo.rotateX(Math.PI / 2);
      const ePos = cylGeo.attributes.position;
      const eUv = cylGeo.attributes.uv;
      for (let i = 0; i < ePos.count; i++) {
        eUv.setXY(
          i,
          THREE.MathUtils.clamp(ePos.getX(i) / (radius * 2) + 0.5, 0, 1),
          THREE.MathUtils.clamp(ePos.getY(i) / (radius * 2) + 0.5, 0, 1)
        );
      }
      eUv.needsUpdate = true;
      cylGeo.translate(emblemX, emblemY, 0.16);
      cylGeo.computeBoundingSphere();

      const sideMat = new THREE.MeshStandardMaterial({
        color: 0x183d63,
        roughness: 0.65,
        metalness: 0.0,
        emissive: 0x0e253e,
        emissiveIntensity: 0.25
      });
      const frontMat = new THREE.MeshStandardMaterial({
        map: emblemTex,
        emissiveMap: emblemTex,
        emissive: 0xffffff,
        emissiveIntensity: 0.40,
        roughness: 0.50,
        metalness: 0.0,
        color: 0xffffff
      });
      const backMat = new THREE.MeshStandardMaterial({ color: 0x183d63, roughness: 0.78, metalness: 0.0 });
      this._trackWetMat(sideMat, 0.34, 0x163656);
      this._trackWetMat(frontMat, 0.28, 0xe8eff0);

      const emblem = new THREE.Mesh(cylGeo, [sideMat, frontMat, backMat]);
      emblem.castShadow = true;
      emblem.receiveShadow = true;
      signGroup.add(emblem);

      const torusGeo = new THREE.TorusGeometry(radius + 0.005, 0.045, 10, 48);
      const torusMat = new THREE.MeshStandardMaterial({
        color: 0x183d63,
        roughness: 0.60,
        metalness: 0.0,
        emissive: 0x0e253e,
        emissiveIntensity: 0.25
      });
      this._trackWetMat(torusMat, 0.32, 0x163656);

      const torus = new THREE.Mesh(torusGeo, torusMat);
      torus.position.set(emblemX, emblemY, 0.205);
      torus.castShadow = true;
      signGroup.add(torus);

      this._disposables.push(emblemTex, cylGeo, sideMat, frontMat, backMat, torusGeo, torusMat);
    }

    // Store structural dimensions on userData for inspection / verification
    signGroup.userData.boardBottomY = BOARD_BOTTOM_Y;
    signGroup.userData.boardTopY = boardTopY;
    signGroup.userData.boardMidY = boardMidY;
    this.root.add(signGroup);
  }

  buildStartingScenery() {
    const rand = createSeededRandom(200911);
    const g = this.textures;

    const treeItems = [];
    const saplingItems = [];
    const bushItems = [];
    const fernItems = [];
    const rockItems = [];
    const logItems = [];

    const signFlankOffsets = [
      { dx: -5.6, dz: -1.8, scale: 1.08 },
      { dx: 5.7, dz: -1.4, scale: 1.12 },
      { dx: -6.9, dz: 2.2, scale: 0.96 },
      { dx: 6.8, dz: 2.8, scale: 1.02 },
      { dx: -5.1, dz: -5.2, scale: 0.92 },
      { dx: 5.3, dz: -5.6, scale: 0.98 }
    ];
    for (const f of signFlankOffsets) {
      treeItems.push({
        x: START_SIGN_X + f.dx,
        z: START_SIGN_Z + f.dz,
        scale: f.scale,
        rotY: rand() * Math.PI * 2
      });
    }

    const flankSaplings = [
      { dx: -4.4, dz: -0.9, scale: 0.75 },
      { dx: 4.5, dz: -1.1, scale: 0.8 },
      { dx: -4.7, dz: 3.1, scale: 0.68 },
      { dx: 4.9, dz: 2.4, scale: 0.72 }
    ];
    for (const s of flankSaplings) {
      saplingItems.push({
        x: START_SIGN_X + s.dx,
        z: START_SIGN_Z + s.dz,
        scale: s.scale,
        rotY: rand() * Math.PI * 2
      });
    }

    for (let i = 0; i < 24; i++) {
      const z = 7.4 + (i / 24) * 14.5 + (rand() - 0.5) * 1.1;
      const cx = getTrailCenterX(z);
      const spread = (rand() - 0.5) * 26;
      const x = cx + (Math.abs(spread) < 1.2 && i < 8 ? (i % 2 === 0 ? 1.1 : -1.1) : spread);
      treeItems.push({
        x,
        z,
        scale: 0.85 + rand() * 0.65,
        rotY: rand() * Math.PI * 2
      });
    }

    for (let i = 0; i < 16; i++) {
      const z = 6.6 + rand() * 11.5;
      const cx = getTrailCenterX(z);
      saplingItems.push({
        x: cx + (rand() - 0.5) * 18,
        z,
        scale: 0.58 + rand() * 0.55,
        rotY: rand() * Math.PI * 2
      });
    }

    logItems.push({
      x: getTrailCenterX(6.8) - 1.2,
      z: 6.8,
      rotX: 0.04,
      rotY: 0.22,
      rotZ: 0.03,
      sx: 1.05,
      sy: 0.95,
      sz: 0.95
    });

    for (const post of START_SIGN_POSTS) {
      const side = post.x >= START_SIGN_X ? 1 : -1;
      rockItems.push({
        x: post.x + side * 0.62,
        z: post.z + 0.35,
        scale: 0.62,
        rotY: rand() * Math.PI * 2
      });
      rockItems.push({
        x: post.x + side * 0.42,
        z: post.z - 0.52,
        scale: 0.46,
        rotY: rand() * Math.PI * 2
      });
      fernItems.push({
        x: post.x + side * 0.72,
        z: post.z - 0.15,
        scale: 0.92,
        rotY: rand() * Math.PI * 2
      });
      fernItems.push({
        x: post.x + side * 0.48,
        z: post.z + 0.62,
        scale: 0.78,
        rotY: rand() * Math.PI * 2
      });
      bushItems.push({
        x: post.x + side * 1.35,
        z: post.z + 0.25,
        scale: 0.95,
        rotY: rand() * Math.PI * 2
      });
    }

    for (let i = 0; i < 42; i++) {
      const z = -18 + rand() * 31;
      const cx = getTrailCenterX(z);
      const side = rand() > 0.5 ? 1 : -1;
      const distOut = z > 5.8 ? rand() * 10.5 : 2.55 + rand() * 8.5;
      const x = cx + side * distOut;
      if (z <= 5.8 && minClearanceFromStartingArea(x, z) < 0.25) continue;

      fernItems.push({ x, z, scale: 0.68 + rand() * 0.62, rotY: rand() * Math.PI * 2 });
      if (rand() < 0.52 && (z > 5.8 || minClearanceFromStartingArea(x, z) >= 0.75)) {
        bushItems.push({
          x: x + (rand() - 0.5) * 0.5,
          z: z + (rand() - 0.5) * 0.5,
          scale: 0.74 + rand() * 0.52,
          rotY: rand() * Math.PI * 2
        });
      }
      if (rand() < 0.24 && (z > 5.8 || minClearanceFromStartingArea(x, z) >= 0.45)) {
        rockItems.push({ x, z, scale: 0.48 + rand() * 0.45, rotY: rand() * Math.PI * 2 });
      }
    }

    const barkMat = new THREE.MeshStandardMaterial({
      map: g['bark-map'],
      normalMap: g['bark-nor'],
      normalScale: new THREE.Vector2(1.1, 1.1),
      roughnessMap: g['bark-rough'],
      roughness: 0.95,
      metalness: 0.0
    });
    const firMat = new THREE.MeshStandardMaterial({
      map: g['fir-map'],
      alphaMap: g['fir-alpha'],
      alphaTest: 0.42,
      side: THREE.DoubleSide,
      roughness: 0.72,
      metalness: 0.04,
      color: 0xdfe8e0
    });
    const bushMat = new THREE.MeshStandardMaterial({
      map: g['fir-map'],
      alphaMap: g['fir-alpha'],
      alphaTest: 0.38,
      side: THREE.DoubleSide,
      roughness: 0.76,
      metalness: 0.03,
      color: 0xd3e4d2
    });
    const bushDepthMat = new THREE.MeshDepthMaterial({
      depthPacking: THREE.RGBADepthPacking,
      alphaMap: g['fir-alpha'],
      alphaTest: 0.38,
      side: THREE.DoubleSide
    });
    const fernMat = new THREE.MeshStandardMaterial({
      map: g['fern-map'],
      alphaMap: g['fern-alpha'],
      alphaTest: 0.4,
      side: THREE.DoubleSide,
      roughness: 0.75,
      metalness: 0.03,
      color: 0xd8e6d8
    });
    const rockMat = new THREE.MeshStandardMaterial({
      map: g['rock-map'],
      normalMap: g['rock-nor'],
      normalScale: new THREE.Vector2(1.0, 1.0),
      roughnessMap: g['rock-rough'],
      roughness: 0.92,
      metalness: 0.02
    });

    this.injectWind(bushMat, 1.4, 0.1);
    this.injectWind(bushDepthMat, 1.4, 0.1);
    this.injectWind(fernMat, 1.2, 0.14);

    const trunkGeo = new THREE.CylinderGeometry(0.14, 0.52, 26, 10);
    trunkGeo.translate(0, 13, 0);
    trunkGeo.computeBoundingSphere();
    const crownGeo = createCrossCardGeometry(3.5, 4.5, 6);
    crownGeo.computeBoundingSphere();

    const sapTrunkGeo = new THREE.CylinderGeometry(0.05, 0.14, 8, 6);
    sapTrunkGeo.translate(0, 4, 0);
    sapTrunkGeo.computeBoundingSphere();
    const sapCrownGeo = createCrossCardGeometry(1.8, 2.5, 4, 2, 7);
    sapCrownGeo.computeBoundingSphere();

    const bushGeo = createUnderstoryBushGeometry();
    const fernGeo = createFernClumpGeometry();
    const logGeo = new THREE.CylinderGeometry(0.22, 0.30, 4.6, 8);
    logGeo.rotateZ(Math.PI / 2);
    logGeo.computeBoundingSphere();
    const rockGeo = createBoulderGeometry();

    this._trackWetMat(barkMat, 0.44, 0xbfc7c4);
    this._trackWetMat(firMat, 0.38, 0xc6d8ca);
    this._trackWetMat(bushMat, 0.40, 0xbcd4c0);
    this._trackWetMat(fernMat, 0.38, 0xbcd4c0);
    this._trackWetMat(rockMat, 0.36, 0xbec8c6);

    this._disposables.push(
      barkMat, firMat, bushMat, bushDepthMat, fernMat, rockMat,
      trunkGeo, crownGeo, sapTrunkGeo, sapCrownGeo, bushGeo, fernGeo, logGeo, rockGeo
    );

    const d = this._dummy;
    const col = new THREE.Color();

    if (treeItems.length > 0) {
      const trunks = new THREE.InstancedMesh(trunkGeo, barkMat, treeItems.length);
      const crowns = new THREE.InstancedMesh(crownGeo, firMat, treeItems.length);
      trunks.castShadow = true;
      trunks.receiveShadow = true;
      crowns.castShadow = true;
      treeItems.forEach((it, i) => {
        const y = getTerrainHeight(it.x, it.z) - 0.2;
        d.position.set(it.x, y, it.z);
        d.rotation.set(0, it.rotY, 0);
        d.scale.set(it.scale, it.scale * (0.92 + (i % 3) * 0.08), it.scale);
        d.updateMatrix();
        trunks.setMatrixAt(i, d.matrix);
        crowns.setMatrixAt(i, d.matrix);
        col.setHSL(0.28 + (i % 5) * 0.015, 0.22, 0.62 + (i % 4) * 0.05);
        crowns.setColorAt(i, col);
      });
      trunks.instanceMatrix.needsUpdate = true;
      crowns.instanceMatrix.needsUpdate = true;
      crowns.instanceColor.needsUpdate = true;
      trunks.frustumCulled = false;
      crowns.frustumCulled = false;
      this.root.add(trunks, crowns);
    }

    if (saplingItems.length > 0) {
      const sTrunks = new THREE.InstancedMesh(sapTrunkGeo, barkMat, saplingItems.length);
      const sCrowns = new THREE.InstancedMesh(sapCrownGeo, firMat, saplingItems.length);
      sTrunks.castShadow = true;
      sCrowns.castShadow = true;
      saplingItems.forEach((it, i) => {
        const y = getTerrainHeight(it.x, it.z) - 0.05;
        d.position.set(it.x, y, it.z);
        d.rotation.set(0, it.rotY, 0);
        d.scale.setScalar(it.scale);
        d.updateMatrix();
        sTrunks.setMatrixAt(i, d.matrix);
        sCrowns.setMatrixAt(i, d.matrix);
        col.setHSL(0.28 + (i % 4) * 0.018, 0.25, 0.6 + (i % 3) * 0.06);
        sCrowns.setColorAt(i, col);
      });
      sTrunks.instanceMatrix.needsUpdate = true;
      sCrowns.instanceMatrix.needsUpdate = true;
      sCrowns.instanceColor.needsUpdate = true;
      sTrunks.frustumCulled = false;
      sCrowns.frustumCulled = false;
      this.root.add(sTrunks, sCrowns);
    }

    if (bushItems.length > 0) {
      const bushes = new THREE.InstancedMesh(bushGeo, bushMat, bushItems.length);
      bushes.receiveShadow = true;
      bushes.customDepthMaterial = bushDepthMat;
      bushItems.forEach((it, i) => {
        const y = getTerrainHeight(it.x, it.z) - 0.04;
        d.position.set(it.x, y, it.z);
        d.rotation.set(0, it.rotY, 0);
        d.scale.setScalar(it.scale);
        d.updateMatrix();
        bushes.setMatrixAt(i, d.matrix);
        col.setHSL(0.27 + (i % 6) * 0.012, 0.24, 0.58 + (i % 5) * 0.06);
        bushes.setColorAt(i, col);
      });
      bushes.instanceMatrix.needsUpdate = true;
      bushes.instanceColor.needsUpdate = true;
      bushes.frustumCulled = false;
      this.root.add(bushes);
    }

    if (fernItems.length > 0) {
      const ferns = new THREE.InstancedMesh(fernGeo, fernMat, fernItems.length);
      ferns.receiveShadow = true;
      fernItems.forEach((it, i) => {
        const y = getTerrainHeight(it.x, it.z) - 0.02;
        d.position.set(it.x, y, it.z);
        d.rotation.set(0, it.rotY, 0);
        d.scale.setScalar(it.scale);
        d.updateMatrix();
        ferns.setMatrixAt(i, d.matrix);
        col.setHSL(0.26 + (i % 5) * 0.015, 0.24, 0.72 + (i % 4) * 0.06);
        ferns.setColorAt(i, col);
      });
      ferns.instanceMatrix.needsUpdate = true;
      ferns.instanceColor.needsUpdate = true;
      ferns.frustumCulled = false;
      this.root.add(ferns);
    }

    if (logItems.length > 0) {
      const logs = new THREE.InstancedMesh(logGeo, barkMat, logItems.length);
      logs.castShadow = true;
      logs.receiveShadow = true;
      logItems.forEach((it, i) => {
        const y = getTerrainHeight(it.x, it.z) + 0.16;
        d.position.set(it.x, y, it.z);
        d.rotation.set(it.rotX, it.rotY, it.rotZ);
        d.scale.set(it.sx, it.sy, it.sz);
        d.updateMatrix();
        logs.setMatrixAt(i, d.matrix);
      });
      logs.instanceMatrix.needsUpdate = true;
      logs.frustumCulled = false;
      this.root.add(logs);
    }

    if (rockItems.length > 0) {
      const rocks = new THREE.InstancedMesh(rockGeo, rockMat, rockItems.length);
      rocks.receiveShadow = true;
      rockItems.forEach((it, i) => {
        const y = getTerrainHeight(it.x, it.z) - 0.1;
        d.position.set(it.x, y, it.z);
        d.rotation.set(0.08, it.rotY, -0.06);
        d.scale.set(it.scale, it.scale * 0.78, it.scale);
        d.updateMatrix();
        rocks.setMatrixAt(i, d.matrix);
        col.setHSL(0.26, 0.08, 0.76 + (i % 4) * 0.06);
        rocks.setColorAt(i, col);
      });
      rocks.instanceMatrix.needsUpdate = true;
      rocks.instanceColor.needsUpdate = true;
      rocks.frustumCulled = false;
      this.root.add(rocks);
    }
  }

  injectWind(material, heightDiv = 1.2, strength = 0.14) {
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = { value: 0 };
      shader.uniforms.uWindDir = { value: new THREE.Vector2(0.7, 0.3) };
      shader.uniforms.uWindScale = { value: this._windScale };
      this.windUniforms.push(shader.uniforms);

      shader.vertexShader = `
        uniform float uTime;
        uniform vec2 uWindDir;
        uniform float uWindScale;
      ` + shader.vertexShader;

      shader.vertexShader = shader.vertexShader.replace(
        `#include <begin_vertex>`,
        `
        #include <begin_vertex>
        float windHeight = clamp(position.y / ${heightDiv.toFixed(2)}, 0.0, 1.0);
        #ifdef USE_INSTANCING
          vec2 worldXZ = (instanceMatrix * vec4(position, 1.0)).xz;
        #else
          vec2 worldXZ = position.xz;
        #endif
        float t = uTime * 0.9;
        float wave = sin(dot(worldXZ, uWindDir) * 2.1 + t) * 0.5
                   + sin(dot(worldXZ, uWindDir * 3.7) + t * 1.8) * 0.18;
        transformed.x += uWindDir.x * wave * pow(windHeight, 2.0) * ${strength.toFixed(3)} * uWindScale;
        transformed.z += uWindDir.y * wave * pow(windHeight, 2.0) * ${strength.toFixed(3)} * uWindScale;
        transformed.y -= abs(wave) * pow(windHeight, 2.0) * 0.015 * uWindScale;
        `
      );
    };
  }

  setMood(mood) {
    const resolved = typeof mood === 'string' ? MOOD_PRESETS[mood] : mood;
    const wet = Boolean(resolved && resolved.wetness);
    this._windScale = resolved && resolved.windScale !== undefined ? resolved.windScale : 1.0;
    for (const u of this.windUniforms) {
      if (u.uWindScale) u.uWindScale.value = this._windScale;
    }
    for (const entry of this._wettableMats) {
      entry.mat.roughness = wet ? entry.wetRoughness : entry.dryRoughness;
      if (entry.mat.color) {
        if (wet && entry.wetColorHex !== undefined) {
          entry.mat.color.setHex(entry.wetColorHex);
        } else if (entry.dryColor) {
          entry.mat.color.copy(entry.dryColor);
        }
      }
    }
  }

  updateWind(elapsed) {
    for (let i = 0; i < this.windUniforms.length; i++) {
      this.windUniforms[i].uTime.value = elapsed;
    }
  }

  update(playerZ) {
    this.root.visible = playerZ > -85;
  }

  dispose() {
    this.scene.remove(this.root);
    for (const item of this._disposables) {
      if (item && typeof item.dispose === 'function') item.dispose();
    }
    this._disposables = [];
    this._wettableMats = [];
    this.windUniforms = [];
  }
}

export { START_BACK_LIMIT_Z, START_SIGN_X, START_SIGN_Z, START_X, START_Z };
