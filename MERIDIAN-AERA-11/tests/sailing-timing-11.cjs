// Optional comparison of two standalone builds on the same WebGL device.
// Default: replay an identical paused scene draw. Add 'frames' for the
// normal application loop including simulation, HDR resolve and HUD update.
// Both paths synchronise the GPU. Neither measures hardware frame rate.
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const {join}=require('node:path');
const estuary=process.env.TIMING_SITE==='delta',shots=process.env.TIMING_SHOTS;
if(shots)require('node:fs').mkdirSync(shots,{recursive:true});
const [baseline,candidate,width='448',samples='21',test='draws',roster='yacht,sub']=process.argv.slice(2);
assert(['draws','frames'].includes(test));
const vehicles=roster.split(',');
assert(vehicles.length&&vehicles.every(id=>/^[a-z][a-z0-9-]*$/.test(id)));

if(!baseline||!candidate)throw Error('Pass the previous and current standalone URLs, then optional width and sample count');
const w=Number(width),h=Math.round(w*9/16),block=Math.ceil(Number(samples)/3);
assert(w>=240&&block>=3);
async function prepare(browser,url,errors,trial){
 const page=await browser.newPage({viewport:{width:w,height:h},deviceScaleFactor:1});
 page.setDefaultTimeout(240000);
 page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,600))});
 page.on('pageerror',e=>errors.push(e.message.slice(0,500)));
 await page.addInitScript(()=>{
  // Step the pilot inputs in simulation time. Keep animation callbacks
  // parked between trials, including when the other tab has focus.
  const raf=window.requestAnimationFrame.bind(window);
  let stopped=false,t=0,last=-1,queue=[];
  window.requestAnimationFrame=fn=>raf(time=>{
   if(stopped)queue.push(fn);
   else{
    if(last!==time){t=t===0?Math.ceil(time):t+100;last=time;}
    fn(t);
   }
  });
  window.hold=async()=>{
   stopped=true;await new Promise(done=>raf(()=>raf(done)));
  };
  window.advance=async(n,record)=>{
   while(n-->0){
    // Add 10 ns to the 60 Hz timestamp so rounding the fractional
    // millisecond cannot drop a whole 1/120 s physics tick.
    const active=queue;queue=[];t+=record?1000/60+.00001:100;
    const start=performance.now();
    for(const f of active)f(t);
    if(record)record(start);
    await new Promise(done=>raf(done));
   }
  };
 });
 const u=new URL(url);
 u.search=new URLSearchParams({seed:893,weatherSeed:estuary?893:35,terrainSite:estuary?'delta':'coast',aircraft:vehicles[0],
   sunHour:16.02,renderAudit:1,terraWorker:0,msaa:0});
 if(trial)u.searchParams.set('estuaryTrial','all');
 // The baseline has no API for setting simulation time. Change only the
 // initial clock literal on BOTH pages for the documented minute-468 replay.
 if(estuary)await page.route(u.href,async route=>{
  const response=await route.fetch(),html=await response.text();
  const marker='let worldSeconds=0,subsolarLon=';
  assert.equal(html.split(marker).length,2,'standalone clock not found');
  await route.fulfill({response,body:html.replace(marker,'let worldSeconds=28080,subsolarLon=')});
 });
 await page.goto(u.href,{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>window.__flightSim);
 await page.evaluate(async({estuary,trial})=>{
  const s=__flightSim,r=s.renderer,gl=r.getContext(),pixel=new Uint8Array(4);
  if(!!s.worldContext.estuary!==trial)throw Error('Incorrect estuary switch');
  const point=s.origin.clone();
  if(estuary){
   const {riverBasins,R}=await import('@planet/terrain');
   const o=riverBasins.find(o=>o.warm),f=48,l=o.basin.axis(f),k=1000/R;
   point.set(o.ux,o.uy,o.uz).multiplyScalar(Math.sqrt(1-(f*f+l*l)*k*k))
    .addScaledVector(point.clone().set(o.fx,o.fy,o.fz),f*k*k)
    .addScaledVector(point.clone().set(o.rx,o.ry,o.rz),l*k*k);
  }
  const key=code=>{for(const type of ['keydown','keyup'])
   window.dispatchEvent(new KeyboardEvent(type,{code,key:code.slice(-1).toLowerCase()}));};
  s.changeScale('1x');s.setEnvironmentQuality('standard');
  document.querySelector('#fh-start').click();key('KeyP');await hold();await advance(2);
  window.sampleDraws=n=>{
   const ms=[];
   for(let i=0;i<n;i++){
    const start=performance.now();
    r.render(s.scene,s.camera);
    gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
    ms.push(performance.now()-start);
   }
   if(gl.getError()||s.aera.snapshot().stopped)throw Error('GL failure or stopped simulation');
   return ms;
  };
  window.sampleFrames=async n=>{
   const ms=[],time=s.worldSeconds;
   key('KeyP');
   await advance(n,start=>{
    gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
    ms.push(performance.now()-start);
   });
   key('KeyP');
   if(gl.getError()||s.aera.snapshot().stopped||!s.paused||Math.abs(s.worldSeconds-time-n/60)>.01)
    throw Error('Unexpected simulation time or failed frame');
   return ms;
  };
  window.stage=async(id,mode)=>{
   if(s.aircraftId!==id){s.changeAircraft(id);if(!s.paused)key('KeyP');await advance(2);}
   if(estuary&&mode===0){
    const pos=point.clone().multiplyScalar(6371000);
    const sea=s.worldContext.sampleSea(pos);
    if(!sea.isOcean||sea.depthM<25||sea.surface.sediment<.99)throw Error('Unsafe river station');
    if(s.isMarine){
     s.flight.reset(point.clone(),342,id==='sub'?-17:0);
     s.flight.setOceanEnvironment(s.weather,true,s.worldSeconds);
    }else{
     const air=s.worldContext.sampleAir(pos.setLength(6372600));
     s.flight.reset(point.clone(),342,1600,air.wind,air);
    }
    await advance(3);
   }
   for(let i=0;i<3&&s.mode!==mode;i++){key('KeyC');await advance(2);}
   if(!s.paused||s.mode!==mode||s.aircraftId!==id)throw Error('Incorrect scene');
   if(!s.marineDisplay?.underwater){
    const t=s.terrain,eye=s.origin.clone().add(s.camera.position),up=eye.clone().normalize();
    const angle=Math.acos(Math.min(1,6371000/eye.length()))+.056,scan=()=>t._scan(eye,up,angle);
    for(let i=0;i<1600;i++){
     const demand=scan();if(!demand.jobs.length)break;
     t._terra.update(demand,scan);
    }
    t._pending=true;await advance(2);
   }
   if(mode===0){key('KeyP');await advance(13);key('KeyP');await advance(2);}
   sampleDraws(2);
   const {calls,triangles}=r.info.render;
   const water=trial?s.worldContext.sampleEstuary(s.flight.pos):null;
   if(trial&&estuary&&!(water.turbidity>.48&&water.turbidity<.56))throw Error('Wrong river index '+JSON.stringify(water));
   if(trial&&!estuary&&water.turbidity!==0)throw Error('Unexpected coastal input');
   if(s.flight.crashed||s.flight.grounded)throw Error('Unsafe vehicle position');
   return {id,mode,calls,triangles,time:s.worldSeconds,width:gl.drawingBufferWidth,height:gl.drawingBufferHeight,
     position:s.flight.pos.toArray(),eye:s.camera.position.toArray(),trial,water};
  };
 },{estuary,trial});
 return page;
}
(async()=>{
 const browser=await chromium.launch(process.env.CHROMIUM_PATH?
  {executablePath:process.env.CHROMIUM_PATH,args:process.env.SOFTWARE_GL?['--use-angle=swiftshader','--disable-dev-shm-usage']:[]}:
  {channel:'msedge'});
 try{
  const errors=[],pages=[];
  for(const url of [baseline,candidate])pages.push(await prepare(browser,url,errors,pages.length===1&&process.env.TIMING_TRIAL==='1'));
  for(const id of vehicles)for(const mode of [0,1]){
   const pair=[];
   for(const p of pages){
    await p.bringToFront();
    const result=await p.evaluate(args=>stage(...args),[id,mode]);
    assert.equal(result.width,w);assert.equal(result.height,h);
    pair.push({...result,ms:[]});
    if(shots)await p.screenshot({path:join(shots,id+'-'+mode+'-'+(pair.length===1?'A':'B')+'.png')});
   }
   assert(Math.abs(pair[0].time-pair[1].time)<.001,JSON.stringify(pair));
   for(const k of ['position','eye'])assert(pair[0][k].every((v,i)=>Math.abs(v-pair[1][k][i])<.001),'mismatched '+k);
   for(let round=0;round<3;round++)for(const i of round%2?[1,0]:[0,1]){
    await pages[i].bringToFront();
    const times=await pages[i].evaluate(([n,method])=>method==='frames'?sampleFrames(n):sampleDraws(n),[block+1,test]);
    pair[i].ms.push(...times.slice(1));
   }
   for(const item of pair){
    const sorted=item.ms.slice().sort((a,b)=>a-b);
    const at=q=>+sorted[Math.floor(sorted.length*q)].toFixed(2);
    item.quartiles=[at(.25),at(.5),at(.75)];
    item.p95=at(.95);
   }
   assert.deepEqual(errors,[]);
   console.log(JSON.stringify({test,baseline:pair[0],candidate:pair[1]}));
  }
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
