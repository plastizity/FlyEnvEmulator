// Check both moving underwater grids and the swimming envelope by projecting
// the omitted vertices. Exercise first entry over sand and later fish too.
import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.min.js';
import {MarineDisplay} from '../marine-environment.js';
import {ShoalDisplay} from '../shoal-display.js';
import {R} from '../terrain.js';
import {findReefDive} from '../ocean-floor.js';
import {createSeaEnvironment} from '../ocean-waves.js';

const {unit}=findReefDive(),pos=unit.clone().multiplyScalar(R-12);
const display=new MarineDisplay(new T.Scene(),{setVesselDisplay(){},clearVesselDisplay(){}},unit,null,null,true);
const env=createSeaEnvironment(),state={pos,q:new T.Quaternion(),profile:{id:'sub'},seaEnvironment:env};
const east=new T.Vector3(unit.z,0,-unit.x).normalize(),south=east.clone().cross(unit);
const local=new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(east,unit,south));
const camera=new T.PerspectiveCamera(65,16/9,.15,1e8),surface=display.surface.geometry;
const full=surface.index.array.slice(),p=surface.attributes.position;
const reference=display.bottom.geometry.clone();
const point=new T.Vector4(),codes=new Uint8Array(p.count);
let frameId=0,omitted=0,fish=0;
function project(x,y,z,m){
 const v=point.set(x,y,z,1).applyMatrix4(m);
 return (v.x< -v.w?1:0)|(v.x>v.w?2:0)|(v.y< -v.w?4:0)|(v.y>v.w?8:0);
}
function check(x,z,depth,amplitude,checkNormals=false){
 const eye=pos.clone().addScaledVector(east,x).addScaledVector(south,z).addScaledVector(unit,12-depth);
 camera.position.copy(eye).sub(pos);camera.updateMatrixWorld();camera.updateProjectionMatrix();
 const axis=(x,y,z)=>new T.Vector3(x,y,z).applyQuaternion(camera.quaternion).toArray();
 const view={frameId:++frameId,eye:eye.toArray(),origin:pos.toArray(),
  forward:axis(0,0,-1),right:axis(1,0,0),up:axis(0,1,0),projection:camera.projectionMatrix.elements};
 env.amplitudes.fill(amplitude/6);
 const receipt=display.prepareMedium(state,pos,eye,0);
 assert(receipt.underwater);
 const stats=display.present({frameId,view,underwater:true,renderRequest:{frameId,view,underwater:true}},receipt,pos,eye);
 if(checkNormals){
  const {position,normal}=display.bottom.geometry.attributes;
  reference.attributes.position.copy(position);
  reference.computeVertexNormals();
  assert.deepEqual(normal.array,reference.attributes.normal.array,'clipped patch changed normals');
 }
 display.world.updateMatrixWorld(true);
 const clip=new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
 const m=clip.clone().multiply(display.surface.matrixWorld);
 // No phase can leave the interval [-sum |A|, sum |A|]. Project both
 // endpoints for every vertex, independently of the culling algorithm.
 for(let i=0;i<p.count;i++)codes[i]=project(p.getX(i),-amplitude,p.getZ(i),m)&project(p.getX(i),amplitude,p.getZ(i),m);
 let k=0;
 assert.equal(stats.ceilingTriangles*3,surface.drawRange.count);
 for(let i=0;i<full.length;i+=6){
  if(k<surface.drawRange.count&&full[i]===surface.index.array[k]){
   for(let j=0;j<6;j++)assert.equal(full[i+j],surface.index.array[k++]);
  }else for(let j=i;j<i+6;j+=3){
   assert(codes[full[j]]&codes[full[j+1]]&codes[full[j+2]],'lost displaced ceiling triangle');
   omitted++;
  }
 }
 assert.equal(k,surface.drawRange.count);
 const shoals=display.shoals;
 if(!shoals.count)return;
 const g=shoals.mesh.geometry,a=shoals.rows,b=shoals.buffer.array,stride=shoals.buffer.stride;
 assert.equal(g.instanceCount,stats.visibleFish);
 m.copy(clip).multiply(display.world.matrixWorld);
 const cameraLocal=display._bed.uObserver.value,q=new T.Vector3();
 k=0;
 for(let i=0;i<stride*shoals.count;i+=stride){
  if(k<stride*g.instanceCount&&a[i]===b[k]&&a[i+2]===b[k+2]&&a[i+8]===b[k+8]){
   for(let j=0;j<stride;j++)assert.equal(a[i+j],b[k++]);
   continue;
  }
  fish++;
  for(let t=0;t<24;t++){
   // Sample the largest body orbit and maximal dodges, independently of
   // what angle the player or fish currently faces.
   const angle=t*Math.PI/12,r=a[i+9]+.069;
   const dx=(3.06+r)*Math.cos(angle),dz=(2.05+r)*Math.sin(angle);
   const ex=dx*a[i+6]-dz*a[i+7]+1.46*Math.cos(angle*7);
   const ez=dx*a[i+7]+dz*a[i+6]+1.46*Math.sin(angle*7);
   const y=a[i+1]+ex*a[i+4]+ez*a[i+5]+a[i+10]+.122*Math.sin(angle*5);
   q.set(a[i]+ex,y,a[i+2]+ez);
   if(q.distanceTo(cameraLocal)<21.5)assert(project(q.x,q.y,q.z,m),'visible fish missing');
  }
 }
 assert.equal(k,stride*g.instanceCount);
}
camera.quaternion.copy(local);
check(0,0,12,.4,true);
const c=display.ceilingVisibility,shoals=display.shoals;
assert(shoals.count>shoals.mesh.geometry.instanceCount);
const initial=surface.drawRange.count,versions=()=>[surface.index.version,shoals.buffer.version];
const paused=versions();
check(0,0,12,.4);assert.deepEqual(versions(),paused);
check(0,0,12,4.1);assert(surface.drawRange.count>=initial);
for(let i=0;i<40;i++){
 camera.quaternion.copy(local).multiply(new T.Quaternion().setFromEuler(new T.Euler(1.55*Math.sin(i),i*2.4,i*.43,'YXZ')));
 camera.fov=30+13*i%67;camera.aspect=[.6,1,1.78,2.6][i%4];
 const shift=Math.floor(i/10);
 check(15*shift+7.49*Math.cos(i),-15*shift+7.49*Math.sin(i),6+i%11,.14+i%5,i%10===0);
}
assert(omitted>30000&&fish>100);
assert.equal(c.restore(),full.length/3);assert.deepEqual(surface.index.array,full);
assert.equal(shoals.show(null),shoals.count);
assert.deepEqual(shoals.buffer.array.subarray(0,shoals.count*16),shoals.rows.subarray(0,shoals.count*16));
// The first patch had no fish when the other materials changed depth mode.
const late=new ShoalDisplay(new T.Group(),display._bed,2.5,true),h=reference.attributes.substrate;
assert.equal(late.rebuild(reference,0,0,893,false),0);assert.equal(late.mesh,null);
for(let i=0;i<h.count;i++){h.setY(i,1);reference.attributes.position.setY(i,-18);}
assert(late.rebuild(reference,0,0,893,false)>0);
const shader={vertexShader:'',fragmentShader:''};
late.mesh.material.onBeforeCompile(shader,null);
for(const source of Object.values(shader))assert(source.includes('#undef USE_LOGDEPTHBUF'));
late.dispose();display.dispose();reference.dispose();
console.log('PASS submerged ceiling, bed normals, fish projection and late depth',{frameId,omitted,fish});
