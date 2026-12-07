import GUI from 'lil-gui';
import { createDefaultWaves } from '../water/GerstnerWaves.js';
import { createDefaultMaterialParams, createDefaultRippleParams } from '../water/Water.js';

export class Controls {
  constructor({ water, sky, sceneManager, renderer, simState, boat = null, rain = null, weather = null, perfLogger = null }) {
    this.water        = water;
    this.sky          = sky;
    this.sceneManager = sceneManager;
    this.renderer     = renderer;
    this.simState     = simState;
    this.boat         = boat;
    this.rain         = rain;
    this.weather      = weather;
    this.perfLogger   = perfLogger;

    this.gui = new GUI({ title: 'Ocean Simulation Controls', width: 310 });

    this.uiState = {
      paused:       false,
      wireframe:    false,
      showNormals:  false,
      segments:     water.waterGeometry.segments,
      sunElevation: 16,
      sunAzimuth:   160,
    };

    if (this.weather) {
      this._buildWeatherFolder();
    }
    this._buildSimulationFolder();
    this._buildRippleFolder();
    if (this.boat) {
      this._buildBoatFolder();
    }
    if (this.rain) {
      this._buildRainFolder();
    }
    this._buildWaterRenderingFolder();
    this._buildGlobalWaveFolder();
    this._buildIndividualWaveFolders();
    this._buildEnvironmentFolder();
    if (this.perfLogger) {
      this._buildBenchmarkFolder();
    }
  }

  _buildWeatherFolder() {
    const wp = this.weather.params;
    const f  = this.gui.addFolder('Weather / Storm');

    f.add(wp, 'stormIntensity', 0.0, 1.0, 0.01)
      .name('Storm Intensity')
      .onChange(v => {
        this.weather.setStormIntensity(v);
        this._refreshAllControllers();
      });

    f.add({
      resetCalm: () => {
        this.weather.setStormIntensity(0.25);
        this._refreshAllControllers();
      }
    }, 'resetCalm').name('Reset Breeze (0.25)');
  }

  _buildSimulationFolder() {
    const f = this.gui.addFolder('Simulation');

    f.add(this.uiState, 'paused').name('Pause Time')
      .onChange(v => { this.simState.paused = v; });

    f.add({ resetTime: () => { this.simState.simulationTime = 0; } }, 'resetTime')
      .name('Reset Time');

    f.add(this.uiState, 'wireframe').name('Wireframe')
      .onChange(v => this.water.setWireframe(v));

    f.add(this.uiState, 'showNormals').name('Show Analytic Normals')
      .onChange(v => this.water.setShowNormals(v));

    f.add(this.uiState, 'segments', [64, 128, 256, 384, 512]).name('Mesh Resolution')
      .onChange(v => this.water.setSegments(Number(v)));
  }

  _buildRippleFolder() {
    const rp   = this.water.rippleParams;
    const sync = () => this.water.syncRippleParams();
    const f    = this.gui.addFolder('Ripple Simulation');

    // Switching solvers initializes a clean zero state without GPU readback stalls.
    f.add(rp, 'solverType', ['CPU', 'GPU'])
      .name('Solver Type')
      .onChange(v => this.water.setRippleSolver(v));

    f.add(rp, 'enabled').name('Enable Ripples');
    f.add(rp, 'physicsMode', ['Physical', 'Legacy']).name('Wave physics').onChange(v => this.water.setRipplePhysics(v));
    f.add(rp, 'waveSpeed', 2, 8, 0.5).name('Wave speed (m/s)').onFinishChange(() => {sync();this.water.clearRipples();});
    f.add(rp, 'absorbing').name('Absorbing edges').onChange(() => {sync();this.water.clearRipples();});

    f.add(rp, 'damping', 0.900, 0.999, 0.001).name('Damping').onChange(sync);
    f.add(rp, 'impulseRadius', 1, 20, 0.5).name('Radius (256-grid px)');
    f.add(rp, 'impulseStrength', 0.05, 2.0, 0.05).name('Drop Strength');
    f.add(rp, 'scale', 0.0, 2.0, 0.05).name('Height Scale').onChange(sync);
    f.add(rp, 'normalStrength', 0.0, 6.0, 0.1).name('Normal Strength').onChange(sync);

    f.add(rp, 'gridSize', [64, 128, 256, 512, 1024])
      .name('Grid Size')
      .onChange(v => this.water.setRippleGridSize(Number(v)));

    f.add({ clearRipples: () => this.water.clearRipples() }, 'clearRipples')
      .name('Clear Ripples');

    // Debug: colour-maps the ripple DataTexture onto the water surface
    // so you can confirm the CPU solver and GPU upload are both working.
    // uShowNormals > 1.5 triggers the ripple debug branch in the fragment shader.
    const rippleDebugState = { showRippleTexture: false };
    f.add(rippleDebugState, 'showRippleTexture').name('Debug: Show Ripple Tex')
      .onChange(v => {
        this.water.material.uniforms.uShowNormals.value = v ? 2.0 : 0.0;
      });
  }

