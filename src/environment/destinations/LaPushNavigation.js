import {
  constrainLaPushPosition,
  getLaPushBeachWidth,
  getLaPushForestEdgeX,
  LA_PUSH_ENTRY_SPAWN
} from './LaPushSpec.js';

function lerpAngle(current, target, alpha) {
  let diff = (target - current) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * alpha;
}

// Parametric closed crescent stroll inside the open C-shaped cove floor
// t in [0, 2*PI): sweeps northward along inner beach, curves back southward closer to shore line
function sampleLaPushCoveStroll(t) {
  const s = Math.sin(t);
  const c = Math.cos(t);
  // z spans roughly -31m (north curve) .. +26m (south base)
  const z = -2.5 + c * 28.5;
  // Lateral bias shifts gently between 0.38 (forest side) and 0.64 (shore side)
  const widthFrac = 0.51 + s * 0.13;
  const x = getLaPushForestEdgeX(z) + getLaPushBeachWidth(z) * widthFrac;
  return { x, z };
}

export class LaPushNavigation {
  constructor() {
    this.phase = 0.25;
    this.descendingOverlook = true;
    this.hasSynced = false;
    this.obstacles = [];
  }

  setObstacles(obstacles = []) {
    this.obstacles = Array.isArray(obstacles) ? obstacles : [];
  }

  reset() {
    this.phase = 0.25;
    this.descendingOverlook = true;
    this.hasSynced = false;
  }

  shouldControlAutoWalk() {
    return true;
  }

  getAutoWalkStep(pos, stepDist, dt) {
    if (!this.hasSynced) {
      this.hasSynced = true;
      // If starting up on the elevated south-flank overlook/corridor, walk down the flank ramp first
      this.descendingOverlook = pos.z > 26.2 && pos.x < 3.6;
      if (!this.descendingOverlook) {
        const clamped = Math.max(-1, Math.min(1, (pos.z + 2.5) / 28.5));
        this.phase = Math.acos(clamped);
      }
    }

    const moveDist = Math.max(0, stepDist * 0.72);
    let targetX = pos.x;
    let targetZ = pos.z;
    let lookX = LA_PUSH_ENTRY_SPAWN.lookX;
    let lookZ = LA_PUSH_ENTRY_SPAWN.lookZ;
    let targetPitch = -0.045;

    if (this.descendingOverlook) {
      const rampEndX = 4.2;
      const rampEndZ = 24.4;
      const dx = rampEndX - pos.x;
      const dz = rampEndZ - pos.z;
      const dist = Math.hypot(dx, dz);
      if (dist <= 0.75) {
        this.descendingOverlook = false;
        this.phase = 0.36;
      } else {
        const step = Math.min(dist, moveDist);
        targetX = pos.x + (dx / dist) * step;
        targetZ = pos.z + (dz / dist) * step;
        lookX = 2.5;
        lookZ = -20.0;
        targetPitch = -0.065;
      }
    }

    if (!this.descendingOverlook) {
      const angularRate = moveDist / 28.5;
      this.phase = (this.phase + angularRate) % (Math.PI * 2);
      const nextPt = sampleLaPushCoveStroll(this.phase);
      const aheadPt = sampleLaPushCoveStroll(this.phase + 0.28);
      const blend = Math.min(1, dt * 2.6 + 0.14);
      targetX = pos.x + (nextPt.x - pos.x) * blend;
      targetZ = pos.z + (nextPt.z - pos.z) * blend;
      lookX = aheadPt.x;
      lookZ = aheadPt.z;
      targetPitch = -0.025;
    }

    const constrained = constrainLaPushPosition({ x: targetX, z: targetZ }, this.obstacles);
    targetX = constrained.x;
    targetZ = constrained.z;

    const ldx = lookX - targetX;
    const ldz = lookZ - targetZ;
    const defaultYaw = Math.atan2(
      -(LA_PUSH_ENTRY_SPAWN.lookX - LA_PUSH_ENTRY_SPAWN.x),
      -(LA_PUSH_ENTRY_SPAWN.lookZ - LA_PUSH_ENTRY_SPAWN.z)
    );
    const targetYaw = Math.hypot(ldx, ldz) > 0.05 ? Math.atan2(-ldx, -ldz) : defaultYaw;

    return {
      x: targetX,
      z: targetZ,
      targetYaw,
      targetPitch,
      arrived: false,
      moved: Math.hypot(targetX - pos.x, targetZ - pos.z),
      lerpAngle
    };
  }

  constrainPosition(nextPos) {
    return constrainLaPushPosition(nextPos, this.obstacles);
  }
}
