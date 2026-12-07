import * as THREE from 'three';

/**
 * Manages the Three.js Scene, atmospheric fog, and directional/hemisphere lighting.
 */
export class SceneManager {
  constructor() {
    this.scene = new THREE.Scene();

    // Horizon fog density tuned to blend the outer boundary of the 400m ocean plane.
    this.fogColor = new THREE.Color(0xa8cde3);
    this.fogDensity = 0.0075;
    this.scene.fog = new THREE.FogExp2(this.fogColor.getHex(), this.fogDensity);

    // Hemisphere light approximates sky-to-ocean ambient illumination.
    this.hemisphereLight = new THREE.HemisphereLight(0xbbe2ff, 0x10334d, 0.85);
    this.scene.add(this.hemisphereLight);

    // Directional sun light provides primary specular and diffuse illumination.
    this.sunLight = new THREE.DirectionalLight(0xfff4de, 2.4);
    this.sunLight.position.set(60, 40, -80);
    this.scene.add(this.sunLight);
  }

  /**
   * Updates the directional light direction from a normalized sun direction vector.
   * @param {THREE.Vector3} sunDirection Normalized vector pointing toward the sun.
   */
  setSunDirection(sunDirection) {
    this.sunLight.position.copy(sunDirection).multiplyScalar(150);
  }

  /**
   * Adds an Object3D to the scene.
   * @param {THREE.Object3D} object
   */
  add(object) {
    this.scene.add(object);
  }

  /**
   * Removes an Object3D from the scene.
   * @param {THREE.Object3D} object
   */
  remove(object) {
    this.scene.remove(object);
  }
}
