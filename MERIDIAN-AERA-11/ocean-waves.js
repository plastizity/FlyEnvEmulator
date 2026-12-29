/* MERIDIAN • shared low-cost game swell. Metres, seconds, fixed world phase;
   no grids, random draws, services, allocations or longitude seams in samples.
   This deliberately tiny field drives CPU boat response AND local GPU water. */
import {seaIceCoverage} from './cryosphere.js';
import {sampleWeatherQuery} from './weather.js';
import {R} from './terrain.js';
import {Vector3 as V} from './vendor/three.module.min.js';
const TAU=2*Math.PI;
function mode(wavelength,period,amplitude,phase,x,y,z){const k=TAU/wavelength/Math.hypot(x,y,z);return Object.freeze({kx:x*k,ky:y*k,kz:z*k,amplitude,omega:TAU/period,phase});}
export const OCEAN_WAVES=Object.freeze([
 mode(46.0,6.3,.34,.78,-.37,.62,.69),
 mode(26.0,4.6,.18,2.24,.72,.56,-.40),
 mode(13.5,3.1,.075,4.61,.56,-.71,.44)
]);
export const OCEAN_WAVE_ENVELOPE=.595; // sum of amplitudes; not a weather prediction
export function oceanWaveGain(depth){const x=Math.max(0,Math.min(1,(depth-1.6)/8.4));return Number.isFinite(x)?x*x*(3-2*x):0;}
const dot=(k,v)=>k.kx*v.x+k.ky*v.y+k.kz*v.z;
const angle=(k,u,t)=> (R*dot(k,u)+k.omega*t+k.phase)%TAU;
// Arc distance to a wavefront's great circle keeps the wavelength almost
// constant around the planet. A chord projection stretched a 25 m wind
// wave to 138 m at the coast. Round off the two poles of each train so
// the phase and its derivative there are finite and continuous.
const ARC=.999;
export function createOceanWaveFrame(){return {phase:new Float64Array(6),kX:new Float64Array(6),kZ:new Float64Array(6),amplitude:new Float64Array(6),chop:new Float64Array(6),omega:new Float64Array(6),count:3};}
// The local horizontal basis (axisX,axisZ) must match the rendering patch.
// Delta from its anchor in metres: h=dot(amplitude,sin(phase+kX*x+kZ*z)).
// Computing the origin phase in JS double avoids metre-scale ECEF floats in shaders.
export function writeOceanWaveFrame(unit,time,axisX,axisZ,out,env=null){
 if(env?.isSeaEnvironment){out.count=6;for(let j=0;j<6;j++){const k=GERSTNER_MODES[j];
  const d=ARC*k.invK*dot(k,unit),gradient=1/Math.sqrt(1-d*d);
  out.phase[j]=(R*Math.asin(d)/(ARC*k.invK)+k.omega*(time+(env.timeOffset||0))+k.phase)%TAU+env.phaseOffset[j];
  out.kX[j]=gradient*dot(k,axisX);out.kZ[j]=gradient*dot(k,axisZ);
  out.amplitude[j]=env.amplitudes[j];out.chop[j]=env.chop[j];out.omega[j]=k.omega;}return out;}
 out.count=3;out.amplitude.fill(0);out.chop.fill(0);for(let j=0;j<3;j++){const k=OCEAN_WAVES[j];out.phase[j]=angle(k,unit,time);out.kX[j]=dot(k,axisX);out.kZ[j]=dot(k,axisZ);out.amplitude[j]=k.amplitude;out.omega[j]=k.omega;}return out;}
// `unit` is a normalized ECEF radial. Gradient measured per metre arc length,
// expressed as an ECEF tangent vector; verticalVelocity is at a FIXED location.
export function sampleOceanWaves(unit,time,out,env=null){
 if(env?.isSeaEnvironment)return evalWorld(unit,time,out,env,null,null,0,0);
 let h=0,gx=0,gy=0,gz=0,v=0;for(let j=0;j<3;j++){
 const k=OCEAN_WAVES[j],a=angle(k,unit,time),sc=k.amplitude*Math.cos(a);h+=k.amplitude*Math.sin(a);gx+=sc*k.kx;gy+=sc*k.ky;gz+=sc*k.kz;v+=sc*k.omega;
 }const r=gx*unit.x+gy*unit.y+gz*unit.z;out.height=h;out.gx=gx-r*unit.x;out.gy=gy-r*unit.y;out.gz=gz-r*unit.z;out.verticalVelocity=v;return out;}
