import * as THREE from 'three';

// Stylized underwater visualization, not a physical refraction/caustic solver.
export class UnderwaterView {
  constructor({ water, sceneManager, cameraManager }) {
    Object.assign(this,{water,sceneManager,cameraManager});
    this.active=false;
    this.color=new THREE.Color(0x17536a);
    this.uniforms=water.material.uniforms;
    this.uniforms.uUnderwater={value:0};
    this.uniforms.uUnderwaterColor={value:this.color};
    this.fogColor=new THREE.Color();
    this.originalSide=water.material.side;
    this.group=new THREE.Group(); this.group.name='Underwater visualization'; this.group.visible=false;
    this.dome=new THREE.Mesh(new THREE.SphereGeometry(135,24,16),new THREE.MeshBasicMaterial({color:this.color,side:THREE.BackSide,fog:false}));
    this.dome.frustumCulled=false; this.group.add(this.dome);
    this.floor=new THREE.Mesh(new THREE.PlaneGeometry(400,400),new THREE.ShaderMaterial({uniforms:{uTime:{value:0},uLight:{value:1},uFogColor:{value:this.color}},vertexShader:`varying vec3 vWorld; void main(){vec4 w=modelMatrix*vec4(position,1.0);vWorld=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,fragmentShader:`uniform float uTime;uniform float uLight;uniform vec3 uFogColor;varying vec3 vWorld;
      void main(){vec2 p=vWorld.xz;float wave=sin(p.x*.65+p.y*.25+uTime*.65)*sin(p.y*.8-p.x*.27-uTime*.55);float caustic=pow(1.0-abs(wave),12.0);float sand=.5+.25*sin(p.x*.32)*sin(p.y*.27);vec3 color=(mix(vec3(.045,.12,.12),vec3(.13,.21,.16),sand)+vec3(.07,.12,.10)*caustic)*uLight;float f=1.0-exp(-pow(length(cameraPosition-vWorld)*.047,2.0));gl_FragColor=vec4(mix(color,uFogColor,f),1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }`}));
    this.floor.rotation.x=-Math.PI/2;this.floor.position.y=-24;this.group.add(this.floor);
    sceneManager.add(this.group);
  }
  update(time){
    const active=this.cameraManager.mode==='underwater'&&!this.cameraManager.benchmarkLocked;
    const fog=this.sceneManager.scene.fog;
    if(active!==this.active){
      if(active){this.fogColor.copy(fog.color);this.fogDensity=fog.density;this.originalSide=this.water.material.side;this.water.material.side=THREE.DoubleSide;}
      else{fog.color.copy(this.fogColor);fog.density=this.fogDensity;this.water.material.side=this.originalSide;}
      this.active=active;this.group.visible=active;this.uniforms.uUnderwater.value=active?1:0;
      this.water.material.needsUpdate=true;
    }
    if(!active)return;
    const light=THREE.MathUtils.clamp(this.uniforms.uAmbientScale.value,.08,1);
    this.color.set(0x17536a).multiplyScalar(.25+.75*light);
    fog.color.copy(this.color);fog.density=.047;
    this.dome.material.color.copy(this.color);
    this.dome.position.copy(this.cameraManager.camera.position);
    this.floor.material.uniforms.uTime.value=time;
    this.floor.material.uniforms.uLight.value=light;
  }
  dispose(){if(this.active){const fog=this.sceneManager.scene.fog;fog.color.copy(this.fogColor);fog.density=this.fogDensity;this.water.material.side=this.originalSide;this.uniforms.uUnderwater.value=0;this.water.material.needsUpdate=true;}this.sceneManager.remove(this.group);for(const mesh of [this.dome,this.floor]){mesh.geometry.dispose();mesh.material.dispose();}}
}
