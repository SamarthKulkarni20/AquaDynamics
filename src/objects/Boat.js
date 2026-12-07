import * as THREE from 'three';

/**
 * Procedural floating boat with 4-point Gerstner wave sampling, heave/pitch/roll
 * buoyancy physics, autopilot patrol loop, and manual throttle/rudder steering.
 *
 * Local coordinate convention (matches Three.js camera/right-handed frame):
 *   -Z : Forward (bow)
 *   +Z : Aft (stern)
 *   +X : Starboard (right side when facing forward)
 *   -X : Port (left side when facing forward)
 *   +Y : Up (origin sits at nominal calm waterline)
 *
 * Simulation state is decoupled from DOM input and pre-allocates all scratch
 * vectors so per-frame updates perform zero heap allocations.
 */
export class Boat {
  /**
   * @param {object} [options]
   * @param {number} [options.x=0] Initial world X coordinate.
   * @param {number} [options.z=12] Initial world Z coordinate.
   * @param {number} [options.yaw=0.4] Initial heading in radians.
   */
  constructor({ x = 0, z = 12, yaw = 0.4 } = {}) {
    this.params = {
      enabled:        true,
      autopilot:      true,
      maxSpeed:       7.5,   // m/s forward speed
      autopilotSpeed: 5.2,   // m/s cruise speed under autopilot
      turnSpeed:      1.05,  // rad/s rudder yaw authority
      heaveStiffness: 6.5,   // exponential response rate (1/s)
      tiltStiffness:  5.0,   // pitch/roll alignment rate (1/s)
      draftOffset:    -0.08, // slight sink into water so hull sits realistically
      rollBankFactor: 0.045, // subtle inward banking during turns
      wakeEnabled:    true,
      wakeStrength:   0.52,  // peak wake impulse height at maxSpeed
      wakeFrequency:  12.0,  // wake impulses per second while moving
      wakeRadius:     4.5,   // Gaussian radius in simulation texels
    };

    // Physical sample span around local waterline center (meters).
    this._bowOffsetZ       = -3.1;
    this._sternOffsetZ     =  3.1;
    this._beamOffsetX      =  1.15;
    this._lengthSpan       = this._sternOffsetZ - this._bowOffsetZ;
    this._beamSpan         = this._beamOffsetX * 2.0;

    // Simulation state
    this.position = new THREE.Vector3(x, 0, z);
    this.yaw      = yaw;
    this.pitch    = 0;
    this.roll     = 0;
    this.speed    = 0;
    this.angularVelocity = 0;

    this._initialPos = new THREE.Vector3(x, 0, z);
    this._initialYaw = yaw;
    this._autopilotPhase = 0;
    this._wakeTimer      = 0;

    // External control state (-1..1), updated from keyboard in main.js
    this.input = { throttle: 0, steer: 0 };

    // Pre-allocated scratch buffers (zero per-frame GC churn)
    this._sampleOut  = { position: new THREE.Vector3(), normal: new THREE.Vector3() };
    this._forwardVec = new THREE.Vector3();
    this._rightVec   = new THREE.Vector3();
    this._sternPos   = new THREE.Vector3();
    this._bowPos     = new THREE.Vector3();

    this.group = this._buildMesh();
    this.group.rotation.order = 'YXZ';
    this._syncTransform();
  }

