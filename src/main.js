import { ForestSimulation } from './core/ForestSimulation.js';
import { HUD } from './ui/HUD.js';

const THREE = window.THREE;

function initApp() {
  const hud = new HUD();
  if (!THREE) {
    hud.setErrorState('Three.js failed to load from CDN.');
    return;
  }

  const sim = new ForestSimulation(hud);
  hud.bindSimulation(sim);

  if (!sim.webglSupported) return;

  const clock = new THREE.Clock();
  function animate() {
    requestAnimationFrame(animate);
    const dt = Math.min(clock.getDelta(), 0.1);
    sim.update(dt, clock.getElapsedTime());
  }
  animate();
}

if (document.readyState === 'complete') {
  initApp();
} else {
  window.addEventListener('load', initApp);
}
