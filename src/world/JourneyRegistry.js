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
  'lonely-road': {
    id: 'lonely-road',
    title: 'Lonely Wet Concrete Road',
    subtitleSuffix: 'Misty Roadside Walk',
    branchId: 'center',
    keepWarm: false,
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
  },
  'bella-house': {
    id: 'bella-house',
    title: "Bella's House · Forks",
    subtitleSuffix: 'Swan Residence',
    branchId: null,
    keepWarm: false,
    async preload(renderer, textures, onProgress) {
      const { preloadBellaHouseAssets } = await import('../environment/destinations/BellaHouseAssets.js');
      return preloadBellaHouseAssets(renderer, textures, onProgress);
    },
    async create({ scene, renderer, textures, mood }) {
      const { BellaHouseEnvironment } = await import('../environment/destinations/BellaHouseEnvironment.js');
      return new BellaHouseEnvironment(scene, renderer, textures, mood);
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
