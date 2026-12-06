import { Atmosphere } from './Atmosphere.js';
import { Junction } from './forest/Junction.js';
import { JunctionNavigation } from './forest/JunctionNavigation.js';
import { getTerrainHeight, Terrain } from './Terrain.js';
import { getTrailCenterX, Trails } from './Trails.js';
import { Trees } from './Trees.js';
import { Vegetation } from './Vegetation.js';

export class EnvironmentBuilder {
  constructor(scene, renderer, textures, initialMood) {
    this.terrain = new Terrain(scene, textures);
    this.trees = new Trees(scene, textures);
    this.vegetation = new Vegetation(scene, textures);
    this.atmosphere = new Atmosphere(scene, initialMood);
    this.trails = new Trails(scene, renderer, textures, getTerrainHeight);
    this.junction = new Junction(scene, textures, this.trails, initialMood);
    this.junctionNav = new JunctionNavigation();
  }

  build() {
    this.terrain.build();
    this.trees.build();
    this.vegetation.build();
    this.atmosphere.build();
    this.trails.build();
    this.junction.build();
  }

  updateWind(elapsed) {
    this.trees.updateWind(elapsed);
    this.vegetation.updateWind(elapsed);
    this.junction.updateWind(elapsed);
  }

  updateInstances(playerPos, highDetail) {
    const playerZ = typeof playerPos === 'number' ? playerPos : playerPos.z;
    this.trees.updateTrees(playerZ, highDetail);
    this.vegetation.update(playerZ, highDetail);
    this.trees.updateLogs(playerZ);
  }

  update(playerPos, camera, dt, elapsed, highDetail) {
    const cameraPos = camera && camera.position ? camera.position : camera;
    this.terrain.update(playerPos.z);
    this.updateInstances(playerPos.z, highDetail);
    this.trails.update(playerPos.z);
    this.junction.update(playerPos.z, cameraPos);
    this.atmosphere.update(playerPos, cameraPos, dt, elapsed);
  }

  setMood(mood) {
    this.atmosphere.setMistOpacity(mood.mistOpacity);
    this.junction.setMood(mood);
  }

  getTrailCenterX(z) {
    return getTrailCenterX(z);
  }

  getTerrainHeight(x, z) {
    return getTerrainHeight(x, z);
  }
}
