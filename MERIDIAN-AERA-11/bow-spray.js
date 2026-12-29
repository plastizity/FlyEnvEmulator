// Airborne part of the two bow crests. The waterline marker owns the
// shoreline and ice checks, tangent frame and rebasing. Never emit from
// a historical wake patch, which can outlive the boat's motion.
import * as T from './vendor/three.module.min.js';
import {marineWaveGLSL} from './hydrosphere-display.js';

const capacity=768,mobile=288;
// The bow wave and the first row of droplets must leave the same wetted
// section. Stations increase forward in fractions of overall hull length.
export const shoulderGLSL=`
uniform vec4 uWake; // half-beam, hull family, whitecaps, hull odometer
uniform vec4 uBow;  // port and starboard load, beam correction, stern station
float shoulder(float station){
 float after=smoothstep(.02,uBow.w,-station);
 float radius=uBow.z*(1.08-.94*smoothstep(.105,.510,station));
 // Wave piercer meets the sea on its central stem. Paired sponsons
 // take the load aft. A twin hull keeps an open channel between them.
 if(uWake.y==1.)radius=mix(radius,1.05,smoothstep(.045,.29,-station));
 if(uWake.y==2.)radius=1.052;
 return uWake.x*mix(radius,.76*2.03,after);
}
`;
const vertexShader=marineWaveGLSL+shoulderGLSL+`
#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec4 spraySeed;
uniform vec3 uRoot,uSide,uFwd,uSun;
uniform vec3 uWind;
uniform vec2 uFlying;
uniform float uClock,uHeight,uDensity;
// Hull length, relative aft speed, peak launch speed and wet strength.
uniform vec4 uThrow;
varying vec2 vAxis;
varying vec3 vSpray;

void main(){
 float hand=position.x,station=mix(.142,.395,position.y);
 float start=station*uThrow.x;
 // A fixed cycle per seed keeps the clock continuous under acceleration.
 // Evaluate the packet at launch, not at the moving droplet.
 float period=.59+.194*spraySeed.y+.107*spraySeed.x;
 float age=fract(position.z+uClock/period)*period;
 vec2 pressure=mix(uBow.xy,uFlying,smoothstep(.0,.24,age));
 float load=hand<0.?pressure.x:pressure.y;
 float pulse=.90+.10*sin(start*4.5+hand*2.9+9.8*(uClock-age));
 float vy=uThrow.z*(.58+.42*spraySeed.y)*pulse*min(1.,.52+.49*load);
 float h0=.082+.114*uThrow.w*min(1.,load);
 float h=h0+age*(vy-4.905*age);
 if(h<=0.){gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=1.;return;}
 float flight=(vy+sqrt(vy*vy+19.62*h0))/9.81;
 float t=age/flight;

 float back=uThrow.y*(.64+.36*spraySeed.w);
 float beam=uWake.x,root=shoulder(station);
 float spread=min((.96+1.22*spraySeed.x)*vy,(1.9*beam-root)/flight);
 // Relative wind bends fine drops more than the dense sheet. Include
 // the horizontal launch velocity in the drag and the hull yaw since
 // release, so the suspended fan clears the outside of a turn.
 float density=smoothstep(.21,.78,spraySeed.z);
 float sheet=density*(1.-smoothstep(.27,.67,t));
 float drag=mix(1.12,.22,density);
 float drift=drag*age*age/(1.+drag*age);
 float fore=start-back*age+clamp((uWind.x+back)*drift,-.25*uThrow.x,.10*uThrow.x);
 float yaw=uWind.z*age*(start-back*age*.5);
 float across=spread*age+clamp((hand*uWind.y-spread)*drift+hand*yaw,-.47*beam,.58*beam);
 float radius=clamp(root+across,shoulder(fore/uThrow.x),2.*beam);
 vec3 side=hand*uSide,up=normalize(cross(uSide,uFwd));
 vec3 p=uRoot+uFwd*fore+side*radius;
 p+=up*(marineHeight(marineXY(p))+h);
 vec4 mv=modelViewMatrix*vec4(p,1.);
 gl_Position=projectionMatrix*mv;
 #include <logdepthbuf_vertex>

 // The rising sheet breaks into finer drops. Orient the streaks along
 // projected velocity even while the camera circles or banks.
 float slip=drift*(2./max(.001,age)-drag/(1.+drag*age));
 vec3 vel=mat3(viewMatrix)*(side*mix(spread,hand*uWind.y,slip)
      +uFwd*mix(-back,uWind.x,slip)+up*(vy-9.81*age));
 vAxis=vec2(vel.x,-vel.y)*inversesqrt(max(.0001,dot(vel.xy,vel.xy)));
 float size=mix(.016+.033*spraySeed.w,.082+.078*spraySeed.z,sheet);
 size*=min(1.72,.72+.21*beam);
 float px=size*uHeight*projectionMatrix[1][1]/max(.1,-mv.z);
 gl_PointSize=clamp(px,1.,26.);
 float fade=smoothstep(.01,.11,t)*(1.-smoothstep(.72,1.,t));
 fade*=smoothstep(.65,1.85,-mv.z)*(1.-smoothstep(45.,168.,-mv.z));
 float alpha=fade*min(1.,px)*uThrow.w*uDensity*load*(.72-.40*sheet)*(.63+.56*spraySeed.x);
 float light=.52+.41*max(0.,dot(up,uSun))+.21*dot(side,uSun);
 vSpray=vec3(alpha,light,sheet);
}`;
const fragmentShader=`
#include <common>
#include <logdepthbuf_pars_fragment>
uniform vec4 uSeaLight;
varying vec2 vAxis;
varying vec3 vSpray;
void main(){
 #include <logdepthbuf_fragment>
 vec2 q=gl_PointCoord*2.-1.;
 float crosswise=q.x*vAxis.y-q.y*vAxis.x;
 float r=dot(q,q)+crosswise*crosswise*mix(1.8,4.4,vSpray.z);
 float a=vSpray.x*(1.-smoothstep(.22,1.,r));
 if(a<.005)discard;
 vec3 white=vec3(.016,.042,.059)+vec3(.52,.66,.74)*uSeaLight.w+.95*uSeaLight.rgb*vSpray.y;
 gl_FragColor=vec4(white,min(a,.94));
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`;

