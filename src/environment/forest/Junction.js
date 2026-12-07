import { SIMULATION_DEFAULTS } from '../../config/settings.js';
import { getTerrainHeight } from '../Terrain.js';
import { getTrailCenterX } from '../Trails.js';
import { createCrossCardGeometry } from '../Vegetation.js';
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

    // 3. Three clear diverging trail pathways (Left, Center, Right)
    for (const br of BRANCH_LIST) {
      const startS = 1.8;
      const visualLen = br.length - startS;
      const segs = 46;
      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        const s = startS + t * visualLen;
        const sample = sampleBranchAtDistance(br, s);
        const endFade = s > br.length - 3.0
          ? 1.0 - ((s - (br.length - 3.0)) / 3.0) * 0.55
          : 1.0;
        const halfW = br.width * 0.5 * endFade;
        const nx = -sample.tz;
        const nz = sample.tx;

        const lx = sample.x + nx * halfW;
        const lz = sample.z + nz * halfW;
        const ly = getTerrainHeight(lx, lz) + 0.062;

        const rx = sample.x - nx * halfW;
        const rz = sample.z - nz * halfW;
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
    const saplingItems = [];
    const bushItems = [];
    const fernItems = [];
    const logItems = [];
    const rockItems = [];

    const hasNearbyTree = (x, z, minSepSq) => {
      for (let i = 0; i < treeItems.length; i++) {
        const dx = treeItems[i].x - x;
        const dz = treeItems[i].z - z;
        if (dx * dx + dz * dz < minSepSq) return true;
      }
      return false;
    };

    const hasNearbySapling = (x, z, minSepSq) => {
      for (let i = 0; i < saplingItems.length; i++) {
        const dx = saplingItems[i].x - x;
        const dz = saplingItems[i].z - z;
        if (dx * dx + dz * dz < minSepSq) return true;
      }
      return false;
    };

    // 1. Two wooded separator wedges between (Left <-> Center) and (Center <-> Right)
    // All items are clearance-checked against every path so the 3 trails remain completely clear.
    const wedgePairs = [
      [JUNCTION_ROUTES.branches.left, JUNCTION_ROUTES.branches.center],
      [JUNCTION_ROUTES.branches.center, JUNCTION_ROUTES.branches.right]
    ];

    for (const [brA, brB] of wedgePairs) {
      // Split nose boulders + ferns where the wedge first emerges from the clearing
      for (let s = 3.8; s <= 7.5; s += 1.2) {
        const a = sampleBranchAtDistance(brA, s);
        const b = sampleBranchAtDistance(brB, s);
        const mx = (a.x + b.x) * 0.5 + (rand() - 0.5) * 0.45;
        const mz = (a.z + b.z) * 0.5 + (rand() - 0.5) * 0.45;
        const clear = minClearanceFromJunctionPaths(mx, mz);
        if (clear >= 0.35) {
          fernItems.push({ x: mx, z: mz, scale: 0.78 + rand() * 0.5, rotY: rand() * Math.PI * 2 });
          if (rand() < 0.55) {
            rockItems.push({
              x: mx + (rand() - 0.5) * 0.4,
              z: mz + (rand() - 0.5) * 0.4,
              scale: 0.5 + rand() * 0.4,
              rotY: rand() * Math.PI * 2
            });
          }
          if (clear >= 0.75) {
            bushItems.push({ x: mx, z: mz, scale: 0.8 + rand() * 0.45, rotY: rand() * Math.PI * 2 });
          }
        }
      }

      // Rich forested wedge island deeper between adjacent trails
      for (let s = 7.0; s <= 26.5; s += 1.35) {
        const a = sampleBranchAtDistance(brA, Math.min(s, brA.length));
        const b = sampleBranchAtDistance(brB, Math.min(s, brB.length));
        const span = Math.hypot(b.x - a.x, b.z - a.z);
        const samplesAcross = Math.max(3, Math.floor(span / 1.45));

        for (let k = 1; k < samplesAcross; k++) {
          const frac = k / samplesAcross;
          const x = a.x + (b.x - a.x) * frac + (rand() - 0.5) * 0.9;
          const z = a.z + (b.z - a.z) * frac + (rand() - 0.5) * 0.9;
          const clear = minClearanceFromJunctionPaths(x, z);
          if (clear < 0.25) continue;

          if (clear >= 2.25 && !hasNearbyTree(x, z, 2.5 * 2.5) && rand() < 0.52) {
            treeItems.push({
              x,
              z,
              scale: 0.78 + rand() * 0.65,
              rotY: rand() * Math.PI * 2
            });
          } else if (clear >= 1.35 && !hasNearbySapling(x, z, 1.8 * 1.8) && rand() < 0.48) {
            saplingItems.push({
              x,
              z,
              scale: 0.6 + rand() * 0.55,
              rotY: rand() * Math.PI * 2
            });
          }

          if (clear >= 0.72 && rand() < 0.76) {
            bushItems.push({
              x: x + (rand() - 0.5) * 0.45,
              z: z + (rand() - 0.5) * 0.45,
              scale: 0.75 + rand() * 0.65,
              rotY: rand() * Math.PI * 2
            });
          }

          if (clear >= 0.28 && rand() < 0.82) {
            fernItems.push({
              x: x + (rand() - 0.5) * 0.5,
              z: z + (rand() - 0.5) * 0.5,
              scale: 0.65 + rand() * 0.68,
              rotY: rand() * Math.PI * 2
            });
          }

          if (clear >= 0.42 && rand() < 0.18) {
            rockItems.push({
              x,
              z,
              scale: 0.48 + rand() * 0.52,
              rotY: rand() * Math.PI * 2
            });
          }

          // Fallen logs tucked lengthwise inside the separator island (never poking into trails)
          if (clear >= 2.1 && rand() < 0.08) {
            const spineYaw = Math.atan2(a.tx + b.tx, a.tz + b.tz);
            logItems.push({
              x,
              z,
              yOffset: 0.2,
              rotX: 0.03,
              rotY: spineYaw + Math.PI * 0.5 + (rand() - 0.5) * 0.4,
              rotZ: 0.05,
              sx: 0.8 + rand() * 0.35,
              sy: 0.85,
              sz: 0.85
            });
          }
        }
      }
    }

    // 2. Trail border greenery along all three pathways + outer corridor trees on far outer flanks
    for (const br of BRANCH_LIST) {
      for (let s = 3.0; s <= br.length - 1.5; s += 1.45) {
        const sample = sampleBranchAtDistance(br, s);
        const nx = -sample.tz;
        const nz = sample.tx;
        for (const side of [-1, 1]) {
          const edgeDist = br.width * 0.5 + 0.55 + rand() * 0.7;
          const fx = sample.x + nx * side * edgeDist;
          const fz = sample.z + nz * side * edgeDist;
          if (minClearanceFromJunctionPaths(fx, fz) >= 0.28) {
            fernItems.push({
              x: fx,
              z: fz,
              scale: 0.65 + rand() * 0.65,
              rotY: rand() * Math.PI * 2
            });
          }

          const bx = sample.x + nx * side * (edgeDist + 0.65);
          const bz = sample.z + nz * side * (edgeDist + 0.65);
          if (minClearanceFromJunctionPaths(bx, bz) >= 0.72 && rand() < 0.72) {
            bushItems.push({
              x: bx,
              z: bz,
              scale: 0.75 + rand() * 0.55,
              rotY: rand() * Math.PI * 2
            });
          }

          if (rand() < 0.22 && minClearanceFromJunctionPaths(fx, fz) >= 0.38) {
            rockItems.push({
              x: fx,
              z: fz,
              scale: 0.45 + rand() * 0.42,
              rotY: rand() * Math.PI * 2
            });
          }
        }
      }
    }

    // 3. Clearing rim & approach framing so the entrance flares naturally out of the forest
    for (let a = 0; a < 22; a++) {
      const ang = (a / 22) * Math.PI * 2;
      const rad = JUNCTION_ROUTES.plazaDirtRadius + 0.7 + rand() * 1.4;
      const px = JUNCTION_X + Math.cos(ang) * rad;
      const pz = PLAZA_CENTER_Z + Math.sin(ang) * rad;
      const clear = minClearanceFromJunctionPaths(px, pz);
      if (clear >= 0.35) {
        fernItems.push({ x: px, z: pz, scale: 0.75 + rand() * 0.55, rotY: rand() * Math.PI * 2 });
        if (clear >= 0.8 && rand() < 0.65) {
          bushItems.push({ x: px, z: pz, scale: 0.8 + rand() * 0.5, rotY: rand() * Math.PI * 2 });
        }
      }
    }

    for (let zOff = 3; zOff <= 16; zOff += 2.2) {
      const z = JUNCTION_Z + zOff;
      const cx = getTrailCenterX(z);
      const frac = (zOff - 3) / 13;
      const edgeHalf = 2.8 + frac * 7.5;
      for (const side of [-1, 1]) {
        const bx = cx + side * edgeHalf + (rand() - 0.5) * 0.9;
        const bz = z + (rand() - 0.5) * 0.9;
        const clear = minClearanceFromJunctionPaths(bx, bz);
        if (clear >= 0.75) {
          bushItems.push({ x: bx, z: bz, scale: 0.75 + rand() * 0.5, rotY: rand() * Math.PI * 2 });
        }
        if (clear >= 1.45 && rand() < 0.6) {
          saplingItems.push({ x: bx + side * 0.8, z: bz, scale: 0.65 + rand() * 0.4, rotY: rand() * Math.PI * 2 });
        }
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
    const logGeo = new THREE.CylinderGeometry(0.22, 0.30, 4.4, 8);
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
        col.setHSL(0.26, 0.08, 0.76 + (i % 4) * 0.06);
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
    this.root.visible = Math.abs(playerZ - JUNCTION_Z) < 88;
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
