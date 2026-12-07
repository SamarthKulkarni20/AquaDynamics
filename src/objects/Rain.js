import * as THREE from 'three';

const RAIN_VERT = /* glsl */ `
attribute float aSpeed;

uniform float uPixelRatio;
uniform float uDropSize;

varying float vSpeedFactor;

void main() {
  vSpeedFactor = clamp((aSpeed - 14.0) / 22.0, 0.0, 1.0);
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  float dist = max(-mvPosition.z, 1.0);
  gl_PointSize = clamp((uDropSize * uPixelRatio) / dist, 1.5, 15.0);
  gl_Position = projectionMatrix * mvPosition;
}
`;

const RAIN_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;

varying float vSpeedFactor;

void main() {
  // Narrow vertical raindrop streak inside point sprite coordinates [0, 1]^2
  vec2 p = gl_PointCoord - vec2(0.5);
  float horiz = abs(p.x) * 5.6;
  float vert  = abs(p.y) * 1.05;
  float alpha = (1.0 - smoothstep(0.10, 0.48, horiz))
              * (1.0 - smoothstep(0.22, 0.50, vert));
  if (alpha <= 0.02) discard;
  gl_FragColor = vec4(uColor, alpha * uOpacity * (0.65 + 0.35 * vSpeedFactor));
}
`;

/**
 * Rain particle system over the interactive 200 m x 200 m ripple domain using a
 * single pre-allocated THREE.Points buffer adjusted via BufferGeometry.setDrawRange().
 *
 * Particles detect crossing the water surface plane (y <= 0), recycle to spawn
 * height, and emit velocity-scaled, rate-throttled ripple impulses through
 * water.addRippleAt() so CPU and GPU solvers behave consistently without stalls.
 */
export class Rain {
  static DOMAIN_HALF = 100.0;
  static SPAWN_HEIGHT = 48.0;

  /**
   * @param {object} [options]
   * @param {number} [options.maxParticles=2800] Pre-allocated GPU point budget.
   * @param {number} [options.intensity=0.35] Initial rain intensity in [0, 1].
   * @param {number} [options.pixelRatio=1] Renderer pixel ratio for consistent sprite sizing.
   */
  constructor({ maxParticles = 2800, intensity = 0.35, pixelRatio = 1 } = {}) {
    this.maxParticles = maxParticles;

    this.params = {
      enabled:            true,
      intensity:          intensity, // 0..1 controls density, fall velocity, & impact rate
      impactStrength:     0.26,      // baseline impulse amplitude at reference speed
      impactRadius:       2.5,       // droplet impulse radius in ripple grid texels
      maxImpulsesPerFrame:12,        // hard cap to keep CPU & GPU impulse pass bounded
      windX:              2.5,       // horizontal wind drift (m/s)
      windZ:              1.2,
    };

    // Pre-allocated typed buffers (zero per-frame heap allocations)
    this._positions = new Float32Array(maxParticles * 3);
    this._baseSpeed = new Float32Array(maxParticles);

    const span = Rain.DOMAIN_HALF * 2;
    for (let i = 0; i < maxParticles; i++) {
      const base = i * 3;
      this._positions[base    ] = (Math.random() - 0.5) * span;
      this._positions[base + 1] = Math.random() * Rain.SPAWN_HEIGHT;
      this._positions[base + 2] = (Math.random() - 0.5) * span;
      this._baseSpeed[i] = 18.0 + Math.random() * 14.0; // 18..32 m/s downward
    }

    this.geometry = new THREE.BufferGeometry();
    this._posAttr = new THREE.BufferAttribute(this._positions, 3);
    this._posAttr.setUsage(THREE.DynamicDrawUsage);
    this.geometry.setAttribute('position', this._posAttr);
    this.geometry.setAttribute('aSpeed', new THREE.BufferAttribute(this._baseSpeed, 1));

    this.material = new THREE.ShaderMaterial({
      vertexShader:   RAIN_VERT,
      fragmentShader: RAIN_FRAG,
      uniforms: {
        uPixelRatio: { value: pixelRatio },
        uDropSize:   { value: 460.0 },
        uColor:      { value: new THREE.Color(0xdcecf8) },
        uOpacity:    { value: 0.68 },
      },
      transparent: true,
      depthWrite:  false,
    });

    this.points = new THREE.Points(this.geometry, this.material);
    this.points.name = 'RainParticles';
    this.points.frustumCulled = false;

    this._activeCount = 0;
    this._impactAccumulator = 0;
    this.lastFrameImpulses = 0;

    this._syncDrawRange();
  }

  _syncDrawRange() {
    const p = this.params;
    const clamped = THREE.MathUtils.clamp(p.intensity, 0, 1);
    this._activeCount = p.enabled ? Math.round(clamped * this.maxParticles) : 0;
    this.geometry.setDrawRange(0, this._activeCount);
    this.points.visible = this._activeCount > 0;
  }

  setIntensity(value) {
    this.params.intensity = THREE.MathUtils.clamp(value, 0, 1);
    this._syncDrawRange();
  }

  setEnabled(enabled) {
    this.params.enabled = enabled;
    this._syncDrawRange();
  }

  setPixelRatio(pixelRatio) {
    this.material.uniforms.uPixelRatio.value = pixelRatio;
  }

  /**
   * Advances rain particles, recycles water-surface crossings, and triggers
   * velocity-scaled throttled ripple impulses through water.addRippleAt().
   *
   * @param {number} dt Clamped frame delta-time in seconds.
   * @param {object} water Water instance exposing addRippleAt().
   */
  update(dt, water) {
    this.lastFrameImpulses = 0;
    this._syncDrawRange();

    if (this._activeCount === 0 || dt <= 0) return;

    const p = this.params;
    const pos = this._positions;
    const baseSpeed = this._baseSpeed;
    const count = this._activeCount;

    const speedBoost = 0.8 + 0.45 * p.intensity;
    const half = Rain.DOMAIN_HALF;
    const span = half * 2.0;
    const spawnY = Rain.SPAWN_HEIGHT;
    const windDx = p.windX * dt;
    const windDz = p.windZ * dt;

    // Rate-based throttling: max ~300 impacts/sec at full storm intensity,
    // also bounded by maxImpulsesPerFrame so GPU impulse batching stays fast.
    const targetRate = 300.0 * p.intensity;
    this._impactAccumulator = Math.min(
      this._impactAccumulator + targetRate * dt,
      p.maxImpulsesPerFrame
    );

    const canEmit = water && typeof water.addRippleAt === 'function';
    let emitted = 0;

    for (let i = 0; i < count; i++) {
      const idx = i * 3;
      const fallVel = baseSpeed[i] * speedBoost;

      let x = pos[idx    ] + windDx;
      let y = pos[idx + 1] - fallVel * dt;
      let z = pos[idx + 2] + windDz;

      // Wrap horizontal drift cleanly inside [-100, +100]
      if (x >  half) x -= span;
      if (x < -half) x += span;
      if (z >  half) z -= span;
      if (z < -half) z += span;

      // Detect crossing mean ocean surface plane (y <= 0)
      if (y <= 0.0) {
        if (canEmit && emitted < p.maxImpulsesPerFrame && this._impactAccumulator >= 1.0) {
          // Scale strength linearly with impact velocity normalized around ~25 m/s
          const velFactor = THREE.MathUtils.clamp(fallVel / 25.0, 0.45, 1.75);
          water.addRippleAt(x, z, p.impactStrength * velFactor, p.impactRadius);
          this._impactAccumulator -= 1.0;
          emitted++;
        }

        // Respawn overhead with slight height/horizontal jitter to prevent wave-front banding
        x = (Math.random() - 0.5) * span;
        z = (Math.random() - 0.5) * span;
        y = spawnY - Math.random() * 4.0;
      }

      pos[idx    ] = x;
      pos[idx + 1] = y;
      pos[idx + 2] = z;
    }

    this.lastFrameImpulses = emitted;
    this._posAttr.needsUpdate = true;
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
  }
}
