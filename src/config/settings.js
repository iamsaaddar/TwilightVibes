export const SIMULATION_DEFAULTS = {
  isWalking: true,
  isAutoWalk: true,
  walkSpeed: 1.0,
  highDetail: true,
  currentMood: 'twilight',
  playerHeight: 1.72,
  initialYaw: 0,
  initialPitch: -0.02
};

export const WORLD_SETTINGS = {
  chunkLength: 56,
  treesPerChunk: 180,
  saplingsPerChunk: 120,
  grassPerChunk: 2200,
  fernsPerChunk: 800,
  logsPerChunk: 32,
  frontExtent: 50,
  backExtent: 6
};

export const CAMERA_SETTINGS = {
  fov: 54,
  near: 0.08,
  far: 120
};

export const RENDER_SETTINGS = {
  maxPixelRatio: 1.5,
  perfPixelRatio: 0.9,
  toneMappingExposure: 1.05,
  shadowMapSize: 1024
};

export const AUDIO_DEFAULTS = {
  volumes: {
    master: 0.8,
    lofi: 0.7,
    nature: 0.75,
    steps: 0.65
  }
};
