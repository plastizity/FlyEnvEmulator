// node tests/marine-wake-11.mjs
// Exercise the actual wake ring and its render attributes without a WebGL context.
import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.min.js';
import {R,landMask} from '../terrain.js';
import {findOceanSpawn} from '../ocean-floor.js';
import {MARINE_PROFILES,MarineState} from '../marine-physics.js';
import {MarineDisplay} from '../marine-environment.js';

const up=findOceanSpawn(),east=new T.Vector3(up.z,0,-up.x).normalize();
const north=new T.Vector3().crossVectors(up,east).normalize();
const display=new MarineDisplay(new T.Scene(),{setVesselDisplay(){},clearVesselDisplay(){}},up);
const {geometry:g,material}=display.wake,{mCenter,mForward,mSide,mShape,mDrive}=g.attributes;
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
const width=i=>Math.hypot(mSide.getX(i),mSide.getY(i));
const continuity=(start=1)=>{
 for(let i=start+1;i<g.instanceCount;i++){
  // Not just adjacent in time. Both ends of every shared line must be
  // identical after packing into the Float32 buffers, including shading.
  assert(vec(mForward,i).equals(vec(mCenter,i-1)), 'gap at '+i);
  assert.equal(mSide.getZ(i),mSide.getX(i-1));
  assert.equal(mSide.getW(i),mSide.getY(i-1));
  assert.equal(mShape.getY(i),mShape.getX(i-1));
  assert.equal(mShape.getZ(i),mShape.getW(i-1));
  assert.equal(mDrive.getZ(i),mDrive.getX(i-1));
  assert.equal(mDrive.getW(i),mDrive.getY(i-1));
  near((mForward.getW(i)-mCenter.getW(i-1))/1024,Math.round((mForward.getW(i)-mCenter.getW(i-1))/1024));
  assert(mForward.getW(i)>mCenter.getW(i));
  assert(mShape.getW(i)>mShape.getW(i-1));
 }
};
const advance=(dt)=>{
 boat.pos.addScaledVector(boat.vel,dt).setLength(R);
 tick(dt);
};

