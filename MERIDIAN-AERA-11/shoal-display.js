// Small reef shoals swim in a local tangent frame, just like the colonies.
// Placement and slope use the bed already sampled for this patch. Motion
// uses the shared marine clock. Upload only when the visible set changes.
import * as T from './vendor/three.module.min.js';
import {localWaterDepth,waterLightGLSL} from './water-optics.js';
import {ViewFrustum} from './view-frustum.js';
import {R} from './terrain.js';

const tau=2*Math.PI;
function random(i){
 i=Math.imul(i^(i>>>16),0x7feb352d);
 i=Math.imul(i^(i>>>15),0x846ca68b);
 return ((i^(i>>>16))>>>0)/4294967296;
}

// +X towards the snout. A laterally compressed loft narrows to a caudal
// peduncle. Give the forked tail a central ridge on each side, and sweep
// the paired fins down and out from the gill covers.
function fish(){
 const g=new T.InstancedBufferGeometry(),p=[],part=[],ix=[];
 function add(x,y,z,group=0){p.push(x,y,z);part.push(group);return part.length-1;}
 const rows=[[-.305,.035,.022,.001],[-.205,.083,.041,.008],[-.046,.149,.076,.01],
   [.111,.167,.092,.009],[.247,.122,.074,.006],[.335,.063,.043,-.01]];
 const n=8;
 for(let j=0;j<rows.length;j++){
  const [x,h,w,y]=rows[j];
  for(let k=0;k<n;k++){
   add(x,y+h*Math.cos(tau*k/n),w*Math.sin(tau*k/n));
   if(j){
    const a=(j-1)*n+k,b=(j-1)*n+(k+1)%n;
    ix.push(a,b,a+n,b,b+n,a+n);
   }
  }
 }
 const rear=add(-.337,0,0),nose=add(.395,-.022,0),last=(rows.length-1)*n;
 for(let k=0;k<n;k++){
  const j=(k+1)%n;
  ix.push(rear,j,k,nose,last+k,last+j);
 }
 const fork=[[-.286,.027],[-.474,.129],[-.605,.167],[-.457,.002],
             [-.591,-.15],[-.45,-.114],[-.286,-.027],[-.264,0]];
 const rim=fork.map(([x,y])=>add(x,y,0,1));
 const left=add(-.391,0,.012,1),right=add(-.391,0,-.012,1);
 for(let i=0;i<rim.length;i++){
  const j=(i+1)%rim.length;
  ix.push(left,rim[i],rim[j],right,rim[j],rim[i]);
 }
 function fin(points,group){
  const base=part.length;
  for(const point of points)add(...point,group);
  for(let i=2;i<points.length;i++)ix.push(base,base+i-1,base+i);
 }
 fin([[.171,.129,0],[.105,.225,.006],[-.067,.196,.009],[-.229,.104,0],[-.172,.068,0]],2);
 fin([[.006,-.126,0],[-.113,-.174,.007],[-.227,-.102,0],[-.165,-.06,0]],2);
 for(const s of [-1,1]){
  fin([[.145,.012,.079*s],[.013,-.041,.167*s],[-.038,-.091,.148*s],[.116,-.058,.071*s]],3);
  fin([[.112,-.112,.036*s],[.046,-.191,.061*s],[.018,-.105,.03*s]],3);
 }
 g.setAttribute('position',new T.Float32BufferAttribute(p,3));
 g.setAttribute('fin',new T.Float32BufferAttribute(part,1));
 g.setIndex(ix);g.computeVertexNormals();
 return g;
}

