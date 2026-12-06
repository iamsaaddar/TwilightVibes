import { constrainMeadowPosition, MEADOW_ENTRY_SPAWN } from './MeadowSpec.js';

function lerpAngle(current, target, alpha) {
  let diff = (target - current) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * alpha;
}

// Gentle scenic figure-8 / curved stroll path inside the circular meadow clearing
function sampleMeadowStrollLoop(t) {
  const angle = t;
  const x = Math.sin(angle) * 11.2 + Math.sin(angle * 2.0) * 2.2;
  const z = Math.cos(angle) * 12.6 - 1.5;
  return { x, z };
}

export class MeadowNavigation {
  constructor() {
    this.phase = 0;
    this.enteringClearing = true;
    this.hasSynced = false;
  }

  reset() {
    this.phase = 0;
    this.enteringClearing = true;
    this.hasSynced = false;
  }

  shouldControlAutoWalk() {
    return true;
  }

  getAutoWalkStep(pos, stepDist, dt) {
    if (!this.hasSynced) {
      this.hasSynced = true;
      // Start near south entrance and walk gently northward toward the sunlit clearing crest
      this.enteringClearing = pos.z > 12.0;
      if (!this.enteringClearing) {
        this.phase = Math.atan2(pos.x / 11.5, (pos.z + 1.5) / 12.6);
      }
    }

    const moveDist = Math.max(0, stepDist * 0.72); // calm meadow stroll pace
    let targetX = pos.x;
    let targetZ = pos.z;
    let lookX = 0;
    let lookZ = -4;

    if (this.enteringClearing) {
      const entryTargetX = 0.0;
      const entryTargetZ = 10.6;
      const dx = entryTargetX - pos.x;
      const dz = entryTargetZ - pos.z;
      const dist = Math.hypot(dx, dz);
      if (dist <= 0.6) {
        this.enteringClearing = false;
        this.phase = Math.atan2(pos.x / 11.2, (pos.z + 1.5) / 12.6);
      } else {
        const step = Math.min(dist, moveDist);
        targetX = pos.x + (dx / dist) * step;
        targetZ = pos.z + (dz / dist) * step;
        lookX = -1.6;
        lookZ = -4.2;
      }
    }

    if (!this.enteringClearing) {
      // Advance along parametric meadow stroll curve by arc length estimate
      const angularRate = moveDist / 12.2;
      this.phase = (this.phase + angularRate) % (Math.PI * 2);
      const nextPt = sampleMeadowStrollLoop(this.phase);
      const aheadPt = sampleMeadowStrollLoop(this.phase + 0.35);
      const blend = Math.min(1, dt * 2.8 + 0.14);
      targetX = pos.x + (nextPt.x - pos.x) * blend;
      targetZ = pos.z + (nextPt.z - pos.z) * blend;
      lookX = aheadPt.x;
      lookZ = aheadPt.z;
    }

    const ldx = lookX - targetX;
    const ldz = lookZ - targetZ;
    const targetYaw = Math.hypot(ldx, ldz) > 0.05
      ? Math.atan2(-ldx, -ldz)
      : MEADOW_ENTRY_SPAWN.yaw;

    return {
      x: targetX,
      z: targetZ,
      targetYaw,
      targetPitch: -0.025,
      arrived: false,
      moved: Math.hypot(targetX - pos.x, targetZ - pos.z),
      lerpAngle
    };
  }

  constrainPosition(nextPos) {
    return constrainMeadowPosition(nextPos);
  }
}
