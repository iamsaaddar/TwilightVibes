import { SIMULATION_DEFAULTS } from '../config/settings.js';
import { ENV_STATE } from '../world/JourneyRegistry.js';
import { Atmosphere } from './Atmosphere.js';
import {
  FIRST_PATHWAY_PORTAL_S,
  JUNCTION_ROUTES,
  JUNCTION_X,
  JUNCTION_Z,
  PLAZA_CENTER_Z,
  projectOntoBranch,
  sampleBranchAtDistance,
  START_SIGN_X,
  START_SIGN_Z,
  START_X,
  START_Z
} from './forest/ForestRoutes.js';
import { Junction } from './forest/Junction.js';
import { JunctionNavigation } from './forest/JunctionNavigation.js';
import { StartingArea } from './StartingArea.js';
import { getTerrainHeight, Terrain } from './Terrain.js';
import { getTrailCenterX, Trails } from './Trails.js';
import { Trees } from './Trees.js';
import { Vegetation } from './Vegetation.js';

const THREE = window.THREE;

export class EnvironmentBuilder {
  constructor(scene, renderer, textures, initialMood) {
    this.id = 'forest';
    this.title = 'Hoh River Trail';
    this.scene = scene;
    this.renderer = renderer;
    this.textures = textures;
    this.initialMood = initialMood;
    this.state = ENV_STATE.UNINITIALIZED;

    this.root = new THREE.Group();
    this.root.name = 'ForestEnvironment';
    this.root.visible = false;

    this.terrain = null;
    this.trees = null;
    this.vegetation = null;
    this.atmosphere = null;
    this.trails = null;
    this.startingArea = null;
    this.junction = null;
    this.junctionNav = new JunctionNavigation();
  }

  _ensureSubsystems() {
    if (this.terrain) return;
    this.terrain = new Terrain(this.root, this.textures);
    this.trees = new Trees(this.root, this.textures);
    this.vegetation = new Vegetation(this.root, this.textures);
    this.atmosphere = new Atmosphere(this.root, this.initialMood);
    this.trails = new Trails(this.root, this.renderer, this.textures, getTerrainHeight);
    this.startingArea = new StartingArea(this.root, this.renderer, this.textures, this.trails, this.initialMood);
    this.junction = new Junction(this.root, this.textures, this.trails, this.initialMood);
  }

  init() {
    if (this.state !== ENV_STATE.UNINITIALIZED) return;
    this._ensureSubsystems();
    if (!this.root.parent) {
      this.scene.add(this.root);
    }
    this.root.visible = false;
    this.terrain.build();
    this.trees.build();
    this.vegetation.build();
    this.atmosphere.build();
    this.trails.build();
    this.startingArea.build();
    this.junction.build();
    this.state = ENV_STATE.INITIALIZED;
  }

  build() {
    this.init();
    this.activate();
  }

  activate() {
    if (this.state === ENV_STATE.UNINITIALIZED) {
      this.init();
    }
    if (!this.root.parent) {
      this.scene.add(this.root);
    }
    if (this.terrain) {
      this.terrain.syncTextureRepeats();
      this.terrain.lastSnappedZ = null;
    }
    if (this.trails) {
      this.trails.lastTrailBuildZ = null;
    }
    this.root.visible = true;
    this.state = ENV_STATE.ACTIVE;
  }

  deactivate() {
    if (this.state === ENV_STATE.UNINITIALIZED) return;
    this.root.visible = false;
    this.state = ENV_STATE.INITIALIZED;
  }

  dispose() {
    if (this.state === ENV_STATE.UNINITIALIZED) return;
    if (this.junction) this.junction.dispose();
    if (this.startingArea) this.startingArea.dispose();
    if (this.trails) this.trails.dispose();
    if (this.atmosphere) this.atmosphere.dispose();
    if (this.vegetation) this.vegetation.dispose();
    if (this.trees) this.trees.dispose();
    if (this.terrain) this.terrain.dispose();

    this.scene.remove(this.root);
    this.terrain = null;
    this.trees = null;
    this.vegetation = null;
    this.atmosphere = null;
    this.trails = null;
    this.startingArea = null;
    this.junction = null;
    this.root.visible = false;
    this.state = ENV_STATE.UNINITIALIZED;
  }

  getNavigation() {
    return this.junctionNav;
  }

