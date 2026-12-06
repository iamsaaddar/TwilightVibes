import { WORLD_SETTINGS } from '../config/settings.js';

export class JourneyProgress {
  constructor({ targetDistance = WORLD_SETTINGS.junctionTargetDistance } = {}) {
    const validTarget = Number.isFinite(targetDistance) && targetDistance > 0
      ? targetDistance
      : 292.5;
    this.targetDistance = validTarget;
    this.distance = 0;
    this.progress = 0;
    this.completed = false;
    this.lastZ = null;
  }

  reset(initialPosition = null) {
    this.distance = 0;
    this.progress = 0;
    this.completed = false;
    this.lastZ = initialPosition && Number.isFinite(initialPosition.z)
      ? initialPosition.z
      : null;
  }

  update(position, { active = true } = {}) {
    if (!position || !Number.isFinite(position.z)) {
      return this.progress;
    }

    if (!active) {
      this.lastZ = position.z;
      return this.progress;
    }

    if (this.lastZ === null) {
      this.lastZ = position.z;
      return this.progress;
    }

    // Trail forward progression moves along negative Z
    const forwardDelta = this.lastZ - position.z;
    this.lastZ = position.z;

    if (forwardDelta > 0) {
      this.distance += forwardDelta;
      this.progress = Math.min(1, this.distance / this.targetDistance);
      this.completed = this.distance >= this.targetDistance;
    }

    return this.progress;
  }

  getState() {
    return {
      distance: this.distance,
      targetDistance: this.targetDistance,
      progress: this.progress,
      completed: this.completed
    };
  }
}
