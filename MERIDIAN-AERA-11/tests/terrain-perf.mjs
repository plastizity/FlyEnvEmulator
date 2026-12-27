// Fixed-quality A/B; time terrain.update + Three world matrices, no renderer.
// Run: node tests/terrain-perf.mjs --baseline /path/to/unpacked/V3 [--runs 4]
// For a self-contained current-build run, omit --baseline. Times are CPU ms.
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import * as T from '../vendor/three.module.min.js';
import * as candidate from '../terrain.js';
const args=process.argv.slice(2),arg=(k,d)=>args.includes(k)?args[args.indexOf(k)+1]:d;
const baseroot=arg('--baseline',null);
const base=baseroot?await import(pathToFileURL(resolve(baseroot,'terrain.js'))):null;
const count=Math.max(1,+arg('--runs',4)),deg=Math.PI/180,xyz=(a,b)=>new T.Vector3(Math.cos(a*deg)*Math.cos(b*deg),Math.sin(a*deg),-Math.cos(a*deg)*Math.sin(b*deg));
const route=[[30.87,17.30,3100],[30.87,17.30,100],[30.742,17.23,100],[30.743,17.236,100],[30.789,17.355,8000],[30.87,17.30,400000]];
const stages=['terrain build/stream (excluding initial 95 ms bootstrap)','steady (warm, fixed altitude, eye slowly moving)','first update (bootstrap policy leaves coarse parent visible until children complete)'];
function bits(q){
 const h=createHash('sha256'),b=x=>h.update(Buffer.from(x.buffer,x.byteOffset,x.byteLength));
 b(q.g.index.array);for(const n of ['position','aRadial','aColor','aShelf','aGroundNormal'])b(q.g.attributes[n].array);
 b(new Float64Array(q.mesh.matrixWorld.elements));return h.digest('hex');
}
function geom(t,scene){
 scene.updateMatrixWorld();
 const a=[...t.active].sort((a,b)=>a.f-b.f||a.l-b.l||a.i-b.i||a.j-b.j);
 const h=createHash('sha256');for(const q of a){h.update([q.f,q.l,q.i,q.j].join('/'));h.update(bits(q));}return {tiles:a.length,level:t.stats.maxLevel,sha:h.digest('hex')};
}
function measure(api,verify){
 const sc=new T.Scene(),t=new api.Terrain(sc,new T.Vector3(1,.5,.1).normalize());
 const times=[[],[],[]],gi=[],world=new T.Vector3(),o=new T.Vector3();let work=0,builds=0,frames=0,memory=0;
 const make=t._make.bind(t);t._make=(...a)=>{builds++;return make(...a)};
 for(const [a,b,h] of route){
  const u=xyz(a,b);world.copy(u).multiplyScalar(api.R+api.elevation(u)+h);
  // Use a fractional, noncollinear origin unlike tile-rounded centres.
  o.copy(world).add(new T.Vector3(4.438,-.03,.875));
  let it=0;
  do{const s=performance.now();t.update(world,o);sc.updateMatrixWorld();const e=performance.now()-s;
     times[frames===0?2:0].push(e);work+=e;frames++;assert(++it<2000,'no final LOD convergence');}while(t.stats.pending);
  if(verify)gi.push(geom(t,sc));
  // Static leaves, tiny tangent motion. No tile selection/quality change.
  const ev=new T.Vector3(u.z,0,-u.x).normalize(),off=o.clone(),start=world.clone();
  for(let f=0;f<360;f++){const d=2.*Math.sin(f*.06);world.copy(start).addScaledVector(ev,d);o.copy(off).addScaledVector(ev,d);
   const s=performance.now();t.update(world,o);sc.updateMatrixWorld();times[1].push(performance.now()-s);assert(!t.stats.pending);}
  const mem=q=>{let sum=q.heights?.byteLength||0;if(q.children)for(const v of q.children)sum+=mem(v);return sum;};
  memory=Math.max(memory,t.roots.reduce((s,q)=>s+mem(q),0));
 }
 t.dispose();return {times,gi,work,builds,frames,extraHeightBytes:memory};
}
function percentile(a,q){const sorted=a.slice().sort((a,b)=>a-b),k=(sorted.length-1)*q,i=Math.floor(k);return sorted[i]+(sorted[Math.min(i+1,sorted.length-1)]-sorted[i])*(k-i)}
const all=[],n=base?2:1,api=base?[base,candidate]:[candidate];
for(let k=0;k<n;k++)all[k]=[];
if(base){
 const A=measure(base,true),B=measure(candidate,true);
 assert.deepEqual(B.gi,A.gi,'same settled tile multiset, all vertex attributes & indices and camera-relative world matrices on all six checkpoints');
 console.log('A/B byte-identical settled route:',B.gi.map(s=>s.tiles+' tiles/L'+s.level).join(', '));
}else measure(candidate,false);
for(let i=0;i<count;i++){const order=n===1?[0]:(i&1?[1,0]:[0,1]);for(const k of order)all[k].push(measure(api[k],false))}
const out=all.map((runs,k)=>{
 const rows=stages.map((stage,j)=>{const a=runs.flatMap(r=>r.times[j]);return {stage,n:a.length,p50Ms:+percentile(a,.5).toFixed(4),p95Ms:+percentile(a,.95).toFixed(4),p99Ms:+percentile(a,.99).toFixed(4)}});
 return {build:base?(k?'V4':'V3'):'V4',pairedRuns:count,rows,routeCPUmsPerRun:runs.map(r=>+r.work.toFixed(2)),medianRouteCPUms:+percentile(runs.map(r=>r.work),.5).toFixed(2),newPatches:runs.map(r=>r.builds),peakHeightCacheKiB:+(Math.max(...runs.map(r=>r.extraHeightBytes))/1024).toFixed(1)};
});
console.log(JSON.stringify(out,null,2));
