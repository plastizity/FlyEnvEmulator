import {performance} from 'node:perf_hooks';
import {cpus} from 'node:os';
import {writeFileSync} from 'node:fs';
import {temperatureK,seaIceCoverage,precipitationPhase,lakeIceCoverage,snowCoverage} from '../../cryosphere.js';
// A CPU sampler microbenchmark. It does not measure draw calls or browser FPS.
const N=65536,loops=6,u=new Float64Array(N),z=new Float64Array(N),s=new Float64Array(N),q=new Float64Array(N);let rng=893;
function r(){rng=(Math.imul(1664525,rng)+1013904223)>>>0;return rng/4294967296;}
for(let i=0;i<N;i++){u[i]=r()*2-1;z[i]=r()*8000-200;s[i]=r()*.65;q[i]=r();}
const tmp={};let sink=0;
function run(){let v=0;for(let j=0;j<loops;j++)for(let i=0;i<N;i++){const t=temperatureK(u[i],z[i]),p=precipitationPhase(t,tmp);v+=p.solidFraction*.23+t*.001+seaIceCoverage(u[i])*.37+lakeIceCoverage(u[i],z[i])*.28+snowCoverage(u[i],z[i],s[i],q[i])*.15;}return v;}
for(let j=0;j<3;j++)sink+=run();let samples=[];
for(let j=0;j<11;j++){const start=performance.now();sink+=run();samples.push((performance.now()-start)*1e6/(N*loops));}
const sorted=[...samples].sort((a,b)=>a-b);const out={test:'5 pure climate/cover/phase lookups together on deterministic mixed positions, optional reused phase output. CPU JS only. No baseline speedup or whole-frame claim.',node:process.version,cpu:cpus()[0]?.model,samples:samples.length,probesPerSample:N*loops,medianNsPerCombinedQuery:sorted[5],p90NsPerCombinedQuery:sorted[9],rawNs:samples,finiteChecksum:Number.isFinite(sink)};
writeFileSync(new URL('../../review-p01/cryosphere/cpu-cost.json',import.meta.url),JSON.stringify(out,null,2)+'\n');console.log(out.medianNsPerCombinedQuery,out.p90NsPerCombinedQuery);
