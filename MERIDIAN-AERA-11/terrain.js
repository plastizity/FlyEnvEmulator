// Canonical planetary terrain authority. No scene, material, mesh, GL, view or renderer ownership.
import * as T from './vendor/three.module.min.js';
import {RegionCache,closedPan,interpretLandform} from './landform-elements.js';
import {WATER_STARTS,BASIN_KIND,createCatchment,findCatchments} from './watershed.js';
import {seaIceCoverage,snowCoverage,lakeIceCoverage} from './cryosphere.js';
import {localPeak,PEAK_RADIUS_M} from './departure.js';
import {makeProvince,fjordShore,coastDrainage,showcaseChart} from './geo-forms.js';

export const R = 6371000;
const sat = x => x < 0 ? 0 : x > 1 ? 1 : x;
const mix = (a,b,t) => a + (b-a)*t;
function sm(a,b,x) {const u=sat((x-a)/(b-a));return u*u*(3-2*u);}
// Seed covers the terrain only. Decimal uint32 is portable through a URL and an offline
// file. Missing/invalid inputs use the historical demo; zero is a real seed.
function readWorldSeed(){
 let raw=null;
 try{
  // A dedicated module worker has its own URL. Its name carries the
  // exact uint32 seed selected by this same authority on the main thread.
  if(typeof WorkerGlobalScope!=='undefined'&&globalThis instanceof WorkerGlobalScope){
    const workerSeed=/^meridian-terra-([0-9]{1,10})$/.exec(globalThis.name||'');
    if(workerSeed&&Number(workerSeed[1])<=4294967295)return Number(workerSeed[1]);
  }
  const query=globalThis.location?.search;
  if(typeof query==='string')raw=new URLSearchParams(query).get('seed');
  if(raw==null&&typeof process!=='undefined')raw=process.env?.MERIDIAN_SEED??null;
 }catch{}
 if(raw==null||!/^[0-9]{1,10}$/.test(raw))return 893;
 const value=Number(raw);return value<=4294967295?value:893;
}
export const WORLD_SEED=readWorldSeed();
function hash32(x){x^=x>>>16;x=Math.imul(x,0x7feb352d);x^=x>>>15;x=Math.imul(x,0x846ca68b);return (x^(x>>>16))>>>0;}
function makeRandom(seed){let x=seed>>>0;return ()=>{x=(x+0x9e3779b9)>>>0;return hash32(x)/4294967296;};}
const P = new Uint8Array(512);
{
  const a = Uint8Array.from({length:256},(_,i)=>i);
  let s = WORLD_SEED===893?893:hash32(WORLD_SEED);
  for (let i=255; i>0; --i) { s = (Math.imul(s,1664525)+1013904223)>>>0; const j=s%(i+1); const old=a[i];a[i]=a[j];a[j]=old; }
  for (let i=0;i<512;i++) P[i]=a[i&255];
}
const grad = new Int8Array([1,1,0, -1,1,0, 1,-1,0, -1,-1,0, 1,0,1, -1,0,1, 1,0,-1, -1,0,-1, 0,1,1, 0,-1,1, 0,1,-1, 0,-1,-1]);
const gp = new Uint8Array(512); for (let i=0;i<512;i++) gp[i]=3*(P[i]%12);
function lattice(i,j,k,x,y,z) {
  const t=.6-x*x-y*y-z*z;if(t<=0)return 0;
  const g=gp[(i&255)+P[(j&255)+P[k&255]]],t2=t*t;
  return t2*t2*(grad[g]*x+grad[g+1]*y+grad[g+2]*z);
}
function extra(i,j,k,a,b,c,A,B,C) {
  const g=(A+B+C)/6;return lattice(i+A,j+B,k+C,a-A+g,b-B+g,c-C+g);
}
// Compact C3 kernels, summed on the skew lattice. With radius²=0.6 a nearest-
// tetrahedron-only simplex sum *is not continuous* on some simplex boundaries.
// Eight cell corners plus possible single-axis spillover enumerate the whole support.
function n(x,y,z) {
  const s=(x+y+z)/3,X=x+s,Y=y+s,Z=z+s,i=Math.floor(X),j=Math.floor(Y),k=Math.floor(Z);
  const v=(i+j+k)/6,a=x-(i-v),b=y-(j-v),c=z-(k-v),u=1/6,w=1/3;
  let h=lattice(i,j,k,a,b,c)+lattice(i+1,j+1,k+1,a-.5,b-.5,c-.5)
    +lattice(i+1,j,k,a-1+u,b+u,c+u)+lattice(i,j+1,k,a+u,b-1+u,c+u)+lattice(i,j,k+1,a+u,b+u,c-1+u)
    +lattice(i+1,j+1,k,a-1+w,b-1+w,c+w)+lattice(i+1,j,k+1,a-1+w,b+w,c-1+w)+lattice(i,j+1,k+1,a+w,b-1+w,c-1+w);
  // Metric in lattice coordinates is I-11ᵀ/4. A single coordinate differs by
  // at most sqrt(1.2); two out-of-cell coordinates would require distance²>=2/3.
  const e=.0954451150103323;
  let D=X-i<e?-1:X-i>1-e?2:0;
  if(D)h+=extra(i,j,k,a,b,c,D,0,0)+extra(i,j,k,a,b,c,D,1,0)+extra(i,j,k,a,b,c,D,0,1)+extra(i,j,k,a,b,c,D,1,1);
  D=Y-j<e?-1:Y-j>1-e?2:0;
  if(D)h+=extra(i,j,k,a,b,c,0,D,0)+extra(i,j,k,a,b,c,1,D,0)+extra(i,j,k,a,b,c,0,D,1)+extra(i,j,k,a,b,c,1,D,1);
  D=Z-k<e?-1:Z-k>1-e?2:0;
  if(D)h+=extra(i,j,k,a,b,c,0,0,D)+extra(i,j,k,a,b,c,1,0,D)+extra(i,j,k,a,b,c,0,1,D)+extra(i,j,k,a,b,c,1,1,D);
  return 32*h;
}
// Continental shelves, embayments and islands, down to ~km-sized features.
function continentalShelf(x,y,z) {
  const wx=.32*n(x*1.9+19,y*1.9,z*1.9), wz=.29*n(x*2.1,y*2.1+11,z*2.1+6);
  const u=x+wx,w=z+wz;
  return .63*n(u*1.35+2,y*1.35-1,w*1.35+12.7)+.27*n(u*3.5+7,y*3.5,w*3.5-5)
    +.105*n(x*9.4-9,y*9.4+2,z*9.4)+.043*n(x*25.7,y*25.7+16,z*25.7)
    +.014*n(x*71.5+4,y*71.5,z*71.5)+.0048*n(x*198,y*198,z*198)-.093;
}
// The coastal range is a procedural, compactly supported refinement of the same
// global level field. Tangent coordinates are kilometres; the blend dies out C1
// before the edge of this spherical cap (no dateline/pole-dependent plane noise).
export const COAST_SPAWN=Object.freeze({lat:30.87,lon:17.30,heading:135});
const DR=Math.PI/180,phi=COAST_SPAWN.lat*DR,lam=COAST_SPAWN.lon*DR,hdg=COAST_SPAWN.heading*DR;
const CU=new T.Vector3(Math.cos(phi)*Math.cos(lam),Math.sin(phi),-Math.cos(phi)*Math.sin(lam));
const CE=new T.Vector3(-Math.sin(lam),0,-Math.cos(lam)),CN=new T.Vector3().crossVectors(CU,CE);
// CF and CR directly project a unit direction into km forward/right of the spawn.
const CF=CN.clone().multiplyScalar(Math.cos(hdg)).addScaledVector(CE,Math.sin(hdg)).multiplyScalar(R/1000);
const CR=CE.clone().multiplyScalar(Math.cos(hdg)).addScaledVector(CN,-Math.sin(hdg)).multiplyScalar(R/1000);
const capOuter=Math.cos(119000/R),capInner=Math.cos(69000/R),CS=.006;
function coastWeight(x,y,z){return sm(capOuter,capInner,x*CU.x+y*CU.y+z*CU.z);}
function Fkm(x,y,z){return x*CF.x+y*CF.y+z*CF.z;}
function Rkm(x,y,z){return x*CR.x+y*CR.y+z*CR.z;}
const gauss=x=>Math.exp(-x*x);
// Distance-like fields: headlands separate two drowned valleys, an offshore
// barrier island has a narrower northern tip, rock islets break the open-water horizon.
function shore(f) {
 return 1.7+2.2*Math.sin(f*.148+.65)+1.6*Math.sin(f*.34-1)
   -7.8*gauss((f-17)/4.4)+6.5*gauss((f-29)/5.1)-4.7*gauss((f-44)/7.4)
   +.86*n(f*.18,3.53,-6.1)+.36*n(f*.62,12.7,-1.1);
}
const islands=[
 // forward, right, half-length, half-width (km), longitudinal slant
 [8.4,-5.9,3.5,.88,-.10],[13.6,-8.1,4.2,1.40,.32],[20.9,-11.2,2.1,.72,-.25],
 [24.6,-7.1,2.7,.76,.39],[31.3,-17.9,6.1,2.64,-.17],[39.5,-13.8,3.5,1.10,-.32],
 [46,-25.2,4.7,1.9,.19],[55.3,-9.3,9.0,3.5,.24],[-6.8,-10.8,5.2,1.4,-.29]
];
// Keep the historical #893 coastal landmarks as regression fixtures. Other seeds
// move and reshape individual near-shore islands without moving the launch frame.
if(WORLD_SEED!==893){
 const rand=makeRandom(WORLD_SEED^0xa93d20c1);
 for(const a of islands){
  a[0]+=(rand()-.5)*2.6;a[1]+=(rand()-.5)*1.48;a[2]*=.83+.34*rand();a[3]*=.82+.36*rand();
  a[4]+=(rand()-.5)*.19;
 }
}
function localShelf(f,r) {
 let best=r-shore(f);
 if(best>4)return best*CS;
 for(let i=0;i<islands.length;i++){
  const a=islands[i],df=f-a[0],dl=df/a[2];
  // A rigorous distance upper bound, not a fixed bounding box: offshore
  // bathymetric colour then stays continuous even at the tips of long islands.
  if(a[3]*(1-Math.abs(dl))<=best)continue;
  const bend=.22*a[3]*Math.sin(3.7*dl+i);
  const across=(r-a[1]-df*a[4]-bend)/(a[3]*Math.max(.58,1-.18*dl));
  const v=a[3]*(1-Math.sqrt(dl*dl+across*across));
  if(v>best)best=v;
 }
 return best*CS;
}
function baseShelf(x,y,z){
 const w=coastWeight(x,y,z);
 if(w===0)return continentalShelf(x,y,z);
 const c=localShelf(Fkm(x,y,z),Rkm(x,y,z));
 return w===1?c:mix(continentalShelf(x,y,z),c,w);
}
// Rocky lower spurs reach down toward sandy, genuinely sea-level inlets. Two
// independent ridge systems, incised gullies and staggered saddles make readable silhouettes.
function coastalRelief(f,r,c){
 if(c<=0)return 0;
 const d=c/CS;
 const bed=n(f*.122+45,r*.110-17,3.3),gran=n(f*.41-7,r*.39+5,1.7);
 const ridgeR=5.65+1.55*Math.sin(f*.184-.6)+1.2*Math.sin(f*.51-.72)+.15*f;
 const minor=1-Math.abs(n(f*.19+4,r*.29+8,3.51));
 const backbone=Math.exp(-Math.abs(r-ridgeR-1.45*bed)/4.0);
 const farline=Math.exp(-Math.abs(r-16.2-3.8*Math.sin(f*.114)-.12*f-2.4*bed)/6.8);
 const summit=650+1730*gauss((f-11.9)/3.0)+2200*gauss((f-22.2)/4.0)+
   1940*gauss((f-35.5)/5.7)+1800*gauss((f-52)/7.2);
 const backPeak=840+2250*gauss((f-23.8)/8.1)+1910*gauss((f-47)/9.3);
 const fluting=(.77+.23*minor*minor+.105*bed+.050*gran);
 const spur=Math.exp(-Math.abs(f-16.1-.31*r-.65*gran)/1.85)*Math.exp(-Math.abs(r-2.4)/6.5);
 const distantCrest=1.+.19*gauss((f-30)/20);
 const mainland=(1.44*summit*backbone+1.38*backPeak*farline+990*spur)*fluting*distantCrest;
 const highRock=Math.max(0,minor*minor+.42*bed+.14*gran);
 const loamy=(20+73*highRock)*sm(0,.52,d);
 // Low offshore rock harbours its own wind-sculpted ridge; it is not a flat decal.
 const islandRelief=sm(0,1.4,d)*(130+190*highRock)+80*Math.min(2,d)*sm(0,.8,d);
 const isMain=sm(-1.5,.35,r-shore(f));
 const shoreRise=sm(0,.70,d)*(5+38*highRock);
 let original=shoreRise+loamy+mix(islandRelief,mainland*sm(0,1.70,d),isMain);
 // Sheltered inlets retain their low shores. At projecting, resistant headlands
 // the sea has cut a low wave platform at the foot of a recessed cliff and talus
 // toe. A contained replacement profile keeps the coastline and deep slopes fixed.
 // Units here are metres for h and kilometres for f,r,d. No added mesh/decal.
 if(d<4.8){
   const head=sm(.07,.77,.34-.118*shore(f)+.23*Math.sin(.32*f-.9));
   const resistance=head*mix(.69,1.,isMain),lip=.16+.18*(.5+.5*Math.sin(.49*f+.63*bed));
   const wall=sm(lip,lip+.32+.11*(1+gran),d);
   const rib=.66+.34*gauss(Math.sin(.62*f+.85*bed+.21*r)/.39);
   const platform=sm(0,lip,d)*(7+15*resistance);
   const cliff=(112+226*resistance)*rib*mix(.58,1,isMain)*wall;
   const shelfProfile=platform+cliff+sm(lip+.52,3.8,d)*original;
   original=mix(original,shelfProfile,resistance*(1-sm(1.65,4.8,d)));
 }
 if(original>420)original+=.76*sm(420,2300,original)*crags(f,r,.67,3.2);
 return isMain>0?mix(original,coastDrainage(f,r,d,original,(WORLD_SEED%1024)*.006135923),isMain):original;
}
export function landMask(p) {return shelf(p.x,p.y,p.z);}
// One macroclimate signal drives vegetation and actual aeolian relief worldwide,
// not just the marked dune viewpoint. Keep the common cold/tropical path cheap.
let arX=Infinity,arY=0,arZ=0,arVal=0;
function aridity(x,y,z){
 if(arX===x&&arY===y&&arZ===z)return arVal;
 arX=x;arY=y;arZ=z;
 const la=Math.abs(y);
 if(la<=.055||la>=.759)return arVal=0;
 const subt=sm(.055,.29,la)*(1-sm(.49,.759,la));
 return arVal=subt*sm(-.26,.43,n(x*3.1,y*3.1+29,z*3.1));
}
const windAz=makeRandom(WORLD_SEED^0x399869cd)()*2*Math.PI,windX=Math.cos(windAz),windZ=Math.sin(windAz);
function worldRelief(x,y,z,c){
  if(c<=0)return 0;
  // Mountain chains run along warped fold axes rather than forming isolated cones.
  const u=x+.17*n(3.6*x,3.6*y,3.6*z+26), w=z+.13*n(x*4.2+4,y*4.2,z*4.2);
  const belt=sm(.08,.78,1-Math.abs(n(u*2.7+16,y*2.7,w*2.7)*2.2));
  const spine=1-Math.abs(n(u*13+4,y*13-8,w*13));
  const mid=1-Math.abs(n(u*38+9,y*38,w*38));
  const crag=1-Math.abs(n(x*119-1,y*119,z*119+3));
  const knoll=n(x*270+4,y*270,z*270+9);
  const crest=spine*spine*(.46+.54*mid*mid)*(.79+.21*crag*crag);
  const inner=sm(0,.053,c);
  const broad=85+540*sm(.015,.60,c)+180*(n(u*5.2,y*5.2+22,w*5.2)*.5+.5);
  const spur=n(x*770+6,y*770,z*770),run=n(x*2600,y*2600,z*2600+71);
  const grain=n(x*14500+9,y*14500,z*14500);
  const ribs=180*mid*mid+105*crag*crag+55*knoll+33*spur;
  const near=12*run+4*grain;
  // A narrow low shore approaches exactly sea level, even on a steep coastal range.
  let h=Math.max(0,inner*(broad+belt*(5750*crest+ribs)+(.45+belt)*near)
    +sm(0,.0021,c)*(3+6*sm(0,.012,c)));
  // Stable inland shields: floodplains yield gradually to tablelands, away from fold belts.
  // Reuse already evaluated continent/warp/spine fields; no second octave stack.
  const plain=sm(.08,.31,c)*(1-sm(.09,.36,belt*crest))*sm(.32,.73,mid);
  if(plain>0){const step=sm(.13,.29,c)+.64*sm(.31,.45,c);h=mix(h,112+338*step+40*mid+19*knoll+.17*near,.78*plain);}
  // Dissect the long interfluves at flight scale. Broad shoulders bend
  // around the old divides. Tributaries share the same height gradient,
  // dying out in the valley floor. Planet coordinates keep cube seams shut.
  // Applied before actual lake filling, dune replacement and the ice cap.
  const relief=sm(.001,.025,c)*(1-.91*plain)*(1-sm(.87,.97,Math.abs(y)));
  if(relief>0){
    const fold=n(x*425+.36*spur,y*425+.24*knoll,z*425+7+.31*spur);
    const side=fold+.39*knoll+.17*spur+.046*run;
    const valley=sm(-.60,.24,side);
    const rib=1-Math.min(1,Math.abs(spur+.33*run+.20*fold));
    const divide=valley*(.53+.47*rib*rib);
    const incise=Math.min(1,Math.abs(run+.16*grain+.41*spur));
    const amp=155+200*sm(-.44,.46,knoll)+395*belt*(.41+.59*spine);
    const ledge=divide*(.7+.30*incise)+.095*run+.022*grain;
    // A longer, broken crest ties the spurs together across the horizon.
    // The asymmetric scarp gives way to a gentler dip slope on one flank.
    const axis=knoll+.17*fold+.11*spur-.12*mid;
    const front=sm(.06,.58,axis),back=1-.64*sm(.53,.97,axis);
    const crestM=front*back*(520+580*mid+640*belt)*(.56+.16*rib+.28*divide);
    h+=relief*(crestM+amp*(.10+ledge)-Math.min(.21*h,amp*.34));
  }
  // A regional fold corridor: paired resistant cuestas bound an elongated softer
  // interior. In planet-fixed coordinates, never tied to a cubemap face or viewer.
  // This modifies the authoritative bed exactly once, not the shader displacement.
  const province=inner*sm(.22,.77,belt)*sm(.19,.75,spine)*(1-sm(.91,.97,Math.abs(y)));
  if(province>0){
    const strike=windX*u+windZ*w+.21*y,cross=-windZ*u+windX*w-.36*y;
    const meander=n(x*5.9+51,y*5.9+19,z*5.9);
    const bend=15.6*strike+3.7*meander+1.1*Math.sin(11.7*cross)+.65*knoll;
    const k=Math.sin(bend),shoulder=gauss((k-.32)/.21)+.77*gauss((k+.38)/.19);
    const trough=gauss((k+.015)/.30),hills=sm(.17,.81,mid);
    h+=province*(shoulder*(190+610*hills)-trough*Math.min(370,.23*h));
  }
  const ar=aridity(x,y,z);
  if(ar>.30){
   // Eolian sand seas preferentially occupy subtropical basins; exposed mountain
   // spines survive. Dot products in planet coordinates avoid a longitude seam.
   const basin=sm(.30,.85,ar)*(1-.90*sm(.09,.72,belt*crest));
   const wind=x*windX+z*windZ+.23*y,across=-x*windZ+z*windX-.28*y;
   const dra=aeolian(wind*6970+1.35*Math.sin(across*2240)+1.9*mid);
   const dune=aeolian(wind*41100+1.05*Math.sin(across*8940)+1.3*knoll+.65*Math.sin(wind*2920));
   const sandH=inner*(73+152*Math.min(.83,c)+89*dra+(31+24*dra)*dune+14*knoll);
   h=mix(h,sandH,basin);
  }
  const ice=sm(.950,.995,Math.abs(y)+.009*(mid-.5));
  if(ice>0){
   // The underlying signed continents remain authoritative: grounded smooth
   // ice domes inland, exposed nunataks at margins, sea-level sea ice offshore.
   const inland=sm(.003,.40,c);
   const flow=(x*.54+z*.80+y*.08)*2900+.9*Math.sin((x-.5*z)*540);
   const sheetH=inner*(68+inland*(905+1450*ice+190*knoll)+26*aeolian(flow));
   h=mix(h,sheetH,ice);
  }
  return h;
}
function baseRelief(x,y,z,c) {
 if(c<=0)return 0;
 const w=coastWeight(x,y,z);
 if(w===0)return worldRelief(x,y,z,c);
 const h=coastalRelief(Fkm(x,y,z),Rkm(x,y,z),c);
 return w===1?h:mix(worldRelief(x,y,z,c),h,w);
}
// This is a synthetic globe, not a model of Earth's real geography. Named destinations
// are a sparse set of landform generators, not textures or detached overlay meshes.
// The global continental and biome fields still cover the rest of the planet.
const SECTOR=[
 ['dunes','风积沙海',18,30,184,95,305],
 ['highlands','褶皱高山',32,46,176,91,1450],
 ['snowpeaks','冰川雪峰',-55,-43,176,89,1500],
 ['strait','潮汐海峡',-39,-23,124,66,780],
 ['archipelago','火山群岛',-12,9,145,84,820],
 ['icefield','极地冰原',77,82,205,118,450],
 ['alpine','冰斗与冰蚀湖',44,53,108,62,1700],
 ['fjord','峡湾与悬谷',58,68,116,69,890],
 ['volcano','破火山口与熔岩原',58,66,98,62,1200],
 ['canyon','层状台地与河谷',23,34,123,73,1200],
];
const basinCache=new RegionCache(3),erosionCache=new RegionCache(3);
export function terrainCacheStats(){return {basins:basinCache.snapshot(),erosion:erosionCache.snapshot()};}
const marks=[], provinces=new Map(), startSites=new Map(), siteBins=Array.from({length:64},()=>[]), blockRand=makeRandom(WORLD_SEED^0x53bd71f7);
const az0=blockRand()*360, wrapDegrees=d=>((d+540)%360)-180;
const bin=y=>Math.max(0,Math.min(63,Math.floor((y+1)*32)));
for(let i=0;i<SECTOR.length;i++){
 const [id,label,minLat,maxLat,outer,inner,agl]=SECTOR[i];
 const rng=makeRandom(WORLD_SEED^Math.imul(0x9e3779b1,i+1));
 const lat=mix(minLat,maxLat,rng()),heading=Math.floor(360*rng());
 let lon=wrapDegrees(az0+i*60+mix(-14,14,rng()));
 const a=lat*DR,h=heading*DR, azRad=lon*DR;
 // Never overwrite the baseline home coast and berth; avoid antipode/pole coordinate tricks.
 if(Math.cos(a)*Math.cos(azRad)*CU.x+Math.sin(a)*CU.y-Math.cos(a)*Math.sin(azRad)*CU.z>
    Math.cos((outer+155)*1000/R))lon=wrapDegrees(lon+8);
 // A fjord must open into a HOST ocean rather than an isolated lake. Only the
 // new fjord may move; established destinations (and the default seed coastline)
 // are not repositioned. Candidate probes keep the same chart basis as runtime.
 if(i===7){
  const eye=(b,f)=>{const ca=Math.cos(a),sa=Math.sin(a),cb=Math.cos(b),sb=Math.sin(b),co=Math.cos(h),si=Math.sin(h),F=f/(R/1000),u=Math.sqrt(1-F*F);
   return baseShelf(ca*cb*u+F*(-sa*cb*co-sb*si),sa*u+F*ca*co,-ca*sb*u+F*(sa*sb*co-cb*si));};
  for(let j=0;j<120;j++){const guess=wrapDegrees(lon+j*3),bb=guess*DR;if([-83,-95,-116,-144].every(f=>eye(bb,f)<-.015)){lon=guess;break;}}
 }
 const b=lon*DR, ca=Math.cos(a),sa=Math.sin(a), cb=Math.cos(b),sb=Math.sin(b);
 const ux=ca*cb,uy=sa,uz=-ca*sb,ex=-sb,ez=-cb,nx=-sa*cb,ny=ca,nz=sa*sb;
 const km=R/1000,ch=Math.cos(h),sh=Math.sin(h);
 const o={id,kind:i,ux,uy,uz,fx:(nx*ch+ex*sh)*km,fy:ny*ch*km,fz:(nz*ch+ez*sh)*km,
  rx:(ex*ch-nx*sh)*km,ry:-ny*sh*km,rz:(ez*ch-nz*sh)*km,outer:Math.cos(outer/km),inner:Math.cos(inner/km),
  p:rng()*Math.PI*2,q:rng()*Math.PI*2,v:mix(.83,1.17,rng()),isles:[]};
 if(i>=6||['dunes','snowpeaks','archipelago'].includes(id))startSites.set(id,o);
 if(i>=6){o.province=makeProvince(i,o.p,o.q,o.v);provinces.set(id,o);}
 if(id==='archipelago'){
  // Ocean channel through an irregular curved island arc. Initial pairs flank the
  // camera; staggered minor fragments and the breaks between them remain navigable.
  for(const side of [-1,1])for(let k=-7;k<=10;k++){
   const f=k*6+mix(-2.1,2.1,rng())+(side===1?2.5:0);
   const axis=side*(3.8+2.6*rng()+.055*Math.abs(f))+3*Math.sin(f*.063);
   const rl=mix(1.80,4.65,rng()),rw=mix(.82,1.85,rng()),ang=mix(-.78,.78,rng());
   o.isles.push([f,axis,rl,rw,Math.cos(ang),Math.sin(ang),mix(.67,1.42,rng())]);
   if(k%3===0)o.isles.push([f+2.3,axis+side*1.8,rl*.40,rw*.42,Math.cos(ang+.4),Math.sin(ang+.4),.48]);
  }
 }
 const arc=outer/km;
 const low=Math.sin(Math.max(-Math.PI/2,a-arc)),high=Math.sin(Math.min(Math.PI/2,a+arc));
 for(let j=bin(low);j<=bin(high);j++)siteBins[j].push(o);
 marks.push(Object.freeze({id,label,lat,lon,heading,agl}));
}
// Start where this world's own continental shelf crosses sea level. An
// independent sequence leaves the older region locations exactly as seeded.
const basinRand=makeRandom(WORLD_SEED^0x6ba3b912),basins=[];
const protectedSites=[CU,...Array.from(new Set(siteBins.flat()),o=>new T.Vector3(o.ux,o.uy,o.uz))];
for(const t of findCatchments(T,R,baseShelf,basinRand,protectedSites)){
 const {up:u,forward:f,right:r,warm,polar}=t,km=R/1000;
 const id='basin-'+basins.length;
 const o={id,kind:BASIN_KIND+basins.length,warm,polar,ux:u.x,uy:u.y,uz:u.z,
    fx:f.x*km,fy:f.y*km,fz:f.z*km,rx:r.x*km,ry:r.y*km,rz:r.z*km,
    outer:Math.cos(132/km),inner:Math.cos(96/km),p:basinRand()*6.283185,q:basinRand()*6.283185,v:1};
 o.basin=createCatchment(o,n,basinCache);basins.push(o);
 for(let j=bin(u.y-132/km);j<=bin(u.y+132/km);j++)siteBins[j].push(o);
 marks.push(Object.freeze({id,label:warm?'低纬入海流域':polar?'冰川融水流域':'山地流域',lat:Math.asin(u.y)/DR,
   lon:Math.atan2(-u.z,u.x)/DR,heading:Math.atan2(-r.y,f.y)/DR,agl:950}));
}
for(const id of Object.keys(WATER_STARTS)){
 const warm=['reef','delta','marsh'].includes(id);
 const o=basins.find(b=>warm?b.warm:b.polar)||basins[0];
 if(o)startSites.set(id,o);
}
startSites.set('saltlake',startSites.get('dunes'));
export const riverBasins=Object.freeze(basins.map(o=>Object.freeze({...o,basin:Object.freeze(o.basin)})));
export function drainageAt(p){
 const o=locateSite(p.x,p.y,p.z);
 return o?.basin?o:null;
}
const catchmentSample={};
export const WORLD_LANDMARKS=Object.freeze(marks);
// Analysis-only metadata; sampling on production still goes through landMask/elevation.
export function geomorphologyInfo(id,runoff=false){const o=provinces.get(id);if(o&&runoff)erosionCache.use(o.id,o.province.release);return o?{p:o.p,q:o.q,scale:o.v,...runoff&&{runoff:o.province.diagnostics()}}:null;}
// Detailed runoff charts materialize only on actual terrain demand.
const siteGeo={},pan={},panEvidence={closed:1,aridity:.97,supply:.62};
// A flight over a temperate forest already present on this planet. Search
// only on request and reuse the chosen chart. The terrain and scatter grids
// are independent of this start, so revisiting the same forest is stable.
let redwoodChart;
function findRedwoodStand(){
 const rng=makeRandom(WORLD_SEED^0x68c904f2),km=R/1000;
 const p=new T.Vector3(),rgb=[0,0,0],sample={};
 let best=null,score=-Infinity,qualified=0;
 for(let n=0;n<4096&&qualified<16;n++){
  const lat=(36+9*rng())*DR*(rng()<.5?-1:1),lon=rng()*2*Math.PI;
  const up=new T.Vector3(Math.cos(lat)*Math.cos(lon),Math.sin(lat),-Math.cos(lat)*Math.sin(lon));
  const c=landMask(up);
  if(c<.012||c>.104||aridity(up.x,up.y,up.z)>.20||locateSite(up.x,up.y,up.z))continue;
  const h=elevation(up);
  if(h<55||h>745)continue;
  palette(up.x,up.y,up.z,c,h,rgb,true);
  if(rgb[1]-rgb[0]<19||rgb[1]-rgb[2]<13)continue;
  const forward=new T.Vector3(up.z,0,-up.x).normalize();
  const right=new T.Vector3().crossVectors(forward,up);
  let forest=0,high=h,low=h;
  for(let i=0;i<16;i++){
   const a=i*2.39996,d=(i<6?1:5.65)/km;
   p.copy(up).addScaledVector(forward,d*Math.cos(a)).addScaledVector(right,d*Math.sin(a)).normalize();
   const z=elevation(p);
   high=Math.max(high,z);low=Math.min(low,z);
   if(z<35||z>810)continue;
   const land=landMask(p);
   sampleSurfaceFeatures(p,sample,land);
   if(land<.004||land>.114||sample.lakeCoverage>.03||sample.wetlandCoverage>.2)continue;
   palette(p.x,p.y,p.z,land,z,rgb,true);
   if(rgb[1]-rgb[0]>18&&rgb[1]-rgb[2]>12)forest++;
  }
  qualified++;
  // A broad stand with a visible ridge and room for a low-level approach.
  // Prefer a slope above a hollow over either a tabletop or a deep abyss.
  // Look along the approach for a second, distant ridgeline. Rejecting
  // every elevated region left only flat parts of the coastal plain.
  let backdrop=0;
  for(let i=0;i<9;i++){
   const d=(9+(i%3)*4.5)/km,lateral=((i/3|0)-1)*d*.36;
   p.copy(up).addScaledVector(forward,d).addScaledVector(right,lateral).normalize();
   backdrop+=sm(340,1150,elevation(p)-high);
  }
  const value=forest+3.7*sm(75,265,high-low)-.012*Math.abs(high-h-95)+1.44*backdrop;
  if(value>score){
   score=value;
   best={ux:up.x,uy:up.y,uz:up.z,fx:forward.x*km,fy:forward.y*km,fz:forward.z*km,
      rx:right.x*km,ry:right.y*km,rz:right.z*km};
  }
  if(value>25)break;
 }
 return best;
}
// Project into an existing province. Altitude is the sampled local peak
// plus 100 metres, without a second clearance test or course correction.
export function terrainShowcaseSpawn(id,along=0,across=0,yaw=0){
 const o=id==='redwood'?(redwoodChart??=findRedwoodStand()):startSites.get(id);
 if(!o&&id!=='coast'&&id!=='redwood')return null;
 const [f,s,tf,ts]=id==='redwood'?[0,0,4,0]:id==='saltlake'?[20.4,19,28,21]:o?.basin?o.basin.route(id):o?showcaseChart(id,o.p,o.q):[0,0,10,0],z=1000/R;
 const radial=o?new T.Vector3(o.ux,o.uy,o.uz):CU;
 const forward=(o?new T.Vector3(o.fx,o.fy,o.fz):CF.clone()).multiplyScalar(z);
 const right=(o?new T.Vector3(o.rx,o.ry,o.rz):CR.clone()).multiplyScalar(z);
 const unit=(u,v)=>radial.clone().multiplyScalar(Math.sqrt(1-(u*u+v*v)*z*z)).addScaledVector(forward,u*z).addScaledVector(right,v*z);
 const start=unit(f+along,s+across),subject=unit(tf+along,ts+across);
 const east=new T.Vector3(start.z,0,-start.x).normalize(),north=new T.Vector3().crossVectors(start,east);
 const heading=(360+yaw+Math.atan2(subject.dot(east),subject.dot(north))/DR)%360;
 // Explicitly addressed starts retain their original camera and altitude.
 const groundM=elevation(start),peakM=localPeak(start,east,north,R,elevation,
  along||across||yaw?heading:undefined),altitudeMSL=peakM+100;
 return {id,lat:Math.asin(start.y)/DR,lon:Math.atan2(-start.z,start.x)/DR,heading,groundM,
    peakM,peakRadiusM:PEAK_RADIUS_M,altitudeMSL,agl:altitudeMSL-groundM};
}

