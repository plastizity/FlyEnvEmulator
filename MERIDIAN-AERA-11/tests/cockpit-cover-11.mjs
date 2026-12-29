// Validate the safe region against the actual opaque camera-space meshes.
// Projecting the triangles directly keeps this independent of the shader.
import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.min.js';
import {createVehicleAsset} from '../vehicle-assets.js';

const scale=640,width=2*scale*1.25;
for(const id of ['business','trainer','turboprop','airliner','fighter']){
 const {model}=createVehicleAsset(id);
 const g=model.cockpit,cover=g.userData.panelCover;
 const [half,bottom,top,bend]=cover,rows=Math.ceil(bottom*scale)+1;
 const hit=new Uint8Array(width*rows);
 g.updateMatrixWorld(true);
 const local=new T.Matrix4(),p=new T.Vector3();
 const mark=(a,b,c)=>{
  if(!a||!b||!c)return;
  const lo=Math.max(0,Math.ceil(Math.min(a.y,b.y,c.y))),hi=Math.min(rows-1,Math.floor(Math.max(a.y,b.y,c.y)));
  for(let y=lo;y<=hi;y++){
   let left=width,right=0;
   for(const [u,v] of [[a,b],[a,c],[b,c]]){
    if(y<Math.min(u.y,v.y)||y>Math.max(u.y,v.y)||v.y===u.y)continue;
    const x=u.x+(v.x-u.x)*(y-u.y)/(v.y-u.y);
    left=Math.min(left,x);right=Math.max(right,x);
   }
   if(right>=left)hit.fill(1,y*width+Math.max(0,Math.ceil(left)),y*width+Math.min(width,Math.floor(right)+1));
  }
 };
 for(const o of g.children){
  if(!o.isMesh||!o.visible||o.material.transparent||!o.material.depthWrite)continue;
  const position=o.geometry.attributes.position,indices=o.geometry.index.array;
  if(position.usage===T.DynamicDrawUsage)continue;
  local.copy(o.matrixWorld);
  const verts=Array.from({length:position.count},(_,i)=>{
   p.fromBufferAttribute(position,i).applyMatrix4(local);
   return p.z<-.19&&p.z> -2?{x:width/2-scale*p.x/p.z,y:scale*p.y/p.z}:null;
  });
  for(let i=0;i<indices.length;i+=3)mark(verts[indices[i]],verts[indices[i+1]],verts[indices[i+2]]);
 }
 let tested=0,miss=0;
 for(let i=0;i<width;i++){
  const x=(i-width/2)/scale;if(Math.abs(x)>half)continue;
  for(let j=Math.ceil(scale*(top+bend*x*x));j<=scale*bottom;j++){
   if(!hit[j*width+i])miss++;
   tested++;
  }
 }
 assert(tested>150000);
 console.log(id,{tested,miss});
 assert.equal(miss,0);
 for(const group of [g,model.plane])group.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});
}
