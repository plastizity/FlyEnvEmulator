// node tests/civil-v22/contract.mjs [path-to-frozen-V20]
// No browser/network. No noncivil vehicle is flown. Forces/positions are not
// corrected after release. Optional V20 comparison consumes code read-only.
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
const base=fileURLToPath(new URL('../..',import.meta.url)),before=process.argv[2]&&resolve(process.argv[2]);
const ids=['trainer','turboprop','business','airliner','concorde'],dt=1/120,mu=3.986004418e14,g0=9.80665;
const round=(x,d=3)=>+x.toFixed(d);
const load=(root,name)=>import(pathToFileURL(resolve(root,name)).href);
async function assess(root,isNew){
 const {Flight,FLIGHT_RADIUS:R}=await load(root,'flight.js');
 const {PROFILES,KNOT,densityAt,dragCoefficient,liftCoefficient,soundSpeedAt,availableThrust}=await load(root,'profiles.js');
 const {Vector3:V,Quaternion:Q}=await load(root,'vendor/three.module.min.js');
 const u=new V(1,0,0),north=new V(0,1,0),nose=new V(0,0,-1),bodyX=new V(1,0,0),h=3000;
 // Ground-track angle in local tangent coordinates, NOT nose heading.
 function track(f){
   const r=f.pos.clone().normalize(),e=north.clone().cross(r).normalize(),n=r.clone().cross(e);
   return Math.atan2(f.vel.dot(e),f.vel.dot(n));
 }
 function turn(id,sgn){
   const f=new Flight(id).reset(u,90,h);f.q.multiply(new Q().setFromAxisAngle(nose,sgn*Math.PI/6));
   let prev=track(f),ratios=0,pathAngle=0,radSum=0,metric=0,load=0,n=0;
   for(let j=1;j<=30/dt;j++){
     f.step(dt,{});const angle=track(f),rate=Math.atan2(Math.sin(angle-prev),Math.cos(angle-prev))/dt;prev=angle;
     if(j>15/dt){
       const tasH=Math.sqrt(Math.max(0,f.speed*f.speed-f.verticalSpeed*f.verticalSpeed)),
         expected=(mu/f.pos.lengthSq())*Math.tan(f.bank*Math.PI/180)/tasH;
       ratios+=rate/expected;radSum+=tasH/Math.abs(rate);pathAngle+=Math.asin(f.verticalSpeed/f.speed)*180/Math.PI;
       metric+=f.bank*sgn;load+=f.loadFactor;n++;
       assert(f.bank*sgn>0&&rate*sgn>0&&!f.crashed&&Number.isFinite(radSum),id+' actual ground track and bank with consistent sign');
     }
   }
   return {turnRateBiasPct:round(100*(ratios/n-1),2),meanAchievedBankDeg:round(metric/n,2),
     meanPathRadiusM:round(radSum/n,1),meanFlightPathDeg:round(pathAngle/n,2),meanAeroNormalG:round(load/n)};
 }
 // Initialize attached 1-g state at a common normalized speed (2.1 x the
 // current *configuration's* Vs EAS) at 3 km. Then shut power, release the
 // speed fixture, hold full pitch and compare actual energy, g and response.
 function pull(id){
   const f=new Flight(id).reset(u,90,h),p=f.profile,r=R+h,g=mu/(r*r),rho=densityAt(h);
   const S0=2.1*p.stallKts*KNOT/Math.sqrt(rho/1.225),mach=S0/soundSpeedAt(h),
     qsm=.5*rho*S0*S0*p.wingArea/p.mass,need=(g-S0*S0/r)/qsm;
   let a=(need-p.cl0)/p.clAlpha;
   for(let i=0;i<10;i++){const cd=dragCoefficient(p,a,0,false,liftCoefficient(p,a),mach);
     a=(need-cd*Math.tan(a)-p.cl0)/p.clAlpha;}
   f.vel.normalize().multiplyScalar(S0);f.q.multiply(new Q().setFromAxisAngle(bodyX,a-p.trim));
   f.throttle=f.enginePower=0;f.thrustN=0;
   const energy=()=>.5*f.vel.lengthSq()-mu/f.pos.length(),e0=energy();
   let gm=-Infinity,at=0,initialG,above=0,min=Infinity;for(let j=1;j<=6/dt;j++){
     f.step(dt,{pitch:1});initialG??=f.loadFactor;min=Math.min(min,f.loadFactor);
     if(f.loadFactor>gm){gm=f.loadFactor;at=j*dt;}if(isNew&&f.loadFactor>p.maxG)above+=dt;
   }
   const loss=e0-energy();assert(Math.abs(initialG-1)<.05&&loss>0&&!f.crashed,id+' free 1-g unpowered pull: energy must decline');
   return {initialKTAS:round(S0/KNOT,1),initialAeroNormalG:round(initialG),peakAeroNormalG:round(gm),
     timeToPeakS:round(at),finalAeroNormalG:round(f.loadFactor),secondsAboveNewCommandReference:isNew?round(above):null,
     mechanicalEnergyLossJperKg:round(loss,1),finalKTAS:round(f.airspeed/KNOT,1),heightGainM:round(f.altitude-h,1)};
 }
 const result={};for(const id of ids){
   const p=PROFILES[id],cd=m=>dragCoefficient(p,p.trim,0,false,liftCoefficient(p,p.trim),m),eps=1e-6;
   const knees=[p.critMach,p.maxMach,p.maxMach+.025].map(k=>{
     const l=(cd(k)-cd(k-eps))/eps,r=(cd(k+eps)-cd(k))/eps;
     return {mach:k,leftSlope:round(l,6),rightSlope:round(r,6),difference:round(Math.abs(r-l),6)};
   });if(isNew) {
     assert(p.critMach<p.maxMach&&p.maxG>1&&p.flightAssist>0&&p.flightAssist<=1);
     assert(knees.every(k=>k.difference<.0002),id+' C1 both modeled drag knees');
   }
   const L=turn(id,-1),T=turn(id,1),G=pull(id);
   assert(Math.abs(L.turnRateBiasPct-T.turnRateBiasPct)<.03&&Math.abs(L.meanPathRadiusM-T.meanPathRadiusM)<1,id+' reciprocal turn symmetry');
   if(isNew) {
     assert(Math.abs(T.turnRateBiasPct)<6&&Math.abs(T.meanFlightPathDeg)<4,id+' 30 degree near-level coordinated band');
     assert(G.peakAeroNormalG<=p.maxG*1.08&&G.peakAeroNormalG>1.30,id+' same six-second positive-g command test (not arbitrary gusts)');
   }
   const rho=densityAt(h),s=p.stallKts*KNOT;
   const Lg=(n,h)=>{const rho=densityAt(h),tas=Math.sqrt(n)*s/Math.sqrt(rho/1.225);return .5*rho*tas*tas*p.wingArea*liftCoefficient(p,p.positiveStall)/(p.mass*g0);};
   for(const alt of [0,3000,8000])for(const n of [1,2])assert(Math.abs(Lg(n,alt)-n)<2e-7);
   assert(availableThrust(p,rho,s,s/soundSpeedAt(h))>0);
   result[id]={stallKEAS:p.stallKts,cruiseKTAS:p.cruiseKts,dragRiseMach:p.critMach,softOverspeedMach:p.maxMach,
      positiveControlLoadRefG:p.maxG??null,flightAssist:p.flightAssist??null,dragKnees:knees,turnRight:T,turnLeft:L,unpoweredPull:G};
 }return {result,profiles:PROFILES};
}
const now=await assess(base,true),old=before&&await assess(before,false);
if(old){
 for(const [k,p] of Object.entries(now.profiles))if(!ids.includes(k))assert.deepEqual(p,old.profiles[k],k+' original decorative game config');
 for(const id of ids) {
   const current=now.result[id],prev=old.result[id];
   assert(Math.abs(current.turnRight.turnRateBiasPct)<Math.abs(prev.turnRight.turnRateBiasPct),id+' paired turn improves');
 }
}
console.log(JSON.stringify({method:'Five civilian game profiles; still air; real Flight.step. 30-degree initial bank, no control afterwards; mean of 15–30 s. Reference g*tan(bank)/horizontal speed uses current true ground track and bank. Modest descent != perfectly level flight. Positive-g pull starts in attached 1-g flight relative to each configuration’s own 1-g Vs, 3 km, power off and no assist-to-400km. This is not a real/absolute speed or structural-envelope measurement. Drag knee derivatives are finite differences, static EAS identity is an algebra test. Others compared as unflown configurations only.',timeStepS:dt,current:now.result,...(old?{before:old.result}:{}),status:'PASS'},null,2));
