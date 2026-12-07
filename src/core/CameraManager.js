import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

/**
 * Manages the perspective camera and OrbitControls for inspecting the ocean.
 */
export class CameraManager {
  /**
   * @param {HTMLElement} domElement Canvas element receiving pointer events.
   * @param {number} width Initial viewport width.
   * @param {number} height Initial viewport height.
   */
  constructor(domElement, width, height) {
    const aspect = height > 0 ? width / height : 1;

    this.camera = new THREE.PerspectiveCamera(55, aspect, 0.1, 2000);
    this.camera.position.set(28, 16, 42);

    this.controls = new OrbitControls(this.camera, domElement);
    this.controls.target.set(0, 0, 0);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.minDistance = 8;
    this.controls.maxDistance = 260;
    // Keep the camera slightly above the water plane so the single-sided mesh stays visible.
    this.controls.maxPolarAngle = Math.PI * 0.49;
    this.controls.update();
  }

  /**
   * Updates camera aspect ratio on window resize.
   * @param {number} width
   * @param {number} height
   */
  resize(width, height) {
    if (height <= 0) return;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  /**
   * Advances damped orbit controls once per frame.
   */
  update() {
    this.controls.update();
  }

  /**
   * Disposes OrbitControls event listeners.
   */
  dispose() {
    this.controls.dispose();
  }
}
