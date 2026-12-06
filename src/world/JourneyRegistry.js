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
