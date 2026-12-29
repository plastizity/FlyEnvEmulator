// Camera-space geometry and live data. Node only, no WebGL readback.
import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.min.js';
import {createVehicleAsset} from '../vehicle-assets.js';
import {PROFILES} from '../profiles.js';

const built=new Set();
for(const id of Object.keys(PROFILES)){
 const {model}=createVehicleAsset(id);
 const g=model.cockpit,mesh=g.children.find(o=>o.name.startsWith('Flight data'));
 assert(mesh?.isMesh&&g.userData.flightPanel,'dynamic cockpit '+id);
 const geo=mesh.geometry,p=geo.attributes.position,c=geo.attributes.color;
 assert.equal(p.usage,T.DynamicDrawUsage);
 assert.equal(c.usage,T.DynamicDrawUsage);
 const read=()=>[...p.array];
 const run=f=>model.update(f,1/60,1);
 const f={bank:5,pitchAngle:6,heading:187,throttle:.81,indicatedSpeed:39.2,altitude:1792};
 run(f);
 const count=p.version,ref=read(),base=p.updateRanges[0].start;
 assert(base>0&&base<p.array.length,id+' static scale prefix');
 run({...f});assert.equal(p.version,count,id+' duplicate data upload');
 for(const [key,d] of Object.entries({bank:36,pitchAngle:9,heading:15,throttle:-.55,indicatedSpeed:8,altitude:-12})){
  run({...f,[key]:f[key]+d});
  assert.notDeepEqual(read(),ref,id+' frozen '+key);
  assert.deepEqual(read().slice(0,base),ref.slice(0,base),id+' damaged panel');
  assert.equal(p.updateRanges.length,1);
  assert.equal(p.updateRanges[0].start,base);
  assert.equal(geo.drawRange.count%3,0);
  assert(geo.drawRange.count<=geo.index.count);
 }
 const moving=g.children.find(o=>o.material.isMeshStandardMaterial&&o.geometry.attributes.position.updateRanges.length);
 assert(moving,id+' physical controls');
 const {position:lever,normal:n}=moving.geometry.attributes;
 run(f);
 const rest=lever.array.slice(),normals=n.array.slice();
 run({...f,stickRoll:1,stickPitch:.6});assert.notDeepEqual(lever.array,rest);
 const rev=lever.version;
 run({...f,stickRoll:1,stickPitch:.6});assert.equal(lever.version,rev);
 run(f);assert.deepEqual(lever.array,rest);assert.deepEqual(n.array,normals);
 run({...f,throttle:0});assert.notDeepEqual(lever.array,rest);
 run(f);assert.deepEqual(lever.array,rest);
 const previous=p.version;
 model.update(f,.01,0);model.update(f,.01,2);
 assert.equal(p.version,previous,'unnecessary exterior instrument upload');
 for(const bank of [0,90,-90,179.9,NaN]){
   for(const pitchAngle of [89,-89,0,Infinity]){
    run({bank,pitchAngle,heading:88,altitude:888888,indicatedSpeed:8888/3.6,throttle:.88});
    assert(p.array.every(Number.isFinite)&&c.array.every(Number.isFinite));
    assert.equal(p,mesh.geometry.attributes.position);assert.equal(p.updateRanges.length,1);
   }
 }
 if(id==='sailplane'){
   const yarn=g.getObjectByName('Yaw string');
   run({...f,beta:-10});assert(yarn.rotation.z<-.5);
   run({...f,beta:10});assert(yarn.rotation.z>.5);
   const data=read();
   run({...f,beta:10,verticalSpeed:2.5});assert.notDeepEqual(read(),data);
 }
 run(f);
 g.updateMatrixWorld(true);
 for(const u of [-.21,0,.21])for(const v of [-.085,0,.085]){
  const ray=new T.Raycaster(new T.Vector3(),new T.Vector3(u,v,-1).normalize());
  assert.equal(ray.intersectObject(g,true).length,0,id+' obstructed centre');
 }
 let calls=0;
 g.traverse(m=>{
  if(!m.isMesh)return;
  calls++;assert(!m.material.map&&m.geometry.attributes.position.array.every(Number.isFinite));
 });
 assert(calls<=4,id+' cockpit calls '+calls);
 // Sample the main readouts with the yoke or stick at both pitch stops.
 const {analog,x,y,hdgX,pwrX}=g.userData.flightPanel;
 const ray=new T.Raycaster();
 for(const roll of [-1,0,1])for(const pitch of [-1,1]){
   run({...f,throttle:.45,stickRoll:roll,stickPitch:pitch});g.updateMatrixWorld(true);
   for(const X of [x,hdgX,pwrX,x+(analog?.362:.115),x-(analog?.338:.115)])
     for(const ox of [-.029,0,.029])for(const oy of [-.015,0,.015]){
       ray.set(new T.Vector3(),new T.Vector3(X+ox,y+oy,-.975).normalize());
       const hit=ray.intersectObject(g,true)[0];
       assert(!hit||hit.point.z<-.963,id+' gauge obscured at '+(X+ox));
     }
 }
 const children=g.children.length;
 for(let j=0;j<30;j++)run({...f,bank:j*4});
 assert.equal(g.children.length,children);
 built.add(id);
 for(const root of [model.plane,g])root.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});
}
assert.equal(built.size,18);
console.log('PASS',built.size,'fixed-wing cockpits, view clearance, instruments, 4-draw limit and unchanged frame reuse');