  /**
   * Constructs a visually recognizable boat group from Three.js primitives and
   * custom extruded hull/deck shapes (no external asset dependencies).
   * @returns {THREE.Group}
   */
  _buildMesh() {
    const group = new THREE.Group();
    group.name = 'FloatingBoat';

    const hullMat = new THREE.MeshStandardMaterial({
      color: 0xd9e3ec,
      roughness: 0.42,
      metalness: 0.08,
    });
    const stripeMat = new THREE.MeshStandardMaterial({
      color: 0x174873,
      roughness: 0.48,
      metalness: 0.1,
    });
    const deckMat = new THREE.MeshStandardMaterial({
      color: 0x9b6b43,
      roughness: 0.72,
      metalness: 0.04,
    });
    const cabinMat = new THREE.MeshStandardMaterial({
      color: 0xf4f6f8,
      roughness: 0.38,
      metalness: 0.05,
    });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x1b2c3b,
      roughness: 0.14,
      metalness: 0.65,
    });
    const darkMetalMat = new THREE.MeshStandardMaterial({
      color: 0x2c343d,
      roughness: 0.45,
      metalness: 0.75,
    });
    const beaconMat = new THREE.MeshStandardMaterial({
      color: 0xffb347,
      emissive: 0xff8800,
      emissiveIntensity: 0.85,
      roughness: 0.3,
    });

    // Helper: 2D boat silhouette extruded along Y after -90 deg X rotation.
    // 2D (x, y) rotates around X by -PI/2 to 3D (x, z_out, -y_2d):
    //   y_2d > 0 becomes -Z (bow forward), y_2d < 0 becomes +Z (stern aft).
    const createHullShape = (scaleX, scaleZ) => {
      const s = new THREE.Shape();
      s.moveTo(0, 3.6 * scaleZ); // sharp bow tip (-Z)
      s.bezierCurveTo(
        0.95 * scaleX, 2.3 * scaleZ,
        1.28 * scaleX, 0.4 * scaleZ,
        1.18 * scaleX, -3.2 * scaleZ
      );
      s.lineTo(0.88 * scaleX, -3.5 * scaleZ);
      s.lineTo(-0.88 * scaleX, -3.5 * scaleZ);
      s.lineTo(-1.18 * scaleX, -3.2 * scaleZ);
      s.bezierCurveTo(
        -1.28 * scaleX, 0.4 * scaleZ,
        -0.95 * scaleX, 2.3 * scaleZ,
        0, 3.6 * scaleZ
      );
      return s;
    };

    // Main lower hull (extends below & above calm waterline y=0)
    const hullShape = createHullShape(1.0, 1.0);
    const hullGeo = new THREE.ExtrudeGeometry(hullShape, {
      depth: 0.92,
      bevelEnabled: true,
      bevelThickness: 0.14,
      bevelSize: 0.10,
      bevelSegments: 2,
      curveSegments: 14,
    });
    hullGeo.rotateX(-Math.PI / 2);
    const hullMesh = new THREE.Mesh(hullGeo, hullMat);
    hullMesh.position.y = -0.34;
    group.add(hullMesh);

    // Blue sheer/waterline trim band wrapping hull sides
    const trimShape = createHullShape(1.04, 1.01);
    const trimGeo = new THREE.ExtrudeGeometry(trimShape, {
      depth: 0.16,
      bevelEnabled: false,
      curveSegments: 14,
    });
    trimGeo.rotateX(-Math.PI / 2);
    const trimMesh = new THREE.Mesh(trimGeo, stripeMat);
    trimMesh.position.y = 0.24;
    group.add(trimMesh);

    // Teak deck top slightly inset above hull
    const deckShape = createHullShape(0.88, 0.94);
    const deckGeo = new THREE.ExtrudeGeometry(deckShape, {
      depth: 0.08,
      bevelEnabled: false,
      curveSegments: 12,
    });
    deckGeo.rotateX(-Math.PI / 2);
    const deckMesh = new THREE.Mesh(deckGeo, deckMat);
    deckMesh.position.y = 0.68;
    group.add(deckMesh);

    // Cabin / wheelhouse centered slightly aft of amidships
    const cabinGeo = new THREE.BoxGeometry(1.56, 0.96, 2.25);
    const cabinMesh = new THREE.Mesh(cabinGeo, cabinMat);
    cabinMesh.position.set(0, 1.20, 0.35);
    group.add(cabinMesh);

    // Cabin roof overhang
    const roofGeo = new THREE.BoxGeometry(1.74, 0.12, 2.55);
    const roofMesh = new THREE.Mesh(roofGeo, stripeMat);
    roofMesh.position.set(0, 1.72, 0.42);
    group.add(roofMesh);

    // Wraparound tinted bridge glass band
    const glassGeo = new THREE.BoxGeometry(1.62, 0.44, 1.85);
    const glassMesh = new THREE.Mesh(glassGeo, glassMat);
    glassMesh.position.set(0, 1.32, 0.24);
    group.add(glassMesh);

    // Foredeck bow cleat / winch post
    const cleatGeo = new THREE.CylinderGeometry(0.08, 0.11, 0.28, 10);
    const cleatMesh = new THREE.Mesh(cleatGeo, darkMetalMat);
    cleatMesh.position.set(0, 0.88, -2.55);
    group.add(cleatMesh);

    // Cabin mast & warm navigation beacon (aids tracking motion at steep angles)
    const mastGeo = new THREE.CylinderGeometry(0.035, 0.045, 1.05, 8);
    const mastMesh = new THREE.Mesh(mastGeo, darkMetalMat);
    mastMesh.position.set(0, 2.25, 0.55);
    group.add(mastMesh);

    const beaconGeo = new THREE.SphereGeometry(0.11, 10, 10);
    const beaconMesh = new THREE.Mesh(beaconGeo, beaconMat);
    beaconMesh.position.set(0, 2.80, 0.55);
    group.add(beaconMesh);

    // Twin stern outboard engine housings at transom (+Z)
    const engineGeo = new THREE.BoxGeometry(0.32, 0.72, 0.44);
    const portEngine = new THREE.Mesh(engineGeo, darkMetalMat);
    portEngine.position.set(-0.42, 0.36, 3.65);
    const stbdEngine = new THREE.Mesh(engineGeo, darkMetalMat);
    stbdEngine.position.set(0.42, 0.36, 3.65);
    group.add(portEngine, stbdEngine);

    return group;
  }

  /**
   * Resolves wave surface elevation directly beneath a target world (wx, wz)
   * using two fixed-point inversions of the horizontal Gerstner trochoidal shift
   * so hull probes sample the water directly underneath the boat.
   * Zero allocations via pre-allocated _sampleOut.
   *
   * @param {object} water Water instance exposing evaluateAt(x0, z0, time, out).
   * @param {number} wx World X in meters.
   * @param {number} wz World Z in meters.
   * @param {number} time Simulation time in seconds.
   * @returns {number} Water height Y in meters.
   */
  _sampleWaterHeightAt(water, wx, wz, time) {
    let rx = wx;
    let rz = wz;
    for (let iter = 0; iter < 2; iter++) {
      water.evaluateAt(rx, rz, time, this._sampleOut);
      rx += wx - this._sampleOut.position.x;
      rz += wz - this._sampleOut.position.z;
    }
    water.evaluateAt(rx, rz, time, this._sampleOut);
    return this._sampleOut.position.y;
  }

  /**
   * Advances propulsion, steering, 4-point wave height sampling, and smoothed
   * heave/pitch/roll alignment.
   *
   * @param {number} dt Clamped frame delta-time in seconds.
   * @param {object} water Water instance exposing evaluateAt().
   * @param {number} elapsedTime Total simulation time in seconds.
   */
  update(dt, water, elapsedTime) {
    if (!this.params.enabled || dt <= 0) return;

    const p = this.params;

    // 1. Resolve forward throttle and steering angle (-1..1)
    let throttle = 0;
    let steer = 0;

    if (p.autopilot) {
      // Smooth curved figure-8 / elliptical patrol strictly inside [-100, +100] ripple domain.
      // Heading follows the parametric tangent so rudder banks naturally without erratic snaps.
      this._autopilotPhase += dt * 0.17;
      const a = 42.0; // X radius (m)
      const b = 28.0; // Z radius (m)
      const targetX = a * Math.sin(this._autopilotPhase);
      const targetZ = b * Math.sin(2.0 * this._autopilotPhase) * 0.65;

      const toTargetX = targetX - this.position.x;
      const toTargetZ = targetZ - this.position.z;
      const desiredYaw = Math.atan2(-toTargetX, -toTargetZ);

      // Wrap shortest angular difference into [-PI, PI]
      let yawErr = desiredYaw - this.yaw;
      while (yawErr > Math.PI) yawErr -= Math.PI * 2;
      while (yawErr < -Math.PI) yawErr += Math.PI * 2;

      steer = THREE.MathUtils.clamp(yawErr * 1.4, -1.0, 1.0);
      throttle = p.autopilotSpeed / Math.max(p.maxSpeed, 0.001);
    } else {
      throttle = THREE.MathUtils.clamp(this.input.throttle, -0.5, 1.0);
      steer    = THREE.MathUtils.clamp(this.input.steer, -1.0, 1.0);
    }

    // 2. Smooth speed & yaw kinematics (drag + hydrodynamic rudder response)
    const targetSpeed = throttle * p.maxSpeed;
    const speedBlend  = 1.0 - Math.exp(-2.8 * dt);
    this.speed += (targetSpeed - this.speed) * speedBlend;

    // Rudder effectiveness scales with forward/reverse flow past hull;
    // keep slight minimum authority at rest so stationary turning works smoothly.
    const steerSign = this.speed >= -0.2 ? 1.0 : -1.0;
    const flowFactor = Math.max(0.25, Math.min(1.0, Math.abs(this.speed) / 3.0));
    const targetAngVel = steer * p.turnSpeed * flowFactor * steerSign;
    const turnBlend = 1.0 - Math.exp(-5.0 * dt);
    this.angularVelocity += (targetAngVel - this.angularVelocity) * turnBlend;

    this.yaw += this.angularVelocity * dt;

    const sinY = Math.sin(this.yaw);
    const cosY = Math.cos(this.yaw);
    // Forward direction is -Z rotated by yaw: (-sin(yaw), 0, -cos(yaw))
    this._forwardVec.set(-sinY, 0, -cosY);
    // Right/starboard direction is +X rotated by yaw: (cos(yaw), 0, -sin(yaw))
    this._rightVec.set(cosY, 0, -sinY);

    this.position.x += this._forwardVec.x * this.speed * dt;
    this.position.z += this._forwardVec.z * this.speed * dt;

    // Keep boat comfortably inside the 400m ocean & 200m active ripple domain
    this.position.x = THREE.MathUtils.clamp(this.position.x, -92, 92);
    this.position.z = THREE.MathUtils.clamp(this.position.z, -92, 92);

    // 3. 4-point Gerstner hull sampling: bow, stern, starboard, port
    const cx = this.position.x;
    const cz = this.position.z;

    const yBow = this._sampleWaterHeightAt(
      water,
      cx + this._forwardVec.x * (-this._bowOffsetZ),
      cz + this._forwardVec.z * (-this._bowOffsetZ),
      elapsedTime
    );
    const yStern = this._sampleWaterHeightAt(
      water,
      cx + this._forwardVec.x * (-this._sternOffsetZ),
      cz + this._forwardVec.z * (-this._sternOffsetZ),
      elapsedTime
    );
    const yStarboard = this._sampleWaterHeightAt(
      water,
      cx + this._rightVec.x * this._beamOffsetX,
      cz + this._rightVec.z * this._beamOffsetX,
      elapsedTime
    );
    const yPort = this._sampleWaterHeightAt(
      water,
      cx - this._rightVec.x * this._beamOffsetX,
      cz - this._rightVec.z * this._beamOffsetX,
      elapsedTime
    );

    const avgWaterY = 0.25 * (yBow + yStern + yStarboard + yPort);
    const targetY   = avgWaterY + p.draftOffset;

    // Bow higher than stern lifts -Z toward +Y => positive rotation around local +X
    const targetPitch = THREE.MathUtils.clamp(
      Math.atan2(yBow - yStern, this._lengthSpan),
      -0.65,
      0.65
    );
    // Starboard higher than port lifts +X toward +Y => positive rotation around local +Z
    // Add slight inward turn bank proportional to speed * angularVelocity
    const turnBank = -this.angularVelocity * this.speed * p.rollBankFactor;
    const targetRoll = THREE.MathUtils.clamp(
      Math.atan2(yStarboard - yPort, this._beamSpan) + turnBank,
      -0.65,
      0.65
    );

    // 4. Critically damped exponential smoothing prevents high-frequency chop jitter
    const heaveAlpha = 1.0 - Math.exp(-p.heaveStiffness * dt);
    const tiltAlpha  = 1.0 - Math.exp(-p.tiltStiffness * dt);

    this.position.y += (targetY - this.position.y) * heaveAlpha;
    this.pitch      += (targetPitch - this.pitch) * tiltAlpha;
    this.roll       += (targetRoll - this.roll) * tiltAlpha;

    this._syncTransform();
    this._emitWake(dt, water);
  }

  /**
   * Emits throttled ripple impulses at the moving boat's stern via the shared
   * water.addRippleAt() abstraction (works identically on CPU and GPU solvers).
   * @param {number} dt
   * @param {object} water
   */
  _emitWake(dt, water) {
    const p = this.params;
    if (!p.wakeEnabled || p.wakeFrequency <= 0 || !water || typeof water.addRippleAt !== 'function') {
      return;
    }

    const absSpeed = Math.abs(this.speed);
    if (absSpeed < 0.35) {
      this._wakeTimer = 0;
      return;
    }

    const interval = 1.0 / p.wakeFrequency;
    this._wakeTimer += dt;
    if (this._wakeTimer < interval) return;

    // Clamp remainder so stalls never trigger bursts of impulses on resume.
    this._wakeTimer = Math.min(this._wakeTimer - interval, interval);

    const speedRatio = THREE.MathUtils.clamp(absSpeed / Math.max(p.maxSpeed, 0.01), 0.15, 1.25);
    const stern = this.getSternWorldPosition(this._sternPos);
    water.addRippleAt(stern.x, stern.z, p.wakeStrength * speedRatio, p.wakeRadius);
  }

  _syncTransform() {
    this.group.position.copy(this.position);
    this.group.rotation.set(this.pitch, this.yaw, this.roll, 'YXZ');
  }

  /**
   * Computes current world XZ position of the boat stern (+Z local) into `out`
   * for zero-allocation wake generation in Milestone 4.3.
   * @param {THREE.Vector3} [out]
   * @returns {THREE.Vector3}
   */
  getSternWorldPosition(out = this._sternPos) {
    const sinY = Math.sin(this.yaw);
    const cosY = Math.cos(this.yaw);
    // Local (0, 0, +sternOffsetZ) rotated by yaw around Y: (sinY*z, y, cosY*z)
    out.set(
      this.position.x + sinY * 3.4,
      this.position.y,
      this.position.z + cosY * 3.4
    );
    return out;
  }

  /**
   * Computes current world XZ position of the boat bow (-Z local) into `out`.
   * @param {THREE.Vector3} [out]
   * @returns {THREE.Vector3}
   */
  getBowWorldPosition(out = this._bowPos) {
    const sinY = Math.sin(this.yaw);
    const cosY = Math.cos(this.yaw);
    out.set(
      this.position.x - sinY * 2.9,
      this.position.y,
      this.position.z - cosY * 2.9
    );
    return out;
  }

  setEnabled(enabled) {
    this.params.enabled = enabled;
    this.group.visible = enabled;
  }

  reset() {
    this.position.copy(this._initialPos);
    this.yaw = this._initialYaw;
    this.pitch = 0;
    this.roll = 0;
    this.speed = 0;
    this.angularVelocity = 0;
    this._autopilotPhase = 0;
    this._wakeTimer      = 0;
    this._syncTransform();
  }

  dispose() {
    const disposedGeos = new Set();
    const disposedMats = new Set();
    this.group.traverse((obj) => {
      if (obj.geometry && !disposedGeos.has(obj.geometry)) {
        disposedGeos.add(obj.geometry);
        obj.geometry.dispose();
      }
      if (obj.material && !disposedMats.has(obj.material)) {
        disposedMats.add(obj.material);
        obj.material.dispose();
      }
    });
  }
}
