function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

export function smoothstep(x, min, max) {
  if (x <= min) return 0;
  if (x >= max) return 1;
  const t = (x - min) / (max - min);
  return t * t * (3 - 2 * t);
}

// Medium ~95m secluded C-shaped Pacific Northwest pocket cove:
// - Open ocean faces +X
// - Deep rear forest wall sits at -X
// - South (+Z) entry flank & North (-Z) headland arm bend forward (+X) to form an organic C-curve
export const LA_PUSH_COVE_HALF_SPAN_Z = 47.5;
export const LA_PUSH_TERRAIN_Z_MIN = -68.0;
export const LA_PUSH_TERRAIN_Z_MAX = 66.0;
export const LA_PUSH_TERRAIN_X_MIN = -58.0;
export const LA_PUSH_TERRAIN_X_MAX = 46.0;

// Elevated south-flank overlook spawn matching the diagonal cove composition in the reference photo
export const LA_PUSH_ENTRY_SPAWN = {
  x: -2.4,
  z: 34.4,
  lookX: 2.5,
  lookZ: -20.0,
  lookY: 2.2
};

// Shaded woodland return trail behind the south flank overlook leading back to the bright twin-tree arch
export const LA_PUSH_RETURN_CORRIDOR = {
  entryX: -12.0,
  entryZ: 41.2,
  overlookX: -2.4,
  overlookZ: 34.4,
  triggerX: -10.8,
  triggerZ: 40.2,
  triggerRadius: 2.1
};

export function getLaPushForestEdgeX(z) {
  const clampedZ = clamp(z, -58.0, 58.0);
  const u = clampedZ / LA_PUSH_COVE_HALF_SPAN_Z;
  const absU = Math.abs(u);

  // Sweeping C-arc bending eastward (+X) along both south (+Z) and north (-Z) coastal arms
  const cArc = 38.0 * Math.pow(Math.min(1.16, absU), 1.82);

  // Far north headland (-Z) extends slightly deeper into the ocean like the reference headland silhouette
  const northHeadlandExt = smoothstep(-clampedZ, 18.0, 48.0) * 5.2;

  // Natural coastline irregularity so the forest wall never looks geometrically mechanical
  const organic =
    Math.sin(clampedZ * 0.11 + 0.4) * 2.0
    + Math.cos(clampedZ * 0.23 - 0.7) * 1.1
    + Math.sin(clampedZ * 0.43) * 0.42;

  // Gentle recess tucked into the south overlook flank for natural entry descent
  const southFlankRecess = Math.exp(-((clampedZ - 34.5) ** 2) / 56.0) * -2.2;

  return -24.5 + cArc + northHeadlandExt + organic + southFlankRecess;
}

export function getLaPushBeachWidth(z) {
  const clampedZ = clamp(z, -54.0, 54.0);
  const norm = clamp(clampedZ / LA_PUSH_COVE_HALF_SPAN_Z, -1, 1);

  // Wider around the middle (~27m), tapering naturally toward the curved tips (~12.5m)
  const belly = Math.pow(Math.max(0, 1.0 - norm * norm), 0.78);
  const mod = Math.sin(clampedZ * 0.16 - 0.5) * 1.45 + Math.cos(clampedZ * 0.34) * 0.55;
  return clamp(12.2 + belly * 14.8 + mod, 9.5, 29.0);
}

export function getLaPushShorelineX(z) {
  return getLaPushForestEdgeX(z) + getLaPushBeachWidth(z);
}

// Distance inside the forest bank (> 0 means inside forest wall; < 0 means out on beach/ocean side)
export function getLaPushForestDepth(x, z) {
  const forestEdgeX = getLaPushForestEdgeX(z);
  const endWrap = smoothstep(Math.abs(z), LA_PUSH_COVE_HALF_SPAN_Z - 1.0, LA_PUSH_COVE_HALF_SPAN_Z + 9.0);
  const baseDepth = forestEdgeX - x;
  // Beyond |z| > 47m, curved woodland arms wrap fully across to close off the cove ends
  return baseDepth + endWrap * 26.0;
}

