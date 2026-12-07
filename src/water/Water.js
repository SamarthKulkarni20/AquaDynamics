import * as THREE from 'three';
import { WaterGeometry } from './WaterGeometry.js';
import { GerstnerWaves } from './GerstnerWaves.js';
import { ripplePhysics } from './ripples/RipplePhysics.js';
import { CPURippleSolver } from './ripples/CPURippleSolver.js';
import { GPURippleSolver } from './ripples/GPURippleSolver.js';
import waterVertexShader   from './shaders/water.vert.glsl?raw';
import waterFragmentShader from './shaders/water.frag.glsl?raw';

export function createDefaultMaterialParams() {
  return {
    deepColor:             '#031a2e',
    shallowColor:          '#0a536e',
    scatterColor:          '#169492',
    foamColor:             '#f0f7ff',
    fresnelBias:           0.02,
    fresnelPower:          5.0,
    reflectionStrength:    1.0,
    roughness:             0.065,
    specularStrength:      1.35,
    scatterStrength:       0.55,
    detailNormalStrength:  0.18,
    foamThreshold:         0.62,
    foamIntensity:         0.85,
  };
}

/** World-space half-extent of the interactive ripple domain in meters. */
const RIPPLE_DOMAIN_HALF = 100.0;

export function createDefaultRippleParams() {
  return {
    solverType:     'CPU',
    physicsMode:    'Physical',
    waveSpeed:      8,
    absorbing:      true,
    enabled:        true,
    gridSize:       256,
    damping:        0.990,
    impulseRadius:  6.0,
    impulseStrength:0.80,
    normalStrength: 3.5,
    scale:          1.5,
  };
}

export class Water {
  constructor({
    size         = 400,
    segments     = 256,
    renderer     = null,
    sunDirection = new THREE.Vector3(0.3, 0.28, -0.9).normalize(),
    fogColor     = new THREE.Color(0xa8cde3),
    fogDensity   = 0.0075,
  } = {}) {
    this._renderer      = renderer;
    this.waterGeometry  = new WaterGeometry({ size, segments });
    this.gerstnerWaves  = new GerstnerWaves();
    this.materialParams = createDefaultMaterialParams();
    this.rippleParams   = createDefaultRippleParams();

    // --- Ripple solver (CPU default, interchangeable with GPU solver) ---
    const rp = this.rippleParams;
    this._solver = this._createSolver(rp.solverType, rp.gridSize, rp.damping);
    this._solver.configurePhysics(rp);
    this._rippleTexture = this._solver.getTexture();
    const decode = this._solver.getDecodeParams();
    // -----------------------------------------------------------------

    const domainMin  = new THREE.Vector2(-RIPPLE_DOMAIN_HALF, -RIPPLE_DOMAIN_HALF);
    const domainSize = new THREE.Vector2(RIPPLE_DOMAIN_HALF * 2, RIPPLE_DOMAIN_HALF * 2);

    this.material = new THREE.ShaderMaterial({
      vertexShader:   waterVertexShader,
      fragmentShader: waterFragmentShader,
      uniforms: {
        // Time
        uTime: { value: 0 },
        // Gerstner waves
        uWaveParams: { value: this.gerstnerWaves.uniformParams },
        uWaveDirs:   { value: this.gerstnerWaves.uniformDirs   },
        // Ripple system
        uRippleMap:           { value: this._rippleTexture },
        uRippleDecode:        { value: new THREE.Vector2(decode.offset, decode.scale) },
        uRippleScale:         { value: rp.scale },
        uRippleNormalStrength:{ value: rp.normalStrength },
        uRippleDomainMin:     { value: domainMin  },
        uRippleDomainSize:    { value: domainSize },
        // Environment / reflection
        uEnvMap:    { value: null },
        uHasEnvMap: { value: 0.0 },
        // Lighting
        uSunDirection:  { value: sunDirection.clone().normalize() },
        uSunColor:      { value: new THREE.Color(0xfff1d6)        },
        uSunIntensity:  { value: 2.8 },
        uAmbientScale: { value: 1.0 },
        uLightning: { value: 0.0 },
        // Water body colours
        uDeepColor:    { value: new THREE.Color(this.materialParams.deepColor)    },
        uShallowColor: { value: new THREE.Color(this.materialParams.shallowColor) },
        uScatterColor: { value: new THREE.Color(this.materialParams.scatterColor) },
        uSkyColor:     { value: new THREE.Color(0x7fb4d9) },
        // Surface appearance
        uFresnelBias:          { value: this.materialParams.fresnelBias          },
        uFresnelPower:         { value: this.materialParams.fresnelPower         },
        uReflectionStrength:   { value: this.materialParams.reflectionStrength   },
        uRoughness:            { value: this.materialParams.roughness            },
        uSpecularStrength:     { value: this.materialParams.specularStrength     },
        uScatterStrength:      { value: this.materialParams.scatterStrength      },
        uDetailNormalStrength: { value: this.materialParams.detailNormalStrength },
        // Foam
        uFoamColor:      { value: new THREE.Color(this.materialParams.foamColor) },
        uFoamThreshold:  { value: this.materialParams.foamThreshold              },
        uFoamIntensity:  { value: this.materialParams.foamIntensity              },
        // Fog
        uFogColor:    { value: fogColor.clone()  },
        uFogDensity:  { value: fogDensity        },
        // Debug
        uShowNormals: { value: 0.0 },
      },
      wireframe: false,
    });

    this.mesh = new THREE.Mesh(this.waterGeometry.geometry, this.material);
    this.mesh.name = 'OceanSurface';
    this.mesh.frustumCulled = false;
  }

