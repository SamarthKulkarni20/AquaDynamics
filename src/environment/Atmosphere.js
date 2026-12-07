import * as THREE from 'three';
const clamp=THREE.MathUtils.clamp, lerp=THREE.MathUtils.lerp;
const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t);};
export function solarState(hour){
  const h=((hour%24)+24)%24;
  const elev=62*Math.sin((h-6)*Math.PI/12);
  return {elevation:Math.max(1.5,elev),azimuth:90+(h-6)*15,night:1-smooth(-10,5,elev),warmth:1-smooth(3,25,Math.abs(elev))};
}
// Artistic lighting, not astronomical weather. Night dome is included in the sky-only cube capture.
export class Atmosphere {
  constructor({sky,water,weather,sceneManager,renderer,cameraManager}){
    Object.assign(this,{sky,water,weather,sceneManager,renderer,cameraManager});
    this.hour=9;this.mode='manual';this.suspended=false;this.elapsed=0;this.captureTimer=0;this.nextStrike=5;this.flash=0;this.strikeAge=0;
    this.moon=new THREE.Vector3(-.55,.60,-.58).normalize();this.tint=new THREE.Color();this.warm=new THREE.Color(0xffa15f);this.cool=new THREE.Color(0x91b5ed);
    this.nightDome=new THREE.Mesh(new THREE.SphereGeometry(1450,32,20),new THREE.ShaderMaterial({
      side:THREE.BackSide,transparent:true,depthWrite:false,uniforms:{uOpacity:{value:0},uCloud:{value:0},uMoon:{value:this.moon}},
      vertexShader:`varying vec3 vDirection; void main(){vDirection=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
      fragmentShader:`varying vec3 vDirection;uniform float uOpacity;uniform float uCloud;uniform vec3 uMoon;
      float hash(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);}
      void main(){vec3 d=normalize(vDirection);float up=max(d.y,0.0);vec3 c=mix(vec3(.020,.035,.075),vec3(.003,.009,.028),pow(up,.45));
      vec3 q=d*125.0;vec3 id=floor(q);float h=hash(id);float star=(1.0-smoothstep(.035,.14,length(fract(q)-.5)))*step(.94,h)*smoothstep(.04,.22,up);c+=vec3(.65,.78,1.0)*star*(1.0-uCloud)*.8;
      float m=max(dot(d,uMoon),0.0);float disc=smoothstep(.99955,.99972,m);c+=vec3(.72,.83,1.0)*(disc*2.0+pow(m,140.0)*.075)*(1.0-.85*uCloud);
      gl_FragColor=vec4(c,uOpacity);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }` }));
    this.nightDome.name='Night atmosphere';this.nightDome.layers.enable(1);this.nightDome.frustumCulled=false;this.nightDome.renderOrder=-1;this.nightDome.visible=false;sceneManager.add(this.nightDome);
    this.boltGeo=new THREE.BufferGeometry();this.boltPositions=new Float32Array(18*3);this.boltGeo.setAttribute('position',new THREE.BufferAttribute(this.boltPositions,3));
    this.bolt=new THREE.Line(this.boltGeo,new THREE.LineBasicMaterial({color:0xd0e4ff,transparent:true,opacity:0,depthWrite:false,fog:false,blending:THREE.AdditiveBlending}));this.bolt.frustumCulled=false;this.bolt.visible=false;sceneManager.add(this.bolt);
    this.light=new THREE.DirectionalLight(0xc3dbff,0);this.light.position.set(-60,100,-90);sceneManager.add(this.light);
    this.captureBase();
    weather.afterLighting=()=>{this.captureBase();if(!this.suspended&&this.mode!=='manual')this.apply(false);};
  }
  captureBase(){const {sunLight:s,hemisphereLight:h}=this.sceneManager,u=this.water.material.uniforms;this.base={sun:s.color.clone(),sunPower:s.intensity,hemi:h.color.clone(),ground:h.groundColor.clone(),hemiPower:h.intensity,waterSun:u.uSunColor.value.clone(),waterPower:u.uSunIntensity.value};}
  restoreLighting(){const b=this.base,{sunLight:s,hemisphereLight:h}=this.sceneManager,u=this.water.material.uniforms;s.color.copy(b.sun);s.intensity=b.sunPower;h.color.copy(b.hemi);h.groundColor.copy(b.ground);h.intensity=b.hemiPower;u.uSunColor.value.copy(b.waterSun);u.uSunIntensity.value=b.waterPower;u.uAmbientScale.value=1;this.nightDome.visible=false;}
  refresh(){this.water.setEnvironmentMap(this.sky.updateEnvironmentMap(this.renderer.instance,this.sceneManager.scene));}
  setDirection(elevation,azimuth){const d=this.sky.setSunPosition(elevation,azimuth);this.sceneManager.setSunDirection(d);this.water.setSunDirection(d);}
  setHour(hour){if(this.suspended||this.cameraManager.benchmarkLocked)return;this.hour=clamp(Number(hour),0,23.99);this.mode='fixed';this.apply(true);}
  setCycle(enabled){if(this.suspended||this.cameraManager.benchmarkLocked)return;if(enabled){this.mode='cycle';this.apply(true);}else if(this.mode==='cycle')this.mode='fixed';}
  manual(elevation,azimuth){this.mode='manual';this.restoreLighting();this.setDirection(elevation,azimuth);this.refresh();}
  apply(refresh=true){const st=solarState(this.hour),n=st.night,b=this.base,u=this.water.material.uniforms,{sunLight:s,hemisphereLight:h}=this.sceneManager;
    this.setDirection(st.elevation,st.azimuth);
    this.nightDome.visible=n>.001;this.nightDome.material.uniforms.uOpacity.value=n;this.nightDome.material.uniforms.uCloud.value=this.weather.params.stormIntensity*.9;
    // Preserve weather's daylight intensity; fade to a cool, low-light moon approximation.
    s.color.copy(b.sun).lerp(this.warm,st.warmth*(1-n)*.7).lerp(this.cool,n);s.intensity=b.sunPower*lerp(1,.055,n);
    h.color.copy(b.hemi).lerp(this.cool,n*.75);h.groundColor.copy(b.ground);h.intensity=b.hemiPower*lerp(1,.16,n);
    u.uSunColor.value.copy(s.color);u.uSunIntensity.value=b.waterPower*lerp(1,.085,n);u.uAmbientScale.value=lerp(1,.12,n);
    if(n>.55){this.sceneManager.setSunDirection(this.moon);this.water.setSunDirection(this.moon);}
    if(refresh)this.refresh();
  }
  strike(){const a=Math.random()*Math.PI*2, x=Math.sin(a)*145,z=Math.cos(a)*145;for(let i=0;i<18;i++){const p=i/17;this.boltPositions[i*3]=x+(i===0?0:(Math.random()-.5)*14);this.boltPositions[i*3+1]=105*(1-p);this.boltPositions[i*3+2]=z+(Math.random()-.5)*8;}this.boltGeo.attributes.position.needsUpdate=true;this.strikeAge=.001;this.nextStrike=4+Math.random()*7;}
  clearFlash(){this.flash=0;this.strikeAge=0;this.bolt.visible=false;this.light.intensity=0;this.water.material.uniforms.uLightning.value=0;}
  update(dt){if(this.suspended||this.cameraManager.benchmarkLocked||dt<=0)return;
    if(this.mode==='cycle'){this.hour=(this.hour+dt*.10)%24;this.captureTimer+=dt;if(this.captureTimer>=.85){this.captureTimer=0;this.apply(true);}}
    const storm=this.weather.params.stormIntensity;
    if(storm<.65){this.clearFlash();return;}
    this.nextStrike-=dt;if(this.nextStrike<=0&&this.strikeAge===0)this.strike();
    if(this.strikeAge>0){this.strikeAge+=dt;const t=this.strikeAge;this.flash=Math.max(Math.exp(-t*21),.65*Math.exp(-Math.abs(t-.19)*35));if(t>.48){this.clearFlash();return;}this.bolt.visible=true;this.bolt.material.opacity=this.flash;this.light.intensity=3.0*this.flash;this.water.material.uniforms.uLightning.value=this.flash;}
  }
  suspend(){this.suspended=true;this.clearFlash();this.sceneManager.remove(this.light);if(this.mode!=='manual'){this.restoreLighting();this.setDirection(16,160);this.refresh();}}
  resume(){this.suspended=false;this.sceneManager.add(this.light);if(this.mode!=='manual')this.apply(true);}
  dispose(){this.weather.afterLighting=null;this.clearFlash();for(const obj of [this.nightDome,this.bolt]){this.sceneManager.remove(obj);obj.geometry.dispose();obj.material.dispose();}this.sceneManager.remove(this.light);}
}
