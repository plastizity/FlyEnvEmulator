// A local replacement for the under-resolved centres of ocean triangles.
// Use the same texture bindings, depth buffer and scene submission
// as the surrounding terrain. Only a vessel at the surface requests this grid.
import * as T from './vendor/three.module.min.js';
import {R,landMask} from './terrain.js';

import {WATER_COLUMN_GLSL} from './regional-ocean.js';
import {hullOpticsGLSL,marineWaveGLSL,oceanConstants,waterSkyGLSL} from './hydrosphere-display.js';

// The wet disk never carries land, trees, ice or rivers. Share the native
// uniforms and chart phases, without running the complete terrain program.
const vertexShader=marineWaveGLSL+WATER_COLUMN_GLSL+`
 #include <common>
 #include <logdepthbuf_pars_vertex>
 uniform vec4 uWaterGrid,uWaterShelf,uSeaSky,uSeaShade,uHullPosition,uSeaBreeze;
 uniform float uSeaQuality;
 uniform vec3 uSun;
 varying vec3 vEye;
 varying vec4 vWave,vColumn;
 #ifdef MERIDIAN_ESTUARY
 uniform float uMouthTint;
 #endif
 varying vec2 vLightWind;
 void main(){
  vec2 xz=position.xz*uWaterShelf.w;
  float r=length(xz)/uWaterGrid.w;
  vec3 up=cross(uWAxisZ,uWAxisX);
  vec3 base=uWaterGrid.xyz+uWAxisX*xz.x+uWAxisZ*xz.y-up*(dot(xz,xz)/12742000.);
  float compression;
  vec2 local=marineXY(base);
  vec3 wave=marineProfile(local,compression);
  float seam=smoothstep(.54,.85,r);
  vec3 point=base+up*(wave.x*(1.-seam));
  vEye=cameraPosition-point;
  vec2 slope=wave.yz;
  if(r>.5)slope=mix(slope,marineFarSlope(local),smoothstep(.50,.85,r));
  float lift=wave.x/max(.15,uSeaSky.z);
  vec2 offset=marineXY(point-uHullPosition.xyz);
  float sun=dot(up,uSun);
  float direct=1.+dot(offset,uSeaShade.xy+offset*uSeaShade.zw);
  direct=clamp(direct,.22,min(1.75,1./max(.01,uSeaSky.y)));
  // A sunlit face can still sit in the shadow of the next crest. Test
  // the longer trains along the actual solar azimuth, only at low sun.
  // Scattered sky light is not occluded by a distant wave.
  if(sun>0.&&sun<.245&&uSeaQuality>.5&&uSeaSky.y>.002){
   vec2 toward=marineXY(uSun);
   vec3 phase=marinePhase(local),dk=uWKX*toward.x+uWKZ*toward.y;
   float h=dot(uWAmp,sin(phase));
   float ridge=(dot(uWAmp,sin(phase+dk*11.))-h)/11.;
   ridge=max(ridge,(dot(uWAmp,sin(phase+dk*29.))-h)/29.);
   ridge=max(ridge,(dot(uWAmp,sin(phase+dk*59.))-h)/59.);
   ridge=max(ridge,dot(wave.yz,toward));
   direct*=.13+.87*smoothstep(-.034,.041,sun-ridge);
  }
  // Rise seen by air crossing the displaced surface in m/s. The wind
  // roughens the face it climbs and spills spray over the sheltered lip.
  float climb=dot(slope,marineXY(uSeaBreeze.xyz));
  float exposure=climb*inversesqrt(1.44+climb*climb);
  vLightWind=vec2(mix(direct,1.,seam),exposure);
  vWave=vec4(slope,lift,compression+.035*lift-.020*exposure);
  float shelf=min(-.00013,uWaterShelf.x+dot(xz,uWaterShelf.yz));
  float range=max(.01,length(vEye)),nv=clamp(dot(up,vEye)/range,0.,1.);
  float footprint=range/(440.*max(.045,nv)),regionalDepth;
  vec3 radial=normalize(up+(base-uWaterGrid.xyz)/6371000.);
  float depth=meridianBedDepth(radial,shelf,footprint,regionalDepth);
  vec3 colour=meridianWaterColour(radial,depth,regionalDepth,footprint,nv,clamp(dot(up,uSun),0.,1.),vec3(.53,.58,.46));
  #ifdef MERIDIAN_ESTUARY
   colour=estuaryPigment(colour,uMouthTint);
  #endif
  vColumn=vec4(pow(colour,vec3(2.2)),depth);
  gl_Position=projectionMatrix*modelViewMatrix*vec4(point,1.);
  #include <logdepthbuf_vertex>
 }`;
