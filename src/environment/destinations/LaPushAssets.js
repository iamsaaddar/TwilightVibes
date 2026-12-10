import { PH } from '../../config/assets.js';

const THREE = window.THREE;

export const LA_PUSH_REMOTE_ASSETS = [
  {
    key: 'lapush-floor-map',
    reuseKey: 'ground-map',
    url: `${PH}/Textures/jpg/1k/forest_ground_05/forest_ground_05_diff_1k.jpg`,
    srgb: true,
    label: 'Coastal forest needle floor'
  },
  {
    key: 'lapush-floor-nor',
    reuseKey: 'ground-nor',
    url: `${PH}/Textures/jpg/1k/forest_ground_05/forest_ground_05_nor_gl_1k.jpg`,
    srgb: false,
    label: 'Forest rim ground normals'
  },
  {
    key: 'lapush-floor-rough',
    reuseKey: 'ground-rough',
    url: `${PH}/Textures/jpg/1k/forest_ground_05/forest_ground_05_rough_1k.jpg`,
    srgb: false,
    label: 'Forest floor roughness'
  },
  {
    key: 'lapush-moss-map',
    reuseKey: 'meadow-moss-map',
    url: `${PH}/Models/jpg/1k/moss_01/moss_01_diff_1k.jpg`,
    srgb: true,
    label: 'Coastal moss banks'
  },
  {
    key: 'lapush-rock-map',
    reuseKey: 'rock-map',
    url: `${PH}/Models/jpg/1k/rock_moss_set_01/rock_moss_set_01_diff_1k.jpg`,
    srgb: true,
    label: 'Mossy headland basalt'
  },
  {
    key: 'lapush-rock-nor',
    reuseKey: 'rock-nor',
    url: `${PH}/Models/jpg/1k/rock_moss_set_01/rock_moss_set_01_nor_gl_1k.jpg`,
    srgb: false,
    label: 'Headland rock normals'
  },
  {
    key: 'lapush-rock-rough',
    reuseKey: 'rock-rough',
    url: `${PH}/Models/jpg/1k/rock_moss_set_01/rock_moss_set_01_rough_1k.jpg`,
    srgb: false,
    label: 'Coastal basalt roughness'
  },
  {
    key: 'lapush-bark-map',
    reuseKey: 'bark-map',
    url: `${PH}/Textures/jpg/1k/pine_bark/pine_bark_diff_1k.jpg`,
    srgb: true,
    label: 'Douglas fir & Sitka bark'
  },
  {
    key: 'lapush-bark-nor',
    reuseKey: 'bark-nor',
    url: `${PH}/Textures/jpg/1k/pine_bark/pine_bark_nor_gl_1k.jpg`,
    srgb: false,
    label: 'Conifer bark normals'
  },
  {
    key: 'lapush-fir-map',
    reuseKey: 'fir-map',
    url: `${PH}/Models/png/1k/fir_tree_01/fir_tree_01_twig_diff_1k.png`,
    srgb: true,
    label: 'Evergreen bough foliage'
  },
  {
    key: 'lapush-fir-alpha',
    reuseKey: 'fir-alpha',
    url: `${PH}/Models/png/1k/fir_tree_01/fir_tree_01_twig_alpha_1k.png`,
    srgb: false,
    label: 'Evergreen foliage cutouts'
  },
  {
    key: 'lapush-fern-map',
    reuseKey: 'fern-map',
    url: `${PH}/Models/png/1k/fern_02/fern_02_diff_1k.png`,
    srgb: true,
    label: 'Coastal sword ferns'
  },
  {
    key: 'lapush-fern-alpha',
    reuseKey: 'fern-alpha',
    url: `${PH}/Models/png/1k/fern_02/fern_02_alpha_1k.png`,
    srgb: false,
    label: 'Sword fern cutouts'
  }
];

