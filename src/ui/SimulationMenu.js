import './simulation-menu.css';
const SCENARIOS=[
  {id:'explore',label:'Free exploration',sub:'01 / NAVIGATION',description:'Pilot the yacht past floating markers and the offshore lighthouse.',storm:0.25,hour:12,camera:'chase'},
  {id:'storm',label:'Storm navigation',sub:'02 / HEAVY WEATHER',description:'Take the helm in rain, rough waves and lightning. Avoid the lighthouse foundation.',storm:1,hour:17.5,camera:'cockpit'},
  {id:'lab',label:'Wave laboratory',sub:'03 / EXPERIMENT',description:'Calm conditions, a stationary yacht and live wave probes for controlled ripple experiments.',storm:0,hour:12,camera:'orbit'},
  {id:'cinema',label:'Cinematic cruise',sub:'04 / OBSERVATION',description:'Watch an automated yacht cruise at sunset with the interface hidden.',storm:.25,hour:17.5,camera:'cinematic'},
];
export class SimulationMenu {
  constructor(deps){Object.assign(this,deps);this.listeners=[];this.wasPaused=false;
    this.button=document.createElement('button');this.button.textContent='Modes';this.button.title='Simulation modes and graphics quality';this.hud.root.querySelector('.nav-actions').prepend(this.button);
    this.dialog=document.createElement('dialog');this.dialog.className='ocean-menu';this.dialog.setAttribute('aria-labelledby','ocean-menu-title');
    this.dialog.innerHTML=`<div class="om-inner"><header><div><p class="om-kicker">INTERACTIVE MARITIME SIMULATION</p><h1 id="ocean-menu-title">Ocean Dynamics <span>V2</span></h1><p>Choose an environment or return to your current simulation.</p></div><button data-menu="resume" autofocus>Resume</button></header><div class="om-grid">${SCENARIOS.map(s=>`<button class="om-scenario om-${s.id}" data-scenario="${s.id}"><small>${s.sub}</small><strong>${s.label}</strong><span>${s.description}</span><b>Enter simulation →</b></button>`).join('')}</div><div class="om-quality"><label>Graphics quality <select data-menu="quality"><option>Auto</option><option>High</option><option>Balanced</option><option>Performance</option></select></label><span data-menu="status" role="status"></span></div><p class="om-note">Starting a mode resets the yacht, ripples, wake trail and probe history. Solver, grid and ripple physics settings are preserved. Weather and vessel controls are set by the selected mode. WASD to drive · 1–6 cameras · L wave lab · H hide HUD.</p></div>`;
    this.container.append(this.dialog);this.select=this.dialog.querySelector('[data-menu="quality"]');this.status=this.dialog.querySelector('[data-menu="status"]');
    const on=(el,event,fn,opts)=>{el.addEventListener(event,fn,opts);this.listeners.push([el,event,fn,opts]);};
    on(this.button,'click',()=>this.open());on(this.dialog.querySelector('[data-menu="resume"]'),'click',()=>this.close());
    on(this.dialog,'cancel',e=>{e.preventDefault();this.close();});
    on(this.select,'change',()=>{this.quality.setMode(this.select.value);this.refresh();});
    for(const el of this.dialog.querySelectorAll('[data-scenario]'))on(el,'click',()=>this.start(el.dataset.scenario));
    on(window,'keydown',e=>{if(this.dialog.open){if(/^(Key[WASDCRHL]|Digit[1-6]|Arrow(Up|Down|Left|Right))$/.test(e.code)&&e.target?.tagName!=='SELECT'){e.preventDefault();e.stopImmediatePropagation();}}else if(e.code==='KeyM'&&!e.repeat&&!e.ctrlKey&&!e.altKey&&!e.metaKey&&!e.target?.closest?.('input,select,textarea,[contenteditable="true"]')){e.preventDefault();this.open();}},true);
  }
  setPaused(value){this.simState.paused=value;this.controls.uiState.paused=value;this.controls._refreshAllControllers();}
  refresh(){this.select.value=this.quality.policy.mode;const q=this.quality.current;this.status.textContent=`${q.name} · ${Math.round(q.scale*100)}% render scale · GPU sampling ${q.rate} Hz outside Wave Lab`;}
  open(){if(this.cameraManager.benchmarkLocked||this.dialog.open)return;this.wasPaused=this.simState.paused;this.clearInput?.();this.setPaused(true);this.hud.setAdvanced(false);this.refresh();this.dialog.showModal();}
  close(resumeOriginal=true){if(!this.dialog.open)return;this.dialog.close();if(resumeOriginal)this.setPaused(this.wasPaused);this.hud.refresh();}
  start(id){if(this.cameraManager.benchmarkLocked)return;const s=SCENARIOS.find(v=>v.id===id);if(!s)return;
    this.hud.setHidden(false);this.waveLab.toggle(false);this.boat.setEnabled(true);this.boat.reset();this.boat.params.autopilot=id==='cinema';
    this.boat.input.throttle=0;this.boat.input.steer=0;this.water.clearRipples();this.wakeFoam.clear();this.probe.invalidate();this.waveLab.reset();
    this.weather.setStormIntensity(s.storm);this.rain.setEnabled(id!=='lab');this.boat.params.wakeEnabled=id!=='lab';this.atmosphere.setHour(s.hour);this.cameraManager.setMode(s.camera);
    this.setPaused(false);this.close(false);
    if(id==='lab')this.waveLab.toggle(true);if(id==='cinema')this.hud.setHidden(true);
    this.hud.note('Mode: '+s.label);this.hud.refresh();
  }
  dispose(){if(this.dialog.open)this.dialog.close();for(const [el,event,fn,opts] of this.listeners)el.removeEventListener(event,fn,opts);this.button.remove();this.dialog.remove();}
}
