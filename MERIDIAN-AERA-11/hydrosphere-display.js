// Hydrosphere display owner. Shared native land/ocean shader still draws once.
// Owns visual ocean packets, optical atlas/time/chart offsets and the
// visible wave-frame shader binding, not authoritative ocean/vehicle physics.
import * as T from './vendor/three.module.min.js';
import {R} from './terrain.js';
import {createSeaEnvironment,sampleSeaEnvironment,mixSeaHistory,configureSea,createOceanWaveFrame,writeOceanWaveFrame} from './ocean-waves.js';
import {RegionalSeaDisplay} from './regional-ocean.js';
import {seaIceCoverage} from './cryosphere.js';
import {CRYOSPHERE_GLSL} from './cryosphere-display.js';
const sat = x => x < 0 ? 0 : x > 1 ? 1 : x;
const mix = (a,b,t) => a + (b-a)*t;
function sm(a,b,x) {const u=sat((x-a)/(b-a));return u*u*(3-2*u);}
// V20 ocean optics: distinct from the CPU/GPU displacement/buoyancy contract.
// This is a smoothly wrapped, band-limited slope/crest/energy atlas, generated
// once from independent periodic harmonics (not imagery and no FFT per frame).
// Positive differential slopes and height ridges share phases; encoded slopes
// have zero mean so mip reduction tends to a flat, stable far-field normal.
const OCEAN_CHARTS=[
 [[-.123,.707,-.696],[-.535,.552,.640],3900,1.7,-12.8],
 [[.631,-.205,.749],[.382,.916,-.112],660,-1.6,-5.7],
 [[-.535,.552,.640],[.402,.791,-.457],72,.33,-1.38],
 [[.631,-.205,.749],[.382,.916,-.112],8.7,-.34,-.61]
]; // region/wave train, directional chop, capillary detail: metres and m/s
const periodic=x=>x-Math.floor(x);let bakedOcean=null;
function makeOceanAtlas(){
 const n=256;
 if(!bakedOcean){const pix=new Uint8Array(n*n*4),m=4096,trig=new Float32Array(m);
  for(let i=0;i<m;i++)trig[i]=Math.sin(i*2*Math.PI/m);
  const sn=q=>trig[(q*m|0)&(m-1)],cs=q=>trig[((q*m|0)+m/4)&(m-1)];
  // Integer wave vectors tile exactly. Differing crossing angles and a slow
  // periodic distortion interrupt the train instead of painting parallel stripes.
  const modes=[[1,4,.86,.37],[-2,5,.74,.20],[2,7,.56,.62],[-1,9,.43,.77],
   [3,11,.36,.16],[-3,14,.29,.51],[4,17,.19,.27],[-3,21,.115,.88],
   [5,24,.095,.43],[4,-2,.36,.10],[6,-3,.25,.47],[9,2,.14,.94],[-5,5,.22,.73]];
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){const u=i/n,v=j/n,idx=(j*n+i)*4;
   const U=u+.036*sn(v+u+.13)+.011*sn(v*3-u+.26),V=v+.037*sn(u*2-v+.82)+.021*sn(u+v*2+.48);
   const group=.52+.27*sn(u-v+.31)+.15*sn(u+3*v+.43)+.06*sn(3*u+2*v+.91);
   const life=.69+.37*group;let h=0,dx=0,dy=0;
   for(let k=0;k<modes.length;k++){const q=modes[k],th=q[0]*U+q[1]*V+q[3],c=q[2]*cs(th);
    h+=q[2]*sn(th);dx+=c*q[0];dy+=c*q[1];}
   // Channel B locates crests, not generic white noise. Its thin positive side
   // breaks into foam only where a second independent scale and sea state agree.
   const h01=sat(.45+h*life*.23),breaker=sm(.48,.92,h01);
   pix[idx]=Math.round(255*sat(.5+dx*life*.054));pix[idx+1]=Math.round(255*sat(.5+dy*life*.022));
   pix[idx+2]=Math.round(255*breaker);pix[idx+3]=Math.round(255*sat(group));
  }bakedOcean=pix;
 }
 const tex=new T.DataTexture(bakedOcean,n,n,T.RGBAFormat);tex.name='Ocean / periodic slope, crest and wave-group energy';
 tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.minFilter=T.LinearMipmapLinearFilter;tex.magFilter=T.LinearFilter;tex.generateMipmaps=true;tex.needsUpdate=true;return tex;
}
const oceanVec=a=>'vec3('+a.map(x=>x.toFixed(9)).join(',')+')';
export const oceanConstants=OCEAN_CHARTS.map((s,i)=>'const vec3 OA'+i+'='+oceanVec(s[0])+',OB'+i+'='+oceanVec(s[1])+';').join('\n');
function fillOceanChart(out,start,chart,p,t){const [a,b,L,du,dv]=chart;
 out.setComponent(start,periodic((a[0]*p.x+a[1]*p.y+a[2]*p.z+du*t)/L));
 out.setComponent(start+1,periodic((b[0]*p.x+b[1]*p.y+b[2]*p.z+dv*t)/L));}
