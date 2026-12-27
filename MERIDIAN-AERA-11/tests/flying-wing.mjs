import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.min.js';
import {buildFlyingWing} from '../flying-wing.js';
const m=buildFlyingWing();
assert.equal(m.plane.userData.aircraftId,'b2');assert.ok(m.plane.isGroup&&m.cockpit.isGroup);
for(const g of [m.plane,m.cockpit])for(const p of g.children){
 assert.ok(p.isMesh);
 assert.ok(p.geometry.attributes.position.array.every(Number.isFinite));
 if(p.geometry.index)assert.ok(p.geometry.index.array.every(i=>i<p.geometry.attributes.position.count));
 assert.ok(!p.material.map);
}
const tri=m.plane.children.reduce((s,x)=>s+x.geometry.index.count/3,0);
assert.ok(tri>1000&&tri<18000&&m.plane.children.length<=4);
assert.equal(m.cockpit.children.length,3);
for(const v of Object.values(m.airflowAnchors))assert.ok(v.every(Number.isFinite)&&v[0]>0);
assert.ok(m.camera.chase[1]>0&&m.camera.chase[2]>0&&m.camera.look[2]<0);
m.cockpit.updateMatrixWorld(true);
const ray=new T.Raycaster();
for(const x of [-.22,0,.22])for(const y of [-.085,0,.085]){ray.set(new T.Vector3(),new T.Vector3(x,y,-1).normalize());assert.equal(ray.intersectObjects(m.cockpit.children).length,0);}
const pointer=m.cockpit.getObjectByName('Civil throttle indicator');
m.update({throttle:.08},.01,1);const p=pointer.rotation.z;m.update({throttle:.82},.01,1);assert.notEqual(p,pointer.rotation.z);
const mats=new Set();for(const g of [m.plane,m.cockpit])for(const q of g.children){mats.add(q.material);q.geometry.dispose();}for(const mat of mats)mat.dispose();
console.log('Nocturne game art: '+tri+' exterior triangles / '+m.plane.children.length+' draws; forward cockpit sight lines clear.');
