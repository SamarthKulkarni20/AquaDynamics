# Project Continuation & Submission Notes (All Milestones Complete)

All six project milestones (**Milestones 0 through 5**) are **complete** and verified. Use this checklist for final submission, presentation prep, or optional post-project extensions.

---

## 1. Completed Milestones Summary
- **Milestone 0 — Environment & Base Scene**: Vite `8.3.8`, Three.js `0.187.0`, `lil-gui`, `stats.js`, `OrbitControls`, Preetham `Sky`, `400 m` subdivided ocean plane.
- **Milestone 1 — Gerstner Wave Engine**: 4-component trochoidal waves, loop-guard clamping, tangent cross-product analytic normals, Sine vs. Gerstner toggle, CPU `evaluateAt()`.
- **Milestone 2 — Realistic Water Rendering**: HDR `HalfFloatType` layer-1 sky cubemap reflection, Schlick Fresnel, GGX sun specular, crest subsurface scattering, distance-faded micro-wave detail, Jacobian crest foam, cubemap horizon fog.
- **Milestone 3 — Interactive Ripple Simulation**: `CPURippleSolver` + `RippleTexture` (`Uint8`, `R = 128`), `200 m × 200 m` `click` / `Shift + drag` raycasting, gradient-blended normals, CFL & stability tests.
- **Milestone 4 — Advanced Interaction & GPU Solver**: `GPURippleSolver` (`RGBA32F`/`RGBA16F` ping-pong + 16-impulse batching), `CPU / GPU` switch, procedural `Boat` with 4-point wave sampling & stern wakes, `Rain` (`2,800` `THREE.Points`, velocity-scaled throttled impacts), and `Weather` unified `Storm Intensity`.
- **Milestone 5 — Performance, Research & Finalization**:
  - [src/utils/PerformanceLogger.js](file:///c:/Users/user/Desktop/OceanSimulation/src/utils/PerformanceLogger.js) (`EXT_disjoint_timer_query_webgl2` + host/VRAM accounting)
  - Raw JSON & CSV data in [benchmarks/](file:///c:/Users/user/Desktop/OceanSimulation/benchmarks/ocean_benchmark_results.json) and `benchmarks/tables/`
  - High-resolution figures & 300-DPI charts in `paper/figures/`
  - Complete IEEE-style research paper: [paper/RESEARCH_PAPER.md](file:///c:/Users/user/Desktop/OceanSimulation/paper/RESEARCH_PAPER.md)
  - Live demo script & viva Q&A guide: [DEMO_SCRIPT.md](file:///c:/Users/user/Desktop/OceanSimulation/DEMO_SCRIPT.md)

---

## 2. Reproducing Experiments or Exporting PDF/LaTeX
- **Re-run interactive app**:
  ```bash
  npm run dev
  ```
  Open `http://localhost:5173/` in Chrome (`Research Benchmarks -> Run All Experiments (JSON)` downloads fresh trial telemetry).
- **Optional pre-submission additions** (not fabricated in current deliverables):
  - **Human User Study (Experiment A)**: Follow the blind A/B rating protocol in [paper/RESEARCH_PAPER.md](file:///c:/Users/user/Desktop/OceanSimulation/paper/RESEARCH_PAPER.md) Appendix B if required by your course rubric.
  - **PDF Formatting**: Convert [paper/RESEARCH_PAPER.md](file:///c:/Users/user/Desktop/OceanSimulation/paper/RESEARCH_PAPER.md) into two-column IEEE conference PDF using Pandoc / Overleaf IEEEtran template if a formatted PDF submission is required.
