import * as THREE from 'three';

// Texture coordinates use texel centres, matching the water shader's linear filtering.
export function bilinear(n,u,v,read) {
  const x=Math.max(0,Math.min(n-1,u*n-.5)), y=Math.max(0,Math.min(n-1,v*n-.5));
  const i=Math.floor(x), j=Math.floor(y), i1=Math.min(n-1,i+1),j1=Math.min(n-1,j+1);
  const a=x-i,b=y-j;
  return (read(j*n+i)*(1-a)+read(j*n+i1)*a)*(1-b)+(read(j1*n+i)*(1-a)+read(j1*n+i1)*a)*b;
}
const clamp=THREE.MathUtils.clamp;
export class RippleSurfaceProbe {
  constructor(water,renderer,{resolution=128,rate=15}={}) {
    this.water=water;this.renderer=renderer;this.resolution=resolution;this.interval=1/rate;
    this.active=true;this.coupling=true;this.elapsed=this.interval;this.valid=false;this.source=null;this.sourceN=0;this.error='';
    this.bytes=new Uint8Array(resolution*resolution*4);this.grid=new Float32Array(resolution*resolution);
    this.target=null;this.scene=null;this.material=null;this.quad=null;
    this.out={position:new THREE.Vector3(),normal:new THREE.Vector3()};
    this.readCPU=i=>this.water._solver._curr[i];this.readGPU=i=>this.grid[i];
    this.floatingSurface={evaluateAt:(x,z,t,out)=>this.evaluateSurfaceAt(x,z,t,out,true)};
  }
  invalidate(){this.valid=false;this.elapsed=this.interval;this.error='';}
  setActive(active){if(this.active!==active){this.active=active;this.invalidate();}}
  _initGPU(){if(this.target)return;
    this.target=new THREE.WebGLRenderTarget(this.resolution,this.resolution,{type:THREE.UnsignedByteType,format:THREE.RGBAFormat,minFilter:THREE.NearestFilter,magFilter:THREE.NearestFilter,depthBuffer:false,stencilBuffer:false,generateMipmaps:false});
    this.scene=new THREE.Scene();this.camera=new THREE.OrthographicCamera(-1,1,1,-1,0,1);
    this.material=new THREE.ShaderMaterial({toneMapped:false,depthTest:false,depthWrite:false,blending:THREE.NoBlending,uniforms:{uTex:{value:null},uDecode:{value:new THREE.Vector2()}},
      vertexShader:'varying vec2 vUv; void main(){vUv=uv;gl_Position=vec4(position.xy,0.0,1.0);}',
      // 16-bit signed-height encoding into two RGBA8 channels, without colour transforms.
      fragmentShader:'varying vec2 vUv; uniform sampler2D uTex; uniform vec2 uDecode; void main(){float h=clamp((texture2D(uTex,vUv).r-uDecode.x)*uDecode.y,-1.0,1.0);float q=floor((h*0.5+0.5)*65535.0+0.5);float hi=floor(q/256.0);gl_FragColor=vec4(hi/255.0,(q-hi*256.0)/255.0,0.0,1.0);}' });
    this.quad=new THREE.Mesh(new THREE.PlaneGeometry(2,2),this.material);this.quad.frustumCulled=false;this.scene.add(this.quad);
  }
  refresh(dt){const s=this.water._solver;
    if(s!==this.source||s.gridSize!==this.sourceN){this.source=s;this.sourceN=s.gridSize;this.invalidate();}
    if(!this.active||!this.water.rippleParams.enabled){this.valid=false;return;}
    if(s._curr){this.valid=true;this.error='';return;}
    if(this.error)return;
    this.elapsed+=dt;if(this.valid&&this.elapsed<this.interval)return;this.elapsed=0;
    const r=this.renderer;const oldTarget=r.getRenderTarget(),oldAuto=r.autoClear;
    try{this._initGPU();const d=s.getDecodeParams();this.material.uniforms.uTex.value=s.getTexture();this.material.uniforms.uDecode.value.set(d.offset,d.scale);
      r.autoClear=false;r.setRenderTarget(this.target);r.render(this.scene,this.camera);this.bytes.fill(0);r.readRenderTargetPixels(this.target,0,0,this.resolution,this.resolution,this.bytes);
      if(this.bytes[3]!==255||this.bytes[this.bytes.length-1]!==255)throw new Error('Incomplete GPU snapshot readback');
      for(let i=0;i<this.grid.length;i++)this.grid[i]=(this.bytes[4*i]*256+this.bytes[4*i+1])/65535*2-1;
      this.valid=true;
    }catch(e){this.valid=false;this.error=String(e.message||e);console.warn('Ripple coupling GPU sampling unavailable:',e);}
    finally{r.setRenderTarget(oldTarget);r.autoClear=oldAuto;}
  }
  get available(){return this.active&&this.water.rippleParams.enabled&&this.valid&&this.source===this.water._solver&&this.sourceN===this.water._solver.gridSize;}
  height(x,z){if(!this.available||x< -100||x>100||z< -100||z>100)return 0;
    const u=clamp((x+100)/200,.001,.999),v=clamp((z+100)/200,.001,.999),s=this.water._solver;
    const h=s._curr?bilinear(s.gridSize,u,v,this.readCPU):bilinear(this.resolution,u,v,this.readGPU);
    return clamp(h,-1,1)*this.water.rippleParams.scale;
  }
  coupledHeight(x,z){return this.coupling?this.height(x,z):0;}
  // Evaluate Gerstner waves at world XZ via the same inverse mapping used by Boat.
  evaluateSurfaceAt(x,z,t,out=this.out,forObjects=false){let rx=x,rz=z;
    for(let i=0;i<2;i++){this.water.evaluateAt(rx,rz,t,out);rx+=x-out.position.x;rz+=z-out.position.z;}
    this.water.evaluateAt(rx,rz,t,out);out.position.x=x;out.position.z=z;
    if(!forObjects||this.coupling){out.position.y+=this.height(x,z);
      if(this.available&&Math.abs(x)<=100&&Math.abs(z)<=100){const e=1.5;const dx=(this.height(x+e,z)-this.height(x-e,z))/(2*e);const dz=(this.height(x,z+e)-this.height(x,z-e))/(2*e);out.normal.x-=dx*out.normal.y;out.normal.z-=dz*out.normal.y;out.normal.normalize();}}
    return out;
  }
  dispose(){this.target?.dispose();this.quad?.geometry.dispose();this.material?.dispose();}
}