// Walkable elevated south-flank overlook terrace & gradual descent ramp down onto the beach belly
export function getLaPushOverlookRampInfluence(x, z) {
  // Return corridor segment: (-12.0, 41.2) -> (-2.4, 34.4)
  const rAx = LA_PUSH_RETURN_CORRIDOR.entryX;
  const rAz = LA_PUSH_RETURN_CORRIDOR.entryZ;
  const rBx = LA_PUSH_RETURN_CORRIDOR.overlookX;
  const rBz = LA_PUSH_RETURN_CORRIDOR.overlookZ;
  const rDx = rBx - rAx;
  const rDz = rBz - rAz;
  const rLenSq = rDx * rDx + rDz * rDz || 1;
  const rt = clamp(((x - rAx) * rDx + (z - rAz) * rDz) / rLenSq, 0, 1);
  const rDist = Math.hypot(x - (rAx + rDx * rt), z - (rAz + rDz * rt));
  const inReturnPath = 1.0 - smoothstep(rDist, 1.45, 3.8);

  // Descent bank segment: (-2.4, 34.4) -> (+4.0, 24.8) onto the south beach floor
  const dAx = LA_PUSH_RETURN_CORRIDOR.overlookX;
  const dAz = LA_PUSH_RETURN_CORRIDOR.overlookZ;
  const dBx = 4.2;
  const dBz = 24.4;
  const dDx = dBx - dAx;
  const dDz = dBz - dAz;
  const dLenSq = dDx * dDx + dDz * dDz || 1;
  const dt = clamp(((x - dAx) * dDx + (z - dAz) * dDz) / dLenSq, 0, 1);
  const dDist = Math.hypot(x - (dAx + dDx * dt), z - (dAz + dDz * dt));
  const inDescentRamp = 1.0 - smoothstep(dDist, 1.9, 5.2);

  return {
    inReturnPath,
    inDescentRamp,
    rt,
    dt,
    corridorMask: Math.max(inReturnPath, inDescentRamp)
  };
}

// Irregular shoreline wave scallop so wet-sand & waterline boundaries undulate organically
export function getLaPushWaveScallop(z) {
  return Math.sin(z * 0.24 + 0.6) * 0.85 + Math.cos(z * 0.53 - 0.9) * 0.42;
}

// Uneven coastal rock density along the C-arc: rocky headland outcrops & pockets with clear sandy bay gaps
export function getLaPushRockZoneDensity(z) {
  const southFlankCluster = Math.exp(-((z - 31.0) ** 2) / 145.0) * 0.92;
  const midNorthShoal = Math.exp(-((z + 18.5) ** 2) / 68.0) * 0.78;
  const farNorthHeadland = Math.exp(-((z + 41.0) ** 2) / 95.0) * 0.96;
  const midSouthPatch = Math.exp(-((z - 8.0) ** 2) / 42.0) * 0.26;
  return clamp(0.10 + southFlankCluster + midNorthShoal + farNorthHeadland + midSouthPatch, 0.08, 1.0);
}

