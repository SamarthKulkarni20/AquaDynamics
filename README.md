# Interactive Ocean Simulation with Real-Time Ripples

An undergraduate Computer Graphics research project built with **Three.js**, **custom GLSL shaders (WebGL 2.0)**, **Vite**, **lil-gui**, and **Stats.js**. The application combines multi-component Gerstner ocean waves, physically grounded optical shading, interchangeable **CPU** and **GPU** 2D height-field ripple solvers, a floating boat with 4-point wave buoyancy and wakes, falling rain impacts, a unified storm controller, and automated empirical benchmarking for an IEEE-style research paper.

## Implemented Features (All Milestones 0–5 Complete)
- **Base 3D Ocean Scene (Milestone 0)**:
  - Full-viewport `WebGLRenderer` (`ACESFilmicToneMapping`, `SRGBColorSpace`, capped `pixelRatio <= 2`), `PerspectiveCamera` + damped `OrbitControls`, `Stats.js` HUD, Preetham `Sky` dome, directional/hemisphere lights, and configurable `400 m × 400 m` ocean mesh (`64`–`512` segments).
- **Gerstner Wave Engine & Realistic Shading (Milestones 1–2)**:
  - 4 configurable directional Gerstner swells with loop-guard clamping, tangent cross-product analytic normals, Jacobian crest compression, and a live `Sine` vs. `Gerstner` mode toggle ([GerstnerWaves.js](file:///c:/Users/user/Desktop/OceanSimulation/src/water/GerstnerWaves.js), [water.vert.glsl](file:///c:/Users/user/Desktop/OceanSimulation/src/water/shaders/water.vert.glsl)).
  - Schlick Fresnel reflection ($F_0 = 0.02$), HDR layer-1 `CubeCamera` sky reflections, GGX microfacet specular glints, empirical crest subsurface scattering, distance-faded micro-wave detail, Jacobian crest foam, and cubemap-matched horizon fog ([water.frag.glsl](file:///c:/Users/user/Desktop/OceanSimulation/src/water/shaders/water.frag.glsl)).
- **Interactive CPU & GPU Ripple Solvers (Milestones 3 & 4.1)**:
  - Interchangeable solvers behind [RippleSolver.js](file:///c:/Users/user/Desktop/OceanSimulation/src/water/ripples/RippleSolver.js) supporting `64, 128, 256, 512, 1024` grids and runtime `CPU / GPU` switching (clean state reset on switch):
    - [CPURippleSolver.js](file:///c:/Users/user/Desktop/OceanSimulation/src/water/ripples/CPURippleSolver.js): `Float32Array` ping-pong solver with `RGBA8` [RippleTexture.js](file:///c:/Users/user/Desktop/OceanSimulation/src/water/ripples/RippleTexture.js) staging.
    - [GPURippleSolver.js](file:///c:/Users/user/Desktop/OceanSimulation/src/water/ripples/GPURippleSolver.js): Ping-pong `WebGLRenderTarget` (`FloatType RGBA32F` / `HalfFloatType`) with 16-impulse shader batching and zero per-frame readbacks.
  - Mouse raycasting over the centered `200 m × 200 m` domain (`click` drops a ripple; `Shift + drag` paints wakes without blocking `OrbitControls`).
- **Floating Boat, Wakes, Rain & Storm Intensity (Milestones 4.2–4.4)**:
  - [Boat.js](file:///c:/Users/user/Desktop/OceanSimulation/src/objects/Boat.js): Procedural `THREE.Group` vessel with 4-point Gerstner sampling (`bow`, `stern`, `port`, `starboard`), smoothed heave/pitch/roll buoyancy, autopilot figure-8 patrol + `WASD`/Arrow controls, and stern wakes.
  - [Rain.js](file:///c:/Users/user/Desktop/OceanSimulation/src/objects/Rain.js): `2,800` pre-allocated vertical-streak `THREE.Points` with `setDrawRange()`, `y <= 0` impact detection, velocity-scaled impulse amplitudes, and throttled emission (`<= 12/frame`).
  - [Weather.js](file:///c:/Users/user/Desktop/OceanSimulation/src/environment/Weather.js): Unified `Storm Intensity` (`0..1`) slider coordinating waves, foam, micro-detail, rain, boat speed/wakes, atmosphere, lighting, and exposure while preserving independent manual sliders.
- **Performance Evaluation & Research Package (Milestone 5)**:
  - [PerformanceLogger.js](file:///c:/Users/user/Desktop/OceanSimulation/src/utils/PerformanceLogger.js): Non-blocking WebGL 2.0 `EXT_disjoint_timer_query_webgl2` profiling, host/GPU memory accounting, and automated 3-trial A–E runner (`Research Benchmarks -> Run All Experiments (JSON)`).
  - Controlled experiment datasets (`benchmarks/ocean_benchmark_results.json`, `benchmarks/tables/*.csv`), 300-DPI charts & Chrome comparison figures (`paper/figures/`), IEEE-style paper ([paper/RESEARCH_PAPER.md](file:///c:/Users/user/Desktop/OceanSimulation/paper/RESEARCH_PAPER.md)), and live presentation script ([DEMO_SCRIPT.md](file:///c:/Users/user/Desktop/OceanSimulation/DEMO_SCRIPT.md)).

## Controls Summary
- **Left-drag**: Orbit camera (`OrbitControls`)
- **Right-drag / Scroll**: Pan / zoom camera
- **Left-click on water**: Spawn circular ripple
- **Shift + Left-drag on water**: Paint continuous wake ripples
- **W / S or Up / Down**: Boat forward / reverse throttle (auto-disengages Autopilot)
- **A / D or Left / Right**: Boat port / starboard rudder steering

## Installation & Running

```bash
# Install dependencies
npm install

# Start development server
npm run dev

# Build production bundle
npm run build
```

Open the Vite local URL (typically `http://localhost:5173/`) in Google Chrome.

## Research Deliverables
- **Research Paper**: [paper/RESEARCH_PAPER.md](file:///c:/Users/user/Desktop/OceanSimulation/paper/RESEARCH_PAPER.md)
- **Live Demo Script**: [DEMO_SCRIPT.md](file:///c:/Users/user/Desktop/OceanSimulation/DEMO_SCRIPT.md)
- **Raw Benchmark Telemetry & CSVs**: [ocean_benchmark_results.json](file:///c:/Users/user/Desktop/OceanSimulation/benchmarks/ocean_benchmark_results.json) and `benchmarks/tables/`
- **Project Documentation**: [PROJECT_GUIDE.md](file:///c:/Users/user/Desktop/OceanSimulation/PROJECT_GUIDE.md), [DEVELOPMENT_LOG.md](file:///c:/Users/user/Desktop/OceanSimulation/DEVELOPMENT_LOG.md)
