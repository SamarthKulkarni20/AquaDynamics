import * as THREE from 'three';

/**
 * Evaluates a piecewise-linear curve sampled across the five milestone anchors
 * t = [0.0, 0.25, 0.50, 0.75, 1.0]. Avoids abrupt parameter jumps while letting
 * t = 0.25 reproduce the project's default breezy ocean appearance cleanly.
 *
 * @param {number} t Clamped storm intensity in [0, 1].
 * @param {number[]} anchors 5 values at [0.0, 0.25, 0.50, 0.75, 1.0].
 * @returns {number}
 */
function sampleCurve(t, anchors) {
  const clamped = THREE.MathUtils.clamp(t, 0, 1);
  const scaled  = clamped * 4.0;
  const idx     = Math.min(3, Math.floor(scaled));
  const frac    = scaled - idx;
  return THREE.MathUtils.lerp(anchors[idx], anchors[idx + 1], frac);
}

/**
 * Coordinates ocean waves, surface foam/detail, rain particles, boat wake/speed,
 * and sky/lighting mood from a unified Storm Intensity parameter [0, 1].
 *
 * Updates target values only when stormIntensity changes, so existing manual
 * GUI sliders remain independently tunable afterward without frame-loop conflicts.
 */
export class Weather {
  /**
   * @param {object} deps
   * @param {object} deps.water
   * @param {object} deps.sky
   * @param {object} deps.sceneManager
   * @param {object} deps.renderer
   * @param {object} [deps.boat=null]
   * @param {object} [deps.rain=null]
   * @param {number} [deps.stormIntensity=0.25]
   */
  constructor({ water, sky, sceneManager, renderer, boat = null, rain = null, stormIntensity = 0.25 }) {
    this.water        = water;
    this.sky          = sky;
    this.sceneManager = sceneManager;
    this.renderer     = renderer;
    this.boat         = boat;
    this.rain         = rain;

    this.params = {
      stormIntensity,
    };

    // Pre-allocated color scratch objects for zero GC churn during slider drags
    this._clearSunColor    = new THREE.Color(0xfff1d6);
    this._stormSunColor    = new THREE.Color(0x8fa3b8);
    this._clearHemiSky     = new THREE.Color(0xbbe2ff);
    this._stormHemiSky     = new THREE.Color(0x52687c);
    this._clearHemiGround  = new THREE.Color(0x10334d);
    this._stormHemiGround  = new THREE.Color(0x091622);
    this._scratchColor     = new THREE.Color();

    this.setStormIntensity(stormIntensity, { refreshEnvMap: false });
  }

  /**
   * Smoothly interpolates sea state, foam, rain, boat behavior, and atmosphere
   * for storm intensity `value` in [0, 1].
   *
   * @param {number} value
   * @param {object} [options]
   * @param {boolean} [options.refreshEnvMap=true] Re-capture sky cubemap for reflections/fog.
   */
  setStormIntensity(value, { refreshEnvMap = true } = {}) {
    const t = THREE.MathUtils.clamp(value, 0, 1);
    this.params.stormIntensity = t;

    // 1. Gerstner wave globals
    const gp = this.water.gerstnerWaves.globalParams;
    gp.amplitudeScale = sampleCurve(t, [0.45, 1.00, 1.38, 1.76, 2.15]);
    gp.steepnessScale = sampleCurve(t, [0.55, 1.00, 1.15, 1.28, 1.40]);
    gp.speedScale     = sampleCurve(t, [0.70, 1.00, 1.30, 1.60, 1.90]);
    this.water.syncWaves();

    // 2. Water rendering detail, roughness & crest foam
    const mp = this.water.materialParams;
    mp.foamThreshold        = sampleCurve(t, [0.90, 0.62, 0.48, 0.36, 0.24]);
    mp.foamIntensity        = sampleCurve(t, [0.25, 0.85, 1.08, 1.30, 1.50]);
    mp.detailNormalStrength = sampleCurve(t, [0.08, 0.18, 0.27, 0.36, 0.45]);
    mp.roughness            = sampleCurve(t, [0.045, 0.065, 0.095, 0.130, 0.175]);
    this.water.syncMaterialParams();

    // 3. Rain density, wind drift & velocity impact scaling
    if (this.rain) {
      const rp = this.rain.params;
      this.rain.setIntensity(sampleCurve(t, [0.00, 0.20, 0.52, 0.78, 1.00]));
      rp.windX          = sampleCurve(t, [0.5, 2.5, 6.5, 11.5, 16.5]);
      rp.windZ          = sampleCurve(t, [0.2, 1.2, 3.0,  5.0,  7.0]);
      rp.impactStrength = sampleCurve(t, [0.18, 0.25, 0.30, 0.36, 0.42]);
    }

    // 4. Boat wake & cruise speed
    if (this.boat) {
      const bp = this.boat.params;
      bp.wakeStrength   = sampleCurve(t, [0.35, 0.52, 0.62, 0.74, 0.85]);
      bp.wakeFrequency  = sampleCurve(t, [10.0, 12.0, 14.0, 16.0, 18.0]);
      bp.autopilotSpeed = sampleCurve(t, [4.5,  5.2,  5.8,  6.4,  7.0]);
    }

    // 5. Sky atmosphere, lighting mood & tone-mapping exposure
    const skyTurbidity     = sampleCurve(t, [2.5, 4.0, 7.0, 11.5, 16.0]);
    const skyRayleigh      = sampleCurve(t, [1.2, 1.6, 2.1,  2.6,  3.0]);
    const skyCloudCoverage = sampleCurve(t, [0.28, 0.42, 0.62, 0.80, 0.94]);
    const skyCloudDensity  = sampleCurve(t, [0.25, 0.42, 0.65, 0.85, 0.98]);
    const skyCloudSpeed    = sampleCurve(t, [0.00001, 0.00002, 0.00005, 0.00009, 0.00014]);

    this.sky.setAtmosphere({
      turbidity: skyTurbidity,
      rayleigh: skyRayleigh,
      cloudCoverage: skyCloudCoverage,
      cloudDensity: skyCloudDensity,
      cloudSpeed: skyCloudSpeed,
    });

    const sunMood = Math.pow(t, 1.15);
    this._scratchColor.lerpColors(this._clearSunColor, this._stormSunColor, sunMood);
    this.water.material.uniforms.uSunColor.value.copy(this._scratchColor);
    this.water.material.uniforms.uSunIntensity.value = sampleCurve(t, [3.1, 2.8, 2.1, 1.4, 0.85]);

    this.sceneManager.sunLight.color.copy(this._scratchColor);
    this.sceneManager.sunLight.intensity = sampleCurve(t, [2.7, 2.4, 1.8, 1.2, 0.75]);

    this.sceneManager.hemisphereLight.color.lerpColors(this._clearHemiSky, this._stormHemiSky, sunMood);
    this.sceneManager.hemisphereLight.groundColor.lerpColors(this._clearHemiGround, this._stormHemiGround, sunMood);
    this.sceneManager.hemisphereLight.intensity = sampleCurve(t, [0.90, 0.85, 0.72, 0.60, 0.50]);

    this.renderer.instance.toneMappingExposure = sampleCurve(t, [0.78, 0.70, 0.58, 0.46, 0.36]);

    this.afterLighting?.();
    if (refreshEnvMap) {
      const envMap = this.sky.updateEnvironmentMap(this.renderer.instance, this.sceneManager.scene);
      this.water.setEnvironmentMap(envMap);
    }
  }
}
