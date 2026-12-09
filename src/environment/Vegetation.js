import { WORLD_SETTINGS } from '../config/settings.js';
import { resolveJunctionExclusionX, resolveStartingAreaExclusionX } from './forest/ForestRoutes.js';
import { getTerrainHeight } from './Terrain.js';
import { getTrailCenterX } from './Trails.js';

const THREE = window.THREE;

function createCrownSeededRng(seed = 20240517) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createNeedleSprayTextures() {
  const S = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = colorCanvas.height = S;
  const ctx = colorCanvas.getContext('2d');

  const alphaCanvas = document.createElement('canvas');
  alphaCanvas.width = alphaCanvas.height = S;
  const actx = alphaCanvas.getContext('2d');

  // Solid deep-pine bleed fill on RGB map prevents dark/white mipmap halos along alpha edges
  ctx.fillStyle = '#243a21';
  ctx.fillRect(0, 0, S, S);
  actx.fillStyle = '#000000';
  actx.fillRect(0, 0, S, S);

  const rand = createCrownSeededRng(20240517);
  const cx = S * 0.5;
  const cy = S * 0.5;

  // Subtle woody twig ribs radiating from cluster center
  for (let i = 0; i < 16; i++) {
    const ang = (i / 16) * Math.PI * 2 + (rand() - 0.5) * 0.28;
    const len = S * (0.18 + rand() * 0.22);
    const ex = cx + Math.cos(ang) * len;
    const ey = cy + Math.sin(ang) * len;
    ctx.strokeStyle = 'rgba(56, 46, 34, 0.9)';
    ctx.lineWidth = 1.6 + rand() * 1.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(ex, ey);
    ctx.stroke();

    actx.strokeStyle = '#ffffff';
    actx.lineWidth = 1.8 + rand() * 1.2;
    actx.lineCap = 'round';
    actx.beginPath();
    actx.moveTo(cx, cy);
    actx.lineTo(ex, ey);
    actx.stroke();
  }

  // Dense radial needle spray — 1400 strokes
  const NEEDLES = 1400;
  for (let i = 0; i < NEEDLES; i++) {
    const angle = rand() * Math.PI * 2;
    const dist = Math.pow(rand(), 0.65) * (S * 0.465);
    const x = cx + Math.cos(angle) * dist;
    const y = cy + Math.sin(angle) * dist;

    const ang = angle + (rand() - 0.5) * 0.85;
    const len = 7 + rand() * 14;
    const ex = x + Math.cos(ang) * len;
    const ey = y + Math.sin(ang) * len;

    const v = rand();
    let r;
    let g;
    let b;
    let a;
    if (v < 0.42) {
      r = 34 + rand() * 20;
      g = 58 + rand() * 26;
      b = 30 + rand() * 18;
      a = 0.82 + rand() * 0.18;
    } else if (v < 0.82) {
      r = 56 + rand() * 32;
      g = 94 + rand() * 42;
      b = 44 + rand() * 26;
      a = 0.86 + rand() * 0.14;
    } else {
      r = 92 + rand() * 44;
      g = 136 + rand() * 48;
      b = 64 + rand() * 34;
      a = 0.88 + rand() * 0.12;
    }

    const lw = 1.15 + rand() * 1.45;
    ctx.strokeStyle = `rgb(${r | 0},${g | 0},${b | 0})`;
    ctx.lineWidth = lw;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(ex, ey);
    ctx.stroke();

    const alphaByte = Math.min(255, Math.max(160, Math.round(a * 255)));
    actx.strokeStyle = `rgb(${alphaByte},${alphaByte},${alphaByte})`;
    actx.lineWidth = lw;
    actx.lineCap = 'round';
    actx.beginPath();
    actx.moveTo(x, y);
    actx.lineTo(ex, ey);
    actx.stroke();
  }

  // Inner silhouette depth anchors
  for (let i = 0; i < 160; i++) {
    const angle = rand() * Math.PI * 2;
    const dist = Math.pow(rand(), 0.85) * (S * 0.42);
    const x = cx + Math.cos(angle) * dist;
    const y = cy + Math.sin(angle) * dist;
    const ang = angle + (rand() - 0.5) * 1.1;
    const len = 6 + rand() * 11;
    const ex = x + Math.cos(ang) * len;
    const ey = y + Math.sin(ang) * len;

    const lw = 1.2 + rand() * 1.3;
    ctx.strokeStyle = 'rgb(26, 44, 24)';
    ctx.lineWidth = lw;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(ex, ey);
    ctx.stroke();

    actx.strokeStyle = '#ffffff';
    actx.lineWidth = lw;
    actx.lineCap = 'round';
    actx.beginPath();
    actx.moveTo(x, y);
    actx.lineTo(ex, ey);
    actx.stroke();
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.encoding = THREE.sRGBEncoding;
  map.anisotropy = 4;
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;

  const alpha = new THREE.CanvasTexture(alphaCanvas);
  alpha.anisotropy = 4;
  alpha.generateMipmaps = true;
  alpha.minFilter = THREE.LinearMipmapLinearFilter;
  alpha.magFilter = THREE.LinearFilter;

  return { map, alpha };
}

export function getCrownTextures(textures) {
  if (textures && textures['crown-map'] && textures['crown-alpha']) {
    return { map: textures['crown-map'], alpha: textures['crown-alpha'] };
  }
  if (typeof document !== 'undefined') {
    const generated = createNeedleSprayTextures();
    if (textures) {
      textures['crown-map'] = generated.map;
      textures['crown-alpha'] = generated.alpha;
    }
    return generated;
  }
  return {
    map: textures ? textures['fir-map'] : null,
    alpha: textures ? textures['fir-alpha'] : null
  };
}

export function createCrossCardGeometry(w, h, layers, yMin = 5.4, yMax = 25.4) {
  const crownHeight = Math.max(1.2, yMax - yMin);
  const isCompactBough = layers <= 3 && crownHeight < 3.0;
  const isSapling = !isCompactBough && crownHeight < 10.0;
  const baseRadius = isCompactBough
    ? w * 0.65
    : isSapling
      ? w * 0.85
      : w * 0.95;

  const whorlCount = isCompactBough
    ? 3
    : isSapling
      ? 6
      : Math.max(7, Math.min(11, Math.round(layers + 3)));

  const seed = ((Math.round(w * 100) * 73856093) ^ (Math.round(crownHeight * 100) * 19349663) ^ (layers * 83492791)) >>> 0;
  const rand = createCrownSeededRng(seed || 20240517);
  const rr = (a, b) => a + (b - a) * rand();

  const basePos = [
    -1, -1, 0,   1, -1, 0,   1, 1, 0,   -1, 1, 0,
     0, -1, -1,  0, -1, 1,   0, 1, 1,    0, 1, -1
  ];
  const baseNor = [
    0, 0, 1,  0, 0, 1,  0, 0, 1,  0, 0, 1,
    1, 0, 0,  1, 0, 0,  1, 0, 0,  1, 0, 0
  ];
  const baseUv = [
    0, 0,  1, 0,  1, 1,  0, 1,
    0, 0,  1, 0,  1, 1,  0, 1
  ];
  const quadIdx = [0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7];

  const pos = [];
  const nor = [];
  const uv = [];
  const col = [];
  const idx = [];

  const yMid = yMin + crownHeight * 0.42;
  const zAxis = new THREE.Vector3(0, 0, 1);
  const tmpPos = new THREE.Vector3();
  const tmpCardNor = new THREE.Vector3();
  const tmpRadialNor = new THREE.Vector3();
  const baseQuat = new THREE.Quaternion();
  const spinQuat = new THREE.Quaternion();
  const cardQuat = new THREE.Quaternion();
  const cardColor = new THREE.Color();

  const appendCrossQuad = (px, py, pz, scale, quat, aoLight, hueShift) => {
    const baseVertexOffset = pos.length / 3;
    const h = 0.29 + hueShift;
    const s = 0.11;
    cardColor.setHSL(h, s, Math.min(1.0, Math.max(0.42, aoLight)));

    for (let v = 0; v < 8; v++) {
      tmpPos.set(basePos[v * 3] * scale, basePos[v * 3 + 1] * scale, basePos[v * 3 + 2] * scale);
      tmpPos.applyQuaternion(quat);
      const wx = px + tmpPos.x;
      const wy = py + tmpPos.y;
      const wz = pz + tmpPos.z;
      pos.push(wx, wy, wz);

      tmpCardNor.set(baseNor[v * 3], baseNor[v * 3 + 1], baseNor[v * 3 + 2]).applyQuaternion(quat);
      tmpRadialNor.set(wx, (wy - yMid) * 0.35 + crownHeight * 0.14, wz).normalize();
      tmpRadialNor.multiplyScalar(0.75).addScaledVector(tmpCardNor, 0.25).normalize();
      nor.push(tmpRadialNor.x, tmpRadialNor.y, tmpRadialNor.z);

      uv.push(baseUv[v * 2], baseUv[v * 2 + 1]);
      col.push(cardColor.r, cardColor.g, cardColor.b);
    }

    for (let i = 0; i < quadIdx.length; i++) {
      idx.push(baseVertexOffset + quadIdx[i]);
    }
  };

  // Resized Douglas-fir whorl hierarchy: drooping lower skirts tapering up to dense mid-crown
  const cardSizeFactor = isCompactBough
    ? 0.54
    : isSapling
      ? 0.52
      : Math.max(0.90, crownHeight * 0.065);
  const yStart = yMin + (isCompactBough ? 0.4 : cardSizeFactor * 0.65);
  const crownBodySpan = isCompactBough
    ? Math.max(0.6, crownHeight - 0.5)
    : Math.max(1.0, (yMin + crownHeight * 0.90) - yStart);

  for (let w = 0; w < whorlCount; w++) {
    const t = w / Math.max(1, whorlCount - 1);
    const profileR = baseRadius * Math.pow(1 - t * 0.88, 0.84);
    const y = yStart + t * crownBodySpan;

    const maxBranches = isCompactBough ? 4 : isSapling ? 5 : 7;
    const minBranches = 3;
    const nBranches = Math.max(minBranches, Math.round(maxBranches - t * (maxBranches - minBranches) + rr(-0.4, 0.5)));
    const angleOffset = w * 2.3999 + rr(-0.2, 0.2);

    for (let b = 0; b < nBranches; b++) {
      const angle = (b / nBranches) * Math.PI * 2 + angleOffset;
      const dx = Math.cos(angle);
      const dz = Math.sin(angle);
      const branchLen = profileR * rr(0.86, 1.14) + (isSapling ? 0.18 : 0.32);
      const nCards = isCompactBough
        ? 2
        : isSapling
          ? (t > 0.72 ? 1 : 2)
          : Math.max(2, Math.round(1.45 + branchLen * 0.42));

      for (let c = 0; c < nCards; c++) {
        const u = (c + 0.52) / nCards;
        const droop = THREE.MathUtils.lerp(0.14, 0.50, t) * u * u;
        const px = dx * branchLen * u + (rand() - 0.5) * 0.28;
        const pz = dz * branchLen * u + (rand() - 0.5) * 0.28;
        const py = y - branchLen * droop * 0.36 + (rand() - 0.5) * 0.26;

        const rimBias = Math.sin(u * Math.PI);
        const cardScale = cardSizeFactor
          * (0.64 + 0.38 * (1 - t))
          * (0.86 + 0.28 * (1 - u))
          * rr(0.88, 1.14);

        const face = new THREE.Vector3(
          dx + (rand() - 0.5) * 0.8,
          (rand() - 0.5) * 0.45,
          dz + (rand() - 0.5) * 0.8
        ).normalize();
        baseQuat.setFromUnitVectors(zAxis, face);
        spinQuat.setFromAxisAngle(face, rand() * Math.PI * 2);
        cardQuat.multiplyQuaternions(spinQuat, baseQuat);

        const aoLight = 0.48 + 0.40 * Math.pow(u, 1.15) + rimBias * 0.10 + t * 0.06 + rr(-0.04, 0.04);
        appendCrossQuad(px, py, pz, cardScale, cardQuat, aoLight, (rand() - 0.5) * 0.035);
      }
    }
  }

  // Tapered apex spire crowning the top of the trunk
  if (!isCompactBough) {
    const apexCount = isSapling ? 6 : 10;
    const apexStart = yMin + crownBodySpan - (isSapling ? 0.15 : 0.45);
    const apexHeight = crownHeight * 0.14 + (isSapling ? 0.35 : 0.85);
    const apexBaseR = isSapling ? 0.34 : 0.68;
    for (let i = 0; i < apexCount; i++) {
      const t = i / Math.max(1, apexCount - 1);
      const y = apexStart + t * apexHeight;
      const r = (1 - t) * apexBaseR + 0.06;
      const a = i * 2.3999;
      const px = Math.cos(a) * r + (rand() - 0.5) * 0.14;
      const pz = Math.sin(a) * r + (rand() - 0.5) * 0.14;
      const py = y + (rand() - 0.5) * 0.18;

      const face = new THREE.Vector3(Math.cos(a) * 0.45, 1.0, Math.sin(a) * 0.45).normalize();
      baseQuat.setFromUnitVectors(zAxis, face);
      spinQuat.setFromAxisAngle(face, rand() * Math.PI * 2);
      cardQuat.multiplyQuaternions(spinQuat, baseQuat);

      const scale = cardSizeFactor * (isSapling ? 0.40 : 0.46) * (0.95 - t * 0.38) * rr(0.88, 1.12);
      const aoLight = 0.68 + t * 0.24 + rr(-0.04, 0.04);
      appendCrossQuad(px, py, pz, scale, cardQuat, aoLight, (rand() - 0.5) * 0.03);
    }
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  out.setIndex(idx);
  out.computeBoundingSphere();
  return out;
}

export class Vegetation {
  constructor(scene, textures) {
    this.scene = scene;
    this.textures = textures;
    this.chunkLength = WORLD_SETTINGS.chunkLength;
    this.saplingsPerChunk = WORLD_SETTINGS.saplingsPerChunk;
    this.fernsPerChunk = WORLD_SETTINGS.fernsPerChunk;
    this.grassPerChunk = WORLD_SETTINGS.grassPerChunk;
    this.rocksPerChunk = WORLD_SETTINGS.rocksPerChunk;

    this.windUniforms = [];
    this.saplingTrunks = null;
    this.saplingFoliage = null;
    this.fernInstanced = null;
    this.grassInstanced = null;
    this.rockInstanced = null;

    this._saplingBarkMat = null;
    this._saplingFoliageMat = null;
    this._fernMat = null;
    this._grassMat = null;
    this._rockMat = null;
    this._windScale = 1.0;

    this.saplingItems = [];
    this.fernItems = [];
    this.grassItems = [];
    this.rockItems = [];
    this._grassTex = null;
    this._dummy = new THREE.Object3D();
    this._zeroMatrix = new THREE.Matrix4().makeScale(0, 0, 0);
    this._lastPlayerZ = null;
    this._lastHighDetail = null;
  }

  build() {
    this._lastPlayerZ = null;
    this._lastHighDetail = null;
    this.buildSaplings();
    this.buildFernsAndGrass();
    this.buildRocks();
  }

  buildSaplings() {
    const g = this.textures;
    const trunkGeo = new THREE.CylinderGeometry(0.05, 0.14, 8, 6);
    trunkGeo.translate(0, 4, 0);
    const barkMat = new THREE.MeshStandardMaterial({
      map: g['bark-map'],
      normalMap: g['bark-nor'],
      normalScale: new THREE.Vector2(1.0, 1.0),
      roughnessMap: g['bark-rough'],
      roughness: 0.95,
      metalness: 0.0
    });
    this._saplingBarkMat = barkMat;

    const crownTex = getCrownTextures(g);
    const foliageGeo = createCrossCardGeometry(1.8, 2.5, 4, 1.8, 7.6);
    const foliageMat = new THREE.MeshStandardMaterial({
      map: crownTex.map,
      alphaMap: crownTex.alpha,
      alphaTest: 0.25,
      side: THREE.DoubleSide,
      vertexColors: true,
      roughness: 0.85,
      metalness: 0.02,
      color: 0xe6efe6
    });
    const foliageDepthMat = new THREE.MeshDepthMaterial({
      depthPacking: THREE.RGBADepthPacking,
      alphaMap: crownTex.alpha,
      alphaTest: 0.25,
      side: THREE.DoubleSide
    });
    this.injectCrownWind(foliageMat, 7.6, 0.05);
    this._saplingFoliageMat = foliageMat;

    trunkGeo.computeBoundingSphere();
    foliageGeo.computeBoundingSphere();

    this.saplingTrunks = new THREE.InstancedMesh(trunkGeo, barkMat, this.saplingsPerChunk);
    this.saplingFoliage = new THREE.InstancedMesh(foliageGeo, foliageMat, this.saplingsPerChunk);
    this.saplingTrunks.castShadow = true;
    this.saplingFoliage.castShadow = true;
    this.saplingFoliage.customDepthMaterial = foliageDepthMat;
    this._disposables = [foliageDepthMat];
    this.scene.add(this.saplingTrunks);
    this.scene.add(this.saplingFoliage);

    const saplingSpan = WORLD_SETTINGS.saplingSpan;
    this.saplingItems = [];
    for (let i = 0; i < this.saplingsPerChunk; i++) {
      const z = (i / this.saplingsPerChunk - 0.5) * saplingSpan;
      const tx = getTrailCenterX(z);
      const side = Math.random() > 0.5 ? 1 : -1;
      this.saplingItems.push({
        x: resolveStartingAreaExclusionX(resolveJunctionExclusionX(tx + side * (1.2 + Math.random() * 18), z, 2.4), z, 2.4),
        z,
        scale: 0.55 + Math.random() * 0.6,
        rotY: Math.random() * Math.PI * 2,
        hidden: null,
        matrixReady: false
      });
    }

    const color = new THREE.Color();
    for (let i = 0; i < this.saplingsPerChunk; i++) {
      color.setHSL(0.28 + Math.random() * 0.08, 0.2 + Math.random() * 0.15, 0.55 + Math.random() * 0.15);
      this.saplingFoliage.setColorAt(i, color);
    }
    this.saplingFoliage.instanceColor.needsUpdate = true;
  }

  buildFernsAndGrass() {
    const g = this.textures;

    const fernMat = new THREE.MeshStandardMaterial({
      map: g['fern-map'],
      alphaMap: g['fern-alpha'],
      alphaTest: 0.4,
      side: THREE.DoubleSide,
      roughness: 0.75,
      metalness: 0.03,
      color: 0xd8e6d8
    });
    this._fernMat = fernMat;

    const grassTex = this.createGrassTexture();
    this._grassTex = grassTex;
    const grassMat = new THREE.MeshStandardMaterial({
      map: grassTex.map,
      alphaMap: grassTex.alpha,
      alphaTest: 0.38,
      side: THREE.DoubleSide,
      roughness: 0.7,
      metalness: 0.02,
      color: 0xc8dcc8
    });
    this._grassMat = grassMat;

    this.injectWind(fernMat, 1.2, 0.16);
    this.injectWind(grassMat, 1.2, 0.16);

    const fernGeo = this.createFernCrossGeometry();
    fernGeo.computeBoundingSphere();
    this.fernInstanced = new THREE.InstancedMesh(fernGeo, fernMat, this.fernsPerChunk);
    this.fernInstanced.receiveShadow = true;
    this.scene.add(this.fernInstanced);

    const grassGeo = this.createGrassCrossGeometry();
    grassGeo.computeBoundingSphere();
    this.grassInstanced = new THREE.InstancedMesh(grassGeo, grassMat, this.grassPerChunk);
    this.grassInstanced.receiveShadow = true;
    this.scene.add(this.grassInstanced);

    const fernSpan = WORLD_SETTINGS.fernSpan;
    this.fernItems = [];
    for (let i = 0; i < this.fernsPerChunk; i++) {
      const z = (i / this.fernsPerChunk - 0.5) * fernSpan;
      const tx = getTrailCenterX(z);
      const side = Math.random() > 0.5 ? 1 : -1;
      this.fernItems.push({
        x: resolveStartingAreaExclusionX(resolveJunctionExclusionX(tx + side * (1.0 + Math.random() * 20), z, 1.5), z, 1.5),
        z,
        scale: 0.55 + Math.random() * 0.8,
        rotY: Math.random() * Math.PI * 2,
        hidden: null,
        matrixReady: false
      });
    }

    const grassSpan = WORLD_SETTINGS.grassSpan;
    this.grassItems = [];
    for (let i = 0; i < this.grassPerChunk; i++) {
      const z = (i / this.grassPerChunk - 0.5) * grassSpan;
      const tx = getTrailCenterX(z);
      const side = Math.random() > 0.5 ? 1 : -1;
      const encroach = Math.random() < 0.08 ? Math.random() * 0.6 : 0.7 + Math.random() * 20;
      this.grassItems.push({
        x: resolveStartingAreaExclusionX(resolveJunctionExclusionX(tx + side * encroach, z, 0.9), z, 0.9),
        z,
        scale: 0.6 + Math.random() * 0.85,
        rotY: Math.random() * Math.PI * 2,
        hidden: null,
        matrixReady: false
      });
    }
  }

  buildRocks() {
    const g = this.textures;

    const rockMat = new THREE.MeshStandardMaterial({
      map: g['rock-map'],
      normalMap: g['rock-nor'],
      normalScale: new THREE.Vector2(1.0, 1.0),
      roughnessMap: g['rock-rough'],
      roughness: 0.92,
      metalness: 0.02
    });
    this._rockMat = rockMat;

    const rockGeo = this.createMossRockGeometry();
    rockGeo.computeBoundingSphere();
    this.rockInstanced = new THREE.InstancedMesh(rockGeo, rockMat, this.rocksPerChunk);
    this.rockInstanced.castShadow = true;
    this.rockInstanced.receiveShadow = true;
    this.scene.add(this.rockInstanced);

    const rockSpan = WORLD_SETTINGS.rockSpan;
    this.rockItems = [];
    for (let i = 0; i < this.rocksPerChunk; i++) {
      const z = (i / this.rocksPerChunk - 0.5) * rockSpan;
      const tx = getTrailCenterX(z);
      const side = Math.random() > 0.5 ? 1 : -1;
      const baseScale = 0.5 + Math.pow(Math.random(), 1.3) * 1.1;
      this.rockItems.push({
        x: resolveStartingAreaExclusionX(resolveJunctionExclusionX(tx + side * (1.45 + Math.random() * 19.5), z, 1.8), z, 1.8),
        z,
        sx: baseScale * (0.85 + Math.random() * 0.45),
        sy: baseScale * (0.65 + Math.random() * 0.45),
        sz: baseScale * (0.85 + Math.random() * 0.45),
        rotX: (Math.random() - 0.5) * 0.24,
        rotY: Math.random() * Math.PI * 2,
        rotZ: (Math.random() - 0.5) * 0.24,
        hidden: null,
        matrixReady: false
      });
    }

    const color = new THREE.Color();
    for (let i = 0; i < this.rocksPerChunk; i++) {
      color.setHSL(0.25 + Math.random() * 0.06, 0.04 + Math.random() * 0.08, 0.72 + Math.random() * 0.24);
      this.rockInstanced.setColorAt(i, color);
    }
    this.rockInstanced.instanceColor.needsUpdate = true;
  }

  injectWind(material, heightDiv = 1.2, strength = 0.16) {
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
        transformed.y -= abs(wave) * pow(windHeight, 2.0) * 0.018 * uWindScale;
        `
      );
    };
  }

  injectCrownWind(material, heightDiv = 25.0, strength = 0.07) {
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
        float radialAmt = clamp(length(position.xz) / 1.4, 0.0, 1.0);
        float heightAmt = clamp(position.y / ${heightDiv.toFixed(2)}, 0.0, 1.0);
        float crownMask = max(radialAmt, pow(heightAmt, 1.8));
        #ifdef USE_INSTANCING
          vec3 crownWorld = (instanceMatrix * vec4(position, 1.0)).xyz;
        #else
          vec3 crownWorld = position;
        #endif
        float phase = crownWorld.x * 0.42 + crownWorld.z * 0.42 + crownWorld.y * 0.45;
        float wave = sin(uTime * 1.35 + phase) * 0.55 + sin(uTime * 2.2 + phase * 1.55 + 1.4) * 0.25;
        float flutter = sin(uTime * 3.5 + crownWorld.x * 2.4 + position.y * 3.2) * 0.28 * radialAmt;
        float sway = (wave + flutter) * ${strength.toFixed(3)} * crownMask * uWindScale;
        transformed.x += uWindDir.x * sway;
        transformed.z += uWindDir.y * sway;
        `
      );
    };
  }

  createFernCrossGeometry() {
    const pos = [], nor = [], uv = [];
    const quads = 3;
    const size = 1.3;
    for (let q = 0; q < quads; q++) {
      const ang = (q / quads) * Math.PI * 2;
      const p = new THREE.PlaneGeometry(size, size, 1, 1);
      p.translate(0, size / 2, 0);
      const arr = p.attributes.position;
      for (let i = 0; i < arr.count; i++) {
        const x = arr.getX(i), y = arr.getY(i), z = arr.getZ(i);
        const rx = x * Math.cos(ang) - z * Math.sin(ang);
        const rz = x * Math.sin(ang) + z * Math.cos(ang);
        arr.setX(i, rx);
        arr.setZ(i, rz);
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
    return g;
  }

  createGrassCrossGeometry() {
    const pos = [], nor = [], uv = [];
    const quads = 3;
    const w = 0.8;
    const h = 0.65;
    for (let q = 0; q < quads; q++) {
      const ang = (q / quads) * Math.PI;
      const p = new THREE.PlaneGeometry(w, h, 1, 1);
      p.translate(0, h / 2, 0);
      const arr = p.attributes.position;
      for (let i = 0; i < arr.count; i++) {
        const x = arr.getX(i), y = arr.getY(i), z = arr.getZ(i);
        const rx = x * Math.cos(ang) - z * Math.sin(ang);
        const rz = x * Math.sin(ang) + z * Math.cos(ang);
        arr.setX(i, rx);
        arr.setZ(i, rz);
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
    return g;
  }

  createGrassTexture() {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const ctx = c.getContext('2d');
    const ac = document.createElement('canvas');
    ac.width = ac.height = 128;
    const actx = ac.getContext('2d');
    ctx.clearRect(0, 0, 128, 128);
    actx.fillStyle = '#000';
    actx.fillRect(0, 0, 128, 128);

    for (let i = 0; i < 30; i++) {
      const bx = 10 + Math.random() * 108;
      const bh = 40 + Math.random() * 80;
      const bend = (Math.random() - 0.5) * 60;
      const tx = Math.max(4, Math.min(124, bx + bend));
      const ty = 128 - bh;
      const cx = bx + bend * 0.35;
      const cy = 128 - bh * 0.55;
      const w = 2 + Math.random() * 2.5;
      const g = 40 + Math.floor(Math.random() * 40);

      ctx.fillStyle = `rgb(${18 + Math.floor(Math.random() * 14)}, ${g}, ${20 + Math.floor(Math.random() * 12)})`;
      ctx.beginPath();
      ctx.moveTo(bx - w, 128);
      ctx.quadraticCurveTo(cx - w * 0.4, cy, tx, ty);
      ctx.quadraticCurveTo(cx + w * 0.4, cy, bx + w, 128);
      ctx.closePath();
      ctx.fill();

      actx.fillStyle = '#fff';
      actx.beginPath();
      actx.moveTo(bx - w, 128);
      actx.quadraticCurveTo(cx - w * 0.4, cy, tx, ty);
      actx.quadraticCurveTo(cx + w * 0.4, cy, bx + w, 128);
      actx.closePath();
      actx.fill();
    }
    const map = new THREE.CanvasTexture(c);
    map.anisotropy = 4;
    const alpha = new THREE.CanvasTexture(ac);
    alpha.anisotropy = 4;
    return { map, alpha };
  }

  createMossRockGeometry() {
    const geo = new THREE.IcosahedronGeometry(0.46, 1);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const len = Math.hypot(vx, vy, vz) || 1;
      const nx = vx / len;
      const ny = vy / len;
      const nz = vz / len;

      // Deterministic displacement purely from direction vector avoids seams on non-indexed faces
      const ridge = Math.sin(nx * 4.7 + ny * 3.1) * Math.cos(nz * 4.3 - nx * 2.2) * 0.16;
      const bump = Math.sin(nx * 8.1 - nz * 6.4) * 0.07;
      const radial = 1.0 + ridge + bump;

      let px = vx * radial;
      let py = vy * radial * 0.6;
      const pz = vz * radial;
      if (py < -0.18) {
        py = -0.18 + (py + 0.18) * 0.25;
      }
      pos.setXYZ(i, px, py, pz);
    }
    geo.computeVertexNormals();
    return geo;
  }

  setMood(mood) {
    const wet = Boolean(mood && mood.wetness);
    this._windScale = mood && mood.windScale !== undefined ? mood.windScale : 1.0;
    for (const u of this.windUniforms) {
      if (u.uWindScale) u.uWindScale.value = this._windScale;
    }
    if (this._saplingBarkMat) {
      this._saplingBarkMat.roughness = wet ? 0.45 : 0.95;
      this._saplingBarkMat.color.setHex(wet ? 0xbfc7c4 : 0xffffff);
    }
    if (this._saplingFoliageMat) {
      this._saplingFoliageMat.roughness = wet ? 0.42 : 0.85;
      this._saplingFoliageMat.color.setHex(wet ? 0xcadacb : 0xe6efe6);
    }
    if (this._fernMat) {
      this._fernMat.roughness = wet ? 0.38 : 0.75;
      this._fernMat.color.setHex(wet ? 0xbcd4c0 : 0xd8e6d8);
    }
    if (this._grassMat) {
      this._grassMat.roughness = wet ? 0.36 : 0.7;
      this._grassMat.color.setHex(wet ? 0xb4ccb8 : 0xc8dcc8);
    }
    if (this._rockMat) {
      this._rockMat.roughness = wet ? 0.36 : 0.92;
      this._rockMat.color.setHex(wet ? 0xbec8c6 : 0xffffff);
    }
  }

  updateWind(elapsed) {
    for (const u of this.windUniforms) {
      u.uTime.value = elapsed;
    }
  }

  updateBounds(mesh, x, y, z, radius) {
    if (!mesh) return;
    const bs = mesh.geometry.boundingSphere;
    if (bs) {
      bs.center.set(x, y, z);
      bs.radius = radius;
    }
  }

  update(playerZ, highDetail) {
    if (this._lastPlayerZ === playerZ && this._lastHighDetail === highDetail) {
      return;
    }
    this._lastPlayerZ = playerZ;
    this._lastHighDetail = highDetail;

    const d = this._dummy;
    const zeroMat = this._zeroMatrix;
    const sSpan = WORLD_SETTINGS.saplingSpan;
    const sHalf = sSpan * 0.5;
    const sRadius = WORLD_SETTINGS.saplingRadius;
    const fSpan = WORLD_SETTINGS.fernSpan;
    const fHalf = fSpan * 0.5;
    const fRadius = WORLD_SETTINGS.fernRadius;
    const gSpan = WORLD_SETTINGS.grassSpan;
    const gHalf = gSpan * 0.5;
    const gRadius = WORLD_SETTINGS.grassRadius;
    const rSpan = WORLD_SETTINGS.rockSpan;
    const rHalf = rSpan * 0.5;
    const rRadius = WORLD_SETTINGS.rockRadius;

    const sLimit = highDetail ? this.saplingsPerChunk : Math.floor(this.saplingsPerChunk * 0.7);
    const fLimit = highDetail ? this.fernsPerChunk : Math.floor(this.fernsPerChunk * 0.55);
    const grLimit = highDetail ? this.grassPerChunk : Math.floor(this.grassPerChunk * 0.5);
    const rkLimit = highDetail ? this.rocksPerChunk : Math.floor(this.rocksPerChunk * 0.65);

    this.saplingTrunks.count = sLimit;
    this.saplingFoliage.count = sLimit;
    this.fernInstanced.count = fLimit;
    this.grassInstanced.count = grLimit;
    this.rockInstanced.count = rkLimit;

    let sChanged = false;
    for (let i = 0; i < sLimit; i++) {
      const it = this.saplingItems[i];
      let wrapped = false;
      if (it.z > playerZ + sHalf || it.z < playerZ - sHalf) {
        while (it.z > playerZ + sHalf) it.z -= sSpan;
        while (it.z < playerZ - sHalf) it.z += sSpan;
        const tx = getTrailCenterX(it.z);
        const side = Math.random() > 0.5 ? 1 : -1;
        it.x = resolveStartingAreaExclusionX(resolveJunctionExclusionX(tx + side * (1.4 + Math.random() * 18), it.z, 2.4), it.z, 2.4);
        wrapped = true;
      }
      const nowHidden = Math.abs(it.z - playerZ) > sRadius;
      if (nowHidden) {
        if (!it.matrixReady || !it.hidden) {
          this.saplingTrunks.setMatrixAt(i, zeroMat);
          this.saplingFoliage.setMatrixAt(i, zeroMat);
          it.hidden = true;
          it.matrixReady = true;
          sChanged = true;
        }
      } else if (!it.matrixReady || wrapped || it.hidden) {
        const y = getTerrainHeight(it.x, it.z) - 0.05;
        d.position.set(it.x, y, it.z);
        d.rotation.set(0, it.rotY, 0);
        d.scale.setScalar(it.scale);
        d.updateMatrix();
        this.saplingTrunks.setMatrixAt(i, d.matrix);
        this.saplingFoliage.setMatrixAt(i, d.matrix);
        it.hidden = false;
        it.matrixReady = true;
        sChanged = true;
      }
    }

    let fChanged = false;
    for (let i = 0; i < fLimit; i++) {
      const it = this.fernItems[i];
      let wrapped = false;
      if (it.z > playerZ + fHalf || it.z < playerZ - fHalf) {
        while (it.z > playerZ + fHalf) it.z -= fSpan;
        while (it.z < playerZ - fHalf) it.z += fSpan;
        const tx = getTrailCenterX(it.z);
        const side = Math.random() > 0.5 ? 1 : -1;
        it.x = resolveStartingAreaExclusionX(resolveJunctionExclusionX(tx + side * (1.0 + Math.random() * 20), it.z, 1.5), it.z, 1.5);
        wrapped = true;
      }
      const nowHidden = Math.abs(it.z - playerZ) > fRadius;
      if (nowHidden) {
        if (!it.matrixReady || !it.hidden) {
          this.fernInstanced.setMatrixAt(i, zeroMat);
          it.hidden = true;
          it.matrixReady = true;
          fChanged = true;
        }
      } else if (!it.matrixReady || wrapped || it.hidden) {
        const y = getTerrainHeight(it.x, it.z) - 0.02;
        d.position.set(it.x, y, it.z);
        d.rotation.set(0, it.rotY, 0);
        d.scale.setScalar(it.scale);
        d.updateMatrix();
        this.fernInstanced.setMatrixAt(i, d.matrix);
        it.hidden = false;
        it.matrixReady = true;
        fChanged = true;
      }
    }

    let grChanged = false;
    for (let i = 0; i < grLimit; i++) {
      const it = this.grassItems[i];
      let wrapped = false;
      if (it.z > playerZ + gHalf || it.z < playerZ - gHalf) {
        while (it.z > playerZ + gHalf) it.z -= gSpan;
        while (it.z < playerZ - gHalf) it.z += gSpan;
        const tx = getTrailCenterX(it.z);
        const side = Math.random() > 0.5 ? 1 : -1;
        const enc = Math.random() < 0.08 ? Math.random() * 0.6 : 0.7 + Math.random() * 20;
        it.x = resolveStartingAreaExclusionX(resolveJunctionExclusionX(tx + side * enc, it.z, 0.9), it.z, 0.9);
        wrapped = true;
      }
      const nowHidden = Math.abs(it.z - playerZ) > gRadius;
      if (nowHidden) {
        if (!it.matrixReady || !it.hidden) {
          this.grassInstanced.setMatrixAt(i, zeroMat);
          it.hidden = true;
          it.matrixReady = true;
          grChanged = true;
        }
      } else if (!it.matrixReady || wrapped || it.hidden) {
        const y = getTerrainHeight(it.x, it.z) - 0.03;
        d.position.set(it.x, y, it.z);
        d.rotation.set(0, it.rotY, 0);
        d.scale.setScalar(it.scale);
        d.updateMatrix();
        this.grassInstanced.setMatrixAt(i, d.matrix);
        it.hidden = false;
        it.matrixReady = true;
        grChanged = true;
      }
    }

    let rkChanged = false;
    for (let i = 0; i < rkLimit; i++) {
      const it = this.rockItems[i];
      let wrapped = false;
      if (it.z > playerZ + rHalf || it.z < playerZ - rHalf) {
        while (it.z > playerZ + rHalf) it.z -= rSpan;
        while (it.z < playerZ - rHalf) it.z += rSpan;
        const tx = getTrailCenterX(it.z);
        const side = Math.random() > 0.5 ? 1 : -1;
        it.x = resolveStartingAreaExclusionX(resolveJunctionExclusionX(tx + side * (1.45 + Math.random() * 19.5), it.z, 1.8), it.z, 1.8);
        wrapped = true;
      }
      const nowHidden = Math.abs(it.z - playerZ) > rRadius;
      if (nowHidden) {
        if (!it.matrixReady || !it.hidden) {
          this.rockInstanced.setMatrixAt(i, zeroMat);
          it.hidden = true;
          it.matrixReady = true;
          rkChanged = true;
        }
      } else if (!it.matrixReady || wrapped || it.hidden) {
        const y = getTerrainHeight(it.x, it.z) - 0.08;
        d.position.set(it.x, y, it.z);
        d.rotation.set(it.rotX, it.rotY, it.rotZ);
        d.scale.set(it.sx, it.sy, it.sz);
        d.updateMatrix();
        this.rockInstanced.setMatrixAt(i, d.matrix);
        it.hidden = false;
        it.matrixReady = true;
        rkChanged = true;
      }
    }

    const trailX = getTrailCenterX(playerZ);
    this.updateBounds(this.saplingTrunks, trailX, 4, playerZ, 48);
    this.updateBounds(this.saplingFoliage, trailX, 4, playerZ, 48);
    this.updateBounds(this.fernInstanced, trailX, 0.7, playerZ, 42);
    this.updateBounds(this.grassInstanced, trailX, 0.4, playerZ, 36);
    this.updateBounds(this.rockInstanced, trailX, 0.35, playerZ, 44);

    if (sChanged) {
      this.saplingTrunks.instanceMatrix.needsUpdate = true;
      this.saplingFoliage.instanceMatrix.needsUpdate = true;
    }
    if (fChanged) {
      this.fernInstanced.instanceMatrix.needsUpdate = true;
    }
    if (grChanged) {
      this.grassInstanced.instanceMatrix.needsUpdate = true;
    }
    if (rkChanged) {
      this.rockInstanced.instanceMatrix.needsUpdate = true;
    }
  }

  dispose() {
    const meshes = [
      this.saplingTrunks,
      this.saplingFoliage,
      this.fernInstanced,
      this.grassInstanced,
      this.rockInstanced
    ];
    const disposed = new Set();
    for (const m of meshes) {
      if (!m) continue;
      this.scene.remove(m);
      if (m.geometry && !disposed.has(m.geometry)) {
        m.geometry.dispose();
        disposed.add(m.geometry);
      }
      if (m.material && !disposed.has(m.material)) {
        m.material.dispose();
        disposed.add(m.material);
      }
    }
    if (this._disposables) {
      for (const item of this._disposables) {
        if (item && typeof item.dispose === 'function') item.dispose();
      }
      this._disposables = [];
    }
    if (this._grassTex) {
      if (this._grassTex.map) this._grassTex.map.dispose();
      if (this._grassTex.alpha) this._grassTex.alpha.dispose();
      this._grassTex = null;
    }
    this.saplingTrunks = null;
    this.saplingFoliage = null;
    this.fernInstanced = null;
    this.grassInstanced = null;
    this.rockInstanced = null;
    this._saplingBarkMat = null;
    this._saplingFoliageMat = null;
    this._fernMat = null;
    this._grassMat = null;
    this._rockMat = null;
    this.windUniforms = [];
    this._lastPlayerZ = null;
    this._lastHighDetail = null;
  }
}