  _buildBoatFolder() {
    const bp = this.boat.params;
    const f  = this.gui.addFolder('Boat & Wakes (WASD)');

    f.add(bp, 'enabled').name('Show Boat')
      .onChange(v => this.boat.setEnabled(v));
    f.add(bp, 'autopilot').name('Autopilot Patrol');
    f.add(bp, 'autopilotSpeed', 0.0, 10.0, 0.25).name('Cruise Speed (m/s)');
    f.add(bp, 'maxSpeed', 2.0, 14.0, 0.5).name('Max Speed (m/s)');
    f.add(bp, 'heaveStiffness', 1.0, 12.0, 0.5).name('Heave Damping');
    f.add(bp, 'tiltStiffness', 1.0, 12.0, 0.5).name('Pitch/Roll Smooth');
    f.add(bp, 'wakeEnabled').name('Enable Wake');
    f.add(bp, 'wakeStrength', 0.0, 1.5, 0.05).name('Wake Strength');
    f.add(bp, 'wakeFrequency', 1.0, 25.0, 1.0).name('Wake Freq (Hz)');
    f.add({ resetBoat: () => this.boat.reset() }, 'resetBoat')
      .name('Reset Boat Position');
  }

  _buildRainFolder() {
    const rp = this.rain.params;
    const f  = this.gui.addFolder('Rain & Impacts');

    f.add(rp, 'enabled').name('Enable Rain')
      .onChange(v => this.rain.setEnabled(v));
    f.add(rp, 'intensity', 0.0, 1.0, 0.02).name('Rain Intensity')
      .onChange(v => this.rain.setIntensity(v));
    f.add(rp, 'impactStrength', 0.0, 0.8, 0.02).name('Impact Strength');
    f.add(rp, 'maxImpulsesPerFrame', 1, 24, 1).name('Max Impacts/Frame');
  }

  _buildWaterRenderingFolder() {
    const mp   = this.water.materialParams;
    const sync = () => this.water.syncMaterialParams();
    const f    = this.gui.addFolder('Water Rendering');

    f.addColor(mp, 'deepColor'   ).name('Deep Water Color'  ).onChange(sync);
    f.addColor(mp, 'shallowColor').name('Crest Water Color'  ).onChange(sync);
    f.addColor(mp, 'scatterColor').name('Subsurface Tint'    ).onChange(sync);

    f.add(mp, 'fresnelBias',         0.0, 0.2,  0.005).name('Fresnel F0'         ).onChange(sync);
    f.add(mp, 'fresnelPower',        1.0, 8.0,  0.1  ).name('Fresnel Power'       ).onChange(sync);
    f.add(mp, 'reflectionStrength',  0.0, 2.0,  0.05 ).name('Sky Reflection'      ).onChange(sync);
    f.add(mp, 'roughness',           0.01,0.4,  0.005).name('Sun Roughness'       ).onChange(sync);
    f.add(mp, 'specularStrength',    0.0, 3.0,  0.05 ).name('Specular Strength'   ).onChange(sync);
    f.add(mp, 'scatterStrength',     0.0, 1.5,  0.05 ).name('Subsurface Scatter'  ).onChange(sync);
    f.add(mp, 'detailNormalStrength',0.0, 0.5,  0.01 ).name('Micro-Wave Detail'   ).onChange(sync);
    f.add(mp, 'foamThreshold',       0.1, 1.4,  0.02 ).name('Foam Threshold'      ).onChange(sync);
    f.add(mp, 'foamIntensity',       0.0, 1.5,  0.05 ).name('Foam Intensity'      ).onChange(sync);

    f.add({
      resetMaterial: () => {
        Object.assign(mp, createDefaultMaterialParams());
        this.water.syncMaterialParams();
        this._refreshAllControllers();
      }
    }, 'resetMaterial').name('Reset Water Material');

    f.close();
  }

