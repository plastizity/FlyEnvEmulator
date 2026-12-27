// Deterministic geometry-only exterior LOD tests and software silhouette
// diagnostic. No physical GPU or FPS claims. node tests/vehicle-lod.mjs
import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.min.js';
import {VehicleLOD} from '../vehicle-lod.js';import {buildPropModel} from '../prop-models.js';import {buildMarineModel} from '../marine-models.js';
const V=(...x)=>new T.Vector3(...x),up=V(0,1,0),he=720,camera=new T.PerspectiveCamera(65,16/9,.1,1e7);
const directions=[V(.36,.35,.85).normalize(),V(1,.05,0).normalize(),V(.08,1,.1).normalize()];
function px(lod,w){const r=lod._r,d=r*camera.projectionMatrix.elements[5]*he/w;camera.position.set(0,0,Math.sqrt(r*r+d*d));camera.lookAt(0,0,0);return lod.update(camera,he);}
function silhouette(root,r,diam,dir){
 const w=diam+8,img=new Uint8Array(w*w),rx=V().crossVectors(up,dir).normalize(),ry=V().crossVectors(dir,rx).normalize(),sc=diam/(2*r);
 root.updateWorldMatrix(true,true);const inv=new T.Matrix4().copy(root.matrixWorld).invert(),M=new T.Matrix4();
 root.traverseVisible(ob=>{if(!ob.isMesh)return;const g=ob.geometry,p=g.attributes.position,ix=g.index?.array,n=p.count,xs=new Float64Array(n),ys=new Float64Array(n);
  M.multiplyMatrices(inv,ob.matrixWorld);const q=V();for(let i=0;i<n;i++){q.fromBufferAttribute(p,i).applyMatrix4(M);xs[i]=w/2+sc*rx.dot(q);ys[i]=w/2+sc*ry.dot(q);}
  for(let j=0;j<(ix?.length??n);j+=3){const a=ix?ix[j]:j,b=ix?ix[j+1]:j+1,c=ix?ix[j+2]:j+2,ax=xs[a],ay=ys[a],bx=xs[b],by=ys[b],cx=xs[c],cy=ys[c];
   const minX=Math.max(0,Math.ceil(Math.min(ax,bx,cx)-.5)),maxX=Math.min(w-1,Math.floor(Math.max(ax,bx,cx)-.5));
   const minY=Math.max(0,Math.ceil(Math.min(ay,by,cy)-.5)),maxY=Math.min(w-1,Math.floor(Math.max(ay,by,cy)-.5));
   const dx1=bx-ax,dy1=by-ay,dx2=cx-ax,dy2=cy-ay,area=dx1*dy2-dy1*dx2;if(Math.abs(area)<1.e-15)continue;
   const sig=area>0?1:-1;for(let y=minY;y<=maxY;y++){const yy=y+.5-ay;for(let x=minX;x<=maxX;x++){
    const xx=x+.5-ax,t=(xx*dy2-yy*dx2)*sig,u=(dx1*yy-dy1*xx)*sig;if(t>=0&&u>=0&&t+u<=area*sig)img[w*y+x]=1;
   }}
  }
 });
 return img;
}
function iou(a,b){let same=0,all=0;for(let i=0;i<a.length;i++){if(a[i]||b[i])all++;if(a[i]&&b[i])same++;}assert(all>20);return same/all;}
function tuple(g,i){let key='';for(const [n,a] of Object.entries(g.attributes)){key+=n+'=';for(let j=0;j<a.itemSize;j++)key+=a.array[i*a.itemSize+j]+',';}return key;}
const table=[];
for(const id of ['trainer','turboprop','speedboat','yacht','sub']){
 let m=(id==='trainer'||id==='turboprop'?buildPropModel:buildMarineModel)(id);const l=new VehicleLOD(m.plane),saved=l.items.map(x=>[x.mesh,x.mesh.geometry,x.mesh.material,x.mesh.parent,x.mesh.visible]);
 assert.equal(l.level,'high');const big=l.stats.triangles,orig=m.plane.children.slice();
 const ref=[224,66].map(sz=>directions.map(d=>silhouette(m.plane,l._r,sz,d)));
 const baseParts=new Map();for(const [,g] of saved)if(!baseParts.has(g)){
   let a=new Set();for(let i=0;i<g.attributes.position.count;i++)a.add(tuple(g,i));baseParts.set(g,a);}
 l.prepare('low');const ends=[];let lowest=1,medium=1;
 for(const [k,sz] of [224,66].entries()){
  const level=k?'low':'medium';assert.equal(px(l,sz-1),level);const n=l.stats.triangles;ends.push(n);
  assert(l.stats.projectedPx>sz-1.01&&l.stats.projectedPx<sz-.99);
  const cmp=directions.map((d,i)=>iou(ref[k][i],silhouette(m.plane,l._r,sz,d)));const mi=Math.min(...cmp);if(k)lowest=mi;else medium=mi;
  assert(mi>(k?.82:.935),id+' '+level+' outline '+mi);
  for(const [ob,g,mat,parent,vis] of saved){assert.equal(ob.material,mat);assert.equal(ob.parent,parent);assert.equal(ob.visible,vis);const v=ob.geometry;
   assert.equal(Object.keys(v.attributes).join(),Object.keys(g.attributes).join());assert.deepEqual(v.groups,g.groups);
   let n=v.attributes.position.count;if(v!==g){for(const x of v.index.array)assert(x>=0&&x<n);for(let i=0;i<n;i++)assert(baseParts.get(g).has(tuple(v,i)),id+' invented attribute tuple');}
  }
  assert.deepEqual(m.plane.children,orig);
 }
 assert(ends[1]<=ends[0]&&ends[0]<=big&&ends[1]<.85*big,id+' counts');
 assert.equal(px(l,75),'low');assert.equal(px(l,85.5),'medium');assert.equal(px(l,267),'medium');assert.equal(px(l,280.5),'high');
 for(const [ob,g] of saved)assert.equal(ob.geometry,g);
 let releases=0,originalDisposes=0;const owned=new Set();for(const r of l._geo.values()){r.g.addEventListener('dispose',()=>originalDisposes++);for(const g of r.levels)if(g!==r.g)owned.add(g);}
 for(const g of owned)g.addEventListener('dispose',()=>releases++);px(l,5);l.dispose();l.dispose();assert.equal(releases,owned.size);assert.equal(originalDisposes,0);for(const [ob,g] of saved)assert.equal(ob.geometry,g);
 table.push({id,high:big,med:ends[0],far:ends[1],minMidIoU:+medium.toFixed(4),minFarIoU:+lowest.toFixed(4)});
}
// Unsupported author mesh types and material groups are held unchanged.
// Shared animated parent/non-unit scale does not change materials or transforms.
const root=new T.Group(),joint=new T.Group(),mat=new T.MeshBasicMaterial(),geo=new T.SphereGeometry(1,38,22),a=new T.Mesh(geo,mat),b=new T.Mesh(geo,mat);
a.position.set(-2,0,0);b.position.set(2,0,0);b.visible=false;joint.add(a,b);root.add(joint);
const multi=new T.Mesh(new T.CylinderGeometry(1,1,2,20),[mat,mat,mat]),dynamic=new T.Mesh(new T.SphereGeometry(1,17,14),mat);root.add(multi,dynamic);dynamic.geometry.attributes.position.setUsage(T.DynamicDrawUsage);
const multiG=multi.geometry,dynamicG=dynamic.geometry,origQ=joint.quaternion.setFromAxisAngle(V(0,0,1),.57).clone();
const l=new VehicleLOD(root);l.prepare('low');assert.equal(px(l,4),'low');assert(a.geometry===b.geometry);assert(!b.visible);assert.deepEqual(joint.quaternion.toArray(),origQ.toArray());assert.equal(multi.geometry,multiG);assert.equal(dynamic.geometry,dynamicG);
const orth=new T.OrthographicCamera(-500,500,500,-500,.1,10000);orth.position.z=900;orth.updateProjectionMatrix();assert(Number.isFinite(l.projectedSize(orth,800)));
l.dispose();assert.equal(a.geometry,geo);
console.table(table);console.log('Three orthographic silhouette views each at 224px/66px, unchanged source vertex attributes/parents/materials, hysteresis, parallel shared geometry and source/derived disposal passed.');