// A one-element lookup cache is shared by shelf, relief and palette during the
// usual same-sample path. Only local caps pay for the additional detailed forms.
// Local F and S are equal, continuous projections for cube edges, dateline and poles.
let lastSiteX=Infinity,lastSiteY=0,lastSiteZ=0,site=null,siteW=0,siteF=0,siteS=0;
let siteC=0,siteH=0,siteTint=0,siteAccent=0,siteRock=0,siteFan=0,siteShelfReady=false,siteReliefReady=false;
function locateSite(x,y,z){
 if(x===lastSiteX&&y===lastSiteY&&z===lastSiteZ)return site;
 lastSiteX=x;lastSiteY=y;lastSiteZ=z;site=null;siteShelfReady=siteReliefReady=false;
 const choices=siteBins[bin(y)];
 for(let k=0;k<choices.length;k++){
  const o=choices[k],d=x*o.ux+y*o.uy+z*o.uz;
  if(d<=o.outer)continue;
  site=o;siteW=sm(o.outer,o.inner,d);
  siteF=x*o.fx+y*o.fy+z*o.fz;siteS=x*o.rx+y*o.ry+z*o.rz;
  if(o.basin){
   siteW*=1-sm(32,61,Math.abs(siteS));
   if(siteW<1e-7){site=null;continue;}
  }
  break;
 }
 return site;
}
// Signed local field; a unit of .006 corresponds to one kilometre near a coast.
// The actual signed value, not a secondary water mask, feeds all API consumers.
function siteShelf(){
 if(siteShelfReady)return siteC;
 siteShelfReady=true;
 const o=site,f=siteF,s=siteS,p=o.p;
 if(o.basin){o.basin.sample(f,s,catchmentSample);siteC=catchmentSample.c;return siteC;}
 switch(o.kind){
  case 7:{siteC=fjordShore(f,s,o.p,o.q);break;}
  case 3:{
   const c=2.3*(Math.sin(f*.10+p)-Math.sin(p))+1.2*(Math.sin(f*.22+o.q)-Math.sin(o.q));
   const half=(1.9+.50*Math.sin(f*.12+p)+.017*Math.abs(f))*o.v+9*sm(21,61,Math.abs(f));
   // Past either headland the strait opens out to sea instead of becoming an infinite straight cut.
   const side=Math.abs(s-c)-half+.42*n(f*.24,s*.33,o.q);
   const gate=59.-Math.abs(f)+.1*Math.abs(s);
   siteC=CS*Math.min(side,gate);break;
  }
  case 4:{
   const r=n(1.37*f,1.48*s+5,p),t=n(3.2*f+4,2.9*s,o.q);
   const rf=f+.34*n(.32*f+8,.27*s+4,o.p)+.151*r-.052*t;
   const rs=s+.27*n(f*.53-1,s*.49,o.q)-.12*r-.067*t;
   let best=-90;
   for(const a of o.isles){
    const df=rf-a[0],ds=rs-a[1],u=(df*a[4]+ds*a[5])/a[2],v=(-df*a[5]+ds*a[4])/a[3];
    if(a[3]*(1-Math.max(Math.abs(u),Math.abs(v)))<=best)continue;
    const d=a[3]*(1-Math.sqrt(u*u+v*v));
    if(d>best)best=d;
   }
   siteC=CS*best;break;
  }
  default:
   // Interior plateau; the broad shoulder smoothly gives way to the host planet.
   siteC=.18+.024*n(f*.028+1,s*.033,o.p)+.020*n(f*.071,s*.069+11,o.q);
 }
 return siteC;
}
// Smooth periodic asymmetric section: long windward ramp, shorter lee face.
// Two spatial bands plus phase warping make migrating compound ridges, not a stripe texture.
function aeolian(t){const w=t+.55*Math.sin(t+.28);return (.5+.5*Math.cos(w))**2.35;}
// Long structural folds break into smaller interlocking ribs. Lengths
// in chart km. Warp the watershed before folding so gullies can converge
// under an arête. The smaller bands die out where the rock is buried.
function crags(f,s,p,q){
 const bend=n(f*.21+6,s*.25,p),seam=n(.46*f,.36*s+12,q);
 const x=f+.26*s+.59*bend+.128*seam,z=s-.137*f+.25*seam;
 const r1=Math.abs(n(.55*x,.23*z,p+3));
 const r2=Math.abs(n(1.21*x-.23*z+.24*r1,.68*z+.09*x,q));
 const r3=Math.abs(n(2.37*x+.58*z,1.28*z-.19*x+.22*r2,p));
 const r4=Math.abs(n(5.89*x-.61*z,3.49*z+.17*r3,q+3));
 // A strong negative notch opposed to the main fold, plus rock fins.
 const g=.47-r1,neck=sm(.15,.89,r1+.23*seam);
 return 655*g+312*(.38-r2)+139*(.38-r3)+66*(.34-r4)-195*neck+89*seam;
}
// Foothills fold into a second and third divide beyond the central
// basin. A regional shoulder carries smaller crags toward the horizon.
function outerDivide(f,s,p,q){
 const far=sm(7.5,17.5,Math.hypot(.67*f,s));
 if(!far)return 0;
 const bend=n(.053*f,.053*s,q);
 const split=Math.abs(n(f*.104+s*.054+.23*bend,s*.092,p));
 const foot=Math.abs(n(f*.135-s*.106,.163*s+.13*bend,q+1));
 const ridge=1-Math.min(1,.76*split+.24*foot);
 return far*(380+ridge*ridge*(1830+490*bend)+470*(1-foot)+.57*crags(f*.69,s*.76,p,q));
}
function siteHeight(){
 if(siteReliefReady)return siteH;
 siteReliefReady=true;siteShelf();siteRock=siteFan=0;
 const o=site,f=siteF,s=siteS,p=o.p,q=o.q,k=o.v;
 if(o.basin){
  const a=catchmentSample;
  siteH=a.h;siteTint=a.wet;siteAccent=a.rock;
  // Only bare walls receive high-frequency relief. Never warp the spill,
  // lake surface or the long profile of a flowing channel.
  const cliffs=sm(155,1140,siteH-o.basin.grade(f))*(1-sm(-29,10,f))*(1-a.lake)*(1-a.river);
  if(cliffs>.001)siteH=Math.max(0,siteH+.79*cliffs*crags(f*.92,s*1.4,o.p,o.q));
  return siteH;
 }
 if(o.province){
  if(Math.max(Math.abs(f),Math.abs(s))<44)erosionCache.use(o.id,o.province.release);
  o.province.sample(f,s,siteGeo);siteH=siteGeo.h;
  // Dissect the exposed rock above the local valley floor. The drainage
  // solve owns the lowlands and lake bed, including the moraine sill.
  if(o.kind===6||o.kind===7){
   const bare=o.kind===6?sm(1150*k,2520*k,siteH)*(1-siteGeo.tarn):.68*sm(120,1170,siteH);
   if(bare>.0001)siteH=Math.max(0,siteH+.83*k*bare*crags(f,s,p,q));
  }
  siteTint=siteGeo.wet;siteAccent=siteGeo.rock;
  if(o.kind===6&&siteGeo.tarn<=0)siteH+=.58*k*outerDivide(f,s,p,q);
  return siteH;
 }
 switch(o.kind){
 case 0:{
  // Finite migrating barchans, not infinite rails. Their soft horns bend downwind
  // and fall off toward the tips; each cell's lee face is shorter than its windward ramp.
  const u=(.80*f+.60*s)/k,v=(-.60*f+.80*s)/k,dx=2.1,dy=3.25,ix=Math.floor(u/dx),iy=Math.floor(v/dy);
  let dune=0,lee=0;
  for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++){
   const h=hash32((WORLD_SEED^0x6149bc7d)^Math.imul(ix+i,0x1e35a7bd)^Math.imul(iy+j,0x51e3a21d));
   const a=(h&255)/255,b=((h>>>8)&255)/255,c=((h>>>16)&255)/255,d=(h>>>24)/255;
   const cu=(ix+i+.30+.40*a)*dx,cv=(iy+j+.29+.42*b)*dy,w=(v-cv)/(.99+.79*c);
   if(Math.abs(w)>=1)continue;
   const bend=w*w*(.63+.49*b)+w*(.08+.28*a),t=u-cu-bend;
   const x=1-Math.abs(t)/(t<0?.80+.55*d:.26+.13*a);
   if(x<=0)continue;
   const cut=sm(0,1,x),profile=(.32+.68*(1-w*w))*sm(0,.19,1-Math.abs(w));
   dune+=(91+128*d)*cut*profile;
   if(t>0)lee=Math.max(lee,sm(0,.07,t)*cut*profile);
  }
  const broad=n(f*.082+1,s*.065,p),draa=aeolian(.71*u+.64*Math.sin(v*.32+p)+.85*broad);
  const mesa=sm(.26,.67,n(f*.041+9,s*.041-13,q))*sm(9,24,Math.abs(s-2));
  // Basin and range, not dunes all the way to the horizon. Two differentiated
  // scarps flank the erg. Repeating canyon mouths, not fresh camera-local noise,
  // source the adjacent coalescing piedmont fans and their intermittent washes.
  const side=s>=0?1:-1,across=Math.abs(s);
  const axis=(side>0?11.6:18.7)+(side>0?1.9:3.3)*Math.sin(.087*f+side*p)+1.15*Math.cos(.19*f+side*q);
  const d=axis-across,slip=sm(6.1,.10,d),back=sm(-10.5,-1.0,d),span=.75+.25*Math.cos(.061*f+side*p);
  const lith=slip*back*span,phase=f/8.6+(side>0?.15:.59);
  let fan=0,fanHeight=0,mouth=0;
  for(let m=-1,center=Math.floor(phase);m<=1;m++){
    const b=center+m,hh=hash32((WORLD_SEED^Math.imul(b+32768,0x51e3a21d))^(side>0?0x700ac12d:0x31fc44bf));
    const seed=(hh&255)/255,angle=(((hh>>>8)&255)/255-.5)*.32;
    const offset=f-((b+.28+.39*seed-(side>0?.15:.59))*8.6);
    const width=.62+.34*Math.max(d,0),off=offset-d*angle-.15*Math.sin(.6*d+seed*3);
    mouth=Math.max(mouth,gauss(off/(.8+.16*Math.max(0,d)))*sm(-2.3,0,d)*(1-sm(1.,4.4,d)));
    const fanLength=5.0+4.3*seed,mask=sm(-.22,.8,d)*(1-sm(fanLength*.74,fanLength,d))*
         (1-sm(.43,1.,Math.abs(off)/width));
    const wash=gauss((off-.30*Math.sin(1.15*d+3.9*seed)-.055*d*Math.sin(1.93*d+seed))/
                     (.085+.032*Math.max(0,d)));
    fan=Math.max(fan,mask);fanHeight=Math.max(fanHeight,mask*(85+173*seed)*(1-.79*sat(d/fanLength))*(1-.32*wash));
  }
  const floorJoin=sm(0,1.8,across);fan*=floorJoin;fanHeight*=floorJoin;
  const ribs=.54+.46*Math.abs(Math.cos(.43*f+.39*d+.6*broad+side*q));
  const peaks=770+690*sm(-.60,.75,Math.sin(.156*f+.5*Math.sin(.19*f)+side*p))+
        480*sm(-.35,.64,Math.sin(.39*f+.24*d+side*q));
  const ridge=Math.max(0,peaks*lith*(.76+.24*ribs)-mouth*Math.min(390,peaks*lith*.37));
  const duneLive=(1-.95*slip)*(1-.85*fan);
  siteH=98+41*broad+12*Math.sin(f*.043+s*.027)+k*(dune*duneLive+38*draa*(.24+.76*duneLive)+ridge+fanHeight)+mesa*270;
  siteTint=sat(.22+.30*draa+.18*broad+.0039*dune*duneLive);siteAccent=lee*duneLive;
  siteRock=sat(lith*1.42);siteFan=fan;
  siteH=closedPan(f,s,p,q,siteH,n,pan,panEvidence);break;
 }
 case 1:{
  // Two folded belts enclose a pass. Their longitudinal relief breaks into
  // stepped scarps, transverse spurs and incised valleys, not a single smooth tube.
  const warp=n(f*.14+12,s*.075,q),flute=n(f*.29,s*.31+4,p);
  const a=s-(-4.2+.15*f+1.45*Math.sin(f*.17+p)+.9*warp),b=s-(5.9-.13*f+1.35*Math.sin(f*.24+q)+.60*warp);
  const foldA=Math.exp(-Math.abs(a)/(a<0?4.0:2.0)),foldB=Math.exp(-Math.abs(b)/(b<0?2.1:4.3));
  const rake=(1-Math.min(1,Math.abs(n(f*.34+s*.14,s*.19,q))))**2;
  const spine=1-Math.min(1,Math.abs(n(f*.28,.31,q)));
  const pa=1460+1450*gauss((f-6.3)/2.6)+1220*gauss((f-13.4)/2.9)+1040*gauss((f+5)/3.1)+680*spine;
  const pb=1320+1740*gauss((f-9.2)/2.6)+1170*gauss((f-19)/4.6)+680*(1-spine);
  const cross=f-23-.33*s-2*Math.sin(s*.17+p),back=(1030+840*rake)*Math.exp(-.27*Math.abs(cross));
  const m=Math.max(foldA*pa,foldB*pb),skirts=.24*Math.min(foldA*pa,foldB*pb);
  const crossing=1-Math.abs(Math.sin(.55*f+.33*s+.92*warp+q));
  const lower=460+200*n(f*.065+14,s*.078,q);
  // Truncate opposing spurs at offset mouths; the soft valley floor must
  // continue down-strike rather than being tiled with equally tall ridges.
  const wingRelief=(distance,side,localPeak)=>{
   const ds=Math.abs(distance),spread=Math.min(1,ds/5.3);
   const gully=gauss(Math.sin(.47*f+side*.75+.37*ds+1.03*warp+.22*Math.sin(.91*f+q))/
                     (.18+.15*spread))*sm(.05,1.2,ds);
   const incise=gully*(1-sm(5.7,10.7,ds))*(120+.19*localPeak);
   const buttress=(1-gully)*sm(.3,1.65,ds)*(1-sm(3.4,7.1,ds))*(.32+.68*rake)*(.11*localPeak);
   return buttress-incise;
  };
  const crossRelief=wingRelief(a,-1,foldA*pa)+wingRelief(b,1,foldB*pb);
  siteH=Math.max(70,(lower+(m+skirts+back)*(.83+.18*rake+.08*flute)+310*crossing*(foldA+foldB)+crossRelief)*k);
  siteTint=sat((foldA+foldB)*.55+.32*rake);siteAccent=sm(.31,.82,crossing)*sm(700,1950,siteH);break;
 }
 case 2:{
  // Branching, offset arêtes with cirques between them. Two oblique nearer
  // horns frame the saddle; the intersecting headwall closes its distant valley.
  const warp=n(f*.15+.6,s*.095,q),grain=n(f*.31+s*.07,s*.35+5,p);
  const flex=.32*n(f*.67,s*.32+2,p)+.11*n(f*1.75,s*.53,q);
  const a=s-(-4.10+.13*f+1.05*Math.sin(f*.22+p)+.65*warp+flex),b=s-(4.65+.095*f+1.3*Math.sin(f*.27+q)-.72*warp-.76*flex);
  const a0=Math.abs(a),b0=Math.abs(b),wa=Math.exp(-a0/(a<0?4.0:2.45)),wb=Math.exp(-b0/(b<0?2.35:3.5));
  const tooth=1-Math.min(1,Math.abs(n(f*.42+.3,s*.22,p)*1.12));
  const ra=1780+1620*gauss((f-6.7)/2.9)+2160*gauss((f-12.0)/2.1)+920*gauss((f+7.7)/3.4);
  const rb=2030+2730*gauss((f-9.7)/2.8)+1850*gauss((f-17.9)/3.25);
  const cross=f-(18.4-.48*s+2.8*Math.sin(s*.17+p)),rx=Math.exp(-Math.abs(cross)/3.8);
  const front=1300*gauss((f-15)/9.5)*gauss((s+1.5)/8.7);
  const spine=Math.max(wa*ra,wb*rb,rx*(1770+1150*gauss((s+2)/3.9)));
  const talus=575*(wa+wb+.36*rx),cirque=gauss((f-12.2)/4.4)*gauss((s-.4)/2.4);
  const crevice=sm(.09,.52,Math.abs(Math.sin(.72*f+.65*s+1.48*warp+.75*grain)));
  const fold=Math.min(1,wa+wb+rx),jag=(.79+.16*tooth+.102*crevice+.09*grain);
  // Three-sided glacial horns share the pre-existing ridgelines. Unlike a cone,
  // a horn has dissimilar planar faces on its approach and back and narrows
  // into an arête along strike. Concave cirque heads truncate its lower spurs.
  const horn=(df,ds,shear,width,length,relief)=>{
   const along=(df+shear*ds)/length,cross=ds/width;
   const radius=Math.max(along*.95+cross*.62,-along*.87+cross*.48,-cross*1.16+.10*along);
   return relief*(Math.max(0,1.-radius)**1.22);
  };
  const crowns=horn(f-6.52,a,-.34,1.33,2.05,1030)+horn(f-11.52,a,.33,1.40,2.16,820)
             +horn(f-9.04,b,.44,1.65,3.15,620)+horn(f-17.6,b,-.26,1.45,3.20,820);
  const sideBowl=gauss((f-7.65)/2.38)*gauss((b+2.28)/1.18)+
                 gauss((f-10.38)/2.05)*gauss((a-1.93)/1.25);
  const glacialCut=520*sideBowl*(1-.53*sm(.70,.97,Math.max(wa,wb)));
  // Incise the upper walls along the local drainage direction. Shared
  // height samples feed the mesh, ground probes and solar receiver alike.
  const rim=sm(450,1850,spine+talus),across=mix(b,a,sm(-.17,.17,wa-wb));
  const channel=f+.22*across+.33*warp+.13*grain;
  const r1=n(channel*1.57,across*.55+3,p),r2=n(channel*3.54+.45*r1,across*1.35,q);
  const snowRibs=1-Math.abs(.74*r1+.26*r2);
  const rib=(snowRibs*snowRibs-.54)*238+42*n(channel*6.6,r1+across*2.83,p);
  const slot=(1-sm(.035,.42,Math.abs(r1+.35*r2)))*sm(.19,1.31,Math.abs(across));
  siteH=Math.max(110,k*(1175+(spine+talus+front)*jag+145*grain-540*cirque+220*fold*(1-Math.abs(grain))+
      crowns-glacialCut+outerDivide(f,s,p,q)+rim*(.78*rib-97*slot+1.05*crags(f,s,p,q))));
  // Rock ribs poke through the snow on selected steep faces; glacier troughs are pale blue.
  siteAccent=sat((.28+.72*sm(.12,.52,Math.max(Math.abs(wa-.38),Math.abs(wb-.38))))*(1-crevice)*.88+.28*sm(.23,.68,grain)+rim*.30*sm(.62,.96,snowRibs));
  siteTint=sat(.79+.19*tooth-.19*cirque);break;
 }
 case 3:{
  const d=Math.max(0,siteC/CS),spur=(1-Math.min(1,Math.abs(n(f*.18+2,s*.16,p))))**2;
  const bench=sm(.04,1.2,d),back=sm(1.2,8,d);
  siteH=bench*(58+140*spur)+back*(280+380*spur+170*n(f*.082,s*.065+9,q));
  siteTint=spur;break;
 }
 case 4:{
  const d=Math.max(0,siteC/CS),ridge=(1-Math.min(1,Math.abs(n(f*.45+4,s*.45,p))))**2;
  // Continuous amplitude even where two nearby island footprints overlap.
  const amp=.94+.24*Math.sin(.27*f+.11*s+o.q)+.11*Math.cos(.51*s-.39*f+o.p);
  const outcrop=sm(-.25,.57,n(f*.57+5,s*.49,p));
  const shoulders=d>.002?crags(f*1.38,s*1.55,p,q):0;
  siteH=Math.max(0,(49*sm(.02,.24,d)+423*Math.min(d,2.5)*(.46+.54*ridge))*amp+
    (.145+.18*ridge)*shoulders*sm(.055,.93,d)+85*outcrop*sm(.015,.18,d));
  siteTint=ridge;siteRock=outcrop;break;
 }
 default:{
  // Grounded ice has a broad low dome with a crossing shear belt. Fractures
  // are shallow metre-scale troughs with blue-ice interiors, not deep canyon walls.
  const meander=n(f*.27+3,s*.21+1,p),flow=(s*.88+f*.23)/k+1.05*Math.sin(f*.23+p);
  const belt=sm(.0,2.4,4.25+.7*Math.sin(.55*f+q)-Math.abs(s-2.1+.48*f+1.3*Math.sin(.16*f+p)));
  const crackAxis=2.72*f+.93*s+.82*Math.sin(1.13*s+.70*Math.sin(.44*f+p))+1.03*meander;
  const cut=Math.exp(-((Math.sin(crackAxis)*4.5)**2))*belt*(.63+.37*sm(-.1,.55,meander));
  const bands=(.5+.5*Math.cos(flow))**3,drift=aeolian(4.5*s+.43*f+.9*Math.sin(f*.31+p));
  const blackRock=gauss((f-15)/2.2)*gauss((s+5.1)/1.3)+gauss((f-20.5)/2.7)*gauss((s-7.1)/1.4);
  siteH=260+225*gauss((s-7)/42)*gauss((f-9)/62)+24*bands+5*drift-22*cut+13*meander+600*blackRock;
  siteTint=sat(.86-.93*cut-.16*bands+.09*meander);siteAccent=sm(.21,.75,blackRock);break;
 }
 }
 return siteH;
}
function shelf(x,y,z){
 const o=locateSite(x,y,z);if(!o)return baseShelf(x,y,z);
 const c=siteShelf();return siteW===1?c:mix(baseShelf(x,y,z),c,siteW);
}
// Interior basins are discovered from the unmodified continental relief.
// A smooth regional retention field raises a rim before filling the lows.
// Isolated groundwater bands keep the water plane level on each component.
// They fade to zero on both sides of each band, without a longitude seam.
const sink={},retention={closed:1};
let sinkX=Infinity,sinkY,sinkZ,sinkC;
function interior(x,y,z,c,raw){
 if(sinkX===x&&sinkY===y&&sinkZ===z&&sinkC===c)return sink;
 sinkX=x;sinkY=y;sinkZ=z;sinkC=c;
 sink.h=raw;sink.lake=sink.salt=sink.saltCrust=sink.wet=sink.reeds=sink.bank=0;
 if(c<.048||Math.abs(y)>.933)return sink;
 const field=n(x*51+31,y*51,z*51-14);
 if(field<=.26)return sink;
 const o=locateSite(x,y,z);
 const weight=sm(.048,.116,c)*(1-sm(.85,.933,Math.abs(y)))*
   (1-coastWeight(x,y,z))*(o?1-sm(0,.16,siteW):1);
 if(weight<=0)return sink;
 const dry=aridity(x,y,z);
 const climate=n(x*6-32,y*6+16,z*6);
 const stratum=2.81+2.4*climate;
 const layer=Math.floor(stratum),edge=Math.abs(stratum-layer-.5);
 const lid=Math.max(0,1-sm(.35,.5,edge));
 const basin=weight*lid*sm(.26,.61,field);
 if(basin<=0)return sink;
 const head=148+Math.max(0,layer)*88;
 const bed=raw??baseRelief(x,y,z,c);
 // No flooding high ground. Require a local depression with room for
 // an enclosing rim, then derive the shore directly from its elevation.
 if(bed>head+74){sink.h=bed;return sink;}
 const shore=head+22-68*sm(.42,.97,basin);
 const floor=mix(bed,Math.max(bed,shore),sm(0,.42,basin));
 const depth=head-floor;
 const trapped=sm(.42,.59,basin);
 retention.aridity=dry;retention.depression=trapped*sm(-.3,1.2,depth);
 retention.fringe=trapped*sm(-15,-2,depth);
 retention.supply=sat(.86-.52*dry+.26*climate);
 retention.saturation=trapped*sm(-14,-.5,depth);
 interpretLandform(retention,sink);
 sink.bank=trapped*sm(-24,-2,depth)*(1-sink.lake);
 sink.h=basin>=.42?Math.max(floor,head):floor;
 return sink;
}
function continentalSurface(x,y,z,c){
 const h=baseRelief(x,y,z,c);
 return interior(x,y,z,c,h).h??h;
}
function relief(x,y,z,c){
 if(c<=0)return 0;
 const o=locateSite(x,y,z);if(!o)return continentalSurface(x,y,z,c);
 const m=siteHeight(),h=m*sm(0,o.basin?.0011:o.kind===4?mix(.0021,.00039,siteRock):.008,c);
 if(siteW===1)return h;
 const base=continentalSurface(x,y,z,c);
 return mix(base,h,siteW*(1-sink.lake));
}

