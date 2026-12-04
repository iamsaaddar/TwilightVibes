# TwilightVibes

> **An endless misty walk through Forks, Washington — built with Three.js, custom GLSL shaders, and a synthesized Web Audio lo-fi engine.**

![Three.js r128](https://img.shields.io/badge/Three.js-r128-0b131a?style=flat-square&logo=threedotjs&logoColor=93c5fd)
![Native ES Modules](https://img.shields.io/badge/JS-Native%20ES%20Modules-0b131a?style=flat-square&logo=javascript&logoColor=6ee7b7)
![Web Audio API](https://img.shields.io/badge/Audio-Procedural%20Web%20Audio-0b131a?style=flat-square&logoColor=fde68a)
![Assets CC0](https://img.shields.io/badge/Textures-Poly%20Haven%20CC0-0b131a?style=flat-square)

---

## Why This Exists

Some evenings you don't want a game with objectives, skill trees, or quests—you just want to put on headphones, watch drizzle drift through mossy Douglas firs, and listen to warm lo-fi chords while the trail keeps winding forward.

**TwilightVibes** drops you onto the Hoh River Trail (`47.9390° N, 124.3855° W`) in Forks, WA. Everything you see and hear is generated in real time in the browser: deformed forest terrain, chunk-recycled trees and ferns swaying in the wind, volumetric god rays cutting through fog, and an audio engine that synthesizes rain, wind, vinyl crackle, piano chords, and footsteps from scratch using Web Audio math—no MP3 loops required.

---

## Highlights

- **Endless Pacific Northwest Trail**
  - Sinusoidal winding main trail (`Trails.js`) with occasional branching side paths, grooved terrain deformation (`Terrain.js`), and vertex-colored damp earth.
  - Instanced Douglas fir trunks, mossy fallen logs, 6-layer alpha-cut canopy foliage, saplings, sword ferns, and procedural grass blades (`Trees.js`, `Vegetation.js`) continuously recycled around the player.
  - Custom vertex-shader wind sway injected directly into `MeshStandardMaterial` via `onBeforeCompile`.
- **Atmosphere & Post-Processing Pipeline**
  - Depth-masked volumetric **God Rays**, subtle **UnrealBloom**, and **35mm-style Film Grain** with shadow/highlight split toning (`Shaders.js`, `PostProcessing.js`).
  - Three instant weather & lighting moods: **Misty Dawn**, **Overcast**, and **Twilight**.
  - Drifting billboard mist planes, falling drizzle particles, and warm floating dust motes (`Atmosphere.js`).
- **100% Procedural Lo-Fi & Nature Audio**
  - Built purely with `AudioContext` oscillators, filtered pink-noise buffers, LFO wind modulation, and dynamic compression (`ForestAudioEngine.js`).
  - Footstep thuds and gravel grit fire automatically in sync with your walking stride half-cycle.
  - Independent live mixers for **Master**, **Lofi Piano**, **Rain & Wind**, and **Footsteps**.
- **Walk Your Way**
  - Switch seamlessly between **Auto-Walk** (camera gently steers along the bend) and **Manual Explore** (`WASD` / Arrow keys + click-and-drag look).
  - Adjust walking pace (`0.4x – 1.8x`), camera focal length (`40° – 75°` / `25mm – 48mm`), graphics detail (`High` vs `Perf`), or press **`[H]`** to hide the HUD completely.

---

## Quick Start

### Prerequisites

- **Node.js** `18+` (or **Bun**)
- A modern browser with **WebGL** and **Web Audio API** support

### Run Locally

```bash
git clone https://github.com/iamsaaddar/TwilightVibes.git
cd TwilightVibes
npm install
npm run dev
```

Open **`http://localhost:3000`**, wait a few seconds for the CC0 Poly Haven textures to load, and click **Begin Forest Walk & Enable Audio** (required by browsers before unlocking Web Audio).

### Other Scripts

```bash
npm run build    # Bundle production assets into dist/
npm run preview  # Preview the production build locally
npm run lint     # Run TypeScript check (tsc --noEmit) across config & modules
npm run clean    # Remove dist/
```

---

## Controls

| Input | Action |
| :--- | :--- |
| **Click & Drag** / **Touch Drag** | Look around |
| **`W A S D`** or **Arrow Keys** | Move (when in `Manual WASD` mode) |
| **`H`** | Toggle HUD visibility (pure cinema view) |
| **Mood Tabs** | Switch between `Misty Dawn`, `Overcast`, and `Twilight` |
| **Detail Toggle** | Switch between `High` (shadows, bloom, god rays) and `Perf` |

---

## Architecture

Originally built as a single-file prototype (preserved untouched in `public/assets/aistudio/forest_c230191a.html`), the codebase was refactored into a **modular native ES-module monolith** with zero framework overhead and strictly acyclic dependencies:

```text
index.html (Tailwind CDN + Three.js r128 CDN + postprocessing)
 └── src/main.js
      ├── src/ui/HUD.js                    # DOM controls, sliders, overlay, [H] toggle
      └── src/core/ForestSimulation.js     # Frame loop & subsystem orchestration
           ├── SceneManager.js             # Scene, camera, WebGLRenderer, texture loader
           ├── PlayerController.js         # Auto-walk / WASD locomotion, head-bob, steps
           ├── InputController.js          # Mouse drag, touch drag, keyboard state
           ├── Lighting.js                 # Hemisphere + shadow-casting directional sun
           ├── PostProcessing.js           # EffectComposer, DepthTexture, GodRays, Bloom, Grain
           ├── ForestAudioEngine.js        # Procedural piano, rain, wind, vinyl, footsteps
           └── EnvironmentBuilder.js       # Builds & updates Terrain, Trails, Trees,
                                           # Vegetation, and Atmosphere
```

### Project Layout

```text
TwilightVibes/
├── index.html                        # Entry HTML, HUD markup, CDN scripts
├── styles/main.css                   # Glassmorphism panels, custom range sliders, transitions
├── public/assets/aistudio/
│   └── forest_c230191a.html          # Original single-file prototype reference
└── src/
    ├── main.js                       # Bootstraps HUD, ForestSimulation, and render loop
    ├── config/
    │   ├── assets.js                 # Poly Haven CC0 texture & alpha map URLs
    │   ├── moods.js                  # Dawn, Overcast, and Twilight lighting/fog presets
    │   └── settings.js               # World chunk density, camera, renderer & audio defaults
    ├── audio/
    │   └── ForestAudioEngine.js      # Zero-sample Web Audio synthesizer
    ├── controls/
    │   └── InputController.js        # Pointer drag + keyboard listeners
    ├── core/
    │   ├── ForestSimulation.js       # Top-level simulation coordinator
    │   ├── PlayerController.js       # Locomotion, trail-following & head-bob math
    │   └── SceneManager.js           # Three.js scene/camera/renderer & asset loading
    ├── environment/
    │   ├── EnvironmentBuilder.js     # Coordinates all terrain/flora/weather builders
    │   ├── Terrain.js                # Deformed ground mesh + trail groove heightfield
    │   ├── Trails.js                 # Winding trail ribbon & branching fork geometry
    │   ├── Trees.js                  # Recycled instanced fir trunks & mossy logs
    │   ├── Vegetation.js             # Cross-card crowns, saplings, ferns, grass & wind
    │   └── Atmosphere.js             # Volumetric-feel mist planes, drizzle & dust motes
    ├── rendering/
    │   ├── Lighting.js               # Sun & sky hemisphere lighting rig
    │   ├── PostProcessing.js         # Depth-safe EffectComposer resize & passes
    │   └── Shaders.js                # Custom GodRaysShader & FilmGrainShader GLSL
    └── ui/
        └── HUD.js                    # Welcome overlay, sliders, mood/detail controls
```

---

## Roadmap

- [x] Single-file Three.js + Web Audio twilight forest prototype
- [x] Modular ES-module architecture with clean layer separation
- [x] Procedural lo-fi audio engine & synced footstep synthesis
- [x] Depth-tested volumetric god rays, UnrealBloom & film grain post-processing
- [ ] `WorldManager` & destination registry for branching side trails (Lakeside, Cabin, Waterfall, Campsite, Ruins)

---

## Credits & Assets

- **Textures & Alpha Maps**: [Poly Haven](https://polyhaven.com/) (CC0 1.0 Public Domain) — `pine_bark`, `forest_ground_05`, `fir_tree_01`, and `fern_02`
- **3D Engine**: [Three.js](https://threejs.org/) `r128` + postprocessing passes (`EffectComposer`, `RenderPass`, `ShaderPass`, `UnrealBloomPass`)
- **Typography & Styling**: [Inter](https://fonts.google.com/specimen/Inter), [JetBrains Mono](https://fonts.google.com/specimen/JetBrains+Mono), and [Tailwind CSS](https://tailwindcss.com/)

---

## Contributing

Ideas, shader tweaks, new Pacific Northwest weather moods, or audio progressions are always welcome:

1. Fork the repository and create a branch (`git checkout -b feat/your-idea`)
2. Test locally via `npm run dev` and verify `npm run build` + `npm run lint`
3. Open a Pull Request describing what changed and why

*Built for late-night coding sessions and quiet rainy walks.*
