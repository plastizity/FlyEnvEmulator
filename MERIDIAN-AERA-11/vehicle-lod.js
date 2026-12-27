// Geometry-only exterior LOD. The highest level is the author's actual mesh.
// Preserve node hierarchy (including moving parts), materials, silhouettes,
// normals, paint and UV seams. Unsupported layouts always keep the original.
import * as T from './vendor/three.module.min.js';
const LEVEL=['high','medium','low'],LIM=Object.freeze({highDown:224,highUp:280,lowDown:66,lowUp:85});
export const VEHICLE_LOD_THRESHOLDS=LIM;
const tris=g=>(g?.index?.count??g?.attributes?.position?.count??0)/3;
const clock=()=>globalThis.performance?.now?.()??Date.now();
const validAttr=new Set(['position','normal','color','uv','uv1','uv2','uv3','tangent']);
function eligible(g){
 if(!g?.isBufferGeometry||g.isInstancedBufferGeometry||!g.index||tris(g)<22||Object.keys(g.morphAttributes||{}).length||g.drawRange.start!==0||g.drawRange.count<g.index.count||g.groups.length>0)return false;
 const p=g.attributes.position;
 return !!p&&p.itemSize===3&&!p.normalized&&p.array instanceof Float32Array&&Object.entries(g.attributes).every(([k,a])=>validAttr.has(k)&&a.isBufferAttribute&&!a.isInterleavedBufferAttribute&&a.count===p.count&&a.usage===T.StaticDrawUsage);
}
// Primitive islands in a material batch are separate even when touching or
// overlapping geometrically. Do not weld coincident positions or split seams.
function topology(g){
 const pos=g.attributes.position.array,idx=g.index.array,n=pos.length/3,ds=new Int32Array(n);ds.fill(-1);
 function root(i){let p=i;while(ds[p]>=0)p=ds[p];while(i!==p){const j=ds[i];ds[i]=p;i=j;}return p;}
 function merge(i,j){let a=root(i),b=root(j);if(a===b)return;if(ds[a]>ds[b]){const t=a;a=b;b=t;}ds[a]+=ds[b];ds[b]=a;}
 for(let i=0;i<idx.length;i+=3){if(idx[i]>=n||idx[i+1]>=n||idx[i+2]>=n)return null;merge(idx[i],idx[i+1]);merge(idx[i+1],idx[i+2]);}
 const set=new Map();for(let j=0;j<idx.length;j+=3){const id=root(idx[j]);let a=set.get(id);
  if(!a){a={v:[],f:[],lo:[Infinity,Infinity,Infinity],hi:[-Infinity,-Infinity,-Infinity],ext:new Int32Array(6)};set.set(id,a);}a.f.push(j);}
 for(let i=0;i<n;i++){const a=set.get(root(i));if(!a)continue;a.v.push(i);const k=i*3;
  for(let j=0;j<3;j++){const z=pos[k+j];if(!Number.isFinite(z))return null;
   if(z<a.lo[j]){a.lo[j]=z;a.ext[j*2]=i;}if(z>a.hi[j]){a.hi[j]=z;a.ext[j*2+1]=i;}}}
 const islands=[...set.values()];
 // For culling only, join coincident-position islands across hard normals,
 // paint or UV seams. A tiny face on a large closed hull is NOT tiny trim.
 // Hash collisions only enlarge an island: this conservative grouping can
 // keep extra detail, never justify removing a large part.
 const pieces=new Int32Array(islands.length);pieces.fill(-1);const owners=new Map(),bits=new Uint32Array(pos.buffer,pos.byteOffset,pos.length);
 const actoroot=i=>{while(pieces[i]>=0)i=pieces[i];return i;};
 for(let k=0;k<islands.length;k++)for(const i of islands[k].v){let j=i*3;
  let h=Math.imul(pos[j]===0?0:bits[j],1597334677)^Math.imul(pos[j+1]===0?0:bits[j+1],3812015801)^Math.imul(pos[j+2]===0?0:bits[j+2],1103515245);
  const from=owners.get(h);if(from===undefined)owners.set(h,k);else if(from!==k){
   let a=actoroot(k),b=actoroot(from);if(a!==b){if(pieces[a]>pieces[b]){const t=a;a=b;b=t;}pieces[a]+=pieces[b];pieces[b]=a;}
  }
 }
 const box=new Map();for(let k=0;k<islands.length;k++){const a=islands[k],j=actoroot(k);let b=box.get(j);
  if(!b){b={lo:[...a.lo],hi:[...a.hi]};box.set(j,b);}else for(let d=0;d<3;d++){b.lo[d]=Math.min(a.lo[d],b.lo[d]);b.hi[d]=Math.max(a.hi[d],b.hi[d]);}}
 for(let k=0;k<islands.length;k++){const b=box.get(actoroot(k));islands[k].wholeDiag=Math.hypot(b.hi[0]-b.lo[0],b.hi[1]-b.lo[1],b.hi[2]-b.lo[2]);}
 return islands;
}
const original=(ix,c,out)=>{for(const j of c.f)out.push(ix[j],ix[j+1],ix[j+2]);};
// Opt-in for art composed of adjacent indexed patches (e.g. split paint
// colours or flat normals). A boundary vertex represents an authored position
// that another patch may rely on. Its counterpart must not move independently.
// This is deliberately per geometry: closed/ordinary assets keep the previous
// cost and triangle budgets. Cached only while this tier pair is being built.
function boundaryPins(g,c){
 if(c.edgePins)return c.edgePins;
 const ix=g.index.array,N=g.attributes.position.count,edges=new Map(),pins=new Set();
 // Do not rely on a lossy integer hash, even on a very large input.
 const record=N<=67108864?(a,b)=>{const lo=Math.min(a,b),hi=Math.max(a,b),k=lo*N+hi;edges.set(k,(edges.get(k)||0)+1);}:
  (a,b)=>{const k=Math.min(a,b)+':'+Math.max(a,b);edges.set(k,(edges.get(k)||0)+1);};
 for(const j of c.f){const a=ix[j],b=ix[j+1],d=ix[j+2];record(a,b);record(b,d);record(d,a);}
 for(const [k,n] of edges)if(n===1){
  if(typeof k==='number'){pins.add(Math.floor(k/N));pins.add(k%N);}
  else{const at=k.indexOf(':');pins.add(+k.slice(0,at));pins.add(+k.slice(at+1));}
 }
 return c.edgePins=Uint32Array.from(pins);
}
function crossAt(p,a,b,c,o){a*=3;b*=3;c*=3;const x=p[b]-p[a],y=p[b+1]-p[a+1],z=p[b+2]-p[a+2],
 X=p[c]-p[a],Y=p[c+1]-p[a+1],Z=p[c+2]-p[a+2];o[0]=y*Z-z*Y;o[1]=z*X-x*Z;o[2]=x*Y-y*X;}
