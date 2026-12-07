// M6.2: presentation only. Coordinates use +X east, -Z north.
const MODES = [['orbit','Orbit'],['cockpit','Cockpit'],['chase','Chase'],['aerial','Aerial'],['cinematic','Cinema'],['underwater','Dive']];
const PRESETS = [['Calm',0],['Breeze',0.25],['Choppy',0.5],['Storm',1]];
export function headingDegrees(yaw) { return ((-yaw * 180 / Math.PI) % 360 + 360) % 360; }
export function compassPoint(deg) { return ['N','NE','E','SE','S','SW','W','NW'][Math.round(deg / 45) % 8]; }
const signed = (v, n = 1) => `${v >= 0 ? '+' : ''}${v.toFixed(n)}`;

export class NavigationHUD {
  constructor({ container, cameraManager, boat, water, weather, controls, simState, atmosphere, stats }) {
    Object.assign(this, { container, cameraManager, boat, water, weather, controls, simState, atmosphere, stats });
    this.last = performance.now(); this.frames = 0; this.fps = null; this.hidden = false; this.locked = false;
    this.advanced = false; this.listeners = [];
    this.root = document.createElement('div'); this.root.className = 'nav-hud';
    this.root.innerHTML = `
      <header class="nav-top nav-panel">
        <div class="nav-brand"><span class="nav-logo" aria-hidden="true">≋</span><div><strong>OCEAN DYNAMICS</strong><small>MARITIME SIMULATION / V2</small></div></div>
        <div class="nav-status"><span class="nav-dot"></span><span data-read="status">LIVE</span><span class="nav-sep">/</span><span data-read="fps">— FPS</span><span class="nav-sep">/</span><span data-read="solver">—</span></div>
        <div class="nav-actions"><button data-act="pause">Pause</button><button data-act="advanced" aria-pressed="false">Advanced</button><button data-act="fullscreen">Fullscreen</button><button data-act="hide" title="Hide interface (H)">Hide HUD</button></div>
      </header>
      <section class="nav-telemetry nav-panel" aria-label="Vessel telemetry">
        <div class="nav-eyebrow">01 / VESSEL TELEMETRY</div><div class="nav-muted">14 M MOTOR YACHT</div>
        <div class="nav-speed"><span data-read="speed">0.0</span><small>kn</small></div>
        <div class="nav-muted" data-read="motion">—</div>
        <div class="nav-compass"><div class="nav-compass-face"><span class="north">N</span><span class="east">E</span><span class="south">S</span><span class="west">W</span><div class="nav-needle" data-read="needle"><i></i></div><span class="nav-compass-center"></span></div><div><div class="nav-eyebrow">HEADING</div><strong class="nav-heading" data-read="heading">—</strong><div class="nav-muted" data-read="bearing">—</div></div></div>
        <div class="nav-data"><div><small>PITCH</small><strong data-read="pitch">—</strong></div><div><small>ROLL</small><strong data-read="roll">—</strong></div><div><small>X / EAST</small><strong data-read="x">—</strong></div><div><small>Z / SOUTH</small><strong data-read="z">—</strong></div></div>
        <div class="nav-throttle"><div class="nav-line"><small>MANUAL INPUT</small><strong data-read="throttle">—</strong></div><div class="nav-track"><span data-read="throttlebar"></span></div></div>
        <div class="nav-button-grid"><button data-act="autopilot" aria-pressed="false">Autopilot</button><button data-act="reset">Reset boat</button></div>
        <div class="nav-muted nav-instructions">W/S: throttle · A/D: steer<br>Arrow keys also supported</div>
      </section>
      <section class="nav-environment nav-panel" aria-label="Environment controls">
        <div class="nav-eyebrow">02 / SEA STATE</div><div class="nav-line nav-weather-title"><strong data-read="weather">—</strong><span data-read="storm">—</span></div>
        <div class="nav-preset-grid">${PRESETS.map(([label,v])=>`<button data-preset="${v}" aria-pressed="false">${label}</button>`).join('')}</div>
        <label class="nav-range-label">Storm intensity<input data-act="storm" type="range" min="0" max="1" step="0.01" value="0.25"></label>
        <div class="nav-line"><small>RIPPLE GRID</small><strong data-read="grid">—</strong></div><div class="nav-button-grid"><button data-act="solver" title="Switch solver (clears ripples)">Switch solver</button><button data-act="clear">Clear ripples</button></div>
        <div class="nav-time"><div class="nav-line"><small>TIME OF DAY</small><strong data-read="clock">Manual</strong></div><div class="nav-preset-grid nav-time-presets"><button data-hour="6.5">Dawn</button><button data-hour="12">Noon</button><button data-hour="17.5">Sunset</button><button data-hour="22">Night</button></div><label class="nav-range-label">Hour<input data-act="hour" type="range" min="0" max="23.9" step="0.1" value="9"></label><button data-act="cycle" aria-pressed="false">Auto day/night</button></div><div class="nav-muted" data-read="note" role="status">Click water to create ripples.</div>
      </section>
      <footer class="nav-bottom nav-panel"><div class="nav-eyebrow">03 / CAMERA</div><div class="nav-cameras">${MODES.map(([mode,label],i)=>`<button data-mode="${mode}" aria-pressed="false"><kbd>${i+1}</kbd> ${label}</button>`).join('')}</div><div class="nav-muted" data-read="cameraHint">—</div></footer>`;
    this.restore = document.createElement('button'); this.restore.className = 'nav-restore'; this.restore.textContent = 'Show HUD (H)'; this.restore.hidden = true;
    container.append(this.root, this.restore);
    this.read = Object.fromEntries([...this.root.querySelectorAll('[data-read]')].map(el => [el.dataset.read,el]));
    this.actions = Object.fromEntries([...this.root.querySelectorAll('[data-act]')].map(el=>[el.dataset.act,el]));
    this.cameraButtons = [...this.root.querySelectorAll('[data-mode]')]; this.presets = [...this.root.querySelectorAll('[data-preset]')];
    this.controls.gui.domElement.classList.add('nav-advanced-gui');
    this.controls.gui.domElement.classList.add('nav-gui-hidden');
    this.stats.dom.classList.add('nav-legacy-stats');
    this.cameraManager.bar.classList.add('nav-legacy-camera');
    const on = (el,event,fn) => { el.addEventListener(event,fn); this.listeners.push([el,event,fn]); };
    const act = (name,fn) => on(this.actions[name],'click',()=>{if(!this.cameraManager.benchmarkLocked){fn();this.refresh();}});
    act('pause',()=>{simState.paused=!simState.paused;controls.uiState.paused=simState.paused;controls._refreshAllControllers();});
    act('advanced',()=>this.setAdvanced(!this.advanced));
    act('hide',()=>this.setHidden(true));
    act('fullscreen',()=>{ const promise=document.fullscreenElement ? document.exitFullscreen?.() : document.documentElement.requestFullscreen?.(); if(promise) promise.catch(()=>this.note('Fullscreen unavailable.')); else this.note('Fullscreen unavailable.'); });
    act('autopilot',()=>{boat.params.autopilot=!boat.params.autopilot;controls._refreshAllControllers();});
    act('reset',()=>boat.reset());
    this.timePresets=[...this.root.querySelectorAll('[data-hour]')];
    this.timePresets.forEach(el=>on(el,'click',()=>{if(!cameraManager.benchmarkLocked){atmosphere.setHour(Number(el.dataset.hour));this.refresh();}}));
    on(this.actions.hour,'change',()=>{if(!cameraManager.benchmarkLocked){atmosphere.setHour(Number(this.actions.hour.value));this.refresh();}});
    act('cycle',()=>atmosphere.setCycle(atmosphere.mode!=='cycle'));
    act('clear',()=>{water.clearRipples();this.note('Ripple field cleared.');});
    act('solver',()=>{try{water.setRippleSolver(water.rippleParams.solverType==='CPU'?'GPU':'CPU');controls._refreshAllControllers();this.note('Solver changed; ripple field reset.');}catch(e){this.note(`Solver switch failed: ${e.message}`);}});
    const setWeather = v=>{weather.setStormIntensity(v);controls._refreshAllControllers();this.refresh();};
    this.presets.forEach(el=>on(el,'click',()=>{if(!cameraManager.benchmarkLocked)setWeather(Number(el.dataset.preset));}));
    // Commit only on change: the sky cubemap capture is expensive on every input event.
    on(this.actions.storm,'input',()=>{this.read.storm.textContent=`${Math.round(Number(this.actions.storm.value)*100)}%`;});
    on(this.actions.storm,'change',()=>{if(!cameraManager.benchmarkLocked)setWeather(Number(this.actions.storm.value));});
    this.cameraButtons.forEach(el=>on(el,'click',()=>{if(!cameraManager.setMode(el.dataset.mode))this.note('Enable the boat in Advanced settings first.');this.refresh();}));
    on(this.restore,'click',()=>this.setHidden(false));
    on(window,'keydown',e=>{if(e.code==='KeyH'&&!e.repeat&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.target?.closest?.('input, textarea, select, [contenteditable="true"]')&&!cameraManager.benchmarkLocked){e.preventDefault();this.setHidden(!this.hidden);}});
    on(document,'fullscreenchange',()=>{this.actions.fullscreen.textContent=document.fullscreenElement?'Exit full':'Fullscreen';});
    this.refresh();
  }
  note(message){this.read.note.textContent=message;}
  setAdvanced(value){this.advanced=value;this.controls.gui.domElement.classList.toggle('nav-gui-hidden',!value||this.hidden);this.root.classList.toggle('nav-advanced-open',value);this.actions.advanced.setAttribute('aria-pressed',String(value));}
  setHidden(value){this.hidden=value;this.root.hidden=value;this.restore.hidden=!value;this.setAdvanced(this.advanced);}
  // Called after measured render. No new GPU reads; no DOM sampling during benchmark runs.
  frame(now=performance.now()){
    const locked=this.cameraManager.benchmarkLocked;
    if(locked!==this.locked){this.locked=locked;this.container.classList.toggle('nav-benchmark',locked);this.controls.gui.domElement.classList.toggle('nav-benchmark-gui',locked);this.last=now;this.frames=0;this.fps=null;}
    if(locked)return;
    this.frames++;
    const elapsed=now-this.last;
    if(elapsed>=300){this.fps=this.frames*1000/elapsed;this.last=now;this.frames=0;if(!this.hidden)this.refresh();}
  }
  refresh(){
    const {boat,water,weather,cameraManager,simState}=this;
    const enabled=boat.params.enabled;const deg=headingDegrees(boat.yaw);const h=Math.round(deg)%360;
    const set=(key,v)=>{const el=this.read[key];const s=String(v);if(el.textContent!==s)el.textContent=s;};
    set('status',simState.paused?'PAUSED':'LIVE');set('fps',this.fps===null?'— FPS':`${this.fps.toFixed(1)} FPS`);
    set('solver',water.rippleParams.enabled?`${water.rippleParams.solverType} RIPPLES`:'RIPPLES OFF');
    set('speed',enabled?(Math.abs(boat.speed)*1.94384449).toFixed(1):'—');
    set('motion',!enabled?'VESSEL DISABLED':boat.collisionWarning?'OBSTACLE — REVERSE / TURN':`${boat.speed < -0.05?'ASTERN':boat.speed>0.05?'AHEAD':'STOPPED'} / ${boat.params.autopilot?'AUTO':'MANUAL'}`);
    set('heading',enabled?`${String(h).padStart(3,'0')}°`:'—');set('bearing',enabled?compassPoint(deg):'—');
    this.read.needle.style.transform=`rotate(${deg}deg)`;this.read.needle.style.opacity=enabled?'1':'0';
    set('pitch',enabled?`${signed(boat.pitch*180/Math.PI)}°`:'—');set('roll',enabled?`${signed(boat.roll*180/Math.PI)}°`:'—');
    set('x',enabled?`${signed(boat.position.x)} m`:'—');set('z',enabled?`${signed(boat.position.z)} m`:'—');
    const manual=!boat.params.autopilot&&enabled; const throttle=manual?boat.input.throttle:0;
    set('throttle',!enabled?'OFF':manual?`${Math.round(throttle*100)}%`:'AUTO');
    this.read.throttlebar.style.width=`${Math.min(100,Math.abs(throttle)*100)}%`;
    this.read.throttlebar.classList.toggle('reverse',throttle<0);
    this.actions.autopilot.setAttribute('aria-pressed',String(boat.params.autopilot));
    this.actions.autopilot.disabled=!enabled;this.actions.reset.disabled=!enabled;
    this.actions.pause.textContent=simState.paused?'Resume':'Pause';this.actions.pause.setAttribute('aria-pressed',String(simState.paused));
    const t=weather.params.stormIntensity;set('weather',t<0.125?'Calm sea':t<0.375?'Breezy sea':t<0.625?'Choppy sea':t<0.875?'Heavy weather':'Storm');
    if(document.activeElement!==this.actions.storm){this.actions.storm.value=String(t);set('storm',`${Math.round(t*100)}%`);}
    this.presets.forEach(el=>el.setAttribute('aria-pressed',String(Math.abs(Number(el.dataset.preset)-t)<0.005)));
    const at=this.atmosphere;const mins=Math.floor(at.hour*60);set('clock',at.mode==='manual'?'Manual':`${String(Math.floor(mins/60)).padStart(2,'0')}:${String(mins%60).padStart(2,'0')}`);
    if(document.activeElement!==this.actions.hour)this.actions.hour.value=String(at.hour);
    this.actions.cycle.setAttribute('aria-pressed',String(at.mode==='cycle'));
    this.timePresets.forEach(el=>el.setAttribute('aria-pressed',String(at.mode==='fixed'&&Math.abs(Number(el.dataset.hour)-at.hour)<.06)));
    set('grid',`${water.rippleParams.gridSize} × ${water.rippleParams.gridSize}`);
    this.actions.solver.textContent=`Use ${water.rippleParams.solverType==='CPU'?'GPU':'CPU'}`;
    this.cameraButtons.forEach(el=>{el.setAttribute('aria-pressed',String(el.dataset.mode===cameraManager.mode));el.disabled=!enabled&&el.dataset.mode!=='orbit';});
    set('cameraHint',cameraManager.mode==='cockpit'?'Right-drag to look · R to recenter · H to hide':cameraManager.mode==='orbit'?'Drag to orbit · Scroll to zoom · Click water for ripples':cameraManager.mode==='underwater'?'Underwater follow view · 1 to surface · WASD to steer':'WASD to steer · C to cycle camera · H to hide');
  }
  dispose(){for(const [el,event,fn] of this.listeners)el.removeEventListener(event,fn);this.root.remove();this.restore.remove();this.controls.gui.domElement.classList.remove('nav-advanced-gui','nav-gui-hidden','nav-benchmark-gui');this.stats.dom.classList.remove('nav-legacy-stats');this.cameraManager.bar.classList.remove('nav-legacy-camera');this.container.classList.remove('nav-benchmark');}
}
