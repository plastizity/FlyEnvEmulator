// Each run uses a fresh Chromium process and an empty browser cache.
// Run against a local dev server or the standalone page served over HTTP.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const [url='http://127.0.0.1:8765/',site='redwood',width='640']=process.argv.slice(2);
const target=new URL(url);
for(const [k,v] of Object.entries({seed:893,weatherSeed:893,terrainSite:site,sunHour:14.7,msaa:0}))target.searchParams.set(k,v);
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:process.env.SOFTWARE_GL?['--use-angle=swiftshader']:[]});
 try{
  const page=await browser.newPage({viewport:{width:+width,height:Math.round(+width*9/16)},deviceScaleFactor:1});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message.slice(0,320)));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,320))});
  if(process.env.DISABLE_WORKERS)await page.addInitScript(()=>{window.Worker=undefined});
  await page.addInitScript(()=>{
   const marks=window.startupResults={};
   const stamp=k=>{marks[k]??=Math.round(performance.now())};
   const proto=WebGL2RenderingContext.prototype,link=proto.linkProgram;
   let links=0;
   proto.linkProgram=function(){links++;stamp('firstLinkMs');return link.apply(this,arguments)};
   document.addEventListener('DOMContentLoaded',()=>stamp('domMs'));
   new MutationObserver(()=>{
    const canvas=document.querySelector('#flight-view');
    if(canvas?.getAttribute('aria-busy')==='true')stamp('busyMs');
    const start=document.getElementById('fh-start');
    if(start&&!start.disabled)stamp('menuMs');
   }).observe(document,{subtree:true,childList:true,attributes:true,attributeFilter:['aria-busy','disabled']});
   const tick=()=>{
    const s=window.__flightSim;
    if(s){
     stamp('readyMs');
     if(s.aera.snapshot().submitted>0){
      stamp('firstFrameMs');marks.linksAtFirstFrame??=links;
      if(s.aera.snapshot().submitted>=2){
       stamp('nextFrameMs');marks.links=links;
       marks.atlas=s.cloudVolumes.stats.atlasSource;marks.tiles=s.terrain.stats.tiles;
       marks.stopped=s.aera.snapshot().stopped;
       marks.busy=document.getElementById('flight-view').getAttribute('aria-busy')==='true';
       return;
      }
     }
    }
    requestAnimationFrame(tick);
   };
   requestAnimationFrame(tick);
  });
  await page.goto(target.href,{waitUntil:'domcontentloaded',timeout:120000});
  await page.waitForFunction(()=>window.startupResults.nextFrameMs||document.querySelector('#unsupported')?.offsetHeight,null,{timeout:120000});
  const result=await page.evaluate(()=>window.startupResults);
  assert.deepEqual(errors,[]);assert(result.menuMs>0&&result.firstFrameMs>0&&!result.stopped&&!result.busy&&result.tiles>0);
  console.log(JSON.stringify({site,width:+width,...result}));
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
