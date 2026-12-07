import { getTrailCenterX } from '../Trails.js';
import {
  BRANCH_LIST,
  constrainStartingAreaPosition,
  JUNCTION_ROUTES,
  JUNCTION_X,
  JUNCTION_Z,
  PLAZA_CENTER_Z,
  sampleBranchAtDistance
} from './ForestRoutes.js';

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function smoothstep(x, min, max) {
  if (x <= min) return 0;
  if (x >= max) return 1;
  const t = (x - min) / (max - min);
  return t * t * (3 - 2 * t);
}

function lerpAngle(current, target, alpha) {
  let diff = (target - current) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * alpha;
}

function projectToPolyline(x, z, pts, maxS) {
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

export class JunctionNavigation {
  constructor() {
    this.routes = JUNCTION_ROUTES;
    this.branches = BRANCH_LIST;
    this.hasEnteredPlaza = false;
    this.arrivedAtPlaza = false;
  }

  reset() {
    this.hasEnteredPlaza = false;
    this.arrivedAtPlaza = false;
  }

  isInZone(pos) {
    return pos.z <= JUNCTION_Z + 20;
  }

  shouldControlAutoWalk(pos) {
    if (pos.z > JUNCTION_Z + 2.8) {
      this.reset();
      return false;
    }
    return true;
  }

  getAutoWalkStep(pos, stepDist, dt) {
    this.hasEnteredPlaza = true;

    const hubX = JUNCTION_X;
    const hubZ = PLAZA_CENTER_Z + 1.0;
    const lookX = JUNCTION_X;
    const lookZ = PLAZA_CENTER_Z - 12.0;

    // If Auto-Walk is toggled back on while exploring down one of the 3 branches,
    // guide the player smoothly back along that trail toward the clearing overlook.
    if (pos.z < hubZ - 1.2) {
      let bestBranch = null;
      let bestProj = null;
      for (let i = 0; i < this.branches.length; i++) {
        const br = this.branches[i];
        const proj = projectToPolyline(pos.x, pos.z, br.pts, br.walkableLength);
        if (!bestProj || proj.dist < bestProj.dist) {
          bestProj = proj;
          bestBranch = br;
        }
      }

      if (bestBranch && bestProj && bestProj.dist < 2.4 && bestProj.s > 0.8) {
        const prevS = Math.max(0, bestProj.s - Math.max(0, stepDist));
        const target = sampleBranchAtDistance(bestBranch, prevS);
        const blend = Math.min(1, dt * 4.5 + 0.2);
        const nextX = pos.x + (target.x - pos.x) * blend;
        const nextZ = pos.z + (target.z - pos.z) * blend;
        const ldx = hubX - nextX;
        const ldz = hubZ - nextZ;
        const targetYaw = Math.hypot(ldx, ldz) > 0.05
          ? Math.atan2(-ldx, -ldz)
          : Math.atan2(-(lookX - nextX), -(lookZ - nextZ));
        this.arrivedAtPlaza = false;
        return {
          x: nextX,
          z: nextZ,
          targetYaw,
          arrived: false,
          moved: Math.hypot(nextX - pos.x, nextZ - pos.z),
          lerpAngle
        };
      }
    }

    const toHubX = hubX - pos.x;
    const toHubZ = hubZ - pos.z;
    const distToHub = Math.hypot(toHubX, toHubZ);
    const move = Math.min(distToHub, Math.max(0, stepDist));
    const inv = distToHub > 1e-5 ? move / distToHub : 0;
    const nextX = pos.x + toHubX * inv;
    const nextZ = pos.z + toHubZ * inv;

    const remDist = Math.hypot(hubX - nextX, hubZ - nextZ);
    const arrived = remDist <= 0.14;
    this.arrivedAtPlaza = arrived;

    const targetYaw = Math.atan2(-(lookX - nextX), -(lookZ - nextZ));

    return {
      x: nextX,
      z: nextZ,
      targetYaw,
      arrived,
      moved: Math.hypot(nextX - pos.x, nextZ - pos.z),
      lerpAngle
    };
  }

  constrainPosition(nextPos) {
    constrainStartingAreaPosition(nextPos);
    if (!this.isInZone(nextPos)) {
      return nextPos;
    }

    const x = nextPos.x;
    const z = nextPos.z;

    let bestMargin = Infinity;
    let bestBoundaryX = x;
    let bestBoundaryZ = z;

    // 1. Approach funnel from z = JUNCTION_Z + 20 down to PLAZA_CENTER_Z
    if (z >= PLAZA_CENTER_Z) {
      const clampedZ = clamp(z, PLAZA_CENTER_Z, JUNCTION_Z + 20);
      const trailX = getTrailCenterX(clampedZ);
      const t = smoothstep(clampedZ, JUNCTION_Z + 2.0, JUNCTION_Z + 20);
      const allowedHalf = 1.9 + t * 16.5;
      const dist = Math.abs(x - trailX);
      const margin = dist - allowedHalf;
      if (margin < bestMargin) {
        bestMargin = margin;
        bestBoundaryX = trailX + (x >= trailX ? 1 : -1) * allowedHalf;
        bestBoundaryZ = clampedZ;
      }
    }

    // 2. Widened clearing hub disk
    const plazaR = this.routes.plazaRadius;
    const pDx = x - JUNCTION_X;
    const pDz = z - PLAZA_CENTER_Z;
    const pDist = Math.hypot(pDx, pDz);
    const pMargin = pDist - plazaR;
    if (pMargin < bestMargin) {
      bestMargin = pMargin;
      const inv = pDist > 1e-5 ? plazaR / pDist : 0;
      bestBoundaryX = JUNCTION_X + pDx * inv;
      bestBoundaryZ = PLAZA_CENTER_Z + pDz * inv;
    }

    // 3. All 3 clear diverging trail pathways (Left, Center, Right)
    for (let i = 0; i < this.branches.length; i++) {
      const br = this.branches[i];
      const proj = projectToPolyline(x, z, br.pts, br.walkableLength);
      const allowedR = br.width * 0.45 - smoothstep(proj.s, br.walkableLength - 3.5, br.walkableLength) * 0.22;
      const margin = proj.dist - allowedR;
      if (margin < bestMargin) {
        bestMargin = margin;
        if (proj.dist > 1e-5) {
          const scale = allowedR / proj.dist;
          bestBoundaryX = proj.x + (x - proj.x) * scale;
          bestBoundaryZ = proj.z + (z - proj.z) * scale;
        } else {
          bestBoundaryX = proj.x;
          bestBoundaryZ = proj.z;
        }
      }
    }

    if (bestMargin <= 0) {
      return nextPos;
    }

    nextPos.x = bestBoundaryX;
    nextPos.z = bestBoundaryZ;
    return nextPos;
  }
}
