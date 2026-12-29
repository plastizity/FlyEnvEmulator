// Prove conservative clipping against direct homogeneous camera projection,
// independent of the frustum helper and the visibility cache.
import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.min.js';
import {BedVisibility} from '../bed-visibility.js';
import {MarineDisplay} from '../marine-environment.js';
import {findReefDive} from '../ocean-floor.js';
import {R} from '../terrain.js';

const home=findReefDive().unit,origin=home.clone().multiplyScalar(R-12);
const env=new MarineDisplay(new T.Scene(),{setVesselDisplay(){},clearVesselDisplay(){}},home);
const state={profile:{id:'sub'},pos:origin,vel:new T.Vector3(),q:new T.Quaternion()};
env._patch(origin,origin,state,false);
const g=env.bottom.geometry.clone(),orientation=env.world.quaternion.clone();
env.dispose();
const index=g.index,full=index.array.slice(),p=g.attributes.position,vertices=p.array.slice();
const normal=g.attributes.normal.array.slice(),bed=new BedVisibility(g);
assert.equal(index.count,18432*3);
bed.restore();bed.rebuild();
const camera=new T.PerspectiveCamera(65,16/9,.1,20),eye=new T.Vector3(0,-12,0);
const v=new T.Vector4(),codes=new Uint8Array(p.count);
let tested=0,omitted=0;
function check(yaw,pitch=0,roll=0,fov=65,aspect=16/9){
 camera.position.copy(eye);
 camera.rotation.set(pitch,yaw,roll,'YXZ');camera.updateMatrixWorld();
 camera.fov=fov;camera.aspect=aspect;camera.updateProjectionMatrix();
 const q=orientation.clone().multiply(camera.quaternion);
 const axis=(x,y,z)=>new T.Vector3(x,y,z).applyQuaternion(q).toArray();
 const view={forward:axis(0,0,-1),right:axis(1,0,0),up:axis(0,1,0),projection:camera.projectionMatrix.toArray()};
 const drawn=bed.show(view,orientation,eye),n=drawn*3;
 assert.equal(g.index,index);assert.equal(index.count,full.length);
 assert.deepEqual(g.drawRange,{start:0,count:n});
 const m=new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
 for(let i=0;i<p.count;i++){
  v.set(p.getX(i),p.getY(i),p.getZ(i),1).applyMatrix4(m);
  // Ignore both near and far: even the distant edge must remain covered.
  codes[i]=(v.x< -v.w?1:0)|(v.x>v.w?2:0)|(v.y< -v.w?4:0)|(v.y>v.w?8:0);
 }
 let k=0;
 for(let i=0;i<full.length;i+=6){
  if(k<n&&full[i]===index.array[k]){
   for(let j=0;j<6;j++)assert.equal(index.array[k++],full[i+j]);
  }else for(let j=i;j<i+6;j+=3){
   assert(codes[full[j]]&codes[full[j+1]]&codes[full[j+2]],'omitted potentially visible triangle '+j/3);
   omitted++;
  }
 }
 assert.equal(k,n);tested++;
 return drawn;
}
const level=check(0),revision=index.version;
assert(level>0&&level<18432*.5);
assert.deepEqual(index.updateRanges,[{start:0,count:level*3}]);
for(let i=0;i<4;i++)assert.equal(check(0),level);
for(const sign of [-1,1]){
 eye.x=sign*1.49;
 assert.equal(check(sign*.044),level);
}
assert.equal(index.version,revision,'stationary or guarded motion uploaded indices');
for(let i=0;i<60;i++){
 eye.set(7.49*Math.cos(i),-4-i%13,7.49*Math.sin(i));
 check(i*2.39996,Math.sin(i*.38)*1.56,i*.31,24+(i*19)%77,[.55,1,16/9,2.8][i%4]);
}
assert.deepEqual(p.array,vertices);assert.deepEqual(g.attributes.normal.array,normal);
eye.set(0,-12,0);check(0);
assert.equal(bed.show({projection:camera.projectionMatrix.elements},orientation,eye),18432);
assert.deepEqual(index.array,full);
const restored=index.version;bed.restore();assert.equal(index.version,restored);
check(.8);bed.restore();g.computeVertexNormals();assert.deepEqual(g.attributes.normal.array,normal);

// Raise one interior vertex in an otherwise invisible patch. It must appear
// even with an unchanged camera and unchanged heights at all tile corners.
for(let i=0;i<p.count;i++)p.setY(i,-500);
bed.rebuild();assert.equal(check(0),0);
bed.restore();p.setY(13*97+49,-10);bed.rebuild();
const peak=check(0);assert(peak>0&&peak<level);
assert.equal(bed.show(null),18432);assert.deepEqual(index.array,full);
g.dispose();
console.log('PASS seabed visibility, order, guard and patch normals',{level,full:18432,tested,omitted});
