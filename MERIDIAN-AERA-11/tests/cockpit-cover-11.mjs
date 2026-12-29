// Validate the safe region against the actual opaque camera-space meshes.
// Projecting the triangles directly keeps this independent of the shader.
import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.min.js';
import {createVehicleAsset} from '../vehicle-assets.js';

const scale=640;
for(const id of ['business','trainer','turboprop','airliner','fighter','bush','sailplane','aerobat',
 'speedboat','yacht','earthrace','seashadow','zumwalt','lun','sub',
 'tug','foil','outrigger','reefpod','bathyscaphe','mantis']){
 const {model}=createVehicleAsset(id);
 const g=model.cockpit,cover=g.userData.panelCover;
 const [half,bottom,top,bend]=cover,shift=id==='sub'?Math.ceil(1.47*scale):0;
 const rows=shift?shift*2+1:Math.ceil(bottom*scale)+1;
 const width=Math.ceil(scale*(shift?1.9:1.25))*2;
 const hit=new Uint8Array(width*rows);
 // Wheels, sticks and levers share the opaque trim. Move every control
 // and exclude all touched vertex ranges from the silhouette proof.
 g.userData.syncInstruments({profile:{turn:1},rates:{y:.7},stickRoll:1,stickPitch:.5,throttle:.3});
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
  const motion=position.updateRanges;
  if(position.usage===T.DynamicDrawUsage&&!motion.length)continue;
  local.copy(o.matrixWorld);
  const verts=Array.from({length:position.count},(_,i)=>{
   if(motion.some(r=>i*3>=r.start&&i*3<r.start+r.count))return null;
   p.fromBufferAttribute(position,i).applyMatrix4(local);
   return p.z<-.19&&p.z> -2?{x:width/2-scale*p.x/p.z,y:shift+scale*p.y/p.z}:null;
  });
  for(let i=0;i<indices.length;i+=3)mark(verts[indices[i]],verts[indices[i+1]],verts[indices[i+2]]);
 }
 let tested=0,miss=0;
 for(let i=0;i<width;i++){
  const x=(i-width/2)/scale;if(Math.abs(x)>half)continue;
  for(let j=Math.ceil(scale*(top+bend*x*x));j<=scale*bottom;j++){
   if(!hit[(shift+j)*width+i])miss++;
   tested++;
  }
 }
 if(shift){
  // Include the top and side regions outside the sub's clear aperture.
  for(let i=0;i<width;i++)for(let j=0;j<rows;j++){
   const x=(i-width/2)/scale,y=(j-shift)/scale+.018;
   if((x/.851)**2+(y/.666)**2<=1||(x/1.846)**2+(y/1.435)**2>=1)continue;
   if(!hit[j*width+i])miss++;tested++;
  }
 }
 assert(tested>150000);
 console.log(id,{tested,miss});
 assert.equal(miss,0);
 for(const group of [g,model.plane])group.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});
}
