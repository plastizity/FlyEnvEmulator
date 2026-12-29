// Probe the built surface models after the real vehicle LOD has switched
// meshes. Check deck clearances and the three separate trimaran hulls.
import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.min.js';
import {buildMarineModel} from '../marine-models.js';
import {VehicleLOD} from '../vehicle-lod.js';
import {MARINE_PROFILES} from '../marine-physics.js';

const camera=new T.PerspectiveCamera(65,16/9,.1,1e6);
const ray=new T.Raycaster(new T.Vector3(),new T.Vector3(0,-1,0));
const report=[];
for(const id of ['speedboat','yacht','earthrace']){
 const {plane,cockpit}=buildMarineModel(id),lod=new VehicleLOD(plane);
 const profile=MARINE_PROFILES[id];
 const hits=(x,z)=>{
  ray.ray.origin.set(x,10,z);
  return ray.intersectObject(plane,true);
 };
 const height=(x,z)=>hits(x,z)[0].point.y;
 try{
  assert(plane.children.length<=(id==='speedboat'?4:3));
  assert(plane.children.every(o=>o.material.vertexColors&&!o.material.transparent));
  const counts=[];
  for(const [tier,distance] of [['high',1.5],['medium',6.3],['low',22]]){
   lod.prepare(tier);
   camera.position.z=distance*lod._r;
   assert.equal(lod.update(camera,720),tier);
   counts.push(lod.stats.triangles);
   plane.updateMatrixWorld(true);
   const box=new T.Box3().setFromObject(plane,true),size=box.getSize(new T.Vector3());
   assert(box.min.y<0&&box.max.y>0);
   assert(Math.abs(size.z/profile.length-1)<.03&&Math.abs(size.x/profile.span-1)<.03);
   for(const mesh of plane.children){
    const {position,normal}=mesh.geometry.attributes;
    assert(position.array.every(Number.isFinite));
    const indices=mesh.geometry.index.array;
    assert.equal(new Set(indices).size,position.count,'unused vertices');
    const a=new T.Vector3(),b=a.clone(),c=a.clone();
    for(let j=0;j<indices.length;j+=3){
     a.fromBufferAttribute(position,indices[j]);
     b.fromBufferAttribute(position,indices[j+1]);
     c.fromBufferAttribute(position,indices[j+2]);
     assert(b.sub(a).cross(c.sub(a)).lengthSq()>0,'collapsed triangle');
    }
    for(let j=0;j<normal.count;j++){
     const n=normal.getX(j)**2+normal.getY(j)**2+normal.getZ(j)**2;
     assert(Math.abs(n-1)<.002);
    }
   }
   if(id==='speedboat'){
    assert(height(0,-1.54)<.27,'blocked bow passage');
    for(const s of [-1,1])assert(height(s*.55,-1.02)>.91,'missing windscreen');
   }else if(id==='yacht'){
    const steps=[7.08,6.90,6.73].map(z=>height(-1.08,z));
    assert(steps[1]-steps[0]>.08&&steps[2]-steps[1]>.08,'boarding treads submerged in hull');
    assert(height(0,1.58)>3.24,'missing radar dome');
    if(tier==='high'){
     // The visible wood layer must clear the crowned deck on both sides.
     for(const z of [-5.86,6.18])for(const x of [-.4,.4]){
      const [wood,hull]=hits(x,z);
      assert(wood.point.y-hull.point.y>.004);
     }
    }
   }else{
    for(const s of [-1,1]){
     const float=hits(3.57*s,11.18);
     assert(float[0].point.y>.9&&float.at(-1).point.y<0);
     assert.equal(hits(1.95*s,10.75).length,0,'bridged stern channel');
     if(tier==='high'){
      const [blade,well]=hits(.79*s,4.81);
      assert.notEqual(blade.object,well.object);
      assert(blade.point.y-well.point.y>.02,'flat aft vent');
     }
    }
   }
  }
  assert(counts[0]<23000&&counts[2]<counts[1]&&counts[1]<counts[0]);
  report.push({id,triangles:counts});
 }finally{
  lod.dispose();
  for(const root of [plane,cockpit])root.traverse(o=>{
   if(o.isMesh){o.geometry.dispose();o.material.dispose();}
  });
 }
}
console.log(JSON.stringify(report));
