// Drive the real live marker. No GPU or frame-time assumptions.
import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.min.js';
import {R,landMask} from '../terrain.js';
import {findOceanSpawn} from '../ocean-floor.js';
import {MARINE_PROFILES} from '../marine-physics.js';
import {MarineDisplay} from '../marine-environment.js';
import {BowSpray} from '../bow-spray.js';

const up=findOceanSpawn(),east=new T.Vector3(up.z,0,-up.x).normalize();
const north=new T.Vector3().crossVectors(up,east).normalize();
const display=new MarineDisplay(new T.Scene(),{setVesselDisplay(){},clearVesselDisplay(){}},up);
const wake=display.wake,spray=display.bowSpray;
assert(spray instanceof BowSpray);
const boat={profile:MARINE_PROFILES.speedboat,pos:up.clone().multiplyScalar(R),vel:new T.Vector3()};
const tick=(dt=1/30,origin=boat.pos,low=false)=>{
 display._clock.value+=dt;
 display._trail(boat,origin,dt);
 return spray.show(boat,low);
};
try{
 assert.equal(tick(),0);
 boat.vel.copy(up).multiplyScalar(7);
 assert.equal(tick(),0,'heave alone emitted spray');
 boat.vel.copy(east).multiplyScalar(1);
 assert.equal(tick(),0);
 assert.equal(spray.points,null,'created before making way');

 boat.vel.copy(east).multiplyScalar(13);
 const count=tick(),points=spray.points,{geometry:g,material:m}=points,u=m.uniforms;
 const {position:p,spraySeed:seed}=g.attributes;
 assert.equal(count,768);assert.equal(count,p.count);assert.equal(count,seed.count);
 assert.equal(points.parent,wake);assert(points.visible&&points.isPoints);
 assert(m.transparent&&m.depthTest&&!m.depthWrite);
 assert(points.renderOrder>wake.renderOrder);
 assert.equal(p.array.byteLength+seed.array.byteLength,12288);
 assert(!Object.values(u).some(q=>q.value?.isTexture));
 for(const k of ['uClock','uDay','uWake','uBow','uSun','uWPhase','uWAmpB','uSeaLight'])
  assert.equal(u[k],wake.material.uniforms[k]);
 for(let i=0;i<count;i++){
  assert.equal(p.getX(i),i%2?1:-1);
  assert(p.getY(i)>=0&&p.getY(i)<1&&p.getZ(i)>=0&&p.getZ(i)<1);
 }
 points.onBeforeRender({getDrawingBufferSize:v=>v.set(960,540)});
 assert.equal(u.uHeight.value,540);

 // A paused camera origin change moves the hull and both spray roots
 // together. The low-quality prefix follows identical trajectories.
 const centre=u.uRoot.value.clone(),clock=u.uClock.value,launch=u.uThrow.value.clone();
 const shift=new T.Vector3(-23,47,12);
 assert.equal(tick(0,boat.pos.clone().add(shift),true),288);
 assert.equal(g.drawRange.count,288);assert(u.uDensity.value>1);
 assert(u.uRoot.value.clone().add(shift).distanceTo(centre)<1e-5);
 assert.equal(u.uClock.value,clock);assert(u.uThrow.value.equals(launch));
 assert.equal(tick(0),count);assert.equal(u.uDensity.value,1);
 assert(u.uRoot.value.equals(centre));

 // Advance the actual hull in ECEF while retaining the previous origin.
 // The new crest follows the boat immediately, independent of stern history.
 const origin=boat.pos.clone();
 boat.pos.addScaledVector(boat.vel,.2).setLength(R);
 assert.equal(tick(.2,origin),count);
 assert(u.uClock.value>clock);
 assert(u.uRoot.value.clone().add(origin).distanceTo(boat.pos)<1e-5);
 assert.equal(g.drawRange.count,count);
 boat.pos.copy(origin);

 // A starboard-down deck puts more water on the starboard shoulder.
 // Release loads persist briefly in the airborne sheet, unlike the bow
 // itself which should respond to the next crest immediately.
 const live=u.uBow.value,flying=u.uFlying.value,wind=u.uWind.value;
 const current=east.clone().multiplyScalar(6).addScaledVector(north,-4);
 boat.seaEnvironment={instantaneousWind:current};
 boat.bowSideSlope=.11;boat.bowImmersion=.04;boat.bowEntrySpeed=.35;
 boat.rates={y:-.31};
 tick();
 assert(live.y>live.x&&live.y>1);
 assert(flying.y>flying.x&&flying.y<live.y);
 assert(wind.distanceTo(new T.Vector3(-7,4,-.31))<1e-5,'wind is not relative to the moving boat');
 const held=flying.clone(),heldLoad=live.clone(),originalWind=current.clone();
 tick(0,origin.clone().add(shift),true);
 assert(held.equals(flying)&&heldLoad.equals(live)&&originalWind.equals(current));
 boat.bowSideSlope*=-1;tick();
 assert(Math.abs(live.y-heldLoad.x)<1e-6&&Math.abs(live.x-heldLoad.y)<1e-6);
 boat.bowEntrySpeed=-1.35;tick();
 assert(live.x<heldLoad.y&&live.y<heldLoad.x,'exit gave the same spray as entry');
 const exit=live.y;boat.bowImmersion=-.25;tick();assert(live.y<exit);
 boat.seaEnvironment={seaWind:north.clone(),windSpeed:12};
 tick();assert(wind.distanceTo(new T.Vector3(-13,-12,-.31))<1e-5);
 boat.seaEnvironment=null;boat.rates=null;
 boat.bowSideSlope=boat.bowImmersion=boat.bowEntrySpeed=0;
 tick();assert(wind.distanceTo(new T.Vector3(-13,0,0))<1e-5);

 const limits=[];
 for(const id of ['speedboat','yacht','earthrace','seashadow','lun','zumwalt']){
  boat.profile=MARINE_PROFILES[id];
  boat.vel.copy(north).multiplyScalar(9);assert.equal(tick(),count);
  assert(u.uFwd.value.dot(north)>.999);
  assert(u.uSide.value.clone().cross(u.uFwd.value).dot(up)>.999);
  assert(Math.abs(u.uThrow.value.x-boat.profile.length)<1e-4);
  assert(wake.geometry.attributes.mShape.getX(0)>=u.uWake.value.x*1.90);
  const mid=u.uThrow.value.z;
  if(id==='speedboat')assert(mid<launch.z);
  if(id==='yacht')assert(mid<limits[0].mid);
  boat.vel.setLength(boat.profile.maxSpeedKts*1852/3600);
  assert.equal(tick(),count);
  // Upper bound for the tallest droplet, even at peak pulse. All other
  // seeds leave the water more slowly, with the same gravitational pull.
  const {x:length,y:back,z:vy,w:wet}=u.uThrow.value;
  const h0=.082+.114*wet,peak=h0+vy*vy/(2*9.81);
  const flight=(vy+Math.sqrt(vy*vy+2*9.81*h0))/9.81;
  assert(peak<.75&&flight<.78&&back*flight<.65*length);
  limits.push({id,mid,peak});
 }
 assert.equal(p.version,0);assert.equal(seed.version,0);
 assert.equal(spray.points,points);
 for(const flags of [{grounded:true},{crashed:true},{submerged:true},{onSurface:false},
  {id:'sub',profile:null},{profile:MARINE_PROFILES.sub},{blockedBy:'shore'},
  {nearShore:true},{glideHeight:1.45},{horizontalSpeed:0},{horizontalSpeed:NaN}]){
  assert.equal(spray.show({...boat,...flags}),0);assert(!points.visible);
  assert.equal(tick(),count);
 }

 boat.profile=MARINE_PROFILES.speedboat;
 display.underwater=true;assert.equal(tick(),0);display.underwater=false;
 boat.vel.copy(east).multiplyScalar(12);assert.equal(tick(),count);
 // The previous hull was much longer. Its stern cannot stand in for the
 // speedboat's own history, so make an actual run before braking.
 for(let j=0;j<60;j++){boat.pos.addScaledVector(boat.vel,1/30).setLength(R);tick();}
 boat.vel.setScalar(0);assert.equal(tick(),0);
 assert(wake.visible&&wake.geometry.instanceCount>0,'missing retained stern marks');
 assert.equal(g.drawRange.count,0);
 boat.profile=MARINE_PROFILES.sub;boat.vel.copy(north).multiplyScalar(6);
 assert.equal(tick(),0);
 let dry;
 for(let j=1;j<180;j++){
  const site=new T.Vector3(Math.cos(j),0,Math.sin(j));
  if(landMask(site)>.005){dry=site;break;}
 }
 assert(dry);boat.profile=MARINE_PROFILES.speedboat;
 for(const site of [dry,new T.Vector3(0,1,0)]){
  display.reset();boat.pos.copy(site).multiplyScalar(R);
  boat.vel.set(site.z||1,0,-site.x).setLength(12);
  assert.equal(tick(),0);assert(!points.visible);
 }
 // The marine owner selects the prefix and clears the draw on retirement.
 boat.pos.copy(up).multiplyScalar(R);boat.vel.copy(east).multiplyScalar(13);
 const eye=boat.pos.clone().addScaledVector(up,4);
 for(const [frameId,quality,mobile,n] of [[1,'standard',false,count],[2,'low',false,288],[3,'standard',true,288]]){
  const view={frameId,eye:eye.toArray(),origin:boat.pos.toArray()};
  const receipt=display.prepareMedium(boat,boat.pos,eye,.05);
  const renderRequest={view,frameId,underwater:false,workPlan:{graphics:{mobile}}};
  const stats=display.present({view,frameId,quality,renderRequest,underwater:false},receipt,boat.pos,eye);
  assert.equal(stats.bowSpray,n);assert.equal(g.drawRange.count,n);
 }
 display.reset();assert(!points.visible);assert.equal(display.stats.bowSpray,0);
 let retired=0;
 for(const obj of [g,m])obj.addEventListener('dispose',()=>retired++);
 display.dispose();display.dispose();
 assert.equal(retired,2);assert.equal(points.parent,null);assert.equal(spray.show(boat),0);
 console.log('PASS bow spray, motion, guards, shared sea, static storage and disposal',
  {count,low:288,maxRiseM:Math.max(...limits.map(o=>o.peak))});
}finally{display.dispose();}