export function getLaPushTerrainHeight(x, z) {
  const forestEdgeX = getLaPushForestEdgeX(z);
  const shoreX = getLaPushShorelineX(z);
  const forestDepth = getLaPushForestDepth(x, z);
  const { inReturnPath, inDescentRamp, rt, dt, corridorMask } = getLaPushOverlookRampInfluence(x, z);

  // Natural coastal beach slope inside the C-curve: gentle upper sand berm swells tapering smoothly to y = 0 at shoreline
  const beachSpan = Math.max(2.0, shoreX - forestEdgeX);
  const beachT = clamp((shoreX - x) / beachSpan, 0, 1);
  const sandSwells =
    smoothstep(beachT, 0.14, 0.78) *
    (Math.sin(z * 0.17 + x * 0.21) * 0.10 + Math.cos(z * 0.36 - x * 0.27) * 0.05);
  const seabedDrop = x > shoreX ? -Math.min(1.85, (x - shoreX) * 0.095) : 0.0;
  const baseBeachY = Math.pow(beachT, 0.86) * 0.88 + sandSwells + seabedDrop;

  // Forest rim rises naturally behind the beach line with Pacific Northwest terrain undulation
  const rimRise = smoothstep(forestDepth, -0.5, 4.5) * 1.45
    + smoothstep(forestDepth, 3.5, 22.0) * 6.2;
  const forestUndulation = smoothstep(forestDepth, 0.0, 8.0) * (
    Math.sin(x * 0.17 + z * 0.14) * 0.85
    + Math.cos(x * 0.27 - z * 0.22) * 0.42
  );

  // Dramatic forested headland ridge on the far -Z arm matching the misty cliff silhouette in the reference
  const headlandMask = smoothstep(-z, 26.0, 48.0) * smoothstep(forestDepth, -1.5, 9.0);
  const headlandRidge = headlandMask * 6.4;

  const rawForestY = baseBeachY + rimRise + forestUndulation + headlandRidge;

  // Smooth walkable elevated overlook (~3.2m) & gentle descent ramp onto the cove beach (~0.62m)
  const returnRampY = 4.3 - rt * 1.1; // 4.3m in rear woods -> 3.2m at overlook
  const descentRampY = 3.2 * (1.0 - smoothstep(dt, 0.05, 0.95)) + 0.62 * smoothstep(dt, 0.05, 0.95);
  const targetPathY = inReturnPath >= inDescentRamp ? returnRampY : descentRampY;

  return rawForestY * (1.0 - corridorMask * 0.92) + targetPathY * (corridorMask * 0.92);
}

export function constrainLaPushPosition(pos, obstacles = null) {
  if (!pos) return pos;

  // Keep within north/south outer cove ends
  pos.z = clamp(pos.z, -LA_PUSH_COVE_HALF_SPAN_Z + 2.5, LA_PUSH_COVE_HALF_SPAN_Z - 1.5);

  const { inReturnPath, inDescentRamp } = getLaPushOverlookRampInfluence(pos.x, pos.z);
  const onOverlookTrail = Math.max(inReturnPath, inDescentRamp) > 0.35;

  if (onOverlookTrail) {
    // Allow walking up the shaded woodland flank corridor toward the return portal and down onto the beach
    pos.x = clamp(pos.x, LA_PUSH_RETURN_CORRIDOR.entryX - 0.6, getLaPushShorelineX(pos.z) - 0.55);
  } else {
    // On the cove itself: keep player cleanly between the forest vegetation edge and the wet waterline
    const minX = getLaPushForestEdgeX(pos.z) + 0.95;
    const maxX = getLaPushShorelineX(pos.z) - 0.55;
    if (pos.x < minX) pos.x = minX;
    if (pos.x > maxX) pos.x = maxX;
  }

  // Smooth radial push-out around large shoreline boulders & stranded driftwood trunks
  if (Array.isArray(obstacles) && obstacles.length > 0) {
    for (let i = 0; i < obstacles.length; i++) {
      const ob = obstacles[i];
      const dx = pos.x - ob.x;
      const dz = pos.z - ob.z;
      const distSq = dx * dx + dz * dz;
      const minDist = ob.radius;
      if (distSq < minDist * minDist) {
        const dist = Math.sqrt(distSq);
        const nx = dist > 0.0001 ? dx / dist : -1;
        const nz = dist > 0.0001 ? dz / dist : 0;
        const push = minDist - dist;
        pos.x += nx * push;
        pos.z += nz * push;
      }
    }
    pos.z = clamp(pos.z, -LA_PUSH_COVE_HALF_SPAN_Z + 2.5, LA_PUSH_COVE_HALF_SPAN_Z - 1.5);
    if (!onOverlookTrail) {
      const minX = getLaPushForestEdgeX(pos.z) + 0.95;
      const maxX = getLaPushShorelineX(pos.z) - 0.55;
      pos.x = clamp(pos.x, minX, maxX);
    }
  }

  return pos;
}
