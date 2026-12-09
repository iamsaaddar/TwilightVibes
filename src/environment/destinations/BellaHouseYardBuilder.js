import { MOOD_PRESETS } from '../../config/moods.js';
import { SIMULATION_DEFAULTS } from '../../config/settings.js';
import { createCrossCardGeometry, getCrownTextures } from '../Vegetation.js';
import { createMergedBellaHouseGroup } from './BellaHouseAssets.js';
import {
  BELLA_HOUSE_ANCHOR,
  DRIVEWAY_GARAGE_Z,
  DRIVEWAY_MAX_X,
  DRIVEWAY_MIN_X,
  DRIVEWAY_STREET_Z,
  getBellaDrivewayHeight,
  getBellaTerrainHeight,
  getBellaTerrainMeshHeight,
  STREET_CURB_Z,
  STREET_Y,
  WALKWAY_END_Z,
  WALKWAY_HALF_W,
  WALKWAY_START_Z
} from './BellaHouseSpec.js';

const THREE = window.THREE;

function createSeededRandom(seed = 200801) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function smoothstep(x, min, max) {
  if (x <= min) return 0;
  if (x >= max) return 1;
  const t = (x - min) / (max - min);
  return t * t * (3 - 2 * t);
}

function createCrossTuftGeometry(width = 1.0, height = 0.8, cards = 3, tiltAngle = 0.14) {
  const pos = [];
  const nor = [];
  const uv = [];
  for (let i = 0; i < cards; i++) {
    const ang = (i / cards) * Math.PI + (i * 0.23);
    const p = new THREE.PlaneGeometry(width, height, 1, 1);
    p.translate(0, height * 0.44, 0);
    const arr = p.attributes.position;
    const cosT = Math.cos(tiltAngle);
    const sinT = Math.sin(tiltAngle);
    const cosA = Math.cos(ang);
    const sinA = Math.sin(ang);
    for (let k = 0; k < arr.count; k++) {
      const lx = arr.getX(k);
      const ly = arr.getY(k);
      const lz = arr.getZ(k);
      const ty = ly * cosT;
      const tz = ly * sinT + lz;
      arr.setXYZ(k, lx * cosA - tz * sinA, ty, lx * sinA + tz * cosA);
    }
    p.computeVertexNormals();
    const n = p.toNonIndexed();
    pos.push(...n.attributes.position.array);
    nor.push(...n.attributes.normal.array);
    uv.push(...n.attributes.uv.array);
    p.dispose();
    n.dispose();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.computeBoundingSphere();
  return geo;
}

function createLimbMeshGeometry(points, rStart, rEnd, radialSegs = 8) {
  const curve = new THREE.CatmullRomCurve3(points);
  const segs = Math.max(8, points.length * 4);
  const geo = new THREE.TubeGeometry(curve, segs, 1.0, radialSegs, false);
  const pos = geo.attributes.position;
  const center = new THREE.Vector3();
  const v = new THREE.Vector3();
  const ringStride = radialSegs + 1;

  for (let s = 0; s <= segs; s++) {
    const t = s / segs;
    curve.getPointAt(t, center);
    const r = THREE.MathUtils.lerp(rStart, rEnd, Math.pow(t, 0.85));
    for (let k = 0; k < ringStride; k++) {
      const idx = s * ringStride + k;
      v.fromBufferAttribute(pos, idx).sub(center);
      const flare = t < 0.14 ? 1.0 + Math.pow(1.0 - t / 0.14, 2) * 0.24 : 1.0;
      const organic = 1.0 + Math.sin(k * 2.1 + t * 8.0) * 0.06;
      v.multiplyScalar(r * flare * organic).add(center);
      pos.setXYZ(idx, v.x, v.y, v.z);
    }
  }
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Builds Bella's House (batched ~14 draw calls), front yard, wet Swan Street,
 * concrete walkway, right-side sunken driveway + mossy fieldstone retaining wall (side drop),
 * clipped boxwood hedges, both foreground autumn maples, fallen leaves,
 * autumn-rust trees, PNW conifer perimeter ring, and curved conifer horizon backdrop
 * into a local-space THREE.Group aligned at the end of LonelyRoadEnvironment.
 */
export function buildBellaHouseYardIntoGroup({
  yardRoot,
  textures,
  initialMood = SIMULATION_DEFAULTS.currentMood,
  disposables,
  localTextures,
  silhouetteMats,
  trackWetMat,
  injectWind
}) {
  const g = textures;
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  const windowEmissiveMats = [];
  let porchLight = null;
  let houseModelGroup = null;

  // 1. Batched House Model (~14 draw calls) + Warm Porch Light + Window Backings
  const sharedScene = g['bella-house-glb'];
  const fullBox = g['bella-house-fullbounds'];
  if (sharedScene) {
    houseModelGroup = createMergedBellaHouseGroup(
      sharedScene,
      fullBox,
      BELLA_HOUSE_ANCHOR,
      (mat) => {
        const mname = (mat.name || '').toLowerCase();
        if (mname.includes('glass')) {
          mat.emissive = new THREE.Color(0x4f3e26);
          mat.emissiveIntensity = 0.24;
          windowEmissiveMats.push(mat);
        } else {
          trackWetMat(mat, Math.max(0.24, mat.roughness * 0.56), mat.color ? mat.color.getHex() : 0xffffff);
        }
      },
      disposables
    );
    yardRoot.add(houseModelGroup);
  }

  // 1b. Bella's Pickup Truck parked straight in the right-side sunken driveway
  const truckScene = g['bella-truck-glb'];
  if (truckScene) {
    const truck = truckScene.clone(true);
    const truckZ = 10.4;
    const truckX = 3.55;
    const drivewayY = getBellaDrivewayHeight(truckZ);

    truck.position.set(truckX, drivewayY, truckZ);
    truck.rotation.y = Math.PI; // Face toward garage/house

    const tBox = new THREE.Box3().setFromObject(truck);
    const tSize = new THREE.Vector3();
    tBox.getSize(tSize);
    const maxDim = Math.max(tSize.x, tSize.y, tSize.z);
    if (maxDim > 0.1 && (maxDim > 15 || maxDim < 1.5)) {
      const targetSize = 5.2; // length of pickup truck in meters
      const scaleFactor = targetSize / maxDim;
      truck.scale.setScalar(scaleFactor);
      truck.updateMatrixWorld(true);
    }

    // Re-evaluate bounding box after scaling and snap bottom wheels to driveway height
    const freshBox = new THREE.Box3().setFromObject(truck);
    truck.position.y += (drivewayY - freshBox.min.y);

    yardRoot.add(truck);
  }

  porchLight = new THREE.PointLight(0xffcb8c, 0.42, 8.5, 1.8);
  porchLight.position.set(0.0, 2.55, 2.05);
  yardRoot.add(porchLight);

  const backMat = new THREE.MeshBasicMaterial({ color: 0x161a18 });
  const warmWindowMat = new THREE.MeshBasicMaterial({ color: 0x2d261a });
  const bayBackGeo = new THREE.BoxGeometry(2.1, 1.35, 0.25);
  const upperBackGeo = new THREE.BoxGeometry(2.6, 1.25, 0.2);
  const doorBackGeo = new THREE.BoxGeometry(1.85, 2.1, 0.2);

  const bayBack = new THREE.Mesh(bayBackGeo, warmWindowMat);
  bayBack.position.set(-3.12, 2.25, 2.30);
  const upperBack = new THREE.Mesh(upperBackGeo, backMat);
  upperBack.position.set(-0.02, 5.15, 2.12);
  const doorBack = new THREE.Mesh(doorBackGeo, warmWindowMat);
  doorBack.position.set(0.0, 2.05, 0.28);

  yardRoot.add(bayBack, upperBack, doorBack);
  disposables.push(backMat, warmWindowMat, bayBackGeo, upperBackGeo, doorBackGeo);

  // 2. Patchy Forks Lawn & Yard Apron (tucks seamlessly beneath outer Lonely Road terrain at perimeter)
  const sizeX = 52;
  const sizeZ = 38.6;
  const segsX = 96;
  const segsZ = 76;
  const zMin = -25.8;
  const zMax = zMin + sizeZ; // +12.8 (just inside front curb & Swan Street)

  const lawnPos = [];
  const lawnUvs = [];
  const lawnCols = [];
  const lawnIdx = [];

  for (let iz = 0; iz <= segsZ; iz++) {
    const tz = iz / segsZ;
    const wz = zMin + (zMax - zMin) * tz;

    for (let ix = 0; ix <= segsX; ix++) {
      const tx = ix / segsX;
      const wx = (tx - 0.5) * sizeX;
      let wy = getBellaTerrainMeshHeight(wx, wz);

      // Gentle outer perimeter tuck under LonelyRoad's dark forest floor so transition has zero hard seam
      const outerEdgeDip = Math.max(
        smoothstep(Math.abs(wx), 19.5, 25.5),
        smoothstep(-wz, 18.0, 25.5)
      );
      wy -= outerEdgeDip * 0.24;

      lawnPos.push(wx, wy, wz);
      lawnUvs.push(wx * 0.28, wz * 0.28);

      const patch = Math.sin(wx * 0.42 + wz * 0.31) * Math.cos(wx * 0.67 - wz * 0.44);
      const wornClover = Math.exp(-((wx + 2.6) ** 2 + (wz - 8.0) ** 2) / 14.0);
      const underTreeLeft = Math.exp(-((wx + 4.95) ** 2 + (wz - 10.25) ** 2) / 3.8);
      const underTreeRight = Math.exp(-((wx - 1.44) ** 2 + (wz - 9.35) ** 2) / 3.1);
      const mulchFront =
        smoothstep(wz, 2.2, 2.8) * (1.0 - smoothstep(wz, 4.4, 5.4)) *
        (1.0 - smoothstep(Math.abs(wx), 2.5, 3.6)) *
        smoothstep(Math.abs(wx), 0.58, 0.92);
      const rightMulchBed =
        smoothstep(wx, DRIVEWAY_MAX_X - 0.1, DRIVEWAY_MAX_X + 0.35) *
        (1.0 - smoothstep(wx, DRIVEWAY_MAX_X + 2.1, DRIVEWAY_MAX_X + 3.0)) *
        smoothstep(wz, 2.0, 2.8) * (1.0 - smoothstep(wz, 9.8, 11.4));
      const inStreet = smoothstep(wz, STREET_CURB_Z - 0.05, STREET_CURB_Z + 0.45);
      const deepWoods = Math.max(
        smoothstep(Math.abs(wx), 10.5, 22.0),
        smoothstep(-wz, 6.5, 19.0)
      );

      let cr = 0.62 + patch * 0.07;
      let cg = 0.69 + patch * 0.08;
      let cb = 0.44 + patch * 0.04;

      cr = THREE.MathUtils.lerp(cr, 0.44, wornClover * 0.45);
      cg = THREE.MathUtils.lerp(cg, 0.45, wornClover * 0.42);
      cb = THREE.MathUtils.lerp(cb, 0.31, wornClover * 0.45);

      const rootShade = Math.max(underTreeLeft, underTreeRight, mulchFront, rightMulchBed);
      cr = THREE.MathUtils.lerp(cr, 0.24, rootShade * 0.72);
      cg = THREE.MathUtils.lerp(cg, 0.23, rootShade * 0.70);
      cb = THREE.MathUtils.lerp(cb, 0.18, rootShade * 0.72);

      cr = THREE.MathUtils.lerp(cr, 0.18, deepWoods * 0.75);
      cg = THREE.MathUtils.lerp(cg, 0.26, deepWoods * 0.72);
      cb = THREE.MathUtils.lerp(cb, 0.19, deepWoods * 0.72);

      cr = THREE.MathUtils.lerp(cr, 0.16, inStreet * 0.82);
      cg = THREE.MathUtils.lerp(cg, 0.17, inStreet * 0.82);
      cb = THREE.MathUtils.lerp(cb, 0.17, inStreet * 0.82);

      lawnCols.push(cr, cg, cb);

      if (iz > 0 && ix > 0) {
        const row = segsX + 1;
        const a = (iz - 1) * row + (ix - 1);
        const b = a + 1;
        const c = iz * row + (ix - 1);
        const dIdx = c + 1;
        lawnIdx.push(a, c, b, b, c, dIdx);
      }
    }
  }

  const lawnGeo = new THREE.BufferGeometry();
  lawnGeo.setAttribute('position', new THREE.Float32BufferAttribute(lawnPos, 3));
  lawnGeo.setAttribute('uv', new THREE.Float32BufferAttribute(lawnUvs, 2));
  lawnGeo.setAttribute('color', new THREE.Float32BufferAttribute(lawnCols, 3));
  lawnGeo.setIndex(lawnIdx);
  lawnGeo.computeVertexNormals();
  lawnGeo.computeBoundingSphere();

  const lawnMat = new THREE.MeshStandardMaterial({
    map: g['bella-lawn-map'],
    normalMap: g['bella-lawn-nor'],
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughness: 0.90,
    metalness: 0.02,
    vertexColors: true,
    color: 0xffffff
  });
  const lawnMesh = new THREE.Mesh(lawnGeo, lawnMat);
  lawnMesh.receiveShadow = true;
  lawnMesh.frustumCulled = false;
  yardRoot.add(lawnMesh);
  trackWetMat(lawnMat, 0.44, 0xd4dcd2);
  disposables.push(lawnGeo, lawnMat);

  // 3. Foreground Wet Swan Street Asphalt (hz = +12.25 .. +24.45) meeting Lonely Road mouth flush at STREET_Y
  const roadTex = g['bella-road-map'].clone();
  roadTex.needsUpdate = true;
  roadTex.repeat.set(9.0, 2.4);
  const roadNor = g['bella-road-nor'].clone();
  roadNor.needsUpdate = true;
  roadNor.repeat.set(9.0, 2.4);
  const roadRough = g['bella-road-rough'].clone();
  roadRough.needsUpdate = true;
  roadRough.repeat.set(6.0, 2.0);
  localTextures.push(roadTex, roadNor, roadRough);

  const streetGeo = new THREE.PlaneGeometry(54, 12.2, 44, 14);
  streetGeo.rotateX(-Math.PI * 0.5);
  const rPos = streetGeo.attributes.position;
  for (let i = 0; i < rPos.count; i++) {
    const wx = rPos.getX(i);
    const wz = rPos.getZ(i) + 18.35; // +12.25 .. +24.45
    rPos.setZ(i, wz);
    const gutter = Math.sin(THREE.MathUtils.clamp((wz - 12.25) / 1.1, 0, 1) * Math.PI) * -0.022;
    const crown = smoothstep(wz, 13.5, 18.5) * (1.0 - smoothstep(wz, 21.8, 24.35)) * 0.036;
    const southEdgeFlush = 1.0 - smoothstep(wz, 22.8, 24.45);
    const outerSideDip = smoothstep(Math.abs(wx), 22.0, 27.0) * 0.08;
    rPos.setY(i, STREET_Y + gutter + crown + Math.sin(wx * 0.3) * 0.006 * southEdgeFlush - outerSideDip);
  }
  streetGeo.computeVertexNormals();
  const streetMat = new THREE.MeshStandardMaterial({
    map: roadTex,
    normalMap: roadNor,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: roadRough,
    roughness: 0.48,
    metalness: 0.05,
    color: 0xa4a9ab
  });
  const streetMesh = new THREE.Mesh(streetGeo, streetMat);
  streetMesh.receiveShadow = true;
  yardRoot.add(streetMesh);
  trackWetMat(streetMat, 0.24, 0x899094);
  disposables.push(streetGeo, streetMat);

  // 4. Concrete Front Walkway & Yard Curbs
  const concMap = g['bella-concrete-map'].clone();
  concMap.needsUpdate = true;
  concMap.repeat.set(1, 5);
  localTextures.push(concMap);

  const concreteMat = new THREE.MeshStandardMaterial({
    map: concMap,
    roughness: 0.78,
    metalness: 0.03,
    color: 0xb7bcb4
  });
  trackWetMat(concreteMat, 0.34, 0x959c97);
  disposables.push(concreteMat);

  const walkLen = WALKWAY_START_Z - WALKWAY_END_Z;
  const walkGeo = new THREE.BoxGeometry(WALKWAY_HALF_W * 2, 0.09, walkLen);
  const walkMesh = new THREE.Mesh(walkGeo, concreteMat);
  walkMesh.position.set(0.0, 0.0, (WALKWAY_START_Z + WALKWAY_END_Z) * 0.5);
  walkMesh.receiveShadow = true;
  yardRoot.add(walkMesh);
  disposables.push(walkGeo);

  const leftCurbLen = (DRIVEWAY_MIN_X - 0.08) - (-18.0);
  const leftCurbGeo = new THREE.BoxGeometry(leftCurbLen, 0.25, 0.22);
  const leftCurb = new THREE.Mesh(leftCurbGeo, concreteMat);
  leftCurb.position.set((-18.0 + (DRIVEWAY_MIN_X - 0.08)) * 0.5, -0.09, STREET_CURB_Z);
  leftCurb.receiveShadow = true;
  leftCurb.castShadow = true;

  const rightCurbLen = 18.0 - (DRIVEWAY_MAX_X + 0.06);
  const rightCurbGeo = new THREE.BoxGeometry(rightCurbLen, 0.28, 0.22);
  const rightCurb = new THREE.Mesh(rightCurbGeo, concreteMat);
  rightCurb.position.set(((DRIVEWAY_MAX_X + 0.06) + 18.0) * 0.5, -0.05, STREET_CURB_Z);
  rightCurb.receiveShadow = true;
  rightCurb.castShadow = true;

  yardRoot.add(leftCurb, rightCurb);
  disposables.push(leftCurbGeo, rightCurbGeo);

  const meterGeo = new THREE.BoxGeometry(0.40, 0.04, 0.40);
  const meterMat = new THREE.MeshStandardMaterial({ color: 0x8d8e84, roughness: 0.85 });
  const meterMesh = new THREE.Mesh(meterGeo, meterMat);
  meterMesh.position.set(-2.22, getBellaTerrainHeight(-2.22, 10.65) + 0.015, 10.65);
  meterMesh.receiveShadow = true;
  yardRoot.add(meterMesh);
  disposables.push(meterGeo, meterMat);

  // 5. Right Side Drop: Sunken Sloped Driveway + Cheek Curb + Mossy Fieldstone Retaining Wall
  const dW = DRIVEWAY_MAX_X - DRIVEWAY_MIN_X;
  const dLen = DRIVEWAY_STREET_Z - DRIVEWAY_GARAGE_Z;
  const driveGeo = new THREE.PlaneGeometry(dW, dLen, 4, 18);
  driveGeo.rotateX(-Math.PI * 0.5);
  const dPos = driveGeo.attributes.position;
  const dUvs = driveGeo.attributes.uv;
  for (let i = 0; i < dPos.count; i++) {
    const lx = dPos.getX(i);
    const lz = dPos.getZ(i);
    const wx = (DRIVEWAY_MIN_X + DRIVEWAY_MAX_X) * 0.5 + lx;
    const wz = (DRIVEWAY_GARAGE_Z + DRIVEWAY_STREET_Z) * 0.5 + lz;
    const wy = getBellaDrivewayHeight(wz) + 0.012;
    dPos.setXYZ(i, wx, wy, wz);
    dUvs.setXY(i, (wx - DRIVEWAY_MIN_X) * 0.55, (wz - DRIVEWAY_GARAGE_Z) * 0.32);
  }
  driveGeo.computeVertexNormals();

  const driveTex = g['bella-road-map'].clone();
  driveTex.needsUpdate = true;
  driveTex.repeat.set(1, 1);
  const driveRough = g['bella-road-rough'].clone();
  driveRough.needsUpdate = true;
  driveRough.repeat.set(1, 1);
  localTextures.push(driveTex, driveRough);

  const driveMat = new THREE.MeshStandardMaterial({
    map: driveTex,
    normalMap: g['bella-road-nor'],
    normalScale: new THREE.Vector2(0.75, 0.75),
    roughnessMap: driveRough,
    roughness: 0.42,
    metalness: 0.06,
    color: 0x9ea5a8
  });
  const driveMesh = new THREE.Mesh(driveGeo, driveMat);
  driveMesh.receiveShadow = true;
  yardRoot.add(driveMesh);
  trackWetMat(driveMat, 0.19, 0x858d91);
  disposables.push(driveGeo, driveMat);

  const leftCheekGeo = new THREE.BoxGeometry(0.18, 0.92, dLen - 0.5);
  const leftCheek = new THREE.Mesh(leftCheekGeo, concreteMat);
  leftCheek.position.set(DRIVEWAY_MIN_X - 0.05, -0.35, (DRIVEWAY_GARAGE_Z + DRIVEWAY_STREET_Z) * 0.5 - 0.15);
  leftCheek.receiveShadow = true;
  leftCheek.castShadow = true;
  yardRoot.add(leftCheek);
  disposables.push(leftCheekGeo);

  const wallMap = g['bella-wall-map'].clone();
  wallMap.needsUpdate = true;
  wallMap.repeat.set(4.5, 1.0);
  const wallNor = g['bella-wall-nor'].clone();
  wallNor.needsUpdate = true;
  wallNor.repeat.set(4.5, 1.0);
  localTextures.push(wallMap, wallNor);

  const wallMat = new THREE.MeshStandardMaterial({
    map: wallMap,
    normalMap: wallNor,
    normalScale: new THREE.Vector2(1.4, 1.4),
    roughness: 0.92,
    metalness: 0.03,
    color: 0xb6beb4
  });
  trackWetMat(wallMat, 0.48, 0x95a096);
  disposables.push(wallMat);

  const wallLen = 9.5;
  const wallGeo = new THREE.BoxGeometry(0.38, 1.08, wallLen, 1, 2, 16);
  const wPos = wallGeo.attributes.position;
  for (let i = 0; i < wPos.count; i++) {
    const ly = wPos.getY(i);
    const lz = wPos.getZ(i);
    const wz = 7.05 + lz;
    const driveY = getBellaDrivewayHeight(wz);
    const topY = getBellaTerrainHeight(DRIVEWAY_MAX_X + 0.55, wz) + 0.06;
    const normY = (ly + 0.54) / 1.08;
    wPos.setY(i, driveY - 0.12 + (topY - (driveY - 0.12)) * normY);
    wPos.setX(i, wPos.getX(i) + Math.sin(wz * 2.4 + normY * 3.1) * 0.025);
  }
  wallGeo.computeVertexNormals();
  const stoneWall = new THREE.Mesh(wallGeo, wallMat);
  stoneWall.position.set(DRIVEWAY_MAX_X + 0.16, 0, 7.05);
  stoneWall.castShadow = true;
  stoneWall.receiveShadow = true;
  yardRoot.add(stoneWall);
  disposables.push(wallGeo);

  // 6. Clipped Boxwood Hedges & Soft Leafy Shrubbery
  const randHedge = createSeededRandom(33409);
  const boxTex = g['bella-boxwood-map'].clone();
  boxTex.needsUpdate = true;
  boxTex.repeat.set(2.2, 1.2);
  localTextures.push(boxTex);

  const boxMat = new THREE.MeshStandardMaterial({
    map: boxTex,
    roughness: 0.84,
    metalness: 0.02,
    color: 0xa2b693
  });
  trackWetMat(boxMat, 0.44, 0x8ea682);
  disposables.push(boxMat);

  const hedgeDefs = [
    { x: -1.92, z: 3.74, w: 1.98, h: 0.82, d: 0.66, r: 0.01 },
    { x: -1.16, z: 4.58, w: 0.64, h: 0.68, d: 1.18, r: 0.03 },
    { x: 1.38, z: 3.82, w: 1.24, h: 0.88, d: 0.86, r: -0.02 },
    { x: 6.45, z: 3.90, w: 1.45, h: 0.86, d: 1.05, r: 0.10 },
    { x: 13.8, z: -0.6, w: 12.5, h: 1.25, d: 1.2, r: 0.04 }
  ];

  hedgeDefs.forEach((hd) => {
    const geo = new THREE.BoxGeometry(hd.w, hd.h, hd.d, 5, 3, 4);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i);
      const py = pos.getY(i);
      const pz = pos.getZ(i);
      const topFactor = smoothstep(py, 0.0, hd.h * 0.5);
      const bevel = 1.0 - topFactor * 0.06;
      const wob = Math.sin(px * 7.2 + py * 5.8 + pz * 6.5) * 0.028;
      pos.setXYZ(i, px * bevel + wob, py + wob * 0.4, pz * bevel + wob);
    }
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, boxMat);
    const groundY = getBellaTerrainHeight(hd.x, hd.z);
    mesh.position.set(hd.x, groundY + hd.h * 0.48 - 0.02, hd.z);
    mesh.rotation.y = hd.r;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    yardRoot.add(mesh);
    disposables.push(geo);
  });

  const bushCardGeo = createCrossTuftGeometry(0.95, 0.85, 3, 0.22);
  const bushCardMat = new THREE.MeshStandardMaterial({
    map: g['meadow-shrub-map'] || g['fir-map'],
    alphaTest: 0.36,
    side: THREE.DoubleSide,
    roughness: 0.82,
    metalness: 0.02,
    color: 0x99b18a
  });
  trackWetMat(bushCardMat, 0.42, 0x829c76);
  injectWind(bushCardMat, 0.9, 0.045);

  const cardItems = [];
  hedgeDefs.slice(0, 4).forEach((hd) => {
    const count = Math.round(hd.w * hd.d * 10);
    for (let i = 0; i < count; i++) {
      cardItems.push({
        x: hd.x + (randHedge() - 0.5) * hd.w * 1.02,
        yOff: randHedge() * 0.65 * hd.h,
        z: hd.z + (randHedge() - 0.5) * hd.d * 1.02,
        s: 0.36 + randHedge() * 0.26,
        ry: randHedge() * Math.PI * 2
      });
    }
  });
  for (let i = 0; i < 24; i++) {
    cardItems.push({
      x: -7.6 - randHedge() * 5.2,
      yOff: 0.0,
      z: -1.5 + randHedge() * 5.0,
      s: 0.85 + randHedge() * 0.8,
      ry: randHedge() * Math.PI * 2
    });
  }

  const bushMesh = new THREE.InstancedMesh(bushCardGeo, bushCardMat, cardItems.length);
  cardItems.forEach((it, idx) => {
    const gy = getBellaTerrainHeight(it.x, it.z);
    dummy.position.set(it.x, gy + it.yOff - 0.04, it.z);
    dummy.rotation.set(0, it.ry, 0);
    dummy.scale.setScalar(it.s);
    dummy.updateMatrix();
    bushMesh.setMatrixAt(idx, dummy.matrix);
    col.setHSL(0.26 + (idx % 5) * 0.012, 0.26, 0.34 + (idx % 4) * 0.045);
    bushMesh.setColorAt(idx, col);
  });
  bushMesh.instanceMatrix.needsUpdate = true;
  bushMesh.instanceColor.needsUpdate = true;
  bushMesh.castShadow = true;
  bushMesh.receiveShadow = true;
  yardRoot.add(bushMesh);
  disposables.push(bushCardGeo, bushCardMat);

  // 7. Two Hero Front Bigleaf Maple Trees (framing the facade)
  const randMaple = createSeededRandom(200811);
  const mapleBarkMat = new THREE.MeshStandardMaterial({
    map: g['bark-map'],
    normalMap: g['bark-nor'],
    roughnessMap: g['bark-rough'],
    roughness: 0.94,
    metalness: 0.01,
    color: 0x767c68
  });
  trackWetMat(mapleBarkMat, 0.45, 0x5c6452);
  disposables.push(mapleBarkMat);

  const limbs = [
    {
      pts: [
        new THREE.Vector3(-4.95, -0.15, 10.25),
        new THREE.Vector3(-4.92, 1.85, 10.22),
        new THREE.Vector3(-4.90, 4.10, 10.14),
        new THREE.Vector3(-4.72, 6.45, 9.95),
        new THREE.Vector3(-4.45, 8.95, 9.65)
      ],
      r0: 0.40,
      r1: 0.16
    },
    {
      pts: [
        new THREE.Vector3(-4.85, 4.35, 10.12),
        new THREE.Vector3(-3.60, 5.55, 9.72),
        new THREE.Vector3(-2.15, 6.45, 9.20),
        new THREE.Vector3(-0.75, 7.05, 8.65)
      ],
      r0: 0.18,
      r1: 0.04
    },
    {
      pts: [
        new THREE.Vector3(-4.90, 3.85, 10.15),
        new THREE.Vector3(-6.05, 5.15, 10.30),
        new THREE.Vector3(-7.45, 6.35, 10.45)
      ],
      r0: 0.19,
      r1: 0.045
    },
    {
      pts: [
        new THREE.Vector3(-4.92, 3.15, 10.18),
        new THREE.Vector3(-5.85, 3.70, 10.70),
        new THREE.Vector3(-6.75, 4.05, 11.15)
      ],
      r0: 0.11,
      r1: 0.03
    },
    {
      pts: [
        new THREE.Vector3(1.44, -0.15, 9.35),
        new THREE.Vector3(1.42, 1.35, 9.38),
        new THREE.Vector3(1.36, 2.55, 9.38)
      ],
      r0: 0.30,
      r1: 0.22
    },
    {
      pts: [
        new THREE.Vector3(1.36, 2.40, 9.38),
        new THREE.Vector3(0.96, 3.90, 9.48),
        new THREE.Vector3(0.58, 5.65, 9.52),
        new THREE.Vector3(0.18, 7.65, 9.45),
        new THREE.Vector3(-0.15, 9.25, 9.35)
      ],
      r0: 0.18,
      r1: 0.04
    },
    {
      pts: [
        new THREE.Vector3(0.88, 4.35, 9.48),
        new THREE.Vector3(0.08, 4.78, 9.35),
        new THREE.Vector3(-0.62, 5.15, 9.15)
      ],
      r0: 0.075,
      r1: 0.02
    },
    {
      pts: [
        new THREE.Vector3(1.38, 2.42, 9.38),
        new THREE.Vector3(1.75, 4.10, 9.24),
        new THREE.Vector3(2.24, 6.05, 9.02),
        new THREE.Vector3(2.85, 8.20, 8.75),
        new THREE.Vector3(3.35, 9.65, 8.55)
      ],
      r0: 0.19,
      r1: 0.042
    },
    {
      pts: [
        new THREE.Vector3(1.78, 4.25, 9.24),
        new THREE.Vector3(2.65, 4.72, 9.45),
        new THREE.Vector3(3.55, 5.15, 9.65)
      ],
      r0: 0.07,
      r1: 0.02
    }
  ];

  limbs.forEach((limb) => {
    const baseGroundY = getBellaTerrainHeight(limb.pts[0].x, limb.pts[0].z);
    const pts = limb.pts.map((p, idx) =>
      idx === 0 ? new THREE.Vector3(p.x, p.y + baseGroundY, p.z) : p
    );
    const geo = createLimbMeshGeometry(pts, limb.r0, limb.r1, 8);
    const mesh = new THREE.Mesh(geo, mapleBarkMat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    yardRoot.add(mesh);
    disposables.push(geo);
  });

  const signGeo = new THREE.PlaneGeometry(0.24, 0.18);
  const signMat = new THREE.MeshStandardMaterial({ color: 0xdcdad2, roughness: 0.72 });
  const signMesh = new THREE.Mesh(signGeo, signMat);
  signMesh.position.set(1.40, getBellaTerrainHeight(1.44, 9.35) + 1.48, 9.64);
  signMesh.rotation.y = -0.05;
  yardRoot.add(signMesh);
  disposables.push(signGeo, signMat);

  const mapleMat = new THREE.MeshStandardMaterial({
    map: g['bella-maple-map'],
    alphaMap: g['bella-maple-alpha'],
    alphaTest: 0.24,
    side: THREE.DoubleSide,
    roughness: 0.74,
    metalness: 0.02,
    color: 0xffffff
  });
  trackWetMat(mapleMat, 0.36, 0xe8e8dc);
  injectWind(mapleMat, 1.35, 0.115);

  const mapleClusterGeo = createCrossTuftGeometry(1.75, 1.48, 3, 0.25);
  const canopyClusters = [];

  const leftZones = [
    { cx: -5.4, cy: 5.2, cz: 10.2, rx: 2.8, ry: 1.6, rz: 2.2, count: 24, tint: 'mixed' },
    { cx: -3.2, cy: 6.4, cz: 9.6, rx: 2.5, ry: 1.3, rz: 1.8, count: 20, tint: 'gold' },
    { cx: -1.4, cy: 6.9, cz: 9.0, rx: 1.6, ry: 0.9, rz: 1.3, count: 12, tint: 'gold' },
    { cx: -6.4, cy: 4.1, cz: 10.9, rx: 1.4, ry: 0.85, rz: 1.1, count: 10, tint: 'olive' }
  ];
  leftZones.forEach((z) => {
    for (let i = 0; i < z.count; i++) {
      canopyClusters.push({
        x: z.cx + (randMaple() - 0.5) * z.rx * 2,
        y: z.cy + (randMaple() - 0.5) * z.ry * 2,
        z: z.cz + (randMaple() - 0.5) * z.rz * 2,
        s: 0.88 + randMaple() * 0.65,
        ry: randMaple() * Math.PI * 2,
        rx: (randMaple() - 0.5) * 0.38,
        tint: z.tint
      });
    }
  });

  const rightForkSprays = [
    { cx: 1.1, cy: 4.85, cz: 9.35, rx: 1.45, ry: 0.65, rz: 0.9, count: 9, tint: 'gold' },
    { cx: 2.9, cy: 5.15, cz: 9.45, rx: 1.1, ry: 0.55, rz: 0.75, count: 7, tint: 'gold' },
    { cx: 0.1, cy: 7.45, cz: 9.30, rx: 1.8, ry: 1.1, rz: 1.3, count: 14, tint: 'gold' },
    { cx: 2.8, cy: 7.85, cz: 8.85, rx: 1.9, ry: 1.2, rz: 1.4, count: 15, tint: 'mixed' }
  ];
  rightForkSprays.forEach((z) => {
    for (let i = 0; i < z.count; i++) {
      canopyClusters.push({
        x: z.cx + (randMaple() - 0.5) * z.rx * 2,
        y: z.cy + (randMaple() - 0.5) * z.ry * 2,
        z: z.cz + (randMaple() - 0.5) * z.rz * 2,
        s: 0.66 + randMaple() * 0.50,
        ry: randMaple() * Math.PI * 2,
        rx: (randMaple() - 0.5) * 0.35,
        tint: z.tint
      });
    }
  });

  const mapleInst = new THREE.InstancedMesh(mapleClusterGeo, mapleMat, canopyClusters.length);
  mapleInst.castShadow = true;
  mapleInst.receiveShadow = true;
  canopyClusters.forEach((it, idx) => {
    dummy.position.set(it.x, it.y, it.z);
    dummy.rotation.set(it.rx, it.ry, 0);
    dummy.scale.setScalar(it.s);
    dummy.updateMatrix();
    mapleInst.setMatrixAt(idx, dummy.matrix);
    if (it.tint === 'gold') {
      col.setHSL(0.12 + (idx % 4) * 0.015, 0.72, 0.56 + (idx % 3) * 0.05);
    } else if (it.tint === 'olive') {
      col.setHSL(0.20 + (idx % 3) * 0.02, 0.45, 0.44 + (idx % 3) * 0.04);
    } else {
      col.setHSL(0.15 + (idx % 5) * 0.018, 0.58, 0.50 + (idx % 3) * 0.05);
    }
    mapleInst.setColorAt(idx, col);
  });
  mapleInst.instanceMatrix.needsUpdate = true;
  mapleInst.instanceColor.needsUpdate = true;
  mapleInst.frustumCulled = false;
  yardRoot.add(mapleInst);
  disposables.push(mapleClusterGeo, mapleMat);

  // 8. Scattered Fallen Yellow Maple Leaves Across Lawn, Curb & Wet Swan Street
  const randLeaves = createSeededRandom(55194);
  const leafGeo = new THREE.PlaneGeometry(0.16, 0.16);
  leafGeo.rotateX(-Math.PI * 0.5);
  const leafMat = new THREE.MeshStandardMaterial({
    map: g['bella-fallen-leaf-map'],
    alphaTest: 0.4,
    transparent: true,
    roughness: 0.56,
    metalness: 0.02,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    color: 0xffffff
  });
  trackWetMat(leafMat, 0.24, 0xd8d8cc);

  const leaves = [];
  for (let i = 0; i < 210; i++) {
    const lx = -7.8 + randLeaves() * 14.5;
    const lz = 4.2 + randLeaves() * 8.0;
    if (Math.abs(lx) < WALKWAY_HALF_W + 0.05 && randLeaves() < 0.75) continue;
    if (lx > DRIVEWAY_MIN_X - 0.1 && lx < DRIVEWAY_MAX_X + 0.1 && randLeaves() < 0.8) continue;
    leaves.push({ x: lx, z: lz, s: 0.75 + randLeaves() * 0.65, r: randLeaves() * Math.PI * 2 });
  }
  for (let i = 0; i < 190; i++) {
    const lx = -9.5 + randLeaves() * 19.0;
    const lz = STREET_CURB_Z + 0.18 + randLeaves() * 4.6;
    leaves.push({ x: lx, z: lz, s: 0.7 + randLeaves() * 0.6, r: randLeaves() * Math.PI * 2 });
  }
  for (let i = 0; i < 42; i++) {
    const onDrive = randLeaves() < 0.65;
    const lx = onDrive
      ? DRIVEWAY_MIN_X + 0.25 + randLeaves() * (DRIVEWAY_MAX_X - DRIVEWAY_MIN_X - 0.5)
      : (randLeaves() - 0.5) * (WALKWAY_HALF_W * 1.7);
    const lz = 4.0 + randLeaves() * 8.0;
    leaves.push({ x: lx, z: lz, s: 0.68 + randLeaves() * 0.48, r: randLeaves() * Math.PI * 2 });
  }

  const leafInst = new THREE.InstancedMesh(leafGeo, leafMat, leaves.length);
  leafInst.receiveShadow = true;
  leaves.forEach((it, idx) => {
    const gy = getBellaTerrainHeight(it.x, it.z) + 0.014;
    dummy.position.set(it.x, gy, it.z);
    dummy.rotation.set(0, it.r, 0);
    dummy.scale.setScalar(it.s);
    dummy.updateMatrix();
    leafInst.setMatrixAt(idx, dummy.matrix);
    col.setHSL(0.11 + (idx % 5) * 0.015, 0.78, 0.54 + (idx % 4) * 0.05);
    leafInst.setColorAt(idx, col);
  });
  leafInst.instanceMatrix.needsUpdate = true;
  leafInst.instanceColor.needsUpdate = true;
  leafInst.frustumCulled = false;
  yardRoot.add(leafInst);
  disposables.push(leafGeo, leafMat);

  // 9. Autumn-Rust Mid-Ground Trees, PNW Conifer Perimeter Ring & Continuous Curved Forest Backdrop
  const randWoods = createSeededRandom(78312);
  const woodsBarkMat = new THREE.MeshStandardMaterial({
    map: g['bark-map'],
    normalMap: g['bark-nor'],
    roughnessMap: g['bark-rough'],
    roughness: 0.94,
    metalness: 0.0
  });
  trackWetMat(woodsBarkMat, 0.48, 0x9da5a2);

  const rustTreePositions = [
    { x: 9.2, z: -6.8, s: 1.05 },
    { x: 13.8, z: -4.2, s: 1.15 },
    { x: 17.5, z: -9.5, s: 1.28 },
    { x: 6.2, z: -9.8, s: 1.12 },
    { x: -11.4, z: -6.4, s: 1.02 }
  ];
  const rustTrunkGeo = new THREE.CylinderGeometry(0.14, 0.34, 9.2, 6);
  rustTrunkGeo.translate(0, 4.6, 0);
  const rustCrownGeo = createCrossTuftGeometry(5.6, 6.2, 3, 0.24);
  rustCrownGeo.translate(0, 6.5, 0);
  const rustMat = new THREE.MeshStandardMaterial({
    map: g['bella-rust-map'],
    alphaMap: g['bella-rust-alpha'],
    alphaTest: 0.26,
    side: THREE.DoubleSide,
    roughness: 0.80,
    metalness: 0.02,
    color: 0xffffff
  });
  trackWetMat(rustMat, 0.44, 0xdfd8cf);

  const rustTrunks = new THREE.InstancedMesh(rustTrunkGeo, woodsBarkMat, rustTreePositions.length);
  const rustCrowns = new THREE.InstancedMesh(rustCrownGeo, rustMat, rustTreePositions.length);
  rustTreePositions.forEach((p, idx) => {
    const gy = getBellaTerrainHeight(p.x, p.z) - 0.15;
    dummy.position.set(p.x, gy, p.z);
    dummy.rotation.set(0, idx * 1.1, 0);
    dummy.scale.setScalar(p.s);
    dummy.updateMatrix();
    rustTrunks.setMatrixAt(idx, dummy.matrix);
    rustCrowns.setMatrixAt(idx, dummy.matrix);
    col.setHSL(0.065 + (idx % 3) * 0.015, 0.48, 0.48 + (idx % 3) * 0.06);
    rustCrowns.setColorAt(idx, col);
  });
  rustTrunks.instanceMatrix.needsUpdate = true;
  rustCrowns.instanceMatrix.needsUpdate = true;
  rustCrowns.instanceColor.needsUpdate = true;
  rustCrowns.frustumCulled = false;
  yardRoot.add(rustTrunks, rustCrowns);

  const coniferItems = [];
  for (let i = 0; i < 68; i++) {
    const ang = (i / 68) * Math.PI * 2;
    // Keep the incoming south road mouth cleanly open while enclosing left, rear, and right perimeter
    if (Math.sin(ang) > 0.46 && Math.abs(Math.cos(ang)) < 0.72) continue;
    const rx = 14.5 + Math.abs(Math.cos(ang)) * 6.0 + randWoods() * 8.5;
    const rz = 13.5 + (Math.sin(ang) < 0 ? 5.2 : 2.2) + randWoods() * 7.5;
    const wx = Math.cos(ang) * rx;
    const wz = Math.sin(ang) * rz - 1.5;
    if (wz > -5.5 && wz < 12.5 && Math.abs(wx) < 11.2) continue;
    if (wz > 20.5 && Math.abs(wx) < 7.2) continue;
    coniferItems.push({ x: wx, z: wz, scale: 0.78 + randWoods() * 0.58, ry: randWoods() * Math.PI * 2 });
  }

  // Deep staggered 3D fir groves along both empty left & right outer flanks of the yard and Swan Street
  for (const side of [-1, 1]) {
    for (let row = 0; row < 2; row++) {
      const steps = 11;
      for (let k = 0; k < steps; k++) {
        const zBase = -3.0 + (k / (steps - 1)) * 27.5;
        const wz = zBase + (randWoods() - 0.5) * 1.8;
        const wx = side * (16.5 + row * 5.8 + (randWoods() - 0.5) * 2.4);
        // Keep Swan Street roadway/curb band clear when within street width
        if (wz > 11.5 && wz < 24.8 && Math.abs(wx) < 18.2) continue;
        coniferItems.push({
          x: wx,
          z: wz,
          scale: 0.86 + row * 0.16 + randWoods() * 0.44,
          ry: randWoods() * Math.PI * 2
        });
      }
    }
  }

  const crownTex = getCrownTextures(g);
  const firTrunkGeo = new THREE.CylinderGeometry(0.16, 0.38, 22, 6);
  firTrunkGeo.translate(0, 11, 0);
  const firCrownGeo = createCrossCardGeometry(4.2, 4.8, 7, 2.4, 21.8);
  const firMat = new THREE.MeshStandardMaterial({
    map: crownTex.map,
    alphaMap: crownTex.alpha,
    alphaTest: 0.25,
    side: THREE.DoubleSide,
    vertexColors: true,
    roughness: 0.85,
    metalness: 0.02,
    color: 0xc2d5c4
  });
  trackWetMat(firMat, 0.44, 0xb0c8b4);

  const firTrunks = new THREE.InstancedMesh(firTrunkGeo, woodsBarkMat, coniferItems.length);
  const firCrowns = new THREE.InstancedMesh(firCrownGeo, firMat, coniferItems.length);
  coniferItems.forEach((it, idx) => {
    const gy = getBellaTerrainHeight(it.x, it.z) - 0.2;
    dummy.position.set(it.x, gy, it.z);
    dummy.rotation.set(0, it.ry, 0);
    dummy.scale.setScalar(it.scale);
    dummy.updateMatrix();
    firTrunks.setMatrixAt(idx, dummy.matrix);
    firCrowns.setMatrixAt(idx, dummy.matrix);
    col.setHSL(0.28 + (idx % 4) * 0.012, 0.20, 0.34 + (idx % 4) * 0.045);
    firCrowns.setColorAt(idx, col);
  });
  firTrunks.instanceMatrix.needsUpdate = true;
  firCrowns.instanceMatrix.needsUpdate = true;
  firCrowns.instanceColor.needsUpdate = true;
  firTrunks.frustumCulled = false;
  firCrowns.frustumCulled = false;
  yardRoot.add(firTrunks, firCrowns);

  // Continuous curved horizon conifer backdrop sealing rear & side flanks behind house
  const moodCfg = MOOD_PRESETS[initialMood] || MOOD_PRESETS.twilight;
  const silMat = new THREE.MeshBasicMaterial({
    map: crownTex.map,
    alphaMap: crownTex.alpha,
    alphaTest: 0.16,
    side: THREE.DoubleSide,
    color: new THREE.Color(0x3b4d46).lerp(new THREE.Color(moodCfg.fog), 0.45),
    transparent: false,
    fog: true
  });
  silMat.userData = { baseHex: 0x3b4d46, fogBlend: 0.45 };
  silhouetteMats.push(silMat);

  const segs = 40;
  const silPos = [];
  const silUvs = [];
  const silIdx = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const theta = THREE.MathUtils.lerp(-Math.PI * 1.28, Math.PI * 0.28, t);
    const wx = Math.cos(theta) * 28.0;
    const wz = Math.sin(theta) * 24.5 - 2.0;
    const wy = getBellaTerrainHeight(wx, wz) - 2.0;
    silPos.push(wx, wy, wz);
    silPos.push(wx, wy + 25.0, wz);
    silUvs.push(t * 9.0, 0, t * 9.0, 1);
    if (i > 0) {
      const a = (i - 1) * 2;
      silIdx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const silGeo = new THREE.BufferGeometry();
  silGeo.setAttribute('position', new THREE.Float32BufferAttribute(silPos, 3));
  silGeo.setAttribute('uv', new THREE.Float32BufferAttribute(silUvs, 2));
  silGeo.setIndex(silIdx);
  silGeo.computeBoundingSphere();
  const silMesh = new THREE.Mesh(silGeo, silMat);
  silMesh.frustumCulled = false;
  yardRoot.add(silMesh);

  // Lightweight 2-layer dark shadow forest & mountain ridge static backdrop sealing rear & empty side flanks
  const createShadowForestBackdropTex = () => {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, size, size);

    const wallGrad = ctx.createLinearGradient(0, size * 0.24, 0, size);
    wallGrad.addColorStop(0.0, 'rgba(10, 19, 20, 0.0)');
    wallGrad.addColorStop(0.24, 'rgba(9, 17, 19, 0.72)');
    wallGrad.addColorStop(0.50, 'rgba(6, 13, 15, 0.94)');
    wallGrad.addColorStop(1.0, 'rgba(4, 9, 11, 1.0)');
    ctx.fillStyle = wallGrad;
    ctx.fillRect(0, size * 0.24, size, size * 0.76);

    const pines = [
      { cx: 22, top: 46, w: 94 },
      { cx: 78, top: 20, w: 108 },
      { cx: 136, top: 58, w: 92 },
      { cx: 194, top: 16, w: 114 },
      { cx: 256, top: 44, w: 100 },
      { cx: 314, top: 24, w: 106 },
      { cx: 374, top: 52, w: 94 },
      { cx: 432, top: 18, w: 110 },
      { cx: 488, top: 40, w: 96 }
    ];
    for (const tr of pines) {
      for (const ox of [0, -size, size]) {
        const cx = tr.cx + ox;
        ctx.fillStyle = 'rgba(5, 11, 13, 0.95)';
        ctx.fillRect(cx - 5, tr.top + 22, 10, size - tr.top - 22);
        const tiers = 10;
        for (let k = 0; k < tiers; k++) {
          const frac = k / (tiers - 1);
          const yTop = tr.top + frac * (size - tr.top - 32);
          const tierH = 44 + frac * 26;
          const halfW = (0.24 + frac * 0.76) * tr.w * 0.65;
          ctx.fillStyle = `rgba(7, 15, 17, ${(0.76 + frac * 0.22).toFixed(2)})`;
          ctx.beginPath();
          ctx.moveTo(cx, yTop);
          ctx.lineTo(cx - halfW, yTop + tierH);
          ctx.lineTo(cx + halfW, yTop + tierH);
          ctx.closePath();
          ctx.fill();
        }
      }
    }

    ctx.globalCompositeOperation = 'destination-in';
    const fade = ctx.createLinearGradient(0, 0, 0, size);
    fade.addColorStop(0.0, 'rgba(255,255,255,0)');
    fade.addColorStop(0.12, 'rgba(255,255,255,0.82)');
    fade.addColorStop(0.32, 'rgba(255,255,255,1)');
    fade.addColorStop(1.0, 'rgba(255,255,255,1)');
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, size, size);
    ctx.globalCompositeOperation = 'source-over';

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  };

  const createShadowMountainBackdropTex = () => {
    const w = 512;
    const h = 256;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, w, h);

    const drawRidge = (baseFrac, ampFrac, phase, fillStyle, seedMul) => {
      ctx.beginPath();
      ctx.moveTo(0, h);
      const steps = 64;
      for (let i = 0; i <= steps; i++) {
        const u = i / steps;
        const a = u * Math.PI * 2;
        const n =
          Math.sin(a * 2.0 + phase) * 0.50 +
          Math.sin(a * 5.0 - phase * 1.3) * 0.28 +
          Math.sin(a * 9.0 + seedMul) * 0.14 +
          Math.sin(a * 17.0 - seedMul) * 0.08;
        const py = h * (baseFrac - Math.abs(n) * ampFrac);
        ctx.lineTo(u * w, py);
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fillStyle = fillStyle;
      ctx.fill();
    };

    const farGrad = ctx.createLinearGradient(0, h * 0.14, 0, h);
    farGrad.addColorStop(0.0, 'rgba(24, 38, 40, 0.85)');
    farGrad.addColorStop(0.55, 'rgba(15, 25, 27, 0.94)');
    farGrad.addColorStop(1.0, 'rgba(8, 14, 16, 1.0)');
    drawRidge(0.46, 0.30, 0.4, farGrad, 1.7);

    const nearGrad = ctx.createLinearGradient(0, h * 0.34, 0, h);
    nearGrad.addColorStop(0.0, 'rgba(13, 22, 24, 0.94)');
    nearGrad.addColorStop(0.6, 'rgba(7, 13, 15, 0.99)');
    nearGrad.addColorStop(1.0, 'rgba(4, 9, 11, 1.0)');
    drawRidge(0.62, 0.24, 2.2, nearGrad, 3.1);

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  };

  const shadowForestTex = createShadowForestBackdropTex();
  const shadowMountainTex = createShadowMountainBackdropTex();
  localTextures.push(shadowForestTex, shadowMountainTex);

  const fogColorInitial = new THREE.Color(moodCfg.fog);
  const forestBackdropMat = new THREE.MeshBasicMaterial({
    map: shadowForestTex,
    transparent: true,
    opacity: 0.97,
    depthWrite: false,
    side: THREE.DoubleSide,
    color: new THREE.Color(0xffffff).lerp(fogColorInitial, 0.24),
    fog: true
  });
  forestBackdropMat.userData = { baseHex: 0xffffff, fogBlend: 0.24 };
  silhouetteMats.push(forestBackdropMat);

  const mountainBackdropMat = new THREE.MeshBasicMaterial({
    map: shadowMountainTex,
    transparent: true,
    opacity: 0.94,
    depthWrite: false,
    side: THREE.DoubleSide,
    color: new THREE.Color(0xffffff).lerp(fogColorInitial, 0.45),
    fog: true
  });
  mountainBackdropMat.userData = { baseHex: 0xffffff, fogBlend: 0.45 };
  silhouetteMats.push(mountainBackdropMat);

  const buildArcBackdropGeo = (rx, rz, height, uvRepeat, thetaStart, thetaEnd, arcSegs = 48) => {
    const pos = [];
    const uv = [];
    const idx = [];
    for (let i = 0; i <= arcSegs; i++) {
      const t = i / arcSegs;
      const theta = THREE.MathUtils.lerp(thetaStart, thetaEnd, t);
      const wx = Math.cos(theta) * rx;
      const wz = Math.sin(theta) * rz - 1.5;
      const edgeRise = Math.max(0, (Math.hypot(wx, wz) - 22.0) * 0.08);
      const wy = Math.min(getBellaTerrainHeight(wx, wz), 1.4) + edgeRise - 3.2;
      pos.push(wx, wy, wz, wx, wy + height, wz);
      uv.push(t * uvRepeat, 0, t * uvRepeat, 1);
      if (i > 0) {
        const a = (i - 1) * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeBoundingSphere();
    return geo;
  };

  // Distant shadow mountain ridge behind the rear forest silhouette
  const mountainBackdropGeo = buildArcBackdropGeo(44.5, 40.5, 36.0, 4.0, -Math.PI * 1.12, Math.PI * 0.12, 48);
  const mountainBackdropMesh = new THREE.Mesh(mountainBackdropGeo, mountainBackdropMat);
  mountainBackdropMesh.frustumCulled = false;
  mountainBackdropMesh.renderOrder = -2;
  yardRoot.add(mountainBackdropMesh);

  // Forest dark shadow ring behind the rear trees (stops cleanly at rear-flanks so no 2D triangles cross Swan Street)
  const forestBackdropGeo = buildArcBackdropGeo(32.5, 29.0, 27.0, 7.0, -Math.PI * 1.04, Math.PI * 0.04, 44);
  const forestBackdropMesh = new THREE.Mesh(forestBackdropGeo, forestBackdropMat);
  forestBackdropMesh.frustumCulled = false;
  forestBackdropMesh.renderOrder = -1;
  yardRoot.add(forestBackdropMesh);

  // Outer organic fir-needle shadow screens tucked behind the 3D side conifer groves on both left & right flanks
  const sidePos = [];
  const sideUvs = [];
  const sideIdx = [];
  let sideVertOffset = 0;
  const sideSegs = 14;
  for (const side of [-1, 1]) {
    for (let i = 0; i <= sideSegs; i++) {
      const t = i / sideSegs;
      const wz = THREE.MathUtils.lerp(1.5, 25.0, t);
      const wx = side * THREE.MathUtils.lerp(33.2, 28.5, t * t);
      const wy = Math.min(getBellaTerrainHeight(wx, wz), 1.4) - 2.6;
      sidePos.push(wx, wy, wz, wx, wy + 25.5, wz);
      sideUvs.push(t * 4.5, 0, t * 4.5, 1);
      if (i > 0) {
        const a = sideVertOffset + (i - 1) * 2;
        sideIdx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    sideVertOffset += (sideSegs + 1) * 2;
  }
  const sideBackdropGeo = new THREE.BufferGeometry();
  sideBackdropGeo.setAttribute('position', new THREE.Float32BufferAttribute(sidePos, 3));
  sideBackdropGeo.setAttribute('uv', new THREE.Float32BufferAttribute(sideUvs, 2));
  sideBackdropGeo.setIndex(sideIdx);
  sideBackdropGeo.computeBoundingSphere();
  const sideBackdropMesh = new THREE.Mesh(sideBackdropGeo, silMat);
  sideBackdropMesh.frustumCulled = false;
  yardRoot.add(sideBackdropMesh);

  disposables.push(
    woodsBarkMat,
    rustTrunkGeo,
    rustCrownGeo,
    rustMat,
    firTrunkGeo,
    firCrownGeo,
    firMat,
    silMat,
    silGeo,
    forestBackdropMat,
    forestBackdropGeo,
    mountainBackdropMat,
    mountainBackdropGeo,
    sideBackdropGeo
  );

  return {
    houseModelGroup,
    porchLight,
    windowEmissiveMats
  };
}
