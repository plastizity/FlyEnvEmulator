const {chromium}=require('playwright'),fs=require('fs'),path=require('path'),{pathToFileURL}=require('url'),assert=require('node:assert/strict');
const html=path.resolve(process.argv[2]||path.join(__dirname,'..','Planet-Flight-Offline.html')),gallery=path.resolve(__dirname,'..','review-aera-08','index.html');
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
  const urls=new Set(),im=document.getElementById('frame');
  const snap=async()=>{await im.decode();if(!im.naturalWidth)throw Error('missing: '+im.src);urls.add(im.getAttribute('src'))};
  for(const button of document.querySelectorAll('#views button')){
    button.click();await snap();
    if(!document.getElementById('compare').hidden){
      document.getElementById('old').click();await snap();
      document.getElementById('now').click();await snap();
    }
  }
  return [...urls];
 });
 assert.equal(test.length,14);
 await page.setViewportSize({width:390,height:844});
 assert.ok(await page.evaluate(()=>document.body.scrollWidth<=innerWidth));
 await page.setViewportSize({width:1366,height:768});
 await page.screenshot({path:'gallery-portrait.png'});await page.goto(pathToFileURL(html).href);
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
 await page.reload();await page.waitForFunction(()=>!!window.__flightSim);
 await page.locator('[data-random-start]').evaluate(el=>el.closest('details').open=true);
 await Promise.all([page.waitForNavigation({waitUntil:'domcontentloaded'}),page.locator('[data-terrainsite="archipelago"]').click()]);
 await page.waitForFunction(()=>!!window.__flightSim&&__flightSim.departure.id==='archipelago');
 const choice=await sample();assert(!choice.randomized);assert(!page.url().includes('pickOnce'));
 starts.push(choice);
 await page.locator('[data-random-start]').evaluate(el=>el.closest('details').open=true);
 await Promise.all([page.waitForNavigation({waitUntil:'domcontentloaded'}),page.locator('[data-random-start]').click()]);
 await page.waitForFunction(()=>!!window.__flightSim&&__flightSim.departure.randomized);
 starts.push(await sample());
 info.starts=starts;assert.deepEqual(errors,[]);
 console.log(info,test.length,'gallery images');
 fs.writeFileSync('launch.json',JSON.stringify({info,test,errors},null,2)+'\n');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