// Select a separate program only for marine scenes. Flight retains the original
// shader text: no new material branch, geometry or water pass while flying.
export const marineWaveGLSL=`
 uniform vec3 uWPhase,uWKX,uWKZ,uWAmp,uWAxisX,uWAxisZ;
 uniform vec3 uWPhaseB,uWKXB,uWKZB,uWAmpB,uWChop,uWChopB;
 uniform float uWGerstner;
 vec2 marineXY(vec3 local){return vec2(dot(local,uWAxisX),dot(local,uWAxisZ));}
 vec3 marinePhase(vec2 xz){return uWPhase+uWKX*xz.x+uWKZ*xz.y;}
 // Two Newton steps invert the six-mode displaced horizontal chart. No
 // mesh slides through the shore; Eulerian hull queries solve the same map.
 void meridianGerstnerInverse(vec2 target,out vec3 sa,out vec3 sb,out vec3 ca,out vec3 cb,out vec3 J){
  vec2 q=target;
  for(int it=0;it<3;it++){
   vec3 pa=marinePhase(q),pb=uWPhaseB+uWKXB*q.x+uWKZB*q.y;
   sa=sin(pa);sb=sin(pb);ca=cos(pa);cb=cos(pb);
   vec3 a=uWChop*sa,b=uWChopB*sb;
   J=vec3(1.-dot(a,uWKX*uWKX)-dot(b,uWKXB*uWKXB),-dot(a,uWKX*uWKZ)-dot(b,uWKXB*uWKZB),1.-dot(a,uWKZ*uWKZ)-dot(b,uWKZB*uWKZB));
   if(it<2){vec3 ga=uWChop*ca,gb=uWChopB*cb;
    vec2 d=q-target+vec2(dot(ga,uWKX)+dot(gb,uWKXB),dot(ga,uWKZ)+dot(gb,uWKZB));
    q-=vec2(J.z*d.x-J.y*d.y,J.x*d.y-J.y*d.x)/max(.05,J.x*J.z-J.y*J.y);}
  }
 }
 float marineHeight(vec2 xz){if(uWGerstner<.5)return dot(uWAmp,sin(marinePhase(xz)));
  vec3 sa,sb,ca,cb,J;meridianGerstnerInverse(xz,sa,sb,ca,cb,J);return dot(uWAmp,sa)+dot(uWAmpB,sb);}
 // One chart inversion supplies both elevation and the Eulerian gradient.
 vec3 marineProfile(vec2 xz,out float compression){compression=0.;if(uWGerstner<.5){vec3 phase=marinePhase(xz),a=uWAmp*cos(phase);
   return vec3(dot(uWAmp,sin(phase)),dot(a,uWKX),dot(a,uWKZ));}
  vec3 sa,sb,ca,cb,J;meridianGerstnerInverse(xz,sa,sb,ca,cb,J);vec3 a=uWAmp*ca,b=uWAmpB*cb;
  vec2 g=vec2(dot(a,uWKX)+dot(b,uWKXB),dot(a,uWKZ)+dot(b,uWKZB));
  float jacobian=J.x*J.z-J.y*J.y;
  compression=max(0.,1.-jacobian);
  return vec3(dot(uWAmp,sa)+dot(uWAmpB,sb),vec2(J.z*g.x-J.y*g.y,J.x*g.y-J.y*g.x)/max(.05,jacobian));}
 vec3 marineProfile(vec2 xz){float compression;return marineProfile(xz,compression);}
 // Linear tangent of the three longer trains beyond the displaced grid.
 vec2 marineFarSlope(vec2 xz){vec3 a=uWAmp*cos(marinePhase(xz));return vec2(dot(a,uWKX),dot(a,uWKZ));}
 vec2 marineSlope(vec2 xz){return marineProfile(xz).yz;}

`;
export function makeOceanWaveUniforms(){const u={uWGerstner:{value:0}};for(const k of ['uWPhase','uWKX','uWKZ','uWAmp','uWAxisX','uWAxisZ','uWPhaseB','uWKXB','uWKZB','uWAmpB','uWChop','uWChopB'])u[k]={value:new T.Vector3()};return u;}
export function transportOceanWaves(wu,f,gain=1){const active=f.count===6;wu.uWGerstner.value=active?1:0;
 for(const [name,arr] of [['uWPhase',f.phase],['uWKX',f.kX],['uWKZ',f.kZ],['uWAmp',f.amplitude],['uWChop',f.chop]]){
  wu[name].value.fromArray(arr);wu[name+'B'].value.fromArray(arr,3);}
 wu.uWAmp.value.multiplyScalar(gain);wu.uWAmpB.value.multiplyScalar(gain);return wu;}
