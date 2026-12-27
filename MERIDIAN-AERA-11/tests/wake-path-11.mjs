// Body-relative display poses must still follow the air where they
// were released, across rebasing, changes of lift and a full bank.
import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.min.js';
import {Airflow} from '../airflow.js';

const vec=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const scene=new T.Scene(),flow=new Airflow(scene);
const anchor={tip:[9.52,1.605,3.64],innerTip:[9.12,.548,3.58],
              overWing:[4.75,.255,-.01],nose:[1.32,.50,-6.86]};
flow.setAircraft(anchor);
const u=flow.material.uniforms,axis=vec(0,0,1),pitch=vec(1);
const dt=1/120,wind=vec(17,0,0),pos=vec(6374000,-5000,-24000);
const f={time:0,pos,q:new T.Quaternion(),vel:vec(17,0,-120),airVelocity:vec(0,0,-120),
         density:.98,loadFactor:1,crashed:false};
const near=(a,b,eps=1.e-6)=>assert(a.distanceTo(b)<eps,JSON.stringify([a,b]));
const path=u.uPath.value,turn=u.uTurn.value;
const tick=(mode=0)=>{pos.addScaledVector(f.vel,dt);f.time+=dt;flow.update(f,pos,dt,mode,true,.8);};
for(let j=0;j<150;j++)tick();
const N=path.length-1;
assert.equal(flow.wake.count,64);assert.equal(u.uHumidity.value,.8);
for(let i=0;i<=N;i++)near(path[i],vec(0,0,30*i/N));
// Steady wind has moved both the aircraft and its wake by the same
// amount. A steady crab relative to the ground must show sideslip.
f.vel.set(0,0,-120);f.airVelocity.copy(f.vel).sub(wind);
for(let j=0;j<130;j++)tick();
near(path[N],f.airVelocity.clone().normalize().multiplyScalar(-30));
f.vel.set(17,0,-120);f.airVelocity.set(0,0,-120);
for(let i=0;i<45;i++)tick();
const start=pos.clone(),oldQ=f.q.clone();
for(let i=1;i<=30;i++){
  f.q.setFromAxisAngle(axis,.6*i/30);
  tick(i<30?1:0);
}
assert.equal(u.uCabin.value,0);
for(const side of [-1,1]){
  const tip=vec(side*9.52,1.605,3.64);
  const released=tip.clone().applyQuaternion(oldQ).add(start).addScaledVector(wind,.25);
  const drawn=tip.clone().applyQuaternion(turn[N]).add(path[N]).applyQuaternion(f.q).add(pos);
  near(drawn,released);
  assert(drawn.distanceTo(tip.clone().add(vec(0,0,30)).applyQuaternion(f.q).add(pos))>4);
}
near(path[0],vec());assert(turn[0].equals(new T.Quaternion()));
const before=JSON.stringify([path,turn,flow.phase,flow.wake.count]);
flow.update(f,vec(100,23,-38),0,0);
assert.equal(JSON.stringify([path,turn,flow.phase,flow.wake.count]),before);
// Enter a curved pull-up, with half the displacement on the pitch
// tangent. The oldest wake centre must stay on the actual curved track.
const old=pos.clone();
for(let i=1;i<=30;i++){
  f.q.setFromAxisAngle(pitch,.32*i/30);
  f.airVelocity.set(0,0,-120).applyQuaternion(f.q);f.vel.copy(f.airVelocity).add(wind);
  tick();
}
near(path[N].clone().applyQuaternion(f.q).add(pos),old.addScaledVector(wind,.25));
assert(Math.abs(path[N].y)>3);
f.loadFactor=-2;
for(let i=0;i<90;i++)tick();
assert(u.uCirculation.value<0&&u.uLoad.value>0);
pos.x+=100000;tick();
assert.equal(flow.wake.count,1);
assert(path.every(p=>p.length()<=30.001));
f.time=0;tick();assert.equal(flow.wake.count,1);
flow.update(f,pos,0,0,false);
assert(!flow.mesh.visible&&!flow.wake.count);
tick();flow.setAircraft(anchor);assert.equal(flow.wake.count,0);
assert.equal(u.uPath.value,path);assert.equal(u.uTurn.value,turn);
flow.dispose();
console.log('PASS wake advection, sideslip, bank, cockpit, pull-up, inverted load, pause, rebasing and resets');
