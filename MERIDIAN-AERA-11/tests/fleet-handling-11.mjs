// Identical pilot inputs, in isolation. These are game diagnostics, not
// performance data for real aircraft or vessels. Optional outputs: JSON file,
// then JS data with input response curves for review-aera-11/fleet.html.
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {Vector3} from '../vendor/three.module.min.js';
import {Flight} from '../flight.js';
import {MarineState} from '../marine-physics.js';

const origin=new Vector3(1,0,0);
const sea=id=>new MarineState(id,()=>600,origin);
function air(id){
 const f=new Flight(id);
 f.reset(origin,90,1800);
 return f;
}
function hold(s,hz,seconds,input={}){
 for(let i=0;i<Math.round(hz*seconds);i++)s.step(1/hz,input);
 assert(!s.crashed&&!s.blockedBy&&s.pos.toArray().every(Number.isFinite),s.profile.id);
 return s;
}
const angle=d=>(d+540)%360-180;
function airTest(id,hz){
 const s=air(id),start=s.airspeed*3.6;
 hold(s,hz,.8,{roll:.67});
 const bank=s.bank;
 hold(s,hz,1);
 const settled=s.rates.z*180/Math.PI;
 const climb=hold(air(id),hz,1,{pitch:.45});
 const yaw=hold(air(id),hz,.8,{yaw:.60});
 const power=hold(air(id),hz,5,{throttleUp:true});
 const glide=hold(air(id),hz,20,{throttleDown:true});
 return {startKmh:start,bankDeg:bank,releaseRateDegS:Math.abs(settled),pitchDeltaDeg:climb.pitchAngle-air(id).pitchAngle,
   yawDeltaDeg:angle(yaw.heading-90),gainKmh:power.airspeed*3.6-start,glideLossM:1800-glide.altitude};
}
function seaTest(id,hz){
 const s=sea(id),start=s.horizontalSpeed;
 hold(s,hz,2,{roll:.7});
 const rudder=angle(s.heading-90);
 hold(s,hz,1);
 const power=hold(sea(id),hz,5,{throttleUp:true});
 const brake=hold(sea(id),hz,1,{brake:true});
 const coast=hold(sea(id),hz,4,{throttleDown:true});
 const info={startKmh:start*3.6,turnDeg:rudder,releaseDeg:angle(s.heading-90-rudder),
   gainKmh:3.6*(power.horizontalSpeed-start),brakePercent:100*brake.horizontalSpeed/start,
   coastPercent:100*coast.horizontalSpeed/start};
 if(s.profile.kind==='submersible'){
  const dive=hold(sea(id),hz,3,{pitch:-1});
  info.diveM=dive.depth-12;
  hold(dive,hz,2);
  info.diveAfterReleaseM=dive.depth-12-info.diveM;
  assert(dive.bottomClearance>s.profile.clearance);
 }else info.liftM=power.glideHeight;
 return info;
}
const groups={air:['bush','sailplane','aerobat'],surface:['tug','foil','outrigger'],dive:['reefpod','bathyscaphe','mantis']};
const report={};
for(const [group,ids] of Object.entries(groups)){
 const run=group==='air'?airTest:seaTest;
 report[group]={};
 for(const id of ids){
  const full=run(id,120),low=run(id,30);
  for(const [key,value] of Object.entries(full)){
   assert(Number.isFinite(value)&&Number.isFinite(low[key]));
   assert(Math.abs(value-low[key])<.26+.045*Math.abs(value),id+' '+key+' '+value+' / '+low[key]);
  }
  report[group][id]=Object.fromEntries(Object.entries(full).map(([key,v])=>[key,+v.toFixed(3)]));
 }
 console.table(report[group]);
}
// Test relationships, not rounded snapshots. The three craft in a
// category must remain distinguishable across the same pulse and release.
const {bush,sailplane,aerobat}=report.air;
assert(sailplane.bankDeg*2<bush.bankDeg&&bush.bankDeg*4<aerobat.bankDeg);
assert(sailplane.glideLossM<bush.glideLossM*.35&&sailplane.yawDeltaDeg<bush.yawDeltaDeg);
assert(aerobat.pitchDeltaDeg>bush.pitchDeltaDeg&&bush.pitchDeltaDeg>sailplane.pitchDeltaDeg);
for(const craft of Object.values(report.air))assert(craft.releaseRateDegS<3);
const {tug,foil,outrigger}=report.surface;
assert(outrigger.turnDeg>tug.turnDeg&&tug.turnDeg>foil.turnDeg*1.5);
assert(foil.liftM>.7&&tug.liftM===0&&outrigger.liftM===0);
assert(outrigger.brakePercent<tug.brakePercent*.5&&tug.releaseDeg>outrigger.releaseDeg);
const {reefpod,bathyscaphe,mantis}=report.dive;
assert(reefpod.turnDeg>mantis.turnDeg*2&&mantis.turnDeg>bathyscaphe.turnDeg*1.4);
assert(bathyscaphe.diveAfterReleaseM>mantis.diveAfterReleaseM&&mantis.diveAfterReleaseM>reefpod.diveAfterReleaseM);
assert(mantis.gainKmh>reefpod.gainKmh&&reefpod.brakePercent<bathyscaphe.brakePercent*.4);

// Capture each release, not just the final state. Integer tick counts avoid
// a one-tick shift at the falling edge. Used by the offline comparison page.
const samples=40;
function trace(group,key,seconds,press,input,read){
 const hz=120,ticks=seconds*hz/samples;
 assert(Number.isInteger(ticks));
 const curves={};
 for(const id of groups[group]){
  const s=group==='air'?air(id):sea(id),initial=s.horizontalSpeed;
  const values=[];
  for(let k=0;k<=samples;k++){
   if(k)hold(s,hz,ticks/hz,(k-1)*ticks<press*hz?input:{});
   const v=read(s,initial);
   assert(Number.isFinite(v));
   values.push(+v.toFixed(3));
  }
  const end=values[samples*press/seconds];
  assert.equal(end,report[group][id][key],id+' '+key+' release');
  if(key==='turnDeg')assert(Math.abs(values[30]-end-report[group][id].releaseDeg)<.0011);
  if(key==='diveM')assert(Math.abs(values[40]-end-report[group][id].diveAfterReleaseM)<.0011);
  curves[id]=values;
 }
 return {seconds,press,curves};
}
const rudder=group=>trace(group,'turnDeg',4,2,{roll:.7},s=>angle(s.heading-90));
const trials={
 air:{
  bank:trace('air','bankDeg',2,.8,{roll:.67},s=>s.bank),
  glide:trace('air','glideLossM',20,20,{throttleDown:true},s=>1800-s.altitude)
 },
 surface:{
  turn:rudder('surface'),
  coast:trace('surface','coastPercent',4,4,{throttleDown:true},(s,v)=>100*s.horizontalSpeed/v)
 },
 dive:{
  depth:trace('dive','diveM',5,3,{pitch:-1},s=>s.depth-12),
  turn:rudder('dive')
 }
};
if(process.argv[3])writeFileSync(process.argv[3],
 '// Generated by tests/fleet-handling-11.mjs at 120 Hz. Each series has 40 equal intervals.\n'+
 'const fleetTrials='+JSON.stringify(trials)+';\n');
if(process.argv[2])writeFileSync(process.argv[2],JSON.stringify(report,null,2)+'\n');
