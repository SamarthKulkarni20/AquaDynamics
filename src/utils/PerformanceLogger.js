import * as THREE from 'three';

/**
 * Computes descriptive statistics (mean, standard deviation, min, max, p95)
 * for a numeric sample array. Returns zeros cleanly on empty arrays.
 * @param {number[]} samples
 */
export function computeStats(samples) {
  const n = samples.length;
  if (n === 0) {
    return { count: 0, mean: 0, std: 0, min: 0, max: 0, p95: 0 };
  }
  let sum = 0;
  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < n; i++) {
    const v = samples[i];
    sum += v;
    if (v < min) min = v;
    if (v > max) max = v;
  }
  const mean = sum / n;
  let sqDiff = 0;
  for (let i = 0; i < n; i++) {
    const d = samples[i] - mean;
    sqDiff += d * d;
  }
  const std = n > 1 ? Math.sqrt(sqDiff / (n - 1)) : 0;
  const sorted = samples.slice().sort((a, b) => a - b);
  const p95Idx = Math.min(n - 1, Math.floor(0.95 * (n - 1)));
  return {
    count: n,
    mean,
    std,
    min,
    max,
    p95: sorted[p95Idx],
  };
}

/**
 * Non-blocking ring buffer of WebGL2 EXT_disjoint_timer_query_webgl2 queries
 * for measuring actual GPU execution time (milliseconds) without stalling the pipeline.
 */
class GpuTimerRing {
  constructor(gl, ext, capacity = 16) {
    this.gl = gl;
    this.ext = ext;
    this.capacity = capacity;
    this.pending = [];
    this.activeQuery = null;
    this.results = [];
  }

  begin() {
    if (!this.ext || this.activeQuery) return false;
    const q = this.gl.createQuery();
    if (!q) return false;
    this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, q);
    this.activeQuery = q;
    return true;
  }

  end() {
    if (!this.ext || !this.activeQuery) return;
    this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
    this.pending.push(this.activeQuery);
    this.activeQuery = null;
    // Cap queued queries cleanly if driver delays resolution
    while (this.pending.length > this.capacity) {
      const dropped = this.pending.shift();
      this.gl.deleteQuery(dropped);
    }
  }

  poll(disjoint = null) {
    if (!this.ext || this.pending.length === 0) return;
    const isDisjoint = disjoint !== null ? disjoint : this.gl.getParameter(this.ext.GPU_DISJOINT_EXT);
    while (this.pending.length > 0) {
      const q = this.pending[0];
      const available = this.gl.getQueryParameter(q, this.gl.QUERY_RESULT_AVAILABLE);
      if (!available) break;
      this.pending.shift();
      if (!isDisjoint) {
        const ns = this.gl.getQueryParameter(q, this.gl.QUERY_RESULT);
        this.results.push(ns / 1e6); // nanoseconds -> milliseconds
      }
      this.gl.deleteQuery(q);
    }
  }

  resetResults() {
    this.results.length = 0;
  }

  dispose() {
    if (this.activeQuery) {
      this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
      this.gl.deleteQuery(this.activeQuery);
      this.activeQuery = null;
    }
    while (this.pending.length > 0) {
      this.gl.deleteQuery(this.pending.shift());
    }
    this.results.length = 0;
  }
}

/**
 * Telemetry, hardware capability, memory footprint, and automated experiment
 * runner for Milestone 5 performance & numerical evaluation.
 *
 * Imposes zero WebGL query or allocation overhead when idle (isRecording = false).
 */