function create(wake){
 const g=new T.BufferGeometry(),p=new Float32Array(capacity*3),seed=new Uint8Array(capacity*4);
 let state=1783;
 const random=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296);
 for(let i=0;i<capacity;i++){
  p[3*i]=i%2?1:-1;p[3*i+1]=random();p[3*i+2]=random();
  for(let j=0;j<4;j++)seed[4*i+j]=random()*256;
 }
 g.setAttribute('position',new T.BufferAttribute(p,3));
 g.setAttribute('spraySeed',new T.BufferAttribute(seed,4,true));
 const {uFoam,...sea}=wake.material.uniforms;
 const uniforms={...sea,uRoot:{value:new T.Vector3()},uSide:{value:new T.Vector3()},
  uWind:{value:new T.Vector3()},uFlying:{value:new T.Vector2()},
  uFwd:{value:new T.Vector3()},uThrow:{value:new T.Vector4()},uHeight:{value:720},uDensity:{value:1}};
 const material=new T.ShaderMaterial({vertexShader,fragmentShader,uniforms,transparent:true,depthWrite:false});
 const points=new T.Points(g,material),viewport=new T.Vector2();
 points.name=material.name='Marine / breaking bow spray';
 points.frustumCulled=false;points.renderOrder=wake.renderOrder+1;
 points.onBeforeRender=renderer=>{renderer.getDrawingBufferSize(viewport);uniforms.uHeight.value=viewport.y;};
 wake.add(points);
 return points;
}

export class BowSpray{
 constructor(wake){this.wake=wake;this.points=null;this.lastTime=-1;}
 show(state,low=false){
  const wake=this.wake,g=wake?.geometry;
  if(!wake?.visible||!g.instanceCount||g.attributes.mShape.getW(0)!==-1||
    !state||(state.profile?.id??state.id)==='sub'||state.submerged||state.onSurface===false||
    state.crashed||state.grounded||state.nearShore||state.blockedBy==='shore')return this.reset();
  const {mCenter,mSide,mForward,mShape}=g.attributes;
  const speed=state.horizontalSpeed??state.speed??(state.vel&&(
   state.vel.x*mForward.getX(0)+state.vel.y*mForward.getY(0)+state.vel.z*mForward.getZ(0)));
  const length=mShape.getY(0)*2;
  const wet=mShape.getZ(0)*Math.max(0,1-(state.glideHeight||0)/1.45);
  if(!Number.isFinite(speed)||speed<=1.6||!(wet>.02&&length>0))return this.reset();
  const points=this.points??=create(wake),u=points.material.uniforms;
  u.uRoot.value.fromBufferAttribute(mCenter,0);
  u.uSide.value.fromBufferAttribute(mSide,0);
  u.uFwd.value.fromBufferAttribute(mForward,0);
  const sea=state.seaEnvironment,wind=sea?.instantaneousWind??sea?.seaWind;
  const scale=sea?.instantaneousWind?1:(sea?.windSpeed||0);
  u.uWind.value.set((wind?wind.dot(u.uFwd.value)*scale:0)-speed,
   wind?wind.dot(u.uSide.value)*scale:0,state.rates?.y||0);
  // Remember the departing water while the bow lifts out of a crest.
  // A paused orbit or quality switch leaves all ballistic phases intact.
  const now=u.uClock.value,dt=now-this.lastTime,load=u.uBow.value,p=u.uFlying.value;
  const follow=this.lastTime<0||dt<0?1:-Math.expm1(-5.8*dt);
  p.x+=(load.x-p.x)*follow;p.y+=(load.y-p.y)*follow;
  this.lastTime=now;
  // A short planing hull throws a taller, quicker fan than a displacement
  // hull at equal speed. Cap the rise and keep the landing inside the patch.
  const froude=speed/Math.sqrt(9.81*length);
  const lift=.8+1.46*Math.min(1,speed/12)+.98*Math.min(1,froude/1.25);
  const count=low?mobile:capacity;
  u.uThrow.value.set(length,Math.min(.69*speed,.78*length),lift,Math.min(1,wet));
  u.uDensity.value=low?1.35:1;
  points.geometry.setDrawRange(0,count);points.visible=true;
  return count;
 }
 reset(){
  this.lastTime=-1;
  if(this.points?.visible){this.points.visible=false;this.points.geometry.setDrawRange(0,0);}
  return 0;
 }
 dispose(){
  this.reset();
  if(this.points){
   this.points.removeFromParent();this.points.material.dispose();this.points.geometry.dispose();
   this.points=null;
  }
  this.wake=null;
 }
}
