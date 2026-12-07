import * as THREE from 'three';

/**
 * Wraps Three.js WebGLRenderer setup, viewport sizing, tone mapping, and cleanup.
 */
export class Renderer {
  /**
   * @param {HTMLElement} container DOM element that hosts the WebGL canvas.
   */
  constructor(container) {
    this.container = container;

    this.instance = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });

    this.instance.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.instance.setSize(container.clientWidth, container.clientHeight);
    this.instance.outputColorSpace = THREE.SRGBColorSpace;
    this.instance.toneMapping = THREE.ACESFilmicToneMapping;
    this.instance.toneMappingExposure = 0.7;

    container.appendChild(this.instance.domElement);
  }

  /**
   * Resizes the drawing buffer and CSS canvas dimensions to match the container.
   * @param {number} width
   * @param {number} height
   */
  resize(width, height) {
    this.instance.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.instance.setSize(width, height);
  }

  /**
   * Renders one frame of the given scene from the given camera.
   * @param {THREE.Scene} scene
   * @param {THREE.Camera} camera
   */
  render(scene, camera) {
    this.instance.render(scene, camera);
  }

  /**
   * Releases GPU resources and removes the canvas from the DOM.
   */
  dispose() {
    this.instance.dispose();
    if (this.instance.domElement.parentNode) {
      this.instance.domElement.parentNode.removeChild(this.instance.domElement);
    }
  }
}
