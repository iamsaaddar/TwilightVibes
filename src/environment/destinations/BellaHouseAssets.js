const THREE = window.THREE;

function seededRand(seed = 200811) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeNormalFromHeight(heightFn, w, h, strength = 1.9) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(w, h);
  const d = img.data;
  const grid = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      grid[y * w + x] = heightFn(x, y, w, h);
    }
  }
  for (let y = 0; y < h; y++) {
    const ym = (y - 1 + h) % h;
    const yp = (y + 1) % h;
    for (let x = 0; x < w; x++) {
      const xm = (x - 1 + w) % w;
      const xp = (x + 1) % w;
      const dx = (grid[y * w + xp] - grid[y * w + xm]) * strength;
      const dy = (grid[yp * w + x] - grid[ym * w + x]) * strength;
      const len = Math.hypot(dx, dy, 1) || 1;
      const idx = (y * w + x) * 4;
      d[idx] = ((-dx / len) * 0.5 + 0.5) * 255;
      d[idx + 1] = ((-dy / len) * 0.5 + 0.5) * 255;
      d[idx + 2] = ((1 / len) * 0.5 + 0.5) * 255;
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createLawnTextures() {
  const rand = seededRand(84192);
  const w = 512;
  const h = 512;
  const colCanvas = document.createElement('canvas');
  colCanvas.width = w;
  colCanvas.height = h;
  const ctx = colCanvas.getContext('2d');

  // Damp Pacific Northwest patchy olive/mossy turf base
  ctx.fillStyle = '#4f5d38';
  ctx.fillRect(0, 0, w, h);

  // Dark damp soil & moss patches
  for (let i = 0; i < 420; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const r = 8 + rand() * 34;
    const grad = ctx.createRadialGradient(x, y, 2, x, y, r);
    const tone = rand();
    if (tone < 0.34) {
      grad.addColorStop(0, 'rgba(62, 54, 40, 0.38)');
    } else if (tone < 0.72) {
      grad.addColorStop(0, 'rgba(92, 108, 56, 0.34)');
    } else {
      grad.addColorStop(0, 'rgba(72, 86, 46, 0.32)');
    }
    grad.addColorStop(1, 'rgba(70, 82, 46, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Fine dense grass blades
  for (let i = 0; i < 6800; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const len = 3 + rand() * 7;
    const ang = -Math.PI * 0.5 + (rand() - 0.5) * 0.9;
    const shade = rand();
    ctx.strokeStyle =
      shade < 0.32
        ? 'rgba(54, 68, 36, 0.65)'
        : shade < 0.75
          ? 'rgba(96, 114, 58, 0.60)'
          : 'rgba(132, 138, 72, 0.52)';
    ctx.lineWidth = 1.0 + rand() * 0.9;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    ctx.stroke();
  }

  const map = new THREE.CanvasTexture(colCanvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.encoding = THREE.sRGBEncoding;

  const nor = makeNormalFromHeight((x, y) => (
    Math.sin(x * 0.14) * Math.cos(y * 0.14) * 0.45 +
    Math.sin(x * 0.42 + y * 0.37) * 0.35 +
    Math.cos(x * 0.85 - y * 0.71) * 0.2
  ), 256, 256, 1.8);

  return { map, nor };
}

function createWetRoadAndConcreteTextures() {
  const rand = seededRand(53219);
  const s = 512;

  // 1. Wet dark tar-and-chip street & wet driveway asphalt
  const roadCanvas = document.createElement('canvas');
  roadCanvas.width = s;
  roadCanvas.height = s;
  const rctx = roadCanvas.getContext('2d');
  rctx.fillStyle = '#333638';
  rctx.fillRect(0, 0, s, s);

  for (let i = 0; i < 220; i++) {
    const x = rand() * s;
    const y = rand() * s;
    const rad = 18 + rand() * 52;
    const g = rctx.createRadialGradient(x, y, 2, x, y, rad);
    const v = 38 + Math.floor(rand() * 34);
    g.addColorStop(0, `rgba(${v},${v + 2},${v + 3},0.28)`);
    g.addColorStop(1, `rgba(${v},${v},${v},0)`);
    rctx.fillStyle = g;
    rctx.beginPath();
    rctx.arc(x, y, rad, 0, Math.PI * 2);
    rctx.fill();
  }
  for (let i = 0; i < 14000; i++) {
    const x = rand() * s;
    const y = rand() * s;
    const v = 32 + Math.floor(rand() * 78);
    rctx.fillStyle = `rgba(${v + 4},${v + 2},${v - 2},0.42)`;
    rctx.fillRect(x, y, 1 + rand() * 1.8, 1 + rand() * 1.8);
  }

  const roadMap = new THREE.CanvasTexture(roadCanvas);
  roadMap.wrapS = roadMap.wrapT = THREE.RepeatWrapping;
  roadMap.encoding = THREE.sRGBEncoding;

  // Roughness map for damp wheel tracks & asphalt variation
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = s;
  roughCanvas.height = s;
  const rc = roughCanvas.getContext('2d');
  rc.fillStyle = '#7e7e7e';
  rc.fillRect(0, 0, s, s);
  for (let i = 0; i < 260; i++) {
    const x = rand() * s;
    const y = rand() * s;
    const rad = 16 + rand() * 48;
    const g = rc.createRadialGradient(x, y, 2, x, y, rad);
    const lum = rand() < 0.45 ? 52 : 168;
    g.addColorStop(0, `rgba(${lum},${lum},${lum},0.45)`);
    g.addColorStop(1, `rgba(128,128,128,0)`);
    rc.fillStyle = g;
    rc.beginPath();
    rc.arc(x, y, rad, 0, Math.PI * 2);
    rc.fill();
  }
  const roadRough = new THREE.CanvasTexture(roughCanvas);
  roadRough.wrapS = roadRough.wrapT = THREE.RepeatWrapping;

  const roadNor = makeNormalFromHeight((x, y) => (
    Math.sin(x * 0.45) * Math.cos(y * 0.45) * 0.4 +
    Math.sin(x * 1.3 + y * 0.9) * 0.35
  ), 256, 256, 2.2);

  // 2. Weathered PNW front walkway & curb concrete
  const concCanvas = document.createElement('canvas');
  concCanvas.width = s;
  concCanvas.height = s;
  const cctx = concCanvas.getContext('2d');
  cctx.fillStyle = '#6f736d';
  cctx.fillRect(0, 0, s, s);
  for (let i = 0; i < 180; i++) {
    const x = rand() * s;
    const y = rand() * s;
    const rad = 12 + rand() * 38;
    const g = cctx.createRadialGradient(x, y, 2, x, y, rad);
    const moss = rand() < 0.25;
    g.addColorStop(0, moss ? 'rgba(66,78,52,0.34)' : 'rgba(92,96,92,0.30)');
    g.addColorStop(1, 'rgba(110,114,108,0)');
    cctx.fillStyle = g;
    cctx.beginPath();
    cctx.arc(x, y, rad, 0, Math.PI * 2);
    cctx.fill();
  }
  // Expansion joints
  cctx.strokeStyle = 'rgba(42,46,42,0.48)';
  cctx.lineWidth = 3;
  for (let y = 128; y < s; y += 128) {
    cctx.beginPath();
    cctx.moveTo(0, y);
    cctx.lineTo(s, y);
    cctx.stroke();
  }
  const concreteMap = new THREE.CanvasTexture(concCanvas);
  concreteMap.wrapS = concreteMap.wrapT = THREE.RepeatWrapping;
  concreteMap.encoding = THREE.sRGBEncoding;

  return { roadMap, roadRough, roadNor, concreteMap };
}

function createFieldstoneWallTextures() {
  const rand = seededRand(99214);
  const w = 512;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');

  // Deep mossy mortar shadow backing
  ctx.fillStyle = '#272c22';
  ctx.fillRect(0, 0, w, h);

  const heights = new Float32Array(w * h);
  const rows = 5;
  const rowH = h / rows;

  for (let r = 0; r < rows; r++) {
    let x = -rand() * 24;
    while (x < w) {
      const sw = 38 + rand() * 56;
      const sh = rowH * (0.76 + rand() * 0.22);
      const y = r * rowH + (rowH - sh) * 0.5;
      const base = 62 + Math.floor(rand() * 44);
      const moss = rand() < 0.42;
      ctx.fillStyle = moss
        ? `rgb(${base - 4}, ${base + 12}, ${base - 8})`
        : `rgb(${base + 4}, ${base + 2}, ${base - 2})`;

      ctx.beginPath();
      ctx.roundRect(x + 2, y + 2, sw - 4, sh - 4, 6);
      ctx.fill();

      // Highlight top bevel
      ctx.strokeStyle = 'rgba(170,174,162,0.22)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(x + 6, y + 4);
      ctx.lineTo(x + sw - 8, y + 4);
      ctx.stroke();

      const x0 = Math.max(0, Math.floor(x + 2));
      const x1 = Math.min(w - 1, Math.floor(x + sw - 2));
      const y0 = Math.max(0, Math.floor(y + 2));
      const y1 = Math.min(h - 1, Math.floor(y + sh - 2));
      for (let py = y0; py <= y1; py++) {
        for (let px = x0; px <= x1; px++) {
          heights[py * w + px] = 0.75 + Math.sin(px * 0.35 + py * 0.28) * 0.15;
        }
      }
      x += sw;
    }
  }

  const map = new THREE.CanvasTexture(c);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.encoding = THREE.sRGBEncoding;

  const nor = makeNormalFromHeight((x, y) => heights[y * w + x], w, h, 3.2);
  return { map, nor };
}

function drawMapleLeaf(ctx, cx, cy, size, rot, fill, veinColor) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rot);
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(0, size * 0.55);
  ctx.lineTo(-size * 0.14, size * 0.25);
  ctx.lineTo(-size * 0.62, size * 0.28);
  ctx.lineTo(-size * 0.42, -size * 0.02);
  ctx.lineTo(-size * 0.68, -size * 0.28);
  ctx.lineTo(-size * 0.24, -size * 0.26);
  ctx.lineTo(-size * 0.28, -size * 0.65);
  ctx.lineTo(0, -size * 0.85);
  ctx.lineTo(size * 0.28, -size * 0.65);
  ctx.lineTo(size * 0.24, -size * 0.26);
  ctx.lineTo(size * 0.68, -size * 0.28);
  ctx.lineTo(size * 0.42, -size * 0.02);
  ctx.lineTo(size * 0.62, size * 0.28);
  ctx.lineTo(size * 0.14, size * 0.25);
  ctx.closePath();
  ctx.fill();

  if (veinColor) {
    ctx.strokeStyle = veinColor;
    ctx.lineWidth = Math.max(1, size * 0.04);
    ctx.beginPath();
    ctx.moveTo(0, size * 0.62);
    ctx.lineTo(0, -size * 0.65);
    ctx.moveTo(0, 0);
    ctx.lineTo(-size * 0.42, -size * 0.2);
    ctx.moveTo(0, 0);
    ctx.lineTo(size * 0.42, -size * 0.2);
    ctx.stroke();
  }
  ctx.restore();
}

function createMapleCanopyTextures(variant = 'gold') {
  const rand = seededRand(variant === 'gold' ? 77101 : 77209);
  const s = 512;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d');

  const ac = document.createElement('canvas');
  ac.width = s;
  ac.height = s;
  const actx = ac.getContext('2d');
  actx.fillStyle = '#000000';
  actx.fillRect(0, 0, s, s);

  const leafCount = variant === 'gold' ? 92 : 115;
  const cx = s * 0.5;
  const cy = s * 0.5;

  // Fine dark twigs radiating from center
  for (let b = 0; b < 9; b++) {
    const ang = (b / 9) * Math.PI * 2 + rand() * 0.35;
    const len = 100 + rand() * 115;
    const ex = cx + Math.cos(ang) * len;
    const ey = cy + Math.sin(ang) * len;
    ctx.strokeStyle = '#332d22';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(ex, ey);
    ctx.stroke();

    actx.strokeStyle = '#ffffff';
    actx.lineWidth = 3.5;
    actx.beginPath();
    actx.moveTo(cx, cy);
    actx.lineTo(ex, ey);
    actx.stroke();
  }

  const goldPalette = ['#dfb237', '#cfa02c', '#9fa338', '#687933', '#e8c448', '#b88c28'];
  const rustPalette = ['#b86d42', '#9d5836', '#c6824e', '#7c4c34', '#ab653e'];
  const pal = variant === 'gold' ? goldPalette : rustPalette;

  for (let i = 0; i < leafCount; i++) {
    const ang = rand() * Math.PI * 2;
    const dist = Math.sqrt(rand()) * 195;
    const lx = cx + Math.cos(ang) * dist;
    const ly = cy + Math.sin(ang) * dist;
    const size = (variant === 'gold' ? 28 : 22) + rand() * 24;
    const rot = rand() * Math.PI * 2;
    const fill = pal[Math.floor(rand() * pal.length)];

    drawMapleLeaf(ctx, lx, ly, size, rot, fill, 'rgba(65,55,22,0.35)');
    drawMapleLeaf(actx, lx, ly, size, rot, '#ffffff', null);
  }

  const map = new THREE.CanvasTexture(c);
  map.encoding = THREE.sRGBEncoding;
  const alpha = new THREE.CanvasTexture(ac);
  return { map, alpha };
}

function createBoxwoodAndFallenLeafTextures() {
  const rand = seededRand(64217);
  const s = 512;

  // Clipped dark boxwood hedge foliage
  const bc = document.createElement('canvas');
  bc.width = s;
  bc.height = s;
  const bctx = bc.getContext('2d');
  bctx.fillStyle = '#24351e';
  bctx.fillRect(0, 0, s, s);
  for (let i = 0; i < 4200; i++) {
    const x = rand() * s;
    const y = rand() * s;
    const rx = 4 + rand() * 7;
    const ry = 2.5 + rand() * 4.5;
    const rot = rand() * Math.PI;
    const tone = rand();
    bctx.fillStyle =
      tone < 0.34 ? '#1d2d18' : tone < 0.76 ? '#2f4524' : '#435a2f';
    bctx.save();
    bctx.translate(x, y);
    bctx.rotate(rot);
    bctx.beginPath();
    bctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    bctx.fill();
    bctx.restore();
  }
  const boxwoodMap = new THREE.CanvasTexture(bc);
  boxwoodMap.wrapS = boxwoodMap.wrapT = THREE.RepeatWrapping;
  boxwoodMap.encoding = THREE.sRGBEncoding;

  // Single crisp maple leaf card (for scattered fallen yellow leaves on lawn & wet road)
  const lc = document.createElement('canvas');
  lc.width = 128;
  lc.height = 128;
  const lctx = lc.getContext('2d');
  drawMapleLeaf(lctx, 64, 64, 52, 0.25, '#e2b83e', 'rgba(88,68,20,0.45)');
  const fallenLeafMap = new THREE.CanvasTexture(lc);
  fallenLeafMap.encoding = THREE.sRGBEncoding;

  return { boxwoodMap, fallenLeafMap };
}

export async function preloadBellaHouseAssets(renderer, sharedTextures, onProgress = null) {
  if (!sharedTextures) {
    throw new Error('Shared texture cache is required for Bella house assets.');
  }

  if (onProgress) onProgress(6, 'Preparing Forks neighborhood surfaces…');

  if (!sharedTextures['bella-lawn-map']) {
    const { map, nor } = createLawnTextures();
    sharedTextures['bella-lawn-map'] = map;
    sharedTextures['bella-lawn-nor'] = nor;
  }
  if (!sharedTextures['bella-road-map']) {
    const { roadMap, roadRough, roadNor, concreteMap } = createWetRoadAndConcreteTextures();
    sharedTextures['bella-road-map'] = roadMap;
    sharedTextures['bella-road-rough'] = roadRough;
    sharedTextures['bella-road-nor'] = roadNor;
    sharedTextures['bella-concrete-map'] = concreteMap;
  }
  if (!sharedTextures['bella-wall-map']) {
    const { map, nor } = createFieldstoneWallTextures();
    sharedTextures['bella-wall-map'] = map;
    sharedTextures['bella-wall-nor'] = nor;
  }
  if (!sharedTextures['bella-maple-map']) {
    const gold = createMapleCanopyTextures('gold');
    sharedTextures['bella-maple-map'] = gold.map;
    sharedTextures['bella-maple-alpha'] = gold.alpha;
    const rust = createMapleCanopyTextures('rust');
    sharedTextures['bella-rust-map'] = rust.map;
    sharedTextures['bella-rust-alpha'] = rust.alpha;
  }
  if (!sharedTextures['bella-boxwood-map']) {
    const { boxwoodMap, fallenLeafMap } = createBoxwoodAndFallenLeafTextures();
    sharedTextures['bella-boxwood-map'] = boxwoodMap;
    sharedTextures['bella-fallen-leaf-map'] = fallenLeafMap;
  }

  if (onProgress) onProgress(26, 'Loading Swan house 3D model…');

  if (!sharedTextures['bella-house-glb']) {
    if (!THREE.GLTFLoader) {
      throw new Error('Three.js GLTFLoader is unavailable in this environment.');
    }
    const loader = new THREE.GLTFLoader();
    const gltf = await new Promise((resolve, reject) => {
      loader.load(
        '/assets/models/bellahouse.glb',
        (loaded) => resolve(loaded),
        (xhr) => {
          if (onProgress && xhr && xhr.total > 0) {
            const pct = 26 + Math.min(64, Math.round((xhr.loaded / xhr.total) * 64));
            onProgress(pct, 'Loading Swan house 3D model…');
          }
        },
        (err) => reject(err || new Error('Failed to load /assets/models/bellahouse.glb'))
      );
    });

    const sceneRoot = gltf.scene || (gltf.scenes && gltf.scenes[0]);
    if (!sceneRoot) {
      throw new Error('bellahouse.glb did not contain a 3D scene.');
    }

    sceneRoot.updateMatrixWorld(true);
    const fullBox = new THREE.Box3().setFromObject(sceneRoot);

    sceneRoot.traverse((obj) => {
      // Hide SketchUp's flat rectangular ground box and short ramp slab underneath so yard terrain & sloped driveway fit cleanly
      if (obj.name === 'SketchUp.658' || obj.name === 'SketchUp_658' || obj.name === 'SketchUp.097' || obj.name === 'SketchUp_097') {
        obj.visible = false;
        return;
      }
      if (obj.isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach((m) => {
          if (!m) return;
          if (m.map) m.map.encoding = THREE.sRGBEncoding;
          if (m.emissiveMap) m.emissiveMap.encoding = THREE.sRGBEncoding;
          const mname = (m.name || '').toLowerCase();
          if (mname.includes('glass')) {
            m.roughness = 0.08;
            m.metalness = 0.12;
          } else if (mname.includes('cladding') || mname === 'material_1') {
            m.roughness = 0.78;
            m.metalness = 0.02;
          } else if (mname.includes('asphalt') || mname === 'material_2') {
            m.roughness = 0.86;
            m.metalness = 0.02;
          } else {
            m.roughness = Math.max(0.55, typeof m.roughness === 'number' ? m.roughness : 0.8);
            m.metalness = 0.03;
          }
        });
      }
    });

    const box = new THREE.Box3();
    sceneRoot.traverse((obj) => {
      if (obj.isMesh && obj.visible) {
        box.expandByObject(obj);
      }
    });

    sharedTextures['bella-house-glb'] = sceneRoot;
    sharedTextures['bella-house-fullbounds'] = fullBox;
    sharedTextures['bella-house-bounds'] = box;
  }

  if (onProgress) onProgress(80, 'Loading Bella\'s truck 3D model…');

  if (!sharedTextures['bella-truck-glb']) {
    if (!THREE.GLTFLoader) {
      throw new Error('Three.js GLTFLoader is unavailable in this environment.');
    }
    const loader = new THREE.GLTFLoader();
    if (THREE.DRACOLoader) {
      const dracoLoader = new THREE.DRACOLoader();
      dracoLoader.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.4.1/');
      loader.setDRACOLoader(dracoLoader);
    }
    const truckGltf = await new Promise((resolve, reject) => {
      loader.load(
        '/assets/models/bellatruck.glb',
        (loaded) => resolve(loaded),
        (xhr) => {
          if (onProgress && xhr && xhr.total > 0) {
            const pct = 80 + Math.min(18, Math.round((xhr.loaded / xhr.total) * 18));
            onProgress(pct, 'Loading Bella\'s truck 3D model…');
          }
        },
        (err) => reject(err || new Error('Failed to load /assets/models/bellatruck.glb'))
      );
    });

    const truckRoot = truckGltf.scene || (truckGltf.scenes && truckGltf.scenes[0]);
    if (!truckRoot) {
      throw new Error('bellatruck.glb did not contain a 3D scene.');
    }

    truckRoot.updateMatrixWorld(true);
    truckRoot.traverse((obj) => {
      if (obj.isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach((m) => {
          if (!m) return;
          if (m.map) m.map.encoding = THREE.sRGBEncoding;
          if (m.emissiveMap) m.emissiveMap.encoding = THREE.sRGBEncoding;
          m.roughness = Math.max(0.35, typeof m.roughness === 'number' ? m.roughness : 0.75);
          m.metalness = Math.max(0.15, typeof m.metalness === 'number' ? m.metalness : 0.25);
        });
      }
    });

    sharedTextures['bella-truck-glb'] = truckRoot;
  }

  if (renderer && renderer.compile) {
    // Ensure crisp anisotropy on newly synthesized ground/road maps
    const maxAniso = renderer.capabilities && renderer.capabilities.getMaxAnisotropy
      ? Math.min(8, renderer.capabilities.getMaxAnisotropy())
      : 4;
    ['bella-lawn-map', 'bella-road-map', 'bella-concrete-map', 'bella-wall-map'].forEach((k) => {
      if (sharedTextures[k]) sharedTextures[k].anisotropy = maxAniso;
    });
  }

  if (onProgress) onProgress(100, 'Swan house scene ready');
  return sharedTextures;
}

const HIDDEN_SKETCHUP_NODES = new Set([
  'SketchUp.658',
  'SketchUp_658',
  'SketchUp.097',
  'SketchUp_097'
]);

function isNodeOrAncestorHiddenPlinth(obj) {
  let cur = obj;
  while (cur) {
    if (cur.name && HIDDEN_SKETCHUP_NODES.has(cur.name)) return true;
    cur = cur.parent;
  }
  return false;
}

export function createMergedBellaHouseGroup(
  sharedScene,
  fullBox,
  anchor = { x: 1.30, y: -1.22, z: -0.38 },
  onCloneMaterial = null,
  disposables = null
) {
  const group = new THREE.Group();
  group.name = 'BellaHouseMergedModel';
  if (!sharedScene) return group;

  sharedScene.updateMatrixWorld(true);

  const clonedMatMap = new Map();
  const buckets = new Map();
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();
  const normalMat = new THREE.Matrix3();

  const getClonedMaterial = (src) => {
    if (!src) return null;
    if (clonedMatMap.has(src)) return clonedMatMap.get(src);
    const cloned = src.clone();
    clonedMatMap.set(src, cloned);
    if (disposables) disposables.push(cloned);
    if (onCloneMaterial) onCloneMaterial(cloned);
    return cloned;
  };

  const getBucket = (mat) => {
    let b = buckets.get(mat);
    if (!b) {
      b = { mat, pos: [], nor: [], uv: [] };
      buckets.set(mat, b);
    }
    return b;
  };

  sharedScene.traverse((obj) => {
    if (!obj.isMesh || !obj.visible || isNodeOrAncestorHiddenPlinth(obj)) return;
    const geo = obj.geometry;
    if (!geo || !geo.attributes || !geo.attributes.position) return;

    const posAttr = geo.attributes.position;
    const norAttr = geo.attributes.normal || null;
    const uvAttr = geo.attributes.uv || null;
    const idxAttr = geo.index || null;

    obj.updateMatrixWorld(true);
    const matWorld = obj.matrixWorld;
    const flipWinding = matWorld.determinant() < 0;
    normalMat.getNormalMatrix(matWorld);

    const pushVertex = (bucket, vi) => {
      v.fromBufferAttribute(posAttr, vi).applyMatrix4(matWorld);
      bucket.pos.push(v.x, v.y, v.z);

      if (norAttr) {
        n.fromBufferAttribute(norAttr, vi).applyMatrix3(normalMat).normalize();
        bucket.nor.push(n.x, n.y, n.z);
      } else {
        bucket.nor.push(0, 1, 0);
      }

      if (uvAttr) {
        bucket.uv.push(uvAttr.getX(vi), uvAttr.getY(vi));
      } else {
        bucket.uv.push(0, 0);
      }
    };

    const totalCount = idxAttr ? idxAttr.count : posAttr.count;
    const spans = Array.isArray(obj.material) && geo.groups && geo.groups.length > 0
      ? geo.groups.map((grp) => ({
          start: grp.start,
          count: Math.min(grp.count, totalCount - grp.start),
          mat: obj.material[grp.materialIndex]
        }))
      : [{
          start: 0,
          count: totalCount,
          mat: Array.isArray(obj.material) ? obj.material[0] : obj.material
        }];

    for (const span of spans) {
      const clonedMat = getClonedMaterial(span.mat);
      if (!clonedMat || span.count < 3) continue;
      const bucket = getBucket(clonedMat);
      const end = span.start + span.count;
      for (let i = span.start; i + 2 < end; i += 3) {
        const i0 = idxAttr ? idxAttr.getX(i) : i;
        const i1 = idxAttr ? idxAttr.getX(i + 1) : i + 1;
        const i2 = idxAttr ? idxAttr.getX(i + 2) : i + 2;
        pushVertex(bucket, i0);
        if (flipWinding) {
          pushVertex(bucket, i2);
          pushVertex(bucket, i1);
        } else {
          pushVertex(bucket, i1);
          pushVertex(bucket, i2);
        }
      }
    }
  });

  for (const bucket of buckets.values()) {
    if (bucket.pos.length === 0) continue;
    const mergedGeo = new THREE.BufferGeometry();
    mergedGeo.setAttribute('position', new THREE.Float32BufferAttribute(bucket.pos, 3));
    mergedGeo.setAttribute('normal', new THREE.Float32BufferAttribute(bucket.nor, 3));
    mergedGeo.setAttribute('uv', new THREE.Float32BufferAttribute(bucket.uv, 2));
    mergedGeo.computeBoundingSphere();

    const mesh = new THREE.Mesh(mergedGeo, bucket.mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    if (disposables) disposables.push(mergedGeo);
  }

  if (fullBox && fullBox.min && fullBox.max) {
    const cx = (fullBox.min.x + fullBox.max.x) * 0.5;
    const cz = (fullBox.min.z + fullBox.max.z) * 0.5;
    group.position.set(
      anchor.x - cx,
      anchor.y - fullBox.min.y,
      anchor.z - cz
    );
  } else {
    group.position.set(-4.609, 0.297, 2.29);
  }

  return group;
}
