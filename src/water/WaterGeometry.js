import * as THREE from 'three';

/**
 * Builds and manages the subdivided horizontal plane geometry for the ocean surface.
 * Separated from Water so mesh resolution experiments (Experiment C) can rebuild
 * geometry cleanly with proper GPU resource disposal.
 */
export class WaterGeometry {
  /**
   * @param {object} [options]
   * @param {number} [options.size=240] World-space width and depth in meters.
   * @param {number} [options.segments=256] Subdivisions along X and Z axes.
   */
  constructor({ size = 240, segments = 256 } = {}) {
    this.size = size;
    this.segments = segments;
    this.geometry = this._createGeometry(size, segments);
  }

  /**
   * Creates a PlaneGeometry rotated onto the XZ plane (y = 0 at rest).
   * @param {number} size
   * @param {number} segments
   * @returns {THREE.PlaneGeometry}
   */
  _createGeometry(size, segments) {
    const geometry = new THREE.PlaneGeometry(size, size, segments, segments);
    geometry.rotateX(-Math.PI / 2);
    return geometry;
  }

  /**
   * Rebuilds the plane with a new subdivision resolution and disposes the old buffer.
   * @param {number} segments
   * @returns {THREE.PlaneGeometry}
   */
  setSegments(segments) {
    const oldGeometry = this.geometry;
    this.segments = segments;
    this.geometry = this._createGeometry(this.size, segments);
    oldGeometry.dispose();
    return this.geometry;
  }

  /**
   * Disposes vertex and index buffers from GPU memory.
   */
  dispose() {
    this.geometry.dispose();
  }
}
