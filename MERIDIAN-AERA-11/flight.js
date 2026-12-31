/* Peregrine • civilian flight dynamics. ECEF metres/seconds; Y is north,
   longitude = atan2(-z,x). Body +X starboard, +Y up, -Z nose.
   No Euler-angle attitude integration or local-flat-Earth assumption. */
import {Vector3 as V, Quaternion as Q, Matrix4} from './vendor/three.module.min.js';

import {PROFILES,resolveProfile,KNOT,densityAt as atmosphere,soundSpeedAt,availableThrust,liftCoefficient,dragCoefficient,civilAeroID,flowSeparation,civilHandling} from './profiles.js';
import {groundEffect} from './flight-air.js';
import {WingIcing} from './wing-icing.js';
export {PROFILES};
export const FLIGHT_RADIUS = 6371000;
const R = FLIGHT_RADIUS, MU = 3.986004418e14, RHO = 1.225;
const DEG = 180/Math.PI, ZERO_GROUND = () => 0, N = new V(0,1,0);
const clamp = (x,a,b) => Math.max(a,Math.min(b,x));
const smooth = (a,b,x) => {x=clamp((x-a)/(b-a),0,1); return x*x*(3-2*x);};
const stepToward = (x,t,k,h) => x+(t-x)*(-Math.expm1(-k*h));
const accG = r => MU/(r*r);
const rollGain = (pressure,sep) => pressure*(1-.74*sep);
// C¹ upper bound on an incidence *command*, not on motion or forces.
// Matches x and cap exactly outside a narrow band either side of the knee.
function softCommandCap(x,cap,width) {
  if(x<=cap-width)return x;
  if(x>=cap+width)return cap;
  const e=cap+width-x;
  return cap-e*e/(4*width);
}
// Analytic lift/drag trim on the spherical planet; a few scalar iterations
// include Mach drag and small vertical thrust. Called on reset/assist only.
function equilibrium(p,h,rho=atmosphere(h),a=soundSpeedAt(h)) {
 const r=R+h,g=accG(r),cl=liftCoefficient(p,p.trim);
 let v=Math.min(285,Math.sqrt(2*p.mass*g/(rho*p.wingArea*cl)));
 for(let j=0;j<4;j++){
   const cd=dragCoefficient(p,p.trim,0,false,cl,v/a);
   v=Math.sqrt(g/(rho*p.wingArea/(2*p.mass)*(cl+cd*Math.tan(p.trim))+1/r));
 }
 return v;
}
function setWind(out,wind) {
 if(wind&&Number.isFinite(wind.x)&&Number.isFinite(wind.y)&&Number.isFinite(wind.z))out.copy(wind);
 else out.set(0,0,0);
}
function helperVectors() {return Array.from({length:27},()=>new V());}
export class Flight {
  constructor(id='business') {
    this.pos=new V();this.vel=new V();this.q=new Q();this.rates=new V();
    this._v=helperVectors();this._dq=new Q();this._targetQ=new Q();this._basis=new Matrix4();
    this._track=new V();this._groundNormal=new V();this.airVelocity=new V();this._wind=new V();
    this.setProfile(id);this.reset(new V(1,0,0),90,this.profile.spawnAltitude);
  }
  // Selection is explicit: callers normally follow with reset() at a safe
  // location. This never silently discards an active position.
  setProfile(id='business'){
    this.profile=resolveProfile(id);this.afterburner=false;this.afterburnerLevel=0;
    this.civilAero=civilAeroID(this.profile.id);
    this.icing=new WingIcing(this.profile);
    this.handling=this.civilAero?civilHandling(this.profile.id):null;
    this.stallState='unavailable';this.stallSeverity=0;this.stallAngleDeg=null;this.controlAuthority=0;this.loadFactor=null;
    return this;
  }
  clearIcing(){
    this.icing.reset();
    // H can switch off weather during pause. Recompute the stall margin
    // and authority immediately, without integrating another force step.
    this._report();
  }
  _setAir(air){
    this._densityFactor=this.civilAero&&Number.isFinite(air?.densityFactor)&&air.densityFactor>0?air.densityFactor:1;
    this._soundFactor=this.civilAero&&Number.isFinite(air?.soundFactor)&&air.soundFactor>0?air.soundFactor:1;
  }
  // Altitude is MSL. UnitDir may be any finite non-zero direction.
  reset(unitDir, headingDeg=90, altitude=this.profile.spawnAltitude,wind=null,air=null) {
    const p=this.profile,TRIM=p.trim,CLEARANCE=p.clearance;
    setWind(this._wind,wind);
    this._setAir(air);
    this.icing.reset();
    this.groundEffect=0;
    if(!unitDir||![unitDir.x,unitDir.y,unitDir.z,headingDeg,altitude].every(Number.isFinite)) throw new TypeError('Invalid flight reset');
    const [u,east,north,track,right,nose,up,back]=this._v;
    u.copy(unitDir); if(u.lengthSq()<1e-20)throw new RangeError('Zero radial direction');u.normalize();
    this._frame(u,east,north);
    const h=headingDeg/DEG;
    track.copy(north).multiplyScalar(Math.cos(h)).addScaledVector(east,Math.sin(h)).normalize();
    this._track.copy(track);
    right.crossVectors(track,u).normalize();
    nose.copy(track).multiplyScalar(Math.cos(TRIM)).addScaledVector(u,Math.sin(TRIM)).normalize();
    up.crossVectors(right,nose).normalize();
    this.q.setFromRotationMatrix(this._basis.makeBasis(right,up,back.copy(nose).negate())).normalize();
    altitude=Math.max(CLEARANCE,altitude);this.pos.copy(u).multiplyScalar(R+altitude);
    // Analytic near-level trim; gravity and forward thrust's small vertical
    // component both count. Curved-path centripetal acceleration is included.
    const rho=atmosphere(altitude)*this._densityFactor,cl=liftCoefficient(p,TRIM);
    const sound=soundSpeedAt(altitude)*this._soundFactor;
    const v0=altitude>82000?Math.sqrt(MU/(R+altitude)):Math.min(equilibrium(p,altitude,rho,sound),Math.max(285,p.maxMach*sound));
    this.vel.copy(track).multiplyScalar(v0).add(this._wind);
    const mach=v0/sound,cd=dragCoefficient(p,TRIM,0,false,cl,mach);
    const mt=availableThrust(p,rho,v0,mach);
    this.throttle=mt>0?clamp(rho*v0*v0*p.wingArea*cd/(2*mt*Math.cos(TRIM)),0,1):0;
    this.enginePower=this.throttle;this.afterburnerLevel=0;this.afterburner=false;
    this.thrustN=mt*this.enginePower;
    this.rates.set(0,0,0);this.crashed=false;this.grounded=false;this.stalled=false;this.airbrake=false;this.stickPitch=0;this.stickRoll=0;
    this.assist='off';this._assistRequested='off';this.lastImpact=null;this.time=0;
    this._surface=air?.groundM??0;this._groundNormal.copy(u);this._vt=v0;this._vr=0;
    this.aoa=TRIM*DEG;this.beta=0;
    this._lastAeroLoad=this.civilAero&&altitude<82000?
      .5*rho*v0*v0*p.wingArea/p.mass*(cl*Math.cos(TRIM)+cd*Math.sin(TRIM))/accG(R+altitude):0;
    this._report();
    return this;
  }
  _frame(u,east,north) {
    east.crossVectors(N,u);
    if(east.lengthSq()<1e-22)east.set(0,0,-1);else east.normalize();
    north.crossVectors(u,east).normalize();
  }
  _report(){
    const [u,e,n,f,r,up,flat]=this._v; const radius=this.pos.length();
    u.copy(this.pos).multiplyScalar(1/radius);this._frame(u,e,n);
    f.set(0,0,-1).applyQuaternion(this.q);r.set(1,0,0).applyQuaternion(this.q);up.set(0,1,0).applyQuaternion(this.q);
    this.speed=this.vel.length();this.altitude=radius-R;this.agl=this.altitude-this._surface;
    this.verticalSpeed=this.vel.dot(u);this.lat=Math.asin(clamp(u.y,-1,1))*DEG;
    this.lon=Math.atan2(-u.z,u.x)*DEG;
    this.pitchAngle=Math.asin(clamp(f.dot(u),-1,1))*DEG;
    // At exact vertical heading and bank are undefined; carry the last valid
    // instrument reading until a plane-normal horizontal basis exists again.
    flat.copy(f).addScaledVector(u,-f.dot(u));
    if(flat.lengthSq()>1e-12){
      this.heading=(Math.atan2(flat.dot(e),flat.dot(n))*DEG+360)%360;
      this.bank=Math.atan2(-r.dot(u),up.dot(u))*DEG;
    }else{this.heading??=0;this.bank??=0;}
    this.airVelocity.copy(this.vel).sub(this._wind);
    this.airspeed=this.airVelocity.length();this.density=atmosphere(this.altitude)*this._densityFactor;
    this.indicatedSpeed=this.airspeed*Math.sqrt(this.density/RHO); // EAS approximation (not pitot CAS)
    this.mach=this.airspeed/(soundSpeedAt(this.altitude)*this._soundFactor);
    // A stopped electric motor allows the folding propeller to stow.
    this.engineRPM=this.profile.kind==='electric'?2400*Math.sqrt(this.enginePower):
      this.profile.shaftW?(this.profile.kind==='piston'?(.18+.82*this.enginePower)*2650:(.68+.32*this.enginePower)*1200):0;
    if(this.civilAero){
      // Report the *current* air-relative vector in the current body frame,
      // never confuse pitch above the horizon with angle of attack.
      const p=this.icing.polar,air=this.airVelocity,chord=air.dot(f),normal=air.dot(up);
      if(this.assist!=='off'||this.grounded||this.crashed||this.density<.003*RHO||
         this.airspeed<.8||chord*chord+normal*normal<.09){
        this.stallState='unavailable';this.stalled=false;this.stallAngleDeg=null;
        this.stallSeverity=0;this.controlAuthority=0;this.loadFactor=null;
      }else{
        const a=Math.atan2(-normal,chord),crit=a<0?p.negativeStall:p.positiveStall;
        this.aoa=a*DEG;this.beta=Math.asin(clamp(air.dot(r)/this.airspeed,-1,1))*DEG;
        this.stallAngleDeg=crit*DEG;this.stallSeverity=flowSeparation(p,a);
        const vs=p.stallKts*KNOT,pressure=smooth(.16*vs,1.12*vs,this.indicatedSpeed);
        this.controlAuthority=rollGain(pressure,this.stallSeverity)*this.icing.roll;
        // Signed body-normal *aerodynamic* load from the last force step, in
        // local g units. Excludes gravity, engine thrust and ground reaction.
        this.loadFactor=this._lastAeroLoad;
        const ratio=Math.abs(a)/crit;
        this.stalled=ratio>=(this.stallState==='stalled'?.96:1);
        this.stallState=this.stalled?'stalled':ratio>=.83?'approach':'normal';
      }
    }
  }
  // dt <= 1 s per call, arbitrary fixed-frame substepping. Larger requests are
  // clamped deliberately (tab resumes should not replay minutes of physics).
  step(dt,c={},elevation=ZERO_GROUND) {
    if(this.crashed||!Number.isFinite(dt)||dt<=0)return;
    dt=Math.min(dt,1);
    if(this.icing.clean!==this.profile)this.icing=new WingIcing(this.profile);
    setWind(this._wind,c.wind);
    this._setAir(c.air);
    const mode=c.descend?'descent':c.boost?'ascent':'off';
    this.airbrake=mode==='off'&&!!c.brake;
    // Display-only control travel. Do not feed this filtering back into the
    // airframe response or infer a pilot command from a wind-induced bank.
    const follow=-Math.expm1(-dt*17);
    this.stickRoll+=follow*((mode==='off'?clamp(Number(c.roll)||0,-1,1):0)-this.stickRoll);
    this.stickPitch+=follow*((mode==='off'?clamp(Number(c.pitch)||0,-1,1):0)-this.stickPitch);
    if(Math.abs(this.stickRoll)<1e-5)this.stickRoll=0;
    if(Math.abs(this.stickPitch)<1e-5)this.stickPitch=0;
    const maxStep=mode!=='off'?.1:(this.pos.length()-R>85000?.25:1/60);
    const count=Math.max(1,Math.ceil(dt/maxStep)),h=dt/count;
    for(let i=0;i<count&&!this.crashed;i++){
      // Civil lever slew is independent of engine spool. Nonphysical tour and
      // other game skins retain the previous input contract.
      const lever=mode==='off'&&this.handling?this.handling.lever:.25;
      this.throttle=clamp(this.throttle+((c.throttleUp?1:0)-(c.throttleDown?1:0))*lever*h,0,1);
      if(mode==='off'){
        this._assistRequested=this.assist='off';this._normal(h,c,elevation);
      }else{
        if(this._assistRequested!==mode)this._beginTour(mode);
        // Tour acceleration is virtual and is never counted as engine thrust.
        this.afterburner=false;this.afterburnerLevel=0;this.thrustN=0;
        this.groundEffect=0;this._tour(h,c,elevation,mode);
      }
      this.time+=h;
    }
    this._report();
  }
  _beginTour(mode) {
    this.icing.reset();
    const [u,flat,e,n]=this._v;
    u.copy(this.pos).normalize();flat.copy(this.vel).addScaledVector(u,-this.vel.dot(u));
    this._vt=flat.length();this._vr=this.vel.dot(u);
    if(this._vt<1e-4){flat.set(0,0,-1).applyQuaternion(this.q);flat.addScaledVector(u,-flat.dot(u));}
    if(flat.lengthSq()<1e-10){this._frame(u,e,n);flat.copy(n);}
    this._track.copy(flat).normalize();this._assistRequested=mode;
    this.grounded=false;this.stalled=false;this.rates.set(0,0,0);
  }
  // Explicit NON-PHYSICAL sight-seeing assist: continuous geodesic transport,
  // rate-limited altitude and orbital-speed matching. No scaling or teleports.
  // It, not the air-breathing airplane, can supply energy in near vacuum.
  _tour(dt,c,ground,mode) {
    const [u,side,newU,newT,nose,rgt,bUp,back,probe]=this._v;
    const p=this.profile,TRIM=p.trim,CLEARANCE=p.clearance,r=this.pos.length(),alt=r-R;
    u.copy(this.pos).multiplyScalar(1/r);side.crossVectors(this._track,u).normalize();
    const steering=clamp((Number(c.yaw)||0)+.7*(Number(c.roll)||0),-1,1);
    const steer=steering*(.03+.16*(1-smooth(25000,130000,alt)))*dt;
    if(steer!==0)this._track.multiplyScalar(Math.cos(steer)).addScaledVector(side,Math.sin(steer)).normalize();
    const orbV=Math.sqrt(MU/r);
    // At 100 m AGL return in equilibrium for the local air density rather
    // than handing off near stall. Sample a short way ahead on rising terrain.
    const preview=.21;
    probe.copy(u).addScaledVector(this._track,Math.max(0,this._vt)*preview/r).normalize();
    const surfaceHere=ground(u),surfaceAhead=mode==='descent'?ground(probe):surfaceHere;
    // Short look-ahead gradient is feed-forward only near the ground. Without
    // it a position-only return loop visibly lags behind rising/falling hills.
    const surfaceTarget=surfaceHere+Math.max(0,surfaceAhead-surfaceHere)*.025;
    const wantedAlt=mode==='ascent'?400000:surfaceTarget+100;
    const e=wantedAlt-alt,cap=400+7500*smooth(2500,65000,alt);
    // In the guided low pass the vertical response must track both
    // sides of a narrow ridge. Match its time constant to half the preview
    // interval, with the tour's existing altitude-dependent speed ceiling.
    const follow=mode==='descent'?1-smooth(140,900,alt-surfaceHere):0;
    const terrainRate=follow*clamp((surfaceAhead-surfaceHere)/preview,-cap,cap);
    this._vr=stepToward(this._vr,clamp(e*(.45+.58*follow)+terrainRate,-cap,cap),2.4+7.1*follow,dt);
    const trimV=equilibrium(p,surfaceTarget+100);
    const alongWind=this._wind.dot(this._track),crossWind=this._wind.dot(side);
    const groundTrim=Math.max(trimV*.25,alongWind+Math.sqrt(Math.max(trimV*trimV*.04,trimV*trimV-crossWind*crossWind)));
    const wantV=groundTrim+(orbV-groundTrim)*smooth(600,165000,alt);
    this._vt=stepToward(this._vt,wantV,mode==='descent'?1.7:.62,dt);
    const theta=this._vt*dt/(r+this._vr*dt*.5),co=Math.cos(theta),si=Math.sin(theta);
    newU.copy(u).multiplyScalar(co).addScaledVector(this._track,si).normalize();
    newT.copy(this._track).multiplyScalar(co).addScaledVector(u,-si).normalize();
    this._surface=ground(newU);
    const alt2=Math.max(this._surface+CLEARANCE,alt+this._vr*dt);
    this.pos.copy(newU).multiplyScalar(R+alt2);
    this.vel.copy(newT).multiplyScalar(this._vt).addScaledVector(newU,this._vr);
    nose.copy(this.vel).addScaledVector(this._wind,-(1-smooth(12000,60000,alt2))).normalize();
    // Build the attitude in the air-track frame. Ground-track right is not
    // orthogonal to the nose in a crosswind and cannot form a rotation basis.
    rgt.crossVectors(nose,newU);
    if(rgt.lengthSq()<1e-10)rgt.crossVectors(newT,newU);
    rgt.normalize();
    // Recover atmospheric trim angle on approach; camera attitude follows a
    // continuous quaternion path even on a steep climb or polar crossing.
    nose.applyAxisAngle(rgt,TRIM*(1-smooth(10000,65000,alt2)));
    bUp.crossVectors(rgt,nose).normalize();
    this._targetQ.setFromRotationMatrix(this._basis.makeBasis(rgt,bUp,back.copy(nose).negate()));
    this.q.slerp(this._targetQ,1-Math.exp(-2.4*dt)).normalize();
    this._track.copy(newT);this.stalled=false;this.grounded=false;
    this.assist=mode==='ascent'?(Math.abs(e)<12?'orbit':'ascent'):(Math.abs(e)<6?'low':'descent');
    this.aoa=TRIM*(1-smooth(10000,65000,alt2))*DEG;this.beta=0;
  }
  _normal(h,c,ground) {
    const [rad,right,up,nose,vhat,lift,side,acc,axis,nextRad,tan,groundN,gA,gB,north,east]=this._v;
    const r=this.pos.length(),alt=r-R,rho=atmosphere(alt)*this._densityFactor,g=accG(r);
    rad.copy(this.pos).multiplyScalar(1/r);
    // Symmetric central-gravity kick / drift / kick. Unlike forward-Euler
    // position integration this preserves a 400 km circular orbit over laps.
    this.vel.addScaledVector(rad,-.5*g*h);
    const midStart=this._v[17].copy(this.vel);
    // Aerodynamics and instrumentation use velocity relative to the *air mass*.
    // Gravity, position integration, ground contact and landing use ground velocity.
    const air=this._v[16].copy(this.vel).sub(this._wind),spd=air.length(),mach=spd/(soundSpeedAt(alt)*this._soundFactor);
    const ice=this.icing;
    ice.step(h,c.air??c.icingAir,alt,spd);
    const p=ice.polar,TRIM=p.trim,CLEARANCE=p.clearance;
    right.set(1,0,0).applyQuaternion(this.q);
    up.set(0,1,0).applyQuaternion(this.q);nose.set(0,0,-1).applyQuaternion(this.q);
    if(spd>1e-5)vhat.copy(air).multiplyScalar(1/spd);else vhat.copy(nose);
    // Do not feed the half gravity kick (an integration intermediate) to the
    // stall/trim instruments as if it were an actual downward gust.
    const measured=this._v[18].copy(air).addScaledVector(rad,.5*g*h);
    const vAirRad=measured.dot(rad);
    if(measured.lengthSq()>1e-10)measured.normalize();else measured.copy(nose);
    const alpha=Math.atan2(-measured.dot(up),measured.dot(nose));
    const beta=Math.asin(clamp(measured.dot(right),-1,1));
    this.aoa=alpha*DEG;this.beta=beta*DEG;
    const civil=this.civilAero,vi=spd*Math.sqrt(rho/RHO),vs=p.stallKts*KNOT,authority=smooth(.16*vs,1.12*vs,vi);
    const thin=1-smooth(18000,60000,alt);
    const low=(1-smooth(.79*vs,1.08*vs,vi))*thin;
    // The alpha-recovery bias vanishes at extreme altitude and on the wheels;
    // there is intentionally no auto-upright roll/pitch clamp.
    const stallA=alpha<0?p.negativeStall:p.positiveStall;
    const sep=civil?flowSeparation(p,alpha):smooth(stallA,stallA+.24,Math.abs(alpha));
    if(!civil)this.stalled=!this.grounded&&thin>.13&&(low>.37||sep>.08);
    // Independent game-input sensitivity; physical force/velocity state is untouched.
    const feel=p.inputFeel;
    let pa=clamp(Number(c.pitch)||0,-1,1)*(feel?.[0]??1),ba=clamp(Number(c.roll)||0,-1,1)*(feel?.[1]??1),ya=clamp(Number(c.yaw)||0,-1,1)*(feel?.[2]??1);
    const handling=this.handling;
    if(civil){
      // Symmetric, bounded monotone shaping with unchanged full-stick gain.
      // No state survives player release; only actual angular inertia does.
      const shape=(value,gain)=>{const n=value/gain;return value*(1+(1-handling.curve)*(1-n*n));};
      pa=shape(pa,feel[0]);ba=shape(ba,feel[1]);ya=shape(ya,feel[2]);
    }
    // Reduced surface effectiveness acts on pilot commands only. Keep the
    // passive damping and recovery moments available through a stall.
    pa*=ice.pitch;ba*=ice.roll;ya*=ice.yaw;
    // A game trim aid varies the passive pitch moment only; it never writes
    // position, velocity or bank. Around wings-level, neutral-stick flight
    // it trims for weight minus vertical thrust and damps small flight-path
    // excursions. Clear turns, climbs, stalls and manual pitch fade it out.
    const capture=1-smooth(.08,.24,Math.abs(vAirRad)/Math.max(1,spd));
    const zAccel=clamp(-.20*capture*vAirRad,-.22*g,.22*g);
    const clFor1g=(p.mass*Math.max(0,g+zAccel-spd*spd/r)-this.thrustN*Math.sin(alpha))/
      (Math.max(.01,rho)*p.wingArea*.5*Math.max(100,spd*spd));
    const incidence=clamp((clFor1g-p.cl0)/p.clAlpha,-.09,Math.max(TRIM,.7*p.positiveStall));
    const trimMix=(1-smooth(.03,.35,Math.abs(pa)))*smooth(.30,.82,up.dot(rad))*smooth(.82,1.25,vi/vs)*capture;
    const targetTrim=TRIM+trimMix*(incidence-TRIM);
    let pRate,yRate,bRate,lowDamp=low;
    if(civil){
      // Same inertia through stall: change the continuous pitch/yaw/roll
      // moments, never snap the orientation or set an alpha/airspeed target.
      // Roll control degrades most; some pitch/yaw response remains for recovery.
      // In a deep sink the low-speed recovery moment aligns the nose
      // with the airflow. Blend out the level-flight trim offset with the
      // remaining dynamic pressure relative to the 1 g stall reference.
      const trimPressure=Math.min(1,(vi/vs)**2);
      const restoring=clamp(alpha-targetTrim*trimPressure,-1.10,1.10);
      lowDamp=low*smooth(.025*vs,.36*vs,vi);
      const assist=p.flightAssist,dynG=.5*rho*spd*spd*p.wingArea/(p.mass*g);
      const sr=-right.dot(rad),cr=up.dot(rad),horiz=Math.hypot(sr,cr);
      const sinBank=sr/Math.max(.001,horiz),cosBank=cr/Math.max(.001,horiz);
      // A light positive-g coordination aid for upright airborne turns only.
      // Feed forward a fraction of the level-turn load and angular velocity;
      // still bank/turn only by the integrated lift vector, never rotate the
      // velocity directly. Release outside usable speed, attitude or airflow.
      const coordination=this.grounded?0:assist*(1-sep)*capture*
        smooth(.4,.8,horiz)*smooth(.34,.74,cosBank)*smooth(.96,1.35,vi/vs)*
        (1-smooth(.08,.55,Math.abs(ya)))*(1-smooth(.10,.47,Math.abs(pa)));
      const cs=Math.max(.30,cosBank),turn=coordination*g*sinBank/(cs*Math.max(12,spd));
      const extraCl=coordination*(Math.min(p.maxG,1/cs)-1)/Math.max(.05,dynG);
      let cmd=targetTrim+extraCl/p.clAlpha+(1-.54*sep)*pa*p.pitchRate/2.15;
      if(!this.grounded&&measured.dot(nose)>.55&&dynG>.04){
        // CL*q*S/(m*g) positive-load command envelope. A gust or a pre-loaded
        // attitude may still exceed it; no hard clip on g, speed, alpha or q.
        const loadCap=(p.maxG/dynG-p.cl0)/p.clAlpha;
        const aoaCap=p.positiveStall*(1.30-.25*assist);
        // Civilian game input: retain the existing soft load/AoA protection and
        // full-stick endpoint, but distribute a positive analog command over
        // its available protected incidence range. The input curve remains
        // monotone; no extra tuning coefficient or structural G limit.
        const cap=Math.min(loadCap,aoaCap),width=.035*p.positiveStall;
        const cmdBase=targetTrim+extraCl/p.clAlpha;
        const pitchLimit=feel[0]*ice.pitch;
        const playerInc=(1-.54*sep)*pa*p.pitchRate/2.15,fullInc=(1-.54*sep)*pitchLimit*p.pitchRate/2.15;
        const loadDominance=smooth(0,width,aoaCap-loadCap);
        if(pa>0&&pa<pitchLimit&&fullInc>0&&loadDominance>0){
          const usableInc=Math.max(0,Math.min(fullInc,cap+width-cmdBase));
          const fraction=clamp(pa/(pitchLimit),0,1),ratio=usableInc/fullInc;
          // Rational remapping preserves small-input derivative and the full
          // endpoint. Only the load-limited region is compressed; the
          // low-speed/AoA-limited response and stall recovery are unchanged.
          if(ratio<1){
            const limited=ratio>0?fullInc*fraction*ratio/(ratio+(1-ratio)*fraction):0;
            cmd+=loadDominance*(limited-playerInc);
          }
        }
        // Civil turboprop, attached flow. At low EAS the saved trim support can
        // disappear faster than the added pull: d(smoothstep)/d(pa) <= 1.5/.32.
        // Blend no further than necessary toward linear trim handoff to remove
        // this sign reversal in the commanded incidence. Both endpoints stay
        // unchanged. Not a model of a physical ATR yoke, and no new airframe gain.
        if(p.id==='turboprop'&&pa>0&&pa<pitchLimit&&fullInc>0&&loadDominance<1){
          const u=pa/(pitchLimit),gate=smooth(.30,.82,up.dot(rad))*smooth(.82,1.25,vi/vs)*capture;
          const support=Math.max(0,incidence-TRIM)*gate;
          const maxLoss=support*(1.5*pitchLimit/(.35-.03));
          if(maxLoss>fullInc&&maxLoss>support){
            const need=clamp((maxLoss-fullInc)/(maxLoss-support),0,1);
            const originalLoss=smooth(.03,.35,pa);
            // Only engage when the native neutral trim aid is essentially fully available.
            // Do not reinterpret an already untrimmed low-speed or banked state.
            cmd+=smooth(1.25,1.28,vi/vs)*smooth(.96,1,gate)*(1-loadDominance)*(1-smooth(0,.08,sep))*need*support*(originalLoss-u);
          }
        }
        cmd=softCommandCap(cmd,cap,width);
      }
      // Holding a pull as the flight path rotates also needs a modest
      // pitch-rate feed-forward. Otherwise the model sheds the commanded
      // load even while the stick is fully held; it is not an altitude hold.
      const follow=assist*(1-sep)*smooth(.82,1.28,vi/vs)*smooth(.03,.38,pa)*
        smooth(.55,.85,measured.dot(nose));
      const pullG=clamp(dynG*(p.cl0+p.clAlpha*cmd)-1,0,p.maxG-1);
      const pitchFollow=this.grounded?0:follow*g*pullG/Math.max(12,spd);
      pRate=authority*(2.15*clamp(cmd-alpha,-1.10,1.10)+turn*sinBank+pitchFollow
        -sep*(.15+.09*assist)*handling.recovery*Math.sin(alpha))
        -(this.grounded?0:lowDamp*.70*Math.tanh(3.2*restoring));
      yRate=-authority*((1-.39*sep)*ya*p.yawRate+1.34*clamp(beta,-.9,.9)+turn*cosBank);
      bRate=-rollGain(authority,sep)*ba*p.rollRate;
    }else{
      pRate=authority*(pa*p.pitchRate-2.15*clamp(alpha-targetTrim,-.87,.87))
        -(this.grounded?0:low*.56*up.dot(rad)) - authority*sep*.24*Math.sign(alpha);
      yRate=-authority*(ya*p.yawRate+1.34*clamp(beta,-.9,.9));
      bRate=-authority*ba*p.rollRate;
    }
    // In vacuum actual angular momentum persists. Passive air damping tends
    // away with dynamic pressure; reaction control belongs to explicit tour.
    const av=this.rates,k=1-Math.exp(-(this.grounded?5:(authority*p.response+lowDamp*2.2))*h);
    if(civil&&!this.grounded){
      // Axis-dependent effective inertia: stable exponential relaxation.
      // Lower multiplier means a slower change in rate, not a speed cap.
      // Aerodynamic pressure remains the controlling response in thin air.
      const damping=authority*p.response+lowDamp*2.2;
      av.x=stepToward(av.x,pRate,damping*handling.inertia[0],h);
      av.y=stepToward(av.y,yRate,damping*handling.inertia[1],h);
      av.z=stepToward(av.z,bRate,damping*handling.inertia[2],h);
    }else{
      av.x+=(pRate-av.x)*k;av.y+=(yRate-av.y)*k;av.z+=(bRate-av.z)*k;
    }
    const rate=av.length();if(rate>1e-11){
      axis.copy(av).multiplyScalar(1/rate);this.q.multiply(this._dq.setFromAxisAngle(axis,rate*h)).normalize();
    }
    const sectionLift=liftCoefficient(p,alpha,sep);
    const cl=civil?sectionLift*(1-measured.dot(right)**2):sectionLift;
    // The previous contact sample is at the start of this drift. On the
    // very first step a caller can supply an elevated runway via ground().
    if(civil&&this.time===0)this._surface=ground(rad);
    this.groundEffect=civil?groundEffect(alt-this._surface,p.span,up.dot(rad),sep):0;
    const cd=dragCoefficient(p,alpha,beta,!!c.brake,cl,mach,sep)-p.cdInd*cl*cl*this.groundEffect;
    const qsm=.5*rho*spd*spd*p.wingArea/p.mass;
    lift.crossVectors(right,vhat);if(lift.lengthSq()>1e-12)lift.normalize();else lift.set(0,0,0);
    side.copy(right).addScaledVector(vhat,-vhat.dot(right));
    // Semi-implicit tangent lift can introduce kinetic energy at large dt.
    // Separate longitudinal work from normal forces: rotate the direction of
    // velocity by the transverse impulse, change speed by parallel force only.
    this.enginePower=stepToward(this.enginePower,this.throttle,p.spool,h);
    const ab=!!(p.abFactor&&c.afterburner&&this.throttle>=.85&&rho>.014);
    this.afterburnerLevel=stepToward(this.afterburnerLevel,ab?1:0,2.1,h);
    this.afterburner=ab;
    this.thrustN=this.enginePower*availableThrust(p,rho,spd,mach,this.afterburnerLevel);
    acc.copy(nose).multiplyScalar(this.thrustN/p.mass);
    acc.addScaledVector(lift,cl*qsm).addScaledVector(side,-.72*Math.sin(beta)*qsm);
    // Signed aerodynamic load only: lift, side force & drag exclude thrust.
    // The physical acceleration remains unchanged; this corrects telemetry.
    if(civil)this._lastAeroLoad=(cl*qsm*lift.dot(up)-.72*Math.sin(beta)*qsm*side.dot(up)-cd*qsm*vhat.dot(up))/g;
    const along=acc.dot(vhat),newSpd=Math.max(0,spd+(along-cd*qsm)*h);
    tan.copy(acc).addScaledVector(vhat,-along);
    if(spd>2){
      const a=tan.length();
      if(a>1e-9){
        const turn=Math.min(.40,a*h/Math.max(2,(spd+newSpd)*.5));
        vhat.multiplyScalar(Math.cos(turn)).addScaledVector(tan,Math.sin(turn)/a).normalize();
      }
      this.vel.copy(vhat).multiplyScalar(newSpd).add(this._wind);
    }else{
      // From rest, gravity and thrust must start motion in their own direction.
      this.vel.addScaledVector(acc,h).addScaledVector(vhat,-cd*qsm*h);
    }
    if(this.grounded){
      const gn=this._groundNormal;
      const into=this.vel.dot(gn);if(into<0)this.vel.addScaledVector(gn,-into);
      const v=this.vel.length();if(v>0)this.vel.multiplyScalar(Math.max(0,1-(c.brake?p.groundBrake:.27)*h/v));
      if(this.vel.dot(gn)>.25*g*h+.04){this.grounded=false;}
    }
    // Gravity is already centered; center the aero/engine displacement too.
    // This avoids a spurious +g*dt/2 climb at each perfectly trimmed step.
    this.pos.addScaledVector(midStart,.5*h).addScaledVector(this.vel,.5*h);
    const newR=this.pos.length();nextRad.copy(this.pos).multiplyScalar(1/newR);
    this.vel.addScaledVector(nextRad,-.5*accG(newR)*h);
    this._surface=ground(nextRad);const gap=newR-R-this._surface;
    if(gap>CLEARANCE+.12){this.grounded=false;return;}
    if(gap>CLEARANCE&&(!this.grounded||this.vel.dot(this._groundNormal)>.008)){this.grounded=false;return;}
    this._frame(nextRad,east,north);
    // Local surface normal from two central differences only on contact, using
    // the SAME authoritative function as the terrain. Tangential m/m slopes.
    const dx=4.0,dang=dx/newR;
    gA.copy(nextRad).addScaledVector(east,dang).normalize();gB.copy(nextRad).addScaledVector(east,-dang).normalize();
    const de=(ground(gA)-ground(gB))/(2*dx);
    gA.copy(nextRad).addScaledVector(north,dang).normalize();gB.copy(nextRad).addScaledVector(north,-dang).normalize();
    const dn=(ground(gA)-ground(gB))/(2*dx);
    groundN.copy(nextRad).addScaledVector(east,-de).addScaledVector(north,-dn).normalize();
    const impactSpeed=this.vel.length(),sink=-this.vel.dot(groundN);
    const tilt=Math.acos(clamp(up.dot(groundN),-1,1))*DEG;
    const fast=impactSpeed>p.touchdown,hard=sink>4.0,steep=tilt>17;
    if(!this.grounded&&(fast||hard||steep)){
      this.lastImpact={speed:impactSpeed,sink,tilt,reason:hard?'sink':steep?'attitude':'speed'};
      this.crashed=true;this.afterburner=false;this.afterburnerLevel=0;this.thrustN=0;this.vel.set(0,0,0);this.rates.set(0,0,0);this.stalled=false;
    }else{
      const out=this.vel.dot(groundN);if(out<=.28)this.vel.addScaledVector(groundN,-out);
      this.grounded=out<=.28;this.stalled=false;this._groundNormal.copy(groundN);
      if(this.grounded&&impactSpeed<8)this.rates.multiplyScalar(Math.exp(-5*h));
    }
    this.pos.copy(nextRad).multiplyScalar(R+this._surface+CLEARANCE);
  }
}
