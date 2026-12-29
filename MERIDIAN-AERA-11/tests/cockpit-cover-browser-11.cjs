// Compare the real layered framebuffer before another simulation callback.
// The intermediate colour buffer must differ, otherwise an inactive terrain
// shortcut could produce a misleading identical pair.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const base=process.argv[2]||'http://127.0.0.1:8767/';
const cases=[
 {msaa:0,width:512,height:288,site:'coast',views:[['business',.5],['trainer',.2],['fighter',.9],['bush',.5],['aerobat',.8]]},
 {msaa:1,width:486,height:324,site:'alpine',views:[['airliner',.5],['business',.1],['turboprop',.8],['sailplane',.5]]}
];
(async()=>{
 const browser=await chromium.launch(process.env.CHROMIUM_PATH?
  {executablePath:process.env.CHROMIUM_PATH,args:process.env.SOFTWARE_GL?['--use-angle=swiftshader']:[]}:
  {channel:'msedge'});
 try{
  for(const {msaa,width,height,site,views} of cases){
   const p=await browser.newPage({viewport:{width,height},deviceScaleFactor:1}),errors=[];
   p.setDefaultTimeout(180000);
   p.on('pageerror',e=>errors.push(e.message.slice(0,600)));
   p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,600));});
   const url=new URL(base);
   url.search=new URLSearchParams({seed:893,weatherSeed:893,sunHour:16.02,terrainSite:site,
    aircraft:views[0][0],terraWorker:0,renderAudit:1,msaa});
   await p.goto(url.href,{waitUntil:'domcontentloaded'});
   await p.waitForFunction(()=>window.__flightSim);
   const reports=await p.evaluate(async views=>{
    const s=__flightSim,r=s.renderer,gl=r.getContext(),t=s.terrain,c=s.camera;
    const cover=t.material.uniforms.uPanelCover.value;
    const frame=()=>new Promise(requestAnimationFrame);
    const press=code=>{for(const type of ['keydown','keyup'])
      window.dispatchEvent(new KeyboardEvent(type,{code,key:code.slice(-1).toLowerCase()}));};
    const {FlightLayers}=await import(document.querySelector('script[type=importmap]')?
      '@planet/flight-layers':'./flight-layers.js');
    // Borrow the live compositor, including its depth reconstruction,
    // camera and real cockpit materials. Do not replace either shader.
    let layers;
    const render=FlightLayers.prototype.render;
    try{
     FlightLayers.prototype.render=function(...args){layers=this;return render.apply(this,args);};
     s.setEnvironmentQuality('standard');s.changeScale('1x');
     document.querySelector('#fh-start').click();press('KeyP');await frame();await frame();
    }finally{FlightLayers.prototype.render=render;}
    if(!layers||s.mode!==0||cover.x!==0)throw Error('expected an unmasked chase view');
    const reports=[];
    for(const [id,zoom] of views){
     s.changeAircraft(id);
     if(!s.paused)press('KeyP');
     if(s.mode===0)press('KeyC');
     s.setCameraZoom(zoom);
     await frame();await frame();
     const eye=s.origin.clone().add(c.position),up=eye.clone().normalize();
     const angle=Math.acos(Math.min(1,6371000/eye.length()))+.056;
     const scan=()=>t._scan(eye,up,angle);
     for(let i=0;i<1600;i++){
      const demand=scan();if(!demand.jobs.length)break;t._terra.update(demand,scan);
     }
     t._pending=true;await frame();await frame();
     if(!s.paused||s.mode!==1||s.aircraftId!==id||!s.vehiclePresentation.cockpit.visible||cover.x<=0)
       throw Error('inactive panel for '+id);
     const {drawingBufferWidth:w,drawingBufferHeight:h}=gl,saved=cover.clone();
     const sameSample=()=>{
      layers.render(r,s.scene,c,()=>true);
      const colour=new Uint8Array(4*w*h);
      gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,colour);
      const {z:tw,w:th}=layers.target.viewport,background=new Float32Array(4*tw*th);
      try{
       r.setRenderTarget(layers.target);
       gl.readPixels(0,0,tw,th,gl.RGBA,gl.FLOAT,background);
      }finally{r.setRenderTarget(null);}
      return {colour,background};
     };
     const compare=(full,masked)=>{
      // Check exact native output across the panel and an extra four
      // pixels around its curved edge for the resolve filter and MSAA.
      // GL readback starts at the bottom left.
      const projection=c.projectionMatrix.elements;
      const dx=2/(w*projection[0]),dy=2/(h*projection[5]);
      let panelPixels=0,leaks=0,changed=0,max=0,background=0;
      if(full.background.length!==w*h*4)throw Error('expected a native-scale environment');
      for(let y=0,i=0;y<h;y++)for(let x=0;x<w;x++,i+=4){
       const u=Math.max(0,Math.abs(x+.5-w/2)-4)*dx,v=(h/2-y-.5)*dy;
       const panel=u<saved.x&&v<saved.y+4*dy&&v>saved.z+saved.w*u*u-4*dy;
       let diff=0,hdr=0;
       for(let j=i;j<i+4;j++){
        diff=Math.max(diff,Math.abs(full.colour[j]-masked.colour[j]));
        hdr=Math.max(hdr,Math.abs(full.background[j]-masked.background[j]));
       }
       if(panel){
        panelPixels++;
        if(diff)leaks++;
        if(hdr>.003)background++;
       }
       if(diff){changed++;max=Math.max(max,diff);}
      }
      return {panelPixels,background,leaks,changed,max};
     };
     try{
      cover.set(0,0,0,0);
      const full=sameSample();
      cover.copy(saved);
      const masked=sameSample(),result=compare(full,masked);
      // Repeated identical SwiftShader passes can differ by one 8-bit
      // channel level on isolated distant pixels. Record a control pair.
      const control=result.changed?compare(masked,sameSample()).changed:0;
      reports.push({id,w,h,fov:+c.fov.toFixed(2),msaa:gl.getContextAttributes().antialias,
       ...result,control,error:gl.getError(),stopped:s.aera.snapshot().stopped});
     }finally{cover.copy(saved);}
    }
    return reports;
   },views);
   console.log(JSON.stringify({site,reports}));
   assert.deepEqual(errors,[]);
   for(const report of reports){
    assert.equal(report.error,0);assert(!report.stopped);
    assert.equal(report.msaa,!!msaa);
    assert(report.background>500,'terrain control image unchanged for '+report.id);
    assert.equal(report.leaks,0,'changed pixel in or near the panel on '+report.id);
    assert(report.max<=1&&report.changed<.0002*width*height,'visible change outside panel on '+report.id);
   }
   await p.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
