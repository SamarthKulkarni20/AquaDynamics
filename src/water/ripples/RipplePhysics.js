// Fixed 60 Hz, 200 m domain. The original recurrence remains available as Legacy.
export const RIPPLE_DT = 1 / 60;
export const RIPPLE_DOMAIN = 200;
export function ripplePhysics(gridSize, damping, speed = 8, absorbing = true) {
  const dx = RIPPLE_DOMAIN / (gridSize - 1);
  const c = Math.min(Math.max(0, Number(speed) || 0), 0.695 * dx / RIPPLE_DT);
  const d = Math.max(0.001, Math.min(1, Number(damping) || 0.99));
  return {dx, speed:c, r2:(c * RIPPLE_DT / dx)**2,
    gammaDt:-0.5*Math.log(d), spongeCells:25/dx,
    spongeGammaDt:absorbing ? 4*RIPPLE_DT : 0};
}
// Edge damping ramps quadratically over 25 m; the outermost cell stays zero.
export function edgeGammaDt(distance, p) {
  const q = Math.max(0, 1 - distance/p.spongeCells);
  return p.gammaDt + p.spongeGammaDt*q*q;
}
