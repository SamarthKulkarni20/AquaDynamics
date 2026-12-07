import * as THREE from 'three';
// Three small physical instrument screens; canvas textures updated at 5 Hz.
export class HelmDisplays {
  constructor(parent, positions) {
    this.screens = positions.map(([x,y,z]) => {
      const canvas = document.createElement('canvas'); canvas.width = 512; canvas.height = 224;
      const ctx = canvas.getContext('2d');
      const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace;
      const material = new THREE.MeshBasicMaterial({map:tex,toneMapped:false});
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(.58,.25375),material);
      mesh.position.set(x,y,z); parent.add(mesh);
      return {canvas,ctx,tex};
    });
    this.elapsed = 1;
  }
  update(dt,boat) {
    this.elapsed += dt; if (this.elapsed < .20) return; this.elapsed=0;
    const heading = ((Math.round(-boat.yaw*180/Math.PI)%360)+360)%360;
    const speed = (Math.abs(boat.speed)*1.94384449).toFixed(1);
    const pitch = (boat.pitch*180/Math.PI).toFixed(1), roll=(boat.roll*180/Math.PI).toFixed(1);
    const draw=(index,label,value,sub,warning=false)=>{
      const {ctx:c,tex}=this.screens[index]; c.fillStyle='#071821';c.fillRect(0,0,512,224);
      c.strokeStyle='#285262';c.lineWidth=3;c.strokeRect(8,8,496,208);
      c.fillStyle='#8faeb9';c.font='bold 25px Arial';c.fillText(label,24,44);
      c.fillStyle=warning?'#ffb36a':'#baf8ef';c.font='bold 79px Arial';c.fillText(value,24,139);
      c.fillStyle='#a7c1cb';c.font='27px Arial';c.fillText(sub,24,190);tex.needsUpdate=true;
    };
    draw(0,'VESSEL SPEED',speed+' kn',boat.speed < -.05?'ASTERN':boat.params.autopilot?'AUTOPILOT':'MANUAL');
    draw(1,'TRUE HEADING',String(heading).padStart(3,'0')+'°','N  /  E  /  S  /  W');
    draw(2,boat.collisionWarning?'COLLISION':'ATTITUDE',boat.collisionWarning?'STOP':pitch+'°',boat.collisionWarning?'Reverse or turn away':'ROLL '+roll+'°',!!boat.collisionWarning);
  }
  dispose(){for(const {tex} of this.screens)tex.dispose();}
}
