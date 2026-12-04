const THREE = window.THREE;

export const FIR_ARCHETYPES = [
  {
    name: 'tall_spire',
    seed: 101,
    height: 26.5,
    baseRadius: 0.48,
    topRadius: 0.09,
    trunkLeanX: 0.22,
    trunkLeanZ: -0.14,
    crownStart: 5.2,
    crownEnd: 25.8,
    whorls: 11,
    baseSpread: 4.3,
    taper: 0.56,
    droop: 0.34
  },
  {
    name: 'wide_mature',
    seed: 217,
    height: 24.8,
    baseRadius: 0.54,
    topRadius: 0.11,
    trunkLeanX: -0.18,
    trunkLeanZ: 0.2,
    crownStart: 4.6,
    crownEnd: 24.2,
    whorls: 10,
    baseSpread: 4.8,
    taper: 0.46,
    droop: 0.42
  },
  {
    name: 'leaning_oldgrowth',
    seed: 331,
    height: 27.2,
    baseRadius: 0.56,
    topRadius: 0.1,
    trunkLeanX: 0.34,
    trunkLeanZ: 0.18,
    crownStart: 5.8,
    crownEnd: 26.5,
    whorls: 11,
    baseSpread: 4.5,
    taper: 0.52,
    droop: 0.38
  },
  {
    name: 'dense_mid',
    seed: 449,
    height: 23.4,
    baseRadius: 0.44,
    topRadius: 0.09,
    trunkLeanX: -0.14,
    trunkLeanZ: -0.22,
    crownStart: 4.2,
    crownEnd: 22.9,
    whorls: 10,
    baseSpread: 4.2,
    taper: 0.48,
    droop: 0.36
  }
];

function createRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function appendGeometry(target, geom, colorFn = null) {
  const nonIndexed = geom.index ? geom.toNonIndexed() : geom;
  const posAttr = nonIndexed.attributes.position;
  const norAttr = nonIndexed.attributes.normal;
  const uvAttr = nonIndexed.attributes.uv;

  const pArr = posAttr.array;
  const nArr = norAttr ? norAttr.array : null;
  const uArr = uvAttr ? uvAttr.array : null;

  for (let i = 0; i < posAttr.count; i++) {
    const px = pArr[i * 3];
    const py = pArr[i * 3 + 1];
    const pz = pArr[i * 3 + 2];
    target.pos.push(px, py, pz);

    if (nArr) {
      target.nor.push(nArr[i * 3], nArr[i * 3 + 1], nArr[i * 3 + 2]);
    } else {
      target.nor.push(0, 1, 0);
    }

    if (uArr) {
      target.uv.push(uArr[i * 2], uArr[i * 2 + 1]);
    } else {
      target.uv.push(0, 0);
    }

    if (target.col) {
      if (colorFn) {
        const c = colorFn(px, py, pz, i);
        target.col.push(c[0], c[1], c[2]);
      } else {
        target.col.push(1, 1, 1);
      }
    }
  }

  if (nonIndexed !== geom) {
    nonIndexed.dispose();
  }
}

function flipPlaneUvs(plane, flipU, flipV) {
  const uv = plane.attributes.uv;
  const arr = uv.array;
  for (let i = 0; i < arr.length; i += 2) {
    if (flipU) arr[i] = 1 - arr[i];
    if (flipV) arr[i + 1] = 1 - arr[i + 1];
  }
}

