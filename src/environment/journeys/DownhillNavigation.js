import {
  DOWNHILL_ARCH_S,
  DOWNHILL_WALKABLE_LENGTH,
  projectToDownhillPath,
  sampleDownhillAtS
} from './DownhillPathSpec.js';

function lerpAngle(current, target, alpha) {
  let diff = (target - current) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * alpha;
}

export class DownhillNavigation {
  constructor() {
    this.autoWalkS = 0;
    this.hasSyncedAutoWalk = false;
    this.arrivedAtArch = false;
  }

  reset() {
    this.autoWalkS = 0;
    this.hasSyncedAutoWalk = false;
    this.arrivedAtArch = false;
  }

  shouldControlAutoWalk() {
    return true;
  }

  getAutoWalkStep(pos, stepDist, dt) {
    const proj = projectToDownhillPath(pos.x, pos.z, DOWNHILL_WALKABLE_LENGTH);
    if (!this.hasSyncedAutoWalk || proj.dist > 1.4) {
      this.autoWalkS = proj.s;
      this.hasSyncedAutoWalk = true;
    }

    const cur = sampleDownhillAtS(this.autoWalkS);
    const ahead = sampleDownhillAtS(Math.min(DOWNHILL_ARCH_S, this.autoWalkS + 3.0));
    const aheadHoriz = Math.max(0.2, Math.hypot(ahead.x - cur.x, ahead.z - cur.z));
    const downSlope = Math.max(0, (cur.y - ahead.y) / aheadHoriz);
    const adjustedStep = Math.max(0, stepDist) / Math.hypot(1, downSlope * 0.65);

    const stopS = DOWNHILL_WALKABLE_LENGTH - 0.08;
    const nextS = Math.min(stopS, this.autoWalkS + adjustedStep);
    this.autoWalkS = nextS;

    const target = sampleDownhillAtS(nextS);
    const look = sampleDownhillAtS(Math.min(DOWNHILL_ARCH_S + 0.6, nextS + 5.2));

    const blend = Math.min(1, dt * 4.8 + 0.2);
    const nextX = pos.x + (target.x - pos.x) * blend;
    const nextZ = pos.z + (target.z - pos.z) * blend;

    const ldx = look.x - nextX;
    const ldz = look.z - nextZ;
    const horiz = Math.hypot(ldx, ldz);
    const targetYaw = horiz > 0.05
      ? Math.atan2(-ldx, -ldz)
      : Math.atan2(-target.tx, -target.tz);

    // Look smoothly down the rocky alley descent, then raise slightly toward the twin-tree arch landing
    const dy = look.y - target.y;
    const archEase = Math.max(0, Math.min(1, (nextS - (DOWNHILL_ARCH_S - 11.0)) / 8.5));
    const slopePitch = horiz > 0.2
      ? Math.max(-0.46, Math.min(0.06, Math.atan2(dy, horiz) * 0.78))
      : -0.08;
    const targetPitch = slopePitch * (1 - archEase) + 0.05 * archEase;

    const distToTarget = Math.hypot(target.x - nextX, target.z - nextZ);
    const arrived = nextS >= stopS - 0.05 && distToTarget <= 0.14;
    this.arrivedAtArch = arrived;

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
    const proj = projectToDownhillPath(nextPos.x, nextPos.z, DOWNHILL_WALKABLE_LENGTH);
    const allowedR = Math.max(0.76, proj.halfW * 0.78);
    if (proj.dist <= allowedR) {
      return nextPos;
    }
    const scale = allowedR / proj.dist;
    nextPos.x = proj.x + (nextPos.x - proj.x) * scale;
    nextPos.z = proj.z + (nextPos.z - proj.z) * scale;
    return nextPos;
  }
}
