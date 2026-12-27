const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url');
const src=path.resolve(__dirname,'..'),url=pathToFileURL(path.join(src,'Planet-Flight-Offline.html')).href;
const [site='snowpeaks',seed='65903',kind='offline']=process.argv.slice(2);
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 let server=null;
 try{
 let target=url;
 if(kind==='hosted'){
   const http=require('node:http');
   server=http.createServer((req,res)=>{
    const rel=new URL(req.url,'http://localhost').pathname.slice(1)||'index.html';
    const file=path.resolve(src,rel);
    if(!file.startsWith(src+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);res.end();return;}
    res.setHeader('Content-Type',({'.html':'text/html','.js':'text/javascript','.css':'text/css'})[path.extname(rel)]||'application/octet-stream');
    fs.createReadStream(file).pipe(res);
   });
   await new Promise(ok=>server.listen(0,'127.0.0.1',ok));target='http://127.0.0.1:'+server.address().port+'/';
 }
 const errors=[],page=await browser.newPage({viewport:{width:1366,height:768}});
 page.setDefaultTimeout(140000);
 page.on('pageerror',e=>errors.push(e.message.slice(0,280)));
 page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,280))});
 page.on('request',r=>{if(/^https?:/.test(r.url())&&!r.url().startsWith('http://127.0.0.1:'))errors.push('external request')});
 if(kind==='failed')await page.addInitScript(()=>{window.Worker=class{constructor(){throw new Error('Unavailable')}}});
 await page.goto(target+'?seed='+seed+'&weatherSeed=893&sunHour=16.02&terrainSite='+site+'&terraWorker=1');
 await page.waitForFunction(()=>window.__flightSim);
 await page.evaluate(()=>{const s=__flightSim;s.changeAircraft('f35');document.getElementById('fh-start').click();window.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyP',key:'p'}));});
 const id='terrain-'+kind+'-'+site;
 const rd=async()=>page.evaluate(()=>{const s=__flightSim,t=s.terrain.getTerraStats();return {seed:t.worldSeed,mode:t.mode,worker:t.worker,commits:t.counters.commits,stale:t.counters.cancelled,failed:t.counters.faults,stage:t.phase,submitted:s.aera.snapshot().submitted,stopped:s.aera.snapshot().stopped,terrain:s.terrain.stats,lod:s.vehicleLODStats,resource:t.resource}});
 await page.waitForFunction(()=>{const t=__flightSim.terrain.getTerraStats();return t.worker?.state==='fallback'||t.worker?.used>=4||t.counters.faults>0},null,{timeout:35000});
 const a=await rd();console.log('start',a.worker,a.commits,a.failed);
 await page.waitForFunction(()=>__flightSim.terrain.stats.pending===0||__flightSim.aera.snapshot().stopped,null,{timeout:90000});
 await page.evaluate(()=>document.getElementById('fh-shell').style.visibility='hidden');
 const b=await rd();console.log('complete',b.worker,b.commits,b.failed,b.terrain,b.seed);
 await page.screenshot({path:id+'.png',timeout:75000});
 fs.writeFileSync(id+'.json',JSON.stringify({a,b,errors},null,2));
 assert.equal(b.seed,+seed);assert.equal(b.failed,0);assert(!b.stopped&&b.commits>6);
 if(kind==='failed')assert.equal(b.worker.state,'fallback');else assert.equal(b.worker.state,'ready');
 assert.deepEqual(errors,[]);
 }finally{server?.close();await browser.close()}
})().catch(e=>{console.error(String(e.stack||e).slice(0,600));process.exitCode=1});
