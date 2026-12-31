// Each run uses a fresh Chromium process and an empty browser cache.
// Accepts the local dev server or a file:/// URL. START_NOW=1 clicks
// the first enabled launch button. READBACK=1 also waits for its GPU draw.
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
  if(process.env.DISABLE_DECOMPRESSION)await page.addInitScript(()=>{window.DecompressionStream=undefined});
  await page.addInitScript(({startNow,readback})=>{
   const marks=window.startupResults={};
   const stamp=k=>{marks[k]??=Math.round(performance.now())};
   const proto=WebGL2RenderingContext.prototype,link=proto.linkProgram,source=proto.shaderSource;
   let links=0,terrainShaders=0;
   proto.shaderSource=function(shader,text){
    if(text.includes('SHADER_NAME Meridian / terrain')&&text.includes('gl_FragColor'))terrainShaders++;
    return source.apply(this,arguments);
   };
   proto.linkProgram=function(){links++;stamp('firstLinkMs');return link.apply(this,arguments)};
   document.addEventListener('DOMContentLoaded',()=>stamp('domMs'));
   new MutationObserver(()=>{
    const canvas=document.querySelector('#flight-view');
    if(canvas?.getAttribute('aria-busy')==='true')stamp('busyMs');
    const start=document.getElementById('fh-start');
    if(start&&!start.disabled&&marks.menuMs===undefined){
     stamp('menuMs');
     if(startNow)setTimeout(()=>{stamp('clickMs');start.click()},0);
    }
   }).observe(document,{subtree:true,childList:true,attributes:true,attributeFilter:['aria-busy','disabled']});
   const tick=()=>{
    const s=window.__flightSim;
    if(s){
     stamp('readyMs');
     if(s.aera.snapshot().submitted>0){
      stamp('firstFrameMs');marks.linksAtFirstFrame??=links;
      marks.terrainShadersAtFirstFrame??=terrainShaders;
      if(startNow&&s.started&&s.worldSeconds>0)stamp('movingMs');
      if(readback&&(!startNow||marks.movingMs)&&!marks.readbackMs){
       const gl=document.getElementById('flight-view').getContext('webgl2');
       gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4));
       stamp('readbackMs');
      }
      if(s.aera.snapshot().submitted>=2&&(!startNow||marks.movingMs)){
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
  },{startNow:!!process.env.START_NOW,readback:!!process.env.READBACK});
  await page.goto(target.href,{waitUntil:'domcontentloaded',timeout:120000});
  await page.waitForFunction(()=>window.startupResults.nextFrameMs||document.querySelector('#unsupported')?.offsetHeight,null,{timeout:120000});
  const result=await page.evaluate(()=>window.startupResults);
  assert.deepEqual(errors,[]);assert(result.menuMs>0&&result.firstFrameMs>0&&!result.stopped&&!result.busy&&result.tiles>0);
  if(process.env.START_NOW)assert(result.movingMs>=result.clickMs&&result.clickMs>=result.menuMs);
  if(process.env.READBACK)assert(result.readbackMs>=result.firstFrameMs);
  console.log(JSON.stringify({site,width:+width,...result}));
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