  getEntrySpawn(entry = null) {
    if (entry && (entry.branchId === 'left' || entry.branchId === 'center' || entry.branchId === 'right')) {
      const br = JUNCTION_ROUTES.branches[entry.branchId];
      if (br) {
        const s = typeof entry.s === 'number' ? entry.s : 7.8;
        const sample = sampleBranchAtDistance(br, s);
        const y = getTerrainHeight(sample.x, sample.z) + SIMULATION_DEFAULTS.playerHeight;
        // Face back along the branch toward the clearing hub
        const yaw = Math.atan2(-(JUNCTION_X - sample.x), -(PLAZA_CENTER_Z - sample.z));
        return {
          position: { x: sample.x, y, z: sample.z },
          yaw,
          pitch: -0.02
        };
      }
    }
    const startZ = START_Z;
    const startX = START_X;
    const signYaw = Math.atan2(-(START_SIGN_X - startX), -(START_SIGN_Z - startZ));
    return {
      position: {
        x: startX,
        y: getTerrainHeight(startX, startZ) + SIMULATION_DEFAULTS.playerHeight,
        z: startZ
      },
      yaw: signYaw,
      pitch: 0.06
    };
  }

  checkPortalTrigger(playerPos) {
    if (!playerPos || playerPos.z > JUNCTION_Z) return null;
    const leftProj = projectOntoBranch('left', playerPos.x, playerPos.z);
    if (leftProj && leftProj.dist <= 2.2 && leftProj.s >= FIRST_PATHWAY_PORTAL_S) {
      return {
        targetId: 'uphill-path',
        entryPoint: 'start',
        returnEntry: { branchId: 'left', s: 7.8 }
      };
    }
    const centerProj = projectOntoBranch('center', playerPos.x, playerPos.z);
    if (centerProj && centerProj.dist <= 2.2 && centerProj.s >= FIRST_PATHWAY_PORTAL_S) {
      return {
        targetId: 'lonely-road',
        entryPoint: 'start',
        returnEntry: { branchId: 'center', s: 7.8 }
      };
    }
    const rightProj = projectOntoBranch('right', playerPos.x, playerPos.z);
    if (rightProj && rightProj.dist <= 2.2 && rightProj.s >= FIRST_PATHWAY_PORTAL_S) {
      return {
        targetId: 'downhill-path',
        entryPoint: 'start',
        returnEntry: { branchId: 'right', s: 7.8 }
      };
    }
    return null;
  }

  updateWind(elapsed) {
    if (this.state !== ENV_STATE.ACTIVE) return;
    this.trees.updateWind(elapsed);
    this.vegetation.updateWind(elapsed);
    if (this.startingArea) this.startingArea.updateWind(elapsed);
    this.junction.updateWind(elapsed);
  }

  updateInstances(playerPos, highDetail) {
    if (this.state === ENV_STATE.UNINITIALIZED) return;
    const playerZ = typeof playerPos === 'number' ? playerPos : playerPos.z;
    this.trees.updateTrees(playerZ, highDetail);
    this.vegetation.update(playerZ, highDetail);
    this.trees.updateLogs(playerZ);
  }

  update(playerPos, camera, dt, elapsed, highDetail) {
    if (this.state !== ENV_STATE.ACTIVE) return;
    const cameraPos = camera && camera.position ? camera.position : camera;
    this.terrain.update(playerPos.z);
    this.updateInstances(playerPos.z, highDetail);
    this.trails.update(playerPos.z);
    if (this.startingArea) this.startingArea.update(playerPos.z);
    this.junction.update(playerPos.z, cameraPos);
    this.atmosphere.update(playerPos, cameraPos, dt, elapsed, highDetail);
  }

  setMood(mood) {
    if (this.terrain) this.terrain.setMood(mood);
    if (this.trees) this.trees.setMood(mood);
    if (this.vegetation) this.vegetation.setMood(mood);
    if (this.trails) this.trails.setMood(mood);
    if (this.startingArea) this.startingArea.setMood(mood);
    if (this.atmosphere) {
      if (typeof this.atmosphere.setMood === 'function') this.atmosphere.setMood(mood);
      else this.atmosphere.setMistOpacity(mood.mistOpacity);
    }
    if (this.junction) this.junction.setMood(mood);
  }

  getTrailCenterX(z) {
    return getTrailCenterX(z);
  }

  getTerrainHeight(x, z) {
    return getTerrainHeight(x, z);
  }
}