function buildCurvedTrunkGeometry(arch) {
  const segsY = 10;
  const radialSegs = 8;
  const target = { pos: [], nor: [], uv: [], col: null };

  const ringPoints = [];
  for (let iy = 0; iy <= segsY; iy++) {
    const t = iy / segsY;
    const y = t * arch.height;
    const cx = Math.sin(t * Math.PI * 0.85) * arch.trunkLeanX + (t * t) * arch.trunkLeanX * 0.45;
    const cz = Math.sin(t * Math.PI * 0.9) * arch.trunkLeanZ + (t * t) * arch.trunkLeanZ * 0.4;

    // Slight basal root buttress flare near ground
    const buttress = Math.exp(-t * 14.0) * 0.18;
    const radius = THREE.MathUtils.lerp(arch.baseRadius, arch.topRadius, Math.pow(t, 0.88)) + buttress;
    ringPoints.push({ x: cx, y, z: cz, r: radius, t });
  }

  for (let iy = 0; iy < segsY; iy++) {
    const a = ringPoints[iy];
    const b = ringPoints[iy + 1];
    for (let ir = 0; ir < radialSegs; ir++) {
      const ang0 = (ir / radialSegs) * Math.PI * 2;
      const ang1 = ((ir + 1) / radialSegs) * Math.PI * 2;

      const c0 = Math.cos(ang0), s0 = Math.sin(ang0);
      const c1 = Math.cos(ang1), s1 = Math.sin(ang1);

      const v00 = [a.x + c0 * a.r, a.y, a.z + s0 * a.r];
      const v10 = [a.x + c1 * a.r, a.y, a.z + s1 * a.r];
      const v01 = [b.x + c0 * b.r, b.y, b.z + s0 * b.r];
      const v11 = [b.x + c1 * b.r, b.y, b.z + s1 * b.r];

      const u0 = ir / radialSegs;
      const u1 = (ir + 1) / radialSegs;
      const va = a.t * 4.0;
      const vb = b.t * 4.0;

      // Tri 1: v00 -> v01 -> v10
      target.pos.push(...v00, ...v01, ...v10);
      target.nor.push(c0, 0, s0, c0, 0, s0, c1, 0, s1);
      target.uv.push(u0, va, u0, vb, u1, va);

      // Tri 2: v10 -> v01 -> v11
      target.pos.push(...v10, ...v01, ...v11);
      target.nor.push(c1, 0, s1, c0, 0, s0, c1, 0, s1);
      target.uv.push(u1, va, u0, vb, u1, vb);
    }
  }

  return { target, ringPoints };
}

function getTrunkCenterAtY(ringPoints, y, height) {
  const t = THREE.MathUtils.clamp(y / Math.max(0.01, height), 0, 1);
  const fIdx = t * (ringPoints.length - 1);
  const i0 = Math.floor(fIdx);
  const i1 = Math.min(ringPoints.length - 1, i0 + 1);
  const frac = fIdx - i0;
  return {
    x: THREE.MathUtils.lerp(ringPoints[i0].x, ringPoints[i1].x, frac),
    z: THREE.MathUtils.lerp(ringPoints[i0].z, ringPoints[i1].z, frac),
    r: THREE.MathUtils.lerp(ringPoints[i0].r, ringPoints[i1].r, frac)
  };
}

function addBranchCylinder(woodTarget, start, end, rStart, rEnd) {
  const dir = new THREE.Vector3().subVectors(end, start);
  const len = dir.length();
  if (len < 0.05) return;

  const cyl = new THREE.CylinderGeometry(rEnd, rStart, len, 5, 1);
  cyl.translate(0, len * 0.5, 0);

  const up = new THREE.Vector3(0, 1, 0);
  const quat = new THREE.Quaternion().setFromUnitVectors(up, dir.clone().normalize());
  const mat = new THREE.Matrix4().compose(start, quat, new THREE.Vector3(1, 1, 1));
  cyl.applyMatrix4(mat);
  cyl.computeVertexNormals();

  appendGeometry(woodTarget, cyl);
  cyl.dispose();
}

