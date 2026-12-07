import * as THREE from 'three';
import { sweepHull } from './HullCollision.js';
import { HelmDisplays } from './HelmDisplays.js';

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
      wakeRadius:     6.0,   // Gaussian radius in simulation texels
    };

    // Physical sample span around local waterline center (meters).
    this._bowOffsetZ       = -6.0;
    this._sternOffsetZ     =  6.0;
    this._beamOffsetX      =  1.86;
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
    this.obstacles = [];
    this.collisionWarning = null;

    // Pre-allocated scratch buffers (zero per-frame GC churn)
    this._sampleOut  = { position: new THREE.Vector3(), normal: new THREE.Vector3() };
    this._forwardVec = new THREE.Vector3();
    this._rightVec   = new THREE.Vector3();
    this._sternPos   = new THREE.Vector3();
    this._bowPos     = new THREE.Vector3();

    this.group = this._buildMesh();
    this.group.rotation.order = 'YXZ';
    this._syncTransform();
    this._helmDisplays.update(1, this);
  }

  /**
   * Constructs a visually recognizable boat group from Three.js primitives and
   * custom extruded hull/deck shapes (no external asset dependencies).
   * @returns {THREE.Group}
   */
  _buildMesh() {
    const group = new THREE.Group();
    group.name = 'Ocean Dynamics 14m Motor Yacht';
    const mat = (color, roughness = .55, metalness = .05) => new THREE.MeshStandardMaterial({color, roughness, metalness});
    const white = mat(0xeceff1,.32), navy = mat(0x12334d,.38), hullBottom = mat(0x14222d), teak = mat(0x9b7049,.8);
    const metal = mat(0xabb9c2,.28,.65), dark = mat(0x14232c), leather = mat(0xd0bd9c,.8);
    const glass = new THREE.MeshStandardMaterial({color:0x9cbfcd,transparent:true,opacity:.16,depthWrite:false,side:THREE.DoubleSide,roughness:.25});
    const windowMat = mat(0x172f40,.22,.35);
    const lamp = color => new THREE.MeshStandardMaterial({color,emissive:color,emissiveIntensity:1.3});
    const red = lamp(0xf32a20), green = lamp(0x15e675), warm = lamp(0xffe2b2), display = lamp(0x65d9e5);
    const box=(w,h,d,x,y,z,m,parent=group)=>{const mesh=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),m);mesh.position.set(x,y,z);parent.add(mesh);return mesh;};
    const rod=(a,b,r,m=metal)=>{const p=new THREE.Vector3(...a),q=new THREE.Vector3(...b),dir=q.clone().sub(p);const mesh=new THREE.Mesh(new THREE.CylinderGeometry(r,r,dir.length(),8),m);mesh.position.copy(p).add(q).multiplyScalar(.5);mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),dir.normalize());group.add(mesh);return mesh;};
    // Closed, tapered hull: outline sections joined by longitudinal strips.
    const outline=new THREE.Shape();outline.moveTo(0,7.0);outline.bezierCurveTo(1.4,5.8,2.14,2.7,2.18,-.7);outline.bezierCurveTo(2.18,-3.1,2.05,-5.9,1.72,-6.5);outline.lineTo(-1.72,-6.5);outline.bezierCurveTo(-2.05,-5.9,-2.18,-3.1,-2.18,-.7);outline.bezierCurveTo(-2.14,2.7,-1.4,5.8,0,7.0);
    const points=outline.getPoints(20);if(points[0].distanceToSquared(points.at(-1))<1e-8)points.pop();
    // Increasingly wide cross sections from keel to sheer. Double sided hull strips
    // avoid dependence on outline winding; normals still face consistently.
    const rings=[[-.95,.46,.89],[.03,.84,.97],[.40,.98,1],[1.32,1,1]];
    for(let k=0;k<rings.length-1;k++){
      const verts=[],indices=[];for(const [y,sx,sz] of rings.slice(k,k+2))for(const p of points)verts.push(p.x*sx,y,-p.y*sz);
      const n=points.length;for(let j=0;j<n;j++){const a=j,b=(j+1)%n;indices.push(a,b,a+n,b,b+n,a+n);}
      const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(verts,3));geo.setIndex(indices);geo.computeVertexNormals();const material=[hullBottom,navy,white][k];material.side=THREE.DoubleSide;group.add(new THREE.Mesh(geo,material));
    }
    const slab=(sx,sz,y,depth,m)=>{const g=new THREE.ExtrudeGeometry(outline,{depth,bevelEnabled:false,curveSegments:20});g.rotateX(-Math.PI/2);g.scale(sx,1,sz);const mesh=new THREE.Mesh(g,m);mesh.position.y=y;group.add(mesh);};
    slab(.99,.995,1.28,.10,white);slab(.91,.94,1.38,.035,teak);slab(.46,.89,-.96,.035,hullBottom);
    // Cabin shell, panoramic wheelhouse and roof overhang. Eye at (0,2.85,1.35).
    box(3.16,.88,5.7,0,1.82,.7,white);box(3.52,.17,5.9,0,3.72,.75,white);
    const ceiling = new THREE.MeshBasicMaterial({color:0xa7b3b6});
    const trim = mat(0x35464d,.68);
    box(3.42,.065,5.78,0,3.60,.75,ceiling);
    // Light-coloured headliner and narrow longitudinal trim, rather than a black canopy.
    for(const x of [-1.52,1.52])box(.11,.08,5.72,x,3.56,.75,trim);
    for(const z of [-1.2,.75,2.7])box(.48,.024,.075,0,3.555,z,new THREE.MeshBasicMaterial({color:0xe5e4d7}));
    box(2.92,.035,4.65,0,2.285,.85,teak);
    for(const x of [-1.52,1.52]){
      for(const z of [-2.05,.55,3.40])box(.095,1.47,.10,x,2.91,z,white);
      box(.045,1.40,2.48,x,2.91,-.75,glass);box(.045,1.40,2.69,x,2.91,1.98,glass);
      // dark hull-side windows and trim
      for(const z of [-1.4,.2,1.8])box(.05,.34,.92,x*1.04,1.91,z,windowMat);
    }
    box(3.02,1.40,.035,0,2.91,-2.05,glass);
    for(const x of [-1.12,1.12])box(.045,1.45,.06,x,2.91,-2.05,white);
    box(3.04,.09,.12,0,2.21,-2.05,navy);
    // Full-width helm console, framed live display panels and physical wheel.
    box(2.88,.33,.64,0,2.42,-1.51,dark);
    box(2.84,.075,.68,0,2.62,-1.51,trim);
    box(2.52,.21,.24,0,2.25,-1.26,trim);
    for(const x of [-.91,0,.91])box(.69,.31,.065,x,2.46,-1.145,navy);
    this._helmDisplays=new HelmDisplays(group,[[-.91,2.46,-1.105],[0,2.46,-1.105],[.91,2.46,-1.105]]);
    // Small indicator buttons and throttle lever to starboard.
    for(let i=0;i<5;i++)box(.062,.04,.065,-1.22+i*.105,2.65,-1.28,i===0?green:dark);
    box(.26,.08,.34,1.18,2.66,-.94,trim);
    const throttleLever=box(.05,.26,.05,1.18,2.80,-.96,metal);throttleLever.rotation.x=-.32;
    box(.13,.065,.085,1.18,2.92,-1.00,dark);
    this._steeringWheel=new THREE.Group();this._steeringWheel.position.set(0,2.51,-.78);
    this._steeringWheel.add(new THREE.Mesh(new THREE.TorusGeometry(.26,.026,12,48),dark));
    for(let i=0;i<3;i++){const a=i*Math.PI*2/3;const sp=box(.21,.032,.037,.105*Math.cos(a),.105*Math.sin(a),0,metal,this._steeringWheel);sp.rotation.z=a;}
    this._steeringWheel.add(new THREE.Mesh(new THREE.SphereGeometry(.066,12,10),dark));group.add(this._steeringWheel);
    // Helm seating, aft lounge, swim platform and deck detail.
    for(const x of [-.78,.78]){box(.65,.15,.63,x,2.33,1.65,leather);box(.65,.60,.12,x,2.63,1.96,leather);box(.17,.45,.17,x,2.08,1.65,metal);}
    box(2.65,.40,.70,0,1.59,4.95,white);box(2.55,.13,.67,0,1.86,4.95,leather);box(2.65,.55,.14,0,2.02,5.31,leather);
    box(3.16,.17,.95,0,1.06,6.53,white);box(2.91,.04,.83,0,1.17,6.53,teak);
    box(1.42,.13,1.40,0,1.51,-4.50,white);box(1.26,.09,1.24,0,1.62,-4.50,windowMat);
    // Bow rails follow the taper; stern rails frame the aft deck.
    for(const sign of [-1,1]){const rail=[[sign*.20,2.13,-6.49],[sign*1.22,2.13,-4.95],[sign*1.88,2.13,-2.65],[sign*1.97,2.13,3.90],[sign*1.67,2.13,6.10]];for(let i=0;i<rail.length;i++){const [x,y,z]=rail[i];rod([x,1.40,z],[x,y,z],.035);if(i)rod(rail[i-1],rail[i],.037);}}
    for(const x of [-1.18,1.18])rod([x,3.64,1.75],[x*.84,4.48,1.91],.085,white);
    rod([-1,4.48,1.91],[1,4.48,1.91],.09,white);box(1.48,.17,.30,0,4.63,1.91,white);rod([0,4.72,1.91],[0,5.28,1.91],.025);
    box(.18,.14,.30,-1.66,3.50,-.3,red);box(.18,.14,.30,1.66,3.50,-.3,green);box(.16,.13,.16,0,4.80,1.91,warm);box(.20,.12,.12,0,1.48,6.92,warm);
    for(const x of [-.45,.45]){box(.20,.12,.38,x,1.47,-5.81,metal);}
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
    return this._sampleOut.position.y + (water.surfaceProbe?.coupledHeight(wx, wz) ?? 0);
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

    // Cosmetic helm animation; steering physics are unchanged.
    this._steeringWheel.rotation.z += (-steer * 0.85 - this._steeringWheel.rotation.z)
      * (1 - Math.exp(-8 * dt));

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

    const oldPose = { x: this.position.x, z: this.position.z, yaw: this.yaw };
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
    this.position.x = THREE.MathUtils.clamp(this.position.x, -86, 86);
    this.position.z = THREE.MathUtils.clamp(this.position.z, -86, 86);

    // Reject unsafe translation/rotation before buoyancy, rendering and wakes.
    this.collisionWarning = null;
    if (this.obstacles.length) {
      const proposed = { x: this.position.x, z: this.position.z, yaw: this.yaw };
      let resolved = sweepHull(oldPose, proposed, this.obstacles);
      if (resolved.hit) {
        this.collisionWarning = resolved.hit;
        // Permit a safe turn in place when a forward/reverse motion is blocked.
        const turn = sweepHull(resolved, {x:resolved.x,z:resolved.z,yaw:proposed.yaw},this.obstacles);
        if (!turn.hit) resolved.yaw = turn.yaw;
        this.speed = 0;
        this.angularVelocity = 0;
      }
      this.position.x = resolved.x; this.position.z = resolved.z; this.yaw = resolved.yaw;
      this._forwardVec.set(-Math.sin(this.yaw),0,-Math.cos(this.yaw));
      this._rightVec.set(Math.cos(this.yaw),0,-Math.sin(this.yaw));
    }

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
    // A centre ripple probe improves response to local splashes under the hull.
    // Blend only the ripple term so original Gerstner buoyancy remains unchanged.
    const centreRipple = water.surfaceProbe?.coupledHeight(cx, cz) ?? 0;
    const probe = water.surfaceProbe;
    const meanRipple = probe ? 0.25 * (
      probe.coupledHeight(cx + this._forwardVec.x * (-this._bowOffsetZ), cz + this._forwardVec.z * (-this._bowOffsetZ)) +
      probe.coupledHeight(cx + this._forwardVec.x * (-this._sternOffsetZ), cz + this._forwardVec.z * (-this._sternOffsetZ)) +
      probe.coupledHeight(cx + this._rightVec.x * this._beamOffsetX, cz + this._rightVec.z * this._beamOffsetX) +
      probe.coupledHeight(cx - this._rightVec.x * this._beamOffsetX, cz - this._rightVec.z * this._beamOffsetX)) : 0;
    const targetY = avgWaterY + p.draftOffset + 0.2 * (centreRipple - meanRipple);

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
    this._helmDisplays.update(dt,this);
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
    // Paired, laterally offset disturbances trail the direction of travel.
    // They still propagate as the existing scalar height-field waves.
    const sign = this.speed >= 0 ? 1 : -1;
    const x = this.position.x + Math.sin(this.yaw) * 7.1 * sign;
    const z = this.position.z + Math.cos(this.yaw) * 7.1 * sign;
    const rx = Math.cos(this.yaw) * 1.25;
    const rz = -Math.sin(this.yaw) * 1.25;
    const strength = p.wakeStrength * speedRatio * 0.5;
    water.addRippleAt(x + rx, z + rz, strength, p.wakeRadius);
    water.addRippleAt(x - rx, z - rz, strength, p.wakeRadius);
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
      this.position.x + sinY * 7.1,
      this.position.y,
      this.position.z + cosY * 7.1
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
      this.position.x - sinY * 6.8,
      this.position.y,
      this.position.z - cosY * 6.8
    );
    return out;
  }

  setObstacles(obstacles) { this.obstacles = obstacles; }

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
    this._steeringWheel.rotation.z = 0;
    this.collisionWarning = null;
    this._syncTransform();
    this._helmDisplays.update(1,this);
  }

  dispose() {
    this._helmDisplays.dispose();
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
