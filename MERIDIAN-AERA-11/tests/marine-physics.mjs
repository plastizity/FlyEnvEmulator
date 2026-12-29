// MERIDIAN V5 civil craft game regression. No real vessel replicated.
import assert from 'node:assert/strict';
import {Vector3 as V} from '../vendor/three.module.min.js';
import {MarineState,MARINE_PROFILES as P} from '../marine-physics.js';
import {findOceanSpawn,oceanDepth} from '../ocean-floor.js';
import {R} from '../terrain.js';
const K=1852/3600;
let checks=0;function check(b,s){assert.ok(b,s);checks++;}function close(x,y,eps,s){check(Math.abs(x-y)<=eps,s+': '+x+' / '+y)}
const stable=state=>[state.q.length(),state.depth,state.speed,state.heading,state.pitchAngle,state.bank,...state.pos.toArray(),...state.vel.toArray()].every(Number.isFinite);
const fwd=new V(0,0,-1),star=new V(1,0,0),deck=new V(0,1,0),p0=new V(1,0,0);
const run=(s,t,input,h=1/30)=>{for(let i=0;i<Math.round(t/h);i++)s.step(h,input);return s;};
const sea=findOceanSpawn(),base=120,flat=()=>base;
assert.deepEqual(Object.keys(P),['speedboat','yacht','sub','lun','seashadow','zumwalt','earthrace','tug','foil','outrigger','reefpod','bathyscaphe','mantis']);
const result=[];
for(const id of Object.keys(P)){
 const profile=P[id],marine=new MarineState(id),h0=marine.altitude;
 check(marine.profile===P[id]&&stable(marine),'default constructor '+id);
 check(oceanDepth(marine.pos.clone().normalize())>profile.clearance,'real spawn navigable '+id);
 check(marine.marine===true&&!marine.crashed&&!marine.grounded&&!marine.stalled,'new craft is active '+id);
 close(marine.pos.length()-R,h0,2e-8,'signed spawn altitude '+id);
 close(marine.speed/K,profile.cruiseKts,1e-8,'cruise reset '+id);
 const f=new MarineState(id,flat).reset(p0,0,h0),start=f.pos.clone(),v0=f.speed;
 run(f,55,{throttleUp:true});check(f.speed>v0&&f.speed<=profile.maxSpeedKts*K+.001,'game speed cap '+id);
 close(f.speed/K,profile.maxSpeedKts,.025,'accelerated maximum '+id);
 close(f.pos.length(),R+f.altitude,2e-8,'motion follows instantaneous hull radius '+id);if(profile.kind==='submersible')close(f.altitude,h0,1e-9,'deep datum unchanged');else close(f.depth,0,1e-9,'surface datum unchanged');
 check(f.lat>0&&Math.abs(f.lon)<1e-7&&start.distanceTo(f.pos)>10,'north travel in ECEF '+id);
 const high=f.speed;run(f,5,{brake:true});check(f.speed<high*.005,'brake '+id);
 run(f,4,{roll:1});check(f.heading>5&&f.heading<160,'right steer at low speed '+id);
 close(f.q.length(),1,1e-12,'proper unit quaternion '+id);
 const up=f.pos.clone().normalize(),bow=fwd.clone().applyQuaternion(f.q),side=star.clone().applyQuaternion(f.q),roof=deck.clone().applyQuaternion(f.q);
 close(side.dot(bow),0,1e-12,'orthogonal local frame '+id);check(roof.dot(up)>.95,'upright '+id);
 close(f.vel.length(),f.kinematicSpeed,1e-8,'inertial speed includes heave '+id);
 f.step(0,{brake:true});check(stable(f),'zero dt '+id);
 result.push([id,+(high/K).toFixed(2),+(f.heading).toFixed(2),h0]);
}
// Two identical fixed-step controls must produce identical motion. Different
// supported step intervals must not turn a boat into a different trajectory.
for(const id of Object.keys(P)){
 const a=new MarineState(id,flat).reset(p0,90,P[id].spawnAltitude);
 const b=new MarineState(id,flat).reset(p0,90,P[id].spawnAltitude);
 const c=new MarineState(id,flat).reset(p0,90,P[id].spawnAltitude);
 const commands=[{throttleUp:true},{roll:-.2},{yaw:.4,pitch:-1},{pitch:1,brake:true},{}];
 for(const inp of commands){run(a,2,inp);run(b,2,inp);run(c,2,inp,1/60);}
 check(a.pos.equals(b.pos)&&a.q.equals(b.q)&&a.vel.equals(b.vel),'identical replay '+id);
 check(a.pos.distanceTo(c.pos)<1.2,'30/60 Hz trajectory closeness '+id);
}
// Shallow water: descend to a fixed floor, hold and rise back to the sea level.
const poolDepth=18,sub=new MarineState('sub',()=>poolDepth).reset(p0,90,-8);
run(sub,15,{pitch:-1});close(sub.depth,poolDepth-P.sub.clearance,1e-7,'keel respects sea floor');check(sub.atFloor&&sub.submerged&&!sub.onSurface,'floor event');
close(sub.verticalSpeed,0,1e-8,'no continued dive through floor');
run(sub,18,{pitch:1});close(sub.depth,0,1e-8,'cannot climb above sea');check(sub.onSurface&&!sub.submerged&&!sub.atFloor,'at surface');
const d=new MarineState('sub',()=>500).reset(p0,12,-800);close(d.depth,P.sub.maxDepth,1e-9,'game cap on requested depth');
const gapP=p=>p.y*R; // Synthetic north beach edge 60 m from chosen point.
// Include hull nose: no centre-only penetration, and stopped boat can turn away.
for(const id of ['speedboat','yacht','sub']){
 const sampler=p=>gapP(p)>60?0:base;
 const st=new MarineState(id,sampler,p0).reset(p0,0,P[id].spawnAltitude);
 run(st,60,{throttleUp:true});check(st.nearShore&&st.blockedBy==='shore'&&st.speed===0,'shore blocks '+id);
 const parked=gapP(st.pos.clone().normalize());
 check(parked<60-P[id].length*.5+.06,'nose protected before beach '+id);
 const a=st.pos.clone();run(st,2,{throttleUp:true});check(st.pos.clone().normalize().distanceTo(a.clone().normalize())*R<.001,'no horizontal creep into shore '+id);
 run(st,28,{roll:1,throttleUp:true});check(a.distanceTo(st.pos)>2,'steer clear without reset '+id);
}
// An abrupt undersea sill must not instantaneously teleport a submerged craft upward.
const bank=p=>gapP(p)>30?7:base;
const b=new MarineState('sub',bank,p0).reset(p0,0,-25);run(b,35,{throttleUp:true});
check(b.blockedBy==='floor'&&b.depth===25&&b.speed===0,'underwater obstacle stops without jumping');run(b,18,{pitch:1});check(b.onSurface&&gapP(b.pos.clone().normalize())>40,'surface to clear sill');
// Navigation across date line and near the zero-motion limit, plus polar ice.
const lon=179.9999*Math.PI/180,dt=new MarineState('speedboat',flat).reset(new V(Math.cos(lon),0,-Math.sin(lon)),90,0);
run(dt,8,{throttleUp:true});check(dt.lon< -179.99&&dt.heading>89.9&&dt.heading<90.1,'dateline continuity');
const yp=.943998,pol=new MarineState('yacht',flat).reset(new V(Math.sqrt(1-yp*yp),yp,0),0,0);
run(pol,60,{throttleUp:true});check(pol.nearShore&&pol.blockedBy==='shore'&&pol.pos.y/pol.pos.length()<.944,'ice guard at cap edge');
// Production reset onto land must choose an actual nearby or fallback wet berth.
let dry=null;for(let i=0;i<200&&!dry;i++){const y=(i+.5)/100-1,r=Math.sqrt(1-y*y),a=i*2.39996,v=new V(r*Math.cos(a),y,r*Math.sin(a));if(oceanDepth(v)===0)dry=v;}
check(!!dry,'dry reference');const rr=new MarineState('speedboat').reset(dry,20,10);
check(oceanDepth(rr.pos.clone().normalize())>P.speedboat.clearance&&rr.time===0&&rr.depth===0&&Math.abs(rr.altitude)<.60&&!rr.blockedBy,'invalid dry reset recovers');
assert.throws(()=>new MarineState('bad'),RangeError);assert.throws(()=>rr.reset(new V(),15,0),RangeError);
console.table(result.map(([id,maxGameKts,heading,spawnMSL])=>({id,maxGameKts,heading,spawnMSL})));
console.log(checks+' marine game checks passed; game units and synthetic geography, not real operating data.');
