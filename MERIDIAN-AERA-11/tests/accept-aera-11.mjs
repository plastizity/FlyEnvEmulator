// Build and replay the offline release. Pass a baseline HTML for the
// optional same-device timing gate. No live services or uploads.
import {spawn} from 'node:child_process';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {createHash} from 'node:crypto';
import {closeSync,mkdirSync,openSync,readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';

const root=fileURLToPath(new URL('../',import.meta.url));
const out=resolve(process.argv[2]||'aera-11-results');
const baseline=process.argv[3]?readFileSync(resolve(process.argv[3])):null;
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
mkdirSync(out,{recursive:true});
const report={status:'running',timing:'pending',enableByDefault:false,completed:[]};
function save(){writeFileSync(resolve(out,'acceptance.json'),JSON.stringify(report,null,2)+'\n');}
async function run(name,command,args,env={}){
 const path=resolve(out,name+'.log'),fd=openSync(path,'w');
 console.log('Running',name);
 try{
  const child=spawn(command,args,{cwd:root,stdio:['ignore',fd,'inherit'],env:{...process.env,...env}});
  const [code]=await once(child,'exit');
  assert.equal(code,0,name+' failed. See '+path);
  report.completed.push(name);save();
  return readFileSync(path,'utf8');
 }finally{closeSync(fd);}
}
function scores(text){
 const result=new Map();
 for(const line of text.trim().split('\n')){
  const {baseline:a,candidate:b,test}=JSON.parse(line);
  assert(test==='frames'&&a.id===b.id&&a.mode===b.mode&&a.width===448&&b.width===448);
  assert(a.ms.length===60&&b.ms.length===60&&a.height===252&&b.height===252);
  result.set(a.id+'-'+a.mode,{p50:b.quartiles[1]/a.quartiles[1]-1,p95:b.p95/a.p95-1,
    calls:b.calls-a.calls,triangles:b.triangles-a.triangles});
 }
 assert.equal(result.size,6);
 return result;
}
const noise=r=>Math.max(Math.abs(r.p50),Math.abs(r.p95));
const pages=new Map();
const server=createServer((req,res)=>{
 const bytes=pages.get(req.url.split('?')[0]);
 if(!bytes){res.writeHead(404);res.end();return;}
 res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});
 res.end(bytes);
});
try{
 save();
 await run('build',process.env.PYTHON||'python3',['make-standalone.py']);
 const html=readFileSync(resolve(root,'Planet-Flight-Offline.html'));
 report.candidate=hash(html);
 assert(!baseline||hash(baseline)!==report.candidate,'Use a distinct baseline for A/B');
 pages.set('/B.html',html);
 await run('offline',process.execPath,['tests/verify-aera-11.mjs',out]);
 const checks=JSON.parse(readFileSync(resolve(out,'checks.json'),'utf8'));
 assert.equal(checks.sha256,report.candidate);
 report.passed=checks.passed;
 server.listen(0,'127.0.0.1');await once(server,'listening');
 const host='http://127.0.0.1:'+server.address().port,A=host+'/A.html',B=host+'/B.html';
 for(const name of ['panel','windshield','windshield-routes','estuary','normal-flight','sailing','reef']){
  const args=['tests/'+name+'-browser-11.cjs',B];
  if(name==='estuary'||name==='panel'||name.startsWith('windshield'))args.push(resolve(out,name==='estuary'?'shots':'panels'));
  await run(name,process.execPath,args);
 }
 if(baseline){
  pages.set('/A.html',baseline);report.baseline=hash(baseline);report.results=[];
  for(const site of ['delta','coast']){
   const measure=async(label,trial=false)=>scores(await run(site+'-'+label,process.execPath,
    ['tests/sailing-timing-11.cjs',A,trial?B:A,'448','60','frames','business,yacht,sub'],
    {TIMING_SITE:site,TIMING_TRIAL:trial?'1':'',TIMING_SHOTS:''}));
   const first=await measure('aa');
   const repeat=[...first.values()].some(v=>noise(v)>.05)?await measure('repeat'):first;
   const result=await measure('ab',true);
   for(const [view,row] of result){
    const drift=noise(repeat.get(view));
    const status=drift>.05?'noisy':row.p50>.05||row.p95>.10?'regressed':'within-budget';
    report.results.push({site,view,initial:noise(first.get(view)),drift,...row,status});
   }
   save();
  }
  report.timing=report.results.some(r=>r.status==='regressed')?'regressed':
     report.results.some(r=>r.status==='noisy')?'noisy':'within-budget';
  if(report.timing==='regressed')process.exitCode=1;
 }
 report.status='checks-complete';
 console.log('Checks:',report.passed,'Timing:',report.timing,'Target GPU signoff remains separate.');
}catch(error){
 report.status='failed';throw error;
}finally{
 save();
 if(server.listening)server.close();
}
