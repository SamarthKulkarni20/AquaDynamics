import * as THREE from 'three';

export const MAX_GERSTNER_WAVES = 4;
export const GRAVITY = 9.81;

/**
 * Default physically grounded ocean wave spectrum (4 superposed components).
 * Units: amplitude & wavelength in meters, direction in degrees, speed as a
 * dimensionless multiplier on deep-water dispersion omega = sqrt(g * k).
 */
export function createDefaultWaves() {
  return [
    {
      name: 'Wave 1 (Primary Swell)',
      enabled: true,
      amplitude: 1.05,
      wavelength: 46.0,
      steepness: 0.65,
      directionDeg: 25.0,
      speed: 1.0,
    },
    {
      name: 'Wave 2 (Secondary Swell)',
      enabled: true,
      amplitude: 0.62,
      wavelength: 27.0,
      steepness: 0.55,
      directionDeg: -18.0,
      speed: 1.05,
    },
    {
      name: 'Wave 3 (Cross Chop)',
      enabled: true,
      amplitude: 0.3,
      wavelength: 14.5,
      steepness: 0.45,
      directionDeg: 58.0,
      speed: 1.1,
    },
    {
      name: 'Wave 4 (Short Chop)',
      enabled: true,
      amplitude: 0.15,
      wavelength: 8.5,
      steepness: 0.35,
      directionDeg: -46.0,
      speed: 1.15,
    },
  ];
}

/**
 * Manages Gerstner wave parameters, GPU uniform packing, and CPU-side evaluation
 * for numerical verification and future buoyancy sampling.
 */
export class GerstnerWaves {
  /**
   * @param {Array<object>} [waves]
   */
  constructor(waves = createDefaultWaves()) {
    this.waves = waves.slice(0, MAX_GERSTNER_WAVES).map((w) => ({ ...w }));

    // Global multipliers for interactive tuning and sine-vs-Gerstner comparison.
    this.globalParams = {
      amplitudeScale: 1.0,
      steepnessScale: 1.0,
      speedScale: 1.0,
      gerstnerEnabled: true,
    };

    // Pre-allocated uniform arrays so per-frame updates perform zero allocations.
    // uWaveParams[i] = vec4(amplitude, wavelength, effectiveQ, speed)
    // uWaveDirs[i]   = vec2(dirX, dirZ)
    this.uniformParams = Array.from(
      { length: MAX_GERSTNER_WAVES },
      () => new THREE.Vector4(0, 1, 0, 1)
    );
    this.uniformDirs = Array.from(
      { length: MAX_GERSTNER_WAVES },
      () => new THREE.Vector2(1, 0)
    );
    this.activeCount = 0;

    this.updateUniformArrays();
  }

  /**
   * Counts currently enabled waves with positive amplitude.
   * @returns {number}
   */
  _countActiveWaves() {
    let count = 0;
    for (let i = 0; i < this.waves.length; i++) {
      if (this.waves[i].enabled && this.waves[i].amplitude > 0) {
        count++;
      }
    }
    return Math.max(count, 1);
  }

  /**
   * Recomputes packed uniform arrays from current wave parameters.
   * Enforces the non-looping steepness bound sum_i (Q_i * k_i * A_i) <= 1.
   */
  updateUniformArrays() {
    const activeWaves = this._countActiveWaves();
    const ampScale = this.globalParams.amplitudeScale;
    const steepScale = this.globalParams.gerstnerEnabled
      ? this.globalParams.steepnessScale
      : 0.0;
    const speedScale = this.globalParams.speedScale;

    let enabledCount = 0;

    for (let i = 0; i < MAX_GERSTNER_WAVES; i++) {
      const wave = this.waves[i];
      if (!wave || !wave.enabled) {
        this.uniformParams[i].set(0, 1, 0, 0);
        this.uniformDirs[i].set(1, 0);
        continue;
      }

      const amplitude = Math.max(0, wave.amplitude * ampScale);
      const wavelength = Math.max(0.5, wave.wavelength);
      const k = (2.0 * Math.PI) / wavelength;
      const rawSteepness = THREE.MathUtils.clamp(wave.steepness * steepScale, 0, 1);

      // Guard against trochoid self-intersection:
      // Ensure activeWaves * Q_eff * k * A <= 1 while keeping Q_eff * A -> 0 as A -> 0.
      const loopGuard = Math.max(1.0, activeWaves * rawSteepness * k * amplitude);
      const effectiveQ = rawSteepness / loopGuard;

      const angleRad = THREE.MathUtils.degToRad(wave.directionDeg);
      const dirX = Math.cos(angleRad);
      const dirZ = Math.sin(angleRad);
      const speed = Math.max(0, wave.speed * speedScale);

      this.uniformParams[i].set(amplitude, wavelength, effectiveQ, speed);
      this.uniformDirs[i].set(dirX, dirZ);
      enabledCount++;
    }

    this.activeCount = enabledCount;
  }

  /**
   * Evaluates the Gerstner displacement and analytic surface normal on the CPU
   * at rest horizontal coordinates (x0, z0) and simulation time t.
   * Uses identical mathematics to water.vert.glsl.
   *
   * @param {number} x0 Rest X coordinate in meters.
   * @param {number} z0 Rest Z coordinate in meters.
   * @param {number} time Elapsed simulation time in seconds.
   * @param {object} [out] Optional pre-allocated output object to avoid GC churn.
   * @returns {{ position: THREE.Vector3, normal: THREE.Vector3 }}
   */
  evaluateAt(x0, z0, time, out = null) {
    const result = out || {
      position: new THREE.Vector3(),
      normal: new THREE.Vector3(),
    };

    let px = x0;
    let py = 0;
    let pz = z0;

    // Partial derivative tangents dP/dx0 and dP/dz0
    let txX = 1;
    let txY = 0;
    let txZ = 0;

    let tzX = 0;
    let tzY = 0;
    let tzZ = 1;

    for (let i = 0; i < MAX_GERSTNER_WAVES; i++) {
      const p = this.uniformParams[i];
      const amplitude = p.x;
      if (amplitude <= 0) continue;

      const wavelength = p.y;
      const Q = p.z;
      const speed = p.w;

      const dir = this.uniformDirs[i];
      const dx = dir.x;
      const dz = dir.y;

      const k = (2.0 * Math.PI) / wavelength;
      const omega = speed * Math.sqrt(GRAVITY * k);
      const phase = k * (dx * x0 + dz * z0) - omega * time;

      const cosP = Math.cos(phase);
      const sinP = Math.sin(phase);

      // Displacement
      const qa = Q * amplitude;
      px += qa * dx * cosP;
      py += amplitude * sinP;
      pz += qa * dz * cosP;

      // Analytic partial derivatives for surface tangents
      const qkaSin = Q * k * amplitude * sinP;
      const kaCos = k * amplitude * cosP;

      txX -= dx * dx * qkaSin;
      txY += dx * kaCos;
      txZ -= dx * dz * qkaSin;

      tzX -= dx * dz * qkaSin;
      tzY += dz * kaCos;
      tzZ -= dz * dz * qkaSin;
    }

    result.position.set(px, py, pz);

    // Cross product tangentZ x tangentX points upward (+Y) in Three.js right-handed space.
    const nx = tzY * txZ - tzZ * txY;
    const ny = tzZ * txX - tzX * txZ;
    const nz = tzX * txY - tzY * txX;
    result.normal.set(nx, ny, nz).normalize();

    return result;
  }
}
