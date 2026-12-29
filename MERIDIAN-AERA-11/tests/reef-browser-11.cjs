// Compare the complete and culled reef and seabed in one paused simulation
// sample. Exercise a real submersible, matching controls and WebGL shaders.
const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch(process.env.CHROMIUM_PATH?
  {executablePath:process.env.CHROMIUM_PATH,args:process.env.SOFTWARE_GL?['--use-angle=swiftshader']:[]}:
  {channel:'msedge'});
 try{
  const errors=[],page=await browser.newPage({viewport:{width:640,height:360}});
  page.on('pageerror',e=>errors.push(e.message.slice(0,500)));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,700))});
  page.setDefaultTimeout(180000);
  const url=new URL(process.argv[2]||'http://127.0.0.1:8767/Planet-Flight-Offline.html');
  url.search=new URLSearchParams({seed:893,weatherSeed:893,terrainSite:'coast',sunHour:13.4,
   aircraft:'sub',renderAudit:1,terraWorker:0,msaa:1});
  await page.goto(url.href,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__flightSim);
  const result=await page.evaluate(async()=>{
   const s=__flightSim,frame=()=>new Promise(requestAnimationFrame);
   const key=code=>{for(const type of ['keydown','keyup'])window.dispatchEvent(new KeyboardEvent(type,{code,key:code.slice(-1).toLowerCase()}))};
   if(s.aircraftId!=='sub')throw Error('Dive link did not select the sub');
   s.changeScale('1x');s.setEnvironmentQuality('standard');
   document.querySelector('#fh-start').click();key('KeyP');
   await frame();await frame();
   const m=s.marineDisplay,r=s.renderer,gl=r.getContext(),results=[];
   const render=()=>{
    r.render(s.scene,s.camera);
    const w=gl.drawingBufferWidth,h=gl.drawingBufferHeight,pixels=new Uint8Array(w*h*4);
    gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
    return {pixels,tri:r.info.render.triangles};
   };
   for(let i=0;i<3;i++){
    if(i){key('KeyC');await frame();await frame();}
    if(!m.underwater||s.mode!==i||!s.paused)throw Error('Missing stable underwater view');
    const batch=m.reef;
    const clipped=batch.drawn,bedClipped=m.bottom.geometry.drawRange.count/3;
    const a=render();
    const full=batch.show(null,m.world.quaternion),bedFull=m.bedVisibility.restore();
    const b=render();
    let diff=0,max=0;
    for(let j=0;j<b.pixels.length;j++){
     const d=Math.abs(a.pixels[j]-b.pixels[j]);if(d)diff++;max=Math.max(max,d);
    }
    results.push({mode:i,clipped,full,bedClipped,bedFull,diff,max,submitted:a.tri,all:b.tri,error:gl.getError()});
   }
   s.setEnvironmentQuality('low');await frame();await frame();
   const low=m.stats.reefInstances;
   const start=s.flight.pos.clone();key('KeyP');
   for(let i=0;i<8;i++)await frame();
   if(s.paused||!m.underwater||s.aera.snapshot().stopped||s.flight.pos.distanceTo(start)<=0)throw Error('Dive motion');
   return {results,low,depth:s.flight.waterDepth,colonies:m.stats.colonies,gl:gl.getError()};
  });
  console.log(JSON.stringify(result));
  assert.deepEqual(errors,[]);assert.equal(result.gl,0);
  assert(result.depth>14&&result.depth<32);
  assert(result.low<result.results[0].full&&result.low>0);
  for(const r of result.results){
   assert(r.clipped>0&&r.clipped<r.full);
   assert.equal(r.bedFull,18432);assert(r.bedClipped>0&&r.bedClipped<r.bedFull);
   assert(r.all-r.submitted>=r.bedFull-r.bedClipped);
   assert.equal(r.error,0);assert(r.max<=1);
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
