const {chromium}=require('playwright'),fs=require('fs'),path=require('path'),{pathToFileURL}=require('url'),assert=require('node:assert/strict');
const html=path.resolve(process.argv[2]||path.join(__dirname,'..','Planet-Flight-Offline.html')),gallery=path.resolve(__dirname,'..','review-aera-09','index.html');
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
 const page=await browser.newPage({viewport:{width:1366,height:768}}),errors=[];
 page.setDefaultTimeout(90000);
 page.on('pageerror',e=>errors.push(e.message.slice(0,230)));
 page.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text().slice(0,190))});
 page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url().slice(0,100))});
 await page.goto(pathToFileURL(gallery).href);
 const test=await page.evaluate(async()=>{
  const urls=new Set(),old=document.querySelector('#old'),fresh=document.querySelector('#fresh');
  const check=async im=>{await im.decode();if(!im.naturalWidth)throw Error('missing: '+im.src);urls.add(im.getAttribute('src'))};
  for(const b of document.querySelectorAll('#clouds button')){
    b.click();
    await new Promise(resolve=>setTimeout(resolve,60));
    if(b.getAttribute('aria-pressed')!=='true')throw Error('wrong selection');
    await check(old);await check(fresh);
  }
  for(const im of document.querySelectorAll('section img'))await check(im);
  for(const b of document.querySelectorAll('[data-cut]')){
   b.click();if(document.querySelector('#split').value!==b.dataset.cut)throw Error('bad divider');
  }
  document.querySelector('[data-cut="50"]').click();
  return Array.from(urls);
 });
 assert.equal(test.length,27);
 await page.setViewportSize({width:390,height:844});
 assert.ok(await page.evaluate(()=>document.body.scrollWidth<=innerWidth));
 await page.screenshot({path:'gallery-portrait.png'});
 await page.setViewportSize({width:1366,height:768});
 await page.screenshot({path:'gallery.png'});
 const bounds=await page.locator('#split').boundingBox();
 await page.mouse.click(bounds.x+.74*bounds.width,bounds.y+bounds.height/2);
 const divider=Number(await page.locator('#split').inputValue());
 assert.ok(divider>67&&divider<80);
await page.goto(pathToFileURL(html).href);
 await page.waitForFunction(()=>!!window.__flightSim);
 const sample=async()=>page.evaluate(()=>{const s=window.__flightSim;return {...s.departure,actual:s.flight.pos.length()-6371000}});
 const starts=[await sample()];
 await page.screenshot({path:'start-random.png'});
 await page.reload();await page.waitForFunction(()=>!!window.__flightSim);starts.push(await sample());
 const [a,b]=starts;
 assert(a.randomized&&b.randomized&&a.altitudeMSL===a.peakM+100&&b.altitudeMSL===b.peakM+100);
 assert(a.lat!==b.lat||a.lon!==b.lon);
 assert(Math.abs(b.actual-b.altitudeMSL)<.001);
 await page.locator('#fh-start').click();
 await page.waitForFunction(()=>window.__flightSim.started&&__flightSim.aera.snapshot().submitted>60);
 await page.keyboard.press('r');
 assert.deepEqual(await page.evaluate(()=>__flightSim.departure),((({actual,...s})=>s)(b)));
 const info=await page.evaluate(()=>{const s=__flightSim,gl=document.querySelector('#flight-view').getContext('webgl2');return{browser:navigator.userAgent,gpu:gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL),aa:gl.getContextAttributes().antialias,aircraft:s.aircraftId,stopped:s.aera.snapshot().stopped,mode:s.qualityBudget.mode}});
 assert.ok(!info.stopped&&info.mode==='auto');
 await page.goto(pathToFileURL(html).href+'?terrainSite=coast&weatherSeed=893&cloudAccel=column2');
 await page.waitForFunction(()=>window.__flightSim?.aera.snapshot().submitted>12);
 info.column2=await page.evaluate(()=>__flightSim.cloudVolumes.acceleration);
 info.starts=starts;assert.deepEqual(errors,[]);
 console.log(info,test.length,'gallery images');
 fs.writeFileSync('launch.json',JSON.stringify({info,test,errors},null,2)+'\n');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
