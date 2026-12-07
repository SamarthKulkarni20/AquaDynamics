# Development Log

---

## Session 1 — 2026-11-26 — Environment Setup, Milestone 0 & Milestone 1
- Verified Windows environment, initialized Vite + Three.js + `lil-gui` + `stats.js`, built base scene (`M0`) and 4-wave Gerstner engine (`M1`). Verified `1.000000000` normal dot parity and `60 FPS`, `0` console errors.

## Session 2 — 2026-11-26 — Milestone 2: Realistic Water Rendering
- Added HDR `HalfFloatType` layer-1 Preetham `CubeCamera` reflections, Schlick Fresnel, GGX sun specular, crest subsurface scattering, micro-wave normal detail, Jacobian foam, and cubemap-matched horizon fog (`60 FPS`, `0` errors).

## Session 3 — 2026-11-26 — Milestone 3: Interactive Ripple Simulation
- Implemented `RippleSolver`, `CPURippleSolver`, `RippleTexture`, raycast `click` + `Shift + drag` interaction, vertex displacement + gradient normal blending, and debug texture view (`46–60 FPS`, `0` errors).

## Session 4 — 2026-11-28 — Milestone 4: Advanced Interaction and GPU Ripple Solver
- Implemented and verified sequentially: `GPURippleSolver` (`FloatType RGBA32F` ping-pong, 16-impulse batching, `64..1024`, `CPU <-> GPU` clean-reset switch, `maxAbsDiff <= 4.10e-7`), procedural `Boat` (4-point Gerstner buoyancy, autopilot + `WASD` steering), stern wakes + `Rain` (`2,800` `THREE.Points`, velocity-scaled throttled impacts), and `Weather` (`Storm Intensity` `0..1`). Verified `0` console errors across all checkpoints in Chrome.

---

## Session 5 — 2026-11-28 — Milestone 5: Performance, Research and Finalization

### Objective
Instrument accurate CPU + WebGL 2.0 GPU hardware benchmarking, record host hardware/driver specs, execute controlled 3-trial Experiments A–E, capture high-resolution figures and data plots, author the IEEE-style research paper and live demo script, and finalize project documentation.

---

