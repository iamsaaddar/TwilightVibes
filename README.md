<div align="center">

# TwilightVibes

**An interactive first-person 3D Pacific Northwest world set in Forks, Washington — built with Three.js, custom GLSL shaders, progressive world streaming, and a dual-mode Web Audio engine.**

![Three.js r128](https://img.shields.io/badge/Three.js-r128-0b131a?style=flat-square&logo=threedotjs&logoColor=93c5fd)
![Native ES Modules](https://img.shields.io/badge/JavaScript-Native%20ES%20Modules-0b131a?style=flat-square&logo=javascript&logoColor=6ee7b7)
![GLSL Shaders](https://img.shields.io/badge/Shaders-Custom%20GLSL-0b131a?style=flat-square&logoColor=a5f3fc)
![Web Audio API](https://img.shields.io/badge/Audio-Hybrid%20Web%20Audio-0b131a?style=flat-square&logoColor=fde68a)
![Assets CC0](https://img.shields.io/badge/Assets-Poly%20Haven%20CC0%20%2B%20GLB-0b131a?style=flat-square)

<br />

<img src="public/assets/screenshots/forks-sign-entrance.webp" alt="TwilightVibes — The City of Forks Welcomes You timber archway in the misty twilight forest" width="100%" />

*Crossing beneath the timber **"The City of Forks Welcomes You"** entrance sign on the Hoh River Trail (`47.9390° N, 124.3855° W`).*

</div>

---

## Why I Built This

Most 3D web demos either drop you onto a static plane with a spinning orbit camera or bury your GPU under bloated framework abstractions. **TwilightVibes** started as a single-file experiment to answer a simpler question: *how close can native browser WebGL and Web Audio get to the damp, cedar-soaked quiet of Forks, Washington?*

What began as an endless winding rainforest path evolved into a connected first-person world. You start at the **Forks entrance archway**, hike under swaying Douglas firs and sword ferns until the trail splits at a **three-way wooden junction**, and choose where the evening takes you: up a craggy ridge to **The Hidden Meadow**, down a rain-slicked street to the **Swan Residence**, or through a steep rocky ravine out onto the driftwood-strewn beach at **La Push**.

---

## Exploring Forks: Three Paths, Three Destinations

At the end of the opening forest stretch (or immediately via **`Skip to 3-Path [J]`**), the trail widens into a damp earth clearing anchored by three weathered timber signs pointing down separate geographic routes. Each route transitions seamlessly into its own terrain geometry, atmospheric lighting curve, navigation spline, and sound profile.

<div align="center">
  <img src="public/assets/screenshots/3-destinations.webp" alt="Three-way forest junction with weathered wooden signs for Meadow, Swan Residence, and La Push" width="92%" />
  <br />
  <sub><em>The three-way junction: procedural canvas-grained timber signage pointing toward Meadow (left), Swan Residence (center), and La Push (right).</em></sub>
</div>

### 1. Rocky Ridge Ascent → The Hidden Meadow

Taking the left fork climbs out of the heavy timber canopy onto a narrower, rocky mountain grade framed by mossy boulders and mist-choked ravines before reaching a rock passage gate.

<div align="center">
  <img src="public/assets/screenshots/mountains.webp" alt="Rocky Ridge Ascent climbing through steep misty forest cliffs" width="92%" />
  <br />
  <sub><em>Rocky Ridge Ascent: steepening terrain deformation, exposed basalt walls, and high-altitude fog density.</em></sub>
</div>

Stepping through the summit passage opens into **The Hidden Meadow** — an enclosed alpine clearing blanketed in instanced lupines, white daisies, tall swaying meadow grass, floating pollen/firefly motes, and a denser evergreen rim. Switching destinations here activates a progressive **Transformation Gate** that streams meadow-specific textures and cross-card foliage before swapping scenes.

<div align="center">
  <img src="public/assets/screenshots/meadow.webp" alt="The Hidden Meadow clearing filled with lupines, white wildflowers, and drifting mist" width="92%" />
  <br />
  <sub><em>The Hidden Meadow: multi-species wildflower instancing, radial clearing rim math, and warm/emerald bloom tuning.</em></sub>
</div>

---

### 2. Lonely Wet Concrete Road → Swan Residence

The center fork transitions out of mud and pine needles onto damp asphalt flanked by raised concrete curbs and sidewalks, winding toward Charlie and Bella Swan's white clapboard home.

<div align="center">
  <img src="public/assets/screenshots/swan-house.webp" alt="Bella Swan Residence with white siding, autumn maples, and red pickup truck parked in the driveway" width="92%" />
  <br />
  <sub><em>Swan Residence: merged GLB architecture and red pickup truck seated into a custom-sculpted yard, wet driveway, and maple canopy.</em></sub>
</div>

Rather than dropping raw `.glb` models directly into the scene graph with dozens of unbatched draw calls, `BellaHouseAssets.js` traverses the house (`bellahouse.glb`) and pickup truck (`bellatruck.glb`), normalizes their transforms and UV scales, and merges geometry by material group into roughly ~14 batched draw calls—seated cleanly onto a custom heightfield yard with a sunken right-side driveway, mossy fieldstone retaining wall, autumn maples, and fallen leaves.

---

### 3. Steep Rocky Ravine → La Push Coastal Cove

The right fork drops down a tight mossy ravine lined with cliff walls and driftwood into **La Push**, trading forest enclosure for an open coastal cove, matte basalt boulders, bleached storm-wrack trunks, and iconic conifer-crowned offshore sea stacks.

<div align="center">
  <img src="public/assets/screenshots/la-push.webp" alt="La Push Coastal Cove with misty sea stacks, driftwood, basalt rocks, and rolling Pacific ocean waves" width="92%" />
  <br />
  <sub><em>La Push Coastal Cove: 4-wave Gerstner ocean shader, shoreline swash film, bleached driftwood, and offshore basalt sea stacks.</em></sub>
</div>

The ocean surface is split into a high-density near-shore mesh (`49m` span with vertex concentration in the `22m` surf zone) and a horizon sea plane. Four directional Gerstner waves drive analytical surface normals, Schlick Fresnel reflections, shallow-to-deep Pacific slate color transitions, and dynamic rock-collar surf foam rings around every shoreline boulder and sea stack.

---

## Atmosphere, Color Grading & Locomotion

Everything in the viewport runs through a multi-pass `EffectComposer` pipeline paired with live-configurable mood presets. You can flip between **Twilight**, **New Moon**, and **Rainy Weather** mid-stride without reloading the scene:

| **Twilight** (`47°F · Moody Mist`) | **New Moon** (`56°F · Warm Amber Haze`) |
| :---: | :---: |
| <img src="public/assets/screenshots/twilight-filter.gif" alt="Animated Twilight mood filter showing emerald-cool greens and seafoam mist" width="100%" /> | <img src="public/assets/screenshots/new-moon-filter.gif" alt="Animated New Moon mood filter showing warm ochre earth and amber haze" width="100%" /> |
| *Cool pine-teal shadow lift, deep fern greens, cooled bark warmth, and seafoam-cyan mist.* | *Lifted umber shadows, olive-moss greens, warm ochre highlights, and softer fog density.* |

Alongside those two film-inspired grades, **Rainy Weather** (`44°F · Steady Rain`) engages a GPU particle rain system, increases vertex wind sway by `1.35x`, deepens overcast fog, and sweeps registered `_trackWetMat` materials across bark, earth, asphalt, and sand to darkened, lower-roughness wet states.

<div align="center">
  <img src="public/assets/screenshots/autowalk-&-atmosphere-options.webp" alt="HUD movement and atmosphere controls showing Manual WASD, Walk Pace, FOV slider, and weather mood tabs" width="76%" />
  <br />
  <sub><em>Locomotion & atmosphere HUD: toggle between Manual WASD (default) and Auto-Walk, tune pace (0.4x–1.8x) or focal length (25mm–48mm), and switch lighting moods on the fly.</em></sub>
</div>

### Rendering & Shader Pipeline Details

- **Depth-Masked Volumetric God Rays (`GodRaysShader`)**: Uses a WebGL `DepthTexture` (`perspectiveDepthToViewZ`) so sun shafts project strictly behind distant canopy silhouettes (`smoothstep(20.0, 44.0, linearDepth)`) rather than bleeding over foreground trunks. Toggling `Detail: High / Perf` or resizing the window rebuilds the composer and re-attaches a fresh `DepthTexture` cleanly.
- **4-Tap Optical Diffusion + Split-Tone Film Grain (`FilmGrainShader`)**: Applies subtle halation softness, custom shadow/highlight shoulder roll-off tailored per mood (`uTwilightStrength`, `uNewMoonStrength`, `uGradeStrength`), and luminance-weighted 35mm grain that fades out in bright highlights.
- **Vertex-Injected Wind Sway (`onBeforeCompile`)**: Rather than writing fragile custom PBR lighting from scratch, `MeshStandardMaterial` shaders are patched at `#include <begin_vertex>` so instanced fir crowns, saplings, ferns, and coastal shrubs bend organically with wind phase and vertical height (`pow(windHeight, 1.75)`).

---

## Hybrid Web Audio & Coastal Soundscape

Audio is managed by `ForestAudioEngine.js`, routing all buses through a master `DynamicsCompressorNode` (`-16 dB` threshold, `4:1` ratio) so overlapping environmental layers stay warm without clipping.

<div align="center">
  <img src="public/assets/screenshots/music-sounds-options.webp" alt="Forest and Nature Soundscape HUD panel with Music On/Off toggle and independent Master, Music/Lo-Fi, Rain and Wind, and Footsteps sliders" width="72%" />
  <br />
  <sub><em>Independent live soundscape mixer with a hot-swappable Music toggle between ambient soundtracks and procedural Web Audio lo-fi synthesis.</em></sub>
</div>

- **Dual Music Mode (`Music: On` / `Off`)**:
  - **On**: Crossfades lossless-looped ambient soundtracks (`/assets/audio/forest.mp3` on trails and at Swan Residence; `/assets/audio/meadow.mp3` inside The Hidden Meadow) and fades down cleanly when approaching the ocean at La Push.
  - **Off**: Seamlessly switches back to a **100% procedural Web Audio synthesizer**—generating warm `Fmaj7 → Em7 → Dm7 → Cmaj7` (and meadow-key) electric-piano voicings layered over synthesized vinyl crackle noise.
- **Distance-Reactive La Push Acoustics**: Decodes `/assets/audio/lapush-waves.mp3` (with an automatic LFO-filtered pink-noise surf fallback if offline) and modulates both gain and low-pass cutoff (`2.5 kHz – 8.1 kHz`) in real time based on the player's physical distance to the curved shoreline. Layered behind the surf are slow-rolling thunderstorm cloud rumbles and stereopanned, delay-echoed distant seabird calls.
- **Stride-Synced Footsteps**: `PlayerController` fires footstep events directly from the walking bob half-cycle, blending soft earth/gravel grit on forest trails with calmer, damped surf-side steps along the beach.

---

## Architecture & Engineering Notes

**TwilightVibes** runs as a **zero-framework native ES-module application** backed by Vite, Three.js `r128`, and Tailwind CSS—keeping the frame loop predictable and free of virtual-DOM reconciliation overhead.

```text
index.html (Cinematic Welcome Overlay + HUD + Three.js r128)
 └── src/main.js
      ├── src/ui/HUD.js                    # Welcome curtain, Transformation Gates, sliders, [H] hide
      └── src/core/ForestSimulation.js     # Frame loop, portal checks, audio/mood sync
           ├── SceneManager.js             # Renderer, ACES Filmic tone mapping, asset loader
           ├── PlayerController.js         # Manual WASD / Auto-Walk, terrain clamping, head-bob
           ├── InputController.js          # Mouse/touch drag look, keyboard bindings ([J], [H])
           ├── Lighting.js                 # Shadow-mapped directional sun + hemisphere fill
           ├── PostProcessing.js           # EffectComposer, DepthTexture, GodRays, Bloom, Grain
           ├── ForestAudioEngine.js        # Dual MP3 / Procedural Lo-Fi, surf, thunder, seabirds
           └── world/EnvironmentManager.js # LRU environment cache, transitions & disposal
                ├── forest/EnvironmentBuilder + Junction (Hoh River Trail + 3-way signs)
                ├── journeys/ (UphillEnvironment, LonelyRoadEnvironment, DownhillEnvironment)
                └── destinations/ (MeadowEnvironment, BellaHouseYardBuilder, LaPushEnvironment)
```

### Design Decisions Under the Hood

1. **LRU World Lifecycle & Transformation Gates**: Keeping six detailed 3D environments resident in GPU memory simultaneously would bloat VRAM. `EnvironmentManager` keeps the core forest (`keepWarm: true`) cached while managing journey and destination worlds through an LRU cache (`maxCached`), invoking explicit `.dispose()` cleanup on evicted geometries, shaders, and local `CanvasTexture` instances. Heavy destinations (`Meadow`, `La Push`, `Lonely Road / Swan Residence`) preload behind a progress-tracked **Transformation Gate** modal before binding to the runtime.
2. **Procedural Surface & Signage Synthesis**: Signs (`The City of Forks Welcomes You`, plus the `Meadow`, `Swan Residence`, and `La Push` trailhead boards), coastal sand ripples, bleached driftwood fissures, salal shrubs, and yard asphalt/lawn textures are synthesized onto offscreen `<canvas>` surfaces at load time—complete with Sobel/heightfield-derived normal and roughness maps—keeping asset footprints tiny while preserving crisp close-up PBR detail.
3. **Chunk-Recycled Main Trail**: Along the main Hoh River Trail, instanced trunks, logs, saplings, ferns, and grass recycle modularly around the player's forward coordinate while reserving a dedicated protected zone around the 3-way junction (`junctionTargetDistance`) so procedural forest trees never clip through signboards or fork paths.

---

## Quick Start

### Prerequisites

- **Node.js** `18+` (or **Bun**)
- A browser with **WebGL** and **Web Audio API** support

### Run Locally

```bash
git clone https://github.com/iamsaaddar/TwilightVibes.git
cd TwilightVibes
npm install
npm run dev
```

Open **`http://localhost:3000`**, allow a moment for the initial textures and audio assets to load, and click **Enter Forest** (or press **`Enter`**) to unlock the Web Audio context and begin walking.

### Available Scripts

```bash
npm run dev      # Start local Vite dev server on port 3000
npm run build    # Bundle production build into dist/
npm run preview  # Serve production build locally
npm run lint     # Run TypeScript verification (tsc --noEmit)
npm run clean    # Remove dist/
```

---

## Controls

| Input / Control | Action |
| :--- | :--- |
| **`W A S D`** / **Arrow Keys** | Walk forward, backward, and strafe (`Manual WASD`, default) |
| **Click & Drag** / **Touch Drag** | Free-look camera pitch and yaw |
| **`Mode` Button** | Switch between `Manual WASD` and `Auto-Walk` |
| **`Enter`** | Enter the forest from the welcome screen or cross a Transformation Gate |
| **`Pause Walk` Button** | Pause or resume locomotion |
| **`J`** / **Skip to 3-Path** | Jump directly ahead of the 3-way Forks junction |
| **`H`** | Toggle HUD visibility for pure full-screen cinema view |
| **Mood Tabs** | Live-switch between `Rainy Weather`, `New Moon`, and `Twilight` |
| **Detail Toggle** | Toggle `High` (shadows, bloom, depth god rays) vs `Perf` |
| **Music Toggle** | Switch between `forest.mp3` / `meadow.mp3` and procedural lo-fi piano + vinyl |

---

## Credits & Assets

- **3D Engine & Post-Processing**: [Three.js](https://threejs.org/) `r128` (`EffectComposer`, `RenderPass`, `ShaderPass`, `UnrealBloomPass`, `GLTFLoader`, `DRACOLoader`, `BufferGeometryUtils`)
- **PBR Textures & Foliage Cutouts**: [Poly Haven](https://polyhaven.com/) (CC0 1.0 Public Domain) — `pine_bark`, `forest_ground_05`, `fir_tree_01`, `fern_02`, `moss_01`, `rock_moss_set_01`
- **3D Models**: Custom Swan Residence (`bellahouse.glb`) and red pickup truck (`bellatruck.glb`)
- **Typography & Styling**: [Inter](https://fonts.google.com/specimen/Inter), [JetBrains Mono](https://fonts.google.com/specimen/JetBrains+Mono), and [Tailwind CSS](https://tailwindcss.com/)

---

<div align="center">
  <sub><em>“Twilight, again. Another ending. No matter how perfect the day is, it always has to end.”</em></sub>
</div>
