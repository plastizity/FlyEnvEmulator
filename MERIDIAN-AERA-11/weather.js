// Meridian • offline synthetic weather. ECEF metres/seconds, +Y north, R=6371 km.
// Sample a smooth, advecting scalar field on the unit sphere: no lat/lon noise
// seam, forecast service, tiled textures or per-pixel global noise loops.
import * as T from './vendor/three.module.min.js';
import {deckMacroWaves,deckRegimeAt,deckLowHeight,deckLowMask,deckMidMask,deckCellDensity} from './cloud-deck-regimes.js';
import {temperatureK,precipitationPhase} from './cryosphere.js';
const R=6371000, TAU=2*Math.PI, D=Math.PI/180;
const clamp=x=>Math.max(0,Math.min(1,x));
const smooth=(a,b,x)=>{x=clamp((x-a)/(b-a));return x*x*(3-2*x);};
const lerp=(a,b,t)=>a+(b-a)*t;
// Shared *existence* gate. Unlike lowering opacity, dry sectors genuinely
// contribute zero cloud pixels, cloud shadow and cloud-immersion extinction.
export const cloudPresence=h=>smooth(.32,.68,h);
export const CLOUD_PRESENCE_GLSL='float meridianCloudPresence(float h){return smoothstep(.32,.68,h);}';
export const CLOUD_ADVECTION_GLSL=`
#ifndef MERIDIAN_CLOUD_ADVECTION
#define MERIDIAN_CLOUD_ADVECTION
vec3 meridianAdvect(vec3 n,vec4 q){return n+2.*cross(q.xyz,cross(q.xyz,n)+q.w*n);}
#endif
`;
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
function seed32(v){
  if(v===undefined)return (Date.now()^(Math.random()*4294967296))>>>0;
  if(typeof v==='number'&&Number.isFinite(v))return v>>>0;
  let n=0x811c9dc5;for(const ch of String(v)){n=Math.imul(n^ch.charCodeAt(0),0x01000193);}return n>>>0;
}
function random32(a){const next=()=>{a=(a+0x6D2B79F5)>>>0;let n=Math.imul(a^a>>>15,1|a);n^=n+Math.imul(n^n>>>7,61|n);return ((n^n>>>14)>>>0)/4294967296;};next.currentSeed=()=>a;return next;}
function unitRandom(rng){const y=rng()*2-1,b=rng()*TAU,k=Math.sqrt(Math.max(0,1-y*y));return V(k*Math.cos(b),y,k*Math.sin(b));}
const lat=30.87*D,lon=17.30*D,hd=135*D;
const home=V(Math.cos(lat)*Math.cos(lon),Math.sin(lat),-Math.cos(lat)*Math.sin(lon));
const east=V(-Math.sin(lon),0,-Math.cos(lon)),north=V().crossVectors(home,east);
const fwd=north.clone().multiplyScalar(Math.cos(hd)).addScaledVector(east,Math.sin(hd)).multiplyScalar(R/1000);
const right=east.clone().multiplyScalar(Math.cos(hd)).addScaledVector(north,-Math.sin(hd)).multiplyScalar(R/1000);
const dot=(v,x,y,z)=>v.x*x+v.y*y+v.z*z;
// Ground inversion at the sampled point. A submerged receiver uses the
// water surface above it even when atmospheric rendering is suspended.
export function inversionFog(axes,phase,x,y,z,h,agl){
 if(agl>=520||h<=.40||h>=.82)return 0;
 const bank=.57+.28*Math.sin(dot(axes[1],x,y,z)*3.1+phase.z)
   +.22*Math.sin(dot(axes[3],x,y,z)*1.8+phase.x);
 return (1-smooth(75,520,agl))*smooth(.40,.61,h)*(1-smooth(.64,.82,h))*smooth(.42,.75,bank);
}
const makeState=()=>({label:'晴朗',cloudiness:0,precipitation:0,storm:0,visibility:140000,wind:V(),haze:0,humidity:0,
 extreme:0,gust:0,verticalWind:0,rainRate:0,rainBand:0,cloudPresence:0});
