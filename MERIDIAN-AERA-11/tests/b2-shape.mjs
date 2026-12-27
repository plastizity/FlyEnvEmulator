import * as T from '../vendor/three.module.min.js';
import {buildFlyingWing} from '../flying-wing.js';
import assert from 'node:assert/strict';
const {plane}=buildFlyingWing('b2');
const box=new T.Box3().setFromObject(plane,true),size=box.getSize(new T.Vector3());
console.log('Depth / span:',size.z/size.x);
assert(Math.abs(size.z/size.x-.40)<.01);
for(const m of plane.children){
 const g=m.geometry,idx=g.index.array,p=g.attributes.position,n=g.attributes.normal;
 const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3();
 let min=Infinity,zero=0;
 for(let i=0;i<idx.length;i+=3){
  a.fromBufferAttribute(p,idx[i]);b.fromBufferAttribute(p,idx[i+1]);c.fromBufferAttribute(p,idx[i+2]);
  const area=b.sub(a).cross(c.sub(a)).length()/2;
  min=Math.min(area,min);if(area<1e-10)zero++;
 }
 console.log(m.name,idx.length/3,'triangles, min area',min,'degenerate',zero);assert.equal(zero,0);
 assert(n.array.every(Number.isFinite));
}
