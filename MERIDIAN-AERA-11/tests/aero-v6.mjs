// Deterministic qualitative checks for four civilian recreational game aircraft.
// No outside data, browser, or packages needed: node tests/aero-v6.mjs
import assert from 'node:assert/strict';
import {Flight,FLIGHT_RADIUS as R} from '../flight.js';
import {PROFILES,KNOT,liftCoefficient,dragCoefficient} from '../profiles.js';
import {Vector3 as V, Quaternion as Q} from '../vendor/three.module.min.js';
const ids=['trainer','turboprop','business','airliner'],rad=Math.PI/180,mu=3.986004418e14,dt=1/120;
const u=new V(1,0,0),bx=new V(1,0,0),bu=new V(0,1,0),bf=new V(0,0,-1),flat=()=>0;
let count=0;
const ok=(a,s)=>{count++;assert.ok(a,s)};
const near=(a,b,t,s)=>ok(Math.abs(a-b)<=t,s+': '+a+' vs '+b);
const log=[];
function placed(id,alpha,vScale=1,power=.8){
 const f=new Flight(id).reset(u,90,3500);
 f.q.multiply(new Q().setFromAxisAngle(bx,alpha-f.profile.trim));
 f.vel.multiplyScalar(vScale);f.enginePower=f.throttle=power;
 return f;
}
function step(f,c={},h=dt){f.step(h,c,flat);return f;}
function energy(f){const h=f.pos.length()-R;return .5*f.vel.lengthSq()+(mu/R)*(h/(R+h));}
// Estimate section lift / path drag from the public state advance, independent
// of the coefficient helpers. Matched initial speeds and no wind; include the
// change of potential energy, so mere conversion to height is not called drag.
function impulse(id,a,roll=0){
 const f=placed(id,a),h=.0005,v=f.vel.clone(),along=v.clone().normalize(),e=energy(f),g=mu/f.pos.lengthSq()/f.pos.length()*f.pos.x;
 const p=f.profile,scale=.5*f.density*v.lengthSq()*p.wingArea;
 step(f,{roll},h);
 const dVel=f.vel.clone().sub(v).multiplyScalar(1/h),powerLoss=(energy(f)-e)/h;
 return {f,lift:((dVel.dot(u)+g)*p.mass-f.thrustN*Math.sin(a))/scale,
    drag:(f.thrustN*Math.cos(a)-p.mass*powerLoss/v.length())/scale,wrk:powerLoss,
    roll:f.rates.z,along:dVel.dot(along)};
}
function recovery(id,pull){
 const f=placed(id,PROFILES[id].positiveStall+.32,.72);let clear=Infinity,minSpeed=Infinity,minThrust=Infinity,minQdot=1;
 const prev=f.q.clone(),ticks=1200;
 for(let i=0;i<ticks;i++){prev.copy(f.q);step(f,{pitch:i<240?pull:0});
   if(clear===Infinity&&f.stallState==='normal')clear=(i+1)*dt;
   minQdot=Math.min(minQdot,Math.abs(f.q.dot(prev)));minSpeed=Math.min(minSpeed,f.airspeed);minThrust=Math.min(minThrust,f.thrustN);}
 return {f,clear,minSpeed,minThrust,minQdot};
}
for(const id of ids){
 const p=PROFILES[id],c=p.positiveStall,lab=id+': ';
 const v=new Flight(id);
 ok(v.civilAero&&v.stallState==='normal'&&!v.stalled,lab+'trim on reset');
 near(v.aoa,p.trimDeg,1e-8,lab+'trim AoA in degrees');near(v.loadFactor,1,.025,lab+'trim aerodynamic body-normal load');
 for(const sign of [1,-1]){
   const crit=sign===1?c:-p.negativeStall,da=sign*1e-5,eps=1e-3;
   const peak=liftCoefficient(p,crit),prior=liftCoefficient(p,crit-da),after=liftCoefficient(p,crit+da);
   near(peak,sign>0?p.clMax:-.83*p.clMax,1e-9,lab+'peak');
   ok(Math.abs((after-prior)/(2*da))<.01,lab+'round critical point');
   const sa=sign*(Math.abs(crit)*.70);
   near(liftCoefficient(p,sa),p.cl0+p.clAlpha*sa,1e-12,lab+'ordinary attached region untouched');
   const starts=dragCoefficient(p,crit,0,false,peak,.28);
   const mid=crit+sign*.22,cdmid=dragCoefficient(p,mid,0,false,liftCoefficient(p,mid),.28);
   ok(cdmid>starts+eps&&Math.abs(liftCoefficient(p,mid))<Math.abs(peak)*.90,lab+'signed post-stall lift/drag');
   const neg=step(placed(id,crit+sign*.1),{},.0005);
   ok(neg.stallState==='stalled'&&Math.sign(neg.aoa)===sign,lab+'positive/negative critical incidence');
   near(neg.stallAngleDeg,Math.abs(crit)/rad,1e-10,lab+'sign-specific onset magnitude');
 }
 const crest=impulse(id,c),high=impulse(id,c+.31),clean=impulse(id,p.trim);
 near(high.f.enginePower,clean.f.enginePower,1e-12,lab+'no engine cutoff');
 near(high.f.thrustN,clean.f.thrustN,1e-8,lab+'same available thrust at same initial TAS/throttle');
 ok(high.f.thrustN>0&&high.wrk<0&&high.wrk<clean.wrk,lab+'power stays on as mechanical energy decreases');
 ok(high.lift<.82*crest.lift&&high.drag>1.5*crest.drag,lab+'smaller measured normal lift, larger path drag');
 ok(high.f.stallState==='stalled'&&high.f.stallSeverity>.99,lab+'fast relative flow can stall');
 ok(clean.f.stallState==='normal'&&clean.f.stallSeverity===0,lab+'ordinary speed no penalty');
 const soft=placed(id,p.trim);soft.vel.normalize().multiplyScalar(.65*p.stallKts*KNOT/Math.sqrt(soft.density/1.225));step(soft,{},.0005);
 ok(soft.stallState==='normal'&&soft.controlAuthority<.65,lab+'low EAS reduces authority but is not stall');
 const aRoll=impulse(id,p.trim,1),bRoll=impulse(id,c+.31,1);
 ok(Math.abs(bRoll.roll/aRoll.roll)<.32&&Math.abs(bRoll.roll/aRoll.roll)>.2,lab+'actual angular response changes, not just HUD');
 near(bRoll.f.controlAuthority,.26,.001,lab+'separated roll authority');
 const wind=new V(0,4,-9),steady=placed(id,c+.22),translated=placed(id,c+.22);
 translated.vel.add(wind);for(let i=0;i<36;i++){step(steady,{roll:.20});step(translated,{roll:.20,wind});}
 near(steady.aoa,translated.aoa,.005,lab+'same translating air mass');
 const reported=translated.airVelocity.clone().normalize(),q=translated.q;
 near(translated.aoa,Math.atan2(-reported.dot(bu.clone().applyQuaternion(q)),reported.dot(bf.clone().applyQuaternion(q)))/rad,1e-9,lab+'live air-relative AoA');
 near(translated.beta,Math.asin(reported.dot(bx.clone().applyQuaternion(q)))/rad,1e-9,lab+'live sideslip');
 const down=recovery(id,-1),up=recovery(id,1);
 ok(down.clear+.06<up.clear&&down.clear<1.15,lab+'nose-down input restores attached flow earlier than holding pull');
 ok(down.f.airspeed>down.minSpeed+4&&down.minThrust>0&&down.minQdot>.998&&!down.f.crashed,
   lab+'continuous attitude, power and speed recovery; no snap');
 const again=recovery(id,-1);
 near(again.f.pos.distanceTo(down.f.pos),0,1e-10,lab+'deterministic trajectory');
 const tour=step(new Flight(id),{boost:true});ok(tour.stallState==='unavailable'&&tour.loadFactor===null,lab+'no fake tour readings');
 const vacuum=step(new Flight(id).reset(u,90,400000));ok(vacuum.stallState==='unavailable'&&vacuum.thrustN===0,lab+'no atmosphere at orbit');
 log.push({civil:id,crestLift:crest.lift.toFixed(2),separatedLift:high.lift.toFixed(2),crestDrag:crest.drag.toFixed(2),separatedDrag:high.drag.toFixed(2),
     sameThrust:true,clearDownS:down.clear.toFixed(3),clearPullS:up.clear.toFixed(3)});
}
console.table(log);console.log(count+' V6 civilian game aero checks passed (not a flight-training model).');