const swimVS=`
#include <common>
#include <logdepthbuf_pars_vertex>
attribute float fin;
attribute vec4 shoal,course,formation,appearance;
uniform vec3 uObserver,uVessel;
uniform vec4 uBodyAxis;
uniform float uTime,uBodyRadius;
varying vec3 vP,vN,vLocal;
varying vec3 vPattern;
vec3 fromHull(vec3 p){
 vec3 v=p-uVessel;
 return v-uBodyAxis.xyz*clamp(dot(v,uBodyAxis.xyz),-uBodyAxis.w,uBodyAxis.w);
}
void main(){
 // Cull entire distant schools first. Include the full swept radius,
 // formation width, and dodge in the guard band around the fade.
 if(distance(shoal.xz,uObserver.xz)>27.){
  gl_Position=vec4(2.,2.,2.,1.);
  return;
 }
 // Each member trails the leader by a different phase. Adjacent lanes
 // bank into the same turn, with a small independent breathing motion.
 float pulse=appearance.z+uTime*1.19;
 float speed=appearance.w;
 float a=shoal.w+formation.x+speed*uTime+.035*sin(pulse);
 vec2 cs=vec2(cos(a),sin(a));
 mat2 yaw=mat2(course.zw,vec2(-course.w,course.z));
 vec2 radius=vec2(3.06,2.05)+formation.y+.069*sin(pulse+1.4);
 vec2 offset=yaw*(radius*cs);
 vec2 travel=yaw*(radius*vec2(-cs.y,cs.x))*speed;
 vec3 centre=shoal.xyz+vec3(offset.x,dot(course.xy,offset)+formation.z+.122*sin(pulse*.76),offset.y);
 // Dodge sideways from the nearest point on the hull axis. Aiming the
 // lamps downwards must not shift this envelope off the afterbody.
 vec3 away=fromHull(centre);
 float dodge=1.-smoothstep(2.6,6.1,length(away));
 vec2 steer=away.xz*inversesqrt(.04+dot(away.xz,away.xz))*dodge;
 centre+=1.46*vec3(steer.x,dot(course.xy,steer),steer.y);
 // Turn across the arc without cancelling forward speed head-on.
 vec2 heading=normalize(travel);
 travel+=.51*(steer-heading*dot(heading,steer));
 float d=length(centre-uObserver);
 float visible=(1.-smoothstep(17.,21.5,d))*smoothstep(1.25,2.35,d)
               *smoothstep(uBodyRadius,uBodyRadius+.72,length(fromHull(centre)));
 if(visible<=0.){
  gl_Position=vec4(2.,2.,2.,1.);
  return;
 }
 vec3 f=normalize(vec3(travel.x,dot(course.xy,travel)+.076*cos(.76*pulse),travel.y));
 vec3 side=normalize(cross(f,vec3(0,1,0)));
 vec3 up=cross(side,f);
 float roll=.109*sign(speed)+.082*sin(pulse);
 mat3 basis=mat3(f,up+side*roll,side-up*roll);

 // A travelling bending wave gains amplitude towards the fork. Transform
 // the normals by the inverse transpose of the same lateral shear.
 vec3 local=position;
 float build=mix(.75,1.14,appearance.x);
 local.y*=build;
 float along=.395-local.x;
 float beat=uTime*(11.8+3.7*appearance.y)+appearance.z;
 float wave=beat-4.8*along;
 float amp=.008+.121*along*along;
 float slope=4.8*amp*cos(wave)-.242*along*sin(wave);
 local.z+=amp*sin(wave);
 if(fin>2.5)local.y+=.029*sin(beat*.51)*smoothstep(.08,.16,abs(position.z));
 vN=basis*vec3(normal.x-normal.z*slope,normal.y/build,normal.z);
 vP=centre+basis*local*formation.w*visible;
 vLocal=position;
 vPattern=vec3(fin,appearance.xy);
 gl_Position=projectionMatrix*modelViewMatrix*vec4(vP,1.);
 #include <logdepthbuf_vertex>
}`;

