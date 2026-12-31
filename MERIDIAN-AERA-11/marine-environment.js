// Small local effects for civilian surface craft and a recreational research
// sub. All absolute positions stay in Float64 until rebased into the scene.
// The flight renderer/scene is restored by reference, not approximated.
import {seaIceCoverage} from './cryosphere.js';
import * as T from './vendor/three.module.min.js';
import {R,landMask,WORLD_SEED} from './terrain.js';
import {marineWaveGLSL,makeOceanWaveUniforms,transportOceanWaves} from './hydrosphere-display.js';
import {createOceanWaveFrame,writeOceanWaveFrame,sampleOceanWaves,oceanWaveGain,OCEAN_WAVE_ENVELOPE} from './ocean-waves.js';
import {sampleOceanFloor} from './ocean-floor.js';
import {BowSpray,shoulderGLSL} from './bow-spray.js';
import {BedVisibility} from './bed-visibility.js';
import {ReefDisplay,REEF_SHADOW_SPAN} from './reef-display.js';
import {MarineLight} from './marine-light.js';
import {waterLightGLSL,causticTrain,localWaterDepth,prepareLampPath} from './water-optics.js';
import {ShoalDisplay} from './shoal-display.js';
import {UNDERWATER_PROFILES} from './dive-profiles.js';
const Y=new T.Vector3(0,1,0),V=()=>new T.Vector3(),sat=x=>Math.max(0,Math.min(1,x));
const ND=96,STEP=2.5,HALF=ND*STEP*.5,MARKS=42;
// Waterline half-beam, freeboard, hull arrangement, cabin height and
// linear paint colour. Outriggers and twin hulls are separate intercepts.
const opticalShape={
 speedboat:[1.42,.91,0,.40,.31,.12,.045],
 yacht:[2.32,1.53,0,1.24,.60,.57,.47],
 earthrace:[1.34,1.72,1,.87,.52,.58,.64],
 seashadow:[7.,2.82,2,2.65,.071,.084,.10],
 zumwalt:[6.58,5.12,0,8.92,.206,.23,.26],
 lun:[1.97,2.83,0,1.36,.41,.45,.49],
 tug:[2.66,1.62,0,2.73,.58,.19,.05],
 foil:[2.16,1.75,0,1.98,.28,.60,.72],
 outrigger:[.62,.64,0,.35,.72,.32,.05],
 reefpod:[1.08,.56,0,.37,.50,.76,.14],
 bathyscaphe:[1.57,1.26,0,.65,.80,.29,.064],
 mantis:[.96,.48,0,.42,.56,.69,.72],
 sub:[1.55,.79,0,.56,.78,.51,.073]
};
const researchLamp={x:1.201,y:-.456,z:-2.27,pitch:.31};
const vhead='#include <common>\n#include <logdepthbuf_pars_vertex>\n';
const fhead='#include <common>\n#include <logdepthbuf_pars_fragment>\n';
const fend='\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';
const logv='\n#include <logdepthbuf_vertex>\n';
const logf='\n#include <logdepthbuf_fragment>\n';
const sfvert=vhead+`
attribute vec2 substrate;
attribute float skyAccess;
attribute vec4 bedHorizon;
uniform vec3 uRefract;
varying vec2 vHabitat;
varying vec3 vP,vN;
varying float vSkyAccess,vSunAccess;
void main(){
 vP=position;vN=normal;vHabitat=substrate;vSkyAccess=skyAccess;
 // The bottom receives the refracted sun, not the air-space direction.
 vec4 path=max(vec4(0.),vec4(uRefract.xz,-uRefract.xz));
 float horizon=dot(bedHorizon*3.,path);
 vSunAccess=smoothstep(-.18,.27,uRefract.y-horizon);
 vec4 e=modelViewMatrix*vec4(position,1.);
 gl_Position=projectionMatrix*e;`+logv+'}';
// Opaque-last fill for the open water between the bed and the wave ceiling.
const veilV=`
 varying vec3 path;
 void main(){
  // One clip triangle avoids precision seams at the far depth plane.
  vec2 xy=position.xy/vec2(projectionMatrix[0][0],projectionMatrix[1][1]);
  path=vec3(xy,-1.)*mat3(modelViewMatrix);
  gl_Position=vec4(position.xy,1.,1.);
 }`;
const veilF=fhead+waterLightGLSL+`
 varying vec3 path;
 void main(){vec3 ray=normalize(path);gl_FragColor=vec4(waterVeil(ray)+headlight(ray,140.),1.);}`;
const floorFrag=fhead+waterLightGLSL+`
varying vec2 vHabitat;
varying vec3 vP,vN;
varying float vSkyAccess,vSunAccess;
uniform sampler2D uContact,uRubble,uGrain;
// Reuse the wake's periodic random lattice. One bilinear lookup with a
// smooth fractional coordinate exactly blends four neighbouring grains.
float stoneNoise(vec2 p){
 vec2 f=fract(p);
 return texture2D(uGrain,(floor(p)+f*f*(3.-2.*f)+.5)/128.).r;
}
void main(){`+logf+`
 if(belowPanel()){gl_FragColor=vec4(0.,0.,0.,1.);return;}
 vec3 sight=vP-uObserver;float viewRange=max(.001,length(sight));
 vec2 st=vP.xz+uPatch;
 vec3 n=normalize(vN);
 float width=length(fwidth(st));
 float fine=1.-smoothstep(.055,.48,width);
 float broad=stoneNoise(st*.256),cut=stoneNoise(st*1.34);
 // Two scales of fractured pavement. Change basis and phase between
 // scales so neither the joints nor the lighter chips form tiled rows.
 vec4 broken=texture2D(uRubble,st*.16+.12*vec2(broad,cut));
 vec4 shell=texture2D(uRubble,mat2(.451,-.32,.32,.451)*st+.22*vec2(cut,broad));
 float fleck=.61*broken.b+.39*shell.b;
 // Fine sand gathers in sheltered runs. Break the ripple fronts
 // along the local slope and steer coarse grains toward the scarp.
 float tide=1.64*stoneNoise(st*.11)+.35*sin(.96*st.x+.21*st.y);
 float driftLine=sin(.44*st.y-.12*st.x+tide);
 float bars=.64*driftLine+.36*sin(.71*st.x-.61*st.y+2.36*driftLine);
 float phase=st.x*6.46+st.y*2.33+3.2*tide+2.1*broad;
 phase+=1.35*bars;
 float bandpass=1.-smoothstep(.45,2.64,fwidth(phase));
 float rip=sin(phase)*bandpass;
 float flute=sin(phase*2.76+4.36*driftLine+3.81*cut)*(1.-smoothstep(.23,1.37,fwidth(phase)));
 float hard=smoothstep(.16,.76,vHabitat.x+.44*(broad-.5)+.24*(cut-.5)+.16*(fleck-.5));
 float rust=smoothstep(.24,.86,cut+.3*(broad-.5));
 vec3 sediment=mix(vec3(.288,.278,.176),vec3(.84,.76,.51),broad);
 sediment*=1.+.096*bars+.081*flute+.125*(shell.a-.5)*fine;
 sediment=mix(sediment,vec3(.212,.184,.132),.45*smoothstep(.15,.92,1.-vSkyAccess));
 vec3 stone=mix(vec3(.067,.052,.043),vec3(.36,.205,.086),rust);
 float shelfFace=smoothstep(.05,.49,1.-n.y);
 float strata=sin(vP.y*5.81+.23*st.x+.154*st.y+1.91*broad+.832*cut);
 stone*=1.+shelfFace*fine*.253*strata;
 float crust=smoothstep(.44,.78,.34*cut+.66*fleck)*vHabitat.y;
 stone=mix(stone,vec3(.4,.14,.181),crust*.65);
 float seam=abs(cut+.17*fleck-.57);
 stone*=(.63+.37*smoothstep(.015,.12,seam))*(.65+.32*broken.a+.39*(fleck-.46));
 // Rubble fans at the foot of the rock. Sand settles in the clear runs.
 float shards=smoothstep(.58,.88,shell.b+.16*(broad-.5))*smoothstep(.03,.44,hard)
              *(1.-smoothstep(.53,.92,hard));
 vec3 pigment=mix(sediment,stone,hard);
 pigment=mix(pigment,vec3(.49,.439,.30),.65*shards);
 pigment*=1.+fine*(shell.b-.56)*.63;
 float slope=(cos(phase)*.235*bandpass+.109*flute)*(1.-hard)*fine;
 vec2 drift=.75*(broken.rg-.5)+.43*(shell.rg-.5);
 vec2 grade=vec2(slope,slope*.36)+drift*(.12+.91*hard);
 n=normalize(n+vec3(grade.x,0.,grade.y));
 // Restrict baked root shadows to the common, fully populated near ring.
 float roots=1.-smoothstep(19.,27.,viewRange);
 vec2 contactUV=vP.xz/${REEF_SHADOW_SPAN.toFixed(1)}+.5;
 float contact=texture2D(uContact,contactUV).r*roots;
 // Project the existing root silhouettes slightly downsun; preserve
 // the short contact shadow in diffuse light too. No shadow-map pass.
 float shade=texture2D(uContact,contactUV+uReefAxes.xy*(.85/${REEF_SHADOW_SPAN.toFixed(1)})).r*roots;
 float ao=(1.-contact)*(.87+.13*n.y)*vSkyAccess*(1.+.12*rip*(1.-hard));
 gl_FragColor=vec4(waterLighting(vP,st,n,pigment,ao,vSunAccess*(1.-.83*shade)),1.);
 `+fend+`
 gl_FragColor.rgb=waterTransmission(gl_FragColor.rgb,sight/viewRange,viewRange);
}`;
const surfaceVert=vhead+marineWaveGLSL+`
uniform vec2 uPatch;uniform vec3 uObserver;
varying vec2 st,vSlope;varying vec3 vSurfaceEye;
void main(){
 st=position.xz+uPatch+uObserver.xz;
 vec3 wp=(modelMatrix*vec4(position,1.)).xyz;
 vec3 wave=marineProfile(marineXY(wp));
 vec3 p=position;p.y+=wave.x;vSlope=wave.yz;
 vec3 eye=cameraPosition-(modelMatrix*vec4(p,1.)).xyz;
 vSurfaceEye=vec3(dot(eye,uWAxisX),dot(eye,cross(uWAxisZ,uWAxisX)),dot(eye,uWAxisZ));
 vec4 e=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*e;`+logv+'}';
