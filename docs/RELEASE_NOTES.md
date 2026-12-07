# AquaDynamics v2.0.2

This release packages the completed V2 maritime simulation with AquaDynamics branding, updated documentation, a custom favicon and deployment preparation. The simulation features and contact fix are inherited from v2.0.1.

## Highlights
- Interactive Gerstner waves and CPU/GPU ripple simulation with Physical and Legacy modes.
- Yacht navigation, six cameras, first-person helm instruments and underwater exploration.
- Offshore lighthouse, floating objects, simplified collision response and ripple-driven buoyancy.
- Dynamic weather, time of day, directional wake foam and adaptive graphics quality.
- Wave laboratory with probes, heatmap, controlled disturbances and CSV export.
- New project branding and a repository-ready README.

## Known limitations
WebGL 2.0 and compatible GPU features are required. Water physics, wake patterns, underwater optics and contact response are simplified. GPU snapshot sampling is approximate and can introduce latency. The original research benchmarks do not establish V2 performance.

## Running locally
```bash
npm ci
npm run dev
```
For a production build, use `npm run build`.
