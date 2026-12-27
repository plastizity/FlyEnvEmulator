// Run from the project root: node tests/jet-models.mjs
import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.min.js';
import {buildJetModel} from '../jet-models.js';
const summaries=[];
const near=(a,b,eps,label)=>assert.ok(Math.abs(a-b)<eps,label+': '+a+' vs '+b);
const bbox=g=>new T.Box3().setFromObject(g,true);
const within=(a,box,pad=1)=>{for(let j=0;j<3;j++)assert.ok(a[j]>=box.min.getComponent(j)-pad&&a[j]<=box.max.getComponent(j)+pad);};
for(const id of ['airliner','fighter']){
 const jet=buildJetModel(id),air=id==='airliner';
 assert.equal(jet.plane.userData.variant,id);
 const stats={id};
 for(const [key,group] of [['exterior',jet.plane],['cockpit',jet.cockpit]]){
  assert.ok(group.isGroup);const meshes=[];group.traverse(m=>{if(m.isMesh)meshes.push(m)});
  let triangles=0;
  for(const m of meshes){
   assert.ok(m.material.vertexColors);assert.ok(!m.material.map);const g=m.geometry,i=g.getIndex(),{position:p,normal:n,color:c}=g.attributes;
   assert.ok(i&&p&&c&&n); assert.equal(p.count,n.count);assert.equal(p.count,c.count);
   for(const a of [p,n,c])assert.ok(a.array.every(Number.isFinite));
   for(const x of i.array)assert.ok(x>=0&&x<p.count);
   let actualNormals=0;for(let j=0;j<n.count;j++){const length=Math.hypot(n.getX(j),n.getY(j),n.getZ(j));if(length>.98&&length<1.02)actualNormals++;}
   assert.ok(actualNormals/n.count>.985,'unit mesh normals '+m.name+' '+actualNormals+'/'+n.count);
   triangles+=i.count/3;assert.ok(Number.isFinite(g.boundingSphere.radius));
  }
  assert.ok(meshes.length<10);assert.ok(triangles<26000);
  stats[key]={draws:meshes.length,triangles};
 }
 const bounds=bbox(jet.plane),size=bounds.getSize(new T.Vector3());
 near(size.x,air?35.8:11.06,.08,'wingspan metres');near(size.z,air?37.6:15.76,.12,'length metres');assert.ok(size.y>(air?9:3.3));
 assert.ok(Math.abs(bounds.min.x+bounds.max.x)<.04,'symmetric wings');
 for(const [n,a] of Object.entries(jet.airflowAnchors)){assert.equal(a.length,3);assert.ok(a.every(Number.isFinite));within(a,bounds,.55)}
 near(jet.airflowAnchors.tip[0],size.x/2,air?.9:.20,'vortices begin at outboard trailing edge');assert.ok(jet.airflowAnchors.nose[2]<0);
 assert.ok(jet.camera.chase[2]>bounds.max.z&&jet.camera.look[2]<0&&jet.camera.orbitDistance>size.z);
 within(jet.camera.seat,bounds);
 // The middle of the front windscreen stays open at narrow and very wide aspect ratios.
 for(const aspect of [.57,1,1.78,2.4]){const cam=new T.PerspectiveCamera(65,aspect,.1,500),ray=new T.Raycaster();cam.updateMatrixWorld();jet.cockpit.updateMatrixWorld(true);ray.setFromCamera(new T.Vector2(0,0),cam);assert.equal(ray.intersectObject(jet.cockpit,true).length,0);}
 const needle=jet.cockpit.children.find(g=>g.name==='Live roll needle');assert.ok(needle);
 const baseQ=needle.quaternion.clone(),baseY=needle.position.y;
 jet.update({bank:24,pitchAngle:8,throttle:.82,afterburner:true},1/60,1);
 assert.ok(baseQ.angleTo(needle.quaternion)>.3&&Math.abs(needle.position.y-baseY)>.006);
 if(air){const fans=jet.plane.children.filter(g=>g.name==='Spinning bypass fan');assert.equal(fans.length,2);
   jet.update({throttle:.82},1/30,0);assert.ok(fans[0].rotation.z>0);near(fans[0].rotation.z,-fans[1].rotation.z,1e-8,'fans');
 }else{const e=jet.plane.children.find(g=>g.name==='Heated nozzle glow');assert.ok(e.visible);const l=e.scale.z;
   jet.update({throttle:1,afterburner:1},.075,0);assert.ok(e.visible&&e.scale.z!==l);
   jet.update({throttle:0,afterburner:false},.075,0);assert.ok(!e.visible);
 }
 jet.update({pitchAngle:NaN,throttle:Infinity,bank:NaN},NaN,1);
 [jet.plane,jet.cockpit].forEach(g=>{g.updateMatrixWorld(true);g.traverse(o=>assert.ok(o.matrixWorld.elements.every(Number.isFinite)))});
 summaries.push(stats);
}
assert.throws(()=>buildJetModel('unknown'),RangeError);
console.log('Procedural jet models OK:',JSON.stringify(summaries));
