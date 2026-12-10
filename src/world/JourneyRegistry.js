export const ENV_STATE = {
  UNINITIALIZED: 'Uninitialized',
  INITIALIZED: 'Initialized',
  ACTIVE: 'Active'
};

export const JOURNEY_REGISTRY = {
  forest: {
    id: 'forest',
    title: 'Hoh River Trail',
    subtitleSuffix: null,
    branchId: null,
    keepWarm: true,
    async create({ scene, renderer, textures, mood }) {
      const { EnvironmentBuilder } = await import('../environment/EnvironmentBuilder.js');
      return new EnvironmentBuilder(scene, renderer, textures, mood);
    }
  },
  'uphill-path': {
    id: 'uphill-path',
    title: 'Rocky Ridge Ascent',
    subtitleSuffix: 'Rocky Uphill Trail',
    branchId: 'left',
    keepWarm: false,
    async create({ scene, renderer, textures, mood }) {
      const { UphillEnvironment } = await import('../environment/journeys/UphillEnvironment.js');
      return new UphillEnvironment(scene, renderer, textures, mood);
    }
  },
  'downhill-path': {
    id: 'downhill-path',
    title: 'Steep Rocky Ravine',
    subtitleSuffix: 'Downward Narrow Trail',
    branchId: 'right',
    keepWarm: false,
    async create({ scene, renderer, textures, mood }) {
      const { DownhillEnvironment } = await import('../environment/journeys/DownhillEnvironment.js');
      return new DownhillEnvironment(scene, renderer, textures, mood);
    }
  },
  'la-push': {
    id: 'la-push',
    title: 'La Push Coastal Cove',
    subtitleSuffix: 'First Beach Cove',
    branchId: null,
    keepWarm: false,
    async preload(renderer, textures, onProgress) {
      const { preloadLaPushTextures } = await import('../environment/destinations/LaPushAssets.js');
      return preloadLaPushTextures(renderer, textures, onProgress);
    },
    async create({ scene, renderer, textures, mood }) {
      const { LaPushEnvironment } = await import('../environment/destinations/LaPushEnvironment.js');
      return new LaPushEnvironment(scene, renderer, textures, mood);
    }
  },
  'lonely-road': {
    id: 'lonely-road',
    title: 'Lonely Wet Concrete Road',
    subtitleSuffix: 'Road to Forks',
    branchId: 'center',
    keepWarm: false,
    async preload(renderer, textures, onProgress) {
      const { preloadBellaHouseAssets } = await import('../environment/destinations/BellaHouseAssets.js');
      return preloadBellaHouseAssets(renderer, textures, onProgress);
    },
    async create({ scene, renderer, textures, mood }) {
      const { LonelyRoadEnvironment } = await import('../environment/journeys/LonelyRoadEnvironment.js');
      return new LonelyRoadEnvironment(scene, renderer, textures, mood);
    }
  },
  meadow: {
    id: 'meadow',
    title: 'The Hidden Meadow',
    subtitleSuffix: 'Twilight Clearing',
    branchId: null,
    keepWarm: false,
    async preload(renderer, textures, onProgress) {
      const { preloadMeadowTextures } = await import('../environment/destinations/MeadowAssets.js');
      return preloadMeadowTextures(renderer, textures, onProgress);
    },
    async create({ scene, renderer, textures, mood }) {
      const { MeadowEnvironment } = await import('../environment/destinations/MeadowEnvironment.js');
      return new MeadowEnvironment(scene, renderer, textures, mood);
    }
  }
};

export function getJourneyDefinition(id) {
  return JOURNEY_REGISTRY[id] || null;
}

export function getJourneyForBranch(branchId) {
  for (const def of Object.values(JOURNEY_REGISTRY)) {
    if (def.branchId === branchId) return def;
  }
  return null;
}

export function listJourneys() {
  return Object.values(JOURNEY_REGISTRY);
}
