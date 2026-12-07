import * as THREE from 'three';
import { Sky as ThreeSky } from 'three/examples/jsm/objects/Sky.js';

/**
 * Procedural atmospheric sky dome based on Three.js Preetham Sky shader.
 * Also maintains a CubeCamera environment map capturing only the sky layer
 * so the ocean shader can sample physically consistent sky reflections.
 */
export class Sky {
  /**
   * @param {object} [options]
   * @param {number} [options.elevation=16] Sun elevation angle in degrees.
   * @param {number} [options.azimuth=160] Sun azimuth angle in degrees.
   * @param {number} [options.turbidity=4]
   * @param {number} [options.rayleigh=1.6]
   * @param {number} [options.envMapSize=256] Cubemap face resolution.
   */
  constructor({
    elevation = 16,
    azimuth = 160,
    turbidity = 4,
    rayleigh = 1.6,
    envMapSize = 256,
  } = {}) {
    this.mesh = new ThreeSky();
    this.mesh.scale.setScalar(4500);
    // Enable layer 1 so CubeCamera can render only the sky dome without hiding scene objects.
    this.mesh.layers.enable(1);

    this.sunDirection = new THREE.Vector3();

    const uniforms = this.mesh.material.uniforms;
    uniforms.turbidity.value = turbidity;
    uniforms.rayleigh.value = rayleigh;
    uniforms.mieCoefficient.value = 0.005;
    uniforms.mieDirectionalG.value = 0.82;

    this.cubeRenderTarget = new THREE.WebGLCubeRenderTarget(envMapSize, {
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
      type: THREE.HalfFloatType,
    });
    this.cubeCamera = new THREE.CubeCamera(0.1, 5000, this.cubeRenderTarget);
    this.cubeCamera.layers.set(1);

    this.setSunPosition(elevation, azimuth);
  }

  /**
   * Updates sun position from spherical elevation and azimuth angles (in degrees).
   * @param {number} elevation Degrees above horizon.
   * @param {number} azimuth Degrees around vertical axis.
   * @returns {THREE.Vector3} Normalized sun direction vector.
   */
  setSunPosition(elevation, azimuth) {
    const phi = THREE.MathUtils.degToRad(90 - elevation);
    const theta = THREE.MathUtils.degToRad(azimuth);

    this.sunDirection.setFromSphericalCoords(1, phi, theta).normalize();
    this.mesh.material.uniforms.sunPosition.value.copy(this.sunDirection);

    return this.sunDirection;
  }

  /**
   * Adjusts Preetham atmospheric scattering and procedural 2D sky-dome cloud
   * uniform parameters for calm-to-storm mood transitions.
   * Note: Three.js Sky uses an analytical 2D cloud layer rather than ray-marched
   * 3D volumetric storm clouds.
   *
   * @param {object} params
   */
  setAtmosphere({
    turbidity,
    rayleigh,
    mieCoefficient,
    cloudCoverage,
    cloudDensity,
    cloudSpeed,
  }) {
    const u = this.mesh.material.uniforms;
    if (turbidity !== undefined)      u.turbidity.value      = turbidity;
    if (rayleigh !== undefined)       u.rayleigh.value       = rayleigh;
    if (mieCoefficient !== undefined) u.mieCoefficient.value = mieCoefficient;
    if (cloudCoverage !== undefined && u.cloudCoverage)   u.cloudCoverage.value  = cloudCoverage;
    if (cloudDensity  !== undefined && u.cloudDensity)    u.cloudDensity.value   = cloudDensity;
    if (cloudSpeed    !== undefined && u.cloudSpeed)      u.cloudSpeed.value     = cloudSpeed;
  }

  /**
   * Captures the procedural sky dome into the HDR cubemap in linear space.
   * Disables the sharp sun disc and tone mapping during capture to prevent
   * cubemap aliasing and double tone mapping in downstream shaders.
   *
   * @param {THREE.WebGLRenderer} renderer
   * @param {THREE.Scene} scene
   * @returns {THREE.CubeTexture}
   */
  updateEnvironmentMap(renderer, scene) {
    const skyUniforms = this.mesh.material.uniforms;
    const prevShowSunDisc = skyUniforms.showSunDisc.value;
    const prevToneMapping = renderer.toneMapping;

    skyUniforms.showSunDisc.value = 0;
    renderer.toneMapping = THREE.NoToneMapping;

    this.cubeCamera.position.set(0, 1, 0);
    this.cubeCamera.update(renderer, scene);

    renderer.toneMapping = prevToneMapping;
    skyUniforms.showSunDisc.value = prevShowSunDisc;

    return this.cubeRenderTarget.texture;
  }

  /**
   * Advances procedural cloud drift time.
   * @param {number} elapsedTime
   */
  update(elapsedTime) {
    this.mesh.material.uniforms.time.value = elapsedTime;
  }

  /**
   * Releases sky geometry, material, and cubemap render target.
   */
  dispose() {
    this.cubeRenderTarget.dispose();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
