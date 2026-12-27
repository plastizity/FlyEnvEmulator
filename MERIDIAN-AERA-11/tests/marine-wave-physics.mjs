// V7: deterministic shared graphic/pose water field + bounded game buoyancy.
// node tests/marine-wave-physics.mjs [--bench] [--baseline=/path/to/marine-physics.js]
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';import {pathToFileURL} from 'node:url';import path from 'node:path';
import {Vector3 as V} from '../vendor/three.module.min.js';import {R} from '../terrain.js';
import {MarineState,MARINE_PROFILES} from '../marine-physics.js';
import {OCEAN_WAVES,OCEAN_WAVE_ENVELOPE,oceanWaveGain,createOceanWaveFrame,writeOceanWaveFrame,sampleOceanWaves,sampleHullWaves} from '../ocean-waves.js';
const eye=new V(1,0,0),axisY=new V(0,1,0);const dot=(v,x,y,z)=>v.x*x+v.y*y+v.z*z;
let checks=0;const ok=(b,s)=>{assert.ok(b,s);checks++;};const eq=(a,b,e,s)=>ok(Math.abs(a-b)<e,`${s}: ${a}, ${b} [${e}]`);
const dirs=[eye,new V(-1,.4,.10).normalize(),new V(.03,.998,-.007).normalize(),new V(-.999,-.02,1e-9).normalize(),new V(0,1,0),new V(0,-1,0)];
const plane=u=>{const x=new V().crossVectors(axisY,u);if(x.lengthSq()<1e-9)x.set(0,0,1);x.normalize();return [x,new V().crossVectors(x,u).normalize()];};
const offset=(u,x,z,a,b)=>u.clone().multiplyScalar(R).addScaledVector(x,a).addScaledVector(z,b).normalize();const bits={};
const frame=createOceanWaveFrame();assert.equal(OCEAN_WAVES.length,3);for(const u of dirs){const [x,z]=plane(u);for(const time of [0,.75,17.43,1301,18_031.39]){
 const h=sampleOceanWaves(u,time,{});ok(Object.values(h).every(Number.isFinite),'finite at any latitude');ok(Math.abs(h.height)<=OCEAN_WAVE_ENVELOPE,'bounded height');eq(dot(u,h.gx,h.gy,h.gz),0,1e-13,'spherical tangential slope');
 assert.deepEqual(h,sampleOceanWaves(u,time,{}));ok(writeOceanWaveFrame(u,time,x,z,frame)===frame,'frame fills caller buffer');
 const d=.013,A=sampleOceanWaves(offset(u,x,z,d,0),time,{}),B=sampleOceanWaves(offset(u,x,z,-d,0),time,{});
 eq((A.height-B.height)/(2*d),dot(x,h.gx,h.gy,h.gz),1.7e-6,'analytic surface gradient');
 eq((sampleOceanWaves(u,time+.002,{}).height-sampleOceanWaves(u,time-.002,{}).height)/.004,h.verticalVelocity,3e-6,'analytic stationary vertical velocity');
 for(const [a,b] of [[0,0],[-5,2],[21.2,-11.62]]){
  let w=0,wf=0;for(let j=0;j<3;j++){const k=frame.amplitude[j],phi=frame.phase[j]+frame.kX[j]*a+frame.kZ[j]*b;w+=k*Math.sin(phi);wf+=k*Math.cos(phi)*frame.kX[j];}
  const hh=sampleOceanWaves(offset(u,x,z,a,b),time,{});eq(w,hh.height,9e-6,'GPU-equivalent local crest');if(a===0&&b===0)eq(wf,dot(x,hh.gx,hh.gy,hh.gz),1.5e-7,'GPU tangent normal');
 }
 const hs=sampleHullWaves(u,time,z,x,8.65,2.80,{});eq(h.height,hs.height,1e-14,'same shared centre');
}}
for(const t of [0,1,100]){const a=new V(-1,.0,1e-11).normalize(),b=new V(-1,.0,-1e-11).normalize();eq(sampleOceanWaves(a,t,{}).height,sampleOceanWaves(b,t,{}).height,2e-5,'no date-line seam');}
assert.deepEqual([0,1.5,10,400].map(oceanWaveGain),[0,0,1,1]);eq(oceanWaveGain(5.8),.5,1e-13,'smooth shallow fade');
let delta=[];for(const id of ['speedboat','yacht']){
 const make=()=>new MarineState(id,()=>120,eye).reset(eye,90,0),s=make(),duplicate=make(),coarse=make(),fine=make();
 let maxH=0,maxP=0,maxR=0,maxDH=0,wiggle=0,maxTilt=0,prevH=s.heave;
 for(let j=0;j<5400;j++){
  const inp=j<1500?{}:j<2300?{yaw:.34,throttleUp:true}:j<2900?{yaw:-.41}:j<4000?{brake:true}:{};s.step(1/60,inp);duplicate.step(1/60,inp);
  const u=s.pos.clone().normalize();maxH=Math.max(maxH,Math.abs(s.heave));maxP=Math.max(maxP,Math.abs(s.wavePitch));maxR=Math.max(maxR,Math.abs(s.waveRoll));maxDH=Math.max(maxDH,Math.abs(s.heave-prevH));prevH=s.heave;wiggle+=Math.abs(s.heave);maxTilt=Math.max(maxTilt,Math.abs(s.bank));
  if(j%30===0){eq(s.pos.length()-R,s.heave,4e-8,'radial hull pose');eq(s.waveHeight,sampleOceanWaves(u,s.time,bits).height,1.2e-8,'time and wave coincide with shader');eq(s.q.length(),1,1e-12,'marine pose quaternion');eq(s.vel.length(),s.kinematicSpeed,2e-10,'inertial world motion');eq(s.depth,0,1e-12,'mean-depth datum');}
  assert(s.pos.equals(duplicate.pos)&&s.q.equals(duplicate.q),'repeat runs bit deterministic');
 }
 for(let j=0;j<1900;j++){coarse.step(1/30,{});for(let n=0;n<4;n++)fine.step(1/120,{});}
 assert(coarse.heave!==fine.heave);eq(coarse.heave,fine.heave,.020,'30/120 Hz hull response');eq(coarse.waveRoll,fine.waveRoll,.34,'30/120 Hz roll');eq(coarse.wavePitch,fine.wavePitch,.36,'30/120 Hz pitch');
 ok(maxH>.055&&maxH<=.597,'visible but bounded sea excursions');ok(maxP>.10&&maxR>.10&&maxP<9.3&&maxR<9.3&&maxTilt<20,'visible and bounded attitudes');ok(maxDH<.075&&wiggle/5400>.032,'no discontinuous heave');
 const restore=s.reset(eye,90,0),ref=make();assert(restore.pos.equals(ref.pos)&&restore.q.equals(ref.q)&&restore.time===ref.time&&restore.heaveRate===0);
 delta.push({id,peakHeaveM:+maxH.toFixed(3),peakWavePitchDeg:+maxP.toFixed(2),peakWaveRollDeg:+maxR.toFixed(2),peakStepM:+maxDH.toFixed(4),final30vs120HzM:+Math.abs(coarse.heave-fine.heave).toFixed(5)});
}
// At rest hulls continue rocking even when the propulsion dial is ~0.
for(const id of ['speedboat','yacht']){const s=new MarineState(id,()=>120,eye),ref=s.pos.clone();for(let j=0;j<1200;j++)s.step(1/60,{brake:true});let lo=Infinity,hi=-Infinity;
 const stopped=s.pos.clone().normalize();for(let j=0;j<900;j++){s.step(1/60,{brake:true});lo=Math.min(lo,s.heave);hi=Math.max(hi,s.heave);}ok(s.horizontalSpeed<1e-11&&s.speed<1e-11&&hi-lo>.20&&s.pos.clone().normalize().distanceTo(stopped)*R<.0001,'bobbing is not horizontal propulsion');}