const surfaceFrag=fhead+waterLightGLSL+`
uniform vec4 uUnderFlow;
uniform sampler2D uSeaAtlas;
varying vec2 st,vSlope;varying vec3 vSurfaceEye;
void main(){`+logf+`
 if(belowPanel()){gl_FragColor=vec4(0.,0.,0.,1.);return;}
 // Borrow the periodic sea atlas and interpolate the same profile
 // as the displaced vertices. No per-fragment Gerstner inversion.
 vec2 q=(st+vec2(.33,-1.38)*uTime)/13.7;
 vec4 band=texture2D(uSeaAtlas,q);
 vec4 cap=texture2D(uSeaAtlas,st.yx/5.8+vec2(.04,-.07)*uTime+.19*band.ga);
 float wind=clamp(.52+.72*(band.a-.5)+.54*(cap.b-.37),0.,1.);
 vec2 textureSlope=band.rg-.5+.67*(cap.gr-.5);
 textureSlope+=uUnderFlow.xy*dot(textureSlope,uUnderFlow.xy)*.63;
 vec2 slopes=vSlope+(.32+.26*uUnderFlow.z+.13*uUnderFlow.w)*textureSlope;
 vec3 norm=normalize(vec3(-slopes.x,1.,-slopes.y));
 float viewRange=max(.001,length(vSurfaceEye));
 vec3 ray=-vSurfaceEye/viewRange;
 float face=max(0.,dot(norm,ray));
 // Total internal reflection below the Snell window. Small wind scales
 // roughen its edge and carry streaks across the overhead light.
 float window=smoothstep(.596,.749,face);
 // Catch broken, backlit wave edges where the underside reflects
 // the bright upper water. Filter the caustic with the same footprint.
 float fringe=smoothstep(.55,.93,.59*band.b+.41*cap.b)*(1.-smoothstep(.13,.82,face));
 vec3 reflected=mix(vec3(.004,.037,.058),vec3(.029,.167,.205),wind);
 // A second, narrow highlight across the folds. Reduce its contrast
 // as several ripples fall within one pixel at glancing angles.
 float fold=dot(textureSlope,vec2(.66,-.47))+.21*(cap.b-.42);
 float width=max(.013,fwidth(fold));
 float ribbon=(1.-smoothstep(.0,.021+.51*width,abs(fold)))*(.036/(.036+width));
 reflected+=vec3(.048,.27,.29)*(fringe+ribbon*(.32+.71*wind))*smoothstep(.08,.42,face);
 vec3 tint=mix(reflected,vec3(.18,.54,.72)*(1.18-.5*wind),window);
 float sun=max(0.,dot(normalize(ray+vec3(slopes.x,0.,slopes.y)*.69),uRefract));
 tint*=.029+.971*uSeaLight.w;
 tint+=uSeaLight.rgb*vec3(1.,.94,.76)*window*(.70*pow(sun,13.)+5.4*pow(sun,233.));
 tint*=clamp(.93+2.6*dot(slopes,vec2(.83,-.53)),.38,1.79);
 gl_FragColor=vec4(tint,1.);`+fend+`
 gl_FragColor.rgb=waterTransmission(gl_FragColor.rgb,ray,viewRange);
}`;
const bubbleV=vhead+`
uniform vec3 uEye;uniform vec2 uPatch;uniform float uTime,uViewport,uLevel,uDay;
varying float a;
void main(){vec3 box=vec3(47.,25.,47.);
 vec3 p=position+vec3(.17*sin(position.x+uTime*.5),uTime*(.32+fract(position.x*.73)*.29),.13*sin(position.z+uTime*.42));
 p.xz-=uPatch;
 p=mod(p-uEye+.5*box,box)+uEye-.5*box;
 vec4 mv=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*mv;
 float range=length(p-uEye);
 float scatter=(.41+.33*uDay)*(.74+.26*sin(position.y*5.+uTime*.91));
 a=(1.-smoothstep(6.,13.,range))*smoothstep(.28,1.45,range)
     *(1.-smoothstep(-.40,-.04,p.y-uLevel))*scatter;
 gl_PointSize=clamp((.008+.016*fract(position.x))*uViewport/max(.15,-mv.z),1.,5.);`+logv+'}';
const bubbleF=fhead+`varying float a;void main(){`+logf+`
 vec2 xy=gl_PointCoord*2.-1.;float r=dot(xy,xy);float k=smoothstep(.10,.42,r)*(1.-smoothstep(.48,1.,r));
 float v=a*max(k,.34*(1.-smoothstep(.0,.68,r)))*(.58+.42*(xy.y*.5+.5));if(v<.004)discard;
 gl_FragColor=vec4(.46,.77,.70,v);`+fend+'}';
