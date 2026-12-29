// Run with Playwright. The gallery should also work from a file: URL.
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const url=process.argv[2]||'http://127.0.0.1:8952/review-aera-11/fleet.html';
const dest=process.argv[3];
if(dest)fs.mkdirSync(dest,{recursive:true});
(async()=>{
 const {PROFILES}=await import('../profiles.js');
 const {MARINE_PROFILES}=await import('../marine-physics.js');
 const data=require('../review-aera-11/data/handling-11.json'),expected={};
 const rounded=x=>Math.round(Math.round(x*1000)/10)/100;
 for(const [group,roster] of Object.entries(data))for(const [id,d] of Object.entries(roster)){
  const p=PROFILES[id]||MARINE_PROFILES[id];
  const measurements=group==='air'?[p.span,d.bankDeg,d.pitchDeltaDeg,d.glideLossM]:
   group==='surface'?[p.length,d.turnDeg,d.releaseDeg,d.coastPercent]:
   [p.maxDepth,d.turnDeg,d.diveM,d.diveAfterReleaseM];
  expected[id]={name:p.name,values:measurements.map(rounded)};
 }
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 try{
  for(const [width,height] of [[1280,800],[390,844]]){
   const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1,isMobile:width<500,hasTouch:width<500});
   const errors=[];
   page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,240));});
   page.on('pageerror',e=>errors.push(e.message));
   await page.goto(url);
   const stats=await page.evaluate(async expected=>{
    const frames=new Set(),examples=new Set(),trials=[];
    const get=selector=>document.querySelector(selector),all=selector=>document.querySelectorAll(selector);
    const click=async b=>{b.click();await get('#hero').decode();};
    const move=(selector,n)=>{
     const control=get(selector);control.value=n;control.dispatchEvent(new Event('input'));
    };
    for(const group of all('[data-group]')){
     await click(group);
     for(const craft of all('#choices [data-id]')){
      await click(craft);
      const {name,values}=expected[craft.dataset.id];
      const numbers=[...all('#measurements dd')].map(dd=>parseFloat(dd.textContent));
      if(name!==get('#name').textContent||JSON.stringify(numbers)!==JSON.stringify(values))throw Error('card '+name+' '+numbers);
      const u=new URL(get('#launch').href);
      if(u.searchParams.get('aircraft')!==craft.dataset.id||u.searchParams.get('view')!=='cockpit')throw Error('wrong link');
      for(const view of all('[data-view]')){
       await click(view);
       const pic=get('#hero');
       if(pic.naturalWidth!==960||pic.naturalHeight!==540)throw Error(pic.src);
       frames.add(pic.src);
      }
     }
     for(const b of all('[data-trial]')){
      b.click();
      const key=b.dataset.trial;
      const {seconds,press,curves}=fleetTrials[group.dataset.group][key];
      trials.push(key);
      if(+get('#seek').value!==40*press/seconds||all('#series polyline').length!==3)throw Error(key);
      for(let j=0;j<=40;j++){
       move('#seek',j);
       if(parseFloat(get('#clock').textContent)!==seconds*j/40)throw Error('time');
       for(const row of all('#rank button')){
        const milli=Math.round(curves[row.dataset.id][j]*1000);
        if(parseFloat(row.querySelector('b').textContent)!==Math.round(milli/10)/100)throw Error('curve '+key);
       }
      }
      await click(get('#rank button:last-child'));
      if(get('#choices [aria-pressed=true]').dataset.id!==get('#rank button:last-child').dataset.id)throw Error('selection');
      if(document.documentElement.scrollWidth>innerWidth)throw Error('overflow '+key);
     }
    }
    for(const b of all('[data-example]')){
     b.click();
     for(const k of ['before','after']){
      const p=get('#'+k);p.loading='eager';await p.decode();examples.add(p.src);
      if(p.naturalWidth!==960||p.naturalHeight!==540)throw Error(p.src);
     }
     for(const n of [0,100,42]){
      move('#wipe',n);
      if(get('.compare').style.getPropertyValue('--cut')!==n+'%')throw Error('wipe '+n);
     }
    }
    await click(get('[data-group=air]'));await click(get('[data-view=exterior]'));
    get('[data-example=business]').click();
    await Promise.all([...document.images].map(img=>img.decode()));
    return [frames.size,examples.size,trials.length,document.documentElement.scrollWidth];
   },expected);
   assert.deepEqual(stats,[18,8,6,width]);assert.deepEqual(errors,[]);
   if(dest)await page.screenshot({path:path.join(dest,'gallery'+width+'.png'),fullPage:true});
   console.log('PASS gallery',stats);await page.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
