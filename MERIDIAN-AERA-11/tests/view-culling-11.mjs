// In every pose check the submitted mesh against an independent projection
// of the uncut deck. The shell contains paired, oppositely wound triangles.
import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.min.js';
import {GlobalCloudDisplay} from '../global-cloud-display.js';
import {ViewFrustum} from '../view-frustum.js';

const V=T.Vector3,R=6371000,scene=new T.Scene(),cloud=new GlobalCloudDisplay();
cloud.attach(scene,new V(1,0,0),{value:new V(0,1,0)});
const {low,middle,high}=cloud,origin=new V();
const shells=[low.geometry,middle.geometry];
const original=shells.map(g=>g.index.array.slice());
const camera=new T.PerspectiveCamera(67,16/9,.18,1e8);
const v=new V(),q=new V(),basis=new V();
let full=0,submitted=0,inside=0;
for(const [axis,alt,tilt,turn] of [
 [[1,0,0],100,.04,0],[[1,0,0],100,.04,Math.PI],
 [[.2,.35,-.8],1550,1.5,.3],[[0,1,0],4900,-.7,1.3],
 [[.2,-.5,-.8],9900,.08,2.6],[[0,-1,0],25000,-1.5,2.3],
 [[.6,.3,.4],50000,-.48,1.4]
]){
 const up=new V(...axis).normalize(),eye=up.clone().multiplyScalar(R+alt);
 const forward=new V().crossVectors(up,Math.abs(up.x)>.9?new V(0,1,0):new V(1,0,0))
  .normalize().applyAxisAngle(up,turn).multiplyScalar(Math.cos(tilt)).addScaledVector(up,Math.sin(tilt));
 camera.up.copy(up);camera.lookAt(forward);camera.updateMatrixWorld(true);
 const m=camera.matrixWorld.elements;
 const view={forward:forward.toArray(),right:m.slice(0,3),up:m.slice(4,7),projection:camera.projectionMatrix.toArray()};
 cloud.prepareView(eye,origin,0);
 const uncut=shells.map((g,i)=>{
  assert.deepEqual(g.index.array,original[i]);
  return g.index.array.slice(g.drawRange.start);
 });
 const prepare=()=>cloud.prepareView(eye,origin,0,undefined,view);
 prepare();
 assert.equal(low.material.side,alt===1550?T.DoubleSide:T.FrontSide);
 assert.equal(middle.material.side,alt===4900||alt===1550?T.DoubleSide:T.FrontSide);
 assert.equal(high.material.side,alt===9900?T.DoubleSide:T.FrontSide);
 const versions=shells.map(g=>g.index.version);
 prepare();assert.deepEqual(shells.map(g=>g.index.version),versions,'still view uploaded its indices again');
 for(let k=0;k<shells.length;k++){
  const g=shells[k],src=uncut[k],dst=g.index.array.subarray(0,g.drawRange.count);
  full+=src.length;submitted+=dst.length;
  assert.equal(dst.length%6,0);
  const heights=k?[1200,3100,4900,6100]:[500,1550,2490,6800,11100,13000];
  const visible=new Set();
  for(const id of new Set(src)){
   basis.fromBufferAttribute(g.attributes.position,id).normalize().applyQuaternion(low.quaternion);
   for(const h of heights){
    v.copy(basis).multiplyScalar(R+h).sub(eye);
    q.copy(v).project(camera);
    if(Math.max(Math.abs(q.x),Math.abs(q.y),Math.abs(q.z))<1){visible.add(id);break;}
   }
  }
  inside+=visible.size;
  let j=0;
  for(let i=0;i<src.length;i+=6){
   const triangle=src.subarray(i,i+6);
   if(j<dst.length&&triangle.every((id,n)=>id===dst[j+n])){j+=6;continue;}
   assert(!triangle.some(id=>visible.has(id)),'a visible triangle was culled');
  }
  assert.equal(j,dst.length,'deck order or winding changed');
 }
}
assert(submitted<full*.8&&inside>0);
const f=new ViewFrustum();
assert(!f.set({}));assert(!f.set({forward:[0,0,-1],right:[1,0,0],up:[0,1,0],projection:new T.OrthographicCamera().projectionMatrix.elements}));
cloud.dispose();
console.log(JSON.stringify({uncutTriangles:full/3,submittedTriangles:submitted/3,visibleVertices:inside}));
