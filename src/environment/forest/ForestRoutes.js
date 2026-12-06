import { WORLD_SETTINGS } from '../../config/settings.js';
import { getTrailCenterX } from '../Trails.js';

export const JUNCTION_Z = -WORLD_SETTINGS.junctionTargetDistance;
export const JUNCTION_X = getTrailCenterX(JUNCTION_Z);
export const PLAZA_CENTER_Z = JUNCTION_Z - 2.0;

const ZONE_MIN_Z = JUNCTION_Z - 36;
const ZONE_MAX_Z = JUNCTION_Z + 22;

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function smoothstep(x, min, max) {
  if (x <= min) return 0;
  if (x >= max) return 1;
  const t = (x - min) / (max - min);
  return t * t * (3 - 2 * t);
}

// Compute incoming trail tangent at junction entry (walking toward -Z)
const _slope = (getTrailCenterX(JUNCTION_Z - 0.25) - getTrailCenterX(JUNCTION_Z + 0.25)) / 0.5;
const _tLen = Math.hypot(_slope, -1);
const _tx = _slope / _tLen;
const _tz = -1 / _tLen;

function sampleCubicBezier(p0, p1, p2, p3, steps = 36) {
  const pts = [];
  let totalLen = 0;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    const u2 = u * u;
    const t2 = t * t;
    const b0 = u2 * u;
    const b1 = 3 * u2 * t;
    const b2 = 3 * u * t2;
    const b3 = t2 * t;
    const x = b0 * p0.x + b1 * p1.x + b2 * p2.x + b3 * p3.x;
    const z = b0 * p0.z + b1 * p1.z + b2 * p2.z + b3 * p3.z;
    if (i > 0) {
      totalLen += Math.hypot(x - pts[i - 1].x, z - pts[i - 1].z);
    }
    pts.push({ x, z, s: totalLen, t });
  }
  return { pts, length: totalLen };
}

function makeBranch(id, endDX, endDZ, p1DX, p1DZ, p2DX, p2DZ, width) {
  const startZ = JUNCTION_Z - 1.2;
  const p0 = { x: JUNCTION_X, z: startZ };
  const p1 = { x: JUNCTION_X + _tx * 2.5 + p1DX, z: startZ + _tz * 2.5 + p1DZ };
  const p2 = { x: JUNCTION_X + p2DX, z: startZ + p2DZ };
  const p3 = { x: JUNCTION_X + endDX, z: startZ + endDZ };
  const { pts, length } = sampleCubicBezier(p0, p1, p2, p3, 36);
  return {
    id,
    width,
    walkableLength: length - 0.8,
    length,
    pts
  };
}

export const JUNCTION_ROUTES = {
  centerX: JUNCTION_X,
  centerZ: JUNCTION_Z,
  plazaCenterZ: PLAZA_CENTER_Z,
  plazaRadius: 4.4,
  plazaDirtRadius: 4.7,
  approachStartZ: JUNCTION_Z + 20,
  zoneMinZ: ZONE_MIN_Z,
  zoneMaxZ: ZONE_MAX_Z,
  branches: {
    left: makeBranch('left', -17.5, -21.5, -2.0, -3.4, -9.2, -12.8, 2.75),
    center: makeBranch('center', -0.35, -25.5, 0.05, -4.5, -0.7, -15.5, 2.85),
    right: makeBranch('right', 17.5, -21.5, 2.0, -3.4, 9.2, -12.8, 2.75)
  }
};

export const BRANCH_LIST = [
  JUNCTION_ROUTES.branches.left,
  JUNCTION_ROUTES.branches.center,
  JUNCTION_ROUTES.branches.right
];

export const FIRST_PATHWAY_PORTAL_S = 11.5;

export function sampleBranchAtDistance(branch, s) {
  const pts = branch.pts;
  const clampedS = clamp(s, 0, branch.length);
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    if (clampedS <= b.s || i === pts.length - 1) {
      const segLen = Math.max(1e-5, b.s - a.s);
      const frac = clamp((clampedS - a.s) / segLen, 0, 1);
      const x = a.x + (b.x - a.x) * frac;
      const z = a.z + (b.z - a.z) * frac;
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const dLen = Math.hypot(dx, dz) || 1;
      return {
        x,
        z,
        s: clampedS,
        tx: dx / dLen,
        tz: dz / dLen
      };
    }
  }
  const last = pts[pts.length - 1];
  return { x: last.x, z: last.z, s: branch.length, tx: 0, tz: -1 };
}

export function projectOntoBranch(branchId, x, z) {
  const br = JUNCTION_ROUTES.branches[branchId];
  if (!br) return null;
  return nearestPointOnPolyline(x, z, br.pts, br.walkableLength);
}

function nearestPointOnPolyline(x, z, pts, maxS = Infinity) {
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
    s: bestS
  };
}