function latticeValue(x,y,z,seed){
 let k=(Math.imul(x,0x1b873593)^Math.imul(y,0x85ebca77)^Math.imul(z,0xc2b2ae3d)^seed)>>>0;
 k=Math.imul(k^(k>>>16),0x7feb352d);k=Math.imul(k^(k>>>15),0x846ca68b);return ((k^(k>>>16))>>>0)/4294967295;
}
// Continuous seeded 3D value field in an advecting ECEF coordinate frame.
// No longitude seam, polar singularity, per-frame random number, or cell cache.
function weatherNoise(x,y,z,seed){
 const ix=Math.floor(x),iy=Math.floor(y),iz=Math.floor(z);
 x-=ix;y-=iy;z-=iz;x=x*x*(3-2*x);y=y*y*(3-2*y);z=z*z*(3-2*z);
 return lerp(lerp(lerp(latticeValue(ix,iy,iz,seed),latticeValue(ix+1,iy,iz,seed),x),lerp(latticeValue(ix,iy+1,iz,seed),latticeValue(ix+1,iy+1,iz,seed),x),y),
             lerp(lerp(latticeValue(ix,iy,iz+1,seed),latticeValue(ix+1,iy,iz+1,seed),x),lerp(latticeValue(ix,iy+1,iz+1,seed),latticeValue(ix+1,iy+1,iz+1,seed),x),y),z);
}
const WAVE_RATE=[1.15e-5,-2.4e-5,3.9e-5,-5.6e-5];
// Low-frequency global fronts are cheap at cloud-shell vertices, and a compact
// hero front is evaluated per fragment only in the departure cap. No texture
// lookup or pass is added to the cloud shell. CPU/GPU share phases/axes/cells.
const globeShader=`
uniform vec3 wxAxis[4];
uniform vec4 wxPhase;
varying float vWxFront;
float wxGlobal(vec3 n){
 float a=sin(dot(n,wxAxis[0])+wxPhase.x);
 float b=sin(dot(n,wxAxis[1])+wxPhase.y+.66*a);
 float c=sin(dot(n,wxAxis[2])+wxPhase.z+.72*b);
 float d=sin(dot(n,wxAxis[3])+wxPhase.w+.55*a+.31*c);
 return clamp(.50+.32*a+.23*b+.15*c+.085*d,0.,1.);
}`;
export const cloudLocalHumidityGLSL=`
uniform vec3 wxHome, wxFwd, wxRight;uniform vec4 wxCells[3];uniform vec2 wxDrift;
float wxCell(vec2 p,vec4 cell){
 vec2 q=(p-cell.xy)*cell.zw;return 1.-smoothstep(.035,1.,dot(q,q));
}
float meridianRegionalHumidity(vec3 n,float h){
 if(dot(n,wxHome)>.99990){
   vec2 km=vec2(dot(n-wxHome,wxFwd),dot(n-wxHome,wxRight));
   h=mix(h,.25+.06*h,1.-smoothstep(18.,55.,length(km)));
   km-=wxDrift;
   h=mix(h,.85,wxCell(km,wxCells[0]));
   h=mix(h,1.,wxCell(km,wxCells[1]));
   h=mix(h,.83,wxCell(km,wxCells[2]));
 }
 return h;
}`;

const coastalShader='uniform float wxOn; varying float vWxFront;\n'+cloudLocalHumidityGLSL
  +'\nfloat wxHumidity(vec3 n){return meridianRegionalHumidity(n,vWxFront);}';
// One seed/cell implementation; low-deck fragments interpolate only the smooth
// global background, then resolve narrow departure cells exactly at the fragment.
export const cloudHumidityGLSL=globeShader.replace('varying float vWxFront;','')+'\n'+cloudLocalHumidityGLSL
  +'\nfloat wxHumidity(vec3 n){return meridianRegionalHumidity(n,wxGlobal(n));}';

