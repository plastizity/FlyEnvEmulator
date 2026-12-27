import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.min.js';
import {buildPropModel} from '../prop-models.js';

const meshes=o=>{const a=[];o.traverse(k=>{if(k.isMesh)a.push(k);});return a;};
const props=o=>o.children.filter(k=>k.userData.propeller);
const report=[];
for(const [id,spec] of Object.entries({trainer:{span:[10.8,11.4],length:[8.1,8.5],engines:1},turboprop:{span:[26.8,27.6],length:[26.8,27.6],engines:2}})){
 const {plane,cockpit,camera,airflowAnchors,update}=buildPropModel(id);
 assert.ok(plane.isGroup&&cockpit.isGroup&&plane!==cockpit);assert.equal(plane.userData.aircraftId,id);assert.equal(typeof update,'function');
 const exterior=meshes(plane), deck=meshes(cockpit),blades=props(plane);
 assert.equal(blades.length,spec.engines);assert.ok(blades.every(p=>meshes(p).length===1),'one rotating batch per full propeller');
 const nonProp=exterior.length-blades.length;
 assert.ok(nonProp<10);assert.ok(deck.length<=6);assert.ok(exterior.length<=8);
 const nTris=exterior.reduce((s,m)=>s+m.geometry.index.count/3,0);assert.ok(nTris>4000&&nTris<25000);
 for(const mesh of [...deck,...exterior]){
  const g=mesh.geometry;
  assert.equal(g.index.count%3,0);assert.ok(g.index.count>0);
  for(const k of ['position','normal']){assert.equal(g.attributes[k].itemSize,3);assert.ok(g.attributes[k].array.every(Number.isFinite));}
  assert.ok(g.index.array.every(i=>i>=0&&i<g.attributes.position.count));
  assert.ok(mesh.material.isMaterial&&!mesh.material.map&&!mesh.material.normalMap&&!mesh.material.envMap);
  const cs=g.attributes.color?.array;if(cs)assert.ok(cs.every(x=>Number.isFinite(x)&&x>=0&&x<=1.001));
 }
 const box=new T.Box3().setFromObject(plane,true),size=box.getSize(new T.Vector3());
 assert.ok(size.x>spec.span[0]&&size.x<spec.span[1]);assert.ok(size.z>spec.length[0]&&size.z<spec.length[1]);assert.ok(size.y>2.5);
 for(const k of ['seat','look','chase']){assert.equal(camera[k].length,3);assert.ok(camera[k].every(Number.isFinite));}
 assert.ok(box.containsPoint(new T.Vector3(...camera.seat)));assert.ok(camera.chase[1]>size.y*.45&&camera.chase[2]>box.max.z+size.z*.5);
 assert.ok(camera.orbitDistance>size.x);assert.ok(camera.look[2]<0);
 for(const k of ['tip','innerTip','overWing','nose']){
  const v=airflowAnchors[k];assert.equal(v.length,3);assert.ok(v.every(Number.isFinite));assert.ok(v[0]>=0);
  assert.ok(box.containsPoint(new T.Vector3(...v)),k+' anchored at positive wing/fuselage');
 }
 assert.ok(Math.abs(airflowAnchors.tip[0]/(size.x*.5)-1)<.03);assert.ok(airflowAnchors.nose[2]<0);
 // An eye-basis camera at (0,0,0) looking down -Z must not see an opaque
 // dashboard filling the central forward 50 degrees in regular flight.
 const ray=new T.Raycaster();cockpit.updateMatrixWorld(true);
 for(const xx of [-.24,0,.24])for(const yy of [-.12,.05,.20]){
  ray.set(new T.Vector3(),new T.Vector3(xx,yy,-1).normalize());assert.equal(ray.intersectObjects(deck,false).length,0,'forward sight line');
 }
 const start=blades.map(p=>p.rotation.z);update({throttle:0},.01,0);const idle=blades.map((p,i)=>Math.abs(p.rotation.z-start[i]));
 const prev=blades.map(p=>p.rotation.z);update({throttle:1},.01,0);
 blades.forEach((p,i)=>{assert.ok(idle[i]>.01);assert.ok(Math.abs(p.rotation.z-prev[i])>idle[i]*1.9);assert.equal(p.rotation.x,0);assert.equal(p.rotation.y,0);});
 const motion=blades.map(p=>p.rotation.z);update({throttle:1},0,2);assert.deepEqual(motion,blades.map(p=>p.rotation.z));
 const needle=deck.find(m=>m.material.name==='Live needle');assert.ok(needle);
 update({throttle:.1,indicatedSpeed:10},.01,1);const slow=needle.rotation.z;update({throttle:.9,indicatedSpeed:77},.01,1);assert.notEqual(slow,needle.rotation.z);assert.deepEqual(motion,blades.map(p=>p.rotation.z));
 const mats=new Set();for(const m of [...deck,...exterior]){mats.add(m.material);m.geometry.dispose();}for(const m of mats)m.dispose();
 report.push({id,span:+size.x.toFixed(2),length:+size.z.toFixed(2),triangles:nTris,exteriorDraws:exterior.length,cockpitDraws:deck.length,propellers:blades.length});
}
assert.throws(()=>buildPropModel('unknown'),RangeError);
console.table(report);