// Coast transition, including an artificial abrupt shoal: no below-floor pose,
// no inland teleport; shallow support switches off, not a magic reversal.
for(const id of ['speedboat','yacht']){const p=MARINE_PROFILES[id],floor=u=>Math.max(0,10.5-u.y*R*.12);const s=new MarineState(id,floor,eye).reset(eye,0,0),prev=s.pos.clone();let maxHop=0;
 for(let i=0;i<1500;i++){s.step(1/60,{throttleUp:true});const keel=s._keelDepth;ok(keel+s.heave>=p.clearance-1e-6,'clearance in swell');maxHop=Math.max(maxHop,s.pos.distanceTo(prev));prev.copy(s.pos);}
 ok(s.nearShore&&s.blockedBy==='shore'&&s.speed===0&&s.waveStrength<.002&&Math.abs(s.heave)<.002&&maxHop<.60,'coast grounding stays stable');}
const sub=new MarineState('sub',()=>130,eye).reset(eye,0,-25);for(let i=0;i<1050;i++)sub.step(1/60,{});
eq(sub.altitude,-25,1e-8,'no invented deep buoyancy');eq(sub.waveRoll,0,1e-10,'no deep swell rolling');eq(sub.surfaceRelativeDepth,sub.waveHeight+25,1e-8,'local depth independent from mean-sea datum');
// Fully surfaced observation port tracks local swell, not a fixed 0m plane;
// a deep -> air -> deep crossing stays smooth without altering pilot controls.
const emerging=new MarineState('sub',()=>130,eye).reset(eye,90,-5),world=new V(),u=new V(),sample={};let minGap=Infinity,maxRiseStep=0;let prev=emerging.altitude;
for(let i=0;i<3200;i++){
 const up=i<1900;emerging.step(1/60,{brake:true,pitch:up?1:-1});
 maxRiseStep=Math.max(maxRiseStep,Math.abs(emerging.altitude-prev));prev=emerging.altitude;
 if(emerging.depth===0){eq(emerging.heave,emerging.waveHeight,1e-12,'surfaced hull follows local water');world.set(0,.12,-.95).applyQuaternion(emerging.q).add(emerging.pos);u.copy(world).normalize();minGap=Math.min(minGap,world.length()-R-sampleOceanWaves(u,emerging.time,sample).height);}
 if(emerging.depth>=3)eq(emerging.heave,0,1e-11,'deep water remains unchanged');
}
ok(minGap>-.035&&minGap<.27&&maxRiseStep<.10&&emerging.depth>4,'gentle emergence, seat clears crest, then resubmerges');
console.log(JSON.stringify({checks,threeSharedModes:true,cases:delta,surfacedPortMinimumClearanceM:+minGap.toFixed(3)}));
if(process.argv.includes('--bench')){
 async function bench(){let classes=[['V7',MarineState]];const arg=process.argv.find(a=>a.startsWith('--baseline='));if(arg){const m=await import(pathToFileURL(path.resolve(arg.slice(11))).href);classes.unshift(['baseline',m.MarineState]);}
 const res={};for(const sampleName of ['synthetic-open-water','production-depth']){const all=Object.fromEntries(classes.map(([k,C])=>[k,{model:C,times:[]}]));const n=6000;
 for(let pair=0;pair<12;pair++){const which=pair%2?Object.entries(all).reverse():Object.entries(all);for(const [key,obj] of which){const s=sampleName.startsWith('synthetic')?new obj.model('speedboat',()=>100,eye):new obj.model('speedboat');let t=performance.now();for(let i=0;i<n;i++)s.step(1/60,{});if(pair>1)obj.times.push((performance.now()-t)*1000/n);}}
 res[sampleName]=Object.fromEntries(Object.entries(all).map(([k,b])=>[k,+b.times.sort((a,b)=>a-b)[5].toFixed(3)]));}console.log(JSON.stringify({medianMicrosecondsPerCompleteMarineStep:res,hardware:'Node on this machine; not FPS'}));}
 await bench();}
