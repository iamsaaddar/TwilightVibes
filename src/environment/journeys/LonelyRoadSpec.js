function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function smoothstep(x, min, max) {
  if (x <= min) return 0;
  if (x >= max) return 1;
  const t = (x - min) / (max - min);
  return t * t * (3 - 2 * t);
}

// Independent lonely wet concrete road corridor heading toward -Z (z = +6 down to z = -150)
export const LONELY_ROAD_Z_MAX = 18;
export const LONELY_ROAD_Z_MIN = -168;
export const LONELY_ROAD_START_Z = 6;
export const LONELY_ROAD_END_Z = -150;
export const LONELY_ROAD_ENTRY_SPAWN_S = 5.5;
export const LONELY_ROAD_RETURN_PORTAL_S = 1.2;

// Cross-section metrics (meters from road centerline)
export const ROAD_HALF_WIDTH = 2.35;       // 4.70m wet dark-grey concrete roadbed
export const CURB_WIDTH = 0.16;            // Raised concrete curb lip
export const CURB_HEIGHT = 0.11;           // Sidewalk deck height above road gutter
export const SIDEWALK_INNER = ROAD_HALF_WIDTH + CURB_WIDTH; // 2.51m
export const SIDEWALK_OUTER = SIDEWALK_INNER + 1.38;        // 3.89m twin flanking pathways
export const WALKABLE_HALF_WIDTH = SIDEWALK_OUTER - 0.34;   // 3.55m (road + both sidewalks)

const CURVE_PIVOT_D = 128.0;
const evalCurve = (d) => {
  const ramp = smoothstep(d, 5.0, 26.0);
  return (
    ramp * (
      Math.sin(d * 0.041) * 5.6
      - Math.sin(d * 0.019) * 2.9
      + Math.sin(d * 0.088) * 0.42
    )
  );
};
const CURVE_PIVOT_X = evalCurve(CURVE_PIVOT_D);
const CURVE_PIVOT_SLOPE = (() => {
  const eps = 0.25;
  return (evalCurve(CURVE_PIVOT_D + eps) - evalCurve(CURVE_PIVOT_D - eps)) / (2 * eps);
})();

export function getLonelyRoadCenterX(z) {
  const d = Math.max(0, LONELY_ROAD_START_Z - z);
  if (d > CURVE_PIVOT_D) {
    return CURVE_PIVOT_X + CURVE_PIVOT_SLOPE * (d - CURVE_PIVOT_D);
  }
  return evalCurve(d);
}

export function getLonelyRoadProgressS(z) {
  return Math.max(0, LONELY_ROAD_START_Z - z);
}

export function getLonelyRoadElevation(z) {
  const s = getLonelyRoadProgressS(z);
  const gentleRise = smoothstep(s, 12.0, 92.0) * 1.45;
  const rollingDip = Math.sin(s * 0.048) * 0.62 * smoothstep(s, 6.0, 22.0);
  const farDrift = smoothstep(s, 96.0, 146.0) * -0.55;
  return gentleRise + rollingDip + farDrift;
}

function buildPolylineSamples() {
  const pts = [];
  let totalS = 0;
  const stepZ = 0.7;
  for (let z = LONELY_ROAD_START_Z; z >= LONELY_ROAD_END_Z; z -= stepZ) {
    const x = getLonelyRoadCenterX(z);
    if (pts.length > 0) {
      const prev = pts[pts.length - 1];
      totalS += Math.hypot(x - prev.x, z - prev.z);
    }
    pts.push({
      x,
      z,
      y: getLonelyRoadElevation(z),
      s: totalS,
      roadHalfW: ROAD_HALF_WIDTH,
      sidewalkOuter: SIDEWALK_OUTER
    });
  }
  return { pts, length: totalS };
}

export const LONELY_ROAD_PATH = buildPolylineSamples();
export const LONELY_ROAD_WALKABLE_LENGTH = Math.max(96.0, LONELY_ROAD_PATH.length - 22.0);
export const LONELY_ROAD_HOUSE_TRIGGER_S = LONELY_ROAD_WALKABLE_LENGTH - 1.2;

export function sampleLonelyRoadAtS(s) {
  const pts = LONELY_ROAD_PATH.pts;
  const clamped = clamp(s, 0, LONELY_ROAD_PATH.length);
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    if (clamped <= b.s || i === pts.length - 1) {
      const seg = Math.max(1e-5, b.s - a.s);
      const frac = clamp((clamped - a.s) / seg, 0, 1);
      const x = a.x + (b.x - a.x) * frac;
      const z = a.z + (b.z - a.z) * frac;
      const y = a.y + (b.y - a.y) * frac;
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const dLen = Math.hypot(dx, dz) || 1;
      return {
        x,
        y,
        z,
        s: clamped,
        tx: dx / dLen,
        tz: dz / dLen,
        roadHalfW: a.roadHalfW,
        sidewalkOuter: a.sidewalkOuter
      };
    }
  }
  const last = pts[pts.length - 1];
  return {
    x: last.x,
    y: last.y,
    z: last.z,
    s: LONELY_ROAD_PATH.length,
    tx: 0,
    tz: -1,
    roadHalfW: last.roadHalfW,
    sidewalkOuter: last.sidewalkOuter
  };
}

