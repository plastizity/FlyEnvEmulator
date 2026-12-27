// Run against a local static server. Hold the same view and resolution while
// the terrain settles, then sample real animation callbacks, including stalls.
// Usage: node tests/flight-render-bench.cjs URL [site] [frames] [width]
// FAST_TERRAIN=1 is for very slow software rasterizers. It warms the
// native CPU terrain cut between frames and hides the HUD before timing.
// Optional BENCH_COCKPIT=1 and BENCH_ALT_M=880 address additional cameras.
// BENCH_FLIGHT=1 releases pause for a short climbing turn with airflow enabled.
// BENCH_FOREST=1 reproduces the original seed-893 redwood survey location.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const [url='http://127.0.0.1:8765/',site='delta',count='48',size='640']=process.argv.slice(2);
const width=Number(size),frames=Number(count);
assert(Number.isInteger(frames)&&frames>=10&&Number.isInteger(width)&&width>=320);
const moving=process.env.BENCH_FLIGHT==='1';
const view={moving,cockpit:process.env.BENCH_COCKPIT==='1',forest:process.env.BENCH_FOREST==='1',
  altitude:process.env.BENCH_ALT_M?Number(process.env.BENCH_ALT_M):null};
assert(view.altitude===null||Number.isFinite(view.altitude)&&view.altitude>0);
const target=new URL(url),preload=process.env.FAST_TERRAIN==='1';
if(preload){target.searchParams.set('terraWorker','0');target.searchParams.set('renderAudit','1');}
for(const [k,v] of Object.entries({seed:893,weatherSeed:893,sunHour:16.02,terrainSite:site,msaa:0}))if(!target.searchParams.has(k))target.searchParams.set(k,v);