  // ---- Wave API -------------------------------------------------------
  syncWaves() { this.gerstnerWaves.updateUniformArrays(); }

  // ---- Ripple API -----------------------------------------------------
  _createSolver(solverType, gridSize, damping) {
    if (solverType === 'GPU') {
      if (!this._renderer) {
        throw new Error('Cannot activate GPU ripple solver without a WebGLRenderer instance.');
      }
      return new GPURippleSolver(this._renderer, gridSize, damping);
    }
    return new CPURippleSolver(gridSize, damping);
  }

  /**
   * Switches between 'CPU' and 'GPU' ripple solvers cleanly behind RippleSolver.
   * NOTE: Switching clears and re-initializes the ripple field (does not transfer
   * active height state) to avoid synchronous GPU-to-CPU readback stalls.
   * @param {'CPU'|'GPU'} solverType
   */
  setRippleSolver(solverType) {
    const rp = this.rippleParams;
    // lil-gui mutates rp.solverType before its onChange callback.
    const actual = this._solver instanceof GPURippleSolver ? 'GPU' : 'CPU';
    if (solverType === actual && this._solver) { rp.solverType = actual; return; }

    const oldSolver = this._solver;
    try {
      this._solver = this._createSolver(solverType, rp.gridSize, rp.damping);
    } catch (error) { rp.solverType = actual; throw error; }
    this._solver.configurePhysics(rp);
    rp.solverType = solverType;
    oldSolver.dispose();
    this.surfaceProbe?.invalidate();

    this._syncSolverTexture();
  }

  _syncSolverTexture() {
    this._rippleTexture = this._solver.getTexture();
    this.material.uniforms.uRippleMap.value = this._rippleTexture;
    const decode = this._solver.getDecodeParams();
    this.material.uniforms.uRippleDecode.value.set(decode.offset, decode.scale);
  }

  /** Returns active solver info string for debugging/telemetry. */
  getSolverFormatInfo() {
    return this._solver.textureFormatName || 'Uint8 RGBA DataTexture (CPU)';
  }

  /**
   * Advance the ripple solver and refresh the active texture binding.
   * Called every frame from the animation loop.
   * @param {number} dt Wall-clock delta-time in seconds.
   */
  stepRipples(dt) {
    if (!this.rippleParams.enabled) return;
    this._solver.step(dt);
    // Ping-pong GPU render targets swap active output each step, so keep uniform current.
    this._rippleTexture = this._solver.getTexture();
    this.material.uniforms.uRippleMap.value = this._rippleTexture;
  }