function addBoughCardCluster(foliageTarget, origin, dirVec, boughLength, cardWidth, rng, tierT, isUmbrella = false) {
  const up = new THREE.Vector3(0, 1, 0);
  const right = new THREE.Vector3().crossVectors(up, dirVec);
  if (right.lengthSq() < 1e-4) right.set(1, 0, 0);
  right.normalize();
  const boughUp = new THREE.Vector3().crossVectors(dirVec, right).normalize();

  const cardCount = isUmbrella ? 2 : 3;
  for (let c = 0; c < cardCount; c++) {
    const w = cardWidth * (0.82 + rng() * 0.36);
    const h = boughLength * (0.85 + rng() * 0.3);
    const plane = new THREE.PlaneGeometry(w, h, 1, 1);

    flipPlaneUvs(plane, rng() < 0.5, rng() < 0.5);

    const roll = isUmbrella
      ? (c === 0 ? 0.14 : -0.14) + (rng() - 0.5) * 0.25
      : ((c / cardCount) * Math.PI + (rng() - 0.5) * 0.35);

    const pitch = isUmbrella
      ? (Math.PI * 0.42 + (rng() - 0.5) * 0.24)
      : (Math.PI * 0.28 + (rng() - 0.5) * 0.35);

    const rotMat = new THREE.Matrix4();
    const basis = new THREE.Matrix4().makeBasis(right, boughUp, dirVec);
    const localRot = new THREE.Matrix4().makeRotationFromEuler(
      new THREE.Euler(pitch, (rng() - 0.5) * 0.3, roll, 'YXZ')
    );
    rotMat.multiplyMatrices(basis, localRot);

    const offsetAlong = dirVec.clone().multiplyScalar(boughLength * (0.48 + c * 0.1));
    const center = origin.clone().add(offsetAlong);
    center.y += (rng() - 0.5) * 0.35;

    const xform = new THREE.Matrix4().makeTranslation(center.x, center.y, center.z).multiply(rotMat);
    plane.applyMatrix4(xform);
    plane.computeVertexNormals();

    appendGeometry(foliageTarget, plane, (px, py, pz) => {
      const radialDist = Math.hypot(px - origin.x, pz - origin.z);
      const tipFactor = THREE.MathUtils.clamp(radialDist / Math.max(0.5, boughLength), 0, 1);
      const heightLight = 0.54 + tierT * 0.32 + tipFactor * 0.22;
      const shade = THREE.MathUtils.clamp(heightLight, 0.42, 1.0);
      return [shade * 0.92, shade * 1.0, shade * 0.94];
    });
    plane.dispose();
  }
}

