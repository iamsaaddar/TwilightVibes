function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function smoothstep(x, min, max) {
  if (x <= min) return 0;
  if (x >= max) return 1;
  const t = (x - min) / (max - min);
  return t * t * (3 - 2 * t);
}

// Independent mountain-climbing switchback corridor heading roughly toward -Z (from z = +4 to z = -120)
export const UPHILL_Z_MIN = -134;
export const UPHILL_Z_MAX = 14;
export const UPHILL_START_Z = 4;
export const UPHILL_END_Z = -120;
export const UPHILL_ENTRY_SPAWN_S = 4.5;
export const UPHILL_RETURN_PORTAL_S = 1.1;

const CURVE_PIVOT_D = 106.0;
const CURVE_PIVOT_X = (() => {
  const ramp = smoothstep(CURVE_PIVOT_D, 8.0, 26.0);
  return (
    ramp * (
      Math.sin(CURVE_PIVOT_D * 0.068) * 5.6
      - Math.sin(CURVE_PIVOT_D * 0.032) * 3.1
      + Math.sin(CURVE_PIVOT_D * 0.145) * 0.55
    )
  );
})();
const CURVE_PIVOT_SLOPE = (() => {
  const eps = 0.25;
  const f = (d) => {
    const ramp = smoothstep(d, 8.0, 26.0);
    return (
      ramp * (
        Math.sin(d * 0.068) * 5.6
        - Math.sin(d * 0.032) * 3.1
        + Math.sin(d * 0.145) * 0.55
      )
    );
  };
  return (f(CURVE_PIVOT_D + eps) - f(CURVE_PIVOT_D - eps)) / (2 * eps);
})();

export function getUphillCenterX(z) {
  // Dramatic mountain switchback bends easing straight into the summit cave wall
  const d = Math.max(0, UPHILL_START_Z - z);
  if (d > CURVE_PIVOT_D) {
    return CURVE_PIVOT_X + CURVE_PIVOT_SLOPE * (d - CURVE_PIVOT_D);
  }
  const ramp = smoothstep(d, 8.0, 26.0);
  return (
    ramp * (
      Math.sin(d * 0.068) * 5.6
      - Math.sin(d * 0.032) * 3.1
      + Math.sin(d * 0.145) * 0.55
    )
  );
}

export function getUphillProgressS(z) {
  return Math.max(0, UPHILL_START_Z - z);
}

export function getUphillRockiness(s) {
  // Woodland floor for first ~15m, then transitions rapidly into rocky mountain terrain
  return smoothstep(s, 14.0, 30.0);
}

export function getUphillTrailElevation(z) {
  const s = getUphillProgressS(z);
  // 0..16m: gentle woodland entry (0 -> 0.55m)
  const gentleEntry = Math.min(s, 18.0) * 0.032;

  // 16..34m: steep rocky foothill kick-up (~15-24 deg)
  const lowerClimb = smoothstep(s, 15.0, 36.0) * 5.2;

  // 34..98m: sustained steep vertical mountain climb (~26-33 deg pitches, rising ~34m)
  const mainPitchSpan = clamp((s - 22.0) / 78.0, 0, 1);
  const mainClimb = (mainPitchSpan * 0.55 + mainPitchSpan * mainPitchSpan * (3 - 2 * mainPitchSpan) * 0.45) * 34.5;

  // 98..112m: summit crest easing onto a level rocky clearing in front of the cave wall
  const summitEase = smoothstep(s, 96.0, 111.0) * 2.1;

  // Natural terraced rock-step shelves along the steep mountain face, leveling cleanly inside the cave
  const caveFlatFade = 1.0 - smoothstep(s, 108.0, 115.0);
  const rockShelves = getUphillRockiness(s) * caveFlatFade * Math.sin(s * 0.52) * 0.22;

  return gentleEntry + lowerClimb + mainClimb + summitEase + rockShelves;
}

export function getUphillTrailHalfWidth(z) {
  const s = getUphillProgressS(z);
  // Widen gently into a summit clearing (s ~ 104..115m), then narrow cleanly into the stone cave opening
  const summitFlare = smoothstep(s, 102.0, 112.0) * 0.95;
  const caveNarrow = smoothstep(s, 114.5, 119.5) * 1.24;
  const rockNarrow = getUphillRockiness(s) * 0.16;
  return clamp(1.52 - rockNarrow + summitFlare - caveNarrow, 1.05, 2.5);
}