export function elevation(p) {const x=p.x,y=p.y,z=p.z;return relief(x,y,z,shelf(x,y,z));}
// Same normalized direction and seed. Neither vector identity nor a previous
// query is a cache key; the authoritative shelf and relief functions are intact.
export function sampleLandAndElevation(p,out){
 const x=p.x,y=p.y,z=p.z,c=shelf(x,y,z);
 out.landMask=c;out.elevationM=relief(x,y,z,c);return out;
}
// Feature weights are evaluated before colour and shared with collision and habitat.
export function sampleSurfaceFeatures(p,out={},c=shelf(p.x,p.y,p.z)){
  out.lakeCoverage=out.riverCoverage=out.ashCoverage=0;
  out.wetlandCoverage=out.tidalFlat=out.reefCoverage=out.lagoon=out.sediment=0;
  out.waterfall=out.rapids=out.current=out.glacier=out.mangrove=out.reeds=0;
  out.sand=out.saltCoverage=out.wash=out.riparian=0;
  const o=locateSite(p.x,p.y,p.z);
  if(o?.basin){
   siteShelf();const a=catchmentSample;
   out.riverCoverage=a.river*siteW;out.lakeCoverage=a.lake*siteW;
   out.wetlandCoverage=a.wet*siteW;out.tidalFlat=a.tidal*siteW;
   out.reefCoverage=a.reef*siteW;out.lagoon=a.lagoon*siteW;out.sediment=a.plume*siteW;
   out.waterfall=a.falls*siteW;out.current=a.rate*siteW;out.glacier=a.ice*siteW;
   out.riparian=a.bank*siteW;
   out.mangrove=a.mangrove*siteW;out.reeds=a.reeds*siteW;out.rapids=a.rapid*siteW;
  }
  if(o?.kind===0){
   siteHeight();out.saltCoverage=pan.salt*siteW;out.lakeCoverage=pan.lake*siteW;
   out.sand=siteW*(1-siteRock);out.wash=pan.wash*siteW;out.riparian=Math.max(pan.wash,siteFan*.51)*siteW;
  }
  if(o?.province&&siteW>0){siteHeight();out.lakeCoverage=sat((siteGeo.lake||0)*siteW);out.riverCoverage=sat((siteGeo.river||0)*siteW);out.ashCoverage=sat((siteGeo.ash||0)*siteW);}
  if(c>.048&&(!o||siteW<.16)){
   const a=interior(p.x,p.y,p.z,c);
   out.lakeCoverage=Math.max(out.lakeCoverage,a.lake);
   out.wetlandCoverage=Math.max(out.wetlandCoverage,a.wet);
   out.riparian=Math.max(out.riparian,a.bank);
   out.saltCoverage=Math.max(out.saltCoverage,a.salt);
   out.reeds=Math.max(out.reeds,a.reeds);
  }
  return out;
 }

