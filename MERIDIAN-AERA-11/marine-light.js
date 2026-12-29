// One sun probe at the vessel and a small angular map for rough reflections.
// Read the visible decks' humidity, advected texture and storm ellipses.
// No second camera, cubemap capture, GPU readback or extra weather clock.
import * as T from './vendor/three.module.min.js';
import {projectCloudRay as project,stormPenumbra as shadow} from './cloud-column.js';
import {inversionFog,WEATHER_FIELD_KERNEL} from './weather.js';
import {deckLowHeight,deckLowMask,deckMidMask,deckCellDensity} from './cloud-deck-regimes.js';
const {R,cloudField,smooth}=WEATHER_FIELD_KERNEL;
const V=()=>new T.Vector3(),Q=()=>({value:new T.Vector4()});
const WIDTH=48,HEIGHT=12,TAU=2*Math.PI;
// Angular bins in sin(elevation)^.5. Concentrate samples at the horizon,
// the part of the sky a helmsman sees reflected most frequently.
const rays=Array.from({length:WIDTH*HEIGHT},(_,i)=>{
 const angle=TAU*((i%WIDTH+.5)/WIDTH-.5),y=((Math.floor(i/WIDTH)+.5)/HEIGHT)**2;
 const k=Math.sqrt(1-y*y);
 return new T.Vector3(Math.cos(angle)*k,y,Math.sin(angle)*k);
});
// Shoreline silhouette seen from mean sea level. The terrain chart covers
// the first few km only, and a vessel can be shaded by the *next* ridge.
// Trace one bearing in CPU metres and reuse it across heave, eye changes,
// and solar elevation changes. No dependencies on loaded terrain tiles.
export class CoastalHorizon{
 constructor(){
  this.base=V();this.toward=V();this.direction=V();this.p=V();
  this.height=null;this.movement=0;this.peak=0;this.range=Infinity;
 }
 scan(up,dir,height){
  this.base.copy(up);this.toward.copy(dir);this.height=height;
  this.peak=0;this.range=Infinity;
  // The angular envelope varies fastest near the boat. Retain curvature
  // for mountain silhouettes at the far end of the section.
  for(let d=16;d<68000;d=1.15*d+24)this.test(d);
  if(this.peak>0){
   const d=this.range,step=.15*d+24;
   for(let k=-3;k<=3;k++)if(k!==0)this.test(Math.max(8,d+k*step*.20));
  }
  this.movement=Math.min(22,Math.max(2,this.range*.0025))/R;
 }
 test(d){
  const p=this.p.copy(this.base).addScaledVector(this.toward,d/R).normalize();
  const rise=this.height(p)-d*d/(2*R)-1;
  if(rise>this.peak*d){this.peak=rise/d;this.range=d;}
 }
 transmission(up,sun,height){
  const mu=up.dot(sun);
  if(!height||mu>.98)return 1;
  const dir=this.direction.copy(sun).addScaledVector(up,-mu).normalize();
  if(height!==this.height||up.distanceToSquared(this.base)>this.movement*this.movement||
     dir.distanceToSquared(this.toward)>.002**2)this.scan(up,dir,height);
  if(this.peak<=0)return 1;
  // Disc plus a softened allowance for unresolved shoreline features.
  const radius=.010+Math.min(.047,8/this.range);
  const ridge=this.peak/Math.sqrt(1+this.peak*this.peak);
  return 1.-smooth(0,radius,ridge)*smooth(-radius,radius,ridge-mu);
 }
}
export class MarineLight{
 constructor(){
  this.horizon=new CoastalHorizon();
  this.point=V();this.receiver=V();this.up=V();this.ray=V();this.last=V();this.reg={};
  this.rgb=new Float64Array(3);this.tmp=new Float64Array(3);this.work={};
  this.scratch={phase:new T.Vector4(),drift:new T.Vector2(),qLow:Q(),qMid:Q(),qHigh:Q()};
  const tex=this.texture=new T.DataTexture(new Uint8Array(WIDTH*HEIGHT*4),WIDTH,HEIGHT,T.RGBAFormat);
  tex.name='Advected cloud cover / sea reflections';
  tex.minFilter=tex.magFilter=T.LinearFilter;tex.wrapS=T.RepeatWrapping;tex.needsUpdate=true;
  this.time=-Infinity;this.row=0;this.low=this.upper=this.storm=0;
 }
 // Companion to meridianPrepareShadow. Evaluate the coarse cloud support
 // in world space. Resolve the finer cell structure only for the direct sun.
 column(ray,detail,n=this.up){
  const {field:f,weather:w,image:im,point:p,reg:r,rgb:o,tmp}=this;
  let low=0,upper=0;
  w.projectedDeck(project(p,n,ray,1550),f,'low',r);
  if(detail&&deckLowHeight(r)<1549.99)w.projectedDeck(project(p,n,ray,deckLowHeight(r)),f,'low',r);
  if(r.presence>.0001){
   cloudField(im,p.x,p.y,p.z,180,f.qLow.value,true,o,tmp,f.phase,this.work);
   const h=r.humidity,body=.60*o[0]+.29*o[1]+.11*o[2]+(h-.54)*.30;
   const cell=detail&&r.x>.001&&body>.382?deckCellDensity('low',p,f.qLow.value):.4953;
   low=r.presence*(.30+.70*smooth(.26,.64,h))*deckLowMask(body,r,cell)*(.93*r.x+.73*r.y+1.14*r.z);
  }
  w.projectedDeck(project(p,n,ray,5000),f,'mid',r);
  if(r.presence>.0001){
   const h=r.humidity;
   cloudField(im,p.x,p.y,p.z,3.1,f.qMid.value,false,o,tmp);const a=o[0];
   cloudField(im,p.x+.025*a,p.y-.018*a,p.z+.007*a,26,f.qMid.value,false,o,tmp);
   const d=.43*a+.39*o[0]+.09+.045*(o[1]-.5);
   const cov=Math.max(smooth(.69,.98,h)*(.37+.43*smooth(.40,.61,d)),
       smooth(.482,.635,d+(h-.50)*.35)*(.26+.74*smooth(.22,.70,h)));
   const ac=detail&&r.x>.001&&cov>.001?deckCellDensity('mid',p,f.qMid.value):.2085;
   upper=r.presence*deckMidMask(cov,r,ac)*(.76*r.x+.91*r.y+1.14*r.z);
  }
  if(detail){
   w.projectedDeck(project(p,n,ray,11600-4650*n.y*n.y),f,'high',r);
   upper+=r.presence*(.041*r.x+.095*r.y+.175*r.z);
  }
  const u=this.shadows;
  const a=shadow(p,n,ray,u?.uStormCentre0?.value,u?.uStormAxis0?.value,u?.uStormDims0?.value);
  const b=shadow(p,n,ray,u?.uStormCentre1?.value,u?.uStormAxis1?.value,u?.uStormDims1?.value);
  this.storm=1-(1-a)*(1-b);
  this.low=low;this.upper=upper;
 }
 // The sun and the viewing ray may be very different at sunset. Fit
 // the local change in direct transmission over two orthogonal sections
 // through the boat. Shading the mesh then needs only a dot product.
 transmission(sun,scale,storm,axis=null,metres=0){
  const at=axis?this.receiver.copy(this.up).addScaledVector(axis,metres/R).normalize():this.up;
  this.column(sun,true,at);
  const tau=1.53*this.low+.81*this.upper+1.82*Math.max(this.storm,storm);
  return Math.exp(-scale*tau);
 }
 shade(out,sun,scale,storm,visibility,x,z){
  const d=132;
  const e=this.transmission(sun,scale,storm,x,d)-visibility;
  const w=this.transmission(sun,scale,storm,x,-d)-visibility;
  const s=this.transmission(sun,scale,storm,z,d)-visibility;
  const n=this.transmission(sun,scale,storm,z,-d)-visibility;
  const inv=.5/(d*Math.max(.05,visibility));
  out.set((e-w)*inv,(s-n)*inv,(e+w)*inv/d,(s+n)*inv/d);
 }
 refresh(t,ex,ez){
  const dt=t-this.time,reset=dt<0||dt>3||this.up.distanceToSquared(this.last)>(900/R)**2;
  if(!reset&&dt<.08)return;
  this.time=t;this.last.copy(this.up);
  const data=this.texture.image.data,row=reset?0:this.row,end=reset?HEIGHT:row+1;
  for(let i=row*WIDTH;i<end*WIDTH;i++){
   const d=rays[i];
   this.ray.copy(this.up).multiplyScalar(d.y).addScaledVector(ex,d.x).addScaledVector(ez,d.z);
   this.column(this.ray,false);
   const k=4*i;
   data[k]=Math.min(255,Math.round(this.low*255));
   data[k+1]=Math.min(255,Math.round(this.upper*255));
   data[k+2]=Math.round(this.storm*255);data[k+3]=255;
  }
  this.row=end%HEIGHT;this.texture.needsUpdate=true;
 }
 update(ef,receipt,solar,look,weather,image,uniforms,radiation,wu,stats){
  const {state,env,underwater}=receipt,t=ef.simulationTimeS;
  const {sunDot:mu,direct,localWeatherFade}=solar;
  const active=!!(ef.world.weatherEnabled&&weather?.projectionFrame&&image?.data);
  const sun=radiation.displaySun,light=radiation.daylight,fill=radiation.ambient;
  const day=smooth(-.15,.14,mu),cloud=active?(underwater?env?.cloudiness||0:Math.min(1,Math.max(0,look.cloudiness||0))*localWeatherFade):0;
  this.up.copy(state.pos).normalize();
  const reflect=active&&day>.002&&!underwater&&ef.quality!=='low'&&!ef.renderRequest.workPlan.graphics.mobile;
  const shade=wu.uSeaShade.value;shade.setScalar(0);
  let visibility=1,fog=0;
  const terrain=weather?.renderField?.groundSampler?.();
  const coast=direct>0?this.horizon.transmission(this.up,sun,terrain):1;
  if(active&&day>.002){
   this.field=weather.projectionFrame(t,this.scratch);this.weather=weather;this.image=image;this.shadows=underwater?null:uniforms;
   if(reflect)this.refresh(t,wu.uWAxisX.value,wu.uWAxisZ.value);
   if(direct>0&&coast>0){
    // The aerial volume renderer sleeps below water. Retain the advected
    // decks there and use the local storm history as a broad penumbra.
    const storm=.59*(env?.storm||0),gain=ef.quality==='high'?1:.8;
    const scale=gain*smooth(-.00465,.083,mu)*(1+.24*(1-smooth(.055,.42,mu)));
    visibility=this.transmission(sun,scale,storm);
    if(ef.quality!=='low'&&!ef.renderRequest.workPlan.graphics.mobile)
     this.shade(shade,sun,scale,storm,visibility,wu.uWAxisX.value,wu.uWAxisZ.value);
   }
  }
  if(!reflect)this.time=-Infinity;
  if(active&&day>.002&&env?.humidity>0){
   const n=this.up;
   fog=inversionFog(weather.renderField.axes,this.field.phase,n.x,n.y,n.z,env.humidity,0);
  }
  // Same shallow inversion as the visible cloud path. Use the water
  // column's local air even when the camera is behind glass or submerged.
  const mist=fog>0?1-fog*(1-Math.exp(-285*fog/(340*Math.max(.04,mu)))):1;
  visibility*=coast*mist;
  // Lighting has just reset both keys. Replace the estimate of overhead
  // cloud loss with transmission along the actual ray, retaining air haze.
  if(direct>0){
   const air=Math.max(.5,1-.16*(look.haze||0));
   light.intensity*=visibility*air/Math.max(.15,air-.42*(underwater?0:cloud));
  }
  const key=direct>0?Math.min(1.12,light.intensity/2.46):0;
  const sky=day*(1-.24*cloud-.12*(1-visibility));
  wu.uSeaLight.value.set(light.color.r*key,light.color.g*key,light.color.b*key,sky);
  const wind=env?.instantaneousWind;
  wu.uSeaBreeze.value.set(wind?.x||0,wind?.y||0,wind?.z||0,Math.min(1,(env?.rainRate||0)/28));
  wu.uSeaSky.value.set(reflect?1:0,visibility,Math.max(.15,env?.significantHeight||.35),cloud);
  const bounce=(.48*sky+.52*key)*(underwater?Math.exp(-.035*Math.max(0,-receipt.h)):1);
  fill.groundColor.r+=.007*bounce;fill.groundColor.g+=.068*bounce;fill.groundColor.b+=.097*bounce;
  stats.shoreTransmission=coast;stats.surfaceFog=fog;
  stats.sunTransmission=visibility;stats.seaKey=key;stats.skyFill=sky;
  stats.windMS=wind?.length()||0;stats.rainMMH=env?.rainRate||0;stats.reflectedClouds=reflect;
 }
 dispose(){this.texture.dispose();}
}
