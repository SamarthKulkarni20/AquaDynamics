# Interactive Ocean Simulation — Project Guide

## 1. Objective
Develop a complete, interactive, real-time 3D ocean simulation combining:
1. **Large-scale ocean waves** modeled with multi-component Gerstner (trochoidal) wave equations and analytic surface normals in a custom GLSL vertex shader.
2. **Small-scale interactive ripples** modeled via interchangeable CPU ping-pong (`Float32Array`) and GPU ping-pong (`WebGLRenderTarget`) 2D height-field wave solvers triggered by mouse raycasting, falling rain impacts, and moving boat wakes.
3. **Realistic water rendering** in a custom GLSL fragment shader (Schlick Fresnel reflection, HDR sky cubemap reflection, crest-thickness water colour variation & subsurface scattering, GGX sun specular highlights, micro-wave normal detail, and Jacobian crest foam).
4. **Environmental interaction**: orbit camera, procedural floating boat with 4-point buoyancy and pitch/roll alignment, boat stern wakes, `THREE.Points` rain with velocity-scaled throttled impacts, and a unified `Storm Intensity` controller.
5. **Empirical research evaluation**: controlled 3-trial performance and numerical experiments (Experiments A–E), hardware inventory capture, CSV/JSON datasets, publication figures, an IEEE-style research paper (`paper/RESEARCH_PAPER.md`), and a live presentation script (`DEMO_SCRIPT.md`).

> **Scope Honesty:**
> - Both `CPURippleSolver` and `GPURippleSolver` implement a simplified linear 2D height-field wave-equation approximation and do **not** simulate full Navier–Stokes fluid dynamics, breaking waves, vorticity, or volumetric splashes.
> - Milestone 2 water colour variation, crest subsurface scattering, and fragment micro-wave normals are **empirical visual approximations** (not full radiative-transfer refraction or seabed bathymetry ray-marching).
> - Three.js's built-in Preetham `Sky` uses an analytical 2D procedural cloud layer, **not** ray-marched volumetric 3D storm clouds.
> - Mouse-to-water raycasting and `Rain` water-crossing detection test against the mean `y = 0` plane (`_raycastPlane` / `y <= 0`) rather than sampling displaced Gerstner height per raindrop.
> - No human user-preference survey was run during Experiment A; an optional blind A/B preference study protocol is documented in `paper/RESEARCH_PAPER.md` Appendix B.

---

## 2. Requirements & Technology Stack
| Layer | Choice | Version / Notes |
|---|---|---|
| Operating System | Windows 11 Home Single Language | Build `22631`, 64-bit |
| CPU / RAM | Intel Core `i5-1135G7` (`4C/8T @ 2.40 GHz`) | `8 GB` system RAM |
| GPU / Driver | `Intel(R) Iris(R) Xe Graphics` | Driver `32.0.101.5989`, `ANGLE D3D11` |
| IDE | Google Antigravity | — |
| Language | JavaScript (ES Modules) | `"type": "module"` |
| 3D Engine | Three.js | `0.187.0` |
| Graphics / Shaders | WebGL 2.0 + Custom GLSL | Imported via Vite `?raw` |
| Build Tool | Vite | `8.3.8` |
| GUI & Telemetry | `lil-gui`, `stats.js` | `0.21.0`, `0.17.0` |
| Browser | Google Chrome | Verified on `158.0.8127.38` |

---

## 3. Software & Research Architecture (Final)