const fragmentShader=hullOpticsGLSL+`
 #include <common>
 #include <logdepthbuf_pars_fragment>
 uniform vec3 uWAxisX,uWAxisZ,uSun,uNightMoon,uSeaRun,uSeaReach;
 uniform vec4 uPanelCover,uPanelViewport;
 uniform vec2 uSeaOffset,uSeaChart2,uSeaRipple,uSeaWash;
 uniform sampler2D uSeaAtlas,uDetail;
 uniform float uWeatherHaze,uWeatherVisibility,uSeaState,uOceanTime,uSeaQuality;
 varying vec3 vEye;
 varying vec4 vWave,vColumn;
 varying vec2 vLightWind;
 `+oceanConstants+waterSkyGLSL+`
 void main(){
  #include <logdepthbuf_fragment>
  if(uPanelCover.x>0.&&gl_FragCoord.w<.5){
   vec2 q=(uPanelViewport.xy-floor(gl_FragCoord.xy*.5)*2.-1.)*uPanelViewport.zw;
   if(abs(q.x)<uPanelCover.x&&q.y<uPanelCover.y&&q.y>uPanelCover.z+uPanelCover.w*q.x*q.x){
    gl_FragColor=vec4(0.,0.,0.,1.);return;
   }
  }
  float range=max(.01,length(vEye));
  vec3 V=vEye/range,up=cross(uWAxisZ,uWAxisX),point=cameraPosition-vEye;
  float mu=dot(up,uSun),day=smoothstep(-.10,.17,mu);
  float nv=abs(dot(up,V)),state=uSeaState;
  float oblique=1.-smoothstep(.04,.43,nv);
  float footprint=range/(440.*max(.012,nv))*(1.-.69*oblique);
  float nearBand=1.-smoothstep(.26,1.68,footprint);
  float fine=(1.-smoothstep(1.4,12.,footprint))*(.78+.22*uSeaQuality);
  float windMS=length(uSeaBreeze.xyz),stress=smoothstep(3.,18.,windMS),rain=uSeaBreeze.w;
  vec3 wind=uSeaBreeze.xyz/max(.1,windMS);
  // The advected chart follows local stress. The two fixed charts use the
  // same ECEF phase as the offshore ocean and remain stable through rebases.
  vec2 chart=vec2(dot(point,uSeaRun),dot(point,uSeaReach));
  vec2 metre=uSeaOffset+chart;
  vec4 gust=texture2D(uDetail,metre*vec2(.0068,.041),-.44*oblique);
  vec2 uv=uSeaChart2+vec2(dot(point,OA2),dot(point,OB2))/72.+.094*(gust.rg-.5);
  vec4 wave=texture2D(uSeaAtlas,uv,-.96*oblique);
  vec2 rip=uSeaRipple+vec2(dot(point,OA3),dot(point,OB3))/8.7+.168*(wave.ag-.5);
  vec4 ripple=texture2D(uSeaAtlas,rip,-.42-.62*oblique);
  float lane=smoothstep(.29,.69,.58*gust.g+.42*wave.a);
  float exposure=vLightWind.y;
  float rough=(.71+.49*lane)*(.83+.43*state+.17*stress+.23*exposure);
  vec3 grad=(wave.r-.5)*OA2+(wave.g-.5)*OB2;
  grad+=wind*dot(grad,wind)*(.27+.48*stress);
  grad*=fine*(.263+.285*state);
  grad+=((ripple.r-.5)*OA3+(ripple.g-.5)*OB3)*nearBand*(.228+.283*state);
  grad+=((gust.b-.5)*uSeaRun+(gust.g-.5)*uSeaReach)*(.047+.16*stress);
  float crest=.57*wave.b+.43*ripple.b,speck=0.;
  float glint=clamp(.46+.71*(ripple.a-.48)+.48*(wave.b-.41),0.,1.);
  // Integer frequency change keeps the sub-metre phase at chart wraps.
  if(footprint<.77&&uSeaQuality>.5){
   vec2 facet=vec2(4.*rip.x+2.*rip.y,5.*rip.y-3.*rip.x)+.059*(ripple.ga-.5);
   vec4 f=texture2D(uSeaAtlas,facet,-.41);
   vec2 gradF=mat2(.88,.44,-.53,.86)*(f.rg-.5);
   float impact=0.;
   // Resolve only raindrop rings larger than the pixel footprint. Their
   // centres follow the surface film, never the boat or the camera.
   if(rain>.012&&footprint<.28){
    vec2 p=(chart+uSeaWash)*vec2(2.67,2.91);
    // The material stamp is periodic and power-of-two. A single cell
    // lookup avoids filtering unrelated ages across a mip boundary.
    ivec2 cell=ivec2(floor(p))&(textureSize(uDetail,0)-1);
    vec3 seed=texelFetch(uDetail,cell,0).rgb;
    float age=fract(1.83*uOceanTime+dot(seed,vec3(2.17,.67,1.11)));
    vec2 offset=fract(p)-.5-.27*(seed.gb-.5);
    float r=length(offset),x=(r-.31*age)/(.044+.23*footprint);
    float k=rain*(1.-age)*(1.-smoothstep(.044,.28,footprint));
    float ring=k*x*exp2(-x*x*1.75);
    grad+=(uSeaRun*offset.x+uSeaReach*offset.y)*(.37*ring/max(.036,r));
    impact=abs(ring);
   }
   float weight=1.-smoothstep(.065,.77,footprint);
   grad+=(OA3*gradF.x+OB3*gradF.y)*(.207+.15*state+.13*rain+.27*impact)*weight;
   glint+=weight*(.68*(f.b-.32)+.51*impact);
   crest+=weight*.27*(f.b-.32);
   speck=weight*dot(f.rg-.5,vec2(.28,.21));
  }
  vec3 N=normalize(up-uWAxisX*vWave.x-uWAxisZ*vWave.y-grad*rough);
  vec3 refl=reflect(-V,N);
  float re=dot(refl,up),rs=dot(refl,uSun),eyeCos=dot(N,V);
  float face=clamp(eyeCos,0.,1.);
  float rim=1.-sqrt(face*face+(.006+.023*state)*(.65+.71*lane)*(1.-face));
  float fresnel=.0204+.9796*rim*rim*rim*rim*rim;
  vec3 sky=waterSky(re,rs,mu,day);
  float lobe=(1.-smoothstep(.06,.44,mu))*smoothstep(-.002,.068,mu);
  float glancing=1.-smoothstep(.025,.33,abs(re));
  if(uSeaSky.x>.5&&re>-.018){
   vec2 ray=vec2(dot(refl,uWAxisX),dot(refl,uWAxisZ));
   vec2 coord=vec2(.5+atan(ray.y,ray.x+.000001)*.15915494,sqrt(max(0.,re)));
   vec3 layers=texture2D(uSeaDome,coord).rgb;
   float density=dot(layers,vec3(.89,.51,1.06));
   float cloud=clamp(density*1.7,0.,1.)*smoothstep(-.018,.07,re);
   float edge=(1.-smoothstep(.17,1.27,density))*max(0.,rs);
   vec3 lit=mix(vec3(.49,.57,.64),vec3(.095,.154,.215),smoothstep(.0,1.36,density+.31*uSeaSky.w));
   lit+=edge*vec3(.42,.39,.32)+lobe*edge*vec3(.61,.124,.025);
   sky=mix(sky,lit*day,cloud*.83);
  }
  float trans=min(1.,uSeaSky.y*vLightWind.x);
  vec3 key=uSeaLight.rgb*vLightWind.x;
  sky+=(vec3(.047,.056,.064)*day+lobe*smoothstep(.09,.95,rs)*vec3(.56,.20,.05))*glancing;
  sky*=(.7+.30*trans)*(1.-.17*rain);
  float lift=vWave.z;
  float ridge=smoothstep(.02,.35,lift)*(.39+.61*smoothstep(.02,.18,length(vWave.xy)));
  float backLit=smoothstep(-.49,.69,dot(-V,uSun));
  float sunCos=dot(N,uSun),diffuse=clamp(sunCos,0.,1.);
  vec3 light=vec3(.011,.022,.035)+vec3(.146,.194,.255)*uSeaLight.w+1.64*diffuse*key;
  vec3 body=vColumn.rgb*light*vec3(.69,.967,1.06);
  body+=vec3(.002,.086,.09)*ridge*(.32+backLit)*key;
  body+=vec3(.001,.026,.033)*uSeaLight.w*(.29+.76*state)*(.23+.78*lane+.73*ridge);
  float shelf=(1.-smoothstep(.8,61.,vColumn.w))*day*(.55+.45*trans);
  body+=vec3(.004,.082,.075)*shelf*(.36+.65*crest)*smoothstep(.0,2.8,vColumn.w);
  body*=clamp(1.+.31*(wave.a-.5)-.20*stress*lane+.28*lift,.63,1.36);
  vec3 water=mix(body,sky,fresnel);
  float gloss=mix(346.,89.,state)*mix(1.36,.79,lane);
  if(mu>-.02&&uSeaLight.r>.001){
   // GGX-shaped lobes for swell, broad scatter and capillary flashes.
   // The squared half-angle cosine uses the existing eye and sun dots.
   float ndh=max(0.,eyeCos+sunCos);
   float cos2=min(1.,ndh*ndh/max(1.e-8,2.+2.*dot(V,uSun)));
   if(cos2>.3364){
    vec3 lobes=1./(1.+(1.-cos2)*vec3(.418*gloss,15.-7.5*state,410.));
    float spec=dot(lobes*lobes,vec3(mix(1.16,.69,state)*(.57+.62*wave.a),
              .047+.077*state,.125+smoothstep(.52,.89,glint)*4.1));
    if(lobe>.001&&rs>.84)spec+=lobe*pow(rs,mix(448.,113.,state))*(.42+8.3*glint*glint);
    water+=key*(1.47+2.97*lobe)*spec*(.57+.85*glint);
   }
  }else if(mu<=-.02){
   float moon=smoothstep(-.016,.19,dot(uNightMoon,up))*(.5-.5*dot(uSun,uNightMoon))*(1.-.72*uWeatherHaze);
   water+=vec3(.0028,.0068,.017)*(.51+.65*wave.a);
   water+=vec3(.23,.36,.54)*moon*(.34+.86*wave.a)*pow(max(0.,dot(refl,uNightMoon)),.37*gloss);
  }
  // The leading edge spills down the lee slope. Keep the precursor
  // tied to compression of the physical wave, even in crossing seas.
  float load=vWave.w+.046*(wave.b-.31)+.027*(lane-.52);
  float breaking=smoothstep(.026,.139,load);
  float energy=smoothstep(.26,.84,state)*(.36+.64*stress);
  float lace=smoothstep(.35,.69,.56*crest+.24*glint+.20*lane);
  float foam=breaking*(.19+.68*lace);
  if(uSeaQuality>.5&&state>.26&&footprint<1.86){
   // One sample of the drifting film gives clumps (red) and fine torn
   // edges (signed derivatives). Its alpha contains terrestrial canopy
   // cells that would print a regular net across the foam.
   vec2 drift=uSeaWash+chart;
   vec2 shear=.103*(wave.rg-.5)+.058*(ripple.gr-.5);
   vec3 film=texture2D(uDetail,drift*vec2(.28,.79)+shear,-.86).rgb-.5;
   float streak=.84*film.r+.33*film.g+.18*film.b;
   float flecks=streak+.135*(crest-.31)+.048*(glint-.52)+speck;
   float edge=smoothstep(-.072,.192,flecks+.25*(breaking-.74));
   float white=breaking*(.046+.21*lace)+edge*(.22+.40*breaking);
   white+=stress*smoothstep(.112,.24,streak)*(.068+.32*breaking)*(.8-.37*exposure);
   foam=mix(foam,white,1.-smoothstep(.36,1.86,footprint));
  }
  foam=energy*(foam+.46*smoothstep(.56,.91,crest)*(.38+.62*lane));
  foam+=smoothstep(.16,1.7,vColumn.w)*(1.-smoothstep(1.2,4.5,vColumn.w))*.47*lace;
  vec3 white=vec3(.004,.01,.02)+vec3(.39,.53,.56)*uSeaLight.w+key*(.32+.37*diffuse);
  water=mix(water,white,min(.94,foam));
  water=waterline(water,point,up,refl,uSun,fresnel,day,trans,glint);
  float haze=(1.-exp(-range/max(150.,uWeatherVisibility)))*uWeatherHaze;
  vec3 air=mix(vec3(.009,.015,.026),vec3(.43,.54,.63),day);
  water=mix(water,air,min(.9,haze+.00014*range));
  gl_FragColor=vec4(water,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
 }`;

