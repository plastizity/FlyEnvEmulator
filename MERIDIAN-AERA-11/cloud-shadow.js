// MERIDIAN • Solar transmission through three cloud layers and two live storm
// footprints. Terrain borrows the display's optical fields. Distances in metres.
import * as T from './vendor/three.module.min.js';
import {DECK_REGIME_GLSL} from './cloud-deck-regimes.js';
import {CLOUD_OPTICS_GLSL} from './cloud-optics.js';
import {PLANET_LIGHT_GLSL} from './natural-light.js';
import {cloudHumidityGLSL,CLOUD_PRESENCE_GLSL,CLOUD_ADVECTION_GLSL} from './weather.js';
import {isCloudWeatherBinding} from './weather-presentation.js';
export const LOWER_DECK_HEIGHT=1550;

// Used verbatim by BOTH the visible deck and its projected optical mask.
// The three axes and relative weights give one periodic, globe-stable field;
// world position is never raster/screen space or relative to the current eye.
export const LOW_CLOUD_FIELD_GLSL=CLOUD_PRESENCE_GLSL+CLOUD_ADVECTION_GLSL+DECK_REGIME_GLSL+`
uniform vec4 uCloudBackLow;
vec4 meridianLowFieldAdvected(sampler2D tex, vec3 n, vec3 wave) {
 // Trace to the original air mass. The shader, terrain and sky use the same
 // seeded rotation as the weather sample; never add eye-space scroll.
 vec3 k=abs(n); k*=k; k*=k; k/=max(.001,k.x+k.y+k.z);
 vec3 p=n*180.+vec3(.0595*wave.x+.0323*wave.z,-.0442*wave.y+.0357*wave.x,.051*wave.z-.0323*wave.y);
 return k.x*texture2D(tex,p.yz+vec2(.37,.49))
       +k.y*texture2D(tex,p.zx+vec2(.18,.73))
       +k.z*texture2D(tex,p.xy+vec2(.91,.13));
}
vec4 meridianLowField(sampler2D tex,vec3 n,float t){vec3 a=meridianAdvect(n,uCloudBackLow);return meridianLowFieldAdvected(tex,a,meridianMacroWaves(a,0.));}
float meridianLowBody(vec4 s,float humidity) {
 return .60*s.r+.29*s.g+.11*s.b+(humidity-.54)*.30;
}
// F2: only shadow masks. No texture reads or derivatives in this conditional.
// Preserve nonzero (including negative roundoff) regime weights.
float meridianShadowCell(vec3 q,float metres,bool maskIndependent){
 if(maskIndependent)return 0.;
 return meridianDeckCell(q,metres,vec3(0.)).x;
}
float meridianLowCoverage(float body){return smoothstep(.502,.619,body);}
// Changing humidity changes the aperture AND its density. Truly dry air is
// exactly transparent in the deck, direct shadows and god rays even at a noise peak.
float meridianLowOpacity(float humidity){return meridianCloudPresence(humidity)*mix(.30,1.,smoothstep(.26,.64,humidity));}
`;
// Stable shell intersection for a receiver on/below the shell, including
// grazing rays. Rationalized root avoids subtracting two Earth-scale lengths.
export const CLOUD_SHELL_PROJECT_GLSL=`
vec3 meridianCloudRay(vec3 n,vec3 towardSun,float receiverHeight,float layerHeight){
 float radius=6371000.+receiverHeight;
 float gap=max(0.,(layerHeight-receiverHeight)*(12742000.+layerHeight+receiverHeight));
 float b=radius*dot(n,towardSun);
 float root=sqrt(b*b+gap);
 float travel=b<0.?root-b:gap/max(1.,b+root);
 return normalize(n+towardSun*(travel/radius));
}
`;
// Same function/data are used on the terrain and on a cloud *receiver*.
// No second scene, shadow map, volume march or occluder simulation.
const STORM_FOOTPRINT_GLSL=`
 float meridianStormPenumbra(vec3 n,vec3 sun,float h,vec4 centre,vec4 axis,vec4 dims){
  if(centre.w<=.001||h>=dims.z)return 0.;
  float layer=clamp(max(dims.x,.5*(h+dims.z)),h,dims.z);
  vec3 dv=(meridianCloudRay(n,sun,h,layer)-centre.xyz)*6371000.;
  vec2 p=vec2(dot(dv,axis.xyz)*axis.w,dot(dv,cross(axis.xyz,centre.xyz))*dims.y);
  return centre.w*(1.-smoothstep(.16,1.16,dot(p,p)))*(1.-smoothstep(dims.x,dims.z,h));
 }
`;
export const DECK_INCIDENT_GLSL=CLOUD_SHELL_PROJECT_GLSL+STORM_FOOTPRINT_GLSL+`
 uniform float uDeckProjectedStormGain;
 uniform vec4 uStormCentre0,uStormCentre1,uStormAxis0,uStormAxis1,uStormDims0,uStormDims1;
 vec3 meridianDeckIncident(vec3 shaded,vec3 n,vec3 sun,float h,float day,float directionalShare,bool receiveStorm){
   float mu=dot(n,sun),transfer=1.;
   if(receiveStorm && uDeckProjectedStormGain>.001 && max(uStormCentre0.w,uStormCentre1.w)>.001 && mu>-.14){
     float a=meridianStormPenumbra(n,sun,h,uStormCentre0,uStormAxis0,uStormDims0);
     float b=meridianStormPenumbra(n,sun,h,uStormCentre1,uStormAxis1,uStormDims1);
     float cover=1.-(1.-a)*(1.-b);
     transfer=exp(-1.50*uDeckProjectedStormGain*cover);
   }
   // The unexposed part is still lit by sky; do not tint the alpha, moon,
   // emission, or diffuse floor. Direct solar paths use the sky integrator's column.
   vec3 fill=mix(vec3(.018,.025,.048),vec3(.094,.141,.200),day);
   vec3 directional=max(vec3(0.),shaded-fill)*(day*directionalShare);
   vec3 beam=meridianSurfaceSolarBeam(h,mu)*vec3(1.069,1.097,1.12);
   return shaded+directional*(beam*transfer-1.);
 }
`;
// Borrow the front liquid path. Terrain integrates over the penumbra, so
// there is no camera parallax and the distant projection approaches the
// mean cloud fill. Cheap solid St and Ns skip the cell texture entirely.
const GROUND_LIQUID_GLSL=CLOUD_OPTICS_GLSL+`
 float meridianGroundLiquid(vec3 q,vec3 waves,float humidity,vec3 reg,float nearWeight){
   vec4 s=meridianLowFieldAdvected(uShadowCloud,q,waves);
   float body=meridianLowBody(s,humidity);
   float cell=.4953;
   if(nearWeight>.001&&reg.x>.001&&body>.382){
     float path=meridianLobes(q,vec3(0.),mDeckScM,s.rgb).x;
     float depth=path+.21*(s.b-.5)+.19*(s.g-.5);
     cell=mix(cell,smoothstep(.09,.90,depth),nearWeight);
   }
   float optical=dot(reg,vec3(.93,.73,1.14));
   return optical*meridianMacroFactor(waves,humidity)*meridianDeckLowMask(body,reg,cell);
 }
`;
export const SHADOW_VERTEX_GLSL=PLANET_LIGHT_GLSL+cloudHumidityGLSL+CLOUD_SHELL_PROJECT_GLSL+LOW_CLOUD_FIELD_GLSL+`
 uniform float uShadowGain,uShadowPerVertex,uShadowTime,uHeight;
 uniform sampler2D uShadowCloud;
 uniform vec3 uShadowEyeDir,uSun;
 uniform vec4 uCloudBackMid,uCloudBackHigh;
${GROUND_LIQUID_GLSL}
 uniform float uExtraCloudShadow;
 uniform vec4 uStormCentre0,uStormCentre1,uStormAxis0,uStormAxis1,uStormDims0,uStormDims1;
 varying vec4 vShadowSample;
 varying vec3 vShadowGate;varying vec2 vUpperShadow;
 // Mip-zero world coordinates and wetness gates match the visible middle deck;
 // for shadows only, average the finest octave (not an extra per-fragment pass).
 // The ground receives a slightly softer silhouette at 4.9 km separation.
 vec2 meridianMidBroadBand(vec3 n,float freq) {
  n=meridianAdvect(n,uCloudBackMid);vec3 w=n*n;w*=w;w/=max(.001,w.x+w.y+w.z);
  return w.x*texture2D(uShadowCloud,n.yz*freq+vec2(.13,.64)).rg+
         w.y*texture2D(uShadowCloud,n.zx*freq+vec2(.76,.24)).rg+
         w.z*texture2D(uShadowCloud,n.xy*freq+vec2(.34,.81)).rg;
 }
${STORM_FOOTPRINT_GLSL}
 void meridianPrepareShadow(vec3 n,vec3 eyeMinusPoint,float h){
  vShadowSample=vec4(n,.50);vShadowGate=vec3(0.);vUpperShadow=vec2(0.);
  if(uShadowGain<=.0001)return;
  vShadowGate.z=dot(n,uSun)-meridianHorizonCos(h);
  if(vShadowGate.z<=-.00465)return;
  // A peak above this particular deck cannot be shadowed by it. Transition
  // across 100 m of the finite cloud base avoids a hard line on rocky peaks.
  // World shadow stamps, not camera-locked patches. Two live Cb proxies
  // maximum; both their basis/radii and their fading opacity come from the
  // actually drawn cloud. No map, light pass or full weather per pixel.
  float range2=dot(eyeMinusPoint,eyeMinusPoint);
  if(range2>=260000.*260000.)return;
  bool adaptive=uShadowPerVertex>1.5;
  if(uExtraCloudShadow>.001){
   float a=meridianStormPenumbra(n,uSun,h,uStormCentre0,uStormAxis0,uStormDims0);
   float b=meridianStormPenumbra(n,uSun,h,uStormCentre1,uStormAxis1,uStormDims1);
   vUpperShadow.y=uExtraCloudShadow*(1.-(1.-a)*(1.-b));
   // Slide the mid-level projection independently: a sunward cloud may
   // cast a shadow through a dry gap in the lower layer at low sun angles.
   if(h<5720.){
    vec3 pm=meridianCloudRay(n,uSun,h,clamp(5000.,h,5720.));float hm=wxHumidity(pm);
    if(hm>.32){
     float a=meridianMidBroadBand(pm,3.1).r;
     vec2 b=meridianMidBroadBand(pm+vec3(.025,-.018,.007)*a,26.);
     float d=.43*a+.39*b.r+.18*.50+.045*(b.g-.5);
     float cov=max(smoothstep(.69,.98,hm)*mix(.37,.80,smoothstep(.40,.61,d)),
       smoothstep(.482,.635,d+(hm-.50)*.35)*mix(.26,1.,smoothstep(.22,.70,hm)));
     vec3 mq=meridianAdvect(pm,uCloudBackMid),mr=meridianDeckRegime(mq,hm,1);
     float support=adaptive?smoothstep(.32,.76,hm+.25*(b.r-.5)):meridianRegionalOpticalSupport(mq,hm,1.);
     float ac=.2085;
     float nearAc=1.-smoothstep(9000.*9000.,35000.*35000.,range2);
     if(!adaptive&&nearAc>.001&&mr.x>.001&&cov>.001){
       vec2 c=meridianMidBroadBand(pm+vec3(.002,.0007,-.001)*b.r,254.);
       float lobes=meridianLobes(mq,vec3(0.),mDeckAcM,vec3(c,.5)).x;
       ac=mix(ac,.64*smoothstep(.22,.95,lobes+.14*(c.g-.5)),nearAc);
     }
     vUpperShadow.x=meridianCloudPresence(hm)*support*meridianDeckMidMask(cov,mr,ac)*
       dot(mr,vec3(.76,.91,1.14))*(1.-smoothstep(4660.,5780.,h));
    }
   }
   // A projected optical average avoids aliasing 95 m Cc grains onto
   // distant terrain. Cs has a steadier, broader veil than Ci or Cc.
   float highH=11600.-4650.*n.y*n.y;
   if(h<highH){
     vec3 ph=meridianCloudRay(n,uSun,h,highH);
     float hh=wxHumidity(ph);
     if(hh>.32){
       vec3 ih=meridianAdvect(ph,uCloudBackHigh);
       vec3 ice=meridianDeckRegime(ih,hh,2);
       vUpperShadow.x+=meridianCloudPresence(hh)*meridianRegionalOpticalSupport(ih,hh,2.)*
         dot(ice,vec3(.041,.095,.175))*(1.-smoothstep(highH-450.,highH,h));
     }
   }
   vUpperShadow.x*=uExtraCloudShadow;
  }
  if(h>=1550.)return;
  vec3 first=meridianCloudRay(n,uSun,clamp(h,-1000.,1550.),1550.);
  float observed=wxHumidity(first);
  float deckH=meridianDeckLowHeight(meridianDeckRegime(meridianAdvect(first,uCloudBackLow),observed,0));
  vShadowGate.x=1.-smoothstep(deckH-100.,deckH,h);
  if(vShadowGate.x<=.0001)return;
  vec3 projected=meridianCloudRay(n,uSun,clamp(h,-1000.,deckH),deckH);
  // Keep both original shell projections; reuse only an identical field query.
  float humidity=observed;
  if(any(notEqual(projected,first)))humidity=wxHumidity(projected);
  vShadowGate.y=meridianLowOpacity(humidity);
  if(vShadowGate.y<=.0001)return;
  // Standard: kilometre-scale optical coverage is smooth relative to the
  // near-field terrain quadtree mesh. Interpolate the same three samples
  // across its vertices instead of fetching them for every display pixel.
  // Far/undersampled triangles are already suppressed by the range fade.
  if(uShadowPerVertex>.5){
   vec3 lq=meridianAdvect(projected,uCloudBackLow),lw=meridianMacroWaves(lq,0.);
   vec3 reg=meridianDeckRegime(lq,humidity,0);
   float detail=1.-smoothstep(12000.*12000.,48000.*48000.,range2);
   vShadowSample=vec4(projected,meridianGroundLiquid(lq,lw,humidity,reg,detail));
  }else vShadowSample=vec4(projected,humidity);
 }
 // Legacy terrain shaders without the V21 authoritative MSL attribute.
 void meridianPrepareShadow(vec3 n,vec3 eyeMinusPoint){
  vec3 du=uShadowEyeDir-n;
  meridianPrepareShadow(n,eyeMinusPoint,uHeight-dot(eyeMinusPoint,n)-.5*(6371000.+uHeight)*dot(du,du));
 }
`;
export const SHADOW_FRAGMENT_GLSL=LOW_CLOUD_FIELD_GLSL+`
 uniform sampler2D uShadowCloud;
${GROUND_LIQUID_GLSL}
 uniform float uShadowTime,uShadowGain,uShadowPerVertex;
 varying vec4 vShadowSample;
 varying vec3 vShadowGate;varying vec2 vUpperShadow;
 float meridianDirectTransmission(float solarCos,float haze,float viewDist){
  // Flat uniform gate on Off/Low, above the deck hand-off and underwater.
  // Twilight or only indirect illumination: no fetch and no moving black stains.
  if(uShadowGain<=.0001||vShadowGate.z<=-.00465)return 1.;
  // At very long range visual/cell detail is subpixel and haze damps contrast.
  float nearEnough=1.-smoothstep(115000.,260000.,viewDist);
  if(nearEnough<=.0001)return 1.;
  float body=vShadowSample.w;
  if(uShadowPerVertex<.5&&vShadowGate.x*vShadowGate.y>.0001){
   vec3 n=normalize(vShadowSample.xyz);float h=vShadowSample.w;
   vec3 lq=meridianAdvect(n,uCloudBackLow),lw=meridianMacroWaves(lq,0.);
   vec3 reg=meridianDeckRegime(lq,h,0);
   body=meridianGroundLiquid(lq,lw,h,reg,1.-smoothstep(26000.,91000.,viewDist));
  }
  // Integrate positive optical thickness of the *existing* sun-projected
  // soft masks. Open gaps transmit 1 and overlapping cells combine as
  // Beer-Lambert columns; ambient sky is never multiplied by this shadow.
  // Do not use eye-local fog to move or extinguish the ground footprint.
  float daylight=uShadowGain*nearEnough*smoothstep(-.00465,.083,vShadowGate.z);
  float low=max(0.,vShadowGate.x*vShadowGate.y)*clamp(body,0.,1.);
  float slant=1.+.24*(1.-smoothstep(.055,.42,vShadowGate.z));
  float tau=1.53*low+.81*max(0.,vUpperShadow.x)+1.82*max(0.,vUpperShadow.y);
  return exp(-daylight*slant*tau);
 }
`;
// Fallbacks make isolated Terrain instances and no-weather tests render their
// original lighting. No shadow sample can execute before an explicit binding.
export function shadowUniforms(fallbackTexture){
 const u=x=>({value:x});
 return {uCloudRegimePhase:u(new T.Vector4()),uShadowCloud:u(fallbackTexture),uCloudShape:u(fallbackTexture),uExtraCloudShadow:u(0),uCloudBackMid:u(new T.Vector4(0,0,0,1)),uCloudBackHigh:u(new T.Vector4(0,0,0,1)),
  uStormCentre0:u(new T.Vector4(0,0,0,0)),uStormCentre1:u(new T.Vector4(0,0,0,0)),
  uStormAxis0:u(new T.Vector4()),uStormAxis1:u(new T.Vector4()),uStormDims0:u(new T.Vector4()),uStormDims1:u(new T.Vector4()),uShadowTime:u(0),uShadowGain:u(0),uShadowPerVertex:u(0),uShadowEyeDir:u(new T.Vector3(0,1,0)),
  wxAxis:u(Array.from({length:4},()=>new T.Vector3())),wxPhase:u(new T.Vector4()),
  wxHome:u(new T.Vector3()),wxFwd:u(new T.Vector3()),wxRight:u(new T.Vector3()),
  wxCells:u(Array.from({length:3},()=>new T.Vector4())),wxDrift:u(new T.Vector2()),uCloudBackLow:u(new T.Vector4(0,0,0,1))};
}
const HKEYS=Object.freeze(['uCloudRegimePhase','wxAxis','wxPhase','wxHome','wxFwd','wxRight','wxCells','wxDrift','uCloudBackLow','uCloudBackMid','uCloudBackHigh','uCloudShape']);
const STORM_KEYS=Object.freeze(['uStormCentre0','uStormCentre1','uStormAxis0','uStormAxis1','uStormDims0','uStormDims1']);
const FORWARD_KEYS=Object.freeze(['uShadowCloud','uShadowTime',...HKEYS]);
const REVERSE_KEYS=Object.freeze(['uDeckProjectedStormGain',...STORM_KEYS]);
// One receiver and one display generation per attachment. Native boot has no
// supported hot swap. Retired material identities cannot be silently re-used.
const shadowTerrainClaims=new WeakSet(),shadowDeckClaims=new WeakSet();
function writableUniforms(m,keys){
 if(!m?.isShaderMaterial||Object.getPrototypeOf(m)!==T.ShaderMaterial.prototype)return null;
 const u=Object.getOwnPropertyDescriptor(m,'uniforms')?.value;
 if(!u||Object.getPrototypeOf(u)!==Object.prototype||!Object.isExtensible(u))return null;
 for(const k of keys){const d=Object.getOwnPropertyDescriptor(u,k);if(d&&(!Object.hasOwn(d,'value')||!d.writable||!d.configurable))return null;}
 return u;
}
function saveUniforms(u,keys){return Object.fromEntries(keys.filter(k=>Object.hasOwn(u,k)).map(k=>[k,u[k]]));}
function restoreUniforms(u,keys,saved){for(const k of keys)delete u[k];Object.assign(u,saved);}
function smooth(a,b,x){const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);}
export function bindTerrainCloudShadow(terrain,descriptor,volumes=null){
 // Admission before mutation: no partial receiver group, stale weather
 // authority, synthetic hook, second receiver or double binding is allowed.
 if(!isCloudWeatherBinding(descriptor)||!descriptor.tile?.isTexture||shadowTerrainClaims.has(terrain)||shadowDeckClaims.has(descriptor.root))throw Error('Cloud/terrain shadow bindings unavailable');
 const cloud=descriptor.root,mats=[cloud,...descriptor.secondary],u=writableUniforms(terrain,FORWARD_KEYS),c=cloud.uniforms,reverse=mats.map(m=>writableUniforms(m,REVERSE_KEYS));
 if(!u||reverse.some(x=>!x)||!HKEYS.every(k=>c[k])||!['uShadowGain','uShadowPerVertex','uExtraCloudShadow'].every(k=>Number.isFinite(u[k]?.value))||!STORM_KEYS.every(k=>u[k]?.value?.isVector4)||!u.uShadowEyeDir?.value?.isVector3)throw Error('Cloud/terrain shadow receiver group invalid');
 const forwardRecords=Object.fromEntries(HKEYS.map(k=>[k,c[k]]));forwardRecords.uShadowCloud=descriptor.textureUniform;forwardRecords.uShadowTime=descriptor.clockUniform;
 const reverseRecords=Object.fromEntries(STORM_KEYS.map(k=>[k,u[k]]));reverseRecords.uDeckProjectedStormGain=u.uShadowGain;
 const savedTerrain=saveUniforms(u,FORWARD_KEYS),savedReverse=reverse.map(x=>saveUniforms(x,REVERSE_KEYS)),gainRecord=u.uShadowGain,extraRecord=u.uExtraCloudShadow;
 try{
  Object.assign(u,forwardRecords);for(const r of reverse)Object.assign(r,reverseRecords);
 }catch(error){restoreUniforms(u,FORWARD_KEYS,savedTerrain);for(let i=0;i<reverse.length;i++)restoreUniforms(reverse[i],REVERSE_KEYS,savedReverse[i]);throw error;}
 shadowTerrainClaims.add(terrain);shadowDeckClaims.add(cloud);
 let live=true;
 // Bound record identities are immutable for the generation; the original
 // uniform value objects/numbers remain live and are sampled in native order.
 const valid=()=>live&&isCloudWeatherBinding(descriptor)&&terrain.uniforms===u&&u.uShadowGain===gainRecord&&u.uExtraCloudShadow===extraRecord&&
  FORWARD_KEYS.every(k=>u[k]===forwardRecords[k])&&STORM_KEYS.every(k=>u[k]===reverseRecords[k])&&
  mats.every((m,i)=>m.uniforms===reverse[i]&&REVERSE_KEYS.every(k=>m.uniforms[k]===reverseRecords[k]));
 // Refer to the rendering clock and texture instead of advancing a duplicate
 // timer. Weather H, pause and resets thus affect the visible cloud and shadow together.
 return {isCurrent:valid,update({enabled=true,quality='balanced',cameraWorld}={}){
   if(!valid())throw Error('Stale cloud/terrain shadow generation');
   const key=String(quality).toLowerCase();
   const gain=({'off':0,'low':0,'economy':0,'performance':0,'0':0,'1':.80,
    'adaptive':.84,'medium':.80,'balanced':.80,'standard':.8,'normal':.8,'2':1,'high':1,'ultra':1})[key]??.80;
   u.uShadowPerVertex.value=key==='adaptive'?2:gain<1?1:0;
   u.uExtraCloudShadow.value=enabled&&gain>0&&c.wxOn?.value!==0&&cameraWorld?1:0;
   u.uStormCentre0.value.w=0;u.uStormCentre1.value.w=0;
   if(!enabled||!gain||c.wxOn?.value===0||!cameraWorld){u.uShadowGain.value=0;return;}
   const r=cameraWorld.length();u.uShadowEyeDir.value.copy(cameraWorld).multiplyScalar(1/Math.max(1,r));
   u.uShadowGain.value=gain*(1-smooth(70000,160000,r-6371000));
   if(u.uShadowGain.value>.001&&r-6371000<43000)
    volumes?.writeStormShadowFootprints?.(u.uStormCentre0.value,u.uStormAxis0.value,u.uStormDims0.value,u.uStormCentre1.value,u.uStormAxis1.value,u.uStormDims1.value);
 },dispose(){
   if(!live)return;live=false;
   gainRecord.value=0;extraRecord.value=0;reverseRecords.uStormCentre0.value.w=0;reverseRecords.uStormCentre1.value.w=0;
   restoreUniforms(u,FORWARD_KEYS,savedTerrain);for(let i=0;i<reverse.length;i++)restoreUniforms(reverse[i],REVERSE_KEYS,savedReverse[i]);
   // The display/terrain owners release textures, materials and geometry.
 }};
}