// Bilinear repeat on the actual baked cloud tile (GL normalized texel centres).
// Sampling is CPU-only, on one camera point near a deck, never per terrain tile.
// The shell projection and offsets deliberately match the low / middle materials.
function cloudTexel(im,u,v,out){
 const w=im.width,h=im.height,d=im.data;
 const x=(u-Math.floor(u))*w-.5,y=(v-Math.floor(v))*h-.5,ix=Math.floor(x),iy=Math.floor(y),
  fx=x-ix,fy=y-iy,x0=(ix+w)%w,x1=(x0+1)%w,y0=(iy+h)%h,y1=(y0+1)%h,
  a=4*(y0*w+x0),b=4*(y0*w+x1),c=4*(y1*w+x0),e=4*(y1*w+x1);
 for(let k=0;k<3;k++)out[k]=lerp(lerp(d[a+k],d[b+k],fx),lerp(d[c+k],d[e+k],fx),fy)/255;
}
function cloudField(im,x,y,z,f,q,low,out,tmp,phase,work){
 // Backtrace all three projections in a SINGLE rotated world space. Rotating
 // independently scrolled XY/YZ/ZX UVs cannot represent a physical wind field.
 const ax=q.x,ay=q.y,az=q.z,w=q.w,tx=2*(ay*z-az*y),ty=2*(az*x-ax*z),tz=2*(ax*y-ay*x);
 x+=w*tx+ay*tz-az*ty;y+=w*ty+az*tx-ax*tz;z+=w*tz+ax*ty-ay*tx;
 const qx=x*x*x*x,qy=y*y*y*y,qz=z*z*z*z,den=1/(qx+qy+qz||1),
  wave=low?deckMacroWaves(x,y,z,0,phase,work):null;
 const wx=low?.0595*wave.x+.0323*wave.z:0,wy=low?-.0442*wave.y+.0357*wave.x:0,wz=low?.051*wave.z-.0323*wave.y:0;
 cloudTexel(im,y*f+wy+(low?.37:.13),z*f+wz+(low?.49:.64),tmp);
 for(let j=0;j<3;j++)out[j]=tmp[j]*qx;
 cloudTexel(im,z*f+wz+(low?.18:.76),x*f+wx+(low?.73:.24),tmp);
 for(let j=0;j<3;j++)out[j]+=tmp[j]*qy;
 cloudTexel(im,x*f+wx+(low?.91:.34),y*f+wy+(low?.13:.81),tmp);
 for(let j=0;j<3;j++)out[j]=(out[j]+tmp[j]*qz)*den;
}
// CPU companion to meridianMidColumn (visuals.js). Samples the *actual* packed
// mip-0 bytes with GL texel centres; both wind rotation and warped UVs are shared.
// Bounds returned in metres MSL, not a global slab centred on 4900 m.
export function middleDeckBounds(im,x,y,z,q,out={},rgb=new Float64Array(3),reg=null){
 const ax=q.x,ay=q.y,az=q.z,w=q.w,tx=2*(ay*z-az*y),ty=2*(az*x-ax*z),tz=2*(ax*y-ay*x);
 x+=w*tx+ay*tz-az*ty;y+=w*ty+az*tx-ax*tz;z+=w*tz+ax*ty-ay*tx;
 const kx=x*x*x*x,ky=y*y*y*y,kz=z*z*z*z,k=1/Math.max(.001,kx+ky+kz);
 const jx=.063*Math.sin(42*x+33*z),jy=.048*Math.sin(59*y-25*x);
 cloudTexel(im,235*y+jx+.37,235*z+jy+.59,rgb);
 let red=kx*rgb[0],green=kx*rgb[1],blue=kx*rgb[2];
 cloudTexel(im,235*z+jx+.18,235*x+jy+.75,rgb);
 red+=ky*rgb[0];green+=ky*rgb[1];blue+=ky*rgb[2];
 cloudTexel(im,235*x+jx+.81,235*y+jy+.29,rgb);
 red=(red+kz*rgb[0])*k;green=(green+kz*rgb[1])*k;blue=(blue+kz*rgb[2])*k;
 const cell=smooth(.30,.71,.58*red+.29*green+.13*blue);
 const bank=clamp(.5+.26*Math.sin(61*x-42*y+91*z+.7*Math.sin(57*x))+.17*Math.sin(132*y+64*z)+.07*(green-.5));
 const shoulder=135*(bank-.5);
 out.baseM=4900+shoulder-80-(95+100*bank)*cell;
 out.topM=4900+shoulder+95+(350+325*bank)*cell;
 if(reg){const front=smooth(.63,.95,reg.z),broad=clamp(reg.y+reg.z);
  out.baseM=lerp(lerp(out.baseM,4630+shoulder*.42-235*(cell-.5),broad),1340+90*bank,front);
  out.topM=lerp(lerp(out.topM,5295+shoulder*.62+310*(cell-.5),broad),5630+160*bank+255*(cell-.5),front);}
 return out;
}
const nativeWeatherOwners=new WeakSet();
const numericalSample=Symbol('prepared weather sample');
export class WeatherSystem{
 constructor(seed){
  if(new.target===WeatherSystem)nativeWeatherOwners.add(this);
  this.seed=seed32(seed);this.current=makeState();
  const rng=random32(this.seed);
  this.axes=[7.6,13.9,24.1,38.5].map(k=>unitRandom(rng).multiplyScalar(k));
  this.phases=Array.from({length:4},()=>rng()*TAU);this._phase=new T.Vector4(...this.phases);
  this._drift=new T.Vector2();this._initializedAt=NaN;
  this._northWind=unitRandom(rng);this._crossWind=unitRandom(rng);
  const sign=rng()<.5?1:-1;
  // Mix a rain shower into the departure route 10–15 km ahead, then give the
  // player an optional compact storm beyond it. New seeds change every layout.
  this.cells=[new T.Vector4(10+5*rng(),(rng()-.5)*3.0,1/(5.3+4*rng()),1/(4.3+5.2*rng())),
              new T.Vector4(23+8*rng(),sign*(2.5+3*rng()),1/(7.0+7.6*rng()),1/(5.0+5.1*rng())),
              new T.Vector4(-9-9*rng(),-sign*(5+8*rng()),1/(5.5+5.2*rng()),1/(4.5+4.5*rng()))];
  // Independent subseed: new meteorology never shifts legacy rain vertices
  // or the three recognisable, optional departure-route anchors.
  const sr=random32(this.seed^0x6973c4ef),aa=unitRandom(sr),aux=unitRandom(sr);
  if(Math.abs(aa.dot(aux))>.96)aux.set(Math.abs(aa.y)<.8?0:1,Math.abs(aa.y)<.8?1:0,0);
  const bb=V().crossVectors(aa,aux).normalize(),cc=V().crossVectors(aa,bb).normalize();
  const shortKm=9+18*sr(),longKm=35+70*sr(),thirdKm=22+34*sr(),cellWobble=.09+.10*sr();
  this.layout=Object.freeze({rainBandCrossKm:shortKm,rainBandAlongKm:longKm,thirdKm,cellWobble,
    gustPeriod:11+10*sr(),cellPulsePeriod:31+14*sr()});
  this._bandA=aa.multiplyScalar(6371/longKm);this._bandB=bb.multiplyScalar(6371/shortKm);this._bandC=cc.multiplyScalar(6371/thirdKm);
  this.steeringAxis=unitRandom(sr);
  // A separate deterministic stream preserves every old synoptic phase, rain
  // cluster and low-level trajectory. Rotate the transport axes rather than UVs:
  // a layer remains a well-defined, invertible flow everywhere on the globe.
  const shearR=random32(this.seed^0x741f4a27),tilt=unitRandom(shearR);
  tilt.addScaledVector(this.steeringAxis,-tilt.dot(this.steeringAxis));
  if(tilt.lengthSq()<1.e-10){tilt.set(Math.abs(this.steeringAxis.x)<.8?1:0,Math.abs(this.steeringAxis.x)<.8?0:1,0);tilt.addScaledVector(this.steeringAxis,-tilt.dot(this.steeringAxis));}
  tilt.normalize();
  const midTurn=(8+7*shearR())*D,highTurn=(22+12*shearR())*D;
  const tiltAxis=ang=>this.steeringAxis.clone().multiplyScalar(Math.cos(ang)).addScaledVector(tilt,Math.sin(ang)).normalize();
  this._middleAxis=tiltAxis(midTurn);this._upperAxis=tiltAxis(highTurn);this._shearTmp=V();
  this.layerWind=Object.freeze({low:4.5+6.5*sr(),middle:10+9.5*sr(),high:18+14*sr()});
  this._rotQ=new T.Quaternion();this._steerTmp=V();
  this._qLow={value:new T.Vector4(0,0,0,1)};this._qMid={value:new T.Vector4(0,0,0,1)};this._qHigh={value:new T.Vector4(0,0,0,1)};
  const shore=this.steeringWindAt(home,1550,this._steerTmp);this._driftF=shore.dot(fwd)/(R/1000);this._driftR=shore.dot(right)/(R/1000);
  this._bandSeed=this.seed^0x5b368fa1;this._bandBias=[sr()*37,sr()*37,sr()*37];
  this._cellCore=0;this._cellOutF=0;this._cellOutR=0;
  this._bright={value:0};this._brightDir={value:V()};this._brightPhase=sr()*this.layout.cellPulsePeriod;
  this._surfaceUnit=V();this._groundSampler=null;
  // Data-only borrowing contract for rendering; this owner never allocates or
  // mutates a mesh, shader, texture or camera. The rain stream begins at the
  // same deterministic generator state as the previous combined constructor.
  this.renderField=Object.freeze({axes:this.axes,phase:this._phase,drift:this._drift,cells:this.cells,
    qLow:this._qLow,qMid:this._qMid,qHigh:this._qHigh,upperAxis:this._upperAxis,
    bright:this._bright,brightDir:this._brightDir,precipitationSeed:rng.currentSeed(),
    publish:t=>this._setTime(t),synoptic:(x,y,z)=>this._syn(x,y,z),groundSampler:()=>this._groundSampler});

 }
 // Inject the production terrain sampler to avoid a circular weather/shader import.
 setSurfaceSampler(elevationAtUnit){this._groundSampler=typeof elevationAtUnit==='function'?elevationAtUnit:null;this.cloudTerrainRevision=(this.cloudTerrainRevision||0)+1;return this;}
 // Optional local terrain cue for existing wet cloud columns. Two neighbours
 // along the actual steering wind estimate a directional slope, *not* a global
 // uplift/deposition model. All positions belong to the world, not the camera.
 cloudTerrainAt(unit,wind,out={}){
  out.elevationM=out.windwardLiftIndex=0;if(!this._groundSampler)return out;
  const h=this._groundSampler(unit);if(!Number.isFinite(h))return out;
  out.elevationM=Math.max(0,h);
  const speed=Math.hypot(wind.x,wind.y,wind.z);
  if(h<220||speed<1)return out;
  const q=this._surfaceUnit,ds=2200,step=ds/(R*speed);
  const a=this._groundSampler(q.copy(unit).addScaledVector(wind,-step).normalize());
  const b=this._groundSampler(q.copy(unit).addScaledVector(wind, step).normalize());
  if(Number.isFinite(a)&&Number.isFinite(b))out.windwardLiftIndex=smooth(.012,.13,(b-a)/(2*ds))*smooth(220,1150,h)*smooth(1.,9.,speed);
  return out;
 }
 _steerSpeed(alt){
  const v=this.layerWind;return lerp(lerp(v.low,v.middle,smooth(1550,4900,alt)),v.high,smooth(4900,10050,alt));
 }
 // Shared, C1 vertical directional shear. Unit rotation axes, not Euler angles
 // or compass bearings: no wrap seam or arbitrary direction at a geographic pole.
 // Returning cached immutable axes on plateaus avoids allocation and unnecessary
 // normalisation. A caller only reads the returned axis until the next lookup.
 _steerAxis(alt,tmp=this._shearTmp){
  if(alt<=1550)return this.steeringAxis;if(alt>=10050)return this._upperAxis;
  if(alt===4900)return this._middleAxis;
  const lo=alt<4900;return tmp.copy(lo?this.steeringAxis:this._middleAxis)
   .lerp(lo?this._middleAxis:this._upperAxis,lo?smooth(1550,4900,alt):smooth(4900,10050,alt)).normalize();
 }
 // World-space metrical mean transport. Gusts and vertical motions affect
 // local air/rain; persistent cloud systems follow this slower steering wind.
 steeringWindAt(normal,alt=1550,out=new T.Vector3()){
  return out.crossVectors(this._steerAxis(alt),normal).multiplyScalar(this._steerSpeed(alt)*(1-smooth(14500,80000,alt)));
 }
 advectNormal(normal,time=0,alt=1550,out=new T.Vector3(),inverse=false){
  const h=(inverse?-1:1)*(Number.isFinite(time)?time:0)*this._steerSpeed(alt)*(1-smooth(14500,80000,alt))/(R+Math.max(0,alt));
  this._rotQ.setFromAxisAngle(this._steerAxis(alt),h%TAU);return out.copy(normal).applyQuaternion(this._rotQ);
 }
 _transportUniform(u,speed,height,t){const h=(-.5*t*speed*(1-smooth(14500,80000,height))/(R+height))%TAU,k=Math.sin(h),a=this._steerAxis(height);u.value.set(a.x*k,a.y*k,a.z*k,Math.cos(h));}
 _writeSynopticFrame(t,phase,drift){
  // Reduce periodic phase on CPU (Float64) before crossing the Float32 GL boundary.
  const p=this.phases;phase.set((p[0]+t*WAVE_RATE[0])%TAU,(p[1]+t*WAVE_RATE[1])%TAU,(p[2]+t*WAVE_RATE[2])%TAU,(p[3]+t*WAVE_RATE[3])%TAU);
  // The optional coastal encounter is a regenerating front, not an
  // indefinitely transported hurricane: drift with its steering wind initially,
  // then keep the source inside this bounded coastal corridor.
  const tr=1280*Math.tanh(t/1280)/1000;
  drift.set(tr*this._driftF+.44*(Math.sin(p[0]+t/1600)-Math.sin(p[0])),tr*this._driftR+.38*(Math.sin(p[1]+t/1800)-Math.sin(p[1])));
 }
 _setTime(t){
  t=Number.isFinite(t)?t:0;if(this._initializedAt===t)return;this._initializedAt=t;
  this._writeSynopticFrame(t,this._phase,this._drift);
  this._transportUniform(this._qLow,this.layerWind.low,1550,t);this._transportUniform(this._qMid,this.layerWind.middle,4900,t);
  this._transportUniform(this._qHigh,this.layerWind.high,10050,t);
  // A rare, gentle within-cloud light bloom at the seeded coastal cell. No
  // fullscreen flash/light/pass: only existing cloud fragments within 11 km
  // of the column and at least 3 km away may be tinted.
  const cycle=this.layout.cellPulsePeriod,tt=((t+this._brightPhase)%cycle+cycle)%cycle;
  this._bright.value=smooth(.1,1.15,tt)*(1-smooth(1.27,3.8,tt));
  if(this._bright.value>0){
   const a=(this.cells[1].x+this._drift.x)*1000/R,b=(this.cells[1].y+this._drift.y)*1000/R;
   this._brightDir.value.copy(home).multiplyScalar(Math.sqrt(Math.max(0,1-a*a-b*b))).addScaledVector(fwd,a*1000/R).addScaledVector(right,b*1000/R).normalize();
  }
 }
 _syn(x,y,z,p=this._phase){const a=this.axes;
  const s=Math.sin(dot(a[0],x,y,z)+p.x),b=Math.sin(dot(a[1],x,y,z)+p.y+.66*s),c=Math.sin(dot(a[2],x,y,z)+p.z+.72*b),d=Math.sin(dot(a[3],x,y,z)+p.w+.55*s+.31*c);
  return clamp(.50+.32*s+.23*b+.15*c+.085*d);
 }
 _coast(x,y,z,h,drift=this._drift,state=this){
  state._cellCore=state._cellOutF=state._cellOutR=0;
  if(dot(home,x,y,z)<=.99990)return h;
  const dx=x-home.x,dy=y-home.y,dz=z-home.z;
  let f=dot(fwd,dx,dy,dz),r=dot(right,dx,dy,dz);
  h=lerp(h,.25+.06*h,1-smooth(18,55,Math.hypot(f,r)));f-=drift.x;r-=drift.y;
  for(let i=0;i<3;i++){
   const c=this.cells[i],xx=(f-c.x)*c.z,yy=(r-c.y)*c.w;
   const d2=xx*xx+yy*yy;
   h=lerp(h,i===0?.85:i===1?1:.83,1-smooth(.035,1,d2));
   if(i===1&&d2<1.8){
    state._cellCore=1-smooth(.055,1.18,d2);
    // Outward flow grows from zero at the centre, peaks at the gust front and
    // dissipates smoothly. No division by distance at the storm centre.
    const envelope=(1-smooth(.35,1.8,d2))/Math.sqrt(.12+d2);
    state._cellOutF=xx*envelope;state._cellOutR=yy*envelope;
   }
  }
  return h;
 }
 sample(pos,time=0,out){
  out=out||makeState();if(!out.wind)out.wind=V();this._setTime(time);
  return this[numericalSample](pos,time,out,this,this);
 }
 // One arithmetic kernel. Render/legacy callers publish via sample(); independent
 // queries supply detached time-dependent inputs and positional workspace.
 [numericalSample](pos,time,out,frame,work){
  const l=Math.hypot(pos.x,pos.y,pos.z),inv=l>0?1/l:0;
  const x=l>0?pos.x*inv:1,y=pos.y*inv,z=pos.z*inv,alt=Math.max(0,l-R);
  const humidity=this._coast(x,y,z,this._syn(x,y,z,frame._phase),frame._drift,work);
  const cloud=smooth(.32,.84,humidity),wet=smooth(.59,.944,humidity),storm=smooth(.818,.977,humidity);
  // Rain/haze terminate in the frontal system below ~8–9 km; wispy upper ice
  // clouds are visual only. The air above retains a view down onto
  // cloud but no local rain or mist. Meaningful wind ends well below orbital mode.
  const under=1-smooth(5350,7750,alt),inside=1-smooth(5700,8900,alt),air=1-smooth(14500,80000,alt);
  const p=frame._phase,t=Number.isFinite(time)?time:0,v=out.wind,bias=this._bandBias;
  // Embedded rainfall cells travel with the SAME low-level steering wind as
  // the low cloud tile/proxies. Slow deformation changes intensity, not origin.
  const q=frame._qLow.value,ax=q.x,ay=q.y,az=q.z,qw=q.w,
   sx=2*(ay*z-az*y),sy=2*(az*x-ax*z),sz=2*(ax*y-ay*x);
  const ex=x+qw*sx+ay*sz-az*sy,ey=y+qw*sy+az*sx-ax*sz,ez=z+qw*sz+ax*sy-ay*sx;
  const bx=dot(this._bandA,ex,ey,ez)+bias[0],
   by=dot(this._bandB,ex,ey,ez)+bias[1]+this.layout.cellWobble*Math.sin(t*.0019+this.phases[1]),
   bz=dot(this._bandC,ex,ey,ez)+bias[2];
  // Moisture establishes the synoptic system. Embedded elongated cells (and
  // wider organization) decide WHERE it pours. Scale, orientation, drift, cell
  // centres and seed fingerprints vary per world, unlike one rain cut-off.
  let band=0,ext=0;
  if(wet>0&&inside>0){const org=weatherNoise(bx*.21,by*.22,bz*.25,this._bandSeed^0x286cb71);
   band=clamp(.72*weatherNoise(bx+.76*org,by-.53*org,bz+.30*org,this._bandSeed)+.28*org);
   ext=storm*inside*Math.max(.96*work._cellCore,smooth(.50,.77,band)*(.52+.48*org));
  }
  const localStorm=storm*inside;
  const pulse=t*TAU/this.layout.gustPeriod+.31*bx-.22*by+.15*bz+p.z;
  const gustWave=air>0?.63*Math.sin(pulse)+.37*Math.sin(t*.29+.28*by+.17*bz+this.phases[0]):0;
  const rainCell=Math.max(band,work._cellCore);
  const precip=wet*under*(.72+.28*rainCell);
  const rate=under*(wet*(1.6+18*wet)*(.60+.40*rainCell)+ext*(37+57*rainCell)*(.87+.13*gustWave));
  const haze=clamp(inside*(.20*cloud+.43*wet+.23*storm)+.10*ext);
  const outflow=1-smooth(650,1600,alt);
  const column=smooth(2150,3650,alt)*(1-smooth(6200,8700,alt));
  const baseVis=lerp(140000,lerp(16000,1350,smooth(.28,1,humidity)),inside*cloud);
  out.humidity=humidity;out.cloudPresence=cloudPresence(humidity);out.cloudiness=cloud;out.precipitation=precip;out.storm=localStorm;
  out.haze=haze;out.visibility=1/(1/baseVis+outflow*ext*rainCell/850);
  out.extreme=ext;out.rainRate=rate;out.rainBand=rainCell*wet*inside;
  // rainRate is the legacy name for total water-equivalent precipitation in
  // mm/h. 'precipitation' is its existing dimensionless visual intensity.
  out.temperatureK=temperatureK(y,l-R);precipitationPhase(out.temperatureK,out);
  out.precipitationMmHr=rate;out.liquidMmHr=rate*out.liquidFraction;out.solidMmHr=rate*out.solidFraction;
  out.label=alt>=80000?'太空':alt>11600-4650*y*y?(cloud>.46?'云层上方':'高空晴朗'):alt>=8900?(cloud>.46?'高空薄云':'高空晴朗'):
    ext>.68&&rate>38?(out.solidFraction>.8?'强降雪':out.solidFraction>.20?'强雨夹雪':'强对流暴雨'):localStorm>.36?(out.solidFraction>.8?'风雪':'风暴'):precip>.14?(out.solidFraction>.8?'降雪':out.solidFraction>.20?'雨夹雪':'阵雨'):cloud>.51?'阴天':cloud>.12?'少云':'晴朗';
  // A continuously projected large-scale wind, mean boundary-layer shear and
  // a seeded, signed gust. Only these generic ECEF environment samples are
  // delivered to the existing controller; no vehicle-specific physics.
  const wx=this._northWind.x,wy=this._northWind.y,wz=this._northWind.z,k=wx*x+wy*y+wz*z,b=this._crossWind;
  const tx=wx-k*x,ty=wy-k*y,tz=wz-k*z,cx=y*b.z-z*b.y,cy=z*b.x-x*b.z,cz=x*b.y-y*b.x;
  const side=4.1*Math.sin(dot(this.axes[1],x,y,z)+p.y)*air;
  const mag=air*(2.8+7*cloud+11*storm)*(.78+.22*smooth(0,850,alt));
  const axis=this._steerAxis(alt,work._shearTmp),flow=this._steerSpeed(alt)*air;
  const mx=(axis.y*z-axis.z*y)*flow+.29*(tx*mag+cx*side),
   my=(axis.z*x-axis.x*z)*flow+.29*(ty*mag+cy*side),mz=(axis.x*y-axis.y*x)*flow+.29*(tz*mag+cz*side);
  const conv=outflow+column,windgust=air*(.48+1.35*cloud+2.5*localStorm+20*ext*conv)*gustWave;
  const veer=air*(.35+1.2*cloud+3*ext*conv)*Math.sin(.23*by+.12*bz+t*.097+this.phases[1]);
  let gx=tx*windgust+cx*veer,gy=ty*windgust+cy*veer,gz=tz*windgust+cz*veer;
  if((work._cellOutF||work._cellOutR)&&outflow>0){
   const flow=1000/R*outflow*ext*(15+4*gustWave);
   const ox=flow*(fwd.x*work._cellOutF+right.x*work._cellOutR),oy=flow*(fwd.y*work._cellOutF+right.y*work._cellOutR),oz=flow*(fwd.z*work._cellOutF+right.z*work._cellOutR);
   const radial=ox*x+oy*y+oz*z;gx+=ox-radial*x;gy+=oy-radial*y;gz+=oz-radial*z;
  }
  let vx=mx+gx,vy=my+gy,vz=mz+gz;
  // Smooth cap only near the envelope; dampen the closest-to-surface and
  // mid-level convective components rather than global frame-rate jitter.
  const speed=Math.hypot(vx,vy,vz),limit=25+17*ext*conv,lo=limit*.78;
  if(speed>lo){const mult=(lo+(limit-lo)*Math.tanh((speed-lo)/(limit-lo)))/speed;vx*=mult;vy*=mult;vz*=mult;}
  const small=localStorm>0?1.02*localStorm*Math.sin((.67*x-.12*y+.54*z)*9000+t*.28+p.x)*Math.cos((.32*x+.8*z)*2400-t*.17+p.z):0;
  const vertical=small+ext*(column*(3.6+6.2*gustWave)-outflow*(2.1+3.3*(.5+.5*gustWave)));
  v.set(vx+x*vertical,vy+y*vertical,vz+z*vertical);
  out.gust=Math.hypot(vx-mx,vy-my,vz-mz);out.verticalWind=vertical;
  return out;
 }
 // Public position of a seeded departure front; invert the horizontal
 // orthographic coordinates analytically in double precision (no lat/lon seam).
 frontDirection(index,time=0,out=new T.Vector3()){
  const cell=this.cells[index];if(!cell)return null;this._setTime(time);
  const a=(cell.x+this._drift.x)*1000/R,b=(cell.y+this._drift.y)*1000/R;
  return out.copy(home).multiplyScalar(Math.sqrt(Math.max(0,1-a*a-b*b)))
    .addScaledVector(fwd,a*1000/R).addScaledVector(right,b*1000/R).normalize();
 }
 // Read-only layer snapshot for many directional queries at one instant.
 // Submerged observers do not publish the global cloud clock.
 projectionFrame(t,scratch){
  if(t===this._initializedAt)return this.renderField;
  const {phase,drift,qLow,qMid,qHigh}=scratch;
  this._writeSynopticFrame(t,phase,drift);
  this._transportUniform(qLow,this.layerWind.low,1550,t);
  this._transportUniform(qMid,this.layerWind.middle,4900,t);
  this._transportUniform(qHigh,this.layerWind.high,10050,t);
  return scratch;
 }
 // Point is already a unit radial. Keep the sampled storm outflow scratch
 // local to the query so changes of viewpoint cannot move the rainfall core.
 projectedDeck(v,frame,layer,out){
  const {x,y,z}=v,{phase,drift}=frame;
  const q=layer==='low'?frame.qLow:layer==='mid'?frame.qMid:frame.qHigh;
  const h=this._coast(x,y,z,this._syn(x,y,z,phase),drift,out);
  out.humidity=h;
  return deckRegimeAt(layer,v,h,q.value,out,phase);
 }
 // Diagnostic classifier on the live world column (same seeded, advected
 // numbers as the shaders); it does not enable, spawn or override a genus.
 cloudDeckClassAt(pos,time=0,layer='mid',out={}){
  if(layer!=='low'&&layer!=='mid'&&layer!=='high')throw new RangeError('Expected low, mid, or high cloud deck');
  const rad=pos&&Math.hypot(pos.x,pos.y,pos.z);if(!Number.isFinite(rad)||rad<=0)throw new RangeError('Expected a finite, nonzero ECEF position');
  const inv=1/rad,v={x:pos.x*inv,y:pos.y*inv,z:pos.z*inv};
  const t=Number.isFinite(time)?time:0,alt=layer==='low'?1550:layer==='mid'?4900:10050;
  let phase=this._phase,drift=this._drift,q=layer==='low'?this._qLow:layer==='mid'?this._qMid:this._qHigh;
  if(this._initializedAt!==t){
   phase=new T.Vector4();drift=new T.Vector2();q={value:new T.Vector4()};
   this._writeSynopticFrame(t,phase,drift);this._transportUniform(q,this._steerSpeed(alt),alt,t);
  }
  // Unlike the solver's sample, a diagnostic at t' must not change live
  // shader time, steering uniforms, lightning, or the last read rainfall core.
  const h=this._coast(v.x,v.y,v.z,this._syn(v.x,v.y,v.z,phase),drift,{});
  out.humidity=h;return deckRegimeAt(layer,v,h,q.value,out,phase);
 }

}