// Output is sRGB; convert once in the terrain shader. No external palettes/textures.
function waterPalette(c,out) {
 // The deep basin stays blue, even opposite the sun. Only the continental shelf
 // and inner shoals become green; the narrow pale strand is not the whole ocean.
 const shoal=1-sm(.0009,.013,-c),deep=sm(.014,.19,-c),lace=1-sm(.00011,.00082,-c);
 out[0]=mix(mix(mix(29,20,deep),48,shoal),115,lace);
 out[1]=mix(mix(mix(91,55,deep),137,shoal),164,lace);
 out[2]=mix(mix(mix(112,86,deep),139,shoal),157,lace);return out;
}
// V28 • a stable, *geological* shore-exposure proxy. For this shore sample,
// how much open sea is visible along three offshore bearings? A neighbouring
// spit/island screens the short AND long fetch. No per-frame waves or noise.
// f,r use the real launch-coast chart in km; elsewhere use the signed field in
// the local tangent plane. The public water/land classifier is not modified.
function littoralRock(x,y,z,c,w) {
 function exposed(dx,dy,dz,ff,rr){
  if(w>=.9999)return localShelf(ff,rr);
  const k=1/Math.hypot(dx,dy,dz),v=shelf(dx*k,dy*k,dz*k);
  return w>.0001?mix(v,localShelf(ff,rr),w):v;
 }
 const f=w>.0001?Fkm(x,y,z):0,r=w>.0001?Rkm(x,y,z):0;
 const cp=Math.max(.00001,Math.hypot(x,z)),ex=z/cp,ez=-x/cp;
 const nx=-y*x/cp,ny=cp,nz=-y*z/cp,k=1000/R;
 // Approximate prevailing geological swell, not today's simulated wind. World
 // E/N except inside the curated open-west shelf, where its chart is known.
 const dir=1.02+.52*y-.20*x,co=Math.cos(dir),si=Math.sin(dir);
 let sum=0;
 for(let i=-1;i<=1;i++){
  const bf=.59*i+.21,br=-Math.sqrt(1-bf*bf);
  const ed=co*br-si*bf,nd=si*br+co*bf;
  const tx=ed*ex+nd*nx,ty=nd*ny,tz=ed*ez+nd*nz;
  const probe=d=>exposed(x+tx*k*d,y+ty*k*d,z+tz*k*d,f+bf*d,r+br*d);
  const near=probe(1.55),far=probe(4.40);
  // Both open water *and* deepening of the field toward that bearing matter:
  // a shallow lee lagoon is not an exposed shelf just because c is negative.
  const open=1-sm(-.0048,.00015,near),farOpen=1-sm(-.009,.0001,far);
  const slope=sm(.00035,.0068,c-near);
  sum+=(i===0?.46:.27)*open*(.38+.62*farOpen)*(.23+.77*slope);
 }
 return sm(.12,.86,sum);
}
function palette(x,y,z,c,h,out,landAttribute=false) {
 const lat=Math.abs(y);
 // Avoid unnecessary polar noise over the entire tropics and temperate belt.
 const landSnow=c>0?snowCoverage(y,h,0,.5):0;
 const climateSnow=landAttribute?0:landSnow;
 const freeze=c<=0?seaIceCoverage(y):climateSnow;
 let r,g,b;
 if(c<=0) {
   if(landAttribute){r=187;g=180;b=145;} // shore extrapolation, never used for blue water
   else{waterPalette(c,out);[r,g,b]=out;}
 } else {
   const local=coastWeight(x,y,z);
   if(local<1){
     const moist=.49+.44*n(x*5.5+21,y*5.5,z*5.5)+.18*n(x*17,y*17+1,z*17);
     const dry=sat(aridity(x,y,z)*(.91+.17*(.5-moist)));
     const forest=sm(.23,.73,moist+.11*n(x*70,y*70,z*70));
     r=mix(134,50,forest); g=mix(149,95,forest); b=mix(103,76,forest);
     r=mix(r,207,dry);g=mix(g,171,dry);b=mix(b,113,dry);
     const boreal=sm(.68,.95,lat)*(.5+.5*forest);
     r=mix(r,104,boreal);g=mix(g,120,boreal);b=mix(b,102,boreal);
   }else r=g=b=0;
   if(local>0){
     const f=Fkm(x,y,z),v=Rkm(x,y,z);
     const exposure=.51+.28*n(.29*f+1.3,.24*v-3.2,8.01)+.22*n(1.3*f+3.6,1.1*v,6.31);
     // Use the exact existing drainage skeleton rather than painting another
     // smooth green noise field onto every spur and ravine. Higher, drier
     // rib shoulders open into grass/stone; tributary corridors retain darker
     // cover. At high elevations the original climatic snow still applies.
     const d=c/CS,main=sm(-1.5,.35,v-shore(f));
     const drainage=main*sat((1000-coastDrainage(f,v,d,1000,(WORLD_SEED%1024)*.006135923))/250);
     const aboveFloor=sm(200,1450,h),shoulder=aboveFloor*(1.-drainage);
     const cover=sm(.19,.76,.48+.46*(exposure-.5)+.42*drainage-.35*shoulder)*(1.-.72*sm(1120,2140,h));
     const heath=sm(.13,.83,shoulder);
     r=mix(r,mix(mix(136,154,heath),54,cover),local);
     g=mix(g,mix(mix(140,132,heath),80,cover),local);
     b=mix(b,mix(mix(98,107,heath),65,cover),local);
   }
   const stone=sm(mix(1400,980,local),mix(3500,2240,local),h+245*n(x*90,y*90,z*90));
   r=mix(r,136,stone);g=mix(g,132,stone);b=mix(b,123,stone);
   const snow=climateSnow;
   r=mix(r,222,snow);g=mix(g,230,snow);b=mix(b,231,snow);
   const beach=(1-sm(3,mix(30,17,local),h))*(1-freeze);
   r=mix(r,187,beach);g=mix(g,180,beach);b=mix(b,145,beach);
   const o=locateSite(x,y,z);
   if(c>.048&&(!o||siteW<.16)){
    const a=interior(x,y,z,c);
    const wet=a.wet*.65;
    r=mix(mix(mix(r,71,wet),232,a.saltCrust),38,a.lake);
    g=mix(mix(mix(g,127,wet),220,a.saltCrust),117+31*a.salt,a.lake);
    b=mix(mix(mix(b,68,wet),196,a.saltCrust),129,a.lake);
   }
   if(o){
    // Reference the local geometry even if an inherited vertex sample skipped
    // the elevation query; palette must not depend on traversal order.
    siteHeight();const t=siteTint,w=siteW;
    let lr,lg,lb;
    if(o.basin){
     const a=catchmentSample,stone=sm(780,2890,h),green=.57+.38*a.grain,wet=a.wet;
     lr=mix(46+green*42,154,stone);lg=mix(79+green*73,151,stone);lb=mix(43+green*42,152,stone);
     const silt=sm(.16,.62,a.bar);
     lr=mix(lr,181,silt);lg=mix(lg,167,silt);lb=mix(lb,130,silt);
     lr=mix(lr,76+39*a.grain,wet);lg=mix(lg,114+24*a.grain,wet);lb=mix(lb,55+20*a.grain,wet);
     const fresh=Math.max(a.river,a.lake);
     lr=mix(lr,38+56*a.plume,fresh);lg=mix(lg,111+18*a.grain,fresh);lb=mix(lb,121-49*a.plume,fresh);
     const snow=Math.max(a.ice,climateSnow)*(1-fresh);
     lr=mix(lr,206,snow);lg=mix(lg,226,snow);lb=mix(lb,233,snow);
    }else switch(o.kind){
    case 0:{
     const fan=siteFan*(1-.84*siteRock),rock=siteRock,oxide=.55+.45*Math.sin(.38*siteF+.21*siteS+o.p);
     lr=mix(mix(174+65*t-21*siteAccent,176+16*t,fan),110+28*oxide,rock);
     lg=mix(mix(115+84*t-36*siteAccent,135+19*t,fan),87+16*oxide,rock);
     lb=mix(mix(66+77*t-29*siteAccent,100+14*t,fan),73+10*oxide,rock);
     const crust=pan.saltCrust,brine=pan.lake,cut=pan.wash;
     lr=mix(mix(lr-54*cut,235,crust),53,brine);
     lg=mix(mix(lg-47*cut,225,crust),164,brine);
     lb=mix(mix(lb-26*cut,198,crust),159,brine);break;}
    case 1:{const rock=sm(800,2600,h),heath=.6+.4*t,snow=climateSnow;
     lr=mix(mix(83*heath+17,147,rock),220,snow);lg=mix(mix(119*heath+16,140,rock),227,snow);lb=mix(mix(86*heath+8,127,rock),228,snow);break;}
    case 2:{const snow=climateSnow*(1-.73*siteAccent),m=.69+.23*t;
     lr=mix(125*m,228,snow);lg=mix(137*m,235,snow);lb=mix(146*m,239,snow);break;}
    case 3:{const rock=sm(95,430,h),beach=1-sm(1,23,h);
     lr=mix(mix(76+16*t,126,rock),188,beach);lg=mix(mix(113+17*t,125,rock),182,beach);lb=mix(mix(76+11*t,110,rock),151,beach);break;}
    case 4:{const beach=1-sm(4,39,h),green=.74+.26*t;
     const bluff=siteRock*(1-sm(6,83,h)),scrub=.5+.5*n(siteF*.85,siteS*.61,o.p);
     lr=mix(mix(60*green+28*scrub,199,beach),83,bluff);
     lg=mix(mix(124*green+12*scrub,191,beach),85,bluff);
     lb=mix(mix(72*green+3*scrub,152,beach),86,bluff);break;}
    // Slope exposure, drainage convergence, elevation and latitude select material. The
    // attributes below are sampled from the same landform that determines physical height.
    case 6:{const a=siteGeo,rough=sat(a.rock+.30*sm(1900,3000,h)),wet=a.wet,ice=climateSnow*(1-.5*rough);
     // Depositional toes below the arêtes have a cooler granitic apron. Protect
     // tarn and river composites applied below; their geometry remains the V21 bed.
     const apron=sm(1,26,a.talus)*(1-sm(2500,3400,h));
     const lightStone=.5+.5*Math.sin(.22*siteF-.12*siteS+o.p);
     lr=mix(mix(mix(125-49*wet,112+36*lightStone,rough),158,apron*.67),228,ice);
     lg=mix(mix(mix(143-25*wet,118+32*lightStone,rough),151,apron*.67),234,ice);
     lb=mix(mix(mix(91-7*wet,128+25*lightStone,rough),140,apron*.67),235,ice);
     lr=mix(lr,42,a.lake);lg=mix(lg,110,a.lake);lb=mix(lb,119,a.lake);const frozen=a.lake*lakeIceCoverage(y,h);lr=mix(lr,178,frozen);lg=mix(lg,207,frozen);lb=mix(lb,216,frozen);break;}
    case 7:{const a=siteGeo,k=sat(a.rock*.78+.29*sm(620,1280,h)),bore=1-sm(135,620,h),snow=climateSnow;
     const wetFace=sm(.31,.81,a.wet)*k, toe=sm(1,26,a.talus)*k;
     lr=mix(mix(mix(98-28*bore,120+19*toe,k),76,wetFace*.62),210,snow);
     lg=mix(mix(mix(114+3*bore,130+13*toe,k),91,wetFace*.62),223,snow);
     lb=mix(mix(mix(81-10*bore,139+6*toe,k),99,wetFace*.62),226,snow);break;}
    case 8:{const a=siteGeo,moss=(1-a.ash)*.88*(1-sm(350,1100,h)),snow=climateSnow*(1-.68*a.ash),t=a.band;
     // Distinguish the pre-existing dark runout belt from oxidised weathered flanks;
     // both follow the actual tephra/runout field rather than random black pixels.
     const flow=sm(.42,.80,a.ash),iron=(1-flow)*sm(.26,.80,t)*a.rock;
     lr=mix(mix(mix(93+31*t+29*iron,51+16*t,flow),118,moss),207,snow);
     lg=mix(mix(mix(82+17*t,49+13*t,flow),126,moss),217,snow);
     lb=mix(mix(mix(70+14*t,52+14*t,flow),86,moss),222,snow);break;}
    case 9:{const a=siteGeo,fan=sm(2,30,a.talus);
     // Few coherent formation changes, not uniformly spaced painterly stripes.
     // Bedding dips gently with chart position. Different shelf elevations expose
     // different materials through the existing physical cliff / bench profile.
     const z=h/o.v-.82*siteF+1.33*siteS;
     const shale=sm(380,465,z)*(1-sm(680,760,z))+.78*sm(970,1040,z)*(1-sm(1120,1185,z));
     const pale=sm(720,808,z)*(1-sm(920,1010,z))+.83*sm(1270,1360,z);
     const contact=a.rock*(.54+.46*a.band),hard=sm(.13,.80,a.rock),oxide=1-shale*.73-pale*.65;
     const coppice=.15+.70*sm(-.44,.34,Math.sin(.61*siteF+o.p)*.53+Math.sin(.81*siteS+.21*siteF+o.q)*.47);
     const sage=sm(.56,.96,a.wet)*coppice*(1-sm(440,820,h));
     lr=mix(mix(mix(177+20*contact+19*pale-29*shale,194,fan),138,sage),84,a.river);
     lg=mix(mix(mix(119+48*pale-22*oxide*hard-16*shale+8*contact,144,fan),134,sage),109,a.river);
     lb=mix(mix(mix(85+48*pale-25*oxide*hard-3*shale+8*contact,102,fan),87,sage),106,a.river);const frozen=a.river*lakeIceCoverage(y,h);lr=mix(lr,178,frozen);lg=mix(lg,207,frozen);lb=mix(lb,216,frozen);break;}
    default:lr=mix(76+157*t,130,siteAccent);lg=mix(139+100*t,148,siteAccent);lb=mix(166+75*t,159,siteAccent);
    }
    r=mix(r,lr,w);g=mix(g,lg,w);b=mix(b,lb,w);
   }
 }
 // The grounded ice field has its own blue-ice albedo as well as physical relief.
 const inland=c>0&&site?.basin?Math.max(catchmentSample.wet,catchmentSample.river,catchmentSample.lake)*siteW:c>0&&site?.province?Math.max(siteGeo.lake||0,siteGeo.river||0)*siteW:0;
 const blend=freeze*(site?.kind===5&&c>0?1-siteW:1)*(1-inland);
 // One substrate spans the waterline, instead of extrapolating bright
 // yellow sand underneath every island. The attitude of the real signed
 // shelf distinguishes leeward beaches from exposed slate/rock platforms.
 // All previous site/material values have already been consumed: littoralRock
 // may resample the existing site cache at neighbouring points.
 if(Math.abs(c)<.040 && h<140 && (c>0||landAttribute) && freeze<.995){
   const w=coastWeight(x,y,z),rock=littoralRock(x,y,z,c,w);
   const shoreBand=1-sm(.009,.040,Math.abs(c));
   // A sandy toe rises higher on sheltered shores; wet rock darkens primarily
   // at the foot of the exposed face. Heights above remain ordinary land.
   const strand=c<=0?1:1-sm(mix(3.2,1.2,rock),mix(32,13,rock),h);
   const fresh=sm(.8,mix(9.,5.,rock),h);
   const dryR=mix(188,115,rock),dryG=mix(175,114,rock),dryB=mix(135,106,rock);
   const sr=mix(mix(143,68,rock),dryR,fresh),sg=mix(mix(144,81,rock),dryG,fresh),sb=mix(mix(121,80,rock),dryB,fresh);
   const weight=shoreBand*strand*(1-freeze)*(1-inland);
   r=mix(r,sr,weight);g=mix(g,sg,weight);b=mix(b,sb,weight);
 }
 out[0]=mix(r,202,blend);out[1]=mix(g,223,blend);out[2]=mix(b,228,blend);
 return out;
}
// Global thumbnail and low-zoom atlas deliberately avoid solving detailed charts.
export function overviewColor(p,out=[0,0,0]){
 const {x,y,z}=p,c=baseShelf(x,y,z);
 const h=baseRelief(x,y,z,c),ice=c>0?snowCoverage(y,h,0,.5):seaIceCoverage(y);
 if(c<=0)waterPalette(c,out);
 else{
  const dry=aridity(x,y,z),high=sm(550,3330,h);
  out[0]=mix(mix(76,204,dry),164,high);
  out[1]=mix(mix(131,169,dry),143,high);
  out[2]=mix(mix(95,108,dry),121,high);
 }
 out[0]=mix(out[0],220,ice);out[1]=mix(out[1],232,ice);out[2]=mix(out[2],239,ice);
 return out;
}
// Shared habitat channels. Preserve wetland, shoreline and inland masks separately.
export function habitat(p,c,h,a,out,i){
 if(c<=0||h>2450){out[i]=out[i+1]=0;out[i+2]=255;return;}
 const o=locateSite(p.x,p.y,p.z);
 const dry=o?.basin?0:o?.kind===0?siteW:aridity(p.x,p.y,p.z)*(1-sm(600,1500,h));
 const bare=Math.max(a.saltCoverage,a.ashCoverage,a.glacier,o?.basin?catchmentSample.bar*siteW:0,snowCoverage(p.y,h,0,.5));
 out[i]=Math.round(255*dry);out[i+1]=Math.round(255*a.riparian);out[i+2]=Math.round(255*bare);
}
export function sampleCartography(p,out){
 sampleLandAndElevation(p,out);
 sampleSurfaceFeatures(p,out,out.landMask);
 if(out.landMask>0&&!site)out.sand=aridity(p.x,p.y,p.z)*(1-sm(400,1200,out.elevationM));
 // Atlas tints need no wind-facing beach probes, three-way stone mixtures
 // or per-pixel water lighting. Preserve the exact coast and elevation.
 const {landMask:c,elevationM:h,rgb}=out;
 if(c<=0)waterPalette(c,rgb);
 else{
  const high=sm(600,2840,h),arid=out.sand,stone=sat(high+out.ashCoverage);
  const sand=sat(arid+.41*(site?.kind===9?siteW:0));
  const snow=Math.max(out.glacier,snowCoverage(p.y,h,0,.5));
  const pale=Math.max(out.saltCoverage,(1-sm(4,19,h))*(1-sm(.006,.022,c))*.68);
  const grain=site?.kind===0?siteTint-.4:0;
  rgb[0]=mix(mix(mix(mix(88,192+43*grain,sand),147,stone),232,pale),224,snow);
  rgb[1]=mix(mix(mix(mix(137,139+39*grain,sand),139,stone),222,pale),234,snow);
  rgb[2]=mix(mix(mix(mix(105,84+29*grain,sand),130,stone),193,pale),240,snow);
 }
 return out;
}
export function mapColor(p) {
  const x=p.x,y=p.y,z=p.z,c=shelf(x,y,z);
  return palette(x,y,z,c,relief(x,y,z,c),[0,0,0]);
}


