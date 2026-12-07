# AquaDynamics V2 — implementation and research notes

The V2 extension adds the immersive camera system, navigation dashboard, procedural yacht, day/night atmosphere, lighthouse and floating objects, simplified collision detection, directional wakes, underwater view, Wave Lab, combined surface sampling, Physical/Legacy ripple models, and adaptive graphics quality. The contact fix adds displacement of floating props when the yacht meets them. Islands and audio are intentionally excluded.

## Evaluation plan (not yet a V2 benchmark dataset)

1. Measure propagation speed across resolutions at fixed physical speed and report the numerical error relative to the configured speed.
2. Compare residual squared-height measures for reflective and absorbing boundaries under identical initial conditions.
3. Compare CPU and GPU results with identical configurations, including error, grid size, texture precision and sample time.
4. With a stationary yacht, excite the ripple field near a hull probe. Compare pitch, roll and heave with coupling enabled and disabled. Document GPU snapshot latency.
5. Exercise lighthouse and floating object contact from multiple headings, including reverse and contact near the foundation.
6. Compare graphics quality settings using identical scenes. Report render scale, FPS, GPU time where supported, and CPU/GPU sampling overhead separately.
7. Record device, browser, viewport, solver, quality settings, time step, grid size, trial count, data and code revision for each test.

Do not carry over V1 numerical results as new V2 measurements. Use measured data and distinguish visual verification from quantitative experiments.