// Local approximation to the broken reflection of a waterline and the
// shade it casts on short waves. Only the vessel variant pays for it.
// XYZ are expressed in the current floating origin, dimensions in metres.
export const waterSkyGLSL=`
 vec3 waterSky(float elevation,float raySun,float mu,float day){
   float h=clamp(elevation,0.,1.),band=exp(-4.1*h),toward=pow(max(0.,raySun),3.);
   float low=(1.-smoothstep(.018,.34,mu))*smoothstep(-.16,-.035,mu);
   vec3 top=mix(vec3(.035,.072,.154),vec3(.056,.152,.293),smoothstep(-.02,.42,mu));
   vec3 edge=mix(vec3(.32,.445,.551),mix(vec3(.255,.267,.352),vec3(.85,.354,.154),toward),low);
   vec3 radiance=mix(vec3(.0018,.0045,.011),mix(top,edge,band),day);
   radiance*=mix(.52,1.,smoothstep(-.17,.09,elevation));
   return mix(radiance,mix(vec3(.007,.012,.023),vec3(.32,.38,.435),day),uWeatherHaze*.64);
 }
`;
const vesselBindings=`
#define MERIDIAN_WATERLINE
uniform vec4 uWaterGrid,uWaterShelf,uSeaLight;
`;
export const hullOpticsGLSL=vesselBindings+`
uniform vec4 uHullPosition,uHullHeading,uHullShape;
uniform vec3 uHullPaint;
uniform vec4 uSeaSky,uSeaBreeze;
uniform sampler2D uSeaDome;
vec2 hullIntercept(vec3 q,vec3 mirror,vec3 sun,vec3 size){
 // Squared distances of two half-rays to the unit sphere. Subtract
 // the squared projections without normalising the rays separately.
 vec3 r=mirror/size,s=sun/size,v=q/size;
 vec2 along=max(vec2(0.),-vec2(dot(r,v),dot(s,v)));
 vec2 d2=dot(v,v)-along*along/max(vec2(1.e-8),vec2(dot(r,r),dot(s,s)));
 return 1.-smoothstep(vec2(.64,.46),vec2(1.26,1.52),d2);
}
vec3 waterline(vec3 water,vec3 position,vec3 up,vec3 mirror,vec3 sun,
                float fresnel,float day,float direct,float ripple){
 if(uHullPosition.w<=0.)return water;
 vec3 toWater=position-uHullPosition.xyz;
 float len=uHullHeading.w;
 if(dot(toWater,toWater)>len*len*9.)return water;
 mat3 frame=mat3(cross(uHullHeading.xyz,up),up,uHullHeading.xyz);
 vec3 point=toWater*frame,direction=mirror*frame,key=sun*frame;
 float halfBeam=uHullShape.x,height=uHullShape.y,family=uHullShape.z;
 vec3 size=vec3(halfBeam,height*.82,len*1.035);
 vec3 delta=point-vec3(0.,.18*height,-.035*len);
 vec2 mask=vec2(0.);
 if(family!=2.)mask=hullIntercept(delta,direction,key,size);
 if(family==1.||family==2.){
  // The outriggers of a wave piercer lie aft. A catamaran has a clear
  // water channel through the middle, with the bridge high above it.
  bool twin=family==2.;
  vec3 offset=vec3(twin?7.38:3.57,0.,0.);
  vec3 pontoon=twin?vec3(.85,2.65,len):vec3(.51,1.12,len*.34);
  vec3 loc=point-vec3(0.,twin?.78:.25,twin?0.:-8.2);
  mask=max(mask,hullIntercept(loc-offset,direction,key,pontoon));
  mask=max(mask,hullIntercept(loc+offset,direction,key,pontoon));
 }
 vec3 cabin=vec3(.77*halfBeam,uHullShape.w,len*.52);
 vec2 upper=hullIntercept(point-vec3(0.,height+uHullShape.w*.34,-.04*len),direction,key,cabin);
 mask=max(mask,upper);
 mask*=uHullPosition.w*(1.-smoothstep(2.,3.,length(toWater)/len));
 // The sun shadow cuts the glint. The sky lobe is partially replaced by
 // the darker boot stripe, broken by the same normal as the sky image.
 float below=smoothstep(.0,.19,key.y);
 water*=1.-.54*mask.y*below*direct;
 vec3 paint=uHullPaint.rgb*day*(.17+.52*direct)*(.53+.66*ripple);
 paint*=mix(vec3(1.24,.80,.57),vec3(1.),smoothstep(.02,.36,key.y));
 // Under steep viewing angles only the dark strip of hull at the
 // waterline is reflected. The cabin and deck carry the warmer paint.
 paint*=.16+.84*upper.x;
 float visible=mask.x*smoothstep(-.10,.10,direction.y);
 return mix(water,water*.28+paint*(.048+fresnel),visible*.79);
}
`;
const waterVariants=new WeakMap();
const airWavesVisible=(alt,y,active)=>alt<(active?870:745)&&seaIceCoverage(y)<1;
export function useMarineSurfaceShader(mat,on,uniforms){
 if(!mat?.isShaderMaterial)return;
 let v=waterVariants.get(mat);if(!v&&!on)return;
 if(!v){
  const vert=mat.vertexShader,frag=mat.fragmentShader;
  const mVert=marineWaveGLSL+CRYOSPHERE_GLSL+vert.replace('gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);',`
   vec3 loc=position;float nearSq=dot(vEye,vEye);
   bool displace=aShelf<0.&&nearSq<490000.;
   #ifdef MERIDIAN_WATERLINE
    displace=displace&&uWaterGrid.w<=0.;
   #endif
   if(displace){
    float shore=(1.-smoothstep(-.00012,0.,aShelf))*(uWGerstner>.5?1.:1.-meridianSeaIce(aRadial.y));
    float dh=marineHeight(marineXY(wp.xyz))*shore*(1.-smoothstep(140.,700.,sqrt(nearSq)));
    loc+=aRadial*dh;vEye-=aRadial*dh;
   }
   gl_Position=projectionMatrix*modelViewMatrix*vec4(loc,1.);
  `);
  const mFrag=marineWaveGLSL+frag.replace('float steep=',`
   // Analytic near-field normals give rounded crests even on larger triangles.
   float waterWeight=0.;
   if(vShelf<0.&&dist<700.){
    waterWeight=(1.-smoothstep(-.00012,0.,vShelf))*(uWGerstner>.5?1.:1.-ice)*(1.-smoothstep(140.,700.,dist));
    vec2 slope;
    #ifdef MERIDIAN_WATERLINE
     if(uWaterGrid.w>0.)slope=marineFarSlope(marineXY(cameraPosition-vEye));else
    #endif
    slope=marineSlope(marineXY(cameraPosition-vEye));
    seaNormal=normalize(N-waterWeight*(slope.x*uWAxisX+slope.y*uWAxisZ));
    n=normalize(mix(seaNormal,vNorm,land));
   }
   float steep=`);
  const vesselVert=vesselBindings+mVert;
  v={vert,frag,mVert,mFrag,vesselVert,vesselFrag:hullOpticsGLSL+mFrag,on:false};waterVariants.set(mat,v);
 }
 if(v.on===!!on&&(!on||v.bound===uniforms))return;
 if(v.bound)for(const [key,record] of Object.entries(v.bound)){
  if(mat.uniforms[key]===record)delete mat.uniforms[key];
 }
 v.on=!!on;v.bound=on?uniforms:null;
 if(on)Object.assign(mat.uniforms,uniforms);
 const fragment=on?(uniforms.uHullPosition?v.vesselFrag:v.mFrag):v.frag;
 if(mat.fragmentShader!==fragment){
  mat.vertexShader=on?(uniforms.uHullPosition?v.vesselVert:v.mVert):v.vert;mat.fragmentShader=fragment;mat.needsUpdate=true;
 }
}
// A terminal receiver will not draw again. Retire only the exact native
// wet variant and its borrowed records; do not bump a shader program version,
// delete a receiver-owned replacement uniform, or restore unrecognized sources.
function retireMarineSurfaceShader(mat){
 const v=waterVariants.get(mat);if(!v)return;
 waterVariants.delete(mat);
 if(!v.on)return;
 if(mat.vertexShader===v.mVert||mat.vertexShader===v.vesselVert)mat.vertexShader=v.vert;
 if(mat.fragmentShader===v.mFrag||mat.fragmentShader===v.vesselFrag)mat.fragmentShader=v.frag;
 for(const [key,record] of Object.entries(v.bound??{}))if(mat.uniforms[key]===record)delete mat.uniforms[key];
}
export class HydrosphereDisplay {
 #regional;#material=null;#disposed=false;#lost=false;#source=null;#lastFrame=0;#retire;#wakeBindings;
 constructor(){
  this.#regional=new RegionalSeaDisplay();
  this.uniforms=Object.freeze({
    surface:Object.freeze({uOceanTime:{value:0},uSeaChart01:{value:new T.Vector4()},uSeaChart2:{value:new T.Vector2()},uSeaRipple:{value:new T.Vector2()},uSeaRun:{value:new T.Vector3()},uSeaReach:{value:new T.Vector3()},uSeaOffset:{value:new T.Vector2()},uSeaAtlas:{value:makeOceanAtlas()},uSeaState:{value:.35},uSeaWind:{value:new T.Vector3()},uSeaQuality:{value:1}}),
    regional:this.#regional.uniforms
  });
  this._driftOrigin=new T.Vector3();this._driftEye=new T.Vector3(Infinity,0,0);this._driftOffset=new T.Vector3();this._driftDelta=new T.Vector3();
  this._seaReady=false;this._opticSea=createSeaEnvironment();this._seaTransit=createSeaEnvironment();this._seaFrom=createSeaEnvironment();this._seaSwitch=NaN;this._seaWeatherFlag=null;this._airSpectrum=this._opticSea;this._seaVessel=null;this._airWaveUniforms=makeOceanWaveUniforms();this._airWaveFrame=createOceanWaveFrame();this._airWaveRad=new T.Vector3();this._airSurfaceActive=false;this._seaVesselPos=null;this.oceanState=this._opticSea;this._unit=new T.Vector3();this._seaAt=new T.Vector3();this._seaMean=new T.Vector3();this._seaLastPoint=new T.Vector3(Infinity,0,0);this._seaProbeTime=-Infinity;this._seaLastTime=NaN;this._seaTarget=.35;this._seaEnabled=null;
  this.#retire=()=>this.dispose();
  this.#wakeBindings=Object.freeze({
   waveUniforms:this._airWaveUniforms,
   isCurrent:()=>!this.#disposed&&!this.#lost&&!!this.#material,
   readSpectrum:()=>{if(this.#disposed||this.#lost||!this.#material)throw Error('Retired Hydrosphere wake receiver');return this.oceanState;}
  });
 }
 get material(){return this.#material;}
 get wakeBindings(){if(!this.#wakeBindings.isCurrent())throw Error('Hydrosphere not attached');return this.#wakeBindings;}
 attach(material){
  if(this.#disposed||this.#lost||this.#material||!material?.isShaderMaterial)throw Error('Hydrosphere requires one live surface material');
  for(const part of [this.uniforms.surface,this.uniforms.regional])for(const k of Object.keys(part))
   if(material.uniforms?.[k]!==part[k])throw Error('Hydrosphere receiver must borrow exact water uniform '+k);
  this.#regional.attach(material);this.#material=material;material.addEventListener('dispose',this.#retire);
 }
 isAttachedTo(material){return !this.#disposed&&!this.#lost&&this.#material===material&&this.#regional.isAttachedTo(material);}
 bindSource(provider,seed,revision){return this.#source=this.#regional.bindSource(provider,seed,revision);}
 // Three submits links synchronously, even when polling their completion
 // asynchronously. Warm the expected first program without advancing the
 // wave history or leaving a provisional view bound to the material.
 primeSurface(position,vesselUniforms,compile){
  if(this.#lastFrame||!this.isAttachedTo(this.#material))throw Error('Surface preflight closed');
  const radius=position.length();
  if(!vesselUniforms&&!airWavesVisible(radius-R,position.y/radius,false))return compile();
  const uniforms=vesselUniforms??this._airWaveUniforms;
  useMarineSurfaceShader(this.#material,true,uniforms);
  try{return compile();}
  finally{useMarineSurfaceShader(this.#material,false,uniforms);}
 }
 setVesselDisplay(env,position,uniforms){
  if(!this.#material||this.#disposed||this.#lost||!position?.isVector3||!uniforms?.uWGerstner)throw Error('Invalid vessel display receiver');
  this._airSurfaceActive=false;this._seaVessel=env;this._seaVesselPos=position;
  useMarineSurfaceShader(this.#material,true,uniforms);
 }
 clearVesselDisplay(uniforms){
  this._seaVessel=this._seaVesselPos=null;
  // A terminal context or material owns disposal, never recompile in teardown.
  if(this.#material&&!this.#disposed&&!this.#lost)useMarineSurfaceShader(this.#material,false,uniforms);
 }
 prepare(ef,eye,origin,source,verify){
  const v=ef?.view,r=ef?.renderRequest,s=ef?.world;
  const vec=(p,a)=>p?.isVector3&&a&&p.x===a[0]&&p.y===a[1]&&p.z===a[2];
  if(!this.#material||this.#disposed||this.#lost||source!==this.#source||!source||
     ef?.underwater||!v||!r||r.view!==v||r.frameId!==ef.frameId||v.frameId!==ef.frameId||
     !Number.isSafeInteger(v.frameId)||v.frameId<=this.#lastFrame||v.glEpoch!==r.glEpoch||
     !Number.isFinite(v.simulationTimeS)||v.simulationTimeS!==ef.simulationTimeS||
     source.seed!==s?.weatherSeed||!vec(eye,v.eye)||!vec(origin,v.origin)||typeof verify!=='function')
    throw Error('Invalid Hydrosphere display frame');
  this.#lastFrame=v.frameId;verify();
  const gain=this._setOceanConditions(source.provider,s.weatherEnabled,eye,v.simulationTimeS,ef.quality);
  verify();this.#regional.publish(source,v.frameId,v.simulationTimeS,eye,gain);
  verify();this._prepareSurface(eye,origin);verify();
 }
 opticsAt(normal,base=.35){return this.#regional.opticsAt(normal,base);}
 regionalDiagnostics(){return this.#regional.diagnostics();}
 diagnostics(){return {state:this.#disposed?'disposed':this.#lost?'lost':this.#material?'attached':'unattached',frame:this.#lastFrame,regional:this.#regional.diagnostics(),airSurface:this._airSurfaceActive,vessel:this._seaVesselPos!==null};}
 contextLost(){if(this.#disposed||this.#lost)return;this.#lost=true;this.#regional.contextLost();}
 dispose(){if(this.#disposed)return;this.#disposed=true;const mat=this.#material,failures=[],attempt=fn=>{try{fn();}catch(error){failures.push(error);}};
  if(mat)attempt(()=>retireMarineSurfaceShader(mat));
  this.#material=null;this.#source=null;attempt(()=>mat?.removeEventListener('dispose',this.#retire));
  attempt(()=>this.#regional.dispose());const u=this.uniforms.surface.uSeaAtlas,tex=u.value;u.value=null;attempt(()=>tex?.dispose());
  if(failures.length)throw new AggregateError(failures,'Hydrosphere retirement failed');}
 _setOceanConditions(weather,enabled,eye,t=0,quality='standard'){
  this._seaReady=true;const u=this.material.uniforms;t=Number.isFinite(t)?t:0;u.uOceanTime.value=t;u.uSeaQuality.value=quality==='low'?0:1;
  const valid=!!(enabled&&weather&&eye&&eye.lengthSq()<(R+110000)*(R+110000));
  const rewind=!Number.isFinite(this._seaLastTime)||t<this._seaLastTime;
  const reset=valid!==this._seaEnabled||rewind;
  const dt=rewind?0:t-this._seaLastTime;this._seaLastTime=t;this._seaEnabled=valid;

  const changed=this._seaWeatherFlag!==null&&!!enabled!==this._seaWeatherFlag;
  if(changed){mixSeaHistory(this._seaFrom,this._airSpectrum,this._airSpectrum,0);this._seaSwitch=t;}
  this._seaWeatherFlag=!!enabled;
  // A boat supplies its own spectrum, so the cached flight probe may
  // remain at infinity. Detect teleports from successive rendered eyes.
  const jump=!!eye&&this._driftEye.distanceToSquared(eye)>400000000;
  if(eye)this._driftEye.copy(eye);
  const vessel=this._seaVessel&&this._seaVesselPos&&eye&&this._seaVesselPos.distanceToSquared(eye)<4000000?this._seaVessel:null;
  if(valid){this._seaAt.copy(eye).setLength(R+10);const dx=this._seaLastPoint.distanceToSquared(this._seaAt);
   if(!vessel&&(reset||dx>160000||t-this._seaProbeTime>.8)){sampleSeaEnvironment(weather,true,this._seaAt,t,this._opticSea);this._seaLastPoint.copy(this._seaAt);this._seaProbeTime=t;}
  }else if(!vessel&&reset){sampleSeaEnvironment(weather,false,eye||this._seaAt.set(1,0,0),t,this._opticSea);}
  this._airSpectrum=this._opticSea;const age=t-this._seaSwitch;
  if(jump&&!changed)this._seaSwitch=NaN;
  if((!jump||changed)&&age>=0&&age<9){const src=this._opticSea,dst=this._seaTransit,z=sm(0,9,age);mixSeaHistory(dst,this._seaFrom,src,z);
   configureSea(dst,eye||this._seaAt,src.seed);this._airSpectrum=dst;}
  this.oceanState=vessel||this._airSpectrum;this._seaTarget=this.oceanState.strength;this._seaMean.copy(this.oceanState.seaWind);
  const a=vessel||!this._seaWeatherFlag||Number.isFinite(this._seaSwitch)&&age<=9||reset||jump?1:1-Math.exp(-Math.min(dt,60)/6.8);
  u.uSeaState.value=mix(u.uSeaState.value,this._seaTarget,a);u.uSeaWind.value.lerp(this._seaMean,a);
  // A second, wind-aligned chart modulates the density of short waves.
  // Keep its basis fixed in a region. Only accumulated phase is transported
  // as the wind veers. It never moves the six physical buoyancy waves.
  const run=u.uSeaRun.value,reach=u.uSeaReach.value;
  if(eye&&(rewind||jump||(!vessel&&reset)||!run.lengthSq()||eye.distanceToSquared(this._driftOrigin)>90000**2)){
    this._driftOrigin.copy(vessel?this._seaVesselPos:eye);this._driftOffset.set(0,0,0);
    const normal=this._driftDelta.copy(this._driftOrigin).normalize();
    run.copy(this._seaMean).addScaledVector(normal,-normal.dot(this._seaMean));
    if(run.lengthSq()<.01){
      run.set(normal.z,0,-normal.x);
      if(run.lengthSq()<1e-5)run.set(1,0,0);
    }
    run.normalize();reach.crossVectors(normal,run).normalize();
  }else if((valid||vessel)&&dt>0){
    // The wind skin responds before the long swell. Integrate the
    // instantaneous vector so a veer never rotates a kilometre of texture.
    if(vessel)this._driftOffset.addScaledVector(vessel.instantaneousWind,Math.min(dt,60)*.76);
    else this._driftOffset.addScaledVector(this._seaMean,Math.min(dt,60)*this.oceanState.windSpeed*.63);
  }
  const sceneAtSea=eye&&eye.lengthSq()<(R+110000)*(R+110000);
  const wxBlend=Number.isFinite(this._seaSwitch)&&age>=0&&age<9?(enabled?sm(0,9,age):1-sm(0,9,age)):(enabled?1:0);
  return sceneAtSea?wxBlend:0;
 }
 _prepareSurface(cameraWorld,origin){
  const rr=cameraWorld.length(),alt=rr-R,U=this._unit.copy(cameraWorld).multiplyScalar(1/Math.max(1,rr));
  // Physical wave elevations also appear during very low (including free-camera)
  // passes. Hysteresis changes the program OUTSIDE its 700m zero-weight radius;
  // no global ocean mesh, no new draw and no displacement in orbit or ice.
  if(this._seaReady&&!this._seaVesselPos){
   const active=airWavesVisible(alt,U.y,this._airSurfaceActive);
   const uniforms=this._airWaveUniforms;
   if(active){
    const ur=this._airWaveRad.copy(origin).normalize(),ex=uniforms.uWAxisX.value,ez=uniforms.uWAxisZ.value;ex.set(ur.z,0,-ur.x);if(ex.lengthSq()<1e-12)ex.set(0,0,1);ex.normalize();ez.crossVectors(ex,ur).normalize();
    const frame=writeOceanWaveFrame(ur,this.material.uniforms.uOceanTime.value,ex,ez,this._airWaveFrame,this._airSpectrum);
    transportOceanWaves(uniforms,frame,1);useMarineSurfaceShader(this.material,true,uniforms);
   }else if(this._airSurfaceActive){uniforms.uWGerstner.value=0;useMarineSurfaceShader(this.material,false,uniforms);}
   this._airSurfaceActive=active;
  }
  // Every chart is seeded in absolute space in JS doubles, then wrapped to a
  // tiny periodic offset. No 32 s animation reset or metre-scale ECEF GLSL trig.
  const ou=this.material.uniforms,ot=ou.uOceanTime.value;
  const delta=this._driftDelta.copy(origin).sub(this._driftOrigin).sub(this._driftOffset);
  ou.uSeaOffset.value.set(delta.dot(ou.uSeaRun.value),delta.dot(ou.uSeaReach.value));
  if(ou.uSeaWash){
   // The thin aerated film travels much more slowly than a gust.
   // Accumulate 3.04% of the wind speed, not 76% as for the stress map.
   // Reuse the integrated drift so a change in wind doesn't snap the foam.
   delta.addScaledVector(this._driftOffset,.96);
   ou.uSeaWash.value.set(delta.dot(ou.uSeaRun.value),delta.dot(ou.uSeaReach.value));
  }
  fillOceanChart(ou.uSeaChart01.value,0,OCEAN_CHARTS[0],origin,ot);fillOceanChart(ou.uSeaChart01.value,2,OCEAN_CHARTS[1],origin,ot);
  fillOceanChart(ou.uSeaChart2.value,0,OCEAN_CHARTS[2],origin,ot);
  fillOceanChart(ou.uSeaRipple.value,0,OCEAN_CHARTS[3],origin,ot);
 }
}
