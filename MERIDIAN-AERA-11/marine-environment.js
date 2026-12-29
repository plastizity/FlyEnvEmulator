// Small local effects for civilian surface craft and a recreational research
// sub. All absolute positions stay in Float64 until rebased into the scene.
// The flight renderer/scene is restored by reference, not approximated.
import {seaIceCoverage} from './cryosphere.js';
import * as T from './vendor/three.module.min.js';
import {R,landMask,WORLD_SEED} from './terrain.js';
import {marineWaveGLSL,makeOceanWaveUniforms,transportOceanWaves} from './hydrosphere-display.js';
import {createOceanWaveFrame,writeOceanWaveFrame,sampleOceanWaves,oceanWaveGain,OCEAN_WAVE_ENVELOPE} from './ocean-waves.js';
import {sampleOceanFloor} from './ocean-floor.js';
import {BowSpray} from './bow-spray.js';
import {BedVisibility} from './bed-visibility.js';
import {ReefDisplay} from './reef-display.js';
import {waterLightGLSL} from './water-optics.js';
import {ShoalDisplay} from './shoal-display.js';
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
 sub:[1.55,.79,0,.56,.78,.51,.073]
};
const vhead='#include <common>\n#include <logdepthbuf_pars_vertex>\n';
const fhead='#include <common>\n#include <logdepthbuf_pars_fragment>\n';
const fend='\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';
const logv='\n#include <logdepthbuf_vertex>\n';
const logf='\n#include <logdepthbuf_fragment>\n';
const sfvert=vhead+`
attribute vec2 substrate;
attribute float skyAccess;
uniform vec2 uPatch;
varying vec2 st,vHabitat;
varying vec3 vP,vN;
varying float viewRange,vSkyAccess;
void main(){
 st=position.xz+uPatch;vP=position;vN=normal;vHabitat=substrate;vSkyAccess=skyAccess;
 vec4 e=modelViewMatrix*vec4(position,1.);
 viewRange=length(e.xyz);gl_Position=projectionMatrix*e;`+logv+'}';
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
varying vec2 st,vHabitat;
varying vec3 vP,vN;
varying float viewRange,vSkyAccess;
uniform sampler2D uContact,uRubble;
void main(){`+logf+`
 vec3 n=normalize(vN);
 float width=length(fwidth(st));
 float fine=1.-smoothstep(.055,.48,width);
 float broad=stoneNoise(st*.256),cut=stoneNoise(st*1.34);
 // Two scales of fractured pavement. Change basis and phase between
 // scales so neither the joints nor the lighter chips form tiled rows.
 vec4 broken=texture2D(uRubble,st*.16+.12*vec2(broad,cut));
 vec4 shell=texture2D(uRubble,mat2(.451,-.32,.32,.451)*st+.22*vec2(cut,broad));
 float fleck=.61*broken.b+.39*shell.b;
 float tide=1.64*stoneNoise(st*.11)+.39*sin(.96*st.x+.21*st.y);
 float phase=st.x*6.46+st.y*2.33+3.2*tide+2.1*broad;
 float rip=sin(phase)*(1.-smoothstep(.45,2.64,fwidth(phase)));
 float hard=smoothstep(.16,.76,vHabitat.x+.44*(broad-.5)+.24*(cut-.5)+.16*(fleck-.5));
 float rust=smoothstep(.24,.86,cut+.3*(broad-.5));
 vec3 sediment=mix(vec3(.367,.358,.237),vec3(.774,.737,.536),broad);
 vec3 stone=mix(vec3(.057,.065,.043),vec3(.31,.179,.087),rust);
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
 float slope=cos(phase)*.172*(1.-hard)*fine;
 vec2 drift=.75*(broken.rg-.5)+.43*(shell.rg-.5);
 vec2 grade=vec2(slope,slope*.36)+drift*(.12+.91*hard);
 n=normalize(n+vec3(grade.x,0.,grade.y));
 // Restrict baked root shadows to the common, fully populated near ring.
 float contact=texture2D(uContact,vP.xz/192.+.5).r*(1.-smoothstep(14.,22.,viewRange));
 float ao=(1.-contact)*(.87+.13*n.y)*vSkyAccess*(1.+.12*rip*(1.-hard));
 gl_FragColor=vec4(waterLighting(vP,st,n,pigment,ao),1.);
 `+fend+`
 gl_FragColor.rgb=waterTransmission(gl_FragColor.rgb,vP,viewRange);
}`;
const surfaceVert=vhead+marineWaveGLSL+`
uniform vec2 uPatch;varying vec2 st,vWaveCoord;varying vec3 vSurfaceEye;
void main(){st=position.xz+uPatch;
 vec3 wp=(modelMatrix*vec4(position,1.)).xyz;vWaveCoord=marineXY(wp);
 vec3 p=position;p.y+=marineHeight(vWaveCoord);
 vSurfaceEye=cameraPosition-(modelMatrix*vec4(p,1.)).xyz;
 vec4 e=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*e;`+logv+'}';
const surfaceFrag=fhead+marineWaveGLSL+waterLightGLSL+`
varying vec2 st,vWaveCoord;varying vec3 vSurfaceEye;
void main(){`+logf+`
 vec2 slopes=marineSlope(vWaveCoord);
 vec2 q=st*vec2(.76,.38)+vec2(-.07,.13)*uTime;
 float wind=stoneNoise(q);
 float fine=1.-smoothstep(.21,1.21,length(fwidth(q)));
 float capillary=stoneNoise(q*4.3+vec2(.21,.37)*uTime);
 vec2 chop=vec2(wind-.5,stoneNoise(q.yx*1.31+wind)-.5)+.57*fine*vec2(capillary-.5,wind-capillary);
 slopes+=.34*chop;
 vec3 up=normalize(cross(uWAxisZ,uWAxisX));
 vec3 norm=normalize(up-slopes.x*uWAxisX-slopes.y*uWAxisZ);
 float viewRange=max(.001,length(vSurfaceEye));
 vec3 toSurface=-vSurfaceEye/viewRange;
 float face=max(0.,dot(norm,toSurface));
 // Total internal reflection below the Snell window. Small wind scales
 // roughen its edge and carry streaks across the overhead light.
 float window=smoothstep(.596,.749,face);
 // Use the displaced wave position, including surface tilt and wave height.
 vec3 ray=vec3(dot(toSurface,uWAxisX),dot(toSurface,up),dot(toSurface,uWAxisZ));
 vec3 point=uObserver+ray*viewRange;
 // Catch broken, backlit wave edges where the underside reflects
 // the bright upper water. Filter the caustic with the same footprint.
 float fringe=seaFocus(st*.84,uTime)*(1.-smoothstep(.13,.82,face));
 vec3 reflected=mix(vec3(.004,.037,.058),vec3(.029,.167,.205),wind);
 reflected+=vec3(.048,.27,.29)*fringe*smoothstep(.08,.42,face);
 vec3 tint=mix(reflected,vec3(.18,.54,.72)*(1.18-.5*wind),window);
 float sun=max(0.,dot(normalize(ray+vec3(slopes.x,0.,slopes.y)*.69),uRefract));
 tint+=vec3(1.,.94,.76)*window*(.70*pow(sun,13.)+5.4*pow(sun,233.));
 tint*= (.052+.948*uDay)*clamp(.93+2.6*dot(slopes,vec2(.83,-.53)),.38,1.79);
 gl_FragColor=vec4(tint,1.);`+fend+`
 gl_FragColor.rgb=waterTransmission(gl_FragColor.rgb,point,viewRange);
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
const wakeV=vhead+marineWaveGLSL+`
attribute vec4 mCenter,mForward,mSide,mShape;
uniform float uClock;
uniform vec3 uSun,uTrailX,uTrailZ;
// Waterline half-beam, hull family, local whitecaps and hull odometer.
uniform vec4 uWake;
varying vec4 vMark;
varying vec3 vWater,vLight;
void main(){
 float x=position.x,t=.5+.5*position.y;
 bool bow=mShape.w<0.;
 vec3 loc,right;
 float span,age,energy,path;
 if(bow){
  // Track the contact line down the forebody, then peel off the chines.
  // The centre hull of the trimaran meets the sea ahead of the floats.
  float f=t-.5;
  float radius=1.10-.85*smoothstep(.13,.52,f)+.44*smoothstep(.02,.47,-f);
  if(uWake.y==1.)radius*=mix(1.,.38,smoothstep(-.31,.06,f));
  if(uWake.y==2.)radius=mix(1.54,.96,smoothstep(-.5,.02,f));
  span=mShape.x*radius/1.54;
  right=mSide.xyz;loc=mCenter.xyz+mForward.xyz*(position.y*mShape.y);
  energy=mShape.z;age=0.;path=uWake.w+position.y*mShape.y;
 }else{
  // Both neighbours use exactly the same end section. Interpolate the
  // two half-width vectors as well as the centreline through a bend.
  vec2 axis=mix(mSide.xy,mSide.zw,t);
  span=max(.01,length(axis));
  right=(uTrailX*axis.x+uTrailZ*axis.y)/span;
  loc=mix(mCenter.xyz,mForward.xyz,t);
  energy=mix(mShape.x,mShape.y,t);age=mix(mShape.w,mShape.z,t);
  path=mix(mCenter.w,mForward.w,t);
 }
 float side=x*span;
 loc+=right*side;
 vec3 up=cross(uTrailX,uTrailZ);
 float nearSea=1.-smoothstep(140.,700.,distance(cameraPosition,loc));
 float edge=abs(x)-.76;
 float crest=1.-smoothstep(0.,.19,abs(edge));
 float lift=energy*(bow ? .135 : .175)*crest*(.88+.12*sin(1.5707963*path+side*.58-uClock*2.3));
 // Keep the aerated surface below the transom and the swim platform.
 loc+=up*(.052+lift+nearSea*marineHeight(marineXY(loc)));
 vec3 slope=normalize(up+right*sign(x)*clamp(edge*3.,-.41,.41)*energy);
 vec3 view=cameraPosition-loc;
 vec3 halfDir=uSun+view*inversesqrt(max(.0001,dot(view,view)));
 halfDir*=inversesqrt(max(.0001,dot(halfDir,halfDir)));
 vLight=vec3(dot(up,uSun),dot(right,uSun),pow(max(0.,dot(slope,halfDir)),32.));
 vWater=vec3(side,span,path+.42*age);
 vMark=vec4(x,energy,age,bow?t:-1.);
 vec4 mv=modelViewMatrix*vec4(loc,1.);gl_Position=projectionMatrix*mv;`+logv+'}';
const wakeF=fhead+`
varying vec4 vMark;
varying vec3 vWater,vLight;
uniform float uDay;
uniform vec4 uWake;
uniform sampler2D uFoam;
float ridge(float delta,float width){
 float x=delta/width;
 float bell=max(0.,1.-x*x);
 return bell*bell;
}
void main(){`+logf+`
 float x=abs(vMark.x),age=vMark.z,beam=uWake.x,rough=uWake.z;
 bool bow=vMark.w>=0.;
 // Phase follows metres along the sailed path. Stretch eddies aft and
 // let the fine bubbles disperse without re-seeding each new section.
 vec2 uv=vWater.xz*vec2(.0875,.03125);
 float eddy=texture2D(uFoam,uv*.25).r-.5;
 uv+=vec2(.024,-.009)*eddy;
 float vein=texture2D(uFoam,uv).r-.5;
 float fleck=texture2D(uFoam,uv*vec2(3.75,4.)).r-.5;
 float churn=clamp(.48+.48*eddy+.68*vein+.62*fleck,0.,1.);
 float distanceOut=abs(vWater.x),span=vWater.y;
 float width=min(.155*span,.24+.063*beam+.077*age+.25*rough);
 float edge=distanceOut-.76*span+width*(1.04*eddy+.48*vein);
 float filtered=width+.52*fwidth(edge);
 float lip=ridge(edge,filtered);
 float hollow=ridge(edge+1.61*width,1.47*filtered);
 float fringe=ridge(edge-1.16*width,1.64*filtered);
 // A second, lower ridge and the spreading screw race persist between
 // the divergent arms. Their widths grow more slowly than the wave cone.
 float wash=0.,inner=0.,shadow=0.;
 if(!bow){
  float shaft=beam*(uWake.y==2. ? .92 : .23);
  float drift=distanceOut-shaft+(.38+.16*age)*eddy+.37*vein;
  float breadth=.49*beam+.86*sqrt(age);
  float mid=ridge(drift,breadth);
  float streak=ridge(drift-1.25*breadth,.49*breadth);
  wash=mid*(.79+.37*churn)+.54*streak;
  float offset=distanceOut-.50*span+width*(.32*eddy+.15*vein);
  inner=ridge(offset,.91*filtered);
  shadow=ridge(offset+.92*width,1.16*filtered);
 }else{
  // Feather the wet contact line instead of painting the gelcoat.
  wash=.70*ridge(x-.688+.05*eddy,.144);
 }
 float fresh=1./(1.+age*.49+age*age*.062);
 float froth=fresh*(.93*wash+lip+.47*inner+.26*fringe)*(.14+1.56*churn*churn);
 float faces=(.71*lip+.37*fringe+.46*inner)*(.51+.65*churn);
 float dark=.66*hollow+.41*shadow;
 float a=vMark.y*clamp(.73*froth+.51*faces+.83*dark+.19*wash,0.,.94);
 a*=1.-smoothstep(.91,1.,x);
 // Blend out the forward end where the transom meets the live chine
 // foam. Irregular spray edges avoid a hard line under the swim deck.
 if(bow)a*=smoothstep(.0,.082,vMark.w)*(1.-smoothstep(.82,.98,vMark.w))*smoothstep(.49,.65,x);
 else a*=smoothstep(.0,.075+.045*eddy+.043*vein,age);
 if(a<.004)discard;
 float shade=clamp(vLight.x+.35*sign(vMark.x)*vLight.y,0.,1.);
 vec3 white=vec3(.56,.69,.73)+vec3(.61,.53,.45)*shade;
 vec3 water=mix(vec3(.016,.071,.099),vec3(.117,.288,.364),clamp(faces+.68*wash-dark,0.,1.));
 vec3 foam=mix(water,white,smoothstep(.06,.84,froth));
 foam+=vec3(.40,.51,.61)*faces*(.32+.68*vLight.z)*(.52+.73*churn);
 gl_FragColor=vec4(mix(vec3(.014,.039,.057)*(.54+.77*froth),foam,uDay),a);`+fend+'}';
function wf(v,f,u,o={}){return new T.ShaderMaterial({vertexShader:v,fragmentShader:f,uniforms:u,...o});}
function grid(){
 const g=new T.BufferGeometry(),n=ND+1,positions=new Float32Array(n*n*3),indices=[];
 for(let j=0;j<n;j++)for(let i=0;i<n;i++){
  let k=j*n+i;positions[3*k]=i*STEP-HALF;positions[3*k+2]=j*STEP-HALF;
  if(i<ND&&j<ND)indices.push(k,k+n,k+1,k+1,k+n,k+n+1);
 }
 g.setAttribute('position',new T.BufferAttribute(positions,3).setUsage(T.DynamicDrawUsage));
 g.setAttribute('substrate',new T.BufferAttribute(new Float32Array(n*n*2),2).setUsage(T.DynamicDrawUsage));
 g.setAttribute('skyAccess',new T.BufferAttribute(new Float32Array(n*n),1).setUsage(T.DynamicDrawUsage));
 g.setIndex(indices);return g;
}
// Rising ground on either side closes the aperture of a groove. Use the
// same metric heights as the collision mesh at two support radii. Opposite
// pairs cancel a constant slope. Only recompute when the patch changes.
function bedExposure(g){
 const {position,skyAccess}=g.attributes;
 const n=ND+1,p=position.array,a=skyAccess.array;
 a.fill(1);
 for(let z=3;z<n-3;z++)for(let x=3;x<n-3;x++){
  const i=z*n+x,k=i*3+1,h=p[k]*2;
  const nearby=Math.max(0,p[k-3]+p[k+3]-h)+Math.max(0,p[k-3*n]+p[k+3*n]-h);
  const far=Math.max(0,p[k-9]+p[k+9]-h)+Math.max(0,p[k-9*n]+p[k+9*n]-h);
  a[i]=.49+.51/(1.+.51*nearby+.165*far);
 }
 skyAccess.needsUpdate=true;
}
function fieldU(t,d,medium){return {uPatch:{value:new T.Vector2()},uTime:t,uDay:d,uMedium:{value:medium}};}
function makeWake(day,waves,clock){
 // 16 KiB plus mipmaps, allocated once. Derivatives filter out unresolved
 // bubbles on small screens and at the far end of the trail.
 const noise=new Uint8Array(128*128);
 for(let i=0;i<noise.length;i++)noise[i]=whiteNoise(i+913)*256;
 const tex=new T.DataTexture(noise,128,128,T.RedFormat);
 tex.name='Marine / foam breakup';tex.wrapS=tex.wrapT=T.RepeatWrapping;
 tex.generateMipmaps=true;tex.minFilter=T.LinearMipmapLinearFilter;
 tex.magFilter=T.LinearFilter;tex.needsUpdate=true;
 // The wide end of an old wake crosses more than one swell. A few interior
 // vertices keep its foam on the water instead of slicing through the crests.
 const g=new T.InstancedBufferGeometry(),patch=new T.PlaneGeometry(2,2,8,5);
 // Concentrate lateral vertices around both breaking shoulders.
 const p=patch.attributes.position,knots=[0,.36,.61,.76,1];
 for(let j=0;j<p.count;j++){
  const x=p.getX(j);
  p.setX(j,Math.sign(x)*knots[Math.round(4*Math.abs(x))]);
 }
 g.setAttribute('position',patch.attributes.position);g.setIndex(patch.index);g.instanceCount=0;
 for(const [k,w] of [['mCenter',4],['mSide',4],['mForward',4],['mShape',4]])g.setAttribute(k,new T.InstancedBufferAttribute(new Float32Array(MARKS*w),w).setUsage(T.DynamicDrawUsage));
 const wake=new T.Mesh(g,wf(wakeV,wakeF,{uDay:day,uClock:clock,uFoam:{value:tex},uSun:{value:V()},uTrailX:{value:V()},uTrailZ:{value:V()},uWake:{value:new T.Vector4(0,0,0,0)},...waves},{side:T.DoubleSide,transparent:true,depthWrite:false}));
 wake.material.forceSinglePass=true;wake.frustumCulled=false;wake.renderOrder=2;wake.name='Marine / stern and bow wake';wake.visible=false;return wake;
}
function whiteNoise(n){const x=Math.sin(n*127.1+91.71)*43758.5453123;return x-Math.floor(x);}
export class MarineDisplay{
 #prepared=null;#lastFrame=0;#disposed=false;
 constructor(scene,hydrosphere,sunDir,hullLight=null){
  this.hullLight=hullLight;
  if(!scene?.isScene||typeof hydrosphere?.setVesselDisplay!=='function'||typeof hydrosphere.clearVesselDisplay!=='function')throw TypeError('MarineDisplay needs explicit water receiver');
  this.scene=scene;this.hydrosphere=hydrosphere;this.sun=(sunDir||new T.Vector3(0,1,0)).clone().normalize();
  this._waveFrame=createOceanWaveFrame();this._sampledSurface={};this._waveRad=V();
  this._waveU={...makeOceanWaveUniforms(),uHullPosition:{value:new T.Vector4()},
   uHullHeading:{value:new T.Vector4()},uHullShape:{value:new T.Vector4()},uHullPaint:{value:new T.Vector3()}};
  this.medium=new T.Color();this.waterFog=new T.FogExp2(0x15585b,.015);
  this._clock={value:0};this._day={value:1};this.underwater=false;
  this.world=new T.Group();this.world.name='Marine / local underwater environment';this.world.visible=false;
  const bed=this._bed={...fieldU(this._clock,this._day,this.medium),
   uLamp:{value:V()},uAim:{value:V()},uLampArm:{value:V()},uVessel:{value:V()},
   uRefract:{value:V()},uObserver:{value:V()}};
  this.reef=new ReefDisplay(this.world,bed,STEP);
  this.shoals=new ShoalDisplay(this.world,bed,STEP);
  this.bottom=new T.Mesh(grid(),wf(sfvert,floorFrag,{...bed,uContact:{value:this.reef.shadow},uRubble:this.reef.rubble}));
  this.bedVisibility=new BedVisibility(this.bottom.geometry);
  this.bottom.name='Seabed / fictional bathymetry and moving caustics';this.bottom.frustumCulled=false;
  const span=HALF+50,surface=new T.PlaneGeometry(2*span,2*span,32,32);surface.rotateX(-Math.PI/2);
  // Preserve a large fogged area above the observer but spend vertices nearby.
  const pts=surface.attributes.position,warp=x=>x*(.12+.88*Math.abs(x)/span);
  for(let i=0;i<pts.count;i++)pts.setXYZ(i,warp(pts.getX(i)),0,warp(pts.getZ(i)));
  this.surface=new T.Mesh(surface,wf(surfaceVert,surfaceFrag,{...bed,...this._waveU},{side:T.BackSide}));
  this.surface.name='Sea surface / seen from below';this.surface.frustumCulled=false;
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
  this.wake=makeWake(this._day,this._waveU,this._clock);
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
  const curve=-((gx*gx+gz*gz)/(2*R));this.surface.position.y=curve;this.surface.quaternion.setFromUnitVectors(Y,this._eye.set(gx/R,1,gz/R).normalize());
  this.bubbles.material.uniforms.uLevel.value=curve;
  this.bubbles.material.uniforms.uEye.value.set(x-gx,delta.dot(up),z-gz);
  const bed=this._bed;
  bed.uObserver.value.copy(this.bubbles.material.uniforms.uEye.value);
  // Align both beams with the two lenses in marine-models.js, even when
  // rolling or when only the camera is underwater beneath a surface vessel.
  bed.uVessel.value.copy(state.pos).sub(this._center).applyQuaternion(this._local);
  bed.uAim.value.set(0,-.31,-1).normalize().applyQuaternion(state.q).applyQuaternion(this._local);
  bed.uLamp.value.set(0,-.456,-2.27).applyQuaternion(state.q).applyQuaternion(this._local).add(bed.uVessel.value);
  bed.uLampArm.value.set(state.profile?.id==='sub'?1.201:0,0,0).applyQuaternion(state.q).applyQuaternion(this._local);
  // Snell refraction from air into water in the fixed tangent frame.
  const sun=bed.uRefract.value.copy(this.sun).applyQuaternion(this._local).multiplyScalar(1/1.333);
  sun.y=Math.sqrt(Math.max(0,1-sun.x*sun.x-sun.z*sun.z));
  if(this.hullLight){
   const {uReefX,uReefZ,uDive}=this.hullLight;
   // The world matrix translates to the vehicle origin. Encode the
   // inverse local basis and the depth offset in two affine rows.
   const offset=this._pt.copy(origin).sub(this._base);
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
  this.bedVisibility.restore();
  this.bottom.geometry.computeVertexNormals();
  this.bedVisibility.rebuild();bedExposure(this.bottom.geometry);
  this.bottom.geometry.computeBoundingSphere();
  this.stats.reefInstances=this.reef.rebuild(this.bottom.geometry,gx,gz,WORLD_SEED,low);
  this.stats.fish=this.shoals.rebuild(this.bottom.geometry,gx,gz,WORLD_SEED,low);
  this.stats.seabedRebuilds++;this.stats.geometryHeightSamples+=samples;
 }
 _clearTrail(){this._track=false;this._idx=0;for(const r of this._records)r.birth=-1e6;this.wake.geometry.instanceCount=0;this.wake.visible=false;this.stats.wakeMarks=0;}
 _deposit(c,f,r,width,len,speed,birth,path=0,slope=.354,life=9){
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
  k.speed=speed;k.birth=birth;k.open=open;k.width=width;k.len=len;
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
 _trail(s,origin,dt){
  const now=this._clock.value,fwd=this._fwd,right=this._side,dir=this._dir.copy(s.pos).normalize(),g=this.wake.geometry;
  const id=s.profile?.id||s.id,yacht=id==='yacht',sub=id==='sub',lun=id==='lun';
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
  const alt=s.pos.length()-R-(s.waveHeight||0);
  if(s.vel&&alt>-.84&&!(s.glideHeight>=1.45)&&!s.crashed){
   fwd.copy(s.vel).addScaledVector(dir,-s.vel.dot(dir));const speed=fwd.length();
   if(speed>.62){
    fwd.multiplyScalar(1/speed);right.crossVectors(fwd,dir).normalize();
    const stern=this._stern.copy(s.pos).addScaledVector(fwd,-lag).normalize().multiplyScalar(R);
    const step=Math.max(.79,Math.min(7.35,speed*(lun ? .17 : .267)));
    if(dt>0){
     if(this._track&&this._last.distanceToSquared(stern)>Math.max(10000,(speed*dt*6+30)**2)){this._clearTrail();params.w=0;}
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
       this._deposit(this._pt,fwd,right,beam,step,speed,now-j*step/speed,params.w-lag-j*step,slope,life);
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
        this._deposit(this._pt,fwd,right,beam,step,speed,this._wakeBirth+elapsed*fraction,this._wakePath-lag+j*step,slope,life);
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
      headEnergy=open*(.085+.865*sat((speed-.62)/11.5));
      if(!sub){
       center.sub(origin);
       b.mCenter.setXYZW(i,center.x,center.y,center.z,0);
       b.mSide.setXYZW(i,right.x,right.y,right.z,0);b.mForward.setXYZW(i,fwd.x,fwd.y,fwd.z,0);
       b.mShape.setXYZW(i,span,half,headEnergy,-1);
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
  // Consecutive end sections form a single continuous strip. Only the
  // current partial segment follows the moving transom. Each earlier
  // section retains its position, speed, course and water conditions.
  for(let j=0;j<Math.min(this._idx,MARKS)&&i<MARKS;j++){
   const q=this._records[(this._idx+MARKS-1-j)%MARKS],age=now-q.birth;
   if(age<0||age>=q.life){head=null;continue;}
   const fade=sat(1-age/q.life);
   const energy=head?q.open*(.085+.865*sat((q.speed-.62)/11.5))*fade*(1.65-.65*fade)*q.ramp:0;
   const span=Math.min(q.cap,q.width*2.03+q.slope*q.speed*age/.76);
   const sx=span*q.right.dot(x),sz=span*q.right.dot(z);
   if(head){
    const p=this._pt.copy(q.pos).sub(origin);
    b.mCenter.setXYZW(i,p.x,p.y,p.z,q.path);
    p.copy(head).sub(origin);
    // A 1024-m wrap contains whole periods of every noise octave.
    b.mForward.setXYZW(i,p.x,p.y,p.z,headPath+(headPath<q.path-512?1024:0));
    b.mSide.setXYZW(i,sx,sz,headX,headZ);
    b.mShape.setXYZW(i,energy,headEnergy,headAge,age);
    i++;
   }
   head=q.join?q.pos:null;headX=sx;headZ=sz;headAge=age;headEnergy=energy;headPath=q.path;
  }
  if(i)for(const k of ['mCenter','mSide','mForward','mShape']){const a=b[k];a.clearUpdateRanges();a.addUpdateRange(0,i*a.itemSize);a.needsUpdate=true;}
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
 present(ef,receipt,origin,cameraWorld){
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
  this._setOwnUnderwater(submerged);
  if(submerged){
   const d=-h,light=(.11+.89*this._day.value)*Math.exp(-d/72);
   this.medium.setRGB(.002+.010*light,.008+.158*light,.016+.215*light);
   this.waterFog.color.copy(this.medium);this.waterFog.density=.010+Math.min(.012,d*.000105);
   this._patch(cameraWorld,origin,state,ef.quality==='low'||!!r.workPlan?.graphics?.mobile);
   this.stats.visibleReef=this.reef.show(v,this.world.quaternion);
   this.stats.bedTriangles=this.bedVisibility.show(v,this.world.quaternion,this._bed.uObserver.value);
  }
  this._trail(state,origin,receipt.dt);
  this.stats.bowSpray=this.bowSpray.show(state,ef.quality==='low'||!!r.workPlan?.graphics?.mobile);
  return this.stats;
 }
 reset(){this.#prepared=null;this.hydrosphere.clearVesselDisplay(this._waveU);this._setOwnUnderwater(false);this._clearTrail();this.bowSpray.reset();this.stats.bowSpray=0;this._clock.value=0;this._basis=false;this._active=false;this.scene.remove(this.world,this.wake);}
 dispose(){if(this.#disposed)return;this.#disposed=true;const failures=[],attempt=fn=>{try{fn();}catch(error){failures.push(error);}};
  attempt(()=>this.reset());attempt(()=>this.wake.material.uniforms.uFoam.value.dispose());
  attempt(()=>this.bowSpray.dispose());
  attempt(()=>this.reef.dispose());attempt(()=>this.shoals.dispose());
  for(const obj of [this.bottom,this.surface,this.bubbles,this.veil,this.wake]){attempt(()=>obj.geometry.dispose());attempt(()=>obj.material.dispose());}
  attempt(()=>this.scene.remove(this.world,this.wake));if(failures.length)throw new AggregateError(failures,'MarineDisplay retirement failed');}

}
