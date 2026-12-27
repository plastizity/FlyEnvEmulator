// Instrumented short flight sequence, separate from the normal FPS measurement.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url');
const [ver='11',site='coast',tag='profile',extra='',list='f35,hypersonic-cruiser']=process.argv.slice(2);
const file=path.resolve(__dirname,'../../MERIDIAN-AERA-'+ver+'/Planet-Flight-Offline.html');
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
 const page=await browser.newPage({viewport:{width:1366,height:768},deviceScaleFactor:1});
 page.setDefaultTimeout(160000);const errors=[],scenes=[],id=[tag,ver,site].join('-');
 page.on('pageerror',e=>errors.push(e.message.slice(0,280)));
 page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,340))});
 page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push('external request')});
 await page.goto(pathToFileURL(file).href+'?seed=893&weatherSeed=893&sunHour=16.02&terrainSite='+site+extra);
 await page.waitForFunction(()=>window.__flightSim);
 const gpu=await page.evaluate(()=>{
  const s=__flightSim,g=document.getElementById('flight-view').getContext('webgl2');
  const totals=window.runMeters={};
  function meter(name,o,fn){
   const orig=o[fn];if(typeof orig!=='function')throw Error('method '+fn);
   totals[name]=0;o[fn]=function(...args){const t=performance.now();try{return orig.apply(this,args)}finally{totals[name]+=performance.now()-t}}
  }
  meter('clouds',s.cloudVolumes,'update');meter('forest',s.terrain.forest,'update');
  meter('shadows',s.terrain.horizon,'update');meter('surface',s.terrain,'prepareView');
  meter('scan',s.terrain,'_scan');
  s.togglePerf(true);
  return g.getParameter(g.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL);
 });
 for(const name of list.split(',')){
  await page.evaluate(n=>{const s=__flightSim;if(s.aircraftId!==n)s.changeAircraft(n);if(!s.started)document.getElementById('fh-start').click()},name);
  await page.keyboard.down('Shift');
  await page.waitForTimeout(9000);
  const test=await page.evaluate(async name=>{
   const s=__flightSim,t=s.terrain,p=s.renderPipeline,totals=window.runMeters,rows=[],snap=()=>t.getTerraStats();
   const initial=s.aera.snapshot().submitted,counts=snap().counters;
   for(const k in totals)totals[k]=0;
   const start=performance.now();let last=start,phase=0;
   await new Promise(resolve=>{
    function loop(){
     const now=performance.now(),elapsed=now-start;
     const control=elapsed<900?0:elapsed<1430?1:elapsed<4900?2:elapsed<5830?3:elapsed<8700?4:elapsed<9200?5:6;
     if(phase!==control){
      phase=control;const roll=[0,1,0,-1,0,1,0][phase];
      window.dispatchEvent(new KeyboardEvent(roll===0?'keyup':'keydown',{code:(phase===3||phase===4)?'ArrowLeft':'ArrowRight',bubbles:true}));
     }
     rows.push({dt:now-last,speed:s.flight.speed??s.flight.presentationSpeedMps,pending:t.stats.pending,scale:s.renderScale,level:t.stats.maxLevel,...totals});
     last=now;for(const k in totals)totals[k]=0;
     if(elapsed<12000)requestAnimationFrame(loop);else resolve();
    }requestAnimationFrame(loop)
   });
   const ms=last-start,submitted=s.aera.snapshot().submitted-initial;
   const stats=key=>{const d=rows.map(r=>r[key]).sort((a,b)=>a-b),rnd=n=>Math.round(n*100)/100;
     return [rnd(d.reduce((a,b)=>a+b,0)/d.length),rnd(d[Math.floor(d.length*.95)]),rnd(d.at(-1))]};
   const summary={name,fps:+(1000*submitted/ms).toFixed(2),slow:rows.filter(r=>r.dt>50).length,stats:Object.fromEntries(Object.keys(rows[0]).map(k=>[k,stats(k)])),profile:p.perfSnapshot(),commits:snap().counters.commits-counts.commits,worker:snap().worker,visible:s.vehicleLODStats?.triangles,crashed:s.flight.crashed,stopped:s.aera.snapshot().stopped};
   return {summary,rows,ms,submitted,terrain:snap(),budget:s.qualityBudget,extent:p.extent()};
  },name);
  await page.keyboard.up('Shift');
  scenes.push(test);console.log(JSON.stringify(test.summary));
  fs.writeFileSync(id+'.json',JSON.stringify({gpu,errors,scenes},null,2));
  await page.screenshot({path:id+'-'+name+'.png'});
  assert(!test.summary.crashed&&!test.summary.stopped);assert.deepEqual(errors,[]);
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(String(e).slice(0,600));process.exitCode=1});