const wakeV=vhead+marineWaveGLSL+shoulderGLSL+`
attribute vec4 mCenter,mForward,mSide,mShape,mDrive;
uniform float uClock;
uniform vec3 uSun,uTrailX,uTrailZ;
varying vec4 vWater,vMark,vLight;
void main(){
 // Two independent halves. Along the boat the long edge follows the
 // chine. In a historical strip it resolves the spreading cross section.
 float hand=position.x,row=position.y,t=position.z;
 bool bow=mShape.w<0.;
 vec3 loc,right;
 float age,path,energy,crest,width,radius,station=-1.,turn=0.,drive=0.;
 if(bow){
  station=.1*row;
  float f=mix(-uBow.w,.5,station);
  float fore=f*mShape.y*2.;
  right=mSide.xyz;loc=mCenter.xyz+mForward.xyz*fore;
  float load=hand<0.?uBow.x:uBow.y;
  float pressure=smoothstep(-.30,.15,f);
  energy=mShape.z*mix(1.,load,pressure);
  age=0.;path=uWake.w+fore;
  crest=shoulder(f);
  width=min(.31*crest,(.39+.087*uWake.x+.14*uWake.z)*mix(1.,.81+.19*load,pressure));
  width=min(width,(mShape.x-crest)/1.56);
  turn=mDrive.x/127.;
  radius=max(0.,crest+width*(3.1*t-1.55));
 }else{
  // Both neighbours use the same section, including drive and lateral
  // acceleration at deposition. Neither current helm nor throttle can
  // pull old foam sideways on a turn.
  vec2 axis=mix(mSide.xy,mSide.zw,t);
  float span=max(.01,length(axis));
  right=(uTrailX*axis.x+uTrailZ*axis.y)/span;
  loc=mix(mCenter.xyz,mForward.xyz,t);
  energy=mix(mShape.x,mShape.y,t);age=mix(mShape.w,mShape.z,t);
  path=mix(mCenter.w,mForward.w,t);
  vec2 flow=mix(mDrive.xy,mDrive.zw,t)/127.;
  turn=flow.x;drive=flow.y;
  crest=.76*span;
  width=min(.142*span,.39+.087*uWake.x+.128*age+.14*uWake.z);
  // Concentrate cross-sections on the screws and both divergent ridges.
  // Constant fractions of span would stretch a single foam cell across
  // tens of metres as the oldest arms widen.
  float first=.50*span;
  if(row<4.)radius=min(first-width,1.20*uWake.x+1.68*sqrt(age))*(row/3.);
  else if(row<7.)radius=first+(row-5.)*width*.87;
  else radius=crest+(row-8.)*width*.78;
 }
 float side=hand*radius;
 loc+=right*side;
 vec3 up=cross(uTrailX,uTrailZ);
 float nearSea=1.-smoothstep(140.,700.,distance(cameraPosition,loc));
 vec3 wave=nearSea*marineProfile(marineXY(loc));
 vec3 grade=uWAxisX*wave.y+uWAxisZ*wave.z;
 // Modulate the lip with the actual slope of the approaching swell.
 // Integer cycles per odometer wrap keep the shared section continuous.
 float pulse=sin(1.57079633*path+.72*side-2.2*uClock);
 float impact=clamp(.96+.16*pulse+1.32*hand*dot(grade,right)+.14*uWake.z,.55,1.46);
 float edge=(radius-crest)/width;
 float inner=bow?2.:(radius-crest*(.50/.76))/width;
 float lip=max(0.,1.-edge*edge),roll=max(0.,1.-inner*inner);
 float outward=1.-.21*hand*turn;
 float lift=energy*impact*outward*(.176+.041*min(4.,uWake.x));
 float raised=lift*(lip+.51*roll);
 float shaft=uWake.x*(uWake.y==2.? .96:.21);
 float screw=bow?0.:max(0.,1.-abs(radius-shaft)/(.74*uWake.x+sqrt(age)));
 float boil=drive*screw*energy*(.104+.073*sin(path*3.14159265+side*2.6-4.6*uClock))/(1.+age);
 // Keep a small bias at the troughs to avoid fighting the opaque sea.
 loc+=up*(wave.x+.035+raised+boil);
 vec3 outwards=right*hand+.31*cross(up,right);
 float bank=lift/width*(bow?.61*edge:2.25*(edge*lip+.56*inner*roll));
 vec3 n=normalize(up-grade+outwards*bank);
 vec3 view=cameraPosition-loc;
 vec3 halfDir=uSun+view*inversesqrt(max(.0001,dot(view,view)));
 halfDir*=inversesqrt(max(.0001,dot(halfDir,halfDir)));
 vLight=vec4(max(0.,dot(n,uSun)),pow(max(0.,dot(n,halfDir)),35.),impact,station);
 vWater=vec4(side,crest,width,path);
 vMark=vec4(energy,age,turn,drive);
 vec4 mv=modelViewMatrix*vec4(loc,1.);gl_Position=projectionMatrix*mv;`+logv+'}';
const wakeF=fhead+`
varying vec4 vWater,vMark,vLight;
uniform vec4 uWake,uSeaLight;
uniform sampler2D uFoam;
float ridge(float delta,float width){
 float x=delta/width;
 float bell=max(0.,1.-x*x);
 return bell*bell;
}
void main(){`+logf+`
 float beam=uWake.x,age=vMark.y,turn=vMark.z,drive=vMark.w;
 bool bow=vLight.w>=0.;
 float side=vWater.x,d=abs(side),crest=vWater.y,width=vWater.z;
 // Old packets stretch in the direction of travel, slowly slip astern,
 // and spread in the propeller race. All path frequencies tile at 1024 m.
 vec2 uv=vec2(side,vWater.w+.67*age);
 float eddy=texture2D(uFoam,uv*vec2(.016,.009765625)).r-.5;
 uv+=vec2(.30,-.17)*eddy;
 float vein=texture2D(uFoam,uv*vec2(.087,.0439453125)).r-.5;
 float fleck=texture2D(uFoam,uv*vec2(.356,.1953125)+.012*vein).r-.5;
 float churn=clamp(.47+.37*eddy+.69*vein+.86*fleck,0.,1.);
 float edge=d-crest+width*(1.14*eddy+.57*vein+.21*fleck);
 float filtered=width+.37*fwidth(d-crest);
 float lip=ridge(edge,filtered);
 float hollow=ridge(edge+1.30*width,1.11*filtered);
 float fringe=ridge(edge-.92*width,1.14*filtered);
 float wash=0.,inner=0.,shadow=0.;
 if(!bow){
  // Centrifugal bias on the breaking shoulder and the screw jet trail
  // the helm independently. Persistent bubbles rise through the gaps.
  float shaft=beam*(uWake.y==2.? .96:uWake.y==1.? .13:.24);
  float skew=turn*min(.24*crest,.50*beam+.14*age)*smoothstep(.0,.67,age);
  float drift=abs(side+skew)-shaft+(.69+.19*age)*eddy+.43*vein;
  float breadth=beam*(uWake.y==2.? .23:.52)+(.68+.49*drive)*sqrt(age);
  float mid=ridge(drift,1.12*breadth);
  float streak=ridge(drift-1.13*breadth,.63*breadth);
  float release=smoothstep(.0,.062+.04*eddy+.034*vein,age);
  wash=release*(mid+.56*streak)*(.67+.53*drive);
  float offset=d-crest*(.50/.76)+width*(.61*eddy+.33*vein);
  inner=release*ridge(offset,.86*filtered);
  shadow=release*ridge(offset+.99*width,1.06*filtered);
 }else wash=.74*smoothstep(.0,.081,vLight.w)*ridge(edge+.54*width,.83*filtered);
 float fresh=1./(1.+age*.43+age*age*.071);
 float breaking=(lip+.47*inner+.31*fringe)*vLight.z*(1.-.23*turn*sign(side));
 float froth=fresh*(1.02*wash+breaking)*(.11+1.80*churn*churn);
 float faces=(.69*lip+.53*fringe+.46*inner)*(.44+.80*churn);
 float dark=.59*hollow+.39*shadow;
 float a=vMark.x*clamp(.74*froth+.54*faces+.78*dark+.32*wash,0.,.96);
 a*=1.-smoothstep(1.02,1.54,(d-crest)/width);
 if(bow)a*=(1.-smoothstep(.84,.98,vLight.w))
           *smoothstep(-1.52,-.81,(d-crest)/width);
 if(a<.004)discard;
 vec3 white=vec3(.49,.64,.74)*uSeaLight.w+uSeaLight.rgb*(.36+.65*vLight.x);
 vec3 water=mix(vec3(.009,.041,.058),vec3(.084,.29,.35),clamp(faces+.62*wash-dark,0.,1.));
 water*=.79*uSeaLight.w+uSeaLight.rgb*(.18+.57*vLight.x);
 vec3 foam=mix(water,white,smoothstep(.07,.91,froth));
 foam+=uSeaLight.rgb*faces*(.084+1.23*vLight.y)*(.60+.84*churn);
 foam+=vec3(.011,.027,.041)*(.45+.88*min(froth,1.));
 gl_FragColor=vec4(foam,min(.96,a));`+fend+'}';
