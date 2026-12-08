import {
  DRIVEWAY_GARAGE_Z,
  DRIVEWAY_MAX_X,
  DRIVEWAY_MIN_X,
  DRIVEWAY_STREET_Z,
  getBellaDrivewayHeight,
  getBellaTerrainHeight,
  STREET_Y
} from '../destinations/BellaHouseSpec.js';

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function smoothstep(x, min, max) {
  if (x <= min) return 0;
  if (x >= max) return 1;
  const t = (x - min) / (max - min);
  return t * t * (3 - 2 * t);
}

// Continuous lonely wet concrete road corridor heading toward -Z and opening onto Swan Street + Bella's House
export const LONELY_ROAD_Z_MAX = 18;
export const LONELY_ROAD_Z_MIN = -182;
export const LONELY_ROAD_START_Z = 6;
export const LONELY_ROAD_RIBBON_END_Z = -118.4; // Tucked right into Swan Street asphalt apron
export const LONELY_ROAD_END_Z = -127.0;        // Path centerline extends into Swan Street center
export const LONELY_ROAD_ENTRY_SPAWN_S = 5.5;
export const LONELY_ROAD_RETURN_PORTAL_S = 1.2;

export const YARD_STREET_WORLD_Y = 1.00;

// Cross-section metrics (meters from road centerline)
export const ROAD_HALF_WIDTH = 2.35;       // 4.70m wet dark-grey concrete roadbed
export const CURB_WIDTH = 0.16;            // Raised concrete curb lip
export const CURB_HEIGHT = 0.11;           // Sidewalk deck height above road gutter
export const SIDEWALK_INNER = ROAD_HALF_WIDTH + CURB_WIDTH; // 2.51m
export const SIDEWALK_OUTER = SIDEWALK_INNER + 1.38;        // 3.89m twin flanking pathways
export const WALKABLE_HALF_WIDTH = SIDEWALK_OUTER - 0.34;   // 3.55m (road + both sidewalks)

// Straighten cleanly ahead of the clearing so Bella's house & golden maples greet the walker dead-ahead
const CURVE_PIVOT_D = 112.0;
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
  const farDrift = smoothstep(s, 92.0, 120.0) * -0.45;
  const base = gentleRise + rollingDip + farDrift;
  const yardLevelBlend = smoothstep(s, 96.0, 114.0);
  return base + (YARD_STREET_WORLD_Y - base) * yardLevelBlend;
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

// Compute world-space yard anchor aligned squarely at the end of the straight lonely-road extension
const _endPt = LONELY_ROAD_PATH.pts[LONELY_ROAD_PATH.pts.length - 1];
const _tLen = Math.hypot(CURVE_PIVOT_SLOPE, 1) || 1;
const _tx = CURVE_PIVOT_SLOPE / _tLen;
const _tz = -1 / _tLen;
const _rx = -_tz;
const _rz = _tx;
const _endLocalZ = 15.0; // Path endpoint sits at local hz = +15.0 (right on Swan Street in front of house)

export const LONELY_ROAD_YARD_ORIGIN = {
  x: _endPt.x + _tx * _endLocalZ,
  y: YARD_STREET_WORLD_Y - STREET_Y, // 1.00 - (-0.22) = 1.22m world base
  z: _endPt.z + _tz * _endLocalZ,
  yaw: Math.atan2(-_tx, -_tz),
  tx: _tx,
  tz: _tz,
  rx: _rx,
  rz: _rz,
  yardCenterS: _endPt.s + _endLocalZ
};

// Auto-walk arrives gently onto Swan Street at local hz = +16.2 facing Bella's House & both maples
export const LONELY_ROAD_ARRIVAL_LOCAL_Z = 16.2;
export const LONELY_ROAD_WALKABLE_LENGTH = LONELY_ROAD_YARD_ORIGIN.yardCenterS - LONELY_ROAD_ARRIVAL_LOCAL_Z;
export const LONELY_ROAD_HOUSE_VIEW_S = LONELY_ROAD_YARD_ORIGIN.yardCenterS - 18.2;

