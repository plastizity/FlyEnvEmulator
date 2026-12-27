// Render both offline builds with identical initial state. Pause before
// the first physics step. No replacement shaders or generated images.
const fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url');
const assert=require('node:assert/strict'),{chromium}=require('playwright');
const [version='11',tag='plate',extra='']=process.argv.slice(2);
const src=process.env.MERIDIAN_HTML||path.resolve(__dirname,'../../MERIDIAN-AERA-'+version+'/Planet-Flight-Offline.html');
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
 const page=await browser.newPage({viewport:{width:1366,height:768},deviceScaleFactor:1});
 page.setDefaultTimeout(120000);
 const errors=[],shots=[];
 page.on('pageerror',e=>errors.push(e.message.slice(0,450)));
 page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,550))});
 page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())});
 await page.goto(pathToFileURL(path.resolve(src)).href+'?renderAudit=1&seed=893&terrainSite=coast&weatherSeed=893&sunHour=16.02'+extra,{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>window.__flightSim);
 await page.evaluate(()=>{
   const s=__flightSim;s.changeAircraft('f35');s.setCameraZoom(.75);
   document.querySelector('#fh-start').click();
   window.dispatchEvent(new KeyboardEvent('keydown',{key:'p',code:'KeyP'}));
   if(!s.paused)throw Error('Pause failed');
 });
 const settle=async n=>{await page.evaluate(async n=>{for(let i=0;i<n;i++)await new Promise(r=>requestAnimationFrame(r))},n)};
 const capture=async label=>{
  const v=await page.evaluate(label=>{
    const s=__flightSim,p=s.renderPipeline,st=p.snapshot(),gl=s.renderer.getContext();
 
    return {label,extent:p.extent(),passes:st.lastFrame?.passes,layers:st.layers,reason:st.fallback,mode:s.mode,
      lod:{...s.vehicleLODStats},scale:s.renderScale,profile:s.qualityBudget,view:s.camera.matrixWorld.toArray(),
      simulation:s.worldSeconds,agl:s.flight.agl,terrain:s.terrain.stats,worker:s.terrain.getTerraStats().worker,submitted:s.aera.snapshot().submitted,
      time:s.flight.time,stopped:s.aera.snapshot().stopped,glError:gl.getError(),targetRestored:s.renderer.getRenderTarget()===null};
  },label);
  shots.push(v);console.log(label,v.scale,v.extent.widthPx,v.lod.level,v.lod.triangles,v.layers?.environmentWidth,v.layers?.allocations);
  assert(!v.stopped&&v.targetRestored&&v.glError===0);
  await page.screenshot({path:tag+'-'+version+'-'+label+'.png',scale:'css',timeout:70000});
 };
 await settle(330);
 await page.waitForFunction(()=>__flightSim.terrain.stats.pending<=5,null,{timeout:18000}).catch(()=>{});
 await page.evaluate(()=>{const s=__flightSim;s.changeScale('locked');s.setEnvironmentQuality('low');document.getElementById('fh-shell').style.visibility='hidden'});
 await settle(30);await capture('distant');
 await page.evaluate(()=>__flightSim.changeScale('1x'));await settle(20);await capture('full');
 await page.evaluate(()=>{__flightSim.changeScale('auto');__flightSim.changeScale('locked');__flightSim.setCameraZoom(.27)});
 await settle(54);await capture('close');
 await page.keyboard.press('c');await settle(20);await capture('cockpit');
 await page.keyboard.press('c');await settle(22);await capture('orbit');
 if(version==='11'){
  assert.equal(shots[0].lod.level,'high');
  assert.equal(shots[0].lod.triangles,shots[1].lod.triangles);
  if(!extra.includes('layers=0')){
   assert.equal(shots[0].extent.widthPx,1366);
   assert.equal(shots[0].extent.heightPx,768);
   assert.equal(shots[0].layers.allocations,shots[1].layers.allocations);
   assert.equal(shots[0].layers.environmentWidth,Math.floor(shots[0].scale*1366));
   assert.equal(shots[1].layers.environmentWidth,1366);
   // Independent colour/depth probe. Cover the centre with a red world
   // panel, then draw a green foreground panel in front of and behind it.
   // The readback is confined to this test and never runs during flight.
   const probe=await page.evaluate(async()=>{
    const imports=JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    const T=await import(imports['@planet/three']);
    const {FlightLayers}=await import(imports['@planet/flight-layers']);
    const c=document.createElement('canvas'),renderer=new T.WebGLRenderer({canvas:c,logarithmicDepthBuffer:true,antialias:true});
    renderer.setSize(128,72,false);
    const gl=renderer.getContext(),view=new T.PerspectiveCamera(60,128/72,.1,100000000);
    const scene=new T.Scene(),base=new T.Group(),p=new T.PlaneGeometry(10,10);
    const red=new T.Mesh(p,new T.MeshBasicMaterial({color:0xff0000})),green=new T.Mesh(p,new T.MeshBasicMaterial({color:0x00ff00}));
    red.position.z=-3;base.add(red);scene.add(base,green);
    const l=new FlightLayers(scene,base,new T.Group(),new T.Group(),new T.Group());
    const result=[];
    for(const factor of [.55,1,.66]){
     l.resize({width:Math.floor(128*factor),height:Math.floor(72*factor),capacityWidth:128,capacityHeight:72});
     for(const z of [-5,-2]){
      green.position.z=z;l.render(renderer,scene,view,()=>true);
      const raw=new Uint8Array(4);gl.readPixels(64,36,1,1,gl.RGBA,gl.UNSIGNED_BYTE,raw);
      result.push({factor,z,color:Array.from(raw),error:gl.getError()});
     }
    }
    l.dispose(false);p.dispose();red.material.dispose();green.material.dispose();renderer.dispose();
    return result;
   });
   console.log('depth',probe.map(r=>r.color.slice(0,3)));
   assert(probe.every(r=>r.error===0&&(r.z===-5?r.color[0]>200&&r.color[1]<12:r.color[1]>200&&r.color[0]<12)));
   fs.writeFileSync(tag+'-depth.json',JSON.stringify(probe,null,2));
  }else assert.equal(shots[0].layers,null);
 }
 assert.equal(shots[3].lod.level,'cockpit');assert.equal(shots[4].mode,2);
 assert(shots.every(s=>s.simulation===shots[0].simulation));
 assert(shots[0].view.every((v,i)=>Math.abs(v-shots[1].view[i])<1e-6));
 fs.writeFileSync(tag+'-'+version+'.json',JSON.stringify({errors,shots},null,2));
 assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(e=>{console.error(String(e.stack||e).slice(0,760));process.exitCode=1});
