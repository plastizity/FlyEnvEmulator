// Offline DOM-control smoke test; no browser or third-party packages needed.
// Canvas operations are stubbed here: this test exercises the actual DOM hierarchy,
// events and UI state, not raster appearance or an end-to-end frame-rate benchmark.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import { HUD } from '../hud.js';
import { PROFILES,gameReheatMode } from '../profiles.js';
import { MARINE_PROFILES } from '../marine-physics.js';
import { Quaternion, Vector3 } from '../vendor/three.module.min.js';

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
  toggleAttribute(k,force){
    const on=force===undefined?!Object.hasOwn(this.attrs,k):!!force;
    if(on)this.attrs[k]='';else delete this.attrs[k];
    if(k==='hidden'||k==='disabled')this[k]=on;
    return on;
  }
  set innerHTML(html){this.children=[];const stack=[this];for(const m of html.matchAll(/<(\/?)([\w-]+)([^>]*)>/g)){
    const [,end,tag,a]=m;if(end){stack.pop();continue;}
    const n=new Node(tag);for(const [,key,value] of a.matchAll(/([\w-]+)="([^"]*)"/g)){
      n.setAttribute(key,value);if(key==='id')n.id=value;else if(key==='class')value.split(' ').forEach(c=>n.classes.add(c));
      else if(key.startsWith('data-'))n.dataset[key.slice(5)]=value;else if(key==='width'||key==='height')n[key]=Number(value);
    }n.hidden=/\bhidden(?:\s|$)/.test(a);n.disabled=/\bdisabled(?:\s|$)/.test(a);stack.at(-1).appendChild(n);
    if(!a.trim().endsWith('/')&&!['br','input','img','hr'].includes(tag))stack.push(n);
  }}
  appendChild(n){n.parent=n.parentNode=this;this.children.push(n);}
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
const state={aircraftId:'business',weatherLabel:'层云与细雨',weatherEnabled:true,afterburner:false,fps:60,altitudeAGL:1200};
const f={pos:new Vector3(6373000,0,0),vel:new Vector3(0,0,-120),q:new Quaternion(),throttle:.67,airspeed:100,mach:.301,thrustN:6700,crashed:false};
const flights=[],events=[];
const ui=new HUD({
  onAircraft(id){state.aircraftId=id;flights.push(id);if(ui.started)state.paused=false;},
  onPause(p){state.paused=p;}, onWeather(){state.weatherEnabled=!state.weatherEnabled;},
  onAfterburner(){events.push('AB');state.afterburner=!state.afterburner;},
  onAirflow(){state.airflowEnabled=!(state.airflowEnabled??true);}
});
const intro=ui.hangars.intro, help=ui.hangars.help;
const click=(n,sel)=>n.querySelector(sel).click();
const pick=(n,id)=>click(n,'[data-aircraft="'+id+'"]');
const act=k=>click(ui.root,'[data-do="'+k+'"]');
const info=k=>ui.nodes[k].textContent;
const tick=()=>{ui.lastUi=-1e9;ui.update(f,state)};
const skinBase={j20:'business',f35:'business',b2:'airliner',b21:'airliner',swan:'airliner',sr71:'business',xb70:'airliner',yf23:'business',su47:'business'};
const ids=['trainer','turboprop','business','airliner','fighter','j20','f35','b2','b21','swan','sr71','xb70','yf23','su47','concorde'];
// Snapshot the published roster order and accessibility group sizes for both dialogs.
const original=[...ids,'speedboat','yacht','sub','lun','seashadow','zumwalt','earthrace'];
const roster=[...ids,'hot-air-balloon','lz-127',...original.slice(ids.length),'hypersonic-cruiser',
 'bush','sailplane','aerobat','tug','foil','outrigger','reefpod','bathyscaphe','mantis'];
