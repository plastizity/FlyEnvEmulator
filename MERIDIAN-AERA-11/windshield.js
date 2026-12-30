// A single transparent, depth-tested batch in front of the world. All sizes
// on the pane are in half-heights of the viewport, including the blade arc.
import * as T from './vendor/three.module.min.js';

const count=228;
const vertexShader=`
#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec4 aDrop;
uniform vec4 uGlass,uSweep;
uniform vec2 uRun;
uniform float uFrost;
varying vec2 vLocal;
varying vec4 vShape,vLens;
const float parked=1.72,limit=-.18,reach=1.23,heel=.37;

// Both passages use the same cosine stroke as the visible linkage.
// Convert angle back to time to let water reappear behind the blade,
// including a dwell at the foot of the glass during light showers.
float remaining(vec2 offset){
 float radius=length(offset);
 if(uSweep.w<=0.||radius<heel-.015||radius>reach+.015)return 1.;
 float theta=atan(offset.x,offset.y);
 if(theta<limit||theta>parked)return 1.;
 float first=acos(clamp(2.*(theta-limit)/(parked-limit)-1.,-1.,1.))*.15915494;
 float t=uSweep.x;
 float since=t<first?(t+first)*uSweep.y+uSweep.z:
   (t-(t>=1.-first?1.-first:first))*uSweep.y;
 float swept=smoothstep(heel-.015,heel+.015,radius)*(1.-smoothstep(reach-.015,reach+.015,radius));
 float newWater=smoothstep(.025,1.45-.61*uGlass.z,since);
 return 1.-uSweep.w*swept*(1.-newWater);
}

void main(){
 float aspect=projectionMatrix[1][1]/projectionMatrix[0][0];
 float scale=min(1.,aspect/1.48);
 vec2 pivot=vec2(-.346,-.405);
 float seed=aDrop.w;
 vec2 ndc;
 vLens=vec4(0.);
 if(gl_InstanceID==0&&uSweep.w>0.){
  float theta=mix(limit,parked,.5+.5*cos(6.2831853*min(1.,uSweep.x)));
  vec2 axis=vec2(sin(theta),cos(theta));
  vLocal=vec2(position.x*.044,(position.y+1.)*.629);
  vec2 at=pivot+vLocal.y*axis+vLocal.x*vec2(axis.y,-axis.x);
  ndc=at*vec2(scale/aspect,1.);
  vShape=vec4(-1.,theta,uSweep.w,ndc.y);
 }else{
  // Integer cycles in a 32 s period make the impact pattern wrap exactly.
  float cycles=7.+floor(seed*11.);
  float age=fract(uGlass.x*cycles+fract(seed*137.));
  float snow=1.-step(uGlass.y,fract(seed*13.37));
  float slip=smoothstep(.27,1.,age)*mix(1.,.22,snow)*(.4+.6*aDrop.z);
  vec2 flow=uRun+vec2(.013*(seed-.5),-.012);
  vec2 at=aDrop.xy+slip*flow;
  float show=smoothstep(0.,.08,age)*(1.-smoothstep(.69,1.,age));
  float r=(.0046+.019*aDrop.z*aDrop.z)*mix(1.,1.29,snow);
  float tail=(1.-snow)*smoothstep(.24,.81,age)*min(5.,length(flow)*23.);
  vec2 axis=flow*inversesqrt(max(1.e-8,dot(flow,flow)));
  // Reuse a few particles for irregular ridges of slush along the
  // upper rail and on the inside edges of the two windscreen pillars.
  if(gl_InstanceID>0&&gl_InstanceID<=24&&uFrost>.001){
   float i=float(gl_InstanceID-1);
   float y=.9-.139*floor(i*.5)+.043*seed;
   float side=min(.965*aspect,(.62+.49*(1.-y))*scale);
   at=i<16.?vec2((mod(i,2.)*2.-1.)*(side-.032*aDrop.z)/aspect,y):
    vec2((.15*(i-19.5)+.043*(seed-.5))*scale/aspect,.995-.029*aDrop.z);
   axis=vec2(0.,1.);
   show=uFrost*(.79+.21*seed);
   r=(.065+.059*seed)*(.43+.76*uFrost);
   snow=2.;tail=0.;
  }
  show*=remaining(at*vec2(aspect/scale,1.)-pivot);
  show*=smoothstep(-.31,-.11,at.y)*(1.-smoothstep(.80,.99,abs(at.x)));
  show*=.14+.86*smoothstep(.11,.51,length(at*vec2(1.25,1.)));
  vec2 side=vec2(axis.y,-axis.x);
  vec2 q=position.xy*vec2(1.18,1.2+.5*tail)-vec2(0.,.5*tail);
  vec2 offset=(side*q.x+axis*q.y)*r;
  offset.x/=aspect;
  ndc=at+offset;
  vLocal=q;
  vShape=vec4(snow,tail,show*uGlass.z,seed);
  vLens=vec4(.5+.5*ndc,offset);
 }
 const float pane=2.8;
 vec2 plane=ndc*pane/vec2(projectionMatrix[0][0],projectionMatrix[1][1]);
 gl_Position=projectionMatrix*vec4(plane,-pane,1.);
 #include <logdepthbuf_vertex>
}`;
const fragmentShader=`
#include <common>
#include <logdepthbuf_pars_fragment>
uniform vec4 uGlass,uWorldUV,uCloudUV;
uniform sampler2D uWorld,uDepth,uAir,uAirDepth;
varying vec2 vLocal;
varying vec4 vShape,vLens;

// The textures may contain unused capacity after a dynamic scale change.
// Sample only inside this frame's viewport, including at the half-texel rim.
vec2 viewport(vec2 uv,vec4 rect){
 return clamp(uv*rect.xy,rect.zw,rect.xy-rect.zw);
}
vec3 refractWorld(vec2 at){
 vec2 uv=viewport(at,uWorldUV);
 vec3 light=texture2D(uWorld,uv).rgb;
 if(uCloudUV.x>0.){
  vec2 airUV=viewport(at,uCloudUV);
  if(texture2D(uAirDepth,airUV).x<=texture2D(uDepth,uv).x){
   vec4 cloud=texture2D(uAir,airUV);
   light=light*(1.-cloud.a)+cloud.rgb;
  }
 }
 return light;
}

void main(){
 #include <logdepthbuf_fragment>
 vec2 p=vLocal;
 float radius=length(p),seed=vShape.w;
 vec3 colour;
 float opacity;
 float daylight=.17+.83*uGlass.w;
 if(vShape.x<0.){
  // A short link runs to the central pin of the flexible rubber blade.
  float x=p.x,y=p.y;
  float fade=smoothstep(-.486,-.366,vShape.w);
  float aa=clamp(fwidth(x)*.64,.0008,.005);
  float bend=.012*sin((y-.37)*3.653);
  float blade=(1.-smoothstep(.006-aa,.006+aa,abs(x-bend)))*
   smoothstep(.365,.38,y)*(1.-smoothstep(1.224,1.238,y));
  float link=x+.019-.03*y;
  float width=.013-.006*y;
  float arm=(1.-smoothstep(width-aa,width+aa,abs(link)))*(1.-smoothstep(.798,.82,y));
  float pin=length(vec2(x-.008,y-.801));
  float joint=1.-smoothstep(.016,.021,pin);
  float edge=max(arm*smoothstep(width*.35,width,link),blade*smoothstep(.0,.006,x-bend));
  float metal=edge*(.06+.095*abs(sin(vShape.y)))+.17*(1.-smoothstep(.003,.009,pin));
  colour=vec3(.009,.016,.021)+vec3(.76,.86,.93)*metal;
  opacity=max(max(blade,arm),joint)*fade;
 }else if(vShape.x>1.5){
  // Fractured margins with a translucent core and fine branching crystals.
  float rib=abs(dot(p,vec2(.866,.5)));
  float facet=max(abs(p.y),max(rib,abs(dot(p,vec2(-.866,.5)))));
  float vein=abs(sin(22.*(p.y-.54*abs(p.x))+13.*seed));
  float clump=sin(12.*p.x+17.*seed)*sin(14.*p.y-8.*seed);
  float rim=facet+.105*clump+.062*vein;
  float ice=1.-smoothstep(.43,.98,rim);
  float crystal=1.-smoothstep(.05,.48,vein);
  opacity=ice*(.36+.16*clump+.28*crystal)+.21*(1.-smoothstep(.0,.94,rim));
  colour=mix(vec3(.41,.57,.7),vec3(.92,.97,1.),.55*crystal+.45*ice);
 }else if(vShape.x>.5){
  float grains=sin(7.*p.x+21.*seed)*sin(8.*p.y-19.*seed);
  float rim=radius+.14*grains+.08*sin(5.*(p.x+p.y));
  float wet=1.-smoothstep(.49,.98,rim);
  opacity=(.49+.15*grains)*wet+.21*(1.-smoothstep(.54,1.15,radius));
  colour=mix(vec3(.33,.46,.55),vec3(.93,.97,1.),wet);
 }else{
  float edge=1.-smoothstep(.77,1.06,radius);
  float ridge=smoothstep(.37,.95,radius);
  vec2 spec=p-vec2(-.27,.53);
  float glint=1.-smoothstep(.02,.19,dot(spec,spec));
  float lip=smoothstep(.24,.86,-p.y)*ridge;
  float streak=(1.-smoothstep(.06,.28,abs(p.x)))*smoothstep(.47,.9,-p.y)*
   (1.-smoothstep(.55,.95+vShape.y,-p.y));
  opacity=edge*(.09+.39*ridge+.55*glint)+.27*streak;
  colour=mix(vec3(.018,.047,.073),vec3(.69,.88,1.),max(lip,streak));
  if(uWorldUV.x>0.&&radius<1.06){
   // Bend each ray towards the centre of the bead. The stronger
   // deviation at the rim compresses and inverts the background.
   vec3 scene=refractWorld(vLens.xy-vLens.zw*(1.2+2.15*radius));
   float body=1.-smoothstep(.48,.97,radius);
   colour=mix(colour,scene/daylight,.28+.68*body);
   opacity+=.58*body;
  }
  colour+=glint*vec3(1.36,1.42,1.48);
 }
 gl_FragColor=vec4(colour*daylight,min(1.,opacity*vShape.z));
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`;

