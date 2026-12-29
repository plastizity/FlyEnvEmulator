// node tests/marine-wake-11.mjs
// Exercise the actual wake ring and its render attributes without a WebGL context.
import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.min.js';
import {R,landMask} from '../terrain.js';
import {findOceanSpawn} from '../ocean-floor.js';
import {MARINE_PROFILES} from '../marine-physics.js';
import {MarineDisplay} from '../marine-environment.js';

const up=findOceanSpawn(),east=new T.Vector3(up.z,0,-up.x).normalize();
const north=new T.Vector3().crossVectors(up,east).normalize();
const display=new MarineDisplay(new T.Scene(),{setVesselDisplay(){},clearVesselDisplay(){}},up);
const {geometry:g,material}=display.wake,{mCenter,mForward,mSide,mShape}=g.attributes;
const {uWake,uSun}=material.uniforms,vec=(a,i)=>new T.Vector3().fromBufferAttribute(a,i);
const boat={pos:up.clone().multiplyScalar(R),vel:east.clone().multiplyScalar(16),profile:MARINE_PROFILES.speedboat,seaEnvironment:{whitecap:.24}};
const tick=(dt,origin=boat.pos)=>{
 display._clock.value+=dt;
 display._trail(boat,origin,dt);
 assert.equal(g.instanceCount,display.stats.wakeMarks);
 assert.equal(display.wake.visible,g.instanceCount>0);
 assert(g.instanceCount<=42);
};
const active=()=>Array.from({length:g.instanceCount},(_,i)=>i);
const near=(a,b,tol=1e-5)=>assert(Math.abs(a-b)<tol,`${a} differs from ${b}`);
const advance=(dt)=>{
 boat.pos.addScaledVector(boat.vel,dt).setLength(R);
 tick(dt);
};

try{
 assert(material.forceSinglePass&&g.isInstancedBufferGeometry);
 assert(g.index.count/3*42<=3500);
 for(let j=0;j<240;j++)advance(1/30);
 assert(display._idx>42&&g.instanceCount>25);
 assert.equal(mShape.getW(0),-1);
 assert.equal(uWake.value.z,.24);
 assert(vec(mCenter,0).length()<2);
 assert(vec(mCenter,1).dot(east)<-3);
 for(const i of active()){
  assert(vec(mSide,i).cross(vec(mForward,i)).dot(up)>.99999);
  if(i){
   assert(mShape.getW(i)>mShape.getW(i-1));
   if(i>1)assert(mShape.getX(i)>mShape.getX(i-1));
  }
 }
 const before=active().map(i=>vec(mCenter,i)),idx=display._idx,phase=uWake.value.w;
 const shift=new T.Vector3(32,71,-19);
 display.setSolarDirection(north);
 tick(0,boat.pos.clone().add(shift));
 assert.equal(display._idx,idx);
 assert.equal(uWake.value.w,phase);
 assert(uSun.value.equals(north));
 for(const i of active())assert(vec(mCenter,i).add(shift).distanceTo(before[i])<.00002);

 // The bow tracks the new heading immediately. The earlier stern foam
 // stays in world space through the turn and through another origin shift.
 const original=boat.pos.clone().add(before[1]);
 boat.vel.copy(north).multiplyScalar(12);
 advance(.1);
 assert(vec(mForward,0).dot(north)>.999);
 const old=active().find(i=>vec(mCenter,i).add(boat.pos).distanceTo(original)<.0001);
 assert(old>0&&vec(mForward,old).dot(east)>.999);
 display.underwater=true;
 tick(0);
 assert.equal(g.instanceCount,0);
 display.underwater=false;
 boat.vel.setScalar(0);
 tick(.1);
 assert(active().every(i=>mShape.getW(i)>=0));
 for(let j=0;j<31;j++)tick(.2);
 assert.equal(g.instanceCount,0);

 for(const [id,family] of [['yacht',0],['earthrace',1],['seashadow',2],['sub',0]]){
  display.reset();
  boat.profile=MARINE_PROFILES[id];
  boat.vel.copy(east).multiplyScalar(8);
  tick(.125);
  assert.equal(g.instanceCount,id==='sub'?1:2);
  assert.equal(uWake.value.y,family);
  near(uWake.value.w,1);
  if(id!=='sub')assert(mShape.getW(0)<0&&mShape.getW(1)===0);
  else assert.equal(mShape.getW(0),0);
 }

 // No live patch or newly deposited streaks over dry ground or pack ice.
 boat.profile=MARINE_PROFILES.speedboat;
 let dry;
 for(let j=1;j<180;j++){
  const site=new T.Vector3(Math.cos(j),0,Math.sin(j));
  if(landMask(site)>.005){dry=site;break;}
 }
 assert(dry);
 for(const site of [dry,new T.Vector3(0,1,0)]){
  display.reset();
  boat.pos.copy(site).multiplyScalar(R);
  boat.vel.set(site.z||1,0,-site.x).setLength(10);
  tick(.1);
  assert.equal(g.instanceCount,0);
 }
 console.log('Marine wake passed: motion, rebasing, turns, sunset, family profiles, shoreline, ice and retirement.');
}finally{display.dispose();}
