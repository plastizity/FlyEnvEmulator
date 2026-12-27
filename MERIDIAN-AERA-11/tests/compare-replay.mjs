// Pairs the *same* acceptance harness against two project roots, in balanced ABBA
// order. Each run starts a new Node process. No GL: never interpret these times
// as device frame rate. Pass two unpacked project roots to reproduce locally.
// node tests/compare-replay.mjs ../planet-flight-v3 . [--blocks=2] [--json=out.json]
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {writeFileSync,existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
const opts=process.argv.slice(2),roots=opts.filter(x=>!x.startsWith('--'));
if(!roots[0]){console.error('Usage: node tests/compare-replay.mjs path/to/v3 [path/to/v4] [--blocks=2] [--json=out.json]');process.exit(2);}
const paths={A:resolve(roots[0]),B:resolve(roots[1]||fileURLToPath(new URL('..',import.meta.url)))};
if(!Object.values(paths).every(p=>existsSync(resolve(p,'render-pipeline.js'))&&existsSync(resolve(p,'terra-display.js'))&&existsSync(resolve(p,'vehicle-view.js'))))throw Error('This migrated canonical fixture compares canonical releases only; run the archived AERA04 fixture for old entrypoints.');
const blocks=Math.max(1,Math.min(10,parseInt((opts.find(x=>x.startsWith('--blocks='))||'--blocks=2').slice(9),10)||2));
const path=fileURLToPath(new URL('./entry-replay.mjs',import.meta.url));const runs=[],eps=1e-4;
const ordered=Array.from({length:blocks},(_,i)=>i%2?'BAAB':'ABBA').join('');
let base=null,rayChecks=0,worstDelta=0,tileRange={},liveDelta=0,liveMisses=0,liveLevels={};
function compareState(a,b,s){
 for(const name of ['pos','vel','q','camPos','camQ'])for(let i=0;i<a[name].length;i++)assert(Math.abs(a[name][i]-b[name][i])<=eps,`${s} ${name}[${i}]: ${a[name][i]} vs ${b[name][i]}`);
 assert.equal(a.wx[0],b.wx[0]);for(let i=1;i<a.wx.length;i++)assert(Math.abs(a.wx[i]-b.wx[i])<=.000002,s+' weather field');
 for(let i=0;i<a.liveRays.length;i++){const x=a.liveRays[i],y=b.liveRays[i];if((x===null)!==(y===null))liveMisses++;else if(x!==null)liveDelta=Math.max(liveDelta,Math.abs(x-y));}
 const lv=liveLevels[s]??=[Infinity,-Infinity];lv[0]=Math.min(lv[0],b.liveLevel);lv[1]=Math.max(lv[1],b.liveLevel);
 assert.equal(a.rays.length,b.rays.length);for(let i=0;i<a.rays.length;i++){
  assert.equal(a.rays[i]===null,b.rays[i]===null,s+' visible terrain coverage');if(a.rays[i]!==null){
   const delta=Math.abs(a.rays[i]-b.rays[i]);worstDelta=Math.max(worstDelta,delta);assert(delta<.011,`${s} ray ${i} changed by ${delta}m`);
  }rayChecks++;
 }assert.equal(a.simTime,b.simTime,s+' fixed simulated duration');assert.equal(a.crashed,b.crashed);
 assert.deepEqual(a.dims,b.dims,s+' render resolution');assert.equal(a.scale,b.scale);assert.equal(a.maxLevel,b.maxLevel,'matched terminal LOD '+s);
 assert.equal(a.wakes,b.wakes,'wake count '+s);assert.equal(a.mist,b.mist,'spray count '+s);
}
for(const v of ordered){
 const r=spawnSync(process.execPath,['--no-warnings','--experimental-vm-modules',path,paths[v]],{encoding:'utf8',maxBuffer:8*1024*1024,env:{...process.env}});
 if(r.status!==0){console.error(r.stderr||r.stdout);process.exit(1);}const payload=JSON.parse(r.stdout);if(!base)base=payload;
 for(const [s,j] of Object.entries(payload.scenes)){
  compareState(base.scenes[s].state,j.state,s);
  const t=tileRange[s]??=[Infinity,-Infinity];t[0]=Math.min(t[0],j.state.tiles);t[1]=Math.max(t[1],j.state.tiles);
 }runs.push({v,payload}); console.error(`completed ${runs.length}/${ordered.length}: ${v}`);
}
const median=x=>{const a=[...x].sort((p,q)=>p-q),i=Math.floor(a.length/2);return a.length%2?a[i]:(a[i-1]+a[i])/2;};
const summaries={};const names=Object.keys(base.scenes);for(const s of names){
 const summary=summaries[s]={};for(const k of Object.keys(base.scenes[s].costs)){
  const sc=summary[k]={};for(const metric of ['p50','p95','p99','mean']){
   const a=runs.filter(x=>x.v==='A').map(x=>x.payload.scenes[s].costs[k][metric]);
   const b=runs.filter(x=>x.v==='B').map(x=>x.payload.scenes[s].costs[k][metric]);const A=median(a),B=median(b);
   sc[metric]={A_ms:A,B_ms:B,percent:A?(B/A-1)*100:null,baselineRange:[Math.min(...a),Math.max(...a)],candidateRange:[Math.min(...b),Math.max(...b)]};
  }
 }
}
const table=names.map(s=>{const o=summaries[s].total;return {scene:s,p50_A_ms:o.p50.A_ms.toFixed(3),p50_B_ms:o.p50.B_ms.toFixed(3),p95_A_ms:o.p95.A_ms.toFixed(3),p95_B_ms:o.p95.B_ms.toFixed(3),p95ChangePct:o.p95.percent.toFixed(1),p99_A_ms:o.p99.A_ms.toFixed(2),p99_B_ms:o.p99.B_ms.toFixed(2)};});
console.log(base.note);console.table(table);console.log('Order:',ordered,'checks:',rayChecks,'worst matched terrain ray delta (m):',worstDelta,'canonical tile ranges:',tileRange,'actual route ray difference (m):',liveDelta,'coverage mismatches:',liveMisses,'live max LOD range:',liveLevels,'state: PASS');
const dest=opts.find(s=>s.startsWith('--json='));if(dest)writeFileSync(dest.slice(7),JSON.stringify({method:base.note,order:ordered,seed:base.seed,resolution:base.resolution,samplesPerScene:base.samplesPerScene,paths,summaries,rayChecks,worstDelta,tileRange,liveDelta,liveMisses,liveLevels,runs},null,2));
