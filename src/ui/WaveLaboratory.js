// Live measurements, not synthetic data. All traces are sampled from the active solver.
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const colors=['#79e4df','#ffbf70'];
export class WaveLaboratory {
  constructor({hud,water,boat,probe,simState,cameraManager,lighthouse}){
    Object.assign(this,{hud,water,boat,probe,simState,cameraManager,lighthouse});
    this.open=false;this.selected=0;this.probes=[{x:-12,z:0},{x:12,z:0}];this.samples=[];this.recording=true;this.lastTime=-Infinity;this.lastConfig='';this.listeners=[];
    this.button=document.createElement('button');this.button.textContent='Wave Lab';this.button.title='Open live wave laboratory (L)';this.button.setAttribute('aria-pressed','false');
    hud.root.querySelector('.nav-actions').prepend(this.button);
    this.root=document.createElement('section');this.root.className='wave-lab nav-panel';this.root.hidden=true;this.root.setAttribute('aria-label','Wave laboratory');
    this.root.innerHTML=`<header><div><small>04 / EXPERIMENTAL TOOLS</small><h2>Wave laboratory</h2></div><button data-act="close">Close</button></header>
      <div class="lab-status" data-read="status" role="status">Waiting for samples</div>
      <div class="lab-grid"><div><h3>Local ripple elevation</h3><p>200 m × 200 m · N at top · blue: trough / amber: crest</p><canvas data-map width="256" height="256" aria-label="Ripple heatmap. Click to place selected probe."></canvas><div class="lab-buttons"><button data-act="a" aria-pressed="true">Place A</button><button data-act="b" aria-pressed="false">Place B</button><button data-act="follow">A beside yacht</button></div></div>
      <div><h3>Wave probes · ripple height (m)</h3><p>Live history · last 15 seconds</p><canvas data-graph width="520" height="215" aria-label="Time series of ripple heights at probe A and B"></canvas><div class="lab-probes"><span data-read="a"></span><span data-read="b"></span></div><p>Total elevation = Gerstner + ripple at probe position.</p></div></div>
      <div class="lab-buttons"><button data-act="pulse">Pulse at A</button><button data-act="double">Two sources</button><button data-act="boat">Splash beside yacht</button><button data-act="clear">Clear field</button></div>
      <div class="lab-buttons"><button data-act="coupling" aria-pressed="true">Ripple response: ON</button><button data-act="record" aria-pressed="true">Recording ON</button><button data-act="reset">Reset history</button><button data-act="csv">Export CSV</button></div>
      <p data-read="note">Ambient rain and wakes remain active; disable them in Advanced for isolated tests. CSV retains up to 10 minutes of sampled history.</p>`;
    hud.root.append(this.root);
    this.map=this.root.querySelector('[data-map]');this.graph=this.root.querySelector('[data-graph]');
    this.mapCtx=this.map.getContext('2d');this.graphCtx=this.graph.getContext('2d');
    this.heat=document.createElement('canvas');this.heat.width=this.heat.height=64;this.heatCtx=this.heat.getContext('2d');this.image=this.heatCtx.createImageData(64,64);
    this.read=Object.fromEntries([...this.root.querySelectorAll('[data-read]')].map(e=>[e.dataset.read,e]));
    this.actions=Object.fromEntries([...this.root.querySelectorAll('[data-act]')].map(e=>[e.dataset.act,e]));
    const on=(e,k,fn)=>{e.addEventListener(k,fn);this.listeners.push([e,k,fn]);};
    const act=(key,fn)=>on(this.actions[key],'click',()=>{if(!cameraManager.benchmarkLocked)fn();});
    on(this.button,'click',()=>this.toggle());act('close',()=>this.toggle(false));
    on(window,'keydown',e=>{if(e.code==='KeyL'&&!e.repeat&&!e.ctrlKey&&!e.altKey&&!e.metaKey&&!e.target?.closest?.('input,textarea,select,[contenteditable="true"]')&&!hud.hidden){e.preventDefault();this.toggle();}});
    act('a',()=>this.select(0));act('b',()=>this.select(1));
    on(this.map,'click',e=>{if(cameraManager.benchmarkLocked)return;const r=this.map.getBoundingClientRect();this.probes[this.selected]={x:clamp((e.clientX-r.left)/r.width*200-100,-100,100),z:clamp((e.clientY-r.top)/r.height*200-100,-100,100)};this.reset();this.draw();});
    const beside=()=>({x:clamp(boat.position.x+Math.cos(boat.yaw)*3,-96,96),z:clamp(boat.position.z-Math.sin(boat.yaw)*3,-96,96)});
    act('follow',()=>{this.probes[0]=beside();this.reset();this.draw();});
    const pulse=p=>{if(simState.paused||!water.rippleParams.enabled){this.read.note.textContent='Resume simulation and enable ripples before adding pulses.';return;}water.addRippleAt(p.x,p.z,water.rippleParams.impulseStrength,water.rippleParams.impulseRadius);};
    act('pulse',()=>pulse(this.probes[0]));act('double',()=>{pulse(this.probes[0]);pulse(this.probes[1]);});act('boat',()=>pulse(beside()));
    act('clear',()=>{water.clearRipples();probe.invalidate();this.reset();this.draw();});
    act('coupling',()=>{probe.coupling=!probe.coupling;this.actions.coupling.textContent=`Ripple response: ${probe.coupling?'ON':'OFF'}`;this.actions.coupling.setAttribute('aria-pressed',String(probe.coupling));});
    act('record',()=>{this.recording=!this.recording;this.actions.record.textContent=`Recording ${this.recording?'ON':'OFF'}`;this.actions.record.setAttribute('aria-pressed',String(this.recording));});
    act('reset',()=>{this.reset();this.draw();});act('csv',()=>this.exportCSV());
  }
  toggle(value=!this.open){if(this.cameraManager.benchmarkLocked)return;this.open=value;this.root.hidden=!value;this.button.setAttribute('aria-pressed',String(value));if(value)this.draw();}
  select(i){this.selected=i;this.actions.a.setAttribute('aria-pressed',String(i===0));this.actions.b.setAttribute('aria-pressed',String(i===1));}
  reset(){this.samples=[];this.latest=null;this.lastTime=-Infinity;}
  frame(){if(!this.open||this.hud.hidden||this.cameraManager.benchmarkLocked)return;
    const now=this.simState.simulationTime, rp=this.water.rippleParams;
    const config=`${rp.solverType}/${rp.gridSize}/${rp.physicsMode}/${rp.waveSpeed}/${rp.absorbing}/${rp.damping}`;if(config!==this.lastConfig){this.lastConfig=config;this.reset();}
    if(this.simState.paused||now-this.lastTime<0.1)return;this.lastTime=now;
    if(this.probe.available){const [a,b]=this.probes;const ah=this.probe.height(a.x,a.z),bh=this.probe.height(b.x,b.z);const at=this.probe.evaluateSurfaceAt(a.x,a.z,now).position.y,bt=this.probe.evaluateSurfaceAt(b.x,b.z,now).position.y;
      this.latest={t:now,ax:a.x,az:a.z,bx:b.x,bz:b.z,a:ah,b:bh,at,bt,solver:rp.solverType,grid:rp.gridSize,damping:rp.damping,scale:rp.scale,coupling:this.probe.coupling,physics:rp.physicsMode,waveSpeed:this.water.getRipplePhysicsInfo().speed,absorbing:this.water.getRipplePhysicsInfo().absorbing};
      if(this.recording){this.samples.push(this.latest);if(this.samples.length>6000)this.samples.shift();}
    }else this.latest=null;
    this.draw();
  }
  draw(){const p=this.probe,rp=this.water.rippleParams;
    this.read.status.textContent=p.error?`GPU sample unavailable: ${p.error}`:!rp.enabled?'Ripples disabled':p.available?`${rp.solverType} / ${rp.gridSize}² · ${rp.solverType==='GPU'?`128² sampled snapshot, up to ${Math.round(1/p.interval)} Hz`:'direct height-field samples'} · ${rp.physicsMode} · ${this.water.getRipplePhysicsInfo().speed.toFixed(1)} m/s · ${this.water.getRipplePhysicsInfo().absorbing?'absorbing':'reflective'} edges · ${this.samples.length} recorded`:'Waiting for ripple samples';
    for(let j=0;j<64;j++)for(let i=0;i<64;i++){const h=p.height((i+.5)/64*200-100,(j+.5)/64*200-100),v=clamp(Math.abs(h)/Math.max(.001,rp.scale),0,1),k=(j*64+i)*4;
      this.image.data[k]=Math.round(12+(h>=0?243:34)*v);this.image.data[k+1]=Math.round(29+(h>=0?139:106)*v);this.image.data[k+2]=Math.round(46+(h>=0?15:205)*v);this.image.data[k+3]=255;}
    this.heatCtx.putImageData(this.image,0,0);const ctx=this.mapCtx,w=this.map.width,h=this.map.height;ctx.imageSmoothingEnabled=true;ctx.drawImage(this.heat,0,0,w,h);
    const mark=(x,z,label,color)=>{const px=(x+100)/200*w,py=(z+100)/200*h;ctx.beginPath();ctx.arc(px,py,4,0,Math.PI*2);ctx.fillStyle=color;ctx.fill();ctx.strokeStyle='#051017';ctx.stroke();ctx.font='bold 11px system-ui';ctx.fillStyle=color;ctx.fillText(label,clamp(px+7,2,w-64),clamp(py-5,12,h-3));};
    if(this.boat.params.enabled)mark(this.boat.position.x,this.boat.position.z,'Yacht','#ffffff');if(this.lighthouse)mark(this.lighthouse.group.position.x,this.lighthouse.group.position.z,'Beacon','#ff7383');
    this.probes.forEach((q,i)=>mark(q.x,q.z,i?'B':'A',colors[i]));
    const g=this.graphCtx,gw=this.graph.width,gh=this.graph.height,left=49,right=gw-12,top=15,bottom=gh-29;
    g.fillStyle='#081c29';g.fillRect(0,0,gw,gh);const current=this.samples.at(-1)?.t??this.simState.simulationTime;const start=current-15,visible=this.samples.filter(s=>s.t>=start);
    const extent=Math.max(.10,...visible.map(s=>Math.max(Math.abs(s.a),Math.abs(s.b))));
    g.font='11px system-ui';g.textAlign='right';g.strokeStyle='#2b4859';g.fillStyle='#9bb2bf';
    for(let i=0;i<5;i++){const y=top+(bottom-top)*i/4;g.beginPath();g.moveTo(left,y);g.lineTo(right,y);g.stroke();g.fillText((extent*(1-i/2)).toFixed(2),left-6,y+4);}
    g.textAlign='center';for(let i=0;i<4;i++){const x=left+(right-left)*i/3;g.fillText(`${-15+i*5}s`,x,bottom+18);}
    ['a','b'].forEach((k,i)=>{g.beginPath();g.strokeStyle=colors[i];g.lineWidth=2;visible.forEach((s,j)=>{const x=left+(s.t-start)/15*(right-left),y=top+(.5-s[k]/(2*extent))*(bottom-top);j?g.lineTo(x,y):g.moveTo(x,y);});g.stroke();});
    const s=this.latest;this.probes.forEach((q,i)=>{const k=i?'b':'a';this.read[k].textContent=`${k.toUpperCase()} (${q.x.toFixed(1)}, ${q.z.toFixed(1)}) m · ${s&&p.available?`${s[k].toFixed(3)} m ripple / ${s[k+'t'].toFixed(3)} m total`:'—'}`;this.read[k].style.color=colors[i];});
  }
  exportCSV(){if(!this.samples.length){this.read.note.textContent='No recorded samples to export.';return;}const keys=['t','ax','az','bx','bz','a','b','at','bt','solver','grid','damping','scale','coupling','physics','waveSpeed','absorbing'];const header='time_s,probe_a_x_m,probe_a_z_m,probe_b_x_m,probe_b_z_m,ripple_a_m,ripple_b_m,total_a_m,total_b_m,solver,grid_size,damping,ripple_scale,coupling_enabled,physics_mode,wave_speed_m_s,absorbing_edges';const csv=[header,...this.samples.map(s=>keys.map(k=>s[k]).join(','))].join('\n');const url=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));const a=document.createElement('a');a.href=url;a.download='ocean-wave-probes.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
  dispose(){for(const [e,k,fn] of this.listeners)e.removeEventListener(k,fn);this.button.remove();this.root.remove();}
}