const TAU=2*Math.PI,MAX_RADIUS=224;
const V=()=>new T.Vector3();
const smooth=(a,b,v)=>{const u=Math.max(0,Math.min(1,(v-a)/(b-a)));return u*u*(3-2*u);};

// Radial spacing follows the projected size of a wave in a low camera.
// Use one vertex per pole and share the azimuth seam. Consecutive indices
// belong to an entire sector, so a view covers one contiguous draw range.
export function vesselGrid(low){
 const sectors=low?80:128,rings=low?44:68;
 const count=1+sectors*rings,per=3*(2*rings-1),span=per*sectors;
 const p=new Float32Array(3*count),idx=new Uint16Array(2*span);
 let k=0;
 for(let s=0;s<sectors;s++){
  const a=TAU*s/sectors,x=Math.cos(a),z=Math.sin(a);
  const b=1+s*rings,c=1+((s+1)%sectors)*rings;
  idx[k++]=0;idx[k++]=c;idx[k++]=b;
  for(let i=0;i<rings;i++){
   const t=(i+1)/rings,r=MAX_RADIUS*t*(.15+.85*t*t);
   p[3*(b+i)]=x*r;p[3*(b+i)+2]=z*r;
   if(!i)continue;
   idx[k++]=b+i-1;idx[k++]=c+i-1;idx[k++]=b+i;
   idx[k++]=b+i;idx[k++]=c+i-1;idx[k++]=c+i;
  }
 }
 idx.set(idx.subarray(0,span),span);
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.BufferAttribute(p,3));
 g.setIndex(new T.BufferAttribute(idx,1));
 g.setDrawRange(0,span);
 g.userData={sectors,rings,per,span};
 return g;
}