const swimFS=`
#include <common>
#include <logdepthbuf_pars_fragment>
varying vec3 vP,vN,vLocal;
varying vec3 vPattern;
`+waterLightGLSL+`
void main(){
 #include <logdepthbuf_fragment>
 if(belowPanel()){gl_FragColor=vec4(0.,0.,0.,1.);return;}
 vec3 n=normalize(vN);
 if(!gl_FrontFacing)n=-n;
 vec2 q=vLocal.xy;
 float deep=vPattern.y,variation=vPattern.z;
 float aa=max(.003,.45*length(fwidth(q)));
 float detail=1.-smoothstep(.019,.094,aa);
 vec3 amber=mix(vec3(.72,.32,.047),vec3(.97,.65,.098),variation);
 vec3 back=mix(vec3(.054,.22,.31),vec3(.081,.37,.42),variation);
 vec3 paint=mix(vec3(.75,.82,.77),back,smoothstep(-.074,.14,q.y));
 // A gold lateral stripe on the slender shoal, dark body bars on
 // deeper-bodied reef fish. Keep the eye and gill arc on the skin.
 float stripe=1.-smoothstep(.014-aa,.018+aa,abs(q.y-.035-.04*q.x));
 float bars=smoothstep(.38,.89,cos(35.*q.x+2.1*q.y+1.42));
 float flank=1.-smoothstep(.134,.215,q.x);
 paint=mix(paint,amber,.89*stripe*flank*(1.-deep));
 paint*=1.-.82*bars*deep*flank*detail;
 float gill=abs(length(q-vec2(.305,.022))-.144);
 paint*=1.-.48*detail*(1.-smoothstep(.004,.009+aa,gill))*step(.03,q.x);
 vec2 eye=q-vec2(.272,.035);
 float r=length(eye);
 paint=mix(paint,amber,(1.-smoothstep(.031-aa,.034+aa,r))*detail);
 paint=mix(paint,vec3(.007,.014,.021),(1.-smoothstep(.02-aa,.022+aa,r))*detail);
 paint+=.67*detail*(1.-smoothstep(.003,.01+aa,length(eye-vec2(.006,.007))));
 if(vPattern.x>.5)paint=mix(amber,back,.28*step(1.5,vPattern.x)+.42*deep);
 vec3 sight=uObserver-vP;float d=max(.001,length(sight));
 vec3 view=sight/d;
 float sheen=pow(max(0.,dot(n,normalize(view+uRefract))),16.);
 paint+=vec3(.28,.38,.41)*sheen;
 vec3 color=waterLighting(vP,vP.xz+uPatch,n,paint,1.09);
 gl_FragColor=vec4(color,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 gl_FragColor.rgb=waterTransmission(gl_FragColor.rgb,-view,d);
}`;

// One shoal per six-cell square. Rebuild the same four by four squares
// around each snapped patch. An entering/leaving centre is at least 27.5 m
// from the eye at the snap, beyond the 21.5 m fade plus all swimming motion.
const lanes=[[.49,0,.04],[.18,.62,.28],[.11,-.54,-.03],[-.16,.11,-.412],
             [-.36,.57,.014],[-.443,-.51,.29]];
