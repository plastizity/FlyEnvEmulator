import assert from 'node:assert/strict';
import {Vector3,Quaternion} from '../vendor/three.module.min.js';
import {Flight} from '../flight.js';
import {WingIcing,supercooledWater} from '../wing-icing.js';
import {PROFILES,liftCoefficient,dragCoefficient} from '../profiles.js';

const up=new Vector3(1,0,0);
const cloud=Object.freeze({temperatureK:262,humidity:.94,cloudiness:1,rainBand:.75,liquidMmHr:0});
const dry=Object.freeze({temperatureK:262,solidMmHr:25,precipitation:1,solidFraction:1});
const warm={...cloud,temperatureK:290};
const near=(a,b,e=1e-8)=>assert(Math.abs(a-b)<e,a+' vs '+b);
assert(supercooledWater(cloud,1700)>.5);
assert(supercooledWater(cloud,4900)>.5);
for(const h of [0,3000,8300])assert.equal(supercooledWater(cloud,h),0);
assert(supercooledWater({...cloud,storm:1},3000)>.5);
assert(supercooledWater({temperatureK:272.6,liquidMmHr:4},350)>0);
for(const air of [null,{},warm,dry,{...cloud,temperatureK:235},{...cloud,humidity:0}]){
 assert.equal(supercooledWater(air,1700),0);
}
for(const v of [0,260]){
 const wing=new WingIcing(PROFILES.business);
 for(let k=0;k<120;k++)wing.step(1/60,cloud,1700,v);
 assert.equal(wing.level,0);
}

function cycle(id,hz){
 const wing=new WingIcing(PROFILES[id]);
 let peak=0,starts=0;
 for(let i=0;i<20*hz;i++){
  const active=wing.active;
  wing.step(1/hz,cloud,1700,90);
  if(wing.active&&!active)starts++;
  assert(wing.level>=0&&wing.level<=1&&wing.power>=0&&wing.power<=1);
  peak=Math.max(peak,wing.level);
 }
 assert(peak>.09&&peak<.2);
 if(wing.cyclic)assert(starts>=3);
 else assert(starts===1&&wing.active&&wing.level<.02);
 const end=wing.level;
 wing.step(0,warm,1700,90);assert.equal(wing.level,end);
 wing.step(1/hz,dry,1700,90);
 assert(wing.level>0&&wing.level<end,'no instant clearance at the cloud edge');
 for(let i=0;i<50*hz;i++)wing.step(1/hz,warm,1700,90);
 assert(!wing.active&&wing.level===0&&wing.power===0&&wing.polar===PROFILES[id]);
 return {peak,starts,end};
}
for(const id of ['business','turboprop']){
 const a=cycle(id,30),b=cycle(id,120);
 near(a.peak,b.peak,.001);near(a.end,b.end,.003);assert.equal(a.starts,b.starts);
}

// Hold speed, attitude and density fixed for each comparison. Pre-expose
// only one airframe. Actual force and moment changes must survive integration.
function rig(id,iced){
 const f=new Flight(id).reset(up,90,1700);
 if(iced)for(let i=0;i<120;i++)f.icing.step(1/120,cloud,1700,90);
 return f;
}
const report={};
for(const p of Object.values(PROFILES)){
 const f=rig(p.id,true),clean=rig(p.id,false),q=f.icing.polar;
 assert.equal(f.profile,p);assert.equal(clean.icing.polar,p);assert.notEqual(q,p);
 assert(q.clMax<p.clMax&&q.stallKts>p.stallKts&&q.positiveStall<p.positiveStall&&q.negativeStall<p.negativeStall);
 near(q.stallKts**2*q.clMax,p.stallKts**2*p.clMax);
 const cl=liftCoefficient(q,p.trim),baseCL=liftCoefficient(p,p.trim);
 const cd=dragCoefficient(q,p.trim,0,false,cl,.18),baseCD=dragCoefficient(p,p.trim,0,false,baseCL,.18);
 assert(cl<baseCL&&cd>baseCD);
 near(liftCoefficient(q,q.positiveStall),q.clMax);
 near(liftCoefficient(q,-q.negativeStall),-.83*q.clMax);
 for(const f0 of [clean,f])f0.step(1/120,{air:dry});
 assert(f.verticalSpeed<clean.verticalSpeed&&f.airspeed<clean.airspeed,p.id+' forces');
 assert.equal(f.throttle,clean.throttle);assert.equal(f.thrustN,clean.thrustN);
 if(f.civilAero){
  assert(f.controlAuthority<clean.controlAuthority&&f.stallAngleDeg<clean.stallAngleDeg);
  const a=(p.positiveStall+q.positiveStall)*.5-p.trim;
  for(const aircraft of [clean,f]){
   aircraft.q.multiply(new Quaternion().setFromAxisAngle(up,a));
   aircraft.step(.0001,{air:dry});
  }
  assert.equal(f.stallState,'stalled');assert.notEqual(clean.stallState,'stalled');
 }
 for(const [key,axis] of [['roll','z'],['pitch','x'],['yaw','y']]){
  const rates=[false,true].map(iced=>{
   const state=rig(p.id,iced);state.step(1/120,{air:dry,[key]:-.6});
   return Math.abs(state.rates[axis]);
  });
  assert(rates[1]<rates[0],p.id+' '+key);
 }
 report[p.id]={ice:f.icing.level,liftRatio:cl/baseCL,dragRatio:cd/baseCD,stallKts:q.stallKts};
 f.reset(up,90,1700);assert.equal(f.icing.polar,p);assert.equal(f.icing.level,0);
}
const a=rig('trainer',true);a.step(.02,{air:cloud,boost:true});
assert.equal(a.icing.level,0);
const b=rig('business',true);b.step(.02,{});
assert.equal(b.icing.level,0);
console.log(JSON.stringify(report));
