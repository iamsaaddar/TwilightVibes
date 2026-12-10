import { PH } from '../../config/assets.js';

const THREE = window.THREE;

export const MEADOW_REMOTE_ASSETS = [
  {
    key: 'meadow-ground-map',
    url: `${PH}/Textures/jpg/1k/leafy_grass/leafy_grass_diff_1k.jpg`,
    srgb: true,
    label: 'Meadow turf albedo'
  },
  {
    key: 'meadow-ground-nor',
    url: `${PH}/Textures/jpg/1k/leafy_grass/leafy_grass_nor_gl_1k.jpg`,
    srgb: false,
    label: 'Meadow ground normals'
  },
  {
    key: 'meadow-ground-rough',
    url: `${PH}/Textures/jpg/1k/leafy_grass/leafy_grass_rough_1k.jpg`,
    srgb: false,
    label: 'Meadow ground roughness'
  },
  {
    key: 'meadow-soil-map',
    url: `${PH}/Textures/jpg/1k/grass_ground/grass_ground_diff_1k.jpg`,
    srgb: true,
    label: 'Exposed soil & grass base'
  },
  {
    key: 'meadow-moss-map',
    url: `${PH}/Models/jpg/1k/moss_01/moss_01_diff_1k.jpg`,
    srgb: true,
    label: 'Woodland edge moss'
  },
  {
    key: 'meadow-grass1-map',
    url: `${PH}/Models/png/1k/grass_medium_01/grass_medium_01_diff_1k.png`,
    srgb: true,
    label: 'Meadow grass blades'
  },
  {
    key: 'meadow-grass1-alpha',
    url: `${PH}/Models/png/1k/grass_medium_01/grass_medium_01_alpha_1k.png`,
    srgb: false,
    label: 'Meadow grass cutouts'
  },
  {
    key: 'meadow-grass2-map',
    url: `${PH}/Models/png/1k/grass_medium_02/grass_medium_02_diff_1k.png`,
    srgb: true,
    label: 'Tall wild grass tufts'
  },
  {
    key: 'meadow-grass2-alpha',
    url: `${PH}/Models/png/1k/grass_medium_02/grass_medium_02_alpha_1k.png`,
    srgb: false,
    label: 'Wild grass cutouts'
  }
];

