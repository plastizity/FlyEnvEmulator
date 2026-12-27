/* Actual offline file + real UI events. Exit nonzero for console/WebGL errors. */
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const fs=require('node:fs'),p=require('node:path'),{pathToFileURL}=require('node:url'),crypto=require('node:crypto');
const f=p.resolve(process.argv[2]||'Planet-Flight-Offline.html'),dest=p.resolve(process.argv[3]||'tests/aerostats/browser-evidence');fs.mkdirSync(dest,{recursive:true});
const errors=[],requests=[],cases={};
(async()=>{
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_EXECUTABLE,chromiumSandbox:true,args:['--enable-webgl','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-background-networking']});
try{
for(const id of ['hot-air-balloon','lz-127']){
 const page=await browser.newPage({viewport:{width:880,height:620},deviceScaleFactor:1});page.setDefaultTimeout(45000);
 page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});page.on('pageerror',e=>errors.push(e.message));
 page.on('request',r=>{if(/^https?:|^wss?:/.test(r.url()))requests.push(r.url())});
 await page.goto(pathToFileURL(f).href+'?seed=1867981682&weatherSeed=1234',{waitUntil:'load',timeout:120000});
 await page.waitForFunction(()=>!!window.__flightSim?.renderer,null,{timeout:90000});
 await page.locator('button[data-aircraft="'+id+'"]:visible').first().click();
 await page.locator('#fh-start').click();
 await page.waitForFunction(id=>{const s=window.__flightSim;return s.started&&s.aircraftId===id&&s.flight.aerostat&&s.renderer.info.render.calls>0&&s.flight.time>.02},id,{timeout:90000});
 const report=()=>page.evaluate(()=>{const s=window.__flightSim,g=s.renderer.getContext(),ext=g.getExtension('WEBGL_debug_renderer_info'),f=s.flight;return {mode:s.mode,started:s.started,aircraft:s.aircraftId,model:s.visuals.plane.name,exteriorVisible:s.visuals.plane.visible,xyz:s.camera.position.toArray(),physicsTime:f.time,speed:f.airspeed,alt:f.altitude,throttle:f.throttle,glError:g.getError(),webgl:g.getParameter(g.VERSION),renderer:g.getParameter(ext?ext.UNMASKED_RENDERER_WEBGL:g.RENDERER),HUD:document.querySelector('#fh-command-label').textContent}});
 cases[id]=[await report()];await page.screenshot({path:p.join(dest,id+'-chase.png'),timeout:90000});
 for(const mode of [1,2]){
  await page.keyboard.press('c');await page.waitForFunction(m=>window.__flightSim.mode===m&&window.__flightSim.visuals.lastMode===m,mode,{timeout:90000});
  cases[id].push(await report());
 }
 await page.keyboard.down('Shift');const t=await page.evaluate(()=>window.__flightSim.flight.time);
 await page.waitForFunction(start=>window.__flightSim.flight.time>start+.08,t,{timeout:90000});await page.keyboard.up('Shift');
 cases[id].push(await report());if(cases[id][3].throttle<=cases[id][0].throttle)throw Error('No live throttle command: '+id);
 await page.evaluate(()=>window.__flightSim.changeAircraft('trainer'));await page.waitForFunction(()=>window.__flightSim.aircraftId==='trainer'&&!window.__flightSim.flight.aerostat&&window.__flightSim.renderer.info.render.calls>0);
 cases[id].push(await report());await page.close();console.log('checked',id);
}
const result={method:'Exact unmodified offline HTML via file://; actual desktop Chrome WebGL2 / software GPU; two hangar selections and Starts, keyboard view keys & throttle, followed by civilian trainer swap. Not actual desktop hardware or mobile.',htmlSHA256:crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex'),browserVersion:await browser.version(),errors,requests,cases};
fs.writeFileSync(p.join(dest,'browser.json'),JSON.stringify(result,null,2));if(errors.length||requests.length||Object.values(cases).flat().some(c=>c.glError||!c.exteriorVisible))throw Error('Browser validation failed: '+JSON.stringify(errors));
}finally{await browser.close()}
})().catch(e=>{fs.writeFileSync(p.join(dest,'browser-error.json'),JSON.stringify({e:String(e),errors,requests,cases},null,2));console.error(e);process.exitCode=1});