for(const panel of [intro,help]){
 assert.deepEqual(panel.querySelectorAll('[data-aircraft]').map(b=>b.dataset.aircraft),roster);
 assert.equal(panel.querySelector('.fh-fleet-tabs').attrs['aria-label'],'选择载具，共 34 款');
}
for(const [key,count] of [['air',21],['surface',9],['dive',4],['all',34]]){
 click(intro,'[data-fleet="'+key+'"]');
 assert.equal(intro.querySelectorAll('[data-aircraft]').filter(b=>!b.hidden).length,count);
 assert.equal(intro.querySelector('.fh-static-exhibit-card').hidden,key!=='all');
 assert.equal(intro.querySelector('[data-fleet="'+key+'"]').attrs['aria-pressed'],'true');
 assert.equal(ui.activeAircraft,'business','filtering must not restart the flight');
}
for(const id of roster.slice(25)){
 pick(intro,id);
 const sub=MARINE_PROFILES[id]?.kind==='submersible';
 assert.equal(info('start-label'),sub?'开始潜航':MARINE_PROFILES[id]?'出航':'起飞');
 assert.equal(intro.querySelector('.fh-extra-label').textContent,sub?'潜深上限':MARINE_PROFILES[id]?'船宽':'机长');
 assert.match(intro.querySelector('.fh-control-value').textContent,/^\d+\.\d+ (m|°)\/s$/);
}
const snap=JSON.parse(readFileSync(new URL('./hangar-roster-v15.json',import.meta.url))).cards;
assert.deepEqual(snap.map(row=>row.id),original);
for(const row of snap){
 pick(intro,row.id);const b=intro.querySelector('[data-aircraft="'+row.id+'"]');
 assert.equal(b.dataset.domain,row.domain);assert.equal(row.index,String(original.indexOf(row.id)+1).padStart(2,'0')+' / 22');
 assert.equal(intro.querySelector('.fh-index').textContent,String(roster.indexOf(row.id)+1).padStart(2,'0')+' / 34');
 assert.equal(intro.querySelector('.fh-plane-name').textContent,row.displayName);
 // V15 snapshot stays immutable; Concorde was promoted to a civil profile in V17.
 if(row.id==='concorde')assert.equal(row.template,'airliner');
 assert.equal(PROFILES[row.id]?.baseProfile||null,row.id==='concorde'?null:row.template);
}
for(const id of ids){
  const p=PROFILES[id]||PROFILES[skinBase[id]],type=p?.id||id;
  assert.ok(p,'missing profile metadata: '+id);
  assert.equal(intro.querySelectorAll('[data-aircraft]').length,34);pick(intro,id);
  if(type===id)assert.equal(intro.querySelector('.fh-plane-name').textContent,p.name);
  assert.equal(intro.querySelector('.fh-index').textContent.slice(-2),'34');
  assert.equal(intro.querySelector('.fh-ref-cruise').textContent,(p.cruiseKts*1.852).toFixed(0));
  if(skinBase[id]){
    assert.equal(intro.querySelector('.fh-engine-name').textContent,'外观版 · 无武装');
    if(id==='b21'||id==='swan'){
      assert.equal(PROFILES[id].baseProfile,'airliner');assert.match(intro.querySelector('.fh-plane-desc').textContent,/采用客机的游戏飞行模型/);
      if(id==='swan')assert.match(intro.querySelector('.fh-plane-desc').textContent,/翼形变化仅作外观动画/);
    }
    assert.match(intro.querySelector('.fh-plane-desc').textContent,/不是实机性能/);
    assert.equal(intro.querySelector('.fh-cruise-caption').textContent,'游戏巡航');
    assert.equal(intro.querySelector('.fh-size-field').hidden,true);
    assert.equal(intro.querySelector('.fh-game-engine').hidden,false);
    assert.equal(ui.abButton.hidden,gameReheatMode(id)==='off');
  }else{
    assert.equal(intro.querySelector('.fh-cruise-caption').textContent,'巡航');
    assert.equal(intro.querySelector('.fh-size-field').hidden,false);
    if(id==='concorde')assert.match(intro.querySelector('.fh-engine-name').textContent,/民用超音速/);
  }
  assert.equal(intro.querySelectorAll('[data-aircraft]').filter(x=>x.attrs['aria-pressed']==='true').length,1);
}
// Mock measured card rectangles at representative narrow viewport sizes.
 // This tests the scroll management, not a claim of raster/device validation.