export function worldToHouseLocal(wx, wz) {
  const dx = wx - LONELY_ROAD_YARD_ORIGIN.x;
  const dz = wz - LONELY_ROAD_YARD_ORIGIN.z;
  return {
    hx: dx * LONELY_ROAD_YARD_ORIGIN.rx + dz * LONELY_ROAD_YARD_ORIGIN.rz,
    hz: -(dx * LONELY_ROAD_YARD_ORIGIN.tx + dz * LONELY_ROAD_YARD_ORIGIN.tz)
  };
}

export function houseLocalToWorld(hx, hz) {
  return {
    wx: LONELY_ROAD_YARD_ORIGIN.x + LONELY_ROAD_YARD_ORIGIN.rx * hx - LONELY_ROAD_YARD_ORIGIN.tx * hz,
    wz: LONELY_ROAD_YARD_ORIGIN.z + LONELY_ROAD_YARD_ORIGIN.rz * hx - LONELY_ROAD_YARD_ORIGIN.tz * hz
  };
}

export function getSidewalkCurbScaleAtWorldZ(wz) {
  // Smoothly taper raised road sidewalks down to flush street level over the 3.4m before Swan Street mouth
  const localZ = LONELY_ROAD_YARD_ORIGIN.yardCenterS - getLonelyRoadProgressS(wz);
  return smoothstep(localZ, 24.0, 27.6);
}

export function isInsideLonelyRoadHouseClearing(wx, wz, pad = 0) {
  const { hx, hz } = worldToHouseLocal(wx, wz);
  if (hz <= 23.6 + pad && hz >= -29.0 - pad && Math.abs(hx) <= 24.5 + pad) {
    return true;
  }
  if (hz <= 26.5 + pad && hz >= 22.8 && Math.abs(hx) <= 7.8 + pad) {
    return true;
  }
  return false;
}

export function sampleLonelyRoadAtS(s) {
  const pts = LONELY_ROAD_PATH.pts;
  if (s > LONELY_ROAD_PATH.length) {
    const extra = s - LONELY_ROAD_PATH.length;
    const last = pts[pts.length - 1];
    return {
      x: last.x + _tx * extra,
      y: last.y,
      z: last.z + _tz * extra,
      s,
      tx: _tx,
      tz: _tz,
      roadHalfW: last.roadHalfW,
      sidewalkOuter: last.sidewalkOuter
    };
  }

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
    tx: _tx,
    tz: _tz,
    roadHalfW: last.roadHalfW,
    sidewalkOuter: last.sidewalkOuter
  };
}

