import { Atmosphere } from './Atmosphere.js';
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
  }

  build() {
    this.terrain.build();
    this.trees.build();
    this.vegetation.build();
    this.atmosphere.build();
    this.trails.build();
  }

  updateWind(elapsed) {
    this.vegetation.updateWind(elapsed);
  }

  updateInstances(playerZ, highDetail) {
    const tLimit = this.trees.updateTrunks(playerZ, highDetail);
    this.vegetation.update(playerZ, highDetail, this.trees.trunkInstanced, tLimit);
    this.trees.updateLogs(playerZ);
  }

  update(playerPos, cameraPos, dt, elapsed, highDetail) {
    this.terrain.update(playerPos.z);
    this.updateInstances(playerPos.z, highDetail);
    this.trails.update(playerPos.z);
    this.atmosphere.update(playerPos, cameraPos, dt, elapsed);
  }

  setMood(mood) {
    this.atmosphere.setMistOpacity(mood.mistOpacity);
  }

  getTrailCenterX(z) {
    return getTrailCenterX(z);
  }

  getTerrainHeight(x, z) {
    return getTerrainHeight(x, z);
  }
}
