// Render the same cloud group twice before the next animation frame. Check
// the actual shader, including passage from inside a storm and cockpit mode.
// Run against the local standalone HTML or the module entry URL.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const base=process.argv[2]||'http://127.0.0.1:8765/Planet-Flight-Offline.html';
(async()=>{
 const browser=await chromium.launch(process.env.CHROMIUM_PATH?
  {executablePath:process.env.CHROMIUM_PATH,args:process.env.SOFTWARE_GL?['--use-angle=swiftshader']:[]}:
  {channel:'msedge'});
 try{
  for(const mobile of [false,true]){
   const errors=[];
   const p=await browser.newPage({viewport:{width:512,height:288},deviceScaleFactor:1,isMobile:mobile,hasTouch:mobile});
   p.setDefaultTimeout(180000);
   p.on('pageerror',e=>errors.push(e.message.slice(0,500)));
   p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,500));});
   const url=new URL(base);
   url.search=new URLSearchParams({seed:893,weatherSeed:893,terrainSite:mobile?'redwood':'coast',sunHour:16.02,renderAudit:1,msaa:0,terraWorker:1});
   if(mobile)url.searchParams.set('layers',0);
   await p.goto(url.href,{waitUntil:'domcontentloaded'});
   await p.waitForFunction(()=>window.__flightSim);
   const report=await p.evaluate(async mobile=>{
    const s=__flightSim,r=s.renderer,vol=s.cloudVolumes,gl=r.getContext(),frame=()=>new Promise(requestAnimationFrame);
    const expect=(value,msg)=>{if(!value)throw Error(msg);};
    const key=(code,down=true)=>window.dispatchEvent(new KeyboardEvent(down?'keydown':'keyup',{code,key:code.slice(-1).toLowerCase()}));
    const press=code=>{key(code);key(code,false);};
    if(mobile)s.changeAircraft('trainer');
    s.setEnvironmentQuality('standard');s.changeScale('1x');
    document.querySelector('#fh-start').click();press('KeyP');
    await frame();await frame();
    const map=s.radiation.daylight.shadow.map;
    expect(!!map===(!mobile&&!!gl.getExtension('EXT_color_buffer_float')),'shadow tier');
    expect(!s.cinema&&s.mode===0&&s.camera.fov===65,'normal chase');
    const images=[];
    if(!mobile){
     const T=await import(document.querySelector('script[type=importmap]')?'@planet/three':'./vendor/three.module.min.js');
     const renderBoth=kind=>{
      const W=304,H=171,target=new T.WebGLRenderTarget(W,H);
      const old=r.getRenderTarget(),clear=r.getClearColor(new T.Color()),alpha=r.getClearAlpha();
      const saved=[];
      const draw=full=>{
       if(full)for(const m of vol.group.children){
        const u=m.material.uniforms;
        for(const v of u.uBandLow.value){saved.push([v,v.clone()]);v.setScalar(-1);}
        for(const v of u.uBandHigh.value){saved.push([v,v.clone()]);v.setScalar(2);}
       }
       const a=new Uint8Array(W*H*4);
       r.setRenderTarget(target);r.setClearColor(0,0);r.clear();
       r.render(vol.group,s.camera);r.readRenderTargetPixels(target,0,0,W,H,a);
       return a;
      };
      try{
       const a=draw(false),b=draw(true);
       let count=0,maxDelta=0,changed=0;
       for(let i=0;i<a.length;i++){
        if(i%4===3&&b[i]>0)count++;
        maxDelta=Math.max(maxDelta,Math.abs(a[i]-b[i]));
        if(a[i]!==b[i])changed++;
       }
       expect(count>0,'empty cloud reference '+kind);
       images.push({kind,count,maxDelta,changed});
      }finally{
       for(const [v,x] of saved)v.copy(x);
       r.setClearColor(clear,alpha);r.setRenderTarget(old);target.dispose();
      }
     };
     for(const quality of ['standard','auto','low','high']){
      s.setEnvironmentQuality(quality);await frame();await frame();
      renderBoth(vol.quality);
     }
     const cloud=vol.describeCenters().sort((a,b)=>b.coreDensity-a.coreDensity)[0];
     const eye=new T.Vector3().fromArray(cloud.core);
     const inCloud=vol.update(eye,eye,s.worldSeconds,true,s.camera);
     expect(inCloud>.05,'immersion');
     renderBoth('interior');
     s.setEnvironmentQuality('standard');await frame();
    }
    press('KeyC');await frame();await frame();
    expect(s.mode===1&&!s.cinema&&s.vehiclePresentation.model.cockpit.visible,'cockpit');
    expect(vol.group.children.every(o=>o.material.uniforms.uGroundReturn===s.terrain.material.uniforms.uGroundReturn),'unbound return');
    s.setSolarHour(0);await frame();await frame();
    const night=s.radiation.ambient.groundColor.toArray();
    expect(night[2]<.09,'night floor');
    s.setSolarHour(16.02);press('KeyC');press('KeyC');await frame();
    s.setEnvironmentQuality('auto');press('KeyP');
    const start=s.worldSeconds,pose=s.flight.pos.clone();
    key('ArrowLeft');
    for(let i=0;i<9;i++)await frame();
    key('ArrowLeft',false);
    expect(!s.cinema&&s.mode===0&&!s.flight.crashed&&s.worldSeconds>start&&s.flight.pos.distanceTo(pose)>0,'motion');
    const t=s.terrain.getTerraStats();
    return {mobile,images,night,worker:t.worker?.state,faults:t.counters.faults,elapsed:s.worldSeconds-start,
      distance:s.flight.pos.distanceTo(pose),stopped:s.aera.snapshot().stopped,gl:gl.getError()};
   },mobile);
   console.log(JSON.stringify(report));assert.deepEqual(errors,[]);
   assert(!report.stopped&&!report.gl&&!report.faults);
   for(const image of report.images)assert(image.maxDelta<=1,JSON.stringify(image));
   await p.close();
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