function createFallbackTexture(key, srgb, renderer) {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (key.includes('nor')) {
    ctx.fillStyle = '#8080ff';
    ctx.fillRect(0, 0, size, size);
  } else if (key.includes('rough')) {
    ctx.fillStyle = '#d8d8d8';
    ctx.fillRect(0, 0, size, size);
  } else if (key.includes('alpha')) {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 42; i++) {
      const x = (i / 42) * size + (Math.random() - 0.5) * 10;
      const h = 95 + Math.random() * 140;
      const bend = (Math.random() - 0.5) * 40;
      ctx.beginPath();
      ctx.moveTo(x - 4, size);
      ctx.quadraticCurveTo(x + bend * 0.4, size - h * 0.55, x + bend, size - h);
      ctx.quadraticCurveTo(x + bend * 0.4 + 3, size - h * 0.55, x + 4, size);
      ctx.closePath();
      ctx.fill();
    }
  } else if (key.includes('grass')) {
    ctx.clearRect(0, 0, size, size);
    for (let i = 0; i < 42; i++) {
      const x = (i / 42) * size + (Math.random() - 0.5) * 10;
      const h = 95 + Math.random() * 140;
      const bend = (Math.random() - 0.5) * 40;
      ctx.fillStyle = i % 3 === 0 ? '#68784a' : '#516339';
      ctx.beginPath();
      ctx.moveTo(x - 4, size);
      ctx.quadraticCurveTo(x + bend * 0.4, size - h * 0.55, x + bend, size - h);
      ctx.quadraticCurveTo(x + bend * 0.4 + 3, size - h * 0.55, x + 4, size);
      ctx.closePath();
      ctx.fill();
    }
  } else {
    ctx.fillStyle = key.includes('moss') ? '#35492b' : key.includes('soil') ? '#49472f' : '#4a5a35';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 220; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(92,108,64,0.22)' : 'rgba(38,44,24,0.2)';
      ctx.beginPath();
      ctx.arc(Math.random() * size, Math.random() * size, 4 + Math.random() * 14, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = key.includes('grass') ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  if (srgb) tex.encoding = THREE.sRGBEncoding;
  if (renderer && renderer.capabilities) {
    tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  }
  return tex;
}

function drawPetalBlossom(ctx, cx, cy, petals, rOuter, rInner, petalFill, tipFill, centerFill, tiltAngle = 0) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(tiltAngle);

  for (let i = 0; i < petals; i++) {
    const a = (i / petals) * Math.PI * 2;
    ctx.save();
    ctx.rotate(a);
    const grad = ctx.createLinearGradient(0, 0, 0, -rOuter);
    grad.addColorStop(0, petalFill);
    grad.addColorStop(0.75, tipFill);
    grad.addColorStop(1, tipFill);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(-rOuter * 0.44, -rOuter * 0.35, -rOuter * 0.38, -rOuter * 0.94, 0, -rOuter);
    ctx.bezierCurveTo(rOuter * 0.38, -rOuter * 0.94, rOuter * 0.44, -rOuter * 0.35, 0, 0);
    ctx.fill();
    ctx.restore();
  }

  ctx.fillStyle = centerFill;
  ctx.beginPath();
  ctx.arc(0, 0, rInner, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawStemAndLeaves(ctx, startX, startY, endX, endY, leafCount, stemColor, leafColor) {
  ctx.save();
  ctx.strokeStyle = stemColor;
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(startX, startY);
  const ctrlX = (startX + endX) * 0.5 + (endX - startX) * 0.18;
  const ctrlY = (startY + endY) * 0.5;
  ctx.quadraticCurveTo(ctrlX, ctrlY, endX, endY);
  ctx.stroke();

  ctx.fillStyle = leafColor;
  for (let i = 0; i < leafCount; i++) {
    const t = 0.22 + (i / Math.max(1, leafCount)) * 0.48;
    const lx = (1 - t) * (1 - t) * startX + 2 * (1 - t) * t * ctrlX + t * t * endX;
    const ly = (1 - t) * (1 - t) * startY + 2 * (1 - t) * t * ctrlY + t * t * endY;
    const side = i % 2 === 0 ? -1 : 1;
    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(side * (0.45 + (i % 3) * 0.14));
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(side * 22, -14, side * 42, -26);
    ctx.quadraticCurveTo(side * 20, 4, 0, 0);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

export function createMeadowWildflowerAtlas(renderer) {
  const size = 1024;
  const half = size * 0.5;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  const drawQuadrant = (qx, qy, drawer) => {
    ctx.save();
    ctx.beginPath();
    ctx.rect(qx * half + 8, qy * half + 8, half - 16, half - 16);
    ctx.clip();
    ctx.translate(qx * half, qy * half);
    drawer(ctx, half);
    ctx.restore();
  };

  // Q(0,0): Lavender & Violet cluster blossoms (Twilight primary flower accent)
  drawQuadrant(0, 0, (c, q) => {
    const stems = [
      [q * 0.48, q - 6, q * 0.28, q * 0.30, 3],
      [q * 0.50, q - 6, q * 0.50, q * 0.18, 4],
      [q * 0.52, q - 6, q * 0.72, q * 0.28, 3],
      [q * 0.49, q - 6, q * 0.39, q * 0.45, 2],
      [q * 0.51, q - 6, q * 0.62, q * 0.44, 2]
    ];
    stems.forEach(([sx, sy, ex, ey, lc]) => {
      drawStemAndLeaves(c, sx, sy, ex, ey, lc, '#4f6239', '#5a6e42');
    });
    const heads = [
      [q * 0.28, q * 0.30, 5, 36, 8, '#6a538c', '#9d87bf', '#dcd2b0', 0.2],
      [q * 0.50, q * 0.18, 6, 40, 9, '#765e99', '#aa95cc', '#e5dcb6', -0.15],
      [q * 0.72, q * 0.28, 5, 35, 8, '#634d85', '#9580b8', '#d7cda7', 0.45],
      [q * 0.39, q * 0.45, 5, 31, 7, '#7d66a0', '#b29ed1', '#e2d9b8', -0.35],
      [q * 0.62, q * 0.44, 5, 32, 7, '#6d578e', '#a18dc4', '#ddd3b1', 0.1],
      [q * 0.44, q * 0.31, 5, 26, 6, '#8770a9', '#b8a5d6', '#eae3c5', 0.6],
      [q * 0.57, q * 0.29, 5, 27, 6, '#755d96', '#a893c9', '#e3dab9', -0.5]
    ];
    heads.forEach((h) => drawPetalBlossom(c, ...h));
  });

  // Q(1,0): Soft White & Warm Cream open-petal daisy/cosmos blooms (midground sunlit crest)
  drawQuadrant(1, 0, (c, q) => {
    const stems = [
      [q * 0.48, q - 6, q * 0.25, q * 0.34, 3],
      [q * 0.50, q - 6, q * 0.49, q * 0.19, 3],
      [q * 0.52, q - 6, q * 0.74, q * 0.32, 3],
      [q * 0.50, q - 6, q * 0.38, q * 0.48, 2],
      [q * 0.51, q - 6, q * 0.64, q * 0.48, 2]
    ];
    stems.forEach(([sx, sy, ex, ey, lc]) => {
      drawStemAndLeaves(c, sx, sy, ex, ey, lc, '#55683f', '#607447');
    });
    const heads = [
      [q * 0.25, q * 0.34, 7, 36, 9, '#d8d3c0', '#f5f2e6', '#cbb87b', 0.12],
      [q * 0.49, q * 0.19, 8, 42, 10, '#ded9c7', '#fbf9ef', '#d2be80', -0.25],
      [q * 0.74, q * 0.32, 7, 35, 9, '#d3cebb', '#f2efe2', '#c4b175', 0.4],
      [q * 0.38, q * 0.48, 6, 30, 8, '#ddd8c6', '#f7f4e9', '#cbb77a', -0.1],
      [q * 0.64, q * 0.48, 7, 31, 8, '#d5d0be', '#f3f0e4', '#c7b477', 0.32],
      [q * 0.56, q * 0.35, 6, 25, 6, '#e2ddd0', '#faf7ed', '#d4c186', 0.55]
    ];
    heads.forEach((h) => drawPetalBlossom(c, ...h));
  });

  // Q(0,1): Pale Pink & Muted Plum-Magenta wildflower accents
  drawQuadrant(0, 1, (c, q) => {
    const stems = [
      [q * 0.48, q - 6, q * 0.29, q * 0.32, 3],
      [q * 0.50, q - 6, q * 0.50, q * 0.21, 3],
      [q * 0.52, q - 6, q * 0.71, q * 0.33, 3],
      [q * 0.50, q - 6, q * 0.41, q * 0.49, 2],
      [q * 0.51, q - 6, q * 0.62, q * 0.48, 2]
    ];
    stems.forEach(([sx, sy, ex, ey, lc]) => {
      drawStemAndLeaves(c, sx, sy, ex, ey, lc, '#4d5f37', '#586c40');
    });
    const heads = [
      [q * 0.29, q * 0.32, 5, 34, 8, '#8d5370', '#c290aa', '#dfd5b4', 0.18],
      [q * 0.50, q * 0.21, 6, 38, 9, '#9d627e', '#cc9db6', '#e6dec0', -0.2],
      [q * 0.71, q * 0.33, 5, 32, 8, '#69324a', '#965874', '#d8cea9', 0.38],
      [q * 0.41, q * 0.49, 5, 29, 7, '#a8728d', '#d3a9bf', '#e2d9b9', -0.35],
      [q * 0.62, q * 0.48, 5, 28, 7, '#753b54', '#a86d88', '#dcd3b3', 0.25]
    ];
    heads.forEach((h) => drawPetalBlossom(c, ...h));
  });

  // Q(1,1): Warm Ivory & Soft Butter-Yellow accents + feathery cream umbels
  drawQuadrant(1, 1, (c, q) => {
    const stems = [
      [q * 0.49, q - 6, q * 0.27, q * 0.36, 3],
      [q * 0.50, q - 6, q * 0.51, q * 0.20, 4],
      [q * 0.52, q - 6, q * 0.73, q * 0.35, 3],
      [q * 0.50, q - 6, q * 0.40, q * 0.48, 2],
      [q * 0.51, q - 6, q * 0.62, q * 0.46, 2]
    ];
    stems.forEach(([sx, sy, ex, ey, lc]) => {
      drawStemAndLeaves(c, sx, sy, ex, ey, lc, '#55673d', '#627648');
    });
    const heads = [
      [q * 0.27, q * 0.36, 5, 31, 7, '#ccb866', '#e6d892', '#9e8438', 0.14],
      [q * 0.51, q * 0.20, 6, 34, 8, '#d4c377', '#ece1a3', '#a88d40', -0.22],
      [q * 0.73, q * 0.35, 6, 30, 7, '#ddd9c2', '#f3efe0', '#cab980', 0.42],
      [q * 0.40, q * 0.48, 5, 26, 6, '#c7b362', '#e2d48c', '#987e34', -0.15],
      [q * 0.62, q * 0.46, 6, 27, 6, '#d9d3b8', '#f1ede0', '#c7b57a', 0.3]
    ];
    heads.forEach((h) => drawPetalBlossom(c, ...h));
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.encoding = THREE.sRGBEncoding;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  if (renderer && renderer.capabilities) {
    tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  }
  return tex;
}

export function createBroadleafShrubTexture(renderer) {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  // Woody branching stems at bottom
  ctx.strokeStyle = '#332b20';
  ctx.lineCap = 'round';
  for (let b = 0; b < 7; b++) {
    const sx = size * (0.35 + (b / 6) * 0.3);
    const ex = size * (0.14 + (b / 6) * 0.72);
    const ey = size * (0.16 + (b % 3) * 0.1);
    ctx.lineWidth = 6 - (b % 2);
    ctx.beginPath();
    ctx.moveTo(sx, size);
    ctx.quadraticCurveTo((sx + ex) * 0.5, size * 0.58, ex, ey);
    ctx.stroke();
  }

  // Dense overlapping salal / huckleberry-style Pacific Northwest woodland leaves
  let seed = 4192;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let i = 0; i < 86; i++) {
    const cx = size * (0.14 + rand() * 0.72);
    const cy = size * (0.12 + rand() * 0.76);
    const rx = 24 + rand() * 26;
    const ry = 13 + rand() * 14;
    const rot = (rand() - 0.5) * Math.PI * 1.4;
    const shade = 0.72 + rand() * 0.35;
    const r = Math.round(38 * shade);
    const g = Math.round(64 * shade);
    const b = Math.round(35 * shade);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = `rgba(${Math.min(255, r + 24)},${Math.min(255, g + 28)},${Math.min(255, b + 16)},0.45)`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-rx * 0.8, 0);
    ctx.lineTo(rx * 0.8, 0);
    ctx.stroke();
    ctx.restore();
  }

  // Tiny sparse woodland white shrub buds
  for (let k = 0; k < 14; k++) {
    const bx = size * (0.2 + rand() * 0.6);
    const by = size * (0.14 + rand() * 0.45);
    ctx.fillStyle = 'rgba(228, 226, 210, 0.88)';
    ctx.beginPath();
    ctx.arc(bx, by, 4 + rand() * 3, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.encoding = THREE.sRGBEncoding;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  if (renderer && renderer.capabilities) {
    tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  }
  return tex;
}

export function createMeadowGroundComposite(renderer, loaded) {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  const leafy = loaded['meadow-ground-map'] && loaded['meadow-ground-map'].image;
  const soil = loaded['meadow-soil-map'] && loaded['meadow-soil-map'].image;
  const moss = loaded['meadow-moss-map'] && loaded['meadow-moss-map'].image;

  if (leafy && leafy.width > 0) {
    ctx.drawImage(leafy, 0, 0, size, size);
  } else {
    ctx.fillStyle = '#4f5e38';
    ctx.fillRect(0, 0, size, size);
  }

  if (soil && soil.width > 0) {
    ctx.globalAlpha = 0.28;
    ctx.drawImage(soil, 0, 0, size, size);
    ctx.globalAlpha = 1.0;
  }

  if (moss && moss.width > 0) {
    ctx.globalAlpha = 0.22;
    ctx.drawImage(moss, 0, 0, size, size);
    ctx.globalAlpha = 1.0;
  }

  // Soft muted olive-meadow glaze so ground stays cohesive with grass tufts
  ctx.fillStyle = 'rgba(84, 98, 56, 0.14)';
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.encoding = THREE.sRGBEncoding;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  if (renderer && renderer.capabilities) {
    tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  }
  return tex;
}

export async function preloadMeadowTextures(renderer, sharedTextures, onProgress = null) {
  if (sharedTextures._meadowLoaded) {
    if (onProgress) onProgress(100, 'Meadow textures ready');
    return sharedTextures;
  }

  const tl = new THREE.TextureLoader();
  tl.setCrossOrigin('anonymous');

  const loadOne = (item) => new Promise((resolve) => {
    tl.load(
      item.url,
      (tex) => {
        if (item.srgb) tex.encoding = THREE.sRGBEncoding;
        const isCutout = item.key.includes('grass1') || item.key.includes('grass2');
        tex.wrapS = tex.wrapT = isCutout ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
        if (renderer && renderer.capabilities) {
          tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
        }
        resolve(tex);
      },
      undefined,
      () => {
        resolve(createFallbackTexture(item.key, item.srgb, renderer));
      }
    );
  });

  const total = MEADOW_REMOTE_ASSETS.length + 3; // +2 for packed atlases, +1 for meadow audio
  let done = 0;

  if (onProgress) {
    onProgress(4, 'Loading Twilight meadow textures…');
  }

  const concurrency = 4;
  let cursor = 0;
  const worker = async () => {
    while (cursor < MEADOW_REMOTE_ASSETS.length) {
      const idx = cursor++;
      const item = MEADOW_REMOTE_ASSETS[idx];
      const tex = await loadOne(item);
      sharedTextures[item.key] = tex;
      done++;
      if (onProgress) {
        onProgress(Math.round((done / total) * 100), `Loaded ${item.label} (${done}/${total})`);
      }
    }
  };

  await Promise.all(Array.from({ length: concurrency }, () => worker()));

  sharedTextures['meadow-wildflower-atlas'] = createMeadowWildflowerAtlas(renderer);
  done++;
  if (onProgress) {
    onProgress(Math.round((done / total) * 100), `Prepared wildflower atlas (${done}/${total})`);
  }

  sharedTextures['meadow-shrub-map'] = createBroadleafShrubTexture(renderer);
  sharedTextures['meadow-composite-ground'] = createMeadowGroundComposite(renderer, sharedTextures);
  done++;
  if (onProgress) {
    onProgress(Math.round((done / total) * 100), `Loading meadow audio (${done}/${total})`);
  }

  if (typeof fetch === 'function') {
    try {
      const res = await fetch('/assets/audio/meadow.mp3');
      if (res.ok) {
        sharedTextures['meadow-audio'] = await res.arrayBuffer();
      }
    } catch {
      // Handled lazily by ForestAudioEngine if fetch is deferred
    }
  }
  done++;
  if (onProgress) {
    onProgress(100, 'Ready · Meadow destination assets loaded');
  }

  sharedTextures._meadowLoaded = true;
  return sharedTextures;
}
