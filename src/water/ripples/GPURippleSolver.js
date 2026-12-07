import * as THREE from 'three';
import { RippleSolver } from './RippleSolver.js';
import { ripplePhysics } from './RipplePhysics.js';
import rippleUpdateVert from './shaders/rippleUpdate.vert.glsl?raw';
import rippleUpdateFrag from './shaders/rippleUpdate.frag.glsl?raw';
import rippleImpulseFrag from './shaders/rippleImpulse.frag.glsl?raw';

const MAX_IMPULSES_PER_PASS = 16;

/**
 * GPU-side 2D height-field wave solver using ping-pong WebGLRenderTargets
 * and an orthographic full-screen quad pass.
 *
 * State layout per texel in the active WebGLRenderTarget:
 *   .r = current height h^n
 *   .g = previous height h^(n-1)
 *
 * Implements the identical discrete leapfrog recurrence and fixed 60 Hz internal
 * timestep as CPURippleSolver:
 *   h^(n+1)[i,j] = ((h[i-1,j] + h[i+1,j] + h[i,j-1] + h[i,j+1]) * 0.5 - h^(n-1)[i,j]) * damping
 * with Dirichlet zero boundaries on edges i=0, i=N-1, j=0, j=N-1.
 *
 * Multiple impulses submitted within a frame are batched (up to 16 per pass)
 * to avoid per-raindrop fullscreen passes. Zero per-frame heap allocations or
 * GPU-to-CPU readbacks occur during simulation.
 */
export class GPURippleSolver extends RippleSolver {
  static STEPS_PER_SECOND = 60;

  /**
   * @param {THREE.WebGLRenderer} renderer Active WebGLRenderer instance.
   * @param {number} [gridSize=256] Simulation texture side length (64..1024).
   * @param {number} [damping=0.990] Per-step energy retention in (0, 1].
   */
  constructor(renderer, gridSize = 256, damping = 0.990) {
    super(gridSize, damping);
    if (!renderer) {
      throw new Error('GPURippleSolver requires a THREE.WebGLRenderer instance.');
    }

    this.renderer = renderer;
    this._accumulator = 0;
    this._fixedDt = 1 / GPURippleSolver.STEPS_PER_SECOND;

    const formatInfo = GPURippleSolver._selectTextureType(renderer);
    this.textureType = formatInfo.type;
    this.textureFormatName = formatInfo.label;
    this._decodeParams = formatInfo.decode;

    // Pre-allocated impulse batch queue to avoid per-frame allocations.
    this._impulseQueue = Array.from(
      { length: MAX_IMPULSES_PER_PASS },
      () => new THREE.Vector4(0, 0, 1, 0)
    );
    this._impulseCount = 0;

    // Orthographic offscreen pass setup (fullscreen clip-space quad).
    this._simScene = new THREE.Scene();
    this._simCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this._quadGeo = new THREE.PlaneGeometry(2, 2);

    this._updateMat = new THREE.ShaderMaterial({
      vertexShader: rippleUpdateVert,
      fragmentShader: rippleUpdateFrag,
      uniforms: {
        uStateTex:  { value: null },
        uTexelSize: { value: 1 / gridSize },
        uGridSize:  { value: gridSize },
        uDamping:   { value: damping },
        uPhysical:  { value: 0 },
        uR2: { value: 0.5 },
        uGammaDt: { value: 0 },
        uSpongeCells: { value: 1 },
        uSpongeGammaDt: { value: 0 },
      },
      depthTest: false,
      depthWrite: false,
    });

    this._impulseMat = new THREE.ShaderMaterial({
      vertexShader: rippleUpdateVert,
      fragmentShader: rippleImpulseFrag,
      uniforms: {
        uStateTex:     { value: null },
        uGridSize:     { value: gridSize },
        uImpulseCount: { value: 0 },
        uImpulses:     { value: this._impulseQueue },
      },
      depthTest: false,
      depthWrite: false,
    });

    this._quadMesh = new THREE.Mesh(this._quadGeo, this._updateMat);
    this._quadMesh.frustumCulled = false;
    this._simScene.add(this._quadMesh);

    this._targets = [
      this._createRenderTarget(gridSize),
      this._createRenderTarget(gridSize),
    ];
    this._readIdx = 0;
    this._clearColor = new THREE.Color(0x000000);

    this.clear();
  }

  /**
   * Probes actual WebGL capabilities for linear-filterable floating-point
   * render targets. Prefers 32-bit FloatType when OES_texture_float_linear is
   * supported for exact parity with CPU Float32Array; falls back to HalfFloatType
   * (universally linear-filterable in WebGL2).
   * @param {THREE.WebGLRenderer} renderer
   */
  static _selectTextureType(renderer) {
    const isWebGL2 = renderer.capabilities.isWebGL2;

    const hasColorFloat = isWebGL2
      ? renderer.extensions.has('EXT_color_buffer_float')
      : (renderer.extensions.has('OES_texture_float') &&
         renderer.extensions.has('WEBGL_color_buffer_float'));
    const hasFloatLinear = renderer.extensions.has('OES_texture_float_linear');

    if (hasColorFloat && hasFloatLinear) {
      return {
        type: THREE.FloatType,
        label: 'FloatType (RGBA32F)',
        decode: { offset: 0.0, scale: 1.0 },
      };
    }

    const hasColorHalfFloat = isWebGL2
      ? (renderer.extensions.has('EXT_color_buffer_float') ||
         renderer.extensions.has('EXT_color_buffer_half_float'))
      : (renderer.extensions.has('OES_texture_half_float') &&
         renderer.extensions.has('EXT_color_buffer_half_float'));
    const hasHalfFloatLinear = isWebGL2 || renderer.extensions.has('OES_texture_half_float_linear');

    if (hasColorHalfFloat && hasHalfFloatLinear) {
      return {
        type: THREE.HalfFloatType,
        label: 'HalfFloatType (RGBA16F)',
        decode: { offset: 0.0, scale: 1.0 },
      };
    }

    throw new Error(
      'WebGL context lacks filterable HalfFloat/Float render target support for GPURippleSolver.'
    );
  }