export class PerformanceLogger {
  /**
   * @param {object} deps
   * @param {THREE.WebGLRenderer} deps.renderer
   * @param {object} deps.water
   * @param {object} deps.cameraManager
   * @param {object} [deps.boat=null]
   * @param {object} [deps.rain=null]
   * @param {object} [deps.weather=null]
   * @param {object} [deps.simState=null]
   */
  constructor({ renderer, water, cameraManager, boat = null, rain = null, weather = null, simState = null }) {
    this.renderer      = renderer;
    this.water         = water;
    this.cameraManager = cameraManager;
    this.boat          = boat;
    this.rain          = rain;
    this.weather       = weather;
    this.simState      = simState;

    const gl = renderer.getContext();
    this._gl = gl;
    this._timerExt = renderer.capabilities.isWebGL2
      ? gl.getExtension('EXT_disjoint_timer_query_webgl2')
      : null;

    this._rippleGpuTimer = new GpuTimerRing(gl, this._timerExt, 20);
    this._renderGpuTimer = new GpuTimerRing(gl, this._timerExt, 20);

    this.isRecording = false;
    this._lastRafMs = 0;
    this._frameInjector = null;

    this._frameIntervalSamples = [];
    this._cpuWorkSamples       = [];
    this._rippleCpuSamples     = [];
    this._renderCpuSamples     = [];
  }