function buildPolylineSamples() {
  const pts = [];
  let totalS = 0;
  const stepZ = 0.65;
  for (let z = UPHILL_START_Z; z >= UPHILL_END_Z; z -= stepZ) {
    const x = getUphillCenterX(z);
    if (pts.length > 0) {
      const prev = pts[pts.length - 1];
      totalS += Math.hypot(x - prev.x, z - prev.z);
    }
    pts.push({
      x,
      z,
      y: getUphillTrailElevation(z),
      s: totalS,
      halfW: getUphillTrailHalfWidth(z),
      rockiness: getUphillRockiness(totalS)
    });
  }
  return { pts, length: totalS };
}

export const UPHILL_PATH = buildPolylineSamples();
export const UPHILL_CAVE_MOUTH_S = Math.max(108.0, UPHILL_PATH.length - 9.2);
export const UPHILL_CAVE_RETREAT_S = UPHILL_CAVE_MOUTH_S - 4.4;
export const UPHILL_CAVE_TRIGGER_S = UPHILL_CAVE_MOUTH_S + 4.4;
export const UPHILL_CAVE_END_S = UPHILL_PATH.length - 0.6;
export const UPHILL_WALKABLE_LENGTH = UPHILL_CAVE_TRIGGER_S + 1.4;

export function sampleUphillAtS(s) {
  const pts = UPHILL_PATH.pts;
  const clamped = clamp(s, 0, UPHILL_PATH.length);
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
        halfW: a.halfW + (b.halfW - a.halfW) * frac,
        rockiness: a.rockiness + (b.rockiness - a.rockiness) * frac
      };
    }
  }
  const last = pts[pts.length - 1];
  return {
    x: last.x,
    y: last.y,
    z: last.z,
    s: UPHILL_PATH.length,
    tx: 0,
    tz: -1,
    halfW: last.halfW,
    rockiness: last.rockiness
  };
}

export function projectToUphillPath(x, z, maxS = UPHILL_WALKABLE_LENGTH) {
  const pts = UPHILL_PATH.pts;
  let bestDistSq = Infinity;
  let bestX = pts[0].x;
  let bestZ = pts[0].z;
  let bestS = 0;
  let bestHalfW = pts[0].halfW;

  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    if (a.s >= maxS) break;

    let bx = b.x;
    let bz = b.z;
    let bs = b.s;
    let bHalfW = b.halfW;
    if (b.s > maxS) {
      const segLen = Math.max(1e-5, b.s - a.s);
      const frac = (maxS - a.s) / segLen;
      bx = a.x + (b.x - a.x) * frac;
      bz = a.z + (b.z - a.z) * frac;
      bHalfW = a.halfW + (b.halfW - a.halfW) * frac;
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
      bestHalfW = a.halfW + (bHalfW - a.halfW) * t;
    }
  }

  return {
    dist: Math.sqrt(bestDistSq),
    x: bestX,
    z: bestZ,
    s: bestS,
    halfW: bestHalfW
  };
}

export function getUphillTerrainHeight(x, z) {
  const cx = getUphillCenterX(z);
  const d = Math.abs(x - cx);
  const s = getUphillProgressS(z);
  const halfW = getUphillTrailHalfWidth(z);
  const rock = getUphillRockiness(s);
  const trailY = getUphillTrailElevation(z);

  // Subtle worn footpath channel along the rocky trail bed (flattens slightly inside the cave floor)
  const groove = (1.0 - smoothstep(d, 0.0, halfW * 0.92)) * -0.05;

  // Steep canyon/ridge slopes framing both sides of the mountain-climbing trail
  const nearWall = smoothstep(d, halfW + 0.15, halfW + 4.8) * (1.1 + rock * 2.2);
  const highRidge = smoothstep(d, halfW + 2.5, halfW + 17.5) * (1.8 + rock * 5.8);
  const cragNoise =
    smoothstep(d, halfW + 0.25, halfW + 4.2) *
    (Math.sin(x * 0.26 + z * 0.19) * 0.65 + Math.cos(x * 0.52 - z * 0.34) * 0.35);

  // Behind the cave back wall (z < UPHILL_END_Z), mountain ridge rises steeply to seal the summit wall
  const backWall = smoothstep(s, UPHILL_START_Z - UPHILL_END_Z + 0.5, UPHILL_START_Z - UPHILL_END_Z + 8.5) * 11.5;

  return trailY + groove + nearWall + highRidge + cragNoise + backWall;
}
