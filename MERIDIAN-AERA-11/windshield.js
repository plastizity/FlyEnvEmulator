// Glass wetting is local to a cockpit. A fixed set of small instanced quads
// uses the camera's depth buffer, with no render target or scene colour copy.
import * as T from './vendor/three.module.min.js';

const count=228;
const vertexShader=`
#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec4 aDrop;
uniform vec4 uGlass;
uniform vec2 uRun;
varying vec2 vLocal;
varying vec4 vShape;
void main(){
 float seed=aDrop.w;
 // Integer cycles in a 32 s period make simulation time wrap exactly.
 float cycles=7.+floor(seed*11.);
 float age=fract(uGlass.x*cycles+fract(seed*137.));
 float snow=1.-step(uGlass.y,fract(seed*13.37));
 float slip=smoothstep(.27,1.,age)*mix(1.,.22,snow)*(.4+.6*aDrop.z);
 vec2 flow=uRun+vec2(.013*(seed-.5),-.012);
 vec2 at=aDrop.xy+slip*flow;
 float show=smoothstep(.0,.08,age)*(1.-smoothstep(.69,1.,age));
 // Taper at the panel, centre sightline and the outside of the windscreen.
 show*=smoothstep(-.31,-.11,at.y)*(1.-smoothstep(.80,.99,abs(at.x)));
 show*=.14+.86*smoothstep(.11,.51,length(at*vec2(1.25,1.)));
 float r=(.0038+.016*aDrop.z*aDrop.z)*mix(1.,1.34,snow);
 float tail=(1.-snow)*smoothstep(.24,.81,age)*min(5.,length(flow)*23.);
 vec2 axis=flow*inversesqrt(max(1.e-8,dot(flow,flow)));
 vec2 side=vec2(axis.y,-axis.x);
 vec2 q=position.xy*vec2(1.18,1.2+.5*tail)-vec2(0.,.5*tail);
 vec2 offset=(side*q.x+axis*q.y)*r;
 offset.x*=projectionMatrix[0][0]/projectionMatrix[1][1];
 vec2 ndc=at+offset;
 const float pane=2.8;
 vec2 plane=ndc*pane/vec2(projectionMatrix[0][0],projectionMatrix[1][1]);
 gl_Position=projectionMatrix*vec4(plane,-pane,1.);
 vLocal=q;
 vShape=vec4(snow,tail,show*uGlass.z,seed);
 #include <logdepthbuf_vertex>
}`;
const fragmentShader=`
#include <common>
#include <logdepthbuf_pars_fragment>
uniform vec4 uGlass;
varying vec2 vLocal;
varying vec4 vShape;
void main(){
 #include <logdepthbuf_fragment>
 vec2 p=vLocal;
 float radius=length(p),seed=vShape.w;
 vec3 colour;
 float opacity;
 if(vShape.x>.5){
  // Wet snow has an irregular, partially melted perimeter.
  float grains=sin(7.*p.x+21.*seed)*sin(8.*p.y-19.*seed);
  float rim=radius+.14*grains+.08*sin(5.*(p.x+p.y));
  float wet=1.-smoothstep(.49,.98,rim);
  opacity=(.49+.15*grains)*wet+.21*(1.-smoothstep(.54,1.15,radius));
  colour=mix(vec3(.33,.46,.55),vec3(.93,.97,1.),wet);
 }else{
  // A dark refractive rim, a bright lip and a thinning run mark.
  float edge=1.-smoothstep(.77,1.06,radius);
  float ridge=smoothstep(.37,.95,radius);
  vec2 spec=p-vec2(-.27,.53);
  float glint=1.-smoothstep(.02,.19,dot(spec,spec));
  float lip=smoothstep(.24,.86,-p.y)*ridge;
  float streak=(1.-smoothstep(.06,.28,abs(p.x)))*smoothstep(.47,.9,-p.y)*
   (1.-smoothstep(.55,.95+vShape.y,-p.y));
  opacity=edge*(.09+.39*ridge+.55*glint)+.27*streak;
  colour=mix(vec3(.018,.047,.073),vec3(.69,.88,1.),max(lip,streak));
  colour+=glint*vec3(1.36,1.42,1.48);
 }
 gl_FragColor=vec4(colour*(.17+.83*uGlass.w),opacity*vShape.z);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`;

// Never integrate screen coordinates frame by frame. At a pause or on replay
// the same weather, orientation, velocity and simulation time give the same pane.
export class Windshield {
 constructor(parent,random){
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
  const uniforms={uGlass:{value:this.glass},uRun:{value:this.run}};
  const material=new T.ShaderMaterial({name:'Cockpit / wet glass',uniforms,vertexShader,fragmentShader,
   transparent:true,depthTest:true,depthWrite:false});
  this.mesh=new T.Mesh(g,material);this.mesh.frustumCulled=false;
  this.mesh.name='Cockpit / wet glass';this.mesh.renderOrder=8.2;
  parent.add(this.mesh);
  this.incident=new T.Vector3();
 }
 update(time,w,up,velocity,camera,lit,low){
  const incident=this.incident.copy(w.wind);
  if(velocity)incident.sub(velocity);
  // Project gravity and relative airflow onto the pane. At cruise the
  // slipstream carries beads up the rake, at idle gravity wins.
  const m=camera.matrixWorld.elements;
  const side=incident.x*m[0]+incident.y*m[1]+incident.z*m[2];
  const head=Math.max(0,incident.x*m[8]+incident.y*m[9]+incident.z*m[10]);
  const lift=head/(head+48);
  const gx=up.x*m[0]+up.y*m[1]+up.z*m[2],gy=up.x*m[4]+up.y*m[5]+up.z*m[6];
  const snow=Math.max(0,Math.min(1,w.solidFraction||0));
  this.run.set(.15*side/(20+Math.abs(side))-.085*gx,.36*lift-.105*gy);
  const load=Math.min(1,Math.max(0,w.precipitation));
  this.glass.set((time%32)/32,snow,Math.min(1,load*5)*(.74+.26*lift),lit);
  this.mesh.geometry.instanceCount=Math.ceil((low?104:count)*(.22+.78*load));
  this.mesh.visible=true;
 }
 dispose(){
  this.mesh.removeFromParent();this.mesh.geometry.dispose();this.mesh.material.dispose();
 }
}
