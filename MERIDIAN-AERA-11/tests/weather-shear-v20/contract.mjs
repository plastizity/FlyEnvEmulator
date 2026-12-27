// V20 strictly weather-only contract. Baseline optional; fixtures go to a temp
// directory for a true production-GLSL transform-feedback round trip.
import fs from 'node:fs';import path from 'node:path';import {pathToFileURL} from 'node:url';import assert from 'node:assert/strict';
import * as T from '../../vendor/three.module.min.js';import {WeatherSystem,CLOUD_ADVECTION_GLSL} from '../../weather.js';
const out=process.argv[2]||'/tmp/meridian-weather-shear',base=process.argv[3]?(await import(pathToFileURL(path.resolve(process.argv[3],'weather.js')).href)).WeatherSystem:null;
fs.mkdirSync(out,{recursive:true});const res={cases:0,baseline:!!base};const V=(...v)=>new T.Vector3(...v),R=6371000,deg=180/Math.PI;
const gpuN=[],gpuQ=[],expected=[],ang=[],old=[],columns=['humidity','cloudPresence','cloudiness','rainRate','rainBand','precipitation','visibility','verticalWind','extreme'];let cols=0,maxCpu=0,maxVel=0,radial=0,maxStep=0,maxSeam=0,maxBaseline=0,maxSpace=0,minTurn=90,maxTurn=0,maxHistory=0;
const norms=Array.from({length:257},(_,i)=>{const y=-1+2*(i+.5)/257,r=Math.sqrt(1-y*y),p=i*2.399963229728653;return V(r*Math.cos(p),y,-r*Math.sin(p));});
const seeds=[0,7,41,777,1234,202610,0xdeafbeef];const norm=(lat,lon)=>V(Math.cos(lat)*Math.cos(lon),Math.sin(lat),-Math.cos(lat)*Math.sin(lon));
for(const seed of seeds){
 const w=new WeatherSystem(seed),oldW=base?new base(null,seed):null,twin=new WeatherSystem(seed);
 const covers=new Set(),rot=V(),next=V(),vel=V(),n0=V(),n1=V(),tmp=V(),sw=V(),hi=V(),p=V(),samp={wind:V()},oldS={wind:V()};
 const turn=w.steeringAxis.angleTo(w._upperAxis)*deg;minTurn=Math.min(minTurn,turn);maxTurn=Math.max(maxTurn,turn);
 assert(turn>=22&&turn<=34);assert(w._middleAxis.angleTo(w._upperAxis)>0&&w.steeringAxis.angleTo(w._middleAxis)>0);
 for(const [i,n] of norms.entries()){
  const t=[-5400,0,60,3434.5,96630,302400][i%6];
  const lo=w.steeringWindAt(n,1550,sw),up=w.steeringWindAt(n,10050,hi);
  if(lo.length()>4&&up.length()>4){ang.push(lo.angleTo(up)*deg);if(oldW)old.push(oldW.steeringWindAt(n,1550,V()).angleTo(oldW.steeringWindAt(n,10050,V()))*deg);}
  const oldlo=lo.clone();
  twin.sample(p.copy(norms[(i+15)%norms.length]).multiplyScalar(R+2000),t+2137,oldS);
  maxHistory=Math.max(maxHistory,twin.steeringWindAt(n,1550,sw).distanceTo(oldlo));
  for(const alt of [0,1550,3000,4900,6800,10050,14500,17000,42000,80000,400000]){
   const r=R+alt;w.advectNormal(n,t,alt,rot);w.advectNormal(rot,t,alt,n0,true);
   maxCpu=Math.max(maxCpu,n0.distanceTo(n));w.advectNormal(n,t+.1,alt,next);
   const v=vel.copy(next).sub(rot).multiplyScalar(r*10),steer=w.steeringWindAt(rot,alt,sw);
   maxVel=Math.max(maxVel,v.distanceTo(steer));radial=Math.max(radial,Math.abs(rot.dot(steer)));
   if(alt>=80000){maxSpace=Math.max(maxSpace,n.distanceTo(rot),steer.length());}
   if([1550,4900,10050].includes(alt)){w._setTime(t);gpuN.push(...rot.toArray());gpuQ.push(...w[alt===1550?'_qLow':alt===4900?'_qMid':'_qHigh'].value.toArray());expected.push(...n.toArray());}
   if(oldW){w.sample(p.copy(n).multiplyScalar(r),t,samp);oldW.sample(p,t,oldS);for(const k of columns){maxBaseline=Math.max(maxBaseline,Math.abs(samp[k]-oldS[k]));cols++;}
    if(alt<=1550){maxBaseline=Math.max(maxBaseline,samp.wind.distanceTo(oldS.wind));cols++;}
   }
   res.cases++;
  }
  for(const h of [1550,4900,10050,14500,80000]){w.steeringWindAt(n,h-.5,n0);w.steeringWindAt(n,h+.5,n1);maxStep=Math.max(maxStep,n0.distanceTo(n1));}
 }
 for(const lat of [-Math.PI/2,-1.4,0,1.45,Math.PI/2]){
  const left=norm(lat,Math.PI-1e-12),right=norm(lat,-Math.PI+1e-12);
  for(const alt of [1550,5000,10050,400000]){maxSeam=Math.max(maxSeam,w.steeringWindAt(left,alt,n0).distanceTo(w.steeringWindAt(right,alt,n1)));
    maxSeam=Math.max(maxSeam,w.advectNormal(left,26295,alt,rot).distanceTo(w.advectNormal(right,26295,alt,next)));}
 }
 if(oldW){assert.deepEqual(w.cells.map(x=>x.toArray()),oldW.cells.map(x=>x.toArray()));for(const t of [0,175,2500,86800])for(let i=0;i<3;i++)assert(w.frontDirection(i,t).distanceTo(oldW.frontDirection(i,t))<1e-14);oldW.dispose();}
 
}
function quant(arr,f){arr.sort((a,b)=>a-b);return arr[Math.floor((arr.length-1)*f)];}
assert(maxCpu<2e-14&&maxSpace===0&&maxVel<.0001&&maxSeam<1e-8&&maxBaseline<1e-11&&maxHistory===0&&maxStep<.0001&&quant(ang,.5)>12);
Object.assign(res,{units:'m/s, s, metres and degrees; synthetic circulation, not a real weather model',seeds:seeds.length,directions:norms.length,lowHighHeading:{samples:ang.length,filtered:'only directions with both horizontal wind magnitudes >4 m/s',median_deg:quant(ang,.5),p90_deg:quant(ang,.9),v19b_median_deg:old.length?quant(old,.5):null},min_seed_axis_turn_deg:minTurn,max_seed_axis_turn_deg:maxTurn,max_local_ecef_tangent_error_ms:radial,max_trajectory_derivative_error_ms:maxVel,max_backtrace_unit_error:maxCpu,max_wind_jump_over_layer_join_plus_minus_half_metre_ms:maxStep,max_seam_error:maxSeam,vacuum_drift_error:maxSpace,baseline_comparisons:cols,baseline_moisture_rain_lowwind_max_delta:maxBaseline,history_replay_max_delta:maxHistory,gpu_samples:gpuN.length/3});
for(const [name,array] of [['norm',gpuN],['q',gpuQ],['expected',expected]])fs.writeFileSync(path.join(out,name+'.bin'),Buffer.from(new Float32Array(array).buffer));
fs.writeFileSync(path.join(out,'shear.vert'),'#version 300 es\nprecision highp float;layout(location=0) in vec3 n;layout(location=1) in vec4 q;out vec3 back;'+CLOUD_ADVECTION_GLSL+'\nvoid main(){back=meridianAdvect(n,q);gl_Position=vec4(0.,0.,0.,1.);gl_PointSize=1.;}');
fs.writeFileSync(path.join(out,'shear.frag'),'#version 300 es\nprecision highp float;out vec4 col;void main(){col=vec4(0.);}');
fs.writeFileSync(path.join(out,'shear-cpu.json'),JSON.stringify(res,null,2));console.log(JSON.stringify(res,null,2));
