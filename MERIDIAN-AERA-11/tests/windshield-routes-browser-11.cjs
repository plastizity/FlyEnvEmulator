// Follow the menu presets without moving the vehicle or replacing its weather.
// Inspect the actual foreground draw, including the single-pass fallback.
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const {mkdirSync}=require('node:fs'),{join}=require('node:path');
const [base='http://127.0.0.1:8767/Planet-Flight-Offline.html',folder='glass-results']=process.argv.slice(2);
mkdirSync(folder,{recursive:true});
(async()=>{
 const browser=await chromium.launch(process.env.CHROMIUM_PATH?
  {executablePath:process.env.CHROMIUM_PATH,args:process.env.SOFTWARE_GL?['--use-angle=swiftshader','--disable-dev-shm-usage']:[]}:
  {channel:'msedge'});
 try{
  const errors=[],p=await browser.newPage({viewport:{width:768,height:432},deviceScaleFactor:1});
  p.setDefaultTimeout(240000);
  p.on('pageerror',e=>errors.push(e.message.slice(0,300)));
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,600))});
  const url=new URL(base);
  url.search=new URLSearchParams({seed:893,aircraft:'sub',terrainSite:'delta',estuaryDemo:'wet',
   cinema:1,dive:'open',renderAudit:1,msaa:0,terraWorker:0});
  await p.goto(url.href,{waitUntil:'domcontentloaded'});
  for(const id of ['rain','snow','icing','squall','single']){
   await p.waitForFunction(()=>window.__flightSim);
   if(id==='single'){
    const single=new URL(p.url());single.searchParams.set('layers','0');
    await p.goto(single.href,{waitUntil:'domcontentloaded'});
   }else{
    // The next scenario is selected from the intro, never mid-flight.
    const button='[data-glass-route="'+id+'"]';
    await p.evaluate(button=>{
     document.querySelector('#fh-intro-tab-2').click();
     document.querySelector(button).closest('details').open=true;
    },button);
    assert(await p.locator(button).isVisible());
    await Promise.all([p.waitForURL(u=>u.searchParams.get('view')==='cockpit'&&u.href!==url.href),
      p.locator(button).click()]);
    url.href=p.url();
   }
   await p.waitForFunction(()=>window.__flightSim);
   assert(!new URL(p.url()).searchParams.has('cinema'));
   const hidden=await p.addStyleTag({content:'#fh-shell{visibility:hidden!important}'});
   const result=await p.evaluate(async()=>{
    const s=__flightSim;
    const wait=()=>new Promise(requestAnimationFrame);
    const pause=()=>{for(const type of ['keydown','keyup'])
     window.dispatchEvent(new KeyboardEvent(type,{code:'KeyP',key:'p'}));};
    s.setEnvironmentQuality('standard');s.changeScale('1x');
    document.querySelector('#fh-start').click();pause();
    await wait();await wait();
    const glass=s.weatherDisplay.windshield;
    if(!glass?.mesh.visible||s.mode!==1||!s.paused)throw Error('Missing active cockpit '+s.aircraftId);
    const t=s.terrain,eye=s.origin.clone().add(s.camera.position),up=eye.clone().normalize();
    const arc=Math.acos(Math.min(1,6371000/eye.length()))+.056,scan=()=>t._scan(eye,up,arc);
    for(let i=0;i<1600;i++){const demand=scan();if(!demand.jobs.length)break;t._terra.update(demand,scan);}
    t._pending=true;
    const mesh=glass.mesh,draw=mesh.onBeforeRender;
    let samples=0,draws=0,bound=0;
    mesh.onBeforeRender=function(...args){
     draw.apply(this,args);draws++;
     if(glass.uniforms.uWorld.value){
      const b=glass.readBackground(),uv=glass.uniforms.uWorldUV.value;
      if(!b||glass.uniforms.uWorld.value!==b.uScene.value||args[0].getRenderTarget()||
        uv.x<=0||uv.y<=0||uv.x>1.00001||uv.y>1.00001)throw Error('Stale world attachment');
      samples++;
     }
    };
    await wait();await wait();
    const initial=glass.uniforms.uFrost.value;
    pause();
    for(let i=0;i<90&&glass.sweep.x<.215;i++)await wait();
    pause();
    const stopped=glass.sweep.clone(),after=glass.uniforms.uFrost.value;
    await wait();await wait();
    if(!stopped.equals(glass.sweep)||after!==glass.uniforms.uFrost.value)throw Error('Pause drift');
    window.testFallback=async()=>{
     const high=samples;
     s.setEnvironmentQuality('low');await wait();await wait();
     const lowSamples=samples-high,count=mesh.geometry.instanceCount;
     mesh.onBeforeRender=draw;
     return {lowSamples,count};
    };
    for(const key of ['uWorld','uAir','uDepth','uAirDepth'])if(glass.uniforms[key].value)bound++;
    const r=s.renderer;
    return {aircraft:s.aircraftId,speed:s.flight.vel.length(),time:s.worldSeconds,phase:glass.glass.y,
     initial,after,stroke:glass.sweep.toArray(),draws,samples,bound,
     layered:!!s.renderPipeline.snapshot().layers,stopped:s.aera.snapshot().stopped,
     crashed:s.flight.crashed,gl:r.getContext().getError()};
   });
   await p.screenshot({path:join(folder,'cockpit-'+id+'.png')});
   if(id==='icing'){
    await hidden.evaluate(el=>el.remove());
    result.ice=await p.evaluate(async()=>{
     const s=__flightSim,ice=s.flight.icing,box=document.querySelector('#fh-ice');
     const key=code=>{for(const type of ['keydown','keyup'])
      window.dispatchEvent(new KeyboardEvent(type,{code,key:code.slice(-1).toLowerCase()}));};
     const frame=()=>new Promise(requestAnimationFrame);
     key('KeyT');key('KeyP');
     for(let i=0;i<130&&!ice.active;i++)await frame();
     key('KeyP');await frame();await frame();
     const width=box.getBoundingClientRect().width;
     if(!s.paused||!ice.active||!width||box.scrollWidth>box.clientWidth+1||box.dataset.active!=='true')
      throw Error('Missing or overflowing de-icing display '+box.textContent);
     return {level:ice.level,water:ice.water,stallKts:ice.polar.stallKts,
      cleanKts:s.flight.profile.stallKts,text:box.textContent.trim(),width};
    });
    assert(result.ice.level>0&&result.ice.water>0&&result.ice.stallKts>result.ice.cleanKts);
    assert.match(result.ice.text,/自动除冰/);
    await p.screenshot({path:join(folder,'wing-icing.png')});
   }
   Object.assign(result,await p.evaluate(()=>testFallback()));
   console.log(JSON.stringify({id,...result}));
   assert.deepEqual(errors,[]);
   assert(result.draws>0&&result.stroke[3]>0&&result.stroke[0]>=.215&&result.stroke[0]<.5);
   assert(!result.stopped&&!result.crashed&&!result.bound&&!result.gl);
   assert.equal(result.aircraft,id==='icing'?'turboprop':['rain','snow'].includes(id)?'business':'yacht');
   assert.equal(result.phase,id==='snow'||id==='icing'?1:0);
   if(result.phase===1)assert(result.after>result.initial&&result.initial>0);
   if(id==='single')assert(!result.layered);
   assert.equal(result.samples,result.layered&&result.phase!==1?result.draws:0);
   assert.equal(result.lowSamples,0);assert(result.count<=88);
   if(id!=='squall'&&id!=='single')await p.reload({waitUntil:'domcontentloaded'});
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
