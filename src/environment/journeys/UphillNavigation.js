import {
  projectToUphillPath,
  sampleUphillAtS,
  UPHILL_WALKABLE_LENGTH
} from './UphillPathSpec.js';

function lerpAngle(current, target, alpha) {
  let diff = (target - current) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * alpha;
}

export class UphillNavigation {
  constructor() {
    this.autoWalkS = 0;
    this.hasSyncedAutoWalk = false;
    this.arrivedAtSummit = false;
  }

  reset() {
    this.autoWalkS = 0;
    this.hasSyncedAutoWalk = false;
    this.arrivedAtSummit = false;
  }

  shouldControlAutoWalk() {
    return true;
  }

  getAutoWalkStep(pos, stepDist, dt) {
    const proj = projectToUphillPath(pos.x, pos.z, UPHILL_WALKABLE_LENGTH);
    if (!this.hasSyncedAutoWalk || proj.dist > 1.6) {
      this.autoWalkS = proj.s;
      this.hasSyncedAutoWalk = true;
    }

    const cur = sampleUphillAtS(this.autoWalkS);
    const ahead = sampleUphillAtS(Math.min(UPHILL_WALKABLE_LENGTH, this.autoWalkS + 3.0));
    const aheadHoriz = Math.max(0.2, Math.hypot(ahead.x - cur.x, ahead.z - cur.z));
    const slope = Math.max(0, (ahead.y - cur.y) / aheadHoriz);
    // Keep true 3D hiking speed comfortable on steep ~30-deg pitches
    const adjustedStep = Math.max(0, stepDist) / Math.hypot(1, slope * 0.7);

    const stopS = UPHILL_WALKABLE_LENGTH - 0.1;
    const nextS = Math.min(stopS, this.autoWalkS + adjustedStep);
    this.autoWalkS = nextS;

    const target = sampleUphillAtS(nextS);
    const look = sampleUphillAtS(Math.min(UPHILL_WALKABLE_LENGTH + 1.5, nextS + 5.5));

    const blend = Math.min(1, dt * 4.5 + 0.2);
    const nextX = pos.x + (target.x - pos.x) * blend;
    const nextZ = pos.z + (target.z - pos.z) * blend;

    const ldx = look.x - nextX;
    const ldz = look.z - nextZ;
    const horiz = Math.hypot(ldx, ldz);
    const targetYaw = horiz > 0.05
      ? Math.atan2(-ldx, -ldz)
      : Math.atan2(-target.tx, -target.tz);

    // Look clearly upward on steep pitches, then level straight into the summit cave mouth
    const dy = look.y - target.y;
    const targetPitch = horiz > 0.2
      ? Math.min(0.36, Math.max(-0.02, Math.atan2(dy, horiz) * 0.72))
      : 0.0;

    const distToTarget = Math.hypot(target.x - nextX, target.z - nextZ);
    const arrived = nextS >= stopS - 0.05 && distToTarget <= 0.14;
    this.arrivedAtSummit = arrived;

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
    const proj = projectToUphillPath(nextPos.x, nextPos.z, UPHILL_WALKABLE_LENGTH);
    const allowedR = Math.max(0.84, proj.halfW * 0.82);
    if (proj.dist <= allowedR) {
      return nextPos;
    }
    const scale = allowedR / proj.dist;
    nextPos.x = proj.x + (nextPos.x - proj.x) * scale;
    nextPos.z = proj.z + (nextPos.z - proj.z) * scale;
    return nextPos;
  }
}
