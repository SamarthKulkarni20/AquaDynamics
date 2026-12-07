import './style.css';
import { updateFloatingContacts } from './objects/FloatingContacts.js';
import { AdaptiveQuality } from './core/AdaptiveQuality.js';
import { SimulationMenu } from './ui/SimulationMenu.js';
import './ui/wave-lab.css';
import { RippleSurfaceProbe } from './water/RippleSurfaceProbe.js';
import { WaveLaboratory } from './ui/WaveLaboratory.js';
import { WakeFoam } from './objects/WakeFoam.js';
import { UnderwaterView } from './environment/UnderwaterView.js';
import { Lighthouse } from './objects/Lighthouse.js';
import { FloatingObjects } from './objects/FloatingObjects.js';
import * as THREE from 'three';
import { Renderer }      from './core/Renderer.js';
import { CameraManager } from './core/CameraManager.js';
import { SceneManager }  from './core/SceneManager.js';
import { AnimationLoop } from './core/AnimationLoop.js';
import { Sky }           from './environment/Sky.js';
import { Weather }       from './environment/Weather.js';
import { Atmosphere }    from './environment/Atmosphere.js';
import { Water }         from './water/Water.js';
import { Boat }          from './objects/Boat.js';
import { Rain }          from './objects/Rain.js';
import { CPURippleSolver } from './water/ripples/CPURippleSolver.js';
import { GPURippleSolver } from './water/ripples/GPURippleSolver.js';
import { Controls }          from './ui/Controls.js';
import { NavigationHUD }     from './ui/NavigationHUD.js';
import { PerformanceLogger } from './utils/PerformanceLogger.js';

const container = document.getElementById('app');

const renderer      = new Renderer(container);
const sceneManager  = new SceneManager();
const cameraManager = new CameraManager(
  renderer.instance.domElement,
  container.clientWidth,
  container.clientHeight
);

const sky = new Sky({ elevation: 16, azimuth: 160 });
sceneManager.add(sky.mesh);
sceneManager.scene.add(sky.cubeCamera);
sceneManager.setSunDirection(sky.sunDirection);

const water = new Water({
  size:         400,
  segments:     256,
  renderer:     renderer.instance,
  sunDirection: sky.sunDirection,
  fogColor:     sceneManager.fogColor,
  fogDensity:   sceneManager.fogDensity,
});
sceneManager.add(water.mesh);

const boat = new Boat({ x: 0, z: 12, yaw: 0.4 });
sceneManager.add(boat.group);
cameraManager.attachBoat(boat);


const lighthouse = new Lighthouse({ x: 86, z: -72 });
sceneManager.add(lighthouse.group);
boat.setObstacles([{ name: 'Lighthouse', x: lighthouse.group.position.x, z: lighthouse.group.position.z, radius: 14.5 }]);

const floatingObjects = new FloatingObjects();
sceneManager.add(floatingObjects.group);

const rain = new Rain({
  maxParticles: 2800,
  intensity: 0.20,
  pixelRatio: renderer.instance.getPixelRatio(),
});
sceneManager.add(rain.points);

const weather = new Weather({
  water,
  sky,
  sceneManager,
  renderer,
  boat,
  rain,
  stormIntensity: 0.25,
});

// Capture initial environment map after Weather initializes default sky state.
water.setEnvironmentMap(
  sky.updateEnvironmentMap(renderer.instance, sceneManager.scene)
);

const atmosphere = new Atmosphere({sky,water,weather,sceneManager,renderer,cameraManager});
const simState = { paused: false, simulationTime: 0 };
const perfLogger = new PerformanceLogger({
  renderer: renderer.instance,
  water,
  cameraManager,
  boat,
  rain,
  weather,
  simState,
});
const controls = new Controls({
  water,
  sky,
  sceneManager,
  renderer,
  simState,
  boat,
  rain,
  weather,
  perfLogger,
});

controls.atmosphere = atmosphere;
const surfaceProbe = new RippleSurfaceProbe(water, renderer.instance);
water.surfaceProbe = surfaceProbe;
const wakeFoam = new WakeFoam(water);
const underwaterView = new UnderwaterView({water, sceneManager, cameraManager});
let environmentSuspended = false;
let savedEnvironmentVisibility = null;
function syncBenchmarkEnvironment() {
  const locked = cameraManager.benchmarkLocked;
  if (locked === environmentSuspended) return;
  environmentSuspended = locked;
  if (locked) {
    savedEnvironmentVisibility = [lighthouse.group.visible, floatingObjects.group.visible];
    lighthouse.group.visible = false;
    floatingObjects.group.visible = false;
    wakeFoam.clear();
  } else if (savedEnvironmentVisibility) {
    [lighthouse.group.visible, floatingObjects.group.visible] = savedEnvironmentVisibility;
  }
}
perfLogger.atmosphere = atmosphere;

