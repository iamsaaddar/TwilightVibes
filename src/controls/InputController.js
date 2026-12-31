import { SIMULATION_DEFAULTS } from '../config/settings.js';

const THREE = window.THREE;

export class InputController {
  constructor() {
    this.targetYaw = SIMULATION_DEFAULTS.initialYaw;
    this.targetPitch = SIMULATION_DEFAULTS.initialPitch;
    this.isDragging = false;
    this.prevMouse = { x: 0, y: 0 };
    this.keys = {};
  }

  bind(domElement, onToggleHud = null, onSkipJunction = null, onToggleDisplay = null, onCloseDisplay = null) {
    const down = (x, y) => {
      this.isDragging = true;
      this.prevMouse = { x, y };
    };
    const move = (x, y) => {
      if (!this.isDragging) return;
      const dx = x - this.prevMouse.x;
      const dy = y - this.prevMouse.y;
      this.prevMouse = { x, y };
      this.targetYaw -= dx * 0.0032;
      this.targetPitch = THREE.MathUtils.clamp(this.targetPitch - dy * 0.0025, -0.55, 0.65);
    };
    const up = () => {
      this.isDragging = false;
    };

    domElement.addEventListener('mousedown', e => down(e.clientX, e.clientY));
    addEventListener('mousemove', e => move(e.clientX, e.clientY));
    addEventListener('mouseup', up);

    domElement.addEventListener('touchstart', e => {
      if (e.touches.length === 1) down(e.touches[0].clientX, e.touches[0].clientY);
    }, { passive: true });
    addEventListener('touchmove', e => {
      if (e.touches.length === 1) move(e.touches[0].clientX, e.touches[0].clientY);
    }, { passive: true });
    addEventListener('touchend', up);

    addEventListener('keydown', e => {
      if (e.code === 'KeyD' && e.shiftKey && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        if (onToggleDisplay) onToggleDisplay();
        return;
      }
      if (e.code === 'Escape' && !e.repeat) {
        if (onCloseDisplay) onCloseDisplay();
      }
      this.keys[e.code] = true;
      if (e.code === 'KeyH') {
        if (onToggleHud) onToggleHud();
        else if (window.toggleHUD) window.toggleHUD();
      } else if (e.code === 'KeyJ' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (onSkipJunction) onSkipJunction();
      }
    });
    addEventListener('keyup', e => {
      this.keys[e.code] = false;
    });
  }
}
