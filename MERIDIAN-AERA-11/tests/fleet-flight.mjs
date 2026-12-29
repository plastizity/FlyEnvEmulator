// node tests/fleet-flight.mjs   (ES modules, no network or package installs)
// Five fictional profiles, public reference checks, relative-wind physics and
// deterministic game regressions. This is NOT a validated flight-training FDM.
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {Flight,FLIGHT_RADIUS as R} from '../flight.js';
import {PROFILES,KNOT,availableThrust,densityAt,soundSpeedAt,dragCoefficient,liftCoefficient} from '../profiles.js';
import {Vector3 as V,Quaternion as Q} from '../vendor/three.module.min.js';

const ids=['trainer','turboprop','business','airliner','fighter'],flat=()=>0;
const u=new V(1,0,0),basisX=new V(1,0,0),mu=3.986004418e14,dt=1/60,results=[],banks={};
let n=0,steps=0;const assertThat=(b,s)=>{n++;assert.ok(b,s);};
const near=(a,b,t,s)=>assertThat(Math.abs(a-b)<=t,s+': '+a+' vs '+b);
function run(f,sec,c={},h=dt){for(let i=0;i<Math.round(sec/h);i++){f.step(h,c,flat);steps++;}return f;}
function fine(f){assertThat([f.airspeed,f.speed,f.thrustN,f.mach,f.heading,f.pitchAngle,f.verticalSpeed,f.q.length(),f.agl].every(Number.isFinite),'finite diagnostics');near(f.q.length(),1,1e-10,'quaternion norm');}
function levelState(p,h,v,ab=0){
 const r=R+h,rho=densityAt(h),mach=v/soundSpeedAt(h),qS=.5*rho*v*v*p.wingArea;
 const vertical=p.mass*(mu/r**2-v*v/r)/qS;
 let a=(vertical-p.cl0)/p.clAlpha,cd;
 for(let j=0;j<10;j++){cd=dragCoefficient(p,a,0,false,liftCoefficient(p,a),mach);a=(vertical-cd*Math.tan(a)-p.cl0)/p.clAlpha;}
 return {a, fraction:cd*qS/Math.cos(a)/availableThrust(p,rho,v,mach,ab)};
}
// Nothing here imposes a target speed on Flight.step: the predicted level
// equilibrium is checked against a separate, actual, 120-second trajectory.
const t0=performance.now();
assert.deepEqual(Object.keys(PROFILES).filter(id=>!PROFILES[id].skinOnly),[...ids,'concorde','bush','sailplane','aerobat']); // Further civil trajectories in civil-flight-envelope-v17.mjs
for(const p of Object.values(PROFILES).filter(p=>p.skinOnly)){const base=PROFILES[p.baseProfile];for(const k of ['mass','wingArea','staticN','cruiseKts','pitchRate','rollRate','yawRate','cd0','clAlpha','abFactor'])assert.equal(p[k],base[k]);}assert.equal(new Flight().profile.id,'business');
assert.throws(()=>new Flight('unknown'),RangeError);
for(const id of ids){
 const p=PROFILES[id],v=p.cruiseKts*KNOT,h=p.cruiseAltitude,ship=()=>new Flight(id);
 for(const key of ['id','name','description','kind','mass','wingArea','engineLabel','cruiseKts','stallKts','maxMach','span','length','spawnAltitude','throttleLabel'])assertThat(p[key]!=null,'required '+id+'.'+key);
 const f=ship().reset(u,90,h),s=levelState(p,h,v);assertThat(s.fraction>0&&s.fraction<=1,'positive achievable reference thrust '+id);
 f.vel.normalize().multiplyScalar(v);f.q.multiply(new Q().setFromAxisAngle(basisX,s.a-p.trim));f.throttle=f.enginePower=s.fraction;
 run(f,120);fine(f);assertThat(!f.crashed&&!f.stalled,id+' sustained cruise');
 near(f.airspeed/KNOT,p.cruiseKts,.3,id+' measured cruise (kt)');near(f.altitude,h,6,id+' measured cruise level (m)');

 // Steady full-airborne-power root at this reference altitude, not a
 // certification limit/service ceiling. Compare with actual throttle-only run.
 let lo=v*.70,hi=v*3.5;const iw=p.abFactor?1:0;
 for(let j=0;j<55;j++){const m=(lo+hi)*.5;if(levelState(p,h,m,iw).fraction<1)lo=m;else hi=m;}
 const full=ship().reset(u,90,h);run(full,300,{throttleUp:true,afterburner:true});fine(full);
 assertThat(!full.crashed&&!full.stalled,id+' deterministic sustained full throttle');
 near(full.airspeed,lo,Math.max(1.5,.01*lo),id+' five-minute maximum (m/s)');
 near(full.altitude,h,80,id+' five-minute near-level trajectory');
 const speedEnvelope={trainer:[121,129],turboprop:[270,285],business:[462,482],airliner:[464,486],fighter:[760,800]}[id];
 assertThat(full.airspeed/KNOT>speedEnvelope[0]&&full.airspeed/KNOT<speedEnvelope[1],id+' calibrated max TAS');
 assert.equal(full.afterburner,Boolean(p.abFactor));assertThat(full.thrustN>0,id+' thrust after acceleration');

 const w=new V(0,6,-17),w0=w.clone(),a=ship().reset(u,90),b=ship().reset(u,90,p.spawnAltitude,w);
 near(a.airspeed,b.airspeed,1e-8,id+' relative airspeed initialized in moving air');
 near(b.vel.clone().sub(a.vel).distanceTo(w),0,1e-8,'wind is inherited by the starting ground velocity');
 run(a,3,{roll:.2});run(b,3,{roll:.2,wind:w});fine(b);
 near(a.airspeed,b.airspeed,.005,id+' steady translating air mass');
 near(a.q.angleTo(b.q),0,.00002,id+' unchanged response in translating air');
 near(b.vel.clone().sub(b.airVelocity).distanceTo(w),0,1e-8,'TAS velocity vector');
 near(b.airspeed,b.airVelocity.length(),1e-9,'TAS magnitude');
 near(b.indicatedSpeed,b.airspeed*Math.sqrt(b.density/1.225),1e-8,'EAS uses TAS, not groundspeed');
 near(b.mach,b.airspeed/soundSpeedAt(b.altitude),1e-8,'Mach uses TAS');near(w.distanceTo(w0),0,0,'caller wind not mutated');

 const still=ship(),gust=ship();run(still,dt);run(gust,dt,{wind:new V(0,0,12)});
 assertThat(gust.airspeed>still.airspeed+11.5,'headwind increases airspeed immediately '+id);
 assertThat(Math.abs(gust.speed-still.speed)<.2,'wind does not teleport momentum');
 const vb=ship();run(vb,.60,{roll:1});banks[id]=vb.bank;
 const stalled=ship();stalled.vel.multiplyScalar(.18);run(stalled,1.4);
 assertThat(stalled.pitchAngle< -10&&stalled.verticalSpeed< -5,'low-energy nose drop and sink '+id);
 if(stalled.civilAero){
   const ratio=Math.abs(stalled.aoa)/stalled.stallAngleDeg;
   assertThat(stalled.indicatedSpeed<p.stallKts*KNOT&&(stalled.stalled?ratio>=.96:ratio<1),
     id+' low EAS alone is not a stall; actual AoA lies on the reported side (with hysteresis)');
 }else assertThat(stalled.stalled,'legacy low-speed game warning '+id);
 const engine=ship(),base=engine.enginePower;engine.throttle=1;run(engine,.05,{afterburner:true});
 assertThat(engine.enginePower>base&&engine.enginePower<.998,id+' spool is finite');
 const sl=availableThrust(p,1.225,0,0),moving=availableThrust(p,1.225,155,.46);
 assertThat(p.shaftW?moving/sl<.55:moving/sl>.85,id+' prop shaft power vs jet thrust');
 near(sl,p.staticN,1e-7,id+' static force at rated conditions');
 assertThat(availableThrust(p,.45,100,.33)<availableThrust(p,1.225,100,.33),'engine density lapse '+id);
 near(availableThrust(p,densityAt(400000),7600,25),0,0,'no airbreathing orbital thrust');
 // Touchdown compatibility and fail conditions are measured against earth,
 // not relative airspeed, even in an aligned tailwind.
 const landing=ship().reset(u,90,p.clearance+.005);
 landing.vel.normalize().multiplyScalar(1.17*p.stallKts*KNOT).addScaledVector(u,-1);run(landing,.12);
 assertThat(!landing.crashed&&landing.grounded,id+' gentle touchdown at representative approach speed');
 const impact=ship().reset(u,90,p.clearance+.002),tail=impact.vel.clone().normalize().multiplyScalar(25);
 impact.vel.normalize().multiplyScalar(p.touchdown+8).addScaledVector(u,-1);run(impact,dt,{wind:tail});
 assertThat(impact.crashed&&impact.lastImpact?.reason==='speed',id+' ground-relative fast contact');
 const tour=ship().reset(u,90,100);run(tour,145,{boost:true},.10);
 assertThat(tour.assist==='orbit'&&Math.abs(tour.altitude-400000)<.1&&tour.thrustN===0,'explicit virtual ascent '+id);
 run(tour,170,{descend:true,wind:w},.10);run(tour,3,{wind:w});
 assertThat(tour.assist==='off'&&!tour.crashed&&!tour.stalled&&Math.abs(tour.agl-100)<6,'return to wind-relative airflight '+id);
 results.push({id,referenceHeightM:h,referenceKTAS:p.cruiseKts,cruiseErrorKt:+(f.airspeed/KNOT-p.cruiseKts).toFixed(3),cruiseHeightDriftM:+(f.altitude-h).toFixed(2),cruisePowerPct:+(100*s.fraction).toFixed(1),fullPowerKTAS:+(full.airspeed/KNOT).toFixed(1),fullPowerMach:+full.mach.toFixed(3)});
}
assertThat(banks.fighter>banks.business&&banks.business>banks.trainer&&banks.trainer>banks.turboprop&&banks.turboprop>banks.airliner,'corresponding rotational inertia/control response');
const cold=new Flight('fighter'),lit=new Flight('fighter');
run(cold,80,{throttleUp:true});run(lit,80,{throttleUp:true,afterburner:true});
assertThat(lit.airspeed>cold.airspeed+30&&lit.thrustN>cold.thrustN,'game-only augmentation changes actual forces & speed');
lit.throttle=.4;run(lit,.1,{afterburner:true});assertThat(!lit.afterburner,'idle inhibits augmentation');
lit.setProfile('trainer').reset(u,15);assertThat(lit.profile===PROFILES.trainer&&lit.airVelocity.length()>0&&!lit.afterburner&&lit.time===0,'reset changes aircraft without retained engine state');
console.table(results);console.log(n+' fleet checks, '+steps+' public step() calls in '+Math.round(performance.now()-t0)+' ms (flat terrain, Node CPU, not browser FPS).');
