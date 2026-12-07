import { RippleSolver } from './RippleSolver.js';
import { RippleTexture } from './RippleTexture.js';
import { ripplePhysics, edgeGammaDt } from './RipplePhysics.js';

/**
 * CPU-side 2D height-field wave solver using the classic explicit finite-difference
 * discretisation of the 2D wave equation:
 *
 *   new[i,j] = ((h[i-1,j] + h[i+1,j] + h[i,j-1] + h[i,j+1]) / 2 - prev[i,j]) * damping
 *
 * This is a second-order-in-time, second-order-in-space explicit leapfrog stencil.
 * The factor of 1/2 instead of 1 arises because the spatial Laplacian uses four
 * neighbours on a unit grid, so the implicit CFL wave speed is c*dt/dx = 1/sqrt(2),
 * which is exactly at the stability boundary. Damping must be in (0,1] to prevent
 * amplitude growth. Values 0.985-0.995 give realistic long-lived ocean ripples.
 *
 * IMPORTANT: This is a simplified discrete wave model, NOT a full Navier-Stokes
 * fluid solver. It does not simulate breaking waves, splashes, or viscosity.
 *
 * Frame-rate independence is achieved by accumulating wall-clock time and running
 * as many fixed-timestep steps as the accumulator allows (semi-fixed timestep).
 */
export class CPURippleSolver extends RippleSolver {
  static STEPS_PER_SECOND = 60;

  constructor(gridSize = 256, damping = 0.990) {
    super(gridSize, damping);
    const N = gridSize * gridSize;
    this._curr = new Float32Array(N);
    this._prev = new Float32Array(N);
    this._rippleTexture = new RippleTexture(gridSize);
    this._accumulator   = 0;
    this._fixedDt       = 1 / CPURippleSolver.STEPS_PER_SECOND;
  }

  step(dt) {
    this._accumulator += Math.min(dt, 0.1);
    while (this._accumulator >= this._fixedDt) {
      this._solveStep();
      this._accumulator -= this._fixedDt;
    }
    this._rippleTexture.upload(this._curr);
  }

  _solveStep() {
    const N    = this.gridSize;
    const curr = this._curr;
    const prev = this._prev;
    const next = prev; // reuse prev buffer as output

    if (this.physicsMode === 'Physical') {
      const p = ripplePhysics(N, this.damping, this.waveSpeed, this.absorbing);
      const key = `${N}/${this.damping}/${this.waveSpeed}/${this.absorbing}`;
      if (this._physicsKey !== key) {
        this._physicsKey = key;
        this._edgeGamma = new Float64Array(N);
        this._edgeDistance = new Int32Array(N);
        for (let i = 0; i < N; i++) {
          this._edgeDistance[i] = Math.min(i, N - 1 - i);
          this._edgeGamma[i] = edgeGammaDt(i, p);
        }
      }
      const dist = this._edgeDistance, gamma = this._edgeGamma, r2 = p.r2;
      for (let j = 1; j < N - 1; j++) {
        const row = j*N, dj = dist[j];
        for (let i = 1; i < N - 1; i++) {
          const k = row+i, h = curr[k], g = gamma[Math.min(dist[i], dj)];
          const lap = curr[k-1]+curr[k+1]+curr[k-N]+curr[k+N]-4*h;
          next[k] = (2*h-(1-g)*prev[k]+r2*lap)/(1+g);
        }
      }
    } else {
    for (let j = 1; j < N - 1; j++) {
      for (let i = 1; i < N - 1; i++) {
        const idx = j * N + i;
        const neighbours =
          curr[idx - 1] + curr[idx + 1] +
          curr[idx - N] + curr[idx + N];
        next[idx] = (neighbours * 0.5 - prev[idx]) * this.damping;
      }
    }

    }

    // Dirichlet zero boundary (edges fixed at 0).
    for (let i = 0; i < N; i++) {
      next[i]               = 0;
      next[(N - 1) * N + i] = 0;
      next[i * N]           = 0;
      next[i * N + N - 1]   = 0;
    }

    // Ping-pong: swap buffers.
    this._prev = curr;
    this._curr = next;
  }

  addImpulse(u, v, radius, strength) {
    const N   = this.gridSize;
    const cx  = u * (N - 1);
    const cz  = v * (N - 1);
    const r2  = radius * radius;
    const minI = Math.max(1,     Math.floor(cx - radius * 2));
    const maxI = Math.min(N - 2, Math.ceil (cx + radius * 2));
    const minJ = Math.max(1,     Math.floor(cz - radius * 2));
    const maxJ = Math.min(N - 2, Math.ceil (cz + radius * 2));

    for (let j = minJ; j <= maxJ; j++) {
      for (let i = minI; i <= maxI; i++) {
        const dx = i - cx;
        const dz = j - cz;
        const dist2 = dx * dx + dz * dz;
        if (dist2 > r2 * 4) continue;
        const gauss = Math.exp(-dist2 / (2 * r2));
        this._curr[j * N + i] += strength * gauss;
        this._prev[j * N + i] += strength * gauss;
      }
    }
  }

  getTexture()   { return this._rippleTexture.texture; }

  clear() {
    this._accumulator = 0;
    this._curr.fill(0);
    this._prev.fill(0);
    this._rippleTexture.upload(this._curr);
  }

  resize(gridSize) {
    this.gridSize     = gridSize;
    const N           = gridSize * gridSize;
    this._curr        = new Float32Array(N);
    this._prev        = new Float32Array(N);
    this._accumulator = 0;
    this._rippleTexture.resize(gridSize);
  }

  dispose() { this._rippleTexture.dispose(); }
}