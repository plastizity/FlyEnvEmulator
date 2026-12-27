const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url');
const [list='falls,delta,reef',tag='water',seed='893',wx='893']=process.argv.slice(2);
const url=pathToFileURL(path.resolve(__dirname,'../Planet-Flight-Offline.html')).href;
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
 for(const site of list.split(',')){
 const page=await browser.newPage({viewport:{width:1366,height:768}});const errors=[];page.setDefaultTimeout(150000);
 page.on('pageerror',e=>{console.log('err',e.message.slice(0,230));errors.push(e.message.slice(0,260))});
 page.on('console',m=>{if(m.type()==='error'){console.log('console',m.text().slice(-700));errors.push(m.text().slice(-620))}});
 page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push('external request')});
 const name=tag+'-'+site;
 await page.goto(url+'?seed='+seed+'&terrainSite='+site+'&weatherSeed='+wx+'&sunHour=15.1&terraWorker=1',{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>!!window.__flightSim);
 await page.evaluate(()=>{const s=__flightSim;s.setEnvironmentQuality('standard');s.changeScale('locked')});
 await page.waitForFunction(()=>__flightSim.terrain.stats.pending===0||__flightSim.aera.snapshot().stopped,null,{timeout:70000}).catch(()=>null);
 await page.waitForTimeout(900);
 console.log(await page.evaluate(()=>{const t=__flightSim.terrain;return [t.frame,t.stats,t.getTerraStats().worker?.state, __flightSim.aera.snapshot().stopped]}));
 if(site===list.split(',')[0])await page.screenshot({path:name+'-intro.png'});
 await page.evaluate(()=>{document.getElementById('fh-start').click();window.dispatchEvent(new KeyboardEvent('keydown',{key:'p',code:'KeyP'}));document.getElementById('fh-shell').style.visibility='hidden'});
 await page.waitForTimeout(1200);
 const info=await page.evaluate(()=>{
 const s=__flightSim,t=s.terrain,r=t.getTerraStats();
 return {site:s.departure,worker:r.worker,errors:r.counters.faults,stopped:s.aera.snapshot().stopped,tiles:t.stats,waterfall:t.rivers?.sheet?.visible??false,plants:t.forest?.plants,clock:s.worldSeconds,force:t.material.uniforms.uCatchment.value};
 });
 console.log(name,info.tiles.tiles,info.worker?.state,info.waterfall,info.errors);
 await page.screenshot({path:name+'.png'});fs.writeFileSync(name+'.json',JSON.stringify({info,errors},null,2));
 assert(!info.stopped&&!info.errors&&info.site.id===site);assert.deepEqual(errors,[]);assert.equal(info.worker.state,'ready');
 await page.close();
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(String(e.stack||e).slice(0,620));process.exitCode=1});
