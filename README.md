# AquaDynamics

**Real-time ocean simulation & maritime laboratory**

![Version](https://img.shields.io/badge/version-2.0.2-167b91) ![Graphics](https://img.shields.io/badge/graphics-WebGL%202.0-167b91) ![Language](https://img.shields.io/badge/language-JavaScript-F7DF1E)

A browser-based computer graphics project combining interactive ocean rendering, yacht navigation and experimental wave physics. Built with Three.js, custom GLSL shaders and Vite, AquaDynamics integrates analytical Gerstner swells with interchangeable CPU/GPU height-field ripple solvers.

> Undergraduate engineering research prototype. The water and vessel models are simplified and are not intended for operational maritime navigation or engineering certification.

## Explore the simulation

| Scenario | Experience |
| --- | --- |
| Free exploration | Navigate the yacht, offshore lighthouse and floating objects. |
| Storm navigation | Pilot through rough seas, rain, foam and lightning. |
| Wave laboratory | Generate disturbances, inspect ripple heatmaps, monitor probes and export CSV measurements. |
| Cinematic cruise | Observe an automated yacht cruise with the HUD hidden. |

## Features

- **Ocean rendering:** four directional Gerstner waves, analytical normals, Fresnel reflection, GGX highlights, procedural foam and sky reflections.
- **Interactive wave physics:** CPU and GPU solvers, configurable 64–1024 grids, pointer disturbances, Physical and Legacy wave models, adjustable wave speed and absorbing edge layers.
- **Maritime simulation:** procedural motor yacht, working helm instruments, manual controls, autopilot, four-point buoyancy, directional wake and fading surface foam.
- **Object interaction:** floating buoys, barrels, crates and driftwood respond to waves and ripples; simplified yacht–object contact and lighthouse collision detection.
- **Environment:** offshore rotating beacon, dynamic time of day, night sky, storms, rain, lightning and underwater camera with approximate caustics.
- **Scientific tools:** two wave probes, live elevation plots, signed ripple heatmap, controlled disturbance experiments, CSV export and legacy benchmark tooling.
- **Interface:** six camera modes, live navigation telemetry, weather presets, launch scenarios and adaptive graphics quality.

## Getting started

Use a desktop browser with hardware-accelerated WebGL 2.0 and a compatible Node.js release (22.12+ in the Node 22 series, or a newer supported release). The project does not require a database, API keys or a backend server.

```bash
git clone https://github.com/SamarthKulkarni20/AquaDynamics.git
cd AquaDynamics
npm ci
npm run dev
```

Open the local URL printed by Vite (usually `http://localhost:5173`).

For a production build and local preview:

```bash
npm run build
npm run preview
```

## Controls

| Input | Action |
| --- | --- |
| W / S or Up / Down | Forward / reverse throttle |
| A / D or Left / Right | Steering |
| 1–6 | Orbit, cockpit, chase, aerial, cinematic, underwater |
| C | Cycle cameras |
| Right mouse drag (cockpit) | Look around |
| R | Recenter cockpit view |
| Left-click water | Create a ripple |
| Shift + left-drag | Paint ripple trail |
| H | Hide / show HUD |
| L | Open / close Wave Lab |
| M | Simulation modes and graphics quality |

Use the Advanced panel for solver selection, mesh resolution, wave parameters and benchmark controls. Scenario presets reset the vessel, wake and ripple state; they do not change the selected solver or physics model.

## Architecture

```mermaid
flowchart TD
    A[Input and scenario menu] --> B[Simulation loop]
    B --> C[Gerstner wave model]
    B --> D[CPU or GPU ripple solver]
    C --> E[Water vertex and fragment shaders]
    D --> E
    C --> F[Surface sampler]
    D --> F
    F --> G[Yacht and floating objects]
    G --> H[Contact and wake effects]
    H --> D
    B --> I[Atmosphere and rain]
    I --> E
    F --> J[Wave Lab and telemetry]
    E --> K[WebGL renderer]
    G --> K
    I --> K
```

```text
src/
  core/          Rendering, camera, frame loop and adaptive quality
  environment/   Sky, weather, atmosphere and underwater view
  objects/       Yacht, lighthouse, floating props, collisions and wakes
  water/         Gerstner waves, surface sampling, shaders and ripple solvers
  ui/            Navigation HUD, simulation menu, Wave Lab and controls
  utils/         Performance benchmarking
public/          Static assets and favicon
```

## Research and reproducibility

The original research manuscript evaluates the hybrid Gerstner/height-field architecture and CPU/GPU performance. V2 extends that prototype with world-space ripple propagation speed, absorbing boundaries and one-way ripple-driven object motion. Legacy mode is retained for the original recurrence, but reproducing the original benchmark results should use the original V1 source and hardware configuration. Do not interpret V1 benchmark results as measurements of V2.

The current model is a linear two-dimensional height field, not a full Navier–Stokes simulation. CPU buoyancy samples the height field directly; GPU buoyancy uses throttled snapshots, with possible sampling latency and performance overhead. The wake, atmospheric optics, underwater effects and contact geometry are approximations. Collision forces are not fully coupled back into vessel motion. GPU features depend on browser and graphics-driver support.

Start with the [project guide](PROJECT_GUIDE.md) and [development log](DEVELOPMENT_LOG.md) for historical V1 implementation details. See [V2 notes](docs/V2_NOTES.md) for the extended system and evaluation checklist.

## Deployment

Deploy as a Vite application using Vercel: root directory is the repository root, build command is `npm run build`, output directory is `dist`, and no environment variables are required for the simulation itself. Choose a supported Node version compatible with Vite. Test the production URL on a WebGL 2.0-capable desktop browser.

## Screenshots

See [the screenshot guide](docs/screenshots/README.md) for suggested captures of the current release.

## Project information

Developed as a Computer Graphics project at RV Institute of Technology and Management. The repository contains the source code and historical development documentation. Research publication status is not implied by this repository.
