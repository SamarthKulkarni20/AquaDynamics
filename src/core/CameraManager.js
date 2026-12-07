import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

const MODES = [
  ['orbit', 'Orbit'], ['cockpit', 'Cockpit'], ['chase', 'Chase'],
  ['aerial', 'Aerial'], ['cinematic', 'Cinematic'], ['underwater', 'Underwater'],
];

export class CameraManager {
  constructor(domElement, width, height) {
    this.domElement = domElement;
    this.camera = new THREE.PerspectiveCamera(55, height > 0 ? width / height : 1, 0.1, 2000);
    this.camera.position.set(28, 16, 42);
    this.controls = new OrbitControls(this.camera, domElement);
    this.controls.target.set(0, 0, 0);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.minDistance = 8;
    this.controls.maxDistance = 260;
    this.controls.maxPolarAngle = Math.PI * 0.49;
    this.controls.update();

    this.mode = 'orbit';
    this.boat = null;
    this.benchmarkLocked = false;
    this._orbitPosition = this.camera.position.clone();
    this._orbitTarget = this.controls.target.clone();
    this._eye = new THREE.Vector3(0, 2.96, 0.32);
    this._desired = new THREE.Vector3();
    this._target = new THREE.Vector3();
    this._smoothTarget = new THREE.Vector3();
    this._boatRotation = new THREE.Quaternion();
    this._lookRotation = new THREE.Quaternion();
    this._lookEuler = new THREE.Euler(0, 0, 0, 'YXZ');
    this._lookYaw = 0;
    this._lookPitch = -0.05;
    this._lookPointer = null;
    this._lastX = 0;
    this._lastY = 0;
    this._snap = true;
    this._cinematicAngle = 0;
    this._listeners = [];
    this._buildModeBar();
    this._bindInput();
  }

  attachBoat(boat) { this.boat = boat; }

  _listen(target, type, handler) {
    target.addEventListener(type, handler);
    this._listeners.push([target, type, handler]);
  }