function island(g,c,level,width,out,work){
 const f=c.f,ix=g.index.array,p=g.attributes.position.array;
 if(f.length<10||c.v.length<=6){original(ix,c,out);return;}
 const inv=c.lo.map((l,j)=>{const span=c.hi[j]-l;return span>1e-9?1/Math.min(width,span/(level===1?4:2)):0;});
 const normal=g.attributes.normal,col=g.attributes.color,uv=g.attributes.uv,uv2=g.attributes.uv1||g.attributes.uv2;
 // Additional UV sets/tangents beyond this guard use exact values in the key.
 const extra=Object.entries(g.attributes).filter(([k,a])=>(k.startsWith('uv')&&a!==uv&&a!==uv2)||k==='tangent').map(x=>x[1]);
 const buckets=new Map(),mapping=work.bucket,ds=work.ds,pin=new Set(c.ext),colors=level===1?24:12,nb=level===1?1.40:.93,ub=level===1?12:7;
 if(work.preserveBoundary)for(const i of boundaryPins(g,c))pin.add(i);
 for(const i of c.v){const k=i*3;
  let key=pin.has(i)?'x'+i:Math.floor((p[k]-c.lo[0])*inv[0]+.31)+','+Math.floor((p[k+1]-c.lo[1])*inv[1]+.31)+','+Math.floor((p[k+2]-c.lo[2])*inv[2]+.31);
  if(normal)key+='n'+Math.floor((normal.getX(i)+1.02)*nb)+','+Math.floor((normal.getY(i)+1.02)*nb)+','+Math.floor((normal.getZ(i)+1.02)*nb);
  if(col){key+='c'+Math.floor(col.getX(i)*colors)+','+Math.floor(col.getY(i)*colors)+','+Math.floor(col.getZ(i)*colors);if(col.itemSize===4)key+=','+Math.floor(col.getW(i)*colors);}
  if(uv)key+='u'+Math.floor(uv.getX(i)*ub)+','+Math.floor(uv.getY(i)*ub);
  if(uv2)key+='v'+Math.floor(uv2.getX(i)*ub)+','+Math.floor(uv2.getY(i)*ub);
  for(const a of extra){key+='|';for(let j=0;j<a.itemSize;j++)key+=','+a.array[i*a.itemSize+j];}
  let b=buckets.get(key);if(b===undefined){b=buckets.size;buckets.set(key,b);}
  mapping[i]=b;ds[i]=-1;
 }
 if(buckets.size>=c.v.length){original(ix,c,out);return;}
 // Split a spatial cell on actual edge connectivity: the close parallel
 // folds of ONE connected object must not weld simply because they look alike.
 const find=i=>{let t=i;while(ds[t]>=0)t=ds[t];while(i!==t){const k=ds[i];ds[i]=t;i=k;}return t;};
 const join=(i,j)=>{if(mapping[i]!==mapping[j])return;let a=find(i),b=find(j);if(a===b)return;
   if(ds[a]>ds[b]){const x=a;a=b;b=x;}ds[a]+=ds[b];ds[b]=a;};
 for(const j of f){const a=ix[j],b=ix[j+1],c0=ix[j+2];join(a,b);join(b,c0);join(c0,a);}
 const clusters=new Map();
 for(const i of c.v){let id=find(i),b=clusters.get(id),k=i*3;
   if(!b){b={x:0,y:0,z:0,n:0,dist:Infinity,index:i,lock:false};clusters.set(id,b);}
   b.x+=p[k];b.y+=p[k+1];b.z+=p[k+2];b.n++;mapping[i]=b;
 }
 for(const b of clusters.values()){b.x/=b.n;b.y/=b.n;b.z/=b.n;}
 // Medoid instead of a synthesized point: keep a complete ORIGINAL tuple
 // (position, normal, colour, UV...), including exact normalization/dtype.
 for(const i of c.v){const b=mapping[i],k=i*3,dx=p[k]-b.x,dy=p[k+1]-b.y,dz=p[k+2]-b.z,d=dx*dx+dy*dy+dz*dz;
  if(d<b.dist){b.dist=d;b.index=i;}}
 const start=out.length,oldN=[0,0,0],newN=[0,0,0];let before=0,after=0,bad=false;
 // If a proposed contraction flips a face, unlock the *original vertices*
 // around that face and retry. Other areas of the same curved shell can
 // still simplify; never fix orientation by silently reversing triangles.
 for(let pass=0;pass<7;pass++){
  const fix=new Set(),seen=new Set();out.length=start;before=0;after=0;bad=false;
  for(const j of f){const A=ix[j],B=ix[j+1],C=ix[j+2],ba=mapping[A],bb=mapping[B],bc=mapping[C];
   const a=ba.lock?A:ba.index,b=bb.lock?B:bb.index,c0=bc.lock?C:bc.index;
   crossAt(p,A,B,C,oldN);const oa=Math.sqrt(oldN[0]**2+oldN[1]**2+oldN[2]**2);before+=oa;
   if(a===b||a===c0||b===c0||oa<1e-15)continue;
   crossAt(p,a,b,c0,newN);const na=Math.sqrt(newN[0]**2+newN[1]**2+newN[2]**2);if(na<1e-15)continue;
   if(oldN[0]*newN[0]+oldN[1]*newN[1]+oldN[2]*newN[2]<-.00001*oa*na){
    bad=true;if(ba.n>1&&!ba.lock)fix.add(ba);if(bb.n>1&&!bb.lock)fix.add(bb);if(bc.n>1&&!bc.lock)fix.add(bc);continue;
   }
   const k=a<=b&&a<=c0?a+','+b+','+c0:b<=c0?b+','+c0+','+a:c0+','+a+','+b;
   // A collapsed thin shell may fold both sides onto one triangle.
   // Reject that component reduction to retain its distinct front and back.
   const flipped=a<=b&&a<=c0?a+','+c0+','+b:b<=c0?b+','+a+','+c0:c0+','+b+','+a;
   if(g.userData.preserveLODBoundaries&&seen.has(flipped)){bad=true;break;}
   if(seen.has(k))continue;seen.add(k);after+=na;out.push(a,b,c0);
  }
  if(!bad||!fix.size)break;for(const b of fix)b.lock=true;
 }
 if(bad||out.length-start<Math.min(f.length,4)*3||after<(level===1?.80:.60)*before||after>1.25*before){
  out.length=start;original(ix,c,out);
 }
}
function compact(g,out){
 if(out.length>=g.index.count*.992||!out.length)return g;
 const map=new Int32Array(g.attributes.position.count);map.fill(-1);const used=[],indices=[];
 for(const i of out){if(map[i]<0){map[i]=used.length;used.push(i);}indices.push(map[i]);}
 const geom=new T.BufferGeometry();
 for(const [name,a] of Object.entries(g.attributes)){
  const width=a.itemSize,Ar=a.array.constructor,raw=new Ar(width*used.length);
  for(let j=0;j<used.length;j++){const start=used[j]*width;for(let k=0;k<width;k++)raw[j*width+k]=a.array[start+k];}
  const attr=new T.BufferAttribute(raw,width,a.normalized);attr.name=a.name;attr.gpuType=a.gpuType;geom.setAttribute(name,attr);
 }
 geom.setIndex(indices);geom.name=g.name;geom.userData={...g.userData};
 if(g.boundingBox)geom.boundingBox=g.boundingBox.clone();if(g.boundingSphere)geom.boundingSphere=g.boundingSphere.clone();else geom.computeBoundingSphere();
 return geom;
}
function levelFor(current,px){
 if(current===0)return px<LIM.lowDown?2:px<LIM.highDown?1:0;
 if(current===1)return px>LIM.highUp?0:px<LIM.lowDown?2:1;
 return px>LIM.highUp?0:px>LIM.lowUp?1:2;
}
export class VehicleLOD{
 constructor(plane){
  this.root=plane;this.items=[];this._geo=new Map();this._ptr=new T.Vector3();this._r=1;this._level=0;this.level='high';this.dead=false;
  const M=new T.Matrix4(),inv=new T.Matrix4(),p=new T.Vector3();let r=0,base=0;
  plane.updateWorldMatrix(true,true);inv.copy(plane.matrixWorld).invert();
  plane.traverse(o=>{if(!o.isMesh||!o.geometry?.attributes?.position)return;const g=o.geometry;base+=tris(g);
   if(!g.boundingSphere)g.computeBoundingSphere();M.multiplyMatrices(inv,o.matrixWorld);
   p.copy(g.boundingSphere.center).applyMatrix4(M);r=Math.max(r,p.length()+g.boundingSphere.radius*M.getMaxScaleOnAxis());
   let rec=this._geo.get(g);const optOut=o.isSkinnedMesh||o.isInstancedMesh||o.userData?.keepHighLOD||g.userData?.keepHighLOD;
   // Tiny signal lights may intentionally be bright; do not cull their islands.
   const mat=o.material,trim=!Array.isArray(mat)&&!mat?.isMeshBasicMaterial&&!(mat?.emissive?.getHex?.()>0);
   if(!rec){rec={g,levels:[g,null,null],parts:undefined,midEnds:[],scale:M.getMaxScaleOnAxis(),ok:!optOut&&eligible(g),trim};this._geo.set(g,rec);}
   else{rec.scale=Math.max(rec.scale,M.getMaxScaleOnAxis());rec.ok=rec.ok&&!optOut;rec.trim=rec.trim&&trim;}
   this.items.push({mesh:o,rec});
  });
  this._r=r||1;this._sums=[base,NaN,NaN];this._ready=[true,false,false];this._jobs=[null,null,null];this._timer=null;this._wanted=0;
  this.stats={level:'high',projectedPx:Infinity,baseTriangles:base,triangles:base,buildMs:{medium:0,low:0},pending:false};
 }
 projectedSize(camera,h){
  this.root.updateWorldMatrix(true,false);camera.updateWorldMatrix(true,false);
  const radius=this._r*this.root.matrixWorld.getMaxScaleOnAxis(),height=Math.max(1,Number(h)||720),f=Math.abs(camera.projectionMatrix.elements[5]);
  if(camera.isOrthographicCamera)return radius*f*height;
  const z=-this._ptr.setFromMatrixPosition(this.root.matrixWorld).applyMatrix4(camera.matrixWorldInverse).z;
  if(z < -radius)return 0;if(z<=radius)return Infinity;
  return radius*f*height/Math.sqrt(z*z-radius*radius);
 }
 _start(n){if(this._jobs[n])return this._jobs[n];return this._jobs[n]={entries:[...this._geo.values()],i:0,part:0,ix:[]};}
 // One atomic operation per connected detail island. A layout that is not
 // simply an indexed static triangle list stays at author quality.
 _piece(n){
  if(this._ready[n])return false;const j=this._start(n),r=j.entries[j.i];
  if(!r){this._ready[n]=true;this._sums[n]=this.items.reduce((s,o)=>s+tris(o.rec.levels[n]),0);this._jobs[n]=null;return false;}
  if(!r.ok){r.levels[n]=r.g;j.i++;return true;}
  if(r.parts===undefined){r.parts=topology(r.g);r.work={bucket:new Array(r.g.attributes.position.count),ds:new Int32Array(r.g.attributes.position.count),preserveBoundary:r.g.userData?.preserveLODBoundaries===true};return true;}
  if(!r.parts){r.levels[n]=r.g;j.i++;return true;}
  if(j.part<r.parts.length){
   const local=2*this._r/Math.max(.00001,r.scale),width=local*(n===1?.0085:.026),begin=j.ix.length,k=j.part++,c=r.parts[k];
   // A complete geometrically isolated, non-luminous piece may be omitted
   // only at LOW if its conservative diameter is <0.42 px even at the upper
   // (85 px) hysteresis edge. Thin LONG struts, fins and blades are retained.
   if(n!==2||!r.trim||c.wholeDiag>=local*(.42/LIM.lowUp))island(r.g,c,n,width,j.ix,r.work);
   if(n===1)r.midEnds.push(j.ix.length);
   else if(r.midMap){const lo=k?r.midEnds[k-1]:0,hi=r.midEnds[k];
    // Either result is valid at low density. Never spend MORE triangles on
    // one island just because a coarser contraction was refused by a guard.
    if(j.ix.length-begin>hi-lo){j.ix.length=begin;for(let t=lo;t<hi;t++)j.ix.push(r.midMap[t]);}
   }
   return true;
  }
  if(n===1)r.midMap=Uint32Array.from(j.ix);
  r.levels[n]=n===2&&!j.ix.length?r.levels[1]:compact(r.g,j.ix);
  if(n===2&&tris(r.levels[2])>tris(r.levels[1])){if(r.levels[2]!==r.g)r.levels[2].dispose();r.levels[2]=r.levels[1];}
  j.ix=[];j.part=0;j.i++;
  if(r.levels[1]&&r.levels[2]){r.parts=null;r.work=null;r.midMap=null;r.midEnds=null;}return true;
 }
 prepare(level){
  const n=typeof level==='number'?level:LEVEL.indexOf(level);if(n<1||n>2||this.dead)return;
  if(n===2&&!this._ready[1])this.prepare(1);const t=clock();while(this._piece(n)){}this.stats.buildMs[LEVEL[n]]+=clock()-t;
  if(this._wanted===n)this._apply(n);
 }
 _apply(n){
  if(this._level!==n){for(const {mesh,rec} of this.items)mesh.geometry=rec.levels[n];this._level=n;this.level=this.stats.level=LEVEL[n];}
  this.stats.triangles=this._sums[n];this.stats.pending=false;
 }
 _queue(){
  if(this._timer!==null||this.dead||this._ready[this._wanted])return;
  // Browser work is spread across small idle slices rather than an in-frame
  // whole-model rebuild. No timer, traversal or allocation in steady state.
  const cb=()=>{this._timer=null;if(this.dead)return;const wished=this._wanted,n=wished===2&&!this._ready[1]?1:wished;
   if(this._ready[n])return;const t=clock();do{if(!this._piece(n))break;}while(clock()-t<2.5);
   this.stats.buildMs[LEVEL[n]]+=clock()-t;if(this._ready[n])this._apply(n);if(!this._ready[this._wanted]){this.stats.pending=true;this._queue();}};
  if(typeof globalThis.requestIdleCallback==='function')this._timer=globalThis.requestIdleCallback(cb,{timeout:90});
  else if(typeof window!=='undefined')this._timer=setTimeout(cb,4);
  else this.prepare(this._wanted);
 }
 update(camera,height){
  if(this.dead)return this.level;
  const px=this.projectedSize(camera,height);this.stats.projectedPx=px;this._wanted=levelFor(this._wanted,px);
  if(this._ready[this._wanted]){if(this._level!==this._wanted||this.stats.pending)this._apply(this._wanted);}
  else{this.stats.pending=true;this._queue();}
  return this.level;
 }
 dispose(){
  if(this.dead)return;this.dead=true;
  const failures=[],attempt=fn=>{try{fn();}catch(error){failures.push(error);}};
  const timer=this._timer;this._timer=null;
  if(timer!==null)attempt(()=>{if(typeof globalThis.cancelIdleCallback==='function')globalThis.cancelIdleCallback(timer);else clearTimeout(timer);});
  // Restore native base geometry before releasing owned generated variants.
  // One throwing dispose listener cannot strand the rest or pending jobs.
  attempt(()=>this._apply(0));const generated=new Set();
  for(const r of this._geo.values())for(const g of r.levels.slice(1))if(g&&g!==r.g)generated.add(g);
  this._geo.clear();this.items.length=0;this._jobs.fill(null);
  for(const g of generated)attempt(()=>g.dispose());
  if(failures.length)throw new AggregateError(failures,'VehicleLOD cleanup failed');
 }
}
