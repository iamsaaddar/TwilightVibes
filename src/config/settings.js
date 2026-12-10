export const SIMULATION_DEFAULTS = {
  isWalking: true,
  isAutoWalk: false,
  walkSpeed: 1.0,
  highDetail: true,
  currentMood: 'twilight',
  playerHeight: 1.72,
  initialYaw: 0,
  initialPitch: -0.02
};

export const WORLD_SETTINGS = {
  chunkLength: 90,
  treesPerChunk: 288,
  saplingsPerChunk: 170,
  saplingSpan: 80,
  saplingRadius: 38,
  grassPerChunk: 2200,
  grassSpan: 56,
  grassRadius: 26,
  fernsPerChunk: 960,
  fernSpan: 68,
  fernRadius: 32,
  rocksPerChunk: 96,
  rockSpan: 76,
  rockRadius: 36,
  logsPerChunk: 50,
  frontExtent: 48,
  backExtent: 42,
  junctionTargetDistance: 292.5
};

export const CAMERA_SETTINGS = {
  fov: 54,
  near: 0.08,
  far: 56
};

export const RENDER_SETTINGS = {
  maxPixelRatio: 1.5,
  perfPixelRatio: 0.9,
  toneMappingExposure: 1.05,
  shadowMapSize: 1024
};

export const AUDIO_DEFAULTS = {
  musicTrackEnabled: true,
  volumes: {
    master: 0.8,
    music: 0.7,
    nature: 0.75,
    steps: 0.65
  }
};