for(const box of [{w:320,h:568,row:44,gap:4,window:132},{w:390,h:844,row:53,gap:5,window:190},{w:844,h:390,row:44,gap:4,window:105}]){
 const tabs=intro.querySelector('.fh-fleet-tabs'),list=intro.querySelectorAll('[data-aircraft]');
 tabs.clientHeight=box.window;tabs.scrollHeight=Math.ceil(list.length/4)*(box.row+box.gap)-box.gap;tabs.scrollTop=0;
 tabs.getBoundingClientRect=()=>({top:100,bottom:100+box.window});
 for(const [i,node] of list.entries())node.getBoundingClientRect=()=>{const top=100+Math.floor(i/4)*(box.row+box.gap)-tabs.scrollTop;return {top,bottom:top+box.row};};
 for(const id of ['sub','trainer','swan','b21','sub','business']){
   pick(intro,id);const r=list[roster.indexOf(id)].getBoundingClientRect();
   assert(r.top>=100&&r.bottom<=100+box.window,`selected card clipped at ${box.w}×${box.h}: ${id}`);
 }
}
for(const id of ['speedboat','yacht','sub','lun','seashadow','zumwalt','earthrace']){
  pick(intro,id);const p=MARINE_PROFILES[id];assert.equal(intro.querySelector('.fh-plane-name').textContent,p.name);
  assert.equal(intro.querySelector('.fh-ref-stall').textContent,(p.maxSpeedKts*1.852).toFixed(0));
  assert.equal(intro.querySelector('.fh-stall-caption').textContent,'最高航速');
  assert.equal(intro.querySelector('.fh-size-caption').textContent,'艇长');
  assert.equal(info('start-label'),id==='sub'?'开始潜航':'出航');
  assert.equal(ui.root.querySelector('[data-key="ArrowUp"]').hidden,id!=='sub');
  assert.equal(ui.root.querySelector('[data-do="boost"]').hidden,true);
  assert.equal(ui.root.querySelector('[data-do="descend"]').hidden,true);
  assert.equal(ui.root.querySelector('[data-do="airflow"]').hidden,true);
  assert.equal(ui.nodes.mach.hidden,true);
}
pick(intro,'business');assert.equal(info('start-label'),'起飞');act('start');tick();assert.equal(ui.root.dataset.state,'flying');
assert.equal(info('speed'),'360');assert.equal(info('mach'),'M 0.30');assert.equal(info('thrust'),'6.7 kN');assert.equal(info('weather-label'),state.weatherLabel);assert.ok(ui.abButton.hidden);
const before=flights.length;act('help');tick();assert.equal(state.paused,true);
assert.ok(help.querySelector('[data-do="switchAircraft"]').disabled);
pick(help,'fighter');assert.equal(flights.length,before);act('closeHelp');tick();assert.equal(state.paused,false);assert.equal(state.aircraftId,'business');
act('help');tick();assert.equal(ui.pendingAircraft,'business');
act('afterburner');assert.deepEqual(events,[]);act('weather');tick();assert.equal(info('weather-label'),'天气关闭');assert.equal(info('weather-tag'),'关闭');
act('airflow');tick();assert.equal(info('airflow-tag'),'关闭');
pick(help,'fighter');ui.elapsed=123;ui.track=[{lat:45,lon:90}];
act('switchAircraft');assert.equal(flights.at(-1),'fighter');assert.equal(flights.length,before+1);assert.equal(state.paused,false);assert.equal(ui.elapsed,0);assert.equal(ui.track.length,0);assert.equal(ui.help,false);assert.ok(ui.helpEl.hidden&&!ui.abButton.hidden);
tick();act('help');tick();act('afterburner');tick();assert.equal(info('ab-tag'),'待命');assert.ok(ui.nodes['ab-light'].hidden);
f.afterburner=true;tick();assert.equal(info('ab-tag'),'点燃');assert.ok(!ui.nodes['ab-light'].hidden);
pick(help,'trainer');act('switchAircraft');tick();assert.ok(ui.abButton.hidden&&ui.nodes['ab-light'].hidden);
act('help');tick();act('weather');tick();assert.equal(info('weather-label'),state.weatherLabel);act('closeHelp');tick();
for(const id of Object.keys(skinBase)){
  act('help');tick();pick(help,id);assert.equal(ui.pendingAircraft,id);assert.notEqual(state.aircraftId,id);
  act('switchAircraft');tick();assert.equal(state.aircraftId,id);assert.equal(ui.abButton.hidden,gameReheatMode(id)==='off');assert.equal(info('weather-label'),state.weatherLabel);
  const ne=events.length;act('afterburner');assert.equal(events.length,ne+(gameReheatMode(id)==='off'?0:1),id+' expected UI switch eligibility');
}
// Fixed-wing controls include the K tracking-camera shortcut.
assert.equal(ui.root.querySelectorAll('.fh-keylist')[0].children.length,19);
assert(ui.root.querySelector('[data-do="cinema"]'));
// A menu preview does not reroute instruments or active controls until confirmed.
act('help');tick();pick(help,'sub');assert.notEqual(state.aircraftId,'sub');assert.equal(info('primary-name'),'飞行仪表');
act('switchAircraft');f.speed=5;f.depth=12;f.waterDepth=84;f.bottomClearance=72;f.verticalSpeed=-1.2;tick();
assert.equal(info('camera'),'外部跟随');assert.equal(info('alt-title'),'当前深度');
assert.equal(info('alt-unit'),'M');assert.equal(info('alt'),'12');assert.equal(info('speed'),'18.0');assert.equal(info('agl'),'72');assert.equal(info('vs'),'−1.2');
assert.equal(ui.root.querySelector('[data-key="ArrowDown"]').textContent,'下潜');
assert.equal(ui.root.querySelector('[data-key="ArrowUp"]').textContent,'上浮');
assert(ui.abButton.hidden&&ui.nodes.mach.hidden);
assert.equal(ui.root.querySelector('.fh-keylist').children.length,13);
act('help');tick();pick(help,'yacht');act('switchAircraft');tick();assert.equal(info('alt-title'),'水域深度');assert.equal(info('alt'),'84');
assert(ui.root.querySelector('[data-key="ArrowDown"]').hidden);
assert(!ui.root.querySelector('[data-key="ArrowLeft"]').hidden);
assert.equal(ui.root.querySelector('.fh-keylist').children.length,12);
act('help');tick();pick(help,'business');act('switchAircraft');tick();
assert.equal(info('speed-title'),'真空速');assert.equal(info('alt-title'),'海拔');assert.equal(info('alt-unit'),'FT MSL');
assert(!ui.nodes.mach.hidden&&!ui.root.querySelector('[data-do="boost"]').hidden&&!ui.root.querySelector('[data-key="KeyE"]').hidden);
assert.equal(ui.root.querySelector('[data-key="ArrowDown"]').textContent,'低头');assert.equal(ui.root.querySelector('.fh-keylist').children.length,19);
// The V6 reader is a view of signed, relative-wind physics telemetry, never
// a second stall detector based on indicated speed or attitude.
const observed={civilAero:true,aoa:16.35,stallAngleDeg:14.0,stallSeverity:.547,
  controlAuthority:.666,loadFactor:1.27,indicatedSpeed:42.1,stallState:'stalled',stalled:true};
