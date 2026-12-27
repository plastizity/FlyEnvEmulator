// A narrow foreground occluder is thinner than a cloud texel. Check both
// sides of it, the depth seen by cockpit geometry, and a full-grid bypass.
const assert=require('node:assert/strict'),{chromium}=require('playwright');
(async()=>{
 const browser=await chromium.launch(process.env.CHROMIUM_PATH?
   {executablePath:process.env.CHROMIUM_PATH,args:process.env.SOFTWARE_GL?['--use-angle=swiftshader']:[]}:
   {channel:'msedge'});
 try{
   const page=await browser.newPage({viewport:{width:384,height:216}});
   const errors=[];
   page.on('pageerror',e=>errors.push(e.message.slice(0,600)));
   page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,600))});
   await page.goto(process.argv[2]||'http://127.0.0.1:8765/Planet-Flight-Offline.html',{waitUntil:'domcontentloaded'});
   const result=await page.evaluate(async()=>{
     const imports=JSON.parse(document.querySelector('script[type="importmap"]')?.textContent||'{}').imports;
     const T=await import(imports?.['@planet/three']||'./vendor/three.module.min.js');
     const {FlightLayers}=await import(imports?.['@planet/flight-layers']||'./flight-layers.js');
     const scene=new T.Scene(),world=new T.Group(),cells=new T.Group();
     const camera=new T.PerspectiveCamera(65,2,.18,1e8);
     const r=new T.WebGLRenderer({logarithmicDepthBuffer:true,antialias:false});
     r.setSize(160,80,false);
     const gl=r.getContext(),geo=new T.PlaneGeometry(2,2);
     const square=(test,color,depth,transparent=false)=>{
       const material=new T.ShaderMaterial({transparent,depthWrite:!transparent,
         vertexShader:'void main(){gl_Position=vec4(position.xy,0.,1.);}',
         fragmentShader:'void main(){'+test+' gl_FragDepth='+depth+';gl_FragColor=vec4('+color+');}'});
       const o=new T.Mesh(geo,material);o.frustumCulled=false;return o;
     };
     const land=square('','0.,0.,1.,1.','(abs(gl_FragCoord.x-80.5)<.49?.32:1.)');
     const cloud=square('','1.,0.,0.,.50','.66',true);
     cloud.material.defines.VOLUME_3D=1;
     cloud.material.uniforms={uEye:{value:new T.Vector3(.5,.5,2)},uDims:{value:new T.Vector3(700,500,700)},
       uSteps:{value:8},uMistGain:{value:0}};
     const jet=square('if(gl_FragCoord.y<40.)discard;','0.,1.,0.,1.','.57');
     const objects=[land,cloud,jet];
     world.add(land);cells.add(cloud);scene.add(world,cells,jet);
     const layer=new FlightLayers(scene,world,null,null,cells);
     const rows=[];
     const pixel=(x,y)=>{
       const c=new Uint8Array(4);
       gl.readPixels(x,y,1,1,gl.RGBA,gl.UNSIGNED_BYTE,c);
       return Array.from(c);
     };
     try{
       for(const steps of [8,12,3]){
         layer.resize({width:160,height:80,capacityWidth:208,capacityHeight:125});
         cloud.material.uniforms.uSteps.value=steps;
         layer.render(r,scene,camera,()=>true);
         rows.push({steps,grid:layer.snapshot().cloudWidth,
           left:pixel(79,30),right:pixel(81,30),ridge:pixel(80,30),wing:pixel(81,50),behind:pixel(80,50),gl:gl.getError()});
       }
       return rows;
     }finally{
       layer.dispose(false);geo.dispose();for(const o of objects)o.material.dispose();r.dispose();
     }
   });
   assert.deepEqual(errors,[]);console.log(JSON.stringify(result));
   for(const p of result){
     assert.equal(p.grid,p.steps===12?0:107);assert.equal(p.gl,0);
     for(const c of [p.left,p.right])assert(c[0]>115&&c[1]<3&&Math.abs(c[0]-c[2])<=2);
     for(const c of [p.ridge,p.behind])assert(c[2]>240&&c[0]<3&&c[1]<3);
     assert(p.wing[1]>240&&p.wing[0]<3&&p.wing[2]<3);
   }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
