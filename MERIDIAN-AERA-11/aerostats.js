// Two civilian lighter-than-air vehicles only. ECEF, metres and seconds, nose -Z.
// Profiles are deliberately not fixed-wing polars: see docs/aerostats.md for provenance.
import {Vector3 as V, Quaternion as Q, Matrix4 as M} from './vendor/three.module.min.js';
import {densityAt,soundSpeedAt} from './profiles.js';
import {FLIGHT_RADIUS as R} from './flight.js';
const deg=180/Math.PI, kt=1852/3600, clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const axis=x=>Number.isFinite(x)?clamp(x,-1,1):0;
const approach=(x,t,tau,h)=>x+(t-x)*(-Math.expm1(-h/tau));
const northAxis=new V(0,1,0), zeroGround=()=>0;
const cruise=118/3.6, vmax=130/3.6;
export const AEROSTATS=Object.freeze({
 'hot-air-balloon':Object.freeze({id:'hot-air-balloon',name:'自由热气球',engineLabel:'燃烧器 · 无水平推进',description:'随所处高度的风漂流。↑ 暂时加热、↓ 放气；Shift / Ctrl 调节持续火力，响应有滞后。罗盘是吊篮方位，不是地面航迹。',kind:'balloon',length:17.893,clearance:14.10,spawnAltitude:420,cruiseKts:null,maxSpeedKts:null,throttleLabel:'持续火力'}),
 'lz-127':Object.freeze({id:'lz-127',name:'LZ 127 · 齐柏林伯爵号',engineLabel:'民用硬式飞艇 · 五台螺旋桨发动机',description:'Shift / Ctrl 调节动力，← / → 转向，↑ / ↓ 操纵升降舵。历史速度仅作稳态参考；转向、惯性为游戏近似。',kind:'airship',length:236.6,clearance:20.0,spawnAltitude:580,gameClimbFadeMSL:Object.freeze([1600,3500]),cruiseKts:cruise/kt,maxSpeedKts:vmax/kt,throttleLabel:'动力'})
});
export const isAerostat=id=>Object.hasOwn(AEROSTATS,id);
export class AerostatState{
 constructor(id){
  if(!isAerostat(id))throw new RangeError('Unknown civilian aerostat');
  this.profile=AEROSTATS[id];this.aerostat=true;this.marine=false;
  for(const s of ['pos','vel','rates','airVelocity','_dir','_u','_east','_north','_f','_side','_up','_back','_wind','_aim','_horizontal'])this[s]=new V();
  this.q=new Q();this._basis=new M();
 }
 reset(dir,hdg=90,alt=this.profile.spawnAltitude,wind=null){
  if(!dir||![dir.x,dir.y,dir.z,hdg,alt].every(Number.isFinite)||dir.lengthSq()<1e-18)throw new TypeError('Invalid aerostat reset');
  this.pos.copy(dir).normalize().multiplyScalar(R+Math.max(this.profile.clearance,alt));
  this._referenceAltitude=this.pos.length()-R;this._surface=0;this.time=0;
  this.grounded=this.crashed=this.stalled=this.afterburner=false;this.lastImpact=null;this.assist='off';this.stallState='unavailable';this.afterburnerLevel=0;this.stallAngleDeg=null;this.loadFactor=null;this.thrustN=null;
  this.throttle=this.profile.kind==='balloon'?.5:(cruise/vmax)**3;this.enginePower=this.throttle;
  this._climb=this._turn=this._nose=this._smoothedSteer=this._smoothedElev=0;
  this._frame();this._dir.copy(this._north).multiplyScalar(Math.cos(hdg/deg)).addScaledVector(this._east,Math.sin(hdg/deg));this._setWind(wind);
  this.vel.copy(this._wind).addScaledVector(this._dir,this.profile.kind==='balloon'?0:cruise);
  this.rates.set(0,0,0);this._read();return this;
 }
 _setWind(w){if(w&&Number.isFinite(w.x)&&Number.isFinite(w.y)&&Number.isFinite(w.z))this._wind.copy(w);else this._wind.set(0,0,0);}
 _frame(){const u=this._u.copy(this.pos).normalize(),e=this._east.crossVectors(northAxis,u);if(e.lengthSq()<1e-16)e.set(0,0,-1);else e.normalize();this._north.crossVectors(u,e).normalize();}
 _read(){
  this._frame();const u=this._u,f=this._dir;
  f.addScaledVector(u,-f.dot(u));if(f.lengthSq()<1e-15)f.copy(this._north);else f.normalize();
  this._side.crossVectors(f,u).normalize();
  this._f.copy(f).multiplyScalar(Math.cos(this._nose)).addScaledVector(u,Math.sin(this._nose));
  this._up.crossVectors(this._side,this._f);this.q.setFromRotationMatrix(this._basis.makeBasis(this._side,this._up,this._back.copy(this._f).negate())).normalize();
  this.lat=Math.asin(clamp(u.y,-1,1))*deg;this.lon=Math.atan2(-u.z,u.x)*deg;
  this.heading=(Math.atan2(f.dot(this._east),f.dot(this._north))*deg+360)%360;
  this.bank=0;this.pitchAngle=this._nose*deg;this.altitude=this.pos.length()-R;this.agl=this.altitude-this._surface;
  this.speed=this.vel.length();this.verticalSpeed=this.vel.dot(u);
  this.groundSpeed=this._horizontal.copy(this.vel).addScaledVector(u,-this.verticalSpeed).length();
  this.airVelocity.copy(this.vel).sub(this._wind);this.airspeed=this.airVelocity.length();this.density=densityAt(this.altitude);
  this.indicatedSpeed=this.airspeed*Math.sqrt(this.density/1.225);this.mach=this.airspeed/soundSpeedAt(this.altitude);
 }
 step(dt,c={},ground=zeroGround){
  if(!Number.isFinite(dt)||dt<=0||this.crashed)return;
  this._setWind(c.wind);const n=Math.ceil(Math.min(1,dt)*30),h=Math.min(1,dt)/n;
  const balloon=this.profile.kind==='balloon',up=axis(c.pitch),rudder=clamp(axis(c.yaw)+axis(c.roll),-1,1);
  for(let i=0;i<n;i++){
   this._frame();const u=this._u,dir=this._dir,alt=this.pos.length()-R;
   this.throttle=clamp(this.throttle+((c.throttleUp?1:0)-(c.throttleDown?1:0))*h*(balloon?.22:.15),0,1);
   const rel=this.airVelocity.copy(this.vel).sub(this._wind),wUp=this._wind.dot(u);
   const aVert=rel.dot(u),tasH=this._horizontal.copy(rel).addScaledVector(u,-aVert).length();
   this._side.crossVectors(dir,u).normalize();
   if(balloon){
    const heat=c.brake?0:clamp(this.throttle+.55*up,0,1);
    this.enginePower=approach(this.enginePower,heat,heat>this.enginePower?6:10,h);
    // Reduced buoyancy surplus around launch equilibrium, opposed by vertical drag.
    // Relative air density is evaluated against launch trim, not a model of one envelope.
    const d=densityAt(alt)/densityAt(this._referenceAltitude);
    const accel=9.80665*(d*(1+.14*(this.enginePower-.5))-1)-.16*aVert*Math.abs(aVert);
    this._climb=clamp(aVert+accel*h,-10,10);
    this._aim.copy(this._wind).addScaledVector(u,-wUp);
   }else{
    this.enginePower=approach(this.enginePower,c.brake?0:this.throttle,5,h);
    // P ∝ V³ in level steady flight with locally constant drag and efficiency.
    const v=vmax*Math.cbrt(this.enginePower);
    const authority=clamp(tasH/cruise,0,1);
    this._smoothedSteer=approach(this._smoothedSteer,rudder,2.5,h);
    this._smoothedElev=approach(this._smoothedElev,up,3,h);
    this._turn=approach(this._turn,.019*authority*this._smoothedSteer,6,h);
    const y=this._turn*h;dir.multiplyScalar(Math.cos(y)).addScaledVector(this._side,Math.sin(y)).normalize();
    this._nose=approach(this._nose,.105*authority*this._smoothedElev,8,h);
    // Unknown historical load-dependent ceiling. This *game* envelope fades
    // positive still-air climb only; downdrafts, updrafts, and descent stay live.
    const [fadeStart,fadeEnd]=this.profile.gameClimbFadeMSL;
    const z=clamp((alt-fadeStart)/(fadeEnd-fadeStart),0,1),climbFraction=1-z*z*(3-2*z);
    const command=tasH*Math.sin(this._nose);
    this._climb=approach(aVert,command>0?command*climbFraction:command,12,h);
    this._aim.copy(this._wind).addScaledVector(u,-wUp).addScaledVector(dir,v);
   }
   const hVert=this.vel.dot(u),horizontal=this._horizontal.copy(this.vel).addScaledVector(u,-hVert);
   horizontal.lerp(this._aim,-Math.expm1(-h/(balloon?5:35)));
   this.vel.copy(horizontal).addScaledVector(u,this._climb+wUp);
   // Reorient a tangent motion to the new tangent plane. Straight Euler steps at
   // airship speed otherwise create a small false climb even with neutral pitch.
   const vr=this._climb+wUp;
   this.pos.addScaledVector(this.vel,h);u.copy(this.pos).normalize();this.pos.copy(u).multiplyScalar(R+alt+vr*h);
   this.vel.addScaledVector(u,vr-this.vel.dot(u));const s=ground(u);
   this._surface=Number.isFinite(s)?Math.max(0,s):0;
   const floor=R+this._surface+this.profile.clearance+(balloon?0:Math.abs(Math.sin(this._nose))*this.profile.length*.5);
   this.grounded=this.pos.length()<=floor&&this.vel.dot(u)<=.01;
   if(this.pos.length()<floor){this.pos.copy(u).multiplyScalar(floor);this.vel.addScaledVector(u,-Math.min(0,this.vel.dot(u)));this.vel.multiplyScalar(Math.exp(-3*h));}
   dir.addScaledVector(u,-dir.dot(u)).normalize();this.time+=h;
  }
  this._read();
 }
}