Object.assign(f,observed);tick();assert(!ui.aeroBox.hidden);assert.equal(ui.aeroBox.dataset.stage,'stalled');
assert.equal(info('aero-alpha'),'+16.4°');assert.equal(info('aero-limit'),'+14.0°');
assert.equal(info('aero-separation'),'55%');assert.equal(ui.aeroFill.style.width,'55%');
assert.equal(info('speed-unit'),'km/h TAS');assert.equal(info('speed'),'360');assert.equal(info('aero-eas'),'152');
assert.equal(info('aero-authority'),'67%');assert.equal(info('aero-load'),'+1.3×');
assert.match(info('alert'),/升力衰减，阻力增加/);
f.aoa=-15.7;f.stallAngleDeg=17.8;f.stallState='approach';f.stalled=false;f.stallSeverity=0;tick();
assert.equal(info('aero-alpha'),'−15.7°');assert.equal(info('aero-limit'),'−17.8°');
assert.equal(info('aero-separation'),'0%');assert.match(info('status'),/接近失速/);
assert.match(info('alert'),/迎角接近分离阈值/);
f.aoa=-0.01;f.stallState='normal';f.loadFactor=-.68;f.indicatedSpeed=0;tick();
assert.equal(info('aero-alpha'),'0.0°');assert.equal(info('aero-eas'),'0');assert.equal(info('aero-load'),'−0.7×');
assert(ui.nodes.alert.hidden); // even zero indicated speed is not independently called a stall
f.controlAuthority=1.01;f.loadFactor=NaN;f.indicatedSpeed=-.1;tick();
assert(Object.values(ui.aeroSlots).every(n=>n.hidden));assert(!ui.aeroBox.hidden);
Object.assign(f,observed);for(const key of ['boost','descend']){state[key]=true;tick();assert(ui.aeroBox.hidden);state[key]=false;tick();assert(!ui.aeroBox.hidden);}
f.grounded=true;tick();assert(ui.aeroBox.hidden);f.grounded=false;
f.stallState='unavailable';tick();assert(ui.aeroBox.hidden);assert(ui.nodes.alert.hidden);assert.equal(info('speed-unit'),'km/h');
f.stallState='normal';f.aoa=NaN;tick();assert(ui.aeroBox.hidden);
Object.assign(f,observed);
for(const id of ['trainer','turboprop','airliner','business','fighter','j20','f35','b2','b21','swan','sr71','xb70','yf23','su47','concorde','speedboat','yacht','sub','lun','seashadow','zumwalt','earthrace']){
  state.aircraftId=id;tick();
  const civil=['trainer','turboprop','airliner','business','concorde'].includes(id);
  assert.equal(ui.aeroBox.hidden,!civil,id+' gauge eligibility');
  assert.equal(ui.aeroLegend.hidden,!civil,id+' help legend');
}
state.aircraftId='business';f.civilAero=false;f.stalled=false;tick();assert(ui.aeroBox.hidden);
// A deck explicitly reporting no aerodynamic signal cannot leak the previous numbers.
// Surface-wave displays are centred on mean sea level, independently of
// navigation depth; an optical crest must never turn into a dive-depth change.
Object.assign(f,{marine:true,heave:-.247,waveHeight:.125,depth:0,waterDepth:41.5});
for(const id of ['speedboat','yacht']){
  state.aircraftId=id;tick();assert(!ui.waterline.hidden);assert.equal(info('wave-height'),'+0.13');assert.equal(info('vessel-heave'),'−0.25');assert.equal(info('alt'),'42');
}
state.aircraftId='sub';f.depth=12;tick();assert(ui.waterline.hidden);assert.equal(info('alt'),'12');
state.aircraftId='speedboat';f.heave=NaN;tick();assert(ui.waterline.hidden);
state.aircraftId='business';f.marine=false;tick();assert(ui.waterline.hidden);
state.subsolarLon=0;state.sunDot=1;tick();assert.equal(info('solar-local'),'12:00 · 日间');
state.subsolarLon=90;state.sunDot=.02;tick();assert.equal(info('solar-local'),'06:00 · 晨光');
state.subsolarLon=-90;state.sunDot=.02;tick();assert.equal(info('solar-local'),'18:00 · 暮光');
state.subsolarLon=180;state.sunDot=-1;tick();assert.equal(info('solar-local'),'00:00 · 夜间');
state.subsolarLon=NaN;tick();assert(ui.sunRow.hidden);
// Do not confuse selected mesh triangle counts, cockpit geometry, and total
// submitted render.info triangles for the whole scene.
const ps={gpuMs:null,gpuSupported:false,frames:16,fps:60,p50:16.6,p95:17,stages:{physics:0,effects:0,terrain:0,submit:0,hud:0}};
const ri={render:{calls:19,triangles:98345},memory:{geometries:8,textures:3}};
const perfHud=lod=>{ui.perfRead(ps,ri,960,540,.75,'locked',{tiles:12},lod);return info('perf-data');};
let perfText=perfHud({level:'medium',projectedPx:37.9,triangles:603,baseTriangles:2048});
assert.match(perfText,/整帧绘制 19 次  ·  三角形 98345/);assert.match(perfText,/中景 L1.*投影直径 38 px/);assert.match(perfText,/载具外观三角形  603  \/  原模 2,048/);
assert.match(perfHud({level:'high',projectedPx:201,triangles:900,baseTriangles:900,pending:true}),/近景 L0.*正在生成下一档/);
assert.match(perfHud({level:'low',projectedPx:.57,triangles:16,baseTriangles:900}),/远景 L2.*0.6 px/);
perfText=perfHud({level:'cockpit',projectedPx:NaN,triangles:77,baseTriangles:900});assert.match(perfText,/座舱原模（不切级）/);assert.match(perfText,/舱内模型三角形  77/);assert(!perfText.includes('原模 900'));
perfText=perfHud(null);assert.match(perfText,/载具 LOD  待读取/);assert(!perfText.includes('NaN'));
// Poses that have not changed must not resend the same three Canvas paint
// streams. A moving pose still paints at the existing instrument/map cadence.
let wall=10000;
const nativeClock=globalThis.performance;
Object.defineProperty(globalThis,'performance',{configurable:true,value:{now:()=>wall}});
const paints={};
for(const k of ['att','tape','mapCanvas']){
  const ctx=new Proxy({clearRect(){paints[k]++;}},{get:(o,v)=>o[v]??fill});
  paints[k]=0;ui[k].getContext=()=>ctx;
}
const fresh=new Vector3(.55,.66,-.44).normalize();ui.mapDirty=true;ui.lastPitch=undefined;ui.lastHeading=undefined;
ui.lastUi=0;ui.mapLast=0;ui.track=[];for(let j=0;j<120;j++){wall+=1000/60;ui.update(f,state);}
assert.deepEqual(paints,{att:1,tape:1,mapCanvas:1});
for(let i=0;i<30;i++){f.q.setFromAxisAngle(fresh,.21*i);f.pos.y+=270;wall+=60;ui.update(f,state);}
assert(paints.att>2&&paints.tape>2&&paints.mapCanvas>2);
Object.defineProperty(globalThis,'performance',{configurable:true,value:nativeClock});
ui.destroy();console.log('PASS: signed AoA, same-side threshold, separation, EAS vs TAS, authority/load, state-driven stall/degradation alerts and hidden-invalid/civil-only gating; 34 vehicle cards, scoped viewport scrolling, live O-panel LOD/triangle diagnostics, mobile controls and per-vessel telemetry with aircraft HUD restoration, incl. 9 cosmetic civilian-template variants, no real military data; keyboard guide, preview/cancel/confirm/reset, weather on/off, TAS/Mach/kN telemetry, afterburner states, previous controls.');
