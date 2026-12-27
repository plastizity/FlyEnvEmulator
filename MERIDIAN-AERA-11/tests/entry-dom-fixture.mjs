// Tests only. Start the real main/HUD, native JS geometry and both solvers.
// Simulated DOM/RAF plus a scene traversal in place of WebGL; not a pixel/FPS test.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
import vm from 'node:vm';
export async function bootEntry({href}={}){
const base=fileURLToPath(new URL('..',import.meta.url)),here=s=>pathToFileURL(resolve(base,s)).href;
const createCanvas=(w,h)=>{const noop=()=>{},ctx=new Proxy({createImageData:(x,y)=>({data:new Uint8ClampedArray(x*y*4)})},{get:(o,k)=>o[k]??noop});return {width:w,height:h,getContext:()=>ctx};};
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
  click(){if(!this.disabled)this.dispatchEvent({type:'click',bubbles:true});},setPointerCapture(){},remove(){},});
  Object.defineProperty(obj,'parentNode',{get:()=>obj.parent??null,configurable:true});
  Object.defineProperty(obj,'innerHTML',{set(h){html=h;this.children=[];parse(h,this)}, get:()=>html,configurable:true});tracker.set(obj,classes);return obj;
}
function match(n,s){if(s[0]==='#')return n.id===s.substring(1);if(s[0]==='.')return n.classList.contains(s.substring(1));if(s==='button')return n.tag==='button';const m=s.match(/^(button)?\[data-([^=\]]+)(?:="([^"]*)")?\]$/);return !!m&&(!m[1]||m[1]===n.tag)&&n.dataset[m[2]]!==undefined&&(m[3]==null||m[3]===n.dataset[m[2]]);}
function parse(h,root){const stack=[root];for(const m of h.matchAll(/<(\/?)([\w-]+)([^>]*)>/g)){const [,end,tag,attrs]=m;if(end){stack.pop();continue}
 const n=dom(tag,tag==='canvas'?createCanvas(+(attrs.match(/width="(\d+)"/)?.[1]||300),+(attrs.match(/height="(\d+)"/)?.[1]||150)):{});
 n.id=attrs.match(/\bid="([^"]+)"/)?.[1]||'';n.hidden=/(?:^|\s)hidden(?:\s|$)/.test(attrs);
 for(const [,k,v] of attrs.matchAll(/\b(aria-[\w-]+)="([^"]*)"/g))n.setAttribute(k,v);
 for(const c of (attrs.match(/\bclass="([^"]+)"/)?.[1]||'').split(/\s+/))if(c)n.classList.add(c);
 for(const [,k,v] of attrs.matchAll(/\bdata-([^=\s\]]+)="([^"]*)"/g)){
   n.dataset[k]=v; // retained for the fixture's literal attribute selector
   n.dataset[k.replace(/-([a-z])/g,(_,c)=>c.toUpperCase())]=v;
 }
 stack[stack.length-1].appendChild(n);if(!attrs.endsWith('/')&&!['input','br','img','hr'].includes(tag))stack.push(n);
}}
let q=[];globalThis.requestIdleCallback=f=>q.push(f);
globalThis.document=dom('document');document.body=dom('body');document.appendChild(document.body);document.activeElement=null;document.createElement=tag=>dom(tag,tag==='canvas'?createCanvas(300,150):{});
globalThis.window=dom('window');const auditURL=new URL(href||'https://fixture.invalid/');auditURL.searchParams.set('renderAudit','1');window.location={href:auditURL.href,assigned:null,assign(url){this.assigned=url;},reload(){this.assigned=this.href;}};window.requestIdleCallback=requestIdleCallback;globalThis.KeyboardEvent=class {constructor(type,opts){Object.assign(this,{type,...opts})}preventDefault(){}};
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
const raf=[];let now=0;
const perf={now:()=>now};const hudPerf={now:()=>now};
const fixedMath=Object.create(Math);fixedMath.random=()=>0x55aa7711/2**32;
const ctxProps={console,document,window,Math:fixedMath,Object,Array,Number,Date,ArrayBuffer,URL,performance:perf,innerWidth:1280,innerHeight:720,devicePixelRatio:1,requestAnimationFrame:fn=>raf.push(fn),requestIdleCallback:globalThis.requestIdleCallback,KeyboardEvent:globalThis.KeyboardEvent};
const context=vm.createContext(ctxProps);
const hudContext=vm.createContext({...ctxProps,performance:hudPerf});
const nativeModules={},wrappedMain={},wrappedHud={};
for(const file of ['vendor/three.module.min.js','terrain.js','flight.js','vehicle-view.js','vehicle-presentation.js','vehicle-render-demand.js','airflow.js','profiles.js','sea-wake.js','weather.js'])nativeModules['./'+file]=await import(here(file));
const THREE=nativeModules['./vendor/three.module.min.js'];
nativeModules['./vendor/three.module.min.js']={...THREE,WebGLRenderer:TraversalRenderer};
// The real canonical RenderPipeline logic (admission, products and packets)
// stays intact; inject only this deterministic traversal device at startup.
const rp=await import(here('render-pipeline.js'));
nativeModules['./render-pipeline.js']={...rp,RenderPipeline:class extends rp.RenderPipeline{
 constructor(canvas,opts){super(canvas,{...opts,now:()=>now,nativeFactory:(cv,aspect)=>{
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
const sim=window.__flightSim;assert(sim);assert.equal(sim.weatherSeed,href&&new URL(href).searchParams.has('weatherSeed')?Number(new URL(href).searchParams.get('weatherSeed')):0x55aa7711);
const hudRoot=document.querySelector('#fh-shell');assert(hudRoot);
const trigger=code=>window.dispatchEvent({type:'keydown',code,key:code.length===4?code.slice(-1).toLowerCase():code,preventDefault(){},target:window,repeat:false});
function frame(){const fn=raf.shift();assert(fn);now+=1000/60;fn(now);}
// Explicit test-only browser idle slot; ordinary frame() does not run
// background work. Cases can check native pending and completed geometry LOD.
function runIdle(){const cb=q.shift();if(!cb)return false;cb({didTimeout:false,timeRemaining:()=>5});return true;}
return {sim,hudRoot,trigger,frame,runIdle,THREE,nativeModules,here};
}