  _buildGlobalWaveFolder() {
    const gw   = this.water.gerstnerWaves;
    const gp   = gw.globalParams;
    const sync = () => this.water.syncWaves();
    const f    = this.gui.addFolder('Global Wave Controls');

    f.add(gp, 'gerstnerEnabled').name('Gerstner Mode (vs Sine)').onChange(sync);
    f.add(gp, 'amplitudeScale', 0.0, 2.5, 0.05).name('Amplitude Scale').onChange(sync);
    f.add(gp, 'steepnessScale', 0.0, 1.5, 0.05).name('Steepness Scale').onChange(sync);
    f.add(gp, 'speedScale',     0.0, 2.5, 0.05).name('Speed Scale'    ).onChange(sync);

    f.add({
      resetWaves: () => {
        const defs = createDefaultWaves();
        gp.amplitudeScale = 1.0; gp.steepnessScale = 1.0;
        gp.speedScale     = 1.0; gp.gerstnerEnabled = true;
        gw.waves.forEach((w, i) => Object.assign(w, defs[i]));
        this.water.syncWaves();
        this._refreshAllControllers();
      }
    }, 'resetWaves').name('Reset Default Spectrum');

    f.close();
  }

  _buildIndividualWaveFolders() {
    const gw   = this.water.gerstnerWaves;
    const sync = () => this.water.syncWaves();
    const container = this.gui.addFolder('Gerstner Wave Components');

    gw.waves.forEach(wave => {
      const sub = container.addFolder(wave.name);
      sub.add(wave, 'enabled'    ).name('Enabled'          ).onChange(sync);
      sub.add(wave, 'amplitude',  0.0, 3.0, 0.02).name('Amplitude (m)'   ).onChange(sync);
      sub.add(wave, 'wavelength', 3.0, 80., 0.5 ).name('Wavelength (m)'  ).onChange(sync);
      sub.add(wave, 'steepness', 0.0, 1.0, 0.02 ).name('Steepness'       ).onChange(sync);
      sub.add(wave, 'directionDeg',-180,180,1    ).name('Direction (\xb0)').onChange(sync);
      sub.add(wave, 'speed',      0.0, 2.5, 0.05).name('Speed Multiplier').onChange(sync);
      sub.close();
    });

    container.close();
  }

  _buildEnvironmentFolder() {
    const f = this.gui.addFolder('Environment');
    const updateSun = () => {
      if (this.atmosphere) { this.atmosphere.manual(this.uiState.sunElevation, this.uiState.sunAzimuth); return; }
      const dir = this.sky.setSunPosition(this.uiState.sunElevation, this.uiState.sunAzimuth);
      this.sceneManager.setSunDirection(dir);
      this.water.setSunDirection(dir);
      const envMap = this.sky.updateEnvironmentMap(this.renderer.instance, this.sceneManager.scene);
      this.water.setEnvironmentMap(envMap);
    };
    f.add(this.uiState, 'sunElevation', 1, 75, 0.5).name('Sun Elevation (\xb0)').onChange(updateSun);
    f.add(this.uiState, 'sunAzimuth', -180, 180, 1).name('Sun Azimuth (\xb0)'  ).onChange(updateSun);
  }

  _buildBenchmarkFolder() {
    const f = this.gui.addFolder('Research Benchmarks');
    const state = { status: 'Idle' };
    const statusCtrl = f.add(state, 'status').name('Status').disable();

    f.add({
      runSuite: async () => {
        if (state.status.startsWith('Running')) return;
        state.status = 'Running A-E (3 trials)...';
        statusCtrl.updateDisplay();
        try {
          const report = await this.perfLogger.runAllExperiments({ trials: 3 });
          const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = 'ocean_benchmark_results.json';
          a.click();
          URL.revokeObjectURL(url);
          state.status = 'Done (JSON downloaded)';
        } catch (err) {
          state.status = 'Error: ' + err.message;
        }
        statusCtrl.updateDisplay();
        this._refreshAllControllers();
      }
    }, 'runSuite').name('Run All Experiments (JSON)');

    f.close();
  }

  _refreshAllControllers() {
    this.gui.controllersRecursive().forEach(c => c.updateDisplay());
  }

  dispose() { this.gui.destroy(); }
}

// re-export for Controls.js convenience
export { createDefaultWaves } from '../water/GerstnerWaves.js';
