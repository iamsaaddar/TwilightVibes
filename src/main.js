import { ForestSimulation } from './core/ForestSimulation.js';
import { HUD } from './ui/HUD.js';

const THREE = window.THREE;

function initApp() {
  const hud = new HUD();
  const sim = new ForestSimulation(hud);
  hud.bindSimulation(sim);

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
