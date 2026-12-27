// A deliberately split art panel: each paint patch has its own vertex indices
// along a scalloped join. Both halves must agree even when object LOD changes.
// This fixture tests the geometric invariant, not real vehicle dimensions.
import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.min.js';
import {VehicleLOD} from '../vehicle-lod.js';
function patch(sign,flag){
 const nx=17,ny=90,pos=[],normal=[],ix=[],seam=[];
 for(let j=0;j<=ny;j++){
  const y=-1+2*j/ny,join=.085*Math.sin(y*4.6)+.021*Math.sin(y*9);
  for(let i=0;i<=nx;i++){
   // Asymmetric row geometry on each side makes independent simplification
   // a meaningful negative control (not two copies of identical tessellation).
   const u=(i/nx)**(sign===1?1.05:1.31),x=join*(1-u)+sign*u;
   pos.push(x,y,.04*Math.sin(y*2.7)*(1-u));normal.push(0,0,1);
   if(!i)seam.push(j*(nx+1));
  }
 }
 for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){
  const a=j*(nx+1)+i,b=a+1,d=a+nx+1,c=d+1;
  if(sign>0)ix.push(a,b,c,a,c,d);else ix.push(a,c,b,a,d,c);
 }
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('normal',new T.Float32BufferAttribute(normal,3));g.setIndex(ix);
 if(flag)g.userData.preserveLODBoundaries=true;
 return {g,seam};
}
const key=(p,i)=>p.getX(i)+','+p.getY(i)+','+p.getZ(i);
const ek=(a,b)=>a<b?a+'|'+b:b+'|'+a;
function run(protectedPatch){
 const root=new T.Group(),src=[],seq=[];
 const mat=new T.MeshBasicMaterial();
 for(const side of [-1,1]){const {g,seam}=patch(side,protectedPatch),p=g.getAttribute('position');src.push(g);seq.push(seam.slice(1).map((i,j)=>ek(key(p,seam[j]),key(p,i))));root.add(new T.Mesh(g,mat));}
 const lod=new VehicleLOD(root),cam=new T.OrthographicCamera(-1,1,1,-1,.01,100),h=400;
 cam.position.z=10;cam.updateMatrixWorld(true);const basePx=lod.projectedSize(cam,h),counts={};
 for(const [level,px] of [['medium',160],['low',50]]){
  lod.prepare(level);cam.top=basePx/px;cam.bottom=-cam.top;cam.updateProjectionMatrix();lod.update(cam,h);assert.equal(lod.level,level);
  let absent=0;
  for(const [n,m] of root.children.entries()){
   const g=m.geometry,p=g.getAttribute('position'),ix=g.index.array,edges=new Set();assert(g.index.count<src[n].index.count);
   for(let i=0;i<ix.length;i+=3){const a=key(p,ix[i]),b=key(p,ix[i+1]),c=key(p,ix[i+2]);edges.add(ek(a,b));edges.add(ek(b,c));edges.add(ek(c,a));}
   absent+=seq[n].filter(x=>!edges.has(x)).length;
  }
  counts[level]=absent;
 }
 lod.dispose();for(const [i,m] of root.children.entries()){assert.equal(m.geometry,src[i]);src[i].dispose();}mat.dispose();return counts;
}
const no=run(false),yes=run(true);
assert(no.low>0,'negative control should lose at least one original seam segment');
assert.deepEqual(yes,{medium:0,low:0},'marked meshes must retain all coupled boundary segments in this fixture');
console.log('PASS split panel seam: lost source segments before/after opt-in',no,yes,'; other materials/draw passes unchanged.');
