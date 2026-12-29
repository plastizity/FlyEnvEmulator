// Exercise the instanced colonies against the actual launch slope. Compare
// the culled prefix to a direct, homogeneous projection of every omitted
// vertex, including the whole sway envelope of a grass blade.
import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.min.js';
import {R,WORLD_SEED} from '../terrain.js';
import {MarineDisplay} from '../marine-environment.js';
import {buildMarineModel} from '../marine-models.js';
import {findReefDive} from '../ocean-floor.js';

const {unit,heading}=findReefDive(),pos=unit.clone().multiplyScalar(R-12);
const env=new MarineDisplay(new T.Scene(),{setVesselDisplay(){},clearVesselDisplay(){}},unit);
const state={pos,q:new T.Quaternion(),profile:{id:'sub'}};
const reef=env.reef,eye=reef.uniforms.uObserver.value;
env._patch(pos,pos,state,false);
const batches=Object.entries(reef.batches),p=new T.Vector3(),a=p.clone(),b=p.clone();
function grow(kind,pos,t){
 const {x,y,z}=pos;
 if(kind==='grass')return p.set(x+.30*t*Math.max(0,y),y,z+.14*t*Math.max(0,y));
 if(kind==='rock')return p.set(x*(.73+.37*(t+.5))+y*t*.56,y*(.78+.36*(t+.5)),z*(1.09-.31*(t+.5)));
 return p.set(x*(1+.18*t)+y*.28*t,y*(1-.22*t),z*(1-.28*t));
}
let tips=0;
for(const [kind,batch] of batches){
 const g=batch.mesh.geometry,{position,normal,pigment,sky}=g.attributes,indices=g.index.array;
 assert.equal(batch.mesh.material.side,T.DoubleSide);
 const {anchor,ground,growth,bedHorizon}=g.attributes;
 assert.equal(batch.buffer.stride,10);
 for(const [attr,width,offset] of [[anchor,3,0],[ground,3,3],[growth,4,6]]){
  assert.equal(attr.data,batch.buffer);assert.equal(attr.itemSize,width);assert.equal(attr.offset,offset);
 }
 assert(bedHorizon.normalized&&bedHorizon.itemSize===4&&bedHorizon.array instanceof Uint8Array);
 assert.equal(bedHorizon.array.length,batch.horizon.length);
 // The slack around each stamp covers its widest inverse rotation.
 const stretch=kind==='rock'?1.09/.73:1.14/.91;
 assert(batch.stampRadius*20*stretch+.5<Math.sqrt(batch.stamp.length)/2);
 const footprint=kind==='rock'?3.08*1.24*1.10:2.18*1.16*1.14;
 assert(batch.stampRadius*footprint<=(kind==='rock'?6.2:4.1));
 assert.equal(new Set(indices).size,position.count);
 assert.equal(sky.count,position.count);
 assert(sky.normalized&&sky.array.includes(0)&&sky.array.includes(255));
 assert(sky.array.some((v,i)=>v!==sky.array[i^1]),'direction-independent shadow on '+kind);
 for(let i=0;i<position.count;i++){
  assert(Math.abs(p.fromBufferAttribute(normal,i).length()-1)<1e-5);
  if(kind==='antler'&&pigment.getW(i)===2)tips++;
  // Each axis is affine in the trait, so the maximum lies at an endpoint.
  for(const t of [-.5,.5])assert(grow(kind,a.fromBufferAttribute(position,i),t).length()<=batch.extent);
 }
 for(let i=0;i<indices.length;i+=3){
  p.fromBufferAttribute(position,indices[i]);
  a.fromBufferAttribute(position,indices[i+1]).sub(p);
  b.fromBufferAttribute(position,indices[i+2]).sub(p);
  assert(a.cross(b).lengthSq()>1e-15,'degenerate '+kind);
 }
}
assert(tips>35);
const camera=new T.PerspectiveCamera(65,16/9,.1,1e5);
const base=new T.Vector3(),axis=base.clone(),right=base.clone(),across=base.clone();
const pose=new T.Matrix4(),clip=new T.Matrix4(),point=new T.Vector4();
let omitted=0,views=0;
function check(){
 camera.updateMatrixWorld();camera.updateProjectionMatrix();
 const q=env.world.quaternion.clone().multiply(camera.quaternion);
 const vector=(x,y,z)=>new T.Vector3(x,y,z).applyQuaternion(q).toArray();
 const view={forward:vector(0,0,-1),right:vector(1,0,0),up:vector(0,1,0),projection:camera.projectionMatrix.elements};
 eye.copy(camera.position);
 const drawn=reef.show(view,env.world.quaternion);
 const matrix=new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
 let actual=0,triangles=0;
 for(const [kind,{mesh,rows,buffer,horizon,count}] of batches){
  const g=mesh.geometry,P=g.attributes.position,visible=buffer.array;
  let next=0;
  for(let i=0;i<count*10;i+=10){
   if(next<g.instanceCount*10&&visible[next]===rows[i]&&visible[next+2]===rows[i+2]){
    for(let k=0;k<10;k++)assert.equal(visible[next+k],rows[i+k]);
    for(let k=0;k<4;k++)assert.equal(g.attributes.bedHorizon.array[4*(next/10)+k],horizon[4*(i/10)+k]);
    next+=10;continue;
   }
   base.fromArray(rows,i);
   const t=Math.max(0,(base.distanceTo(eye)/rows[i+9]-.68)/.32);
   if(t>=1)continue;
   const size=rows[i+6]*(1-t*t*(3-2*t));
   axis.set(0,1,0).lerp(p.fromArray(rows,i+3),.65).normalize();
   right.set(Math.cos(rows[i+7]),0,Math.sin(rows[i+7]));
   across.crossVectors(right,axis).normalize();right.crossVectors(axis,across);
   pose.makeBasis(right,axis,across).setPosition(base);
   clip.multiplyMatrices(matrix,pose);
   let mask=15;
   for(let j=0;j<P.count;j++){
    a.fromBufferAttribute(P,j);
    for(let k=0;k<(kind==='grass'?2:1);k++){
     grow(kind,a,kind==='grass'?k-.5:rows[i+8]-.5).multiplyScalar(size);
     point.set(p.x,p.y,p.z,1).applyMatrix4(clip);
     mask&=(point.x< -point.w?1:0)|(point.x>point.w?2:0)|(point.y< -point.w?4:0)|(point.y>point.w?8:0);
    }
   }
   assert(mask,'visible '+kind+' omitted');
   omitted++;
  }
  assert.equal(next/10,g.instanceCount);
  actual+=g.instanceCount;triangles+=g.instanceCount*g.index.count/3;
 }
 assert.equal(drawn,actual);views++;
 return triangles;
}
const mount=buildMarineModel('sub').camera;
function launch(){
 // Chase and helm offsets in the tangent frame, with the route yaw.
 const turn=heading*Math.PI/180,up=new T.Vector3(0,1,0);
 const anchor=(x,y,z)=>new T.Vector3(x,y-12,z).applyAxisAngle(up,-turn);
 camera.position.copy(anchor(...mount.chase));
 camera.lookAt(anchor(...mount.look));const chase=check();
 camera.position.copy(anchor(...mount.seat));
 camera.rotation.set(mount.sightPitch||0,-turn,0,'YXZ');const helm=check();
 return [chase,helm];
}
const standard=launch();
const versions=()=>batches.flatMap(([,b])=>[b.buffer.version,b.mesh.geometry.attributes.bedHorizon.version]);
const stable=versions();
camera.position.x+=.139;camera.rotateY(.0049);
check();assert.deepEqual(versions(),stable,'unnecessary upload inside movement guard');
camera.position.x+=.471;camera.rotateY(.0151);check();
for(let i=0;i<18;i++){
 camera.position.set(7.49*Math.sin(i),-5-i%11,7.49*Math.cos(i));
 camera.rotation.set(Math.sin(i*.71)*1.37,i*2.39996,i*.48,'YXZ');
 camera.fov=34+i*17%58;camera.aspect=[.63,1.,1.78,2.6][i%4];
 check();
}
assert(omitted>1000);
camera.fov=65;camera.aspect=16/9;
env._patch(pos,pos,state,true);
const low=launch();
if(WORLD_SEED===893){
 // The same six families in the production chase and helm cameras.
 assert(standard[0]<31000&&standard[1]<31000);
 assert(low[0]<15000&&low[1]<13000);
}
assert(low.every((n,i)=>n>0&&n<standard[i]));
// Isolate growth conditions on the same grid, without a bank horizon.
// A sunlit hard ledge should carry continuous cover in places. Bare
// sand remains open, while deep rocky shelves still support sponges.
const bed=env.bottom.geometry,substrate=bed.attributes.substrate;
bed.deleteAttribute('bedHorizon');
const live=()=>reef.counts.antler+reef.counts.plate+reef.counts.brain;
function cover(depth,rock,habitat){
 for(let i=0;i<substrate.count;i++){
  bed.attributes.position.setY(i,-depth);
  substrate.setXY(i,rock,habitat);
 }
 reef.rebuild(bed,0,0,893,false);
 reef.show(null);
 const {data,width}=reef.shadow.image;
 let occupied=0;
 for(let y=width/4;y<3*width/4;y++)for(let x=width/4;x<3*width/4;x++){
  if(data[x+y*width]>90)occupied++;
 }
 return occupied/(width/2)**2;
}
const hard=cover(17,1,1);
assert(live()>300&&hard>.30);
for(const [,batch] of batches){
 const g=batch.mesh.geometry;
 assert(!g.attributes.bedHorizon.array.subarray(0,4*g.instanceCount).some(Boolean));
}
// Verify every byte against a full restamp, including the four corners
// outside the common disc. Invalidate on a changed slope, substrate,
// quality, seed or teleport even if the patch happens to line up.
const cache=reef.patch,limits=reef.sizes;
const rows=()=>batches.map(([,b])=>b.rows.slice(0,b.count*10));
function compareContact(x,z,reuse=true,seed=893,low=false){
 reef.rebuild(bed,x,z,seed,low);
 assert.equal(reef.reuse,reuse);assert.equal(reef.patch,cache);assert.equal(reef.sizes,limits);
 const shifted=reef.shadow.image.data.slice(),roots=rows();
 reef.rebuild(bed,x,z,seed,low);
 assert.equal(reef.reuse,false);
 assert.deepEqual(rows(),roots,'cached growth limit changed a root');
 assert.deepEqual(reef.shadow.image.data,shifted);
}
compareContact(15,0);compareContact(0,-15);compareContact(-15,0);compareContact(0,15);
compareContact(15,30);compareContact(0,30);compareContact(0,15);
const middle=(substrate.count-1)/2;
bed.attributes.position.setY(middle,-15);compareContact(0,0,false);
bed.attributes.position.setY(middle,-17);compareContact(15,0,false);
substrate.setXY(middle,0,0);compareContact(0,0,false);
substrate.setXY(middle,1,1);compareContact(-15,0,false);
compareContact(0,0,false,257);compareContact(0,15,false,257,true);
compareContact(-15,30,true,257,true);compareContact(300,90,false,257,true);
const sand=cover(17,0,0);
assert(live()===0&&sand<.09);
cover(79,1,0);assert(live()===0&&reef.counts.sponge>0);
assert.equal(cover(1,0,0),0);
env.dispose();
console.log('PASS reef exposure, frustum, deformation and submission budget',{tips,views,omitted,standard,low,hard,sand});
