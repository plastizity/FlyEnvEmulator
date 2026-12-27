// Inspect the natural archipelago stand found by vegetation-09.mjs.
// Freeze the simulation and vary only the presentation speed. No added
// instances or substitute meshes. Use the normal tile geometry generator.
const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const [tag='island',html=path.resolve(__dirname,'../Planet-Flight-Offline.html'),width='1440',hour='15.8']=process.argv.slice(2);
(async()=>{
 const W=Number(width);
 if(!Number.isInteger(W)||W<640||W>3840)throw Error('Width must be an integer from 640 to 3840');
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
  const page=await browser.newPage({viewport:{width:1366,height:768}}),errors=[];
  page.setDefaultTimeout(120000);
  page.on('pageerror',e=>errors.push(e.message.slice(0,500)));
  page.on('console',e=>{if(e.type()==='error')errors.push(e.text().slice(0,1200))});
  page.on('request',req=>{if(/^https?:/.test(req.url()))errors.push('Network access '+req.url().slice(0,100))});
  await page.addInitScript(()=>{
   const raf=requestAnimationFrame.bind(window);
   window.requestAnimationFrame=fn=>raf(t=>{if(!window.hold||fn.name!=='frame')fn(t)});
  });
  await page.goto(pathToFileURL(path.resolve(html)).href+'?renderAudit=1&seed=893&weatherSeed=1234&terrainSite=archipelago&sunHour='+encodeURIComponent(hour)+'&terra=legacy');
  await page.waitForFunction(()=>window.__flightSim?.aera.snapshot().submitted>3);
  const report=await page.evaluate(async W=>{
   window.hold=true;
   const s=window.__flightSim,{scene,camera,terrain,radiation,renderer}=s,f=terrain.forest;
   const imports=JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
   const T=await import(imports['@planet/three']);

   const {R,elevation}=await import(imports['@planet/terrain']);
   const root=new T.Vector3(-1580464.25881958,285081.9486885071,-6165302.330226898);
   const up=root.clone().normalize(),east=new T.Vector3(up.z,0,-up.x).normalize(),north=new T.Vector3().crossVectors(up,east);
   let min=1e9,angle=0;
   for(let i=0;i<32;i++){
    const a=i*Math.PI/16,p=root.clone().addScaledVector(north,360*Math.cos(a)).addScaledVector(east,360*Math.sin(a));
    const h=elevation(p.normalize());if(h<min){min=h;angle=a;}
   }
   for(const child of scene.children)child.visible=[terrain.group,radiation.sky,s.globalCloudDisplay.middle].includes(child);
   renderer.setPixelRatio(1);renderer.setSize(W,W*9/16,false);
   camera.up.copy(up);camera.position.set(0,0,0);camera.zoom=1;camera.near=.08;
   camera.aspect=16/9;camera.fov=57;camera.updateProjectionMatrix();
   const profile={mobile:false,relief:1};
   let frame=100000,view=null;
   window.islandView=(delta,distance,offset,speed)=>{
     const dir=north.clone().multiplyScalar(Math.cos(angle+delta)).addScaledVector(east,Math.sin(angle+delta));
     const point=root.clone().addScaledVector(dir,-distance).normalize();
     const eye=point.clone().multiplyScalar(R+elevation(point)+offset);
     if(!view||view.distanceTo(eye)>.05){
       camera.lookAt(root.clone().addScaledVector(up,5).sub(eye));
       camera.updateMatrixWorld(true);
     }
     const count=!view?285:eye.distanceTo(view)>1?75:5;view=eye;
     terrain.setViewPolicy(camera,profile,speed);
     const data=Object.freeze(eye.toArray());
     for(let i=0;i<count;i++){
       f.timer=0;
       terrain.prepareView(eye,eye,Object.freeze({frameId:frame++,glEpoch:1,eye:data,origin:data}));
     }
     s.globalCloudDisplay.prepareView(eye,eye,60);
     radiation.prepareView(camera,eye);renderer.render(scene,camera);
     if(renderer.getContext().getError()!==0)throw Error('WebGL error');
     return {speed,eye:data,plants:{...f.plants},stats:terrain.stats,png:renderer.domElement.toDataURL().split(',')[1]};
   };
   return {root:root.toArray(),angle,scope:'Native archipelago, native scatter, fixed observation camera and visual speed'};
  },W);
  const results=[];
  for(const [id,offset,d,h,speed] of [['low',.29,51,9,0],['cruise',.29,51,9,85],['fast',.29,51,9,250],['beach',-.64,32,3.4,0],['ridge',.72,92,32,0]]){
   const {png,...data}=await page.evaluate(args=>window.islandView(...args),[offset,d,h,speed]);
   fs.writeFileSync(tag+'-'+id+'.png',Buffer.from(png,'base64'));results.push({id,...data});
   console.log(id,data.plants);
  }
  const [low,cruise,jet]=results.map(x=>x.plants);
  if(!low.palms||!low.shrubs||!low.grass||cruise.grass||jet.grass||jet.shrubs||jet.canopy!==low.canopy)errors.push('unexpected species or speed culling');
  fs.writeFileSync(tag+'.json',JSON.stringify({...report,hour:Number(hour),results,errors},null,2)+'\n');
  if(errors.length)throw Error(errors.join('\n'));
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
