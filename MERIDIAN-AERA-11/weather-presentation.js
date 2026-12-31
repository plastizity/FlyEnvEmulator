// Weather presentation: one explicit borrower of authoritative World Weather
// fields. Owns all precipitation resources, display binding and camera optical
// history. No dynamics updates or independent weather field/clock.
import * as T from './vendor/three.module.min.js';
import {Windshield} from './windshield.js';
import {deckRegimeAt,lowDeckBounds,deckLowMask,deckMidMask,deckCellDensity} from './cloud-deck-regimes.js';
import {WEATHER_FIELD_KERNEL,inversionFog,cloudPresence,CLOUD_PRESENCE_GLSL,CLOUD_ADVECTION_GLSL,cloudLocalHumidityGLSL,cloudHumidityGLSL,middleDeckBounds} from './weather.js';
const {R,clamp,smooth,lerp,V,random32,makeState,home,fwd,right,globeShader,coastalShader,cloudField}=WEATHER_FIELD_KERNEL;
const RAIN_COUNT=420,SIDE=54;

const rainVert=`
#include <common>
#include <logdepthbuf_pars_vertex>
attribute float aHead;
uniform vec3 uPhase,uStreak;uniform float uRainLoad;
varying float vFade;
void main(){
  vec3 lattice=fract(position+uPhase)-.5;
  // Stable per-drop size differs across BOTH ends of each streak only through
  // aHead. A hard shower looks denser, not a screen full of identical slashes.
  float grain=fract(dot(position,vec3(31.34,17.71,43.13)));
  float lengthFactor=mix(.48,1.03+.20*uRainLoad,grain);
  vec3 local=lattice*54.+uStreak*(aHead-.5)*lengthFactor;
  vec4 mv=modelViewMatrix*vec4(local,1.);
  // Smoothly fade both the wrap surface and streaks too close to the eye.
  vec3 ab=abs(lattice);
  float edge=1.-smoothstep(.39,.5,max(ab.x,max(ab.y,ab.z)));
  vFade=edge*smoothstep(1.4,5.6,-mv.z)*(.57+.43*grain)*(0.20+0.80*aHead);
  gl_Position=projectionMatrix*mv;
  #include <logdepthbuf_vertex>
}`;
const rainFrag=`
#include <common>
#include <logdepthbuf_pars_fragment>
uniform float uAlpha;uniform vec3 uColor;varying float vFade;
void main(){
  #include <logdepthbuf_fragment>
  gl_FragColor=vec4(uColor,uAlpha*vFade);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
// Snow has its own slowly settling, wind-transported grains, not shortened rain
// lines. The centred draw proxy uses world displacement to cancel camera motion.
// A soft round footprint and deterministic tumbling are bounded for mobile GPUs.
const flakeVert=`
#include <common>
#include <logdepthbuf_pars_vertex>
uniform vec3 uPhase;
uniform float uClock;
varying float vFade;
void main(){
 float grain=fract(dot(position,vec3(33.17,19.71,39.08)));
 vec3 lattice=fract(position+uPhase)-.5, local=54.*lattice;
 local+=.22*vec3(sin(1.53*uClock+24.*grain),sin(.7*uClock+39.*grain),cos(1.13*uClock+45.*grain));
 vec4 mv=modelViewMatrix*vec4(local,1.);
 vec3 ab=abs(lattice);
 vFade=(1.-smoothstep(.38,.5,max(ab.x,max(ab.y,ab.z))))*smoothstep(1.3,4.,-mv.z)*(.55+.45*grain);
 gl_Position=projectionMatrix*mv;
 gl_PointSize=clamp((17.+27.*grain)*projectionMatrix[1][1]/max(1.,-mv.z),1.25,6.);
 #include <logdepthbuf_vertex>
}`;
const flakeFrag=`
#include <common>
#include <logdepthbuf_pars_fragment>
uniform float uAlpha;uniform vec3 uColor;varying float vFade;
void main(){
 #include <logdepthbuf_fragment>
 vec2 d=gl_PointCoord*2.-1.;float disk=1.-smoothstep(.18,1.,dot(d,d));
 if(disk<=.02)discard;
 gl_FragColor=vec4(uColor,uAlpha*vFade*disk);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`;
const clearOptics=()=>({label:'晴朗',cloudiness:0,precipitation:0,storm:0,humidity:0,
 haze:0,visibility:1e8,fog:0,immersion:0,deck:0,extreme:0,gust:0,rainRate:0,verticalWind:0,rainBand:0,cloudPresence:0});

// A fixed display generation owns its root and secondary material cells.
 // Hot switching into previously owned material is intentionally unsupported;
 // stale consumers must not survive under a different weather authority.
const cloudMaterialClaims=new WeakMap();
const ROOT_CLOUD_KEYS=Object.freeze(['wxAxis','wxPhase','wxHome','wxFwd','wxRight','wxCells','wxDrift','wxOn','wxGlow','wxGlowDir','uCloudBackLow','uCloudBackMid','uCloudBackHigh','uDeckMidTransport','uCloudRegimePhase']);
const SHARED_CLOUD_KEYS=Object.freeze(['wxAxis','wxPhase','wxHome','wxFwd','wxRight','wxCells','wxDrift','uCloudBackLow','uCloudBackMid','uCloudBackHigh','uCloudRegimePhase']);
const ownValue=(o,k)=>o&&Object.getOwnPropertyDescriptor(o,k)?.value;
const liveDescriptor=d=>Object.isFrozen(d)&&Number.isSafeInteger(d?.generation)&&d.generation>0&&Array.isArray(d.secondary)&&Object.isFrozen(d.secondary)&&typeof d.isCurrent==='function'&&d.isCurrent()===true;
function nativeWritableMaterial(m,keys){
 if(!m?.isShaderMaterial||Object.getPrototypeOf(m)!==T.ShaderMaterial.prototype)return false;
 for(const k of ['vertexShader','fragmentShader','visible','uniforms']){
  const d=Object.getOwnPropertyDescriptor(m,k);if(!d||!Object.hasOwn(d,'value')||!d.writable)return false;
 }
 const u=m.uniforms;
 if(!u||Object.getPrototypeOf(u)!==Object.prototype||!Object.isExtensible(u)||typeof m.vertexShader!=='string'||typeof m.fragmentShader!=='string')return false;
 for(const k of keys){const d=Object.getOwnPropertyDescriptor(u,k);if(d&&(!Object.hasOwn(d,'value')||!d.writable||!d.configurable))return false;}
 return true;
}
function oneAnchor(s,a){const i=s.indexOf(a);return i>=0&&s.indexOf(a,i+a.length)<0;}
function actualDescriptor(d){
 const u=d.root.uniforms;
 if(!d.tile?.isTexture||d.secondary.length!==2||u.uCloud!==d.textureUniform||u.uT!==d.clockUniform||u.uSun!==d.sunUniform||u.uDeckMoon!==d.moonUniform||d.textureUniform?.value!==d.tile||!Number.isFinite(d.clockUniform?.value)||!d.sunUniform?.value?.isVector3||!d.moonUniform?.value?.isVector3)return false;
 return d.secondary.every(m=>m.uniforms.uCloud===d.textureUniform&&m.uniforms.uT===d.clockUniform&&m.uniforms.uSun===d.sunUniform&&m.uniforms.uDeckMoon===d.moonUniform);
}
function preflightCloudDescriptor(d,vKey,fKey,cKey){
 if(!liveDescriptor(d)||!nativeWritableMaterial(d.root,ROOT_CLOUD_KEYS))return false;
 const root=d.root,extras=d.secondary;
 if(new Set([root,...extras]).size!==1+extras.length||extras.some(m=>!nativeWritableMaterial(m,SHARED_CLOUD_KEYS)))return false;
 if([root,...extras].some(m=>cloudMaterialClaims.has(m)))return false;
 if(!oneAnchor(root.vertexShader,vKey)||!oneAnchor(root.fragmentShader,fKey)||!oneAnchor(root.fragmentShader,cKey)||root.vertexShader.includes('float wxGlobal('))return false;
 // Explicit, no-texture synthetic hook test only (never a shadow display).
 if(d.tile===null&&extras.length===0)return true;
 if(!actualDescriptor(d))return false;
 if(!oneAnchor(root.vertexShader,'/*WX_MID_ALT*/')||!oneAnchor(root.fragmentShader,'/*WX_MID_GENUS*/')||!oneAnchor(root.fragmentShader,'vec3 field(vec3 n,float freq){')||!oneAnchor(root.fragmentShader,'vec2 drift=vec2(uT*.000016,-uT*.000009);'))return false;
 return extras.every(m=>oneAnchor(m.vertexShader,'/*WX_SECONDARY*/')&&oneAnchor(m.vertexShader,'/*WX_STRAT_ALT*/')&&!m.vertexShader.includes('float wxGlobal(')&&(!m.uniforms.uCirrusWindAxis||m.uniforms.uCirrusWindAxis.value?.isVector3));
}
function cloudWeatherClaim(d,expectedProvider=null){
 if(!d)return null;
 const token=cloudMaterialClaims.get(d.root);
 if(!token?.active||token.descriptor!==d||token.generation!==d.generation||(expectedProvider&&token.provider!==expectedProvider)||d.isCurrent()!==true)return null;
 return token;
}
// Fixed-generation reference witness. No clones, sample queries, traversal of
// texture bytes, or new render work. Numeric/weather vectors mutate IN their
// records; replacing a bound record/value or material is unsupported.
export function isCloudWeatherBinding(d,expectedProvider=null){
 const t=cloudWeatherClaim(d,expectedProvider);if(!t)return false;
 const root=d.root.uniforms;
 if(root!==t.rootUniforms||t.provider.seed!==t.seed||t.provider.renderField!==t.field||t.provider.cloudTerrainRevision!==t.terrainRevision||t.provider._groundSampler!==t.groundSampler||d.root.vertexShader!==t.rootVS||d.root.fragmentShader!==t.rootFS)return false;
 if(d.tile!==null&&(!actualDescriptor(d)||d.sunUniform.value!==t.sunValue||d.moonUniform.value!==t.moonValue||d.tile.source!==t.tileSource||d.tile.version!==t.tileVersion||d.tile.source?.version!==t.tileSourceRevision||d.tile.image?.data!==t.tileBytes))return false;
 for(const k of ROOT_CLOUD_KEYS)if(root[k]!==t.records[k])return false;
 for(const [key,value] of t.objectValues)if(root[key].value!==value)return false;
 for(let i=0;i<d.secondary.length;i++){
  const m=d.secondary[i],u=m.uniforms;if(u!==t.extraUniforms[i]||m.vertexShader!==t.extraShaders[i][0]||m.fragmentShader!==t.extraShaders[i][1])return false;
  for(const k of SHARED_CLOUD_KEYS)if(u[k]!==t.records[k])return false;
 }
 return true;
}
function saveCloudUniforms(u,keys){return Object.fromEntries(keys.filter(k=>Object.hasOwn(u,k)).map(k=>[k,u[k]]));}
function restoreCloudUniforms(u,keys,saved){for(const k of keys)delete u[k];Object.assign(u,saved);}
const nativePresentationOwners=new WeakSet();
export class WeatherPresentation{
 constructor(scene,weather,readGlassBackground=null){
  this.readGlassBackground=readGlassBackground;
  if(!weather?.renderField||typeof weather.sample!=='function')throw TypeError('WeatherPresentation requires weather source');
  Object.defineProperties(this,{weather:{value:weather,enumerable:true},field:{value:weather.renderField,enumerable:true}});
  if(new.target===WeatherPresentation)nativePresentationOwners.add(this);
  const rng=random32(this.field.precipitationSeed);
  const positions=new Float32Array(RAIN_COUNT*6),heads=new Float32Array(RAIN_COUNT*2);
  for(let i=0;i<RAIN_COUNT;i++){const x=rng(),y=rng(),z=rng(),j=i*6;
    positions[j]=positions[j+3]=x;positions[j+1]=positions[j+4]=y;positions[j+2]=positions[j+5]=z;heads[i*2+1]=1;}
  const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(positions,3));g.setAttribute('aHead',new T.BufferAttribute(heads,1));
  const ru={uPhase:{value:V()},uStreak:{value:V()},uRainLoad:{value:0},uColor:{value:new T.Color(.72,.84,.92)},uAlpha:{value:0}};
  const m=new T.ShaderMaterial({vertexShader:rainVert,fragmentShader:rainFrag,uniforms:ru,transparent:true,depthWrite:false,depthTest:true});
  this.rain=new T.LineSegments(g,m);this.rain.name='Regional precipitation';this.rain.frustumCulled=false;this.rain.visible=false;this.rain.renderOrder=8;
  const flakes=new Float32Array(RAIN_COUNT*3);
  for(let i=0;i<RAIN_COUNT;i++)for(let j=0;j<3;j++)flakes[3*i+j]=positions[6*i+j];
  const fg=new T.BufferGeometry();fg.setAttribute('position',new T.BufferAttribute(flakes,3));
  this._su={uPhase:{value:V()},uClock:{value:0},uAlpha:{value:0},uColor:{value:new T.Color(.9,.94,1.)}};
  const smat=new T.ShaderMaterial({vertexShader:flakeVert,fragmentShader:flakeFrag,uniforms:this._su,transparent:true,depthWrite:false,depthTest:true});
  this.snow=new T.Points(fg,smat);this.snow.name='Regional snowfall';this.snow.frustumCulled=false;this.snow.visible=false;this.snow.renderOrder=8.1;
  this.precipRoot=new T.Group();this.precipRoot.add(this.rain,this.snow);if(scene)scene.add(this.precipRoot);
  this._cloudMacroScratch={};this._deckBounds={};this._lowReg={};this._midReg={};this._midGeoReg={};this._deckAt={x:0,y:0,z:0};this._surfaceUnit=V();
  this._ru=ru;this._bound=null;this._saved=null;this._uniformOn={value:1};
  this._up=V();this._center=V();this._prev=V();this._delta=V();this._view=V();this._lastTime=NaN;
  this._eyeVelocity=V();this._rainCameraSample=makeState();this._opticalSample=makeState();this._optics=clearOptics();this._opticalPos=V();this._opticalOn=false;
  this._cloudTmp=new Float64Array(3);this._cloudVec=new Float64Array(3);this._disposed=false;
 }
 _shellImmersion(x,y,z,alt,humid){
  if(this._disposed)throw Error('WeatherPresentation retired');
  this._assertCloudBinding();
  const presence=cloudPresence(humid);if(presence<=0)return 0;
  const ul=this._bound?.uniforms,im=ul?.uCloud?.value?.image;
  if(!im?.data)return 0;
  // Outside either water-cloud envelope no texture lookups are needed.
  if(alt<810||alt>6070)return 0;
  const at=this._deckAt;at.x=x;at.y=y;at.z=z;
  const o=this._cloudVec,s=this._cloudTmp;
  let lowOpt=0;
  if(alt<2510){
   const lr=deckRegimeAt('low',at,humid,this.field.qLow.value,this._lowReg,this.field.phase);
   cloudField(im,x,y,z,180,this.field.qLow.value,true,o,s,this.field.phase,this._cloudMacroScratch);
   const body=.60*o[0]+.29*o[1]+.11*o[2]+(humid-.54)*.30;
   const bounds=lowDeckBounds(lr,body,o[2],this._deckBounds);
   const margin=Math.min(alt-bounds.baseM,bounds.topM-alt);
   const low=smooth(-90,Math.min(175,.49*(bounds.topM-bounds.baseM)),margin);
   if(low>0&&lr.presence>0)lowOpt=.82*low*deckLowMask(body,lr,deckCellDensity('low',at,this.field.qLow.value))*lr.presence*lerp(.30,1,smooth(.26,.64,humid));
  }
  if(alt<1220)return lowOpt;
  const mr=deckRegimeAt('mid',at,humid,this.field.qMid.value,this._midReg,this.field.phase);
  // A deep Ns slab requires a persistent *synoptic* front. Local coastal
  // showers still affect optical coverage but cannot move a 3 km slab face
  // under the camera. This matches the vertex shader's smooth world front.
  const gr=deckRegimeAt('mid',at,this.field.synoptic(x,y,z),this.field.qMid.value,this._midGeoReg,this.field.phase);
  const bounds=middleDeckBounds(im,x,y,z,this.field.qMid.value,this._deckBounds,s,gr);
  const margin=Math.min(alt-bounds.baseM,bounds.topM-alt);
  // The renderer lets exit faces contribute through a 110 m feather. Thin
  // physical clouds have less integrated depth; keep dense columns smooth.
  const depth=Math.max(0,margin+110),edge=22,width=374,den=width-edge;
  const mid=depth<=edge?depth*depth/(2*edge*den):depth>=width?1:
    depth>=width-edge?1-(width-depth)**2/(2*edge*den):(depth-edge/2)/den;
  if(mid<=0)return lowOpt;
  cloudField(im,x,y,z,3.1,this.field.qMid.value,false,o,s);const a=o[0];
  cloudField(im,x+.025*a,y-.018*a,z+.007*a,26,this.field.qMid.value,false,o,s);const b=o[0],g=o[1];
  cloudField(im,x+.002*b,y+.0007*b,z-.001*b,254,this.field.qMid.value,false,o,s);
  const d=.43*a+.39*b+.18*o[0]+.057*(o[2]-.5)+.045*(g-.5),
   cov=Math.max(smooth(.69,.98,humid)*lerp(.37,.80,smooth(.40,.61,d)),
     smooth(.482,.635,d+(humid-.50)*.35)*lerp(.26,1,smooth(.22,.70,humid)));
  return 1.-(1.-lowOpt)*(1.-.95*mid*mr.presence*deckMidMask(cov,mr,deckCellDensity('mid',at,this.field.qMid.value)));
 }
 // Camera-centric optical state. This is not a wind source and never writes to the
 // solver sample. World-space fields are continuous; the low pass only softens
 // fast view transitions. H off / vacuum reset, not a residual grey screen.
 visualState(pos,time=0,dt=0,enabled=true,volumeImmersion=0){
  if(this._disposed)throw Error('WeatherPresentation retired');
  const o=this._optics;
  const bankAir=this._bound?.uniforms.uDeckFog?.value;
  if(!enabled||!pos){bankAir?.set(0,1e8,0,0);this._opticalOn=false;o.label='晴朗';o.cloudiness=o.precipitation=o.storm=o.humidity=o.haze=o.fog=o.immersion=o.deck=o.cloudPresence=o.extreme=o.gust=o.rainRate=o.verticalWind=o.rainBand=0;o.visibility=1e8;o.liquidMmHr=o.solidMmHr=o.precipitationMmHr=0;o.liquidFraction=o.solidFraction=o.temperatureK=o.altitudeAGLM=o.altitudeMSLM=o.surfaceElevationM=null;return o;}
  const len=Math.max(1,Math.hypot(pos.x,pos.y,pos.z)),x=pos.x/len,y=pos.y/len,z=pos.z/len,alt=Math.max(0,len-R);
  const w=this.weather.sample(pos,time,this._opticalSample),h=w.humidity;
  const gap=this._opticalPos.distanceTo(pos);
  const blend=(!this._opticalOn||gap>14000||alt>18000)?1:1-Math.exp(-Math.max(0,Math.min(1,Number.isFinite(dt)?dt:0))*2.15-Math.min(6000,gap)/450.);
  this._opticalOn=true;this._opticalPos.copy(pos);
  // Low stratus/fog in humid, weakly precipitating air. A separate smooth field
  // prevents 'low altitude' or 'rain' from invariably meaning foggy. Advection
  // is world-anchored, and the ground inversion dissipates over a few hundred m.
  // Production injects the exact same signed terrain height used for ground
  // contacts. Sea/ocean uses its mean water level, not negative bathymetry.
  const msl=len-R;
  // Sampling above every possible terrain peak is unnecessary for shallow fog.
  const hGround=this.field.groundSampler()&&msl<16000?this.field.groundSampler()(this._surfaceUnit.set(x,y,z)):null;
  const ground=Number.isFinite(hGround)?Math.max(0,hGround):0,agl=msl-ground;
  o.altitudeMSLM=msl;o.surfaceElevationM=Number.isFinite(hGround)?ground:null;o.altitudeAGLM=Number.isFinite(hGround)?agl:null;
  const fog=inversionFog(this.field.axes,this.field.phase,x,y,z,h,agl);
  const deck=this._shellImmersion(x,y,z,alt,h);
  const volume=clamp(Number.isFinite(volumeImmersion)?volumeImmersion:0)*(1-smooth(12500,15500,alt));
  const immersion=1-(1-volume)*(1-deck);
  const cloudiness=w.cloudiness*(1-smooth(4200,10500,alt));
  // Occupancy is not extinction: optically thin edges keep clear gaps blue.
  // The optically thick core still rapidly closes the scene visibility.
  const opticalCore=immersion*(.17+.83*immersion);
  const haze=1-(1-w.haze)*(1-.96*fog)*(1-.985*opticalCore);
  // Blend extinction rather than distances: a fractional dense fog bank must
  // be observable before the arbitrary 140 km clear-air distance is traversed.
  const inv=1/Math.max(150,w.visibility)+fog/340+immersion*immersion*(.12+.88*immersion)/82;
  const oldInv=1/o.visibility;
  o.visibility=blend===1?1/inv:1/lerp(oldInv,inv,blend);
  o.cloudiness=lerp(o.cloudiness,cloudiness,blend);o.precipitation=lerp(o.precipitation,w.precipitation,blend);
  o.storm=lerp(o.storm,w.storm,blend);o.humidity=lerp(o.humidity,h,blend);
  o.fog=lerp(o.fog,fog,blend);o.haze=lerp(o.haze,haze,blend);o.immersion=lerp(o.immersion,immersion,blend);o.cloudPresence=lerp(o.cloudPresence,w.cloudPresence,blend);
  bankAir?.set(o.haze,o.visibility,o.immersion,o.fog);
  o.deck=lerp(o.deck,deck,blend);o.extreme=lerp(o.extreme,w.extreme,blend);o.gust=lerp(o.gust,w.gust,blend);
  o.rainRate=lerp(o.rainRate,w.rainRate,blend);o.verticalWind=lerp(o.verticalWind,w.verticalWind,blend);o.rainBand=lerp(o.rainBand,w.rainBand,blend);
  o.temperatureK=w.temperatureK;o.liquidFraction=w.liquidFraction;o.solidFraction=w.solidFraction;
  o.liquidMmHr=w.liquidMmHr;o.solidMmHr=w.solidMmHr;o.precipitationMmHr=w.precipitationMmHr;
  o.label=alt>=80000?'太空':o.immersion>.46?'云中':o.fog>.50?'雾':alt>11600-4650*y*y?(h>.58?'云层上方':'高空晴朗'):
    alt>=8900?(h>.58?'高空薄云':'高空晴朗'):o.extreme>.68&&o.rainRate>38?(w.solidFraction>.8?'强降雪':w.solidFraction>.20?'强雨夹雪':'强对流暴雨'):o.storm>.36?(w.solidFraction>.8?'风雪':'雷暴'):o.precipitation>.16?(w.solidFraction>.8?'降雪':w.solidFraction>.20?'雨夹雪':'阵雨'):o.cloudiness>.52?'阴天':o.cloudiness>.12?'少云':'晴朗';
  return o;
 }
 bindSkyOptics(mat,look=this._optics,quality='standard'){
  const u=mat?.uniforms;if(!u?.uWeatherOptics)return;
  this._assertCloudBinding();
  u.uWeatherHaze.value=look.haze;
  u.uWeatherOptics.value.set(look.fog,look.immersion,look.storm,look.cloudiness);
  const cu=this._bound?.uniforms;u.uOptHumidity.value=look.humidity;
  if(cu?.wxPhase)for(const key of ["wxAxis","wxPhase","wxHome","wxFwd","wxRight","wxCells","wxDrift"])if(u[key]!==cu[key])u[key]=cu[key];
  if(cu?.uT)u.uOptCloudTime.value=cu.uT.value;if(cu?.uCloudRegimePhase&&u.uCloudRegimePhase)u.uCloudRegimePhase.value.copy(cu.uCloudRegimePhase.value);
  if(cu?.uCloud)u.uOptCloud.value=cu.uCloud.value;if(cu?.uCloudBackLow)u.uCloudBackLow=cu.uCloudBackLow;
  u.uOptShaftGain.value=!this._opticalOn||!cu?.uCloud||quality==='low'||quality==='off'?0:quality==='high'?1:.82;
 }
 bindCloudMaterial(descriptor){
  if(this._disposed)return false;
  if(this._bound)return this._cloudBinding===descriptor&&isCloudWeatherBinding(descriptor,this.weather);
  const vKey='vNormal=normalize(position);',fKey='float alpha=cov*',cKey='gl_FragColor=vec4(color,alpha);';
  if(!preflightCloudDescriptor(descriptor,vKey,fKey,cKey))return false;
  const mat=descriptor.root,extras=descriptor.secondary;
  const rootVertex=globeShader+'\n'+cloudLocalHumidityGLSL+'\n'+mat.vertexShader.replace(vKey,vKey+'\n  vWxFront=wxGlobal(vNormal);').replace('/*WX_MID_ALT*/','midHum=vWxFront;');
  // Preserve the existing field's wisps; regional humidity controls coverage and
  // deck darkness rather than replacing procedural cloud shapes by flat circles.
  const rootFragment=CLOUD_PRESENCE_GLSL+CLOUD_ADVECTION_GLSL+'\nuniform vec3 wxGlowDir;uniform float wxGlow;uniform vec4 uCloudBackMid;\n'+coastalShader+'\n'+mat.fragmentShader
    .replace('/*WX_MID_GENUS*/','mh=wxOn>.5?wxHumidity(n):.5; if(wxOn>.5)midPresence=meridianCloudPresence(mh)*meridianMidSupport(vMidMacro,mh);')
    .replace('vec3 field(vec3 n,float freq){','vec3 field(vec3 n,float freq){n=meridianAdvect(n,uCloudBackMid);')
    .replace('vec2 drift=vec2(uT*.000016,-uT*.000009);','vec2 drift=vec2(0.);').replace(fKey,`float wx=${mat.fragmentShader.includes('/*WX_MID_GENUS*/')?'mh':'wxOn>.5?wxHumidity(n):.5'};
  if(wxOn>.5){
    // Dense frontal clouds still use the shell's density field. An
    // irregular backing softens coverage limits instead of circular white disks.
    float backing=smoothstep(.69,.98,wx)*mix(.37,.80,smoothstep(.40,.61,d));
    float fieldCoverage=smoothstep(.482,.635,d+(wx-.50)*.35);
    // A frontal veil over a dry/broken region must leave actual blue openings.
    cov=midPresence*meridianDeckMidMask(max(backing,fieldCoverage*mix(.26,1.,smoothstep(.22,.70,wx))),strata,acCell.x);
  }
  float alpha=cov*`).replace(cKey,`if(wxOn>.5){
    color*=mix(vec3(1.),vec3(.49,.57,.66),smoothstep(.70,.995,wx));
    if(wxGlow>.001&&wx>.77){
      vec3 offset=(n-wxGlowDir)*6371.;
      float spot=(1.-smoothstep(5.,121.,dot(offset,offset)))*smoothstep(3000.,10500.,length(vRelCamera));
      color+=vec3(.13,.147,.185)*wxGlow*spot*smoothstep(.77,.96,wx);
    }
  }
  `+cKey);
  const rootRecords={wxAxis:{value:this.field.axes},wxPhase:{value:this.field.phase},wxHome:{value:home},wxFwd:{value:fwd},wxRight:{value:right},wxCells:{value:this.field.cells},wxDrift:{value:this.field.drift},wxOn:this._uniformOn,wxGlow:this.field.bright,wxGlowDir:this.field.brightDir,uCloudBackLow:this.field.qLow,uCloudBackMid:this.field.qMid,uCloudBackHigh:this.field.qHigh,uDeckMidTransport:this.field.qMid,uCloudRegimePhase:{value:this.field.phase}};
  // For the cheaper low/high passes, interpolate the same seeded global fronts
  // and local cells at cap vertices. No extra weather texture or CPU wind model.
  // Stage every string, saved record and axis before touching ANY material.
  const saved=[mat.vertexShader,mat.fragmentShader],savedRoot=saveCloudUniforms(mat.uniforms,ROOT_CLOUD_KEYS),mainVisible=mat.visible;
  const extraWx=cloudHumidityGLSL;
  const savedExtras=extras.map(m=>[m,m.vertexShader,m.visible,saveCloudUniforms(m.uniforms,SHARED_CLOUD_KEYS),m.uniforms.uCirrusWindAxis?.value.clone()]);
  const extraVertex=extras.map(m=>extraWx+'\n'+m.vertexShader.replace('/*WX_SECONDARY*/','vHumidity=wxGlobal(n);').replace('/*WX_STRAT_ALT*/','hh=meridianRegionalHumidity(n,vHumidity);'));
  try{
   mat.vertexShader=rootVertex;mat.fragmentShader=rootFragment;Object.assign(mat.uniforms,rootRecords);
   for(let i=0;i<extras.length;i++){
    const m=extras[i];if(m.uniforms.uCirrusWindAxis)m.uniforms.uCirrusWindAxis.value.copy(this.field.upperAxis);
    m.vertexShader=extraVertex[i];
    for(const k of SHARED_CLOUD_KEYS)m.uniforms[k]=rootRecords[k];
    m.visible=this._uniformOn.value>.5;m.needsUpdate=true;
   }
   mat.visible=this._uniformOn.value>.5;mat.needsUpdate=true;
  }catch(error){
   // Normal native writable cells passed preflight. If a host operation
   // throws, restore the group before propagating the boot failure.
   mat.vertexShader=saved[0];mat.fragmentShader=saved[1];restoreCloudUniforms(mat.uniforms,ROOT_CLOUD_KEYS,savedRoot);mat.visible=mainVisible;mat.needsUpdate=true;
   for(const [m,vs,visible,u,axis] of savedExtras){m.vertexShader=vs;restoreCloudUniforms(m.uniforms,SHARED_CLOUD_KEYS,u);m.visible=visible;if(axis)m.uniforms.uCirrusWindAxis.value.copy(axis);m.needsUpdate=true;}
   throw error;
  }
  const token={active:true,descriptor,generation:descriptor.generation,provider:this.weather,field:this.field,records:rootRecords,rootUniforms:mat.uniforms,extraUniforms:extras.map(m=>m.uniforms),objectValues:Object.entries(rootRecords).filter(([,record])=>record.value&&typeof record.value==='object').map(([k,record])=>[k,record.value]),sunValue:descriptor.sunUniform?.value,moonValue:descriptor.moonUniform?.value,seed:this.weather.seed,terrainRevision:this.weather.cloudTerrainRevision,groundSampler:this.field.groundSampler(),rootVS:mat.vertexShader,rootFS:mat.fragmentShader,extraShaders:extras.map(m=>[m.vertexShader,m.fragmentShader]),tileSource:descriptor.tile?.source,tileVersion:descriptor.tile?.version,tileSourceRevision:descriptor.tile?.source?.version,tileBytes:descriptor.tile?.image?.data};
  for(const m of [mat,...extras])cloudMaterialClaims.set(m,token);
  this._cloudBinding=descriptor;this._cloudClaim=token;
  this._saved=saved;this._cloudSavedUniforms=savedRoot;this._extraSaved=savedExtras;this._mainVisible=mainVisible;
  this._bound=mat;return true;
 }
 _assertCloudBinding(){if(this._bound&&!isCloudWeatherBinding(this._cloudBinding,this.weather))throw Error('Stale global-cloud weather generation');}
 _unbindCloud(){if(!this._bound)return;
  const m=this._bound;[m.vertexShader,m.fragmentShader]=this._saved;
  restoreCloudUniforms(m.uniforms,ROOT_CLOUD_KEYS,this._cloudSavedUniforms);this._cloudSavedUniforms=null;
  for(const [extra,vs,visible,saved,axis] of this._extraSaved||[]){
    extra.vertexShader=vs;extra.visible=visible;restoreCloudUniforms(extra.uniforms,SHARED_CLOUD_KEYS,saved);if(axis)extra.uniforms.uCirrusWindAxis.value.copy(axis);
    extra.needsUpdate=true;
  }
  m.visible=this._mainVisible;this._extraSaved=null;
  m.needsUpdate=true;this._bound=null;this._saved=null;
  if(this._cloudClaim){this._cloudClaim.active=false;this._cloudClaim.descriptor=null;this._cloudClaim.provider=null;this._cloudClaim.field=null;this._cloudClaim.records=null;this._cloudClaim.objectValues=null;this._cloudClaim.rootUniforms=null;this._cloudClaim.extraUniforms=null;this._cloudClaim.sunValue=null;this._cloudClaim.moonValue=null;this._cloudClaim.groundSampler=null;this._cloudClaim.rootVS=null;this._cloudClaim.rootFS=null;this._cloudClaim.extraShaders=null;this._cloudClaim.tileSource=null;this._cloudClaim.tileBytes=null;}this._cloudBinding=null;this._cloudClaim=null;
 }
 update(flight,origin,dt,mode,camera,enabled=true,preSample=null,worldWeatherTime=undefined,low=false){
  if(this._disposed)throw Error('WeatherPresentation retired');
  if(this.windshield)this.windshield.mesh.visible=false;
  const time=Number.isFinite(worldWeatherTime)?worldWeatherTime:(Number.isFinite(flight?.time)?flight.time:0);
  this._assertCloudBinding();
  this._uniformOn.value=enabled?1:0;
  if(this._bound){this._bound.visible=!!enabled;
    for(const m of this._cloudBinding.secondary)m.visible=!!enabled;} // H off: zero cloud draws; keep clear-sky atmosphere.
  if(!enabled||!flight?.pos||!camera){
   this.windshield?.reset();this.rain.visible=this.snow.visible=false;this._lastTime=NaN;return null;
  }
  // The player can orbit far above a craft still in rain. Rain belongs to the
  // camera medium; close chase/cockpit retains the existing simulation sample.
  const eye=this._center.copy(camera.position).add(origin);
  const remoteEye=eye.distanceToSquared(flight.pos)>10000;
  const w=remoteEye?this.weather.sample(eye,time,this._rainCameraSample):(preSample||this.weather.sample(flight.pos,time,this.weather.current));
  // Advance the cloud field to rendered time even if physics used its pre-step sample.
  this.field.publish(time);
  const dry=w.precipitation<=.012;
  if(dry){
   this.rain.visible=this.snow.visible=false;this._lastTime=NaN;
   if(!this.windshield?.wetness)return w;
  }
  const c=this._center,up=this._up.copy(remoteEye?eye:flight.pos).normalize(),ru=this._ru,mesh=this.rain;
  const light=this._bound?.uniforms?.uSun?.value;
  const lit=light?smooth(-.13,.26,up.dot(light)):.85;
  camera.getWorldDirection(this._view);
  // A passing shower stops feeding the glass immediately. The existing
  // drops finish their travel and cold deposits soften on their own clock.
  if(mode===1&&!remoteEye&&flight.profile&&!flight.aerostat&&flight.profile.id!=='outrigger'&&!flight.crashed){
   this.windshield??=new Windshield(this.precipRoot,random32(this.field.precipitationSeed^0x5e5517),
    this.readGlassBackground);
   this.windshield.update(time,w,up,flight.vel,camera,lit,low,flight.profile);
  }else if(this.windshield&&(dry||this.windshield.profile!==flight.profile))this.windshield.reset();
  if(dry)return w;
  // Rebasing only the mesh, not the meteorology, prevents jitter at Earth radii.
  mesh.position.copy(camera.position).addScaledVector(this._view,7);
  c.copy(mesh.position).add(origin);
  const ds=Number.isFinite(this._lastTime)&&time>=this._lastTime?Math.min(20,time-this._lastTime):0;
  const total=w.precipitationMmHr??w.rainRate??0,solid=w.solidFraction??0,liquid=w.liquidFraction??(1-solid);
  const terminal=lerp(7.8,15.7,smooth(.5,75,total));
  const camVel=this._eyeVelocity;
  if(ds>.00001&&this._prev.distanceToSquared(c)<(1400*ds+35)**2)camVel.copy(c).sub(this._prev).multiplyScalar(1/ds);
  else if(!remoteEye&&flight.vel)camVel.copy(flight.vel);else camVel.set(0,0,0);
  if(Number.isFinite(this._lastTime)&&time>=this._lastTime){
    const disp=this._delta.copy(w.wind).addScaledVector(up,-terminal).multiplyScalar(ds);
    disp.add(this._prev).sub(c).multiplyScalar(1/SIDE);
    const phase=ru.uPhase.value;phase.add(disp);phase.set(phase.x-Math.floor(phase.x),phase.y-Math.floor(phase.y),phase.z-Math.floor(phase.z));
    // Freeze at pause and use the SAME wind and origin-rebase displacement,
    // but with a physically different settling speed for flakes.
    const sp=this._su.uPhase.value;
    disp.copy(w.wind).addScaledVector(up,-1.4).multiplyScalar(ds).add(this._prev).sub(c).multiplyScalar(1/SIDE);
    sp.add(disp);sp.set(sp.x-Math.floor(sp.x),sp.y-Math.floor(sp.y),sp.z-Math.floor(sp.z));
  }else{ru.uPhase.value.set(0,0,0);this._su.uPhase.value.set(0,0,0);}
  this._prev.copy(c);this._lastTime=time;mesh.visible=liquid>.001;this.snow.visible=solid>.001;
  this.snow.position.copy(mesh.position);
  const v=ru.uStreak.value.copy(w.wind).addScaledVector(up,-terminal).sub(camVel);
  const speed=v.length();v.multiplyScalar(speed>0?Math.min(3.4,Math.max(.28,speed*.021))/speed:0);
  const rainLoad=1-Math.exp(-(w.rainRate||0)/29);ru.uRainLoad.value=rainLoad;
  ru.uAlpha.value=smooth(.012,.12,w.precipitation)*(.18+.31*rainLoad+.10*(w.extreme||0))*(.35+.65*lit);
  ru.uColor.value.setRGB(.25+.42*lit,.34+.46*lit,.45+.42*lit);
  mesh.geometry.setDrawRange(0,2*Math.round(18+(RAIN_COUNT-18)*Math.min(1,.68*w.precipitation+.32*rainLoad)));
  ru.uAlpha.value*=liquid;
  const su=this._su;su.uClock.value=time%(200*Math.PI);su.uAlpha.value=solid*smooth(.012,.12,w.precipitation)*(.53+.38*rainLoad)*(.27+.73*lit);
  su.uColor.value.setRGB(.31+.65*lit,.39+.59*lit,.51+.49*lit);
  this.snow.geometry.setDrawRange(0,Math.round(28+(RAIN_COUNT-28)*Math.min(1,.66*w.precipitation+.34*rainLoad)));
  return w;
 }
 dispose(){if(this._disposed)return;this._disposed=true;let fault=null;
  this.readGlassBackground=null;
  const tasks=[()=>this._unbindCloud(),()=>this.precipRoot.removeFromParent(),()=>this.windshield?.dispose(),...([this.rain,this.snow].flatMap(m=>[()=>m.geometry.dispose(),()=>m.material.dispose()])),()=>this.precipRoot.clear()];
  for(const run of tasks)try{run();}catch(err){fault??=err;}if(fault)throw fault;
 }
}

const nativeVisualState=WeatherPresentation.prototype.visualState,nativeSkyBinder=WeatherPresentation.prototype.bindSkyOptics;
export function hasNativeWeatherPresentation(display,weather){
 if(!nativePresentationOwners.has(display)||Object.getPrototypeOf(display)!==WeatherPresentation.prototype)return false;
 const data=(o,k)=>Object.getOwnPropertyDescriptor(o,k)?.value;
 const method=k=>Object.getOwnPropertyDescriptor(display,k)??Object.getOwnPropertyDescriptor(WeatherPresentation.prototype,k);
 return data(display,'weather')===weather&&data(display,'field')===data(weather,'renderField')&&data(display,'_disposed')===false&&
   method('visualState')?.value===nativeVisualState&&method('bindSkyOptics')?.value===nativeSkyBinder;
}
