// Requires Playwright and Microsoft Edge on the test host. Run from a
// scratch directory, which receives the .json record and PNG captures.
const {chromium}=require('playwright'),fs=require('fs'),path=require('path'),{pathToFileURL}=require('url')
const [ver='a11',which='desktop',seed='893',scenes='business,hypersonic-cruiser',tag='run',warm='10',duration='12',extra='terrainSite=coast']=process.argv.slice(2)
const f=process.env.MERIDIAN_HTML?path.resolve(process.env.MERIDIAN_HTML):path.resolve(__dirname,'..','Planet-Flight-Offline.html')
// Optional test-only initial MSL. The flight runs freely after placement.
const probeM=process.argv[10]===undefined?null:Number(process.argv[10])
if(probeM!==null&&(!Number.isFinite(probeM)||probeM<0))throw Error('Invalid probe altitude')
const mobile=which.startsWith('mobile'), dims=mobile?{width:844,height:390}:{width:1366,height:768}
const id=[tag,ver,which,seed].join('-')
const display=(n)=>Math.round(n*100)/100
;(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true})
 try {
 const page=await browser.newPage({viewport:dims,deviceScaleFactor:mobile?3:1,isMobile:mobile,hasTouch:mobile})
 page.setDefaultTimeout(180000)
 const errors=[]
 page.on('pageerror',e=>{errors.push(e.message.slice(0,260));console.log('failure',errors.at(-1))})
 page.on('console',m=>{if(m.type()==='error'){errors.push(m.text().slice(0,320));console.log(errors.at(-1))}})
 page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push('internet!')})
 const start=Date.now()
 await page.goto(pathToFileURL(f).href+'?seed=893&weatherSeed='+seed+'&'+extra,{waitUntil:'domcontentloaded'})
 await page.waitForFunction(()=>!!window.__flightSim||document.querySelector('#unsupported')?.style.display==='grid')
 console.log('ready ms',Date.now()-start, await page.evaluate(()=>{
 const s=window.__flightSim;if(!s)throw new Error(document.querySelector('#unsupported-reason').textContent)
 const gl=document.querySelector('#flight-view').getContext('webgl2')
 const d=gl?.getExtension('WEBGL_debug_renderer_info')
 return [gl?.getParameter(d?.UNMASKED_RENDERER_WEBGL),s.device.classification,s.renderScale,s.environmentQuality]
 }))
 const hw=await page.evaluate(()=>{const gl=document.querySelector('#flight-view').getContext('webgl2');return {agent:navigator.userAgent,device:gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL),aa:gl.getContextAttributes().antialias}})
 const out={id,dims,mobile,hw,probeM,warm:Number(warm),duration:Number(duration),extra,errors,scenes:[]}
 for(const name of scenes.split(',')){
 const stamp=id+'-'+name
 if(name.startsWith('quality'))await page.evaluate(n=>__flightSim.setEnvironmentQuality(n.slice(7)),name)
 else if(name==='off'||name==='on')await page.keyboard.press('h')
 else await page.evaluate(([x,height])=>{
   const s=__flightSim
   if(s.aircraftId!==x)s.changeAircraft(x)
   if(!s.started)document.querySelector('#fh-start').click()
   if(height!==null)s.flight.pos.setLength(6371000+height)
 },[name,probeM])
 
 await page.waitForTimeout(1000*+warm)
 const batch=await page.evaluate(async ms=>{
 const s=__flightSim
 const frames=[],timeline=[]
 const r=s.renderPipeline
 const begin=performance.now(),initial=s.aera.snapshot().submitted
 let last,cur=0
 await new Promise(ok=>{
 function count(t){
 const now=performance.now()
 if(last!==undefined)frames.push(now-last)
 last=now
 if(now-begin>=cur){timeline.push([Math.round(now-begin),s.renderScale,s.fps,s.cloudVolumes.stats.visibleCells,r.readRenderInfo().calls,s.qualityBudget,s.vehicleLODStats?.level,s.vehicleLODStats?.triangles,s.vehicleLODStats?.projectedPx]);cur+=1000}
 if(now-begin<ms)requestAnimationFrame(count);else ok()
 }
 requestAnimationFrame(count)
 })
 const a=s.aera.snapshot()
 return {ms:performance.now()-begin,submitted:a.submitted-initial,stopped:a.stopped,frames,timeline,scale:s.renderScale,quality:s.environmentQuality,speed:s.flight.speed,endM:s.flight.pos.length()-6371000,crashed:s.flight.crashed,paused:s.paused,started:s.started,aircraftId:s.aircraftId,device:s.device.classification,mode:s.activeInput,departure:s.departure,forest:s.terrain.forest.count,plants:{...s.terrain.forest.plants},lod:{...s.vehicleLODStats},layers:r.snapshot().layers,terrain:s.terrain.stats,worker:s.terrain.getTerraStats().worker,info:r.readRenderInfo(),perf:r.perfSnapshot(),clouds:s.cloudVolumes.stats,extent:r.extent(),budget:s.qualityBudget??s.renderBudget}
 },duration*1000)
 let frames=batch.frames.slice().sort((a,b)=>a-b)
 const q=p=>display(frames[Math.floor(frames.length*p)])
 const summary={name,worker:batch.worker,lod:batch.lod,layers:batch.layers,actual:batch.aircraftId,started:batch.started,stopped:batch.stopped,frames:batch.submitted,fps:display(batch.submitted*1000/batch.ms),med:q(.5),p95:q(.95),over50:frames.filter(t=>t>50).length,scale:batch.scale,clouds:batch.clouds.visibleCells,plants:batch.plants,info:batch.info.render||batch.info,extent:batch.extent,profile:batch.perf.frames?batch.perf:undefined,budget:batch.budget}
 console.log(stamp,summary.fps,summary.med,summary.p95,summary.over50,summary.scale,summary.lod?.level,summary.lod?.triangles,summary.lod?.projectedPx,summary.info.calls,summary.layers?.environmentWidth)
 out.scenes.push({summary,batch})
 fs.writeFileSync(id+'.json',JSON.stringify(out,null,2))
 await page.screenshot({path:stamp+'.png',scale:'css',timeout:60000})
 if(batch.stopped||batch.crashed||!batch.started||batch.aircraftId!==name||errors.length){process.exitCode=1;break}
 }
 }finally{await browser.close()}
})().catch(e=>{console.log(String(e).slice(0,850));process.exitCode=1})
