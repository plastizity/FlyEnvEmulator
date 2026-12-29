// MERIDIAN • fictional civilian craft, designed for a sightseeing game; NOT a
// marine navigation, dive planning, vessel engineering or training tool.
// Position in ECEF metres, time in seconds, speed in m/s, HUD angles in degrees.
// Radial zero is MEAN sea level; bow is local -Z, starboard +X and deck-up +Y.
// `depth` is the dive command datum (zero on surface craft); actual position
// and camera ride the hull. `surfaceRelativeDepth` references the local swell.
import {Vector3 as V,Quaternion as Q,Matrix4} from './vendor/three.module.min.js';
import {R} from './terrain.js';
import {UNDERWATER_PROFILES} from './dive-profiles.js';
import {oceanDepth,findOceanSpawn,reefClearDepth} from './ocean-floor.js';
import {BOW_STATION,sampleHullWaves,sampleOceanWaves,oceanWaveGain,createSeaEnvironment,sampleSeaHistory,mixSeaHistory,configureSea} from './ocean-waves.js';

const K=1852/3600,DEG=180/Math.PI,UP=new V(0,1,0),EPS=1e-7,GRAVITY=9.81;
const clamp=(x,l,h)=>Math.min(h,Math.max(l,x));
const near=(x,y,rate,h)=>x+(y-x)*(-Math.expm1(-rate*h));
// Analytic critically damped 2nd-order spring for a held target over h.
// Bounded even when JS frames arrive irregularly; settled values are invariant.
function spring(s,xKey,vKey,target,w,h,e){const d=s[xKey]-target,v=s[vKey],k=v+w*d;s[xKey]=target+(d+h*k)*e;s[vKey]=(v-w*h*k)*e;}
// The supporting surface moves between samples. Damping relative to a
// fraction of its encounter velocity lets the hull rise with long waves
// while inertia filters short chop. Exact solution for a ramp of speed u
// under x'' = w² (target - x) + 2w (carry*u - v).
function waveSpring(s,xKey,vKey,priorKey,target,w,carry,h){
 const prior=s[priorKey],u=(target-prior)/h,lag=2*(1-carry)*u/w;
 const d=s[xKey]-prior+lag,v=s[vKey]-u,k=v+w*d,e=Math.exp(-w*h);
 s[xKey]=target-lag+(d+h*k)*e;s[vKey]=u+(v-w*h*k)*e;s[priorKey]=target;
}
// Vertical span over which free-surface heave, pitch and roll fade.
const supportSpan=profile=>profile.id==='foil'?2.42:4.8;
const axis=x=>Number.isFinite(x)?clamp(x,-1,1):0;
const spec=o=>Object.freeze({...o,marine:true,kind:o.kind??'surface',throttleLabel:'动力',speedKts:o.maxSpeedKts,ref:null,refMetric:'虚构民用游戏设定，非实船性能或潜水参数'});
// Surface game settings only. Display scale and steering are independent of real vessels.
const surface=(id,name,description,length,span,clearance,cruiseKts,maxSpeedKts,turn,respond,wakeBeam,wakeLag)=>spec({
 id,name,description,engineLabel:'游戏水面动力',length,span,clearance,spawnAltitude:0,cruiseKts,maxSpeedKts,turn,respond,
 coast:.19,tilt:id==='earthrace'?6:id==='lun'?4:1.5,wakeBeam,wakeLag
});
export const MARINE_PROFILES=Object.freeze({
 speedboat:spec({id:'speedboat',name:'白浪 · 快艇',description:'灵活的双座观光快艇',engineLabel:'游戏舷外动力',cruiseKts:25,maxSpeedKts:47,spawnAltitude:0,span:2.80,length:8.65,clearance:.48,turn:.53,respond:.34,coast:.20,tilt:10}),
 yacht:spec({id:'yacht',name:'晨湾 · 游艇',description:'沉稳的巡游游艇',engineLabel:'游戏巡航动力',cruiseKts:12,maxSpeedKts:18,spawnAltitude:0,span:4.62,length:14.62,clearance:1.35,turn:.22,respond:.17,coast:.105,tilt:4}),
 sub:spec({id:'sub',kind:'submersible',name:'蓝晶 · 科考潜航器',description:'用于水下观光的虚构民用科考潜航器',engineLabel:'游戏电驱',cruiseKts:4,maxSpeedKts:7,spawnAltitude:-12,span:3.25,length:5.4,clearance:1.55,turn:.38,respond:.25,coast:.19,tilt:0,maxDepth:180,climbRate:2.2}),
 lun:surface('lun','Lun 地效飞行器','水面起步 · 持续加速自动掠海，减速回落',45,27.5,1.6,28,98,.28,.39,1.94,7.5),
 seashadow:surface('seashadow','Sea Shadow','多面体双体船 · 水面巡航',36,16.2,2.8,12,24,.21,.26,7.42,14),
 zumwalt:surface('zumwalt','朱姆沃尔特级','大型舰船 · 水面巡航',100,13.2,4.8,15,27,.135,.174,5.42,46),
 earthrace:surface('earthrace','Earthrace','穿浪三体船 · 高速水面航行',24,8,1.65,24,48,.46,.36,3.76,9),
 tug:spec({id:'tug',name:'赤岸 · 港作拖轮',description:'宽体工作船，低速回转灵活，惯性大，适合沿岸靠泊',engineLabel:'双全回转推进',
  cruiseKts:7.5,maxSpeedKts:13,spawnAltitude:0,span:5.5,length:13.2,clearance:1.80,turn:.56,respond:.205,coast:.23,tilt:3,wakeBeam:2.66,wakeLag:5.91}),
 foil:spec({id:'foil',name:'银梭 · 水翼渡船',description:'巡航时水翼托起船身，转向减速时船体落回水面',engineLabel:'双轴水翼推进',
  cruiseKts:26,maxSpeedKts:45,spawnAltitude:0,span:7.4,length:21,clearance:2.25,turn:.37,respond:.31,coast:.115,tilt:7,wakeBeam:2.24,wakeLag:9.71}),
 outrigger:spec({id:'outrigger',name:'潮汐 · 动力独木舟',description:'轻型动力独木舟，左舷单浮体抑制侧倾，松油门后迅速减速',engineLabel:'舷外机',
  cruiseKts:8,maxSpeedKts:22,spawnAltitude:0,span:3.6,length:7.8,clearance:.50,turn:.69,respond:.54,coast:.42,tilt:11,wakeBeam:.67,wakeLag:3.49}),
 ...UNDERWATER_PROFILES
});

