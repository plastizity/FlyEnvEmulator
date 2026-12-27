// Use the real MERIDIAN renderer with a fixed paused camera over the same site.
// Only the probe altitude is changed, on a diagnostic page. No flight is saved.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url');
const [tag='cloud',site='coast',wx='893',levels='640,1350,1750,2310,5100,5900,11400',hour='16.02']=process.argv.slice(2);
const url=pathToFileURL(process.env.MERIDIAN_HTML?path.resolve(process.env.MERIDIAN_HTML):path.resolve(__dirname,'../Planet-Flight-Offline.html')).href;
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
 const page=await browser.newPage({viewport:{width:1080,height:608}});
 const shots=[],errors=[];
 page.on('pageerror',e=>{console.log('error',e.message.slice(0,140));errors.push(e.message.slice(0,130))});
 page.on('console',m=>{if(m.type()==='error'){console.log('error',m.text().slice(-670));errors.push(m.text().slice(-540))}});
 page.setDefaultTimeout(120000);
 await page.goto(url+'?seed=893&weatherSeed='+wx+'&terrainSite='+site+'&sunHour='+hour,{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>window.__flightSim);
 await page.evaluate(()=>{
  const s=__flightSim;s.setEnvironmentQuality('standard');s.changeScale('locked');
  document.querySelector('#fh-start').click();window.dispatchEvent(new KeyboardEvent('keydown',{key:'p',code:'KeyP'}));
  document.querySelector('#fh-shell').style.visibility='hidden';
  window.probeLocation=s.flight.pos.clone().normalize();
 });
 for(const m of levels.split(',').map(Number)){
  const n=await page.evaluate(h=>{
   const s=__flightSim;
   s.flight.pos.copy(window.probeLocation).multiplyScalar(6371000+h);return s.aera.snapshot().submitted;
  },m);
  await page.waitForFunction(a=>__flightSim.aera.snapshot().submitted>a+15||__flightSim.aera.snapshot().stopped,n);
  const state=await page.evaluate(()=>{
    const s=__flightSim,d=s.globalCloudDisplay;
    return {paused:s.paused,camera:s.camera.position.clone().add(s.origin).length()-6371000,clock:s.worldSeconds,submitted:s.aera.snapshot().submitted,stopped:s.aera.snapshot().stopped,
     layers:[d.low,d.middle,d.high].map(k=>[k.geometry.drawRange.count,k.visible,k.material.uniforms.uDeckDetail.value]),local:s.cloudVolumes.stats.visibleCells,
     cap:s.cloudVolumes.stats.maxCells,immersion:s.atmosphereLook?.immersion,
     crests:s.cloudVolumes.describeCenters().filter(c=>c.anchor==='regional-crest').map(c=>({id:c.id,base:c.base,top:c.top}))};
  });
  console.log(tag,m,Math.round(state.camera),state.local,state.layers[0][0]);
  assert(state.paused&&!state.stopped&&Math.abs(state.camera-m)<150);
  assert(state.local<=state.cap&&state.crests.every(c=>c.base<c.top));
  await page.screenshot({path:tag+'-'+m+'.png',timeout:100000});shots.push({m,state});
  if(errors.length)break;
 }
 fs.writeFileSync(tag+'.json',JSON.stringify({site,wx,hour,shots,errors},null,2));
 assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(e=>{console.error(String(e.stack||e).slice(0,530));process.exitCode=1});
