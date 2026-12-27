/* MERIDIAN · purely decorative engine-output feedback. No propulsion model,
 * no input handling, no writes to the vehicle. The adapters below are positions
 * on existing game artwork, NOT real-aircraft geometry/engine specifications.
 * One preallocated, depth-tested batch. No particles, texture, screen copy,
 * per-frame geometry, lights, draw-target switches or scene-colour sampling. */
import * as T from './vendor/three.module.min.js';
const sat=x=>Math.max(0,Math.min(1,Number.isFinite(x)?x:0));
const smooth=(a,b,x)=>{const f=sat((x-a)/(b-a));return f*f*(3-2*f);};
const MAX=6;
// Civil artwork originally merged into material batches, with no named nozzle
// objects. Positions here track the existing painted end faces, independently
// of physics or nominal engine counts (visuals.buildPlane / jet-models.engine /
// concorde.fairing). Future assets can export model.jetFxPorts instead.
const paired=(xs,y,z,r)=>xs.flatMap(x=>[[-x,y,z,r],[x,y,z,r]]);
const CIVIL={
 sr71:{p:paired([4.62],.035,13.21,.66),tint:[.56,.63,1],stroke:1.22},
 su47:{p:paired([.799],-.092,7.78,.415),tint:[.58,.61,.99],stroke:1.13},
 xb70:{p:paired([.435,1.298,2.161],-.85,17.41,.323),tint:[.66,.65,.94],stroke:1.24},
 swan:{p:paired([2.125,3.059],-.335,7.82,.29),tint:[.63,.62,.98],stroke:1.16},
 business:{p:[[-1.69,.761,4.47,.26],[1.69,.761,4.47,.26]],tint:[.50,.68,.83],stroke:1.04},
 airliner:{p:[[-5.75,-1.43,-2.69,.66],[5.75,-1.43,-2.69,.66]],tint:[.64,.74,.77],stroke:.84},
 concorde:{p:[[-5.27,-1.735,18.57,.53],[-3.69,-1.735,18.57,.53],[3.69,-1.735,18.57,.53],[5.27,-1.735,18.57,.53]],tint:[.77,.63,.53],stroke:1.18}
};
const DISPLAY={tint:[.55,.57,.96],stroke:1.20};
// Original Heron exhibition miniature: purely artistic anchors at its
// already-painted end caps in game-scene coordinates. No real-world dimensions,
// engine data or flight profile is inferred. Only this specific art variant.
const HERON_ART={p:[[-.65,.03,7.18,.29],[.65,.03,7.18,.29]],tint:[.56,.69,.90],stroke:1.05};
function heronVisualPorts(id,model){
 return id==='j20'&&model?.plane?.userData?.sculpture==='Heron • independent axial ribbon original'?HERON_ART:null;
}
const good=p=>Array.isArray(p)&&p.length===4&&p.every(Number.isFinite)&&p[3]>0&&p[3]<12;
function displayPorts(model){
 // The game's generic boost effect already contains two painted lanes. Read
 // only its existing visual emitter, never aircraft mesh/engineering geometry.
 const marker=model?.plane?.getObjectByName?.('Heated nozzle glow');
 if(!marker)return null;
 const child=marker.children.find(c=>c.material?.name==='Soft amber demonstration exhaust');
 const attr=child?.geometry?.getAttribute('position');
 if(!attr?.count)return null;
 let z=Infinity;for(let i=0;i<attr.count;i++)z=Math.min(z,attr.getZ(i));
 const lanes=[[Infinity,-Infinity,Infinity,-Infinity],[Infinity,-Infinity,Infinity,-Infinity]];
 for(let i=0;i<attr.count;i++){
   if(Math.abs(attr.getZ(i)-z)>.0001)continue;
   const x=attr.getX(i),y=attr.getY(i),l=lanes[Number(x>=0)];
   l[0]=Math.min(l[0],x);l[1]=Math.max(l[1],x);l[2]=Math.min(l[2],y);l[3]=Math.max(l[3],y);
 }
 const p=lanes.filter(l=>l[0]<l[1]).map(l=>[(l[0]+l[1])*.5+marker.position.x,(l[2]+l[3])*.5+marker.position.y,z+marker.position.z,Math.max(.12,(l[1]-l[0])*.41)]);
 return p.length?{...DISPLAY,p,paintedCore:true}:null;
}
function geometry(){
 const g=new T.BufferGeometry(),b=[],id=[],ports=new Float32Array(MAX*8*4),ix=[];
 for(let e=0;e<MAX;e++){for(let j=0;j<8;j++){b.push((j&1)?1:-1,(j&2)?1:-1,(j&4)?1:0);id.push(e*.213+.08);}
   const o=8*e;for(const i of [0,2,3,0,3,1,4,5,7,4,7,6,0,4,6,0,6,2,1,3,7,1,7,5,0,1,5,0,5,4,2,6,7,2,7,3])ix.push(i+o);
 }
 g.setAttribute('position',new T.Float32BufferAttribute(b,3));g.setAttribute('portSeed',new T.Float32BufferAttribute(id,1));
 g.setAttribute('jetPort',new T.BufferAttribute(ports,4).setUsage(T.DynamicDrawUsage));g.setIndex(ix);g.setDrawRange(0,0);return g;
}
const vs=`
#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec4 jetPort;
attribute float portSeed;
uniform vec3 eyeLocal;
uniform float fxLength,fxWidth;
varying vec3 boxPos,boxEye;
varying float seed;
void main(){
 vec3 extent=jetPort.w*vec3(fxWidth,fxWidth,fxLength);
 boxPos=position;boxEye=(eyeLocal-jetPort.xyz)/extent;seed=portSeed;
 gl_Position=projectionMatrix*modelViewMatrix*vec4(jetPort.xyz+position*extent,1.);
 #include <logdepthbuf_vertex>
}`;
const fs=`
#include <common>
#include <logdepthbuf_pars_fragment>
uniform vec3 tint;
uniform float fxWidth;
uniform float power,lit,boost,rings,clockT,fade,steps,day,paintedCore;
varying vec3 boxPos,boxEye;
varying float seed;
void main(){
 #include <logdepthbuf_fragment>
 // Ray segment inside a very small plume box. No screen-aligned particles:
 // across, diagonal and dead-aft views are projections of the same volume.
 bool eyeInside=all(lessThanEqual(abs(boxEye.xy),vec2(1.))) && boxEye.z>=0. && boxEye.z<=1.;
 if(gl_FrontFacing==eyeInside)discard;
 vec3 ray=normalize(boxPos-boxEye);
 vec3 inv=vec3(ray.x<0.?-1.:1.,ray.y<0.?-1.:1.,ray.z<0.?-1.:1.)/max(abs(ray),vec3(.0002));
 vec3 lo=(vec3(-1.,-1.,0.)-boxEye)*inv,hi=(vec3(1.)-boxEye)*inv;
 vec3 enter=min(lo,hi),leave=max(lo,hi);
 float t0=max(0.,max(enter.x,max(enter.y,enter.z))), t1=min(leave.x,min(leave.y,leave.z));
 if(t1<=t0)discard;
 float dt=(t1-t0)/steps,weight=0.;vec3 E=vec3(0.);
 for(int i=0;i<8;i++){
   if(float(i)>=steps)break;
   vec3 p=boxEye+ray*(t0+(float(i)+.5)*dt);
   float z=clamp(p.z,0.,1.);
   // Stylised local heat shimmer: laminar threads near the outlet broaden
   // into small moving eddies; no global screen warp or texture is implied.
   p.xy-=z*vec2(.13*sin(13.*z-2.7*clockT+seed*7.),.105*cos(9.*z-2.3*clockT+seed*4.));
   // Advect fine ripples along the boundary and keep the root concentric.
   float stream=29.*z-8.4*clockT+seed*13.;
   float ripple=sin(stream+5.*p.x)*sin(17.*z+3.*p.y-4.*clockT);
   float r=length(p.xy)*(1.+.13*z*ripple);
   float outer=.42+.15*sin(3.14159*z)+.10*z;
   float coreR=mix(.415,.13,z)*(1.+.09*sin(19.*z-.6*clockT));
   float phase=fract(z*mix(5.9,3.8,boost)-.075*sin(clockT*1.4+seed));
   float taper=abs(phase*2.-1.);
   float pulse=.97+.03*sin(clockT*13.+z*6.+seed*13.);
   float body=exp(-r*r/(coreR*coreR))*pow(1.-z,1.26)*(1.+.14*ripple);
   float coherence=.66+.34*sin(15.*z+4.*p.x-2.*clockT+seed*9.);
   float rim=exp(-24.*abs(r-outer*(.68+.2*coherence)))*(.4+.6*coherence);
   float mist=(.22+.78*power)*rim*(1.-smoothstep(.52,1.,z));
   // Decorative shock-cell rhythm, not simulated flow. It is precisely zero
   // throughout idle/normal/full dry thrust.
   float rimDelta=r-(.06+.36*taper);
   float diamond=exp(-81.*rimDelta*rimDelta)*(.65+.35*(1.-taper));
   float spine=diamond*smoothstep(.045,.12,z)*(1.-smoothstep(.63,.98,z));
   // Let the pre-existing small nozzle glow own the base of its own plume.
   float rootMask=1.-paintedCore*boost*(1.-smoothstep(.02,.19,z));
   float base=body*lit*pulse*rootMask, band=rings*spine;
   float tip=exp(-10.*z-6.4*r*r)*lit*rootMask;
   float fringe=exp(-72.*pow(abs(r-.36+.19*z),2.))*lit*exp(-4.1*z);
   vec3 cold=mix(mix(tint,vec3(.86,.72,.49),.36*smoothstep(.40,.95,power)),vec3(.46,.32,.95),boost);
   vec3 flame=mix(vec3(1.,.38,.135),mix(tint,vec3(.38,.30,1.),.65),smoothstep(.04,.44,z));
   cold=mix(cold,flame,.78*smoothstep(.18,.88,power));
   E+=dt*(mist*tint*.091+base*cold*.85+fringe*vec3(.28,.18,.55)+band*vec3(.14,.42,1.2)*1.52+tip*vec3(2.3,.55,.065));
   weight+=dt*(mist*.062+base*.95+band*.74+tip*.58+fringe*.28);
 }
 // Resolve the narrow emitter separately from the coarse volume samples.
 // A flat opening uses a correspondingly compressed footprint.
 if(ray.z<-.01){
   vec2 outlet=(boxEye.xy-ray.xy*(boxEye.z/ray.z))*fxWidth;
   outlet.y*=mix(1.,2.38,paintedCore);
   float rr=dot(outlet,outlet);
   float heat=(1.-smoothstep(.32,1.04,rr))*smoothstep(.05,.68,-ray.z);
   float glow=heat*(.055+.77*power+.35*boost)*(.964+.036*sin(clockT*17.+seed));
   E+=glow*mix(vec3(1.2,.19,.031),vec3(1.65,.76,.29),boost+.32*power);
   weight+=glow;
 }
 float a=(1.-exp(-weight*1.72))*fade*mix(1.,.95,day);
 if(a<.002)discard;
 vec3 c=E/max(weight,.00001);
 gl_FragColor=vec4(c,a);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 // Partial background transmission keeps colour over sunlit terrain.
 gl_FragColor.rgb*=a*(1.-.11*boost);
 gl_FragColor.a=a*mix(.22,.87,boost);
}`;
export class JetEffects{
 constructor(scene){
   this.scene=scene;this.portCount=0;this.id=null;this.amount=0;this.ab=0;this.time=0;this.stroke=1;
   this.inv=new T.Quaternion();
   const un=(x)=>({value:x});this.u={paintedCore:un(0),eyeLocal:un(new T.Vector3()),tint:un(new T.Vector3(.56,.62,.84)),fxLength:un(2),fxWidth:un(1.42),power:un(0),lit:un(0),boost:un(0),rings:un(0),clockT:un(0),fade:un(0),steps:un(6),day:un(1)};
   this.material=new T.ShaderMaterial({name:'Local exhaust / heat shimmer',uniforms:this.u,vertexShader:vs,fragmentShader:fs,blending:T.CustomBlending,blendSrc:T.OneFactor,blendDst:T.OneMinusSrcAlphaFactor,depthTest:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,transparent:true});
   this.material.forceSinglePass=true;this.mesh=new T.Mesh(geometry(),this.material);this.mesh.frustumCulled=false;this.mesh.visible=false;this.mesh.renderOrder=5.2;this.mesh.name='Jet VFX / local exhaust';scene.add(this.mesh);
   this.stats={id:null,ports:0,enabled:false,state:'off',power:0,boost:0,ringStrength:0,draws:0,triangles:0,samples:0};
 }
 setAircraft(id,model){
   this.id=id;this.amount=this.ab=this.time=0;this.mesh.visible=false;this.portCount=0;this.u.paintedCore.value=0;
   // Only explicitly supported visual interfaces; never fall back by aircraft
   // name, guessed dimensions, silhouette, or a shared physics profile.
   const exposed=model?.jetFxPorts||model?.plane?.userData?.jetFxPorts;
   const fx=Array.isArray(exposed)&&exposed.length&&exposed.every(good)?{...DISPLAY,p:exposed}:Object.hasOwn(CIVIL,id)?CIVIL[id]:(heronVisualPorts(id,model)||displayPorts(model));
   if(fx){
     this.portCount=Math.min(MAX,fx.p.length);this.stroke=fx.stroke;this.u.paintedCore.value=fx.paintedCore?1:0;this.u.tint.value.fromArray(fx.tint);
     const at=this.mesh.geometry.getAttribute('jetPort');
     for(let e=0;e<this.portCount;e++)for(let j=0;j<8;j++)at.setXYZW(8*e+j,...fx.p[e]);
     at.needsUpdate=true;
   }
   this.mesh.geometry.setDrawRange(0,36*this.portCount);
   Object.assign(this.stats,{id,ports:this.portCount,enabled:false,state:'off',draws:0,triangles:0,samples:0,power:0,boost:0,ringStrength:0});
   this.u.boost.value=this.u.rings.value=this.u.power.value=this.u.lit.value=this.u.fade.value=0;
   return this;
 }
 update(f,origin,dt,camera,mode=0,quality='standard',direct=1,active=true,visualShow=0){
   const st=this.stats,u=this.u,m=this.mesh;
   m.visible=st.enabled=false;st.draws=st.triangles=st.samples=0;
   const valid=active&&this.portCount&&f&&f.profile?.kind==='jet'&&!f.marine&&!f.crashed&&f.pos&&f.q&&camera?.position&&origin;
   // Assisted ascent/descent is not engine thrust. A reset, a swap, shutdown
   // or a crashed game object must not leave a visible plume.
   const thrust=f?.thrustN;
   if(!valid||!Number.isFinite(thrust)||thrust<=0||f.assist&&f.assist!=='off'){
     this.amount=this.ab=0;st.state='off';st.power=st.boost=st.ringStrength=0;u.power.value=u.boost.value=u.rings.value=u.fade.value=0;return st;
   }
   const delta=Math.max(0,Math.min(.15,Number.isFinite(dt)?dt:0));
   // Read already-computed output, not requested throttle or a Shift key. The
   // solver's existing normalisation only grades colour; it doesn't feed back.
   const output=sat(thrust/Math.max(1,f.profile.staticN||thrust));
   const intent=sat(f.enginePower),target=intent*(.42+.58*Math.sqrt(output));
   // Optional cinematic show input has no coupling to forces or engine state.
   const commanded=Math.max(sat(visualShow),sat(Number.isFinite(f.afterburnerLevel)?f.afterburnerLevel:(f.afterburner===true?1:0)));
   this.amount+=(target-this.amount)*(-Math.expm1(-delta*8));
   this.ab+=(commanded-this.ab)*(-Math.expm1(-delta*12));
   this.time=(this.time+delta)%7200;
   const p=this.amount,ab=this.ab;st.power=p;st.boost=ab;
   st.state=(commanded>.025||ab>.035)?'afterburner':intent>.91?'full':intent>.17?'normal':'idle';
   st.ringStrength=smooth(.37,.91,ab)*smooth(.42,.86,intent);u.rings.value=st.ringStrength;
   u.boost.value=ab;u.power.value=p;// Stylised game feedback: daylight contrast should remain readable at the
   // default chase camera. This is only emission brightness, not propulsion.
   u.lit.value=(.015+.48*p*p+.42*smooth(.30,.95,p))+.91*ab;
   if(mode===1||delta===0&&p<=0&&ab<=0)return st;
   m.position.copy(f.pos).sub(origin);m.quaternion.copy(f.q);
   const distance=camera.position.distanceTo(m.position),bar=quality==='low'?.56:quality==='high'?1.5:1;
   const distFade=1-smooth(110*bar,420*bar,distance);
   if(distFade<=.004)return st;
   u.fxLength.value=this.stroke*(1.64+6.5*p*p+13.*ab);u.fxWidth.value=1.56+.62*p+.43*ab;
   u.clockT.value=this.time;u.day.value=sat(direct);u.fade.value=distFade;
   u.steps.value=quality==='low'||distance>145*bar?4:quality==='high'?8:6;
   this.inv.copy(f.q).invert();u.eyeLocal.value.copy(camera.position).sub(m.position).applyQuaternion(this.inv);
   m.visible=st.enabled=true;st.draws=1;st.triangles=this.portCount*12;st.samples=u.steps.value;return st;
 }
 dispose(){
  if(this._displayDisposed)return;this._displayDisposed=true;
  const failures=[],attempt=fn=>{try{fn();}catch(error){failures.push(error);}};
  attempt(()=>this.scene.remove(this.mesh));attempt(()=>this.mesh.geometry.dispose());attempt(()=>this.material.dispose());
  if(failures.length)throw new AggregateError(failures,'JetEffects display cleanup failed');
 }
}
