// Compare a clipped dive and its full reef, seabed, shoals and wave ceiling
// in one paused sample. Exercise the game controls and real WebGL shaders.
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
   const bits=gl.getParameter(gl.DEPTH_BITS),early=bits>=24&&s.camera.near>=.15;
   const inspect=()=>{
    const draw=[];
    s.scene.traverseVisible(o=>{
     if(!o.material)return;
     const mat=o.material,p=r.properties.get(mat).currentProgram;
     if(!p)return;
     const fs=gl.getShaderSource(p.fragmentShader);
     if(fs)draw.push({name:mat.name,local:fs.includes('#undef USE_LOGDEPTHBUF'),
       fog:fs.includes('#define FOG_EXP2'),boat:fs.includes('#ifdef FOG_EXP2\n#undef USE_LOGDEPTHBUF')});
    });
    return draw;
   };
   const render=()=>{
    r.render(s.scene,s.camera);
    const w=gl.drawingBufferWidth,h=gl.drawingBufferHeight,pixels=new Uint8Array(w*h*4);
    gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
    return {pixels,tri:r.info.render.triangles};
   };
   // Freeze the sub and compare what the pilot actually sees. At night
   // remove both the cones on the reef and scattering on the sight line.
   const lights={dayPixels:0,left:0,right:0};
   async function checkPort(day){
    const t=s.worldSeconds,eye=s.camera.position.clone();
    s.setSolarHour(22.5);await frame();await frame();
    if(!s.paused||t!==s.worldSeconds||!eye.equals(s.camera.position)||m.stats.seaKey!==0)
     throw Error('Night changed the dive or left a solar key active');
    const night=render().pixels,arm=m._bed.uLampArm.value,path=m._bed.uLampPath.value;
    const offset=arm.clone(),gain=path.w,w=gl.drawingBufferWidth;
    try{
     arm.setScalar(0);path.w=0;
     const unlit=render().pixels;
     // Compare the green channel in 8-bit display space, well above
     // the one-level rounding differences between repeated MSAA draws.
     for(let j=1;j<night.length;j+=4){
      if(day[j]-night[j]>16)lights.dayPixels++;
      if(night[j]-unlit[j]>12)lights[(j>>2)%w<w/2?'left':'right']++;
     }
    }finally{
     arm.copy(offset);path.w=gain;s.setSolarHour(13.4);await frame();await frame();
    }
   }
   for(let i=0;i<3;i++){
    if(i){key('KeyC');await frame();await frame();}
    if(!m.underwater||s.mode!==i||!s.paused)throw Error('Missing stable underwater view');
    const batch=m.reef,school=m.shoals;
    const clipped=batch.drawn,bedClipped=m.bottom.geometry.drawRange.count/3;
    const ceilingClipped=m.surface.geometry.drawRange.count/3,fishClipped=school.mesh?.geometry.instanceCount??0;
    const a=render();
    const list=inspect();
    if(!list.length||list.some(o=>o.local!==early||o.boat&&!o.fog))
     throw Error('Submerged depth mismatch '+JSON.stringify(list));
    const full=batch.show(null,m.world.quaternion),bedFull=m.bedVisibility.restore();
    const ceilingFull=m.ceilingVisibility.restore(),fishFull=school.show(null);
    if(m.surface.geometry.drawRange.count!==3*ceilingFull||
       (school.mesh?.geometry.instanceCount??0)!==fishFull||fishFull!==school.count)
     throw Error('Incomplete reference geometry');
    const cover=s.terrain.material.uniforms.uPanelCover.value,mask=cover.clone();
    if((mask.x>0)!==(i===1))throw Error('Inconsistent sub console mask');
    cover.set(0,0,0,0);const b=render();cover.copy(mask);
    let diff=0,max=0;
    for(let j=0;j<b.pixels.length;j++){
     const d=Math.abs(a.pixels[j]-b.pixels[j]);if(d)diff++;max=Math.max(max,d);
    }
    results.push({mode:i,clipped,full,bedClipped,bedFull,ceilingClipped,ceilingFull,fishClipped,fishFull,
     diff,max,submitted:a.tri,all:b.tri,error:gl.getError()});
    if(i===1)await checkPort(a.pixels);
   }
   s.setEnvironmentQuality('low');await frame();await frame();
   const low=m.stats.reefInstances;
   const start=s.flight.pos.clone();key('KeyP');
   for(let i=0;i<8;i++)await frame();
   if(s.paused||!m.underwater||s.aera.snapshot().stopped||s.flight.pos.distanceTo(start)<=0)throw Error('Dive motion');
   const depth=s.flight.waterDepth;
   key('KeyP');await frame();await frame();
   // Cross the boundary with the same live hull materials and switch back.
   const pos=s.flight.pos.clone().normalize(),heading=s.flight.heading;
   const transitions=[];
   for(const level of [0,-12]){
    s.flight.reset(pos,heading,level);s.flight.setOceanEnvironment(s.weather,true,s.worldSeconds);
    await frame();await frame();
    render();
    const wet=m.underwater;
    if(wet!==(level<0)||!!s.scene.fog?.isFogExp2!==wet)throw Error('Water crossing '+level);
    const list=inspect().filter(a=>a.boat);
    if(early&&(!list.length||list.some(a=>a.fog!==wet)))throw Error('Stale hull program');
    transitions.push({wet,materials:list.length});
   }
   return {results,lights,low,depth,bits,transitions,colonies:m.stats.colonies,gl:gl.getError()};
  });
  console.log(JSON.stringify(result));
  assert.deepEqual(errors,[]);assert.equal(result.gl,0);
  assert(result.lights.dayPixels>10000&&result.lights.left>500&&result.lights.right>500);
  assert(result.depth>14&&result.depth<32);
  assert(result.low<result.results[0].full&&result.low>0);
  assert(result.results.some(r=>r.ceilingClipped<r.ceilingFull));
  assert(result.results.some(r=>r.fishClipped<r.fishFull));
  for(const r of result.results){
   assert(r.clipped>0&&r.clipped<r.full);
   assert.equal(r.bedFull,18432);assert(r.bedClipped>0&&r.bedClipped<r.bedFull);
   assert.equal(r.ceilingFull,4608);assert(r.ceilingClipped>=0&&r.ceilingClipped<=r.ceilingFull);
   assert(r.fishClipped>=0&&r.fishClipped<=r.fishFull);
   assert(r.all-r.submitted>=r.bedFull-r.bedClipped+r.ceilingFull-r.ceilingClipped+r.fishFull-r.fishClipped);
   assert.equal(r.error,0);assert(r.max<=1);
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