const stride=16,capacity=16*lanes.length;
export class ShoalDisplay{
 constructor(parent,uniforms,step,nativeDepth=false){
  this.parent=parent;this.uniforms=uniforms;this.step=step;
  this.nativeDepth=nativeDepth;
  this.frame=new ViewFrustum();
  this.mesh=null;this.count=0;
 }
 init(){
  const g=fish();
  const data=this.buffer=new T.InstancedInterleavedBuffer(new Float32Array(capacity*stride),stride,1);
  data.setUsage(T.DynamicDrawUsage);
  for(const [i,name] of ['shoal','course','formation','appearance'].entries())
   g.setAttribute(name,new T.InterleavedBufferAttribute(data,4,4*i));
  const m=new T.ShaderMaterial({uniforms:this.uniforms,vertexShader:swimVS,fragmentShader:swimFS,side:T.DoubleSide});
  const mesh=this.mesh=new T.Mesh(g,m);
  mesh.name=m.name='Reef / shoals';mesh.frustumCulled=false;
  // A dive can start on sand and enter the first inhabited patch much
  // later, after the other submerged materials switched depth convention.
  if(this.nativeDepth)localWaterDepth(mesh);
  this.rows=new Float32Array(data.array.length);
  this.sweep=new Float32Array(capacity);
  this.parent.add(mesh);
 }
 rebuild(geometry,gx,gz,seed,low){
  const {position:p,substrate:h}=geometry.attributes,n=Math.round(Math.sqrt(p.count));
  const step=this.step,mid=(n-1)/2,half=3*step;
  const patchX=Math.round(gx/(step*6)),patchZ=Math.round(gz/(step*6));
  this.count=0;
  for(let z=-2;z<2;z++)for(let x=-2;x<2;x++){
   const hash=Math.imul(patchX+x,0x5b641d2d)^Math.imul(patchZ+z,0x361bdf0b)^seed;
   // Bias each route towards live coral. Steep rocky drop-offs and
   // equatorial sand channels can have very different nearby habitat.
   let index=-1,score=.13+.19*random(hash+14);
   for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++){
    const u=mid+x*6+3+i,v=mid+z*6+3+j;
    if(u<3||v<3||u>=n-3||v>=n-3)continue;
    const k=u+v*n,quality=h.getY(k)*(.62+.38*random(hash+i+3*j+5));
    if(quality>score){score=quality;index=k;}
   }
   if(index<0)continue;
   const X=p.getX(index),Z=p.getZ(index),level=-((X+gx)**2+(Z+gz)**2)/(2*R);
   const depth=level-p.getY(index);
   if(depth<8||depth>65)continue;
   // Fit a support plane above every vertex in the reachable square.
   // Linearity keeps both triangles of each bed cell below the plane.
   const grade=d=>Math.max(-.18,Math.min(.18,(p.getY(index+2*d)-p.getY(index-2*d))/(4*step)));
   const dx=grade(1),dz=grade(n);
   let bed=-Infinity;
   for(let j=-3;j<=3;j++)for(let i=-3;i<=3;i++)
    bed=Math.max(bed,p.getY(index+i+j*n)-step*(dx*i+dz*j));
   const Y=bed+3.42+1.19*random(hash+20);
   if(Y+half*(Math.abs(dx)+Math.abs(dz))>level-2.6)continue;
   const yaw=tau*random(hash+21),phase=tau*random(hash+22);
   const speed=(.165+.086*random(hash+23))*(random(hash+24)<.5?-1:1);
   const deep=random(hash+25)<.48?1:0;
   if(!this.mesh)this.init();
   const count=(low?2:4)+Math.floor(random(hash+26)*(low?2:3));
   for(let i=0;i<count;i++){
    const [lag,lane,rise]=lanes[i],key=hash+31+7*i;
    const size=(deep?.35:.33)+.18*random(key);
    this.rows.set([X,Y,Z,phase,dx,dz,Math.cos(yaw),Math.sin(yaw),
     lag+.056*random(key+1),lane+.097*random(key+2),rise+.12*random(key+3),size,
     deep,random(key+4),tau*random(key+5),speed],stride*this.count);
    // Bound the complete orbit, lane width, breathing and bow dodge.
    // The animal follows a tilted plane even while evading the lights.
    const horizontal=3.06+this.rows[stride*this.count+9]+.069+1.46;
    this.sweep[this.count++]=Math.hypot(horizontal,horizontal*Math.hypot(dx,dz)+.122)+.005;
   }
  }
  if(this.mesh){
   this.mesh.geometry.instanceCount=this.count;
   this.mesh.visible=this.count>0;
   if(this.count){
    this.buffer.array.set(this.rows.subarray(0,stride*this.count));
    this.buffer.clearUpdateRanges();this.buffer.addUpdateRange(0,stride*this.count);
    this.buffer.needsUpdate=true;
   }
  }
  return this.count;
 }
 show(view,orientation){
  if(!this.count)return 0;
  const g=this.mesh.geometry,eye=this.uniforms.uObserver?.value;
  const planes=eye&&this.frame.set(view,orientation)?this.frame.planes:null;
  const src=this.rows,dst=this.buffer.array;
  let drawn=0,changed=false;
  fish:for(let i=0;i<this.count;i++){
   const k=i*stride;
   if(planes){
    const x=src[k]-eye.x,y=src[k+1]+src[k+10]-eye.y,z=src[k+2]-eye.z;
    const sweep=this.sweep[i];
    if(x*x+y*y+z*z>(21.5+sweep)**2)continue;
    // Include the extended tail, fins and roll after the centre fade.
    const guard=sweep+.82*src[k+11];
    for(const p of planes)if(x*p.x+y*p.y+z*p.z< -guard)continue fish;
   }
   const j=stride*drawn++;
   for(let t=0;t<stride;t++)if(dst[j+t]!==src[k+t]){
    dst[j+t]=src[k+t];changed=true;
   }
  }
  if(drawn&&(changed||drawn>g.instanceCount)){
   this.buffer.clearUpdateRanges();this.buffer.addUpdateRange(0,stride*drawn);this.buffer.needsUpdate=true;
  }
  this.mesh.visible=drawn>0;g.instanceCount=drawn;
  return drawn;
 }
 dispose(){
  if(!this.mesh)return;
  this.mesh.removeFromParent();this.mesh.geometry.dispose();this.mesh.material.dispose();
  this.mesh=this.buffer=this.rows=this.sweep=null;this.count=0;
 }
}
