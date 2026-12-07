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
import { createCrossCardGeometry, getCrownTextures } from './Vegetation.js';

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
   PROCEDURAL PBR WOOD, POST & WEATHERING TEXTURES
   ============================================================ */
function parseHexRgb(hexStr) {
  const clean = hexStr.replace('#', '');
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function createNormalMapFromHeight(heightField, width, height, strength = 2.6, anisotropy = 8) {
  const cv = document.createElement('canvas');
  cv.width = width;
  cv.height = height;
  const ctx = cv.getContext('2d');
  const img = ctx.createImageData ? ctx.createImageData(width, height) : ctx.getImageData(0, 0, width, height);
  const data = img.data;

  const sample = (x, y) => {
    const wx = ((x % width) + width) % width;
    const wy = Math.max(0, Math.min(height - 1, y));
    return heightField[wy * width + wx];
  };

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const dx = (sample(x + 1, y) - sample(x - 1, y)) * strength;
      const dy = (sample(x, y + 1) - sample(x, y - 1)) * strength;
      let nx = -dx;
      let ny = -dy;
      let nz = 1.0;
      const inv = 1.0 / (Math.hypot(nx, ny, nz) || 1);
      nx *= inv;
      ny *= inv;
      nz *= inv;
      const idx = (y * width + x) * 4;
      data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = anisotropy;
  return tex;
}

function makeWoodPlankTextureSet(baseColor, darkColor, seed, plankIndex, plankCount, anisotropy = 8) {
  const W = 512;
  const H = 128;
  const rnd = mulberry32(seed);

  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const ctx = cv.getContext('2d');

  const rCv = document.createElement('canvas');
  rCv.width = W;
  rCv.height = H;
  const rCtx = rCv.getContext('2d');

  const baseRgb = parseHexRgb(baseColor);
  const darkRgb = parseHexRgb(darkColor);
  const cedarRgb = [46, 35, 25];
  const mossRgb = [47, 63, 35];

  const knots = [];
  const knotCount = 2 + (seed % 3);
  for (let k = 0; k < knotCount; k++) {
    knots.push({
      x: 48 + rnd() * (W - 96),
      y: 22 + rnd() * (H - 44),
      rx: 14 + rnd() * 20,
      ry: 5 + rnd() * 7
    });
  }

  const streaks = [];
  for (let s = 0; s < 22; s++) {
    streaks.push({
      x: rnd() * W,
      w: 4 + rnd() * 14,
      len: (0.28 + rnd() * 0.72) * H,
      fromTop: rnd() < 0.72 || plankIndex === 0,
      alpha: 0.08 + rnd() * 0.16
    });
  }

  const mossPatches = [];
  const patchCount = plankIndex === 0 || plankIndex === plankCount - 1 ? 10 : 5;
  for (let m = 0; m < patchCount; m++) {
    const nearEdge = rnd() < 0.68;
    mossPatches.push({
      x: nearEdge ? (rnd() < 0.5 ? rnd() * 110 : W - rnd() * 110) : rnd() * W,
      y: plankIndex === 0 ? rnd() * 44 : (plankIndex === plankCount - 1 ? H - rnd() * 48 : rnd() * H),
      rx: 18 + rnd() * 48,
      ry: 8 + rnd() * 20,
      strength: (plankIndex === 0 || plankIndex === plankCount - 1 ? 0.24 : 0.13) + rnd() * 0.18
    });
  }

  const heightField = new Float32Array(W * H);
  const img = ctx.createImageData ? ctx.createImageData(W, H) : ctx.getImageData(0, 0, W, H);
  const rImg = rCtx.createImageData ? rCtx.createImageData(W, H) : rCtx.getImageData(0, 0, W, H);
  const d = img.data;
  const rd = rImg.data;
  const phase = rnd() * 20;

  for (let y = 0; y < H; y++) {
    const ny = y / H;
    const edgeShade = Math.min(ny / 0.12, (1 - ny) / 0.12, 1.0);
    const bevel = 0.68 + 0.32 * edgeShade;

    for (let x = 0; x < W; x++) {
      const nx = x / W;

      // Knot distortion + depression
      let warp = 0;
      let knotFactor = 0;
      for (let k = 0; k < knots.length; k++) {
        const kn = knots[k];
        const dx = (x - kn.x) / kn.rx;
        const dy = (y - kn.y) / kn.ry;
        const dist = Math.hypot(dx, dy);
        if (dist < 2.4) {
          const pull = Math.exp(-dist * dist * 0.75);
          warp += Math.sin(dist * 5.0) * pull * 7.5;
          if (dist < 1.0) {
            knotFactor = Math.max(knotFactor, 1.0 - dist);
          }
        }
      }

      const slowWave = Math.sin(nx * 6.283 + phase) * 5.5 + Math.sin(nx * 18.85 + phase * 1.7) * 2.1;
      const grainY = y + slowWave + warp;
      const primaryRing = Math.sin(grainY * 0.38 + Math.sin(nx * 12.0 + y * 0.08) * 0.9) * 0.5 + 0.5;
      const fineFiber = Math.sin(grainY * 1.9 + nx * 16.0) * 0.5 + 0.5;
      const millChatter = (Math.sin(x * 0.85 + Math.sin(y * 0.15)) * 0.5 + 0.5) * 0.12;
      const microNoise = (rnd() - 0.5) * 0.09;

      const hVal = THREE.MathUtils.clamp(
        0.50 + (primaryRing - 0.5) * 0.34 + (fineFiber - 0.5) * 0.16 + millChatter - knotFactor * 0.28 + microNoise - (1.0 - edgeShade) * 0.22,
        0,
        1
      );
      heightField[y * W + x] = hVal;

      // Base painted wood blend with dark grain crevices
      const grainMix = THREE.MathUtils.clamp(primaryRing * 0.65 + fineFiber * 0.35, 0, 1);
      let r = THREE.MathUtils.lerp(darkRgb[0], baseRgb[0], grainMix);
      let g = THREE.MathUtils.lerp(darkRgb[1], baseRgb[1], grainMix);
      let b = THREE.MathUtils.lerp(darkRgb[2], baseRgb[2], grainMix);

      // Subtle dark cedar showing through worn grain ridges, edges & knots
      const wear = Math.max(
        knotFactor * 0.72,
        (1.0 - edgeShade) * 0.42,
        Math.max(0, fineFiber - 0.86) * 1.4
      );
      r = THREE.MathUtils.lerp(r, cedarRgb[0], wear);
      g = THREE.MathUtils.lerp(g, cedarRgb[1], wear);
      b = THREE.MathUtils.lerp(b, cedarRgb[2], wear);

      // Rainwater vertical drip grime
      let grime = 0;
      for (let s = 0; s < streaks.length; s++) {
        const st = streaks[s];
        const dx = Math.abs(x - st.x);
        if (dx < st.w) {
          const yDist = st.fromTop ? y : H - y;
          if (yDist < st.len) {
            const falloff = (1.0 - dx / st.w) * (1.0 - yDist / st.len);
            grime = Math.max(grime, falloff * st.alpha);
          }
        }
      }
      // Extra top/bottom seam weathering + bolt-area darkening near ±1.88m (x ≈ 0.16 & 0.84)
      const postDistL = Math.abs(nx - 0.16);
      const postDistR = Math.abs(nx - 0.84);
      const postContact = Math.max(
        Math.max(0, 1.0 - postDistL / 0.065),
        Math.max(0, 1.0 - postDistR / 0.065)
      ) * 0.22;
      const dampShade = bevel * (1.0 - grime - postContact);

      r *= dampShade;
      g *= dampShade;
      b *= dampShade;

      // Earthy olive moss patina along edges & weather spots
      let moss = 0;
      for (let m = 0; m < mossPatches.length; m++) {
        const mp = mossPatches[m];
        const dist = Math.hypot((x - mp.x) / mp.rx, (y - mp.y) / mp.ry);
        if (dist < 1.0) {
          const f = (1.0 - dist) * (0.55 + 0.45 * fineFiber) * mp.strength;
          moss = Math.max(moss, f);
        }
      }
      if (moss > 0.01) {
        r = THREE.MathUtils.lerp(r, mossRgb[0], moss);
        g = THREE.MathUtils.lerp(g, mossRgb[1], moss);
        b = THREE.MathUtils.lerp(b, mossRgb[2], moss);
      }

      const idx = (y * W + x) * 4;
      d[idx] = THREE.MathUtils.clamp(Math.round(r), 0, 255);
      d[idx + 1] = THREE.MathUtils.clamp(Math.round(g), 0, 255);
      d[idx + 2] = THREE.MathUtils.clamp(Math.round(b), 0, 255);
      d[idx + 3] = 255;

      // Roughness: matte painted wood (0.76 - 0.96), rougher in moss/crevices, smoother on worn crests
      const roughVal = THREE.MathUtils.clamp(
        214 - (hVal - 0.5) * 34 + moss * 32 + grime * 24 + (rnd() - 0.5) * 10,
        175,
        248
      );
      rd[idx] = rd[idx + 1] = rd[idx + 2] = Math.round(roughVal);
      rd[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  const map = new THREE.CanvasTexture(cv);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.encoding = THREE.sRGBEncoding;
  map.anisotropy = anisotropy;

  const roughnessMap = new THREE.CanvasTexture(rCv);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.anisotropy = anisotropy;

  const normalMap = createNormalMapFromHeight(heightField, W, H, 2.8, anisotropy);
  return { map, normalMap, roughnessMap };
}

function makePostTextureSet(anisotropy = 8) {
  const W = 256;
  const H = 512;
  const rnd = mulberry32(99173);

  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const ctx = cv.getContext('2d');

  const rCv = document.createElement('canvas');
  rCv.width = W;
  rCv.height = H;
  const rCtx = rCv.getContext('2d');

  const heightField = new Float32Array(W * H);
  const img = ctx.createImageData ? ctx.createImageData(W, H) : ctx.getImageData(0, 0, W, H);
  const rImg = rCtx.createImageData ? rCtx.createImageData(W, H) : rCtx.getImageData(0, 0, W, H);
  const d = img.data;
  const rd = rImg.data;

  // Vertical splits & checks typical of weathered cedar utility poles
  const checks = [];
  for (let i = 0; i < 16; i++) {
    checks.push({
      x: rnd() * W,
      y0: rnd() * H * 0.7,
      len: 70 + rnd() * 240,
      w: 1.5 + rnd() * 3.0,
      depth: 0.35 + rnd() * 0.45
    });
  }

  const mossBands = [];
  for (let i = 0; i < 18; i++) {
    mossBands.push({
      x: rnd() * W,
      y: H * (0.58 + rnd() * 0.40),
      rx: 14 + rnd() * 36,
      ry: 24 + rnd() * 68,
      strength: 0.25 + rnd() * 0.42
    });
  }

  for (let y = 0; y < H; y++) {
    const ny = y / H; // 0 = top, 1 = ground base
    // Ground moisture & soil splash darkening at bottom 28%
    const soilDamp = ny > 0.70 ? THREE.MathUtils.smoothstep(ny, 0.70, 0.98) : 0;

    for (let x = 0; x < W; x++) {
      const nx = x / W;
      const angle = nx * Math.PI * 2;
      const fiber = Math.sin(angle * 18 + Math.sin(ny * 14) * 1.4) * 0.5 + 0.5;
      const coarse = Math.sin(angle * 6 + Math.sin(ny * 5) * 0.8) * 0.5 + 0.5;
      const fine = Math.sin(angle * 48 + ny * 32) * 0.5 + 0.5;

      let split = 0;
      for (let c = 0; c < checks.length; c++) {
        const ch = checks[c];
        const dx = Math.min(Math.abs(x - ch.x), W - Math.abs(x - ch.x));
        if (dx < ch.w && y >= ch.y0 && y <= ch.y0 + ch.len) {
          const yFade = Math.sin(((y - ch.y0) / ch.len) * Math.PI);
          split = Math.max(split, (1.0 - dx / ch.w) * yFade * ch.depth);
        }
      }

      const hVal = THREE.MathUtils.clamp(
        0.52 + (coarse - 0.5) * 0.22 + (fiber - 0.5) * 0.24 + (fine - 0.5) * 0.14 - split * 0.65 + (rnd() - 0.5) * 0.08,
        0,
        1
      );
      heightField[y * W + x] = hVal;

      // Muted weathered cedar brown/ash tones matching forest bark
      let r = THREE.MathUtils.lerp(42, 92, hVal);
      let g = THREE.MathUtils.lerp(34, 78, hVal);
      let b = THREE.MathUtils.lerp(27, 63, hVal);

      // Deep dark checks
      r *= 1.0 - split * 0.68;
      g *= 1.0 - split * 0.68;
      b *= 1.0 - split * 0.68;

      // Ground-up damp soil darkening
      if (soilDamp > 0) {
        r = THREE.MathUtils.lerp(r, 24, soilDamp * 0.62);
        g = THREE.MathUtils.lerp(g, 22, soilDamp * 0.58);
        b = THREE.MathUtils.lerp(b, 17, soilDamp * 0.62);
      }

      // Mossy base creep
      let moss = 0;
      for (let m = 0; m < mossBands.length; m++) {
        const mb = mossBands[m];
        const dx = Math.min(Math.abs(x - mb.x), W - Math.abs(x - mb.x));
        const dist = Math.hypot(dx / mb.rx, (y - mb.y) / mb.ry);
        if (dist < 1.0) {
          moss = Math.max(moss, (1.0 - dist) * (0.5 + 0.5 * fiber) * mb.strength);
        }
      }
      if (moss > 0.01) {
        r = THREE.MathUtils.lerp(r, 42, moss);
        g = THREE.MathUtils.lerp(g, 58, moss);
        b = THREE.MathUtils.lerp(b, 29, moss);
      }

      const idx = (y * W + x) * 4;
      d[idx] = THREE.MathUtils.clamp(Math.round(r), 0, 255);
      d[idx + 1] = THREE.MathUtils.clamp(Math.round(g), 0, 255);
      d[idx + 2] = THREE.MathUtils.clamp(Math.round(b), 0, 255);
      d[idx + 3] = 255;

      const rough = THREE.MathUtils.clamp(228 - soilDamp * 45 - (hVal - 0.5) * 28 + split * 22, 162, 248);
      rd[idx] = rd[idx + 1] = rd[idx + 2] = Math.round(rough);
      rd[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  const map = new THREE.CanvasTexture(cv);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.encoding = THREE.sRGBEncoding;
  map.anisotropy = anisotropy;

  const roughnessMap = new THREE.CanvasTexture(rCv);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.anisotropy = anisotropy;

  const normalMap = createNormalMapFromHeight(heightField, W, H, 3.2, anisotropy);
  return { map, normalMap, roughnessMap };
}

function makeContactShadowTexture() {
  const S = 128;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const ctx = cv.getContext('2d');
  const g = ctx.createRadialGradient(S * 0.5, S * 0.5, S * 0.06, S * 0.5, S * 0.5, S * 0.5);
  g.addColorStop(0.0, 'rgba(6, 9, 8, 0.72)');
  g.addColorStop(0.42, 'rgba(8, 12, 10, 0.42)');
  g.addColorStop(0.76, 'rgba(10, 14, 11, 0.14)');
  g.addColorStop(1.0, 'rgba(10, 14, 11, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  const tex = new THREE.CanvasTexture(cv);
  tex.encoding = THREE.sRGBEncoding;
  return tex;
}

/* ============================================================
   WEATHERED PAINTED TEXT & EMBLEM TEXTURES
   ============================================================ */
const TEXT_COLOR = '#dfe4df';

function applyPaintWeatheringToTextCanvas(cv, ctx, seed = 707) {
  const W = cv.width;
  const H = cv.height;
  if (!W || !H || typeof ctx.getImageData !== 'function') return null;

  const rnd = mulberry32(seed);
  const img = ctx.getImageData(0, 0, W, H);
  const d = img.data;

  const aCv = document.createElement('canvas');
  aCv.width = W;
  aCv.height = H;
  const aCtx = aCv.getContext('2d');
  const aImg = aCtx.createImageData ? aCtx.createImageData(W, H) : aCtx.getImageData(0, 0, W, H);
  const ad = aImg.data;

  for (let y = 0; y < H; y++) {
    const ny = y / H;
    // Slight rain-wash darkening toward bottom of letters
    const verticalShade = 1.0 - ny * 0.09;
    const grainRow = Math.sin(y * 0.55) * 0.035;
    for (let x = 0; x < W; x++) {
      const idx = (y * W + x) * 4;
      const alpha = d[idx + 3];
      ad[idx] = ad[idx + 1] = ad[idx + 2] = alpha;
      ad[idx + 3] = 255;

      if (alpha > 8) {
        const speckle = (rnd() - 0.5) * 0.07;
        const factor = THREE.MathUtils.clamp(verticalShade + grainRow + speckle, 0.80, 1.04);
        d[idx] = THREE.MathUtils.clamp(Math.round(d[idx] * factor), 0, 255);
        d[idx + 1] = THREE.MathUtils.clamp(Math.round(d[idx + 1] * factor), 0, 255);
        d[idx + 2] = THREE.MathUtils.clamp(Math.round(d[idx + 2] * (factor * 0.98)), 0, 255);
      }
    }
  }
  ctx.putImageData(img, 0, 0);
  aCtx.putImageData(aImg, 0, 0);

  const alphaMap = new THREE.CanvasTexture(aCv);
  return alphaMap;
}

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

  const alphaMap = applyPaintWeatheringToTextCanvas(cv, ctx, 4100 + text.length * 17);
  if (alphaMap) alphaMap.anisotropy = anisotropy;

  const tex = new THREE.CanvasTexture(cv);
  tex.encoding = THREE.sRGBEncoding;
  tex.anisotropy = anisotropy;
  return { texture: tex, alphaMap, aspect: cv.width / cv.height };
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

  const alphaMap = applyPaintWeatheringToTextCanvas(cv, ctx, 5200 + letter.charCodeAt(0));
  if (alphaMap) alphaMap.anisotropy = anisotropy;

  const tex = new THREE.CanvasTexture(cv);
  tex.encoding = THREE.sRGBEncoding;
  tex.anisotropy = anisotropy;
  return { texture: tex, alphaMap, aspect: cv.width / cv.height };
}

function makeEmblemTextures(anisotropy = 8) {
  const S = 512;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const ctx = cv.getContext('2d');
  const cx = S / 2;
  const cy = S / 2;
  const R = S * 0.46;

  ctx.fillStyle = '#132d47';
  ctx.fillRect(0, 0, S, S);

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.clip();

  // Muted Pacific Northwest painted sky (no neon cyan)
  const skyGrad = ctx.createLinearGradient(0, cy - R, 0, cy + R);
  skyGrad.addColorStop(0, '#6e94aa');
  skyGrad.addColorStop(0.55, '#89abc0');
  skyGrad.addColorStop(1, '#aec5d2');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(cx - R, cy - R, R * 2, R * 2);

  ctx.fillStyle = 'rgba(232,238,240,0.78)';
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

  ctx.fillStyle = '#d3dfe3';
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

  ctx.fillStyle = '#5c84a0';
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

  ctx.strokeStyle = '#3f627d';
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(110, 240); ctx.lineTo(130, 265); ctx.lineTo(150, 255); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(210, 230); ctx.lineTo(230, 255); ctx.lineTo(250, 245); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(330, 250); ctx.lineTo(350, 270); ctx.lineTo(370, 262); ctx.stroke();

  ctx.fillStyle = '#184b70';
  ctx.beginPath();
  ctx.moveTo(cx - R, cy + 100);
  ctx.quadraticCurveTo(cx - R * 0.4, cy + 80, cx, cy + 100);
  ctx.quadraticCurveTo(cx + R * 0.5, cy + 120, cx + R, cy + 100);
  ctx.lineTo(cx + R, cy + R);
  ctx.lineTo(cx - R, cy + R);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#38769b';
  ctx.beginPath();
  ctx.moveTo(cx - R, cy + 150);
  ctx.quadraticCurveTo(cx - R * 0.3, cy + 130, cx, cy + 150);
  ctx.quadraticCurveTo(cx + R * 0.4, cy + 170, cx + R, cy + 150);
  ctx.lineTo(cx + R, cy + R);
  ctx.lineTo(cx - R, cy + R);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = 'rgba(226,234,238,0.82)';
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

  ctx.fillStyle = '#112f4b';
  ctx.beginPath();
  ctx.ellipse(cx + 120, cy + 200, 90, 30, -0.15, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#1b5539';
  ctx.beginPath(); ctx.moveTo(180, 250); ctx.lineTo(160, 300); ctx.lineTo(200, 300); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(180, 270); ctx.lineTo(155, 320); ctx.lineTo(205, 320); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#4e321e';
  ctx.fillRect(176, 318, 8, 20);

  ctx.fillStyle = '#73402f';
  fillRoundRect(ctx, 320, 300, 55, 20, 4);
  ctx.fillStyle = '#3f6d8a';
  fillRoundRect(ctx, 330, 288, 32, 16, 4);
  ctx.fillStyle = '#b9d2de';
  ctx.fillRect(334, 291, 10, 8);
  ctx.fillRect(348, 291, 10, 8);
  ctx.fillStyle = '#15191b';
  ctx.beginPath(); ctx.arc(332, 322, 6, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(362, 322, 6, 0, Math.PI * 2); ctx.fill();

  // Subtle wood-grain + outer edge patina so the emblem sits in the same physical lighting
  const rnd = mulberry32(8831);
  for (let y = 0; y < S; y += 3) {
    ctx.fillStyle = `rgba(12,18,16,${0.015 + rnd() * 0.035})`;
    ctx.fillRect(0, y, S, 1.5);
  }
  const edgePatina = ctx.createRadialGradient(cx, cy, R * 0.62, cx, cy, R);
  edgePatina.addColorStop(0, 'rgba(10,16,14,0)');
  edgePatina.addColorStop(1, 'rgba(10,16,14,0.28)');
  ctx.fillStyle = edgePatina;
  ctx.fillRect(cx - R, cy - R, R * 2, R * 2);

  ctx.restore();

  ctx.strokeStyle = '#327087';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(cx, cy, R - 2, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = '#132d47';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.arc(cx, cy, R + 4, 0, Math.PI * 2);
  ctx.stroke();

  const map = new THREE.CanvasTexture(cv);
  map.encoding = THREE.sRGBEncoding;
  map.anisotropy = anisotropy;

  // Painted matte wood roughness map for the emblem medallion
  const rCv = document.createElement('canvas');
  rCv.width = rCv.height = 256;
  const rCtx = rCv.getContext('2d');
  rCtx.fillStyle = '#c4c4c4';
  rCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 2) {
    const shade = 182 + Math.round((rnd() - 0.5) * 34);
    rCtx.fillStyle = `rgb(${shade},${shade},${shade})`;
    rCtx.fillRect(0, y, 256, 2);
  }
  const roughnessMap = new THREE.CanvasTexture(rCv);
  roughnessMap.anisotropy = anisotropy;

  return { map, roughnessMap };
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
    this.clearingFillLight = null;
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

  _createTextMesh(texture, alphaMap, aspect, worldHeight, z, shadowOffset = 0.015) {
    const group = new THREE.Group();
    const w = worldHeight * aspect;

    const frontGeo = new THREE.PlaneGeometry(w, worldHeight);
    const frontMat = new THREE.MeshStandardMaterial({
      map: texture,
      transparent: true,
      alphaTest: 0.45,
      side: THREE.DoubleSide,
      depthWrite: true,
      roughness: 0.78,
      metalness: 0.0,
      color: 0xffffff
    });
    this._trackWetMat(frontMat, 0.46, 0xcfd6d2);
    const front = new THREE.Mesh(frontGeo, frontMat);
    front.position.z = z;
    front.castShadow = true;
    front.receiveShadow = true;
    if (alphaMap && typeof THREE.MeshDepthMaterial === 'function') {
      const depthMat = new THREE.MeshDepthMaterial({
        depthPacking: THREE.RGBADepthPacking,
        alphaMap,
        alphaTest: 0.45,
        side: THREE.DoubleSide
      });
      front.customDepthMaterial = depthMat;
      this._disposables.push(depthMat);
    }
    group.add(front);

    // Subtle cutout edge / contact drop shadow onto the dark green planks
    const shadowGeo = frontGeo.clone();
    const shadowMat = new THREE.MeshStandardMaterial({
      map: texture,
      transparent: true,
      alphaTest: 0.45,
      side: THREE.DoubleSide,
      color: 0x07120d,
      roughness: 0.94,
      metalness: 0.0,
      depthWrite: false
    });
    const shadow = new THREE.Mesh(shadowGeo, shadowMat);
    shadow.position.set(-shadowOffset, -shadowOffset, z - 0.014);
    shadow.receiveShadow = true;
    group.add(shadow);

    this._disposables.push(frontGeo, shadowGeo, frontMat, shadowMat);
    return group;
  }

  build() {
    this.buildTrailheadApron();
    this.buildForksWelcomeSign();
    this.buildStartingScenery();
    this.buildClearingFillLight();
    this.setMood(this.initialMood);
  }

  buildClearingFillLight() {
    if (typeof THREE.SpotLight !== 'function') return;
    const signCenterY = getTerrainHeight(START_SIGN_X, START_SIGN_Z) + 4.55;
    const fill = new THREE.SpotLight(0x88a0a5, 0.46, 30, Math.PI / 3.1, 1.0, 1.35);
    fill.position.set(START_X - 4.2, signCenterY + 5.2, -1.5);
    fill.target.position.set(START_SIGN_X, signCenterY, START_SIGN_Z);
    fill.castShadow = false;
    this.root.add(fill, fill.target);
    this.clearingFillLight = fill;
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
      opacity: 0.84,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      roughness: 0.95,
      metalness: 0.0,
      color: 0xaab2ae,
      side: THREE.DoubleSide
    });

    const apronMesh = new THREE.Mesh(apronGeo, apronMat);
    apronMesh.receiveShadow = true;
    apronMesh.frustumCulled = false;
    this.root.add(apronMesh);
    this._trackWetMat(apronMat, 0.28, 0x808b87);
    this._disposables.push(apronGeo, apronMat);
  }

  /**
   * Builds the 3D Forks Welcome Sign with physically-based weathered wood textures,
   * real shadow casting/receiving, structural rear battens, iron bolts, and ground contact shadows.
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

    const plankPalettes = [
      ['#183b30', '#0c2019'],
      ['#1c4135', '#0f251d'],
      ['#15352b', '#0b1d17'],
      ['#1f463a', '#10271f'],
      ['#17382e', '#0c1f19'],
      ['#1a3d32', '#0d221b']
    ];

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

      const [baseHex, darkHex] = plankPalettes[i % plankPalettes.length];
      const texSet = makeWoodPlankTextureSet(baseHex, darkHex, 101 + i * 101, i, PLANK_COUNT, aniso);
      const mat = new THREE.MeshStandardMaterial({
        map: texSet.map,
        normalMap: texSet.normalMap,
        normalScale: new THREE.Vector2(1.15, 1.15),
        roughnessMap: texSet.roughnessMap,
        roughness: 0.88,
        metalness: 0.02,
        color: 0xffffff
      });
      this._trackWetMat(mat, 0.44, 0xcad6d2);

      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      signGroup.add(mesh);

      this._disposables.push(texSet.map, texSet.normalMap, texSet.roughnessMap, geo, mat);
      cumulativeY += ph + 0.008;
    }

    const boardTopY = cumulativeY;
    const boardMidY = BOARD_BOTTOM_Y + (boardTopY - BOARD_BOTTOM_Y) * 0.5;

    // Two thick weathered cedar/fir support posts straddling the trail at ±1.88m
    const postTexSet = makePostTextureSet(aniso);
    const postMat = new THREE.MeshStandardMaterial({
      map: postTexSet.map,
      normalMap: postTexSet.normalMap,
      normalScale: new THREE.Vector2(1.35, 1.35),
      roughnessMap: postTexSet.roughnessMap,
      roughness: 0.92,
      metalness: 0.0,
      color: 0xffffff
    });
    this._trackWetMat(postMat, 0.46, 0xc0c7c2);
    this._disposables.push(postTexSet.map, postTexSet.normalMap, postTexSet.roughnessMap, postMat);

    // Recessed dark shadow backing plate behind plank seams + rear timber stringers
    const seamBackingGeo = new THREE.PlaneGeometry(BOARD_WIDTH - 0.16, boardTopY - BOARD_BOTTOM_Y - 0.12);
    const seamBackingMat = new THREE.MeshStandardMaterial({
      color: 0x09130f,
      roughness: 0.96,
      metalness: 0.0,
      side: THREE.DoubleSide
    });
    const seamBacking = new THREE.Mesh(seamBackingGeo, seamBackingMat);
    seamBacking.position.set(0, boardMidY, BOARD_FRONT_Z - 0.165);
    seamBacking.castShadow = true;
    seamBacking.receiveShadow = true;
    signGroup.add(seamBacking);
    this._disposables.push(seamBackingGeo, seamBackingMat);

    // Dark oxidized iron carriage bolts fastening planks onto posts
    const boltGeo = new THREE.CylinderGeometry(0.036, 0.036, 0.04, 8);
    boltGeo.rotateX(Math.PI / 2);
    const boltMat = new THREE.MeshStandardMaterial({
      color: 0x1b1d1c,
      roughness: 0.72,
      metalness: 0.45
    });
    this._disposables.push(boltGeo, boltMat);

    const postOffsets = [-START_SIGN_POST_HALF_SPAN, START_SIGN_POST_HALF_SPAN];
    const contactShadowTex = makeContactShadowTexture();
    const contactShadowMat = new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      opacity: 0.72,
      depthWrite: false
    });
    this._disposables.push(contactShadowTex, contactShadowMat);

    for (let i = 0; i < postOffsets.length; i++) {
      const px = postOffsets[i];
      const worldPost = START_SIGN_POSTS[i];
      const postGroundLocalY = (worldPost ? getTerrainHeight(worldPost.x, worldPost.z) : centerGroundY) - centerGroundY;
      const baseY = postGroundLocalY - 0.55;
      const topY = boardTopY - 0.14;
      const postH = Math.max(5.8, topY - baseY);

      const pg = new THREE.CylinderGeometry(0.22, 0.29, postH, 12, 1);
      pg.translate(px, baseY + postH * 0.5, -0.22);
      pg.computeBoundingSphere();

      const pMesh = new THREE.Mesh(pg, postMat);
      pMesh.castShadow = true;
      pMesh.receiveShadow = true;
      signGroup.add(pMesh);
      this._disposables.push(pg);

      // Vertical rear timber cross-batten linking planks solidly to the post
      const battenH = boardTopY - BOARD_BOTTOM_Y - 0.18;
      const battenGeo = new THREE.CylinderGeometry(0.08, 0.08, battenH, 6);
      const batten = new THREE.Mesh(battenGeo, postMat);
      batten.position.set(px, boardMidY, BOARD_FRONT_Z - 0.175);
      batten.castShadow = true;
      batten.receiveShadow = true;
      signGroup.add(batten);
      this._disposables.push(battenGeo);

      // Pair of carriage bolts on the top & bottom planks aligned with each post
      for (const by of [BOARD_BOTTOM_Y + PLANK_HEIGHT * 0.5, boardTopY - PLANK_HEIGHT * 0.5]) {
        const bolt = new THREE.Mesh(boltGeo, boltMat);
        bolt.position.set(px, by, BOARD_FRONT_Z + 0.015);
        bolt.castShadow = true;
        signGroup.add(bolt);
      }

      // Soft ground-contact ambient shadow around each post base
      const cGeo = new THREE.PlaneGeometry(1.75, 1.75);
      cGeo.rotateX(-Math.PI / 2);
      const cMesh = new THREE.Mesh(cGeo, contactShadowMat);
      cMesh.position.set(px, postGroundLocalY + 0.025, -0.22);
      signGroup.add(cMesh);
      this._disposables.push(cGeo);
    }

    // Soft ambient shadow cast directly beneath the elevated signboard across the trail
    const boardGroundGeo = new THREE.PlaneGeometry(6.2, 2.2);
    boardGroundGeo.rotateX(-Math.PI / 2);
    const boardGroundShadowMat = new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      opacity: 0.34,
      depthWrite: false
    });
    const boardGroundShadow = new THREE.Mesh(boardGroundGeo, boardGroundShadowMat);
    boardGroundShadow.position.set(0, 0.045, 0.05);
    signGroup.add(boardGroundShadow);
    this._disposables.push(boardGroundGeo, boardGroundShadowMat);

    // "THE CITY OF"
    {
      const { texture, alphaMap, aspect } = makeLineTexture('THE CITY OF', 110, 10, aniso);
      const mesh = this._createTextMesh(texture, alphaMap, aspect, 0.44, BOARD_FRONT_Z + 0.032);
      mesh.position.set(0.15, boardTopY - 0.50, 0);
      signGroup.add(mesh);
      this._disposables.push(texture);
      if (alphaMap) this._disposables.push(alphaMap);
    }

    // "WELCOMES YOU"
    {
      const { texture, alphaMap, aspect } = makeLineTexture('WELCOMES YOU', 110, 9, aniso);
      const mesh = this._createTextMesh(texture, alphaMap, aspect, 0.42, BOARD_FRONT_Z + 0.032);
      mesh.position.set(0.25, BOARD_BOTTOM_Y + PLANK_HEIGHT * 0.48, 0);
      signGroup.add(mesh);
      this._disposables.push(texture);
      if (alphaMap) this._disposables.push(alphaMap);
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
        const { texture, alphaMap, aspect } = makeLetterTexture(letters[i], 110, aniso);
        const mesh = this._createTextMesh(texture, alphaMap, aspect, letterH, BOARD_FRONT_Z + 0.032, 0.013);
        mesh.position.set(startX + i * stepX, startY + i * stepY, 0);
        signGroup.add(mesh);
        this._disposables.push(texture);
        if (alphaMap) this._disposables.push(alphaMap);
      }
    }

    // Circular Emblem + Torus Rim positioned on the right side
    {
      const { map: emblemTex, roughnessMap: emblemRough } = makeEmblemTextures(aniso);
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
        color: 0x132d47,
        roughness: 0.78,
        metalness: 0.0
      });
      const frontMat = new THREE.MeshStandardMaterial({
        map: emblemTex,
        roughnessMap: emblemRough,
        roughness: 0.76,
        metalness: 0.0,
        color: 0xffffff
      });
      const backMat = new THREE.MeshStandardMaterial({ color: 0x132d47, roughness: 0.84, metalness: 0.0 });
      this._trackWetMat(sideMat, 0.40, 0x10273e);
      this._trackWetMat(frontMat, 0.36, 0xd4dedc);

      const emblem = new THREE.Mesh(cylGeo, [sideMat, frontMat, backMat]);
      emblem.castShadow = true;
      emblem.receiveShadow = true;
      signGroup.add(emblem);

      const torusGeo = new THREE.TorusGeometry(radius + 0.005, 0.045, 10, 48);
      const torusMat = new THREE.MeshStandardMaterial({
        color: 0x132d47,
        roughness: 0.76,
        metalness: 0.0
      });
      this._trackWetMat(torusMat, 0.38, 0x10273e);

      const torus = new THREE.Mesh(torusGeo, torusMat);
      torus.position.set(emblemX, emblemY, 0.205);
      torus.castShadow = true;
      torus.receiveShadow = true;
      signGroup.add(torus);

      this._disposables.push(emblemTex, emblemRough, cylGeo, sideMat, frontMat, backMat, torusGeo, torusMat);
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
    const crownTex = getCrownTextures(g);
    const firMat = new THREE.MeshStandardMaterial({
      map: crownTex.map,
      alphaMap: crownTex.alpha,
      alphaTest: 0.25,
      side: THREE.DoubleSide,
      vertexColors: true,
      roughness: 0.85,
      metalness: 0.02,
      color: 0xe6efe6
    });
    const firDepthMat = new THREE.MeshDepthMaterial({
      depthPacking: THREE.RGBADepthPacking,
      alphaMap: crownTex.alpha,
      alphaTest: 0.25,
      side: THREE.DoubleSide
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
    const crownGeo = createCrossCardGeometry(3.5, 4.5, 6, 5.4, 25.4);
    crownGeo.computeBoundingSphere();

    const sapTrunkGeo = new THREE.CylinderGeometry(0.05, 0.14, 8, 6);
    sapTrunkGeo.translate(0, 4, 0);
    sapTrunkGeo.computeBoundingSphere();
    const sapCrownGeo = createCrossCardGeometry(1.8, 2.5, 4, 1.8, 7.6);
    sapCrownGeo.computeBoundingSphere();

    const bushGeo = createUnderstoryBushGeometry();
    const fernGeo = createFernClumpGeometry();
    const logGeo = new THREE.CylinderGeometry(0.22, 0.30, 4.6, 8);
    logGeo.rotateZ(Math.PI / 2);
    logGeo.computeBoundingSphere();
    const rockGeo = createBoulderGeometry();

    this._trackWetMat(barkMat, 0.44, 0xbfc7c4);
    this._trackWetMat(firMat, 0.42, 0xcadacb);
    this._trackWetMat(bushMat, 0.40, 0xbcd4c0);
    this._trackWetMat(fernMat, 0.38, 0xbcd4c0);
    this._trackWetMat(rockMat, 0.36, 0xbec8c6);

    this._disposables.push(
      barkMat, firMat, firDepthMat, bushMat, bushDepthMat, fernMat, rockMat,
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
      crowns.customDepthMaterial = firDepthMat;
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
      sCrowns.customDepthMaterial = firDepthMat;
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
      bushes.castShadow = true;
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
      rocks.castShadow = true;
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
    if (this.clearingFillLight && resolved) {
      const moodKey = resolved.key;
      const skyHex = resolved.hemiSky || resolved.dirColor || 0x7a9095;
      if (this.clearingFillLight.color && typeof this.clearingFillLight.color.setHex === 'function') {
        this.clearingFillLight.color.setHex(skyHex);
      }
      this.clearingFillLight.intensity = moodKey === 'overcast' ? 0.56 : (wet ? 0.34 : 0.46);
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
    this.clearingFillLight = null;
  }
}

export { START_BACK_LIMIT_Z, START_SIGN_X, START_SIGN_Z, START_X, START_Z };