### Files Created / Modified
- **Created** [src/utils/PerformanceLogger.js](file:///c:/Users/user/Desktop/OceanSimulation/src/utils/PerformanceLogger.js):
  - Implemented descriptive statistics (`computeStats`), non-blocking WebGL 2.0 `EXT_disjoint_timer_query_webgl2` `GpuTimerRing` checking `GPU_DISJOINT_EXT` once per frame, host/VRAM buffer memory estimators, and `runAllExperiments({ trials: 3, measureFrames: 60 })` executing A–E cleanly while preserving scene state.
- **Modified** [src/main.js](file:///c:/Users/user/Desktop/OceanSimulation/src/main.js) & [src/ui/Controls.js](file:///c:/Users/user/Desktop/OceanSimulation/src/ui/Controls.js):
  - Wired `perfLogger.onFrameBegin()`, `runRippleTimed()` (wrapping both timed impulse injection + `stepRipples`), `runRenderTimed()`, `onFrameEnd()`, `dispose()`, `[64, 128, 256, 384, 512]` mesh resolution selector, and the collapsible `Research Benchmarks` GUI folder (`Run All Experiments (JSON)`).
- **Created Raw Data & Tables**:
  - [benchmarks/ocean_benchmark_results.json](file:///c:/Users/user/Desktop/OceanSimulation/benchmarks/ocean_benchmark_results.json)
  - [benchmarks/tables/expA_wave_models.csv](file:///c:/Users/user/Desktop/OceanSimulation/benchmarks/tables/expA_wave_models.csv)
  - [benchmarks/tables/expB_cpu_vs_gpu_grid.csv](file:///c:/Users/user/Desktop/OceanSimulation/benchmarks/tables/expB_cpu_vs_gpu_grid.csv)
  - [benchmarks/tables/expC_mesh_resolution.csv](file:///c:/Users/user/Desktop/OceanSimulation/benchmarks/tables/expC_mesh_resolution.csv)
  - [benchmarks/tables/expD_damping.csv](file:///c:/Users/user/Desktop/OceanSimulation/benchmarks/tables/expD_damping.csv)
  - [benchmarks/tables/expE_simultaneous_sources.csv](file:///c:/Users/user/Desktop/OceanSimulation/benchmarks/tables/expE_simultaneous_sources.csv)
- **Created Figures & Charts (`paper/figures/`)**:
  - Real Chrome `1280×720` screenshots in `paper/figures/raw/` (`sine_t4.png`, `gerstner_t4.png`, `wireframe_256.png`, `analytic_normals.png`, `gpu_ripples_boat.png`, `gpu_ripples_debug.png`, `storm_00.png`, `storm_05.png`, `storm_10.png`).
  - Labeled panels & 300-DPI Python Matplotlib plots (`fig1_sine_vs_gerstner.png`–`fig4_storm_progression.png`, `chart1_cpu_vs_gpu_grid.png`–`chart3_damping_and_sources.png`), visually inspected for zero text/legend overlap.
- **Created Research & Presentation Deliverables**:
  - [paper/RESEARCH_PAPER.md](file:///c:/Users/user/Desktop/OceanSimulation/paper/RESEARCH_PAPER.md): Full IEEE-style paper with math equations, hardware specs, data tables, embedded figures, references, and explicit scope limits.
  - [DEMO_SCRIPT.md](file:///c:/Users/user/Desktop/OceanSimulation/DEMO_SCRIPT.md): Timed 6-minute presentation walkthrough and viva Q&A preparation.

---

### Problems Encountered & Fixes
1. **Experiment E impulse timing boundary**:
   - **Cause**: Initial benchmark draft injected `onBeforeFrame` impulses outside `runRippleTimed()`, causing CPU Gaussian `addImpulse` loops (and early GPU batch flushes above 16) to fall outside measured `ripCpuMs`/`ripGpuMs`.
   - **Fix**: Added `onInTimedStep` (`runTimedInjector()`) inside `runRippleTimed()`, rebuilt, and re-ran the full 3-trial A–E suite cleanly (`146.1 s`).
2. **Chart legend/label overlap caught on inspection**:
   - **Cause**: In `chart1` panel (b) the legend touched the lowest `64×64` marker, and in `chart2` panel (a) the `512x512` annotation overlapped the geometry buffer line.
   - **Fix**: Adjusted legend `bbox_to_anchor` and label offset (`(-18, -14)`), regenerated charts, and visually verified via `read_file`.

---

### Hardware Inventory & Experimental Summary
- **System**: `Windows 11` (Build `22631`), `Core i5-1135G7` (`4C/8T`), `Intel Iris Xe Graphics` (Driver `32.0.101.5989`, `ANGLE D3D11`), `8 GB RAM`, `Chrome 158.0.8127.38` (`1280×720`), `EXT_disjoint_timer_query_webgl2 = true`, `performance.memory = true`.
- **Production Build**: `npm run build` passed cleanly (`33 modules transformed`, `928 ms`, zero BOM bytes).
- **Results Highlights (3 trials per condition)**:
  - **Exp A**: `256×256` Sine `60.09 FPS` (`5.68 ms` GPU) vs Gerstner `60.07 FPS` (`4.63 ms` GPU); `512×512` Sine `52.45 FPS` (`7.40 ms` GPU) vs Gerstner `47.05 FPS` (`9.08 ms` GPU).
  - **Exp B**: `64×64` CPU `0.260 ms` vs GPU `0.663 ms` (`+0.456 ms` JS); `256×256` CPU `1.793 ms` vs GPU `0.868 ms` (`0.255 ms` JS); `512×512` CPU `4.751 ms` vs GPU `1.488 ms` (`0.266 ms` JS); `1024×1024` CPU `16.679 ms` (`54.16 FPS`) vs GPU `3.524 ms` (`0.288 ms` JS, **`60.05 FPS`**, `4.73×` compute speedup, `57.9×` host offload).
  - **Exp C**: `64..512` mesh segments scale GPU render cost smoothly `3.266 ms -> 5.905 ms` (`0.18 MB -> 14.03 MB`).
  - **Exp D**: Damping `0.900 -> 0.995` extends `1%` energy lifetime `0.533 s -> 12.617 s`; `1.005` diverges (`peak = 10.027`).
  - **Exp E**: Across `1 -> 100` simultaneous sources, CPU grows `1.539 -> 2.850 ms` while GPU grows only `0.970 -> 1.249 ms` (`+0.279 ms`) at `0.349 ms` JS overhead.
