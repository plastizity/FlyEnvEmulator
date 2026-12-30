// Real standalone replay, both sides of the trial switch. No clock, scene,
// camera, weather or shader replacement in the page under test.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {mkdirSync}=require('node:fs'),{join}=require('node:path');
const [base='http://127.0.0.1:8767/Planet-Flight-Offline.html',folder='estuary-results',width='768']=process.argv.slice(2);
mkdirSync(folder,{recursive:true});
// A coarse parent may still cover the boat while the shore is streaming.
// Reinsert the real level-nine parents above the settled cut for one draw.
// The bow, cockpit and adjacent water in the lower third must not change.
function checkStreamingHelm(){
 const s=window.__flightSim,t=s.terrain,r=s.renderer,gl=r.getContext();
 const w=gl.drawingBufferWidth,h=Math.floor(gl.drawingBufferHeight/3);
 const parents=[];
 function collect(q){
  if(!q.children)return;
  if(q.l===9){
   if(!q.mesh.parent)parents.push([q.mesh,q.mesh.visible]);
  }else if(q.l<9)q.children.forEach(collect);
 }
 t.roots.forEach(collect);
 const capture=()=>{
  r.render(s.scene,s.camera);
  const data=new Uint8Array(w*h*4);
  gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,data);
  return data;
 };
 const normal=capture();
 try{
  for(const [mesh] of parents){mesh.visible=true;t.group.add(mesh);}
  const streaming=capture();
  let changed=0;
  for(let i=0;i<normal.length;i+=4){
   if(Math.abs(normal[i]-streaming[i])+Math.abs(normal[i+1]-streaming[i+1])+
      Math.abs(normal[i+2]-streaming[i+2])>4)changed++;
  }
  return {parents:parents.length,changed,pixels:w*h,radius:t.material.uniforms.uWaterGrid.value.w,error:gl.getError()};
 }finally{
  for(const [mesh,visible] of parents){t.group.remove(mesh);mesh.visible=visible;}
 }
}
(async()=>{
 const browser=await chromium.launch(process.env.CHROMIUM_PATH?
  {executablePath:process.env.CHROMIUM_PATH,args:process.env.SOFTWARE_GL?['--use-angle=swiftshader','--disable-dev-shm-usage']:[]}:
  {channel:'msedge'});
 try{
  const page=await browser.newPage({viewport:{width:+width,height:Math.round(+width*9/16)},deviceScaleFactor:1});
  const errors=[],baseline=new Map();
  page.setDefaultTimeout(240000);
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,700));});
  for(const phase of ['off','wet','dry']){
   const trial=phase!=='off',wet=phase!=='dry',url=new URL(base);
   const params={seed:893,weatherSeed:893,terrainSite:'delta',aircraft:'business',sunHour:16.02,renderAudit:1,msaa:0,terraWorker:0,
    estuaryDemo:wet?'wet':'dry'};
   if(trial)params.estuaryTrial='all';
   url.search=new URLSearchParams(params);
   await page.goto(url.href,{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>window.__flightSim);
   await page.addStyleTag({content:'#fh-shell{visibility:hidden!important}'});
   await page.evaluate(({wet,trial})=>{
    const s=window.__flightSim;
    if(trial&&!s.worldContext.estuary?.others)throw Error('Automatic catchment selection disabled');
    if(s.worldSeconds!==(wet?28080:77280)||!!s.worldContext.estuary!==trial)throw Error('Wrong replay');
    window.press=code=>{for(const type of ['keydown','keyup'])
     window.dispatchEvent(new KeyboardEvent(type,{code,key:code.slice(-1).toLowerCase()}));};
    window.settle=async(n=2)=>{while(n--)await new Promise(done=>requestAnimationFrame(done));};
    s.setEnvironmentQuality('standard');s.changeScale('1x');
    document.querySelector('#fh-start').click();press('KeyP');
    window.setVehicle=(id,mode)=>{
     if(s.aircraftId!==id)s.changeAircraft(id);
     if(!s.paused)press('KeyP');
     for(let i=0;i<3&&s.mode!==mode;i++)press('KeyC');
     if(!s.paused||s.mode!==mode||s.aircraftId!==id)throw Error('Unexpected view');
    };
    window.record=()=>{
     const r=s.renderer,gl=r.getContext(),w=s.worldContext;
     const position=s.flight.pos,eye=s.origin.clone().add(s.camera.position);
     const sea=w.sampleSea(position),a=w.sampleEstuary(position),b=w.sampleEstuary(eye);
     const uniforms=s.terrain.material.uniforms;
     if(gl.getError()!==gl.NO_ERROR||s.aera.snapshot().stopped||s.flight.crashed||s.flight.grounded)throw Error('Bad frame');
     return {id:s.aircraftId,mode:s.mode,time:s.worldSeconds,weather:s.weatherEnabled,
      quality:s.environmentQuality,position:position.toArray(),eye:eye.toArray(),depth:sea.depthM,
      mask:sea.surface.sediment,eyeMask:w.sampleSurface(eye).sediment,
      atVehicle:a.turbidity,atEye:b.turbidity,source:uniforms.uEstuary?.value.w,
      near:uniforms.uMouthTint?.value,underwater:!!s.marineDisplay?.underwater,
      extinction:s.marineDisplay?._bed.uEstuaryExtinction.value??0,
      textures:r.info.memory.textures,programs:r.info.programs.length,calls:r.info.render.calls,
      triangles:r.info.render.triangles,reads:w.estuary?.historyReads||0};
    };
   },{wet,trial});
   for(const id of ['business','yacht','sub'])for(const mode of [0,1]){
    const row=await page.evaluate(async([id,mode])=>{
     setVehicle(id,mode);await settle(3);
     const s=__flightSim;
     if(!s.marineDisplay?.underwater){
      const t=s.terrain,eye=s.origin.clone().add(s.camera.position),up=eye.clone().normalize();
      const angle=Math.acos(Math.min(1,6371000/eye.length()))+.056,scan=()=>t._scan(eye,up,angle);
      for(let i=0;i<1600;i++){const demand=scan();if(!demand.jobs.length)break;t._terra.update(demand,scan);}
      t._pending=true;await settle(2);
     }
     return record();
    },[id,mode]);
    if(wet&&id==='yacht'&&mode===1){
     const helm=row.streamingHelm=await page.evaluate(checkStreamingHelm);
     assert(helm.radius>0&&helm.parents>0&&helm.changed===0&&!helm.error,JSON.stringify(helm));
     await page.evaluate(()=>settle(2));
    }
    console.log(JSON.stringify({phase,...row}));
    assert.equal(row.time,wet?28080:77280);assert(row.mask>.999&&row.depth>25);
    const expected=wet&&trial ? .5172793717 : 0;
    assert(Math.abs(row.atVehicle-expected)<1e-6);
    // Chase and cockpit sample different (nearby) water columns. Test the
    // fixed station above to 1e-6 and each eye against its own terrain mask.
    assert(row.eyeMask>.99&&Math.abs(row.atEye-expected*row.eyeMask)<1e-6);
    if(id==='sub'){
     assert(row.underwater);assert(Math.abs(row.extinction-row.atEye*.12)<1e-6);
    }else if(trial){
     assert(!row.underwater);assert(Math.abs(row.source-expected)<1e-6);
     if(id==='yacht')assert(Math.abs(row.near-(.28*row.eyeMask+.42*row.atEye))<1e-6);
    }
    const name=id+'-'+mode;
    if(!trial)baseline.set(name,row);
    if(phase==='wet'){
     const ref=baseline.get(name);
     assert.equal(row.depth,ref.depth);
     for(const k of ['position','eye'])assert(row[k].every((v,i)=>Math.abs(v-ref[k][i])<.001),name+' '+k);
    }
    if(wet)await page.screenshot({path:join(folder,name+'-'+phase+'.png')});
   }
   if(phase==='wet'){
    const switches=await page.evaluate(async()=>{
     const s=__flightSim,rows=[];
     press('KeyH');await settle(2);const disabled=record();
     press('KeyH');await settle(2);const restored=record();
     const site=s.flight.pos.clone().normalize();
     // Put a submerged and a clear-water eye through the native medium selector.
     const lateral=site.clone(),a=7.493736*Math.PI/180,b=63.008724*Math.PI/180;
     lateral.set(Math.cos(a)*Math.cos(b),Math.sin(a),-Math.cos(a)*Math.sin(b));
     for(let i=0;i<10;i++){
      s.setEnvironmentQuality(i%2?'standard':'low');
      for(const p of [lateral,site]){
       s.flight.reset(p.clone(),342,-17);
       s.flight.setOceanEnvironment(s.weather,true,s.worldSeconds);
       await settle(2);rows.push(record());
      }
     }
     // Surface the same submersible and dive again.
     const crossing=[];
     for(const depth of [0,-17]){
      s.flight.reset(site.clone(),342,depth);s.flight.setOceanEnvironment(s.weather,true,s.worldSeconds);
      await settle(3);crossing.push(record());
     }
     return {disabled,restored,rows,crossing};
    });
    console.log(JSON.stringify(switches));
    assert(!switches.disabled.weather&&switches.disabled.extinction===0);
    assert(switches.restored.extinction>.06);
    for(const [i,r] of switches.rows.entries()){
     assert(i%2?r.atEye>.51:r.atEye===0);
     assert.equal(r.reads,switches.restored.reads);
    }
    for(const k of ['programs','textures'])assert.equal(switches.rows.at(-1)[k],switches.rows[7][k]);
    assert(!switches.crossing[0].underwater&&switches.crossing[1].underwater);
   }
   assert.deepEqual(errors,[]);
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
