function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function smoothstep(x, min, max) {
  if (x <= min) return 0;
  if (x >= max) return 1;
  const t = (x - min) / (max - min);
  return t * t * (3 - 2 * t);
}

// House placement anchors in world space (front facade faces +Z)
export const BELLA_HOUSE_ANCHOR = {
  x: 1.30, // Shifts GLB front steps & door center onto X = 0.0
  y: -1.22, // Aligns GLB ground plinth top (Y = 1.22) cleanly onto world Y = 0.0
  z: -0.38 // Places bottom step edge around Z = +3.10, garage door around Z = +2.22
};

// Concrete walkway & sunken driveway bands
export const WALKWAY_HALF_W = 0.62;
export const WALKWAY_START_Z = 12.25;
export const WALKWAY_END_Z = 3.05;

export const DRIVEWAY_MIN_X = 2.08;
export const DRIVEWAY_MAX_X = 5.10;
export const DRIVEWAY_GARAGE_Z = 2.22;
export const DRIVEWAY_STREET_Z = 12.60;

export const STREET_CURB_Z = 12.28;
export const STREET_Y = -0.22;

export const BELLA_ENTRY_SPAWN = {
  x: -0.30,
  z: 16.40,
  yaw: 0.015,
  pitch: 0.045
};

export const BELLA_RETURN_TRIGGER_Z = 19.60;

export const BELLA_EXPLORE_BOUNDS = {
  minX: -12.5,
  maxX: 12.5,
  minZ: 2.35,
  maxZ: 20.6
};

// Colliders preventing walking straight through the house, hedges, and foreground tree trunks
export const BELLA_BOX_COLLIDERS = [
  // Main white house & porch deck footprint
  { minX: -6.55, maxX: 5.55, minZ: -6.10, maxZ: 2.32 },
  // Left bay window projection
  { minX: -4.25, maxX: -2.05, minZ: 2.15, maxZ: 3.12 },
  // Front brick steps block (step up to edge without clipping inside door)
  { minX: -1.95, maxX: 1.95, minZ: 2.15, maxZ: 3.16 },
  // Left clipped boxwood hedge + elbow
  { minX: -2.92, maxX: -0.78, minZ: 3.25, maxZ: 5.45 },
  // Right clipped boxwood hedge flanking steps
  { minX: 0.78, maxX: 2.05, minZ: 3.25, maxZ: 4.55 }
];

export const BELLA_CIRCLE_COLLIDERS = [
  // Left hero Bigleaf Maple trunk
  { x: -4.95, z: 10.25, r: 0.68 },
  // Right-center hero forked Maple trunk
  { x: 1.44, z: 9.35, r: 0.56 }
];

export function getBellaDrivewayHeight(z) {
  const t = clamp((z - DRIVEWAY_GARAGE_Z) / (DRIVEWAY_STREET_Z - DRIVEWAY_GARAGE_Z), 0, 1);
  // Sunken garage apron at Y = -1.00 rising smoothly up to wet street edge at Y = -0.22
  return -1.00 + t * 0.78;
}

export function isInsideDrivewayBand(x, z) {
  return (
    x >= DRIVEWAY_MIN_X - 0.15 &&
    x <= DRIVEWAY_MAX_X + 0.15 &&
    z >= DRIVEWAY_GARAGE_Z - 0.1 &&
    z <= DRIVEWAY_STREET_Z + 0.35
  );
}

export function getBellaTerrainHeight(x, z) {
  // 1. Sunken sloped driveway corridor on the right
  if (z >= DRIVEWAY_GARAGE_Z - 0.9 && z <= DRIVEWAY_STREET_Z + 0.6 && x >= DRIVEWAY_MIN_X - 0.55 && x <= DRIVEWAY_MAX_X + 0.55) {
    const driveMaskX =
      smoothstep(x, DRIVEWAY_MIN_X - 0.55, DRIVEWAY_MIN_X + 0.08) *
      (1.0 - smoothstep(x, DRIVEWAY_MAX_X - 0.08, DRIVEWAY_MAX_X + 0.55));
    const driveMaskZ =
      smoothstep(z, DRIVEWAY_GARAGE_Z - 0.9, DRIVEWAY_GARAGE_Z - 0.15) *
      (1.0 - smoothstep(z, DRIVEWAY_STREET_Z - 0.35, DRIVEWAY_STREET_Z + 0.55));
    const mask = driveMaskX * driveMaskZ;
    if (mask > 0.995) {
      return getBellaDrivewayHeight(z);
    }
    const baseOuter = _getYardWithoutDrivewayHeight(x, z);
    return baseOuter + (getBellaDrivewayHeight(z) - baseOuter) * mask;
  }

  return _getYardWithoutDrivewayHeight(x, z);
}

