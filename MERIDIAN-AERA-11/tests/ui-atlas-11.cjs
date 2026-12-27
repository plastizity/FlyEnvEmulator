// Run from a writable evidence folder. Requires Playwright and Edge or CHROMIUM_PATH.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url');
const [tag='ui',site='saltlake',mode='both']=process.argv.slice(2);
// Contact sheet generated from the running instance's actual normal/coverage atlas.
// Use a neutral inspection light so opacity and small twigs remain legible.
async function inspectPlants(page,name){
 const uri=await page.evaluate(async()=>{
  const {CROWN_TYPES,ATLAS_COLUMNS,ATLAS_ROWS,PLAN_VIEWS,REDWOOD,crownPalette}=await import('@planet/vegetation-atlas');
  const cells=__flightSim.terrain.forest.atlas.image;
  if(cells.width!==ATLAS_COLUMNS*128||cells.height!==ATLAS_ROWS*128||CROWN_TYPES.length!==26)
    throw Error('missing live vegetation texture');
  const {uCrownBase,uCrownTop}=crownPalette();
  const caption=['寒凉山坡','雪线以下','温带低地','林地','地表空隙','草甸','暖海岸','暖海岸','浅滩与湿地','暖水潮间带','干旱冲积地','低水分沙地','暖地干河谷','温凉山地','河岸与湖滨','高海拔裸岩边缘',
    '冷凉针叶林','温带河谷','湿热低地','温暖海岸','低纬河岸','湿润林下','干旱坡地','淡水湿地',
    '温带近海 · 48–94 m','山地 · 42–81 m','俯视树冠','俯视树冠'];
  const count=CROWN_TYPES.length+PLAN_VIEWS;
  const out=document.createElement('canvas');out.width=1270;out.height=141+225*Math.ceil(count/4);
  const ctx=out.getContext('2d');
  ctx.fillStyle='#0a1926';ctx.fillRect(0,0,out.width,out.height);
  ctx.fillStyle='#9be4d7';ctx.font='bold 17px Consolas';ctx.fillText('MERIDIAN   /   AERA 11',37,44);
  ctx.fillStyle='#f5f7f9';ctx.font='bold 32px Microsoft YaHei';ctx.fillText('植被图谱',35,91);
  ctx.fillStyle='#b8cdd8';ctx.font='17px Microsoft YaHei';ctx.fillText('运行时图集 · 统一光照预览 · 各格独立缩放',216,89);
  ctx.fillStyle='#9be4d7';ctx.textAlign='right';ctx.font='bold 22px Consolas';ctx.fillText(CROWN_TYPES.length+' 种植被  /  '+PLAN_VIEWS+' 种俯视轮廓',1232,87);ctx.textAlign='left';
  for(let k=0;k<count;k++){
   const x=35+302*(k%4),y=118+225*(k>>2);
   ctx.fillStyle='#dae3df';ctx.beginPath();ctx.roundRect(x,y,293,215,8);ctx.fill();
   const el=document.createElement('canvas');el.width=el.height=128;
   const c=el.getContext('2d'),img=c.createImageData(128,128);
   const plan=k>=CROWN_TYPES.length,type=plan?REDWOOD+k-CROWN_TYPES.length:k;
   const offset=128*(k%ATLAS_COLUMNS+Math.floor(k/ATLAS_COLUMNS)*cells.width);
   const lo=uCrownBase.value,hi=uCrownTop.value,p=type*4;
   for(let j=0;j<128;j++)for(let i=0;i<128;i++){
    const pos=4*(offset+j*cells.width+i),to=4*((127-j)*128+i),d=cells.data,alpha=d[pos+3];
    if(!alpha)continue;
    const shade=.21+(.83+.83*d[pos+1]/alpha-.68*d[pos]/alpha)*d[pos+2]/alpha;
    const t=plan?1:j/127,a=lo[p+3],u=Math.min(1,Math.max(0,(t-a)/(hi[p+3]-a)));
    const blend=a<0?(a< -1.5?t*t:t):u*u*(3-2*u);
    for(let ch=0;ch<3;ch++){
     const value=lo[p+ch]*(1-blend)+hi[p+ch]*blend;
     img.data[to+ch]=255*Math.pow(Math.max(0,shade*value),1/2.2);
    }
    img.data[to+3]=alpha;
   }
   c.putImageData(img,0,0);
   const shape=[.89,.91,1.1,1.1,1.52,1.47,.85,1.04,.91,1.74,1.58,1.58,1.63,.72,1.4,1.58,.71,.44,1.54,1.04,.69,1.42,1.58,.91,.26,.36,1,1][k];
   ctx.drawImage(el,x+146-71*shape,y+11,142*shape,142);
   ctx.fillStyle='#97aaa2';ctx.fillRect(x+13,y+153,267,1);
   ctx.fillStyle='#34535b';ctx.font='bold 15px Consolas';ctx.fillText(String(k+1).padStart(2,'0'),x+13,y+25);
   ctx.fillStyle='#132835';ctx.font='bold 18px Microsoft YaHei';ctx.fillText(CROWN_TYPES[type],x+15,y+190);
   ctx.fillStyle='#466368';ctx.font='15px Microsoft YaHei';ctx.textAlign='right';ctx.fillText(caption[k],x+276,y+190);ctx.textAlign='left';
  }
  return out.toDataURL('image/png').split(',')[1];
 });
 fs.writeFileSync(name+'-plants.png',Buffer.from(uri,'base64'));
}
const url=process.env.OFFLINE_URL||pathToFileURL(path.resolve(__dirname,'../Planet-Flight-Offline.html')).href;
(async()=>{
 const browser=await chromium.launch(process.env.CHROMIUM_PATH?
   {executablePath:process.env.CHROMIUM_PATH,args:process.env.SOFTWARE_GL?['--use-angle=swiftshader']:[]}:
   {channel:'msedge',headless:true});
 try{
 for(const mobile of (mode==='both'?[false,true]:[mode==='mobile'])){
 const page=await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1366,height:768},hasTouch:mobile,isMobile:mobile,deviceScaleFactor:mobile?2:1});
 const errors=[],rows=[];page.setDefaultTimeout(60000);
 const name=tag+'-'+(mobile?'touch':'desktop');
 page.on('pageerror',e=>{console.log('err',e.message.slice(0,230));errors.push(e.message.slice(0,260))});
 page.on('console',m=>{if(m.type()==='error'){console.log(m.text().slice(-280));errors.push(m.text().slice(-260))}});
 page.on('request',r=>{if(/^https?:/.test(r.url())&&r.url().split('?')[0]!==url)errors.push('external request')});
 await page.addInitScript(()=>{
   if(window.Worker){
    window.Worker=class extends Worker{
     constructor(...args){super(...args);this.addEventListener('message',({data})=>{
       if(data.result||data.working||data.ready||data.failed){
        const key=data.result?(data.quick?'preview':'complete'):data.working?'sample':data.ready?'ready':'failed';
        window.mapLog??=[];window.mapLog.push([Math.round(performance.now()),key,data.id??0]);
       }
     })}
    };
   }
 });
 if(mode==='fallback')await page.addInitScript(()=>{window.Worker=undefined});
 await page.goto(url+'?seed=893&terrainSite='+site+'&weatherSeed=893&sunHour=15.1',{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>window.__flightSim&&__flightSim.terrain.frame>=4);
 if(mode==='atlas'){
   await inspectPlants(page,name);
   assert.deepEqual(errors,[]);
   await page.close();
   continue;
 }
 await page.waitForFunction(()=>__flightSim.terrain.stats.pending===0,null,{timeout:33000}).catch(()=>{});
 const snap=id=>page.screenshot({path:name+'-'+id+'.png',scale:'css'});
 await snap('launch');
 if(!mobile)await inspectPlants(page,name);
 const layout=await page.evaluate(()=>{const button=document.querySelector('#fh-start'),box=button.getBoundingClientRect();return {startBottom:box.bottom,height:innerHeight,xOverflow:document.documentElement.scrollWidth-innerWidth,buttons:document.querySelectorAll('[data-terrainsite]').length}});
 console.log(name,layout);assert.equal(layout.buttons,17);assert(layout.xOverflow<=1);
 await page.locator('.fh-terrain-choices').evaluate(e=>e.closest('details').open=true);
 await snap('routes');
 await page.locator('.fh-terrain-choices').evaluate(e=>e.closest('details').open=false);
 await page.locator('#fh-start').click();
 await page.waitForTimeout(650);await snap('flight');
 await page.locator('#fh-map').evaluate(e=>e.click());
 const wait=async()=>{
  const start=Date.now();
  try{await page.waitForFunction(()=>document.querySelector('#fh-map-overlay').dataset.relief==='ready',null,{timeout:55000});}
  catch(error){
   console.log(await page.evaluate(()=>[document.querySelector('#fh-map-overlay').dataset.relief,window.mapLog?.slice(-8),__flightSim.paused,document.querySelector('#fh-map-field').textContent]));
   await snap('delayed');throw error;
  }
  const row=await page.evaluate(()=>{const q=s=>document.querySelector('#fh-map-'+s);return {name:q('field').textContent,res:q('resolution').textContent,zoom:q('scale').textContent,mode:q('overlay').dataset.engine,follow:q('follow').textContent}});
  row.timeMs=Date.now()-start;row.workerEvents=await page.evaluate(()=>window.mapLog?.slice(-4));rows.push(row);console.log(row.zoom,row.mode,row.timeMs,row.res);
 };
 const zoom=async v=>{await page.locator('#fh-map-zoom').evaluate((el,v)=>{el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}))},v);await wait()};
 await zoom(82);await snap('map');
 await zoom(100);await snap('closeup');
 assert(rows[0].res!==rows[1].res);assert.equal(rows[0].mode,mode==='fallback'?'local':'worker');
 const box=await page.locator('#fh-map-large').boundingBox(),x=box.x+box.width*.55,y=box.y+box.height*.55;
 await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x-55,y+52,{steps:4});await page.mouse.up();await wait();
 assert.equal(rows.at(-1).follow,'手动浏览');
 await page.locator('#fh-map-recenter').click();await wait();assert.equal(rows.at(-1).follow,'跟随中');
 await page.locator('#fh-map-close').click();
 assert(await page.locator('#fh-map-overlay').isHidden());assert.deepEqual(errors,[]);
 fs.writeFileSync(name+'.json',JSON.stringify({layout,rows,errors},null,2));
 await page.close();
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(String(e.stack||e).slice(0,530));process.exitCode=1});
