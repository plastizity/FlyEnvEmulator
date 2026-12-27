/* Logic / invariants; GPU visual readback is a separate check. Run with
   node tests/airflow.mjs, no install and no network. */
import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.min.js';
import {Airflow,airflowStrength as strength} from '../airflow.js';
import {Flight} from '../flight.js';
import {COAST_SPAWN,elevation} from '../terrain.js';
const S=new T.Scene(),light=new T.DirectionalLight(0xffffff,2.35);S.add(light);
const air=new Airflow(S),U=air.material.uniforms,origin=new T.Vector3(),step=1/60,V=(x,y,z)=>new T.Vector3(x,y,z);
let checks=0;const ok=(v,msg)=>{checks++;assert(v,msg);};
const near=(a,b,err,msg)=>ok(Math.abs(a-b)<err,msg);
const vector=(a,b,tol,msg)=>ok(a.distanceTo(b)<tol,msg);
const f={q:new T.Quaternion(),pos:V(6374700,-70e3,40e3),vel:V(0,0,-105),density:.81,crashed:false};
const tick=(n=1,mode=0)=>{for(let i=0;i<n;i++)air.update(f,origin,step,mode);};
const sample=[0,.001,.003,.01,.07,.11,.32,.81,1.225,1.3];
for(const rho of sample){
  let last=-1;
  for(let v=0;v<=7650;v+=3){
    const a=strength(v,rho);ok(a>=last&&a<=1&&a>=0,'bounded nondecreasing strength');last=a;
  }
}
for(const bad of [Infinity,NaN,0,-1])ok(strength(bad,.9)===0&&strength(123,bad)===0,'invalid inputs');
ok(strength(94.9,.81)===0,'coastal trim remains clear');
ok(strength(103,.81)>.5&&strength(106,.81)>.70,'normal throttle should already show filaments');
ok(strength(116,.81)>strength(106,.81),'longer, stronger streaks above normal cruise');
ok(strength(125,.16)<strength(125,.81),'thin air suppresses cue');
ok(strength(7670,1.225*Math.exp(-400000/8500))===0,'no near-vacuum contrails');
origin.copy(f.pos).add(V(253.25,-7.75,2.5));f.q.setFromAxisAngle(V(0,1,0),1.13);
f.vel.applyQuaternion(f.q);
const saved=JSON.stringify(f);
tick(160);
ok(JSON.stringify(f)===saved,'no mutation of Flight dynamics');
ok(air.mesh.visible&&air.intensity>.67,'external effect on');
vector(air.mesh.position,V(-253.25,7.75,-2.5),1e-9,'floating-origin offset');
near(air.mesh.quaternion.angleTo(f.q),0,1e-7,'unit attitude preserved');
vector(U.uWind.value,V(0,0,1),1e-12,'neutral-relative wind goes from nose to tail');
ok(U.uCabin.value===0&&air.mesh.frustumCulled,'exterior / bounded mesh');
const p=air.phase;air.update(f,origin,0,1);
ok(air.phase===p&&U.uCabin.value===1,'pause does not move wisps; cockpit uses only peripheral lanes');
light.intensity=0;air.update(f,origin,0,0);ok(U.uDay.value===0,'night illumination follows scene');
// Body-local vector should rotate with airframe for full rolls / loops / sideslip.
for(const axis of [V(1,0,0),V(0,0,1),V(1,2,3).normalize()]){
  const body=V(-.11,.08,1).normalize();
  for(let i=0;i<=80;i++){
    f.q.setFromAxisAngle(axis,i*Math.PI/40);
    f.vel.copy(body).multiplyScalar(-123).applyQuaternion(f.q);
    air.update(f,origin,step,2);
    vector(U.uWind.value,body,2e-12,'body relative wind for side slip / loop');
  }
}
ok(air.mesh.geometry.index.count===10*28*6,'single budgeted mesh');
for(const a of Object.values(air.mesh.geometry.attributes))ok(a.array.every(Number.isFinite),'finite vertex data');
const count=air.mesh.geometry.attributes.position.count;
ok(count===580&&air.mesh.geometry.index.array.every(x=>x>=0&&x<count),'valid indices');
ok(air.mesh.material.transparent&&!air.mesh.material.depthWrite&&air.mesh.material.forceSinglePass,'single-pass transparent depth-read-only rendering');
air.update(f,origin,step,0,false);ok(!air.mesh.visible&&air.intensity===0,'toggle hides immediately');
tick(90);f.density=1e-20;air.update(f,origin,step,0);ok(!air.mesh.visible,'immediate hide in vacuum');
f.density=.9;tick(60);f.crashed=true;air.update(f,origin,step,0);ok(!air.mesh.visible,'crash hides');
f.crashed=false;air.settings.strength=0;tick(20);ok(!air.mesh.visible,'display gain zero = off');air.settings.strength=1;
// Smoke-test the delivered aircraft trim & acceleration; no assist and no dive.
const {lat,lon,heading}=COAST_SPAWN,r=Math.PI/180,v=V(Math.cos(lat*r)*Math.cos(lon*r),Math.sin(lat*r),-Math.cos(lat*r)*Math.sin(lon*r));
const model=new Flight().reset(v,heading,3500);air.update(model,model.pos,step,0,false);
let peak=0,at=-1;
for(let i=0;i<60*30;i++){
  model.step(step,{throttleUp:true},elevation);air.update(model,model.pos,step,0);
  peak=Math.max(peak,air.intensity);if(at===-1&&air.intensity>.4)at=i*step;
}
ok(!model.crashed&&at>0&&peak>.6,'actual full throttle lights up');
let geoDisposals=0,matDisposals=0;air.mesh.geometry.addEventListener('dispose',()=>geoDisposals++);
air.material.addEventListener('dispose',()=>matDisposals++);air.dispose();air.dispose();air.update(f,origin,1);
ok(!air.mesh.parent&&geoDisposals===1&&matDisposals===1,'clean idempotent disposal');
console.log('Airflow: '+checks+' checks passed; full-throttle cue crossed 40% at '+at.toFixed(2)+' s, 30 s peak '+peak.toFixed(3)+'.');
