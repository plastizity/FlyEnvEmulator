const {chromium}=require("playwright"),fs=require("fs"),path=require("path"),{pathToFileURL}=require("url");
const [tag="check",keys="coast,dune,cruise",file='../Planet-Flight-Offline.html']=process.argv.slice(2);
const defs={green:['archipelago',527,13.7],vale:['alpine',135,15.6],dune:["dunes",1003,16.82],wind:["archipelago",527,17.15],alpine:["alpine",135,7.18],snow:["snowpeaks",136,17.18],canyon:["canyon",248,17],fjord:["fjord",26,16.5],coast:["coast",893,17.8],ocean:["coast",21,16.02,"earthrace"],storm:["coast",893,16.65,"earthrace"],cruise:["coast",893,18.5,"hypersonic-cruiser"],dusk:["coast",1003,18.18],noon:["coast",893,12],breeze:["dunes",893,16.82],rain:["coast",64,17.6],ice:["snowpeaks",34,7.2]};
(async()=>{const browser=await chromium.launch({channel:'msedge',headless:true});
const errors=[],rows=[];
try{
 for(const key of keys.split(',')){
 const [site,weather,hour,vehicle="business"]=defs[key];
 const page=await browser.newPage({viewport:{width:1366,height:768},deviceScaleFactor:1});
 page.on('pageerror',e=>{errors.push(e.message.slice(0,420));console.log(errors.at(-1))});
 page.on('console',m=>{if(m.type()==='error'){errors.push(m.text().slice(0,1000));console.log(errors.at(-1))}});
 page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())});
 await page.goto(pathToFileURL(path.resolve(__dirname,file)).href+'?seed=893&terrainSite='+site+'&weatherSeed='+weather+'&sunHour='+hour,{waitUntil:'domcontentloaded',timeout:90000});
 await page.waitForFunction(()=>!!window.__flightSim,null,{timeout:50000});
 await page.evaluate(({vehicle,hour})=>{let s=__flightSim;if(s.aircraftId!==vehicle)s.changeAircraft(vehicle);if(!s.departure)s.setSolarHour(hour);document.querySelector('#fh-start').click()}, {vehicle,hour});
 if(key==='coast'){
  for(const phase of ['loading','developing']){
    await page.waitForTimeout(5150);
    const state=await page.evaluate(()=>({...__flightSim.terrain.stats,t:__flightSim.worldSeconds}));
    await page.screenshot({path:tag+'-coast-'+phase+'.png'});
    fs.writeFileSync(tag+'-coast-'+phase+'.json',JSON.stringify(state,null,2));
  }
 }
 await page.waitForTimeout(key==='cruise'?10700:key==='coast'?8200:18500);
 if (key!=='cruise') await page.waitForFunction(()=>__flightSim.terrain.stats.pending<9,null,{timeout:12000}).catch(()=>{});
 
 const data=await page.evaluate(()=>{const s=__flightSim,u=s.terrain.material.uniforms,p=s.particleSample;
 return {trees:s.terrain.forest?.count,tiles:s.terrain.stats.tiles,queued:s.terrain.stats.pending,peakM:s.departure?.peakM,fps:s.fps,scale:s.renderScale,t:s.worldSeconds,frame:s.aera.snapshot().submitted,stopped:s.aera.snapshot().stopped,actual:s.aircraftId,crashed:s.flight.crashed,alt:s.flight.pos.length()-6371000,dust:p.dust,wind:u.uGust?.value?.toArray(),strength:u.uSeaState.value,relief:u.uHorizon?.value?.w,clouds:s.cloudVolumes.stats.visibleCells,direction:u.uPartFlow.value.toArray().map(x=>+x.toFixed(3))}});
 rows.push({key,site,weather,hour,vehicle,...data});console.log(key,JSON.stringify(data));await page.screenshot({path:tag+'-'+key+'.png',timeout:55000});
 if(key==='dune'||key==='ocean'){
 await page.waitForTimeout(2300);await page.screenshot({path:tag+'-'+key+'2.png'});
 if(key==='dune'){await page.keyboard.press('h');await page.waitForTimeout(1700);await page.screenshot({path:tag+'-dune-off.png'});const v=await page.evaluate(()=>__flightSim.terrain.material.uniforms.uGust?.value?.toArray());if(v?.some(n=>n!==0))throw Error('Wind did not stop');}
 }
 await page.close();fs.writeFileSync(tag+'.json',JSON.stringify({rows,errors},null,2));
 if(errors.length||data.stopped||data.crashed||data.actual!==vehicle)throw Error('flight smoke failed '+key);
 }
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1})
