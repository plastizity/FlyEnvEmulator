// Civilian gameplay envelopes, not certified service ceilings/performance data.
// Node-only, no network or renderer. Includes real Flight.step trajectories.
import assert from 'node:assert/strict';
import {Flight,FLIGHT_RADIUS as R} from '../flight.js';
import {PROFILES,KNOT,availableThrust,densityAt,soundSpeedAt,dragCoefficient,liftCoefficient} from '../profiles.js';
import {Vector3,Quaternion} from '../vendor/three.module.min.js';
const up=new Vector3(1,0,0),bodyX=new Vector3(1,0,0),flat=()=>0,MU=3.986004418e14;
const anchors={trainer:[4200,7000],turboprop:[6000,9500],business:[11000,15300],airliner:[10800,14500],concorde:[16700,20200],
 bush:[2800,9500],sailplane:[7000,18000],aerobat:[4500,14000]};
const near=(v,w,e,n)=>assert.ok(Math.abs(v-w)<e,n+': '+v+' vs '+w);
const run=(f,sec,c,dt=.25)=>{for(let n=0;n<Math.ceil(sec/dt);n++)f.step(Math.min(dt,sec-n*dt),c,flat);return f;};
const round=(x,d=2)=>+x.toFixed(d);
function forces(p,h,a) {
 const rho=densityAt(h),snd=soundSpeedAt(h),cl=liftCoefficient(p,a),r=R+h,g=MU/(r*r);
 if(cl<=.04)return null;
 const qs=.5*rho*p.wingArea;
 let v=Math.sqrt(g/(qs*cl/p.mass+1/r));
 for(let i=0;i<5;i++){
   const cd=dragCoefficient(p,a,0,false,cl,v/snd),den=qs*(cl+cd*Math.tan(a))/p.mass+1/r;
   if(den<=0)return null;
   v=Math.sqrt(g/den);
 }
 if(v>1.3*p.maxMach*snd)return null;
 const drag=qs*v*v*dragCoefficient(p,a,0,false,cl,v/snd),t=availableThrust(p,rho,v,v/snd);
 return {a,v,ps:(t*Math.cos(a)-drag)*v/(p.mass*g),power:drag/(Math.cos(a)*t)};
}
// Sample smooth *attached, near-level* states; calculated margin is not the
// aircraft's instantaneous climb rate or an actual manufacturer's ceiling.
function best(p,h){
 let best=null;
 for(let i=0;i<=384;i++){const a=-.08+(p.positiveStall+.08)*i/384,s=forces(p,h,a);if(s&&(!best||s.ps>best.ps))best=s;}
 assert(best,'no candidate '+p.id+' at '+h);return best;
}
function neutral(p,h,a,v,power){
 const f=new Flight(p.id).reset(up,90,h);
 f.vel.normalize().multiplyScalar(v);
 f.q.multiply(new Quaternion().setFromAxisAngle(bodyX,a-p.trim));f.throttle=f.enginePower=power;
 f.thrustN=availableThrust(p,densityAt(h),v,v/soundSpeedAt(h))*power;
 f.step(1/60,{},flat);
 return f;
}
function cruise(p){
 const h=p.cruiseAltitude,v=p.cruiseKts*KNOT,r=R+h,qs=.5*densityAt(h)*v*v*p.wingArea,need=p.mass*(MU/r**2-v*v/r)/qs,m=v/soundSpeedAt(h);
 let a=(need-p.cl0)/p.clAlpha;
 for(let i=0;i<12;i++){const cd=dragCoefficient(p,a,0,false,liftCoefficient(p,a),m);a=(need-cd*Math.tan(a)-p.cl0)/p.clAlpha;}
 const cd=dragCoefficient(p,a,0,false,liftCoefficient(p,a),m),fraction=qs*cd/(availableThrust(p,densityAt(h),v,m)*Math.cos(a));
 assert(fraction>0&&fraction<=1,'reference speed sustainable: '+p.id+' '+fraction);
 const f=neutral(p,h,a,v,fraction);run(f,120,{});near(f.altitude,h,10,p.id+' neutral cruise altitude');near(f.airspeed/KNOT,p.cruiseKts,.5,p.id+' neutral cruise speed');assert(!f.crashed);
 return {measuredCruiseKTAS:round(f.airspeed/KNOT,1),cruiseAltitudeM:h,cruisePowerPct:round(fraction*100,1),cruiseMach:round(f.mach,3)};
}
// Numerical continuity of the *engine curve* on both sides of every new
// band edge, including its first derivative. This does not assume a global
// engine cutoff or prescribe any special post-overshoot behaviour.
for(const [id,edges] of Object.entries({business:[9500,14800],concorde:[17600,20100]})){
 const p=PROFILES[id],v=p.cruiseKts*KNOT,force=h=>availableThrust(p,densityAt(h),v,v/soundSpeedAt(h));
 for(const h of edges){
  const d=.02,t=force(h),left=(t-force(h-d))/d,right=(force(h+d)-t)/d;
  assert(Math.abs(left-right)<.00001*t,id+' thrust/first derivative is continuous');
  assert(force(h+d)>0&&force(h+d)<force(h-d),id+' still positive and continuous');
 }
}
const results={};
for(const [id,[low,high]] of Object.entries(anchors)){
 const p=PROFILES[id]; const loSample=best(p,low),hiSample=best(p,high);assert(loSample.ps>0&&hiSample.ps<0,id+' margin must change sign');
 let l=low,r=high;
 for(let j=0;j<18;j++){const m=(l+r)/2;if(best(p,m).ps>0)l=m;else r=m;}
 const ceiling=(l+r)/2;
 // No height clamp. Add a synthetic upward impulse just below the measured
 // level-energy limit: every civil aircraft should coast through it.
 const z=new Flight(id).reset(up,90,ceiling-6);z.vel.addScaledVector(up,24);
 run(z,.7,{},.05);assert(z.altitude>ceiling+2,id+' ballistic overshoot not clipped');
 const hi=neutral(p,high,hiSample.a,hiSample.v,1);
 const specificEnergy=f=>.5*f.vel.lengthSq()-MU/f.pos.length();const e0=specificEnergy(hi);
 run(hi,90,{throttleUp:true});
 const dE=specificEnergy(hi)-e0;
 assert(dE<0&&Math.abs(hi.q.length()-1)<1e-9&&!hi.crashed,id+': cannot gain energy far above the sustainable envelope');
 // Independent speed check: ordinary launch, open throttle from initial
 // spool, no forced cruise speed or assist. Integration is identical to play.
 const launch=new Flight(id),start=launch.airspeed;run(launch,300,{throttleUp:true},.5);
 assert(launch.airspeed>start&&!launch.crashed&&launch.assist==='off',id+' real acceleration from spawn');
 const orbit=new Flight(id);run(orbit,190,{boost:true},1);
 assert.equal(orbit.assist,'orbit');near(orbit.altitude,400000,.15,id+' explicit sightseeing reaches orbit');assert.equal(orbit.thrustN,0);
 results[id]={...cruise(p),spawnAltitudeM:p.spawnAltitude,spawnKTAS:round(start/KNOT,1),after300sFullPowerKTAS:round(launch.airspeed/KNOT,1),positiveProbeM:low,positiveExcessPowerMps:round(loSample.ps),negativeProbeM:high,negativeExcessPowerMps:round(hiSample.ps),estimatedZeroExcessPowerM:Math.round(ceiling),normalFlight90sEnergyDeltaJPerKg:round(dE,1),normalFlight90sHeightChangeM:round(hi.altitude-high,1),zoomOvershootM:round(z.altitude-ceiling),tour400km:true};
}
assert(results.trainer.estimatedZeroExcessPowerM<results.turboprop.estimatedZeroExcessPowerM);
assert(results.airliner.estimatedZeroExcessPowerM<results.business.estimatedZeroExcessPowerM);
assert(results.business.estimatedZeroExcessPowerM<results.concorde.estimatedZeroExcessPowerM);
assert(results.concorde.cruiseMach>1.95&&results.airliner.cruiseMach<.85);
assert(results.trainer.after300sFullPowerKTAS<results.turboprop.after300sFullPowerKTAS);
assert(results.turboprop.after300sFullPowerKTAS<results.business.after300sFullPowerKTAS);
assert(results.concorde.after300sFullPowerKTAS>1.5*results.airliner.after300sFullPowerKTAS);
console.log(JSON.stringify({method:'fixed weight, still air, no terrain/wind; game profiles only; zero-excess-power estimates sample attached level states, not an operational or hard ceiling; cruise speeds and 90 s energy losses use Flight.step; no renderer',results},null,2));
