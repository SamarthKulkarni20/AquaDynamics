import * as THREE from 'three';

// A visual, world-space foam history. No solver readback or extra water mesh.
// Samples spread laterally behind the vessel; this is not a Kelvin-wave solution.
export class WakeFoam {
  constructor(water) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.canvas.height = 512;
    this.ctx = this.canvas.getContext('2d', { alpha: false });
    this.ctx.fillStyle = '#000';
    this.ctx.fillRect(0, 0, 512, 512);
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.minFilter = THREE.LinearFilter;
    this.texture.magFilter = THREE.LinearFilter;
    this.texture.generateMipmaps = false;
    this.texture.colorSpace = THREE.NoColorSpace;
    this.uniforms = water.material.uniforms;
    this.uniforms.uWakeFoam = { value: this.texture };
    this.uniforms.uWakeActive = { value: 0 };
    this.samples = Array.from({length: 144}, () => ({x:0,z:0,rx:0,rz:0,time:0,speed:0,run:0}));
    this.start = 0; this.count = 0; this.run = 0;
    this.time = 0; this.timer = 0; this.moving = false;
    this.enabled = true;
  }
  clear() {
    this.start = 0; this.count = 0; this.moving = false; this.timer = 0;
    this.uniforms.uWakeActive.value = 0;
  }
  update(dt, boat) {
    if (dt <= 0) return;
    this.time += dt;
    this.timer += dt;
    while(this.count && this.time - this.samples[this.start].time >= 12) {
      this.start = (this.start + 1) % this.samples.length; this.count--;
    }
    const moving = this.enabled && boat.params.enabled && boat.params.wakeEnabled && Math.abs(boat.speed) > 0.55;
    if (!moving) this.moving = false;
    if (!this.enabled) { this.clear(); return; }
    if (this.timer < 0.1) return;
    this.timer %= 0.1;
    if (moving) {
      const sign = boat.speed >= 0 ? 1 : -1;
      const x = boat.position.x + Math.sin(boat.yaw) * 7.1 * sign;
      const z = boat.position.z + Math.cos(boat.yaw) * 7.1 * sign;
      const last = this.count ? this.samples[(this.start+this.count-1)%this.samples.length] : null;
      if (!this.moving || !last || Math.hypot(x-last.x,z-last.z)>4) this.run++;
      if (this.count === this.samples.length) { this.start=(this.start+1)%this.samples.length; this.count--; }
      const s=this.samples[(this.start+this.count++)%this.samples.length];
      s.x=x; s.z=z; s.rx=Math.cos(boat.yaw); s.rz=-Math.sin(boat.yaw); s.time=this.time; s.speed=Math.abs(boat.speed); s.run=this.run;
      this.moving=true;
    }
    this.draw();
  }
  draw() {
    const c=this.ctx, n=this.canvas.width, px=n/200;
    c.globalAlpha=1; c.globalCompositeOperation='source-over'; c.fillStyle='#000'; c.fillRect(0,0,n,n);
    c.globalCompositeOperation='lighter'; c.lineCap='round'; c.strokeStyle='#fff'; c.fillStyle='#fff';
    for(let i=0;i<this.count;i++) {
      const s=this.samples[(this.start+i)%this.samples.length];
      const age=this.time-s.time, fade=Math.max(0,1-age/12)**1.6;
      const strength=Math.min(1,s.speed/5);
      const width=1.05+age*Math.min(2.0,0.35+s.speed*0.35);
      const next=i+1<this.count?this.samples[(this.start+i+1)%this.samples.length]:null;
      const valid=next&&next.run===s.run;
      const nextAge=valid?this.time-next.time:0;
      const nextWidth=valid?1.05+nextAge*Math.min(2.0,0.35+next.speed*0.35):0;
      // Center turbulence and the two expanding wake arms. No join across a reset/teleport.
      for(let side=-1;side<=1;side++) {
        const x=(s.x+side*s.rx*width+100)*px;
        const y=(100-(s.z+side*s.rz*width))*px;
        c.globalAlpha=fade*strength*(side===0?0.24:0.48);
        c.lineWidth=px*(side===0?1.8+age*0.13:0.55+age*0.10);
        c.beginPath();
        if(valid){c.moveTo(x,y);c.lineTo((next.x+side*next.rx*nextWidth+100)*px,(100-next.z-side*next.rz*nextWidth)*px);c.stroke();}
        else {c.arc(x,y,c.lineWidth*.5,0,Math.PI*2);c.fill();}
      }
    }
    c.globalAlpha=1; c.globalCompositeOperation='source-over';
    this.uniforms.uWakeActive.value=this.count?1:0;
    this.texture.needsUpdate=true;
  }
  dispose() { this.clear(); this.texture.dispose(); }
}
