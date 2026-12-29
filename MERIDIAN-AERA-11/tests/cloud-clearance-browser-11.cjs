// Serve the source directory or a standalone HTML. Compare rays in one WebGL2
// context, including depth from the first 2% of optical extinction.
const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch(process.env.CHROMIUM_PATH?
   {executablePath:process.env.CHROMIUM_PATH,args:process.env.SOFTWARE_GL?['--use-angle=swiftshader']:[]}:
   {channel:'msedge'});
 try{
  const page=await browser.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,1000));});
  const base=new URL(process.argv[2]||'http://127.0.0.1:8765/');
  const url=new URL('cloud-probe.html',base);
  // Reuse only the built import map. Starting the full game here would add
  // a second render loop and change the WebGL test conditions.
  let body='<link rel="icon" href="data:,">';
  if(base.pathname.endsWith('.html')){
   const pageSource=await page.request.get(base.href);
   assert(pageSource.ok(),base.href);
   const map=(await pageSource.text()).match(/<script type="importmap">[\s\S]*?<\/script>/);
   if(map)body+=map[0];
  }
  await page.route(url.href,route=>route.fulfill({contentType:'text/html',body}));
  await page.goto(url.href);
  const result=await page.evaluate(async()=>{
   const packed=!!document.querySelector('script[type=importmap]');
   const load=name=>import(packed?'@planet/'+name:name==='three'?'./vendor/three.module.min.js':'./'+name+'.js');
   const T=await load('three');
   const {CloudVolumes}=await load('cloud-volumes'),{GlobalCloudDisplay}=await load('global-cloud-display');
   const {WeatherSystem}=await load('weather'),{WeatherPresentation}=await load('weather-presentation');
   const {FlightLayers}=await load('flight-layers'),{findSeaFront}=await load('ocean-floor');
   const {bindTerrainCloudShadow,shadowUniforms}=await load('cloud-shadow');
   const W=192,H=108,R=6371000,V=()=>new T.Vector3();
   const r=new T.WebGLRenderer({logarithmicDepthBuffer:true,alpha:true});
   const target=new T.WebGLRenderTarget(W,H,{depthTexture:new T.DepthTexture(W,H)});
   const depth=new T.WebGLRenderTarget(W,H),camera=new T.PerspectiveCamera(65,W/H,.18,1e8);
   const geom=new T.PlaneGeometry(2,2),material=new T.ShaderMaterial({
     uniforms:{z:{value:target.depthTexture}},
     vertexShader:'void main(){gl_Position=vec4(position.xy,0.,1.);}',
     fragmentShader:'uniform highp sampler2D z;void main(){float d=texelFetch(z,ivec2(gl_FragCoord.xy),0).r;gl_FragColor=vec4(fract(d*vec3(1.,256.,65536.)),1.);}'});
   const readDepth=new T.Mesh(geom,material);readDepth.frustumCulled=false;
   const bytes=()=>new Uint8Array(W*H*4),rows=[],sea=[];
   r.setClearColor(0,0);
   function render(root,depthToo){
    r.setRenderTarget(target);r.render(root,camera);
    const pixels=bytes(),z=depthToo?bytes():[];
    r.readRenderTargetPixels(target,0,0,W,H,pixels);
    if(depthToo){r.setRenderTarget(depth);r.render(readDepth,camera);r.readRenderTargetPixels(depth,0,0,W,H,z);}
    return {pixels,z};
   }
   function compare(label,optimized,reference){
    let max=0,changed=0,depthDelta=0,coverage=0;
    for(let i=0;i<reference.pixels.length;i++){
      const delta=Math.abs(optimized.pixels[i]-reference.pixels[i]);
      max=Math.max(max,delta);if(delta)changed++;
      if(i%4===3&&reference.pixels[i])coverage++;
      if(optimized.z[i]!==reference.z[i])depthDelta++;
    }
    return {label,coverage,max,changed,depthDelta};
   }
   const sun=V(),moon={value:V().set(-1,.35,.1).normalize()};
   const atlasWork={ready:load('cloud-atlas').then(m=>m.bakeCloudAtlas())};
   for(const seed of [893,35]){
    const scene=new T.Scene(),wx=new WeatherSystem(seed),weather=new WeatherPresentation(scene,wx),decks=new GlobalCloudDisplay();
    const descriptor=decks.attach(scene,sun,moon);weather.bindCloudMaterial(descriptor);
    const terrain=new T.ShaderMaterial({uniforms:shadowUniforms(decks.texture)});
    const cells=new CloudVolumes(scene,sun,wx,{atlasWork,cloudTile:decks.texture,billows:decks.billows});
    await cells.ready;
    const shadows=bindTerrainCloudShadow(terrain,descriptor,cells);
    const layers=new FlightLayers(scene,new T.Group(),null,null,cells.group);
    const {data,width,height,depth:layersZ}=cells.clearance.image;
    const full=new T.Data3DTexture(new Uint8Array(data.length),width,height,layersZ);
    full.format=T.RedFormat;full.needsUpdate=true;
    const home=cells._home.clone().multiplyScalar(R+1325);
    sun.copy(cells._home);
    cells.update(home,home,0);
    const storm=cells._live.find(o=>o.id==='front-1'),core=storm.core.clone();
    const along=storm.z.clone(),edge=core.clone().addScaledVector(along,-cells._position(storm,core).z*storm.d);
    const views=seed===893?[
      ['coast',home,.55],['cockpit',home,.015],['outer',edge.clone().addScaledVector(along,-181),.055],
      ['inner',edge.clone().addScaledVector(along,-179),.055],['core',core,-.02],['high',home,.20],
      ['bank',home,-.05],['morph',home,.35],['auto',home,.04]
    ]:['front','storm'].map(name=>[name,findSeaFront(wx,0,name==='storm').unit.multiplyScalar(R+6),.41]);
    for(const [label,eye,mu] of views){
      const up=eye.clone().normalize(),dir=cells._forward.clone();
      if(label==='outer'||label==='inner'||label==='core')dir.copy(along);
      else if(seed===35)dir.subVectors(core,eye).normalize();
      else if(label!=='cockpit')dir.addScaledVector(up,-.135);
      camera.up.copy(up);camera.lookAt(dir);
      if(label==='bank')camera.rotateZ(.7);
      camera.updateMatrixWorld();
      sun.copy(cells._forward).multiplyScalar(Math.sqrt(1-mu*mu)).addScaledVector(cells._home,mu).normalize();
      const time=label==='morph'?600:0;
      cells.setQuality(label==='high'?'high':label==='auto'?'balanced':'medium');
      decks.prepareView(eye,eye,time);
      weather.update({pos:eye,time},eye,0,0,camera,true);
      const immersion=cells.update(eye,eye,time,true,camera);
      shadows.update({enabled:true,quality:'standard',cameraWorld:eye});
      const separate=layers.useCloudTarget(camera);
      const materials=cells.group.children.map(o=>o.material);
      for(const m of materials){m.depthWrite=true;m.depthFunc=T.AlwaysDepth;}
      const actual=render(cells.group,true);
      // Zero clearance always forces the full original integration window.
      for(const m of materials)m.uniforms.uClearance.value=full;
      const reference=render(cells.group,true);
      for(const m of materials)m.uniforms.uClearance.value=cells.clearance;
      rows.push({...compare(label,actual,reference),immersion,separate});
      if(['coast','cockpit','bank','front','storm'].includes(label)){
        const original=[decks.middle,decks.low,decks.high].map(o=>o.material);
        const visible=render(decks.middle,false);
        // Compare each early return with discarding at its old site.
        const source=original.map(m=>m.fragmentShader);
        original.forEach((m,i)=>{m.fragmentShader=source[i].replaceAll('return false;','discard;');m.needsUpdate=true;});
        const all=render(decks.middle,false);
        original.forEach((m,i)=>{m.fragmentShader=source[i];m.needsUpdate=true;});
        rows.push(compare(label+' decks',visible,all));
      }
      if(seed===35)sea.push({label,shadow:terrain.uniforms.uStormCentre0.value.w});
    }
    full.dispose();shadows.dispose();layers.dispose(false);
    cells.dispose();weather.dispose();decks.dispose();terrain.dispose();
   }
   const gl=r.getContext().getError();
   target.dispose();depth.dispose();geom.dispose();material.dispose();r.dispose();
   return {rows,sea,gl};
  });
  console.log(JSON.stringify(result));assert.deepEqual(errors,[]);assert.equal(result.gl,0);
  for(const row of result.rows){
   assert(row.coverage>0&&row.max<=1&&row.depthDelta===0,JSON.stringify(row));
  }
  const byName=label=>result.rows.find(row=>row.label===label);
  assert(byName('outer').separate&&!byName('inner').separate&&!byName('high').separate);
  assert(byName('core').immersion>.1&&!byName('core').separate);
  assert(result.sea.every(p=>p.shadow>0));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
