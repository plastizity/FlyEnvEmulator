// Independent civilian game-flight acceptance. No manufacturer or pilot training
// claim. Black-box state is advanced through Flight.step; coefficients are NOT
// queried. The optional second checkout is a reference, not a target to modify.
// node tests/civil-attitude-qa.mjs [../planet-flight-v5]
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
const base=fileURLToPath(new URL('..',import.meta.url));
const ids=['trainer','turboprop','business','airliner'];
const DEG=Math.PI/180,h=1/120,flat=()=>0,round=x=>Number(x.toFixed(4));
async function run(path,isV6){
 const mod=s=>import(pathToFileURL(resolve(path,s)).href);
 const {Flight,FLIGHT_RADIUS:R}=await mod('flight.js'),{Vector3:V,Quaternion:Q}=await mod('vendor/three.module.min.js');
 const X=new V(1,0,0),Y=new V(0,1,0),nose=new V(0,0,-1),reports={}; 
 for(const id of ids){
  const make=()=>new Flight(id).reset(X,90,3500);
  const f=make(),p=f.profile,center=f.pos.clone(),track=f.vel.clone().normalize(),trim=f.q.clone(),v=f.vel.length(),aCrit=p.positiveStall,nominalThrottle=f.throttle;
  const pose=alpha=>trim.clone().multiply(new Q().setFromAxisAngle(X,alpha-p.trim));
  const input={}; // no assists, weather or manufactured normal/axial forces
  // A constrained virtual wind-tunnel jig for *game* force measurements.
  // It holds airspeed, attitude and position steady at each sample while the
  // model's separation/engine state evolves, then infers forces from delta-v
  // after subtracting central gravity and actual engine force. Same jig on V5.
  const jig=make();let maxSepStep=0;const measure=(alpha,steps=260)=>{
   const qq=pose(alpha),fw=nose.clone().applyQuaternion(qq);
   let normal=0,axial=0,valid=0,minThrust=Infinity,warning=0;
   for(let i=0;i<steps;i++){
    jig.q.copy(qq);jig.vel.copy(track).multiplyScalar(v);jig.pos.copy(center);jig.rates.set(0,0,0);
    jig.step(h,input,flat);
    if(isV6&&jig.civilAero){const s=jig.stallSeverity;assert(Number.isFinite(s)&&s>=0&&s<=1);
     }

    const delta=jig.vel.clone().addScaledVector(track,-v).divideScalar(h);
    // Only force *ratios* are asserted; g from free-fall at this fixed radius
    // differs negligibly from g0 and both paired comparisons share it.
    const aero=delta.addScaledVector(X,9.81*(R/(R+3500))**2).addScaledVector(fw,-jig.thrustN/p.mass);
    const up=aero.dot(X),back=-aero.dot(track);minThrust=Math.min(minThrust,jig.thrustN);
    
    if(i>=steps-20){normal+=up;axial+=back;valid++;warning+=Number(jig.stalled);}
   }
   return {up:normal/valid,drag:axial/valid,stalled:warning>valid/2,minThrust,angleObserved:Math.atan2(-jig.vel.dot(Y.clone().applyQuaternion(jig.q)),jig.vel.dot(nose.clone().applyQuaternion(jig.q)))/DEG,aoa:jig.aoa,sep:jig.stallSeverity,load:jig.loadFactor,state:jig.stallState,authority:jig.controlAuthority};
  };
  const low=measure(p.trim),peak=measure(aCrit),deep=measure(aCrit+28*DEG),reset=measure(p.trim,600);
  const slow=make();slow.vel.multiplyScalar(.13);slow.step(h,{},flat);
  if(isV6){
   assert(jig.civilAero,'4/4 civilian game profiles must activate the new solver');
   // Smoothness in the physical input: ramp continuously by 0.12°/step,
   // not an instantaneous discontinuous change to the prescribed attitude.
   const sweep=make();let prior=null;
   for(let i=0;i<=320;i++){sweep.q.copy(pose((2+.12*i)*DEG));sweep.pos.copy(center);sweep.vel.copy(track).multiplyScalar(v);sweep.rates.set(0,0,0);sweep.step(h,input,flat);
    if(prior!==null)maxSepStep=Math.max(maxSepStep,Math.abs(prior-sweep.stallSeverity));prior=sweep.stallSeverity;}
   assert.equal(low.state,'normal');assert.equal(deep.state,'stalled');assert.equal(reset.state,'normal');
   assert(deep.sep>low.sep+.5&&deep.authority<low.authority&&maxSepStep<.14,id+' continuous separation/control loss');
   assert(deep.load>0&&deep.load<peak.load&&Math.abs(deep.load-(deep.up*Math.cos(deep.aoa*DEG)+deep.drag*Math.sin(deep.aoa*DEG))/9.80665)<.14,id+' load-factor consistency');
   assert(!slow.stalled&&slow.stallSeverity<.25,id+' low speed alone is not an AoA stall');
   assert(Math.abs(low.aoa-low.angleObserved)<.02&&Math.abs(deep.aoa-deep.angleObserved)<.02,id+" telemetry from final pose");
   const neg=measure(-p.negativeStall-24*DEG);assert(neg.stalled&&neg.aoa<0&&jig.stallAngleDeg>0&&neg.load<0,id+' negative angle produces negative normal load');
   const reverse=make();reverse.q.copy(pose(-115*DEG));const q0=reverse.q.clone();reverse.step(h,input,flat);
   assert(reverse.aoa< -95&&q0.angleTo(reverse.q)<3*DEG,id+' no attitude/angle clamp at vertical');
  }
  assert(low.up>0&&peak.up>low.up*1.1&&deep.up<peak.up*.97,id+' high angle loses lift relative to onset');
  assert(deep.drag>low.drag*1.2&&deep.stalled&&!low.stalled&&!reset.stalled,id+' drag/separation and reattachment');
  assert(deep.minThrust>0&&Math.abs(jig.throttle-nominalThrottle)<1e-8,id+' stall is not an engine shutoff');
  // Free trajectory: same initial post-stall state both high and low speed;
  // verify no frame jumps to horizontal and neutral control exits separation.
  const release=make();release.q.copy(pose(aCrit+28*DEG));
  let wasStalled=false,lastQ=release.q.clone(),maxStepRad=0,worstNorm=0,lastStall=-1;
  const one=state=>{assert([...state.pos.toArray(),...state.vel.toArray(),...state.q.toArray(),state.aoa,state.speed].every(Number.isFinite));assert(!state.crashed);};
  for(let i=0;i<12/h;i++){
   release.step(h,{},flat);one(release);wasStalled||=release.stalled;if(release.stalled)lastStall=i*h;
   maxStepRad=Math.max(maxStepRad,lastQ.angleTo(release.q));lastQ.copy(release.q);
   worstNorm=Math.max(worstNorm,Math.abs(release.q.length()-1));
  }
  assert(wasStalled&&!release.stalled&&Math.abs(release.aoa)<aCrit/DEG,id+' neutral free recovery');
  assert(maxStepRad<4*DEG&&worstNorm<1e-8,id+' attitude is continuous and normalized');
  // Compare the effect of the same held control to a neutral twin at the same
  // test speed. This removes gravity/natural pitch-down effects from the result.
  function authority(factor){const a=make(),b=make();a.vel.multiplyScalar(factor);b.vel.multiplyScalar(factor);
   for(let i=0;i<.30/h;i++){a.step(h,{roll:.7},flat);b.step(h,{},flat);}
   return a.q.angleTo(b.q)/DEG;
  }
  const normalRoll=authority(1),slowRoll=authority(.29);
  // An additional *measured* same-speed control comparison: compare opposite
  // roll-stick inputs over a short release, rather than trusting the HUD value.
  function splitRoll(alpha){
   const left=make(),right=make();left.q.copy(pose(alpha));right.q.copy(left.q);
   for(let i=0;i<12;i++){left.step(h,{roll:-.7},flat);right.step(h,{roll:.7},flat);}
   return left.q.angleTo(right.q);
  }
  const highAngleRoll=splitRoll(aCrit+28*DEG)/splitRoll(p.trim);
  if(isV6)assert(highAngleRoll<.55&&highAngleRoll>.08,id+' actual opposed-control roll motion is attenuated at high AoA');
  for(const sign of [-1,1]){const slip=make(),right=new V(1,0,0).applyQuaternion(slip.q);
   slip.vel.copy(track).multiplyScalar(v*Math.cos(12*DEG)).addScaledVector(right,sign*v*Math.sin(12*DEG));slip.step(h,{},flat);
   assert(slip.beta*sign>10&&slip.beta*sign<14,id+' opposite cross-flow beta signs');}
  assert(normalRoll>.1&&slowRoll<normalRoll*.78,id+' lower aerodynamic control authority at low airspeed');
  const steady=make(),v0=steady.speed,z0=steady.altitude;
  for(let i=0;i<18/h;i++)steady.step(h,{},flat);
  assert(Math.abs(steady.altitude-z0)<5&&Math.abs(steady.speed-v0)<2&&!steady.stalled,id+' neutral trim');
  const banked=make();banked.q.multiply(new Q().setFromAxisAngle(nose,28*DEG));
  banked.step(h,{},flat);assert(Math.abs(banked.bank)>20,id+' no artificial instant auto-level');
  // Zero airspeed + finite thrust remains a defined case (no NaN/instant turn).
  const rest=make();rest.vel.set(0,0,0);rest.step(h,{},flat);one(rest);assert(rest.vel.dot(X)<0&&rest.thrustN>0&&rest.vel.length()<2);
  reports[id]={slowLevelCalledStall:slow.stalled,observedRollHighAoAVsTrim:round(highAngleRoll),...(jig.civilAero?{maxSeparationStepAt0p12Deg:round(maxSepStep),deepSeparationFraction:round(deep.sep)}:{}),liftFractionDeepVsPeak:round(deep.up/peak.up),dragDeepVsTrim:round(deep.drag/low.drag),stallPowerFraction:round(deep.minThrust/Math.max(1,low.minThrust)),neutralRecoveryLastStallS:round(lastStall),maxOrientationIncrementDeg:round(maxStepRad/DEG),uncommandedBankAfterOneStep:round(banked.bank),rollLowVsNominal:round(slowRoll/normalRoll),neutralTrimDeltaM:round(steady.altitude-z0)};
 }
 return reports;
}
const v6=await run(base,true),v5=process.argv[2]?await run(resolve(process.argv[2]),false):null;
console.log(JSON.stringify({description:'Four fictional civilian game aircraft; paired solver-only tests; no real-aircraft validation.',v6,...(v5?{v5}:{})},null,2));