// Avoid emitting through a shoreline. Recheck a guard around the footprint
// only on travel. Inside the surf zone the full-resolution native coastline
// takes over, retaining its zero contour, sandbars, rivers and sea ice.
export class VesselSurface{
 constructor(group,material){
  this.group=group;this.material=material;
  this.origin=V();this.eye=V();this.q=V();this.cornerUp=V();this.east=V();this.south=V();
  this.radius=0;this.samples=0;this.mesh=null;this.grids=[];
 }
 sample(x,z){
  this.samples++;
  return landMask(this.q.copy(this.origin).addScaledVector(this.east,x/R)
    .addScaledVector(this.south,z/R).normalize());
 }
 survey(u,ex,ez){
  this.origin.copy(u);this.east.copy(ex);this.south.copy(ez);
  this.radius=0;this.shelf=this.sample(0,0);
  if(this.shelf>=-.00025)return;
  this.dx=(this.sample(26,0)-this.sample(-26,0))/52;
  this.dz=(this.sample(0,26)-this.sample(0,-26))/52;
  let last=0;
  for(const r of [32,64,104,152,200,248,296]){
   let shore=-Infinity;
   for(let i=0;i<16;i++){
    const a=TAU*(i+.25)/16;
    shore=Math.max(shore,this.sample(r*Math.cos(a),r*Math.sin(a)));
   }
   if(shore>=-.00017){
    const crossing=last+(r-last)*smooth(0,.00042,-shore);
    this.radius=Math.min(MAX_RADIUS,Math.max(0,crossing-30));return;
   }
   last=r;
  }
  this.radius=MAX_RADIUS;
 }
 update(camera,origin,dir,view,low){
  const u=this.material.uniforms,centre=u.uWaterGrid?.value;
  if(this.mesh)this.mesh.visible=false;
  if(!centre)return 0;
  centre.w=0;
  const height=camera.length()-R;
  if(camera.distanceToSquared(origin)>1100**2||Math.abs(height)>175)return 0;
  const ex=u.uWAxisX.value,ez=u.uWAxisZ.value;
  const eye=this.eye.copy(camera).normalize();
  if(this.origin.distanceToSquared(eye)>(10/R)**2)this.survey(eye,ex,ez);
  if(this.radius<26)return 0;
  const delta=this.q.subVectors(eye,this.origin).multiplyScalar(R);
  const c=this.shelf+delta.dot(this.east)*this.dx+delta.dot(this.south)*this.dz;
  if(c>=-.0002)return 0;
  // Centre directly below the camera in this tangent frame. The
  // geographic subpoint can differ slightly for a distant chase eye.
  const up=this.q.crossVectors(ez,ex);
  centre.set(camera.x-origin.x-height*up.x,camera.y-origin.y-height*up.y,camera.z-origin.z-height*up.z,this.radius);
  u.uWaterShelf.value.set(c,this.dx,this.dz,this.radius/MAX_RADIUS);
  const g=this.grids[+low]??=vesselGrid(low);
  if(!this.mesh){
   const surface=new T.ShaderMaterial({uniforms:u,vertexShader,fragmentShader});
   if(u.uMouthTint)surface.defines.MERIDIAN_ESTUARY=1;
   const m=this.mesh=new T.Mesh(g,surface);
   m.name='Sea / resolved waves';m.frustumCulled=false;
   this.group.add(m);
  }
  this.mesh.geometry=g;this.mesh.visible=true;
  this.mesh.position.copy(origin);
  // Project the four corners into the wave plane. Every sight line lies
  // in their convex hull. If the corners fit in an open half-plane,
  // their two angular extremes bound the whole fan, even during roll.
  // Leave a spare sector at either end for chart and raster precision.
  const {per,span,sectors}=g.userData,proj=view?.projection;
  const x=dir.dot(ex),z=dir.dot(ez),horizontal=Math.hypot(x,z);
  let first=0,n=sectors;
  if(proj?.length===16&&proj[0]>0&&proj[5]>0){
   let left=0,right=0;
   if(horizontal>.015&&view.right&&view.up){
    for(let i=0;i<4;i++){
     const corner=this.q.fromArray(view.right).multiplyScalar((i&1?1:-1)/proj[0]);
     this.cornerUp.fromArray(view.up);
     corner.addScaledVector(this.cornerUp,(i&2?1:-1)/proj[5]).add(dir);
     const a=corner.dot(ex),b=corner.dot(ez);
     const angle=Math.atan2(x*b-z*a,x*a+z*b);
     if(a*a+b*b<1e-6){right=TAU;break;}
     left=Math.min(left,angle);right=Math.max(right,angle);
    }
   }else{
    const diag=Math.hypot(1/proj[0],1/proj[5]);
    const sine=diag/Math.sqrt(1+diag*diag);
    right=horizontal>sine+.015?Math.asin(sine/horizontal):Math.PI;
    left=-right;
   }
   if(right-left<Math.PI-.02){
    const centre=Math.atan2(z,x);
    const lo=Math.floor(sectors*(centre+left)/TAU)-1;
    first=(lo+2*sectors)%sectors;
    n=Math.ceil(sectors*(centre+right)/TAU)+1-lo;
   }
  }
  g.setDrawRange(first*per,Math.min(span,n*per));
  return g.drawRange.count/3;
 }
 dispose(){
  this.mesh?.removeFromParent();this.mesh?.material.dispose();this.mesh=null;
  for(const g of this.grids)g?.dispose();
  this.grids.length=0;
 }
}
