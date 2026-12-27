// Real natural clouds and a civilian game's atmospheric route. No volume generated or weather forced.
// Freeze witnesses against the baseline. A candidate lookup repeats the exact geometry/seed/time and
// reports failure rather than moving an acceptance camera if the original cloud disappears.
import fs from 'node:fs';import path from 'node:path';import {pathToFileURL} from 'node:url';
const [src,out,planFile]=process.argv.slice(2).map(x=>path.resolve(x)),srcmod=async n=>import(pathToFileURL(path.join(src,n)).href);
const T=await srcmod('vendor/three.module.min.js'),{WeatherSystem}=await srcmod('weather.js'),{CloudVolumes}=await srcmod('cloud-volumes.js'),{R,landMask,elevation}=await srcmod('terrain.js'),{Flight}=await srcmod('flight.js');
const D=Math.PI/180,V=(...x)=>new T.Vector3(...x),C=t=>Math.max(-1,Math.min(1,t)),east=n=>V(n.z,0,-n.x).normalize(),north=n=>V().crossVectors(n,east(n)).normalize(),at=(n,h)=>n.clone().multiplyScalar(R+h),head=(n,v)=>(360+Math.atan2(v.dot(east(n)),v.dot(north(n)))/D)%360,phi=(1+Math.sqrt(5))/2;
const sc=new T.Scene(),wx=new WeatherSystem(1234),sun=V(.6,.8,0).normalize(),vol=new CloudVolumes(sc,sun,wx);vol.setQuality('medium');
const mk=(id,pt,h,p,az,time=60,solar=.61,solarAzimuth=90,seed=1234)=>({id,point:pt.toArray(),alt:h,pitch:p,heading:az,seconds:time,solar,solarAzimuth,seed});
const base=JSON.parse(fs.readFileSync(planFile)),res=[],w={id:'World-anchored route witnesses. Static-eye doubled seeds and lighting exclude artificial cloud overrides.',weatherSeed:1234,time:60};
const n0=V(...base.find(x=>x.id==='dense-11000').point);res.push(mk('dawn-dense',n0,11000,-22,155,60,.045,90),mk('sunset-dense',n0,11000,-22,155,60,.045,270));
let planner=null;
function gsite(i,N){const y=1-2*((i*1277%N)+.5)/N,a=i*2*Math.PI/phi,q=Math.sqrt(1-y*y);return V(q*Math.cos(a),y,q*Math.sin(a));}
function scan(n,h,t=60){const p=at(n,h);vol.update(p,p,t,true);return vol.describeCenters();}
for(let i=0;i<2800&&!planner;i++){const n=gsite(i,2800),alt=11000,e=at(n,alt),cs=scan(n,alt).filter(c=>c.opacity>.14);
 const targets=cs.map(c=>{const p=V(...c.core),d=p.clone().sub(e);return {id:c.id,species:c.species,op:c.opacity,p,d:d.clone().normalize(),slant:d.length()};}).sort((a,b)=>a.slant-b.slant);
 for(const a of targets)for(const b of targets){if(a.slant>17000||b.slant/a.slant<2.4||b.slant>51500||a.d.dot(b.d)<.76)continue;
  const f=a.d.clone().add(b.d).normalize(),l=V().crossVectors(n,f).normalize(),t=v=>e.clone().addScaledVector(l,v);
  const moved=t(1250),dir=moved.clone().normalize(),h=moved.length()-R,deg=(ob,p)=>ob.p.clone().sub(e).angleTo(ob.p.clone().sub(p))/D;
  const ndc=(p,origin,up)=>{let cam=new T.PerspectiveCamera(65,16/9,.18,1e8);cam.up.copy(up);cam.lookAt(f);cam.updateMatrixWorld(true);let q=p.clone().sub(origin).project(cam);return [q.x,q.y];};
  const x1=deg(a,moved),x2=deg(b,moved);if(x1<x2*1.8||x2<.4)continue;
  const cs2=scan(dir,h).map(c=>c.id);if(!cs2.includes(a.id)||!cs2.includes(b.id))continue;
  const h1=head(n,f),h2=head(dir,f);
  res.push(mk('parallax-A',n,alt,Math.asin(n.dot(f))/D,h1),mk('parallax-B',dir,h,Math.asin(dir.dot(f))/D,h2));
  planner={a:a.id,b:b.id,nearSpecies:a.species,farSpecies:b.species,nearSlantM:a.slant,farSlantM:b.slant,translationM:1250,secondsHeldFixed:60,nearAngleDeg:x1,farAngleDeg:x2,
   nx0:ndc(a.p,e,n),nx1:ndc(a.p,moved,dir),fx0:ndc(b.p,e,n),fx1:ndc(b.p,moved,dir),
   note:'Same world cores, identical inertial look vector and clock; angular displacement of selected 3D core directions, not a subjective player speed measurement.'};break;}
}
w.parallax=planner;if(!planner)throw Error('No visible near/far cloud pair in deterministic sequence');
const prio=base.filter(q=>q.alt===11000&&!['clear','cb'].includes(q.regime));
let flight=null;
for(const q of [...prio,...Array.from({length:300},(_,i)=>({point:gsite(i,300).toArray(),heading:105}))]){
 const n=V(...q.point);if(landMask(n)>-.003)continue;const w0=wx.sample(at(n,11500),60),f=new Flight('business');f.reset(n,q.heading,11500,w0.wind);
 f.throttle=1;f.enginePower=1; const first=f.pos.clone(),wind=[],altitudes=[],speed=[];let aboveSea=true;
 // Driver provides only throttle. The unmodified civilian solver computes all locations.
 for(let i=0;i<600;i++){
  const a=wx.sample(f.pos,60+i/120);f.step(1/120,{wind:a.wind},elevation);
  if(i%60===0){const n=f.pos.clone().normalize();if(landMask(n)>-.002)aboveSea=false;wind.push(a.wind.toArray());altitudes.push(f.altitude);speed.push(f.speed);}
 }
 if(!aboveSea||f.crashed||f.pos.distanceTo(first)<800) continue;
 const m=f.pos.clone().normalize();res.push(mk('fast-ocean-A',n,11500,-18,q.heading,60),mk('fast-ocean-B',m,f.altitude,-18,f.heading,65));
 flight={gameProfile:'civilian business',simSeconds:5,firstAltitudeM:11500,lastAltitudeM:f.altitude,worldDisplacementM:f.pos.distanceTo(first),speedRangeMs:[Math.min(...speed),Math.max(...speed)],screenView:'world horizon slightly downward (not aircraft mesh)',oceanAtAll10HalfSecondChecks:true,windSamples:wind};break;
}
w.fastOcean=flight;if(!flight)throw Error('no actual civilian ocean-flight witness');
let gap=null;
for(let i=0;i<2500&&!gap;i++){
 const n=gsite(i,2500),p=at(n,1600);vol.update(p,p,60,true);const cells=vol.describeCenters().filter(c=>c.memberCount>=5&&c.opacity>.6);
 for(const c of cells){
  const cn=V(...c.xyz).normalize(),height=V(...c.core).length()-R,o=at(cn,height),x=east(cn),y=north(cn);vol.update(o,o,60,true);
  if(!vol.describeCenters().some(v=>v.id===c.id))continue;
  const pt=(xv,yv)=>o.clone().addScaledVector(x,xv).addScaledVector(y,yv);
  const radius=Math.min(c.horizontalSpans[0]*.58,2800),step=Math.max(55,radius/26);
  let scout=null;
  for(let j=-20;j<=20&&!scout;j++)for(let k=-20;k<=20&&!scout;k++){
   const a=j*step,b=k*step,center=pt(a,b);
   if(vol.sampleDensity(center)>.012)continue;
   for(const type of [0,1]){
    const side=type?y:x,travel=type?x:y;let left=0,right=0;
    for(let d=step;d<=Math.min(1550,15*step);d+=step){left=Math.max(left,vol.sampleDensity(center.clone().addScaledVector(side,-d)));right=Math.max(right,vol.sampleDensity(center.clone().addScaledVector(side,d)));}
    if(Math.min(left,right)<.16)continue;
    let maxClear=0;const half=Math.max(180,2.5*step);
    for(let l=0;l<11;l++)maxClear=Math.max(maxClear,vol.sampleDensity(center.clone().addScaledVector(travel,half*(2*l/10-1))));
    if(maxClear>.025)continue;
    const start=center.clone().addScaledVector(travel,-half),end=center.clone().addScaledVector(travel,half),ns=start.clone().normalize(),ne=end.clone().normalize();
    res.push(mk('gap-A',ns,start.length()-R,1,head(ns,travel)),mk('gap-B',ne,end.length()-R,1,head(ne,travel)));
    scout={id:c.id,kind:c.species,memberCount:c.memberCount,heightM:height,travelM:2*half,clearSegmentSamples:11,maxSegmentDensity:maxClear,leftRightPeakDensity:[left,right],note:'At a true optical opening through a local scattered cloud bank; shared world coordinates, no suppression/forced clouds.'};break;
   }
  }
  if(scout){gap=scout;break;}
 }
}
w.lowCloudOpening=gap;if(!gap)w.gapGate='UNRESOLVED: real two-sided gap witness not found.';
const alt=base.find(o=>o.id==='broken-11000');res.push({...alt,id:'seed-893-same-broken-view',seed:893});
const wx2=new WeatherSystem(893),pos=at(V(...alt.point),alt.alt);
w.differentSeed={sameECEF:alt.point,seed1234:wx.sample(pos,60).wind.toArray(),seed893:wx2.sample(pos,60).wind.toArray(),angleDeg:wx.sample(pos,60).wind.angleTo(wx2.sample(pos,60).wind)/D};vol.dispose();
fs.writeFileSync(out,JSON.stringify(res,null,2));fs.writeFileSync(out.replace(/\.json$/,'-observations.json'),JSON.stringify(w,null,2));console.log(JSON.stringify(w));