export function projectToLonelyRoad(x, z, maxS = LONELY_ROAD_WALKABLE_LENGTH) {
  const pts = LONELY_ROAD_PATH.pts;
  let bestDistSq = Infinity;
  let bestX = pts[0].x;
  let bestZ = pts[0].z;
  let bestS = 0;

  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    if (a.s >= maxS) break;

    let bx = b.x;
    let bz = b.z;
    let bs = b.s;
    if (b.s > maxS) {
      const segLen = Math.max(1e-5, b.s - a.s);
      const frac = (maxS - a.s) / segLen;
      bx = a.x + (b.x - a.x) * frac;
      bz = a.z + (b.z - a.z) * frac;
      bs = maxS;
    }

    const abx = bx - a.x;
    const abz = bz - a.z;
    const abLenSq = abx * abx + abz * abz || 1e-6;
    const t = clamp(((x - a.x) * abx + (z - a.z) * abz) / abLenSq, 0, 1);
    const px = a.x + abx * t;
    const pz = a.z + abz * t;
    const dx = x - px;
    const dz = z - pz;
    const distSq = dx * dx + dz * dz;
    if (distSq < bestDistSq) {
      bestDistSq = distSq;
      bestX = px;
      bestZ = pz;
      bestS = a.s + (bs - a.s) * t;
    }
  }

  return {
    dist: Math.sqrt(bestDistSq),
    x: bestX,
    z: bestZ,
    s: bestS,
    walkableHalfW: WALKABLE_HALF_WIDTH
  };
}

export function getLonelyRoadCrossSectionHeight(roadY, absOffset) {
  // Subtle drainage camber across the dark wet concrete roadbed
  if (absOffset <= ROAD_HALF_WIDTH) {
    const t = absOffset / ROAD_HALF_WIDTH;
    const camber = (1.0 - t * t) * 0.028;
    return roadY + camber;
  }
  // Raised curb step and flat pedestrian sidewalk pathway on both sides
  if (absOffset <= SIDEWALK_OUTER) {
    const curbRamp = smoothstep(absOffset, ROAD_HALF_WIDTH, SIDEWALK_INNER);
    return roadY + curbRamp * CURB_HEIGHT;
  }
  return roadY + CURB_HEIGHT;
}

function evalRoadsideEmbankmentHeight(x, z, absD, roadY) {
  const shoulderBlend = smoothstep(absD, SIDEWALK_OUTER, SIDEWALK_OUTER + 0.85);
  const ditchDip = Math.sin(clamp((absD - SIDEWALK_OUTER) / 1.45, 0, 1) * Math.PI) * -0.10;
  const nearBank = smoothstep(absD, SIDEWALK_OUTER + 0.65, SIDEWALK_OUTER + 5.4) * 1.05;
  const outerWoodSlope = smoothstep(absD, SIDEWALK_OUTER + 3.5, SIDEWALK_OUTER + 22.0) * 3.1;
  const forestUndulation =
    smoothstep(absD, SIDEWALK_OUTER + 0.5, SIDEWALK_OUTER + 4.0) *
    (Math.sin(x * 0.24 + z * 0.16) * 0.42 + Math.cos(x * 0.48 - z * 0.28) * 0.22);

  return roadY + CURB_HEIGHT * (1.0 - shoulderBlend * 0.12) + ditchDip + nearBank + outerWoodSlope + forestUndulation;
}

export function getLonelyRoadGroundMeshHeight(x, z) {
  const cx = getLonelyRoadCenterX(z);
  const absD = Math.abs(x - cx);
  const roadY = getLonelyRoadElevation(z);

  // Recess the wooded ground mesh cleanly underneath the concrete road & sidewalk ribbons
  if (absD <= SIDEWALK_OUTER - 0.06) {
    return roadY - 0.06;
  }
  if (absD < SIDEWALK_OUTER + 0.25) {
    const edgeT = smoothstep(absD, SIDEWALK_OUTER - 0.06, SIDEWALK_OUTER + 0.25);
    const outerY = evalRoadsideEmbankmentHeight(x, z, absD, roadY);
    return roadY - 0.06 + (outerY - (roadY - 0.06)) * edgeT;
  }
  return evalRoadsideEmbankmentHeight(x, z, absD, roadY);
}

export function getLonelyRoadTerrainHeight(x, z) {
  const cx = getLonelyRoadCenterX(z);
  const absD = Math.abs(x - cx);
  const roadY = getLonelyRoadElevation(z);

  if (absD <= SIDEWALK_OUTER) {
    return getLonelyRoadCrossSectionHeight(roadY, absD);
  }
  return evalRoadsideEmbankmentHeight(x, z, absD, roadY);
}