// A tapered waterplane with more buoyancy amidships. This Gaussian has
// the same second moments as a parabolic load across length and beam. Its
// Fourier weights suppress short chop even on the longest display hulls.
const support=(x,z)=>Math.exp(-.1*(x*x+z*z));
// Common spray and hull contact station, forward of the waterline centre.
export const BOW_STATION=.32;
export function sampleHullWaves(unit,time,bow,starboard,length,beam,out,env=null,bowDistance=0){
 if(env?.isSeaEnvironment)return evalWorld(unit,time,out,env,bow,starboard,length,beam,bowDistance);

 let h=0,f=0,df=0,ds=0,bh=0,bf=0,bs=0,bt=0;
 for(let j=0;j<3;j++){const k=OCEAN_WAVES[j],a=angle(k,unit,time),s=Math.sin(a)*k.amplitude,c=Math.cos(a)*k.amplitude;
  const kf=dot(k,bow),ks=dot(k,starboard),w=support(kf*length*.5,ks*beam*.5);
  h+=s;f+=w*s;df+=w*c*kf;ds+=w*c*ks;
  if(bowDistance){
   const phase=a+bowDistance*kf,ac=k.amplitude*Math.cos(phase);
   bh+=k.amplitude*Math.sin(phase);bf+=ac*kf;bs+=ac*ks;bt+=ac*k.omega;
  }
 }
 out.height=h;out.hullHeight=f;out.foreSlope=df;out.sideSlope=ds;
 if(bowDistance){out.bowHeight=bh;out.bowForeSlope=bf;out.bowSideSlope=bs;out.bowVerticalVelocity=out.bowParticleVerticalVelocity=bt;}
 return out;
}


// The six physical trains share deep-water dispersion (omega² = g k).
// Interference then carries groups of crests more slowly than individual
// waves without an extra envelope clock. The legacy three sines stay fixed.
function makeMode(wavelength,quiet,heavy,steepness,phase,x,y,z){
 const period=Math.sqrt(TAU*wavelength/9.81),k=mode(wavelength,period,quiet,phase,x,y,z);
 return Object.freeze({...k,wavelength,period,quiet,heavy,steepness,invK:wavelength/TAU});}
export const GERSTNER_MODES=Object.freeze([
 makeMode(142,.022,1.55,.81,.27,-.52,.85,.08),makeMode(87,.041,1.02,.75,2.48,.38,.66,.65),
 makeMode(47,.060,.53,.72,.81,-.37,.62,.69),makeMode(25,.038,.265,.63,2.75,.72,.56,-.40),
 makeMode(12.5,.010,.108,.55,4.42,.56,-.71,.44),makeMode(6.2,.003,.039,.43,5.97,-.29,.31,-.90)
]);
export const SEA_STATES=Object.freeze(['平静','微风','和风','强风','风暴','极端风暴']);
const sat1=x=>Math.max(0,Math.min(1,x)),smo=(a,b,v)=>{let z=sat1((v-a)/(b-a));return z*z*(3-2*z);};
const bands=[.14,.31,.51,.70,.86],past=[240,75,0];
function levelOf(v){let i=0;while(i<5&&v>=bands[i])i++;return i;}
export function createSeaEnvironment(){return {isSeaEnvironment:true,level:0,name:'平静',strength:.1,
 seaWind:new V(),instantaneousWind:new V(),windSpeed:0,gust:0,storm:0,cloudiness:0,rainRate:0,humidity:0,fetchKm:0,durationProxy:0,
 dominantPeriod:GERSTNER_MODES[0].period,meanPeriod:0,propagationDirection:new V(),dominantDirection:new V(),significantHeight:0,maxHeight:0,maxMapDerivative:0,whitecap:0,
 amplitudes:new Float64Array(6),chop:new Float64Array(6),phaseOffset:new Float64Array(6),timeOffset:0,seed:0,_p:new V(),_s:{wind:new V()},_x:new V(),_z:new V(),_frame:createOceanWaveFrame(),_buf:{},_hist:[0,0,0]};}