function addAdultBoughCardCluster(foliageTarget, origin, dirVec, boughLength, cardWidth, rng, tierT, isUmbrella = false) {
  const up = new THREE.Vector3(0, 1, 0);
  const right = new THREE.Vector3().crossVectors(up, dirVec);
  if (right.lengthSq() < 1e-4) right.set(1, 0, 0);
  right.normalize();
  const boughUp = new THREE.Vector3().crossVectors(dirVec, right).normalize();

  const cardCount = isUmbrella ? 2 : 3;
  for (let c = 0; c < cardCount; c++) {
    const w = cardWidth * (0.85 + rng() * 0.36);
    const h = boughLength * (0.88 + rng() * 0.3);
    const plane = new THREE.PlaneGeometry(w, h, 1, 1);

    flipPlaneUvs(plane, rng() < 0.5, rng() < 0.5);

    const roll = isUmbrella
      ? (c === 0 ? 0.14 : -0.14) + (rng() - 0.5) * 0.25
      : ((c / cardCount) * Math.PI + (rng() - 0.5) * 0.35);

    const pitch = isUmbrella
      ? (Math.PI * 0.44 + (rng() - 0.5) * 0.22)
      : (Math.PI * 0.30 + (rng() - 0.5) * 0.34);

    const rotMat = new THREE.Matrix4();
    const basis = new THREE.Matrix4().makeBasis(right, boughUp, dirVec);
    const localRot = new THREE.Matrix4().makeRotationFromEuler(
      new THREE.Euler(pitch, (rng() - 0.5) * 0.3, roll, 'YXZ')
    );
    rotMat.multiplyMatrices(basis, localRot);

    const offsetAlong = dirVec.clone().multiplyScalar(boughLength * (0.48 + c * 0.1));
    const center = origin.clone().add(offsetAlong);
    center.y += (rng() - 0.5) * 0.35;

    const xform = new THREE.Matrix4().makeTranslation(center.x, center.y, center.z).multiply(rotMat);
    plane.applyMatrix4(xform);
    plane.computeVertexNormals();

    appendGeometry(foliageTarget, plane, (px, py, pz) => {
      const radialDist = Math.hypot(px - origin.x, pz - origin.z);
      const tipFactor = THREE.MathUtils.clamp(radialDist / Math.max(0.5, boughLength), 0, 1);
      const undersideBias = py < center.y - 0.12 ? 0.88 : 1.0;
      const heightLight = (0.50 + tierT * 0.32 + tipFactor * 0.24) * undersideBias;
      const shade = THREE.MathUtils.clamp(heightLight, 0.38, 1.0);
      return [shade * 0.91, shade * 1.0, shade * 0.94];
    });
    plane.dispose();
  }

  // Wider downward-pitched horizontal bough shelf cards in the ~10-25m mid/upper crown
  // so looking upward sees overlapping fir needle fans instead of edge-on planes
  if (tierT >= 0.18) {
    const shelfCount = (tierT >= 0.30 && tierT <= 0.86) ? 2 : 1;
    for (let s = 0; s < shelfCount; s++) {
      const w = cardWidth * (1.28 + rng() * 0.30);
      const h = boughLength * (0.90 + rng() * 0.22);
      const plane = new THREE.PlaneGeometry(w, h, 1, 1);

      flipPlaneUvs(plane, rng() < 0.5, rng() < 0.5);

      const roll = (s === 0 ? 0.08 : -0.10) + (rng() - 0.5) * 0.26;
      const pitch = Math.PI * 0.49 + (rng() - 0.5) * 0.16;

      const rotMat = new THREE.Matrix4();
      const basis = new THREE.Matrix4().makeBasis(right, boughUp, dirVec);
      const localRot = new THREE.Matrix4().makeRotationFromEuler(
        new THREE.Euler(pitch, (rng() - 0.5) * 0.28, roll, 'YXZ')
      );
      rotMat.multiplyMatrices(basis, localRot);

      const offsetAlong = dirVec.clone().multiplyScalar(boughLength * (0.40 + s * 0.15));
      const center = origin.clone().add(offsetAlong);
      center.y -= 0.08 + s * 0.18 + rng() * 0.14;

      const xform = new THREE.Matrix4().makeTranslation(center.x, center.y, center.z).multiply(rotMat);
      plane.applyMatrix4(xform);
      plane.computeVertexNormals();

      appendGeometry(foliageTarget, plane, (px, py, pz) => {
        const radialDist = Math.hypot(px - origin.x, pz - origin.z);
        const tipFactor = THREE.MathUtils.clamp(radialDist / Math.max(0.5, boughLength), 0, 1);
        const undersideShade = (0.40 + tierT * 0.24 + tipFactor * 0.26) * (s === 1 ? 0.86 : 0.92);
        const shade = THREE.MathUtils.clamp(undersideShade, 0.34, 0.88);
        return [shade * 0.89, shade * 0.99, shade * 0.93];
      });
      plane.dispose();
    }
  }
}

