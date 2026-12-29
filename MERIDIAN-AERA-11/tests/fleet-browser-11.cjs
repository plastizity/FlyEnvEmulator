// Real WebGL launch and interior/exterior gallery. No access to a production
// server needed. Pass the local standalone or module URL, output dir and width.
const {chromium}=require('playwright');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const [base,out,width='640',list='bush,sailplane,aerobat,tug,foil,outrigger,reefpod,bathyscaphe,mantis']=process.argv.slice(2);
const craft=list.split(','),w=Number(width);
const profiles={air:['bush','sailplane','aerobat'],surface:['tug','foil','outrigger'],dive:['reefpod','bathyscaphe','mantis']};
const domain=id=>Object.keys(profiles).find(k=>profiles[k].includes(id));
assert(base&&w>=360&&craft.every(domain));
if(out)fs.mkdirSync(out,{recursive:true});
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,
   args:process.env.SOFTWARE_GL?['--use-angle=swiftshader','--disable-dev-shm-usage']:[]});
 try{
  for(const group of Object.keys(profiles)){
   const ids=craft.filter(id=>domain(id)===group);
   if(!ids.length)continue;
   const page=await browser.newPage({viewport:{width:w,height:Math.round(w*9/16)},deviceScaleFactor:1});
   const errors=[];
   page.on('pageerror',e=>errors.push(e.message.slice(0,440)));
   page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,440))});
   page.setDefaultTimeout(240000);
   const u=new URL(base);
   u.search=new URLSearchParams({seed:893,weatherSeed:893,terrainSite:'coast',sunHour:group==='dive'?13.4:16.02,
       aircraft:ids[0],view:'cockpit',renderAudit:1,terraWorker:0,msaa:1});
   await page.goto(u.href,{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>window.__flightSim);
   const menu=await page.evaluate(group=>{
    const s=__flightSim;
    s.setEnvironmentQuality('standard');s.changeScale('1x');
    const menu=document.querySelector('#fh-hangar-intro');
    menu.querySelector('[data-fleet="'+group+'"]').click();
    const ids=[...menu.querySelectorAll('[data-aircraft]')].filter(b=>!b.hidden).map(b=>b.dataset.aircraft);
    window.press=code=>{for(const type of ['keydown','keyup'])
      window.dispatchEvent(new KeyboardEvent(type,{code,key:code.slice(-1).toLowerCase()}));};
    document.querySelector('#fh-start').click();press('KeyP');
    document.querySelector('#fh-shell').style.visibility='hidden';
    return {ids,mode:s.mode,first:s.aircraftId};
   },group);
   assert.equal(menu.mode,1);assert.equal(menu.first,ids[0]);
   assert.equal(menu.ids.length,{dive:4,surface:9,air:21}[group]);
   for(const id of ids){
    assert(menu.ids.includes(id));
    const report=await page.evaluate(async({id,group})=>{
     const s=__flightSim,gl=s.renderer.getContext(),canvas=s.renderer.domElement;
     const advance=async count=>{for(let i=0;i<count;i++)await new Promise(requestAnimationFrame);};
     if(s.cinema)press('KeyK');
     if(s.aircraftId!==id){s.changeAircraft(id);if(!s.paused)press('KeyP');}
     if(s.mode!==1||s.aircraftId!==id||!s.paused)throw Error('incorrect camera or craft '+id);
     await advance(2);
     const result={id};
     for(const angle of ['cockpit','exterior']){
      if(angle==='exterior'){press('KeyK');await advance(2);}
      if((angle==='exterior')!==s.cinema||s.vehiclePresentation.cockpit.visible!==(angle==='cockpit'))throw Error(id+' wrong visible model');
      if(!!s.marineDisplay?.underwater!==(group==='dive'))throw Error('water state '+id);
      if(group!=='dive'){
        // Fill native terrain and vegetation caches for this frozen pose.
        const t=s.terrain,eye=s.origin.clone().add(s.camera.position),up=eye.clone().normalize();
        const a=Math.acos(Math.min(1,6371000/eye.length()))+.056;
        const scan=()=>t._scan(eye,up,a);
        for(let i=0;i<1600;i++){const d=scan();if(!d.jobs.length)break;t._terra.update(d,scan);}
        t._pending=true;
        for(let i=0;i<40;i++){t.forest.timer=0;t.forest.update(t.group,t.active,eye,t.focus,t.frustum);}
        t.forest.timer=0;
      }
      await advance(3);
      if(s.aera.snapshot().stopped||gl.getError()||s.flight.crashed)throw Error(id+' renderer failed');
      // Sample before requestAnimationFrame returns, while the drawing buffer is live.
      result[angle]=canvas.toDataURL('image/webp',.94);
      result[angle+'Stats']={mode:s.mode,width:gl.drawingBufferWidth,height:gl.drawingBufferHeight,
        time:s.worldSeconds,triangles:s.vehiclePresentation.vehicleLODStats.triangles};
     }
     return result;
    },{id,group});
    for(const angle of ['cockpit','exterior']){
     const data=report[angle];delete report[angle];assert(data.startsWith('data:image/webp;base64,'));
     const buf=Buffer.from(data.split(',')[1],'base64');
     assert(buf.length>3000,id+' empty frame '+angle);
     if(out)fs.writeFileSync(path.join(out,'fleet-'+id+'-'+angle+'.webp'),buf);
     const shot=report[angle+'Stats'];assert.equal(shot.width,w);assert(shot.triangles>0);
    }
    assert.equal(report.cockpitStats.time,report.exteriorStats.time);
    assert.deepEqual(errors,[]);console.log(JSON.stringify(report));
   }
   await page.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
