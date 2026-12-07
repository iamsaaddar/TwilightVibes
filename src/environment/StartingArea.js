import { MOOD_PRESETS } from '../config/moods.js';
import { SIMULATION_DEFAULTS } from '../config/settings.js';
import {
  minClearanceFromStartingArea,
  START_BACK_LIMIT_Z,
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

function createSeededRandom(seed = 200811) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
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

/**
 * Draws a crisp, spaced block word with subtle cutout drop-shadow onto the wooden plank face.
 */
function drawTrackedBlockText(ctx, text, startX, baselineY, letterAdvance, font) {
  ctx.save();
  ctx.font = font;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  let cursor = startX;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === ' ') {
      cursor += letterAdvance * 0.62;
      continue;
    }
    const w = ctx.measureText(ch).width;
    const cx = cursor + w * 0.5;
    // Slight wooden cutout bevel shadow
    ctx.fillStyle = 'rgba(6, 20, 17, 0.72)';
    ctx.fillText(ch, cx + 2.5, baselineY + 3.0);
    // Painted white-sage cutout lettering
    ctx.fillStyle = '#e7efea';
    ctx.fillText(ch, cx, baselineY);
    cursor += w + letterAdvance;
  }
  ctx.restore();
}

/**
 * Builds the 1024x512 painted plank texture for the front face of the Forks Welcome Sign:
 * - 7 dark forest-green weathered wooden planks with wood-grain & seam grooves
 * - Top row: "THE CITY OF"
 * - Left staggered descent: F / O / R / K / S
 * - Bottom row: "WELCOMES YOU"
 * (The circular emblem is rendered on its own raised 3D medallion overlapping planks 1..5 on the right.)
 */
