import {
  BELLA_BOX_COLLIDERS,
  BELLA_CIRCLE_COLLIDERS,
  BELLA_ENTRY_SPAWN,
  BELLA_EXPLORE_BOUNDS,
  BELLA_RETURN_TRIGGER_Z
} from './BellaHouseSpec.js';

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function lerpAngle(current, target, alpha) {
  let diff = (target - current) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * alpha;
}

// Peaceful front-yard approach stroll from the wet road toward the center concrete walkway
const STROLL_WAYPOINTS = [
  { x: BELLA_ENTRY_SPAWN.x, z: BELLA_ENTRY_SPAWN.z },
  { x: -0.05, z: 12.8 },
  { x: 0.0, z: 9.2 },
  { x: 0.0, z: 6.6 }
];

export class BellaHouseNavigation {
  constructor() {
    this.waypointIndex = 0;
    this.arrived = false;
  }

  reset() {
    this.waypointIndex = 0;
    this.arrived = false;
  }

  shouldControlAutoWalk() {
    return true;
  }

  getAutoWalkStep(pos, stepDist, dt) {
    if (this.arrived) {
      return {
        x: pos.x,
        z: pos.z,
        targetYaw: 0.0,
        targetPitch: 0.045,
        arrived: true,
        moved: 0,
        lerpAngle
      };
    }

    const goal = STROLL_WAYPOINTS[Math.min(this.waypointIndex, STROLL_WAYPOINTS.length - 1)];
    const dx = goal.x - pos.x;
    const dz = goal.z - pos.z;
    const dist = Math.hypot(dx, dz);

    if (dist < 0.35 && this.waypointIndex < STROLL_WAYPOINTS.length - 1) {
      this.waypointIndex++;
    }

    const activeGoal = STROLL_WAYPOINTS[Math.min(this.waypointIndex, STROLL_WAYPOINTS.length - 1)];
    const gdx = activeGoal.x - pos.x;
    const gdz = activeGoal.z - pos.z;
    const gDist = Math.hypot(gdx, gdz) || 1;

    const advance = Math.min(stepDist * 0.72, gDist);
    const nextX = pos.x + (gdx / gDist) * advance;
    const nextZ = pos.z + (gdz / gDist) * advance;

    const clamped = this.constrainPosition({ x: nextX, z: nextZ });
    const lookX = 0.0 - clamped.x;
    const lookZ = 1.6 - clamped.z;
    const targetYaw = Math.atan2(-lookX, -lookZ);
    const targetPitch = 0.055;

    const finalGoal = STROLL_WAYPOINTS[STROLL_WAYPOINTS.length - 1];
    const distFinal = Math.hypot(finalGoal.x - clamped.x, finalGoal.z - clamped.z);
    if (this.waypointIndex === STROLL_WAYPOINTS.length - 1 && distFinal < 0.35) {
      this.arrived = true;
    }

    return {
      x: clamped.x,
      z: clamped.z,
      targetYaw,
      targetPitch,
      arrived: this.arrived,
      moved: Math.hypot(clamped.x - pos.x, clamped.z - pos.z),
      lerpAngle,
      dt
    };
  }

  constrainPosition(nextPos) {
    nextPos.x = clamp(nextPos.x, BELLA_EXPLORE_BOUNDS.minX, BELLA_EXPLORE_BOUNDS.maxX);
    nextPos.z = clamp(nextPos.z, BELLA_EXPLORE_BOUNDS.minZ, BELLA_RETURN_TRIGGER_Z + 0.65);

    const playerPad = 0.42;
    for (const box of BELLA_BOX_COLLIDERS) {
      const minX = box.minX - playerPad;
      const maxX = box.maxX + playerPad;
      const minZ = box.minZ - playerPad;
      const maxZ = box.maxZ + playerPad;
      if (nextPos.x > minX && nextPos.x < maxX && nextPos.z > minZ && nextPos.z < maxZ) {
        const pushLeft = nextPos.x - minX;
        const pushRight = maxX - nextPos.x;
        const pushBack = nextPos.z - minZ;
        const pushFront = maxZ - nextPos.z;
        const minPush = Math.min(pushLeft, pushRight, pushBack, pushFront);
        if (minPush === pushFront) nextPos.z = maxZ;
        else if (minPush === pushBack) nextPos.z = minZ;
        else if (minPush === pushLeft) nextPos.x = minX;
        else nextPos.x = maxX;
      }
    }

    for (const c of BELLA_CIRCLE_COLLIDERS) {
      const dx = nextPos.x - c.x;
      const dz = nextPos.z - c.z;
      const dist = Math.hypot(dx, dz);
      const minR = c.r + playerPad;
      if (dist < minR) {
        if (dist > 1e-4) {
          const s = minR / dist;
          nextPos.x = c.x + dx * s;
          nextPos.z = c.z + dz * s;
        } else {
          nextPos.z = c.z + minR;
        }
      }
    }

    return nextPos;
  }
}