  /**
   * Drop a ripple impulse at world-space (x, z).
   * Coordinates outside the 200m x 200m ripple domain are ignored.
   * @param {number} worldX
   * @param {number} worldZ
   * @param {number} [strength] Optional override peak height.
   * @param {number} [radius] Optional override Gaussian radius in grid texels.
   */
  addRippleAt(
    worldX,
    worldZ,
    strength = this.rippleParams.impulseStrength,
    radius   = this.rippleParams.impulseRadius
  ) {
    const rp = this.rippleParams;
    if (!rp.enabled) return;
    const u = (worldX + RIPPLE_DOMAIN_HALF) / (RIPPLE_DOMAIN_HALF * 2);
    const v = (worldZ + RIPPLE_DOMAIN_HALF) / (RIPPLE_DOMAIN_HALF * 2);
    if (u < 0 || u > 1 || v < 0 || v > 1) return;
    // Keep source width in metres in Physical mode. Radius UI and existing callers
    // specify equivalent texels at the original reference resolution of 256.
    const r = rp.physicsMode === 'Physical' ? radius*(rp.gridSize-1)/255 : radius;
    this._solver.addImpulse(u, v, r, strength);
  }

  /** Clears all ripple state. */
  clearRipples() {
    this._solver.clear();
    this.surfaceProbe?.invalidate();
    this.surfaceProbe?.invalidate();
    this._syncSolverTexture();
  }

  /**
   * Rebuilds the active solver at a new grid size and updates shader texture bindings.
   * @param {number} gridSize
   */
  setRippleGridSize(gridSize) {
    this.rippleParams.gridSize = gridSize;
    this._solver.resize(gridSize);
    this.surfaceProbe?.invalidate();
    this._syncSolverTexture();
  }

  /** Pushes current ripple GUI params into shader uniforms. */
  syncRippleParams() {
    const u  = this.material.uniforms;
    const rp = this.rippleParams;
    u.uRippleScale.value          = rp.scale;
    u.uRippleNormalStrength.value = rp.normalStrength;
    this._solver.damping          = rp.damping;
    this._solver.configurePhysics(rp);
  }

  setRipplePhysics(mode) {
    this.rippleParams.physicsMode = mode === 'Legacy' ? 'Legacy' : 'Physical';
    this.syncRippleParams();
    this.clearRipples();
  }
  getRipplePhysicsInfo() {
    const p=this.rippleParams, dx=200/(p.gridSize-1);
    const physical=p.physicsMode==='Physical';
    return {mode:p.physicsMode, dx, speed:physical?ripplePhysics(p.gridSize,p.damping,p.waveSpeed,p.absorbing).speed:dx*60/Math.sqrt(2), absorbing:physical&&p.absorbing};
  }

  // ---- Material API ---------------------------------------------------
  syncMaterialParams() {
    const u = this.material.uniforms;
    const p = this.materialParams;
    u.uDeepColor.value.set(p.deepColor);
    u.uShallowColor.value.set(p.shallowColor);
    u.uScatterColor.value.set(p.scatterColor);
    u.uFoamColor.value.set(p.foamColor);
    u.uFresnelBias.value          = p.fresnelBias;
    u.uFresnelPower.value         = p.fresnelPower;
    u.uReflectionStrength.value   = p.reflectionStrength;
    u.uRoughness.value            = p.roughness;
    u.uSpecularStrength.value     = p.specularStrength;
    u.uScatterStrength.value      = p.scatterStrength;
    u.uDetailNormalStrength.value = p.detailNormalStrength;
    u.uFoamThreshold.value        = p.foamThreshold;
    u.uFoamIntensity.value        = p.foamIntensity;
  }

  setEnvironmentMap(envMap) {
    this.material.uniforms.uEnvMap.value    = envMap;
    this.material.uniforms.uHasEnvMap.value = envMap ? 1.0 : 0.0;
  }

  setWireframe(enabled)      { this.material.wireframe = enabled; }
  setShowNormals(enabled)    { this.material.uniforms.uShowNormals.value = enabled ? 1.0 : 0.0; }
  setSunDirection(direction) { this.material.uniforms.uSunDirection.value.copy(direction).normalize(); }

  setSegments(segments) {
    this.mesh.geometry = this.waterGeometry.setSegments(segments);
  }

  evaluateAt(x, z, time, out = null) {
    return this.gerstnerWaves.evaluateAt(x, z, time, out);
  }

  // ---- Per-frame ------------------------------------------------------
  update(elapsedTime) {
    this.material.uniforms.uTime.value = elapsedTime;
  }

  // ---- Cleanup --------------------------------------------------------
  dispose() {
    this.waterGeometry.dispose();
    this.material.dispose();
    this._solver.dispose();
  }
}
