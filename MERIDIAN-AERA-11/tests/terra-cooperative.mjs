// Actual candidate Terrain and unedited frozen P1 Tile builder. Node/r162 CPU; no claim about GPU.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';import path from 'node:path';import {fileURLToPath,pathToFileURL} from 'node:url';import {createHash} from 'node:crypto';
const here=path.dirname(fileURLToPath(import.meta.url)),baseline=path.resolve(process.env.MERIDIAN_BASELINE||path.join(here,'../../../perf-merge/candidate-stage2'));
const baseHash=createHash('sha256').update(readFileSync(path.join(baseline,'terrain.js'))).digest('hex');
assert.equal(baseHash,'73ff8651356d90543c2e86aec35538c3737916eaa1ec5c2aaf18aadbacc4ddfe');
const C=await import('../terrain.js'),B=await import(pathToFileURL(path.join(baseline,'terrain.js'))),T=await import('../vendor/three.module.min.js');
const seed=C.WORLD_SEED,R=C.R;assert.equal(seed,B.WORLD_SEED);const candidateHash=createHash('sha256').update(readFileSync(path.resolve(here,'../terrain.js'))).digest('hex');const out={candidateHash,evidence:'Actual Node/r162 CPU; controlled failure injection and timings clearly separate from gameplay or hardware FPS.',seed,baseHash,geometry:[],controls:[],cases:[],timing:{}};
const id=q=>[q.f,q.l,q.i,q.j].join('/'),vec=(lat,lon,h)=>new T.Vector3(Math.cos(lat*Math.PI/180)*Math.cos(lon*Math.PI/180),Math.sin(lat*Math.PI/180),-Math.cos(lat*Math.PI/180)*Math.sin(lon*Math.PI/180)).setLength(R+h);
const primary=vec(31.03,17.44,240),opposite=primary.clone().negate(),sun=new T.Vector3(1,.3,.4).normalize();
const make=(M=C)=>new M.Terrain(new T.Scene(),sun),coop=(o={})=>{const t=make();t.setExecutionMode('cooperative',{trace:true,sliceMs:10,maxGroups:1,...o});return t;};
function all(t){let a=[];const w=q=>{a.push(q);q.children?.forEach(w);};t.roots.forEach(w);return a;}
const ids=t=>Array.from(t.active,id).sort(),atom=t=>{let a=all(t);assert.equal(a.length,t.cacheTiles);assert(a.every(q=>q.children===null||q.children.length===4));assert(t.active.size>0);assert.deepEqual(ids(t),t.group.children.filter(m=>m.name.startsWith('terrain ')).map(m=>m.name.substring(8)).sort());};
function same(a,b){let bytes=0;assert.equal(id(a),id(b));for(const k of ['size','ang','coastalTile','geomError'])assert.equal(a[k],b[k],id(a)+k);
 for(const k of ['center','normal'])assert.deepEqual(a[k].toArray(),b[k].toArray());assert.deepEqual(a.g.userData,b.g.userData);
 assert.equal(a.g.boundingSphere.radius,b.g.boundingSphere.radius);assert.deepEqual(a.g.boundingSphere.center.toArray(),b.g.boundingSphere.center.toArray());
 for(const k of ['position','aRadial','aGroundNormal','aColor','aShelf','aSurfaceMSL','aInlandWater','index','heights']){
 let x=k==='index'?a.g.index:k==='heights'?a.heights:a.g.attributes[k],y=k==='index'?b.g.index:k==='heights'?b.heights:b.g.attributes[k];
 if(!x||!y){assert.equal(x,y);continue;}if(k!=='heights'){assert.equal(x.count,y.count);assert.equal(x.itemSize,y.itemSize);assert.equal(x.normalized,y.normalized);x=x.array;y=y.array;}
 assert.equal(x.constructor.name,y.constructor.name);assert.equal(x.byteLength,y.byteLength);assert(Buffer.from(x.buffer,x.byteOffset,x.byteLength).equals(Buffer.from(y.buffer,y.byteOffset,y.byteLength)),id(a)+' '+k);bytes+=x.byteLength;}
 return bytes;}
