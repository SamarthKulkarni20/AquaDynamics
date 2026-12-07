import * as THREE from 'three';

/**
 * Wraps a THREE.DataTexture that stores the ripple height field for GPU sampling.
 *
 * We use RGBAFormat / UnsignedByteType so it works on every WebGL device without
 * the OES_texture_float_linear extension.  Height values from CPURippleSolver
 * (range roughly -1..1) are linearly encoded into the red channel as 0..255,
 * with 128 = 0.0, 0 = -1.0, 255 = +1.0.
 * The GLSL sampler decodes: h = (sample.r - 0.5) * 2.0 * uRippleScale
 *
 * IMPORTANT: We initialise the buffer to 128 in the red channel (= height 0)
 * so the texture is neutral before any solver step runs. Alpha is always 255.
 */
export class RippleTexture {
  /**
   * @param {number} gridSize Side length in texels.
   */
  constructor(gridSize) {
    this.gridSize = gridSize;
    this._data = RippleTexture._makeBuffer(gridSize);

    this.texture = new THREE.DataTexture(
      this._data,
      gridSize,
      gridSize,
      THREE.RGBAFormat,
      THREE.UnsignedByteType
    );
    this.texture.minFilter = THREE.LinearFilter;
    this.texture.magFilter = THREE.LinearFilter;
    this.texture.wrapS = THREE.ClampToEdgeWrapping;
    this.texture.wrapT = THREE.ClampToEdgeWrapping;
    this.texture.needsUpdate = true;
  }

  /** Creates a neutral (height=0) RGBA Uint8 buffer for the given grid size. */
  static _makeBuffer(gridSize) {
    const buf = new Uint8Array(gridSize * gridSize * 4);
    // Initialise every texel to R=128 (height=0), G=0, B=0, A=255
    for (let i = 0; i < gridSize * gridSize; i++) {
      buf[i * 4    ] = 128; // R: encodes height 0.0
      buf[i * 4 + 3] = 255; // A: fully opaque (required by some drivers)
    }
    return buf;
  }

  /**
   * Uploads the Float32Array height field (values in [-1, 1]) to the GPU texture.
   * @param {Float32Array} heightBuffer  Packed row-major buffer of size gridSize*gridSize.
   */
  upload(heightBuffer) {
    const n   = this.gridSize * this.gridSize;
    const dat = this._data;
    for (let i = 0; i < n; i++) {
      // Encode height [-1,1] into [0,255] stored in red channel.
      // 128/255 = 0.502, decoding gives (0.502 - 0.5)*2 = 0.004 ~ 0 (rounding error < 0.4%)
      const encoded = Math.min(255, Math.max(0, (heightBuffer[i] * 0.5 + 0.5) * 255 + 0.5)) | 0;
      const base = i * 4;
      dat[base    ] = encoded;
      dat[base + 1] = 0;
      dat[base + 2] = 0;
      dat[base + 3] = 255;
    }
    this.texture.needsUpdate = true;
  }

  /** Rebuilds texture at a new grid size. Old GPU texture is disposed. */
  resize(gridSize) {
    this.texture.dispose();
    this.gridSize = gridSize;
    this._data    = RippleTexture._makeBuffer(gridSize);
    this.texture  = new THREE.DataTexture(
      this._data, gridSize, gridSize,
      THREE.RGBAFormat, THREE.UnsignedByteType
    );
    this.texture.minFilter = THREE.LinearFilter;
    this.texture.magFilter = THREE.LinearFilter;
    this.texture.wrapS = THREE.ClampToEdgeWrapping;
    this.texture.wrapT = THREE.ClampToEdgeWrapping;
    this.texture.needsUpdate = true;
  }

  dispose() {
    this.texture.dispose();
  }
}