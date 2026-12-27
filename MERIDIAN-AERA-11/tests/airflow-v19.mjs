import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.min.js';
import {Airflow} from '../airflow.js';
const scene=new T.Scene(),air=new Airflow(scene);
const f={pos:new T.Vector3(),q:new T.Quaternion(),vel:new T.Vector3(),airVelocity:new T.Vector3(),density:.83};
const tick=(mode=0,on=true,dt=.05)=>air.update(f,f.pos,dt,mode,on);
for(const v of [53,95,149,235]){
 for(const trigger of [.9,1,1.15]){
  air.settings.trigger=trigger;
  air.setAircraft({tip:[5,0,1],innerTip:[4,0,1],overWing:[2,0,0],nose:[0,0,-5]},v);
  f.vel.z=-500;f.airVelocity.z=-air.threshold+.1;tick();assert(!air.mesh.visible);
  f.airVelocity.z=-air.threshold*1.04;for(let j=0;j<20;j++)tick();assert(air.intensity>.3);
 }
}
f.airVelocity.z=-330;
for(const mach of [.86,.97,1,1.06,1.2]){
 f.mach=mach;tick();assert.equal(air.mist.visible,mach>.88&&mach<1.13);
}
f.mach=1;tick(1);assert(!air.mist.visible);tick();assert(air.mist.visible);
const phase=air.phase;tick(0,true,0);assert.equal(phase,air.phase);
tick(0,false);assert(!air.mesh.visible&&!air.mist.visible);
air.dispose();assert.equal(scene.children.length,0);
console.log('Airflow thresholds, air-relative speed, Mach band, cockpit, pause, off, disposal PASS');