// ---- Ripple raycasting ------------------------------------------------
// We raycast against an infinite horizontal plane at y=0 (the mean water level).
// Using the displaced mesh would require CPU read-back; the flat-plane approximation
// introduces an error of at most ~wave_amplitude, imperceptible for small ripples.
const _raycastPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const _raycaster    = new THREE.Raycaster();
const _ndc          = new THREE.Vector2();
const _worldHit     = new THREE.Vector3();

function pointerToWorld(clientX, clientY) {
  const rect = renderer.instance.domElement.getBoundingClientRect();
  _ndc.set(
    ((clientX - rect.left) / rect.width)  * 2 - 1,
    -((clientY - rect.top) / rect.height) * 2 + 1
  );
  _raycaster.setFromCamera(_ndc, cameraManager.camera);
  return _raycaster.ray.intersectPlane(_raycastPlane, _worldHit) ? _worldHit : null;
}

function dropRippleAt(clientX, clientY) {
  if (!water.rippleParams.enabled || simState.paused || cameraManager.benchmarkLocked) return;
  const hit = pointerToWorld(clientX, clientY);
  if (hit) water.addRippleAt(hit.x, hit.z);
}

// --- Interaction strategy ---
// CLICK (left button, no significant drag) -> drop one ripple
//   We track pointerdown position and treat as "click" if movement < 8px.
//   This fully avoids OrbitControls drag conflict.
// SHIFT + left drag -> paint ripple trail
//   Holding Shift stops OrbitControls from rotating (we call event.preventDefault),
//   allowing free-drag ripple painting.

const _downPos = { x: 0, y: 0 };
let _shiftDrag = false;
let _lastPaintPos = { x: -9999, y: -9999 };
const CLICK_MAX_PIXELS = 8;      // pixels moved before we stop treating as click
const PAINT_MIN_PIXELS2 = 10 * 10; // min pixels^2 between paint events when dragging

const canvas = renderer.instance.domElement;

canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  _downPos.x = e.clientX;
  _downPos.y = e.clientY;
  _shiftDrag = e.shiftKey;
  _lastPaintPos.x = e.clientX;
  _lastPaintPos.y = e.clientY;

  if (_shiftDrag) {
    e.stopPropagation(); // prevent OrbitControls from starting rotation
    dropRippleAt(e.clientX, e.clientY);
  }
});

canvas.addEventListener('pointermove', (e) => {
  if (!(e.buttons & 1)) return; // left button not held
  if (!_shiftDrag) return;
  e.stopPropagation();

  const dx = e.clientX - _lastPaintPos.x;
  const dy = e.clientY - _lastPaintPos.y;
  if (dx * dx + dy * dy < PAINT_MIN_PIXELS2) return;

  dropRippleAt(e.clientX, e.clientY);
  _lastPaintPos.x = e.clientX;
  _lastPaintPos.y = e.clientY;
});

canvas.addEventListener('pointerup', (e) => {
  if (e.button !== 0) return;

  if (_shiftDrag) {
    _shiftDrag = false;
    return;
  }

  // Treat as a click if the pointer didn't move much
  const dx = e.clientX - _downPos.x;
  const dy = e.clientY - _downPos.y;
  if (Math.abs(dx) <= CLICK_MAX_PIXELS && Math.abs(dy) <= CLICK_MAX_PIXELS) {
    dropRippleAt(e.clientX, e.clientY);
  }
});
// -----------------------------------------------------------------------

// ---- Boat keyboard controls (WASD / Arrow keys) -----------------------
const _keysDown = new Set();

function syncBoatInputFromKeys() {
  let throttle = 0;
  let steer = 0;
  if (_keysDown.has('KeyW') || _keysDown.has('ArrowUp'))    throttle += 1;
  if (_keysDown.has('KeyS') || _keysDown.has('ArrowDown'))  throttle -= 0.6;
  if (_keysDown.has('KeyA') || _keysDown.has('ArrowLeft'))  steer += 1;
  if (_keysDown.has('KeyD') || _keysDown.has('ArrowRight')) steer -= 1;
  boat.input.throttle = throttle;
  boat.input.steer    = steer;
}