const now=()=>performance.now(),median=xs=>pct(xs,.5),pct=(a,f)=>a.slice().sort((x,y)=>x-y)[Math.max(0,Math.min(a.length-1,Math.ceil(f*a.length)-1))];
function until(t,cond,eye=primary,limit=2000){for(let i=0;i<limit;i++){t.update(eye,eye);if(cond())return i+1;}throw Error('condition timeout: '+JSON.stringify(t.getTerraStats()));}
function nativeOne(t,eye){let clock=0;let orig=Object.getOwnPropertyDescriptor(globalThis,'performance');Object.defineProperty(globalThis,'performance',{configurable:true,value:{now:()=>clock+=10}});try{t.update(eye,eye);}finally{Object.defineProperty(globalThis,'performance',orig);}}
function childCoords(p,k){return [p.f,p.l+1,2*p.i+(k&1),2*p.j+(k>>1)];}
// Independent face key numeric formula, axes from the immutable cube's hand convention.
const faces=(readFileSync(path.join(baseline,'terrain.js'),'utf8').match(/const faceAxes\s*=\s*(\[[\s\S]*?\]);/)||[])[1];
const axes=Function('return '+faces)();
function xyzkey(lat,lon,l){const v=vec(lat,lon,0).normalize().toArray(),dp=(a,n)=>v[0]*a[n]+v[1]*a[n+1]+v[2]*a[n+2],dots=axes.map(a=>dp(a,0)),f=dots.indexOf(Math.max(...dots)),a=axes[f],h=2**l,k=n=>Math.max(0,Math.min(h-1,Math.floor(h*.5*(1+dp(a,n)/dots[f]))));return [f,l,k(3),k(6)];}
const targets=[['coast',30.87,17.30,10],['pole',89.9,-177,7],['dateLine',-28,-179.99,9],['faceEdge',0,45,9],['ocean',-36,-129.9,8],...C.WORLD_LANDMARKS.map(z=>[z.id,z.lat,z.lon,10])];
{
 const test=coop(),gold=make(B);const s=test._terra;
 for(const [label,lat,lon,l] of targets){
  const key=xyzkey(lat,lon,l),a=test._make(...key),b=gold._make(...key),cache=gold._samples.seed(b);s.adopt(a);
  const expected=Array.from({length:4},(_,k)=>gold._make(...childCoords(b,k),cache)),j=s.start(a),scan={jobs:[[42,a]],leaves:new Set([a])};let n=0,foreign=0;
  while(!s.service(j,scan,now()+1.5)){assert.equal(a.children,null);if(j.phase==='Building'){C.elevation(vec((n%80)-40,n%200-100,0).normalize());foreign++;}assert(++n<1200);}
  assert.equal(j.rowCuts,136);const compared=j.pieces.reduce((sum,child,k)=>sum+same(child,expected[k]),0);assert(s.valid(j,scan));
  out.geometry.push({label,key,bytes:compared,foreign,rows:j.rowCuts,expectedCharts:j.deps.map(o=>o.id)});
  assert.equal(j.owned.size,4);s.cancel('fixture-end-before-publication');expected.forEach(c=>gold._release(c));gold._release(b);test._release(a);
 }
 test.dispose();gold.dispose();assert.equal(test.cacheTiles,0);assert.equal(gold.cacheTiles,0);
}
{
 const x=coop(),y=make(B);
 for(const [label,eye,n] of [['coast',primary,14],['reversal',opposite,10],['return',primary,5]]){
  let prior=x.getTerraStats().counters.commits,bytes=0,ticks=0;
  for(let k=1;k<=n;k++){ticks+=until(x,()=>x.getTerraStats().counters.commits>=prior+k,eye);nativeOne(y,eye);atom(x);atom(y);
   assert.deepEqual(ids(x),ids(y));const yy=new Map(all(y).map(q=>[id(q),q]));assert.equal(yy.size,all(x).length);
   for(const q of all(x))bytes+=same(q,yy.get(id(q)));
  }
  out.controls.push({label,n,ticks,comparedBytesIncludingRepeatedResidentTiles:bytes,cut:ids(x),cached:x.cacheTiles});
 }
 x.dispose();y.dispose();
}
{
 // Throw during creation of Mesh #4, AFTER its BufferGeometry has been registered. No leaked wrapper/partial group.
 const t=coop({maxSteps:32});const old=t._finishTile,disposals=[],pre={};let index=0;
 t._finishTile=function(q){const i=index++;disposals[i]=0;q.g.addEventListener('dispose',()=>disposals[i]++);if(i===3)throw Error('fourth wrapper (injected)');return old.call(this,q);};
 until(t,()=>t.getTerraStats().counters.faults>0);atom(t);const snap=t.getTerraStats();assert.equal(t.cacheTiles,6);assert.equal(snap.counters.firstCutTiles,t.active.size);
 assert.deepEqual(disposals,[1,1,1,1]);assert.equal(snap.resource.stageReservationBytes,0);
 t._finishTile=old;for(let i=0;i<3;i++)t.update(primary,primary);assert.equal(t.getTerraStats().counters.faults,1);
 t.setExecutionMode('legacy');t.setExecutionMode('cooperative',{maxGroups:1});until(t,()=>t.getTerraStats().counters.commits===1);atom(t);t.dispose();
 out.cases.push({case:'fourth mesh + cold cover + explicit reset',disposals,firstCutTiles:snap.counters.firstCutTiles,cpuOwned:snap.resource.residentBackingBytes,afterDispose:t.cacheTiles});
}
{
 const t=coop({maxSteps:1});until(t,()=>!!t._terra.job?.pieces.length);const a=t._terra.job;assert(a.pieces.length===1);let disposed=0;
 a.pieces[0].g.addEventListener('dispose',()=>disposed++);t.update(opposite,opposite);assert.equal(disposed,1);const b=t._terra.job;assert.notEqual(b,a);
 assert.equal(t._terra.ack(a),false);t._terra.publish(a,{jobs:[[1,b.p]]},()=>{throw Error('stale rescan called');});assert.equal(t._terra.job,b,'stale completion cancelled its replacement');
 t.update(primary,primary);const c=t._terra.job;assert.equal(c.p,a.p);assert(c.id>b.id&&b.id>a.id);assert.notEqual(c.demand,a.demand);assert.equal(t._terra.valid(a,{jobs:[[1,c.p]]}),false);
 // Retiring a pending parent cancels private ownership. In a real tree, evict a whole hidden sibling group.
 const activeBefore=ids(t);t._terra.cancel('fixture-owned-parent-retired');assert.equal(c.phase,'Retired');assert.deepEqual(ids(t),activeBefore);
 t.dispose();out.cases.push({case:'ABA + duplicate ACK + stale completion preserves new attempt',attempts:[a.id,b.id,c.id],firstDisposed:disposed});
}
{
 const t=coop({maxSteps:35}),old=t._finishTile;let complete=0;const disposals=[];t._finishTile=function(q){let i=complete++;disposals[i]=0;q.g.addEventListener('dispose',()=>disposals[i]++);return old.call(this,q);};
 const F=globalThis.Float32Array;globalThis.Float32Array=new Proxy(F,{construct(target,args){if(complete===3&&args[0]===353*3)throw RangeError('synthetic position allocation failure');return Reflect.construct(target,args,target);}});
 try{until(t,()=>t.getTerraStats().counters.faults===1);}finally{globalThis.Float32Array=F;}
 assert.deepEqual(disposals,[1,1,1]);assert.equal(t.cacheTiles,6);atom(t);out.cases.push({case:'fourth tile typed allocation fault',disposals,retainedCut:ids(t),reason:t.getTerraStats().lastReason});t.dispose();
}
{
 const t=coop({maxSteps:1});until(t,()=>t._terra.job?.pieces.length===3&&t._terra.job?.rowCuts===136);
 const cut=ids(t);let saved=null;const add=t.group.add,scan=t._scan;let n=0;
 t._scan=function(...a){if(++n===2)saved=all(t).filter(q=>q.l===0).map(q=>[id(q),q.last,q.split]);return scan.apply(this,a);};
 t.group.add=function(q){add.call(this,q);if(q.name.startsWith('terrain ')&&q.name.split('/')[1]==='1')throw Error('failed AFTER scene.add');return this;};
 t.update(primary,primary);assert.equal(t.cacheTiles,6);assert.deepEqual(ids(t),cut);atom(t);
 assert.deepEqual(all(t).map(q=>[id(q),q.last,q.split]),saved);assert.equal(t.getTerraStats().counters.stagedDisposed,4);
 out.cases.push({case:'attach fails after in-scene mutation; _collect journal rollback',preservedCut:cut,restoredMetadata:saved,stagedDisposed:4});t.group.add=add;t.dispose();
}
{
 const t=coop({maxSteps:1});until(t,()=>t._terra.job?.rowCuts>0);let n=0;const orig=t._scan;t._scan=function(...a){n++;return orig.apply(this,a);};
 t.noteTerraContextLoss();t.noteTerraContextLoss();const cut=ids(t);t.update(primary,primary,{glEpoch:1});assert.equal(n,0);assert.equal(t._terra.job,null);const snap=t.getTerraStats();
 assert(snap.glInvalid);assert.equal(snap.counters.contextLosses,1);assert.equal(snap.resource.driverCompletion,null);assert.deepEqual(ids(t),cut);t.dispose();
 out.cases.push({case:'loss retains CPU cut, no further tree scans; no automatic restore',scans:n,retainedCut:cut,physicalVRAM:snap.resource.physicalVRAMBytes});
}
{
 const t=coop({stageBytes:102187});until(t,()=>t.getTerraStats().counters.budgetRefusals===1);atom(t);let s=t.getTerraStats();assert.equal(s.resource.stageReservationBytes,0);assert.equal(s.counters.rowCuts,0);
 for(let i=0;i<4;i++)t.update(primary,primary);assert.equal(t.getTerraStats().counters.budgetRefusals,1);out.cases.push({case:'one byte under full private lease refuses before allocating; pinned roots, no busy retry',required:s.resource.maxGroupReservationBytes,stageCap:s.resource.stageCapBytes});t.dispose();
}
{
 const t=coop();until(t,()=>t.getTerraStats().counters.commits===15);const before=t.getTerraStats().resource.residentBackingBytes;
 t.update(opposite,opposite);t._terra.cancel('explicit trim fixture');const cut=ids(t),called=[],release=t._release;t._release=function(q){called.push(id(q));return release.call(this,q);};
 t._terra.byteCap=before-1;const ok=t._terra.trimFor(102188);assert(ok&&called.length);atom(t);assert.deepEqual(ids(t),cut);
 out.cases.push({case:'reverse/collapse/byte-pressure evicts hidden groups, all visible pins retained',before,after:t.getTerraStats().resource.residentBackingBytes,logicalReady:ok,releasedTiles:called.length,retainedCut:cut});t.dispose();
}
{
 const s=new T.Scene(),old=C.Terrain.prototype._finishTile,disposals=[];let n=0;C.Terrain.prototype._finishTile=function(q){const i=n++;disposals[i]=0;q.g.addEventListener('dispose',()=>disposals[i]++);if(i===3)throw Error('root-bootstrap');return old.call(this,q);};
 try{assert.throws(()=>new C.Terrain(s,sun),/root-bootstrap/);}finally{C.Terrain.prototype._finishTile=old;}
 assert.deepEqual(disposals,[1,1,1,1]);assert.equal(s.userData.meridianOcean,undefined);assert.equal(s.children.length,0);out.cases.push({case:'initial root allocation fails before any world is drawable; all acquired geometry and scene bindings released',disposals,leakedGroup:false});
}
{
 // Real lifecycle calls, not a queue-only mock: collapse to an intact parent,
 // retire its quartet during an inflight child request, then reuse the SAME tile address.
 const t=coop({maxSteps:1});until(t,()=>t._terra.job?.p.l>=1&&t._terra.job?.pieces.length===1);
 const s=t._terra,j=s.job,p=j.p,parent=all(t).find(q=>q.children?.includes(p));assert(parent);
 const ancestors=new Set(parent.children),cut=new Set([...t.active].filter(q=>!ancestors.has(q)));cut.add(parent);
 s.attach(cut);const retired=parent.children.slice(),records=new Map;for(const q of retired){records.set(q,0);q.g.addEventListener('dispose',()=>records.set(q,records.get(q)+1));}
 for(const q of retired)t._release(q);parent.children=null;parent.split=false;t._pending=true;
 assert.equal(s.job,null);assert.equal(j.phase,'Retired');const a=t.cacheTiles;t._release(p);assert.equal(t.cacheTiles,a,'duplicate retired backing release altered resident count');assert.deepEqual([...records.values()],[1,1,1,1]);
 until(t,()=>!!parent.children);const replacement=parent.children.find(q=>id(q)===id(p));assert(replacement&&replacement!==p);assert.notEqual(s.genOf(replacement),j.parentGen);
 const n=t.cacheTiles;t._release(p);assert.equal(t.cacheTiles,n,'stale old instance released the replacement');assert(s.cache.has(replacement));assert(!s.valid(j,{jobs:[[1,replacement]]}));
 const other=coop();assert(!other._terra.release(replacement));const ticks=t.frame;t.dispose();t.dispose();assert.equal(t.cacheTiles,0);other.dispose();
 out.cases.push({case:'owned parent eviction / same spatial address recreated with different generation / stale+foreign release / double whole-domain disposal',old:id(p),oldGen:j.parentGen,newGen:s.gens.get(replacement),ticks,retiredOnce:[...records.values()],finalCached:t.cacheTiles});
}
{
 // All siblings are already cached, but attachment is not. Three failures
 // bound retries for a stationary view; retained old coverage must never be pruned.
 const t=coop({maxSteps:420,maxGroups:3}),v=vec(7.4,11.6,4e7),v2=v.clone().negate();
 function settle(p){t.update(p,p);let n=0;while(t._pending&&n++<1400)t.update(p,p);assert(n<1400);}
 settle(v);settle(v2);const wanted=ids(t);settle(v);const old=ids(t),add=t.group.add,prune=t._prune;
 let errors=0,prunes=0;t.group.add=function(q){const r=add.call(this,q);if(q.name.startsWith('terrain ')){errors++;throw Error('persistent cached attach');}return r;};
 t._prune=function(...a){prunes++;return prune.apply(this,a);};for(let n=0;n<60;n++)t.update(v2,v2);
 assert.equal(errors,3);assert.equal(prunes,0);assert.equal(t._pending,false);assert.deepEqual(ids(t),old);atom(t);assert.equal(t.getTerraStats().cachedCutAttachAttempts,3);
 t.group.add=add;t._prune=prune;t.setExecutionMode('legacy');settle(v2);assert.deepEqual(ids(t),wanted);t.dispose();
 out.cases.push({case:'three persistent cached-attachment failures: bounded retries, old coherent cut retained, legacy can reselect desired cut',errors,prunes,oldTiles:old.length,targetTiles:wanted.length});
}
out.geometryByteTotal=out.geometry.reduce((n,q)=>n+q.bytes,0);console.log(JSON.stringify(out,null,2));
