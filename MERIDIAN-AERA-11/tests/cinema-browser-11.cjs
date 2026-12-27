// Run against the standalone file on a static server, using the same local
// Chromium / Edge configuration as flight-render-bench.cjs.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const url=process.argv[2]||'http://127.0.0.1:8765/Planet-Flight-Offline.html';
(async()=>{
 const browser=await chromium.launch(process.env.CHROMIUM_PATH?
   {executablePath:process.env.CHROMIUM_PATH,args:process.env.SOFTWARE_GL?['--use-angle=swiftshader']:[]}:
   {channel:'msedge'});
 try{
  for(const touch of [false,true]){
   const p=await browser.newPage({hasTouch:touch,isMobile:touch,viewport:touch?{width:390,height:720}:{width:880,height:510}});
   const errors=[];
   p.setDefaultTimeout(180000);
   p.on('pageerror',e=>errors.push(e.message.slice(0,300)));
   p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,700));});
   const route=new URL(url);
   route.search=new URLSearchParams({renderAudit:1,seed:893,weatherSeed:56,terrainSite:'redwood',sunHour:5.75,msaa:0});
   if(touch)route.searchParams.set('layers',0);
   await p.goto(route.href,{waitUntil:'domcontentloaded'});
   await p.waitForFunction(()=>window.__flightSim);
   console.log('menu ready',touch?'touch':'desktop');
   await p.locator('#fh-intro-tab-4').click();
   await Promise.all([p.waitForURL(u=>u.searchParams.get('cinema')==='1'),p.locator('[data-shot="redwood"]').click()]);
   await p.waitForFunction(()=>window.__flightSim?.aircraftId==='trainer');
   console.log('loaded redwood preset');
   const report=await p.evaluate(async touch=>{
    const s=window.__flightSim,hud=document.querySelector('.fh-flight');
    const frame=()=>new Promise(requestAnimationFrame);
    const expect=(value,error)=>{if(!value)throw Error(error);};
    const key=(code,down=true)=>window.dispatchEvent(new KeyboardEvent(down?'keydown':'keyup',{code,key:code.slice(-1).toLowerCase()}));
    const press=code=>{key(code);key(code,false);};
    const visibility=()=>getComputedStyle(hud).visibility;
    document.querySelector('#fh-start').click();
    await frame();await frame();
    expect(s.cinema&&s.camera.fov===33&&visibility()==='hidden','clean frame');
    const map=s.radiation.daylight.shadow.map,gl=s.renderer.getContext();
    expect(!!map===(!touch&&!!gl.getExtension('EXT_color_buffer_float')),'unexpected shadow target');
    const time=s.worldSeconds;
    key('ArrowLeft');
    for(let i=0;i<5;i++)await frame();
    key('ArrowLeft',false);
    expect(s.worldSeconds>time&&!s.flight.crashed,'simulation stopped');
    press('KeyP');await frame();
    const paused=s.worldSeconds,pose=s.camera.position.clone();
    // Use real pointer capture for drag and tap in the Playwright step below.
    await frame();
    expect(s.paused&&s.worldSeconds===paused&&s.camera.position.distanceTo(pose)<1.e-6,'pause drift');
    return {touch,shadowWidth:map?.width||0,time:paused,gl:gl.getError(),origin:s.camera.position.toArray()};
   },touch);
   assert.equal(report.gl,0);console.log('banked, paused',report.time);
   await p.mouse.move(65,110);await p.mouse.down();await p.mouse.move(184,147);await p.mouse.up();
   await p.waitForFunction(origin=>__flightSim.camera.position.distanceToSquared(__flightSim.camera.position.clone().fromArray(origin))>1,report.origin);
   assert(await p.evaluate(()=>__flightSim.cinema));
   console.log('orbit drag confirmed');
   if(touch)await p.touchscreen.tap(160,250);else await p.keyboard.press('Escape');
   // The moving chase lens keeps its speed response while paused.
   await p.waitForFunction(()=>!__flightSim.cinema&&__flightSim.camera.fov>=61&&__flightSim.camera.fov<=72);
   if(!touch){
    await p.locator('.fh-actions [data-do="cinema"]').click();
    await p.waitForFunction(()=>__flightSim.cinema&&__flightSim.camera.fov===33);
    await p.keyboard.press('k');
   }
   await p.waitForFunction(()=>!__flightSim.cinema&&getComputedStyle(document.querySelector('.fh-flight')).visibility==='visible');
   assert(await p.evaluate(()=>__flightSim.paused&&!__flightSim.aera.snapshot().stopped&&__flightSim.renderer.getContext().getError()===0));
   assert.deepEqual(errors,[]);console.log('PASS',JSON.stringify(report));
   await p.close();
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
