# Live Demonstration Script — Interactive Ocean Simulation

**Target Duration:** ~6 minutes  
**Setup Checklist Before Presenting:**
1. Run `npm run dev` in `c:\Users\user\Desktop\OceanSimulation` and open `http://localhost:5173/` in **Google Chrome** (`1280×720` or full screen).
2. Ensure hardware acceleration is active and `Stats.js` FPS badge is visible at top-left.
3. Have **OrbitControls**, mouse pointer, and **W/A/S/D** keys ready.

---

## Part 1 — Scene & Gerstner Wave Engine (0:00 – 1:30)
1. **Default View**: Point out the live `400 m × 400 m` ocean surface running smoothly in WebGL 2.0 (`Stats.js` at top-left), HDR sky reflections, Fresnel grazing transition, GGX specular glints, and crest foam.
2. **Sine vs. Gerstner Demonstration**:
   - Open `Global Wave Controls` and toggle **`Gerstner Mode (vs Sine)` OFF** then **ON** (temporarily bump `Amplitude Scale` to `1.6` if helpful).
   - Explain: *Sine waves only displace vertically (`Q = 0`), leaving rounded domes; Gerstner waves add horizontal trochoidal displacement (`Q > 0`), pinching wave crests sharp and giving the Jacobian compression signal (`vJacobian`) used for foam.*
   - Click `Reset Default Spectrum`.
3. **Analytic Normals & Mesh**:
   - Open `Simulation` and toggle **`Show Analytic Normals`** ON briefly to show tangent cross-product RGB surface normals ($\mathbf{T}_z \times \mathbf{T}_x$), then turn it OFF.
   - Toggle **`Wireframe`** ON briefly to show the `256×256` subdivided mesh compressing horizontally along crests, then turn it OFF.

## Part 2 — Interactive CPU vs. GPU Ripple Solvers (1:30 – 3:15)
1. **Mouse Raycasting & OrbitControls Coexistence**:
   - Drag with left mouse button to show smooth camera orbiting (`OrbitControls`).
   - **Single-click** on the foreground ocean to spawn radial ripple rings; **hold `Shift` + left-drag** to paint a continuous curved wake trail without rotating the camera.
2. **Height-Field Debug View**:
   - Open `Ripple Simulation` and enable **`Debug: Show Ripple Tex`**. Show the active `200 m × 200 m` wave-equation domain and explain Dirichlet zero borders and CFL stability ($c\,\Delta t/\Delta x = 1/\sqrt{2}$).
   - Turn `Debug: Show Ripple Tex` OFF and click `Clear Ripples`.
3. **Live CPU → GPU Solver Switch (`1024×1024`)**:
   - Set `Grid Size` to **`1024`** while **`Solver Type` is `CPU`**, noting the host compute workload jump (~`16.7 ms` per frame in benchmarks).
   - Switch **`Solver Type` to `GPU`** (`FloatType RGBA32F` ping-pong render targets). Explain that active waves reset cleanly to avoid GPU-to-CPU readback stalls, click on the ocean to launch crisp `1024×1024` ripples at `~60 FPS` with near-zero JS thread load (`0.29 ms`).
   - Reset `Grid Size` back to `256`.

## Part 3 — Floating Boat, Buoyancy, Wakes & Rain (3:15 – 4:45)
1. **4-Point Wave Buoyancy**:
   - Focus camera closer to the sailing boat (`Autopilot Patrol` enabled). Explain that `Boat.js` evaluates `water.evaluateAt()` at **bow, stern, port, and starboard** using two fixed-point inversions of horizontal Gerstner shift to derive smoothed heave, pitch, and roll (`'YXZ'` Euler).
2. **Manual Steering & Boat Wakes**:
   - Press **`W` / `A` / `D`** to manually pilot the boat (showing `Autopilot Patrol` automatically disengages) and observe stern wakes injecting continuous ripples into the active solver (`Wake Strength`, `Wake Freq`). Re-enable `Autopilot Patrol`.
3. **Rain Particle System**:
   - Open `Rain & Impacts`, briefly slide `Rain Intensity` to `1.0`, and point out falling streak density, wind drift, `y <= 0` water crossings, velocity-scaled impulse amplitudes, and rate throttling (`<= 12` impacts/frame fitting inside one GPU `16`-slot batch pass).

## Part 4 — Unified Storm Intensity & Benchmarks (4:45 – 6:00)
1. **Storm Progression**:
   - Open `Weather / Storm` and sweep **`Storm Intensity`** smoothly:
     - **`0.00`**: Calm sunlit sea, `0` rain, light swells, low foam.
     - **`0.50`**: Squall conditions with rain streaks and choppy swells.
     - **`1.00`**: Heavy storm swells, dense wind-driven rain, heavy crest whitecaps, and darker Preetham atmosphere + cubemap horizon fog.
   - Click `Reset Breeze (0.25)` and demonstrate that individual manual sliders (`Amplitude Scale`, `Foam Intensity`, etc.) remain cleanly editable afterwards.
2. **Research Results Highlight**:
   - Show `Research Benchmarks` folder in GUI (which runs automated 3-trial A–E sweeps and downloads JSON) and summarize key findings: bit-exact CPU/GPU parity (`~10⁻⁷`), crossover above `128×128`, **`4.73×` compute speedup & `57.9×` host offload at `1024×1024`**, and `100`-source GPU batch scaling (`+0.28 ms`).

---

## Quick Viva / Reviewer Q&A Preparation
- **Q: Is the 2D ripple solver full Navier–Stokes fluid physics?**  
  *A: No — it is a simplified explicit central-difference 2D wave-equation height-field model tuned at $c\Delta t/\Delta x = 1/\sqrt{2}$, ideal for small-amplitude dispersive ripples without breaking waves or vorticity.*
- **Q: Why did `CPU` outperform `GPU` slightly at `64×64`?**  
  *A: On `4,096` cells, WebGL FBO render-target binding and fullscreen draw dispatch overhead (`~0.46 ms` JS + `~0.66 ms` GPU) outweighs a pure tight typed-array loop (`~0.26 ms`). Above `128×128`, GPU parallelism dominates.*
- **Q: How did you verify CPU and GPU match numerically without hurting frame rate?**  
  *A: Runtime rendering performs zero GPU-to-CPU readbacks; an isolated diagnostic (`compareSolvers()`) runs both solvers side-by-side and reads back pixels once via `readRenderTargetPixels()`, measuring `maxAbsDiff <= 4.10e-7`.*