function wf(v,f,u,o={}){return new T.ShaderMaterial({vertexShader:v,fragmentShader:f,uniforms:u,...o});}
function grid(){
 const g=new T.BufferGeometry(),n=ND+1,positions=new Float32Array(n*n*3),indices=[];
 for(let j=0;j<n;j++)for(let i=0;i<n;i++){
  let k=j*n+i;positions[3*k]=i*STEP-HALF;positions[3*k+2]=j*STEP-HALF;
  if(i<ND&&j<ND)indices.push(k,k+n,k+1,k+1,k+n,k+n+1);
 }
 g.setAttribute('position',new T.BufferAttribute(positions,3).setUsage(T.DynamicDrawUsage));
 g.setAttribute('normal',new T.BufferAttribute(new Float32Array(n*n*3),3).setUsage(T.DynamicDrawUsage));
 g.setAttribute('substrate',new T.BufferAttribute(new Float32Array(n*n*2),2).setUsage(T.DynamicDrawUsage));
 g.setAttribute('skyAccess',new T.BufferAttribute(new Float32Array(n*n),1).setUsage(T.DynamicDrawUsage));
 g.setAttribute('bedHorizon',new T.BufferAttribute(new Uint8Array(n*n*4),4,true).setUsage(T.DynamicDrawUsage));
 g.setIndex(indices);return g;
}
// Area-weighted triangle normals on the regular metric grid. Accumulate
// in index order to match computeVertexNormals(), even on the perimeter.
// Only the heights vary. A clipped index buffer can stay in place.
function bedNormals(g){
 const {position,normal}=g.attributes,p=position.array,v=normal.array,n=ND+1;
 v.fill(0);
 const add=(i,x,z)=>{v[i]+=x;v[i+1]+=STEP*STEP;v[i+2]+=z;};
 for(let z=0;z<ND;z++)for(let x=0;x<ND;x++){
  const i=3*(z*n+x),j=i+3*n;
  const a=p[i+1],b=p[i+4],c=p[j+1],d=p[j+4];
  const ex=(a-b)*STEP,ez=(a-c)*STEP,fx=(c-d)*STEP,fz=(b-d)*STEP;
  add(i,ex,ez);add(j,ex,ez);add(i+3,ex,ez);
  add(i+3,fx,fz);add(j,fx,fz);add(j+3,fx,fz);
 }
 for(let i=0;i<v.length;i+=3){
  const x=v[i],y=v[i+1],z=v[i+2],k=1/Math.sqrt(x*x+y*y+z*z);
  v[i]=x*k;v[i+1]=y*k;v[i+2]=z*k;
 }
 normal.needsUpdate=true;
}
// Rising ground on either side closes the aperture of a groove. Use the
// same metric heights as the collision mesh at two support radii. Opposite
// pairs cancel a constant slope. Only recompute when the patch changes.
function bedExposure(g){
 const {position,skyAccess,bedHorizon}=g.attributes;
 const n=ND+1,p=position.array,a=skyAccess.array;
 const packed=bedHorizon.array;
 packed.fill(0);a.fill(1);
 // Conservative shadow slopes to the next two banks. Store the four
 // directions with the bed, so a moving sun does not rebuild terrain.
 const slopes=[3,3*n,-3,-3*n];
 for(let z=6;z<n-6;z++)for(let x=6;x<n-6;x++){
  const i=z*n+x,k=i*3+1,h=p[k];
  for(let j=0;j<4;j++){
   const s=slopes[j],slope=Math.max(0,(p[k+s]-h),.5*(p[k+2*s]-h),
     .333333*(p[k+3*s]-h),.166667*(p[k+6*s]-h))/STEP;
   packed[4*i+j]=Math.min(255,Math.round(85*slope));
  }
 }
 bedHorizon.needsUpdate=true;
 for(let z=3;z<n-3;z++)for(let x=3;x<n-3;x++){
  const i=z*n+x,k=i*3+1,h=p[k]*2;
  const nearby=Math.max(0,p[k-3]+p[k+3]-h)+Math.max(0,p[k-3*n]+p[k+3*n]-h);
  const far=Math.max(0,p[k-9]+p[k+9]-h)+Math.max(0,p[k-9*n]+p[k+9*n]-h);
  a[i]=.49+.51/(1.+.51*nearby+.165*far);
 }
 skyAccess.needsUpdate=true;
}
function fieldU(t,d){return {uPatch:{value:new T.Vector2()},uTime:t,uDay:d,uMedium:{value:new T.Color()},uColumn:{value:new T.Vector4()}};}
function makeWake(day,{uSeaDome,...waves},clock){
 // 16 KiB plus mipmaps, allocated once. Derivatives filter out unresolved
 // bubbles on small screens and at the far end of the trail.
 const noise=new Uint8Array(128*128);
 for(let i=0;i<noise.length;i++)noise[i]=whiteNoise(i+913)*256;
 const tex=new T.DataTexture(noise,128,128,T.RedFormat);
 tex.name='Marine / foam breakup';tex.wrapS=tex.wrapT=T.RepeatWrapping;
 tex.generateMipmaps=true;tex.minFilter=T.LinearMipmapLinearFilter;
 tex.magFilter=T.LinearFilter;tex.needsUpdate=true;
 // Ten stations along each chine become twenty lateral cells astern.
 // Split the centreline so each bow half can turn its long axis forward.
 const g=new T.InstancedBufferGeometry(),positions=[],indices=[];
 for(const hand of [-1,1])for(let k=0;k<=2;k++)for(let row=0;row<=10;row++){
  const a=positions.length/3;positions.push(hand,row,k*.5);
  if(row<10&&k<2)indices.push(a,a+1,a+11,a+11,a+1,a+12);
 }
 g.setAttribute('position',new T.Float32BufferAttribute(positions,3));g.setIndex(indices);g.instanceCount=0;
 for(const [k,w] of [['mCenter',4],['mSide',4],['mForward',4],['mShape',4]])g.setAttribute(k,new T.InstancedBufferAttribute(new Float32Array(MARKS*w),w).setUsage(T.DynamicDrawUsage));
 g.setAttribute('mDrive',new T.InstancedBufferAttribute(new Int8Array(MARKS*4),4).setUsage(T.DynamicDrawUsage));
 const wake=new T.Mesh(g,wf(wakeV,wakeF,{uDay:day,uClock:clock,uFoam:{value:tex},uSun:{value:V()},uTrailX:{value:V()},uTrailZ:{value:V()},
  uBow:{value:new T.Vector4()},uWake:{value:new T.Vector4(0,0,0,0)},...waves},{side:T.DoubleSide,transparent:true,depthWrite:false}));
 wake.material.forceSinglePass=true;wake.frustumCulled=false;wake.renderOrder=2;wake.name='Marine / stern and bow wake';wake.visible=false;return wake;
}
function whiteNoise(n){const x=Math.sin(n*127.1+91.71)*43758.5453123;return x-Math.floor(x);}
export class MarineDisplay{
 #prepared=null;#lastFrame=0;#disposed=false;
 get surfaceWaveUniforms(){return this._waveU;}
 constructor(scene,hydrosphere,sunDir,hullLight=null,panel=null,nativeDepth=false){
  this._needLocalDepth=nativeDepth;
  this.hullLight=hullLight;
  if(!scene?.isScene||typeof hydrosphere?.setVesselDisplay!=='function'||typeof hydrosphere.clearVesselDisplay!=='function')throw TypeError('MarineDisplay needs explicit water receiver');
  this.scene=scene;this.hydrosphere=hydrosphere;this.sun=(sunDir||new T.Vector3(0,1,0)).clone().normalize();
  this._waveFrame=createOceanWaveFrame();this._sampledSurface={};this._waveRad=V();
  this.illumination=new MarineLight();
  this._waveU={...makeOceanWaveUniforms(),uSeaLight:{value:new T.Vector4(1,1,1,1)},
   uSeaBreeze:{value:new T.Vector4(0,0,0,0)},uSeaWash:{value:new T.Vector2()},uSeaShade:{value:new T.Vector4(0,0,0,0)},
   uSeaSky:{value:new T.Vector4(0,1,.35,0)},uSeaDome:{value:this.illumination.texture},
   uWaterGrid:{value:new T.Vector4(0,0,0,0)},uWaterShelf:{value:new T.Vector4()},
   uHullPosition:{value:new T.Vector4()},
   uHullHeading:{value:new T.Vector4()},uHullShape:{value:new T.Vector4()},uHullPaint:{value:new T.Vector3()}};
  this.medium=new T.Color();this.waterFog=new T.FogExp2(0x15585b,.015);
  this._clock={value:0};this._day={value:1};this.underwater=false;
  this.world=new T.Group();this.world.name='Marine / local underwater environment';this.world.visible=false;
  // Let opaque hull and port metal populate depth first, including
  // after a vessel switch when the same water materials are older.
  this.world.renderOrder=1;
  this.wake=makeWake(this._day,this._waveU,this._clock);
  const bed=this._bed={...fieldU(this._clock,this._day),uSeaLight:this._waveU.uSeaLight,uSeaShade:this._waveU.uSeaShade,
   uEstuaryExtinction:{value:0},
   uPanelCover:panel?.uPanelCover??{value:new T.Vector4(0,0,0,0)},uPanelViewport:panel?.uPanelViewport??{value:new T.Vector4()},
   uCausticA:hullLight?.uCausticA??{value:new T.Vector4()},uCausticB:hullLight?.uCausticB??{value:new T.Vector4()},
   uLamp:{value:V()},uAim:{value:V()},uLampArm:{value:V()},uVessel:{value:V()},
   uBodyAxis:{value:new T.Vector4()},uBodyRadius:{value:3},uHullShadow:{value:new T.Vector2()},
   uRefract:{value:V()},uReefAxes:{value:new T.Vector4()},uObserver:{value:V()},uLampPath:{value:new T.Vector4()},uLampLength2:{value:new T.Vector4()}};
  this.reef=new ReefDisplay(this.world,bed,STEP);
  this.shoals=new ShoalDisplay(this.world,bed,STEP,nativeDepth);
  this.bottom=new T.Mesh(grid(),wf(sfvert,floorFrag,{...bed,uGrain:this.wake.material.uniforms.uFoam,uContact:{value:this.reef.shadow},uRubble:this.reef.rubble}));
  this.bedVisibility=new BedVisibility(this.bottom.geometry);
  this.bottom.name='Seabed / fictional bathymetry and moving caustics';this.bottom.frustumCulled=false;this.bottom.renderOrder=1;
  const span=HALF+50,surface=new T.PlaneGeometry(2*span,2*span,48,48);surface.rotateX(-Math.PI/2);
  // Preserve a large fogged area above the observer but spend vertices nearby.
  const pts=surface.attributes.position,warp=x=>x*(.115+.885*x*x/(span*span));
  for(let i=0;i<pts.count;i++)pts.setXYZ(i,warp(pts.getX(i)),0,warp(pts.getZ(i)));
  this.surface=new T.Mesh(surface,wf(surfaceVert,surfaceFrag,{...bed,...this._waveU,
    uUnderFlow:{value:new T.Vector4(0,0,0,0)},
    uSeaAtlas:hydrosphere.uniforms?.surface?.uSeaAtlas??this.reef.rubble},{side:T.BackSide}));
  this.surface.name='Sea surface / seen from below';this.surface.frustumCulled=false;
  this.ceilingVisibility=new BedVisibility(surface);
  this._ceilingOrientation=new T.Quaternion();
  const bg=new T.BufferGeometry(),samples=new Float32Array(768*3);
  for(let i=0;i<samples.length;i++)samples[i]=whiteNoise(i+1)*(i%3===1?25:47);
  bg.setAttribute('position',new T.BufferAttribute(samples,3));
  this.bubbles=new T.Points(bg,wf(bubbleV,bubbleF,{uTime:this._clock,uDay:this._day,uPatch:bed.uPatch,uEye:{value:V()},uViewport:{value:720},uLevel:{value:0}},{transparent:true,depthWrite:false}));
  this.bubbles.frustumCulled=false;this.bubbles.renderOrder=2;this.bubbles.name='Drifting plankton / bubbles';
  const viewport=new T.Vector2();this.bubbles.onBeforeRender=renderer=>{renderer.getDrawingBufferSize(viewport);this.bubbles.material.uniforms.uViewport.value=viewport.y;};
  const fill=new T.BufferGeometry();
  fill.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3));
  this.veil=new T.Mesh(fill,wf(veilV,veilF,bed,{depthWrite:false,depthFunc:T.EqualDepth}));
  this.veil.frustumCulled=false;this.veil.renderOrder=10000;this.veil.name='Water column / transmitted sunlight';
  this.world.add(this.bottom,this.surface,this.bubbles,this.veil);

  this.bowSpray=new BowSpray(this.wake);
  this._base=V();this._east=V();this._south=V();this._up=V();this._center=V();this._pt=V();this._eye=V();
  this._mat=new T.Matrix4();this._fwd=V();this._side=V();this._dir=V();this._stern=V();this._last=V();this._prev=V();
  this._records=Array.from({length:MARKS},()=>({pos:V(),fwd:V(),right:V(),birth:-1e6,speed:0,width:0,len:0}));
  this._idx=0;this._track=false;this._gx=NaN;this._gz=NaN;this._basis=false;this._active=false;
  this._habitat={};this._local=new T.Quaternion();
  this.stats={underwater:false,seabedRebuilds:0,wakeMarks:0,bowSpray:0,geometryHeightSamples:0,
   seabedStep:STEP,bedTriangles:0,colonies:this.reef.counts,reefInstances:0,visibleReef:0,fish:0};
 }
 _setOwnUnderwater(on){
  if(on===this.underwater)return;
  this.world.visible=this.underwater=this.stats.underwater=on;
 }
 _patch(cameraWorld,origin,state,low){
  const up=this._up,E=this._east,S=this._south;
  if(!this._basis||this._base.distanceToSquared(cameraWorld)>1e8){
   // A near chase and a later cockpit switch must share a basis. A remote
   // orbit can itself be >10 km from the vessel: anchor it at the eye once.
   const anchor=state.pos.distanceToSquared(cameraWorld)>9e3**2?cameraWorld:state.pos;
   up.copy(anchor).normalize();this._base.copy(up).multiplyScalar(R);
   E.set(up.z,0,-up.x);if(E.lengthSq()<1e-12)E.set(0,0,1);E.normalize();S.crossVectors(E,up).normalize();
   this.world.quaternion.setFromRotationMatrix(this._mat.makeBasis(E,up,S));
   this._local.copy(this.world.quaternion).invert();this._gx=this._gz=NaN;this._basis=true;
  }
  const delta=this._pt.copy(cameraWorld).sub(this._base),x=delta.dot(E),z=delta.dot(S);
  const snap=STEP*6,gx=Math.round(x/snap)*snap,gz=Math.round(z/snap)*snap;
  this._center.copy(this._base).addScaledVector(E,gx).addScaledVector(S,gz);
  this.world.position.copy(this._center).sub(origin);
  // Tangent-plane height correction uses local ECEF, not millions of metres in float.
  // Keep the dense part of the ceiling above the observer even when
  // the bed's 15 m window snaps. World-anchored phases move continuously.
  const curve=-((x*x+z*z)/(2*R));
  this.surface.position.set(x-gx,curve,z-gz);
  this.surface.quaternion.setFromUnitVectors(Y,this._eye.set(x/R,1,z/R).normalize());
  this.bubbles.material.uniforms.uLevel.value=curve;
  this.bubbles.material.uniforms.uEye.value.set(x-gx,delta.dot(up),z-gz);
  const bed=this._bed;
  bed.uObserver.value.copy(this.bubbles.material.uniforms.uEye.value);
  // Align both beams with the two lenses on each dive craft, even when
  // rolling or when only the camera is underwater beneath a surface vessel.
  bed.uVessel.value.copy(state.pos).sub(this._center).applyQuaternion(this._local);
  const id=state.profile?.id,lenses=id==='sub'?researchLamp:UNDERWATER_PROFILES[id]?.lamp;
  const lamp=lenses??researchLamp;
  // Shoals avoid the hull and its moving screws, independently of where
  // the lamps point. Fit a rounded envelope between quarter-length stations.
  const axis=this._pt.set(0,0,1).applyQuaternion(state.q).applyQuaternion(this._local);
  bed.uBodyAxis.value.set(axis.x,axis.y,axis.z,lenses ? .25*(state.profile.length??5.4) : 0);
  bed.uBodyRadius.value=lenses ? .5*(state.profile.span??3.25)+.44 : 3;
  bed.uAim.value.set(0,-lamp.pitch,-1).normalize().applyQuaternion(state.q).applyQuaternion(this._local);
  bed.uLamp.value.set(0,lamp.y,lamp.z).applyQuaternion(state.q).applyQuaternion(this._local).add(bed.uVessel.value);
  bed.uLampArm.value.set(lenses?.x??0,0,0).applyQuaternion(state.q).applyQuaternion(this._local);
  prepareLampPath(bed,this._pt);
  // Snell refraction from air into water in the fixed tangent frame.
  const sun=bed.uRefract.value.copy(this.sun).applyQuaternion(this._local).multiplyScalar(1/1.333);
  sun.y=Math.sqrt(Math.max(0,1-sun.x*sun.x-sun.z*sun.z));
  // The daylight footprint follows the keel, including during a bank.
  // Keep the existing research capsule's soft shadow as the scale reference.
  const keel=bed.uBodyAxis.value,k=1/Math.sqrt(Math.max(1e-5,keel.x*keel.x+keel.z*keel.z));
  bed.uReefAxes.value.set(sun.x/sun.y,sun.z/sun.y,keel.x*k,keel.z*k);
  const shape=UNDERWATER_PROFILES[id];
  if(shape)bed.uHullShadow.value.set(3.4*(shape.length/5.4)**2,1.52*(shape.span/3.25)**2);
  else bed.uHullShadow.value.set(3.4,1.52);
  const offset=this._pt.copy(origin).sub(this._base),wf=this._waveFrame,wu=this._waveU;
  const ex=wu.uWAxisX.value,ez=wu.uWAxisZ.value;
  causticTrain(bed.uCausticA.value,wf,wf.count-2,this.stats.waveStrength,ex,ez,E,S,offset);
  causticTrain(bed.uCausticB.value,wf,wf.count-1,this.stats.waveStrength,ex,ez,E,S,offset);
  // Refract the common ray origin and attenuate the light once per eye.
  // Keep phases small at the 15 m snap. All wet materials share the result.
  const height=bed.uObserver.value.y-curve,ax=x-height*sun.x/sun.y,az=z-height*sun.z/sun.y;
  const aWave=bed.uCausticA.value,bWave=bed.uCausticB.value;
  const fade=sat((94+height)/20);
  bed.uColumn.value.set((ax*aWave.x+az*aWave.y+aWave.z)%(2*Math.PI),(ax*bWave.x+az*bWave.y+bWave.z)%(2*Math.PI),
   Math.exp((.029+bed.uEstuaryExtinction.value)*Math.min(0,height))*fade*fade*(3-2*fade),state.profile?.id==='sub'?1:0);
  if(this.hullLight){
   const {uReefX,uReefZ,uDive}=this.hullLight;
   // The world matrix translates to the vehicle origin. Encode the
   // inverse local basis and the depth offset in two affine rows.
   const level=-(offset.dot(E)**2+offset.dot(S)**2)/(2*R);
   const row=(v,axis,k)=>{
    const dir=this._eye.copy(axis).addScaledVector(up,-k/sun.y);
    v.set(dir.x,dir.y,dir.z,offset.dot(dir)+level*k/sun.y);
   };
   row(uReefX.value,E,sun.x);row(uReefZ.value,S,sun.z);
   uDive.value.set(Math.max(0,level-offset.dot(up)),this._clock.value,0,0);
  }
  if(gx===this._gx&&gz===this._gz&&low===this._low)return;
  this._low=low;
  // Grid centres snap to whole STEP multiples; overlapping old/new vertices
  // have identical tangent-plane (px,pz), basis and base. Reuse their actual
  // Float32 heights (including spherical correction). New basis/teleport has
  // no valid overlap. Retain the rock and coral masks with each vertex.
  const dx=(gx-this._gx)/STEP,dz=(gz-this._gz)/STEP,n=ND+1;
  const overlap=Number.isInteger(dx)&&Number.isInteger(dz)&&Math.abs(dx)<n&&Math.abs(dz)<n;
  this._gx=gx;this._gz=gz;
  bed.uPatch.value.set(gx,gz);
  const {position:a,substrate}=this.bottom.geometry.attributes;
  // A monotone traversal is memmove-safe for every retained vertex: its
  // source always sits at the same signed linear offset; no temporary cache.
  const stride=dz*n+dx,step=overlap&&stride<0?-1:1;
  let samples=0;
  for(let i=step<0?a.count-1:0;i>=0&&i<a.count;i+=step){
   if(overlap){
    const oldCol=i%n+dx,oldRow=Math.floor(i/n)+dz;
    if(oldCol>=0&&oldCol<n&&oldRow>=0&&oldRow<n){
     a.setY(i,a.getY(i+stride));
     substrate.setXY(i,substrate.getX(i+stride),substrate.getY(i+stride));continue;
    }
   }
   samples++;
   const ox=a.getX(i),oz=a.getZ(i),px=ox+gx,pz=oz+gz;
   this._pt.copy(this._base).addScaledVector(E,px).addScaledVector(S,pz).normalize();
   // Accurate tangent-plane intersection on the radius R-depth shell.
   const depth=sampleOceanFloor(this._pt,this._habitat),r=R-depth;
   substrate.setXY(i,this._habitat.rock,this._habitat.reef);
   const sq=px*px+pz*pz;
   a.setY(i,-depth-sq/(r+Math.sqrt(Math.max(0,r*r-sq))));
  }
  a.needsUpdate=substrate.needsUpdate=true;
  bedNormals(this.bottom.geometry);
  this.bedVisibility.rebuild();bedExposure(this.bottom.geometry);
  this.bottom.geometry.computeBoundingSphere();
  this.stats.reefInstances=this.reef.rebuild(this.bottom.geometry,gx,gz,WORLD_SEED,low);
  this.stats.fish=this.shoals.rebuild(this.bottom.geometry,gx,gz,WORLD_SEED,low);
  this.stats.seabedRebuilds++;this.stats.geometryHeightSamples+=samples;
 }
 _clearTrail(){
  this._track=false;this._idx=0;this._wakeTime=undefined;this._wakeHull=undefined;
  for(const r of this._records)r.birth=-1e6;
  this.wake.geometry.instanceCount=0;this.wake.visible=false;this.stats.wakeMarks=0;
 }
 _deposit(c,f,r,width,len,speed,birth,path=0,slope=.354,life=9,turnLoad=0,drive=0,contact=1){
  // Probe the full lifetime footprint once when writing each station.
  // A rejected sample also breaks the strip so it cannot cross dry ground.
  const link=this._idx&&this._records[(this._idx-1)%MARKS],canJoin=link&&!this._wakeGap;
  this._wakeGap=true;
  this._dir.copy(c).normalize();const open=1-seaIceCoverage(this._dir.y);
  if(open<.0001||landMask(this._dir)>=0)return;
  const span=width*2.03+speed*slope*life/.76;
  for(const sign of [-1,1]){
   if(landMask(this._dir.copy(c).addScaledVector(r,sign*span).normalize())>=0)return;
   if(landMask(this._dir.copy(c).addScaledVector(f,sign*len*1.3).normalize())>=0)return;
  }
  const k=this._records[this._idx++%MARKS];
  k.pos.copy(c).normalize().multiplyScalar(R);k.fwd.copy(f);k.right.copy(r);
  k.speed=speed;k.birth=birth;k.open=open*contact;k.width=width;k.len=len;
  k.turn=turnLoad;k.drive=drive;
  k.path=(path+1024)%1024;k.slope=slope;k.life=life;k.cap=Infinity;
  k.join=!!canJoin&&link.birth<birth&&link.fwd.dot(f)>.45&&link.pos.distanceToSquared(k.pos)<4*len*len;
  k.ramp=k.join?Math.min(1,link.ramp+.24):0;
  if(k.join){
   // At a tight helm angle, limit the spread before the inner edge
   // crosses itself. Both adjacent strips share the same limiting radius.
   const turn=link.right.distanceTo(r);
   if(turn>.003){
    k.cap=.84*link.pos.distanceTo(k.pos)/turn;
    link.cap=Math.min(link.cap,k.cap);
   }
  }
  this._wakeGap=false;
 }
 _trail(s,origin,dt,view){
  const fwd=this._fwd,right=this._side,dir=this._dir.copy(s.pos).normalize(),g=this.wake.geometry;
  const id=s.profile?.id||s.id,yacht=id==='yacht',sub=id==='sub'||s.profile?.kind==='submersible',lun=id==='lun';
  // Deposit on the vessel clock. A long physics step must not compress
  // several seconds of travelled water into one display frame.
  const simulated=s.marine&&Number.isFinite(s.time);
  const now=simulated?s.time:this._clock.value;
  if(this._wakeTime!==undefined){
   if(now<this._wakeTime||this._wakeHull!==id){this._clearTrail();this.bowSpray.reset();}
   else if(simulated)dt=now-this._wakeTime;
  }
  this._wakeTime=now;this._wakeHull=id;
  const beam=s.profile?.wakeBeam??(yacht?2.38:sub?1.30:1.42),lag=s.profile?.wakeLag??(yacht?6.7:sub?2.4:3.7);
  const length=s.profile?.length??(yacht?14.62:8.65);
  const u=this.wake.material.uniforms,params=u.uWake.value,b=g.attributes;
  u.uSun.value.copy(this.sun);
  const x=u.uTrailX.value.set(dir.z,0,-dir.x);
  if(x.lengthSq()<1.e-10)x.set(1,0,0);
  x.normalize();const z=u.uTrailZ.value.crossVectors(dir,x).normalize();
  const rough=sat(s.seaEnvironment?.whitecap??0);
  params.set(beam,id==='earthrace'?1:id==='seashadow'?2:0,rough,this._idx||this._track?params.w:0);
  let i=0,head=null,headX=0,headZ=0,headAge=0,headEnergy=0,headPath=0;
  let headTurn=0,headDrive=0;
  const alt=s.pos.length()-R-(s.waveHeight||0);
  const draft=Math.max(.42,s.profile?.clearance??.6);
  // Keep foam laid down before liftoff, without writing a fresh wake
  // behind a hull that has separated from a retreating wave.
  const contact=sat((1.22-alt/draft)/.82)*sat(1-(s.glideHeight||0)/1.45);
  const afloat=alt>-.84||(!sub&&alt>-(s.seaEnvironment?.maxHeight||0));
  if(s.vel&&contact>.01&&afloat&&!s.crashed&&!s.grounded&&!s.submerged&&s.onSurface!==false&&s.blockedBy!=='shore'){
   fwd.copy(s.vel).addScaledVector(dir,-s.vel.dot(dir));const speed=fwd.length();
   if(speed>.62){
    fwd.multiplyScalar(1/speed);right.crossVectors(fwd,dir).normalize();
    // The right-hand side is lower at positive bank. Measure the
    // wave-to-hull height there, including the pose of the actual bow.
    const width=opticalShape[id]?.[0]??beam;
    const heel=(s.bowSideSlope??Math.sin((s.bank||0)*Math.PI/180))*width;
    const load=1+.81*(s.bowImmersion||0)/draft+.26*Math.tanh((s.bowEntrySpeed||0)*.74);
    const lean=.81*heel/draft;
    u.uBow.value.set(T.MathUtils.clamp(load-lean,.14,1.5),T.MathUtils.clamp(load+lean,.14,1.5),width/beam,lag/length);
    // Signed lateral acceleration and screw load are stored at BOTH
    // ends of each section in four bytes. Retain them after throttling off.
    headTurn=Math.round(127*T.MathUtils.clamp(-(s.rates?.y||0)*speed/6,-1,1));
    headDrive=Math.round(127*sat(s.enginePower??(speed/18)));
    const stern=this._stern.copy(s.pos).addScaledVector(fwd,-lag).normalize().multiplyScalar(R);
    const step=Math.max(.79,Math.min(7.35,speed*(lun ? .17 : .267)));
    if(this._track&&this._last.distanceToSquared(stern)>Math.max(10000,(speed*dt*6+30)**2)){
     this._clearTrail();this.bowSpray.reset();params.w=0;
    }
    if(dt>0||(!this._track&&!this._idx&&simulated&&now<=.30)){
     // tan(19.47 degrees) for a displacement hull in deep water. A fast
     // planing hull concentrates energy into a narrower wedge. Shoaling
     // broadens it near the shallow-water gravity-wave speed.
     const fn=speed/Math.sqrt(9.81*length),fh=speed/Math.sqrt(9.81*Math.max(1,s.waterDepth??60));
     const shoal=Math.max(0,1-Math.abs(1-fh)*2.55);
     const slope=.354-.089*sat((fn-.38)/1.04)+.085*shoal+.022*rough;
     const life=lun?5.6:Math.min(10.65,7.45+.265*speed);
     // The initial game state is already at cruising speed. Continue that
     // track a short way astern on first launch, never after stopping.
     if(!this._track){
      this._wakePath=params.w=(params.w+speed*dt)%1024;
      this._wakeBirth=now;
      const n=!this._idx&&!sub&&s.time<=.30?Math.floor(speed*3/step):0;
      this._wakeGap=true;
      for(let j=n;j>=0;j--){
       this._pt.copy(stern).addScaledVector(fwd,-j*step);
       this._deposit(this._pt,fwd,right,beam,step,speed,now-j*step/speed,params.w-lag-j*step,slope,life,headTurn,headDrive,contact);
      }
      this._track=true;this._last.copy(stern);
     }else{
      // Integrate actual transom travel. Reconstructing age from current
      // speed would pull a turn backwards as soon as the throttle closes.
      const d=this._last.distanceTo(stern),n=Math.floor(d/step);
      params.w=(this._wakePath+d)%1024;
      if(n){
       const elapsed=now-this._wakeBirth;
       this._prev.copy(this._last);
       for(let j=Math.max(1,n-6);j<=n;j++){
        const fraction=j*step/d;
        this._pt.lerpVectors(this._prev,stern,fraction);
        this._deposit(this._pt,fwd,right,beam,step,speed,this._wakeBirth+elapsed*fraction,this._wakePath-lag+j*step,slope,life,headTurn,headDrive,contact);
       }
       this._last.lerpVectors(this._prev,stern,n*step/d);
       this._wakePath=(this._wakePath+n*step)%1024;
       this._wakeBirth+=elapsed*(n*step/d);
      }
     }
    }
    if(this._track&&!this.underwater){
     const half=.5*length,span=2.03*beam;
     const center=this._pt.copy(s.pos).normalize().multiplyScalar(R);
     const open=1-seaIceCoverage(this._dir.copy(center).normalize().y);
     let wet=open>.0001&&landMask(this._dir)<0;
     for(const sign of [-1,1]){
      if(!wet)break;
      wet=landMask(this._dir.copy(center).addScaledVector(right,sign*span).normalize())<0&&
          landMask(this._dir.copy(center).addScaledVector(fwd,sign*half).normalize())<0;
     }
     if(wet){
      headEnergy=open*contact*(.085+.865*sat((speed-.62)/11.5));
      if(!sub){
       center.sub(origin);
       b.mCenter.setXYZW(i,center.x,center.y,center.z,0);
       b.mSide.setXYZW(i,right.x,right.y,right.z,0);b.mForward.setXYZW(i,fwd.x,fwd.y,fwd.z,0);
       b.mShape.setXYZW(i,span,half,headEnergy,-1);
       b.mDrive.setXYZW(i,headTurn,headDrive,headTurn,headDrive);
       i++;
      }
      if(!this._wakeGap){
       head=stern;headPath=(params.w-lag+1024)%1024;
       headX=span*right.dot(x);headZ=span*right.dot(z);
      }
     }
    }
   }else this._track=false;
  }else this._track=false;
  if(this.underwater){g.instanceCount=0;this.wake.visible=false;this.stats.wakeMarks=0;return;}
  // A section fits between its two span vectors. Project their endpoints
  // onto the viewing direction in double precision. Include the maximum
  // swell and a metre for the two breaking ridges and propeller wash.
  // Skip only a fully rearward strip, never a deposited station. A turn
  // can bring the old wake back in front of a cockpit or orbit camera.
  const look=view?.forward&&view.eye&&view.projection?.[11]===-1?this._dir.fromArray(view.forward):null;
  const limit=look?this._pt.fromArray(view.eye).dot(look)-(s.seaEnvironment?.maxHeight??OCEAN_WAVE_ENVELOPE)-1:0;
  const fx=look?x.dot(look):0,fz=look?z.dot(look):0;
  let behind=look&&head&&head.dot(look)+Math.abs(fx*headX+fz*headZ)<limit,remaining=MARKS-i;
  // Consecutive end sections form a single continuous strip. Only the
  // current partial segment follows the moving transom. Each earlier
  // section retains its position, speed, course and water conditions.
  for(let j=0;j<Math.min(this._idx,MARKS)&&remaining;j++){
   const q=this._records[(this._idx+MARKS-1-j)%MARKS],age=now-q.birth;
   if(age<0||age>=q.life){head=null;continue;}
   const fade=sat(1-age/q.life);
   const energy=head?q.open*(.085+.865*sat((q.speed-.62)/11.5))*fade*(1.65-.65*fade)*q.ramp:0;
   const span=Math.min(q.cap,q.width*2.03+q.slope*q.speed*age/.76);
   const sx=span*q.right.dot(x),sz=span*q.right.dot(z);
   const rear=look&&q.pos.dot(look)+Math.abs(fx*sx+fz*sz)<limit;
   if(head)remaining--;
   if(head&&!(behind&&rear)){
    const p=this._pt.copy(q.pos).sub(origin);
    b.mCenter.setXYZW(i,p.x,p.y,p.z,q.path);
    p.copy(head).sub(origin);
    // A 1024-m wrap contains whole periods of every noise octave.
    b.mForward.setXYZW(i,p.x,p.y,p.z,headPath+(headPath<q.path-512?1024:0));
    b.mSide.setXYZW(i,sx,sz,headX,headZ);
    b.mShape.setXYZW(i,energy,headEnergy,headAge,age);
    b.mDrive.setXYZW(i,q.turn,q.drive,headTurn,headDrive);
    i++;
   }
   head=q.join?q.pos:null;headX=sx;headZ=sz;headAge=age;headEnergy=energy;headPath=q.path;
   headTurn=q.turn;headDrive=q.drive;behind=rear;
  }
  if(i)for(const k of ['mCenter','mSide','mForward','mShape','mDrive']){const a=b[k];a.clearUpdateRanges();a.addUpdateRange(0,i*a.itemSize);a.needsUpdate=true;}
  g.instanceCount=i;this.wake.visible=i>0;this.stats.wakeMarks=i;
 }
 // Pre-view authoritative camera waterline query, not a render variant or
 // visibility mutation. The one synchronous receipt is consumed by present.
 setSolarDirection(direction){if(this.#disposed)throw Error('MarineDisplay retired');this.sun.copy(direction);}
 prepareMedium(state,origin,cameraWorld,dt=0){
  if(this.#disposed||this.#prepared||!state?.pos?.isVector3||!origin?.isVector3||!cameraWorld?.isVector3)
   throw Error('Invalid or duplicate marine medium request');
  dt=Math.max(0,Math.min(.22,Number(dt)||0));const nextClock=this._clock.value+dt;
  const r=cameraWorld.length(),h=r-R;
  const time=Number.isFinite(state.time)?state.time:nextClock,gain=Number.isFinite(state.waveStrength)?sat(state.waveStrength):
       Number.isFinite(state.waterDepth)?oceanWaveGain(state.waterDepth):1;
  const env=state.seaEnvironment?.isSeaEnvironment?state.seaEnvironment:null;
  // Only sample the camera's local wave when it could cross the surface;
  // deep or airborne views keep the cheap mean-level classification.
  let localSea=0;
  if(Math.abs(h)<(env?.maxHeight??OCEAN_WAVE_ENVELOPE)+.18)localSea=gain*sampleOceanWaves(this._dir.copy(cameraWorld).multiplyScalar(1/r),time,this._sampledSurface,env).height;
  const submerged=h-localSea<(this.underwater?-.045:-.14)&&landMask(this._dir.copy(cameraWorld).multiplyScalar(1/r))<0;
  return this.#prepared=Object.freeze({underwater:submerged,state,eye:Object.freeze(cameraWorld.toArray()),
   origin:Object.freeze(origin.toArray()),statePosition:Object.freeze(state.pos.toArray()),h,time,gain,env,dt,nextClock,
   stateTime:state.time,rawGain:state.waveStrength,rawDepth:state.waterDepth});
 }
 present(ef,receipt,origin,cameraWorld,world){
  const frame=ef?.view?.frameId,v=ef?.view,r=ef?.renderRequest;
  const vec=(a,b)=>a?.isVector3&&b&&a.x===b[0]&&a.y===b[1]&&a.z===b[2];
  if(this.#disposed||!receipt||receipt!==this.#prepared||!v||!r||r.view!==v||r.frameId!==ef.frameId||
     !Number.isSafeInteger(frame)||frame<=this.#lastFrame||frame!==ef.frameId||ef.underwater!==receipt.underwater||
     r.underwater!==receipt.underwater||!vec(cameraWorld,v.eye)||!vec(origin,v.origin)||
     !vec(cameraWorld,receipt.eye)||!vec(origin,receipt.origin)||!vec(receipt.state.pos,receipt.statePosition)||
     !Object.is(receipt.state.time,receipt.stateTime)||!Object.is(receipt.state.waveStrength,receipt.rawGain)||
     !Object.is(receipt.state.waterDepth,receipt.rawDepth)||
     (receipt.state.seaEnvironment?.isSeaEnvironment?receipt.state.seaEnvironment:null)!==receipt.env)
    throw Error('Stale marine medium receipt');
  this.#prepared=null;this.#lastFrame=frame;
  const {state,time,gain,env,h,underwater:submerged}=receipt;
  if(!this._active)this.scene.add(this.world,this.wake);this._active=true;this._clock.value=receipt.nextClock;
  const u=this._waveRad.copy(origin).normalize(),wu=this._waveU,ex=wu.uWAxisX.value,ez=wu.uWAxisZ.value;
  ex.set(u.z,0,-u.x);if(ex.lengthSq()<1e-12)ex.set(0,0,1);ex.normalize();ez.crossVectors(ex,u).normalize();
  const f=writeOceanWaveFrame(u,time,ex,ez,this._waveFrame,env);transportOceanWaves(wu,f,gain);
  this.stats.waveTime=time;this.stats.worldWaveTime=time+(env?.timeOffset||0);this.stats.waveStrength=gain;this.stats.waveModes=f.count;this.stats.significantWaveHeight=env?.significantHeight??null;
  const shape=opticalShape[state.profile?.id],centre=wu.uHullPosition.value;
  centre.w=0;
  if(shape&&state.q?.isQuaternion&&state.profile.length>0){
   const dir=this._fwd.set(0,0,-1).applyQuaternion(state.q).projectOnPlane(u);
   if(dir.lengthSq()>1.e-6){
    dir.normalize();
    const q=this._pt.copy(state.pos).sub(origin);
    const gain=sat(1-Math.max(0,(state.depth||0)-.25)/2)*sat(1-(state.glideHeight||0)/1.45);
    centre.set(q.x,q.y,q.z,gain);
    wu.uHullHeading.value.set(dir.x,dir.y,dir.z,.5*state.profile.length);
    wu.uHullShape.value.fromArray(shape);wu.uHullPaint.value.fromArray(shape,4);
   }
  }
  this.hydrosphere.setVesselDisplay(env,state.pos,wu);
  this._day.value=sat((state.pos.dot(this.sun)/state.pos.length()+.12)/.39);
  wu.uSeaLight.value.setScalar(this._day.value);
  this._setOwnUnderwater(submerged);
  this._bed.uEstuaryExtinction.value=submerged&&world?.estuary?
   world.sampleEstuary(cameraWorld,world.timeSeconds,this._mouth??={}).extinctionMInv:0;
  if(submerged){
   const d=-h,light=(.11+.89*this._day.value)*Math.exp(-d/72);
   this.medium.setRGB(.002+.010*light,.008+.158*light,.016+.215*light);
   // Underwater objects composite in the native sRGB framebuffer.
   this._bed.uMedium.value.copyLinearToSRGB(this.medium);
   this.waterFog.color.copy(this.medium);this.waterFog.density=.010+Math.min(.012,d*.000105);
   this._patch(cameraWorld,origin,state,ef.quality==='low'||!!r.workPlan?.graphics?.mobile);
   // First immersion allocates all six reef batches. The first shoal
   // may appear later and sets its own depth mode on creation.
   if(this._needLocalDepth){localWaterDepth(this.world);this._needLocalDepth=false;}
   this.stats.visibleReef=this.reef.show(v,this.world.quaternion);
   this.stats.visibleFish=this.shoals.show(v,this.world.quaternion);
   this.stats.bedTriangles=this.bedVisibility.show(v,this.world.quaternion,this._bed.uObserver.value);
   // Newton inversion changes the phase, never the amplitude bound.
   // Test in the ceiling's own moving tangent frame, including its tilt.
   if(!this.ceilingVisibility.full)this.ceilingVisibility.rebuild();
   const ceiling=this._ceilingOrientation.copy(this.surface.quaternion).invert();
   const eye=this._eye.copy(this._bed.uObserver.value).sub(this.surface.position).applyQuaternion(ceiling);
   ceiling.multiplyQuaternions(this.world.quaternion,this.surface.quaternion);
   const extent=wu.uWAmp.value.manhattanLength()+wu.uWAmpB.value.manhattanLength();
   this.stats.ceilingTriangles=this.ceilingVisibility.show(v,ceiling,eye,extent);
  }
  this._trail(state,origin,receipt.dt,v);
  this.stats.bowSpray=this.bowSpray.show(state,ef.quality==='low'||!!r.workPlan?.graphics?.mobile);
  return this.stats;
 }
 light(ef,receipt,solar,look,weather,image,uniforms,radiation){
  this.illumination.update(ef,receipt,solar,look,weather,image,uniforms,radiation,this._waveU,this.stats);
  if(this.hullLight){
   this.hullLight.uDive.value.z=this.stats.seaKey;
   this.hullLight.uDive.value.w=this.stats.skyFill;
  }
  if(receipt.underwater){
   const flow=this.surface.material.uniforms.uUnderFlow.value,wind=receipt.env?.instantaneousWind;
   const speed=wind?.length()||0,broad=Math.max(6,speed);
   flow.set(wind?wind.dot(this._east)/broad:0,wind?wind.dot(this._south)/broad:0,
     sat((speed-2)/14),this._waveU.uSeaBreeze.value.w);
   const k=(.09+.55*this.stats.skyFill+.36*this.stats.seaKey)*Math.exp(receipt.h/65);
   this.medium.setRGB(.0015+.011*k,.005+.166*k,.012+.245*k);
   // Suspended silt shifts the in-scattered light towards ochre. This
   // changes the veil only, not the transmission to a lit surface.
   const dust=this._bed.uEstuaryExtinction.value;
   if(dust>0){
    const tint=1-Math.exp(-15*dust);
    this.medium.r+=.108*k*tint;
    this.medium.g-=.041*k*tint;
    this.medium.b-=.172*k*tint;
   }
   // Underwater objects composite in the native sRGB framebuffer.
   this._bed.uMedium.value.copyLinearToSRGB(this.medium);
   this.waterFog.color.copy(this.medium);
  }
 }
 reset(){this.#prepared=null;this.hydrosphere.clearVesselDisplay(this._waveU);this._setOwnUnderwater(false);this._clearTrail();this.bowSpray.reset();this.stats.bowSpray=0;this._clock.value=0;this._basis=false;this._active=false;this.scene.remove(this.world,this.wake);}
 dispose(){if(this.#disposed)return;this.#disposed=true;const failures=[],attempt=fn=>{try{fn();}catch(error){failures.push(error);}};
  attempt(()=>this.reset());attempt(()=>this.wake.material.uniforms.uFoam.value.dispose());
  attempt(()=>this.illumination.dispose());attempt(()=>this.bowSpray.dispose());
  attempt(()=>this.reef.dispose());attempt(()=>this.shoals.dispose());
  for(const obj of [this.bottom,this.surface,this.bubbles,this.veil,this.wake]){attempt(()=>obj.geometry.dispose());attempt(()=>obj.material.dispose());}
  attempt(()=>this.scene.remove(this.world,this.wake));if(failures.length)throw new AggregateError(failures,'MarineDisplay retirement failed');}

}
