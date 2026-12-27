// Independent fixed-workload CPU acceptance harness (not a true browser/FPS test).
// Runs the actual main.js and HUD entry at deterministic simulated 60Hz. Three's
// GPU renderer is replaced by a scene-graph traversal. DOM is a small fixture,
// Canvas2D is optional native Skia (stub otherwise). No WebGL/image-time claims.
// node --experimental-vm-modules tests/entry-replay.mjs [project-root]
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
import vm from 'node:vm';
import {performance as wallClock} from 'node:perf_hooks';
const req=createRequire(import.meta.url);
const base=resolve(process.argv[2]||fileURLToPath(new URL('..',import.meta.url)));
const here=(s)=>pathToFileURL(resolve(base,s)).href;
let createCanvas,canvasLabel;
try{if(process.env.MERIDIAN_CANVAS==='stub')throw Error('forced');({createCanvas}=req('@napi-rs/canvas'));canvasLabel='native skia';}
catch{canvasLabel='stub';createCanvas=(w,h)=>{const stub=new Proxy({createImageData:(x,y)=>({data:new Uint8ClampedArray(x*y*4)})},{get:(o,k)=>o[k]??(()=>{})});return {width:w,height:h,getContext:()=>stub};};}
const tracker=new WeakMap();
function dom(tag='div',host={}) {
  let html=''; const handlers={},classes=new Set();const obj=Object.assign(host,{tag,tagName:tag.toUpperCase(),dataset:{},style:{},children:[],id:'',textContent:'',hidden:false,
  classList:{add:k=>classes.add(k),remove:k=>classes.delete(k),contains:k=>classes.has(k)},
  addEventListener(k,f){(handlers[k]??=[]).push(f)},removeEventListener(k,f){handlers[k]=(handlers[k]||[]).filter(x=>x!==f)},
  dispatchEvent(e){e.target??=this;for(const h of handlers[e.type]||[])h(e);if(e.bubbles)this.parent?.dispatchEvent(e);return true},
  querySelectorAll(sel){const list=[];function rec(c){for(const n of c.children){if(match(n,sel))list.push(n);rec(n)}}rec(this);return list},
  querySelector(sel){return this.querySelectorAll(sel)[0]??null},closest(sel){for(let n=this;n;n=n.parent)if(match(n,sel))return n;return null},
  appendChild(n){this.children.push(n);n.parent=this},setAttribute(k,v){(this.attrs??={})[k]=String(v);},getAttribute(k){return this.attrs?.[k]??null;},removeAttribute(k){if(this.attrs)delete this.attrs[k];if(k==='hidden')this.hidden=false;},hasAttribute(k){return k==='hidden'?this.hidden:Object.hasOwn(this.attrs||{},k);},toggleAttribute(k,force){const on=force===undefined?!this.hasAttribute(k):!!force;if(on){this.setAttribute(k,'');if(k==='hidden')this.hidden=true;}else this.removeAttribute(k);return on;},
  focus(){document.activeElement=this},blur(){if(document.activeElement===this)document.activeElement=null},
  click(){this.dispatchEvent({type:'click',bubbles:true});},setPointerCapture(){},remove(){},});
  Object.defineProperty(obj,'innerHTML',{set(h){html=h;this.children=[];parse(h,this)}, get:()=>html,configurable:true});tracker.set(obj,classes);return obj;
}
function match(n,s){if(s[0]==='#')return n.id===s.substring(1);if(s[0]==='.')return n.classList.contains(s.substring(1));if(s==='button')return n.tag==='button';const m=s.match(/^(button)?\[data-([^=\]]+)(?:="([^"]*)")?\]$/);return !!m&&(!m[1]||m[1]===n.tag)&&n.dataset[m[2]]!==undefined&&(m[3]==null||m[3]===n.dataset[m[2]]);}
function parse(h,root){const stack=[root];for(const m of h.matchAll(/<(\/?)([\w-]+)([^>]*)>/g)){const [,end,tag,attrs]=m;if(end){stack.pop();continue}
 const n=dom(tag,tag==='canvas'?createCanvas(+(attrs.match(/width="(\d+)"/)?.[1]||300),+(attrs.match(/height="(\d+)"/)?.[1]||150)):{});
 n.id=attrs.match(/\bid="([^"]+)"/)?.[1]||'';n.hidden=/(?:^|\s)hidden(?:\s|$)/.test(attrs);
 for(const c of (attrs.match(/\bclass="([^"]+)"/)?.[1]||'').split(/\s+/))if(c)n.classList.add(c);
 for(const [,k,v] of attrs.matchAll(/\bdata-([^=\s\]]+)="([^"]*)"/g))n.dataset[k]=v;
 stack[stack.length-1].appendChild(n);if(!attrs.endsWith('/')&&!['input','br','img','hr'].includes(tag))stack.push(n);
}}
let q=[];globalThis.requestIdleCallback=f=>q.push(f);
globalThis.document=dom('document');document.body=dom('body');document.appendChild(document.body);document.activeElement=null;document.createElement=tag=>dom(tag,tag==='canvas'?createCanvas(300,150):{});
globalThis.window=dom('window');window.location={href:'https://fixture.invalid/?renderAudit=1'};window.requestIdleCallback=requestIdleCallback;globalThis.KeyboardEvent=class {constructor(type,opts){Object.assign(this,{type,...opts})}};
const simCanvas=dom('canvas');simCanvas.id='flight-view';simCanvas.width=1280;simCanvas.height=720;
const stubGl={getExtension:()=>null};simCanvas.getContext=k=>k==='webgl2'?stubGl:null; document.body.appendChild(simCanvas);
for(const id of ['unsupported','unsupported-reason']){const el=dom('div');el.id=id;document.body.appendChild(el);}
class TraversalRenderer{
 constructor(o){this.opts=o;this.renders=0;this.domElement=o.canvas;this.info={render:{calls:0,triangles:0,points:0,lines:0},memory:{geometries:0,textures:0}};this.extensions={has:()=>false,get:()=>null};this.capabilities={isWebGL2:true,precision:'highp',logarithmicDepthBuffer:true};this.viewport=[0,0,o.canvas.width,o.canvas.height];this.scissor=[0,0,o.canvas.width,o.canvas.height];this.autoClear=this.autoClearColor=this.autoClearDepth=this.autoClearStencil=this.sortObjects=true;this.xr={enabled:false};}
 getContext(){return stubGl;}getPixelRatio(){return this.pixelRatio;} setPixelRatio(x){this.pixelRatio=x;}
 setSize(w,h){this.width=w;this.height=h;this.domElement.width=w*this.pixelRatio;this.domElement.height=h*this.pixelRatio;this.viewport=[0,0,w,h];}
 getDrawingBufferSize(v){return v.set(this.domElement.width,this.domElement.height);}
 getRenderTarget(){return null;}getViewport(v){return v.fromArray(this.viewport);}getScissor(v){return v.fromArray(this.scissor);}getScissorTest(){return false;}dispose(){}
 render(scene,camera){assert(scene.isScene&&camera.isCamera);scene.updateMatrixWorld();this.renders++;}
}
const raf=[];let now=0,tWall=wallClock.now();
const perf={now:()=>now+wallClock.now()-tWall};const hudPerf={now:()=>now};
const fixedMath=Object.create(Math);fixedMath.random=()=>0x55aa7711/2**32;
const ctxProps={console,document,window,Math:fixedMath,Object,Array,Number,Date,ArrayBuffer,URL,performance:perf,innerWidth:1280,innerHeight:720,devicePixelRatio:1,requestAnimationFrame:fn=>raf.push(fn),requestIdleCallback:globalThis.requestIdleCallback,KeyboardEvent:globalThis.KeyboardEvent};
const context=vm.createContext(ctxProps);
const hudContext=vm.createContext({...ctxProps,performance:hudPerf});
const nativeModules={},wrappedMain={},wrappedHud={};
for(const file of ['vendor/three.module.min.js','terrain.js','flight.js','vehicle-view.js','vehicle-presentation.js','terra-display.js','airflow.js','profiles.js','sea-wake.js','weather.js'])nativeModules['./'+file]=await import(here(file));
const THREE=nativeModules['./vendor/three.module.min.js'];
nativeModules['./vendor/three.module.min.js']={...THREE,WebGLRenderer:TraversalRenderer};
// The real canonical RenderPipeline logic (admission, products and packets)
// stays intact; inject only this deterministic traversal device at startup.
const rp=await import(here('render-pipeline.js'));
nativeModules['./render-pipeline.js']={...rp,RenderPipeline:class extends rp.RenderPipeline{
 constructor(canvas,opts){super(canvas,{...opts,now:()=>perf.now(),nativeFactory:(cv,aspect)=>{
   const renderer=new TraversalRenderer({canvas:cv,context:stubGl});
   renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.12;
   const scene=new THREE.Scene();scene.background=new THREE.Color(0x020612);
   return {gl:stubGl,renderer,scene,camera:new THREE.PerspectiveCamera(65,aspect,.18,100000000)};
 }});}
}};


