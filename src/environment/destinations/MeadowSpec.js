function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

export function smoothstep(x, min, max) {
  if (x <= min) return 0;
  if (x >= max) return 1;
  const t = (x - min) / (max - min);
  return t * t * (3 - 2 * t);
}

// Irregular organic clearing rim (~21m to ~29m radius) around (0, 0)
export function getMeadowRimRadius(angle) {
  return (
    25.2
    + Math.sin(angle * 3.0 + 0.45) * 2.8
    + Math.cos(angle * 5.0 - 1.1) * 1.9
    + Math.sin(angle * 7.0 + 2.0) * 1.1
  );
}

// Entry passage lies at the south rim (x = 0, z ~ +25 -> +31.5), facing North (-Z) into the sunlit clearing
export const MEADOW_RETURN_PASSAGE_X = 0;
export const MEADOW_RETURN_PASSAGE_START_Z = 22.8;
export const MEADOW_RETURN_PASSAGE_END_Z = 31.2;
export const MEADOW_RETURN_TRIGGER_Z = 29.0;
export const MEADOW_ENTRY_SPAWN = {
  x: 0,
  z: 19.8,
  yaw: 0.03,
  pitch: -0.02
};

export function getMeadowRimInfo(x, z) {
  const r = Math.hypot(x, z);
  const angle = Math.atan2(z, x);
  const rimR = getMeadowRimRadius(angle);
  return { r, angle, rimR, edgeDist: rimR - r };
}

export function getMeadowTerrainHeight(x, z) {
  const { r, rimR } = getMeadowRimInfo(x, z);

  // Soft rolling meadow topography with a slight sunlit midground mound near (x: -1.8, z: -4.2)
  const rolling =
    Math.sin(x * 0.14 + z * 0.11) * 0.24
    + Math.cos(x * 0.09 - z * 0.16) * 0.19
    + Math.sin((x + z) * 0.27) * 0.07;

  const crestDx = x + 1.8;
  const crestDz = z + 4.2;
  const sunlitCrest = Math.exp(-(crestDx * crestDx + crestDz * crestDz) / 58.0) * 0.46;

  // Flatten slightly along the south entrance footpath
  const inEntryCorridor = smoothstep(z, 15.0, 22.0) * (1.0 - smoothstep(Math.abs(x), 1.4, 4.2));
  const meadowSurface = (rolling + sunlitCrest) * (1.0 - inEntryCorridor * 0.72);

  // Surrounding woodland rises gently outside the clearing rim so dark conifers cradle the hollow
  const outerSlope = smoothstep(r, rimR + 0.8, rimR + 18.0) * 3.4 * (1.0 - inEntryCorridor * 0.85);
  const outerUndulation = smoothstep(r, rimR + 2.0, rimR + 16.0) * Math.sin(x * 0.23 - z * 0.21) * 0.55;

  return meadowSurface + outerSlope + outerUndulation;
}

// Natural patchy drift intensity [0..1] for wildflowers (dense drifts vs. open grassy breathing spaces)
export function getMeadowFlowerDensity(x, z) {
  const { edgeDist } = getMeadowRimInfo(x, z);
  const rimFade = smoothstep(edgeDist, 1.4, 6.2);

  const inEntryPath = smoothstep(z, 17.5, 22.5) * (1.0 - smoothstep(Math.abs(x), 0.7, 2.1));
  const driftA = Math.sin(x * 0.22 + z * 0.17 + 0.6) * Math.cos(x * 0.13 - z * 0.24);
  const driftB = Math.sin(x * 0.37 - z * 0.29 + 1.4) * 0.45;
  const patch = clamp(0.54 + driftA * 0.42 + driftB * 0.28, 0.08, 1.0);

  // Boost luminous center-crest flower coverage slightly
  const crestBoost = Math.exp(-((x + 1.5) ** 2 + (z + 3.5) ** 2) / 72.0) * 0.25;
  return clamp((patch + crestBoost) * rimFade * (1.0 - inEntryPath * 0.92), 0, 1);
}

// Pick wildflower atlas quadrant index [0: lavender, 1: cream/white, 2: pink/plum, 3: ivory/yellow]
export function pickMeadowWildflowerSpecies(x, z, randVal) {
  const crestDx = x + 1.5;
  const crestDz = z + 4.0;
  const onSunlitCrest = Math.exp(-(crestDx * crestDx + crestDz * crestDz) / 52.0);
  const leftFlank = smoothstep(-x, -2.0, 9.0);
  const rightFlank = smoothstep(x, -2.0, 9.0);

  const wWhite = 0.24 + onSunlitCrest * 0.36;
  const wLavender = 0.42 + rightFlank * 0.18;
  const wPink = 0.16 + leftFlank * 0.14;
  const wYellow = 0.07;

  const total = wWhite + wLavender + wPink + wYellow;
  const r = randVal * total;
  if (r < wLavender) return 0;
  if (r < wLavender + wWhite) return 1;
  if (r < wLavender + wWhite + wPink) return 2;
  return 3;
}

export function constrainMeadowPosition(pos) {
  if (!pos) return pos;

  // Inside the south return passage corridor: allow walking straight south to the exit trigger
  if (pos.z >= MEADOW_RETURN_PASSAGE_START_Z - 1.0 && Math.abs(pos.x) <= 2.4) {
    pos.x = clamp(pos.x, -1.35, 1.35);
    pos.z = clamp(pos.z, MEADOW_RETURN_PASSAGE_START_Z - 1.5, MEADOW_RETURN_PASSAGE_END_Z);
    return pos;
  }

  const { r, angle, rimR } = getMeadowRimInfo(pos.x, pos.z);
  const maxWalkR = rimR - 2.4;
  if (r > maxWalkR && r > 1e-4) {
    pos.x = Math.cos(angle) * maxWalkR;
    pos.z = Math.sin(angle) * maxWalkR;
  }
  return pos;
}
