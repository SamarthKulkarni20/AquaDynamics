// Horizontal, one-way yacht/prop contacts. Same capsule as HullCollision.js.
// Floating objects retain their existing drift and wave sampling.
const HALF = 5.3, HULL = 2.45, GAP = 0.12;
const RADII = {buoyRed: 0.85, buoyGreen: 0.85, buoyYellow: 0.85, barrel: 0.85, crate: 0.78, drift: 1.35};
export function propRadius(type) { return RADII[type] ?? 1.35; }
function closest(x,z,boat) {
  const ux=Math.sin(boat.yaw), uz=Math.cos(boat.yaw);
  const t=Math.max(-HALF,Math.min(HALF,(x-boat.position.x)*ux+(z-boat.position.z)*uz));
  return {x:boat.position.x+t*ux,z:boat.position.z+t*uz};
}
export function resolveProp(x,z,radius,boat,obstacles=[]) {
  const p=closest(x,z,boat), dx=x-p.x,dz=z-p.z, d=Math.hypot(dx,dz), limit=HULL+radius+GAP;
  if(d>=limit-1e-8) return null;
  const valid=(a,b)=>{
    const q=closest(a,b,boat);
    return Math.hypot(a-q.x,b-q.z)>=limit-1e-8 &&
      Math.abs(a)<=100-radius && Math.abs(b)<=100-radius &&
      obstacles.every(o=>Math.hypot(a-o.x,b-o.z)>=o.radius+radius+GAP-1e-8);
  };
  const angle=d>1e-8?Math.atan2(dz,dx):Math.atan2(-Math.sin(boat.yaw),Math.cos(boat.yaw));
  const a=p.x+Math.cos(angle)*limit,b=p.z+Math.sin(angle)*limit;
  if(valid(a,b)) return {x:a,z:b};
  // If squeezed against the lighthouse, find the closest free point on the
  // expanded capsule. Include its straight sides and rounded ends.
  let best=null, cost=Infinity;
  const ux=Math.sin(boat.yaw),uz=Math.cos(boat.yaw);
  function consider(a,b){if(!valid(a,b))return;const c=(a-x)**2+(b-z)**2;if(c<cost){best={x:a,z:b};cost=c;}}
  for(let i=0;i<=32;i++){
    const t=-HALF+2*HALF*i/32;
    for(const side of [-1,1])consider(boat.position.x+ux*t+side*uz*limit,boat.position.z+uz*t-side*ux*limit);
  }
  for(const end of [-1,1])for(let i=0;i<64;i++){
    const th=i*Math.PI/32;
    consider(boat.position.x+end*HALF*ux+Math.cos(th)*limit,boat.position.z+end*HALF*uz+Math.sin(th)*limit);
  }
  // Last resort: search just outside the capsule if all boundary samples
  // are blocked. This is not a rigid-body impulse solver.
  if(!best)for(let step=1;step<=12&&!best;step++)for(let i=0;i<64;i++){
    const th=i*Math.PI/32, rr=limit+HALF+step;
    consider(boat.position.x+Math.cos(th)*rr,boat.position.z+Math.sin(th)*rr);
  }
  return best;
}
export function updateFloatingContacts(floating,boat,surface,dt,time) {
  floating.update(dt,surface,time);
  if(dt<=0||!floating.params.enabled||!boat.params.enabled) return 0;
  let contacts=0;
  for(const item of floating.items){
    const {x,z}=item.mesh.position;
    const correction=resolveProp(x,z,propRadius(item.type),boat,boat.obstacles);
    if(!correction)continue;
    // Shift the drift anchor, not merely the rendered mesh; otherwise the
    // original procedural position would restore the penetration next frame.
    item.baseX+=correction.x-x;
    item.baseZ+=correction.z-z;
    contacts++;
  }
  // Existing FloatingObjects.update is a deterministic time-based pose update.
  // Re-sample corrected positions so height, ripple slope and bobbing agree.
  if(contacts)floating.update(dt,surface,time);
  return contacts;
}
