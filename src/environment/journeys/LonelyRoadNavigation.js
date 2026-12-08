import {
  BELLA_EXPLORE_BOUNDS,
  constrainBellaYardLocal
} from '../destinations/BellaHouseSpec.js';
import {
  houseLocalToWorld,
  LONELY_ROAD_PATH,
  LONELY_ROAD_WALKABLE_LENGTH,
  projectToLonelyRoad,
  sampleLonelyRoadAtS,
  WALKABLE_HALF_WIDTH,
  worldToHouseLocal
} from './LonelyRoadSpec.js';

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function lerpAngle(current, target, alpha) {
  let diff = (target - current) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * alpha;
}

export class LonelyRoadNavigation {
  constructor() {
    this.autoWalkS = 0;
    this.hasSyncedAutoWalk = false;
    this.arrivedAtEnd = false;
  }

  reset() {
    this.autoWalkS = 0;
    this.hasSyncedAutoWalk = false;
    this.arrivedAtEnd = false;
  }

  shouldControlAutoWalk() {
    return true;
  }

  getAutoWalkStep(pos, stepDist, dt) {
    const { hx, hz } = worldToHouseLocal(pos.x, pos.z);
    const proj = projectToLonelyRoad(pos.x, pos.z, LONELY_ROAD_WALKABLE_LENGTH);
    if (!this.hasSyncedAutoWalk || (proj.dist > WALKABLE_HALF_WIDTH + 0.6 && hz > 24.0)) {
      this.autoWalkS = proj.s;
      this.hasSyncedAutoWalk = true;
    }

    // If user wandered sideways on Swan Street/yard and toggled auto-walk near the end, stay gently facing the house
    if (hz <= 20.5 && Math.abs(hx) > WALKABLE_HALF_WIDTH + 0.4) {
      const lookW = houseLocalToWorld(0.0, 2.0);
      const ldx = lookW.wx - pos.x;
      const ldz = lookW.wz - pos.z;
      this.arrivedAtEnd = hz <= 17.5;
      return {
        x: pos.x,
        z: pos.z,
        targetYaw: Math.atan2(-ldx, -ldz),
        targetPitch: 0.045,
        arrived: this.arrivedAtEnd,
        moved: 0,
        lerpAngle
      };
    }

    const cur = sampleLonelyRoadAtS(this.autoWalkS);
    const ahead = sampleLonelyRoadAtS(Math.min(LONELY_ROAD_WALKABLE_LENGTH, this.autoWalkS + 3.0));
    const aheadHoriz = Math.max(0.2, Math.hypot(ahead.x - cur.x, ahead.z - cur.z));
    const slope = (ahead.y - cur.y) / aheadHoriz;
    const adjustedStep = Math.max(0, stepDist) / Math.hypot(1, slope * 0.5);

    const stopS = LONELY_ROAD_WALKABLE_LENGTH;
    const nextS = Math.min(stopS, this.autoWalkS + adjustedStep);
    this.autoWalkS = nextS;

    const target = sampleLonelyRoadAtS(nextS);
    const look = sampleLonelyRoadAtS(Math.min(LONELY_ROAD_PATH.length + 14.0, nextS + 11.0));

    const blend = Math.min(1, dt * 4.2 + 0.18);
    const nextX = pos.x + (target.x - pos.x) * blend;
    const nextZ = pos.z + (target.z - pos.z) * blend;

    const ldx = look.x - nextX;
    const ldz = look.z - nextZ;
    const horiz = Math.hypot(ldx, ldz);
    const targetYaw = horiz > 0.05
      ? Math.atan2(-ldx, -ldz)
      : Math.atan2(-target.tx, -target.tz);

    const nearYard = smoothstepLocal(nextS, stopS - 14.0, stopS);
    const roadPitch = horiz > 0.2
      ? Math.min(0.14, Math.max(-0.08, Math.atan2(look.y - target.y, horiz) * 0.55 - 0.01))
      : -0.01;
    const targetPitch = roadPitch + (0.042 - roadPitch) * nearYard;

    const distToTarget = Math.hypot(target.x - nextX, target.z - nextZ);
    const arrived = nextS >= stopS - 0.05 && distToTarget <= 0.14;
    this.arrivedAtEnd = arrived;

    return {
      x: nextX,
      z: nextZ,
      targetYaw,
      targetPitch,
      arrived,
      moved: Math.hypot(nextX - pos.x, nextZ - pos.z),
      lerpAngle
    };
  }

  constrainPosition(nextPos) {
    const local = worldToHouseLocal(nextPos.x, nextPos.z);
    const proj = projectToLonelyRoad(nextPos.x, nextPos.z, LONELY_ROAD_PATH.length);

    const inRoad = proj.dist <= WALKABLE_HALF_WIDTH;
    const inYard =
      local.hx >= BELLA_EXPLORE_BOUNDS.minX &&
      local.hx <= BELLA_EXPLORE_BOUNDS.maxX &&
      local.hz >= BELLA_EXPLORE_BOUNDS.minZ &&
      local.hz <= 24.0;

    if (!inRoad && !inYard) {
      // Closest point inside lonely road corridor
      const scale = WALKABLE_HALF_WIDTH / (proj.dist || 1);
      const roadCandX = proj.x + (nextPos.x - proj.x) * scale;
      const roadCandZ = proj.z + (nextPos.z - proj.z) * scale;
      const distRoadSq = (roadCandX - nextPos.x) ** 2 + (roadCandZ - nextPos.z) ** 2;

      // Closest point inside Bella Yard & Swan Street plaza
      const yardClampedLocal = {
        x: clamp(local.hx, BELLA_EXPLORE_BOUNDS.minX, BELLA_EXPLORE_BOUNDS.maxX),
        z: clamp(local.hz, BELLA_EXPLORE_BOUNDS.minZ, 24.0)
      };
      const yardCandW = houseLocalToWorld(yardClampedLocal.x, yardClampedLocal.z);
      const distYardSq = (yardCandW.wx - nextPos.x) ** 2 + (yardCandW.wz - nextPos.z) ** 2;

      if (distRoadSq <= distYardSq) {
        nextPos.x = roadCandX;
        nextPos.z = roadCandZ;
      } else {
        nextPos.x = yardCandW.wx;
        nextPos.z = yardCandW.wz;
      }
    }

    // Enforce internal house facade, porch steps, bay window, hedges & maple trunk colliders in yard space
    const afterLocal = worldToHouseLocal(nextPos.x, nextPos.z);
    if (afterLocal.hz <= 20.0) {
      const localCheck = { x: afterLocal.hx, z: afterLocal.hz };
      constrainBellaYardLocal(localCheck, { clampMaxZ: false });
      const resolvedW = houseLocalToWorld(localCheck.x, localCheck.z);
      nextPos.x = resolvedW.wx;
      nextPos.z = resolvedW.wz;
    }

    return nextPos;
  }
}

function smoothstepLocal(x, edge0, edge1) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}