// Closed bridges and transport aircraft with a conventional windscreen.
// At jet cruise speed the slipstream clears the pane without a motor.
const aircraftWipers=new Set(['business','turboprop','airliner','concorde']);
const clamp=x=>Math.min(1,Math.max(0,x));
function rect(out,size,inverse){
 out.set(size.x*inverse.x,size.y*inverse.y,.5*inverse.x,.5*inverse.y);
}
export class Windshield {
 constructor(parent,random,readBackground=null){
  const g=new T.InstancedBufferGeometry();
  const data=new Float32Array(count*4);
  for(let i=0;i<count;i++){
   const k=i*4;
   data[k]=1.92*random()-.96;
   data[k+1]=1.19*random()-.24;
   data[k+2]=random();data[k+3]=random();
  }
  g.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3));
  g.setIndex([0,1,2,0,2,3]);
  g.setAttribute('aDrop',new T.InstancedBufferAttribute(data,4));
  this.glass=new T.Vector4();this.run=new T.Vector2();
  this.sweep=new T.Vector4();this.incident=new T.Vector3();
  this.readBackground=readBackground;
  const uniforms=this.uniforms={uGlass:{value:this.glass},uRun:{value:this.run},
   uSweep:{value:this.sweep},uFrost:{value:0},uWorld:{value:null},uDepth:{value:null},
   uAir:{value:null},uAirDepth:{value:null},uWorldUV:{value:new T.Vector4()},uCloudUV:{value:new T.Vector4()}};
  const material=new T.ShaderMaterial({name:'Cockpit / wet glass',uniforms,vertexShader,fragmentShader,
   transparent:true,depthTest:true,depthWrite:false});
  this.mesh=new T.Mesh(g,material);this.mesh.frustumCulled=false;
  this.mesh.name='Cockpit / wet glass';this.mesh.renderOrder=8.2;
  this.mesh.onBeforeRender=()=>this.bindBackground();
  this.mesh.onAfterRender=()=>this.releaseBackground();
  this.reset();
  parent.add(this.mesh);
 }
 bindBackground(){
  const scene=this.refract&&this.readBackground?.();
  const u=this.uniforms;
  if(!scene)return;
  u.uWorld.value=scene.uScene.value;
  rect(u.uWorldUV.value,scene.uSize.value,scene.uInvCapacity.value);
  if(scene.uCloudSize.value.x>0){
   rect(u.uCloudUV.value,scene.uCloudSize.value,scene.uInvCloud.value);
   u.uDepth.value=scene.uDepth.value;
   u.uAir.value=scene.uCloud.value;
   u.uAirDepth.value=scene.uCloudZ.value;
  }
 }
 releaseBackground(){
  const u=this.uniforms;
  u.uWorld.value=u.uDepth.value=u.uAir.value=u.uAirDepth.value=null;
  u.uWorldUV.value.x=u.uCloudUV.value.x=0;
 }
 reset(){
  this.mesh.visible=false;
  this.profile=null;this.lastTime=NaN;
  this.refract=false;
  this.sweep.set(0,1,5,0);
  this.uniforms.uFrost.value=0;
  this.releaseBackground();
 }
 updatePane(time,profile,speed,load,snow,tempK){
  // Keep the same phase while paused. Restart on a different vehicle,
  // clock rewind or a discontinuous replay seek. No wall-time timers.
  const dt=time-this.lastTime;
  const fresh=this.profile!==profile||!(dt>=0&&dt<=30);
  this.lastTime=time;this.profile=profile;
  const cold=Number.isFinite(tempK)?clamp((275.15-tempK)/5):snow;
  const target=snow*cold*Math.sqrt(load);
  const frost=this.uniforms.uFrost;
  // Start with a light dusting on entering a cold cell. Exact exponential
  // deposition/melt for a constant sample, independent of the frame rate.
  if(fresh)frost.value=.4*target;
  else frost.value+=(target-frost.value)*(-Math.expm1(-dt/(target>frost.value?7:2.5)));
  const boat=profile?.kind==='surface'&&profile.id!=='outrigger';
  const drive=boat?1:aircraftWipers.has(profile?.id)?clamp((114-speed)/20):0;
  const sweep=this.sweep;
  if(!drive||load<=.045){
   sweep.set(0,1,5,0);return;
  }
  // Latch speed and dwell at each reversal to park. A sudden change of
  // rain intensity must not teleport the arm through the field of view.
  const duration=1.36-.48*load+.14*snow;
  const wait=3.6*(1-load)**3+.045;
  if(fresh||!sweep.w){
   this.elapsed=0;this.wait=wait;
   sweep.set(0,duration,5,drive);
  }else{
   this.elapsed+=dt;
   if(this.elapsed>=sweep.y+this.wait){
    this.elapsed-=sweep.y+this.wait;
    sweep.z=this.wait;
    this.wait=wait;sweep.y=duration;
    if(this.elapsed>=duration+wait){
     this.elapsed%=duration+wait;sweep.z=wait;
    }
   }
   sweep.x=this.elapsed/sweep.y;sweep.w=drive;
  }
 }
 update(time,w,up,velocity,camera,lit,low,profile){
  const incident=this.incident.copy(w.wind);
  if(velocity)incident.sub(velocity);
  const m=camera.matrixWorld.elements;
  const side=incident.x*m[0]+incident.y*m[1]+incident.z*m[2];
  const head=Math.max(0,incident.x*m[8]+incident.y*m[9]+incident.z*m[10]);
  const lift=head/(head+48);
  const gx=up.x*m[0]+up.y*m[1]+up.z*m[2],gy=up.x*m[4]+up.y*m[5]+up.z*m[6];
  const snow=clamp(w.solidFraction||0),load=clamp(w.precipitation);
  this.updatePane(time,profile,incident.length(),load,snow,w.temperatureK);
  this.refract=!low&&snow<1;
  this.run.set(.15*side/(20+Math.abs(side))-.085*gx,.36*lift-.105*gy);
  this.glass.set((time%32)/32,snow,Math.min(1,load*5)*(.74+.26*lift),lit);
  this.mesh.geometry.instanceCount=Math.ceil((low?104:count)*(.22+.78*load));
  this.mesh.visible=true;
 }
 dispose(){
  this.reset();this.readBackground=null;
  this.mesh.removeFromParent();this.mesh.geometry.dispose();this.mesh.material.dispose();
 }
}
