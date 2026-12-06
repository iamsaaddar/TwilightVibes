import { SIMULATION_DEFAULTS } from '../config/settings.js';
import { getTerrainHeight } from '../environment/Terrain.js';
import { getTrailCenterX } from '../environment/Trails.js';

const THREE = window.THREE;

export class PlayerController {
  constructor(camera, input, audio) {
    this.camera = camera;
    this.input = input;
    this.audio = audio;

    this.isWalking = SIMULATION_DEFAULTS.isWalking;
    this.isAutoWalk = SIMULATION_DEFAULTS.isAutoWalk;
    this.walkSpeed = SIMULATION_DEFAULTS.walkSpeed;

    this.playerPos = new THREE.Vector3(0, SIMULATION_DEFAULTS.playerHeight, 0);
    this.lookYaw = SIMULATION_DEFAULTS.initialYaw;
    this.lookPitch = SIMULATION_DEFAULTS.initialPitch;

    this.walkCycle = 0;
    this.lastStepHalfCycle = 0;
    this.junctionNav = null;
    this.heightProvider = getTerrainHeight;
    this.movementLocked = false;

    this.camera.position.copy(this.playerPos);
  }

  setJunctionNavigation(junctionNav) {
    this.junctionNav = junctionNav;
  }

  setNavigation(nav) {
    this.junctionNav = nav;
  }

  setHeightProvider(fn) {
    this.heightProvider = typeof fn === 'function' ? fn : getTerrainHeight;
  }

  setMovementLocked(locked) {
    this.movementLocked = Boolean(locked);
  }

  update(dt, elapsed) {
    const prevX = this.playerPos.x;
    const prevZ = this.playerPos.z;
    let fwd = 0, str = 0;
    let spd = 0;

    if (!this.movementLocked) {
      if (this.isAutoWalk) {
        if (this.isWalking) fwd = 1.95 * this.walkSpeed;
        if (this.junctionNav && this.junctionNav.shouldControlAutoWalk(this.playerPos)) {
          const step = this.junctionNav.getAutoWalkStep(this.playerPos, fwd * dt, dt);
          this.playerPos.x = step.x;
          this.playerPos.z = step.z;
          if (!this.input.isDragging) {
            this.input.targetYaw = step.lerpAngle(this.input.targetYaw, step.targetYaw, Math.min(1, dt * 2.2));
            const targetPitch = typeof step.targetPitch === 'number' ? step.targetPitch : 0.01;
            this.input.targetPitch = THREE.MathUtils.lerp(this.input.targetPitch, targetPitch, dt * 1.2);
          }
          const actualDist = Math.hypot(this.playerPos.x - prevX, this.playerPos.z - prevZ);
          spd = step.arrived && actualDist < 0.004 ? 0 : (dt > 0 ? actualDist / dt : 0);
        } else {
          const tx = getTrailCenterX(this.playerPos.z);
          this.playerPos.x = THREE.MathUtils.lerp(this.playerPos.x, tx, dt * 2.5);
          if (!this.input.isDragging) {
            const ah = getTrailCenterX(this.playerPos.z - 8);
            const cy = Math.atan2(-(ah - this.playerPos.x), 8) * 0.65;
            this.input.targetYaw = THREE.MathUtils.lerp(this.input.targetYaw, cy, dt * 1.4);
            this.input.targetPitch = THREE.MathUtils.lerp(this.input.targetPitch, 0.01, dt * 1.2);
          }
          if (Math.abs(fwd) > 0.01) {
            this.playerPos.z -= fwd * dt;
          }
          spd = fwd;
        }
      } else {
        const sp = 2.4 * this.walkSpeed;
        if (this.input.keys['KeyW'] || this.input.keys['ArrowUp']) fwd += sp;
        if (this.input.keys['KeyS'] || this.input.keys['ArrowDown']) fwd -= sp * 0.7;
        if (this.input.keys['KeyA'] || this.input.keys['ArrowLeft']) str -= sp * 0.8;
        if (this.input.keys['KeyD'] || this.input.keys['ArrowRight']) str += sp * 0.8;

        if (Math.abs(fwd) > 0.01 || Math.abs(str) > 0.01) {
          const f = new THREE.Vector3(-Math.sin(this.lookYaw), 0, -Math.cos(this.lookYaw));
          const r = new THREE.Vector3(Math.cos(this.lookYaw), 0, -Math.sin(this.lookYaw));
          this.playerPos.addScaledVector(f, fwd * dt);
          this.playerPos.addScaledVector(r, str * dt);
        }

        if (this.junctionNav) {
          this.junctionNav.constrainPosition(this.playerPos);
        }
        const actualDist = Math.hypot(this.playerPos.x - prevX, this.playerPos.z - prevZ);
        spd = dt > 0 ? actualDist / dt : 0;
      }
    }

    const gy = this.heightProvider(this.playerPos.x, this.playerPos.z);
    this.playerPos.y = gy + SIMULATION_DEFAULTS.playerHeight;
    let by = 0, bx = 0, roll = 0;
    if (spd > 0.1) {
      const sf = 3.1 * (spd / 1.95);
      this.walkCycle += dt * sf * Math.PI;
      by = Math.abs(Math.sin(this.walkCycle)) * -0.052;
      bx = Math.cos(this.walkCycle) * 0.026;
      roll = Math.cos(this.walkCycle) * 0.008;
      const hc = Math.floor(this.walkCycle / Math.PI);
      if (hc !== this.lastStepHalfCycle) {
        this.lastStepHalfCycle = hc;
        this.audio.triggerFootstep();
      }
    } else {
      by = Math.sin(elapsed * 1.4) * 0.011;
      roll = Math.cos(elapsed * 0.9) * 0.003;
    }

    this.lookYaw = THREE.MathUtils.lerp(this.lookYaw, this.input.targetYaw, Math.min(1, dt * 8));
    this.lookPitch = THREE.MathUtils.lerp(this.lookPitch, this.input.targetPitch, Math.min(1, dt * 8));
    this.camera.position.set(this.playerPos.x + bx, gy + SIMULATION_DEFAULTS.playerHeight + by, this.playerPos.z);
    this.camera.quaternion.setFromEuler(new THREE.Euler(this.lookPitch, this.lookYaw, roll, 'YXZ'));
  }
}
