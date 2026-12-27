// Optional Node/Bun CPU smoke, not a browser FPS test. Real 1/60 s Flight.step,
// no renderer/terrain/real weather. Multiple alternating warmed batches.
import {performance} from 'node:perf_hooks';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
const now=fileURLToPath(new URL('../..',import.meta.url)),old=process.argv[2]&&resolve(process.argv[2]);
const ids=['trainer','turboprop','business','airliner','concorde'],count=2100;
async function setup(root){
 const {Flight}=await import(pathToFileURL(resolve(root,'flight.js')).href);return ()=>ids.map(i=>new Flight(i));
}
const measures={current:[],...(old?{before:[]}:{})},makers={current:await setup(now),...(old?{before:await setup(old)}:{})};
const keys=Object.keys(measures),inputs=Array.from({length:120},(_,k)=>({roll:.08*Math.sin(k*.035),pitch:.015*Math.cos(k*.045)}));
const median=a=>{const v=[...a].sort((x,y)=>x-y);return (v[(v.length-1)>>1]+v[v.length>>1])/2;};
function trial(key){
 const f=makers[key]();
 const t=performance.now();for(let j=0;j<count;j++){const c=inputs[j%inputs.length];for(const v of f)v.step(1/60,c);}
 const ms=performance.now()-t;if(f.some(v=>v.crashed||!Number.isFinite(v.speed)))throw Error('unexpected early exit');
 return ms*1000/(count*f.length);
}
for(let batch=0;batch<12;batch++){
 for(const k of (batch%2?[...keys].reverse():keys)){const s=trial(k);if(batch>=4)measures[k].push(s);}
}
const result={};for(const k of keys)result[k]={medianMicrosecondsPerAircraftSubstep:+median(measures[k]).toFixed(3),samples:measures[k].map(v=>+v.toFixed(3))};
console.log(JSON.stringify({node:process.version,method:'Five civil models; 1/60 s real substeps, each timed batch 2100 steps per aircraft; four warm-up and eight measured batches alternating order. Uncontended steady wall time not guaranteed; excludes renderer and is not FPS.',result},null,2));
