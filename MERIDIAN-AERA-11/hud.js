/**
 * Meridian · flight instruments. Only display angles are derived; the aircraft
 * attitude is never reconstructed from the artificial horizon or heading.
 */
import { overviewColor, WORLD_SEED, WORLD_LANDMARKS } from './terrain.js';
import { atmosphereLabel } from './atmosphere.js';
import { Vector3 } from './vendor/three.module.min.js';
import { PROFILES, civilAeroID, gameReheatMode } from './profiles.js';
import { MARINE_PROFILES } from './marine-physics.js';
import {AEROSTATS,isAerostat} from './aerostats.js';
import { MapOverlay } from './map-overlay.js';
import { CRUISER_ID, CRUISER_SPEED_RANGE, CRUISER_VIEW_HEIGHTS, cruiserGameKmh } from './cruiser-view.js';

const R = 6371000, DEG = 180 / Math.PI, RAD = Math.PI / 180;
const TO_KT = 3600 / 1852, TO_FT = 1 / 0.3048;
// The instrument result remains in its existing internal units; display only.
export const displayKmhFromKnots=v=>Number.isFinite(v)?v*1.852:NaN;
export const displayKmhFromMps=v=>Number.isFinite(v)?v*3.6:NaN;
const clamp = (x,a,b) => Math.max(a,Math.min(b,x));
const wrap = (x,m) => ((x%m)+m)%m;
const fmt = new Intl.NumberFormat('en-US',{maximumFractionDigits:0});
const NUM = x => Number.isFinite(x) ? fmt.format(Math.round(x)||0) : '–';
const MINUS = '−';
const signed = x => (x<-.5 ? MINUS : x>.5 ? '+' : '') + NUM(Math.abs(x));
const hdg3 = deg => String(wrap(Math.round(deg),360)).padStart(3,'0');
const compassPoint=deg=>Number.isFinite(deg)?['N','NE','E','SE','S','SW','W','NW'][Math.floor(wrap(deg+22.5,360)/45)]:'—';
const directionLabel = (v,positive,negative) => Math.abs(v).toFixed(2)+'°'+(v<0?negative:positive);
const pad = n => String(n).padStart(2,'0');
const stamp = s => (s>=3600?pad(Math.floor(s/3600))+':':'')+pad(Math.floor(s/60)%60)+':'+pad(s%60);
const icon = `<svg aria-hidden="true" viewBox="0 0 48 48" fill="none"><circle cx="24" cy="24" r="21" stroke="currentColor" stroke-opacity=".55"/><path d="M6 30c7-7 17-12 36-13M10 33c7-3 16-4 27-3" stroke="currentColor" stroke-width="1.3"/><path d="m10 24 26-13-11 17-2-8z" fill="currentColor"/></svg>`;

// Distinct planforms, drawn as compact vector insignia; never depend on downloaded art.
const FLEET={
  trainer:['教练机','M24 3c-2 0-3 3-3 8v6L5 19v5l16-1 1 10-6 3v3l7-1 1 3 1-3 7 1v-3l-6-3 1-10 16 1v-5l-16-2v-6c0-5-1-8-3-8z','M18 6h12'],
  turboprop:['涡桨机','M24 3c-2 0-3 4-3 10v5L4 21v4l17-1 1 9-7 4v3l8-2 1 3 1-3 8 2v-3l-7-4 1-9 17 1v-4l-17-3v-5c0-6-1-10-3-10z','M14 15v12m20-12v12M10 16h8m12 0h8'],
  business:['公务机','M24 2q-3 2-3 11v5L5 28v3l16-5 1 7-8 5v2l9-2 1 3 1-3 9 2v-2l-8-5 1-7 16 5v-3L27 18v-5q0-9-3-11z','M18 29v5m12-5v5'],
  airliner:['客机','M24 2q-3 1-3 10v5L3 28v4l18-6 1 7-8 5v2l9-2 1 3 1-3 9 2v-2l-8-5 1-7 18 6v-4L27 17v-5q0-10-3-10z','M14 20v7m20-7v7'],
  fighter:['F-22','M24 2l-3 10-2 5-2-1-2 6-9 8v3l12-3-2 5-5 4 1 2 9-3 3 1 3-1 9 3 1-2-5-4-2-5 12 3v-3l-9-8-2-6-2 1-2-5z','M22 32l-1 5m5-5 1 5'],
  j20:['J-20','M24 2l-4 12-7 5 6 1-14 13 13-3-4 8 6-2 4 4 4-4 6 2-4-8 13 3-14-13 6-1-7-5z','M24 17v9'],
  f35:['F-35','M24 3l-5 12-3 5-10 9 11 1-3 7 7-2 3 4 3-4 7 2-3-7 11-1-10-9-3-5z','M24 16v9'],
  b2:['B-2','M24 9 2 29l7-2 4 3 4-4 4 3 3-3 3 3 4-3 4 4 4-3 7 2z','M24 16v4'],
  b21:['B-21','M24 9 2 28l13-2 9 6 9-6 13 2z','M24 15v6'],
  swan:['图-160','M24 3q-2 1-3 12L5 26l15-4 2 8-7 6 8-2 1 5 1-5 8 2-7-6 2-8 15 4-16-11q-1-11-3-12z','M19 19l-6 5m16-5 6 5'],
  sr71:['SR-71','M24 1L19 19 16 22 14 13 12 23 4 35 11 34 14 41 17 35 22 37 24 43 26 37 31 35 34 41 37 34 44 35 36 23 34 13 32 22 29 19Z','M14 21v14m20-14v14'],
  xb70:['XB-70','M24 1L22 11 16 14 22 15 21 18 3 38 19 36 21 41 27 41 29 36 45 38 27 18 26 15 32 14 26 11Z','M14 30v7m20-7v7'],
  yf23:['YF-23','M24 2L20 14 3 26 16 32 11 40 21 37 24 40 27 37 37 40 32 32 45 26 28 14Z','M19 22v12m10-12v12'],
  su47:['Su-47','M24 2L21 12 15 16 20 16 19 22 4 13 4 19 19 31 12 38 21 36 24 41 27 36 36 38 29 31 44 19 44 13 29 22 28 16 33 16 27 12Z','M21 25v12m6-12v12'],
  concorde:['Concorde','M24 1Q22 6 22 14C21 21 17 26 9 34L22 33 24 43 26 33 39 34C31 26 27 21 26 14Q26 6 24 1Z','M18 28v7m12-7v7']
};
Object.assign(FLEET,{
 'hot-air-balloon':['自由热气球','M24 2C5 2 5 21 19 31H29C43 21 43 2 24 2ZM20 37H28L27 41H21Z','M16 6q-7 13 6 26m10-26q7 13-6 26M19 31l2 6m8-6-2 6'],
 'lz-127':['LZ 127 飞艇','M2 22Q11 8 26 13L36 17 42 11 41 19 47 22 41 25 42 32 36 27 26 31Q11 35 2 22Z','M8 22h29m-21 9 2 3h7l1-3']
});
// Water cards use different telemetry, controls and physics. The engraved
// emblems keep the two domains identifiable without raster assets.
Object.assign(FLEET,{
  speedboat:['快艇','M24 2 Q30 8 34 22 L32 36 Q24 40 16 36 L14 22 Q17 8 24 2Z','M18 21q6-7 12 0M16 32h16'],
  yacht:['游艇','M24 2 Q32 8 36 25 L33 37 Q24 41 15 37 L12 25 Q16 8 24 2Z','M18 28h12M19 23l1-8h8l1 8'],
  sub:['科研潜水器','M12 18q2-7 12-7t12 7l4 8-4 5H12l-4-5z','M17 21a7 7 0 1 0 14 0m-18 13-2 4m23-4 2 4M17 7h14'],
  lun:['Lun','M24 2L20 8 19 16 4 20 4 25 20 23 22 35 15 37 15 40 24 39 33 40 33 37 26 35 28 23 44 25 44 20 29 16 28 8Z','M14 11h20M14 14h20'],
  seashadow:['Sea Shadow','M16 6H32L44 31 38 36 29 28H19L10 36 4 31Z','M10 31 17 18H31L38 31'],
  zumwalt:['朱姆沃尔特级','M24 1L32 17 34 38 30 41H18L14 38 16 17Z','M20 24V14H28V24ZM18 32H30'],
  earthrace:['Earthrace','M24 1L28 19 40 26 41 11 44 31 39 38 36 30 27 25 24 42 21 25 12 30 9 38 4 31 7 11 8 26 20 19Z','M24 16v9']
});
FLEET[CRUISER_ID]=['Hypersonic Cruiser','M24 2L20 10 15 19 2 39 19 33 24 40 29 33 46 39 33 19 28 10Z','M24 17v9'];
// Keep the original 25 stable indices, also on saved launch cards.
Object.assign(FLEET,{
  bush:['短距丛林机','M24 3q3 0 3 10v2h17v6l-17 1-1 11 7 2v3h-8l-1 3-1-3h-8v-3l7-2-1-11-17-1v-6h17v-2q0-10 3-10Z','M16 6h16M16 22l6 6m10-6-6 6'],
  sailplane:['电动滑翔机','M24 2q2 0 2 15l21 4v2l-21-1-1 14 6 2v2H17v-2l6-2-1-14-21 1v-2l21-4Q22 2 24 2Z','M24 10v4'],
  aerobat:['特技双翼机','M24 3q3 0 3 8h13l2 4-3 2H9l-3-2 2-4h13q0-8 3-8Zm-3 16h6v3h12l1 5H27l-1 6 6 3v3H16v-3l6-3-1-6H8l1-5h12Z','M17 5h14M13 17v5m22-5v5'],
  tug:['港湾拖轮','M24 4Q38 5 38 16v19l-6 5H16l-6-5V16Q10 5 24 4Z','M14 16h20v8H14zM18 31h12M24 9v4'],
  foil:['水翼渡船','M24 2q8 8 8 18v18H16V20Q16 10 24 2Z','M4 15h40M8 34h32M19 22h10'],
  outrigger:['侧浮体轻艇','M29 2Q39 22 29 42Q19 22 29 2ZM11 10Q6 22 11 35Q16 22 11 10Z','M11 17l21-3M11 27l21 3'],
  reefpod:['单人微潜艇','M24 6a15 15 0 1 1 0 30 15 15 0 1 1 0-30Zm-13 31h26v3H11Z','M6 19v7m36-7v7M15 16q9-10 18 0'],
  bathyscaphe:['深潜作业舱','M13 10h22l3 21-5 5H15l-5-5ZM18 5h12v5H18Z','M15 37l-6 4m24-4 6 4M13 14H6v13l4 3m25-16h7v14M24 16a6 6 0 1 0 .1 0'],
  mantis:['翼形观光艇','M24 3Q32 6 32 15L46 28v4l-16-4-4 8 5 4H17l5-4-4-8-16 4v-4L16 15Q16 6 24 3Z','M19 14q5-5 10 0M15 22l-6 5m24-5 6 5']
});
const FLEET_IDS=Object.keys(FLEET);
const isMarine=id=>Object.hasOwn(MARINE_PROFILES,id);
const isDive=id=>MARINE_PROFILES[id]?.kind==='submersible';
const fleetGroup=id=>isDive(id)?'dive':isMarine(id)?'surface':'air';
const aeroPhase=new Set(['normal','approach','stalled']);
const finite01=v=>Number.isFinite(v)&&v>=0&&v<=1;
const signedDecimal=(x,p=1)=>{
  const a=Math.abs(x), sign=a<.5*10**-p?'':x<0?MINUS:'+';
  return sign+a.toFixed(p);
};
const SKIN_BASE=Object.freeze(Object.fromEntries(Object.values(PROFILES).filter(p=>p.skinOnly).map(p=>[p.id,p.baseProfile])));
const isSkin=id=>Object.hasOwn(SKIN_BASE,id);
const validId=id=>Object.hasOwn(FLEET,id);
const quantity=(v,digits=0)=>Number.isFinite(v)?v.toFixed(digits):'–';
const escapeHTML=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const filters=[['all','全部'],['air','飞行'],['surface','水面'],['dive','水下']];
function filterHangar(h,group){
  const list=h.querySelector('.fh-fleet-tabs');
  h.dataset.group=group;
  for(const b of h.querySelectorAll('[data-fleet]'))b.setAttribute('aria-pressed',String(b.dataset.fleet===group));
  for(const b of list.querySelectorAll('[data-aircraft]'))b.hidden=group!=='all'&&fleetGroup(b.dataset.aircraft)!==group;
  list.querySelector('.fh-static-exhibit-card').hidden=group!=='all';
  list.scrollTop=0;
}
function hangar(where){
  const tabs=FLEET_IDS.map(id=>{
    const [label,path,line]=FLEET[id];
    return `<button type="button" data-aircraft="${id}" data-domain="${isMarine(id)?'sea':'air'}" aria-pressed="false" title="${escapeHTML((PROFILES[id]||MARINE_PROFILES[id]||AEROSTATS[id])?.name||label)}${isSkin(id)?' · 外观版 · 无武装':''}"><svg aria-hidden="true" viewBox="0 0 48 44"><path d="${path}" fill="currentColor"/><path d="${line}" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/></svg><span>${label}</span></button>`;
  }).join('');
  return `<section id="fh-hangar-${where}" class="fh-hangar" aria-label="海空载具库">
    <div class="fh-hangar-head"><b>选择载具 · 航空与航海</b><small>FLEET INDEX <i class="fh-index">03 / ${pad(FLEET_IDS.length)}</i></small></div>
    <div class="fh-filters" role="group" aria-label="筛选载具">${filters.map(([key,label])=>{
      const count=key==='all'?FLEET_IDS.length:FLEET_IDS.filter(id=>fleetGroup(id)===key).length;
      return `<button type="button" data-fleet="${key}" aria-pressed="${key==='all'}">${label} <small>${count}</small></button>`;
    }).join('')}</div>
    <div class="fh-hangar-split"><div class="fh-fleet-tabs" role="group" aria-label="选择载具，共 ${FLEET_IDS.length} 款">${tabs}<button type="button" data-static-exhibit class="fh-static-exhibit-card" title="RT-2PM 仅供静态查看，不可选择驾驶" aria-label="RT-2PM 静态展品，不可驾驶；仅查看外观"><svg aria-hidden="true" viewBox="0 0 48 44"><rect x="8" y="10" width="32" height="24" rx="3" fill="none" stroke="currentColor" stroke-width="3"/><path d="M14 29l8-9 6 5 5-7 3 11z" fill="currentColor"/></svg><span>RT-2PM <small>静态展品 · 不可驾驶</small></span></button></div>
    <div class="fh-fleet-info" aria-live="polite"><small class="fh-dossier-mark">VEHICLE FILE <i>／</i> 游戏参数</small><div class="fh-fleet-name"><strong class="fh-plane-name"></strong><span class="fh-engine-name"></span></div>
      <div class="fh-envelope fh-brief"><span title="游戏机型的参考巡航真空速；实际取决于高度和油门"><i class="fh-cruise-caption">巡航</i> <b class="fh-ref-cruise"></b> <i class="fh-cruise-unit">km/h TAS</i></span><span title="固定模拟重量下的参考失速等效空速；不等于所有高度的真空速"><i class="fh-stall-caption">失速</i> <b class="fh-ref-stall"></b> <i class="fh-stall-unit">km/h EAS</i></span><span class="fh-size-field"><i class="fh-size-caption">翼展</i> <b class="fh-ref-span"></b> m</span></div>
      <details class="fh-specs"><summary>性能与操控</summary>
      <p class="fh-plane-desc"></p><div class="fh-envelope"><span class="fh-game-engine" hidden></span><span class="fh-jet-field"><i>喷流特效</i><b class="fh-jet-support">—</b></span><span class="fh-extra-field" hidden><i class="fh-extra-label"></i><b class="fh-extra-value"></b></span><span class="fh-control-field" hidden><i class="fh-control-label"></i><b class="fh-control-value"></b></span><span class="fh-civil-param" hidden title="游戏波阻逐渐增加的马赫数"><i>阻力起始</i><b class="fh-drag-rise">—</b> M</span><span class="fh-civil-param" hidden title="超速额外阻力参考，不是硬限速"><i>超速参考</i><b class="fh-max-mach">—</b> M</span><span class="fh-civil-param" hidden title="正向拉杆负荷软限制，非结构极限"><i>载荷软参考</i><b class="fh-max-g">—</b> g</span><span class="fh-civil-param" hidden title="游戏控制辅助强度，非实机自动驾驶"><i>操控辅助</i><b class="fh-flight-assist">—</b></span></div></details></div></div>
    ${where==='help'?'<div class="fh-switch-row"><small class="fh-switch-note">将结束当前航段，从本次起点重新开始。</small><button type="button" data-do="switchAircraft" disabled>更换机型并重新起飞</button></div>':''}
    </section>`;
}

function keyboardGuide(){
  return `<details class="fh-guide" open><summary>操作指南 <span>键盘与视角</span></summary><div class="fh-before-list"><b>按键参考</b><label>键盘 <select class="fh-layout" aria-label="键盘布局"><option value="qwerty">QWERTY</option><option value="azerty">AZERTY</option></select></label></div><ul class="fh-keys fh-keylist"></ul></details>`;
}