function createForksBoardTextures() {
  const width = 1024;
  const height = 512;
  const plankCount = 7;
  const plankH = height / plankCount;

  const frontCanvas = document.createElement('canvas');
  frontCanvas.width = width;
  frontCanvas.height = height;
  const fctx = frontCanvas.getContext('2d');

  const backCanvas = document.createElement('canvas');
  backCanvas.width = 512;
  backCanvas.height = 512;
  const bctx = backCanvas.getContext('2d');

  const rand = createSeededRandom(200805);

  const paintPlanks = (ctx, cw, ch) => {
    const ph = ch / plankCount;
    for (let p = 0; p < plankCount; p++) {
      const y0 = p * ph;
      const toneShift = (rand() - 0.5) * 8;
      const r = Math.round(18 + toneShift * 0.4);
      const g = Math.round(62 + toneShift);
      const b = Math.round(55 + toneShift * 0.8);

      const plankGrad = ctx.createLinearGradient(0, y0, 0, y0 + ph);
      plankGrad.addColorStop(0.0, `rgb(${r + 5}, ${g + 8}, ${b + 7})`);
      plankGrad.addColorStop(0.14, `rgb(${r}, ${g}, ${b})`);
      plankGrad.addColorStop(0.86, `rgb(${r - 2}, ${g - 4}, ${b - 3})`);
      plankGrad.addColorStop(1.0, `rgb(${Math.max(5, r - 9)}, ${Math.max(15, g - 16)}, ${Math.max(14, b - 14)})`);
      ctx.fillStyle = plankGrad;
      ctx.fillRect(0, y0, cw, ph);

      // Subtle horizontal timber grain striations
      for (let s = 0; s < 26; s++) {
        const sy = y0 + 3 + rand() * (ph - 6);
        const alpha = 0.04 + rand() * 0.08;
        ctx.fillStyle = rand() > 0.45
          ? `rgba(8, 22, 19, ${alpha})`
          : `rgba(54, 108, 96, ${alpha * 0.65})`;
        ctx.fillRect(0, sy, cw, 1 + rand() * 1.8);
      }

      // Plank bevel shadow groove
      ctx.fillStyle = 'rgba(4, 12, 10, 0.85)';
      ctx.fillRect(0, y0 + ph - 2.5, cw, 2.5);
      ctx.fillStyle = 'rgba(72, 122, 110, 0.22)';
      ctx.fillRect(0, y0, cw, 1.5);
    }

    // Subtle Pacific Northwest weathering & mossy speckles near edges and bottom
    for (let m = 0; m < 120; m++) {
      const mx = rand() * cw;
      const my = rand() * ch;
      const mr = 4 + rand() * 18;
      const edgeBias = my > ch * 0.72 || mx < cw * 0.08 || mx > cw * 0.92 ? 0.09 : 0.035;
      const mg = ctx.createRadialGradient(mx, my, 0, mx, my, mr);
      mg.addColorStop(0, `rgba(22, 46, 28, ${edgeBias})`);
      mg.addColorStop(1, 'rgba(22, 46, 28, 0)');
      ctx.fillStyle = mg;
      ctx.beginPath();
      ctx.arc(mx, my, mr, 0, Math.PI * 2);
      ctx.fill();
    }
  };

  paintPlanks(fctx, width, height);
  paintPlanks(bctx, 512, 512);

  // Top plank: "THE CITY OF"
  drawTrackedBlockText(
    fctx,
    'THE  CITY  OF',
    118,
    plankH * 0.54,
    13,
    '900 44px "Arial Black", "Segoe UI Black", Impact, sans-serif'
  );

  // Staggered descending "F / O / R / K / S" down the left side (planks 1..5)
  const forksLetters = [
    { ch: 'F', x: 112, plank: 1 },
    { ch: 'O', x: 158, plank: 2 },
    { ch: 'R', x: 194, plank: 3 },
    { ch: 'K', x: 266, plank: 4 },
    { ch: 'S', x: 344, plank: 5 }
  ];
  fctx.save();
  fctx.font = '900 60px "Arial Black", "Segoe UI Black", Impact, sans-serif';
  fctx.textBaseline = 'middle';
  fctx.textAlign = 'center';
  for (const item of forksLetters) {
    const cy = (item.plank + 0.52) * plankH;
    fctx.fillStyle = 'rgba(6, 20, 17, 0.75)';
    fctx.fillText(item.ch, item.x + 2.8, cy + 3.2);
    fctx.fillStyle = '#eaf2ed';
    fctx.fillText(item.ch, item.x, cy);
  }
  fctx.restore();

  // Bottom plank (plank 6): "WELCOMES  YOU"
  drawTrackedBlockText(
    fctx,
    'WELCOMES   YOU',
    92,
    plankH * 6.53,
    14,
    '900 46px "Arial Black", "Segoe UI Black", Impact, sans-serif'
  );

  const frontTex = new THREE.CanvasTexture(frontCanvas);
  frontTex.encoding = THREE.sRGBEncoding;
  frontTex.needsUpdate = true;

  const backTex = new THREE.CanvasTexture(backCanvas);
  backTex.encoding = THREE.sRGBEncoding;
  backTex.needsUpdate = true;

  return { frontTex, backTex };
}

/**
 * Draws the 512x512 circular Forks emblem texture matching the reference sign:
 * Olympic mountains + cloud in pale blue sky, tall evergreen tree on the left,
 * brown stacked logging truck + blue cab on the right, dark blue curving wave/river
 * below, and white salmon at the bottom inside a teal-rimmed dark green medallion.
 */
function createForksEmblemTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  const cx = size * 0.5;
  const cy = size * 0.5;
  const outerR = size * 0.485;
  const innerR = size * 0.445;

  // Outer dark green bezel matching the signboard
  ctx.fillStyle = '#0f332e';
  ctx.fillRect(0, 0, size, size);

  ctx.beginPath();
  ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
  ctx.fillStyle = '#123e38';
  ctx.fill();

  // Crisp bright teal-blue ring border
  ctx.beginPath();
  ctx.arc(cx, cy, innerR + 6, 0, Math.PI * 2);
  ctx.strokeStyle = '#3da3c4';
  ctx.lineWidth = 8;
  ctx.stroke();

  // Clip interior emblem scene
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
  ctx.clip();

  // 1. Pale blue sky background
  const skyGrad = ctx.createLinearGradient(0, cy - innerR, 0, cy + 40);
  skyGrad.addColorStop(0, '#6db6d8');
  skyGrad.addColorStop(1, '#a9d7ec');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, size, size);

  // Small puffy white cloud upper-right
  ctx.fillStyle = '#eef7fb';
  ctx.beginPath();
  ctx.arc(286, 98, 16, 0, Math.PI * 2);
  ctx.arc(308, 94, 21, 0, Math.PI * 2);
  ctx.arc(332, 99, 15, 0, Math.PI * 2);
  ctx.arc(312, 105, 16, 0, Math.PI * 2);
  ctx.fill();

  // 2. Jagged snowy Olympic mountains across the upper-mid horizon
  ctx.fillStyle = '#dceef7';
  ctx.beginPath();
  ctx.moveTo(20, 220);
  ctx.lineTo(84, 154);
  ctx.lineTo(126, 178);
  ctx.lineTo(176, 128);
  ctx.lineTo(222, 162);
  ctx.lineTo(266, 146);
  ctx.lineTo(316, 174);
  ctx.lineTo(368, 134);
  ctx.lineTo(426, 168);
  ctx.lineTo(492, 150);
  ctx.lineTo(492, 275);
  ctx.lineTo(20, 275);
  ctx.closePath();
  ctx.fill();

  // Mountain ridge shadows for crisp faceted depth
  ctx.fillStyle = '#6da0bf';
  ctx.beginPath();
  ctx.moveTo(84, 154);
  ctx.lineTo(106, 205);
  ctx.lineTo(126, 178);
  ctx.closePath();
  ctx.moveTo(176, 128);
  ctx.lineTo(198, 198);
  ctx.lineTo(222, 162);
  ctx.closePath();
  ctx.moveTo(266, 146);
  ctx.lineTo(292, 204);
  ctx.lineTo(316, 174);
  ctx.closePath();
  ctx.moveTo(368, 134);
  ctx.lineTo(395, 196);
  ctx.lineTo(426, 168);
  ctx.closePath();
  ctx.fill();

  // Light snowy/misty ground bench beneath mountains
  ctx.fillStyle = '#d3e9f4';
  ctx.fillRect(0, 215, size, 110);

  // 3. Lower dark blue ocean/river basin
  ctx.fillStyle = '#0d3f6b';
  ctx.beginPath();
  ctx.moveTo(20, 315);
  ctx.quadraticCurveTo(155, 295, 290, 316);
  ctx.quadraticCurveTo(400, 330, 492, 305);
  ctx.lineTo(492, 492);
  ctx.lineTo(20, 492);
  ctx.closePath();
  ctx.fill();

  // Sweeping dark-blue wave curl on the lower-left under the tree
  ctx.fillStyle = '#0b3861';
  ctx.beginPath();
  ctx.arc(134, 326, 72, Math.PI, Math.PI * 1.98);
  ctx.quadraticCurveTo(180, 286, 155, 314);
  ctx.quadraticCurveTo(132, 324, 118, 344);
  ctx.lineTo(54, 344);
  ctx.closePath();
  ctx.fill();

  // Jagged river reflection/shore ripples below the logging truck
  ctx.fillStyle = '#0e416d';
  ctx.beginPath();
  ctx.moveTo(210, 298);
  ctx.lineTo(255, 292);
  ctx.lineTo(300, 304);
  ctx.lineTo(355, 292);
  ctx.lineTo(418, 305);
  ctx.lineTo(458, 294);
  ctx.lineTo(445, 318);
  ctx.lineTo(378, 328);
  ctx.lineTo(310, 322);
  ctx.lineTo(245, 332);
  ctx.closePath();
  ctx.fill();

  // 4. Tall evergreen conifer tree on the left-center
  ctx.fillStyle = '#124f3c';
  // Trunk
  ctx.fillRect(184, 272, 16, 46);
  // Tiered fir boughs (top to bottom)
  const tiers = [
    { topY: 138, botY: 186, halfW: 26 },
    { topY: 168, botY: 222, halfW: 38 },
    { topY: 204, botY: 258, halfW: 48 },
    { topY: 238, botY: 288, halfW: 56 }
  ];
  for (const t of tiers) {
    ctx.beginPath();
    ctx.moveTo(192, t.topY);
    ctx.lineTo(192 + t.halfW, t.botY);
    ctx.lineTo(192 - t.halfW, t.botY);
    ctx.closePath();
    ctx.fill();
  }

  // 5. Logging truck (center-right): stacked logs + chassis + steel-blue cab facing right
  // Stacked brown logs trailer
  const logColors = ['#5b3729', '#734736', '#4c2c21', '#693f2f'];
  for (let row = 0; row < 3; row++) {
    ctx.fillStyle = logColors[row];
    ctx.fillRect(262, 224 + row * 12, 118, 10);
    ctx.fillStyle = '#331c14';
    ctx.fillRect(262, 233 + row * 12, 118, 2);
  }
  // Vertical log bunk stakes
  ctx.fillStyle = '#1c262b';
  ctx.fillRect(272, 222, 5, 42);
  ctx.fillRect(365, 222, 5, 42);
  // Truck bed / chassis rail
  ctx.fillStyle = '#1a2328';
  ctx.fillRect(260, 260, 174, 8);
  // Wheels
  const wheelXs = [278, 300, 352, 372, 418];
  for (const wx of wheelXs) {
    ctx.beginPath();
    ctx.arc(wx, 272, 7.5, 0, Math.PI * 2);
    ctx.fillStyle = '#141b1e';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(wx, 272, 3, 0, Math.PI * 2);
    ctx.fillStyle = '#6c8594';
    ctx.fill();
  }
  // Steel-blue logging truck cab on the right
  ctx.fillStyle = '#477691';
  ctx.beginPath();
  ctx.moveTo(392, 260);
  ctx.lineTo(392, 222);
  ctx.lineTo(422, 222);
  ctx.lineTo(432, 240);
  ctx.lineTo(444, 244);
  ctx.lineTo(444, 260);
  ctx.closePath();
  ctx.fill();
  // Cab window
  ctx.fillStyle = '#b9dced';
  ctx.beginPath();
  ctx.moveTo(400, 228);
  ctx.lineTo(418, 228);
  ctx.lineTo(425, 241);
  ctx.lineTo(400, 241);
  ctx.closePath();
  ctx.fill();

  // 6. White salmon swimming left near the bottom of the blue basin
  ctx.fillStyle = '#eef7fb';
  ctx.beginPath();
  ctx.moveTo(222, 398);
  ctx.quadraticCurveTo(256, 378, 294, 394);
  ctx.lineTo(312, 384);
  ctx.lineTo(308, 398);
  ctx.lineTo(312, 412);
  ctx.lineTo(294, 402);
  ctx.quadraticCurveTo(256, 418, 222, 398);
  ctx.closePath();
  ctx.fill();
  // Small dorsal fin & eye dot
  ctx.beginPath();
  ctx.moveTo(258, 386);
  ctx.lineTo(268, 378);
  ctx.lineTo(274, 387);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#0d3f6b';
  ctx.beginPath();
  ctx.arc(233, 396, 2.2, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();

  // Crisp inner ring shadow stroke
  ctx.beginPath();
  ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(7, 25, 22, 0.55)';
  ctx.lineWidth = 4;
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.encoding = THREE.sRGBEncoding;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds one merged BufferGeometry of 7 thick horizontal wooden planks with slight rustic
 * end-length irregularities. Group 0 = front (+Z) face mapped seamlessly across the whole
 * signboard; Group 1 = back (-Z), top, bottom, and plank ends.
 */
function createMergedPlankBoardGeometry(boardW, boardH, boardD, plankCount = 7) {
  const plankH = boardH / plankCount;
  const frontPos = [];
  const frontNor = [];
  const frontUv = [];
  const woodPos = [];
  const woodNor = [];
  const woodUv = [];

  // Subtle authentic end overhang/recess per plank (matches rustic timber slabs in reference)
  const leftJagged = [-0.02, 0.04, -0.04, 0.02, -0.05, 0.03, -0.01];
  const rightJagged = [0.03, -0.03, 0.05, -0.02, 0.04, -0.03, 0.02];

  for (let p = 0; p < plankCount; p++) {
    const lx = leftJagged[p % leftJagged.length];
    const rx = rightJagged[p % rightJagged.length];
    const w = boardW - lx + rx;
    const centerX = (lx + rx) * 0.5;
    // Top-to-bottom indexing: p=0 is top plank
    const centerY = boardH * 0.5 - (p + 0.5) * plankH;
    // Tiny visible 4mm horizontal gap/chamfer between planks
    const h = plankH - 0.012;

    const box = new THREE.BoxGeometry(w, h, boardD);
    const nonIdx = box.toNonIndexed();
    box.dispose();

    const pos = nonIdx.attributes.position;
    const nor = nonIdx.attributes.normal;
    const uv = nonIdx.attributes.uv;

    // In non-indexed BoxGeometry, faces are 6 vertices each: +x, -x, +y, -y, +z (idx 24..29), -z (30..35)
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i) + centerX;
      const vy = pos.getY(i) + centerY;
      const vz = pos.getZ(i);
      const nx = nor.getX(i);
      const ny = nor.getY(i);
      const nz = nor.getZ(i);

      if (nz > 0.8) {
        // Front face: map seamlessly to [0..1] across full board so text & seams align
        frontPos.push(vx, vy, vz);
        frontNor.push(nx, ny, nz);
        const u = THREE.MathUtils.clamp(vx / boardW + 0.5, 0, 1);
        const v = THREE.MathUtils.clamp(vy / boardH + 0.5, 0, 1);
        frontUv.push(u, v);
      } else {
        woodPos.push(vx, vy, vz);
        woodNor.push(nx, ny, nz);
        const u = uv.getX(i);
        const v = (p + uv.getY(i)) / plankCount;
        woodUv.push(u, v);
      }
    }
    nonIdx.dispose();
  }

  const frontVertCount = frontPos.length / 3;
  const woodVertCount = woodPos.length / 3;

  const allPos = new Float32Array(frontPos.concat(woodPos));
  const allNor = new Float32Array(frontNor.concat(woodNor));
  const allUv = new Float32Array(frontUv.concat(woodUv));

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(allPos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(allNor, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(allUv, 2));
  geo.addGroup(0, frontVertCount, 0);
  geo.addGroup(frontVertCount, woodVertCount, 1);
  geo.computeBoundingSphere();
  return geo;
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

  _applyTextureQuality(tex) {
    if (!tex) return;
    const maxAniso = this.renderer && this.renderer.capabilities && typeof this.renderer.capabilities.getMaxAnisotropy === 'function'
      ? Math.min(8, this.renderer.capabilities.getMaxAnisotropy())
      : 4;
    tex.anisotropy = maxAniso;
  }

  build() {
    this.buildTrailheadApron();
    this.buildForksWelcomeSign();
    this.buildStartingScenery();
    this.setMood(this.initialMood);
  }

  /**
   * Subtle flared gravel/dirt trailhead apron seated cleanly at the start clearing
   * and blending into the continuous Trails.js ribbon beneath the Forks sign.
   */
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
      // Slight natural trailhead turnout pad around z=0..+3.5 tapering smoothly into main 3.1m trail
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
   * Constructs the fixed "THE CITY OF FORKS WELCOMES YOU" wooden sign straddling the trail
   * at START_SIGN_Z with full walking & camera clearance underneath.
   */
  buildForksWelcomeSign() {
    const g = this.textures;
    const signGroup = new THREE.Group();
    signGroup.name = 'ForksWelcomeSign';

    const centerGroundY = getTerrainHeight(START_SIGN_X, START_SIGN_Z);
    // Elevate board bottom 2.82m above trail ground so 1.72m camera passes underneath with >1.0m headroom
    const boardBottomClearance = 2.82;
    const boardW = 5.18;
    const boardH = 2.42;
    const boardD = 0.16;
    const boardCenterY = centerGroundY + boardBottomClearance + boardH * 0.5;

    // 1. Two thick cylindrical weathered timber posts seated into ground on either side of the trail
    const postMat = new THREE.MeshStandardMaterial({
      map: g['bark-map'],
      normalMap: g['bark-nor'],
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughnessMap: g['bark-rough'],
      roughness: 0.94,
      metalness: 0.0,
      color: 0x6c6e62
    });
    this._trackWetMat(postMat, 0.44, 0x4b4f4a);

    const postGeo = new THREE.CylinderGeometry(0.20, 0.25, 1.0, 12);
    postGeo.translate(0, 0.5, 0);
    postGeo.computeBoundingSphere();

    const boardTopY = boardCenterY + boardH * 0.5;
    for (let i = 0; i < START_SIGN_POSTS.length; i++) {
      const p = START_SIGN_POSTS[i];
      const py = getTerrainHeight(p.x, p.z);
      const baseDepth = 0.55;
      const topTarget = boardTopY - 0.16;
      const totalH = Math.max(4.5, topTarget - (py - baseDepth));

      const postMesh = new THREE.Mesh(postGeo, postMat);
      postMesh.position.set(p.x, py - baseDepth, p.z);
      postMesh.scale.set(1, totalH, 1);
      postMesh.rotation.y = i === 0 ? 0.4 : 2.1;
      postMesh.castShadow = true;
      postMesh.receiveShadow = true;
      this.root.add(postMesh);
    }

    // Group positioned at trail center & oriented perpendicular to the trail tangent
    const boardAnchor = new THREE.Group();
    boardAnchor.position.set(START_SIGN_X, boardCenterY, START_SIGN_Z);
    boardAnchor.rotation.y = START_SIGN_YAW;
    signGroup.add(boardAnchor);

    // 2. 7-plank rustic signboard geometry with front painted face & weathered dark green wood body
    const { frontTex, backTex } = createForksBoardTextures();
    this._applyTextureQuality(frontTex);
    this._applyTextureQuality(backTex);

    const frontMat = new THREE.MeshStandardMaterial({
      map: frontTex,
      normalMap: g['bark-nor'],
      normalScale: new THREE.Vector2(0.18, 0.18),
      roughness: 0.84,
      metalness: 0.03,
      color: 0xffffff
    });
    const backWoodMat = new THREE.MeshStandardMaterial({
      map: backTex,
      normalMap: g['bark-nor'],
      normalScale: new THREE.Vector2(0.28, 0.28),
      roughness: 0.90,
      metalness: 0.02,
      color: 0xf4f7f5
    });
    this._trackWetMat(frontMat, 0.42, 0xc8d2ce);
    this._trackWetMat(backWoodMat, 0.44, 0xc2ccc8);

    const boardGeo = createMergedPlankBoardGeometry(boardW, boardH, boardD, 7);
    const boardMesh = new THREE.Mesh(boardGeo, [frontMat, backWoodMat]);
    // Very slight organic tilt (~0.7 deg) like the weathered roadside timber sign
    boardMesh.rotation.z = 0.012;
    boardMesh.castShadow = true;
    boardMesh.receiveShadow = true;
    boardAnchor.add(boardMesh);

    // 3. Raised circular Forks emblem medallion mounted proud on the right side of the front face
    const emblemTex = createForksEmblemTexture();
    this._applyTextureQuality(emblemTex);

    const emblemRimMat = new THREE.MeshStandardMaterial({
      roughness: 0.85,
      metalness: 0.04,
      color: 0x103832
    });
    const emblemFaceMat = new THREE.MeshStandardMaterial({
      map: emblemTex,
      roughness: 0.68,
      metalness: 0.05,
      color: 0xffffff
    });
    this._trackWetMat(emblemRimMat, 0.4, 0x0c2c28);
    this._trackWetMat(emblemFaceMat, 0.34, 0xc8d4d2);

    const emblemR = 0.74;
    const emblemGeo = new THREE.CylinderGeometry(emblemR, emblemR * 1.02, 0.046, 36);
    emblemGeo.rotateX(Math.PI / 2);
    const ePos = emblemGeo.attributes.position;
    const eUv = emblemGeo.attributes.uv;
    for (let i = 0; i < ePos.count; i++) {
      eUv.setXY(
        i,
        THREE.MathUtils.clamp(ePos.getX(i) / (emblemR * 2) + 0.5, 0, 1),
        THREE.MathUtils.clamp(ePos.getY(i) / (emblemR * 2) + 0.5, 0, 1)
      );
    }
    eUv.needsUpdate = true;
    emblemGeo.computeBoundingSphere();
    // CylinderGeometry groups: 0=side, 1=top (+Z after rotateX(+PI/2)), 2=bottom
    const emblemMesh = new THREE.Mesh(emblemGeo, [emblemRimMat, emblemFaceMat, emblemRimMat]);
    emblemMesh.position.set(0.93, 0.06, boardD * 0.5 + 0.024);
    emblemMesh.rotation.z = 0.012;
    emblemMesh.receiveShadow = true;
    boardAnchor.add(emblemMesh);

    // 4. Two horizontal rear timber cross-rails behind the board tying into the support posts
    const railGeo = new THREE.BoxGeometry(4.25, 0.13, 0.11);
    railGeo.computeBoundingSphere();
    const railMat = new THREE.MeshStandardMaterial({
      map: g['bark-map'],
      roughness: 0.93,
      metalness: 0.0,
      color: 0x4f544a
    });
    this._trackWetMat(railMat, 0.46, 0x3b403c);
    for (const ry of [-0.56, 0.56]) {
      const rail = new THREE.Mesh(railGeo, railMat);
      rail.position.set(0, ry, -boardD * 0.5 - 0.055);
      boardAnchor.add(rail);
    }

    // 5. Two small top dark-metal floodlight hoods perched above "THE" and "OF" as in the reference
    const metalMat = new THREE.MeshStandardMaterial({
      roughness: 0.62,
      metalness: 0.45,
      color: 0x22292a
    });
    this._trackWetMat(metalMat, 0.28, 0x1c2324);
    const armGeo = new THREE.BoxGeometry(0.05, 0.14, 0.18);
    const hoodGeo = new THREE.CylinderGeometry(0.075, 0.105, 0.16, 10);
    hoodGeo.rotateX(0.75);
    for (const lx of [-1.42, 1.06]) {
      const arm = new THREE.Mesh(armGeo, metalMat);
      arm.position.set(lx, boardH * 0.5 + 0.06, 0.08);
      boardAnchor.add(arm);

      const hood = new THREE.Mesh(hoodGeo, metalMat);
      hood.position.set(lx, boardH * 0.5 + 0.13, 0.19);
      boardAnchor.add(hood);
    }

    this.root.add(signGroup);
    this._disposables.push(
      postGeo, postMat,
      frontTex, backTex, frontMat, backWoodMat, boardGeo,
      emblemTex, emblemGeo, emblemRimMat, emblemFaceMat,
      railGeo, railMat,
      metalMat, armGeo, hoodGeo
    );
  }

  /**
   * Understated Pacific Northwest surroundings:
   * - Framing evergreens flanking the sign shoulders without crowding it
   * - Dense natural evergreen back-stop grove behind START_BACK_LIMIT_Z (+5.5) so turning around
   *   shows real deep forest rather than an empty corridor
   * - Mossy boulders, ferns, and understory shrubs around post bases & trailhead perimeter
   */
  buildStartingScenery() {
    const rand = createSeededRandom(200911);
    const g = this.textures;

    const treeItems = [];
    const saplingItems = [];
    const bushItems = [];
    const fernItems = [];
    const rockItems = [];
    const logItems = [];

    // 1. Flanking framing evergreens & saplings near the sign shoulders (always clear of sign width)
    const signFlankOffsets = [
      { dx: -5.4, dz: -1.8, scale: 1.08 },
      { dx: 5.5, dz: -1.4, scale: 1.12 },
      { dx: -6.8, dz: 2.2, scale: 0.96 },
      { dx: 6.7, dz: 2.8, scale: 1.02 },
      { dx: -4.9, dz: -5.2, scale: 0.92 },
      { dx: 5.1, dz: -5.6, scale: 0.98 }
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
      { dx: -4.2, dz: -0.9, scale: 0.75 },
      { dx: 4.3, dz: -1.1, scale: 0.8 },
      { dx: -4.6, dz: 3.1, scale: 0.68 },
      { dx: 4.8, dz: 2.4, scale: 0.72 }
    ];
    for (const s of flankSaplings) {
      saplingItems.push({
        x: START_SIGN_X + s.dx,
        z: START_SIGN_Z + s.dz,
        scale: s.scale,
        rotY: rand() * Math.PI * 2
      });
    }

    // 2. Natural wooded back-stop grove behind START_BACK_LIMIT_Z (+5.5 -> +20)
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

    // Fallen mossy nurse log partially framing the rear trailhead boundary (at z = +6.7)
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

    // 3. Mossy rocks, ferns & understory bushes nestled around sign post bases & clearing edges
    for (const post of START_SIGN_POSTS) {
      const side = post.x >= START_SIGN_X ? 1 : -1;
      // 2 mossy rocks & fern tufts tucked just outside each post base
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

    // Subtle trailside & rear perimeter ferns, bushes, and moss rocks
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

    // Materials reusing shared SceneManager textures (never disposed by StartingArea)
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
