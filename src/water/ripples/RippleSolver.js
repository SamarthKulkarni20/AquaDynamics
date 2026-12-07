/**
 * Abstract base interface for 2D height-field ripple solvers.
 * Both CPURippleSolver and future GPURippleSolver implement this contract
 * so Water.js can swap between them without changes elsewhere.
 *
 * Grid coordinate system:
 *   i = column along X (0..gridSize-1), j = row along Z (0..gridSize-1)
 *   UV (0,0) = world (-domain/2, -domain/2)
 *   UV (1,1) = world ( domain/2,  domain/2)
 */
export class RippleSolver {
  constructor(gridSize, damping) {
    this.gridSize = gridSize;
    this.damping  = damping;
    this.physicsMode = 'Legacy';
    this.waveSpeed = 8;
    this.absorbing = true;
  }
  configurePhysics({ physicsMode = 'Legacy', waveSpeed = 8, absorbing = true } = {}) {
    this.physicsMode = physicsMode === 'Physical' ? 'Physical' : 'Legacy';
    this.waveSpeed = waveSpeed;
    this.absorbing = absorbing;
  }
  /** Advance simulation by dt wall-clock seconds using a fixed internal timestep. */
  step(dt) { void dt; }
  /** Inject a Gaussian height impulse at normalised UV (u,v). */
  addImpulse(u, v, radius, strength) { void u; void v; void radius; void strength; }
  /** Returns the THREE.Texture holding the current height field. */
  getTexture() { return null; }
  /**
   * Returns texture decoding parameters { offset, scale } so water shaders decode
   * signed height as: h = (texel.r - offset) * scale.
   * Defaults match Uint8 RGBA RippleTexture (128 = 0.0).
   */
  getDecodeParams() { return { offset: 0.5, scale: 2.0 }; }
  /** Zero all height and velocity state. */
  clear() {}
  /** Rebuild solver internal buffers at a new grid resolution. */
  resize(gridSize) { void gridSize; }
  /** Release resources. */
  dispose() {}
}
