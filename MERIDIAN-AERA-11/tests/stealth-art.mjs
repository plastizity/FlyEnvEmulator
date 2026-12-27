// Tests the original display miniatures only: budget, topology, silhouette, cockpit and anchors.
import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.min.js';
import {buildStealthFighterModel} from '../stealth-fighters.js';
const number=n=>Number.isFinite(n);
const report=[];
for(const id of ['j20','f35']){
 const {plane,cockpit,airflowAnchors:a,camera,update}=buildStealthFighterModel(id),long=id==='j20';
 const box=new T.Box3().setFromObject(plane,true),size=box.getSize(new T.Vector3());let tri=0,draw=0;
 plane.traverse(m=>{
  if(!m.isMesh)return;const {attributes:b,index}=m.geometry;
  assert.ok(b.position.count===b.normal.count&&b.color.count===b.normal.count);
  for(const attrib of Object.values(b))assert.ok(attrib.array.every(number));
  for(const ix of index.array)assert.ok(ix>=0&&ix<b.position.count);
  let normals=0;for(let k=0;k<b.normal.count;k++){const p=b.normal;const v=Math.hypot(p.getX(k),p.getY(k),p.getZ(k));if(v>.985&&v<1.015)normals++}assert.ok(normals/b.normal.count>.98,'well-defined surface normals');
  tri+=index.count/3;draw++;
 });
 // V9 near art is one continuously shaded dorsal-and-wing skin; far tiers remain separate.
 assert.ok(tri>=15000&&tri<35000&&draw<=4,'close-art budget: '+tri+' / '+draw);
 const canopy=plane.children.find(m=>/laminated glass/i.test(m.material?.name));
 assert.ok(canopy?.material.transparent&&canopy.material.opacity>.25&&canopy.material.opacity<.8&&!canopy.material.depthWrite,'layered translucent glazing');
 const paint=plane.children.find(m=>/pewter paint/i.test(m.material?.name));
 const c=paint.geometry.attributes.color, tones=new Set();let vivid=0;
 for(let i=0;i<c.count;i++){let r=c.getX(i),g=c.getY(i),b=c.getZ(i);tones.add(Math.round((r+g+b)*420));if(Math.max(r,g,b)-Math.min(r,g,b)>.16)vivid++;}
 assert.ok(tones.size>=40,'continuous tonal paint');assert.ok(vivid/c.count<.01,'neutral exhibit finishes without broad showroom stripes');
 assert.ok(size.x<size.z);assert.ok(Math.abs(box.min.x+box.max.x)<.015);
 assert.ok(a.tip[0]>.97*box.max.x&&a.innerTip[0]<a.tip[0]&&a.overWing[2]>a.nose[2]);
 for(const v of Object.values(a)){assert.ok(v.every(number));assert.ok(box.clone().expandByScalar(.07).containsPoint(new T.Vector3(...v)))}
 assert.ok(box.containsPoint(new T.Vector3(...camera.seat)));assert.ok(camera.chase[2]>box.max.z);assert.ok(camera.orbitDistance>size.z);
 // Forward canard and conventional compact variant have visibly distinct planforms.
 plane.updateMatrixWorld(true);const ray=new T.Raycaster();ray.set(new T.Vector3(2.04,8,-3.11),new T.Vector3(0,-1,0));
 assert.equal(ray.intersectObject(plane,true).length>0,long);
 const needle=cockpit.children.find(o=>o.name==='Live roll needle');assert.ok(needle);
 const old=needle.quaternion.clone();update({bank:18,pitchAngle:7},1/60,1);assert.ok(old.angleTo(needle.quaternion)>.25);
 update({bank:NaN,pitchAngle:Infinity},NaN,1);cockpit.updateMatrixWorld(true);cockpit.traverse(o=>assert.ok(o.matrixWorld.elements.every(number)));
 report.push({id,chaseDraws:draw,triangles:tri});
}
assert.throws(()=>buildStealthFighterModel('unknown'));console.log('Decorative art validation passed:',JSON.stringify(report));
