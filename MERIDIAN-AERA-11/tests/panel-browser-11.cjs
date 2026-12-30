// Exercise actual menu actions, the mobile layout, a location reload,
// all three HUD modes, instrument visibility and the active WebGL frame.
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const {mkdirSync}=require('node:fs'),{join}=require('node:path');
const [base='http://127.0.0.1:8767/Planet-Flight-Offline.html',folder='panel-results']=process.argv.slice(2);
mkdirSync(folder,{recursive:true});
(async()=>{
 const browser=await chromium.launch(process.env.CHROMIUM_PATH?
  {executablePath:process.env.CHROMIUM_PATH,args:process.env.SOFTWARE_GL?['--use-angle=swiftshader','--disable-dev-shm-usage']:[]}:
  {channel:'msedge'});
 try{
  const errors=[];
  for(const touch of [true,false]){
   const p=await browser.newPage({viewport:touch?{width:844,height:390}:{width:1152,height:720},
     isMobile:touch,hasTouch:touch,deviceScaleFactor:1});
   p.setDefaultTimeout(240000);
   p.on('pageerror',e=>errors.push(e.message.slice(0,350)));
   p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,350))});
   const url=new URL(base);
   url.search=new URLSearchParams({seed:893,weatherSeed:893,terrainSite:'delta',view:'cockpit',
    estuaryDemo:'wet',aircraft:touch?'yacht':'business',sunHour:16.02,renderAudit:1,msaa:0});
   await p.goto(url.href,{waitUntil:'domcontentloaded'});
   await p.waitForFunction(()=>window.__flightSim);
   const screen=label=>p.screenshot({path:join(folder,(touch?'touch':'desktop')+'-'+label+'.png')});
   const click=selector=>touch?p.locator(selector).tap():p.locator(selector).click();
   const layout=()=>p.evaluate(()=>{
    const box=s=>document.querySelector(s).getBoundingClientRect();
    const page=box('#fh-intro-page-1'),start=box('#fh-start'),screen=window.visualViewport;
    return {height:screen.height,bottom:start.bottom,pageBottom:page.bottom,
     top:start.top,left:start.x,right:start.right,width:screen.width,
     presented:document.elementFromPoint(start.x+start.width/2,start.y+start.height/2)?.closest('button')?.id};
   });
   const initial=await layout();
   assert(initial.top>=initial.pageBottom-1&&initial.bottom<=initial.height+1&&initial.left>=0&&
    initial.right<=initial.width+1&&initial.presented==='fh-start',JSON.stringify(initial));
   await screen('menu');
   const specs='#fh-hangar-intro .fh-specs';
   await click(specs+' summary');
   assert(await p.locator(specs).evaluate(e=>e.open));
   await click(specs+' summary');
   await click('#fh-intro-tab-4');
   const button='#fh-intro-page-4 [data-do="instruments"]';
   for(const mode of ['compact','full','auto']){
    await click(button);
    assert.equal(await p.locator('#fh-shell').getAttribute('data-instruments'),mode);
   }
   if(touch){
    const trial='#fh-intro-page-4 [data-estuary="toggle"]';
    await click('#fh-intro-page-4 details:has([data-estuary]) summary');
    await Promise.all([p.waitForURL(u=>u.searchParams.get('estuaryTrial')==='all'),click(trial)]);
    await p.waitForFunction(()=>!!window.__flightSim?.worldContext.estuary?.others);
    assert.equal(new URL(p.url()).searchParams.get('aircraft'),'yacht');
   }else await click('#fh-intro-tab-1');
   await click('#fh-start');
   await p.waitForFunction(()=>document.querySelector('#fh-shell').dataset.cockpit==='true');
   await p.evaluate(()=>{
    if(!window.__flightSim.paused)for(const type of ['keydown','keyup'])
     window.dispatchEvent(new KeyboardEvent(type,{code:'KeyP',key:'p'}));
   });
   // The menu can hand off the HUD before the local water and cockpit
   // meshes have been presented together. Let streaming continue at pause.
   await p.evaluate(async()=>{
    const s=window.__flightSim;
    for(let i=0;i<(s.isMarine?18:6);i++)await new Promise(requestAnimationFrame);
   });
   await screen('cockpit');
   const state=await p.evaluate(()=>{
    const s=__flightSim,gl=s.renderer.getContext(),visible=selector=>{
     const e=document.querySelector(selector),r=e.getBoundingClientRect();
     return r.width>0&&r.height>0&&getComputedStyle(e).visibility!=='hidden';
    };
    return {id:s.aircraftId,mode:s.mode,depth:s.flight.depth,paused:s.paused,
     level:s.terrain.stats.maxLevel,waveTriangles:s.terrain.stats.waveTriangles,
     trial:!!s.worldContext.estuary,essential:['#fh-speed','#fh-alt','#fh-heading','.fh-actions'].map(visible),
     badge:visible('.fh-badge'),stopped:s.aera.snapshot().stopped,gl:gl.getError()};
   });
   console.log(JSON.stringify({touch,initial,state}));
   if(touch)assert(state.waveTriangles>0,'Missing local water surface');
   assert.equal(state.id,touch?'yacht':'business');
   assert.equal(state.trial,touch);
   assert(state.essential.every(Boolean)&&state.paused&&state.mode===1&&!state.badge&&!state.stopped&&!state.gl);
   assert.deepEqual(errors,[]);
   await p.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