```text
OceanSimulation/
├── benchmarks/
│   ├── ocean_benchmark_results.json         # Complete 3-trial raw telemetry + hardware profile
│   └── tables/
│       ├── expA_wave_models.csv
│       ├── expB_cpu_vs_gpu_grid.csv
│       ├── expC_mesh_resolution.csv
│       ├── expD_damping.csv
│       └── expE_simultaneous_sources.csv
├── paper/
│   ├── RESEARCH_PAPER.md                    # Complete IEEE-style research paper
│   └── figures/
│       ├── chart1_cpu_vs_gpu_grid.png
│       ├── chart2_mesh_and_waves.png
│       ├── chart3_damping_and_sources.png
│       ├── fig1_sine_vs_gerstner.png
│       ├── fig2_mesh_and_normals.png
│       ├── fig3_gpu_ripples_and_boat.png
│       ├── fig4_storm_progression.png
│       └── raw/                             # Clean 1280x720 Chrome PNG captures
├── public/
│   ├── favicon.svg
│   └── icons.svg
├── src/
│   ├── main.js                              # Entry, raycasting, WASD bridge, loop, disposal, diagnostics
│   ├── style.css                            # Full-viewport canvas layout
│   ├── core/
│   │   ├── AnimationLoop.js
│   │   ├── CameraManager.js
│   │   ├── Renderer.js
│   │   └── SceneManager.js
│   ├── environment/
│   │   ├── Sky.js                           # Preetham Sky dome, atmosphere helper & HDR cubemap capture
│   │   └── Weather.js                       # Unified Storm Intensity [0..1] controller
│   ├── objects/
│   │   ├── Boat.js                          # Procedural vessel, 4-point buoyancy, steering & stern wakes
│   │   └── Rain.js                          # THREE.Points rain + velocity-scaled throttled impacts
│   ├── ui/
│   │   └── Controls.js                      # lil-gui controls + Research Benchmarks runner
│   ├── utils/
│   │   └── PerformanceLogger.js             # Zero-overhead frame/WebGL2-timer/memory & A-E runner
│   └── water/
│       ├── Water.js
│       ├── WaterGeometry.js
│       ├── GerstnerWaves.js
│       ├── ripples/
│       │   ├── RippleSolver.js
│       │   ├── CPURippleSolver.js
│       │   ├── GPURippleSolver.js
│       │   ├── RippleTexture.js
│       │   └── shaders/
│       │       ├── rippleUpdate.vert.glsl
│       │       ├── rippleUpdate.frag.glsl
│       │       └── rippleImpulse.frag.glsl
│       └── shaders/
│           ├── water.vert.glsl
│           └── water.frag.glsl
├── DEMO_SCRIPT.md                           # Timed 6-minute presentation & Q&A guide
├── DEVELOPMENT_LOG.md
├── NEXT_SESSION_PROMPT.md
├── PROJECT_GUIDE.md
├── README.md
├── index.html
└── package.json
```

---

## 4. Development Milestones — All Complete

| Milestone | Scope | Status |
|---|---|---|
| **Milestone 0** | Environment, Vite setup, base scene, camera, renderer, sky, lighting, subdivided water plane | **Completed** |
| **Milestone 1** | Gerstner wave engine, multi-wave summation, custom GLSL vertex shader, analytic normals, GUI controls | **Completed** |
| **Milestone 2** | Realistic water rendering (custom fragment shader, Schlick Fresnel, sky cubemap reflection, GGX specular, depth/crest colour, foam) | **Completed** |
| **Milestone 3** | Interactive 2D CPU height-field ripple solver, raycasting, GPU texture upload, combined normals, stability tests | **Completed** |
| **Milestone 4** | GPU ping-pong ripple solver (`CPU / GPU` switch, `64..1024`), floating boat + 4-point buoyancy/wakes, `Rain.js`, unified `Storm Intensity` | **Completed** |
| **Milestone 5** | `PerformanceLogger.js`, controlled 3-trial Experiments A–E, hardware specs, CSVs, 300-DPI graphs, screenshots, `RESEARCH_PAPER.md`, `DEMO_SCRIPT.md` | **Completed** |

---

## 5. Summary of Key Empirical Findings (Milestone 5)
- **CPU vs. GPU Numerical Parity (`FloatType RGBA32F`)**: `maxAbsDiff <= 4.10e-7`, `RMSE <= 4.65e-8`, Dirichlet `borderMax = 0`.
- **Experiment A (Sine vs. Gerstner)**: Both hit `60 Hz` VSync at `256×256` (`4.63–5.68 ms` GPU render); vertex ALU separation emerges at `512×512` (`52.45 FPS` Sine vs `47.05 FPS` Gerstner).
- **Experiment B (CPU vs. GPU Grids `64..1024`)**: CPU edges GPU at `64×64` (`0.26 ms` vs `0.46 ms` JS + `0.66 ms` GPU); GPU pulls decisively ahead from `256×256` onward, cutting `1024×1024` update time from `16.68 ms` (`54.16 FPS`) to `3.52 ms` GPU (`0.29 ms` JS, **`60.05 FPS`**, `4.73×` compute speedup, `57.9×` host offload).
- **Experiment C (Mesh Resolution `64..512`)**: Increasing triangles `64×` (`8.2K -> 524.3K`) increases GPU render time monotonically from `3.27 ms` to `5.91 ms` (`0.18 MB -> 14.03 MB`).
- **Experiment D (Damping `0.900–1.005`)**: Energy lifetime (`1%`) scales from `0.53 s` (`0.900`) to `6.37 s` (`0.990` default) and `12.62 s` (`0.995`), while `1.005` diverges immediately (`peak = 10.03`).
- **Experiment E (`1–100` Simultaneous Sources)**: Batched 16-impulse passes keep GPU scaling near-flat (`0.97 ms` -> `1.25 ms`, `+0.28 ms` total) while CPU scales to `2.85 ms` (`8.2×` higher host cost).
