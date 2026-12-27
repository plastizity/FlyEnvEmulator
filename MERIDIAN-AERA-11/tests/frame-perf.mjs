import assert from 'node:assert/strict';
import {FramePerf} from '../frame-perf.js';
let now=0, available=false, disjoint=false, extCalls=0, results=0, pending=0;
const gl={QUERY_RESULT_AVAILABLE:1,QUERY_RESULT:2,getExtension(n){assert.equal(n,'EXT_disjoint_timer_query_webgl2');extCalls++;return {TIME_ELAPSED_EXT:10,GPU_DISJOINT_EXT:11};},
 createQuery(){pending++;return {};},beginQuery(){},endQuery(){},getParameter(k){assert.equal(k,11);return disjoint;},deleteQuery(){pending--;},
 getQueryParameter(q,k){if(k===1)return available;assert(available&&!disjoint);results++;return 3456000;}};
const p=new FramePerf(gl,()=>now);assert.equal(extCalls,0);
function tick(t){p.begin(t);for(let j=0;j<5;j++){now+=j+1;if(j===3){p.beginGPU();p.endGPU();}p.mark(j);}p.end();}
p.set(true);assert.equal(extCalls,1);
for(let i=0;i<75;i++)tick(16.667);
assert.equal(results,0);assert(pending<=3);assert.equal(p.snapshot().gpuMs,null);
available=true;
for(let i=0;i<30;i++)tick(16.667);
assert(results>0);let s=p.snapshot();assert.equal(s.gpuMs,3.456);assert.equal(s.p50,16.667);assert.equal(s.p95,16.667);
assert.equal(s.stages.effects,2);assert.equal(s.stages.hud,5);
disjoint=true;for(let i=0;i<13;i++)tick(16.667);
assert.equal(p.snapshot().gpuMs,null);
p.set(false);assert.equal(pending,0);assert.equal(p.snapshot().frames,0);
const no=new FramePerf({},()=>now);no.set(true);for(let i=0;i<201;i++){no.begin(i<20?190:16);no.end();}
const a=no.snapshot();assert.equal(a.frames,180);assert.equal(a.p50,16);assert.equal(a.p95,16);assert.equal(a.gpuSupported,false);assert.equal(a.gpuMs,null);
no.clear();for(let i=0;i<=100;i++){no.begin(i===0?0:(i%10===0?330:16));no.end();}assert.equal(no.snapshot().p95,330);assert.equal(no.snapshot().p50,16);
console.log('PASS: uncapped foreground frame percentiles and stage costs; GPU queries bounded/nonblocking, disjoint/missing extensions never reported as a GPU time.');
