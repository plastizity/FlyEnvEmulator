// Offline DOM-control smoke test; no browser or third-party packages needed.
// Canvas operations are stubbed here: this test exercises the actual DOM hierarchy,
// events and UI state, not raster appearance or an end-to-end frame-rate benchmark.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const moduleAt=s=>pathToFileURL(resolve(process.argv[2]||'.',s));
const {HUD,parseWorldSeedInput,urlForWorldSeed}=await import(moduleAt('hud.js'));

const fill=()=>{}, canvas2d=new Proxy({createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)})},{get:(o,k)=>o[k]??fill});
function matches(n,s){
  if(s.startsWith('#'))return n.id===s.slice(1);
  if(s.startsWith('.'))return n.classes.has(s.slice(1));
  const m=s.match(/^(\w+)?\[data-([\w-]+)(?:="([^"]*)")?\]$/);
  return m?(!m[1]||m[1]===n.tag)&&Object.hasOwn(n.dataset,m[2])&&(m[3]===undefined||n.dataset[m[2]]===m[3]):n.tag===s;
}
class Node {
  constructor(tag){Object.assign(this,{tag,tagName:tag.toUpperCase(),children:[],dataset:{},style:{},attrs:{},classes:new Set(),listeners:{},hidden:false,disabled:false,width:300,height:150,textContent:''});this.classList={contains:s=>this.classes.has(s),add:s=>this.classes.add(s),remove:s=>this.classes.delete(s)};}
  setAttribute(k,v){this.attrs[k]=String(v);}
  set innerHTML(html){this.children=[];const stack=[this];for(const m of html.matchAll(/<(\/?)([\w-]+)([^>]*)>/g)){
    const [,end,tag,a]=m;if(end){stack.pop();continue;}
    const n=new Node(tag);for(const [,key,value] of a.matchAll(/([\w-]+)="([^"]*)"/g)){
      n.setAttribute(key,value);if(key==='id')n.id=value;else if(key==='class')value.split(' ').forEach(c=>n.classes.add(c));
      else if(key.startsWith('data-'))n.dataset[key.slice(5)]=value;else if(key==='width'||key==='height')n[key]=Number(value);
    }n.hidden=/\bhidden(?:\s|$)/.test(a);n.disabled=/\bdisabled(?:\s|$)/.test(a);stack.at(-1).appendChild(n);
    if(!a.trim().endsWith('/')&&!['br','input','img','hr'].includes(tag))stack.push(n);
  }}
  appendChild(n){n.parent=this;this.children.push(n);}
  querySelectorAll(s){const hits=[];const scan=tree=>{for(const c of tree.children){if(matches(c,s))hits.push(c);scan(c)}};scan(this);return hits;}
  querySelector(s){return this.querySelectorAll(s)[0]??null;}
  closest(s){for(let ptr=this;ptr;ptr=ptr.parent)if(matches(ptr,s))return ptr;return null;}
  getContext(){return canvas2d;}
  addEventListener(e,f){(this.listeners[e]??=[]).push(f);}
  removeEventListener(e,f){this.listeners[e]=(this.listeners[e]||[]).filter(x=>x!==f);}
  dispatchEvent(e){e.target??=this;for(const f of this.listeners[e.type]||[])f(e);if(e.bubbles)this.parent?.dispatchEvent(e);}
  click(){if(!this.disabled)this.dispatchEvent({type:'click',bubbles:true});}
  focus(){document.activeElement=this;} blur(){if(document.activeElement===this)document.activeElement=null;}
  remove(){this.parent.children=this.parent.children.filter(x=>x!==this);}
}
globalThis.document=new Node('document');globalThis.window=new Node('window');
document.body=new Node('body');document.appendChild(document.body);document.createElement=tag=>new Node(tag);
window.requestIdleCallback=globalThis.requestIdleCallback=()=>0;
globalThis.KeyboardEvent=class {constructor(type,options){Object.assign(this,{type,...options});}};

