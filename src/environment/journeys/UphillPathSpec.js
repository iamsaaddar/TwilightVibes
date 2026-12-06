function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function smoothstep(x, min, max) {
  if (x <= min) return 0;
  if (x >= max) return 1;
  const t = (x - min) / (max - min);
  return t * t * (3 - 2 * t);
}

// Independent S-curving mountain trail heading roughly toward -Z (from z = +4 to z = -114)
export const UPHILL_Z_MIN = -124;
export const UPHILL_Z_MAX = 14;
export const UPHILL_START_Z = 4;
export const UPHILL_END_Z = -112;
export const UPHILL_ENTRY_SPAWN_S = 4.6;
export const UPHILL_RETURN_PORTAL_S = 1.1;

export function getUphillCenterX(z) {
  // Smooth natural forest curve: gentle left bend into wider climb right, finishing on a scenic overlook
  const d = Math.max(0, UPHILL_START_Z - z);
  return (
    Math.sin(d * 0.048) * 3.8
    - Math.sin(d * 0.022) * 2.2
    + Math.sin(d * 0.11) * 0.45
  );
}

// Distance parameter along -Z from trail start (z = +4 -> s = 0)
export function getUphillProgressS(z) {
  return Math.max(0, UPHILL_START_Z - z);
}

export function getUphillRockiness(s) {
  // 0 in the opening woodland stretch (0..18m), ramps smoothly into rocky climb (18..40m -> 1.0)
  return smoothstep(s, 17.0, 38.0);
}

export function getUphillTrailElevation(z) {
  const s = getUphillProgressS(z);
  // 0..20m: soft nearly-level woodland entry (gradual 0 -> 0.45m)
  const gentleEntry = s * 0.022;
  // 20..104m: sustained rocky uphill climb (~16 deg peak grade, rising ~18.5m total)
  const climbSpan = clamp((s - 18.0) / 84.0, 0, 1);
  // Smooth S-curve climb so the start eases into the incline and the summit levels into an overlook
  const climbS = climbSpan * climbSpan * (3 - 2 * climbSpan);
  // Additional crisp upper-slope rise between s = 32..98m
  const midSlope = smoothstep(s, 22.0, 102.0) * 18.2;
  // Slight undulating natural step shelves on the rocky section
  const rockUndulation = getUphillRockiness(s) * Math.sin(s * 0.34) * 0.12;
  return gentleEntry + climbS * 1.4 + midSlope + rockUndulation;
}

export function getUphillTrailHalfWidth(z) {
  const s = getUphillProgressS(z);
  const summitFlare = smoothstep(s, 104.0, 114.0) * 1.1;
  const rockNarrow = getUphillRockiness(s) * 0.12;
  return 1.55 - rockNarrow + summitFlare;
}

function buildPolylineSamples() {
  const pts = [];
  let totalS = 0;
  const stepZ = 0.75;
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
export const UPHILL_WALKABLE_LENGTH = UPHILL_PATH.length - 1.5;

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

  // Smooth worn path depression along center
  const groove = (1.0 - smoothstep(d, 0.0, halfW * 0.95)) * -0.055;

  // Flanking wooded slopes rise organically on BOTH sides of the trail to form a mountain corridor
  const bankBlend = smoothstep(d, halfW + 0.3, halfW + 14.0);
  const sideRise = bankBlend * (1.8 + rock * 3.1);
  const sideNoise =
    smoothstep(d, halfW + 0.15, halfW + 3.2) *
    (Math.sin(x * 0.24 + z * 0.16) * 0.55 + Math.cos(x * 0.45 - z * 0.28) * 0.28);

  return trailY + groove + sideRise + sideNoise;
}
