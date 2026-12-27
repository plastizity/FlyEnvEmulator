// V23 world-anchored aerosol fields; distances in metres, time in seconds.
// Components are art-directed 0..1 indices, not concentration in µg/m³.
// No integrator or dependence on observer, sampling history, latitude seam, or frame rate.
import {Vector3} from './vendor/three.module.min.js';
import {R,WORLD_SEED,WORLD_LANDMARKS,geomorphologyInfo,elevation} from './terrain.js';

const TAU=2*Math.PI, pi=Math.PI, sat=x=>Math.min(1,Math.max(0,x));
function step(a,b,x){const y=sat((x-a)/(b-a));return y*y*(3-2*y);}
const phase=((WORLD_SEED>>>0)*.000731)%TAU;
const emptyColor=()=>({r:0,g:0,b:0});
export const createParticulateSample=()=>({dust:0,blowingSnow:0,ash:0,marineAerosol:0,surfaceDust:0,concentration:0,extinctionPerM:0,scaleHeightM:1,color:emptyColor(),dominantType:'clear',ashColumn:0,ashRegion:null,localExtinctionPerM:0,localColor:emptyColor(),localScaleHeightM:1});
function clean(o){
 o.dust=o.blowingSnow=o.ash=o.marineAerosol=o.surfaceDust=o.concentration=o.extinctionPerM=0;
 o.ashColumn=o.localExtinctionPerM=0;o.ashRegion=null;o.localScaleHeightM=1;if(!o.localColor)o.localColor=emptyColor();o.localColor.r=o.localColor.g=o.localColor.b=0;
 o.scaleHeightM=1;o.dominantType='clear';if(!o.color)o.color=emptyColor();o.color.r=o.color.g=o.color.b=0;return o;
}
function source(id,f=0,s=0){
 const m=WORLD_LANDMARKS.find(k=>k.id===id);if(!m)return null;
 const a=m.lat*pi/180,b=m.lon*pi/180,c=m.heading*pi/180,ca=Math.cos(a),sa=Math.sin(a),cb=Math.cos(b),sb=Math.sin(b);
 const n=new Vector3(ca*cb,sa,-ca*sb),east=new Vector3(-sb,0,-cb),north=new Vector3(-sa*cb,ca,sa*sb);
 const F=f*1000/R,S=s*1000/R;
 return n.multiplyScalar(Math.sqrt(1-F*F-S*S)).addScaledVector(north,F*Math.cos(c)-S*Math.sin(c))
  .addScaledVector(east,F*Math.sin(c)+S*Math.cos(c)).normalize();
}
// The mapped source is at the real generated caldera, not the volcano region's navigator marker.
// These are fictional game features. Existing volcanic ash on the V21 cone can be remobilized;
// activity pulses represent occasional local lofting, not a claim that all volcanoes erupt.
const ventP=geomorphologyInfo('volcano')?.p??0;
const dunes=source('dunes'),vent=source('volcano',9.45,.75+1.3*Math.sin(ventP));
export const PARTICULATE_SOURCES=Object.freeze({dunes:dunes&&Object.freeze(dunes.toArray()),caldera:vent&&Object.freeze(vent.toArray())});
// Read-only rendering metadata; keep the authoritative seeded values single-source.
export const PARTICULATE_OPTICAL_SOURCE=Object.freeze({terrainSeed:WORLD_SEED,phase,ventUnit:PARTICULATE_SOURCES.caldera});

