import { MOOD_PRESETS } from '../config/moods.js';
import { RENDER_SETTINGS } from '../config/settings.js';

const THREE = window.THREE;

export class Lighting {
  constructor(scene, initialMoodKey) {
    this.scene = scene;
    const m = MOOD_PRESETS[initialMoodKey];

    this.hemiLight = new THREE.HemisphereLight(m.hemiSky, m.hemiGround, m.hemiIntensity);
    this.scene.add(this.hemiLight);

    this.dirLight = new THREE.DirectionalLight(m.dirColor, m.dirIntensity);
    this.dirLight.position.set(10, 26, -14);
    this.dirLight.castShadow = true;
    this.dirLight.shadow.mapSize.set(RENDER_SETTINGS.shadowMapSize, RENDER_SETTINGS.shadowMapSize);
    this.dirLight.shadow.camera.near = 2;
    this.dirLight.shadow.camera.far = 52;
    const d = 12;
    this.dirLight.shadow.camera.left = -d;
    this.dirLight.shadow.camera.right = d;
    this.dirLight.shadow.camera.top = d;
    this.dirLight.shadow.camera.bottom = -d;
    this.dirLight.shadow.bias = -0.0008;
    this.dirLight.shadow.radius = 2.0;
    this.scene.add(this.dirLight, this.dirLight.target);
  }

  applyMood(mood) {
    this.dirLight.color.setHex(mood.dirColor);
    this.dirLight.intensity = mood.dirIntensity;
    this.hemiLight.color.setHex(mood.hemiSky);
    this.hemiLight.groundColor.setHex(mood.hemiGround);
    this.hemiLight.intensity = mood.hemiIntensity;
  }

  setCastShadow(enabled) {
    this.dirLight.castShadow = enabled;
  }

  updatePosition(playerPos) {
    const py = playerPos.y || 0;
    this.dirLight.position.set(playerPos.x + 10, py + 26, playerPos.z - 14);
    this.dirLight.target.position.set(playerPos.x, py, playerPos.z - 10);
    this.dirLight.target.updateMatrixWorld();
  }
}
