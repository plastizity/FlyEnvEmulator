// Measure just the native flow batch. This removes background colour from
// the width comparison and checks the clear central region of the cockpit.
const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
 const url=new URL(process.argv[2]||'http://127.0.0.1:8765/Planet-Flight-Offline.html');
 url.search=new URLSearchParams({terrainSite:'alpine',seed:893,weatherSeed:893,sunHour:16.02,renderAudit:1,msaa:0});
 const browser=await chromium.launch(process.env.CHROMIUM_PATH?
  {executablePath:process.env.CHROMIUM_PATH,args:process.env.SOFTWARE_GL?['--use-angle=swiftshader']:[]}:
  {channel:'msedge'});
 try{
  const p=await browser.newPage({viewport:{width:512,height:288}}),errors=[];
  p.on('pageerror',e=>errors.push(e.message.slice(0,400)));
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,400));});
  p.setDefaultTimeout(180000);
  await p.goto(url.href,{waitUntil:'domcontentloaded'});await p.waitForFunction(()=>window.__flightSim);
  const data=await p.evaluate(async()=>{
   const T=await import(document.querySelector('script[type=importmap]')?'@planet/three':'./vendor/three.module.min.js');
   const s=__flightSim,r=s.renderer,air=s.effectAudit.airflow;
   const key=code=>{for(const type of ['keydown','keyup'])window.dispatchEvent(new KeyboardEvent(type,{code,key:code[3].toLowerCase()}));};
   const frame=()=>new Promise(requestAnimationFrame);
   s.changeAircraft('business');document.querySelector('#fh-start').click();key('KeyP');
   const W=960,H=540,rt=new T.WebGLRenderTarget(W,H),rgba=new Uint8Array(W*H*4),out=[];
   const orig=r.getRenderTarget(),clear=r.getClearColor(new T.Color()),alpha=r.getClearAlpha();
   try{
    for(const mode of [0,1]){
     if(mode)key('KeyC');await frame();await frame();
     const actual=s.flight;
     const test={q:actual.q,pos:actual.pos,airVelocity:actual.vel.clone().normalize().multiplyScalar(air.threshold*1.35),density:actual.density,loadFactor:1};
     for(let i=0;i<120;i++)air.update(test,s.origin,1/60,mode,true);
     const phase=air.phase;
     for(const width of [1,1.85,2.7]){
      document.querySelector('[data-flowwidth="'+width+'"]').click();
      air.update(test,s.origin,0,s.mode,true);
      if(phase!==air.phase||s.mode!==mode||width!==air.material.uniforms.uWidth.value)throw Error('wrong flow state');
      r.setRenderTarget(rt);r.setClearColor(0,0);r.clear();
      r.render(air.mesh,s.camera);r.readRenderTargetPixels(rt,0,0,W,H,rgba);
      let pixels=0,center=0;
      for(let i=0;i<W*H;i++)if(rgba[4*i+3]>8){pixels++;if(Math.abs((i%W)-W/2)<.31*W)center++;}
      out.push({mode,width,pixels,center});
     }
     r.setRenderTarget(orig);r.setClearColor(clear,alpha);
    }
    return out;
   }finally{r.setRenderTarget(orig);r.setClearColor(clear,alpha);rt.dispose();}
  });
  console.log(JSON.stringify(data));assert.deepEqual(errors,[]);
  for(let mode=0;mode<2;mode++){
   const a=data.filter(row=>row.mode===mode);
   assert(a[0].pixels>0&&a[1].pixels>a[0].pixels*1.25&&a[2].pixels>a[1].pixels);
   if(mode)assert(a.every(row=>row.center===0));
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