export function createFirTreeVariant(archetype) {
  const rng = createRng(archetype.seed);
  const { target: woodTarget, ringPoints } = buildCurvedTrunkGeometry(archetype);
  const foliageTarget = { pos: [], nor: [], uv: [], col: [] };

  // Build structural whorls + bough sprays from crownStart to crownEnd
  for (let w = 0; w < archetype.whorls; w++) {
    const t = w / Math.max(1, archetype.whorls - 1);
    const yBase = THREE.MathUtils.lerp(archetype.crownStart, archetype.crownEnd, t) + (rng() - 0.5) * 0.55;
    const center = getTrunkCenterAtY(ringPoints, yBase, archetype.height);

    // Fuller mid-upper canopy profile (~10-25m) while tapering into a conifer spire at top
    const profile = Math.sin(Math.pow(1 - t, 0.68) * Math.PI * 0.5) * (1 - t * archetype.taper * 0.44)
                  + (1 - t) * 0.36;
    const layerSpread = archetype.baseSpread * THREE.MathUtils.clamp(profile, 0.30, 1.12);
    const branchesInWhorl = Math.max(5, Math.round(7 - t * 2));

    for (let b = 0; b < branchesInWhorl; b++) {
      const ang = (b / branchesInWhorl) * Math.PI * 2 + w * 0.78 + (rng() - 0.5) * 0.42;
      const bLen = layerSpread * (0.78 + rng() * 0.42);
      const droopY = -bLen * archetype.droop * (1 - t * 0.58) + t * 0.58;

      const start = new THREE.Vector3(center.x, yBase, center.z);
      const end = new THREE.Vector3(
        center.x + Math.cos(ang) * bLen,
        yBase + droopY,
        center.z + Math.sin(ang) * bLen
      );

      // Add woody branch limb for lower/mid visible branches
      if (t < 0.82 && b % 2 === 0) {
        const limbEnd = start.clone().lerp(end, 0.72);
        addBranchCylinder(
          woodTarget,
          start,
          limbEnd,
          Math.max(0.035, center.r * 0.34 * (1 - t * 0.4)),
          0.018
        );
      }

      const dir = new THREE.Vector3().subVectors(end, start).normalize();
      const cardW = THREE.MathUtils.lerp(2.75, 1.65, t);
      addAdultBoughCardCluster(
        foliageTarget,
        start,
        dir,
        bLen * 0.94,
        cardW,
        rng,
        t,
        b % 2 === 0
      );
    }

    // Inter-whorl upper-crown overlap boughs (~10-23m) to close overhead vertical gaps
    if (t >= 0.32 && t <= 0.86) {
      const midY = yBase + 0.82;
      const midCenter = getTrunkCenterAtY(ringPoints, midY, archetype.height);
      const overlapCount = 2;
      for (let k = 0; k < overlapCount; k++) {
        const ang = (k / overlapCount) * Math.PI + w * 1.17 + (rng() - 0.5) * 0.4;
        const bLen = layerSpread * (0.64 + rng() * 0.28);
        const dir = new THREE.Vector3(Math.cos(ang), -0.18 + t * 0.14, Math.sin(ang)).normalize();
        const origin = new THREE.Vector3(midCenter.x, midY, midCenter.z);
        addAdultBoughCardCluster(
          foliageTarget,
          origin,
          dir,
          bLen,
          THREE.MathUtils.lerp(2.4, 1.55, t),
          rng,
          t,
          true
        );
      }
    }
  }

  // Crown spire cap + upper-cap canopy boughs so underside & silhouette terminate cleanly
  const capBaseCenter = getTrunkCenterAtY(ringPoints, archetype.height - 2.1, archetype.height);
  for (let c = 0; c < 3; c++) {
    const ang = (c / 3) * Math.PI * 2 + rng() * 0.4;
    const dir = new THREE.Vector3(Math.cos(ang), -0.12, Math.sin(ang)).normalize();
    addAdultBoughCardCluster(
      foliageTarget,
      new THREE.Vector3(capBaseCenter.x, archetype.height - 2.1, capBaseCenter.z),
      dir,
      1.75 + rng() * 0.35,
      1.65,
      rng,
      0.92,
      true
    );
  }

  const topCenter = getTrunkCenterAtY(ringPoints, archetype.height - 1.2, archetype.height);
  for (let c = 0; c < 3; c++) {
    const ang = (c / 3) * Math.PI + rng() * 0.3;
    const plane = new THREE.PlaneGeometry(1.75, 2.9, 1, 1);
    flipPlaneUvs(plane, rng() < 0.5, rng() < 0.5);
    const xform = new THREE.Matrix4()
      .makeTranslation(topCenter.x, archetype.height - 0.4, topCenter.z)
      .multiply(new THREE.Matrix4().makeRotationY(ang));
    plane.applyMatrix4(xform);
    plane.computeVertexNormals();
    appendGeometry(foliageTarget, plane, () => [0.76, 0.85, 0.79]);
    plane.dispose();
  }

  const woodGeo = new THREE.BufferGeometry();
  woodGeo.setAttribute('position', new THREE.Float32BufferAttribute(woodTarget.pos, 3));
  woodGeo.setAttribute('normal', new THREE.Float32BufferAttribute(woodTarget.nor, 3));
  woodGeo.setAttribute('uv', new THREE.Float32BufferAttribute(woodTarget.uv, 2));

  const foliageGeo = new THREE.BufferGeometry();
  foliageGeo.setAttribute('position', new THREE.Float32BufferAttribute(foliageTarget.pos, 3));
  foliageGeo.setAttribute('normal', new THREE.Float32BufferAttribute(foliageTarget.nor, 3));
  foliageGeo.setAttribute('uv', new THREE.Float32BufferAttribute(foliageTarget.uv, 2));
  foliageGeo.setAttribute('color', new THREE.Float32BufferAttribute(foliageTarget.col, 3));

  return { woodGeo, foliageGeo };
}

