import { SIMULATION_DEFAULTS } from '../../config/settings.js';
import { getTerrainHeight } from '../Terrain.js';
import { getTrailCenterX } from '../Trails.js';
import { createCrossCardGeometry, getCrownTextures } from '../Vegetation.js';
import {
  BRANCH_LIST,
  JUNCTION_ROUTES,
  JUNCTION_X,
  JUNCTION_Z,
  minClearanceFromJunctionPaths,
  PLAZA_CENTER_Z,
  sampleBranchAtDistance
} from './ForestRoutes.js';

const THREE = window.THREE;

function createSeededRandom(seed = 47939) {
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
      const rx = lx * cosA - tz * sinA;
      const rz = lx * sinA + tz * cosA;
      p.setXYZ(i, rx, ty - 0.04, rz);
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
  const size = 1.35;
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
  const geo = new THREE.IcosahedronGeometry(0.55, 1);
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

export class Junction {
  constructor(scene, textures, trails, initialMood = SIMULATION_DEFAULTS.currentMood) {
    this.scene = scene;
    this.textures = textures;
    this.trails = trails;
    this.initialMood = initialMood;

    this.root = new THREE.Group();
    this.root.name = 'ForestThreeWayJunction';
    this.scene.add(this.root);

    this.windUniforms = [];
    this.forkMesh = null;
    this._wettableMats = [];
    this._dummy = new THREE.Object3D();
    this._disposables = [];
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

  build() {
    this.buildForkPathsMesh();
    this.buildDividerForestAndFraming();
  }

  buildForkPathsMesh() {
    const positions = [];
    const uvs = [];
    const indices = [];
    let offset = 0;

    // 1. Incoming neck seamlessly continuing Trails.js (z = JUNCTION_Z + 1.8 -> PLAZA_CENTER_Z + 1.2)
    const neckStartZ = JUNCTION_Z + 1.85;
    const neckEndZ = PLAZA_CENTER_Z + 1.4;
    const neckSegs = 8;
    const dZ = 0.1;
    for (let i = 0; i <= neckSegs; i++) {
      const t = i / neckSegs;
      const z = neckStartZ + (neckEndZ - neckStartZ) * t;
      const x = getTrailCenterX(z);
      const flare = t * t * (3 - 2 * t);
      const width = 3.1 + flare * 2.6;
      const halfW = width * 0.5;

      const xNext = getTrailCenterX(z + dZ);
      const dxdz = (xNext - x) / dZ;
      const len = Math.hypot(1, dxdz);
      const nx = 1 / len;
      const nz = -dxdz / len;

      const lx = x + nx * halfW;
      const lz = z + nz * halfW;
      const ly = getTerrainHeight(lx, lz) + 0.06;

      const rx = x - nx * halfW;
      const rz = z - nz * halfW;
      const ry = getTerrainHeight(rx, rz) + 0.06;

      positions.push(lx, ly, lz, rx, ry, rz);
      const v = z / 2.5;
      uvs.push(0, v, 1, v);

      if (i > 0) {
        const a = offset + (i - 1) * 2;
        indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    offset += (neckSegs + 1) * 2;

    // 2. Widened clear dirt clearing hub
    const radialSegs = 32;
    const rings = 3;
    const plazaX = JUNCTION_X;
    const plazaZ = PLAZA_CENTER_Z;
    const outerRadius = JUNCTION_ROUTES.plazaDirtRadius + 0.35;

    const centerY = getTerrainHeight(plazaX, plazaZ) + 0.061;
    positions.push(plazaX, centerY, plazaZ);
    uvs.push(0.5, 0);
    const centerIdx = offset++;

    for (let r = 1; r <= rings; r++) {
      const frac = r / rings;
      const rad = outerRadius * frac;
      for (let a = 0; a <= radialSegs; a++) {
        const theta = (a / radialSegs) * Math.PI * 2;
        const wob = 1 + Math.sin(theta * 3) * 0.06 + Math.cos(theta * 5) * 0.04;
        const wx = plazaX + Math.cos(theta) * rad * wob;
        const wz = plazaZ + Math.sin(theta) * rad * wob;
        const wy = getTerrainHeight(wx, wz) + 0.061;
        positions.push(wx, wy, wz);
        uvs.push(0.5 + frac * 0.5, (wx + wz) * 0.25);
      }
    }

    const ringStride = radialSegs + 1;
    for (let a = 0; a < radialSegs; a++) {
      const i1 = centerIdx + 1 + a;
      const i2 = centerIdx + 1 + a + 1;
      indices.push(centerIdx, i2, i1);
    }
    for (let r = 1; r < rings; r++) {
      const baseA = centerIdx + 1 + (r - 1) * ringStride;
      const baseB = centerIdx + 1 + r * ringStride;
      for (let a = 0; a < radialSegs; a++) {
        const a0 = baseA + a;
        const a1 = baseA + a + 1;
        const b0 = baseB + a;
        const b1 = baseB + a + 1;
        indices.push(a0, a1, b0, a1, b1, b0);
      }
    }
    offset += 1 + rings * ringStride;

    // 3. Three clear diverging trail pathways (Left, Center, Right), tapering deep into the background woods
    for (const br of BRANCH_LIST) {
      const startS = 1.8;
      const tailExtend = 6.5;
      const visualLen = br.length + tailExtend - startS;
      const segs = 56;
      const endPt = br.pts[br.pts.length - 1];
      const endSample = sampleBranchAtDistance(br, br.length);

      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        const s = startS + t * visualLen;
        let sx, sz, tx, tz;
        if (s <= br.length) {
          const sample = sampleBranchAtDistance(br, s);
          sx = sample.x;
          sz = sample.z;
          tx = sample.tx;
          tz = sample.tz;
        } else {
          const extra = s - br.length;
          sx = endPt.x + endSample.tx * extra;
          sz = endPt.z + endSample.tz * extra;
          tx = endSample.tx;
          tz = endSample.tz;
        }

        const fadeStart = br.length - 8.5;
        const fadeSpan = tailExtend + 8.5;
        const endFade = s > fadeStart
          ? 1.0 - THREE.MathUtils.clamp((s - fadeStart) / fadeSpan, 0, 1) * 0.72
          : 1.0;
        const halfW = br.width * 0.5 * endFade;
        const nx = -tz;
        const nz = tx;

        const lx = sx + nx * halfW;
        const lz = sz + nz * halfW;
        const ly = getTerrainHeight(lx, lz) + 0.062;

        const rx = sx - nx * halfW;
        const rz = sz - nz * halfW;
        const ry = getTerrainHeight(rx, rz) + 0.062;

        positions.push(lx, ly, lz, rx, ry, rz);
        const v = s / 2.5;
        uvs.push(0, v, 1, v);

        if (i > 0) {
          const a = offset + (i - 1) * 2;
          indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
        }
      }
      offset += (segs + 1) * 2;
    }

    const forkGeo = new THREE.BufferGeometry();
    forkGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    forkGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    forkGeo.setIndex(indices);
    forkGeo.computeVertexNormals();
    forkGeo.computeBoundingSphere();

    const forkMat = new THREE.MeshStandardMaterial({
      map: this.trails.trailTexture,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      roughness: 0.95,
      metalness: 0.0,
      side: THREE.DoubleSide
    });

    this.forkMesh = new THREE.Mesh(forkGeo, forkMat);
    this.forkMesh.receiveShadow = true;
    this.forkMesh.frustumCulled = false;
    this.root.add(this.forkMesh);
    this._trackWetMat(forkMat, 0.28, 0xb0bab6);
    this._disposables.push(forkGeo, forkMat);
  }

  injectWind(material, heightDiv = 1.2, strength = 0.14) {
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = { value: 0 };
      shader.uniforms.uWindDir = { value: new THREE.Vector2(0.7, 0.3) };
      this.windUniforms.push(shader.uniforms);

      shader.vertexShader = `
        uniform float uTime;
        uniform vec2 uWindDir;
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
        transformed.x += uWindDir.x * wave * pow(windHeight, 2.0) * ${strength.toFixed(3)};
        transformed.z += uWindDir.y * wave * pow(windHeight, 2.0) * ${strength.toFixed(3)};
        transformed.y -= abs(wave) * pow(windHeight, 2.0) * 0.015;
        `
      );
    };
  }

  buildDividerForestAndFraming() {
    const rand = createSeededRandom(47939);
    const g = this.textures;

    const treeItems = [];
    const lowCanopyItems = [];
    const saplingItems = [];
    const bushItems = [];
    const fernItems = [];
    const logItems = [];
    const rockItems = [];

    const hasNearby = (list, x, z, minSepSq) => {
      for (let i = 0; i < list.length; i++) {
        const dx = list[i].x - x;
        const dz = list[i].z - z;
        if (dx * dx + dz * dz < minSepSq) return true;
      }
      return false;
    };

    const clearingDepth = (x, z) => {
      const dHub = Math.hypot(x - JUNCTION_X, z - PLAZA_CENTER_Z);
      return THREE.MathUtils.clamp((dHub - 8.0) / 30.0, 0, 1);
    };

    const addTree = (x, z, scale, minSep = 1.9, allowLowCanopy = false) => {
      if (minClearanceFromJunctionPaths(x, z) < 1.8) return false;
      if (hasNearby(treeItems, x, z, minSep * minSep)) return false;
      const depth = clearingDepth(x, z);
      treeItems.push({
        x,
        z,
        scale,
        rotY: rand() * Math.PI * 2,
        depth
      });
      if (allowLowCanopy) {
        const lx = x + (rand() - 0.5) * 0.6;
        const lz = z + (rand() - 0.5) * 0.6;
        if (minClearanceFromJunctionPaths(lx, lz) >= 1.65 && !hasNearby(lowCanopyItems, lx, lz, 2.5 * 2.5)) {
          lowCanopyItems.push({
            x: lx,
            z: lz,
            scale: scale * (0.85 + rand() * 0.25),
            rotY: rand() * Math.PI * 2,
            depth: Math.min(1, depth + 0.12)
          });
        }
      }
      return true;
    };

    const addSapling = (x, z, scale, minSep = 1.35) => {
      if (minClearanceFromJunctionPaths(x, z) < 1.15) return false;
      if (hasNearby(saplingItems, x, z, minSep * minSep)) return false;
      saplingItems.push({
        x,
        z,
        scale,
        rotY: rand() * Math.PI * 2,
        depth: clearingDepth(x, z)
      });
      return true;
    };

    const addBush = (x, z, scale, depth = clearingDepth(x, z)) => {
      if (minClearanceFromJunctionPaths(x, z) < 0.52) return false;
      bushItems.push({ x, z, scale, rotY: rand() * Math.PI * 2, depth });
      return true;
    };

    const addFern = (x, z, scale, depth = clearingDepth(x, z)) => {
      if (minClearanceFromJunctionPaths(x, z) < 0.24) return false;
      fernItems.push({ x, z, scale, rotY: rand() * Math.PI * 2, depth });
      return true;
    };

    const addRock = (x, z, scale) => {
      if (minClearanceFromJunctionPaths(x, z) < 0.36) return false;
      rockItems.push({ x, z, scale, rotY: rand() * Math.PI * 2 });
      return true;
    };

    const addLog = (x, z, rotY, sx) => {
      if (minClearanceFromJunctionPaths(x, z) < 1.75) return false;
      logItems.push({
        x,
        z,
        yOffset: 0.17,
        rotX: 0.03,
        rotY,
        rotZ: 0.05,
        sx,
        sy: 0.9,
        sz: 0.9
      });
      return true;
    };

    // 1. Dense, dark wooded separator wedges between (Left <-> Center) and (Center <-> Right)
    const wedgePairs = [
      [JUNCTION_ROUTES.branches.left, JUNCTION_ROUTES.branches.center],
      [JUNCTION_ROUTES.branches.center, JUNCTION_ROUTES.branches.right]
    ];

    for (const [brA, brB] of wedgePairs) {
      for (let s = 3.6; s <= 7.8; s += 1.0) {
        const a = sampleBranchAtDistance(brA, s);
        const b = sampleBranchAtDistance(brB, s);
        const mx = (a.x + b.x) * 0.5 + (rand() - 0.5) * 0.5;
        const mz = (a.z + b.z) * 0.5 + (rand() - 0.5) * 0.5;
        const depth = clearingDepth(mx, mz);
        if (addFern(mx, mz, 0.85 + rand() * 0.55, depth)) {
          if (rand() < 0.6) {
            addRock(mx + (rand() - 0.5) * 0.45, mz + (rand() - 0.5) * 0.45, 0.5 + rand() * 0.45);
          }
          addBush(mx, mz, 0.88 + rand() * 0.55, depth);
          if (rand() < 0.55) {
            addSapling(mx, mz, 0.58 + rand() * 0.45, 1.45);
          }
        }
      }

      for (let s = 6.2; s <= 31.0; s += 1.05) {
        const aEnd = brA.pts[brA.pts.length - 1];
        const bEnd = brB.pts[brB.pts.length - 1];
        const aTan = sampleBranchAtDistance(brA, brA.length);
        const bTan = sampleBranchAtDistance(brB, brB.length);
        const a = s <= brA.length
          ? sampleBranchAtDistance(brA, s)
          : { x: aEnd.x + aTan.tx * (s - brA.length), z: aEnd.z + aTan.tz * (s - brA.length), tx: aTan.tx, tz: aTan.tz };
        const b = s <= brB.length
          ? sampleBranchAtDistance(brB, s)
          : { x: bEnd.x + bTan.tx * (s - brB.length), z: bEnd.z + bTan.tz * (s - brB.length), tx: bTan.tx, tz: bTan.tz };

        const span = Math.hypot(b.x - a.x, b.z - a.z);
        const samplesAcross = Math.max(4, Math.floor(span / 1.1));

        for (let k = 1; k < samplesAcross; k++) {
          const frac = k / samplesAcross;
          const x = a.x + (b.x - a.x) * frac + (rand() - 0.5) * 0.85;
          const z = a.z + (b.z - a.z) * frac + (rand() - 0.5) * 0.85;
          const depth = clearingDepth(x, z);

          if (rand() < 0.74) {
            if (!addTree(x, z, 0.88 + rand() * 0.78, 1.85, rand() < 0.58) && rand() < 0.68) {
              addSapling(x, z, 0.55 + rand() * 0.65, 1.35);
            }
          } else if (rand() < 0.68) {
            addSapling(x, z, 0.55 + rand() * 0.65, 1.35);
          }

          if (rand() < 0.88) {
            addBush(x + (rand() - 0.5) * 0.5, z + (rand() - 0.5) * 0.5, 0.82 + rand() * 0.75, depth);
          }
          if (rand() < 0.92) {
            addFern(x + (rand() - 0.5) * 0.55, z + (rand() - 0.5) * 0.55, 0.72 + rand() * 0.78, depth);
          }
          if (rand() < 0.2) {
            addRock(x, z, 0.48 + rand() * 0.56);
          }
          if (rand() < 0.11) {
            const spineYaw = Math.atan2(a.tx + b.tx, a.tz + b.tz);
            addLog(x, z, spineYaw + Math.PI * 0.5 + (rand() - 0.5) * 0.45, 0.85 + rand() * 0.45);
          }
        }
      }
    }

    // 2. Crowded trail borders & outer flanks along all three pathways (including outer left & outer right forest walls)
    for (const br of BRANCH_LIST) {
      for (let s = 2.4; s <= br.length + 5.5; s += 1.05) {
        const endPt = br.pts[br.pts.length - 1];
        const endTan = sampleBranchAtDistance(br, br.length);
        const sample = s <= br.length
          ? sampleBranchAtDistance(br, s)
          : { x: endPt.x + endTan.tx * (s - br.length), z: endPt.z + endTan.tz * (s - br.length), tx: endTan.tx, tz: endTan.tz };
        const nx = -sample.tz;
        const nz = sample.tx;

        for (const side of [-1, 1]) {
          // Immediate lush border hugging path edge
          const edgeDist = br.width * 0.5 + 0.34 + rand() * 0.55;
          const fx = sample.x + nx * side * edgeDist;
          const fz = sample.z + nz * side * edgeDist;
          const depth = clearingDepth(fx, fz);
          if (addFern(fx, fz, 0.74 + rand() * 0.72, depth) && rand() < 0.55) {
            addFern(
              fx + nx * side * 0.45 + (rand() - 0.5) * 0.4,
              fz + nz * side * 0.45 + (rand() - 0.5) * 0.4,
              0.65 + rand() * 0.68,
              depth
            );
          }

          const bx = sample.x + nx * side * (edgeDist + 0.55);
          const bz = sample.z + nz * side * (edgeDist + 0.55);
          if (rand() < 0.85) {
            addBush(bx, bz, 0.84 + rand() * 0.68, clearingDepth(bx, bz));
          }

          // Close flanking saplings & low dark boughs framing each corridor tightly
          const sx = sample.x + nx * side * (br.width * 0.5 + 1.35 + rand() * 1.1);
          const sz = sample.z + nz * side * (br.width * 0.5 + 1.35 + rand() * 1.1);
          if (rand() < 0.66) {
            addSapling(sx, sz, 0.62 + rand() * 0.62, 1.35);
          }

          // Towering dark corridor trunks just outside the path edge
          const tx = sample.x + nx * side * (br.width * 0.5 + 2.15 + rand() * 1.4);
          const tz = sample.z + nz * side * (br.width * 0.5 + 2.15 + rand() * 1.4);
          if (rand() < 0.68) {
            addTree(tx, tz, 0.92 + rand() * 0.72, 2.0, rand() < 0.62);
          }

          if (rand() < 0.25) {
            addRock(fx, fz, 0.45 + rand() * 0.48);
          }

          // Deep outer flank forest wall on far left of Left branch & far right of Right branch
          const isOuterFlank = (br.id === 'left' && side === -1) || (br.id === 'right' && side === 1);
          if (isOuterFlank) {
            for (const belt of [4.2, 7.2, 10.8, 14.8, 18.8]) {
              const ox = sample.x + nx * side * (belt + (rand() - 0.5) * 1.8);
              const oz = sample.z + nz * side * (belt + (rand() - 0.5) * 1.8);
              const oDepth = clearingDepth(ox, oz);

              if (rand() < 0.76) {
                addTree(ox, oz, 0.88 + rand() * 0.85, 2.05, rand() < 0.52);
              }
              if (rand() < 0.65) {
                addSapling(ox + (rand() - 0.5) * 1.6, oz + (rand() - 0.5) * 1.6, 0.55 + rand() * 0.68, 1.45);
              }
              if (rand() < 0.82) {
                addBush(ox + (rand() - 0.5) * 1.4, oz + (rand() - 0.5) * 1.4, 0.85 + rand() * 0.78, oDepth);
              }
              if (rand() < 0.86) {
                addFern(ox + (rand() - 0.5) * 1.5, oz + (rand() - 0.5) * 1.5, 0.76 + rand() * 0.74, oDepth);
              }
              if (rand() < 0.14) {
                addLog(ox, oz, rand() * Math.PI, 0.8 + rand() * 0.5);
              }
            }
          }
        }
      }

      // 2b. Deep, dark enclosing forest corridor extending behind each pathway tip so every path vanishes into thick dark woods
      const tipPt = br.pts[br.pts.length - 1];
      const tipTan = sampleBranchAtDistance(br, br.length);
      const tipNx = -tipTan.tz;
      const tipNz = tipTan.tx;
      for (let ext = 1.5; ext <= 30.0; ext += 1.65) {
        const cx = tipPt.x + tipTan.tx * ext;
        const cz = tipPt.z + tipTan.tz * ext;
        const spreadLimit = ext < 5.5 ? 2.4 : 0.4;
        for (const offset of [-11.5, -7.8, -4.6, -2.5, 0, 2.5, 4.6, 7.8, 11.5]) {
          if (Math.abs(offset) < spreadLimit && ext < 5.5) continue;
          const px = cx + tipNx * offset + (rand() - 0.5) * 1.3;
          const pz = cz + tipNz * offset + (rand() - 0.5) * 1.3;
          const depth = Math.min(1, 0.58 + (ext / 30.0) * 0.42);

          if (rand() < 0.78) {
            addTree(px, pz, 0.96 + rand() * 0.85, 2.1, rand() < 0.65);
          }
          if (rand() < 0.72) {
            addSapling(px + (rand() - 0.5) * 1.3, pz + (rand() - 0.5) * 1.3, 0.62 + rand() * 0.7, 1.45);
          }
          if (rand() < 0.82) {
            addBush(px + (rand() - 0.5) * 1.2, pz + (rand() - 0.5) * 1.2, 0.9 + rand() * 0.8, depth);
          }
          if (rand() < 0.78) {
            addFern(px + (rand() - 0.5) * 1.2, pz + (rand() - 0.5) * 1.2, 0.8 + rand() * 0.75, depth);
          }
        }
      }
    }

    // 3. Clearing rim & incoming approach framing so the hub sits inside an intimate wooded bowl
    for (let a = 0; a < 30; a++) {
      const ang = (a / 30) * Math.PI * 2;
      const rad = JUNCTION_ROUTES.plazaDirtRadius + 0.55 + rand() * 1.5;
      const px = JUNCTION_X + Math.cos(ang) * rad;
      const pz = PLAZA_CENTER_Z + Math.sin(ang) * rad;
      const depth = clearingDepth(px, pz);
      if (addFern(px, pz, 0.78 + rand() * 0.65, depth)) {
        if (rand() < 0.82) {
          addBush(px, pz, 0.82 + rand() * 0.62, depth);
        }
        if (rand() < 0.45) {
          addSapling(px, pz, 0.58 + rand() * 0.45, 1.4);
        }
      }
    }

    for (let zOff = 2.5; zOff <= 18; zOff += 1.65) {
      const z = JUNCTION_Z + zOff;
      const cx = getTrailCenterX(z);
      const frac = (zOff - 2.5) / 15.5;
      const edgeHalf = 2.5 + frac * 7.8;
      for (const side of [-1, 1]) {
        const bx = cx + side * edgeHalf + (rand() - 0.5) * 0.9;
        const bz = z + (rand() - 0.5) * 0.9;
        const depth = clearingDepth(bx, bz);
        addBush(bx, bz, 0.8 + rand() * 0.6, depth);
        addFern(bx - side * 0.45, bz, 0.72 + rand() * 0.55, depth);
        if (rand() < 0.68) {
          addSapling(bx + side * 0.75, bz, 0.6 + rand() * 0.55, 1.45);
        }
        if (rand() < 0.6) {
          addTree(bx + side * 1.9, bz, 0.9 + rand() * 0.65, 2.2, rand() < 0.45);
        }
      }
    }

    // 4. Broad deep-background forest veil across the far junction horizon (z = JUNCTION_Z - 26 to -58)
    for (let i = 0; i < 85; i++) {
      const z = JUNCTION_Z - 26 - rand() * 32;
      const x = JUNCTION_X + (rand() - 0.5) * 76;
      addTree(x, z, 0.98 + rand() * 0.88, 2.25, rand() < 0.65);
      if (rand() < 0.6) {
        addSapling(x + (rand() - 0.5) * 2.0, z + (rand() - 0.5) * 2.0, 0.65 + rand() * 0.7, 1.6);
      }
    }

    // Build shared instanced meshes inside this.root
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
      color: 0xcbe0cb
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
      color: 0xd0e2d0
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

    const trunkGeo = new THREE.CylinderGeometry(0.14, 0.54, 26, 10);
    trunkGeo.translate(0, 13, 0);
    trunkGeo.computeBoundingSphere();
    const crownGeo = createCrossCardGeometry(3.6, 4.7, 6, 5.4, 25.4);
    crownGeo.computeBoundingSphere();

    // Lower-hanging dark fir boughs creating shadowed canopy tunnels over the 3 diverging paths
    const lowCrownGeo = createCrossCardGeometry(4.0, 5.2, 5, 2.5, 16);
    lowCrownGeo.computeBoundingSphere();

    const sapTrunkGeo = new THREE.CylinderGeometry(0.05, 0.14, 8, 6);
    sapTrunkGeo.translate(0, 4, 0);
    sapTrunkGeo.computeBoundingSphere();
    const sapCrownGeo = createCrossCardGeometry(1.9, 2.6, 4, 1.8, 7.6);
    sapCrownGeo.computeBoundingSphere();

    const bushGeo = createUnderstoryBushGeometry();
    const fernGeo = createFernClumpGeometry();
    const logGeo = new THREE.CylinderGeometry(0.22, 0.30, 4.4, 8);
    logGeo.rotateZ(Math.PI / 2);
    logGeo.computeBoundingSphere();
    const rockGeo = createBoulderGeometry();

    this._trackWetMat(barkMat, 0.44, 0xbfc7c4);
    this._trackWetMat(firMat, 0.42, 0xcadacb);
    this._trackWetMat(bushMat, 0.40, 0xb8d0bc);
    this._trackWetMat(fernMat, 0.38, 0xb8d0bc);
    this._trackWetMat(rockMat, 0.36, 0xbec8c6);

    this._disposables.push(
      barkMat, firMat, firDepthMat, bushMat, bushDepthMat, fernMat, rockMat,
      trunkGeo, crownGeo, lowCrownGeo, sapTrunkGeo, sapCrownGeo, bushGeo, fernGeo, logGeo, rockGeo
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
        d.scale.set(it.scale, it.scale * (0.94 + (i % 3) * 0.08), it.scale);
        d.updateMatrix();
        trunks.setMatrixAt(i, d.matrix);
        crowns.setMatrixAt(i, d.matrix);
        const darkMul = 1.0 - (it.depth || 0) * 0.42;
        col.setHSL(0.28 + (i % 5) * 0.015, 0.22, (0.56 + (i % 4) * 0.05) * darkMul);
        crowns.setColorAt(i, col);
      });
      trunks.instanceMatrix.needsUpdate = true;
      crowns.instanceMatrix.needsUpdate = true;
      crowns.instanceColor.needsUpdate = true;
      trunks.frustumCulled = false;
      crowns.frustumCulled = false;
      this.root.add(trunks, crowns);
    }

    if (lowCanopyItems.length > 0) {
      const lowCrowns = new THREE.InstancedMesh(lowCrownGeo, firMat, lowCanopyItems.length);
      lowCrowns.castShadow = true;
      lowCrowns.customDepthMaterial = firDepthMat;
      lowCanopyItems.forEach((it, i) => {
        const y = getTerrainHeight(it.x, it.z) - 0.25;
        d.position.set(it.x, y, it.z);
        d.rotation.set(0, it.rotY, 0);
        d.scale.set(it.scale, it.scale, it.scale);
        d.updateMatrix();
        lowCrowns.setMatrixAt(i, d.matrix);
        const darkMul = 1.0 - (it.depth || 0) * 0.45;
        col.setHSL(0.29 + (i % 4) * 0.014, 0.23, (0.48 + (i % 3) * 0.04) * darkMul);
        lowCrowns.setColorAt(i, col);
      });
      lowCrowns.instanceMatrix.needsUpdate = true;
      lowCrowns.instanceColor.needsUpdate = true;
      lowCrowns.frustumCulled = false;
      this.root.add(lowCrowns);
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
        const darkMul = 1.0 - (it.depth || 0) * 0.42;
        col.setHSL(0.28 + (i % 4) * 0.018, 0.24, (0.55 + (i % 3) * 0.06) * darkMul);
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
        const darkMul = 1.0 - (it.depth || 0) * 0.36;
        col.setHSL(0.27 + (i % 6) * 0.012, 0.24, (0.54 + (i % 5) * 0.06) * darkMul);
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
        const darkMul = 1.0 - (it.depth || 0) * 0.34;
        col.setHSL(0.26 + (i % 5) * 0.015, 0.24, (0.68 + (i % 4) * 0.06) * darkMul);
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
        const y = getTerrainHeight(it.x, it.z) + it.yOffset;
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
        col.setHSL(0.26, 0.08, 0.72 + (i % 4) * 0.06);
        rocks.setColorAt(i, col);
      });
      rocks.instanceMatrix.needsUpdate = true;
      rocks.instanceColor.needsUpdate = true;
      rocks.frustumCulled = false;
      this.root.add(rocks);
    }
  }

  setMood(mood) {
    const wet = Boolean(mood && mood.wetness);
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
    this.root.visible = Math.abs(playerZ - JUNCTION_Z) < 96;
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