function handleKeyDown(e) {
  if (cameraManager.benchmarkLocked || e.ctrlKey || e.metaKey || e.altKey ||
      e.target?.closest?.('input, select, textarea, [contenteditable="true"]')) return;
  if (!['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
    return;
  }
  e.preventDefault();
  _keysDown.add(e.code);
  if (boat.params.autopilot) {
    boat.params.autopilot = false;
    controls._refreshAllControllers();
  }
  syncBoatInputFromKeys();
}

function handleKeyUp(e) {
  if (!_keysDown.has(e.code)) return;
  _keysDown.delete(e.code);
  syncBoatInputFromKeys();
}

function handleInputBlur() {
  _keysDown.clear();
  syncBoatInputFromKeys();
}

window.addEventListener('blur', handleInputBlur);
window.addEventListener('keydown', handleKeyDown);
window.addEventListener('keyup', handleKeyUp);
// -----------------------------------------------------------------------

function handleResize() {
  const w = container.clientWidth;
  const h = container.clientHeight;
  cameraManager.resize(w, h);
  renderer.resize(w, h);
  quality.resize();
}
window.addEventListener('resize', handleResize);

const loop = new AnimationLoop({
  onUpdate: (deltaTime) => {
    syncBenchmarkEnvironment();
    quality.beforeFrame();
    const probeNeeded = water.rippleParams.solverType === 'CPU' || surfaceProbe.coupling || (waveLab.open && !hud.hidden);
    surfaceProbe.setActive(!cameraManager.benchmarkLocked && probeNeeded);
    perfLogger.onFrameBegin();
    if (!simState.paused) {
      simState.simulationTime += deltaTime;
      atmosphere.update(deltaTime);
      boat.update(deltaTime, water, simState.simulationTime);
      if (!cameraManager.benchmarkLocked) wakeFoam.update(deltaTime, boat);
      rain.update(deltaTime, water);
      if (!cameraManager.benchmarkLocked) updateFloatingContacts(floatingObjects, boat, surfaceProbe.floatingSurface, deltaTime, simState.simulationTime);
      if (!cameraManager.benchmarkLocked) lighthouse.update(deltaTime, atmosphere, weather);
      perfLogger.runRippleTimed(() => {
        perfLogger.runTimedInjector();
        water.stepRipples(deltaTime);
      });
      if (!cameraManager.benchmarkLocked) surfaceProbe.refresh(deltaTime);
    }
    sky.update(simState.simulationTime);
    water.update(simState.simulationTime);
    cameraManager.update(deltaTime);
    underwaterView.update(simState.simulationTime);
  },
  onRender: () => {
    perfLogger.runRenderTimed(() => renderer.render(sceneManager.scene, cameraManager.camera));
    perfLogger.onFrameEnd();
    hud.frame();
    waveLab.frame();
    quality.frame();
  },
});

const hud = new NavigationHUD({ container, cameraManager, boat, water, weather, controls, simState, atmosphere, stats: loop.stats });
const waveLab = new WaveLaboratory({hud,water,boat,probe:surfaceProbe,simState,cameraManager,lighthouse});
const quality = new AdaptiveQuality({renderer,rain,probe:surfaceProbe,cameraManager,simState,waveLab,container});
const simulationMenu = new SimulationMenu({container,hud,quality,waveLab,boat,water,wakeFoam,probe:surfaceProbe,weather,rain,atmosphere,cameraManager,simState,controls,clearInput:handleInputBlur});
loop.start();
simulationMenu.open();

window.__OCEAN_DEBUG__ = {
  surfaceProbe, waveLab, quality, simulationMenu,
  sampleSurfaceAt: (x,z,t=simState.simulationTime) => {
    const sample=surfaceProbe.evaluateSurfaceAt(x,z,t);
    return {height:sample.position.y,ripple:surfaceProbe.height(x,z),normal:sample.normal.toArray(),available:surfaceProbe.available};
  },
  wakeFoam, underwaterView,
  water, sky, simState, renderer, boat, rain, weather, perfLogger,
  cameraManager, controls, hud, atmosphere,lighthouse,floatingObjects,
  runExperiments: (opts) => perfLogger.runAllExperiments(opts),
  evaluateGerstnerAt: (x, z, t = simState.simulationTime) => {
    const r = water.evaluateAt(x, z, t);
    return { position: r.position.toArray(), normal: r.normal.toArray() };
  },
  addRippleAt: (x, z, strength, radius) => water.addRippleAt(x, z, strength, radius),
  getRippleTexel: (u, v) => {
    const s = water._solver;
    if (s._curr) {
      const i = Math.round(u * (s.gridSize - 1));
      const j = Math.round(v * (s.gridSize - 1));
      return s._curr[j * s.gridSize + i];
    }
    // Optional debug-only synchronous readback for automated verification tests.
    if (s._targets) {
      const N = s.gridSize;
      const i = Math.min(N - 1, Math.max(0, Math.round(u * (N - 1))));
      const j = Math.min(N - 1, Math.max(0, Math.round(v * (N - 1))));
      const buf = s.textureType === THREE.FloatType ? new Float32Array(4) : new Uint16Array(4);
      renderer.instance.readRenderTargetPixels(s._targets[s._readIdx], i, j, 1, 1, buf);
      return s.textureType === THREE.FloatType
        ? buf[0]
        : THREE.DataUtils.fromHalfFloat(buf[0]);
    }
    return null;
  },
  compareSolvers: (gridSize = 128, steps = 30, damping = 0.990, physicsMode = 'Legacy') => {
    const cpu = new CPURippleSolver(gridSize, damping);
    const gpu = new GPURippleSolver(renderer.instance, gridSize, damping);
    const physics = {physicsMode, waveSpeed:water.rippleParams.waveSpeed, absorbing:water.rippleParams.absorbing};
    cpu.configurePhysics(physics);
    gpu.configurePhysics(physics);
    const applyTestImpulses = (solver) => {
      solver.addImpulse(0.5, 0.5, 6.0, 0.80);
      solver.addImpulse(0.32, 0.68, 4.0, 0.45);
    };
    applyTestImpulses(cpu);
    applyTestImpulses(gpu);

    const dt = 1 / 60;
    for (let s = 0; s < steps; s++) {
      cpu.step(dt);
      gpu.step(dt);
    }

    const n = gridSize * gridSize;
    const raw = gpu.textureType === THREE.FloatType
      ? new Float32Array(n * 4)
      : new Uint16Array(n * 4);
    renderer.instance.readRenderTargetPixels(
      gpu._targets[gpu._readIdx], 0, 0, gridSize, gridSize, raw
    );

    const toFloat = gpu.textureType === THREE.FloatType
      ? (v) => v
      : (v) => THREE.DataUtils.fromHalfFloat(v);

    let maxAbsDiff = 0;
    let sqDiffSum = 0;
    let cpuEnergy = 0;
    let gpuEnergy = 0;
    let cpuBorderMax = 0;
    let gpuBorderMax = 0;

    for (let j = 0; j < gridSize; j++) {
      for (let i = 0; i < gridSize; i++) {
        const idx = j * gridSize + i;
        const ch = cpu._curr[idx];
        const gh = toFloat(raw[idx * 4]);
        const diff = Math.abs(ch - gh);
        if (diff > maxAbsDiff) maxAbsDiff = diff;
        sqDiffSum += diff * diff;
        cpuEnergy += ch * ch;
        gpuEnergy += gh * gh;
        if (i === 0 || i === gridSize - 1 || j === 0 || j === gridSize - 1) {
          if (Math.abs(ch) > cpuBorderMax) cpuBorderMax = Math.abs(ch);
          if (Math.abs(gh) > gpuBorderMax) gpuBorderMax = Math.abs(gh);
        }
      }
    }

    const result = {
      gridSize,
      steps,
      damping,
      physicsMode: cpu.physicsMode,
      gpuFormat: gpu.textureFormatName,
      maxAbsDiff,
      rmse: Math.sqrt(sqDiffSum / n),
      cpuEnergy,
      gpuEnergy,
      relEnergyDiff: cpuEnergy > 0 ? Math.abs(cpuEnergy - gpuEnergy) / cpuEnergy : 0,
      cpuBorderMax,
      gpuBorderMax,
    };

    cpu.dispose();
    gpu.dispose();
    return result;
  },
};

window.addEventListener('beforeunload', () => {
  window.removeEventListener('resize', handleResize);
  window.removeEventListener('blur', handleInputBlur);
  window.removeEventListener('keydown', handleKeyDown);
  window.removeEventListener('keyup', handleKeyUp);
  simulationMenu.dispose();
  waveLab.dispose();
  surfaceProbe.dispose();
  hud.dispose();
  controls.dispose();
  loop.dispose();
  perfLogger.dispose();
  rain.dispose();
  floatingObjects.dispose();
  lighthouse.dispose();
  wakeFoam.dispose();
  underwaterView.dispose();
  boat.dispose();
  atmosphere.dispose();
  water.dispose();
  sky.dispose();
  cameraManager.dispose();
  renderer.dispose();
});