  _createRenderTarget(gridSize) {
    return new THREE.WebGLRenderTarget(gridSize, gridSize, {
      format: THREE.RGBAFormat,
      type: this.textureType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      wrapS: THREE.ClampToEdgeWrapping,
      wrapT: THREE.ClampToEdgeWrapping,
      depthBuffer: false,
      stencilBuffer: false,
      generateMipmaps: false,
    });
  }

  _renderPass(material, destinationTarget) {
    const renderer = this.renderer;
    const prevTarget = renderer.getRenderTarget();
    const prevAutoClear = renderer.autoClear;

    this._quadMesh.material = material;
    renderer.autoClear = false;
    renderer.setRenderTarget(destinationTarget);
    renderer.render(this._simScene, this._simCamera);

    renderer.setRenderTarget(prevTarget);
    renderer.autoClear = prevAutoClear;
  }

  _flushImpulses() {
    if (this._impulseCount === 0) return;

    const readTarget = this._targets[this._readIdx];
    const writeTarget = this._targets[1 - this._readIdx];

    this._impulseMat.uniforms.uStateTex.value = readTarget.texture;
    this._impulseMat.uniforms.uGridSize.value = this.gridSize;
    this._impulseMat.uniforms.uImpulseCount.value = this._impulseCount;

    this._renderPass(this._impulseMat, writeTarget);

    this._readIdx = 1 - this._readIdx;
    this._impulseCount = 0;
  }

  _solveStep() {
    const readTarget = this._targets[this._readIdx];
    const writeTarget = this._targets[1 - this._readIdx];

    this._updateMat.uniforms.uStateTex.value = readTarget.texture;
    this._updateMat.uniforms.uTexelSize.value = 1 / this.gridSize;
    this._updateMat.uniforms.uGridSize.value = this.gridSize;
    this._updateMat.uniforms.uDamping.value = this.damping;
    const u = this._updateMat.uniforms;
    u.uPhysical.value = this.physicsMode === 'Physical' ? 1 : 0;
    if (u.uPhysical.value) {
      const p = ripplePhysics(this.gridSize, this.damping, this.waveSpeed, this.absorbing);
      u.uR2.value=p.r2; u.uGammaDt.value=p.gammaDt;
      u.uSpongeCells.value=p.spongeCells; u.uSpongeGammaDt.value=p.spongeGammaDt;
    }

    this._renderPass(this._updateMat, writeTarget);

    this._readIdx = 1 - this._readIdx;
  }

  /**
   * Advances simulation by dt wall-clock seconds at a fixed 60 Hz internal step rate.
   * Flushes any queued impulses first so new splashes take effect immediately.
   * @param {number} dt
   */
  step(dt) {
    this._flushImpulses();

    this._accumulator += Math.min(dt, 0.1);
    while (this._accumulator >= this._fixedDt) {
      this._solveStep();
      this._accumulator -= this._fixedDt;
    }
  }

  /**
   * Queues a Gaussian height impulse at normalised UV (u, v).
   * Flushes early if the uniform batch buffer (16 slots) fills.
   * @param {number} u
   * @param {number} v
   * @param {number} radius Radius in grid texels.
   * @param {number} strength Peak signed displacement.
   */
  addImpulse(u, v, radius, strength) {
    this._impulseQueue[this._impulseCount].set(u, v, radius, strength);
    this._impulseCount++;
    if (this._impulseCount >= MAX_IMPULSES_PER_PASS) {
      this._flushImpulses();
    }
  }

  getTexture() {
    return this._targets[this._readIdx].texture;
  }

  getDecodeParams() {
    return this._decodeParams;
  }

  clear() {
    const renderer = this.renderer;
    const prevTarget = renderer.getRenderTarget();
    const prevClearAlpha = renderer.getClearAlpha();
    renderer.getClearColor(this._clearColor);

    renderer.setClearColor(0x000000, 0);
    for (let i = 0; i < 2; i++) {
      renderer.setRenderTarget(this._targets[i]);
      renderer.clear(true, false, false);
    }

    renderer.setClearColor(this._clearColor, prevClearAlpha);
    renderer.setRenderTarget(prevTarget);
    this._impulseCount = 0;
    this._accumulator = 0;
  }

  resize(gridSize) {
    this._targets[0].dispose();
    this._targets[1].dispose();

    this.gridSize = gridSize;
    this._targets[0] = this._createRenderTarget(gridSize);
    this._targets[1] = this._createRenderTarget(gridSize);
    this._readIdx = 0;
    this._accumulator = 0;
    this._impulseCount = 0;

    this.clear();
  }

  dispose() {
    this._targets[0].dispose();
    this._targets[1].dispose();
    this._quadGeo.dispose();
    this._updateMat.dispose();
    this._impulseMat.dispose();
  }
}
