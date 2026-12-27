// Real offline renderer, production ForestDisplay meshes/atlas/shaders.
// Controlled specimen rows on a flat test ground. This bypasses biome
// selection and CPU culling so the two speed shots differ only in uSpeed.
const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const [tag='vegetation',html=path.resolve(__dirname,'../Planet-Flight-Offline.html'),width='1440']=process.argv.slice(2);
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
  await page.goto(pathToFileURL(path.resolve(html)).href+'?renderAudit=1&seed=893&weatherSeed=1234&terrainSite=coast');
  await page.waitForFunction(()=>window.__flightSim?.aera.snapshot().submitted>3);
  const report=await page.evaluate(async W=>{
   window.hold=true;
   const s=window.__flightSim,{scene,camera,terrain,radiation,renderer}=s,f=terrain.forest;
   const imports=JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
   const T=await import(imports['@planet/three']);
   if(!f||f.terrain!==terrain.material)throw Error('Missing native terrain forest');
   for(const child of scene.children)child.visible=child===radiation.sky;
   if(!f.geometry)f.init(scene);
   // Use a local tangent frame in metres, detached from the last terrain
   // transform. The analytic sky still receives the spherical eye position.
   f.anchor.set(0,6371000,0);
   for(const m of [f.leaves,f.shade]){
    if(m.parent!==scene)scene.add(m);
    m.visible=true;m.position.set(0,0,0);m.updateMatrix();
   }
   const u=f.uniforms;
   if(!u.uSpeed||f.buffer.stride!==10)throw Error('Build standalone with the new vegetation shader and 10-float instance records first');
   const sun=new T.Vector3(-.62,.71,.48).normalize();
   radiation.displaySun.copy(sun);u.uSun.value.copy(sun);
   u.uUp.value.set(0,1,0);u.uRange.value=5250;u.uHorizon.value.w=0;
   u.uOceanTime.value=28;u.uFlowAlong.value.set(1,0,0);u.uBreeze.value=4;u.uWeatherHaze.value=.04;
   const ground=new T.Mesh(new T.PlaneGeometry(3000,3000),new T.MeshBasicMaterial({color:0xb2ad8a}));
   ground.rotation.x=-Math.PI/2;scene.add(ground);
   camera.up.set(0,1,0);camera.zoom=1;camera.near=.04;
   renderer.setPixelRatio(1);
   const gl=renderer.getContext();
   const names=['Narrow conifer','Wide conifer','Wide broadleaf','Upright broadleaf','Shrub','Grass tuft','Palm A','Palm B'];
   const heights=[14,13,10.5,10.9,1.65,.65,13,11],widths=[.91,.91,1.11,1.11,1.48,1.35,.8,1.06];
   const plant=(k,x,z=0,variation=.58,scale=1)=>[x,0,z,0,1,0,heights[k]*scale,k,variation,widths[k]];
   const specimens=[-29,-18,-6.5,5,12,14.35,20,30.8].map((x,k)=>plant(k,x,0,.48+.19*(k%2)));
   const close=[plant(4,-1.52),plant(5,.47,0,.42),plant(5,1.46,0,.81),plant(5,2.38,0,.26)];
   const grove=[plant(6,-10,-22),plant(7,7,-19),plant(2,16,-26),plant(0,-18,-27)];
   // Fixed positions, camera and time. Preserve the full uploaded buffer
   // when the speed changes, including shadows on the diagnostic ground.
   let seed=10983;
   const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
   for(let i=0;i<16;i++)grove.push(plant(4,(i-7.5)*1.41+rand()*.7,-rand()*6,rand(),.74+.49*rand()));
   for(let i=0;i<165;i++)grove.push(plant(5,(rand()-.5)*15,rand()*6.7-1.45,rand(),.57+.65*rand()));
   const shots={
    specimens:[specimens,0,4.5,83,5.65,20.1,3/8],
    understory:[close,0,.82,7,.7,27,9/16],
    'speed-0':[grove,0,1.78,9,2.38,41,9/16],
    'speed-85':[grove,85,1.78,9,2.38,41,9/16],
    'speed-250':[grove,250,1.78,9,2.38,41,9/16]
   };
   let reference;
   window.captureVegetation=id=>{
    const [rows,speed,y,z,aim,fov,ratio]=shots[id],H=Math.round(W*ratio);
    if(f.values.length<rows.length*10)throw Error('Insufficient forest instance storage');
    f.values.set(rows.flat());f.count=f.geometry.instanceCount=rows.length;
    f.buffer.clearUpdateRanges();f.buffer.addUpdateRange(0,rows.length*10);f.buffer.needsUpdate=true;
    u.uSpeed.value=speed;
    renderer.setSize(W,H,false);
    camera.position.set(0,y,z);camera.lookAt(0,aim,0);camera.fov=fov;camera.aspect=W/H;
    camera.updateProjectionMatrix();camera.updateMatrixWorld(true);
    radiation.prepareView(camera,camera.position.clone().add(f.anchor));
    renderer.render(scene,camera);
    if(gl.isContextLost()||gl.getError()!==gl.NO_ERROR)throw Error('WebGL error rendering '+id);
    const record={id,width:W,height:H,eye:[0,y,z],aim:[0,aim,0],fov,speedMps:speed,instances:rows.length};
    if(id.startsWith('speed-')){
     const pixels=new Uint8Array(W*H*4);gl.readPixels(0,0,W,H,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
     if(speed===0)reference=pixels;
     else{
      let changed=0;
      for(let i=0;i<pixels.length;i+=4)if(Math.abs(pixels[i]-reference[i])+Math.abs(pixels[i+1]-reference[i+1])+Math.abs(pixels[i+2]-reference[i+2])>12)changed++;
      record.changedPixelsVsStationary=changed;
     }
    }
    return {...record,png:renderer.domElement.toDataURL('image/png').split(',')[1]};
   };
   return {scope:'Controlled rows on a test plane with native forest, wind, contact shadows and sky. Speed pair isolates GPU fading. Terrain distribution and CPU culling excluded.',
    seed:893,weatherSeed:1234,three:T.REVISION,sun:sun.toArray(),wind:4,
    specimensLeftToRight:specimens.map(r=>({id:r[7],name:names[r[7]],x:r[0],heightM:r[6],widthFactor:r[9]})),
    understoryLeftToRight:close.map(r=>names[r[7]]),captures:Object.keys(shots)};
  },W);
  const results=[];
  for(const id of report.captures){
   const {png,...r}=await page.evaluate(id=>window.captureVegetation(id),id);
   fs.writeFileSync(tag+'-'+id+'.png',Buffer.from(png,'base64'));results.push(r);
   console.log(id,r.width+'x'+r.height,r.instances,'instances',r.speedMps,'m/s');
  }
  if(!(results.at(-1).changedPixelsVsStationary>0))errors.push('No visible change between stationary and 250 m/s');
  console.log('Speed comparison changed pixels',results.at(-1).changedPixelsVsStationary);
  fs.writeFileSync(tag+'.json',JSON.stringify({...report,results,errors},null,2)+'\n');
  if(errors.length)throw Error(errors.join('\n'));
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