// Minimum signed edge distance to the clearing plaza, approach neck, or any of the 3 pathways
export function minClearanceFromJunctionPaths(x, z) {
  let minEdge = Math.hypot(x - JUNCTION_X, z - PLAZA_CENTER_Z) - JUNCTION_ROUTES.plazaDirtRadius;

  if (z >= JUNCTION_Z - 1.5 && z <= JUNCTION_Z + 18) {
    const neckEdge = Math.abs(x - getTrailCenterX(z)) - 1.65;
    if (neckEdge < minEdge) minEdge = neckEdge;
  }

  for (let i = 0; i < BRANCH_LIST.length; i++) {
    const br = BRANCH_LIST[i];
    const hit = nearestPointOnPolyline(x, z, br.pts, br.length);
    const edge = hit.dist - br.width * 0.5;
    if (edge < minEdge) minEdge = edge;
  }
  return minEdge;
}

// Reusable point-in-junction terrain flattening/grooving/dirt query (allocation-free)
const _groundResult = {
  flatten: 0,
  groove: 0,
  dirt: 0,
  mainTrailFade: 1
};

export function getJunctionGroundInfo(x, z) {
  if (z < ZONE_MIN_Z || z > ZONE_MAX_Z) return null;

  let bestClearanceDist = Math.hypot(x - JUNCTION_X, z - PLAZA_CENTER_Z) - JUNCTION_ROUTES.plazaDirtRadius;

  // All three clear diverging branches
  for (let i = 0; i < BRANCH_LIST.length; i++) {
    const br = BRANCH_LIST[i];
    const hit = nearestPointOnPolyline(x, z, br.pts, br.length);
    const edgeOffset = hit.dist - br.width * 0.5;
    if (edgeOffset < bestClearanceDist) bestClearanceDist = edgeOffset;
  }

  // Smooth fade-out of the original straight -Z main trail just past the clearing hub
  const mainTrailFade = z >= JUNCTION_Z
    ? 1
    : smoothstep(z, JUNCTION_Z - 4.0, JUNCTION_Z + 0.5);

  const flatten = 1.0 - smoothstep(bestClearanceDist, 0.4, 3.6);
  const groove = (1.0 - smoothstep(bestClearanceDist, -0.5, 1.1)) * -0.07;
  const dirt = 1.0 - smoothstep(bestClearanceDist, -0.35, 1.35);

  _groundResult.flatten = flatten;
  _groundResult.groove = groove;
  _groundResult.dirt = dirt;
  _groundResult.mainTrailFade = mainTrailFade;
  return _groundResult;
}

export function isForkNearJunction(zStart, _zEnd) {
  return zStart <= JUNCTION_Z + 30;
}

function isClearOfJunction(x, z, clearance) {
  if (z >= JUNCTION_Z - 1.5 && z <= JUNCTION_Z + 18) {
    const neckClear = 1.65 + clearance * 0.55;
    if (Math.abs(x - getTrailCenterX(z)) < neckClear) {
      return false;
    }
  }
  const plazaDist = Math.hypot(x - JUNCTION_X, z - PLAZA_CENTER_Z);
  if (plazaDist < JUNCTION_ROUTES.plazaDirtRadius + clearance) {
    return false;
  }
  for (let i = 0; i < BRANCH_LIST.length; i++) {
    const br = BRANCH_LIST[i];
    const hit = nearestPointOnPolyline(x, z, br.pts, br.length + 1.5);
    if (hit.dist < br.width * 0.5 + clearance) {
      return false;
    }
  }
  return true;
}

export function resolveJunctionExclusionX(x, z, clearance = 2.2) {
  if (z < ZONE_MIN_Z || z > ZONE_MAX_Z) return x;
  if (isClearOfJunction(x, z, clearance)) return x;

  const trailX = getTrailCenterX(z);
  const side = x >= (z >= JUNCTION_Z ? trailX : JUNCTION_X) ? 1 : -1;
  let pushedX = x;

  for (let pass = 0; pass < 6; pass++) {
    if (z >= JUNCTION_Z - 1.5 && z <= JUNCTION_Z + 18) {
      const neckClear = 1.65 + clearance * 0.55;
      if (Math.abs(pushedX - trailX) < neckClear) {
        const target = trailX + side * (neckClear + 0.25);
        pushedX = side > 0 ? Math.max(pushedX, target) : Math.min(pushedX, target);
      }
    }

    const plazaDist = Math.hypot(pushedX - JUNCTION_X, z - PLAZA_CENTER_Z);
    const outerRadius = JUNCTION_ROUTES.plazaDirtRadius + clearance;
    if (plazaDist < outerRadius) {
      const dz = z - PLAZA_CENTER_Z;
      const rem = Math.sqrt(Math.max(0.25, outerRadius * outerRadius - dz * dz));
      const target = JUNCTION_X + side * (Math.max(rem, 4.8) + 0.35);
      pushedX = side > 0 ? Math.max(pushedX, target) : Math.min(pushedX, target);
    }

    for (let i = 0; i < BRANCH_LIST.length; i++) {
      const br = BRANCH_LIST[i];
      const hit = nearestPointOnPolyline(pushedX, z, br.pts, br.length + 1.5);
      const minClear = br.width * 0.5 + clearance;
      if (hit.dist < minClear) {
        const target = hit.x + side * (minClear + 0.35);
        pushedX = side > 0 ? Math.max(pushedX, target) : Math.min(pushedX, target);
      }
    }

    if (isClearOfJunction(pushedX, z, clearance)) break;
    pushedX += side * 0.5;
  }

  return clamp(pushedX, trailX - 28, trailX + 28);
}