export function instruments(flight) {
  const {pos:p,vel:v,q}=flight;
  const radius=Math.hypot(p.x,p.y,p.z) || R;
  const rx=p.x/radius, ry=p.y/radius, rz=p.z/radius;
  const lat=Math.asin(clamp(ry,-1,1)), lon=Math.atan2(-rz,rx);
  const {x,y,z,w}=q;
  const fx=-2*(x*z+w*y), fy=-2*(y*z-w*x), fz=-1+2*(x*x+y*y);
  const rightDot=rx*(1-2*(y*y+z*z))+ry*2*(x*y+w*z)+rz*2*(x*z-w*y);
  const upDot=rx*2*(x*y-w*z)+ry*(1-2*(x*x+z*z))+rz*2*(y*z+w*x);
  const sinPitch=clamp(fx*rx+fy*ry+fz*rz,-1,1);
  const cosLon=Math.cos(lon),sinLon=Math.sin(lon),cosLat=Math.cos(lat);
  const east=-sinLon*fx-cosLon*fz;
  const north=-ry*cosLon*fx+cosLat*fy+ry*sinLon*fz;
  return {
    lon:lon*DEG,lat:lat*DEG,altM:radius-R,radialY:ry,
    heading:(Math.hypot(north,east)<1e-7 || cosLat<1e-7) ? NaN : wrap(Math.atan2(east,north)*DEG,360),
    pitch:Math.asin(sinPitch)*DEG,roll:Math.atan2(-rightDot,upDot)*DEG,
    altFt:(radius-R)*TO_FT,speedKt:(Number.isFinite(flight.airspeed)&&flight.airspeed>=0?flight.airspeed:Math.hypot(v.x,v.y,v.z))*TO_KT,
    // No meaningful aerodynamic Mach indication once the local gas is negligible.
    mach:Number.isFinite(flight.mach)&&flight.mach>=0&&radius-R<100000?flight.mach:NaN,
    thrustKN:Number.isFinite(flight.thrustN)&&flight.thrustN>=0?flight.thrustN/1000:NaN,
    vsFpm:(v.x*rx+v.y*ry+v.z*rz)*60*TO_FT,
    power:clamp((flight.throttle??0)*100,0,100)
  };
}
const headings=['N','E','S','W'];
function paintHeading(canvas,hdg) {
  const c=canvas.getContext('2d'), w=canvas.width,h=canvas.height;
  c.clearRect(0,0,w,h); if (!Number.isFinite(hdg)) return;
  const density=w/86;
  c.lineWidth=1.5; c.textAlign='center'; c.font='600 17px ui-monospace, monospace';
  for(let d=Math.floor((hdg-43)/5)*5;d<=hdg+43;d+=5){
    const x=(d-hdg)*density+w/2, a=wrap(d,360), major=a%10===0;
    const alpha=(1-Math.pow(Math.abs(x-w/2)/(w/2),2))*.83;
    if(alpha<=0)continue; c.strokeStyle='rgba(221,242,228,'+alpha+')';c.fillStyle=c.strokeStyle;
    c.beginPath();c.moveTo(x,h-2);c.lineTo(x,h-(major?14:8));c.stroke();
    if(major && Math.abs(d-hdg)>4.0)c.fillText(a%90===0?headings[a/90]:pad(a/10),x,h-20);
  }
}
// The fixed bezel is painted in the same order and at identical native canvas
// resolution. Exact-value guards below prevent redundant paints during pauses.
const bankMarks=[-60,-45,-30,-20,-10,0,10,20,30,45,60].map(a=>{
  const s=Math.sin(a*RAD),c=Math.cos(a*RAD),major=a%30===0;
  return {major,x:s*87,y:-c*87,X:s*(major?96:92),Y:-c*(major?96:92)};
});
function paintAttitude(canvas,pitch,roll) {
  const ctx=canvas.getContext('2d'), n=canvas.width/2,R=85;
  ctx.clearRect(0,0,canvas.width,canvas.height);ctx.save();
  ctx.translate(n,n);
  ctx.beginPath();ctx.arc(0,0,R+12,0,Math.PI*2);ctx.fillStyle='#101f22';ctx.fill();
  ctx.strokeStyle='#556669';ctx.lineWidth=2;ctx.stroke();
  ctx.save();ctx.beginPath();ctx.arc(0,0,R,0,Math.PI*2);ctx.clip();
  // The horizon moves down when pitched up, and opposite to right-bank roll.
  ctx.rotate(-roll*RAD);
  const off=pitch*2.05;
  ctx.fillStyle='#426d7d';ctx.fillRect(-190,-410,380,410+off);
  ctx.fillStyle='#695644';ctx.fillRect(-190,off,380,410);
  ctx.fillStyle='rgba(229,241,228,.95)';ctx.fillRect(-140,off-1.2,280,2.4);
  ctx.lineWidth=1.5;ctx.strokeStyle='rgba(229,241,228,.72)';
  for(let a=-80;a<=80;a+=10){
    if(a===0)continue;
    const yp=off-a*2.05;if(Math.abs(yp)>R+5)continue;
    const len=a%20===0?22:12;ctx.beginPath();ctx.moveTo(-len,yp);ctx.lineTo(len,yp);ctx.stroke();
  }
  ctx.restore();
  // Fixed bank scale and aircraft symbol, with an independent bank pointer.
  for(const m of bankMarks){
    ctx.strokeStyle=m.major?'#cce3db':'#748d87';ctx.lineWidth=m.major?2:1.4;
    ctx.beginPath();ctx.moveTo(m.x,m.y);ctx.lineTo(m.X,m.Y);ctx.stroke();
  }
  ctx.save();ctx.rotate(-roll*RAD);ctx.fillStyle='#f3bb77';
  ctx.beginPath();ctx.moveTo(0,-82);ctx.lineTo(-5,-72);ctx.lineTo(5,-72);ctx.closePath();ctx.fill();ctx.restore();
  ctx.strokeStyle='#352a1d';ctx.lineWidth=7;ctx.lineJoin='round';ctx.lineCap='round';
  const symbol=()=>{ctx.beginPath();ctx.moveTo(-47,0);ctx.lineTo(-17,0);ctx.lineTo(-12,6);ctx.moveTo(12,6);ctx.lineTo(17,0);ctx.lineTo(47,0);ctx.stroke();};
  symbol();ctx.strokeStyle='#ffd49b';ctx.lineWidth=3.3;symbol();ctx.fillStyle='#ffd49b';ctx.beginPath();ctx.arc(0,0,3.2,0,Math.PI*2);ctx.fill();ctx.restore();
}
function commandList(layout,id) {
  const az=layout==='azerty';
  if(id===CRUISER_ID)return [['俯仰升降','↑ / ↓ · '+(az?'Z':'W')+' / S'],['滚转转弯','← / → · '+(az?'Q':'A')+' / D 或偏航键'],['巡航功率','Shift / Ctrl（触屏：＋ / −）'],['减速','按住 B'],['视角 / 镜头','C · 滚轮 / 手机滑块'],['地图 / 重置','点按小地图 · R'],['暂停 / 天气','P / H']].map(([k,v])=>'<li><b>'+k+'</b><span>'+v+'</span></li>').join('');
  if(isAerostat(id)){
    const b=id==='hot-air-balloon';
    return [[b?'加热 / 放气':'升降舵','↑ / ↓ · '+(az?'Z':'W')+' / S'],[b?'水平航迹':'转向',b?'随所在高度的风漂流，不直接操纵方向':'← / → · '+(az?'Q':'A')+' / D 或偏航键'],[b?'持续火力':'发动机动力','Shift / Ctrl（触屏：＋ / −）'],[b?'快速放气':'暂时收油','按住 B'],['视角 / 镜头','C · 滚轮 / 手机滑块'],['地图 / 重置','点按小地图 · R'],['暂停 / 时间倍率','P · T']].map(([k,v])=>'<li><b>'+k+'</b><span>'+v+'</span></li>').join('');
  }
  if(isMarine(id)){
    const keys=(a,b)=>'<kbd>'+a+'</kbd>'+ (b?' / <kbd>'+b+'</kbd>':'');
    const r=(k,v)=>'<li><b>'+k+'</b><span>'+v+'</span></li>';
    return [r('左 / 右转',keys('←','→')+' 或 '+keys(az?'Q':'A','D')),
      ...(isDive(id)?[r('上浮 / 下潜',keys('↑','↓')+' 或 '+keys(az?'Z':'W','S'))]:[]),
      r('增减动力',keys('Shift','Ctrl')),r('减速','按住 '+keys('B')),
      r('视角 / 电影跟拍',keys('C','K')),r('环绕视角','拖动旋转'),r('镜头远近','电脑滚轮 / 手机滑块'),r('地图','点按小地图展开'),
      r('重新出航',keys('R')),r('时间倍率',keys('T')+' · 1 / 10 / 100×'),
      r('暂停 / 继续',keys('P')),r('海面天气',keys('H')),r('性能诊断',keys('O'))].join('');
  }
  return `<li><b>俯仰</b><span><kbd>↑</kbd><kbd>↓</kbd> 或 <kbd>${az?'Z':'W'}</kbd><kbd>S</kbd></span></li>
  <li><b>滚转</b><span><kbd>←</kbd><kbd>→</kbd> 或 <kbd>${az?'Q':'A'}</kbd><kbd>D</kbd></span></li>
  <li><b>偏航</b><span><kbd>${az?'A':'Q'}</kbd><kbd>E</kbd></span></li>
  <li><b>增减推力</b><span><kbd>Shift</kbd> / <kbd>Ctrl</kbd></span></li>
  <li><b>刹车</b><span>按住 <kbd>B</kbd></span></li><li><b>切换视角</b><span><kbd>C</kbd></span></li>
  <li><b>电影跟拍</b><span><kbd>K</kbd> · 拖动取景，轻点退出</span></li><li><b>环绕视角</b><span>拖动旋转</span></li><li><b>镜头远近</b><span>电脑滚轮 / 手机滑块</span></li><li><b>手动导航</b><span>点按地图；航向看罗盘</span></li><li><b>重新升空</b><span><kbd>R</kbd></span></li>
  <li><b>升轨辅助</b><span><kbd>X</kbd> · 400 km</span></li><li><b>返航辅助</b><span><kbd>V</kbd> · 100 m</span></li>
  <li><b>时间倍率</b><span><kbd>T</kbd> · 1 / 10 / 100×</span></li><li><b>暂停 / 继续</b><span><kbd>P</kbd></span></li><li><b>气流显示</b><span><kbd>F</kbd> · 高速流线</span></li>
  <li><b>区域天气</b><span><kbd>H</kbd> · 开 / 关</span></li><li><b>性能诊断</b><span><kbd>O</kbd> · 显示 / 隐藏</span></li><li><b>加力</b><span><kbd>G</kbd> · 兼容机型；展示或游戏加力</span></li>`;
}
function makeMap(owner) {
  // The world chart is computed once in small CPU batches. No imagery.
  const W=180,H=90, src=document.createElement('canvas');src.width=W;src.height=H;
  const ctx=src.getContext('2d'); const pixels=ctx.createImageData(W,H);let row=0;
  const d=new Vector3(),cs=new Float64Array(W),sn=new Float64Array(W);
  for(let u=0;u<W;u++){ const a=((u+.5)/W-.5)*2*Math.PI;cs[u]=Math.cos(a);sn[u]=Math.sin(a); }
  function rows(deadline) {
    if(owner.dead)return;
    const until=performance.now()+3;
    do {
      const a=(.5-(row+.5)/H)*Math.PI, cy=Math.cos(a),sy=Math.sin(a);
      for(let u=0;u<W;u++){
        d.set(cy*cs[u],sy,-cy*sn[u]);
        const rgb=overviewColor(d),i=(row*W+u)*4;
        pixels.data[i]=12+rgb[0]*.63;pixels.data[i+1]=23+rgb[1]*.64;pixels.data[i+2]=26+rgb[2]*.58;pixels.data[i+3]=255;
      }
      row++;
    }while(row<H && performance.now()<until && (!deadline || deadline.timeRemaining()>.5));
    if(row<H)queue();else {ctx.putImageData(pixels,0,0);owner.mapBase=src;owner.mapDirty=true;}
  }
  function queue(){if('requestIdleCallback' in window)requestIdleCallback(rows,{timeout:100});else setTimeout(rows,10);}
  queue();
}
function paintMap(owner, t) {
  const canvas=owner.mapCanvas,ctx=canvas.getContext('2d'),w=canvas.width,h=canvas.height;
  ctx.clearRect(0,0,w,h);ctx.fillStyle='#14282c';ctx.fillRect(0,0,w,h);
  if(owner.mapBase)ctx.drawImage(owner.mapBase,0,0,w,h);
  const px=lon=>((lon+180)/360)*w,py=lat=>((90-lat)/180)*h;
  ctx.strokeStyle='rgba(216,236,210,.23)';ctx.lineWidth=.9;ctx.beginPath();
  for(let lat=-60;lat<=60;lat+=30){const y=py(lat);ctx.moveTo(0,y);ctx.lineTo(w,y);}
  for(let lon=-150;lon<=150;lon+=30){const x=px(lon);ctx.moveTo(x,0);ctx.lineTo(x,h);}
  ctx.stroke();ctx.strokeStyle='rgba(225,243,209,.45)';ctx.setLineDash([3,5]);ctx.beginPath();ctx.moveTo(0,h/2);ctx.lineTo(w,h/2);ctx.stroke();ctx.setLineDash([]);
  // North-up reference axes; heading belongs to the separate aircraft compass.
  ctx.save();ctx.fillStyle='#eef6e9';ctx.font='bold 10px sans-serif';ctx.textAlign='center';ctx.textBaseline='top';ctx.fillText('N',w/2,3);ctx.fillText('S',w/2,h-13);ctx.fillText('W',8,h/2-5);ctx.fillText('E',w-8,h/2-5);ctx.restore();
  const path=owner.track;
  if(path.length>1){ctx.beginPath();ctx.strokeStyle='#ffc182';ctx.lineWidth=1.7;
    let last=null;for(const point of path){const x=px(point.lon),y=py(point.lat);if(last===null||Math.abs(x-last)>w/2)ctx.moveTo(x,y);else ctx.lineTo(x,y);last=x;}ctx.stroke();}
  for(const wrapX of [-w,0,w]){
    const x=px(t.lon)+wrapX,y=py(t.lat);if(x< -12||x>w+12)continue;
    ctx.save();ctx.translate(x,y);ctx.strokeStyle='rgba(255,200,195,.9)';ctx.lineWidth=1.5;
    ctx.beginPath();ctx.arc(0,0,8,0,Math.PI*2);ctx.stroke();
    ctx.beginPath();ctx.arc(0,0,3.8,0,Math.PI*2);ctx.fillStyle='#ff3438';ctx.fill();ctx.restore();
  }
}
function metric(name,key,unit){
  return `<div class="fh-metric"><span id="fh-${key}-title">${name}</span><strong id="fh-${key}">–</strong><small id="fh-${key}-unit">${unit}</small></div>`;
}
function solarLabel(lon,lat,subsolarLon,sunDot){
  const hours=wrap(12+(lon-subsolarLon)/15,24),mins=Math.floor(hours*60+1e-7)%1440;
  const phase=sunDot>.10453?'日间':sunDot<-.10453?'夜间':hours<12?'晨光':'暮光';
  // Longitude is indeterminate at a pole, but whether it is light is defined.
  return Math.abs(lat)>89.999?'极点 · '+phase:pad(Math.floor(mins/60))+':'+pad(mins%60)+' · '+phase;
}
function touchKey(label,code,hint=''){
  return `<button type="button" data-key="${code}" aria-label="${hint||label}" title="${hint||label}">${label}</button>`;
}
// Only the start screen can choose a world; the URL is the single persisted
// source of truth. Reloading reconstructs terrain, collision samples, coast,
// map and landmarks together (no mixed old/new tiles, even in the offline file).
const MAX_WORLD_SEED=0xffffffff;
export function parseWorldSeedInput(raw) {
  const text=String(raw??'').trim();
  if(!/^[0-9]{1,10}$/.test(text))return null;
  const seed=Number(text);
  return seed<=MAX_WORLD_SEED?seed:null;
}
export function urlForWorldSeed(href,seed) {
  if(!Number.isInteger(seed)||seed<0||seed>MAX_WORLD_SEED)return null;
  const url=new URL(href);
  if(!['http:','https:','file:'].includes(url.protocol))return null;
  url.searchParams.set('seed',String(seed));
  return url.href;
}
export function readWeatherSeed(href){
  if(!href)return null;try{return parseWorldSeedInput(new URL(href).searchParams.get('weatherSeed'));}catch{return null;}
}
export function urlForWeatherSeed(href,seed){
  if(!Number.isInteger(seed)||seed<0||seed>MAX_WORLD_SEED)return null;
  try{const url=new URL(href);if(!['http:','https:','file:'].includes(url.protocol))return null;url.searchParams.set('weatherSeed',String(seed));return url.href;}catch{return null;}
}
function landmarkGuide(){
  const rows=WORLD_LANDMARKS.filter(x=>Number.isFinite(x.lat)&&Number.isFinite(x.lon)).map(x=>
    '<li><span>'+escapeHTML(x.label)+'</span><b>'+directionLabel(x.lat,'N','S')+' · '+directionLabel(x.lon,'E','W')+'</b></li>').join('');
  return '<details class="fh-guide fh-atlas"><summary>地貌坐标 <span>展开航点</span></summary><ul>'+rows+'</ul></details>';
}
import {TERRAIN_SITES,urlForTerrainSite} from './departure.js';
export {readTerrainSite,urlForTerrainSite} from './departure.js';
const landscapeGroups=[
 ['海岸、森林与旱地',['coast','archipelago','dunes','saltlake','redwood']],
 ['山地与冰雪',['snowpeaks','alpine','fjord','volcano']],
 ['河谷与湖群',['canyon','meltwater','falls','lakes']],
 ['河流下游与浅海',['braids','marsh','delta','reef']]
];
function terrainPicker(departure){
 const now=departure?.id||'coast';
 const groups=landscapeGroups.map(([title,ids],index)=>{
   const reset=index===0?'<button type="button" data-random-start="1">随机换一处</button>':'';
   const buttons=ids.map(id=>`<button type="button" data-terrainsite="${id}" aria-pressed="${id===now}">${TERRAIN_SITES[id]}</button>`).join('');
   return '<strong>'+title+'</strong>'+reset+buttons;
 }).join('');
 return `<details id="fh-terrain-picker" class="fh-guide fh-world"><summary>起飞点 <b>${TERRAIN_SITES[now]} · ${Math.round(departure?.altitudeMSL||0)} 米</b><span>更换地点</span></summary><div class="fh-quality-choices fh-terrain-choices">${groups}</div><p class="fh-note" id="fh-terrain-status">切换地点将重新载入。飞机从周围 6 公里内估算最高点上方 100 米起飞，船艇从海岸水域出发。</p></details>
   <details id="fh-sea-start" class="fh-guide fh-world" hidden><summary>出发点 <b id="fh-berth"></b><span>操控提示</span></summary><p class="fh-note fh-sea-hint"></p></details>`;
}
function siteTag(d){
 if(!d||!Number.isFinite(d.lat)||!Number.isFinite(d.lon))return '';
 const lat=Math.abs(d.lat).toFixed(3)+(d.lat<0?'°S':'°N'),lon=Math.abs(d.lon).toFixed(3)+(d.lon<0?'°W':'°E');
 return `<aside class="fh-site-tag"><strong>${TERRAIN_SITES[d.id]||'海岸'}</strong><small>${lat}　${lon}</small></aside>`;
}
function worldPicker(){
  return `<details class="fh-guide fh-world"><summary>地图种子 <b>${WORLD_SEED}</b><span>换一颗星球</span></summary>
    <form id="fh-seed-form" novalidate>
      <label for="fh-seed-input">指定地图种子</label>
      <div class="fh-seed-controls">
        <input id="fh-seed-input" aria-describedby="fh-seed-status" type="text" inputmode="numeric" autocomplete="off" spellcheck="false" value="${WORLD_SEED}">
        <button type="submit">载入此种子</button><button id="fh-random-seed" type="button">随机换图</button>
      </div>
      <p id="fh-seed-status" role="status" aria-live="polite">同一种子能重现地形；天气每次独立生成。</p>
    </form>${landmarkGuide()}</details>`;
}
const ENV_QUALITY=Object.freeze({auto:'自动 30',low:'低',standard:'标准',high:'高'});
function environmentQualityControls(){
  return `<fieldset class="fh-env-quality"><legend>环境质量</legend>
    <div class="fh-quality-choices">${Object.entries(ENV_QUALITY).map(([id,label])=>`<button type="button" data-quality="${id}" aria-pressed="${id==='auto'}">${label}</button>`).join('')}</div>
    <p>自动档以 30 FPS 为目标，优先保留载具和近景。环境分辨率可单独锁定。</p></fieldset>
    `;
}
function solarControls(){
  return `<fieldset class="fh-env-quality"><legend>当地光照</legend>
      <div class="fh-quality-choices">${[['晨光',6],['正午',12],['夕照',18.25],['夜航',22]].map(([label,h])=>`<button type="button" data-solar-hour="${h}">${label}</button>`).join('')}</div>
      <p>按当前位置调整太阳，航程与天气保持连续。</p>
    </fieldset>`;
}
const PAGE_NAMES=['载具','天气','操作','设置'];
function pageNav(where){
  return `<nav class="fh-menu-tabs" aria-label="面板页面">${PAGE_NAMES.map((name,i)=>`<button type="button" id="fh-${where}-tab-${i+1}" data-pagesel="${where}" data-pagenum="${i+1}" aria-controls="fh-${where}-page-${i+1}" aria-pressed="${i===0}"><small>0${i+1}</small>${name}</button>`).join('')}</nav>`;
}
const JET_VISUAL_CARDS=new Set(['business','airliner','concorde','fighter','j20','f35','sr71','su47','xb70','swan']); // V18b game artwork adapters, not real-world vehicle capabilities.
const WX_FIELDS=Object.freeze({band:'所处大气层',altitudeM:'海拔',cloudiness:'云量',humidity:'湿度',precipitation:'降水强度',storm:'风暴强度',haze:'霾强度',fog:'雾强度',immersion:'入云程度',visibility:'能见距离',windSpeed:'风速',headwind:'沿航向风',crosswind:'侧风',gust:'阵风增量',rainRate:'降水总水当量（模拟）',temperatureK:'载具处温度（气候近似）',liquidMmHr:'液态降水',solidMmHr:'固态降水水当量',surfaceType:'下方地表类型',snowCoverage:'地表平地雪覆盖（气候近似）',iceCoverage:'地表冰覆盖（近似）',particleType:'相机处粒子类型',particleConcentration:'相机处粒子浓度指数',combinedVisibility:'相机处组合能见距离',seaState:'下方区域海况',seaHsM:'有效波高估计',verticalWind:'垂直气流',terrainWind:'其中地形升降气流',density:'飞行空气密度',groundEffect:'地效 · 诱导阻力减幅',extreme:'极端天气强度',stormRangeKm:'可见积雨云距离',stormBearing:'积雨云方位',stormTopM:'积雨云顶高',cloudCount:'可见局部云体',windDirection:'风向（来向）',weatherSeed:'天气种子'});
// Inspector visualization is read-only. It uses the same samples and rendered
// records already collected for the open weather page, never a second model.
const WX_SECTIONS=['region','profile','render'];
const WX_NAV={region:'区域分布',profile:'云体剖面',render:'渲染光照'};
const WX_PHASE={forming:'形成',growing:'发展',mature:'成熟',eroding:'侵蚀',dissipating:'消散',anchored:'固定天气锚点'};
const WX_SPECIES={humilis:'淡积云',mediocris:'中积云',congestus:'浓积云',cumulonimbus:'积雨云',cumulus:'积云',stratocumulus:'层积云',altocumulus:'高积云',cirrus:'卷云'};
const wxPercent=v=>finite01(v)?Math.round(v*100)+'%':'—';
const wxCount=x=>Number.isInteger(x)&&x>=0?String(x):'—';
const wxKm=v=>Number.isFinite(v)?(v/1000).toFixed(2):'—';
const wxLight=v=>Number.isFinite(v)&&v>=0?v.toFixed(2):'—';
const WX_PRESENTED={...WX_SPECIES,floccus:'絮状高积云',lenticularis:'荚状高积云',calvus:'秃积雨云',capillatus:'鬃积雨云'};
const WX_DEVELOPMENT={formation:'初生',growth:'发展',congestus:'浓积',cumulonimbus:'积雨云发展',anvil:'成熟云砧',weakening:'减弱',fragmentation:'碎裂',dissipation:'消散'};
const wxCloudName=r=>WX_PRESENTED[r.presentedSpecies]||WX_SPECIES[r.species]||WX_SPECIES[r.kind]||r.species||r.kind||'未提供类型';
const wxDescribe=(r,i)=>{
 const name=wxCloudName(r);
 const stage=WX_DEVELOPMENT[r.convectiveStage]||WX_PHASE[r.lifecycleStage]||'阶段未提供',phase=finite01(r.lifecyclePhase)?' · 周期 '+wxPercent(r.lifecyclePhase):'';
 const span=r.horizontalSpans||[r.axes?.[0],r.axes?.[2]];
 return String(i+1).padStart(2,'0')+'  '+name+'  /  '+stage+phase+'\n    参考水平跨度 '+wxKm(span[0])+' × '+wxKm(span[1])+' km · 云底–云顶 '+wxKm(r.base)+'–'+wxKm(r.top)+' km\n    核点相对密度 '+wxPercent(r.coreDensity)+' · 云体不透明度 '+wxPercent(r.opacity);
};
const GLASS_ROUTES={
  rain:['群岛阵雨','archipelago','business',638,15.75],
  snow:['雪峰降雪','snowpeaks','business',571,10.5],
  icing:['峡湾除冰','fjord','turboprop',11,14.25],
  squall:['风暴驾驶台','coast','yacht',35,13.4]
};
export function windshieldDeparture(href,id){
  if(!Object.hasOwn(GLASS_ROUTES,id))return null;
  const [,site,aircraft,weatherSeed,sunHour]=GLASS_ROUTES[id];
  const url=urlForTerrainSite(href,site);
  if(!url)return null;
  const u=new URL(url);
  for(const key of ['pickOnce','cinema','dive','sea','estuaryDemo'])u.searchParams.delete(key);
  for(const [key,value] of Object.entries({seed:893,aircraft,weatherSeed,sunHour,view:'cockpit'}))
    u.searchParams.set(key,value);
  if(id==='squall')u.searchParams.set('sea','storm');
  return u.href;
}
function weatherPage(intro=false){
  const fields=(keys)=>keys.map(k=>`<div><dt>${k==='cloudiness'?'相机处天气场云量':WX_FIELDS[k]}</dt><dd data-wxfield="${k}">—</dd></div>`).join('');
  const hdr=['altitudeM','band','cloudiness'];
  return `<div class="fh-page-lead"><small>WEATHER LAB / LOCAL</small><h3 data-wxfield="label">等待读数</h3><p>游戏天气场与当前渲染诊断，不是实况预报。</p></div>
    <dl class="fh-wx-grid fh-wx-summary">${fields(hdr)}</dl>
    ${intro?`<details class="fh-guide"><summary>雨雪驾驶舱 <span>${Object.keys(GLASS_ROUTES).length} 个起点</span></summary>
      <div class="fh-quality-choices fh-glass-routes">${Object.entries(GLASS_ROUTES).map(([id,[name]])=>
        `<button type="button" data-glass-route="${id}">${name}</button>`).join('')}</div>
      <p class="fh-note">选择起点后重新载入，开始即进入驾驶舱。「峡湾除冰」可观察翼冰、自动除冰和失速参考速度的变化。</p>
    </details>`:''}
    <details class="fh-guide fh-weather-inspector" open><summary>天气检查器 <span>实测采样与渲染</span></summary>
      <div class="fh-wx-modes" role="group" aria-label="天气检查器视图">${WX_SECTIONS.map((k,i)=>`<button type="button" data-wxmode="${k}" aria-pressed="${i===0}">${WX_NAV[k]}</button>`).join('')}</div>
      <div data-wxdiag="region">
        <div class="fh-wx-title"><strong>附近低层云量</strong><b data-wxfield="regionalCoverage">—</b></div>
        <p class="fh-wx-caption">北 ↑，上方为北；中心取载具经纬度。东西、南北各隔 30 km，固定采样海拔 1.45 km。</p>
        <div class="fh-wx-cells" role="group" aria-label="周边云量九宫格">${['西北','北','东北','西','载具位置','东','西南','南','东南'].map((v,i)=>`<div class="fh-wx-cell" data-wxcell="${i}"><small>${v}</small><strong>—</strong><span>—</span></div>`).join('')}</div>
        <p class="fh-wx-caption">上方百分比是九点天气场云量的均值，不是屏幕云像素占比，也不等于整颗星球的覆盖率。</p>
        <details class="fh-wx-raw"><summary>文字分类矩阵</summary><pre data-wxfield="regionGrid">—</pre></details></div>
      <div data-wxdiag="profile" hidden>
        <div class="fh-wx-title"><strong>云底到云顶</strong><b data-wxfield="profileScale">—</b></div>
        <div class="fh-wx-chart" role="img" aria-label="已提交局部云组海拔，横向为编号，不代表实际间距"><div class="fh-wx-cloudbars">${Array.from({length:12},(_,i)=>`<span data-wxbar="${i}" hidden><i></i><b>${String(i+1).padStart(2,'0')}</b></span>`).join('')}</div><div class="fh-wx-plane-line" data-wxline="alt" hidden></div></div>
        <p class="fh-wx-caption" data-wxfield="profileNote">等待局部云体…</p>
        <pre class="fh-wx-records" data-wxfield="cloudDetails">—</pre>
        <p class="fh-wx-caption">生命周期为生成器状态，固定锚点没有循环进度。尺寸指模板参考包络，侵蚀时实际可见范围可能更小；核点相对密度含可见权重；不透明度是渲染参数，两者都不是实测水含量。</p></div>
      <div data-wxdiag="render" hidden><dl class="fh-wx-grid">
        ${[['renderCandidates','预算裁剪前候选'],['renderSubmitted','已提交局部云组'],['renderCap','本档预算'],['renderSteps','基础步数'],['renderStormSteps','积雨云步数上限'],['localCorePass','相机处局部密度'],['measuredDirect','方向光强度'],['measuredAmbient','环境光强度'],['shadowGain','地表云影系数']].map(([k,n])=>`<div><dt>${n}</dt><dd data-wxfield="${k}">—</dd></div>`).join('')}</dl>
        <p class="fh-motion-status" data-wxfield="renderSummary">等待渲染数据…</p><p class="fh-wx-caption">局部云组不包括远景云层；提交不保证进入视锥或贡献屏幕像素。光强是场景参数，云影系数不是画面暗度。</p></div>
      <details class="fh-wx-raw"><summary>复现或更换天气种子</summary>
      <form data-wxseed-form="1" novalidate><label>天气种子（独立于地形）<input data-wxseed-input="1" type="text" inputmode="numeric" autocomplete="off" value=""></label><div class="fh-seed-controls"><button type="submit">载入天气种子</button><button data-wxseed-random="1" type="button">随机新天气</button></div><p data-wxseed-status="1" class="fh-note" role="status">相同天气种子重现初始分布；对照时也应保持观察位置、模拟时刻及画质相同。</p></form></details>
    </details>
    <details class="fh-guide fh-wx-instruments"><summary>风、雨及其他天气参数</summary><dl class="fh-wx-grid">${fields(Object.keys(WX_FIELDS).filter(k=>!hdr.includes(k)))}</dl></details>`;
}
function motionPanel(){
  return `<section class="fh-motion-box" aria-label="手机体感操纵"><div class="fh-page-lead" data-boat-input="1" hidden><small>MARINE CONTROL</small><h3>键盘与触屏操纵</h3><p class="fh-sea-hint"></p></div>
    <div class="fh-page-lead" data-air-input="1"><small>MOTION CONTROL</small><h3>自动输入与体感操纵</h3><p>默认自动：手机起飞时尝试启用真实体感，授权或数据不可用时保留触控；电脑使用键盘。可以随时手动切换；诊断不会驱动飞机。</p></div>
    <p class="fh-motion-status" data-air-input="1" data-motstat="message" role="status">体感未启用；可用左手摇杆。</p>
    <div class="fh-motion-actions"><button type="button" data-motcmd="auto" aria-pressed="true">自动选择</button><button type="button" data-air-input="1" data-motcmd="enable" aria-pressed="false">体感 / 重试</button><button type="button" data-motcmd="disable" aria-pressed="false">触控</button><button type="button" data-motcmd="keyboard" aria-pressed="false">键盘</button><button type="button" data-motcmd="diagnostic">仅测传感器</button><button type="button" data-air-input="1" data-motcmd="center" disabled>校准中位</button><button type="button" data-motcmd="fullscreen">尝试全屏横屏</button></div>
    <label data-air-input="1" class="fh-sense">灵敏度 <input type="range" data-motrng="sensitivity" min="0.5" max="2" step="0.1" value="1" aria-label="体感灵敏度"><output data-motstat="sens">1.0×</output></label>
    <label data-air-input="1" class="fh-stick-choice">触屏方向控制 <select class="fh-stick-mode" aria-label="触屏方向控制"><option value="stick">虚拟摇杆</option><option value="keys">方向按键</option></select></label>
    <p data-air-input="1" class="fh-note">无需授权也可用摇杆。按住右侧推力＋／−调速，刹车另设；键盘始终可用。若传感器不可用，尝试在 Chrome / Safari 中直接打开；网页预览或文件查看器可能限制体感权限。</p><details class="fh-mobile-diag"><summary>Android / iOS 实时传感器诊断 <b data-motdiag="controlMode">等待检测</b></summary><dl>${[['deviceClassification','设备分类'],['deviceCapabilities','操作能力 / API'],['inputPreference','输入偏好'],['sensorStage','传感器阶段'],['orientationAdvice','方向建议'],['orientation','屏幕方向 / 锁定'],['fullscreen','全屏状态'],['viewport','实际可用视口 / 画布'],['visualViewport','visualViewport / 偏移'],['touchLayout','触控矩形越界'],['browser','浏览器 UA'],['secureContext','安全上下文 / 协议'],['sensorAPI','传感器 API'],['permission','权限汇总'],['permissionOrientation','方向授权'],['permissionMotion','加速度授权'],['policy','权限策略'],['permissionsQuery','浏览器权限查询'],['listenerState','监听器'],['orientationEvents','deviceorientation 计数'],['orientationRaw','方向 α / β / γ'],['absoluteEvents','deviceorientationabsolute 计数'],['absoluteRaw','绝对方向原始值'],['motionEvents','devicemotion 计数'],['motionRaw','加速度原始值'],['sensorData','有效事件'],['lastValid','最后有效事件时间'],['availableSource','近期有效通道'],['source','当前控制数据源'],['calibration','校准状态'],['pitchRoll','相对中位俯仰 / 滚转'],['normalizedPitchRoll','控制器目标 P/R'],['motionCommand','体感归一化输出'],['flightInput','最终游戏控制输入'],['fallbackReason','回退原因']].map(([k,label])=>`<div><dt>${label}</dt><dd data-motdiag="${k}">—</dd></div>`).join('')}</dl><button type="button" class="fh-motion-copy" data-motcmd="report">生成 / 复制当前诊断</button><p class="fh-note" data-motstat="reportMessage">所有传感器数据仅在本机。倾斜手机几次后生成报告，可复制或截图发给开发者。</p><textarea class="fh-motion-report" data-motreport readonly rows="5" aria-label="传感器诊断报告" hidden></textarea></details></section>`;
}
function flowPanel(){
 return `<section class="fh-flow" aria-label="气流特效">
 <div><strong>气流特效</strong><b data-flowstate="1">等待起飞</b></div>
 <div class="fh-flow-track"><i data-flowbar="1"></i></div>
 <div><span data-flowread="1">真空速 —</span><span data-flowat="1">触发 —</span></div>
 <div class="fh-flow-opts"><span>触发时机</span>${[[.9,'提前'],[1,'自动'],[1.15,'延后']].map(([value,label])=>`<button type="button" data-flowpick="${value}" aria-pressed="${value===1}">${label}</button>`).join('')}</div>
 <div class="fh-flow-opts"><span>气流粗细</span>${[[1,'纤细'],[1.85,'加粗'],[2.7,'醒目']].map(([value,label])=>`<button type="button" data-flowwidth="${value}" aria-pressed="${value===1.85}">${label}</button>`).join('')}</div>
 <p>超过触发速度后，翼尖涡流随空速增强，拉升和大坡度转弯时会变宽。驾驶舱仅在视野两侧显示。接近马赫 1 时，外部视角会短暂出现凝结雾。按 F 开关气流。</p>
 </section>`;
}
// Reopen this same offline file or local route. Only a deliberate pick
// changes the departure; the normal Start button keeps the selected flight.
const SHOTS={
  redwood:['晨雾红杉林','trainer',56,5.75],
  archipelago:['群岛夕照','airliner',527,17.62],
  coast:['海岸山脊','business',893,16.02],
  front:['迎向雨带','yacht',35,16.4,'front'],
  storm:['风暴涌浪','earthrace',35,13.4,'storm'],
  reef:['浅礁潜航','sub',893,13.4]
};
export function filmDeparture(href,id){
  if(!Object.hasOwn(SHOTS,id))return null;
  const marine=isMarine(SHOTS[id][1]);
  const site=urlForTerrainSite(href,marine?'coast':id);
  if(!site)return null;
  const u=new URL(site),[,aircraft,weatherSeed,sunHour,sea]=SHOTS[id];
  if(marine)u.searchParams.delete('dive');
  if(sea)u.searchParams.set('sea',sea);else u.searchParams.delete('sea');
  u.searchParams.delete('pickOnce');
  for(const [key,value] of Object.entries({seed:893,aircraft,weatherSeed,sunHour,cinema:1}))
    u.searchParams.set(key,value);
  return u.href;
}
export function estuaryURL(href,enabled,id){
 const url=new URL(href);
 if(!['file:','http:','https:'].includes(url.protocol))return null;
 if(enabled)url.searchParams.set('estuaryTrial','all');
 else url.searchParams.delete('estuaryTrial');
 if(validId(id))url.searchParams.set('aircraft',id);
 return url.href;
}
function instrumentControl(){
 return '<button type="button" data-do="instruments"><span>仪表显示</span><b data-instruments>自动</b></button>';
}
function extraSettings(){
 return `<details class="fh-guide fh-extra"><summary>气流与光照</summary>${flowPanel()}${solarControls()}</details>`;
}
function introSwitches(trial){
 const label=trial==='all'?'自动选流域':trial?'单流域':'关闭';
  return `<div class="fh-page-lead"><small>CONFIGURATION</small><h3>模拟设置</h3></div>
    <fieldset class="fh-env-quality"><legend>电影跟拍</legend>
      <div class="fh-quality-choices fh-shot-list">${Object.entries(SHOTS).map(([id,[name]])=>
       `<button type="button" data-shot="${id}">${name}</button>`).join('')}</div>
      <p>选择场景会重新载入起点、机型和天气。飞行或航行中可按 K 跟拍，拖动取景，轻点画面退出。</p>
    </fieldset>
    <div class="fh-settings">${[['weather','区域天气','开启'],['airflow','气流显示','开启'],['scale','渲染分辨率','自动']].map(([k,label,d])=>`<button type="button" data-preaction="${k}"><span>${label}</span><b data-prestatus="${k}">${d}</b></button>`).join('')}${instrumentControl()}</div>
    ${environmentQualityControls()}${extraSettings()}
    <details class="fh-guide fh-extra"><summary>河口联动试验 · ${label}</summary>
     <p>根据上游降雨自动调整河口水色和水下透光。更改后将重新载入。</p>
     <button type="button" data-estuary="toggle">${trial?'关闭试验':'自动选择流域并启用'}</button>
     ${trial===true?'<button type="button" data-estuary="all">扩大到所有流域</button>':''}
    </details>`;
}
export class HUD {
  constructor(callbacks={}) {
    this.cb=callbacks;this.openDive=callbacks.openDive===true;this.started=false;this.dead=false;this.help=false;this.layout='qwerty';this.paused=false;
    this.activeAircraft='business';this.pendingAircraft='business';this.pages={intro:1,help:1};this.stickMode='stick';this.stickPointer=null;this.wxUpdated=-Infinity;this.lastMotionView='';
    this.lastUi=-1e9;this.mapLast=-1e9;this.mapDirty=true;this.track=[];this.presses=new Map();this.lastTime=performance.now();this.elapsed=0;this.cache=new Map();this._listeners=[];
    const root=this.root=document.createElement('div');root.id='fh-shell';
    this.instrumentMode='auto';root.dataset.instruments='auto';
    root.dataset.state='intro';root.dataset.domain='air';
    root.innerHTML=`<div class="fh-flight" data-flight>
      <header class="fh-top">
        <div class="fh-badge"><i>${icon}</i><div><b>MERIDIAN</b><small id="fh-aircraft-tag">03 / 公务机</small><small class="fh-input-badge" data-input-status="true">自动控制</small></div></div>
        <div class="fh-status"><i></i><span id="fh-status">巡航</span></div>
        <div class="fh-actions"><button type="button" data-do="mode" title="切换外部、座舱与自由环绕视角 (C)"><span class="fh-action-glyph">◎</span><span id="fh-camera">外部跟随</span></button><button type="button" data-do="cinema" title="电影跟拍 (K) · 轻点画面退出"><span class="fh-action-glyph">▣</span><span>跟拍</span></button><button type="button" data-do="help" title="打开海空控制面板"><span class="fh-action-glyph">≡</span><span>控制</span></button></div>
      </header>
      <div class="fh-compass" aria-label="航向"><span>HDG <em id="fh-heading-cardinal">—</em></span><b id="fh-heading">–––°</b><canvas id="fh-tape" width="510" height="52" aria-hidden="true"></canvas><i></i></div>
      <div class="fh-alert" id="fh-alert" role="status" hidden></div>
      <div class="fh-reticle" aria-hidden="true"><i></i><b></b></div>
      <section class="fh-pfd" aria-label="主仪表"><div class="fh-instrument-label"><span>01 / PRIMARY</span><b id="fh-primary-name">飞行仪表</b></div>
        <div class="fh-pfd-row"><div class="fh-attitude"><canvas id="fh-attitude" width="208" height="208" aria-label="人工地平仪"></canvas><small>ATTITUDE</small></div>
        <div class="fh-readings">${metric('真空速','speed','km/h')}${metric('海拔','alt','FT MSL')}${metric('升降率','vs','FT/MIN')}${metric('离地','agl','FT AGL')}</div></div>
        <section class="fh-aero" id="fh-aero" aria-label="民用游戏机型空气动力学读数" hidden>
          <div class="fh-aero-row"><span title="机身纵轴与相对气流间的有符号角度，不是俯仰角">迎角 α <b id="fh-aero-alpha"></b></span><span title="当前迎角方向的模型分离起点">起始 <b id="fh-aero-limit"></b></span><span title="模型中的气流分离程度"><i class="fh-aero-signal" aria-hidden="true"></i>分离 <b id="fh-aero-separation"></b></span></div>
          <div class="fh-aero-meter" aria-hidden="true"><i id="fh-aero-fill"></i></div>
          <div class="fh-aero-row fh-aero-secondary"><span id="fh-aero-eas-slot" title="等效空速，按当前动压折算；主速度仪为真空速">EAS <b id="fh-aero-eas"></b> km/h</span><span id="fh-aero-authority-slot" title="当前副翼横滚控制效能；不代表所有操纵面">滚转舵效 <b id="fh-aero-authority"></b></span><span id="fh-aero-load-slot" title="气动力沿机身上方的分量除以当地机重，不是座舱加速度计">气动载荷 <b id="fh-aero-load"></b></span></div>
        </section>
        <div class="fh-ice" id="fh-ice" title="翼冰为模拟积冰程度。失速参考值按当前升力上限与 1 g 等效空速估算。" hidden>
          <span>翼冰 <b id="fh-ice-level"></b></span><b id="fh-ice-mode"></b><span>失速参考 <b id="fh-ice-vs"></b> km/h</span>
        </div>
        <div class="fh-waterline" id="fh-waterline" aria-label="平均海面为零，正值向上" hidden><span title="艇中心处波面的瞬时高度，高于或低于平均海面，不是波峰到波谷的浪高">波面 <b id="fh-wave-height"></b> m</span><span title="艇体水线参考点相对于平均海面的升沉，不是潜航深度">艇体升沉 <b id="fh-vessel-heave"></b> m</span></div>
        <div class="fh-throttle"><span title="发动机功率或油门指令百分比"><span id="fh-command-label">THR</span> <b id="fh-power">–</b>%</span><i><b id="fh-power-bar"></b></i><em id="fh-mach" title="马赫数；100 公里以上不显示">M –</em><em id="fh-thrust" title="当前发动机总推力">– kN</em><b id="fh-ab-light" hidden title="加力燃烧室已点燃">AB</b><em id="fh-fps">– FPS</em></div>
      </section>
      <section class="fh-nav" aria-label="全球位置与当地天气"><div class="fh-instrument-label"><span>02 / NAV</span><b>地面航迹 · 展开</b></div>
        <canvas id="fh-map" width="320" height="160" aria-label="北朝上全球航迹图，红点为当前位置，点按展开"></canvas>
        <div class="fh-coords"><b id="fh-lat">––°N</b><b id="fh-lon">––°E</b></div>
        <div class="fh-sun" id="fh-sun-row" title="按当前位置与游戏太阳推算的地面太阳时，不是设备时间" hidden><span>地面太阳时</span><b id="fh-solar-local"></b></div>
        <div class="fh-weather" title="当前位置的海面或空域天气"><span>WX</span><b id="fh-weather-label">晴朗</b><small id="fh-atmo-band" class="fh-atmo-band" title="按海拔和纬度估算的大气层，不是天气预报" hidden></small></div>
      </section>
      <aside id="fh-perf" class="fh-perf" aria-label="性能诊断" hidden><div class="fh-perf-head"><b>性能诊断</b><button type="button" data-do="perf" aria-label="关闭性能诊断">×</button></div>
        <pre id="fh-perf-data">采样中…</pre><button type="button" class="fh-perf-scale" data-do="scale">分辨率：<b id="fh-scale-live">自动</b> ↻</button></aside>
      <label class="fh-camera-slider" for="fh-camera-zoom" aria-label="镜头远近">
        <span>近 <output id="fh-camera-zoom-value" for="fh-camera-zoom">镜头 50%</output> 远</span>
        <input type="range" id="fh-camera-zoom" data-camera-zoom="true" min="0" max="1" step=".01" value=".5" aria-label="镜头距离；左近右远">
      </label>
      <div class="fh-touch" aria-label="触屏载具操纵">
        <div id="fh-joystick" class="fh-stick" role="group" aria-label="虚拟摇杆：向上拖抬头、向右拖右倾"><span class="fh-stick-cross" aria-hidden="true"></span><b class="fh-stick-knob" aria-hidden="true"></b><small>摇杆</small></div>
        <div class="fh-dpad">${touchKey('抬头','ArrowUp')}${touchKey('左倾','ArrowLeft')}${touchKey('右倾','ArrowRight')}${touchKey('低头','ArrowDown')}</div>
        <div class="fh-touch-power">${touchKey('推力＋','ShiftLeft','增加推力')}${touchKey('左舵','YawLeft','左偏航')}${touchKey('右舵','KeyE','右偏航')}${touchKey('推力−','ControlLeft','降低推力')}${touchKey('刹车','KeyB','按住刹车')}<button type="button" data-touchcmd="afterburner" title="切换加力待命；须高油门才能点燃" aria-pressed="false" hidden>加力</button></div>
      </div>
    </div>
    <div class="fh-cinema-tip" role="status">电影跟拍 · 拖动取景，轻点画面或按 K 退出</div>
    <section id="fh-welcome" class="fh-modal fh-welcome" role="dialog" aria-modal="true" aria-labelledby="fh-welcome-title">
       
      ${siteTag(this.cb.departure)}
      <div class="fh-launch"><div class="fh-kicker"><svg viewBox="0 0 44 25" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.65"><path d="M1 18Q22 -10 43 18M3 21H41M11 18L22 9L33 18L22 15Z"/><path d="M22 1V5M3 14h7M34 14h7"/></svg>MERIDIAN<span>AERA 11</span></div>
      <h1 id="fh-welcome-title">子午线<span>海空行星模拟器</span></h1>
      ${pageNav('intro')}
      <div id="fh-intro-page-1" class="fh-page" data-pagereg="intro" data-pagenum="1" role="region" aria-labelledby="fh-intro-tab-1">${terrainPicker(this.cb.departure)}${hangar('intro')}${worldPicker()}</div>
      <div id="fh-intro-page-2" class="fh-page" data-pagereg="intro" data-pagenum="2" role="region" aria-labelledby="fh-intro-tab-2" hidden>${weatherPage(true)}</div>
      <div id="fh-intro-page-3" class="fh-page" data-pagereg="intro" data-pagenum="3" role="region" aria-labelledby="fh-intro-tab-3" hidden>${motionPanel()}<button type="button" class="fh-sensor-shortcut" data-do="sensorTest">传感器测试</button>${keyboardGuide()}</div>
      <div id="fh-intro-page-4" class="fh-page" data-pagereg="intro" data-pagenum="4" role="region" aria-labelledby="fh-intro-tab-4" hidden>${introSwitches(this.cb.estuaryTrial)}</div>
      <div class="fh-launch-foot"><button id="fh-start" type="button" class="fh-primary" data-do="start"><b id="fh-start-label">起飞</b> <span>↗</span></button><small id="fh-start-note">${this.cb.departure?.randomized?'随机起飞':'起飞点'} · ${TERRAIN_SITES[this.cb.departure?.id]||'海岸上空'}</small></div>
      </div>
    </section>
    <section id="fh-help" class="fh-modal fh-shade" role="dialog" aria-modal="true" aria-labelledby="fh-help-title" hidden><div class="fh-dialog"><p class="fh-route">CONTROL PANEL <b>02</b></p><h2 id="fh-help-title">飞行控制</h2>
      ${pageNav('help')}
      <div id="fh-help-page-1" class="fh-page" data-pagereg="help" data-pagenum="1" role="region" aria-labelledby="fh-help-tab-1">${hangar('help')}${landmarkGuide()}</div>
      <div id="fh-help-page-2" class="fh-page" data-pagereg="help" data-pagenum="2" role="region" aria-labelledby="fh-help-tab-2" hidden>${weatherPage()}</div>
      <div id="fh-help-page-3" class="fh-page" data-pagereg="help" data-pagenum="3" role="region" aria-labelledby="fh-help-tab-3" hidden>${motionPanel()}<button type="button" class="fh-sensor-shortcut" data-do="sensorTest">传感器测试</button>${keyboardGuide()}
      <details class="fh-guide" id="fh-aero-legend"><summary>迎角与失速仪表 <span>游戏读数</span></summary><p class="fh-note">α 是机身与相对气流的夹角，不是机头相对地平线的俯仰角。“起始”是当前正或负迎角方向的分离阈值；“分离”表示气流分离程度，不表示发动机熄火。主速度读数 TAS 是真空速，EAS 是按动压折算的等效空速；速度均显示 km/h。滚转舵效衡量此刻的横滚响应；气动载荷是气动力在机身上方向上的分量与机重之比。所有数值仅用于游戏。</p></details></div>
      <div id="fh-help-page-4" class="fh-page" data-pagereg="help" data-pagenum="4" role="region" aria-labelledby="fh-help-tab-4" hidden><div class="fh-settings">${instrumentControl()}<button type="button" data-do="boost"><span>轨道辅助</span><b id="fh-boost-tag">关闭</b></button><button type="button" data-do="descend"><span>返航辅助</span><b id="fh-descend-tag">关闭</b></button><button type="button" data-do="time"><span>模拟时间</span><b id="fh-time-tag">1×</b></button><button type="button" data-do="pause"><span>模拟状态</span><b id="fh-pause-tag">飞行中</b></button><button type="button" data-do="airflow"><span>气流显示</span><b id="fh-airflow-tag">开启</b></button><button type="button" data-do="weather" title="区域天气开关 (H)"><span>区域天气</span><b id="fh-weather-tag">开启</b></button><button type="button" data-do="perf"><span>性能诊断 (O)</span><b id="fh-perf-tag">关闭</b></button><button type="button" data-do="scale"><span>渲染分辨率</span><b id="fh-scale-tag">自动</b></button><button type="button" data-do="afterburner" title="高油门时启用加力 (G)" hidden><span>加力燃烧室</span><b id="fh-ab-tag">关闭</b></button></div>
      <div class="fh-settings fh-cinema-action"><button type="button" data-do="cinema"><span>电影跟拍 · 轻点画面退出</span><b>K</b></button></div>
      ${environmentQualityControls()}${extraSettings()}<p class="fh-note" id="fh-help-note">打开控制面板时自动暂停，返回仪表会恢复原状态。升轨和返航辅助互斥：前者爬升至约 400 km 并加速入轨，后者逐步回到离地约 100 m。</p></div>
      <button type="button" class="fh-primary" data-do="closeHelp">返回仪表 <span>↗</span></button></div>
    </section>
    <section id="fh-crash" class="fh-modal fh-shade" role="dialog" aria-modal="true" aria-labelledby="fh-crash-title" hidden><div class="fh-dialog fh-crash"><div class="fh-kicker"><i></i> FLIGHT RECORDER</div><p class="fh-route">事件记录 <b>03</b></p><h2 id="fh-crash-title">飞行中断</h2>
      <p class="fh-story">飞机已撞击地表。按 R 或点击按钮，回到本次起点。</p><div class="fh-crash-log"><span>触地位置</span><b id="fh-crash-coord">–</b><span>本次飞行</span><b id="fh-crash-time">–</b></div>
      <button type="button" class="fh-primary" data-do="reset">重新升空 <span>R</span></button></div>
    </section>`;
    document.body.appendChild(root);
    const id=x=>root.querySelector('#fh-'+x);this.nodes={};
    for(const key of ['heading','heading-cardinal','speed','alt','vs','agl','power','fps','lat','lon','status','camera','alert','boost-tag','descend-tag','time-tag','pause-tag','airflow-tag','crash-coord','crash-time','aircraft-tag','weather-label','atmo-band','weather-tag','ab-tag','mach','thrust','ab-light','command-label','perf-tag','scale-tag','scale-live','perf-data','primary-name','help-title','start-label','start-note','berth','help-note','speed-title','alt-title','vs-title','agl-title','speed-unit','alt-unit','vs-unit','agl-unit','aero-alpha','aero-limit','aero-separation','aero-eas','aero-authority','aero-load','wave-height','vessel-heave','solar-local'])this.nodes[key]=id(key);
    const seedInput=id('seed-input'),seedStatus=id('seed-status');
    const seedMessage=(message,invalid=false)=>{
      seedInput.setAttribute('aria-invalid',String(invalid));seedStatus.textContent=message;
    };
    const loadSeed=seed=>{
      if(this.started)return;
      try{
        const loc=window.location,href=urlForWorldSeed(loc.href,seed);
        if(!href){seedMessage('当前预览不支持换图，请用浏览器打开下载的 HTML 文件。');return;}
        if(href===loc.href){seedMessage('已经是这张地图，可直接出发。');return;}
        seedMessage('正在载入地图 '+seed+'…');
        loc.assign(href);
      }catch{seedMessage('当前预览未能切换地图，请用浏览器打开下载的 HTML 文件。');}
    };
    this.listen(id('seed-form'),'submit',e=>{
      e.preventDefault();if(this.started)return;
      const seed=parseWorldSeedInput(seedInput.value);
      if(seed===null){seedMessage('请输入 0 到 4294967295 之间的十进制整数。',true);seedInput.focus();return;}
      loadSeed(seed);
    });
    this.listen(seedInput,'input',()=>{if(seedInput.getAttribute?.('aria-invalid')==='true')seedMessage('同一种子能重现地形；天气每次独立生成。');});
    this.listen(id('random-seed'),'click',()=>{
      if(this.started)return;
      const rng=globalThis.crypto;
      if(typeof rng?.getRandomValues!=='function'){seedMessage('浏览器暂不支持随机选图，可手动输入任意种子。');return;}
      let seed=rng.getRandomValues(new Uint32Array(1))[0];
      if(seed===WORLD_SEED)seed=(seed+1)>>>0;
      seedInput.value=String(seed);loadSeed(seed);
    });
    for(const form of root.querySelectorAll('[data-wxseed-form]')){
      const input=form.querySelector('[data-wxseed-input]'),status=form.querySelector('[data-wxseed-status]'),random=form.querySelector('[data-wxseed-random]');
      if(Number.isInteger(callbacks.weatherSeed))input.value=String(callbacks.weatherSeed);
      const load=seed=>{if(seed===null){status.textContent='请输入 0–4294967295 的整数。';input.focus();return;}const loc=window.location,href=urlForWeatherSeed(loc?.href,seed);if(!href){status.textContent='请在实际浏览器中打开下载的 HTML 文件。';return;}if(href===loc.href){status.textContent='天气种子相同，正在重新载入。';loc.reload?.();return;}status.textContent='重新载入天气 '+seed+'…';loc.assign(href);};
      this.listen(form,'submit',e=>{e.preventDefault();load(parseWorldSeedInput(input.value));});
      this.listen(random,'click',()=>{let seed=(Math.random()*0x100000000)>>>0;if(seed===callbacks.weatherSeed)seed=(seed+1)>>>0;input.value=String(seed);load(seed);});
    }
    this.terrainPicker=id('terrain-picker');this.seaStart=id('sea-start');
    this.waterline=id('waterline');this.sunRow=id('sun-row');
    this.iceBox=id('ice');
    for(const key of ['ice-level','ice-mode','ice-vs'])this.nodes[key]=id(key);
    this.aeroBox=id('aero');this.aeroFill=id('aero-fill');this.aeroLegend=id('aero-legend');
    this.aeroSlots={eas:id('aero-eas-slot'),authority:id('aero-authority-slot'),load:id('aero-load-slot')};
    this.cameraZoomInput=id('camera-zoom');this.cameraZoomText=id('camera-zoom-value');
    this.tape=id('tape');this.att=id('attitude');this.mapCanvas=id('map');this.powerBar=id('power-bar');this.crashEl=id('crash');this.helpEl=id('help');this.welcome=id('welcome');
    this.hangars={intro:id('hangar-intro'),help:id('hangar-help')};
    this.environmentQuality='auto';this.qualityButtons=root.querySelectorAll('button[data-quality]');
    this.perfBox=id('perf');this.abButton=root.querySelector('[data-do="afterburner"]');
    this.touchAB=root.querySelector('[data-touchcmd="afterburner"]');
    this.joy=id('joystick');this.knob=this.joy.querySelector('.fh-stick-knob');this.root.dataset.touchmode='stick';
    this.menuTabs=root.querySelectorAll('[data-pagesel]');this.menuPanels=root.querySelectorAll('[data-pagereg]');
    this.wxReadouts={intro:this.welcome.querySelectorAll('[data-wxfield]'),help:this.helpEl.querySelectorAll('[data-wxfield]')};
    this.wxMode={intro:'region',help:'region'};this.wxViews={};
    for(const [where,scope] of [['intro',this.welcome],['help',this.helpEl]]){
      this.wxViews[where]={buttons:scope.querySelectorAll('[data-wxmode]'),panes:scope.querySelectorAll('[data-wxdiag]'),
        cells:Array.from(scope.querySelectorAll('[data-wxcell]'),n=>({n,value:n.querySelector('strong')||n.children[1],label:n.querySelector('span')||n.children[2]})),
        bars:Array.from(scope.querySelectorAll('[data-wxbar]'),n=>({n,fill:n.children[0]})),line:scope.querySelector('[data-wxline]')};
    }
    this.motionNodes={message:root.querySelectorAll('[data-motstat="message"]'),sens:root.querySelectorAll('[data-motstat="sens"]'),ranges:root.querySelectorAll('[data-motrng]'),actions:root.querySelectorAll('[data-motcmd]'),diagnostics:root.querySelectorAll('[data-motdiag]'),reports:root.querySelectorAll('[data-motreport]'),reportMessages:root.querySelectorAll('[data-motstat="reportMessage"]'),inputBadges:root.querySelectorAll('[data-input-status]')};
    this.preStatus={weather:root.querySelector('[data-prestatus="weather"]'),airflow:root.querySelector('[data-prestatus="airflow"]'),scale:root.querySelector('[data-prestatus="scale"]')};this.preAirflow=root.querySelector('[data-preaction="airflow"]');
    this.flowPanels=[this.welcome,this.helpEl].map(n=>({
     state:n.querySelector('[data-flowstate]'),bar:n.querySelector('[data-flowbar]'),read:n.querySelector('[data-flowread]'),at:n.querySelector('[data-flowat]'),buttons:n.querySelectorAll('[data-flowpick]'),widths:n.querySelectorAll('[data-flowwidth]')
    }));
    this.syncLayout();this.showAircraft('intro');this.showAircraft('help');
    this.listen(root,'change',e=>{if(e.target.classList.contains('fh-layout')){this.liftAll();this.layout=e.target.value;this.syncLayout();this.cb.onLayout?.(this.layout);}});
    this.listen(root,'change',e=>{if(e.target.classList.contains('fh-stick-mode')){this.liftAll();this.stickMode=e.target.value==='keys'?'keys':'stick';root.dataset.touchmode=isMarine(this.activeAircraft)?'keys':this.stickMode;for(const n of root.querySelectorAll('.fh-stick-mode'))n.value=this.stickMode;this.cb.onTouchLayout?.();}});
    this.listen(root,'input',e=>{if(e.target.id==='fh-camera-zoom'){const v=Number(e.target.value);if(Number.isFinite(v))this.cb.onCameraZoom?.(clamp(v,0,1));}});
    this.listen(root,'input',e=>{if(e.target.dataset.motrng==='sensitivity'){const v=Number(e.target.value);if(Number.isFinite(v))this.cb.onMotionSensitivity?.(clamp(v,.5,2));}});
    this.listen(root,'click',e=>{const page=e.target.closest('[data-pagesel]');if(page){this.selectPage(page.dataset.pagesel,Number(page.dataset.pagenum));return;}
      const wxSwitch=e.target.closest('[data-wxmode]');if(wxSwitch){const where=wxSwitch.closest('#fh-welcome')?'intro':'help';this.setWeatherView(where,wxSwitch.dataset.wxmode);return;}
      const motion=e.target.closest('[data-motcmd]');if(motion){if(motion.disabled)return;const k=motion.dataset.motcmd;if(k==='auto')this.cb.onMotionAuto?.(e);else if(k==='keyboard')this.cb.onMotionKeyboard?.(e);else if(k==='enable')this.cb.onMotionEnable?.(e);else if(k==='diagnostic'){for(const el of this.root.querySelectorAll('.fh-mobile-diag'))el.open=true;this.cb.onMotionDiagnostic?.(e);}else if(k==='report')this.showMotionReport();else if(k==='center')this.cb.onMotionRecenter?.();else if(k==='disable')this.cb.onMotionDisable?.(e);else if(k==='fullscreen')this.cb.onMobilePresentation?.(e);return;}
      const width=e.target.closest('[data-flowwidth]');if(width){this.cb.onFlowWidth?.(Number(width.dataset.flowwidth));return;}
      const flow=e.target.closest('[data-flowpick]');if(flow){this.cb.onFlowTrigger?.(Number(flow.dataset.flowpick));return;}
      const pre=e.target.closest('[data-preaction]');if(pre){this.action(pre.dataset.preaction);return;}
      if(e.target.closest('[data-touchcmd="afterburner"]')){if(this.started&&!this.help&&!this.paused&&!this.crashed&&!this.touchAB.hidden)this.action('afterburner');return;}
      const experiment=e.target.closest('[data-estuary]');
      if(experiment&&!this.started){
        const loc=window.location;
        const next=estuaryURL(loc.href,experiment.dataset.estuary==='all'||!this.cb.estuaryTrial,this.activeAircraft);
        if(next)loc.assign(next);
        return;
      }
      const light=e.target.closest('button[data-solar-hour]');
      if(light){this.cb.onSolarHour?.(+light.dataset.solarHour);return;}
      const quality=e.target.closest('button[data-quality]');
      if(quality){const level=quality.dataset.quality;if(this.setEnvironmentQuality(level))this.cb.onEnvironmentQuality?.(level);return;}
      const glassRoute=e.target.closest('[data-glass-route]');
      if(glassRoute&&!this.started){
        const loc=window.location,href=windshieldDeparture(loc.href,glassRoute.dataset.glassRoute);
        if(href&&href!==loc.href)loc.assign(href);
        else if(href)this.selectPage('intro',1);
        return;
      }
      const shot=e.target.closest('[data-shot]');
      if(shot&&!this.started){
        const loc=window.location,href=filmDeparture(loc.href,shot.dataset.shot);
        if(href&&href!==loc.href)loc.assign(href);
        else if(href)this.selectPage('intro',1);
        return;
      }
      if(e.target.closest('[data-random-start]')){
        if(!this.started){const loc=window.location,href=urlForTerrainSite(loc.href,'random');if(href)loc.assign(href);}
        return;
      }
      const site=e.target.closest('[data-terrainsite]');if(site){if(!this.started){const loc=window.location,href=urlForTerrainSite(loc?.href,site.dataset.terrainsite);const status=id('terrain-status');if(href&&href!==loc.href){status.textContent='正在载入地貌…';loc.assign(href);}else if(!href){status.textContent='请用浏览器打开下载的 HTML。';}}return;}
      const filter=e.target.closest('[data-fleet]');
      if(filter){filterHangar(filter.closest('.fh-hangar'),filter.dataset.fleet);return;}
      const slot=e.target.closest('[data-aircraft]');if(slot){this.pickAircraft(slot.dataset.aircraft);return;}const b=e.target.closest('[data-do]');if(b)this.action(b.dataset.do,e);});
    this.listen(this.joy,'pointerdown',e=>{if(!this.started||this.paused||this.help||this.crashed||this.stickPointer!==null||this.root.dataset.touchmode!=='stick'||(e.pointerType==='mouse'&&e.button!==0))return;
      e.preventDefault();this.stickPointer=e.pointerId;this.joy.setPointerCapture?.(e.pointerId);this.joy.classList.add('held');this.moveStick(e);});
    this.listen(this.joy,'pointermove',e=>{if(e.pointerId===this.stickPointer){e.preventDefault();this.moveStick(e);}});
    for(const name of ['pointerup','pointercancel','lostpointercapture'])this.listen(this.joy,name,e=>{if(e.pointerId===this.stickPointer)this.releaseStick();});
    this.listen(root,'pointerdown',e=>{const b=e.target.closest('button[data-key]');if(!b || this.crashed || this.help || this.paused || !this.started)return;
      e.preventDefault();let code=b.dataset.key;if(code==='YawLeft')code=this.layout==='azerty'?'KeyA':'KeyQ';
      if(this.presses.has(e.pointerId))this.lift(e.pointerId);
      b.setPointerCapture?.(e.pointerId);this.presses.set(e.pointerId,{code,b});b.classList.add('held');
      if([...this.presses.values()].filter(p=>p.code===code).length===1)this.emitKey('keydown',code);});
    for(const event of ['pointerup','pointercancel','lostpointercapture'])this.listen(root,event,e=>this.lift(e.pointerId));
    this.listen(window,'blur',()=>this.liftAll());this.listen(document,'visibilitychange',()=>{if(document.hidden)this.liftAll();});
    this.listen(window,'keydown',e=>{if(e.key==='Escape' && this.help){e.preventDefault();e.stopImmediatePropagation();this.action('closeHelp');}},{capture:true});
    this.mapOverlay=new MapOverlay(this);
    makeMap(this);
  }
  setCinema(on){
    this.root.dataset.cinema=String(on);
    if(!on)this.mapDirty=true;
  }
  get mapOpen(){return !!this.mapOverlay?.opened;}
  setCameraZoom(v,mode){if(!Number.isFinite(v)||!this.cameraZoomInput)return;const z=clamp(v,0,1);this.cameraZoomInput.value=String(z);const prefix=mode===1?'视野':'镜头';this.cameraZoomText.textContent=prefix+' '+Math.round(z*100)+'%';this.cameraZoomInput.setAttribute('aria-valuetext',prefix+' '+Math.round(z*100)+'%，0 最近，100 最远');}
  listen(t,e,f,o){t.addEventListener(e,f,o);this._listeners.push([t,e,f,o]);}
  selectPage(where,n){
    if(!Object.hasOwn(this.pages,where)||!Number.isInteger(n)||n<1||n>4)return;
    this.pages[where]=n;
    for(const t of this.menuTabs)if(t.dataset.pagesel===where)t.setAttribute('aria-pressed',String(Number(t.dataset.pagenum)===n));
    for(const p of this.menuPanels)if(p.dataset.pagereg===where)p.hidden=Number(p.dataset.pagenum)!==n;
    if(n===1)this.showAircraft(where);if(n===2)this.wxUpdated=-Infinity;
  }
  moveStick(e){
    const r=this.joy.getBoundingClientRect(),rad=Math.max(1,Math.min(r.width,r.height)*.5);
    let roll=(e.clientX-r.left-r.width/2)/(rad*.8),pitch=(r.top+r.height/2-e.clientY)/(rad*.8);
    const mag=Math.hypot(pitch,roll);if(mag>1){pitch/=mag;roll/=mag;}if(mag<.065){pitch=roll=0;}
    this.knob.style.transform='translate(calc(-50% + '+(roll*rad*.56).toFixed(1)+'px),calc(-50% + '+(-pitch*rad*.56).toFixed(1)+'px))';
    this.cb.onJoystick?.(pitch,roll,true);
  }
  releaseStick(){
    const id=this.stickPointer;if(id===null)return;this.stickPointer=null;
    if(this.joy.hasPointerCapture?.(id))this.joy.releasePointerCapture(id);this.joy.classList.remove('held');
    this.knob.style.transform='translate(-50%,-50%)';this.cb.onJoystick?.(0,0,false);
  }
  setMotionStatus(s){
    if(!s)return;this.lastMotionDiagnostics={state:s.state,monitoring:s.monitoring,enabled:s.enabled,calibrated:s.calibrated,streams:s.streams,source:s.source,lastControlSampleMs:s.lastControlSampleMs,...s.diagnostics};const st=s.state||'off',on=!!s.enabled,busy=st==='requesting'||st==='permission',value=Number(s.sensitivity),v=Number.isFinite(value)?clamp(value,.5,2):1;
    const message=s.message||(on?'体感已启用，可校准中位。':'体感未启用；可用左手摇杆。');
    const sig=[st,on,busy,v,message,s.active,s.requested,s.retryable,s.hasFreshData,s.canCalibrate,s.monitoring,s.inputPreference,s.adaptationLabel].join('|');for(const n of this.motionNodes.diagnostics){const raw=s.diagnostics?.[n.dataset.motdiag];const text=raw==null?'—':String(raw);if(n.textContent!==text)n.textContent=text;}if(sig===this.lastMotionView)return;this.lastMotionView=sig;
    for(const n of this.motionNodes.message)n.textContent=message;
    for(const n of this.motionNodes.inputBadges)n.textContent=s.adaptationLabel||'键盘';
    for(const n of this.motionNodes.sens)n.textContent=v.toFixed(1)+'×';
    for(const n of this.motionNodes.ranges)if(Number(n.value)!==v)n.value=String(v);
    for(const b of this.motionNodes.actions){
      const k=b.dataset.motcmd,pref={auto:'auto',enable:'motion',disable:'touch',keyboard:'keyboard'}[k];
      if(pref)b.setAttribute('aria-pressed',String(s.inputPreference===pref));
      b.disabled=k==='diagnostic'||k==='enable'?busy:k==='center'?!(on&&(s.canCalibrate??s.hasFreshData??!busy)):false;
    }
  }
  showMotionReport(){
    const report=JSON.stringify({version:'23.3',timestamp:new Date().toISOString(),...this.lastMotionDiagnostics},null,2);
    for(const n of this.motionNodes.reports){n.hidden=false;n.value=report;}
    const status=t=>{for(const n of this.motionNodes.reportMessages)n.textContent=t;};
    status('报告已生成。可长按文本复制，或截图。');
    try{const copy=window.navigator?.clipboard?.writeText;if(typeof copy==='function')Promise.resolve(copy.call(window.navigator.clipboard,report)).then(()=>status('报告已复制。'),()=>{});}catch{}
  }
  setWeatherView(where,name){
    const ui=this.wxViews[where];if(!ui||!WX_SECTIONS.includes(name))return;this.wxMode[where]=name;
    for(const b of ui.buttons)b.setAttribute('aria-pressed',String(b.dataset.wxmode===name));
    for(const p of ui.panes)p.hidden=p.dataset.wxdiag!==name;
    this.wxUpdated=-Infinity;
  }
  weatherDiagrams(where,data,enabled){
    const view=this.wxViews[where],available=enabled&&data?.inspectorSubmerged!==true;
    const samples=available&&Array.isArray(data?.regionSamples)?data.regionSamples:[];
    const grid=available&&typeof data?.regionGrid==='string'?data.regionGrid.split('\n').flatMap(row=>row.split('|').map(v=>v.trim())):[];
    let total=0,nValid=0;
    for(const [i,cell] of view.cells.entries()){
      const v=samples[i],ok=finite01(v),pct=ok?wxPercent(v):'—',label=grid.length===9?grid[i]:'—';
      if(ok){total+=v;nValid++;}if(cell.value.textContent!==pct)cell.value.textContent=pct;
      if(cell.label.textContent!==label)cell.label.textContent=label;
      const bucket=ok?String(Math.min(4,Math.floor(v*5))):'na';if(cell.n.dataset.cover!==bucket)cell.n.dataset.cover=bucket;
    }
    const rows=available&&Array.isArray(data?.cloudRecords)?data.cloudRecords:null;
    const readout=Object.create(null),alt=data?.altitudeM;
    readout.regionalCoverage=nValid===9?wxPercent(total/9)+' · 9 点均值':'—';
    // The cloud diagram is a common, local, sea-level elevation reference, never an atlas of sky pixels.
    let top=12000;if(rows)for(const r of rows)if(Number.isFinite(r.top))top=Math.max(top,r.top);
    if(Number.isFinite(alt)&&alt>0)top=Math.max(top,Math.min(20000,alt));top=Math.ceil(top/2000)*2000;
    const line=view.line,gauge=Number.isFinite(alt)&&alt>=0&&alt<=top&&available;
    line.hidden=!gauge;if(gauge)line.style.bottom=(100*alt/top).toFixed(2)+'%';
    for(const [i,v] of view.bars.entries()){
      const r=rows?.[i],valid=r&&Number.isFinite(r.base)&&Number.isFinite(r.top)&&r.top>r.base;
      v.n.hidden=!valid;
      if(valid){const base=clamp(r.base/top,0,1),hi=clamp(r.top/top,0,1);v.fill.style.bottom=(base*100).toFixed(2)+'%';v.fill.style.height=((hi-base)*100).toFixed(2)+'%';
        const phase=WX_PHASE[r.lifecycleStage]||'阶段未提供';v.n.dataset.life=r.lifecycleStage||'unknown';v.n.setAttribute('title',wxCloudName(r)+' · '+phase+' · '+wxKm(r.base)+'–'+wxKm(r.top)+' km');}
    }
    readout.profileScale=available?'0–'+(top/1000).toFixed(0)+' km ASL':'—';
    const condition=!enabled?'天气关闭，未采样。':data?.inspectorSubmerged?'水下不采样空中云体。':!rows?'未收到局部云记录。':!rows.length?'本位置未提交局部云组；远层云仍可能出现。':(rows.length>view.bars.length?'仅绘前 '+view.bars.length+' 组，明细保留全部。':'每列代表一组，不表示云体间的水平距离。');
    const altNote=!enabled||!Number.isFinite(alt)?'':alt>top?' 载具高于图表上限（'+wxKm(alt)+' km）。':alt>=0?' 金色虚线为载具海拔。':' 载具在平均海平面下。';
    readout.profileNote=condition+altNote;
    if(rows)readout.cloudDetails=rows.length?rows.map(wxDescribe).join('\n\n'):'无局部体积云';
    else if(!available)readout.cloudDetails=data?.inspectorSubmerged?'水下不采样':'—';
    const st=available?data?.cloudRenderer:null;
    readout.renderCandidates=wxCount(st?.candidates);readout.renderSubmitted=wxCount(st?.visibleCells);
    readout.renderCap=wxCount(st?.maxCells);readout.renderSteps=wxCount(st?.steps);readout.renderStormSteps=wxCount(st?.maxStormSteps);
    readout.localCorePass=wxPercent(st?.immersion);readout.measuredDirect=wxLight(data?.sunlight);readout.measuredAmbient=wxLight(data?.ambientLight);
    readout.shadowGain=wxLight(data?.shadowGain);
    readout.renderSummary=!available?condition:!st?'未收到局部云渲染统计。':st.visibleCells>0?'已提交局部云组。可对比候选数、预算、云层海拔和场景光强，定位未显现的云体。':st.candidates>0?'生成器有候选，但本帧未提交局部云组。请检查预算与可见权重。':st.candidates===0?'本帧没有局部候选。请对照区域云量、相机高度与远层云；零局部云不等于渲染故障。':'候选数据未提供。';
    return readout;
  }
  refreshWeather(where,data,label,enabled,now){
    if(!where||this.pages[where]!==2||now-this.wxUpdated<240)return;this.wxUpdated=now;
    const extras=this.weatherDiagrams(where,data,enabled);
    for(const field of this.wxReadouts[where]){const k=field.dataset.wxfield,v=data?.[k];let text='—';
      if(Object.hasOwn(extras,k))text=extras[k];
      else if(k==='label')text=enabled?(label||'等待读数'):'区域天气已关闭';
      else if(k==='weatherSeed'&&Number.isInteger(v)){text=String(v);}
      else if(enabled&&(k==='cloudDetails'||k==='regionGrid')&&typeof v==='string'){text=v;}
      else if(k==='band'){if(typeof v==='string'&&v)text=v;}else if(k==='altitudeM'){if(Number.isFinite(v))text=Math.round(v).toLocaleString('en-US')+' m';}
      else if(enabled&&Number.isFinite(v)&&(k==='headwind'||k==='crosswind')){
        const from=k==='headwind'?(v>0?'逆风':'顺风'):(v>0?'右侧来风':'左侧来风');
        text=Math.abs(v)<.05?'0.0 m/s':from+' '+Math.abs(v).toFixed(1)+' m/s';
      }
      else if(enabled&&Number.isFinite(v)&&k==='density')text=v.toFixed(3)+' kg/m³';
      else if(enabled&&Number.isFinite(v)&&(k==='verticalWind'||k==='terrainWind')){text=(v>=0?'+':'')+v.toFixed(1)+' m/s';}
      else if(enabled&&['surfaceType','particleType','seaState'].includes(k)&&typeof v==='string')text=v;else if(enabled&&Number.isFinite(v)&&v>=0){if(k==='visibility')text=v>=1000000?'≥ 1,000 km':(v/1000).toFixed(v<10000?1:0)+' km';else if(k==='windSpeed'||k==='gust')text=v.toFixed(1)+' m/s';else if(k==='rainRate'||k==='liquidMmHr'||k==='solidMmHr')text=v.toFixed(1)+' mm/h';else if(k==='temperatureK')text=v.toFixed(1)+' K ('+(v-273.15).toFixed(1)+'°C)';else if(k==='combinedVisibility')text=v>=1000000?'>=1,000 km':(v/1000).toFixed(1)+' km';else if(k==='seaHsM')text=v.toFixed(2)+' m';else if(k==='stormRangeKm')text=v.toFixed(1)+' km';else if(k==='stormBearing')text=(Math.round(v)%360)+'°';else if(k==='stormTopM')text=(v/1000).toFixed(1)+' km';else if(k==='cloudCount')text=String(Math.round(v));else if(k==='windDirection')text=(Math.round(v)%360)+'°';else text=Math.round(clamp(v,0,1)*100)+'%';}
      if(field.textContent!==text)field.textContent=text;
    }
  }
  syncLayout(){
    this.root.querySelectorAll('.fh-layout').forEach(s=>s.value=this.layout);
    this.root.querySelectorAll('.fh-keylist').forEach(ul=>ul.innerHTML=commandList(this.layout,this.activeAircraft));
    if(isMarine(this.activeAircraft)){
      const sub=isDive(this.activeAircraft),az=this.layout==='azerty';
      const steer='← → 或 '+(az?'Q':'A')+' / D 转向。';
      const dive=sub?'↑ / '+(az?'Z':'W')+' 上浮，↓ / S 下潜。':'';
      const keys=steer+dive+'Shift / Ctrl 调节动力，按住 B 减速。';
      const touch='触屏用左侧方向键'+(sub?'转向和升降':'转向')+'，右侧调速。按 C 或点按 ◎ 切换视角。按 K 跟拍，轻点画面退出。';
      for(const hint of this.root.querySelectorAll('.fh-sea-hint'))hint.textContent=keys+touch;
      this.set('help-note',keys+'切换载具会结束当前航段。');
    }
  }
  berthName(id){
    if(this.cb.estuaryReplay)return '河口测点';
    if(this.cb.seaRoute==='front')return '雨带前缘';
    if(this.cb.seaRoute==='storm')return '风暴海域';
    return isDive(id)&&!this.openDive?'珊瑚礁':'开阔海域';
  }
  showBerth(id,vessel){
    // Direct links select the vehicle before its first frame. Show the
    // requested site immediately, then read the resolved spawn once.
    const sub=isDive(id),depth=vessel?.depth??-MARINE_PROFILES[id].spawnAltitude;
    // A failed reef search returns the open-water berth (over 45 m deep).
    if(sub&&vessel?.waterDepth>45)this.openDive=true;
    const name=this.berthName(id);
    this.set('berth',name+(vessel?' · 水深 '+NUM(vessel.waterDepth)+' 米':''));
    this.set('start-note',sub?name+' · 水下 '+NUM(depth)+' 米':id==='lun'?'持续加速掠海 · 减速回落':'动力就绪 · '+(this.cb.seaRoute||this.cb.estuaryReplay?name:'开阔水面'));
  }
  showAircraft(where){
    const id=where==='help'?this.pendingAircraft:this.activeAircraft,h=this.hangars[where],skin=isSkin(id),base=skin?PROFILES[SKIN_BASE[id]]:null,sea=isMarine(id),p=PROFILES[id]||MARINE_PROFILES[id]||AEROSTATS[id]||base||{},cls=FLEET[id][0];
    const put=(sel,text)=>{h.querySelector(sel).textContent=text;};
    put('.fh-index',pad(FLEET_IDS.indexOf(id)+1)+' / '+pad(FLEET_IDS.length));
    put('.fh-plane-name',skin?(PROFILES[id]?.name||cls):p.name||cls);put('.fh-engine-name',skin?'外观版 · 无武装':id==='concorde'?'民用超音速 · 游戏飞行动力':p.engineLabel||cls);
    put('.fh-plane-desc',skin?('采用'+(SKIN_BASE[id]==='business'?'公务机':'客机')+'的游戏飞行模型；以下不是实机性能。'+(id==='swan'?'翼形变化仅作外观动画。':'')):p.description||'');
    if(!sea&&Array.isArray(p.inputFeel)){const feel=p.inputFeel.map(x=>Math.round(x*100)+'%');const d=h.querySelector('.fh-plane-desc');d.textContent+=' 游戏输入灵敏度（俯仰/滚转/偏航）：'+feel.join(' / ')+'。';}
    // The values are profile coefficients, not measured maximum manoeuvres.
    const fixed=!skin&&Number.isFinite(p.rollRate),dive=isDive(id);
    h.querySelector('.fh-jet-field').hidden=sea||fixed&&p.kind!=='jet';
    h.querySelector('.fh-extra-field').hidden=h.querySelector('.fh-control-field').hidden=!sea&&!fixed;
    if(sea||fixed){
      put('.fh-extra-label',dive?'潜深上限':sea?'船宽':'机长');
      put('.fh-extra-value',quantity(dive?p.maxDepth:sea?p.span:p.length,dive?0:1)+' m');
      put('.fh-control-label',dive?'升降速率':sea?'转向基准':'滚转基准');
      put('.fh-control-value',dive?quantity(p.climbRate,2)+' m/s':quantity((sea?p.turn:p.rollRate)*DEG,1)+' °/s');
      h.querySelector('.fh-control-field').setAttribute('title',dive?'游戏纵向升降设定，受水面和海床限制':'游戏操控基准值，实际角速度随速度、姿态和惯性变化');
    }
    if(h.dataset.group&&h.dataset.group!=='all'&&h.dataset.group!==fleetGroup(id))filterHangar(h,'all');
    put('.fh-jet-support',JET_VISUAL_CARDS.has(id)?'已接入':(sea||p.kind!=='jet')?'不适用':'未接入');
    const rm=gameReheatMode(id);if(rm!=='off'){const d=h.querySelector('.fh-plane-desc');d.textContent+=rm==='show'?' G：独立尾焰展示，仅视觉。':' G：游戏加力（高油门时）。';}
    put('.fh-cruise-caption',skin?'游戏巡航':'巡航');put('.fh-cruise-unit',sea?'km/h':'km/h TAS');
    put('.fh-stall-caption',sea?'最高航速':skin?'游戏失速':'失速');put('.fh-stall-unit',sea?'km/h':'km/h EAS');put('.fh-size-caption',sea?'艇长':'翼展');
    h.querySelector('.fh-size-field').hidden=skin;h.querySelector('.fh-game-engine').hidden=!skin;
    put('.fh-game-engine',skin?'模板动力：'+(base?.engineLabel||'喷气发动机'):'');put('.fh-ref-cruise',quantity(displayKmhFromKnots(p.cruiseKts)));
    put('.fh-ref-stall',quantity(displayKmhFromKnots(sea?p.maxSpeedKts:p.stallKts)));put('.fh-ref-span',quantity(sea?p.length:p.span,1));
    h.querySelector('.fh-ref-cruise').parentNode?.setAttribute('title',sea?'游戏设定的典型航行速度':'游戏机型的参考巡航真空速；实际取决于高度和油门');
    h.querySelector('.fh-ref-stall').parentNode?.setAttribute('title',sea?'游戏设定的最高航速；加减速取决于惯性与水阻':'固定模拟重量下的参考失速等效空速');
    if(isAerostat(id)){
      const b=id==='hot-air-balloon';
      put('.fh-cruise-caption',b?'水平运动':'史料巡航');put('.fh-ref-cruise',b?'随风':quantity(displayKmhFromKnots(p.cruiseKts),1));put('.fh-cruise-unit',b?'':'km/h');
      put('.fh-stall-caption',b?'升力来源':'史料最高');put('.fh-ref-stall',b?'热浮力':quantity(displayKmhFromKnots(p.maxSpeedKts),1));put('.fh-stall-unit',b?'':'km/h');put('.fh-size-caption',b?'模型直径':'历史全长');put('.fh-ref-span',quantity(p.length,1));
      h.querySelector('.fh-ref-cruise').parentNode?.setAttribute('title',b?'水平方向随当地风场，不存在固定巡航空速':'Maybach 基金会：118 km/h；统一为 km/h');
      h.querySelector('.fh-ref-stall').parentNode?.setAttribute('title',b?'垂直运动由加热和冷却控制，不按固定翼失速处理':'Maybach 基金会：130 km/h；不是固定翼失速速度');
    }
    if(id===CRUISER_ID){
      put('.fh-plane-name','Hypersonic Cruiser');put('.fh-engine-name','原创民用 · 近空间巡航');
      put('.fh-plane-desc','驾驶弧翼巡航机，在云顶与近空间之间自由升降。滚转进入转弯，松杆后自动回平。M40–M60 是虚构游戏速度档位。');
      put('.fh-cruise-caption','游戏速度');put('.fh-cruise-unit','游戏 km/h');put('.fh-ref-cruise',NUM(cruiserGameKmh(CRUISER_SPEED_RANGE.min))+'–'+NUM(cruiserGameKmh(CRUISER_SPEED_RANGE.max)));
      put('.fh-stall-caption','巡航高度');put('.fh-stall-unit','km');put('.fh-ref-stall',CRUISER_VIEW_HEIGHTS.min+'–'+CRUISER_VIEW_HEIGHTS.max);
      h.querySelector('.fh-size-field').hidden=true;put('.fh-jet-support','不适用');
      h.querySelector('.fh-ref-cruise').parentNode.setAttribute('title','连续名义速度按 48,960–72,000 游戏 km/h 连续插值，与当地声速无关；非真实空速或推进性能');
      h.querySelector('.fh-ref-stall').parentNode.setAttribute('title','游戏巡航高度范围');
    }
    for(const b of h.querySelectorAll('[data-aircraft]')){
      const selected=b.dataset.aircraft===id;b.dataset.selected=String(selected);b.setAttribute('aria-pressed',String(selected));
    }
    // Keep the selected card inside *this* scroll box on short/phone screens.
    // Unlike scrollIntoView(), this never drags the entire welcome dialog.
    for(const n of h.querySelectorAll('.fh-civil-param'))n.hidden=!civilAeroID(id);
    if(civilAeroID(id)){put('.fh-drag-rise',p.critMach.toFixed(2));put('.fh-max-mach',p.maxMach.toFixed(2));put('.fh-max-g',p.maxG.toFixed(2));put('.fh-flight-assist',Math.round(p.flightAssist*100)+'%');}
    const tabs=h.querySelector('.fh-fleet-tabs');
    if(tabs.clientHeight>0&&tabs.scrollHeight>tabs.clientHeight){
      const selected=h.querySelector('[data-aircraft="'+id+'"]'),card=selected?.getBoundingClientRect?.(),view=tabs.getBoundingClientRect?.();
      if(card&&view){
        const shift=card.top<view.top?Math.floor(card.top-view.top):card.bottom>view.bottom?Math.ceil(card.bottom-view.bottom):0;
        if(shift)tabs.scrollTop=clamp(tabs.scrollTop+shift,0,tabs.scrollHeight-tabs.clientHeight);
      }
    }
    if(where==='help'){
      const go=h.querySelector('[data-do="switchAircraft"]');go.disabled=id===this.activeAircraft;
      go.textContent=isDive(id)?'更换载具并开始潜航':sea?'更换载具并重新出航':'更换机型并重新起飞';
      put('.fh-switch-note',sea?'将结束当前航段，从'+this.berthName(id)+'出发。':'将结束当前航段，从本次起点重新开始。');
    }
  }
  setActiveAircraft(id){
    if(!validId(id)||id===this.activeAircraft)return;
    const pendingFollows=this.pendingAircraft===this.activeAircraft||!this.help;
    this.activeAircraft=id;if(pendingFollows)this.pendingAircraft=id;
    this.showAircraft('intro');this.showAircraft('help');this.set('aircraft-tag',pad(FLEET_IDS.indexOf(id)+1)+' / '+FLEET[id][0]);
    this.abButton.hidden=gameReheatMode(id)==='off';if(this.abButton.hidden)this.nodes['ab-light'].hidden=true;
    this.set('command-label',id===CRUISER_ID?'PWR':id==='hot-air-balloon'?'HEAT':isAerostat(id)||isMarine(id)||PROFILES[id]?.throttleLabel==='功率'?'PWR':'THR');
    this.vehicleControls(id);
  }
  vehicleControls(id){
    const sea=isMarine(id),sub=isDive(id),d=this.root,scenic=id===CRUISER_ID;
    this.mapOverlay?.close({resume:false,focus:false});this.liftAll();d.dataset.domain=sea?'sea':'air';d.dataset.touchmode=sea?'keys':this.stickMode;this.touchAB.hidden=gameReheatMode(id)==='off';d.dataset.canab=String(!this.touchAB.hidden);this.preAirflow.hidden=sea||isAerostat(id)||scenic;this.cb.onTouchLayout?.();
    d.dataset.fixedWing=String(!sea&&!scenic&&!isAerostat(id));
    // No previous hull readings on an intervening aircraft/sub frame.
    this.waterline.hidden=true;this.hideAero();this.aeroLegend.hidden=!civilAeroID(id);
    this.nodes.mach.setAttribute('title',scenic?'名义游戏视觉速度 M40–M60；不表示实际气体中的马赫数':'马赫数；100 公里以上不显示');
    this.terrainPicker.hidden=sea;this.seaStart.hidden=!sea;
    for(const n of d.querySelectorAll('[data-air-input]'))n.hidden=sea;
    for(const n of d.querySelectorAll('[data-boat-input]'))n.hidden=!sea;
    for(const n of d.querySelectorAll('.fh-motion-box'))n.setAttribute('aria-label',sea?'航海操纵':'手机体感操纵');
    d.querySelector('[data-do="mode"]').setAttribute('title','切换外部、'+(sub?'观察舱':sea?'驾驶台':'座舱')+'与自由环绕视角 (C)');
    this.syncLayout();this.nodes.mach.hidden=sea||isAerostat(id);
    for(const k of ['boost','descend','airflow'])d.querySelector('[data-do="'+k+'"]').hidden=sea||isAerostat(id)||scenic;
    d.querySelector('[data-do="time"]').hidden=scenic;
    for(const item of this.flowPanels)item.state.closest('.fh-flow')?.toggleAttribute('hidden',scenic);
    this.set('primary-name',sub?'潜航仪表':id==='lun'?'掠海仪表':sea?'航海仪表':'飞行仪表');
    this.set('help-title',sea?'航海控制':'飞行控制');this.set('start-label',sub?'开始潜航':sea?'出航':'起飞');
    this.awaitBerth=sea&&!this.started;
    if(sea)this.showBerth(id);
    else{
      this.set('start-note',(this.cb.departure?.randomized?'随机起飞 · ':'起飞点 · ')+(TERRAIN_SITES[this.cb.terrainSite]||'海岸上空'));
      this.set('help-note','打开控制面板时自动暂停，返回仪表会恢复原状态。升轨和返航辅助互斥：前者爬升至约 400 km 并加速入轨，后者逐步回到离地约 100 m。');
    }
    for(const [key,title,unit] of sea?[
      ['speed','航速','km/h'],['alt',sub?'当前深度':id==='lun'?'离水高度':'水域深度','M'],['vs',sub?'垂直速度':'航向',sub?'M/S':'°'],['agl',sub?'距海床':'航行时间',sub?'M':'MIN:SEC']
    ]:[['speed','真空速','km/h'],['alt','海拔','FT MSL'],['vs','升降率','FT/MIN'],['agl','离地','FT AGL']]){
      this.set(key+'-title',title);this.set(key+'-unit',unit);
    }
    const controls={ArrowUp:[sub?'上浮':'抬头',sea&&!sub],ArrowLeft:[sea?'左转':'左倾',false],ArrowRight:[sea?'右转':'右倾',false],ArrowDown:[sub?'下潜':'低头',sea&&!sub],YawLeft:['左舵',sea],KeyE:['右舵',sea],ShiftLeft:[sea?'动力＋':'推力＋',false],ControlLeft:[sea?'动力−':'推力−',false],KeyB:[sea?'减速':'刹车',false]};
    if(scenic){
      this.set('primary-name','巡航仪表');this.set('help-title','载具操控');this.set('start-note','20 km · 近空间巡航机就绪');
      this.set('help-note','↑ / ↓ 控制俯仰，← / → 滚转转弯，松杆自动回平。Shift / Ctrl 调节功率，B 减速。高度范围 12–102 km。');
      this.set('speed-title','游戏速度');this.set('speed-unit','游戏 km/h');this.set('alt-title','海拔');this.set('alt-unit','KM MSL');
      this.set('vs-title','升降率');this.set('vs-unit','M/S');this.set('agl-title','离地');this.set('agl-unit','KM AGL');
      Object.assign(controls,{ArrowUp:['升高',false],ArrowDown:['降低',false],ArrowLeft:['左转',false],ArrowRight:['右转',false],YawLeft:['左转',false],KeyE:['右转',false],ShiftLeft:['速度＋',false],ControlLeft:['速度−',false],KeyB:['减速',false]});
    }
    if(isAerostat(id)){
      const b=id==='hot-air-balloon';
      this.set('primary-name',b?'自由气球仪表':'飞艇仪表');this.set('help-title',b?'自由气球操控':'飞艇操控');
      this.set('start-label',b?'开始漂航':'启航');this.set('start-note',b?'吊篮视野 · 随风漂航':'齐柏林伯爵号 · 沿岸巡航');this.set('help-note',AEROSTATS[id].description);
      if(b)this.set('speed-title','水平地速');
      Object.assign(controls,{ArrowUp:[b?'加热':'抬升',false],ArrowDown:[b?'放气':'下降',false],ArrowLeft:['左舵',b],ArrowRight:['右舵',b],YawLeft:['左舵',true],KeyE:['右舵',true],ShiftLeft:[b?'火力＋':'动力＋',false],ControlLeft:[b?'火力−':'动力−',false],KeyB:[b?'放气':'收油',false]});
    }
    for(const [code,[text,hidden]] of Object.entries(controls)){
      const b=d.querySelector('[data-key="'+code+'"]');b.hidden=hidden;b.textContent=text;b.setAttribute('aria-label',text);b.setAttribute('title',text);
    }
  }
  pickAircraft(id){
    if(!validId(id))return;
    if(this.started){
      if(!this.help||this.pendingAircraft===id)return;
      this.pendingAircraft=id;this.showAircraft('help');return;
    }
    if(this.activeAircraft===id)return;
    this.setActiveAircraft(id);this.cb.onAircraft?.(id);
  }
  emitKey(type,code){const key={ArrowUp:'ArrowUp',ArrowDown:'ArrowDown',ArrowLeft:'ArrowLeft',ArrowRight:'ArrowRight',KeyQ:'q',KeyA:'a',KeyE:'e',KeyB:'b',ShiftLeft:'Shift',ControlLeft:'Control'}[code];window.dispatchEvent(new KeyboardEvent(type,{code,key,bubbles:true,cancelable:true}));}
  lift(pointerId){const p=this.presses.get(pointerId);if(!p)return;this.presses.delete(pointerId);if(![...this.presses.values()].some(x=>x.b===p.b))p.b.classList.remove('held');if(![...this.presses.values()].some(x=>x.code===p.code))this.emitKey('keyup',p.code);}
  liftAll(){this.releaseStick();for(const id of [...this.presses.keys()])this.lift(id);}
  action(name,event){
    const cb=this.cb;
    switch(name){
      case 'instruments':{
        this.instrumentMode=({auto:'compact',compact:'full',full:'auto'})[this.instrumentMode];
        this.root.dataset.instruments=this.instrumentMode;
        const label=({auto:'自动',compact:'精简',full:'完整'})[this.instrumentMode];
        for(const el of this.root.querySelectorAll('b[data-instruments]'))el.textContent=label;
        break;
      }
      case 'sensorTest':this.selectPage(this.started?'help':'intro',3);for(const el of this.root.querySelectorAll('.fh-mobile-diag'))el.open=true;this.cb.onMotionDiagnostic?.(event);break;
      case 'start':this.started=true;this.elapsed=0;this.lastTime=performance.now();this.welcome.hidden=true;this.root.dataset.state='flying';cb.onStart?.(event);break;
      case 'reset':this.mapOverlay?.close({resume:false,focus:false});this.liftAll();this.track=[];this.elapsed=0;this.crashed=false;this.crashEl.hidden=true;this.root.dataset.state='flying';document.activeElement?.blur();cb.onReset?.();break;
      case 'mode':cb.onMode?.();break;
      case 'cinema':if(this.help)this.action('closeHelp');cb.onCinema?.(true);break;
      case 'help':this.mapOverlay?.close({resume:false,focus:false});this.liftAll();this.restorePlayOnClose=!this.paused;if(this.restorePlayOnClose)this.cb.onPause?.(true);this.help=true;this.pendingAircraft=this.activeAircraft;this.helpEl.hidden=false;this.showAircraft('help');this.helpEl.querySelector('[data-do="closeHelp"]').focus({preventScroll:true});break;
      case 'closeHelp':this.help=false;this.helpEl.hidden=true;if(this.restorePlayOnClose)this.cb.onPause?.(false);this.restorePlayOnClose=false;this.root.querySelector('[data-do="help"]').focus({preventScroll:true});break;
      case 'boost':if(!isMarine(this.activeAircraft))cb.onBoost?.();break;
      case 'descend':if(!isMarine(this.activeAircraft))cb.onDescend?.();break;
      case 'time':{const s=this.timeScale??1;cb.onTimeScale?.(s<10?10:s<100?100:1);break;}
      case 'pause':this.liftAll();this.restorePlayOnClose=false;cb.onPause?.();break;
      case 'airflow':if(!isMarine(this.activeAircraft))cb.onAirflow?.();break;
      case 'weather':cb.onWeather?.();break;
      case 'perf':cb.onPerf?.();break;
      case 'scale':cb.onScale?.();break;
      case 'afterburner':if(gameReheatMode(this.activeAircraft)!=='off')cb.onAfterburner?.();break;
      case 'switchAircraft':{
        if(!this.started||!this.help||this.activeAircraft===this.pendingAircraft)return;
        const id=this.pendingAircraft;
        this.liftAll();this.elapsed=0;this.track=[];this.mapDirty=true;this.crashed=false;this.crashEl.hidden=true;
        this.restorePlayOnClose=false;this.paused=false;this.help=false;this.helpEl.hidden=true;this.root.dataset.state='flying';
        this.setActiveAircraft(id);document.activeElement?.blur();cb.onAircraft?.(id,event);
        break;
      }
    }
  }
  hideAero(){
    if(!this.aeroBox.hidden){this.aeroBox.hidden=true;this.root.dataset.aero='off';}
  }
  showAero(f,assisted){
    // Read the actual force/control solver. Never infer a stall from low speed,
    // bank or pitch alone. Virtual tour, rarefied air and non-civil modes have
    // no V6 readout, rather than displaying the previous frame's numbers.
    if(!civilAeroID(this.activeAircraft)||f.civilAero!==true||assisted||f.grounded||f.crashed||
       !aeroPhase.has(f.stallState)||!Number.isFinite(f.aoa)||!Number.isFinite(f.stallAngleDeg)||f.stallAngleDeg<=0||
       !finite01(f.stallSeverity)){
      this.hideAero();return null;
    }
    if(this.aeroBox.hidden){this.aeroBox.hidden=false;this.root.dataset.aero='on';}
    const st=f.stallState;if(this.aeroBox.dataset.stage!==st)this.aeroBox.dataset.stage=st;
    const fraction=Math.round(100*f.stallSeverity)+'%';
    this.set('aero-alpha',signedDecimal(f.aoa)+'°');
    this.set('aero-limit',signedDecimal((f.aoa<0?-1:1)*f.stallAngleDeg)+'°');
    this.set('aero-separation',fraction);
    if(fraction!==this.aeroLastFraction){this.aeroFill.style.width=fraction;this.aeroLastFraction=fraction;}
    const EAS=Number.isFinite(f.indicatedSpeed)&&f.indicatedSpeed>=0,auth=finite01(f.controlAuthority),load=Number.isFinite(f.loadFactor);
    this.aeroSlots.eas.hidden=!EAS;this.aeroSlots.authority.hidden=!auth;this.aeroSlots.load.hidden=!load;
    if(EAS)this.set('aero-eas',NUM(displayKmhFromMps(f.indicatedSpeed)));
    if(auth)this.set('aero-authority',Math.round(f.controlAuthority*100)+'%');
    if(load)this.set('aero-load',signedDecimal(f.loadFactor,1)+'×');
    return st;
  }
  setEnvironmentQuality(level){
    if(!Object.hasOwn(ENV_QUALITY,level)||this.environmentQuality===level)return false;
    this.environmentQuality=level;
    for(const b of this.qualityButtons)b.setAttribute('aria-pressed',String(b.dataset.quality===level));
    return true;
  }
  showPerf(on){this.perfBox.hidden=!on;this.set('perf-tag',on?'开启':'关闭');if(on)this.set('perf-data','正在采集帧时间…');}
  setScaleMode(mode,scale){const v=mode==='1x'?'固定 1.00×':mode==='locked'?'锁定 '+Number(scale).toFixed(2)+'×':'自动';
    this.set('scale-tag',v);this.set('scale-live',v);if(this.preStatus.scale.textContent!==v)this.preStatus.scale.textContent=v;}
  perfRead(p,info,width,height,scale,mode,terrain,vehicle,environment=null,cloudAcceleration=null,extent=null){
    const n=(v,d=2)=>Number.isFinite(v)?v.toFixed(d):'–';
    const g=p.gpuMs!=null?n(p.gpuMs)+' ms':p.gpuSupported?'采样中':'不支持';
    const label=({auto:'自适应',locked:'锁定','1x':'固定'})[mode];
    // Read only when the optional panel refreshes (~2 Hz). These are triangles
    // of the chosen model, not samples from the GPU or the whole frame.
    const level=vehicle?.level;
    const tier=({high:'近景 L0',medium:'中景 L1',low:'远景 L2',cockpit:'座舱原模',fixed:'固定原模'})[level]??(level==null?'待读取':String(level));
    const tally=v=>Number.isInteger(v)&&v>=0?NUM(v):'–';
    const px=vehicle?.projectedPx===Infinity?'近眼未定':Number.isFinite(vehicle?.projectedPx)&&vehicle.projectedPx>=0?n(vehicle.projectedPx,vehicle.projectedPx<10?1:0)+' px':'–';
    const lodLine=level==null?'载具 LOD  待读取':('载具 LOD  '+tier+(level==='cockpit'?'（不切级）':'  ·  包围球投影直径 '+px)+(vehicle?.pending?'  ·  正在生成下一档':''));
    const domain=(k)=>{const o=environment?.owners?.[k];return o?.disposition==='skipped-underwater'?'跳过':n(o?.p95CpuWallMs);};
    const domainLines=environment?.managed?[
      'AERA 分域 CPU P95（最近采样，ms）',
      '全球云 '+domain('globalCloud')+'  天气 '+domain('weather')+'  局部云 '+domain('clouds')+'  大气 '+domain('atmosphere'),
      '颗粒 '+domain('particulates')+'  光照 '+domain('lighting')+'  云影 '+domain('shadows'),
      '海况 '+domain('hydrosphere')+'  冰雪 '+domain('cryosphere')+'  Terra '+domain('terra')+'  提交 '+domain('nativeDisplay'),
    ]:[];
    this.set('perf-data',[
      '实际画布  '+(width||'–')+' × '+(height||'–')+(extent?.environmentWidth?'  ·  环境 '+extent.environmentWidth+' × '+extent.environmentHeight:''),
      '环境渲染  '+label+' '+n(scale,2)+'×',
      'FPS '+n(p.fps,1)+'  |  窗口 '+p.frames+' 帧  |  环境 '+ENV_QUALITY[this.environmentQuality],
      '帧间隔  P50 '+n(p.p50)+'  /  P95 '+n(p.p95)+' ms',
      'CPU 均值 (ms)： 物理 '+n(p.stages.physics)+'  视景 '+n(p.stages.effects),
      '地形 '+n(p.stages.terrain)+'  提交 '+n(p.stages.submit)+'  仪表 '+n(p.stages.hud),
      ...domainLines,
      ...(cloudAcceleration?.requested==='column2'?['体积云加速（试验） '+(cloudAcceleration.active==='column2'?'列掩码已启用':'原生回退')+' · '+String(cloudAcceleration.reason||'')]:[]),
      'GPU 绘制  '+g+'（异步，非端到端）',
      '整帧绘制 '+(info?.render?.calls??'–')+' 次  ·  三角形 '+(info?.render?.triangles??'–'),
      lodLine,
      level==='cockpit'?'舱内模型三角形  '+tally(vehicle?.triangles):'载具外观三角形  '+tally(vehicle?.triangles)+'  /  原模 '+tally(vehicle?.baseTriangles),
      '瓦片 '+(terrain?.tiles??'–')+({ready:' 后台',starting:' 准备中',fallback:' 回退'}[terrain?.worker]||'')+'  ·  几何 '+(info?.memory?.geometries??'–')+'  ·  纹理 '+(info?.memory?.textures??'–'),
    ].join('\n'));this.setScaleMode(mode,scale);
  }
  set(key,value){if(this.cache.get(key)===value)return;this.cache.set(key,value);this.nodes[key].textContent=value;}
  update(flight,{fps=0,mode=0,subsolarLon=NaN,sunDot=NaN,altitudeAGL=NaN,boost=false,descend=false,timeScale=1,paused=false,airflowEnabled=true,airflow,aircraftId,afterburner=false,visualReheat=false,weatherLabel='晴朗',weatherEnabled=true,weatherInfo=null}={}) {
    if(this.dead || !flight?.pos || !flight?.q || !flight?.vel)return;
    const now=performance.now(),dt=Math.max(0,Math.min((now-this.lastTime)/1000,.25));this.lastTime=now;
    if(this.started&&!paused&&!flight.crashed)this.elapsed+=dt;
    if(paused&&!this.paused)this.liftAll();
    const menu=!this.started?'intro':this.help?'help':null;this.refreshWeather(menu,weatherInfo,weatherLabel,weatherEnabled,now);
    if(menu&&airflow&&!flight.marine){
      const panel=this.flowPanels[menu==='intro'?0:1],tas=flight.airspeed||0,lim=airflow.threshold;
      const speedText=v=>displayKmhFromMps(v).toFixed(1)+' km/h';
      const show=(n,t)=>{if(n.textContent!==t)n.textContent=t};
      show(panel.read,'真空速 '+speedText(tas));show(panel.at,'触发 '+speedText(lim));
      show(panel.state,!airflowEnabled?'已关闭':!this.started?'起飞后自动显示':flight.crashed?'已停止':flight.density<=.003?'空气稀薄':airflow.mistVisible?'跨音速凝结雾':airflow.meshVisible?(mode===1?'座舱流线':'翼尖涡流')+' '+Math.round(airflow.intensity*100)+'%':tas<=lim?'等待加速':'等待气流增强');
      panel.bar.style.width=Math.min(100,100*tas/lim).toFixed(1)+'%';
      for(const btn of panel.widths){const on=String(Number(btn.dataset.flowwidth)===airflow.width);if(btn.getAttribute('aria-pressed')!==on)btn.setAttribute('aria-pressed',on)}
      for(const btn of panel.buttons){const on=String(Number(btn.dataset.flowpick)===airflow.trigger);if(btn.getAttribute('aria-pressed')!==on)btn.setAttribute('aria-pressed',on)}
    }
    if(!this.started){const wx=weatherEnabled?'开启':'关闭',air=airflowEnabled?'开启':'关闭';if(this.preStatus.weather.textContent!==wx)this.preStatus.weather.textContent=wx;if(this.preStatus.airflow.textContent!==air)this.preStatus.airflow.textContent=air;}
    this.paused=paused;this.timeScale=timeScale;if(aircraftId&&aircraftId!==this.activeAircraft)this.setActiveAircraft(aircraftId);
    if(!this.started){
      if(this.awaitBerth&&flight.marine&&flight.profile?.id===this.activeAircraft&&Number.isFinite(flight.waterDepth)){
        this.showBerth(this.activeAircraft,flight);this.awaitBerth=false;
      }
      return;
    }
    if(this.lastPanelMode!==mode){
      this.lastPanelMode=mode;
      this.root.dataset.cockpit=String(mode===1);
    }
    const changedCrash=!!flight.crashed!==!!this.crashed;
    if(now-this.lastUi<54 && !changedCrash)return;
    this.lastUi=now; const t=instruments(flight);
    this.mapOverlay?.update(t,now);
    if(!Object.is(this.lastHeading,t.heading)){paintHeading(this.tape,t.heading);this.lastHeading=t.heading;}
    if(this.lastPitch!==t.pitch||this.lastRoll!==t.roll){paintAttitude(this.att,t.pitch,t.roll);this.lastPitch=t.pitch;this.lastRoll=t.roll;}
    this.set('heading',Number.isFinite(t.heading)?hdg3(t.heading)+'°':'–––°');this.set('heading-cardinal',compassPoint(t.heading));
    const sea=isMarine(this.activeAircraft),sub=isDive(this.activeAircraft),scenic=this.activeAircraft===CRUISER_ID&&flight.scenic===true;
    const aero=this.showAero(flight,boost||descend);
    const ice=flight.icing,showIce=!!(weatherEnabled&&!boost&&!descend&&!flight.crashed&&ice&&(ice.active||ice.level>=.005));
    if(this.iceBox.hidden===showIce)this.iceBox.hidden=!showIce;
    if(showIce){
      this.set('ice-level',Math.round(100*ice.level)+'%');
      this.set('ice-mode',ice.active?(ice.cyclic?'自动除冰':'加热防冰'):'自动监测');
      this.set('ice-vs',NUM(displayKmhFromKnots(ice.polar.stallKts)));
      const state=String(ice.active);
      if(this.iceBox.dataset.active!==state)this.iceBox.dataset.active=state;
    }
    // Speed is displayed in km/h; internal instruments and solver units stay unchanged.
    this.set('speed-unit',scenic?'游戏 km/h':aero?'km/h TAS':'km/h');
    const bobbing=sea&&!sub&&flight.marine===true&&Number.isFinite(flight.waveHeight)&&Number.isFinite(flight.heave);
    if(this.waterline.hidden===bobbing)this.waterline.hidden=!bobbing;
    if(bobbing){this.set('wave-height',signedDecimal(flight.waveHeight,2));this.set('vessel-heave',signedDecimal(flight.heave,2));}
    if(sea){
      // Neither boat heave nor a crest redefines the sub's mean-level depth.
      this.set('speed',quantity(displayKmhFromMps(flight.speed??0),1));this.set('alt',NUM(sub?flight.depth:this.activeAircraft==='lun'?flight.glideHeight:flight.waterDepth));
      const vz=flight.verticalSpeed??t.vsFpm/(60*TO_FT);
      this.set('vs',sub?((Math.abs(vz)<.05?'':vz<0?MINUS:'+')+quantity(Math.abs(vz),1)):(Number.isFinite(t.heading)?hdg3(t.heading):'–––'));
      this.set('agl',sub?NUM(flight.bottomClearance):stamp(Math.floor(flight.time??0)));
    }else if(scenic){
      this.set('speed',NUM(cruiserGameKmh(flight.visualPace)));this.set('alt',quantity(t.altM/1000,1));
      this.set('vs',signed(flight.climbMps));this.set('agl',quantity(Math.max(0,altitudeAGL)/1000,1));
    }else{
      this.set('speed',this.activeAircraft==='hot-air-balloon'?quantity(displayKmhFromMps(flight.groundSpeed),1):NUM(displayKmhFromKnots(t.speedKt)));this.set('alt',NUM(t.altFt));this.set('vs',signed(t.vsFpm));this.set('agl',NUM(Math.max(0,altitudeAGL)*TO_FT));
    }
    this.set('power',NUM(t.power));const width=t.power.toFixed(1)+'%';
    if(width!==this.barWidth){this.powerBar.style.width=width;this.barWidth=width;}this.set('fps',fps>0?NUM(fps)+' FPS':'– FPS');
    this.set('mach',scenic?'M '+quantity(flight.visualPace,1)+' · GAME':'M '+quantity(t.mach,2));
    this.nodes.thrust.hidden=sea||!Number.isFinite(t.thrustKN);
    this.set('thrust',quantity(t.thrustKN,t.thrustKN<10?1:0)+' kN');
    const reheatMode=gameReheatMode(this.activeAircraft),show=reheatMode==='show';
    const firing=show?visualReheat:(reheatMode==='game'&&!!flight.afterburner);
    this.set('ab-light',show?'FX':'AB');
    this.nodes['ab-light'].setAttribute('title',show?'展示尾焰（仅视觉，不改变推力）':'游戏加力已开启');
    this.nodes['ab-light'].hidden=!firing;
    this.set('ab-tag',firing?(show?'展示开启':'点燃'):afterburner?(show?'展示待命':'待命'):'关闭');
    const touchABState=(show?'show-':'game-')+(firing?'点燃':afterburner?'待命':'关闭');if(this.touchAB.dataset.state!==touchABState){this.touchAB.dataset.state=touchABState;this.touchAB.textContent=show?(firing?'尾焰 · 展示':afterburner?'尾焰 · 待命':'尾焰展示'):(firing?'加力 · 点燃':afterburner?'加力 · 待命':'加力');this.touchAB.setAttribute('aria-pressed',String(!!afterburner));}
    this.set('weather-tag',weatherEnabled?'开启':'关闭');this.set('weather-label',weatherEnabled?(weatherLabel||'晴朗'):'天气关闭');
    const showBand=!sea && Number.isFinite(t.altM)&&Number.isFinite(t.radialY);
    if(this.nodes['atmo-band'].hidden===showBand)this.nodes['atmo-band'].hidden=!showBand;
    if(showBand)this.set('atmo-band',atmosphereLabel(t.altM,t.radialY));
    const lat=directionLabel(t.lat,'N','S'),lon=directionLabel(t.lon,'E','W');this.set('lat',lat);this.set('lon',lon);
    const solarValid=Number.isFinite(subsolarLon)&&Number.isFinite(sunDot);
    if(this.sunRow.hidden===solarValid)this.sunRow.hidden=!solarValid;
    if(solarValid)this.set('solar-local',solarLabel(t.lon,t.lat,subsolarLon,sunDot));
    const modeIndex=typeof mode==='number'?mode:({chase:0,cockpit:1,orbit:2})[mode];this.set('camera',['外部跟随',this.activeAircraft==='hot-air-balloon'?'吊篮':this.activeAircraft==='lz-127'?'吊舱外前视':scenic?'前向视野':sub?'观察舱':sea?'驾驶台':'座舱','自由环绕'][modeIndex]||'外部跟随');
    this.set('boost-tag',boost?'开启':'关闭');this.set('descend-tag',descend?'开启':'关闭');this.set('time-tag',timeScale+'×');this.set('pause-tag',paused?'已暂停':sea?'航行中':scenic?flight.flightPhase:'飞行中');this.set('airflow-tag',airflowEnabled?'开启':'关闭');
    this.root.dataset.assist=String(!!boost||!!descend);
    this.set('status',(paused?'暂停':flight.crashed?'失联':sea?(flight.nearShore?'近岸浅滩':this.activeAircraft==='lun'&&!flight.onSurface?'掠海飞行':sub?(flight.depth>.5?'潜航中':'水面航行'):'水面航行'):boost?'轨道辅助':descend?'返航辅助':scenic?flight.flightPhase:aero==='approach'?'接近失速':aero==='stalled'?'失速':flight.stalled?'失速':flight.grounded?'地面':'飞行中')+(timeScale>1?' · '+timeScale+'×':''));
    const alert=paused?'模拟已暂停':sea&&flight.nearShore?'近岸浅滩 · 请转向开阔水域':sea&&sub&&flight.atFloor?'已近海床 · 可按 ↑ 上浮':aero==='stalled'?'失速 · 升力衰减，阻力增加':aero==='approach'?'迎角接近分离阈值':!civilAeroID(this.activeAircraft)&&flight.stalled && !boost && !descend && !flight.grounded?'失速 · 压低机鼻增速':'';
    this.nodes.alert.hidden=!alert;this.nodes.alert.dataset.stall=String((aero==='stalled'||!!flight.stalled)&&!paused);this.set('alert',alert);
    if(!this.track.length || (Math.abs(t.lat-this.track[this.track.length-1].lat)+Math.abs(wrap(t.lon-this.track[this.track.length-1].lon+180,360)-180)>.17)){
      this.track.push({lat:t.lat,lon:t.lon});if(this.track.length>150)this.track.shift();this.mapDirty=true;}
    if(this.root.dataset.cinema!=='true'&&(this.mapDirty || now-this.mapLast>240)){
      if(this.mapDirty || this.mapLat!==t.lat||this.mapLon!==t.lon||!Object.is(this.mapHdg,t.heading)){
        paintMap(this,t);this.mapLat=t.lat;this.mapLon=t.lon;this.mapHdg=t.heading;
      }
      this.mapDirty=false;this.mapLast=now;
    }
    if(changedCrash){this.crashed=!!flight.crashed;this.crashEl.hidden=!this.crashed;this.root.dataset.state=this.crashed?'crashed':'flying';
      if(this.crashed){this.mapOverlay?.close({resume:false,focus:false});this.liftAll();this.help=false;this.helpEl.hidden=true;this.set('crash-coord',lat+' / '+lon);this.set('crash-time',stamp(Math.floor(this.elapsed)));this.crashEl.querySelector('button').focus({preventScroll:true});}
      else{this.track=[];this.elapsed=0;}
    }
  }
  destroy(){this.dead=true;this.mapOverlay?.close({resume:false,focus:false});this.mapOverlay?.destroy();this.liftAll();for(const [t,e,f,o] of this._listeners)t.removeEventListener(e,f,o);this.root.remove();}
}
