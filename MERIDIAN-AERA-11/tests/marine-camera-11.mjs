// Storm tracking and a piloted crossing of the moving air/water boundary.
// Run with node tests/marine-camera-11.mjs
import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.min.js';
import {R} from '../terrain.js';
import {WeatherSystem} from '../weather.js';
import {MarineState} from '../marine-physics.js';
import {buildMarineModel} from '../marine-models.js';
import {sampleOceanWaves} from '../ocean-waves.js';
import {VehicleCameraRig} from '../camera-feel.js';

// Fixed storm track with a level bed isolates lens and hull motion.
const wx=new WeatherSystem(35),bed=()=>90,heading=67.49555,dt=1/60;
const site=new T.Vector3(.81963135298533,.51114315552918,-.25872208981668).normalize();
const sub=new MarineState('sub',bed,site);

// Freeze a deep trough and vary only the pilot's depth. Advancing the
// climb through the blend layer must never drive the capsule downward.
let prior=-Infinity;
for(let n=80;n>=0;n--){
 const depth=n/8;
 sub.reset(site,heading,-depth).setOceanEnvironment(wx,true,4.4);
 assert(sub.waveHeight<-2.5&&sub.altitude>prior,'reversed climb at '+depth);
 assert.equal(sub.depth,depth);
 if(depth>=8)assert.equal(sub.altitude,-depth);
 prior=sub.altitude;
}
assert.equal(sub.altitude,sub.waveHeight);

function track(id,mode,orbit){
 const cam=new T.PerspectiveCamera(orbit.cinema?33:65,16/9,.1,1e8);
 const rig=new VehicleCameraRig(T,cam,()=>0,bed),q=new T.Quaternion();
 const point=new T.Vector3(),sample={};
 const stats={minHeight:Infinity,minGap:Infinity,step:0,second:0,turn:0,crossings:0};
 let last,delta,wet;
 function frame(s,mount){
  const eye=rig.update(s,s.pos,dt,mode,orbit,mount);
  const height=eye.length()-R;
  const gap=height-s.waveStrength*sampleOceanWaves(point.copy(eye).normalize(),s.time,sample,s.seaEnvironment).height;
  // Same local margins as MarineDisplay.prepareMedium over open water.
  const below=gap<(wet?-.045:-.14);
  if(mode===1){
   point.fromArray(mount.seat).applyQuaternion(s.q).add(s.pos);
   assert(point.distanceTo(eye)<1e-7,id+' eye moved off seat');
  }
  if(last!==undefined){
   if(wet!==below)stats.crossings++;
   const d=height-last;
   stats.step=Math.max(stats.step,Math.abs(d));
   if(delta!==undefined)stats.second=Math.max(stats.second,Math.abs(d-delta));
   stats.turn=Math.max(stats.turn,cam.quaternion.angleTo(q));
   delta=d;
  }
  stats.minHeight=Math.min(stats.minHeight,height);
  stats.minGap=Math.min(stats.minGap,gap);
  last=height;wet=below;q.copy(cam.quaternion);
 }
 return {stats,frame};
}

function sail(s,seconds,cinema){
 const id=s.profile.id,mount=buildMarineModel(id).camera;
 const views=[track(id,1,{}),track(id,0,{}),track(id,0,{followScale:.75}),track(id,0,{cinema})];
 for(let i=0;i<seconds*60;i++){
  s.setOceanEnvironment(wx,true,s.time);
  const input=id==='sub'?{pitch:i<540||i>=840?1:-1}:{};
  s.step(dt/2,input);s.step(dt/2,input);
  for(const view of views)view.frame(s,mount);
 }
 return views.map(view=>view.stats);
}

const boat=new MarineState('speedboat',bed,site).reset(site,heading+180);
const surface=sail(boat,15,{azimuth:1.08,elevation:.245,zoom:.5});
for(const view of surface)assert(view.minGap>.5&&view.second<.01,'abrupt chase stop');
for(const view of surface.slice(1))assert(view.minHeight>=1.6-1e-6);
assert(surface[1].minHeight<1.61,'chase reaches the clearance guard');

const dive=sail(sub.reset(site,heading),23,{azimuth:2.15,elevation:.205,zoom:.5});
assert.equal(sub.depth,0);
for(const view of dive)assert.equal(view.crossings,3,'surface, dive and surface again');
assert(dive[3].step<.22&&dive[3].turn<.027,'abrupt lens tilt on surfacing');
console.log({chaseSecondDifferenceM:surface[1].second,filmStepM:dive[3].step,
 crossings:dive.map(view=>view.crossings)});
