// Exercise the same water tangent, pressure history and particle velocity
// as the live emitter. No renderer or browser required.
import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.min.js';
import {R} from '../terrain.js';
import {WeatherSystem} from '../weather.js';
import {findSeaFront} from '../ocean-floor.js';
import {MarineState,MARINE_PROFILES} from '../marine-physics.js';
import {MarineDisplay} from '../marine-environment.js';
import {BOW_STATION,createOceanWaveFrame,evaluateOceanFrame,writeOceanWaveFrame} from '../ocean-waves.js';

const same=(a,b,tol=1e-7)=>assert(Math.abs(a-b)<tol,`${a} vs ${b}`);
const weather=new WeatherSystem(35),{unit,heading}=findSeaFront(weather,0,true);
const frame=createOceanWaveFrame(),up=new T.Vector3(),fwd=up.clone(),right=up.clone(),q={};
let count=0,orbital=0;
for(const id of ['speedboat','yacht','earthrace','seashadow','zumwalt','lun']){
 const s=new MarineState(id,()=>120,unit).reset(unit,heading);
 for(let i=0;i<128;i++){
  // A weather transition, a turn and a brake all change the launch sample.
  if(i)s.setOceanEnvironment(weather,i<76,s.time+4.2);
  s.step(i%2?1/120:1/30,{yaw:i<80?.78:-.9,throttleUp:i<50,brake:i>98});
  const w=s.bowWater,g=s.waveStrength,arm=BOW_STATION*s.profile.length;
  up.copy(s.pos).normalize();
  fwd.set(0,0,-1).applyQuaternion(s.q).projectOnPlane(up).normalize();
  right.crossVectors(fwd,up).normalize();
  writeOceanWaveFrame(up,s.time,fwd,right,frame,s.seaEnvironment);
  evaluateOceanFrame(frame,arm,0,q);
  same(w.height,g*q.height);same(w.foreSlope,g*q.slopeX);same(w.sideSlope,g*q.slopeZ);
  same(w.particleRise,g*q.particleVerticalVelocity);
  same(w.encounterRate,g*(q.verticalVelocity+s.horizontalSpeed*q.slopeX-arm*s.rates.y*q.slopeZ));
  same(w.height-s.altitude-arm*Math.tan(s.pitchAngle*Math.PI/180),s.bowImmersion);
  orbital=Math.max(orbital,Math.abs(w.particleRise-g*q.verticalVelocity));count++;
 }
}
assert(orbital>.004,'particle velocity was replaced by the rise at a fixed point');

// Prescribe a linear plane and unequal sides. The same packet must keep
// its launch height while the bow crosses the next crest at variable dt.
const origin=unit.clone().multiplyScalar(R),east=new T.Vector3(unit.z,0,-unit.x).normalize();
const boat={marine:true,profile:MARINE_PROFILES.speedboat,pos:origin.clone(),vel:east.clone().multiplyScalar(12),
 bowImmersion:.04,bowSideSlope:.066,bowEntrySpeed:.49,
 bowWater:{height:0,foreSlope:0,sideSlope:0,particleRise:0,encounterRate:.48}};
const display=new MarineDisplay(new T.Scene(),{setVesselDisplay(){},clearVesselDisplay(){}},unit);
const spray=display.bowSpray;
function update(t,shift=origin,low=false){
 const dt=t-display._clock.value;display._clock.value=t;boat.time=t;
 boat.pos.copy(origin).addScaledVector(east,t*12).setLength(R);
 const w=boat.bowWater;
 w.height=.15+.48*t;w.foreSlope=.07-.04*t;w.sideSlope=-.05+.11*t;w.particleRise=.38-.57*t;
 display._trail(boat,shift,Math.max(0,dt));
 assert.equal(spray.show(boat,low),low?288:768);
 return spray.points.material.uniforms;
}
function release(u,age){
 const dt=u.uSampleAge.value;
 const location=age<dt?age/dt:1+(age-dt)*10;
 const i=Math.floor(location)*8,t=location%1,a=u.uContact.value;
 return Array.from({length:8},(_,k)=>(1-t)*a[i+k]+t*a[i+k+8]);
}
try{
 const birth=.22;
 let u=update(0),previous;
 assert(u.uContact.value instanceof Float32Array);
 assert.equal(u.uContact.value.byteLength,352);
 const storage=u.uContact.value;
 for(const t of [.018,.10,.14,.28,.33,.41,.62,.65,.84,.87,.925,.955]){
  u=update(t);
  const current=release(u,0);
  same(current[0],boat.bowWater.height);
  same(current[4],u.uBow.value.x);same(current[5],u.uBow.value.y);
  assert.equal(storage,u.uContact.value);
  assert(release(u,.891).every(Number.isFinite),'longest seed exceeds stored contacts');
  if(t<.33)continue;
  const launched=release(u,t-birth);
  same(launched[0],.15+.48*birth);same(launched[1],.07-.04*birth);
  same(launched[2],-.05+.11*birth);same(launched[3],.38-.57*birth);
  assert(launched[4]<launched[5]);
  if(previous)launched.forEach((v,i)=>same(v,previous[i]));
  previous=launched;
  // A hard change of heel, speed and entry rate only affects fresh spray.
  boat.bowSideSlope=-.07;boat.bowEntrySpeed=-1.08;boat.vel.setLength(7);
 }
 const held=storage.slice(),age=u.uSampleAge.value;
 update(.955,origin.clone().addScaledVector(east,73),true);update(.955);
 assert.deepEqual(storage,held);assert.equal(u.uSampleAge.value,age);
 assert(release(u,.01)[4]>release(u,.01)[5]);
 // Reverse the simulation clock. Old launch loads must not survive a restart.
 update(0);
 assert.equal(u.uSampleAge.value,0);
 for(const a of [.01,.53,.891]){
  const w=release(u,a);same(w[0],.15-.48*a);same(w[4],u.uBow.value.x);same(w[5],u.uBow.value.y);
 }
 display.reset();
 assert(!spray.points.visible);
 console.log('PASS bow contact, particle velocity, irregular launch history, helm, rebase and rewind',
  {samples:count,maxOrbitalCorrectionMps:orbital,launchBytes:held.byteLength});
}finally{display.dispose();}
