// Draw both the trimmed and complete terrain from the same simulation sample.
// Exercise two very different altitudes and viewing frusta at native scale.
const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
 const base=process.argv[2]||'http://127.0.0.1:8765/Planet-Flight-Offline.html';
 const browser=await chromium.launch(process.env.CHROMIUM_PATH?
  {executablePath:process.env.CHROMIUM_PATH,args:process.env.SOFTWARE_GL?['--use-angle=swiftshader']:[]}:
  {channel:'msedge'});
 try{
  for(const site of ['alpine','coast']){
   const errors=[],page=await browser.newPage({viewport:{width:512,height:288}});
   page.on('pageerror',e=>errors.push(e.message.slice(0,500)));
   page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,500));});
   page.setDefaultTimeout(200000);
   const url=new URL(base);
   url.search=new URLSearchParams({seed:893,weatherSeed:893,sunHour:16.02,terrainSite:site,renderAudit:1,terraWorker:0,msaa:0});
   await page.goto(url.href,{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>window.__flightSim);
   const result=await page.evaluate(async site=>{
    const T=await import(document.querySelector('script[type=importmap]')?'@planet/three':'./vendor/three.module.min.js');
    const s=__flightSim,r=s.renderer,t=s.terrain,c=s.camera,frame=()=>new Promise(requestAnimationFrame);
    const press=code=>{for(const type of ['keydown','keyup'])window.dispatchEvent(new KeyboardEvent(type,{code,key:code[3].toLowerCase()}));};
    s.changeScale('1x');s.setEnvironmentQuality('standard');
    document.querySelector('#fh-start').click();press('KeyP');if(site==='alpine')press('KeyC');
    await frame();await frame();
    const eye=s.origin.clone().add(c.position),up=eye.clone().normalize();
    const angle=Math.acos(Math.min(1,6371000/eye.length()))+.056,scan=()=>t._scan(eye,up,angle);
    for(let i=0;i<1600;i++){
      const demand=scan();if(!demand.jobs.length)break;t._terra.update(demand,scan);
    }
    t._pending=true;await frame();await frame();
    const W=512,H=288,rt=new T.WebGLRenderTarget(W,H);
    const orig=r.getRenderTarget(),clear=r.getClearColor(new T.Color()),alpha=r.getClearAlpha();
    const render=()=>{
     const pixels=new Uint8Array(W*H*4);
     r.setRenderTarget(rt);r.setClearColor(0,0);r.clear();r.render(t.group,c);
     r.readRenderTargetPixels(rt,0,0,W,H,pixels);return pixels;
    };
    const saved=[];
    try{
     const trimmed=render();
     for(const q of t.active){
      const g=q.g;
      saved.push([q,g.index.array,g.drawRange.count,q.mesh.visible]);
      g.index.array=q.surface.array;g.index.needsUpdate=true;g.setDrawRange(0,q.surface.count);
      q.mesh.visible=true;
     }
     const full=render();
     let diff=0,maximum=0,occupied=0;
     for(let i=0;i<full.length;i++){
      if(i%4===3&&full[i])occupied++;
      const change=Math.abs(full[i]-trimmed[i]);
      if(change)diff++;maximum=Math.max(change,maximum);
     }
     return {site,mode:s.mode,occupied,maximum,diff,removed:t.stats.trimmed,hidden:t.stats.occluded,
       pending:t.stats.pending,error:r.getContext().getError()};
    }finally{
     for(const [q,src,count,visible] of saved){
      q.mesh.visible=visible;q.g.index.array=src;q.g.index.needsUpdate=true;q.g.setDrawRange(0,count);
     }
     r.setRenderTarget(orig);r.setClearColor(clear,alpha);rt.dispose();
    }
   },site);
   console.log(JSON.stringify(result));
   assert.deepEqual(errors,[]);assert(result.occupied>1000&&result.removed>0);
   assert.equal(result.pending,0);assert.equal(result.error,0);assert(result.maximum<=1);
   await page.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
