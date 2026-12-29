// Run against the source module directory served over HTTP. Compare both
// programs on identical rays, including a camera passing inside a storm.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
 const browser=await chromium.launch(process.env.CHROMIUM_PATH?
   {executablePath:process.env.CHROMIUM_PATH,args:process.env.SOFTWARE_GL?['--use-angle=swiftshader']:[]}:
   {channel:'msedge'});
 try{
  const page=await browser.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  const url=new URL('cloud-test.html',process.argv[2]||'http://127.0.0.1:8765/');
  await page.route(url.href,route=>route.fulfill({contentType:'text/html',body:'<link rel="icon" href="data:,">'}));
  await page.goto(url.href);
  const result=await page.evaluate(async()=>{
   const T=await import('./vendor/three.module.min.js');
   const {WeatherSystem}=await import('./weather.js'),{CloudVolumes}=await import('./cloud-volumes.js');
   const r=new T.WebGLRenderer({logarithmicDepthBuffer:true,alpha:true}),W=208,H=117;
   const target=new T.WebGLRenderTarget(W,H),cam=new T.PerspectiveCamera(65,W/H,.18,1e8);
   const sun=new T.Vector3(1,.23,.81).normalize(),tile=new T.DataTexture();
   const vol=new CloudVolumes(null,sun,new WeatherSystem(893),{cloudTile:tile});
   const home=vol._home.clone().multiplyScalar(6373250),cases=[];
   r.setRenderTarget(target);r.setClearColor(0,0);
   const render=()=>{
    const pixels=new Uint8Array(W*H*4);
    r.render(vol.group,cam);r.readRenderTargetPixels(target,0,0,W,H,pixels);
    return pixels;
   };
   try{
    vol.update(home,home,0);
    const storm=vol._live.find(o=>o.id==='front-1'),core=storm.core.clone();
    const edge=core.clone().addScaledVector(storm.z,-.263*storm.d);
    for(const [tier,eye,time] of [['medium',home,0],['balanced',edge,0],['high',core,0],
      ['medium',home,600],['medium',home,0]]){
     cam.up.copy(eye).normalize();cam.lookAt(vol._forward);cam.updateMatrixWorld();
     vol.setQuality(tier);
     const immersion=vol.update(eye,eye,time,true,cam);
     const live=vol.group.children.filter(m=>m.visible);
     const mature=live.filter(m=>m.material.defines.MATURE_VOLUME);
     const versions=live.map(m=>m.material.version);
     vol.update(eye,eye,time,true,cam);
     if(live.some((m,i)=>m.material.version!==versions[i]))throw Error('unchanged cloud recompiled');
     const image=render();
     for(const m of mature){m.material.defines.MATURE_VOLUME=false;m.material.needsUpdate=true;}
     const reference=render();
     for(const m of mature){m.material.defines.MATURE_VOLUME=1;m.material.needsUpdate=true;}
     let maxDelta=0,pixels=0;
     for(let i=0;i<image.length;i++){
      maxDelta=Math.max(maxDelta,Math.abs(image[i]-reference[i]));
      if(i%4===3&&reference[i])pixels++;
     }
     cases.push({tier,time,immersion,pixels,maxDelta,storm:mature.some(m=>m.name.endsWith('/ front-1'))});
    }
    return {cases,gl:r.getContext().getError()};
   }finally{target.dispose();vol.dispose();tile.dispose();r.dispose();}
  });
  assert.deepEqual(errors,[]);assert.equal(result.gl,0);
  assert(result.cases[2].immersion>.1);
  for(const c of result.cases){
   assert(c.pixels>0&&c.maxDelta<=1,JSON.stringify(c));
   assert.equal(c.storm,c.time===0);
  }
  console.log(JSON.stringify(result));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