function synthetic(spec,exports,ctx){const names=Object.keys(exports);return new vm.SyntheticModule(names,function(){for(const n of names)this.setExport(n,exports[n]);},{context:ctx,identifier:spec});}
async function linker(spec,out,ctx){const ex=nativeModules[spec]??await import(here(spec));return out[spec]??=synthetic(spec,ex,ctx);}
const hudMod=new vm.SourceTextModule(readFileSync(resolve(base,'hud.js'),'utf8'),{context:hudContext,identifier:'hud.js'});
await hudMod.link(s=>linker(s,wrappedHud,hudContext));await hudMod.evaluate();nativeModules['./hud.js']=hudMod.namespace;
const entry=new vm.SourceTextModule(readFileSync(resolve(base,'main.js'),'utf8'),{context,identifier:'main.js'});
await entry.link(s=>linker(s,wrappedMain,context));await entry.evaluate();
const sim=window.__flightSim;assert(sim);assert.equal(sim.weatherSeed,0x55aa7711);
const hudRoot=document.querySelector('#fh-shell');assert(hudRoot);hudRoot.querySelector('[data-do="start"]').click();
const trigger=code=>window.dispatchEvent({type:'keydown',code,key:code.length===4?code.slice(-1).toLowerCase():code,preventDefault(){},target:window,repeat:false});
function frame(){const fn=raf.shift();assert(fn);now+=1000/60;tWall=wallClock.now();fn(now);}
const {surfaceFixture}=await import(here("tests/environment-owner-fixture.mjs"));
const {Vector3,Raycaster,Vector2}=THREE,{R,elevation,COAST_SPAWN}=nativeModules['./terrain.js'],v=(x,y,z)=>new Vector3(x,y,z),deg=Math.PI/180;
const u=v(Math.cos(COAST_SPAWN.lat*deg)*Math.cos(COAST_SPAWN.lon*deg),Math.sin(COAST_SPAWN.lat*deg),-Math.cos(COAST_SPAWN.lat*deg)*Math.sin(COAST_SPAWN.lon*deg)),east=v(-Math.sin(COAST_SPAWN.lon*deg),0,-Math.cos(COAST_SPAWN.lon*deg)),north=v().crossVectors(u,east),hd=COAST_SPAWN.heading*deg,forward=north.clone().multiplyScalar(Math.cos(hd)).addScaledVector(east,Math.sin(hd)),right=east.clone().multiplyScalar(Math.cos(hd)).addScaledVector(north,-Math.sin(hd));
const coast=(along,across)=>u.clone().multiplyScalar(R).addScaledVector(forward,along*1000).addScaledVector(right,across*1000).normalize();
const scenarios=[['departure',u,3500,0],['skim',coast(0,-4),8,0],['rain',coast(sim.weather.cells[1].x,sim.weather.cells[1].y),3000,1],['orbit',u,400000,2]];
const accum={},keys=['physics','terrain','weather','airflow','wake','visuals','hud','sceneGraph'];let samples=null;
function wrap(obj,method,k){const f=obj[method];assert.equal(typeof f,'function',method);obj[method]=function(...args){if(!samples)return f.apply(this,args);const t=wallClock.now();try{return f.apply(this,args);}finally{accum[k]+=wallClock.now()-t;}};}
wrap(sim.flight,'step','physics');wrap(sim.terrain,'prepareView','terrain');wrap(sim.weather,'sample','weather');wrap(sim.weatherDisplay,'update','weather');wrap(sim.vehicleView,'prepareVehicle','visuals');wrap(sim.vehiclePresentation,'prepareFrame','visuals');wrap(sim.radiation,'prepareView','visuals');wrap(sim.globalCloudDisplay,'prepareView','visuals');wrap(sim.effectAudit.airflow,'update','airflow');wrap(sim.effectAudit.seaWake,'update','wake');wrap(hudMod.namespace.HUD.prototype,'update','hud');wrap(sim.renderer,'render','sceneGraph');
function stats(x){const a=x.slice().sort((u,v)=>u-v),pct=q=>a[Math.ceil(a.length*q)-1];return {p50:pct(.5),p95:pct(.95),p99:pct(.99),mean:a.reduce((x,y)=>x+y,0)/a.length};}
const r6=x=>Math.round(x*1e6)/1e6,r7=x=>Math.round(x*1e7)/1e7;
function snapshot(){
 const eye=sim.camera.position.clone().add(sim.origin);let settles=0;
 const paused=sim.paused,beforeClock=sim.worldSeconds,beforeFlight=sim.flight.time,beforeCamera=sim.camera.position.clone(),beforeOrientation=sim.camera.quaternion.clone(),beforeOrigin=sim.origin.clone();
 if(sim.terrain.stats.pending&&!paused)trigger('KeyP');
 while(sim.terrain.stats.pending&&settles++<2200)frame();
 if(!paused&&sim.paused)trigger('KeyP');
 assert.equal(sim.worldSeconds,beforeClock);assert.equal(sim.flight.time,beforeFlight);
 assert(sim.camera.position.distanceTo(beforeCamera)<1e-7&&sim.camera.quaternion.angleTo(beforeOrientation)<1e-7&&sim.origin.distanceTo(beforeOrigin)===0,'settle must preserve terminal camera/world pose');
 assert(!sim.terrain.stats.pending,'Terrain must settle before visible-surface comparison');
 sim.scene.updateMatrixWorld(true);
 const cast=group=>{const out=[];for(const y of [-.8,-.25,.1,.45])for(const x of [-.8,-.4,0,.4,.8]){const ray=new Raycaster();ray.setFromCamera(new Vector2(x,y),sim.camera);const hit=ray.intersectObjects(group.children,false)[0];out.push(hit?+hit.distance.toFixed(3):null);}return out;};
 const liveRays=cast(sim.terrain.group),liveLevel=sim.terrain.stats.maxLevel,liveTiles=sim.terrain.stats.tiles;
 // During a moving trajectory the identical split budget uses elapsed CPU ms;
 // different machine timing can leave different hysteresis in both V3 and V4.
 // Compare canonical fully converged coverage starting from empty caches at
 // exactly the same terminal pose, in addition to reporting live ray differences.
 const exactScene=new THREE.Scene(),sun=v(1,.5,0).normalize();
 const converged=surfaceFixture(exactScene,sun),exact=converged.terra;let it=0;
 do{converged.prepareTerrainOnly(eye,sim.origin);}while(exact.stats.pending&&++it<2200);
 assert(!exact.stats.pending);exactScene.updateMatrixWorld(true);
 const rays=cast(exact.group),tiles=exact.stats.tiles,maxLevel=exact.stats.maxLevel;converged.dispose();
 const f=sim.flight;const wx=sim.weather.sample(f.pos,f.time);
 return {pos:f.pos.toArray().map(r6),vel:f.vel.toArray().map(r6),q:f.q.toArray().map(r7),camPos:sim.camera.position.toArray().map(r6),camQ:sim.camera.quaternion.toArray().map(r7),rays,tiles,maxLevel,liveRays,liveTiles,liveLevel,wx:[wx.label,r6(wx.haze),r6(wx.precipitation),...wx.wind.toArray().map(r6)],wakes:sim.effectAudit.seaWake.stats.waves,mist:sim.effectAudit.seaWake.stats.spray,simTime:r6(f.time),dims:[sim.renderer.domElement.width,sim.renderer.domElement.height],scale:sim.renderScale,crashed:f.crashed};
}
const report={note:'CPU wall time per fixed simulated frame; no WebGL rasterization or browser FPS. Terrain/decor/HUD real JS; DOM fixture; Canvas2D '+canvasLabel+'. Render field is only Three.js scene matrix traversal.',seed:sim.weatherSeed,resolution:[1280,720],samplesPerScene:360,scenes:{}};
for(let i=0;i<3;i++)frame(); // synchronize startup before reset; exclude cold boot
for(const [name,where,h,mode] of scenarios){
 sim.reset();const opts={azimuth:0,elevation:.38,distance:60};while(sim.mode!==mode)trigger('KeyC');sim.effectAudit.seaWake.reset();
 const wx=sim.weather.sample(where.clone().multiplyScalar(R+h),0);sim.flight.reset(where,COAST_SPAWN.heading,h,wx.wind);
 for(let i=0;i<100;i++)frame();
 for(let n=0;q.length&&n<5000;n++){q.shift()({timeRemaining:()=>4});} // finish the same deterministic HUD map off the timed section
 for(let i=0;i<20;i++)frame();
 samples={total:[],...Object.fromEntries(keys.map(s=>[s,[]]))};
 for(let i=0;i<report.samplesPerScene;i++){for(const k of keys)accum[k]=0;const t=wallClock.now();frame();samples.total.push(wallClock.now()-t);for(const k of keys)samples[k].push(accum[k]);}
 const costs=Object.fromEntries(Object.entries(samples).map(([k,a])=>[k,stats(a)]));samples=null;const state=snapshot();
 assert.equal(state.scale,1);assert.deepEqual(state.dims,report.resolution);assert.equal(state.crashed,false);report.scenes[name]={costs,state};
}
assert(report.scenes.skim.state.wakes>0);assert(report.scenes.rain.state.wx[2]>.5);assert.equal(report.scenes.orbit.state.wx[2],0);assert.equal(report.scenes.orbit.state.wakes,0);
// Test the actual keyboard/DOM panel separately; never use this artificial RAF
// cadence as a performance result. Unsupported GPU timers must stay unknown.
{
 trigger('KeyO');assert.equal(sim.renderPipeline.snapshot().profileEnabled,true);for(let i=0;i<80;i++)frame();
 const box=hudRoot.querySelector('#fh-perf'),data=hudRoot.querySelector('#fh-perf-data');
 assert(!box.hidden);assert.match(data.textContent,/1280 × 720/);assert.match(data.textContent,/P95/);assert.match(data.textContent,/GPU.*不支持/);
 assert.equal(sim.renderPipeline.perfSnapshot().gpuMs,null);
 box.querySelector('[data-do="scale"]').click();assert.equal(sim.scaleMode,'locked');
 box.querySelector('[data-do="scale"]').click();assert.equal(sim.scaleMode,'1x');
 assert.equal(sim.renderScale,1);trigger('KeyO');assert(!sim.renderPipeline.snapshot().profileEnabled&&box.hidden);report.diagnostics='PASS (non-GPU fixture)';
}
console.log(JSON.stringify(report));
