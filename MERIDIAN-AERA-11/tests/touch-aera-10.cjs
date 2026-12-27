const {chromium}=require('playwright'),fs=require('fs'),path=require('path'),{pathToFileURL}=require('url');
const mobile=process.argv[2]==='mobile',tag=process.argv[3]??'qa';
const file=path.resolve(__dirname,'..','Planet-Flight-Offline.html');
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
 const page=await browser.newPage({viewport:mobile?{width:844,height:390}:{width:1366,height:768},hasTouch:mobile,isMobile:mobile,deviceScaleFactor:mobile?3:1});
 page.setDefaultTimeout(180000);
 const client=await page.context().newCDPSession(page);
 const results=[],errors=[];
 function log(x){results.push(x);console.log(JSON.stringify(x).slice(0,490));fs.writeFileSync(tag+'.json',JSON.stringify({results,errors},null,2))}
 page.on('console',m=>{if(m.type()==='error'){errors.push(m.text().slice(0,560));console.log(errors.at(-1))}});
 page.on('pageerror',e=>{errors.push(e.message.slice(0,200));console.log(errors.at(-1))});
 await page.addInitScript(()=>{
 const proto=WebGL2RenderingContext.prototype;
 const sources=new WeakMap(),shaderLabels=new WeakMap();window.warmupLog=[];
 const assign=proto.shaderSource;proto.shaderSource=function(sh,txt){sources.set(sh,txt);return assign.apply(this,arguments)};
 const attach=proto.attachShader;
 proto.attachShader=function(program,sh){const txt=sources.get(sh)||'';const label=[txt.match(/#define SHADER_NAME (.*)/)?.[1],txt.length,txt.includes('meridianPrepareShadow')?'Terra':txt.includes('uMidEyeHeight')?'Mid':txt.includes('uAerialEyeHeight')?'Deck':txt.includes('uMistGain')?'Local':txt.includes('uSkySamples')?'Sky':''].join('-');shaderLabels.set(program,(shaderLabels.get(program)||'')+' '+label);return attach.apply(this,arguments)};
 for(const k of ['getProgramInfoLog','getShaderInfoLog','getProgramParameter','getUniformLocation','useProgram','getActiveUniform','linkProgram']){
 const func=proto[k];proto[k]=function(p){const t=performance.now();const result=func.apply(this,arguments);const diff=performance.now()-t;if(diff>10)window.warmupLog.push([Math.round(diff),k,shaderLabels.get(p)]);return result}
 }
 });
 const begin=Date.now();
 if(false){await client.send("Profiler.enable");await client.send("Profiler.setSamplingInterval",{interval:5000});await client.send("Profiler.start")}
 await page.goto(pathToFileURL(file).href+'?seed=893&weatherSeed=893&terrainSite=coast',{waitUntil:'domcontentloaded',timeout:150000});
 await page.waitForFunction(()=>!!window.__flightSim||document.querySelector('#unsupported')?.style.display==='grid',undefined,{timeout:160000});
 log({ready:Date.now()-begin});
 if(false){
 const {profile}=await client.send("Profiler.stop");await client.send('Profiler.disable');
 const groups={},byId={};
 for(const n of profile.nodes)byId[n.id]=n;
 const top=(n)=>{let c=n.hitCount||0;for(const kid of n.children||[])c+=top(byId[kid]);n.total=c;return c};
 top(profile.nodes[0]);
 const hot=profile.nodes.filter(n=>n.callFrame.functionName).sort((a,b)=>b.total-a.total).slice(0,18).map(n=>[n.callFrame.functionName,n.total,n.hitCount]);
 log(hot)}
 const wait=n=>page.waitForTimeout(n);
 const shot=async name=>{await page.screenshot({path:tag+'-'+name+'.png',scale:'css',timeout:60000})};
 const snap=async label=>log(await page.evaluate(label=>{const s=window.__flightSim,f=s.flight;
  const r=document.getElementById('fh-joystick').getBoundingClientRect();
  return {label,scale:s.renderScale,extent:s.renderPipeline.extent(),layered:!!s.renderPipeline.snapshot().layers,modelLod:s.vehicleLODStats?.level,mode:s.mode,device:s.device.classification,input:s.activeInput,t:s.worldSeconds,submitted:s.aera.snapshot().submitted,stopped:s.aera.snapshot().stopped,level:s.qualityBudget?.level,fps:s.fps,aircraft:s.aircraftId,height:(f.pos.length()-6371000)/1000,power:f.throttle,roll:f.bank,rate:f.climbMps,paused:s.paused,controls:s.controls().roll,joy:[r.x,r.y,r.width],layout:s.viewport.touchLayout,dims:[innerWidth,innerHeight],solar:document.querySelector('#fh-solar-local')?.textContent,decor:s.scenicPresentation.snapshot()}},label));
 await page.waitForSelector('#fh-start',{state:'visible'});
 await shot('intro');
 if(mobile)await page.locator('#fh-start').tap();else await page.locator('#fh-start').click();
 await wait(8300);
 log(await page.evaluate(()=>window.warmupLog));await snap('start');await shot('start');
 if(mobile){
 const rect=await page.locator('#fh-joystick').boundingBox();
 if(rect){
 const touch=async(type,x,y)=>client.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x,y}]});
 await touch('touchStart',rect.x+.5*rect.width,rect.y+.5*rect.height);
 await touch('touchMove',rect.x+.85*rect.width,rect.y+.48*rect.height);
 await wait(370);await snap('stick');await touch('touchEnd');await wait(340);await snap('released');}
 if(await page.evaluate(()=>!!document.fullscreenElement))await page.evaluate(()=>document.exitFullscreen());
 await page.setViewportSize({width:390,height:844});await wait(1250);await snap('portrait');await shot('portrait');
 await page.setViewportSize({width:740,height:350});await wait(1250);await snap('rotated');
 }else{
 for(const hour of [6,12,18.25,22]){
 await page.evaluate(h=>document.querySelector('[data-solar-hour="'+h+'"]').click(),hour);await wait(830);await snap('light-'+hour);await shot('light-'+hour)}
 }
 await page.evaluate(()=>{const s=__flightSim;s.setSolarHour(18.68);s.changeAircraft('hypersonic-cruiser')});
 await wait(3900);await snap('cruiser');await shot('cruise');
 if(mobile){
 const button=page.locator('[data-key="ShiftLeft"]:visible').first();if(await button.count()){const box=await button.boundingBox();await client.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:box.x+22,y:box.y+18}]});await wait(1050);await client.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await snap('accelerated');await shot('power')}
 }else{
 await page.keyboard.down('Shift');await page.keyboard.down('ArrowRight');await wait(1550);
 await snap('roll');await page.keyboard.press('p');await shot('roll');await page.keyboard.press('p');await page.keyboard.up('ArrowRight');await page.keyboard.up('Shift');
 await page.keyboard.down('ArrowUp');await wait(1350);await snap('up');await shot('ascend');await page.keyboard.up('ArrowUp');
 await page.keyboard.press('p');await wait(550);await snap('paused1');await wait(520);await snap('paused2');await page.keyboard.press('p');
 for(let i=0;i<3;i++){await page.keyboard.press('c');await wait(385);await snap('camera'+i);if(i===1)await shot('orbit')}
 }
 await page.evaluate(()=>__flightSim.changeAircraft('business'));await wait(920);await snap('back');await shot('back');
 if(mobile){
   const frames=results.filter(q=>q.label),step=k=>frames.find(r=>r.label===k);
   if(!frames.length||frames.some(q=>q.stopped||!q.submitted||!(q.extent.widthPx>0)))throw Error('Touch render stalled');
   if(!(step('stick')?.controls>.5)||step('released')?.controls!==0||
      !(step('accelerated')?.power>step('cruiser')?.power))throw Error('Touch flight controls');
   if(!step('portrait')||!step('rotated')||step('portrait').dims[1]<=step('portrait').dims[0]||
      step('rotated').dims[1]>=step('rotated').dims[0])throw Error('Rotate');
 }
 if(errors.length)process.exitCode=1;
 }finally{await browser.close()}
})().catch(e=>{console.log(String(e).slice(0,560));process.exitCode=1})