try{
 assert(material.forceSinglePass&&g.isInstancedBufferGeometry);
 assert(g.index.count/3*42<=3500);
 assert.equal([mCenter,mForward,mSide,mShape].reduce((n,a)=>n+a.array.byteLength,0),2688);
 assert(mDrive.array instanceof Int8Array&&mDrive.isInstancedBufferAttribute);
 assert.equal(mDrive.array.byteLength,168);
 for(let j=0;j<360;j++)advance(1/30);
 assert(display._idx>42&&g.instanceCount>36);
 assert.equal(mShape.getW(0),-1);
 assert.equal(uWake.value.z,.24);
 assert(vec(mCenter,0).length()<2);
 assert(vec(mCenter,1).dot(east)<-3);
 assert(vec(mSide,0).cross(vec(mForward,0)).dot(up)>.99999);
 continuity();
 const last=g.instanceCount-1;
 const length=vec(mForward,1).distanceTo(vec(mCenter,last));
 const arms=2*.76*width(last);
 assert(length>160&&arms>82);
 for(let i=2;i<=last;i++){
  assert(width(i)>width(i-1));
  assert(mShape.getX(i)<mShape.getX(i-1));
 }
 assert(mShape.getX(last)<.08&&mShape.getX(1)>.8);
 assert.equal(mDrive.updateRanges[0].count,4*g.instanceCount);
 // The cockpit can skip the entire transom strip while still retaining
 // the live bow. A side view must see the arms extending past the eye
 // even when every centreline is behind it. Replaying the full view
 // must restore all the attributes without advancing or depositing.
 const attributes=[mCenter,mForward,mSide,mShape,mDrive];
 const packed=()=>attributes.map(a=>a.array.slice(0,4*g.instanceCount));
 const full=packed(),total=g.instanceCount,stations=display._idx;
 const projection=new T.PerspectiveCamera(63,16/9,.1,10000).projectionMatrix.toArray();
 const look=(axis,offset=0)=>{
  const eye=boat.pos.clone().addScaledVector(axis,offset).addScaledVector(up,2);
  display._trail(boat,boat.pos,0,{eye:eye.toArray(),forward:axis.toArray(),projection});
  assert.equal(display._idx,stations);
 };
 look(east);assert.equal(g.instanceCount,1);assert.equal(mShape.getW(0),-1);
 look(north,12);assert(g.instanceCount>2&&g.instanceCount<total);
 const visible=new Set(active().map(i=>mCenter.getW(i)));
 for(let i=1;i<total;i++){
  const extent=.76*Math.hypot(full[2][i*4],full[2][i*4+1]);
  if(extent>12)assert(visible.has(full[0][i*4+3]),'lost a visible crest');
 }
 look(east.clone().negate());assert.deepEqual(packed(),full);
 const clipped=total-1;
 const before=active().map(i=>vec(mCenter,i)),idx=display._idx,phase=uWake.value.w;
 const shift=new T.Vector3(32,71,-19);
 display.setSolarDirection(north);
 tick(0,boat.pos.clone().add(shift));
 assert.equal(display._idx,idx);
 assert.equal(uWake.value.w,phase);
 assert(uSun.value.equals(north));
 for(const i of active())assert(vec(mCenter,i).add(shift).distanceTo(before[i])<.00005);

 // The bow tracks the new heading immediately. The earlier stern foam
 // stays in world space through the turn and through another origin shift.
 const original=boat.pos.clone().add(before[2]);
 boat.vel.copy(north).multiplyScalar(12);
 advance(.1);
 assert(vec(mForward,0).dot(north)>.999);
 const old=active().find(i=>vec(mCenter,i).add(boat.pos).distanceTo(original)<.0001);
 assert(old>0&&vec(mForward,old).sub(vec(mCenter,old)).dot(east)>0);
 display.underwater=true;
 tick(0);
 assert.equal(g.instanceCount,0);
 display.underwater=false;
 boat.vel.setScalar(0);
 tick(.1);
 assert(active().every(i=>mShape.getW(i)>=0));
 for(let j=0;j<31;j++)tick(.2);
 assert(g.instanceCount>6,'foam vanished just after braking');
 for(let j=0;j<24;j++)tick(.2);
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

 // Same length of track, different water depths and breaking conditions.
 const spread=(depth,whitecap,speed)=>{
  display.reset();
  boat.profile=MARINE_PROFILES.speedboat;
  boat.waterDepth=depth;boat.seaEnvironment.whitecap=whitecap;
  boat.pos.copy(up).multiplyScalar(R);boat.vel.copy(east).multiplyScalar(speed);
  for(let j=0;j<120;j++)advance(1/30);
  continuity();
  const i=g.instanceCount-1;
  return .76*(width(i)-mShape.getX(0))/(speed*mShape.getW(i));
 };
 const deep=spread(64,0,8),shelf=spread(6.5,0,8),storm=spread(6.5,1,8);
 assert(shelf>deep+.06&&storm>shelf);
 assert(deep>spread(80,0,16));

 // Keep the foam travelling forward across the 1024 m texture wrap,
 // even when a frame spans most of a deposition interval.
 for(let j=0;j<310;j++)advance(.2);
 continuity();
 assert(active().some(i=>i>0&&mForward.getW(i)>=1024));
 for(const i of active().slice(2))near(mForward.getW(i)-mCenter.getW(i),.267*16,.001);

 // Run the real helm, planing trim and brake through a curved track.
 // The first open-water frame should already trail the cruising hull.
 display.reset();
 const craft=new MarineState('speedboat',undefined,up);
 display._trail(craft,craft.pos,0);
 const idle=packed(),seeded=display._idx;
 assert(seeded>8,'no wake on first cruising view');
 display._trail(craft,craft.pos,0);
 assert.equal(display._idx,seeded);assert.deepEqual(packed(),idle);
 const run=(seconds,input)=>{
  for(let j=0;j<seconds*30;j++){
   craft.step(1/30,input);
   display._clock.value=craft.time;
   display._trail(craft,craft.pos,1/30);
   if(g.instanceCount)continuity(mShape.getW(0)<0?1:0);
  }
 };
 run(1/30,{});
 assert(g.instanceCount>=10);
 assert(vec(mCenter,g.instanceCount-1).length()>30);
 assert.equal(mShape.getX(g.instanceCount-1),0,'abrupt end on launch');
 run(4,{roll:.76,throttleUp:true});
 const turnCount=g.instanceCount;
 assert(mDrive.getZ(1)>65&&mDrive.getW(1)>110);
 assert.equal(mDrive.getX(turnCount-1),0,'fresh helm changed straight-leg foam');
 assert(mDrive.getY(turnCount-1)<mDrive.getW(1),'fresh power changed old propeller wash');
 const marked=vec(mCenter,3).add(craft.pos),helm=mDrive.getX(3),thrust=mDrive.getY(3);
 const newLeg=vec(mCenter,4).sub(vec(mCenter,2));
 const oldLeg=vec(mCenter,turnCount-1).sub(vec(mCenter,turnCount-3));
 assert(newLeg.angleTo(oldLeg)>.6);
 run(4,{brake:true});
 assert(craft.horizontalSpeed<.62&&g.instanceCount>4);
 assert(mShape.getW(0)>0);
 const curved=active().find(i=>vec(mCenter,i).add(craft.pos).distanceTo(marked)<.001);
 assert(curved!==undefined);assert.equal(mDrive.getX(curved),helm);assert.equal(mDrive.getY(curved),thrust);
 const driftCount=g.instanceCount;
 run(11,{brake:true});assert.equal(g.instanceCount,0);
 run(2,{throttleUp:true});
 assert(craft.horizontalSpeed>.62&&g.instanceCount>1);
 assert(mShape.getW(g.instanceCount-1)<2,'restart manufactured a previous path');
 console.log({metres:+length.toFixed(1),crestSpan:+arms.toFixed(1),triangles:42*g.index.count/3,clipped,turnCount,driftCount});

 // Delivery cadence may differ from time accepted by the solver.
 // Advancing an old wake by ten simulated seconds retires its oldest
 // marks even if the frame presenting the change is only 16 ms long.
 craft.vel.setScalar(0);craft.time+=12;
 display._trail(craft,craft.pos,.016);assert.equal(g.instanceCount,0);
 craft.reset(up);
 display._trail(craft,craft.pos,0);
 assert(display._idx===seeded&&mShape.getW(g.instanceCount-1)<3.1);
 // A temporarily airborne craft and a diving capsule leave their old
 // marks in place but cannot emit a live sheet above them.
 craft.pos.setLength(R+craft.waveHeight+.8);
 craft.time+=.05;display._trail(craft,craft.pos,.05);
 assert(active().every(i=>mShape.getW(i)>0));assert.equal(display._idx,seeded);
 const sub=new MarineState('sub',undefined,up);
 display._trail(sub,sub.pos,.05);
 assert.equal(g.instanceCount,0);assert.equal(display._idx,0,'old hull survived a switch');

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
  // A failed water test must also sever the next pair of otherwise
  // adjacent stations. No long quad may bridge the rejected sample.
  const point=up.clone().multiplyScalar(R);
  const deposit=(p,time)=>display._deposit(p,east,north,1.42,3,11,time);
  deposit(point,0);deposit(boat.pos,.1);deposit(point.addScaledVector(east,3),.2);
  assert.equal(display._idx,2);
  assert.equal(display._records[1].join,false);
 }
 console.log('Marine wake passed: motion, rebasing, turns, sunset, family profiles, shoreline, ice and retirement.');
}finally{display.dispose();}
