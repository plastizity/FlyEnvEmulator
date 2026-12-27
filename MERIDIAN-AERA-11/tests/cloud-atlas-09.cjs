// Controlled inspection of the production renderer. Isolate one layer at
// a time against its native sky, with a fixed sun. No replacement shaders.
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url');
const [tag='atlas',html=path.resolve(__dirname,'../Planet-Flight-Offline.html'),tier='2',width='832',pass='ground']=process.argv.slice(2);
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
 const page=await browser.newPage({viewport:{width:1152,height:648}}),errors=[];
 page.setDefaultTimeout(120000);
 page.on('pageerror',e=>errors.push(e.message.slice(0,400)));
 page.on('console',e=>{if(e.type()==='error'){errors.push(e.text().slice(0,700));console.log(errors.at(-1))}});
 page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url().slice(0,95))});
 await page.addInitScript(()=>{const fn=requestAnimationFrame.bind(window);window.requestAnimationFrame=f=>fn(t=>{if(!window.hold||f.name!=='frame')f(t)})});
 await page.goto(pathToFileURL(path.resolve(html)).href+'?renderAudit=1&seed=893&weatherSeed=1234&terrainSite=coast');
 await page.waitForFunction(()=>window.__flightSim?.aera.snapshot().submitted>3);
 const rows=await page.evaluate(({detail,W,pass})=>{
  window.hold=true;const s=__flightSim,a=s.radiation,d=s.globalCloudDisplay,c=s.cloudVolumes,cam=s.camera,r=s.renderer,w=s.weather;
  const R=6371000,V=()=>s.origin.clone().set(0,0,0);
  r.setPixelRatio(1);r.setSize(W,W*9/16,false);
  for(const item of s.scene.children)item.visible=item===a.sky||item===d.middle||item===c.group;
  cam.position.set(0,0,0);cam.fov=54;cam.aspect=16/9;cam.zoom=1;cam.updateProjectionMatrix();
  d.setDetail(detail);c.setQuality(detail===0?'high':detail===1?'balanced':'economy');
  const layers={Sc:'low',St:'low',Ns:'low',Ac:'mid',As:'mid',Ci:'high',Cc:'high',Cs:'high'};
  const options={};const time=60;
  for(let i=0;i<42000;i++){
   const y=1-2*(i+.5)/42000,f=Math.sqrt(1-y*y),p=V().set(f*Math.cos(i*2.39996),y,f*Math.sin(i*2.39996));
   for(const layer of ['low','mid','high']){
    const info=w.cloudDeckClassAt(p,time,layer),g=info.genus;
    if(layers[g]!==layer||info.presence<.87||info.weight<.99||Math.abs(y)>.86)continue;
    if(info.humidity<(g==='Ns'?.78:.65)||info.humidity>(g==='Ns'?.93:.86))continue;
    (options[g]??=[]).push({point:p.toArray(),humidity:info.humidity,weight:info.weight});
   }
  }
  function basis(n){
   const east=V().set(n.z,0,-n.x).normalize(),north=V().crossVectors(n,east);
   return {east,north};
  }
  function shoot(eye,dir,sun){
   const up=eye.clone().normalize();
   cam.up.copy(up);cam.lookAt(dir);cam.updateMatrixWorld(true);
   a.displaySun.copy(sun);a.prepareView(cam,eye);d.prepareView(eye,eye,time);
   let u=a.sky.material.uniforms;
   for(let k of ['uOptHumidity','uWeatherHaze','uImmersion','uHaze','uFog'])if(u[k]?.value!=null&&typeof u[k].value==='number')u[k].value=0;
   r.render(s.scene,cam);
   return r.domElement.toDataURL().split(',')[1];
  }
  w.sample(s.origin,time);
  window.setProbe=([index,view])=>{
   pass=view;
   d.setDetail(index);c.setQuality(index===0?'high':index===1?'balanced':'economy');
  };
  window.probe=(id,chosen=0)=>{
   const layer=layers[id];
   d.middle.visible=!!layer;c.group.visible=!layer;
   if(layer){
    const list=options[id];if(!list?.length)throw Error(id+' absent');
    if(pass==='equator')chosen=list.reduce((m,v,i)=>Math.abs(v.point[1])<Math.abs(list[m].point[1])?i:m,0);
    const location=list[chosen%list.length],up=V().fromArray(location.point),{east,north}=basis(up);
    const alt=pass==='top'?20000:layer==='high'?4500:layer==='mid'?900:150;
    const eye=up.clone().multiplyScalar(R+alt),dir=north.clone().addScaledVector(up,pass==='top'?-.6:.85).normalize();
    const sun=north.clone().multiplyScalar(.54).addScaledVector(east,.82).addScaledVector(up,.59).normalize();
    if(id==='Cs'||id==='As')sun.copy(north).addScaledVector(east,.32).addScaledVector(up,.81).normalize();
    d.middle.material.visible=layer==='mid';d.low.material.visible=layer==='low';d.high.material.visible=layer==='high';
    const png=shoot(eye,dir,sun);
    return {id,alt,layer,chosen,...location,png};
   }
   const v=V();w.frontDirection(id==='Cb'?1:0,time,v);
   const origin=v.multiplyScalar(R+2650);c.update(origin,origin,time,true);
   const name=id==='Cb'?'front-1':'front-0';
   const src=c._live.find(x=>x.id===name);
   if(!src)throw Error(name+' missing '+c._live.map(a=>a.id));
   const up=src.up.clone(),sun=src.x.clone().multiplyScalar(.78).addScaledVector(src.z,.17).addScaledVector(up,.54).normalize();
   const h=src.base+.31*(src.top-src.base);
   const eye=up.clone().multiplyScalar(R+h).addScaledVector(src.z,src.w*.83).addScaledVector(src.x,src.w*.27);
   const dir=src.center.clone().sub(eye).normalize();
   const png=shoot(eye,dir,sun);
   c.update(eye,eye,time,true);
   const index=c._live.findIndex(x=>x.id===name);
   if(index<0)throw Error('lost '+name);
   for(const [i,m] of c.group.children.entries())m.visible=i===index;
   return {id,layer:'volume',alt:h,point:up.toArray(),source:name,type:src.visualGenus,species:src.species,png:shoot(eye,dir,sun)};
  };
  return Object.fromEntries(Object.keys(options).map(k=>[k,options[k].length]));
 },{detail:+tier,W:+width,pass});
 if(Object.values(rows).some(x=>!x))throw Error('Missing genus');
 const views=pass==='suite' ? [[2,'ground',tag],[1,'equator',tag+'-equator'],[0,'top',tag+'-top']] : [[+tier,pass,tag]];
 for(const [index,view,base] of views){
 await page.evaluate(pair=>window.setProbe(pair),[index,view]);
 const results=[];
 const cases={Sc:0,St:0,Ns:0,Ac:0,As:0,Ci:0,Cc:0,Cs:0,Cu:0,Cb:0};
 for(const [id,loc] of Object.entries(cases)){
  const {png,...record}=await page.evaluate(([k,i])=>window.probe(k,i),[id,loc]);
  fs.writeFileSync(base+'-'+id+'.png',Buffer.from(png,'base64'));results.push(record);
  if(errors.length)throw Error(errors[0]);
 }
 console.log(base,index,view,results.length,'captures');
 fs.writeFileSync(base+'.json',JSON.stringify({detail:index,width:+width,pass:view,results,errors},null,2));
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