  _buildModeBar() {
    this.bar = document.createElement('div');
    this.bar.className = 'camera-mode-bar';
    this.bar.setAttribute('aria-label', 'Camera controls');
    const buttons = document.createElement('div');
    buttons.className = 'camera-mode-buttons';
    this._buttons = new Map();
    MODES.forEach(([mode, label], i) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = `${i + 1} ${label}`;
      button.addEventListener('click', () => this.setMode(mode));
      buttons.appendChild(button);
      this._buttons.set(mode, button);
    });
    this.hint = document.createElement('div');
    this.hint.className = 'camera-mode-hint';
    this.bar.append(buttons, this.hint);
    this.domElement.parentElement.appendChild(this.bar);
    this._refreshBar();
  }

  _refreshBar() {
    for (const [mode, button] of this._buttons) {
      button.setAttribute('aria-pressed', String(mode === this.mode));
    }
    this.hint.textContent = this.mode === 'cockpit'
      ? 'WASD / arrows: steer | Right-drag: look | R: center view | C: change camera'
      : this.mode === 'orbit'
        ? 'Drag: orbit | Scroll: zoom | Click: ripple | C: change camera'
        : 'WASD / arrows: steer | C: change camera | 1: orbit';
  }

  _bindInput() {
    this._listen(window, 'keydown', e => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey ||
          e.target?.closest?.('input, select, textarea, [contenteditable="true"]')) return;
      const index = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6'].indexOf(e.code);
      if (index !== -1) this.setMode(MODES[index][0]);
      else if (e.code === 'KeyC') {
        const next = (MODES.findIndex(([m]) => m === this.mode) + 1) % MODES.length;
        this.setMode(MODES[next][0]);
      } else if (e.code === 'KeyR' && this.mode === 'cockpit') {
        this._lookYaw = 0;
        this._lookPitch = -0.05;
      }
    });
    this._listen(this.domElement, 'contextmenu', e => {
      if (this.mode === 'cockpit') e.preventDefault();
    });
    this._listen(this.domElement, 'pointerdown', e => {
      if (this.mode !== 'cockpit' || e.button !== 2) return;
      e.preventDefault();
      this._lookPointer = e.pointerId;
      this._lastX = e.clientX;
      this._lastY = e.clientY;
      this.domElement.setPointerCapture(e.pointerId);
    });
    this._listen(this.domElement, 'pointermove', e => {
      if (this.mode !== 'cockpit' || e.pointerId !== this._lookPointer || !(e.buttons & 2)) return;
      this._lookYaw = THREE.MathUtils.clamp(this._lookYaw - (e.clientX - this._lastX) * 0.004, -1.2, 1.2);
      this._lookPitch = THREE.MathUtils.clamp(this._lookPitch - (e.clientY - this._lastY) * 0.004, -0.65, 0.45);
      this._lastX = e.clientX;
      this._lastY = e.clientY;
    });
    const endLook = e => { if (e.pointerId === this._lookPointer) this._lookPointer = null; };
    this._listen(this.domElement, 'pointerup', endLook);
    this._listen(this.domElement, 'pointercancel', endLook);
    this._listen(this.domElement, 'lostpointercapture', endLook);
    this._listen(window, 'blur', () => this._endLook());
  }

  _endLook() {
    if (this._lookPointer !== null && this.domElement.hasPointerCapture(this._lookPointer)) {
      this.domElement.releasePointerCapture(this._lookPointer);
    }
    this._lookPointer = null;
  }

  setMode(mode) {
    if (this.benchmarkLocked || !MODES.some(([m]) => m === mode)) return false;
    if (mode !== 'orbit' && !this.boat?.params.enabled) return false;
    if (mode === this.mode) return true;
    if (this.mode === 'orbit') {
      this._orbitPosition.copy(this.camera.position);
      this._orbitTarget.copy(this.controls.target);
      // Consume residual orbit inertia before disabling OrbitControls.
      this.controls.enableDamping = false;
      this.controls.update();
      this.controls.enableDamping = true;
    }
    this._endLook();
    this.mode = mode;
    this.controls.enabled = mode === 'orbit';
    this.camera.fov = mode === 'cockpit' ? 69 : 55;
    this.camera.near = mode === 'cockpit' ? 0.05 : 0.1;
    this.camera.updateProjectionMatrix();
    this.camera.up.set(0, 1, 0);
    this._snap = true;
    if (mode === 'orbit') {
      this.camera.position.copy(this._orbitPosition);
      this.controls.target.copy(this._orbitTarget);
      this.controls.update();
    } else if (mode === 'cockpit') {
      this._lookYaw = 0;
      this._lookPitch = -0.05;
    }
    this._refreshBar();
    return true;
  }

  resize(width, height) {
    if (height <= 0) return;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  update(dt = 0) {
    if (this.mode !== 'orbit' && !this.boat?.params.enabled) this.setMode('orbit');
    if (this.mode === 'orbit') {
      this.controls.update();
      return;
    }
    const boat = this.boat;
    if (this.mode === 'cockpit') {
      // Match the boat's entire world transform: yaw, pitch, roll and heave.
      boat.group.updateWorldMatrix(true, false);
      this.camera.position.copy(this._eye);
      boat.group.localToWorld(this.camera.position);
      boat.group.getWorldQuaternion(this._boatRotation);
      this._lookEuler.set(this._lookPitch, this._lookYaw, 0, 'YXZ');
      this._lookRotation.setFromEuler(this._lookEuler);
      this.camera.quaternion.copy(this._boatRotation).multiply(this._lookRotation);
      return;
    }
    const p = boat.position;
    const yaw = boat.yaw;
    if (this.mode === 'chase') {
      this._desired.set(p.x + 22 * Math.sin(yaw), Math.max(p.y + 9.0, 5), p.z + 22 * Math.cos(yaw));
      this._target.set(p.x - 3 * Math.sin(yaw), p.y + 1.65, p.z - 3 * Math.cos(yaw));
    } else if (this.mode === 'underwater') {
      // Follow at a fixed submerged depth and look toward the hull/surface.
      this._desired.set(p.x + 15 * Math.sin(yaw), -9.0, p.z + 15 * Math.cos(yaw));
      this._target.set(p.x, -1.4, p.z);
    } else if (this.mode === 'aerial') {
      this._desired.set(p.x, p.y + 47, p.z + 0.1);
      this._target.set(p.x, p.y, p.z);
    } else {
      this._cinematicAngle += Math.max(0, dt) * 0.24;
      const angle = this._cinematicAngle;
      this._desired.set(p.x + 24 * Math.sin(angle), Math.max(p.y + 6.5 + 2.0 * Math.sin(angle * 0.5), 2.8), p.z + 24 * Math.cos(angle));
      this._target.set(p.x, p.y + 1.65, p.z);
    }
    const blend = this._snap ? 1 : 1 - Math.exp(-4.5 * Math.max(0, dt));
    this.camera.position.lerp(this._desired, blend);
    this._smoothTarget.lerp(this._target, blend);
    this.camera.lookAt(this._smoothTarget);
    this._snap = false;
  }

  dispose() {
    this._endLook();
    for (const [target, type, handler] of this._listeners) target.removeEventListener(type, handler);
    this._listeners.length = 0;
    this.bar.remove();
    this.controls.dispose();
  }
}