  /**
   * Collects WebGL, browser, and exposed host hardware metadata.
   */
  getHardwareInfo() {
    const gl = this._gl;
    const extDbg = gl.getExtension('WEBGL_debug_renderer_info');
    return {
      userAgent: navigator.userAgent,
      platform: navigator.platform || null,
      hardwareConcurrency: navigator.hardwareConcurrency || null,
      deviceMemoryGB: navigator.deviceMemory ?? null,
      devicePixelRatio: window.devicePixelRatio,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
      webglVendor: extDbg ? gl.getParameter(extDbg.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR),
      webglRenderer: extDbg ? gl.getParameter(extDbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
      webglVersion: gl.getParameter(gl.VERSION),
      glslVersion: gl.getParameter(gl.SHADING_LANGUAGE_VERSION),
      maxTextureSize: gl.getParameter(gl.MAX_TEXTURE_SIZE),
      maxVertexTextureUnits: gl.getParameter(gl.MAX_VERTEX_TEXTURE_IMAGE_UNITS),
      hasDisjointTimerQueryWebGL2: Boolean(this._timerExt),
      hasPerformanceMemory: Boolean(performance.memory),
      gpuRippleFormat: this.water.rippleParams.solverType === 'GPU'
        ? this.water.getSolverFormatInfo()
        : 'FloatType/HalfFloatType (probe when GPU active)',
    };
  }

  /**
   * Computes deterministic byte allocations for active ocean geometry and ripple buffers,
   * plus Chrome JS heap snapshot if performance.memory is available.
   */
  getMemorySnapshot() {
    const seg = this.water.waterGeometry.segments;
    const vertCount = (seg + 1) * (seg + 1);
    const triCount  = seg * seg * 2;
    const idxBytesPerEntry = vertCount > 65535 ? 4 : 2;
    // PlaneGeometry holds position(3f) + normal(3f) + uv(2f) = 32 bytes/vertex
    const meshBytes = vertCount * 32 + triCount * 3 * idxBytesPerEntry;

    const N = this.water.rippleParams.gridSize;
    const cells = N * N;
    const isGpu = this.water.rippleParams.solverType === 'GPU';
    let rippleHostBytes = 0;
    let rippleGpuBytes  = 0;

    if (isGpu) {
      const isFloat32 = this.water._solver.textureType === THREE.FloatType;
      const bytesPerTexel = isFloat32 ? 16 : 8; // RGBA32F vs RGBA16F
      // 2 ping-pong WebGLRenderTargets
      rippleGpuBytes = 2 * cells * bytesPerTexel;
    } else {
      // _curr Float32 + _prev Float32 + RippleTexture Uint8 RGBA staging + DataTexture VRAM
      rippleHostBytes = cells * (4 + 4 + 4);
      rippleGpuBytes  = cells * 4;
    }

    const mem = performance.memory;
    return {
      meshSegments: seg,
      vertexCount: vertCount,
      triangleCount: triCount,
      meshGeometryMB: Number((meshBytes / 1048576).toFixed(4)),
      rippleGridSize: N,
      solverType: this.water.rippleParams.solverType,
      rippleHostKB: Number((rippleHostBytes / 1024).toFixed(2)),
      rippleGpuKB: Number((rippleGpuBytes / 1024).toFixed(2)),
      rippleTotalMB: Number(((rippleHostBytes + rippleGpuBytes) / 1048576).toFixed(4)),
      jsHeapUsedMB: mem ? Number((mem.usedJSHeapSize / 1048576).toFixed(2)) : null,
      jsHeapTotalMB: mem ? Number((mem.totalJSHeapSize / 1048576).toFixed(2)) : null,
    };
  }

  startRecording() {
    this._frameIntervalSamples.length = 0;
    this._cpuWorkSamples.length       = 0;
    this._rippleCpuSamples.length     = 0;
    this._renderCpuSamples.length     = 0;
    this._rippleGpuTimer.resetResults();
    this._renderGpuTimer.resetResults();
    this._lastRafMs = performance.now();
    this.isRecording = true;
  }

  _pollTimers() {
    if (!this._timerExt) return;
    const disjoint = this._gl.getParameter(this._timerExt.GPU_DISJOINT_EXT);
    this._rippleGpuTimer.poll(disjoint);
    this._renderGpuTimer.poll(disjoint);
  }

  stopRecording() {
    this.isRecording = false;
    this._pollTimers();
    return this.summarize();
  }

  onFrameBegin() {
    if (!this.isRecording) return;
    const now = performance.now();
    const interval = now - this._lastRafMs;
    this._lastRafMs = now;
    if (interval > 0 && interval < 500) {
      this._frameIntervalSamples.push(interval);
    }
    this._frameCpuStart = now;
    this._pollTimers();
  }

  runTimedInjector() {
    if (this._frameInjector) {
      this._frameInjector();
    }
  }

  runRippleTimed(fn) {
    if (!this.isRecording) {
      fn();
      return;
    }
    const useGpuQuery = this.water.rippleParams.solverType === 'GPU';
    const qStarted = useGpuQuery ? this._rippleGpuTimer.begin() : false;
    const t0 = performance.now();
    fn();
    const t1 = performance.now();
    if (qStarted) this._rippleGpuTimer.end();
    this._rippleCpuSamples.push(t1 - t0);
  }

  runRenderTimed(fn) {
    if (!this.isRecording) {
      fn();
      return;
    }
    const qStarted = this._renderGpuTimer.begin();
    const t0 = performance.now();
    fn();
    const t1 = performance.now();
    if (qStarted) this._renderGpuTimer.end();
    this._renderCpuSamples.push(t1 - t0);
  }

  onFrameEnd() {
    if (!this.isRecording) return;
    this._cpuWorkSamples.push(performance.now() - this._frameCpuStart);
  }

  summarize() {
    const frameStats = computeStats(this._frameIntervalSamples);
    const fpsSamples = this._frameIntervalSamples.map((ms) => 1000 / ms);
    const fpsStats   = computeStats(fpsSamples);
    const rippleCpu  = computeStats(this._rippleCpuSamples);
    const renderCpu  = computeStats(this._renderCpuSamples);
    const cpuWork    = computeStats(this._cpuWorkSamples);
    const rippleGpu  = computeStats(this._rippleGpuTimer.results);
    const renderGpu  = computeStats(this._renderGpuTimer.results);

    return {
      framesMeasured: frameStats.count,
      avgFps: frameStats.mean > 0 ? Number((1000 / frameStats.mean).toFixed(2)) : 0,
      fpsMeanOfFrames: Number(fpsStats.mean.toFixed(2)),
      fpsMin: Number(fpsStats.min.toFixed(2)),
      fpsMax: Number(fpsStats.max.toFixed(2)),
      frameTimeMs: {
        mean: Number(frameStats.mean.toFixed(3)),
        std: Number(frameStats.std.toFixed(3)),
        p95: Number(frameStats.p95.toFixed(3)),
      },
      cpuWorkMs: Number(cpuWork.mean.toFixed(3)),
      rippleCpuMs: {
        mean: Number(rippleCpu.mean.toFixed(3)),
        std: Number(rippleCpu.std.toFixed(3)),
        p95: Number(rippleCpu.p95.toFixed(3)),
      },
      rippleGpuMs: rippleGpu.count > 0 ? {
        count: rippleGpu.count,
        mean: Number(rippleGpu.mean.toFixed(3)),
        std: Number(rippleGpu.std.toFixed(3)),
        p95: Number(rippleGpu.p95.toFixed(3)),
      } : null,
      renderCpuDispatchMs: Number(renderCpu.mean.toFixed(3)),
      renderGpuMs: renderGpu.count > 0 ? {
        count: renderGpu.count,
        mean: Number(renderGpu.mean.toFixed(3)),
        std: Number(renderGpu.std.toFixed(3)),
        p95: Number(renderGpu.p95.toFixed(3)),
      } : null,
      memory: this.getMemorySnapshot(),
    };
  }

  /**
   * Waits for `frameCount` rendered animation frames cleanly via requestAnimationFrame.
   * @param {number} frameCount
   * @param {(() => void)} [onEachFrame]
   */
  waitFrames(frameCount, onEachFrame = null) {
    return new Promise((resolve) => {
      let remaining = frameCount;
      const step = () => {
        if (onEachFrame) onEachFrame();
        remaining--;
        if (remaining <= 0) resolve();
        else requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
  }

  /**
   * Runs one controlled trial: warmup frames followed by measured steady-state frames.
   */
  async runTrial({ warmupFrames = 20, measureFrames = 60, onBeforeFrame = null, onInTimedStep = null } = {}) {
    this._frameInjector = onInTimedStep;
    try {
      await this.waitFrames(warmupFrames, onBeforeFrame);
      this.startRecording();
      await this.waitFrames(measureFrames, onBeforeFrame);
      // Wait a few extra unrecorded frames so pending WebGL timer queries drain cleanly
      this.isRecording = false;
      await this.waitFrames(6, () => {
        this._pollTimers();
      });
      return this.summarize();
    } finally {
      this._frameInjector = null;
    }
  }

  /**
   * Captures current live scene/GUI state so Experiments A-E can restore it cleanly.
   */
  _saveSceneBaseline() {
    const camMode = this.cameraManager.mode;
    this.cameraManager.setMode('orbit');
    return {
      camMode,
      camPos: this.cameraManager.camera.position.clone(),
      camTarget: this.cameraManager.controls.target.clone(),
      boatEnabled: this.boat ? this.boat.params.enabled : false,
      rainEnabled: this.rain ? this.rain.params.enabled : false,
      rainIntensity: this.rain ? this.rain.params.intensity : 0,
      ripplesEnabled: this.water.rippleParams.enabled,
      solverType: this.water.rippleParams.solverType,
      gridSize: this.water.rippleParams.gridSize,
      damping: this.water.rippleParams.damping,
      physicsMode: this.water.rippleParams.physicsMode,
      segments: this.water.waterGeometry.segments,
      gerstnerEnabled: this.water.gerstnerWaves.globalParams.gerstnerEnabled,
      ampScale: this.water.gerstnerWaves.globalParams.amplitudeScale,
      steepScale: this.water.gerstnerWaves.globalParams.steepnessScale,
      speedScale: this.water.gerstnerWaves.globalParams.speedScale,
      stormIntensity: this.weather ? this.weather.params.stormIntensity : 0.25,
    };
  }

  _restoreSceneBaseline(b) {
    this.cameraManager.benchmarkLocked = false;
    this.cameraManager.camera.position.copy(b.camPos);
    this.cameraManager.controls.target.copy(b.camTarget);
    this.cameraManager.update();
    if (this.boat) this.boat.setEnabled(b.boatEnabled);
    if (this.rain) {
      this.rain.setEnabled(b.rainEnabled);
      this.rain.setIntensity(b.rainIntensity);
    }
    this.water.rippleParams.enabled = b.ripplesEnabled;
    this.water.setRippleSolver(b.solverType);
    this.water.setRippleGridSize(b.gridSize);
    this.water.rippleParams.damping = b.damping;
    this.water.setRipplePhysics(b.physicsMode);
    this.water.setSegments(b.segments);
    const gp = this.water.gerstnerWaves.globalParams;
    gp.gerstnerEnabled = b.gerstnerEnabled;
    gp.amplitudeScale  = b.ampScale;
    gp.steepnessScale  = b.steepScale;
    gp.speedScale      = b.speedScale;
    this.water.syncWaves();
    if (this.weather) {
      this.weather.setStormIntensity(b.stormIntensity, { refreshEnvMap: true });
    }
    this.cameraManager.setMode(b.camMode);
  }

  _prepareControlledViewport() {
    this.cameraManager.camera.position.set(28, 16, 42);
    this.cameraManager.controls.target.set(0, 0, 0);
    this.cameraManager.update();
    if (this.boat) this.boat.setEnabled(false);
    if (this.rain) this.rain.setEnabled(false);
  }

  /**
   * Executes controlled Experiments A, B, C, D, and E with `trials` repetitions each.
   * Deterministic deterministic impulse locations keep workloads comparable across trials.
   * @param {object} [options]
   * @param {number} [options.trials=3] Number of independent runs per condition (>= 3).
   */
  async runAllExperiments({ trials = 3, measureFrames = 60 } = {}) {
    if (this.cameraManager.benchmarkLocked) throw new Error('A benchmark is already running.');
    const baseline = this._saveSceneBaseline();
    const report = {
      timestamp: new Date().toISOString(),
      trialsPerCondition: trials,
      hardware: this.getHardwareInfo(),
      experiments: {},
    };

    this.cameraManager.benchmarkLocked = true;
    try {
      this.atmosphere?.suspend();
      this.water.setRipplePhysics('Legacy');
      report.ripplePhysics = 'Legacy';
      this._prepareControlledViewport();
      // ---- Experiment A: Sine vs Gerstner waves ----
      const expA = [];
      this.water.setSegments(256);
      this.water.rippleParams.enabled = false;
      this.water.clearRipples();
      const gp = this.water.gerstnerWaves.globalParams;
      gp.amplitudeScale = 1.0;
      gp.steepnessScale = 1.0;
      gp.speedScale     = 1.0;

      for (const segs of [256, 512]) {
        this.water.setSegments(segs);
        for (const gerstner of [false, true]) {
          gp.gerstnerEnabled = gerstner;
          this.water.syncWaves();
          const runs = [];
          for (let t = 0; t < trials; t++) {
            runs.push(await this.runTrial({ warmupFrames: 20, measureFrames }));
          }
          expA.push({
            model: gerstner ? 'Gerstner' : 'Sine',
            meshSegments: segs,
            runs,
            summary: PerformanceLogger._aggregateRuns(runs),
          });
        }
      }
      report.experiments.experimentA_WaveModels = expA;

      // ---- Experiment B: CPU vs GPU Ripple Solver (64, 128, 256, 512, 1024) ----
      const expB = [];
      this.water.setSegments(256);
      gp.gerstnerEnabled = true;
      gp.amplitudeScale  = 1.0;
      this.water.syncWaves();
      this.water.rippleParams.enabled = true;
      this.water.rippleParams.damping = 0.990;
      this.water.syncRippleParams();

      const stdSources4 = [[-30, -20], [25, -15], [-18, 28], [32, 24]];
      for (const gridSize of [64, 128, 256, 512, 1024]) {
        for (const solverType of ['CPU', 'GPU']) {
          this.water.setRippleSolver(solverType);
          this.water.setRippleGridSize(gridSize);
          const runs = [];
          // Use 60 measured frames for 1024 CPU if frame rate slows, else 90 frames
          const mFrames = (solverType === 'CPU' && gridSize === 1024) ? 25 : measureFrames;
          const wFrames = (solverType === 'CPU' && gridSize === 1024) ? 8 : 20;
          for (let t = 0; t < trials; t++) {
            this.water.clearRipples();
            runs.push(await this.runTrial({
              warmupFrames: wFrames,
              measureFrames: mFrames,
              onInTimedStep: () => {
                for (let k = 0; k < stdSources4.length; k++) {
                  this.water.addRippleAt(stdSources4[k][0], stdSources4[k][1], 0.35, 5.0);
                }
              },
            }));
          }
          expB.push({
            solverType,
            gridSize,
            runs,
            summary: PerformanceLogger._aggregateRuns(runs),
          });
        }
      }
      report.experiments.experimentB_CpuVsGpuGrid = expB;

      // ---- Experiment C: Mesh Resolution (64, 128, 256, 384, 512) ----
      const expC = [];
      this.water.setRippleSolver('GPU');
      this.water.setRippleGridSize(256);
      this.water.clearRipples();
      this.water.rippleParams.enabled = false;
      for (const segments of [64, 128, 256, 384, 512]) {
        this.water.setSegments(segments);
        const runs = [];
        for (let t = 0; t < trials; t++) {
          runs.push(await this.runTrial({ warmupFrames: 20, measureFrames }));
        }
        expC.push({
          meshSegments: segments,
          runs,
          summary: PerformanceLogger._aggregateRuns(runs),
        });
      }
      report.experiments.experimentC_MeshResolution = expC;

      // ---- Experiment D: Damping Lifetime & Stability (CPU & GPU analytical decay) ----
      this.water.setSegments(256);
      this.water.rippleParams.enabled = true;
      const expD = [];
      const dampingValues = [0.900, 0.950, 0.980, 0.990, 0.995, 0.999, 1.005];
      this.water.setRippleSolver('CPU');
      this.water.setRippleGridSize(256);

      for (const damping of dampingValues) {
        const trialsD = [];
        for (let t = 0; t < trials; t++) {
          const s = this.water._solver;
          s.damping = damping;
          s.clear();
          s.addImpulse(0.5, 0.5, 6.0, 0.80);
          const N = s.gridSize;
          const energy = (buf) => {
            let sum = 0;
            for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
            return sum;
          };
          const maxAbs = (buf) => {
            let m = 0;
            for (let i = 0; i < buf.length; i++) {
              const a = Math.abs(buf[i]);
              if (a > m) m = a;
            }
            return m;
          };
          const e0 = energy(s._curr);
          const h0 = maxAbs(s._curr);
          let stepsTo1PctEnergy = null;
          let stepsTo01PctEnergy = null;
          let finalPeak = h0;
          let finalEnergy = e0;
          let unstable = false;
          const maxSteps = 1200; // up to 20s @ 60Hz

          for (let step = 1; step <= maxSteps; step++) {
            s._solveStep();
            const e = energy(s._curr);
            const h = maxAbs(s._curr);
            finalEnergy = e;
            finalPeak   = h;
            if (!Number.isFinite(e) || h > 10.0) {
              unstable = true;
              break;
            }
            if (stepsTo1PctEnergy === null && e <= 0.01 * e0) {
              stepsTo1PctEnergy = step;
            }
            if (stepsTo01PctEnergy === null && e <= 0.001 * e0) {
              stepsTo01PctEnergy = step;
            }
          }
          trialsD.push({
            e0: Number(e0.toFixed(4)),
            h0: Number(h0.toFixed(4)),
            stepsTo1PctEnergy,
            secondsTo1PctEnergy: stepsTo1PctEnergy !== null ? Number((stepsTo1PctEnergy / 60).toFixed(3)) : null,
            stepsTo01PctEnergy,
            secondsTo01PctEnergy: stepsTo01PctEnergy !== null ? Number((stepsTo01PctEnergy / 60).toFixed(3)) : null,
            finalEnergy: Number.isFinite(finalEnergy) ? Number(finalEnergy.toExponential(4)) : 'Infinity',
            finalPeak: Number.isFinite(finalPeak) ? Number(finalPeak.toExponential(4)) : 'Infinity',
            unstable,
          });
        }
        expD.push({ damping, gridSize: 256, runs: trialsD, sampleRun: trialsD[0] });
      }
      report.experiments.experimentD_Damping = expD;

      // ---- Experiment E: Simultaneous Ripple Sources (1, 5, 10, 25, 50, 100) ----
      const expE = [];
      this.water.rippleParams.damping = 0.990;
      this.water.syncRippleParams();

      for (const sourceCount of [1, 5, 10, 25, 50, 100]) {
        // Deterministic spatial distribution inside [-80, 80]^2
        const coords = Array.from({ length: sourceCount }, (_, i) => {
          const angle = i * 2.399963229728653; // golden angle
          const r = 75 * Math.sqrt((i + 0.5) / sourceCount);
          return [r * Math.cos(angle), r * Math.sin(angle)];
        });

        for (const solverType of ['CPU', 'GPU']) {
          this.water.setRippleSolver(solverType);
          this.water.setRippleGridSize(256);
          const runs = [];
          for (let t = 0; t < trials; t++) {
            this.water.clearRipples();
            runs.push(await this.runTrial({
              warmupFrames: 18,
              measureFrames,
              onInTimedStep: () => {
                for (let k = 0; k < coords.length; k++) {
                  this.water.addRippleAt(coords[k][0], coords[k][1], 0.18, 4.0);
                }
              },
            }));
          }
          expE.push({
            solverType,
            gridSize: 256,
            sourceCount,
            runs,
            summary: PerformanceLogger._aggregateRuns(runs),
          });
        }
      }
      report.experiments.experimentE_RippleSources = expE;
    } finally {
      try { this._restoreSceneBaseline(baseline); } finally { this.atmosphere?.resume(); }
    }

    return report;
  }

  static _aggregateRuns(runs) {
    const fpsArr    = runs.map((r) => r.avgFps);
    const frameArr  = runs.map((r) => r.frameTimeMs.mean);
    const ripCpuArr = runs.map((r) => r.rippleCpuMs.mean);
    const ripGpuArr = runs.filter((r) => r.rippleGpuMs !== null).map((r) => r.rippleGpuMs.mean);
    const renGpuArr = runs.filter((r) => r.renderGpuMs !== null).map((r) => r.renderGpuMs.mean);
    const cpuWkArr  = runs.map((r) => r.cpuWorkMs);

    const fStats = computeStats(fpsArr);
    const tStats = computeStats(frameArr);
    const rcStats = computeStats(ripCpuArr);
    const rgStats = computeStats(ripGpuArr);
    const sgStats = computeStats(renGpuArr);
    const cwStats = computeStats(cpuWkArr);

    return {
      avgFps: Number(fStats.mean.toFixed(2)),
      fpsStd: Number(fStats.std.toFixed(2)),
      frameTimeMs: Number(tStats.mean.toFixed(3)),
      frameTimeStdMs: Number(tStats.std.toFixed(3)),
      cpuWorkMs: Number(cwStats.mean.toFixed(3)),
      rippleCpuMs: Number(rcStats.mean.toFixed(3)),
      rippleCpuStdMs: Number(rcStats.std.toFixed(3)),
      rippleGpuMs: rgStats.count > 0 ? Number(rgStats.mean.toFixed(4)) : null,
      rippleGpuStdMs: rgStats.count > 0 ? Number(rgStats.std.toFixed(4)) : null,
      renderGpuMs: sgStats.count > 0 ? Number(sgStats.mean.toFixed(3)) : null,
      renderGpuStdMs: sgStats.count > 0 ? Number(sgStats.std.toFixed(3)) : null,
      memory: runs[0]?.memory || null,
    };
  }

  dispose() {
    this._rippleGpuTimer.dispose();
    this._renderGpuTimer.dispose();
  }
}
