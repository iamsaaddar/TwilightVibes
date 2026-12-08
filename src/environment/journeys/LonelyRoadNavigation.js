import {
  LONELY_ROAD_WALKABLE_LENGTH,
  projectToLonelyRoad,
  sampleLonelyRoadAtS,
  WALKABLE_HALF_WIDTH
} from './LonelyRoadSpec.js';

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
    const proj = projectToLonelyRoad(pos.x, pos.z, LONELY_ROAD_WALKABLE_LENGTH);
    if (!this.hasSyncedAutoWalk || proj.dist > WALKABLE_HALF_WIDTH + 0.6) {
      this.autoWalkS = proj.s;
      this.hasSyncedAutoWalk = true;
    }

    const cur = sampleLonelyRoadAtS(this.autoWalkS);
    const ahead = sampleLonelyRoadAtS(Math.min(LONELY_ROAD_WALKABLE_LENGTH, this.autoWalkS + 3.0));
    const aheadHoriz = Math.max(0.2, Math.hypot(ahead.x - cur.x, ahead.z - cur.z));
    const slope = (ahead.y - cur.y) / aheadHoriz;
    const adjustedStep = Math.max(0, stepDist) / Math.hypot(1, slope * 0.5);

    const stopS = LONELY_ROAD_WALKABLE_LENGTH - 0.1;
    const nextS = Math.min(stopS, this.autoWalkS + adjustedStep);
    this.autoWalkS = nextS;

    const target = sampleLonelyRoadAtS(nextS);
    const look = sampleLonelyRoadAtS(Math.min(LONELY_ROAD_WALKABLE_LENGTH + 8.0, nextS + 7.0));

    const blend = Math.min(1, dt * 4.2 + 0.18);
    const nextX = pos.x + (target.x - pos.x) * blend;
    const nextZ = pos.z + (target.z - pos.z) * blend;

    const ldx = look.x - nextX;
    const ldz = look.z - nextZ;
    const horiz = Math.hypot(ldx, ldz);
    const targetYaw = horiz > 0.05
      ? Math.atan2(-ldx, -ldz)
      : Math.atan2(-target.tx, -target.tz);

    const dy = look.y - target.y;
    const targetPitch = horiz > 0.2
      ? Math.min(0.14, Math.max(-0.08, Math.atan2(dy, horiz) * 0.55 - 0.01))
      : -0.01;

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
    const proj = projectToLonelyRoad(nextPos.x, nextPos.z, LONELY_ROAD_WALKABLE_LENGTH);
    if (proj.dist <= WALKABLE_HALF_WIDTH) {
      return nextPos;
    }
    const scale = WALKABLE_HALF_WIDTH / proj.dist;
    nextPos.x = proj.x + (nextPos.x - proj.x) * scale;
    nextPos.z = proj.z + (nextPos.z - proj.z) * scale;
    return nextPos;
  }
}
