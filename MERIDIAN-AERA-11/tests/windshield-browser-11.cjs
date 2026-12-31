// Take the same cockpit through the warm and cold levels of a real seeded storm.
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const {mkdirSync}=require('node:fs'),{join}=require('node:path');
const [base='http://127.0.0.1:8767/Planet-Flight-Offline.html',folder='glass-results']=process.argv.slice(2);
mkdirSync(folder,{recursive:true});
(async()=>{
 const browser=await chromium.launch(process.env.CHROMIUM_PATH?
  {executablePath:process.env.CHROMIUM_PATH,args:process.env.SOFTWARE_GL?['--use-angle=swiftshader','--disable-dev-shm-usage']:[]}:
  {channel:'msedge'});
 try{
  const p=await browser.newPage({viewport:{width:768,height:432},deviceScaleFactor:1});
  const errors=[];
  p.setDefaultTimeout(240000);
  p.on('pageerror',e=>errors.push(e.message.slice(0,300)));
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,500))});
  const url=new URL(base);
  url.search=new URLSearchParams({seed:893,weatherSeed:0x0c0ff33,terrainSite:'coast',aircraft:'business',
   view:'cockpit',sunHour:13.4,renderAudit:1,msaa:0,terraWorker:0});
  await p.goto(url.href,{waitUntil:'domcontentloaded'});
  await p.waitForFunction(()=>window.__flightSim);
  await p.addStyleTag({content:'#fh-shell{visibility:hidden!important}'});
  await p.evaluate(()=>{
   const s=__flightSim;
   window.press=code=>{for(const type of ['keydown','keyup'])
    window.dispatchEvent(new KeyboardEvent(type,{code,key:code.slice(-1).toLowerCase()}));};
   window.settle=async n=>{while(n--)await new Promise(requestAnimationFrame);};
   s.setEnvironmentQuality('standard');s.changeScale('1x');
   document.querySelector('#fh-start').click();press('KeyP');
   window.glass=()=>s.scene.getObjectByName('Cockpit / wet glass');
  });
  let mesh;
  for(const height of [650,3500]){
   const result=await p.evaluate(async h=>{
    const s=__flightSim,r=s.renderer,gl=r.getContext();
    const unit=s.weather.frontDirection(1,s.worldSeconds);
    const a=s.worldContext.sampleAir(unit.clone().multiplyScalar(6371000+h));
    s.flight.reset(unit,135,h,a.wind,a);
    // A paused solver retains the air packet of the original position.
    // Re-sample through the regular weather switch without advancing time.
    press('KeyH');press('KeyH');await settle(4);
    const m=glass();
    if(!s.paused||s.mode!==1||!m?.visible||s.flight.crashed)throw Error('Missing wet pane '+JSON.stringify({
     h,paused:s.paused,mode:s.mode,weather:s.weatherEnabled,precipitation:a.precipitation,
     rain:s.weatherDisplay.rain.visible,snow:s.weatherDisplay.snow.visible,visible:m?.visible,crashed:s.flight.crashed}));
    const exposure=m.material.uniforms.uGlass.value.clone();
    await settle(2);
    if(!exposure.equals(m.material.uniforms.uGlass.value))throw Error('Paused pane changed');
    const width=gl.drawingBufferWidth,height=gl.drawingBufferHeight;
    function capture(visible){
     m.visible=visible;
     r.render(s.scene,s.camera);
     const pixels=new Uint8Array(4*width*height);
     gl.readPixels(0,0,width,height,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
     return pixels;
    }
    const off=capture(false),calls=r.info.render.calls,textures=r.info.memory.textures,triangles=r.info.render.triangles;
    const on=capture(true);
    const drawDelta=r.info.render.calls-calls,textureDelta=r.info.memory.textures-textures;
    let changed=0,panel=0;
    for(let i=0;i<on.length;i+=4){
     let d=0;for(let j=i;j<i+3;j++)d+=Math.abs(on[j]-off[j]);
     if(d>4){changed++;if(i<width*height)panel++;}
    }
    return {heightM:h,solid:exposure.y,phase:a.solidFraction,precipitation:a.precipitation,mesh:m.id,
     drops:m.geometry.instanceCount,triangleDelta:r.info.render.triangles-triangles,changed,panel,drawDelta,textureDelta,error:gl.getError()};
   },height);
   console.log(JSON.stringify(result));
   assert.equal(result.solid,result.phase);assert.equal(result.solid,height===650?0:1);
   assert.equal(result.triangleDelta,result.drops*2);
   assert.equal(result.drawDelta,1);assert.equal(result.textureDelta,0);
   assert(result.precipitation>.9&&result.drops<=160&&result.changed>50&&result.panel===0&&!result.error);
   if(mesh!=null)assert.equal(result.mesh,mesh);
   mesh=result.mesh;
   await p.evaluate(()=>settle(2));
   await p.screenshot({path:join(folder,height===650?'glass-rain.png':'glass-snow.png')});
  }
  const transitions=await p.evaluate(async()=>{
   const s=__flightSim;
   s.setEnvironmentQuality('low');await settle(2);
   const low=glass().geometry.instanceCount;
   press('KeyH');await settle(2);const disabled=glass().visible;
   press('KeyH');await settle(2);const restored=glass().visible;
   press('KeyC');await settle(2);const exterior=glass().visible;
   return {low,disabled,restored,exterior};
  });
  console.log(JSON.stringify(transitions));
  assert(transitions.low<=88&&!transitions.disabled&&transitions.restored&&!transitions.exterior);
  assert.deepEqual(errors,[]);
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
