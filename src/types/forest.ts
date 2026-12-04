export type MoodKey = 'dawn' | 'overcast' | 'twilight';

export interface MoodPreset {
  key: MoodKey;
  buttonLabel: string;
  label: string;
  sky: number;
  fog: number;
  fogDensity: number;
  dirColor: number;
  dirIntensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  mistOpacity: number;
}

export const MOOD_PRESETS: Record<MoodKey, MoodPreset> = {
  twilight: {
    key: 'twilight',
    buttonLabel: 'Twilight',
    label: 'Deep Twilight · 48°F · Mist',
    sky: 0x121e26,
    fog: 0x18242c,
    fogDensity: 0.022,
    dirColor: 0x8fb6cc,
    dirIntensity: 0.7,
    hemiSky: 0x4a6b80,
    hemiGround: 0x111a14,
    hemiIntensity: 0.55,
    mistOpacity: 0.32,
  },
  overcast: {
    key: 'overcast',
    buttonLabel: 'Overcast',
    label: 'Overcast Afternoon · 53°F · Drizzle',
    sky: 0x2d3d47,
    fog: 0x33444f,
    fogDensity: 0.018,
    dirColor: 0xc2d5e0,
    dirIntensity: 1.0,
    hemiSky: 0x7e96a6,
    hemiGround: 0x1a241d,
    hemiIntensity: 0.75,
    mistOpacity: 0.22,
  },
  dawn: {
    key: 'dawn',
    buttonLabel: 'Misty Dawn',
    label: 'Misty Dawn · 44°F · Heavy Fog',
    sky: 0x1e303a,
    fog: 0x243842,
    fogDensity: 0.03,
    dirColor: 0x9ec4cf,
    dirIntensity: 0.55,
    hemiSky: 0x5f8090,
    hemiGround: 0x131b16,
    hemiIntensity: 0.6,
    mistOpacity: 0.44,
  },
};

export type AudioChannel = 'master' | 'lofi' | 'nature' | 'steps';

export type AudioVolumes = Record<AudioChannel, number>;

export const DEFAULT_VOLUMES: AudioVolumes = {
  master: 0.8,
  lofi: 0.7,
  nature: 0.75,
  steps: 0.65,
};

export interface LoadingStatus {
  percent: number;
  label: string;
  ready: boolean;
  usedFallback: boolean;
}

const PH = 'https://dl.polyhaven.org/file/ph-assets';

export const POLY_HAVEN_ASSETS = {
  bark: {
    map: `${PH}/Textures/jpg/1k/pine_bark/pine_bark_diff_1k.jpg`,
    normalMap: `${PH}/Textures/jpg/1k/pine_bark/pine_bark_nor_gl_1k.jpg`,
    roughnessMap: `${PH}/Textures/jpg/1k/pine_bark/pine_bark_rough_1k.jpg`,
  },
  ground: {
    map: `${PH}/Textures/jpg/1k/forest_ground_05/forest_ground_05_diff_1k.jpg`,
    normalMap: `${PH}/Textures/jpg/1k/forest_ground_05/forest_ground_05_nor_gl_1k.jpg`,
    roughnessMap: `${PH}/Textures/jpg/1k/forest_ground_05/forest_ground_05_rough_1k.jpg`,
    heightMap: `${PH}/Textures/png/1k/forest_ground_05/forest_ground_05_disp_1k.png`,
  },
  firTwig: {
    map: `${PH}/Models/png/1k/fir_tree_01/fir_tree_01_twig_diff_1k.png`,
    alpha: `${PH}/Models/png/1k/fir_tree_01/fir_tree_01_twig_alpha_1k.png`,
  },
  fern: {
    map: `${PH}/Models/png/1k/fern_02/fern_02_diff_1k.png`,
    alpha: `${PH}/Models/png/1k/fern_02/fern_02_alpha_1k.png`,
  },
} as const;
