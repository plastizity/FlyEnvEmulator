// Full-circle vs sector draw of the same paused WebGL surface. Then
// sail through a real seeded front and exercise the weather and light keys.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch(process.env.CHROMIUM_PATH?
  {executablePath:process.env.CHROMIUM_PATH,args:process.env.SOFTWARE_GL?['--use-angle=swiftshader']:[]}:
  {channel:'msedge'});
 try{
  const errors=[],page=await browser.newPage({viewport:{width:512,height:288}});
  page.on('pageerror',e=>errors.push(e.message.slice(0,500)));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,900))});
  page.setDefaultTimeout(240000);
  const url=new URL(process.argv[2]||'http://127.0.0.1:8767/Planet-Flight-Offline.html');
  url.search=new URLSearchParams({seed:893,weatherSeed:35,terrainSite:'coast',sunHour:16.4,
    aircraft:'yacht',sea:'front',renderAudit:1,terraWorker:0,msaa:0});
  await page.goto(url.href,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__flightSim);
  const report=await page.evaluate(async()=>{
   const s=__flightSim,r=s.renderer,gl=r.getContext();
   const frames=async(n=2)=>{while(n-->0)await new Promise(requestAnimationFrame);};
   const key=code=>{for(const type of ['keydown','keyup'])window.dispatchEvent(new KeyboardEvent(type,{code,key:code.slice(-1).toLowerCase()}));};
   const capture=()=>{
    r.render(s.scene,s.camera);
    const w=gl.drawingBufferWidth,h=gl.drawingBufferHeight,pixels=new Uint8Array(w*h*4);
    gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
    return pixels;
   };
   const different=(a,b)=>{
    let diff=0;for(let j=0;j<b.length;j++)if(a[j]!==b[j])diff++;return diff;
   };
   if(s.aircraftId!=='yacht')throw Error('Front link');
   s.changeScale('1x');s.setEnvironmentQuality('standard');
   document.querySelector('#fh-start').click();key('KeyP');await frames(3);
   const m=s.marineDisplay,t=s.terrain,checks=[];
   // Refine the same coast before testing the distant horizon, rather
   // than only exercising the six coarse faces present on first launch.
   const eye=s.origin.clone().add(s.camera.position),up=eye.clone().normalize();
   const arc=Math.acos(Math.min(1,6371000/eye.length()))+.056,scan=()=>t._scan(eye,up,arc);
   for(let n=0;n<1600;n++){
    const demand=scan();if(!demand.jobs.length)break;
    t._terra.update(demand,scan);
   }
   t._pending=true;await frames();
   const sky=m.illumination.texture,clock=s.worldSeconds,version=sky.version;
   const resolve=s.scene.getObjectByName('Environment resolve')?.material.uniforms;
   const curtain=()=>resolve?.uRainPath.value.x||0;
   const before={...m.stats,layered:!!resolve,curtain:curtain()};
   for(let i=0;i<3;i++){
    if(i){key('KeyC');await frames();}
    const grid=t.vesselSurface.mesh;
    if(!s.paused||s.mode!==i||!grid?.visible||s.aera.snapshot().stopped)throw Error('Missing sea view '+i);
    const g=grid.geometry,{span}=g.userData,{start,count}=g.drawRange;
    const a=capture();g.setDrawRange(0,span);const b=capture();
    g.setDrawRange(start,count);
    grid.visible=false;const missing=capture();grid.visible=true;
    // Restore every unsubmitted tile, including off-frustum ones.
    // The distant coast, the sea and opaque helm should be unchanged.
    const hidden=[...t.active].filter(q=>!q.mesh.visible);
    for(const q of hidden)q.mesh.visible=true;
    const cover=t.material.uniforms.uPanelCover.value,mask=cover.clone();
    if((mask.x>0)!==(i===1))throw Error('Inconsistent helm mask');
    cover.set(0,0,0,0);const reference=capture();cover.copy(mask);
    for(const q of hidden)q.mesh.visible=false;
    checks.push({mode:i,count:count/3,full:span/3,diff:different(a,b),covered:different(a,missing),
     beyond:t.stats.behindHorizon,ridge:t.stats.occluded,restored:different(a,reference)});
   }
   if(clock!==s.worldSeconds||version!==sky.version)throw Error('Paused clock drift');
   key('KeyC');s.setEnvironmentQuality('low');await frames();
   const low={tri:t.stats.waveTriangles,reflection:m.stats.reflectedClouds,curtain:curtain()};
   s.setEnvironmentQuality('standard');s.setSolarHour(23);await frames();
   const night={...m.stats};
   s.setSolarHour(13);key('KeyH');await frames();
   const off={enabled:s.weatherEnabled,...m.stats,curtain:curtain()};
   key('KeyH');key('KeyP');await frames(8);key('KeyP');await frames();
   const motion={...m.stats,t:s.worldSeconds,pos:s.flight.pos.toArray(),calls:r.info.render.calls};
   s.changeAircraft('sub');if(!s.paused)key('KeyP');await frames();
   const dive={...m.stats,active:m.underwater};
   s.changeAircraft('trainer');if(!s.paused)key('KeyP');await frames();
   const restored=!curtain()&&!t.vesselSurface.mesh.visible&&!t.material.uniforms.uSeaDome&&!t.material.uniforms.uHullPosition;
   return {checks,low,before,night,off,motion,dive,restored,stopped:s.aera.snapshot().stopped,gl:gl.getError()};
  });
  console.log(JSON.stringify(report));
  assert.deepEqual(errors,[]);
  const {before,night,off,motion,checks,dive}=report;
  assert(before.reflectedClouds&&before.rainMMH>0&&before.windMS>5&&before.sunTransmission<.8);
  if(before.layered)assert(before.curtain>0);
  assert.equal(report.low.curtain,0);assert.equal(off.curtain,0);
  assert(before.significantWaveHeight>1.7&&before.significantWaveHeight<4);
  assert.equal(report.gl,0);assert(!report.stopped&&report.restored);
  for(const c of checks){assert(c.count<c.full&&c.count>0);assert.equal(c.diff,0);assert.equal(c.restored,0);assert(c.covered>500);}
  assert(checks.some(c=>c.beyond>0));
  assert(report.low.tri>0&&report.low.tri<checks[0].count&&!report.low.reflection);
  assert.equal(night.seaKey,0);assert(!night.reflectedClouds);
  assert(!off.enabled&&!off.reflectedClouds);assert.equal(off.sunTransmission,1);
  assert(motion.t>0&&motion.worldWaveTime>0&&motion.seaKey>0&&motion.pos.every(Number.isFinite));
  assert(dive.active&&!dive.reflectedClouds&&dive.seaKey>0&&dive.sunTransmission<.95);
  console.log('PASS full vs sector surface, camera modes, light, weather, sailing, dive, restore');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