globalThis.location=new URL('https://localhost/test/index.html');
const {WORLD_SEED,WORLD_LANDMARKS}=await import(moduleAt('terrain.js'));
assert.equal(WORLD_SEED,893);
assert.ok(WORLD_LANDMARKS.length>=6);
for(const [raw,out] of [['0',0],['00042',42],['4294967295',4294967295],['4294967296',null],['-2',null],['1e9',null],['Infinity',null],['3.4',null],['',null],['hey',null]])assert.equal(parseWorldSeedInput(raw),out);
const ui=new HUD();const input=ui.root.querySelector('#fh-seed-input'),submit=ui.root.querySelector('#fh-seed-form'),random=ui.root.querySelector('#fh-random-seed'),status=ui.root.querySelector('#fh-seed-status');
assert.equal(ui.root.querySelectorAll('.fh-atlas').length,2);
let submits=0;
const enter=()=>submit.dispatchEvent({type:'submit',preventDefault(){submits++}});
let nav=[];
for(const base of ['https://demo.local/world/index.html','http://127.0.0.1:8000/','file:///C:/My%20Sites/Planet-Flight-Offline.html']){
  const href=base+'?keep=hand-off#map';window.location={href,assign(to){nav.push(to);this.href=to;}};
  const start=nav.length;
  for(const raw of ['1e5','-1','4294967296','']){input.value=raw;enter();assert.equal(nav.length,start);assert.equal(input.attrs['aria-invalid'],'true');assert.match(status.textContent,/4294967295/);}
  input.value='00000';enter();assert.equal(nav.length,start+1);assert.equal(input.attrs['aria-invalid'],'false');
  assert.equal(window.location.href,base+'?keep=hand-off&seed=0#map');
  input.value='4294967295';enter();assert.equal(window.location.href,base+'?keep=hand-off&seed=4294967295#map');
  enter();assert.equal(nav.length,start+2);assert.match(status.textContent,/已经是/);
  random.click();assert.equal(nav.length,start+3);
  const href2=new URL(nav.at(-1));assert.match(href2.searchParams.get('seed'),/^\d{1,10}$/);assert.notEqual(Number(href2.searchParams.get('seed')),WORLD_SEED);assert.equal(href2.hash,'#map');assert.equal(href2.searchParams.get('keep'),'hand-off');
}
assert.equal(urlForWorldSeed('data:text/html,x',0),null);
assert.equal(urlForWorldSeed('https://demo.local/',4294967296),null);
assert.equal(urlForWorldSeed('file:///tmp/flight.html?seed=0&seed=1#top',0),'file:///tmp/flight.html?seed=0#top');
const n=nav.length;ui.action('start');input.value='1337';random.click();enter();assert.equal(nav.length,n);
console.log(JSON.stringify({pass:true,mode:'actual HUD handlers with DOM test double; navigation captured',default:WORLD_SEED,landmarks:WORLD_LANDMARKS.length,schemes:['https','http','file'],submits,observedLocations:nav.length,invalids:4,edgeSeeds:[0,4294967295],noMidFlightNavigation:true}));
// Names from the separate visual-atmosphere module, fed by the actual HUD instrument reader.
const {Quaternion:FQuat,Vector3:FVec}=await import(moduleAt('vendor/three.module.min.js'));
const {atmosphereLabel}=await import(moduleAt('atmosphere.js'));
const pF={q:new FQuat(),pos:new FVec(),vel:new FVec(),airspeed:85,throttle:.5};
const band=ui.root.querySelector('#fh-atmo-band');const airChecks=[];
for(const [alt,lat,name] of [[-10,0,'海面以下'],[2900,0,'对流层'],[24000,0,'平流层'],[60000,0,'中间层'],[400000,0,'热层'],[610000,0,'外逸层'],[13000,90,'平流层'],[13000,0,'对流层']]){
  const a=lat*Math.PI/180; pF.pos.set((6371000+alt)*Math.cos(a),(6371000+alt)*Math.sin(a),0);
  ui.lastUi=-1e9;ui.update(pF,{aircraftId:'business',fps:45});assert.equal(band.hidden,false);assert.equal(band.textContent,atmosphereLabel(alt,Math.sin(a)));assert.equal(band.textContent,name);
  airChecks.push([alt,lat,band.textContent]);
}
for(const id of ['yacht','sub']){ui.lastUi=-1e9;ui.update(pF,{aircraftId:id});assert.equal(band.hidden,true);}
ui.lastUi=-1e9;ui.update(pF,{aircraftId:'concorde'});assert.equal(band.hidden,false);assert.equal(ui.root.querySelector('.fh-engine-name').textContent,'民用超音速 · 游戏飞行动力');assert.equal(ui.aeroLegend.hidden,false);
const css=readFileSync(moduleAt('hud.css'),'utf8');
assert.match(css,/@media \(max-width:388px\)\{#fh-shell \.fh-seed-controls\{grid-template-columns:1fr 1fr\}#fh-shell \.fh-seed-controls input\{grid-column:1 \/ -1\}\}/);
assert.match(css,/grid-template-columns:minmax\(8ch,1fr\) auto auto/);assert.match(css,/\.fh-weather\{flex-wrap:wrap;row-gap:2px\}/);
console.log(JSON.stringify({pass:true,bandCases:airChecks,hiddenOn:['yacht','sub'],concordeCard:true,staticCSS:{'320':'388px breakpoint: full-row input; two buttons on second row','390':'3 controls with flexible input; wrapping atmospheric band'},mobileScreenshot:false}));
