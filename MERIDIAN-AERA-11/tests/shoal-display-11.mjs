// Touch the same reef by travelling across four patch boundaries. Check
// the entire formation, including fish currently behind the viewer.
import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.min.js';
import {ShoalDisplay} from '../shoal-display.js';

const world=new T.Group(),uniforms={uTime:{value:0}};
const step=2.5,n=97,mid=(n-1)/2,display=new ShoalDisplay(world,uniforms,step);
const bed=new T.BufferGeometry();
const p=new T.Float32BufferAttribute(new Float32Array(n*n*3),3);
const h=new T.Float32BufferAttribute(new Float32Array(n*n*2),2);
bed.setAttribute('position',p);bed.setAttribute('substrate',h);
function patch(gx,gz,low=false,depth=18,reef=1,seed=47){
 for(let j=0;j<n;j++)for(let i=0;i<n;i++){
  const x=(i-mid)*step,z=(j-mid)*step;
  const y=-depth+.78*Math.sin(.31*(gx+x))+.64*Math.cos(.18*(gz+z));
  p.setXYZ(i+n*j,x,y,z);h.setXY(i+n*j,.7,reef);
 }
 const count=display.rebuild(bed,gx,gz,seed,low),records=new Map();
 if(!count)return records;
 const {mesh,buffer}=display,g=mesh.geometry;
 assert.equal(g.instanceCount,count);
 assert.equal(world.children.length,1);
 assert.equal(g.index.count*count/3<=(low?6000:12000),true);
 assert.equal(buffer.updateRanges.length,1);
 assert.equal(buffer.updateRanges[0].count,buffer.stride*count);
 for(let i=0;i<count;i++){
  const f=Array.from(buffer.array.subarray(i*buffer.stride,(i+1)*buffer.stride));
  assert(f.every(Number.isFinite));
  const [x,y,z,,dx,dz,c,s,lag,lane,rise,size,deep,,,speed]=f;
  assert(Math.abs(c*c+s*s-1)<1e-6&&Math.abs(speed)>.1);
  assert(size>.2&&size<.6&&(deep===0||deep===1));
  // Include the maximum eccentric radius, lane, body wave and bow dodge.
  const sweep=3.06+lane+.069+1.46;
  assert(sweep+21.5<27&&sweep+.75*size<3*step);
  // The same plane clears every reachable triangle, even at the lowest
  // point of the undulation and with a conservative body radius.
  const k=x/step+mid+(z/step+mid)*n;
  for(let a=-3;a<=3;a++)for(let b=-3;b<=3;b++){
   const clear=y+step*(a*dx+b*dz)-p.getY(k+a+b*n);
   assert(clear+rise-.122-.82*size>2.15);
  }
  f[0]+=gx;f[2]+=gz;
  records.set([f[0],f[2],lag].join('/'),f);
 }
 assert.equal(records.size,count);
 return records;
}
for(const [depth,reef] of [[4,1],[80,1],[18,0]]){
 assert.equal(patch(0,0,false,depth,reef).size,0);
 assert.equal(world.children.length,0);
}
const start=patch(0,0),{mesh,buffer}=display,g=mesh.geometry;
assert(start.size>=64&&start.size<=96);
assert(mesh.visible&&g.isInstancedBufferGeometry&&!mesh.frustumCulled);
assert.equal(mesh.material.uniforms.uTime,uniforms.uTime);
for(const name of ['shoal','course','formation','appearance'])assert.equal(g.attributes[name].data,buffer);
const pos=g.attributes.position,ix=g.index.array,a=new T.Vector3(),b=a.clone(),c=a.clone();
assert.equal(new Set(ix).size,pos.count);
assert.deepEqual(new Set(g.attributes.fin.array),new Set([0,1,2,3]));
for(let i=0;i<pos.count;i++)assert(Math.abs(a.fromBufferAttribute(g.attributes.normal,i).length()-1)<1e-5);
for(let i=0;i<ix.length;i+=3){
 a.fromBufferAttribute(pos,ix[i]);b.fromBufferAttribute(pos,ix[i+1]);c.fromBufferAttribute(pos,ix[i+2]);
 assert(b.sub(a).cross(c.sub(a)).lengthSq()>1e-14);
}
uniforms.uTime.value=127;
assert.deepEqual(patch(0,0),start);
assert.notDeepEqual(patch(0,0,false,18,1,109),start);
const mobile=patch(0,0,true);
assert(mobile.size>=32&&mobile.size<=48);
for(const [key,f] of mobile)assert.deepEqual(start.get(key),f);
for(const [x,z] of [[15,0],[-15,0],[0,-15],[0,15],[15,-15]]){
 const next=patch(x,z);
 for(const [from,to] of [[start,next],[next,start]])for(const [key,f] of from){
  if(to.has(key))assert.deepEqual(to.get(key),f);
  else assert(Math.hypot(f[0]-x/2,f[2]-z/2)>=27.5);
 }
 assert.equal(display.buffer,buffer);
 assert.equal(display.mesh,mesh);
}
patch(0,0,false,95);
assert(!mesh.visible&&g.instanceCount===0);
assert.deepEqual(patch(0,0),start);
let disposed=0;
for(const item of [g,mesh.material])item.addEventListener('dispose',()=>disposed++);
display.dispose();display.dispose();bed.dispose();
assert.equal(disposed,2);
assert.equal(world.children.length,0);
console.log('PASS reef habitat, swept clearance, patch continuity and one draw',start.size,mobile.size,g.index.count/3);