// Steering and engine response for the player-controlled civilian craft.
// These coefficients express relative game response, not real vessel measurements.
// No geometry, water-datum, shared wave solution or collision constraints depend on them.
export const CIVIL_MARINE_FEEL=Object.freeze(Object.fromEntries(Object.entries({
 // Quick controls and broad speed-dependent steering; turns bleed some speed.
 speedboat:{gasRate:.36,rise:4.0,fall:4.7,driveLow:1.42,coastLow:.68,brake:1.95,pivot:.34,fastSteerLoss:.20,yawResponse:3.4,cornerLoss:.12,trim:3.6,accelTrim:1.3,attitudeResponse:3.0},
 // Heavy-feeling cruise; gradual thrust buildup, slow decay, deliberately sedate helm.
 yacht:{gasRate:.145,rise:1.25,fall:1.75,driveLow:1.02,coastLow:.58,brake:1.22,pivot:.29,fastSteerLoss:.11,yawResponse:1.25,cornerLoss:.065,trim:1.0,accelTrim:.65,attitudeResponse:1.3},
 // Sightseeing capsule: modest surge, easy low-speed reorientation, no induced roll.
 sub:{gasRate:.22,rise:2.4,fall:2.85,driveLow:1.26,coastLow:.86,brake:1.55,pivot:.52,fastSteerLoss:.32,yawResponse:1.9,cornerLoss:.045,trim:0,accelTrim:0,attitudeResponse:1.8},
 // Racing-style civilian display craft: builds speed smoothly, favors broad
 // turns at speed, and coasts strongly. No real craft specifications implied.
 earthrace:{gasRate:.24,rise:2.2,fall:1.55,driveLow:1.05,coastLow:.50,brake:1.25,pivot:.32,fastSteerLoss:.60,yawResponse:1.75,cornerLoss:.31,trim:1.75,accelTrim:.75,attitudeResponse:1.65},
 // Twin azimuth drives retain almost all helm authority at a standstill.
 tug:{gasRate:.19,rise:1.62,fall:1.89,driveLow:1.36,coastLow:.83,brake:1.48,pivot:.94,fastSteerLoss:.49,yawResponse:2.55,cornerLoss:.26,trim:.58,accelTrim:.42,attitudeResponse:1.42},
 // Low drag at cruise, limited high-speed steering, pronounced lift transition.
 foil:{gasRate:.22,rise:2.1,fall:1.82,driveLow:.96,coastLow:.92,brake:1.43,pivot:.18,fastSteerLoss:.52,yawResponse:1.67,cornerLoss:.35,trim:1.14,accelTrim:.82,attitudeResponse:1.72},
 // A light, direct tiller responds much faster than the long ferry.
 outrigger:{gasRate:.55,rise:5.6,fall:6.2,driveLow:1.49,coastLow:1.03,brake:2.6,pivot:.36,fastSteerLoss:.29,yawResponse:4.7,cornerLoss:.19,trim:2.9,accelTrim:1.19,attitudeResponse:4.1}
}).map(([id,p])=>[id,Object.freeze(p)])));
const gameSteeringScale=(feel,ratio)=> (feel.pivot+(1-feel.pivot)*Math.sqrt(ratio))*(1-feel.fastSteerLoss*ratio*ratio);