// Finite-width plume advected along horizontal wind. Upstream footprint remains local;
// downwind residence, deposition and lateral dispersion bound the footprint. Source testing
// uses the radial unit vector, avoiding leakage at poles or antipodes. No per-pixel weather fetch.
function footprint(src,x,y,z,wx,wy,wz,wind,width,life,maxRad){
 if(!src)return 0;
 const dx=(x-src.x)*R,dy=(y-src.y)*R,dz=(z-src.z)*R,d2=dx*dx+dy*dy+dz*dz;
 if(d2>=maxRad*maxRad)return 0;
 const along=wind>.05?(dx*wx+dy*wy+dz*wz)/wind:0,down=Math.max(0,along);
 const across2=Math.max(0,d2-along*along),width2=width+.11*down;
 const age=down/Math.max(1.5,wind);
 // At zero wind a narrow local emitter remains defined with no chosen direction.
 return Math.exp(-.55*across2/(width2*width2)-.85*(Math.min(along,0)/width)**2-age/life)
   *(1-step(.78*maxRad,maxRad,Math.sqrt(d2)));
}
function fieldPulse(t,phase0){return step(.05,.87,.47+.32*Math.sin(t/441+phase0)+.23*Math.cos(t/817-phase0));}
// V26: a finite, wind-folded ash plume. Compact biquadratic ellipsoids admit an
// analytic ray integral. Their union forms a vertical feeder, bent shoulder and
// widening drift layer. Source weather is sampled at the vent, never at the viewer.
// Lengths below in km for numerically well-conditioned fragment arithmetic.
// These metre/kilometre dimensions are visual game scales, not volcano predictions.
let ventOrigin=null,sourceP=null;
const sourceLo=new WeakMap();
const ASH_K=.0024,plumeCount=4;
function sourceWeather(ctx,time,fallback,isolatedReads){
 if(!ctx?.sampleAir)return fallback;
 // A two-key sliding cache also permits deterministic arbitrary-time probes.
 let f=sourceLo.get(ctx);if(!f||f.provider!==ctx.weather||f.seed!==ctx.weather?.seed){f={provider:ctx.weather,seed:ctx.weather?.seed,ka:NaN,kb:NaN,a:{},b:{},o:{wind:new Vector3()}};sourceLo.set(ctx,f);}
 const dt=20,k=Math.floor(time/dt),b=k+1;
 if(f.kb===k){const swap=f.a;f.a=f.b;f.b=swap;f.ka=k;f.kb=NaN;}
 if(f.ka!==k||f.kb!==b){
  // Legacy/custom providers may change the live cloud/lighting clock. Never
  // leave a future transport quaternion, flash, or regional storm scratch state
  // behind after looking ahead. This work runs only on source cache misses.
  // Proven native facade reads are detached: do not save/write back live objects.
  const provider=ctx.weather,w=isolatedReads?.(ctx,provider)?null:provider,stamp=w?._initializedAt;
  if(w?._setTime&&!f.clockVectors){
   f.clockVectors=[w._phase,w._drift,w._qLow?.value,w._qMid?.value,w._qHigh?.value,
    w._brightDir?.value,w._shearTmp].filter(v=>v?.clone).map(v=>[v,v.clone()]);
  }
  const snapshots=(w&&f.clockVectors)||[];for(const [live,hold] of snapshots)hold.copy(live);
  const bright=w?._bright?.value,core=w?._cellCore,front=w?._cellOutF,side=w?._cellOutR;
  try{
   if(f.ka!==k){ctx.sampleAir(sourceP,k*dt,f.a);f.ka=k;}
   if(f.kb!==b){ctx.sampleAir(sourceP,b*dt,f.b);f.kb=b;}
  }finally{
   if(w?._setTime){
    if(Number.isFinite(stamp))w._setTime(stamp);
    for(const [live,hold] of snapshots)live.copy(hold);
    if(w._bright)w._bright.value=bright;
    w._cellCore=core;w._cellOutF=front;w._cellOutR=side;w._initializedAt=stamp;
   }
  }
 }
 const h=step(0,1,time/dt-k);f.o.wind.lerpVectors(f.a.wind,f.b.wind,h);
 f.o.liquidMmHr=(1-h)*(f.a.liquidMmHr??0)+h*(f.b.liquidMmHr??0);
 return f.o;
}
function volumeStorage(){
 return {axis:new Vector3(),side:new Vector3(),centers:Array.from({length:4},()=>new Vector3()),
  invRadii:Array.from({length:4},()=>new Vector3()),weight:[0,0,0,0],emission:0,rangeM:0};
}
const regionData=new WeakMap();
function ashRegionFor(pos,time,air,ctx,out,isolatedReads){
 if(!vent)return null;
 if(!ventOrigin){
  if(Math.hypot(pos.x-R*vent.x,pos.y-R*vent.y,pos.z-R*vent.z)>120000)return null;
  ventOrigin=vent.clone().multiplyScalar(R+elevation(vent)+12);
  sourceP=ventOrigin.clone().addScaledVector(vent,420);
 }
 const range=Math.hypot(pos.x-ventOrigin.x,pos.y-ventOrigin.y,pos.z-ventOrigin.z);if(range>105000)return null;
 const pulse=fieldPulse(time,1.77+phase);if(pulse<=.017)return null;
 const src=sourceWeather(ctx,time,air,isolatedReads),w=src.wind,L=w.x*vent.x+w.y*vent.y+w.z*vent.z;
 let r=regionData.get(out);if(!r){r=volumeStorage();regionData.set(out,r);}
 r.axis.set(w.x-L*vent.x,w.y-L*vent.y,w.z-L*vent.z);
 const speed=r.axis.length(),drift=step(.2,20,speed);if(speed>.001)r.axis.multiplyScalar(1/speed);else r.axis.set(-vent.z,0,vent.x).normalize();
 r.side.crossVectors(vent,r.axis).normalize();
 r.emission=pulse/(1+.12*Math.max(0,src.liquidMmHr??0));r.rangeM=range;
 const fl=.84+.27*pulse,wig=.25*Math.sin(time/290+phase),wob=Math.sin(time/225+phase);
 // i, displacement downwind/side/up, three radii, source weight.
 function lobe(i,a,c,h,ra,rc,rh,wt){
  r.centers[i].copy(ventOrigin).addScaledVector(r.axis,1000*a).addScaledVector(r.side,1000*c).addScaledVector(vent,1000*h);
  r.invRadii[i].set(1/ra,1/rc,1/rh);r.weight[i]=wt*r.emission;
 }
 lobe(0,.13*drift,0,.40*fl,.48+.13*drift,.46,.57*fl,.71);
 lobe(1,.58*drift,.075*wob*drift,1.03*fl,.85+.49*drift,.76, .84*fl,.56);
 lobe(2,1.83*drift,.18*wig*drift,1.58*fl,1.18+1.88*drift,1.05,.73*fl,.41);
 lobe(3,5.30*drift,.60*wig*drift,1.61*fl,1.44+4.10*drift,1.26+.40*drift,.48*fl,.23);
 return r;
}
function ashAt(r,p){
 if(!r)return 0;let total=0;
 for(let i=0;i<plumeCount;i++){
  const c=r.centers[i],v=r.invRadii[i],dx=(p.x-c.x)*.001,dy=(p.y-c.y)*.001,dz=(p.z-c.z)*.001;
  const a=(dx*r.axis.x+dy*r.axis.y+dz*r.axis.z)*v.x,b=(dx*r.side.x+dy*r.side.y+dz*r.side.z)*v.y,h=(dx*vent.x+dy*vent.y+dz*vent.z)*v.z;
  const q=Math.max(0,1-a*a-b*b-h*h);total+=r.weight[i]*q*q;
 }
 return total; // coefficients and overlap bounds keep this index below one.
}
const species=[
 // key, optical coefficient at unit concentration (m^-1), linear colour, approximate vertical scale (m).
 ['dust',.00145,.63,.39,.18,610],['blowingSnow',.0021,.77,.86,.95,110],
 ['ash',.00125,.30,.29,.30,1200],['marineAerosol',.00034,.60,.74,.79,38],
 ['surfaceDust',.00069,.57,.395,.238,44]
];
// Wind is ECEF, world position is ECEF, not origin-rebased scene coordinates.
// Existing terrain/meteorological evaluations are supplied by WorldContext; no weather resampling.
export function sampleParticulate(p,time,air,surface,out=createParticulateSample(),world=null,isolatedReads=null){
 clean(out);
 if(!p||!air||air.weatherEnabled===false||!surface||!Number.isFinite(p.x+p.y+p.z))return out;
 const rr=Math.hypot(p.x,p.y,p.z);if(rr<1)return out;
 const ag=surface.aglM??air.aglM;if(!Number.isFinite(ag)||ag < -2)return out;
 const height=Math.max(0,ag),x=p.x/rr,y=p.y/rr,z=p.z/rr;
 const w=air.wind;if(!w||!Number.isFinite(w.x+w.y+w.z))return out;
 const t=Number.isFinite(time)?time:0,vertical=w.x*x+w.y*y+w.z*z;
 const volcano=ashRegionFor(p,t,air,world,out,isolatedReads);out.ashRegion=volcano;
 // A clear observer above the local boundary layer can still see the plume.
 if(ag>=6000)return out;
 const wx=w.x-vertical*x,wy=w.y-vertical*y,wz=w.z-vertical*z,wind=Math.hypot(wx,wy,wz);
 const humid=air.humidityIndex??air.humidity, temp=air.temperatureK;
 const snow=sat(surface.snowCoverage??0),ice=sat(surface.iceCoverage??0);
 const land=surface.isLand===true,sea=surface.isOcean??(surface.isWater===true&&!/inland|lake/i.test(surface.surfaceType??''));
 const rain=Math.max(0,air.liquidMmHr??air.rainRate??0);
 const dry=Number.isFinite(humid)?(1-step(.52,.81,humid))/(1+.35*rain):0;
 // Fields are sparse and compact. At wind below entrainment thresholds, clear stays exactly zero.
 const dune=footprint(dunes,x,y,z,wx,wy,wz,wind,18000,2450,155000);
 const snowSource=land?snow:(surface.isWater===true?ice:0);
 const dustWind=step(5.8,13.6,wind);
 const loftGate=1-step(4400,6000,height);
 // The source is on land but the plume can advect over an adjacent shore.
 // Break a broad sand source into continuous, slowly drifting streamers;
 // wind-aligned contrasts are anchored at the dune rather than the camera.
 let dustStream=1;
 if(dune>0&&wind>1){
  const sx=y*wz-z*wy,sy=z*wx-x*wz,sz=x*wy-y*wx;
  const lateral=((x-dunes.x)*sx+(y-dunes.y)*sy+(z-dunes.z)*sz)*R/wind;
  const along=((x-dunes.x)*wx+(y-dunes.y)*wy+(z-dunes.z)*wz)*R/wind;
  const f=.52*Math.sin(lateral/4200+.4*Math.sin((along-wind*t)/17000+phase))+.38*Math.sin(lateral/1830+(along-wind*t)/41000+1.2);
  dustStream=.66+.34*step(-.6,.45,f);
 }
 out.dust=dune*dustStream*dry*(1-step(.15,.87,snowSource))*dustWind*(.68+.32*fieldPulse(t,phase))*
   Math.exp(-height/(260+48*wind))*loftGate;
 if(land&&dry>0&&dustWind>0&&height<270){
  const lat=Math.abs(y),belt=step(.08,.24,lat)*(1-step(.54,.71,lat));
  // World-space dry patches, separated by genuinely clear medium.
  const patch=step(.18,.70,.52*Math.sin(37*x+21*z+phase)+.38*Math.cos(48*z-24*y-phase));
  out.surfaceDust=dry*(1-step(.15,.87,snow))*dustWind*Math.max(.8*dune,.43*belt*patch)*Math.exp(-height/44)*(1-step(195,270,height));
 }
 if(snowSource>0&&Number.isFinite(temp)&&height<650){
  out.blowingSnow=snowSource*step(4.6,13.4,wind)*(1-step(272.15,275.15,temp))*
    Math.exp(-height/(39+3.3*wind))*(1-step(460,650,height))/(1+.42*rain);
 }
 if(sea&&height<240){out.marineAerosol=step(4.5,17,wind)*(1-ice)**2*Math.exp(-height/(19+1.55*wind))*
  (1-step(170,240,height));}
 const ash=footprint(vent,x,y,z,wx,wy,wz,wind,1050,1780,90000);
 if(ash>0){
  const pulse=fieldPulse(t,1.77+phase),low=.22+.78*step(0,160,height);
  out.ash=ash*pulse*low*Math.exp(-height/1850)*loftGate/(1+.12*rain);
 }
 // Keep suspended/resuspended ash separate: optical rendering integrates the
 // finite plume along the ray, instead of applying its point concentration twice.
 const column=ashAt(volcano,p);out.ashColumn=column;
 const resuspended=out.ash*(1-column);out.ash=resuspended+column;
 let wsum=0,mx=0,scale=0,lScale=0;
 for(const [key,k,r,g,b,h] of species){
  const v=out[key];if(v<=1.e-8){out[key]=0;continue;}const bM=v*k;
  const localV=(key==='ash'?resuspended:v)*k;
  out.localExtinctionPerM+=localV;out.localColor.r+=localV*r;out.localColor.g+=localV*g;out.localColor.b+=localV*b;lScale+=localV*h;
  out.extinctionPerM+=bM;out.color.r+=bM*r;out.color.g+=bM*g;out.color.b+=bM*b;scale+=bM*h;
  wsum+=v;if(bM>mx){mx=bM;out.dominantType=key;}
 }
 // Finite plume uses its own consistent extinction coefficient.
 out.extinctionPerM+=column*(ASH_K-.00125);out.color.r+=column*(ASH_K-.00125)*.30;
 out.color.g+=column*(ASH_K-.00125)*.29;out.color.b+=column*(ASH_K-.00125)*.30;scale+=column*(ASH_K-.00125)*1200;
 if(out.localExtinctionPerM>0){const v=1/out.localExtinctionPerM;out.localColor.r*=v;out.localColor.g*=v;out.localColor.b*=v;out.localScaleHeightM=lScale*v;}
 if(mx>0){const inv=1/out.extinctionPerM;out.scaleHeightM=scale*inv;out.color.r*=inv;out.color.g*=inv;out.color.b*=inv;}
 out.concentration=Math.min(1,wsum);return out;
}
export function particulateVisibilityM(weatherVisibilityM,s){
 const v=Number.isFinite(weatherVisibilityM)?Math.max(1,weatherVisibilityM):Infinity;
 return (s?.extinctionPerM??0)>0?1/(1/v+s.extinctionPerM):v;
}