export function createSaplingFoliageGeometry() {
  const rng = createRng(907);
  const foliageTarget = { pos: [], nor: [], uv: [], col: [] };

  const tiers = 5;
  const yMin = 1.8;
  const yMax = 7.4;

  for (let l = 0; l < tiers; l++) {
    const t = l / Math.max(1, tiers - 1);
    const yBase = THREE.MathUtils.lerp(yMin, yMax, t);
    const spread = THREE.MathUtils.lerp(1.9, 0.65, t);
    const quads = Math.max(3, Math.round(5 - t * 2));

    for (let q = 0; q < quads; q++) {
      const ang = (q / quads) * Math.PI * 2 + l * 0.72 + (rng() - 0.5) * 0.35;
      const dir = new THREE.Vector3(Math.cos(ang), -0.15 + t * 0.25, Math.sin(ang)).normalize();
      const origin = new THREE.Vector3(0, yBase, 0);
      addBoughCardCluster(
        foliageTarget,
        origin,
        dir,
        spread * 0.95,
        THREE.MathUtils.lerp(1.45, 0.75, t),
        rng,
        t,
        q % 2 === 0
      );
    }
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(foliageTarget.pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(foliageTarget.nor, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(foliageTarget.uv, 2));
  out.setAttribute('color', new THREE.Float32BufferAttribute(foliageTarget.col, 3));
  return out;
}

export const OUTER_FIR_ARCHETYPES = [
  {
    name: 'outer_tall',
    seed: 613,
    height: 26.2,
    baseRadius: 0.44,
    topRadius: 0.1,
    crownStart: 5.5,
    crownEnd: 25.5,
    tiers: 5,
    baseSpread: 4.5
  },
  {
    name: 'outer_wide',
    seed: 757,
    height: 24.0,
    baseRadius: 0.48,
    topRadius: 0.12,
    crownStart: 4.8,
    crownEnd: 23.4,
    tiers: 5,
    baseSpread: 4.9
  }
];

export function createSimplifiedOuterTreeVariant(archetype) {
  const rng = createRng(archetype.seed);
  const trunkGeo = new THREE.CylinderGeometry(
    archetype.topRadius,
    archetype.baseRadius,
    archetype.height,
    6,
    1
  );
  trunkGeo.translate(0, archetype.height * 0.5, 0);
  const woodGeo = trunkGeo.index ? trunkGeo.toNonIndexed() : trunkGeo;
  if (woodGeo !== trunkGeo) trunkGeo.dispose();

  const foliageTarget = { pos: [], nor: [], uv: [], col: [] };
  for (let l = 0; l < archetype.tiers; l++) {
    const t = l / Math.max(1, archetype.tiers - 1);
    const yBase = THREE.MathUtils.lerp(archetype.crownStart, archetype.crownEnd, t);
    const tierScale = THREE.MathUtils.lerp(1.0, 0.36, Math.pow(t, 0.85));
    const quads = l === archetype.tiers - 1 ? 2 : 3;

    for (let q = 0; q < quads; q++) {
      const ang = (q / quads) * Math.PI + l * 0.65 + (rng() - 0.5) * 0.35;
      const w = archetype.baseSpread * tierScale * (0.9 + rng() * 0.25);
      const h = THREE.MathUtils.lerp(5.2, 3.6, t) * (0.9 + rng() * 0.2);
      const plane = new THREE.PlaneGeometry(w, h, 1, 1);
      flipPlaneUvs(plane, rng() < 0.5, rng() < 0.5);

      const tilt = (rng() - 0.5) * 0.28;
      const xform = new THREE.Matrix4()
        .makeTranslation(0, yBase + h * 0.35, 0)
        .multiply(new THREE.Matrix4().makeRotationY(ang))
        .multiply(new THREE.Matrix4().makeRotationX(tilt));
      plane.applyMatrix4(xform);
      plane.computeVertexNormals();

      const shade = THREE.MathUtils.lerp(0.45, 0.78, t);
      appendGeometry(foliageTarget, plane, () => [shade * 0.9, shade, shade * 0.94]);
      plane.dispose();
    }
  }

  const foliageGeo = new THREE.BufferGeometry();
  foliageGeo.setAttribute('position', new THREE.Float32BufferAttribute(foliageTarget.pos, 3));
  foliageGeo.setAttribute('normal', new THREE.Float32BufferAttribute(foliageTarget.nor, 3));
  foliageGeo.setAttribute('uv', new THREE.Float32BufferAttribute(foliageTarget.uv, 2));
  foliageGeo.setAttribute('color', new THREE.Float32BufferAttribute(foliageTarget.col, 3));

  return { woodGeo, foliageGeo };
}

export function createSideSilhouetteGeometry() {
  const rng = createRng(881);
  const foliageTarget = { pos: [], nor: [], uv: [], col: [] };

  const layers = [
    { y: 5.5, w: 8.4, h: 12.0, shade: 0.42 },
    { y: 14.5, w: 6.4, h: 11.0, shade: 0.54 },
    { y: 21.5, w: 4.0, h: 8.5, shade: 0.66 }
  ];

  for (let l = 0; l < layers.length; l++) {
    const layer = layers[l];
    for (let q = 0; q < 2; q++) {
      const ang = q * Math.PI * 0.5 + l * 0.45 + (rng() - 0.5) * 0.25;
      const plane = new THREE.PlaneGeometry(layer.w, layer.h, 1, 1);
      flipPlaneUvs(plane, rng() < 0.5, rng() < 0.5);

      const xform = new THREE.Matrix4()
        .makeTranslation(0, layer.y, 0)
        .multiply(new THREE.Matrix4().makeRotationY(ang))
        .multiply(new THREE.Matrix4().makeRotationX((rng() - 0.5) * 0.14));
      plane.applyMatrix4(xform);
      plane.computeVertexNormals();

      appendGeometry(foliageTarget, plane, () => [
        layer.shade * 0.88,
        layer.shade * 0.98,
        layer.shade * 0.96
      ]);
      plane.dispose();
    }
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(foliageTarget.pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(foliageTarget.nor, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(foliageTarget.uv, 2));
  out.setAttribute('color', new THREE.Float32BufferAttribute(foliageTarget.col, 3));
  return out;
}
