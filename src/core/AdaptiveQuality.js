// Rendering quality is deliberately independent of numerical wave settings.
export const QUALITY_LEVELS=Object.freeze([
  Object.freeze({name:'Performance',scale:.70,rate:6}),
  Object.freeze({name:'Balanced',scale:.85,rate:10}),
  Object.freeze({name:'High',scale:1,rate:15}),
]);
export class QualityPolicy {
  constructor(){this.level=2;this.mode='Auto';this.low=0;this.high=0;this.cooldown=0;}
  reset(){this.low=this.high=this.cooldown=0;}
  setMode(mode){if(!['Auto',...QUALITY_LEVELS.map(q=>q.name)].includes(mode))throw new Error('Invalid graphics quality');this.mode=mode;this.level=mode==='Auto'?2:QUALITY_LEVELS.findIndex(q=>q.name===mode);this.reset();}
  observe(fps,seconds){if(this.mode!=='Auto'||!Number.isFinite(fps)||seconds<=0)return false;
    this.cooldown=Math.max(0,this.cooldown-seconds);if(this.cooldown>0)return false;
    this.low=fps<45?this.low+seconds:0;this.high=fps>57?this.high+seconds:0;
    const before=this.level;if(this.low>=3&&this.level>0)this.level--;else if(this.high>=12&&this.level<2)this.level++;
    if(before!==this.level){this.low=this.high=0;this.cooldown=8;return true;}return false;
  }
}
export class AdaptiveQuality {
  constructor({renderer,rain,probe,cameraManager,simState,waveLab,container}){
    Object.assign(this,{renderer,rain,probe,cameraManager,simState,waveLab,container});this.policy=new QualityPolicy();this.last=null;this.frames=0;this.locked=false;this.rate=15;this.fps=null;this.apply();
  }
  get current(){return QUALITY_LEVELS[this.policy.level];}
  setMode(mode){if(this.cameraManager.benchmarkLocked)return;this.policy.setMode(mode);this.last=null;this.frames=0;this.apply();}
  apply(){const locked=this.cameraManager.benchmarkLocked;const base=Math.min(window.devicePixelRatio||1,2);const ratio=base*(locked?1:this.current.scale);const r=this.renderer.instance;
    if(Math.abs(r.getPixelRatio()-ratio)>1e-6){r.setPixelRatio(ratio);r.setSize(this.container.clientWidth,this.container.clientHeight);}
    this.rain.setPixelRatio(r.getPixelRatio());this.syncSampling();
  }
  syncSampling(){// Preserve the laboratory's 15 Hz GPU snapshot target, independent of quality.
    const rate=this.waveLab.open&&!this.waveLab.hud.hidden?15:this.current.rate;
    if(this.rate!==rate){this.rate=rate;this.probe.interval=1/rate;}
  }
  resize(){this.apply();}
  beforeFrame(){const locked=this.cameraManager.benchmarkLocked;if(locked!==this.locked){this.locked=locked;this.last=null;this.frames=0;this.policy.reset();this.apply();}if(!locked)this.syncSampling();}
  frame(now=performance.now()){
    if(this.locked||this.simState.paused||document.hidden){this.last=null;this.frames=0;this.policy.reset();return;}
    if(this.last===null){this.last=now;return;}this.frames++;const dt=(now-this.last)/1000;
    if(dt<1)return;const fps=this.frames/dt;this.last=now;this.frames=0;this.fps=fps;
    // A suspended browser tab is not evidence of sustained GPU load.
    if(dt>3){this.policy.reset();return;}if(this.policy.observe(fps,dt))this.apply();
  }
}