// Public query capability is narrower than `instanceof`: never substitute
// stock arithmetic for a subclass, injected sampler or instance override.
const stockWeatherSample=WeatherSystem.prototype.sample;
export function hasIsolatedWeatherQueries(w){
 // Capability checks must not invoke user getters or proxy traps: checking
 // eligibility is not an extra sample. A wrapped native receiver is not branded.
 if(!nativeWeatherOwners.has(w)||Object.getPrototypeOf(w)!==WeatherSystem.prototype)return false;
 const d=Object.getOwnPropertyDescriptor(w,'sample')??Object.getOwnPropertyDescriptor(WeatherSystem.prototype,'sample');
 return d?.value===stockWeatherSample;
}
const queryPools=new WeakMap();
function queryWorkspace(){return {_phase:new T.Vector4(),_drift:new T.Vector2(),_qLow:{value:new T.Vector4()},
 _shearTmp:V(),_cellCore:0,_cellOutF:0,_cellOutR:0};}
// A weather READ, not a frame publisher. No per-seed/time result cache; distinct
// receivers and synchronous nested calls cannot reuse a live workspace.
// Only fields actually consumed by the numerical kernel are evaluated here.
export function sampleWeatherQuery(w,pos,time=0,out){
 if(!hasIsolatedWeatherQueries(w))return w.sample(pos,time,out);
 let free=queryPools.get(w);if(!free){free=[];queryPools.set(w,free);}
 const a=free.pop()||queryWorkspace();
 try{
  out=out||makeState();if(!out.wind)out.wind=V();
  const t=Number.isFinite(time)?time:0;
  if(w._initializedAt===t){
   a._phase.copy(w._phase);a._drift.copy(w._drift);a._qLow.value.copy(w._qLow.value);
  }else{
   w._writeSynopticFrame(t,a._phase,a._drift);
   w._transportUniform(a._qLow,w.layerWind.low,1550,t); // Low axis is an immutable plateau.
  }
  return w[numericalSample](pos,time,out,a,a);
 }finally{free.push(a);}
}

// The shared weather-field algorithms/coefficients used by rendering.
export const WEATHER_FIELD_KERNEL=Object.freeze({R,clamp,smooth,lerp,V,random32,makeState,dot,home,fwd,right,globeShader,coastalShader,cloudField});
