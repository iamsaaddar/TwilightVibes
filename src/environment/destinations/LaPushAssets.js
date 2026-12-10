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

function createCoastalShrubTextures(renderer) {
  const S = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = colorCanvas.height = S;
  const ctx = colorCanvas.getContext('2d');

  const alphaCanvas = document.createElement('canvas');
  alphaCanvas.width = alphaCanvas.height = S;
  const actx = alphaCanvas.getContext('2d');

  ctx.fillStyle = '#1f331e';
  ctx.fillRect(0, 0, S, S);
  actx.fillStyle = '#000000';
  actx.fillRect(0, 0, S, S);

  const rand = createSeededRand(55913);

  // Woody coastal salal stems fanning from base
  for (let s = 0; s < 14; s++) {
    const startX = S * 0.5 + (rand() - 0.5) * 48;
    const endX = S * (0.14 + (s / 13) * 0.72) + (rand() - 0.5) * 32;
    const endY = S * (0.16 + rand() * 0.46);
    ctx.strokeStyle = 'rgba(62, 50, 38, 0.9)';
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(startX, S * 0.96);
    ctx.quadraticCurveTo((startX + endX) * 0.5, S * 0.6, endX, endY);
    ctx.stroke();

    actx.strokeStyle = '#ffffff';
    actx.lineWidth = 3.2;
    actx.beginPath();
    actx.moveTo(startX, S * 0.96);
    actx.quadraticCurveTo((startX + endX) * 0.5, S * 0.6, endX, endY);
    actx.stroke();
  }

  // Broad waxy Pacific Northwest salal / huckleberry leaves
  for (let i = 0; i < 420; i++) {
    const spread = Math.pow(rand(), 0.72);
    const angle = -Math.PI * 0.5 + (rand() - 0.5) * Math.PI * 0.92;
    const dist = spread * S * 0.43;
    const lx = S * 0.5 + Math.cos(angle) * dist * 1.1;
    const ly = S * 0.88 + Math.sin(angle) * dist * 1.05;
    if (ly < 24 || lx < 18 || lx > S - 18) continue;

    const rw = 10 + rand() * 14;
    const rh = 15 + rand() * 18;
    const rot = angle + Math.PI * 0.5 + (rand() - 0.5) * 0.7;

    const shade = rand();
    const r = shade < 0.4 ? 32 + rand() * 18 : shade < 0.82 ? 48 + rand() * 24 : 68 + rand() * 28;
    const g = shade < 0.4 ? 54 + rand() * 22 : shade < 0.82 ? 78 + rand() * 30 : 102 + rand() * 28;
    const b = shade < 0.4 ? 30 + rand() * 16 : shade < 0.82 ? 42 + rand() * 18 : 54 + rand() * 22;

    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(rot);
    ctx.fillStyle = `rgb(${r | 0},${g | 0},${b | 0})`;
    ctx.beginPath();
    ctx.ellipse(0, 0, rw, rh, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    actx.save();
    actx.translate(lx, ly);
    actx.rotate(rot);
    actx.fillStyle = '#ffffff';
    actx.beginPath();
    actx.ellipse(0, 0, rw, rh, 0, 0, Math.PI * 2);
    actx.fill();
    actx.restore();
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.encoding = THREE.sRGBEncoding;
  map.wrapS = map.wrapT = THREE.ClampToEdgeWrapping;
  const alpha = new THREE.CanvasTexture(alphaCanvas);
  alpha.wrapS = alpha.wrapT = THREE.ClampToEdgeWrapping;

  if (renderer && renderer.capabilities) {
    const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    map.anisotropy = aniso;
    alpha.anisotropy = aniso;
  }

  return { map, alpha };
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

function createPhase1GuideTexture(renderer) {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#5f605d';
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.lineWidth = 1;
  for (let i = 0; i <= 8; i++) {
    const p = (i / 8) * size;
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(size, p);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.encoding = THREE.sRGBEncoding;
  if (renderer && renderer.capabilities) {
    tex.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  }
  return tex;
}

function createCoastalSandTextures(renderer) {
  const S = 512;
  const diffCanvas = document.createElement('canvas');
  diffCanvas.width = diffCanvas.height = S;
  const ctx = diffCanvas.getContext('2d');

  const norCanvas = document.createElement('canvas');
  norCanvas.width = norCanvas.height = S;
  const nctx = norCanvas.getContext('2d');

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = roughCanvas.height = S;
  const rctx = roughCanvas.getContext('2d');

  const rand = createSeededRand(41827);

  // Cold muted Pacific Northwest grey-brown basaltic sand base
  ctx.fillStyle = '#5a5750';
  ctx.fillRect(0, 0, S, S);
  nctx.fillStyle = 'rgb(128,128,255)';
  nctx.fillRect(0, 0, S, S);
  rctx.fillStyle = 'rgb(232,232,232)';
  rctx.fillRect(0, 0, S, S);

  // Subtle wind- & tide-swept sand ripple bands
  for (let y = 0; y < S; y += 2) {
    const wave = Math.sin((y / S) * Math.PI * 16) * 0.5 + 0.5;
    const tone = Math.round(78 + wave * 20);
    ctx.fillStyle = `rgba(${tone + 6}, ${tone + 3}, ${tone - 3}, 0.16)`;
    ctx.fillRect(0, y, S, 2);

    const ny = Math.round(128 + Math.cos((y / S) * Math.PI * 16) * 16);
    nctx.fillStyle = `rgb(128, ${ny}, 252)`;
    nctx.fillRect(0, y, S, 2);
  }

  // Organic damp/dry sand mottling patches
  for (let i = 0; i < 180; i++) {
    const x = rand() * S;
    const y = rand() * S;
    const r = 14 + rand() * 44;
    const dark = rand() < 0.55;
    const g = ctx.createRadialGradient(x, y, 2, x, y, r);
    g.addColorStop(0, dark ? 'rgba(64,61,56,0.22)' : 'rgba(112,108,99,0.20)');
    g.addColorStop(1, 'rgba(90,87,80,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();

    const rg = rctx.createRadialGradient(x, y, 2, x, y, r);
    rg.addColorStop(0, dark ? 'rgba(195,195,195,0.28)' : 'rgba(246,246,246,0.24)');
    rg.addColorStop(1, 'rgba(232,232,232,0)');
    rctx.fillStyle = rg;
    rctx.beginPath();
    rctx.arc(x, y, r, 0, Math.PI * 2);
    rctx.fill();
  }

  // Fine basalt, quartz & shell sand grit + tiny dark pebbles
  for (let i = 0; i < 5200; i++) {
    const gx = rand() * S;
    const gy = rand() * S;
    const isPebble = i % 37 === 0;
    const sz = isPebble ? 1.8 + rand() * 2.6 : 0.8 + rand() * 1.4;
    const v = rand();
    if (isPebble) {
      ctx.fillStyle = v < 0.65 ? 'rgba(42,41,39,0.72)' : 'rgba(118,112,102,0.65)';
    } else if (v < 0.45) {
      ctx.fillStyle = 'rgba(54,52,48,0.42)';
    } else if (v < 0.85) {
      ctx.fillStyle = 'rgba(108,104,95,0.36)';
    } else {
      ctx.fillStyle = 'rgba(136,130,118,0.32)';
    }
    ctx.fillRect(gx, gy, sz, sz);

    if (i % 3 === 0) {
      const nx = Math.round(112 + rand() * 32);
      const ny = Math.round(112 + rand() * 32);
      nctx.fillStyle = `rgba(${nx}, ${ny}, 248, 0.55)`;
      nctx.fillRect(gx, gy, sz, sz);
    }
  }

  const map = new THREE.CanvasTexture(diffCanvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.encoding = THREE.sRGBEncoding;

  const nor = new THREE.CanvasTexture(norCanvas);
  nor.wrapS = nor.wrapT = THREE.RepeatWrapping;

  const rough = new THREE.CanvasTexture(roughCanvas);
  rough.wrapS = rough.wrapT = THREE.RepeatWrapping;

  if (renderer && renderer.capabilities) {
    const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    map.anisotropy = aniso;
    nor.anisotropy = aniso;
    rough.anisotropy = aniso;
  }
  return { map, nor, rough };
}

function createBleachedDriftwoodTexture(renderer) {
  const S = 512;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = S;
  const ctx = canvas.getContext('2d');
  const rand = createSeededRand(63209);

  // Sun- & salt-bleached Pacific Northwest driftwood pale grey-taupe
  ctx.fillStyle = '#7e786f';
  ctx.fillRect(0, 0, S, S);

  // Long fibrous wood grain striations & weathered splits
  for (let i = 0; i < 640; i++) {
    const x = rand() * S;
    const w = 1 + rand() * 4.5;
    const tone = rand();
    if (tone < 0.25) {
      ctx.fillStyle = 'rgba(54, 49, 44, 0.34)';
    } else if (tone < 0.72) {
      ctx.fillStyle = 'rgba(116, 110, 101, 0.32)';
    } else {
      ctx.fillStyle = 'rgba(164, 158, 147, 0.30)';
    }
    ctx.fillRect(x, 0, w, S);
  }

  // Deep weathered longitudinal check cracks
  for (let c = 0; c < 42; c++) {
    let cx = rand() * S;
    ctx.strokeStyle = c % 3 === 0 ? 'rgba(38, 35, 31, 0.65)' : 'rgba(176, 170, 158, 0.42)';
    ctx.lineWidth = 0.9 + rand() * 1.6;
    ctx.beginPath();
    ctx.moveTo(cx, 0);
    for (let y = 32; y <= S; y += 32) {
      cx += (rand() - 0.5) * 6;
      ctx.lineTo(cx, y);
    }
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.encoding = THREE.sRGBEncoding;
  if (renderer && renderer.capabilities) {
    tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  }
  return tex;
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
  done++;
  if (onProgress) {
    onProgress(Math.round((done / total) * 100), `Prepared coastal understory (${done}/${total})`);
  }

  const sand = createCoastalSandTextures(renderer);
  sharedTextures['lapush-sand-map'] = sand.map;
  sharedTextures['lapush-sand-nor'] = sand.nor;
  sharedTextures['lapush-sand-rough'] = sand.rough;
  sharedTextures['lapush-driftwood-map'] = createBleachedDriftwoodTexture(renderer);
  done++;
  if (onProgress) {
    onProgress(Math.round((done / total) * 100), `Prepared coastal sand & driftwood (${done}/${total})`);
  }

  sharedTextures['lapush-forest-composite'] = createCoastalForestComposite(renderer, sharedTextures);
  sharedTextures['lapush-guide-surface'] = createPhase1GuideTexture(renderer);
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