// Geometry consumers borrow the same query kernel; this does not create a second
// provider or an independent physical surface. Never export mutable site records.
const featureViews=Object.freeze(Array.from(new Set(siteBins.flat())).map(o=>Object.freeze({
 kind:o.kind, ux:o.ux,uy:o.uy,uz:o.uz, fx:o.fx,fy:o.fy,fz:o.fz, rx:o.rx,ry:o.ry,rz:o.rz,
 outer:o.outer,inner:o.inner,p:o.p,q:o.q,v:o.v,id:o.id
})));
export function terrainFeatureSite(kind){return featureViews.find(o=>o.kind===kind);}
const provinceCharts=Object.freeze([...provinces.values()].map(o=>Object.freeze({
 ux:o.ux,uy:o.uy,uz:o.uz,outer:o.outer,get ready(){return o.province.ready;},warmSome:ms=>{erosionCache.use(o.id,o.province.release);return o.province.warmSome(ms);}
})));
export const terrainRenderKernel=Object.freeze({
 shelf,relief,palette,
 coastCore:normal=>normal.dot(CU)>capInner,
 provinceRefinement:normal=>{
    const o=locateSite(normal.x,normal.y,normal.z);
    return !!(o&&(o.basin||o.province||o.kind===0||o.kind===2||o.kind===4)&&siteW>.12);
 },
 shorelineMaskPerKm:CS,provinceCharts
});