const wet=(fn,u)=>{if(Math.abs(u.y)>=.944)return 0;const d=fn(u);return Number.isFinite(d)?Math.max(0,d):0};
export class MarineState{
 constructor(id='speedboat',sampleDepth=oceanDepth,initialUnit=null){
  if(typeof sampleDepth!=='function')throw new TypeError('Expected a water-depth sampler');
  this.marine=true;this._sample=sampleDepth;
  this.pos=new V();this.vel=new V();this.q=new Q();this.airVelocity=new V();this.rates=new V();
  this._u=new V();this._track=new V();this._uc=new V();this._tc=new V();this._east=new V();this._north=new V();this._side=new V();this._probe=new V();this._beam=new V();
  this.seaEnvironment=null;this._seaPacket=createSeaEnvironment();this._seaSwitchTime=NaN;this._seaEnabled=null;this._seaFrom=createSeaEnvironment();
  this._wave={height:0,hullHeight:0,foreSlope:0,sideSlope:0,gx:0,gy:0,gz:0,verticalVelocity:0};
  this._bow=new V();this._deck=new V();this._right=new V();this._roof=new V();this._back=new V();this._basis=new Matrix4();
  this.setProfile(id);this.reset(initialUnit||findOceanSpawn(),90,this.profile.spawnAltitude);
 }
 // Optional shared water packet. Raw weather is sampled at the vessel, NEVER
 // the orbit camera. Only water samples change; propulsion/control/geometry do not.
 setOceanEnvironment(weather,enabled,worldTime){
  const first=!this.seaEnvironment,p=this._seaPacket;
  if(this._seaEnabled!==null&&!!enabled!==this._seaEnabled){
   this._seaSwitchTime=worldTime;mixSeaHistory(this._seaFrom,p,p,0);
  }
  this._seaEnabled=!!enabled;sampleSeaHistory(weather,enabled,this.pos,worldTime,p);
  const age=worldTime-this._seaSwitchTime;
  if(age>=0&&age<9){const z=age/9;mixSeaHistory(p,this._seaFrom,p,z*z*(3-2*z));}
  configureSea(p,this.pos,p.seed);
  p.timeOffset=worldTime-this.time;this.seaEnvironment=p;if(first&&this.time===0){this._wavePose(0,this.time,true);this._report();}return p;
 }
 setProfile(id='speedboat'){
  if(!Object.hasOwn(MARINE_PROFILES,id))throw new RangeError('Unknown marine craft: '+id);
  this.profile=MARINE_PROFILES[id];return this;
 }
 _compass(){
  this._east.crossVectors(UP,this._u);
  if(this._east.lengthSq()<1e-18)this._east.set(0,0,-1);else this._east.normalize();
  this._north.crossVectors(this._u,this._east).normalize();
 }
 _orient(headingDeg){
  this._compass();const a=headingDeg/DEG;
  this._track.copy(this._north).multiplyScalar(Math.cos(a)).addScaledVector(this._east,Math.sin(a)).normalize();
 }
 _keel(u,t,centerDepth){
  // The centre alone is insufficient for long craft turning beside a beach.
  // Four waterline support samples plus centre give a cheap game hull guard;
  // this is not a watertight mesh/hydrodynamic collision model.
  const ama=this.profile.id==='outrigger';
  const d=this.profile.length*.5/R,b=(ama?.64:this.profile.span*.5)/R;
  const lateral=this._beam.crossVectors(t,u).normalize(),q=this._probe,f=this._sample;
  let bed=Math.min(centerDepth,wet(f,q.copy(u).addScaledVector(t,d).normalize()),
   wet(f,q.copy(u).addScaledVector(t,-d).normalize()),
   wet(f,q.copy(u).addScaledVector(lateral,b).normalize()),
   wet(f,q.copy(u).addScaledVector(lateral,-b).normalize()));
  // The port float sweeps an arc wider than the main hull. Check both
  // ends as well as the centre, including during a stopped pivot.
  if(ama){
   for(let i=-1;i<=1;i++)bed=Math.min(bed,wet(f,q.copy(u).addScaledVector(t,i*d*.68)
    .addScaledVector(lateral,-2.99/R).normalize()));
  }
  if(this.profile.kind!=='submersible'||f!==oceanDepth)return bed;
  // The narrow skids can straddle a ridge. Sample the corners as well
  // as the centreline before reserving room for the reef and outcrops.
  for(let i=-1;i<=1;i+=2)for(let j=-1;j<=1;j+=2)
    bed=Math.min(bed,wet(f,q.copy(u).addScaledVector(t,d*.79*i).addScaledVector(lateral,b*.83*j).normalize()));
  return reefClearDepth(bed);
 }
 reset(unitDir,headingDeg=90,altitudeMSL=this.profile.spawnAltitude){
  if(!unitDir||![unitDir.x,unitDir.y,unitDir.z,headingDeg,altitudeMSL].every(Number.isFinite))throw new TypeError('Invalid marine reset');
  if(!unitDir.lengthSq||unitDir.lengthSq()<1e-16)throw new RangeError('Zero radial direction');
  const p=this.profile;this._u.copy(unitDir).normalize();this._orient(headingDeg);let sea=wet(this._sample,this._u),keel=this._keel(this._u,this._track,sea);
  // Explicit reset on dry ground is moved to a known safe area, never rendered
  // inside a beach. Normal sailing never relocates or teleports the vessel.
  if(keel<=p.clearance+EPS){const safe=findOceanSpawn(this._u);this._u.copy(safe).normalize();this._orient(headingDeg);sea=wet(this._sample,this._u);keel=this._keel(this._u,this._track,sea);}
  if(keel<=p.clearance+EPS)throw new RangeError('No navigable water at marine spawn');
  this.waterDepth=sea;this._keelDepth=keel;const underwater=p.kind==='submersible';
  this.depth=underwater?clamp(-altitudeMSL,0,Math.min(p.maxDepth,keel-p.clearance)):0;
  this.throttle=clamp(p.cruiseKts/p.maxSpeedKts,0,1);this.enginePower=this.throttle;
  this._speed=p.cruiseKts*K;this._vr=this._tilt=this._pitch=this._turn=0;
  this.seaEnvironment=null;this._seaEnabled=null;this._seaSwitchTime=NaN;this.time=0;this.crashed=false;this.grounded=false;this.stalled=false;this.afterburner=false;this.afterburnerLevel=0;
  this.assist='off';this.lastImpact=null;this.blockedBy=null;this.aoa=0;this.beta=0;this.mach=0;this.density=0;this.thrustN=0;
  this.bowImmersion=this.bowEntrySpeed=this.bowSideSlope=this._trimRate=0;
  this.bowWater={height:0,foreSlope:0,sideSlope:0,particleRise:0,encounterRate:0};
  this._supportHeight=this._supportPitch=this._supportRoll=0;
  this.glideHeight=this.glideRate=0;this.heave=this.heaveRate=this.wavePitch=this.waveRoll=this._wavePitchRate=this._waveRollRate=0;
  this._wavePose(0,0,true);this._report();return this;
 }
 step(dt,input={},_unusedTerrainElevation){
  // Only the sea-floor sampler can determine a water column. The optional flight
  // elevation callback is intentionally ignored: it clamps sea to 0 on V3/V4.
  if(!Number.isFinite(dt)||dt<=0)return this;
  dt=Math.min(dt,1);const count=Math.max(1,Math.ceil(dt*30)),h=dt/count;
  let turn=clamp(axis(input.roll)+axis(input.yaw),-1,1),vert=axis(input.pitch);
  const gas=(input.throttleUp?1:0)-(input.throttleDown?1:0),brake=!!input.brake;
  for(let i=0;i<count;i++){this._move(h,gas,turn,vert,brake);this.time+=h;this._wavePose(h,this.time,false);}
  this._report();return this;
 }
 _move(h,gas,steer,vert,brake){
  const p=this.profile,isSub=p.kind==='submersible',u=this._u,t=this._track,uc=this._uc,tc=this._tc,side=this._side;
  const feel=p.feel??CIVIL_MARINE_FEEL[p.id],vmax=p.maxSpeedKts*K,speedBefore=this._speed;
  // Keep the previous behavior unchanged for all other display craft.
  if(feel){
   this.throttle=clamp(this.throttle+gas*feel.gasRate*h,0,1);
   this.enginePower=near(this.enginePower,this.throttle,this.throttle>=this.enginePower?feel.rise:feel.fall,h);
   const priorRatio=clamp(this._speed/vmax,0,1);
   const corner=clamp(Math.abs(this._turn)/p.turn,0,1)*priorRatio*priorRatio;
   const target=brake?0:vmax*this.enginePower*(1-feel.cornerLoss*corner);
   // Extra drive authority at low speed fades smoothly at the top of the dial.
   // Coasting resistance grows with speed; brake retains the familiar game stop.
   const rate=brake?feel.brake:target>this._speed?p.respond*(feel.driveLow+(1-feel.driveLow)*priorRatio):p.coast*(feel.coastLow+(1-feel.coastLow)*priorRatio);
   this._speed=near(this._speed,target,rate,h);
   const ratio=clamp(this._speed/vmax,0,1);
   this._turn=near(this._turn,steer*p.turn*gameSteeringScale(feel,ratio),feel.yawResponse,h);
  }else{
   this.throttle=clamp(this.throttle+gas*.25*h,0,1);
   this.enginePower=near(this.enginePower,this.throttle,2.5,h);
   const target=brake?0:vmax*this.enginePower;
   this._speed=near(this._speed,target,brake?1.6:target>this._speed?p.respond:p.coast,h);
   const ratio=clamp(this._speed/vmax,0,1);
   this._turn=near(this._turn,steer*p.turn*(.29+.71*Math.sqrt(ratio)),isSub?2.1:2.7,h);
  }
  const ratio=clamp(this._speed/vmax,0,1);
  // All variants keep small stopped steering to escape the shoreline guard.
  const turn=this._turn*h;side.crossVectors(t,u).normalize();
  // Keep the last cleared orientation until the trial translation or a
  // stationary pivot passes its own support probes.
  const turned=side.multiplyScalar(Math.sin(turn)).addScaledVector(t,Math.cos(turn)).normalize();
  const dz=isSub?p.climbRate*(p.depthResponse??1):0;
  this._vr=near(this._vr,vert*dz,p.climbResponse??1.9,h);
  const raw=this.depth-this._vr*h;
  let newDepth=clamp(raw,0,isSub?Math.min(p.maxDepth,Math.max(0,this._keelDepth-p.clearance)):0);
  if(raw!==newDepth)this._vr=0;
  // Integrate along a great circle and parallel-transport its tangent; there is
  // no longitude-dependent tangent plane or discontinuity at the date line.
  const angle=this._speed*h/(R-.5*(newDepth+this.depth)),co=Math.cos(angle),si=Math.sin(angle);
  uc.copy(u).multiplyScalar(co).addScaledVector(turned,si).normalize();
  tc.copy(turned).multiplyScalar(co).addScaledVector(u,-si).normalize();
  const ahead=wet(this._sample,uc),keel=this._keel(uc,tc,ahead);this.blockedBy=null;
  const required=p.clearance+Math.max(0,-this.heave);
  if(keel<=required+EPS||(isSub&&newDepth>keel-p.clearance+EPS)){
   this.blockedBy=keel<=required+EPS?'shore':'floor';this._speed=0;
   if(p.id!=='outrigger'&&(!isSub||this._sample!==oceanDepth))t.copy(turned);
   else if(turn!==0){
    const pivot=this._keel(u,turned,this.waterDepth);
    if(pivot>required+EPS&&newDepth<=pivot-p.clearance){
     t.copy(turned);this._keelDepth=pivot;
    }
   }
  }else{
   u.copy(uc);t.copy(tc);this.waterDepth=ahead;this._keelDepth=keel;newDepth=Math.min(newDepth,Math.max(0,keel-p.clearance));
  }
  this.depth=newDepth;
  // Heel follows the lateral acceleration of the moving hull. A stopped
  // pivot has no banking force. Keep each profile's full-speed roll limit.
  const maxYaw=p.turn*(feel?gameSteeringScale(feel,1):1);
  const heel=Math.atan(this._speed*this._turn/GRAVITY)/Math.atan(vmax*maxYaw/GRAVITY);
  // The port outrigger only develops extra righting force on immersion.
  const support=p.id==='outrigger'&&heel<0?1/(1+.85*Math.min(1,-heel)):1;
  this._tilt=near(this._tilt,p.tilt*support*clamp(heel,-1,1),feel?.attitudeResponse??2.75,h);
  const trim=this._pitch;
  if(feel){
   // Propulsion trim and wave-induced pitch remain independent.
   const trimAccel=clamp((this._speed-speedBefore)/(h*1.6),-1,1);
   this._pitch=near(this._pitch,isSub?(p.diveTrim??11)*clamp(this._vr/dz,-1,1):feel.trim*ratio+feel.accelTrim*trimAccel,feel.attitudeResponse,h);
  }else{
   this._pitch=near(this._pitch,isSub?(p.diveTrim??11)*clamp(this._vr/dz,-1,1):(p.id==='speedboat'?3.6:1.0)*ratio,1.8,h);
  }
  this._trimRate=(this._pitch-trim)/h;
 }
 _wavePose(h,time,initial){
  const p=this.profile,u=this._u,t=this._track,S=this._wave;
  this.waveStrength=oceanWaveGain(this._keelDepth);
  if(p.kind==='submersible'){
   // Blend the surfaced capsule into the swell without moving its
   // observation port relative to the hull or inducing roll at depth.
   sampleOceanWaves(u,time,S,this.seaEnvironment);this.waveHeight=S.height*this.waveStrength;
   // The quintic has peak slope 1.875. A layer at least twice the
   // wave envelope prevents a trough reversing the climb command.
   // Round the transition from the usual 3 m to keep velocity continuous.
   const peak=(this.seaEnvironment?.maxHeight??0)*this.waveStrength;
   const layer=peak>2?2*peak:3+Math.max(0,peak-1)**2;
   const x=clamp(1-this.depth/layer,0,1),r=x*x*x*(x*(6*x-15)+10),prior=this.heave;
   this.heave=Math.max(p.clearance+this.depth-this._keelDepth,r*this.waveHeight);
   // Includes both the encounter rate along the moving path and changing depth
   // exposure. Surface datum and the pilot's depth command remain independent.
   this.heaveRate=initial||h<=0?0:(this.heave-prior)/h;return;
  }
  const side=this._side.crossVectors(t,u).normalize(),arm=BOW_STATION*p.length;
  sampleHullWaves(u,time,t,side,p.length,p.span,S,this.seaEnvironment,arm);
  const speedFraction=clamp(this._speed/(p.maxSpeedKts*K),0,1),fast=p.id==='speedboat'||p.id==='outrigger',g=this.waveStrength;
  this.waveHeight=S.height*g;
  // Smooth, speed-driven game transition. Stay within the marine shoreline guard.
  if(p.id==='lun'&&!initial){
   const t=clamp((speedFraction-.46)/.34,0,1);
   spring(this,'glideHeight','glideRate',4.8*t*t*(3-2*t),1.94,h,Math.exp(-1.94*h));
  }
  if(p.id==='foil'&&!initial){
   // The struts remain immersed. Lift builds with dynamic pressure and
   // eases during a tight turn while drag slows the vessel down.
   const pressure=speedFraction*speedFraction,corner=this._turn/p.turn;
   const t=clamp((pressure-.16)/.36,0,1);
   const target=.92*t*t*(3-2*t)*(1-.52*corner*corner);
   spring(this,'glideHeight','glideRate',target,2.45,h,Math.exp(-2.45*h));
  }
  const support=supportSpan(p);
  let height=S.hullHeight*g*(1-.94*this.glideHeight/support);
  let pitch=Math.atan(S.foreSlope*g)*(fast?.94+.13*speedFraction:.82+.03*speedFraction)*DEG;
  const roll=-Math.atan(S.sideSlope*g)*(fast?.96:.88)*DEG;
  if(initial){
   this.heave=this._supportHeight=height;
   this.wavePitch=this._supportPitch=pitch;
   this.waveRoll=this._supportRoll=roll;
  }else{
   // The planing bow takes a little extra load as it buries its shoulder
   // in the next crest. Release continuously as the stem clears the water.
   if(fast){
    // Compare water and hull at the same instant, including on coarse steps.
    const estimate=(this._pitch+this.wavePitch+h*this._wavePitchRate)/DEG;
    const wet=Math.max(0,g*S.bowHeight-this.heave-h*this.heaveRate-arm*Math.tan(estimate));
    const lift=.28*speedFraction*wet*wet/(.20+wet);
    height+=.32*lift;pitch+=Math.atan(lift/arm)*DEG;
   }
   const wh=fast?5.2+1.45*speedFraction:p.id==='tug'?2.44:2.8+.35*speedFraction;
   // At planing speed a rapid change in water slope acts over less of
   // the waterline. Filter attitude more than vertical hull motion.
   const wa=fast?4.35-.50*speedFraction:2.37+.26*speedFraction;
   const previous=this.heave,freeFallSpeed=this.heaveRate-GRAVITY*h;
   waveSpring(this,'heave','heaveRate','_supportHeight',height,wh,fast?.48:.39,h);
   // A retreating wave cannot pull the keel down faster than gravity.
   // Follow the free-fall parabola until pressure can support the hull.
   if(this.heaveRate<freeFallSpeed){
    this.heave=previous+(freeFallSpeed+.5*GRAVITY*h)*h;
    this.heaveRate=freeFallSpeed;
   }
   waveSpring(this,'wavePitch','_wavePitchRate','_supportPitch',pitch,wa,.20,h);
   waveSpring(this,'waveRoll','_waveRollRate','_supportRoll',roll,.78*wa,.14,h);
   // A hard shelf can rise more quickly than a damped hull can settle.
   const low=p.clearance-this._keelDepth;if(this.heave<low){this.heave=low;this.heaveRate=Math.max(0,this.heaveRate);}
  }
  // Measure at the forward spray shoulder in a horizontal waterline
  // frame. Positive values mean wetter, entering, and starboard lower.
  const contact=1-this.glideHeight/support,theta=(this._pitch+contact*this.wavePitch)/DEG;
  const pitchRate=(this._trimRate+contact*this._wavePitchRate-this.glideRate*this.wavePitch/support)/DEG;
  const waterRate=S.bowVerticalVelocity+this._speed*S.bowForeSlope+this._turn*arm*S.bowSideSlope;
  const slope=Math.tan(theta);
  // Water leaving the shoulder inherits the orbital velocity of the
  // particle. The contact load instead uses the rate at the moving bow.
  const water=this.bowWater;
  water.height=g*S.bowHeight;water.foreSlope=g*S.bowForeSlope;water.sideSlope=g*S.bowSideSlope;
  water.particleRise=g*S.bowParticleVerticalVelocity;water.encounterRate=g*waterRate;
  this.bowImmersion=water.height-this.heave-this.glideHeight-arm*slope;
  this.bowEntrySpeed=water.encounterRate-this.heaveRate-this.glideRate-arm*pitchRate*(1+slope*slope);
  this.bowSideSlope=water.sideSlope+Math.tan((this._tilt+contact*this.waveRoll)/DEG)/Math.cos(theta);
 }
 _report(){
  const u=this._u,t=this._track,p=this.profile;
  // `speed` / dial remain through-water propulsion (a stationary bobbing boat
  // is not making way). Inertial vel also includes heave and its own norm.
  this.sideSpeed=0;this.horizontalSpeed=this._speed;this.verticalSpeed=this._vr+this.heaveRate+this.glideRate;this.speed=Math.hypot(this._speed,this._vr);
  this.kinematicSpeed=Math.hypot(this._speed,this.verticalSpeed);
  this.throughWaterSpeed=this.speed;this.airspeed=this.speed;this.indicatedSpeed=this.speed;
  this.altitude=this.heave+this.glideHeight-this.depth;this.surfaceRelativeDepth=Math.max(0,this.waveHeight-this.altitude);
  this.bottomClearance=Math.max(0,this.waterDepth+this.altitude);this.agl=this.bottomClearance;
  this.onSurface=this.depth<.23&&this.glideHeight<1.45;this.submerged=p.kind==='submersible'&&!this.onSurface;
  this.nearShore=this.blockedBy==='shore'||this.waterDepth<Math.max(3,p.clearance*2.8);
  this.atFloor=p.kind==='submersible'&&(this.blockedBy==='floor'||this._keelDepth-this.depth<=p.clearance+.08);
  this.pos.copy(u).multiplyScalar(R+this.altitude);this.vel.copy(t).multiplyScalar(this._speed).addScaledVector(u,this.verticalSpeed);this.airVelocity.copy(this.vel);
  this.lat=Math.asin(clamp(u.y,-1,1))*DEG;this.lon=Math.atan2(-u.z,u.x)*DEG;this._compass();
  this.heading=(Math.atan2(t.dot(this._east),t.dot(this._north))*DEG+360)%360;
  const contact=1-this.glideHeight/supportSpan(p);
  this.bank=this._tilt+contact*this.waveRoll;this.pitchAngle=this._pitch+contact*this.wavePitch;
  const pitch=this.pitchAngle/DEG,roll=this.bank/DEG,bow=this._bow.copy(t).multiplyScalar(Math.cos(pitch)).addScaledVector(u,Math.sin(pitch));
  const s=this._side.crossVectors(t,u).normalize(),normal=this._deck.crossVectors(s,bow).normalize();
  this._right.copy(s).multiplyScalar(Math.cos(roll)).addScaledVector(normal,-Math.sin(roll));
  this._roof.copy(normal).multiplyScalar(Math.cos(roll)).addScaledVector(s,Math.sin(roll));
  this.q.setFromRotationMatrix(this._basis.makeBasis(this._right,this._roof,this._back.copy(bow).negate())).normalize();
  this.rates.set(this._wavePitchRate/DEG,-this._turn,-this._waveRollRate/DEG);this.engineRPM=p.kind==='submersible'?0:this.enginePower*1200;
 }
}