export function projectToLonelyRoad(x, z, maxS = LONELY_ROAD_PATH.length) {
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

export function getLonelyRoadCrossSectionHeight(roadY, absOffset, curbScale = 1.0) {
  if (absOffset <= ROAD_HALF_WIDTH) {
    const t = absOffset / ROAD_HALF_WIDTH;
    const camber = (1.0 - t * t) * 0.028 * curbScale;
    return roadY + camber;
  }
  if (absOffset <= SIDEWALK_OUTER) {
    const curbRamp = smoothstep(absOffset, ROAD_HALF_WIDTH, SIDEWALK_INNER);
    return roadY + curbRamp * CURB_HEIGHT * curbScale;
  }
  return roadY + CURB_HEIGHT * curbScale;
}

function evalRoadsideEmbankmentHeight(x, z, absD, roadY, curbScale = 1.0) {
  const shoulderBlend = smoothstep(absD, SIDEWALK_OUTER, SIDEWALK_OUTER + 0.85);
  const ditchDip = Math.sin(clamp((absD - SIDEWALK_OUTER) / 1.45, 0, 1) * Math.PI) * -0.10;
  const nearBank = smoothstep(absD, SIDEWALK_OUTER + 0.65, SIDEWALK_OUTER + 5.4) * 1.05;
  const outerWoodSlope = smoothstep(absD, SIDEWALK_OUTER + 3.5, SIDEWALK_OUTER + 22.0) * 3.1;
  const forestUndulation =
    smoothstep(absD, SIDEWALK_OUTER + 0.5, SIDEWALK_OUTER + 4.0) *
    (Math.sin(x * 0.24 + z * 0.16) * 0.42 + Math.cos(x * 0.48 - z * 0.28) * 0.22);

  return roadY + CURB_HEIGHT * curbScale * (1.0 - shoulderBlend * 0.12) + ditchDip + nearBank + outerWoodSlope + forestUndulation;
}

export function getLonelyRoadTerrainHeight(x, z) {
  const cx = getLonelyRoadCenterX(z);
  const absD = Math.abs(x - cx);
  const roadY = getLonelyRoadElevation(z);
  const { hx, hz } = worldToHouseLocal(x, z);

  const curbScale = smoothstep(hz, 24.0, 27.6);
  const corridorY = absD <= SIDEWALK_OUTER
    ? getLonelyRoadCrossSectionHeight(roadY, absD, curbScale)
    : evalRoadsideEmbankmentHeight(x, z, absD, roadY, curbScale);

  // Smoothly blend lonely road & woodland banks into Bella's House yard, Swan Street, driveway drop & outer side drop
  const yardMaskZ = (1.0 - smoothstep(hz, 21.8, 27.8)) * smoothstep(hz, -32.0, -24.0);
  const yardMaskX = 1.0 - smoothstep(Math.abs(hx), 24.5, 34.5);
  const yardMask = yardMaskZ * yardMaskX;

  if (yardMask <= 0.001) {
    return corridorY;
  }

  const yardY = LONELY_ROAD_YARD_ORIGIN.y + getBellaTerrainHeight(hx, hz);
  if (yardMask >= 0.999) {
    return yardY;
  }
  return corridorY + (yardY - corridorY) * yardMask;
}

export function getLonelyRoadGroundMeshHeight(x, z) {
  const cx = getLonelyRoadCenterX(z);
  const absD = Math.abs(x - cx);
  const roadY = getLonelyRoadElevation(z);
  const { hx, hz } = worldToHouseLocal(x, z);

  let y = getLonelyRoadTerrainHeight(x, z);

  // Recess ground mesh cleanly underneath the concrete lonely road & sidewalk ribbons
  if (z >= LONELY_ROAD_RIBBON_END_Z - 0.5) {
    if (absD <= SIDEWALK_OUTER - 0.06) {
      y = Math.min(y, roadY - 0.06);
    } else if (absD < SIDEWALK_OUTER + 0.25) {
      const edgeT = smoothstep(absD, SIDEWALK_OUTER - 0.06, SIDEWALK_OUTER + 0.25);
      y = (roadY - 0.06) + (y - (roadY - 0.06)) * edgeT;
    }
  }

  // Recess road terrain mesh underneath Bella's crisp lawn, Swan Street & driveway drop so zero z-fighting happens
  const underYardX = 1.0 - smoothstep(Math.abs(hx), 19.5, 24.0);
  const underYardZ = smoothstep(hz, -22.5, -18.0) * (1.0 - smoothstep(hz, 23.6, 24.6));
  const recess = underYardX * underYardZ;
  if (recess > 0.001) {
    y -= 0.14 * recess;
  }

  // Also explicitly recess beneath driveway slab
  if (
    hx >= DRIVEWAY_MIN_X + 0.02 &&
    hx <= DRIVEWAY_MAX_X - 0.02 &&
    hz >= DRIVEWAY_GARAGE_Z - 0.1 &&
    hz <= DRIVEWAY_STREET_Z + 0.1
  ) {
    const dY = LONELY_ROAD_YARD_ORIGIN.y + getBellaDrivewayHeight(hz) - 0.12;
    y = Math.min(y, dY);
  }

  return y;
}
