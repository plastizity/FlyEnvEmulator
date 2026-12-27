import {performance}from'node:perf_hooks';import assert from'node:assert/strict';import {resolve}from'node:path';import{pathToFileURL}from'node:url';import *as cur from '../../terrain.js';import{makeProvince,showcaseChart}from'../../geo-forms.js';
const old=await import(pathToFileURL(resolve(process.argv[2],'terrain.js')).href),M=[old,cur],R=cur.R,D=Math.PI/180;
function basis(m){const a=m.lat*D,b=m.lon*D,h=m.heading*D,ca=Math.cos(a),sa=Math.sin(a),cb=Math.cos(b),sb=Math.sin(b),ch=Math.cos(h),sh=Math.sin(h),n=[-sa*cb,ca,sa*sb],e=[-sb,0,-cb],u=[ca*cb,sa,-ca*sb];return(f,s)=>{const z=1e3/R,k=Math.sqrt(1-z*z*(f*f+s*s)),v=u.map((v,i)=>v*k+z*((f*ch-s*sh)*n[i]+(f*sh+s*ch)*e[i]));return{x:v[0],y:v[1],z:v[2]};};}
const med=x=>{const a=x.slice().sort((a,b)=>a-b);return a[Math.floor(a.length/2)];};const f3=x=>+x.toFixed(3);
const sets={planet:[],home:[]},home=basis(cur.COAST_SPAWN),ids=['alpine','fjord','volcano','canyon'],cold=[];
for(let i=0;i<8192;i++){const y=2*(i+.5)/8192-1,r=Math.sqrt(1-y*y),a=i*2.399963229728653;sets.planet.push({x:r*Math.cos(a),y,z:r*Math.sin(a)});sets.home.push(home(-12+72*(i%97)/97,-18+41*Math.floor(i/97)/85));}
for(let [index,id] of ids.entries()){const m=cur.WORLD_LANDMARKS.find(x=>x.id===id),c=basis(m),p=cur.geomorphologyInfo(id),I=makeProvince(index+6,p.p,p.q,p.scale);
 const start=performance.now();let slices=0,worst=0;for(;;){const a=performance.now();const done=I.warmSome(2);worst=Math.max(worst,performance.now()-a);slices++;if(done)break;}cold.push({id,budgetMs:2,slices,totalMs:f3(performance.now()-start),longestSliceMs:f3(worst),cacheBytes:I.diagnostics().outputBytes});
 const fresh=makeProvince(index+6,p.p,p.q,p.scale),s0=fresh.sample(3,1,{}),s1=I.sample(3,1,{});assert.deepEqual(s0,s1);
 const si=cur.terrainShowcaseSpawn(id),S=basis(si);let minClear=Infinity;
 for(let d=0;d<=6;d+=.04)for(let r of [-.22,-.11,0,.11,.22])minClear=Math.min(minClear,si.altitudeMSL-cur.elevation(S(d,r)));
 assert(minClear>275,id+' insufficient forward clearance '+minClear);cold.at(-1).spawn={...si,minClearOver6kmM:f3(minClear)};
 const z=sets[id]=[];for(let i=0;i<8192;i++)z.push(c(-12+37*(i%97)/97,-12+25*Math.floor(i/97)/85));
}
const bench=(m,tests)=>{let a=performance.now(),sum=0;for(const v of tests){let h=m.elevation(v),k=m.mapColor(v);sum+=h+(k[0]+k[1]+k[2])*.333;}return {ms:performance.now()-a,sum};},rows=[];
for(const [id,pts] of Object.entries(sets)){const times=[[],[]],tot=[0,0];for(const m of M)bench(m,pts);for(let i=0;i<11;i++){for(let k of i%2?[1,0]:[0,1]){let t=bench(M[k],pts);times[k].push(t.ms);tot[k]=t.sum;}}const ms=times.map(med);rows.push({id,samples:pts.length,pairs:11,baselineMs:f3(ms[0]),candidateMs:f3(ms[1]),deltaMicrosecondsPerVertex:f3((ms[1]-ms[0])/pts.length*1000),worldColorPlusAltitudeCheck:tot.map(f3),rawMs:times.map(a=>a.map(f3))});}
console.log(JSON.stringify({seed:cur.WORLD_SEED,metric:'Paired production elevation+mapColor CPU, same world-space directions. Intentional changes from ocean to land on several matched scenes cost additional work; not a frame-time measure. Chart chunk wall times include JS compilation and scheduler interference; 2ms is cooperative, not a hard bound. Mesh/renderer benchmarks are reported separately.',cold,rows},null,2));
