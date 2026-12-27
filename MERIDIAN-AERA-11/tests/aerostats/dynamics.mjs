import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {Box3,Vector3 as V} from '../../vendor/three.module.min.js';
import {AEROSTATS,AerostatState} from '../../aerostats.js';
import {createAerostatModel} from '../../aerostat-models.js';
import {PROFILES} from '../../profiles.js';
const make=(id,w=new V())=>new AerostatState(id).reset(new V(1,0,0),0,800,w);
const run=(s,sec,c={},elev=()=>0,dt=.1)=>{for(let i=0,n=Math.round(sec/dt);i<n;i++)s.step(dt,c,elev);return s};
const norm=v=>+v.toFixed(5),data={},w=new V(0,3,-4);
for(const id of Object.keys(AEROSTATS)){
 const models=createAerostatModel(id);const p=models.plane;const box=new Box3().setFromObject(p);
 let n=0,t=0,meshes=0;
 p.traverse(o=>{if(!o.isMesh)return;meshes++;const g=o.geometry;n+=g.attributes.position.count;t+=(g.index?.count||g.attributes.position.count)/3;
   for(const b of Object.values(g.attributes))for(const x of b.array)assert(Number.isFinite(x));});
 const s=make(id); run(s,120); assert(Math.abs(s.altitude-800)<.01);assert(Math.abs(s.q.length()-1)<1e-8);assert(!s.stalled&&!s.afterburner&&!s.crashed);
 assert(!Object.hasOwn(PROFILES,id));assert.strictEqual(p.userData.axes.forward,'-Z');assert(box.getSize(new V()).length()>10);
 models.update(s);run(s,1);models.update(s);
 if(id==='lz-127'){assert.equal(p.userData.joints.filter(x=>x.name.endsWith('Propeller')).length,5);assert.notEqual(p.getObjectByName('CentrePropeller').rotation.z,0);
   models.update({...s,_smoothedElev:1,_smoothedSteer:1});
   assert(p.getObjectByName('PortElevator').rotation.y>0);assert(p.getObjectByName('StarboardElevator').rotation.y<0);}
 data[id]={meshes,triangles:t,vertices:n,AABB:[box.min.toArray(),box.max.toArray()].map(a=>a.map(norm)),stillAirSteady:{altitude:norm(s.altitude),speedKmh:norm(s.airspeed*3.6)}};
 p.vehicle.dispose();
}
const id='hot-air-balloon',still=make(id),ignored=make(id);run(still,120);run(ignored,120,{roll:1,yaw:-1,boost:true,afterburner:true});assert(still.pos.distanceTo(ignored.pos)<1e-6);assert(still.q.angleTo(ignored.q)<1e-6);assert(ignored.airspeed<.001);
const wind=make(id,w);run(wind,100,{wind:w});assert(Math.abs(wind.groundSpeed-5)<.01);assert(wind.airspeed<.01);
const lift=make(id);run(lift,.1,{pitch:1});const early=lift.verticalSpeed;run(lift,15,{pitch:1});assert(lift.verticalSpeed>1&&early<.1);const final=lift.verticalSpeed;run(lift,.1,{pitch:-1});assert(lift.verticalSpeed>0);run(lift,30,{pitch:-1});assert(lift.verticalSpeed<-1);data[id].dynamics={driftAt5ms:norm(wind.groundSpeed),airspeed:norm(wind.airspeed),afterPoint1s:norm(early),after15s:norm(final),after30sVenting:norm(lift.verticalSpeed)};
const floor=make(id);run(floor,100,{brake:true},()=>789);assert(floor.altitude>=789+floor.profile.clearance-.001);assert(floor.grounded);run(floor,80,{pitch:1},()=>789);assert(!floor.grounded);assert(floor.agl>floor.profile.clearance);
const aid='lz-127',s=make(aid);run(s,300,{throttleUp:true});assert(Math.abs(s.airspeed*3.6-130)<.1);const top=s.airspeed*3.6;run(s,60,{roll:1,pitch:.7});assert(s.heading>15&&s.heading<90);assert(s.altitude>810&&s.pitchAngle>0);const heading=s.heading;const alt=s.altitude;run(s,300,{brake:true});assert(s.airspeed<.4);const quiet=s.heading;run(s,40,{brake:true,roll:1});assert(Math.abs(quiet-s.heading)<1);
const hi=new AerostatState(aid).reset(new V(1,0,0),0,3600),low=make(aid);
run(hi,120,{pitch:1});run(low,120,{pitch:1});assert(Math.abs(hi.altitude-3600)<.01);assert(low.altitude>1050);
run(hi,120,{pitch:-1});assert(hi.altitude<3350);
const ports=make(aid);run(ports,60,{roll:-1});assert(ports.heading>270);data[aid].dynamics={stillAirMaximumKmh:norm(top),turn60sDeg:norm(heading),deltaAlt60sM:norm(alt-800),after300sCoastMs:norm(s.airspeed)};
const wm=make(aid,new V(0,0,-12));run(wm,300,{wind:new V(0,0,-12)});assert(Math.abs(wm.airspeed*3.6-118)<.2);assert(wm.groundSpeed>wm.airspeed);
for(const k of ['hot-air-balloon','lz-127']){
 const one=make(k),two=make(k);run(one,40,{pitch:.3,yaw:.4,throttleUp:true},()=>0,.02);run(two,40,{pitch:.3,yaw:.4,throttleUp:true},()=>0,.05);assert(one.pos.distanceTo(two.pos)<1);assert(one.q.angleTo(two.q)<.002);
}
for(const f of ['core','hot-air-balloon','lz-127'])data[f+'SourceSHA256']=createHash('sha256').update(readFileSync(new URL('../../models/'+f+'.js',import.meta.url))).digest('hex');
console.log(JSON.stringify({method:'Native JS; synthetic fixed vectors/terrain, zero wind unless specified; independent of real-aircraft flight tests. SI unless indicated.',data},null,2));
