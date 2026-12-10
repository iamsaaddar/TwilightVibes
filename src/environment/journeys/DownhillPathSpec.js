function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function smoothstep(x, min, max) {
  if (x <= min) return 0;
  if (x >= max) return 1;
  const t = (x - min) / (max - min);
  return t * t * (3 - 2 * t);
}

// Independent ~102m downward rocky ravine corridor heading roughly toward -Z (from z = +4 to z = -98)
export const DOWNHILL_Z_MAX = 14;
export const DOWNHILL_Z_MIN = -112;
export const DOWNHILL_START_Z = 4;
export const DOWNHILL_END_Z = -98;
export const DOWNHILL_ENTRY_SPAWN_S = 4.2;
export const DOWNHILL_RETURN_PORTAL_S = 1.1;

const CURVE_PIVOT_D = 88.0;
const evalCurve = (d) => {
  const ramp = smoothstep(d, 6.0, 22.0);
  return (
    ramp * (
      Math.sin(d * 0.064) * 4.2
      - Math.sin(d * 0.031) * 2.1
      + Math.sin(d * 0.135) * 0.38
    )
  );
};
const CURVE_PIVOT_X = evalCurve(CURVE_PIVOT_D);
const CURVE_PIVOT_SLOPE = (() => {
  const eps = 0.25;
  return (evalCurve(CURVE_PIVOT_D + eps) - evalCurve(CURVE_PIVOT_D - eps)) / (2 * eps);
})();

export function getDownhillCenterX(z) {
  // Natural winding ravine bends that straighten cleanly into the twin-tree arch entrance
  const d = Math.max(0, DOWNHILL_START_Z - z);
  if (d > CURVE_PIVOT_D) {
    return CURVE_PIVOT_X + CURVE_PIVOT_SLOPE * (d - CURVE_PIVOT_D);
  }
  return evalCurve(d);
}

export function getDownhillProgressS(z) {
  return Math.max(0, DOWNHILL_START_Z - z);
}

export function getDownhillRockiness(s) {
  // Brief woodland threshold (0..12m), then steep wet rocky alleyway
  return smoothstep(s, 10.0, 22.0);
}

export function getDownhillTrailElevation(z) {
  const s = getDownhillProgressS(z);

  // 0..12m: gentle woodland threshold drop (0 -> -0.96m)
  const gentleDrop = -Math.min(s, 12.0) * 0.08;

  // 10..28m: noticeable steeper initial drop (-7.8m)
  const lowerDrop = -smoothstep(s, 10.0, 28.0) * 7.8;

  // 18..88m: steady steep downward rocky scramble (-42.0m)
  const mainSpan = clamp((s - 18.0) / 70.0, 0, 1);
  const mainDrop = -(mainSpan * 0.60 + mainSpan * mainSpan * (3 - 2 * mainSpan) * 0.40) * 42.0;

  // 84..96m: bottom easing onto a flat threshold landing in front of the twin-tree arch
  const landingEase = -smoothstep(s, 84.0, 96.0) * 2.2;

  // Uneven rocky ledges & descending stone steps along the steep trail, leveling cleanly at the landing
  const landingFlatFade = 1.0 - smoothstep(s, 86.0, 95.0);
  const rockShelves =
    getDownhillRockiness(s) *
    landingFlatFade *
    (Math.sin(s * 0.72) * 0.22 + Math.sin(s * 1.48) * 0.09);

  return gentleDrop + lowerDrop + mainDrop + landingEase + rockShelves;
}

export function getDownhillTrailHalfWidth(z) {
  const s = getDownhillProgressS(z);
  // Very tight 2.0-2.4m enclosed rocky alleyway (halfW ~ 1.04-1.15m), easing slightly at arch threshold
  const entryTaper = (1.0 - smoothstep(s, 2.0, 14.0)) * 0.18;
  const archFlare = smoothstep(s, 91.0, 98.5) * 0.24;
  return clamp(1.06 + entryTaper + archFlare, 1.0, 1.32);
}

function buildPolylineSamples() {
  const pts = [];
  let totalS = 0;
  const stepZ = 0.6;
  for (let z = DOWNHILL_START_Z; z >= DOWNHILL_END_Z; z -= stepZ) {
    const x = getDownhillCenterX(z);
    if (pts.length > 0) {
      const prev = pts[pts.length - 1];
      totalS += Math.hypot(x - prev.x, z - prev.z);
    }
    pts.push({
      x,
      z,
      y: getDownhillTrailElevation(z),
      s: totalS,
      halfW: getDownhillTrailHalfWidth(z),
      rockiness: getDownhillRockiness(totalS)
    });
  }
  return { pts, length: totalS };
}

export const DOWNHILL_PATH = buildPolylineSamples();
export const DOWNHILL_ARCH_S = Math.max(96.0, DOWNHILL_PATH.length - 4.4);
export const DOWNHILL_WALKABLE_LENGTH = DOWNHILL_ARCH_S - 0.35;
export const DOWNHILL_ARCH_TRIGGER_S = DOWNHILL_ARCH_S - 1.35;
export const DOWNHILL_END_STOP_S = DOWNHILL_WALKABLE_LENGTH;

export function sampleDownhillAtS(s) {
  const pts = DOWNHILL_PATH.pts;
  const clamped = clamp(s, 0, DOWNHILL_PATH.length);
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
    s: DOWNHILL_PATH.length,
    tx: 0,
    tz: -1,
    halfW: last.halfW,
    rockiness: last.rockiness
  };
}

export function projectToDownhillPath(x, z, maxS = DOWNHILL_WALKABLE_LENGTH) {
  const pts = DOWNHILL_PATH.pts;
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

export function getDownhillTerrainHeight(x, z) {
  const cx = getDownhillCenterX(z);
  const d = Math.abs(x - cx);
  const s = getDownhillProgressS(z);
  const halfW = getDownhillTrailHalfWidth(z);
  const trailY = getDownhillTrailElevation(z);
  const rock = getDownhillRockiness(s);
  const landingFlatFade = 1.0 - smoothstep(s, 86.0, 95.0);

  // Uneven rocky trail ground profile (replaces smooth flat footpath)
  const onTrailMask = 1.0 - smoothstep(d, halfW * 0.45, halfW + 0.55);
  const unevenRockGround =
    onTrailMask *
    rock *
    landingFlatFade *
    (Math.sin(x * 1.65 + z * 0.92) * 0.09 + Math.cos(x * 2.35 - z * 1.45) * 0.06);
  const trailShoulderLip = smoothstep(d, halfW * 0.58, halfW + 0.25) * 0.05;

  // Gentle earthen mossy side banks concealed under dense flanking vegetation (no exposed rocky cliffs)
  const nearBank = smoothstep(d, halfW + 0.15, halfW + 2.4) * 0.65;
  const outerBank = smoothstep(d, halfW + 2.0, halfW + 7.5) * 1.15;
  const soilUndulation =
    smoothstep(d, halfW + 0.25, halfW + 2.8) *
    (Math.sin(x * 0.28 + z * 0.22) * 0.18 + Math.cos(x * 0.48 - z * 0.34) * 0.10);

  // Behind the twin-tree arch entrance, keep ground level flat/low so only the glowing doorway occupies the opening
  const pastArchMask = 1.0 - smoothstep(s, DOWNHILL_ARCH_S - 1.5, DOWNHILL_ARCH_S + 2.0);
  const sideRise = (nearBank + outerBank + soilUndulation) * (0.28 + 0.72 * pastArchMask);

  return trailY + unevenRockGround + trailShoulderLip + sideRise;
}