function createSeededRand(seed = 90713) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function createFallbackTexture(key, renderer) {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (key.includes('nor')) {
    ctx.fillStyle = '#8080ff';
    ctx.fillRect(0, 0, size, size);
  } else if (key.includes('rough')) {
    ctx.fillStyle = '#dcdcdc';
    ctx.fillRect(0, 0, size, size);
  } else if (key.includes('alpha')) {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 46; i++) {
      const cx = (i / 46) * size;
      const h = 95 + (i % 5) * 28;
      ctx.beginPath();
      ctx.ellipse(cx, size - h * 0.45, 10, h * 0.5, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    ctx.fillStyle = key.includes('moss')
      ? '#2d4026'
      : key.includes('rock')
        ? '#393d3f'
        : key.includes('bark')
          ? '#3d3026'
          : '#2f3829';
    ctx.fillRect(0, 0, size, size);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = key.includes('fern') || key.includes('fir') ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  if (!key.includes('nor') && !key.includes('rough') && !key.includes('alpha')) {
    tex.encoding = THREE.sRGBEncoding;
  }
  if (renderer && renderer.capabilities) {
    tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  }
  return tex;
}

function periodicHash(ix, iy, px, py, seed = 1337) {
  const wx = ((ix % px) + px) % px;
  const wy = ((iy % py) + py) % py;
  let n = (wx * 374761393 + wy * 668265263 + seed * 1442695041) | 0;
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function periodicNoise(u, v, px, py, seed = 1337) {
  const x = u * px;
  const y = v * py;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const n00 = periodicHash(x0, y0, px, py, seed);
  const n10 = periodicHash(x0 + 1, y0, px, py, seed);
  const n01 = periodicHash(x0, y0 + 1, px, py, seed);
  const n11 = periodicHash(x0 + 1, y0 + 1, px, py, seed);
  const nx0 = n00 + (n10 - n00) * sx;
  const nx1 = n01 + (n11 - n01) * sx;
  return nx0 + (nx1 - nx0) * sy;
}

function heightFieldToNormalTexture(height, size, strength = 2.8, wrap = true, renderer = null) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const data = img.data;

  const sample = (x, y) => {
    const sx = wrap ? ((x + size) % size) : Math.max(0, Math.min(size - 1, x));
    const sy = wrap ? ((y + size) % size) : Math.max(0, Math.min(size - 1, y));
    return height[sy * size + sx];
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const hL = sample(x - 1, y);
      const hR = sample(x + 1, y);
      const hU = sample(x, y - 1);
      const hD = sample(x, y + 1);
      const dx = (hL - hR) * strength;
      const dy = (hD - hU) * strength;
      const invLen = 1.0 / Math.hypot(dx, dy, 1.0);
      const idx = (y * size + x) * 4;
      data[idx + 0] = Math.round((dx * invLen * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((dy * invLen * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((invLen * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  const nor = new THREE.CanvasTexture(canvas);
  nor.wrapS = nor.wrapT = wrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  if (renderer && renderer.capabilities) {
    nor.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  }
  return nor;
}

function createCoastalShrubTextures(renderer) {
  const S = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = colorCanvas.height = S;
  const ctx = colorCanvas.getContext('2d');

  const alphaCanvas = document.createElement('canvas');
  alphaCanvas.width = alphaCanvas.height = S;
  const actx = alphaCanvas.getContext('2d');

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = roughCanvas.height = S;
  const rctx = roughCanvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = bumpCanvas.height = S;
  const bctx = bumpCanvas.getContext('2d');

  ctx.fillStyle = '#1d301c';
  ctx.fillRect(0, 0, S, S);
  actx.fillStyle = '#000000';
  actx.fillRect(0, 0, S, S);
  rctx.fillStyle = 'rgb(215,215,215)';
  rctx.fillRect(0, 0, S, S);
  bctx.fillStyle = '#000000';
  bctx.fillRect(0, 0, S, S);

  const rand = createSeededRand(55913);

  // Branching woody Pacific Northwest salal stems
  for (let s = 0; s < 16; s++) {
    const startX = S * 0.5 + (rand() - 0.5) * 52;
    const endX = S * (0.12 + (s / 15) * 0.76) + (rand() - 0.5) * 30;
    const endY = S * (0.15 + rand() * 0.45);
    const ctrlX = (startX + endX) * 0.5 + (rand() - 0.5) * 24;
    const ctrlY = S * 0.58;

    ctx.strokeStyle = 'rgba(56, 45, 34, 0.96)';
    ctx.lineWidth = 3.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(startX, S * 0.97);
    ctx.quadraticCurveTo(ctrlX, ctrlY, endX, endY);
    ctx.stroke();

    actx.strokeStyle = '#ffffff';
    actx.lineWidth = 3.6;
    actx.beginPath();
    actx.moveTo(startX, S * 0.97);
    actx.quadraticCurveTo(ctrlX, ctrlY, endX, endY);
    actx.stroke();

    rctx.strokeStyle = 'rgb(236,236,236)';
    rctx.lineWidth = 3.6;
    rctx.beginPath();
    rctx.moveTo(startX, S * 0.97);
    rctx.quadraticCurveTo(ctrlX, ctrlY, endX, endY);
    rctx.stroke();
  }

  const traceOvateLeaf = (targetCtx, rw, rh) => {
    targetCtx.beginPath();
    targetCtx.moveTo(0, rh);
    targetCtx.bezierCurveTo(rw * 1.15, rh * 0.45, rw * 0.95, -rh * 0.45, 0, -rh);
    targetCtx.bezierCurveTo(-rw * 0.95, -rh * 0.45, -rw * 1.15, rh * 0.45, 0, rh);
    targetCtx.closePath();
  };

  // Pointed ovate waxy salal / huckleberry leaves ordered back-to-front with subtle depth shadows & veins
  const leaves = [];
  for (let i = 0; i < 420; i++) {
    const spread = Math.pow(rand(), 0.72);
    const angle = -Math.PI * 0.5 + (rand() - 0.5) * Math.PI * 0.92;
    const dist = spread * S * 0.43;
    const lx = S * 0.5 + Math.cos(angle) * dist * 1.1;
    const ly = S * 0.88 + Math.sin(angle) * dist * 1.05;
    if (ly < 24 || lx < 18 || lx > S - 18) continue;
    leaves.push({
      lx,
      ly,
      rw: 10 + rand() * 13,
      rh: 16 + rand() * 17,
      rot: angle + Math.PI * 0.5 + (rand() - 0.5) * 0.75,
      shade: rand(),
      isTip: spread > 0.65 && rand() < 0.28,
      depth: spread
    });
  }
  leaves.sort((a, b) => a.depth - b.depth);

  for (let i = 0; i < leaves.length; i++) {
    const lf = leaves[i];
    const baseR = lf.isTip ? 72 + rand() * 22 : lf.shade < 0.4 ? 26 + rand() * 16 : lf.shade < 0.82 ? 42 + rand() * 22 : 60 + rand() * 22;
    const baseG = lf.isTip ? 92 + rand() * 24 : lf.shade < 0.4 ? 46 + rand() * 18 : lf.shade < 0.82 ? 72 + rand() * 24 : 96 + rand() * 24;
    const baseB = lf.isTip ? 42 + rand() * 14 : lf.shade < 0.4 ? 24 + rand() * 12 : lf.shade < 0.82 ? 36 + rand() * 16 : 48 + rand() * 18;

    // Soft leaf shadow underneath onto deeper foliage
    ctx.save();
    ctx.translate(lf.lx - 1.5, lf.ly + 2.2);
    ctx.rotate(lf.rot);
    ctx.fillStyle = 'rgba(8, 15, 10, 0.28)';
    traceOvateLeaf(ctx, lf.rw * 1.04, lf.rh * 1.04);
    ctx.fill();
    ctx.restore();

    // Leaf body with axial cuticle gradient & central midrib vein
    ctx.save();
    ctx.translate(lf.lx, lf.ly);
    ctx.rotate(lf.rot);
    const lGrad = ctx.createLinearGradient(0, lf.rh, 0, -lf.rh);
    lGrad.addColorStop(0.0, `rgb(${(baseR * 0.68) | 0},${(baseG * 0.74) | 0},${(baseB * 0.72) | 0})`);
    lGrad.addColorStop(0.55, `rgb(${baseR | 0},${baseG | 0},${baseB | 0})`);
    lGrad.addColorStop(1.0, `rgb(${Math.min(255, (baseR * 1.24) | 0)},${Math.min(255, (baseG * 1.22) | 0)},${Math.min(255, (baseB * 1.15) | 0)})`);
    ctx.fillStyle = lGrad;
    traceOvateLeaf(ctx, lf.rw, lf.rh);
    ctx.fill();

    ctx.strokeStyle = `rgba(${Math.min(255, (baseR + 34) | 0)},${Math.min(255, (baseG + 42) | 0)},${Math.min(255, (baseB + 22) | 0)},0.46)`;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(0, lf.rh * 0.82);
    ctx.lineTo(0, -lf.rh * 0.78);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(18, 30, 18, 0.35)';
    ctx.lineWidth = 0.8;
    traceOvateLeaf(ctx, lf.rw, lf.rh);
    ctx.stroke();
    ctx.restore();

    // Alpha cutout
    actx.save();
    actx.translate(lf.lx, lf.ly);
    actx.rotate(lf.rot);
    actx.fillStyle = '#ffffff';
    traceOvateLeaf(actx, lf.rw, lf.rh);
    actx.fill();
    actx.restore();

    // Waxy cuticle roughness (slicker on midrib & upper blade, rougher along edges/underside)
    const rVal = Math.round(145 + (1 - lf.shade) * 48);
    rctx.save();
    rctx.translate(lf.lx, lf.ly);
    rctx.rotate(lf.rot);
    rctx.fillStyle = `rgb(${rVal},${rVal},${rVal})`;
    traceOvateLeaf(rctx, lf.rw, lf.rh);
    rctx.fill();
    rctx.restore();

    // Soft leaf curvature bump map
    bctx.save();
    bctx.translate(lf.lx, lf.ly);
    bctx.rotate(lf.rot);
    const bGrad = bctx.createRadialGradient(0, 0, lf.rw * 0.1, 0, 0, lf.rh);
    bGrad.addColorStop(0.0, 'rgba(230,230,230,0.92)');
    bGrad.addColorStop(0.7, 'rgba(138,138,138,0.85)');
    bGrad.addColorStop(1.0, 'rgba(42,42,42,0.8)');
    bctx.fillStyle = bGrad;
    traceOvateLeaf(bctx, lf.rw, lf.rh);
    bctx.fill();
    bctx.restore();
  }

  const bumpImg = bctx.getImageData(0, 0, S, S).data;
  const height = new Float32Array(S * S);
  for (let i = 0; i < S * S; i++) {
    height[i] = bumpImg[i * 4] / 255;
  }
  const nor = heightFieldToNormalTexture(height, S, 2.4, false, renderer);

  const map = new THREE.CanvasTexture(colorCanvas);
  map.encoding = THREE.sRGBEncoding;
  map.wrapS = map.wrapT = THREE.ClampToEdgeWrapping;
  const alpha = new THREE.CanvasTexture(alphaCanvas);
  alpha.wrapS = alpha.wrapT = THREE.ClampToEdgeWrapping;
  const rough = new THREE.CanvasTexture(roughCanvas);
  rough.wrapS = rough.wrapT = THREE.ClampToEdgeWrapping;

  if (renderer && renderer.capabilities) {
    const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    map.anisotropy = aniso;
    alpha.anisotropy = aniso;
    rough.anisotropy = aniso;
  }

  return { map, alpha, nor, rough };
}

function createCoastalForestComposite(renderer, loaded) {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');

  const floorImg = loaded['lapush-floor-map'] && loaded['lapush-floor-map'].image;
  const mossImg = loaded['lapush-moss-map'] && loaded['lapush-moss-map'].image;
  if (floorImg && floorImg.width > 0) {
    ctx.drawImage(floorImg, 0, 0, size, size);
  } else {
    ctx.fillStyle = '#332f27';
    ctx.fillRect(0, 0, size, size);
  }

  if (mossImg && mossImg.width > 0) {
    ctx.globalAlpha = 0.34;
    ctx.drawImage(mossImg, 0, 0, size, size);
    ctx.globalAlpha = 1.0;
  }

  const rand = createSeededRand(88317);
  for (let i = 0; i < 160; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 10 + rand() * 34;
    const grad = ctx.createRadialGradient(x, y, 2, x, y, r);
    const isMoss = i % 2 === 0;
    grad.addColorStop(0, isMoss ? 'rgba(38,56,34,0.32)' : 'rgba(54,48,38,0.28)');
    grad.addColorStop(1, 'rgba(38,52,34,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.encoding = THREE.sRGBEncoding;
  if (renderer && renderer.capabilities) {
    tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  }
  return tex;
}

function createCoastalSandTextures(renderer) {
  const S = 512;
  const diffCanvas = document.createElement('canvas');
  diffCanvas.width = diffCanvas.height = S;
  const ctx = diffCanvas.getContext('2d');
  const diffImg = ctx.createImageData(S, S);
  const dData = diffImg.data;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = roughCanvas.height = S;
  const rctx = roughCanvas.getContext('2d');
  const roughImg = rctx.createImageData(S, S);
  const rData = roughImg.data;

  const height = new Float32Array(S * S);
  const rand = createSeededRand(41827);
  const TAU = Math.PI * 2;

  for (let y = 0; y < S; y++) {
    const v = y / S;
    for (let x = 0; x < S; x++) {
      const u = x / S;
      const idx = y * S + x;

      // Seamless organic wind/tide ripple domain warp (zero ruler-straight stripes)
      const warpA = periodicNoise(u, v, 4, 4, 101) * 1.45 + periodicNoise(u, v, 8, 8, 202) * 0.55;
      const warpB = periodicNoise(u, v, 3, 6, 303) * 0.85;
      const phase1 = v * TAU * 7.0 + u * TAU * 1.0 + warpA * 2.15;
      const phase2 = v * TAU * 14.0 - u * TAU * 2.0 + warpB * 2.6;
      // Asymmetric coastal sand ripple crest profile
      const ripple = Math.sin(phase1 + 0.36 * Math.sin(phase1)) * 0.65
                   + Math.sin(phase2 + 0.25 * Math.sin(phase2)) * 0.35;

      const patchLow = periodicNoise(u, v, 5, 5, 404);
      const patchMid = periodicNoise(u, v, 14, 14, 505);
      const grainNoise = periodicNoise(u, v, 96, 96, 606);
      const grainHash = rand();

      // Packed wet-heavy mineral wisps in ripple troughs + tiny quartz/shell highlights
      const troughFactor = Math.max(0, 0.5 - ripple * 0.45);
      const mineralBand = Math.max(0, patchMid - 0.52) * troughFactor;
      const h = 0.5 + ripple * 0.16 + (patchLow - 0.5) * 0.14 + (grainNoise - 0.5) * 0.10 + (grainHash - 0.5) * 0.06;
      height[idx] = h;

      // Cold Pacific Northwest grey-taupe basaltic sand palette
      let r = 88 + ripple * 11 + (patchLow - 0.5) * 18 + (grainNoise - 0.5) * 14;
      let g = 85 + ripple * 10 + (patchLow - 0.5) * 17 + (grainNoise - 0.5) * 13;
      let b = 78 + ripple * 9 + (patchLow - 0.5) * 15 + (grainNoise - 0.5) * 12;

      // Dark magnetite streaks
      r -= mineralBand * 32;
      g -= mineralBand * 30;
      b -= mineralBand * 25;

      // Subtle basaltic pebbles & pale crushed shell flecks
      if (grainHash > 0.991) {
        r += 26; g += 24; b += 20;
      } else if (grainHash < 0.014) {
        r -= 24; g -= 24; b -= 22;
      }

      const p4 = idx * 4;
      dData[p4 + 0] = Math.max(24, Math.min(180, r | 0));
      dData[p4 + 1] = Math.max(24, Math.min(176, g | 0));
      dData[p4 + 2] = Math.max(22, Math.min(168, b | 0));
      dData[p4 + 3] = 255;

      const roughVal = Math.max(178, Math.min(248, Math.round(230 - troughFactor * 24 - (1 - patchLow) * 18 + (grainHash - 0.5) * 14)));
      rData[p4 + 0] = rData[p4 + 1] = rData[p4 + 2] = roughVal;
      rData[p4 + 3] = 255;
    }
  }

  ctx.putImageData(diffImg, 0, 0);
  rctx.putImageData(roughImg, 0, 0);

  const map = new THREE.CanvasTexture(diffCanvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.encoding = THREE.sRGBEncoding;

  const nor = heightFieldToNormalTexture(height, S, 3.0, true, renderer);

  const rough = new THREE.CanvasTexture(roughCanvas);
  rough.wrapS = rough.wrapT = THREE.RepeatWrapping;

  if (renderer && renderer.capabilities) {
    const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    map.anisotropy = aniso;
    rough.anisotropy = aniso;
  }
  return { map, nor, rough };
}

function createBleachedDriftwoodTextures(renderer) {
  const S = 512;
  const diffCanvas = document.createElement('canvas');
  diffCanvas.width = diffCanvas.height = S;
  const ctx = diffCanvas.getContext('2d');
  const diffImg = ctx.createImageData(S, S);
  const dData = diffImg.data;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = roughCanvas.height = S;
  const rctx = roughCanvas.getContext('2d');
  const roughImg = rctx.createImageData(S, S);
  const rData = roughImg.data;

  const height = new Float32Array(S * S);

  // Two organic weathered knot whorls along the seamless log surface
  const knots = [
    { u: 0.28, v: 0.36, ru: 0.085, rv: 0.14 },
    { u: 0.71, v: 0.72, ru: 0.072, rv: 0.11 }
  ];

  // Precompute wandering longitudinal sun-check fissures
  const rand = createSeededRand(63209);
  const fissures = [];
  for (let c = 0; c < 18; c++) {
    fissures.push({
      u0: rand(),
      wobble: (rand() - 0.5) * 0.025,
      freq: 1 + (c % 3),
      width: 0.0028 + rand() * 0.0042,
      depth: 0.28 + rand() * 0.24
    });
  }

  for (let y = 0; y < S; y++) {
    const v = y / S;
    for (let x = 0; x < S; x++) {
      const u = x / S;
      const idx = y * S + x;

      // Smooth grain deflection around knot whorls (seamless wrap in u & v)
      let knotShade = 0;
      let grainDeflect = 0;
      for (let k = 0; k < knots.length; k++) {
        const kn = knots[k];
        let du = u - kn.u;
        let dv = v - kn.v;
        if (du > 0.5) du -= 1;
        if (du < -0.5) du += 1;
        if (dv > 0.5) dv -= 1;
        if (dv < -0.5) dv += 1;
        const dist = Math.hypot(du / kn.ru, dv / kn.rv);
        if (dist < 2.2) {
          const push = Math.exp(-dist * dist * 1.15);
          grainDeflect += Math.sign(du || 1) * push * 0.065;
          if (dist < 1.15) {
            knotShade = Math.max(knotShade, Math.cos((dist / 1.15) * Math.PI * 0.5));
          }
        }
      }

      const gu = (u + grainDeflect + 1) % 1;
      const warp = periodicNoise(gu, v, 8, 4, 707) * 0.035;
      const gFine = periodicNoise((gu + warp) % 1, v, 56, 6, 808);
      const gMicro = periodicNoise((gu + warp) % 1, v, 112, 12, 909);
      const bleachPatch = periodicNoise(u, v, 4, 3, 955);

      let crack = 0;
      for (let c = 0; c < fissures.length; c++) {
        const fs = fissures[c];
        const targetU = (fs.u0 + Math.sin(v * Math.PI * 2 * fs.freq) * fs.wobble + 1) % 1;
        let du = Math.abs(gu - targetU);
        if (du > 0.5) du = 1 - du;
        if (du < fs.width) {
          const t = 1 - du / fs.width;
          crack = Math.max(crack, t * t * fs.depth);
        }
      }

      const ridge = gFine * 0.65 + gMicro * 0.35;
      const h = 0.52 + (ridge - 0.5) * 0.24 - crack * 0.9 + knotShade * 0.08;
      height[idx] = h;

      // Sun-bleached silver-ash ridges, weathered taupe grain, deep dark check crevices
      const sunBleach = ridge * 0.55 + bleachPatch * 0.45;
      let r = 104 + sunBleach * 58 - crack * 145 - knotShade * 34;
      let g = 99 + sunBleach * 55 - crack * 140 - knotShade * 38;
      let b = 91 + sunBleach * 50 - crack * 130 - knotShade * 42;

      const p4 = idx * 4;
      dData[p4 + 0] = Math.max(22, Math.min(205, r | 0));
      dData[p4 + 1] = Math.max(20, Math.min(198, g | 0));
      dData[p4 + 2] = Math.max(18, Math.min(186, b | 0));
      dData[p4 + 3] = 255;

      // Sand-abraded bleached outer wood slightly smoother (~0.70), deep fissures very matte (~0.96)
      const roughVal = Math.max(166, Math.min(250, Math.round(218 - sunBleach * 42 + crack * 85)));
      rData[p4 + 0] = rData[p4 + 1] = rData[p4 + 2] = roughVal;
      rData[p4 + 3] = 255;
    }
  }

  ctx.putImageData(diffImg, 0, 0);
  rctx.putImageData(roughImg, 0, 0);

  const map = new THREE.CanvasTexture(diffCanvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.encoding = THREE.sRGBEncoding;

  const nor = heightFieldToNormalTexture(height, S, 3.4, true, renderer);

  const rough = new THREE.CanvasTexture(roughCanvas);
  rough.wrapS = rough.wrapT = THREE.RepeatWrapping;

  if (renderer && renderer.capabilities) {
    const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    map.anisotropy = aniso;
    rough.anisotropy = aniso;
  }
  return { map, nor, rough };
}

export async function preloadLaPushTextures(renderer, sharedTextures, onProgress = null) {
  if (sharedTextures._laPushLoaded) {
    if (onProgress) onProgress(100, 'La Push coastal textures ready');
    return sharedTextures;
  }

  const tl = new THREE.TextureLoader();
  tl.setCrossOrigin('anonymous');

  const loadOne = (item) => {
    if (item.reuseKey && sharedTextures[item.reuseKey]) {
      return Promise.resolve(sharedTextures[item.reuseKey]);
    }
    return new Promise((resolve) => {
      tl.load(
        item.url,
        (tex) => {
          if (item.srgb) tex.encoding = THREE.sRGBEncoding;
          const isCutout = item.key.includes('fir') || item.key.includes('fern');
          tex.wrapS = tex.wrapT = isCutout ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
          if (renderer && renderer.capabilities) {
            tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
          }
          resolve(tex);
        },
        undefined,
        () => resolve(createFallbackTexture(item.key, renderer))
      );
    });
  };

  const total = LA_PUSH_REMOTE_ASSETS.length + 4;
  let done = 0;

  if (onProgress) {
    onProgress(4, 'Loading La Push coastal textures…');
  }

  let cursor = 0;
  const worker = async () => {
    while (cursor < LA_PUSH_REMOTE_ASSETS.length) {
      const item = LA_PUSH_REMOTE_ASSETS[cursor++];
      sharedTextures[item.key] = await loadOne(item);
      done++;
      if (onProgress) {
        onProgress(Math.round((done / total) * 100), `Loaded ${item.label} (${done}/${total})`);
      }
    }
  };

  await Promise.all(Array.from({ length: 4 }, () => worker()));

  const shrub = createCoastalShrubTextures(renderer);
  sharedTextures['lapush-shrub-map'] = shrub.map;
  sharedTextures['lapush-shrub-alpha'] = shrub.alpha;
  sharedTextures['lapush-shrub-nor'] = shrub.nor;
  sharedTextures['lapush-shrub-rough'] = shrub.rough;
  done++;
  if (onProgress) {
    onProgress(Math.round((done / total) * 100), `Prepared coastal understory (${done}/${total})`);
  }

  const sand = createCoastalSandTextures(renderer);
  sharedTextures['lapush-sand-map'] = sand.map;
  sharedTextures['lapush-sand-nor'] = sand.nor;
  sharedTextures['lapush-sand-rough'] = sand.rough;
  const driftwood = createBleachedDriftwoodTextures(renderer);
  sharedTextures['lapush-driftwood-map'] = driftwood.map;
  sharedTextures['lapush-driftwood-nor'] = driftwood.nor;
  sharedTextures['lapush-driftwood-rough'] = driftwood.rough;
  done++;
  if (onProgress) {
    onProgress(Math.round((done / total) * 100), `Prepared coastal sand & driftwood (${done}/${total})`);
  }

  sharedTextures['lapush-forest-composite'] = createCoastalForestComposite(renderer, sharedTextures);
  done++;
  if (onProgress) {
    onProgress(Math.round((done / total) * 100), `Loading ocean waves audio (${done}/${total})`);
  }

  if (typeof fetch === 'function') {
    try {
      const res = await fetch('/assets/audio/lapush-waves.mp3');
      if (res.ok) {
        sharedTextures['lapush-waves-audio'] = await res.arrayBuffer();
      }
    } catch {
      // Procedural ocean surf fallback handles offline/sandboxed playback cleanly
    }
  }
  done++;
  if (onProgress) {
    onProgress(100, 'Ready · La Push coastal assets loaded');
  }

  sharedTextures._laPushLoaded = true;
  return sharedTextures;
}
