# Manuscript Preparation Notes & Audit Log

This document records editorial placeholders, data provenance, verified project implementation state, and known measurement caveats requiring author confirmation prior to journal/conference submission.

---

## 1. Author & Submission Placeholders Requiring Confirmation
- **Author Block**: `Ocean_Simulation_Research_Paper.docx` currently uses editable placeholder fields:
  - `[Author Name]`
  - `[Department of Computer Science]`
  - `[Institution / University Name]`
  - `[City, Country]`
  - `[author.email@institution.edu]`
- **Target Venue**: No specific journal or conference template has been assumed. The manuscript uses a generic single-column A4 academic journal format (`Times New Roman`, 0.80 in top/bottom and 0.85 in left/right margins, pure black typography, plain white background) ready to adapt to IEEEtran, Springer, Elsevier, or ACM layouts.

---

## 2. Project Implementation Status (Verified From Codebase)
All six project milestones (**Milestones 0 through 5**) are implemented and verified in the existing source code without modifications during this manuscript task:
- **Gerstner Wave Engine**: `src/water/GerstnerWaves.js` and `src/water/shaders/water.vert.glsl` implement 4-component directional Gerstner waves with loop-guard clamping (`Q_eff = rawSteepness / max(1.0, activeWaves * rawSteepness * k * amplitude)`), exact analytical tangent cross-product normals (`cross(tangentZ, tangentX)`), horizontal Jacobian determinant (`vJacobian`), and identical CPU evaluation (`evaluateAt()`).
- **Optical Shading**: `src/water/shaders/water.frag.glsl` and `src/environment/Sky.js` implement Schlick Fresnel (`F0 = 0.02, p = 5.0`), layer-1 `256×256` `HalfFloatType` cubemap reflection (`NoToneMapping`, `showSunDisc = 0` during capture), GGX microfacet specular (`distributionGGX`, `geometrySchlickGGX`), distance-faded 2-octave value-noise micro-slopes (`25–145 m`), empirical height absorption + crest forward scattering, Jacobian + height foam (`110–240 m` fade), and cubemap-sampled exponential horizon fog.
- **CPU & GPU Ripple Solvers**: `src/water/ripples/CPURippleSolver.js`, `RippleTexture.js`, and `GPURippleSolver.js` implement identical 60 Hz fixed-step explicit leapfrog recurrences (`(neighbours * 0.5 - prev) * damping`) with zero Dirichlet borders over a `200 m × 200 m` centered domain (`[-100, +100]^2`). Switching solvers resets the wave state cleanly rather than reading back GPU buffers.
- **Boat, Wakes, Rain, Storm**: `src/objects/Boat.js` (4-point Gerstner hull sampling with two fixed-point trochoid inversions, `'YXZ'` smoothed heave/pitch/roll, autopilot + `WASD`, 12 Hz stern wakes), `src/objects/Rain.js` (`2,800` `THREE.Points`, `y <= 0` impact detection, velocity-scaled strength, throttled `<= 12` impulses/frame), and `src/environment/Weather.js` (`0..1` storm slider with 5-anchor piecewise-linear curves).

---

## 3. Data Provenance & Measurement Caveats
1. **Experimental Telemetry Source**: All numerical tables and performance figures match [benchmarks/ocean_benchmark_results.json](file:///c:/Users/user/Desktop/OceanSimulation/benchmarks/ocean_benchmark_results.json) (3 independent trials per condition, 60 measured frames per trial / 25 frames for CPU `1024×1024`) and Chrome WebGL2 parity checks recorded in [DEVELOPMENT_LOG.md](file:///c:/Users/user/Desktop/OceanSimulation/DEVELOPMENT_LOG.md).
2. **VSync `60 Hz` Frame-Rate Ceiling**: Google Chrome (`1280×720`, Windows D3D11 SwapChain) enforces `60 Hz` compositor VSync during `requestAnimationFrame` loops. Consequently, conditions whose total frame cost stays below `16.67 ms` report `~60.0–60.3 FPS`. True sub-frame computational differences were measured directly using non-blocking WebGL 2.0 hardware queries (`EXT_disjoint_timer_query_webgl2`) and host `performance.now()` step timers.
3. **Human User-Preference Survey (Omitted / Optional)**: The Master Prompt mentioned an optional small user-preference survey under Experiment A ("through a small survey if feasible"). Because no human participants were surveyed, no survey results are reported or fabricated; instead, visual crest differences are illustrated via identical frozen-time captures (`t = 4.0 s`) and a reproducible blind A/B protocol template is suggested if the author conducts user testing before submission.
4. **Hardware Scope**: All benchmark measurements reflect an `11th Gen Intel Core i5-1135G7` + integrated `Intel Iris Xe Graphics` (`8 GB` RAM, Windows 11). Dedicated discrete GPUs were not tested.
5. **Embedded Figures Typography**: Composite plots (`chart1`–`chart3`) were formatted on plain white backgrounds with Times-compatible serif typography (`chart*_bw` or `chart*_journal.png` generated cleanly in `paper/figures/` without modifying `src/`), and simulation screenshots represent literal WebGL canvas captures.