(async()=>{
  const browser=await chromium.launch(process.env.CHROMIUM_PATH?
    {executablePath:process.env.CHROMIUM_PATH,args:process.env.SOFTWARE_GL?['--use-angle=swiftshader']:[]}:
    {channel:'msedge'});
  try {
    const errors=[];
    const page=await browser.newPage({viewport:{width,height:Math.round(width*9/16)},deviceScaleFactor:1});
    page.setDefaultTimeout(240000);
    page.on('pageerror',e=>errors.push(e.message.slice(0,300)));
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,300))});
    await page.goto(target.href,{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>window.__flightSim||document.querySelector('#unsupported')?.offsetHeight);
    const device=await page.evaluate(view=>{
      const s=window.__flightSim;
      if(!s)throw Error(document.querySelector('#unsupported-reason').innerText);
      s.setEnvironmentQuality('standard');
      s.changeScale('1x');
      document.querySelector('#fh-start').click();
      const press=code=>{for(const type of ['keydown','keyup'])window.dispatchEvent(new KeyboardEvent(type,{code,key:code[3].toLowerCase()}));};
      press('KeyP');
      if(view.cockpit)press('KeyC');
      if(view.moving)document.querySelector('[data-flowpick="0.9"]').click();
      if(view.forest){
        const lat=-40.94635684392416*Math.PI/180,lon=.8577709458768368*Math.PI/180;
        const p=s.flight.pos.clone().set(Math.cos(lat)*Math.cos(lon),Math.sin(lat),-Math.cos(lat)*Math.sin(lon));
        s.flight.reset(p,90,305.4471079075608);
        s.setSolarHour(Number(new URL(location.href).searchParams.get('sunHour')));
      }
      if(view.altitude!==null)s.flight.pos.normalize().multiplyScalar(6371000+view.altitude);
      const gl=document.querySelector('#flight-view').getContext('webgl2');
      const ext=gl.getExtension('WEBGL_debug_renderer_info');
      return ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER);
    },view);
    if(preload)await page.evaluate(async()=>{
      document.getElementById('fh-shell').style.visibility='hidden';
      await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);
      const s=__flightSim,t=s.terrain,eye=s.origin.clone().add(s.camera.position),up=eye.clone().normalize();
      if(!t._terra||t._terra.worker)throw Error('Preload requires cooperative terrain without a worker');
      const horizon=Math.acos(Math.min(1,6371000/eye.length()))+.056,scan=()=>t._scan(eye,up,horizon);
      for(let n=0;n<1600;n++){
        const demand=scan();if(!demand.jobs.length)break;
        t._terra.update(demand,scan);
      }
      t._pending=true;
      for(let i=0;i<40;i++){t.forest.timer=0;t.forest.update(t.group,t.active,eye,t.focus,t.frustum);}
      t.forest.timer=0;
      for(let i=0;i<3;i++)await new Promise(requestAnimationFrame);
    });
    await page.waitForFunction(()=>__flightSim.terrain.stats.pending===0||__flightSim.aera.snapshot().stopped);
    const report=await page.evaluate(async ({count,preload,moving})=>{
      const s=__flightSim,stats=()=>s.terrain.getTerraStats();
      const next=()=>new Promise(resolve=>requestAnimationFrame(()=>resolve(performance.now())));
      const snapshot=()=>s.aera.snapshot().submitted;
      for(let i=0;i<(preload?3:12);i++)await next();
      const data=[],start=snapshot(),time=s.worldSeconds;
      const key=(code,on)=>window.dispatchEvent(new KeyboardEvent(on?'keydown':'keyup',{code,key:code.startsWith('Key')?code.slice(3).toLowerCase():code}));
      const origin=s.flight.pos.clone(),attitude=s.flight.q.clone();
      if(moving){
        key('KeyP',true);key('KeyP',false);key('ShiftLeft',true);
        key('ArrowLeft',true);key('ArrowUp',true);
      }
      let prev=performance.now();
      for(let i=0;i<count;i++){
        const now=await next(),r=s.renderPipeline.readRenderInfo().render;
        data.push({dt:now-prev,calls:r.calls,triangles:r.triangles});
        if(moving&&i===3)key('ArrowUp',false);
        if(moving&&i===6)key('ArrowLeft',false);
        prev=now;
      }
      if(moving)key('ShiftLeft',false);
      const metrics=k=>{
        const d=data.map(o=>o[k]).sort((a,b)=>a-b);
        return {mean:d.reduce((a,b)=>a+b,0)/count,p50:d[Math.floor(count/2)],p95:d[Math.ceil(count*.95)-1]};
      };
      const motion=moving?{seconds:s.worldSeconds-time,metres:origin.distanceTo(s.flight.pos),
        angle:attitude.angleTo(s.flight.q),flow:s.effectsDisplay.readAirflow(),crashed:s.flight.crashed}:null;
      return {motion,layers:s.renderPipeline.snapshot().layers,gl:document.querySelector('#flight-view').getContext('webgl2').getError(),
        submitted:snapshot()-start,paused:s.paused&&s.worldSeconds===time,stopped:s.aera.snapshot().stopped,
        aircraft:s.aircraftId,mode:s.mode,cameraMSL:s.origin.clone().add(s.camera.position).length()-6371000,cinema:s.cinema,terrain:s.terrain.stats,worker:stats().worker?.state,faults:stats().counters.faults,
        quality:s.environmentQuality,extent:s.renderPipeline.extent(),frameMs:metrics('dt'),calls:metrics('calls'),
        triangles:metrics('triangles'),preload,intervals:data.map(x=>+x.dt.toFixed(2)),
        trees:s.terrain.forest.plants.canopy,stands:s.terrain.forest.farCount??0,wind:s.controls().wind.length(),altitude:s.flight.pos.length()-6371000};
    },{count:frames,preload,moving});
    assert.deepEqual(errors,[]);
    assert(!report.gl&&!report.stopped&&report.submitted===frames&&report.faults===0);
    if(moving){
      const m=report.motion;
      assert(!report.paused&&m.seconds>0&&m.metres>0&&m.angle>0&&!m.crashed,JSON.stringify(m));
      assert(m.flow.meshVisible&&m.flow.intensity>0,JSON.stringify(m));
    }else assert(report.paused&&report.terrain.pending===0);
    if(view.cockpit)assert.equal(report.mode,1);
    assert.equal(report.quality,'standard');assert.equal(report.extent.environmentWidth,width);
    assert.equal(report.aircraft,target.searchParams.get('aircraft')||'business');
    if(target.searchParams.has('cinema'))assert.equal(report.cinema,target.searchParams.get('cinema')==='1');
    console.log(JSON.stringify({device,site:target.searchParams.get('terrainSite'),frames,...report}));
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
