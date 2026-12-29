// Unpaused navigation and camera transitions through the application. No
// direct calls to physics or manual scene renders. This is not a benchmark.
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const url=new URL(process.argv[2]||'http://127.0.0.1:8952/Planet-Flight-Offline.html');
const ids=['bush','tug','reefpod','sailplane','foil','bathyscaphe','aerobat','outrigger','mantis'];
url.search=new URLSearchParams({seed:893,weatherSeed:893,terrainSite:'coast',sunHour:16.02,
 aircraft:ids[0],view:'cockpit',renderAudit:1,msaa:0});
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,
  args:process.env.SOFTWARE_GL?['--use-angle=swiftshader','--disable-dev-shm-usage']:[]});
 try{
  const page=await browser.newPage({viewport:{width:512,height:288},deviceScaleFactor:1});
  const errors=[];
  page.on('console',e=>{if(e.type()==='error')errors.push(e.text().slice(0,400));});
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(240000);
  await page.goto(url.href,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__flightSim);
  await page.evaluate(()=>{
   __flightSim.setEnvironmentQuality('standard');__flightSim.changeScale('1x');
   document.querySelector('#fh-start').click();
  });
  for(const id of ids){
   const result=await page.evaluate(async id=>{
    const s=__flightSim,gl=s.renderer.getContext(),v=s.vehiclePresentation;
    const key=(code,down=true)=>window.dispatchEvent(new KeyboardEvent(down?'keydown':'keyup',{code,key:code}));
    const press=code=>{key(code);key(code,false);};
    const check=(ok,msg)=>{if(!ok)throw Error(id+' '+msg);};
    if(s.aircraftId!==id)s.changeAircraft(id);
    press('KeyR');
    const f=s.flight,sub=f.profile.kind==='submersible',origin=f.pos.clone();
    const until=async duration=>{
     const start=s.worldSeconds;
     let frames=0;
     do{
      await new Promise(requestAnimationFrame);
      check(++frames<300,'simulation time did not advance');
      check(!s.paused&&!s.aera.snapshot().stopped&&!s.flight.crashed&&!s.flight.blockedBy,'navigation');
      check(!gl.getError()&&s.camera.matrixWorld.elements.every(Number.isFinite),'draw');
     }while(s.worldSeconds-start<duration);
    };
    await until(.05);
    check(s.mode===1&&s.aircraftId===id&&v.cockpit.visible&&!s.cinema,'initial camera');
    check(!!s.marineDisplay?.underwater===sub,'water state');
    const measure=()=>f.marine?f.heading:f.bank,from=measure(),depth=f.depth;
    key('ArrowRight');if(sub)key('ArrowDown');
    await until(.36);
    key('ArrowRight',false);if(sub)key('ArrowDown',false);
    const angle=(measure()-from+540)%360-180;
    check(angle>.05&&(!sub||f.depth>depth+.015),'steering or depth '+angle);
    if(!f.marine)check(f.stickRoll>.5,'input feedback');
    const pos=f.pos.clone();
    press('KeyC');press('KeyC');await until(.18);
    check(!s.cinema&&s.mode===0&&!v.cockpit.visible&&v.plane.visible,'chase camera');
    check(pos.distanceTo(f.pos)>.03&&origin.distanceTo(f.pos)>.1,'motion');
    const distance=origin.distanceTo(f.pos),elapsed=f.time;
    press('KeyC');press('KeyR');await until(.04);
    check(s.flight.time<elapsed&&s.mode===1&&v.cockpit.visible,'reset');
    return {id,angle:+angle.toFixed(3),distance:+distance.toFixed(3),elapsed:+elapsed.toFixed(4)};
   },id);
   assert.deepEqual(errors,[]);console.log(JSON.stringify(result));
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