function _getYardWithoutDrivewayHeight(x, z) {
  // Street zone south of curb
  if (z >= STREET_CURB_Z + 0.38) {
    const gutter = Math.sin(clamp((z - (STREET_CURB_Z + 0.38)) / 1.0, 0, 1) * Math.PI) * -0.025;
    const crown = smoothstep(z, STREET_CURB_Z + 1.2, 18.5) * 0.04;
    return STREET_Y + gutter + crown;
  }

  // Curb transition up onto front lawn
  const curbT = smoothstep(z, STREET_CURB_Z - 0.12, STREET_CURB_Z + 0.38);
  const walkwayFlatten =
    (1.0 - smoothstep(Math.abs(x), WALKWAY_HALF_W, WALKWAY_HALF_W + 0.35)) *
    smoothstep(z, WALKWAY_END_Z - 0.4, WALKWAY_END_Z + 0.4);

  // Subtle turf undulation + natural root mounds under both front maple trunks
  const leftRootMound = Math.exp(-((x + 4.95) ** 2 + (z - 10.25) ** 2) / 1.85) * 0.15;
  const rightRootMound = Math.exp(-((x - 1.44) ** 2 + (z - 9.35) ** 2) / 1.55) * 0.18;
  const turfMicro =
    (Math.sin(x * 0.55 + z * 0.42) * 0.026 + Math.cos(x * 0.92 - z * 0.65) * 0.015) *
    (1.0 - walkwayFlatten);

  // Right lawn bank gently rises outside the stone retaining wall (just like the reference photo)
  const rightBank = smoothstep(x, DRIVEWAY_MAX_X + 0.15, DRIVEWAY_MAX_X + 5.8) * 0.38;
  const backWoodsRise = smoothstep(-z, 6.5, 18.5) * 0.85;
  const outerSideRise = smoothstep(Math.abs(x), 11.5, 24.0) * 0.95;

  const lawnY = 0.015 + turfMicro + leftRootMound + rightRootMound + rightBank + backWoodsRise + outerSideRise;
  const flatOrLawnY = lawnY + (0.018 - lawnY) * walkwayFlatten;

  return flatOrLawnY + (STREET_Y - flatOrLawnY) * curbT;
}

export function getBellaTerrainMeshHeight(x, z) {
  // Recess yard terrain underneath the separate crisp sloped driveway slab so z-fighting never happens
  if (
    x >= DRIVEWAY_MIN_X + 0.04 &&
    x <= DRIVEWAY_MAX_X - 0.04 &&
    z >= DRIVEWAY_GARAGE_Z &&
    z <= DRIVEWAY_STREET_Z
  ) {
    return getBellaDrivewayHeight(z) - 0.06;
  }
  return getBellaTerrainHeight(x, z);
}

export function constrainBellaYardLocal(pos, { clampMaxZ = true, maxZ = 24.4 } = {}) {
  pos.x = clamp(pos.x, BELLA_EXPLORE_BOUNDS.minX, BELLA_EXPLORE_BOUNDS.maxX);
  if (clampMaxZ) {
    pos.z = clamp(pos.z, BELLA_EXPLORE_BOUNDS.minZ, maxZ);
  } else {
    pos.z = Math.max(BELLA_EXPLORE_BOUNDS.minZ, pos.z);
  }

  const playerPad = 0.42;
  for (const box of BELLA_BOX_COLLIDERS) {
    const minX = box.minX - playerPad;
    const maxX = box.maxX + playerPad;
    const minZ = box.minZ - playerPad;
    const maxZBox = box.maxZ + playerPad;
    if (pos.x > minX && pos.x < maxX && pos.z > minZ && pos.z < maxZBox) {
      const pushLeft = pos.x - minX;
      const pushRight = maxX - pos.x;
      const pushBack = pos.z - minZ;
      const pushFront = maxZBox - pos.z;
      const minPush = Math.min(pushLeft, pushRight, pushBack, pushFront);
      if (minPush === pushFront) pos.z = maxZBox;
      else if (minPush === pushBack) pos.z = minZ;
      else if (minPush === pushLeft) pos.x = minX;
      else pos.x = maxX;
    }
  }

  for (const c of BELLA_CIRCLE_COLLIDERS) {
    const dx = pos.x - c.x;
    const dz = pos.z - c.z;
    const dist = Math.hypot(dx, dz);
    const minR = c.r + playerPad;
    if (dist < minR) {
      if (dist > 1e-4) {
        const s = minR / dist;
        pos.x = c.x + dx * s;
        pos.z = c.z + dz * s;
      } else {
        pos.z = c.z + minR;
      }
    }
  }

  return pos;
}