// Keep all wind and storm inputs on the same transition when weather is
// switched. Interpolating the vectors lets opposing winds pass through calm.
const historyKeys=['strength','windSpeed','gust','storm','cloudiness','rainRate','fetchKm','durationProxy'];
export function mixSeaHistory(out,from,to,a){
 for(let j=0;j<historyKeys.length;j++){
  const k=historyKeys[j];out[k]=from[k]+a*(to[k]-from[k]);
 }
 out.seaWind.lerpVectors(from.seaWind,to.seaWind,a);
 out.instantaneousWind.lerpVectors(from.instantaneousWind,to.instantaneousWind,a);
 // Light traverses the present fog bank, independently of the swell.
 out.humidity=to.humidity;
 out.seed=to.seed;
 return out;
}
// Effective fetch and duration are GAME proxies: local coherent moisture/wind
// history at t-240s, t-75s, t, not a measured basin length or a forecast.
// Stock reads never publish a historical or final shader clock. Unknown providers
// keep their original sample receiver and order. No camera position in this packet.
// Shared low-frequency packet; the optics chart needs regional strength/wind,
// not a full Gerstner coefficient evaluation for each of its nodes.
export function sampleSeaHistory(weather,enabled,pos,worldT,out=createSeaEnvironment()){
 const t=Number.isFinite(worldT)?worldT:0,sea=out._p.copy(pos).setLength(R+10),seed=weather?.seed??0;
 if(enabled&&weather){let wind=0,gust=0,storm=0,cloud=0;out.seaWind.set(0,0,0);
  for(let i=0;i<3;i++){const s=sampleWeatherQuery(weather,sea,t-past[i],out._s),wt=i===0?.25:i===1?.37:.38;
   const v=s.wind,radial=v.dot(sea)/sea.lengthSq();const x=v.x-radial*sea.x,y=v.y-radial*sea.y,z=v.z-radial*sea.z,speed=Math.hypot(x,y,z);
   wind+=wt*speed;gust+=wt*(s.gust||0);storm+=wt*(s.extreme||0);cloud+=wt*(s.cloudiness||0);out.seaWind.x+=wt*x;out.seaWind.y+=wt*y;out.seaWind.z+=wt*z;
   // The current horizontal wind (m/s) and precipitation (mm/h) share
   // the exact sample used for the newest part of the sea history.
   if(i===2){out.instantaneousWind.set(x,y,z);out.humidity=s.humidity||0;out.rainRate=Math.max(0,s.rainRate||0);}
   out._hist[i]=smo(2,14,speed)*.62+.38*(s.storm||0);}
  out.windSpeed=wind;out.gust=gust;out.storm=storm;out.cloudiness=cloud;
  // Near cancellation there is no preferred direction to normalize.
  out.seaWind.divideScalar(Math.max(1,out.seaWind.length()));
  const sustained=.40*out._hist[0]+.40*out._hist[1]+.2*out._hist[2];
  out.fetchKm=7+72*sustained+31*cloud;out.durationProxy=sustained;
  out.strength=sat1(Math.max(.035+.54*smo(.6,17,wind)+.15*cloud+.13*storm+.095*sustained+.055*smo(2,19,gust),.035+.94*smo(.16,.99,storm)));
 }else{out.windSpeed=5;out.gust=out.storm=out.cloudiness=out.humidity=out.rainRate=0;out.durationProxy=.26;out.fetchKm=22;out.strength=.35;out.seaWind.set(0,0,0);out.instantaneousWind.set(0,0,0);}
 out.seed=seed;return out;
}
export function sampleSeaEnvironment(weather,enabled,pos,worldT,out=createSeaEnvironment()){
 sampleSeaHistory(weather,enabled,pos,worldT,out);
 return configureSea(out,out._p,out.seed);
}
export function configureSea(out,radial,seed=0){
 const s=sat1(out.strength),unit=out._z.copy(radial).normalize(),wn=out.seaWind;
 const ice=seaIceCoverage(unit.y),open=1-ice;out.iceCoverage=ice;out.openWaterFraction=open;out.dominantDirection.set(0,0,0);
 out.seed=seed;out.level=levelOf(s);out.name=SEA_STATES[out.level];out.whitecap=smo(.28,.99,s)*open;
 const now=out.instantaneousWind,drive=1/Math.sqrt(9+now.lengthSq()),wr=wn.dot(unit),nr=now.dot(unit);
 const squall=.55*sat1(out.storm)+.45*smo(1,12,out.gust);
 let windSea=0,directed=0;
 for(let j=0;j<6;j++){
  const m=GERSTNER_MODES[j],kn=dot(m,unit),align=(kn*wr-dot(m,wn))*m.invK;
  // Fetch builds the long swell slowly. Wind and cloud history set the
  // energy in each band before the short wind sea spreads directionally.
  const growth=j===0?.045*s+.955*s*s*s:j===1?.20*s+.80*s*s:j===2?.52*s+.48*s*s:.64*s+.36*s*s;
  let A=(m.quiet+(m.heavy-m.quiet)*growth)*(1+(j<2?.055:.23)*align)*open;
  if(j>=3){
   // Weight the shortest ripples towards the latest gust. Transfer energy
   // between fixed world trains so a veering wind never drags a crest.
   const d=ARC*m.invK*kn,recent=.30+.24*(j-3);
   const along=(align*(1-recent)+recent*(kn*nr-dot(m,now))*m.invK*drive)/Math.sqrt(1-d*d);
   windSea+=A*A;
   A*=1+(.40+.14*s+.18*squall)*along;
   directed+=A*A;
  }
  out.amplitudes[j]=A;
 }
 const spread=directed>0?Math.sqrt(windSea/directed):0;
 let sum2=0,freqEnergy=0,max=0,der=0,peak=0,dom=0;out.propagationDirection.set(0,0,0);
 for(let j=0;j<6;j++){const m=GERSTNER_MODES[j],kn=dot(m,unit),x=(m.kx-kn*unit.x)*m.invK,y=(m.ky-kn*unit.y)*m.invK,z=(m.kz-kn*unit.z)*m.invK;
  const A=out.amplitudes[j]*(j>=3?spread:1),k=1/m.invK,Q=m.steepness*(.72+.28*s);
  out.amplitudes[j]=A;out.chop[j]=Q*A*m.invK;sum2+=A*A;freqEnergy+=A*A/m.period;max+=A;der+=out.chop[j]*k*k;
  const dnorm=Math.hypot(x,y,z);if(dnorm>1e-5){const a=A*A/dnorm;out.propagationDirection.x-=a*x;out.propagationDirection.y-=a*y;out.propagationDirection.z-=a*z;}
  if(A>peak){dom=j;peak=A;out.dominantDirection.set(-x,-y,-z).normalize();}
  let r=(seed^(Math.imul(j+1,0x45d9f3b)))>>>0;r=Math.imul(r^(r>>>16),0x7feb352d);r=Math.imul(r^(r>>>15),0x846ca68b);out.phaseOffset[j]=TAU*((r^(r>>>16))>>>0)/4294967296;
 }
 out.dominantPeriod=sum2>0?GERSTNER_MODES[dom].period:0;out.meanPeriod=freqEnergy>0?sum2/freqEnergy:0;out.propagationDirection.normalize();out.maxHeight=max;out.significantHeight=4*Math.sqrt(.5*sum2);out.maxMapDerivative=der;return out;
}
// Bounded symmetric 2×2 Newton inverse of the horizontal Gerstner map.
// q ↦ (x,z)=q+Σ chop_j K_j cos(K_j·q+phase_j); height=Σ A_j sin(θ).
// With sum(chop*k²)<.4, no folding is possible. The fixed spatial grid uses
// the Eulerian graph of this parametric surface: vertices need not slide
// across the shoreline, while the actual crest and pressure/height sample agree.
export function evaluateOceanFrame(frame,x,z,out={},w=null){
 const count=frame.count,amp=frame.amplitude,C=frame.chop,K=frame.kX,L=frame.kZ,P=frame.phase,W=frame.omega;
 let qx=x,qz=z,s0=0,s1=0,j00=1,j01=0,j11=1,h=0,hx=0,hz=0,hvx=0,hvz=0,ht=0,fh=0,fx=0,fz=0,det=1;
 for(let it=0;it<3;it++){
  s0=qx-x;s1=qz-z;j00=1;j01=0;j11=1;
  for(let i=0;i<count;i++){const th=P[i]+K[i]*qx+L[i]*qz,s=Math.sin(th),c=Math.cos(th),v=C[i]*s,ak=amp[i]*c;
   s0+=C[i]*c*K[i];s1+=C[i]*c*L[i];j00-=v*K[i]*K[i];j01-=v*K[i]*L[i];j11-=v*L[i]*L[i];
   if(it===2){h+=amp[i]*s;hx+=ak*K[i];hz+=ak*L[i];hvx-=v*W[i]*K[i];hvz-=v*W[i]*L[i];ht+=ak*W[i];if(w){fh+=w[i]*amp[i]*s;fx+=w[i]*ak*K[i];fz+=w[i]*ak*L[i];}}
  }
  det=j00*j11-j01*j01;if(it!==2){qx-=(j11*s0-j01*s1)/det;qz-=(j00*s1-j01*s0)/det;}
 }
 out.height=h;out.slopeX=(j11*hx-j01*hz)/det;out.slopeZ=(j00*hz-j01*hx)/det;
 out.horizontalVelocityX=hvx;out.horizontalVelocityZ=hvz;out.verticalVelocity=ht-out.slopeX*hvx-out.slopeZ*hvz;out.particleVerticalVelocity=ht;out.mapResidualM=Math.hypot(s0,s1);out.det=det;
 if(w){out.hullHeight=fh;out.hullSlopeX=(j11*fx-j01*fz)/det;out.hullSlopeZ=(j00*fz-j01*fx)/det;}return out;
}
function evalWorld(u,t,out,env,bow,star,length,beam,bowDistance=0){
 const x=env._x,z=env._z;x.set(u.z,0,-u.x);if(x.lengthSq()<1e-12)x.set(0,0,1);x.normalize();z.crossVectors(x,u).normalize();
 const fr=writeOceanWaveFrame(u,t,x,z,env._frame,env);
 let weights=null,bx=0,bz=0,sx=0,sz=0;
 if(bow){weights=env._hw??(env._hw=new Float64Array(6));bx=bow.dot(x);bz=bow.dot(z);sx=star.dot(x);sz=star.dot(z);
 for(let i=0;i<6;i++){const f=(fr.kX[i]*bx+fr.kZ[i]*bz)*length*.5,b=(fr.kX[i]*sx+fr.kZ[i]*sz)*beam*.5;weights[i]=support(f,b);}}
 const e=evaluateOceanFrame(fr,0,0,env._buf,weights);out.height=e.height;out.verticalVelocity=e.verticalVelocity;
 out.gx=x.x*e.slopeX+z.x*e.slopeZ;out.gy=x.y*e.slopeX+z.y*e.slopeZ;out.gz=x.z*e.slopeX+z.z*e.slopeZ;
 const inv=1/Math.hypot(u.x-out.gx,u.y-out.gy,u.z-out.gz);out.normalX=(u.x-out.gx)*inv;out.normalY=(u.y-out.gy)*inv;out.normalZ=(u.z-out.gz)*inv;
 out.velocityX=x.x*e.horizontalVelocityX+z.x*e.horizontalVelocityZ+u.x*e.particleVerticalVelocity;out.velocityY=x.y*e.horizontalVelocityX+z.y*e.horizontalVelocityZ+u.y*e.particleVerticalVelocity;out.velocityZ=x.z*e.horizontalVelocityX+z.z*e.horizontalVelocityZ+u.z*e.particleVerticalVelocity;
 if(bow){out.hullHeight=e.hullHeight;out.foreSlope=e.hullSlopeX*bx+e.hullSlopeZ*bz;out.sideSlope=e.hullSlopeX*sx+e.hullSlopeZ*sz;}
 if(bowDistance){
  // The local crest at the spray root can be well ahead of the filtered
  // support. Reuse the exact frame and inverse used by the water mesh.
  evaluateOceanFrame(fr,bowDistance*bx,bowDistance*bz,e);
  out.bowHeight=e.height;out.bowVerticalVelocity=e.verticalVelocity;
  out.bowParticleVerticalVelocity=e.particleVerticalVelocity;
  out.bowForeSlope=e.slopeX*bx+e.slopeZ*bz;out.bowSideSlope=e.slopeX*sx+e.slopeZ*sz;
 }
 return out;
}
