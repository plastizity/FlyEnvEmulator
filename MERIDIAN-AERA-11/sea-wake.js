// Visual-only response of open water to a low pass. No forces, collision changes,
// textures or world-size particle grid. Distances are metres (ECEF, Y north).
import {seaIceCoverage} from './cryosphere.js';
import * as T from './vendor/three.module.min.js';
import {R,landMask,elevation} from './terrain.js';
import {marineWaveGLSL} from './hydrosphere-display.js';
const CAP=112,LIFE=4.6,SPRAYLIFE=.82,SPRAY_PER=5;
const V=()=>new T.Vector3(),clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const smooth=(a,b,x)=>{x=clamp((x-a)/(b-a));return x*x*(3-2*x);};
const fract=x=>x-Math.floor(x);
const rippleV=marineWaveGLSL+`
#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec3 aCentre,aRight,aFwd;attribute vec4 aScale;
varying vec2 vUv0;varying float vFade,vSeed,vSun;
uniform vec3 uSun;
void main(){
 vec3 up=normalize(cross(aRight,aFwd));
 vec2 t=position.xy*aScale.xy;
 vec3 world=aCentre+aRight*t.x+aFwd*t.y+up*(.22-dot(t,t)/12742000.);
 if(uWGerstner>.5){float df=1.-smoothstep(140.,700.,distance(cameraPosition,world));if(df>0.)world+=up*df*marineHeight(marineXY(world));}
 vUv0=position.xy;vFade=aScale.z;vSeed=aScale.w;vSun=smoothstep(-.14,.28,dot(up,uSun));
 vec4 mv=modelViewMatrix*vec4(world,1.);gl_Position=projectionMatrix*mv;
 #include <logdepthbuf_vertex>
}`;
const rippleF=`
#include <common>
#include <logdepthbuf_pars_fragment>
varying vec2 vUv0;varying float vFade,vSeed,vSun;
float bell(float x){return exp(-x*x);}
void main(){
 #include <logdepthbuf_fragment>
 float x=vUv0.x,y=vUv0.y,ax=abs(x);
 // Shallow bowed, asymmetric twin crests, plus a finer following trough.
 float curl=.075*sin(12.*x+vSeed)+.028*sin(24.*x-vSeed);
 float line=.46-.95*pow(ax,1.62)+curl;
 float taper=smoothstep(.075,.45,ax)*(1.-smoothstep(.72,1.,ax));
 float spread=.063+.047*(1.-ax);
 float ridge=bell((y-line)/spread);
 float riffle=.38*bell((y-line+.22)/(.66*spread));
 float trough=.43*bell((y-line-.095)/(1.18*spread));
 float center=.13*(1.-smoothstep(.05,.53,ax))*bell((y-line+.12)/.29);
 float alpha=(max(ridge+riffle,trough)*taper+center)*vFade;
 if(alpha<.005)discard;
 vec3 glint=mix(vec3(.085,.15,.19),vec3(.55,.81,.83),vSun);
 vec3 shade=mix(vec3(.012,.029,.046),vec3(.024,.119,.17),vSun);
 vec3 col=mix(shade,glint,clamp((ridge+riffle+.08)/(ridge+riffle+trough+.08),0.,1.));
 gl_FragColor=vec4(col,alpha);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`;
const mistV=marineWaveGLSL+`
#include <common>
#include <logdepthbuf_pars_vertex>
attribute float aAlpha,aSize;uniform float uHeight;varying float vAlpha;
void main(){
 vec3 p=position;if(uWGerstner>.5){float df=1.-smoothstep(140.,700.,distance(cameraPosition,p));
  if(df>0.)p+=cross(uWAxisZ,uWAxisX)*df*marineHeight(marineXY(p));}
 vec4 mv=modelViewMatrix*vec4(p,1.);
 gl_Position=projectionMatrix*mv;
 gl_PointSize=clamp(aSize*uHeight*projectionMatrix[1][1]/max(.18,-mv.z),1.,15.);
 vAlpha=aAlpha;
 #include <logdepthbuf_vertex>
}`;
const mistF=`
#include <common>
#include <logdepthbuf_pars_fragment>
varying float vAlpha;
void main(){
 #include <logdepthbuf_fragment>
 vec2 q=gl_PointCoord*2.-1.;float k=1.-smoothstep(.1,1.,dot(q,q));
 float a=k*k*vAlpha;if(a<.004)discard;gl_FragColor=vec4(.68,.81,.83,a);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`;
function ia(g,key,len,size){const a=new T.InstancedBufferAttribute(new Float32Array(len*size),size);a.setUsage(T.DynamicDrawUsage);g.setAttribute(key,a);return a;}
function ba(g,key,len,size){const a=new T.BufferAttribute(new Float32Array(len*size),size);a.setUsage(T.DynamicDrawUsage);g.setAttribute(key,a);return a;}
// The pool's upper bound is fixed, but only its drawn prefix changed. Three
// still allocates full capacity exactly once, then bufferSubData covers the
// live prefix; stale tail values are outside the instanceCount/drawRange.
function uploadPrefix(a,count){a.clearUpdateRanges();a.addUpdateRange(0,count*a.itemSize);a.needsUpdate=true;}
function record(){return {at:V(),fw:V(),right:V(),up:V(),birth:-1e9,power:0,w:0,l:0,spray:0,seed:0};}
export class SeaWake{
 constructor(scene,waterReceiver,elevationFn=elevation,maskFn=landMask){
  if(!waterReceiver?.isCurrent?.()||!waterReceiver.waveUniforms?.uWGerstner||typeof waterReceiver.readSpectrum!=='function')throw TypeError('SeaWake needs explicit Hydrosphere receiver');
  this.elevation=elevationFn;this.mask=maskFn;this.scene=scene;this._ocean=waterReceiver;this._waveU=waterReceiver.waveUniforms;
  const g=new T.InstancedBufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3));g.setIndex([0,1,2,0,2,3]);g.instanceCount=0;
  this._cent=ia(g,'aCentre',CAP,3);this._lat=ia(g,'aRight',CAP,3);this._dir=ia(g,'aFwd',CAP,3);this._scale=ia(g,'aScale',CAP,4);
  this.sun=V().set(1,.4,.3).normalize();const sunlight=scene?.children.find(o=>o.isDirectionalLight);if(sunlight)this.sun.copy(sunlight.position).sub(sunlight.target.position).normalize();
  this.water=new T.Mesh(g,new T.ShaderMaterial({vertexShader:rippleV,fragmentShader:rippleF,uniforms:{...this._waveU,uSun:{value:this.sun}},transparent:true,depthWrite:false,depthTest:true,side:T.DoubleSide}));
  this.water.material.forceSinglePass=true;this.water.frustumCulled=false;this.water.visible=false;this.water.renderOrder=2;this.water.name='Water / passing-wing ripples';
  const mg=new T.BufferGeometry(),nn=CAP*SPRAY_PER;this._mp=ba(mg,'position',nn,3);this._ma=ba(mg,'aAlpha',nn,1);this._ms=ba(mg,'aSize',nn,1);mg.setDrawRange(0,0);
  this.spray=new T.Points(mg,new T.ShaderMaterial({vertexShader:mistV,fragmentShader:mistF,uniforms:{...this._waveU,uHeight:{value:740}},transparent:true,depthWrite:false,depthTest:true}));
  this.spray.frustumCulled=false;this.spray.visible=false;this.spray.renderOrder=3;this.spray.name='Water / drift spray';
  this._vp=new T.Vector2();this.spray.onBeforeRender=renderer=>{renderer.getDrawingBufferSize(this._vp);this.spray.material.uniforms.uHeight.value=this._vp.y;};
  if(scene)scene.add(this.water,this.spray);
  this._slots=Array.from({length:CAP},record);this._tmp=Array.from({length:7},V);this._last=V();this._from=V();
  this.stats={spawned:0,waves:0,spray:0,drawCalls:0,intensity:0};this.reset();
 }
 reset(){
  for(const s of this._slots)s.birth=-1e9;
  this._clock=0;this._lastT=NaN;this._cursor=0;this._track=false;
  this.water.visible=this.spray.visible=false;this.water.geometry.instanceCount=0;this.spray.geometry.setDrawRange(0,0);
  this.stats.spawned=this.stats.waves=this.stats.spray=this.stats.drawCalls=this.stats.intensity=0;
 }
 _open(dir){
  // terrain elevation is sea-clamped, and some dry lowlands can also equal zero.
  // Its signed classification excludes ambiguous shore pixels/polar ice.
  return seaIceCoverage(dir.y)<.9999&&this.mask(dir)<-.00017&&this.elevation(dir)<.02;
 }
 _deposit(at,fw,rgt,strength,span,h,birth){
  const [,,,,u,p]=this._tmp;u.copy(at).normalize();if(!this._open(u))return;
  const w=.42*span+.115*h+1.2, l=3.5+.29*span+.037*h;
  const maxW=w+(1.9+2.9*strength)*LIFE, maxL=l+LIFE*.55;
  // Reject an entire growing footprint near land, including either spreading
  // wing and its extremes: old foam must not continue onto a beach.
  for(let side=-1;side<=1;side++)for(let along=-1;along<=1;along++){
   if(!side&&!along)continue;
   p.copy(at).addScaledVector(rgt,side*maxW).addScaledVector(fw,along*maxL).normalize();
   if(!this._open(p))return;
  }
  const s=this._slots[this._cursor];this._cursor=(this._cursor+1)%CAP;
  s.birth=birth;s.at.copy(u).multiplyScalar(R);s.up.copy(u);
  s.fw.copy(fw).addScaledVector(u,-u.dot(fw)).normalize();s.right.crossVectors(s.fw,u).normalize();
  s.power=strength;s.w=w;s.l=l;s.spray=strength*(1.-smooth(2.5,18,h));
  s.seed=fract(++this.stats.spawned*.61803398875)*6.283185;
 }
 _emit(f,h,dt){
  const [up,fw,rgt,at,,,p]=this._tmp,span=clamp(f.profile?.span??18,7,70);
  up.copy(f.pos).normalize();if(!this._open(up)){this._track=false;return;}
  fw.copy(f.vel).addScaledVector(up,-up.dot(f.vel));const speed=fw.length();
  if(speed<13){this._track=false;return;}fw.multiplyScalar(1/speed);rgt.crossVectors(fw,up).normalize();
  const strength=(1-seaIceCoverage(up.y))*smooth(13,49,speed)*(1-.75*smooth(3,95,h))*(1-smooth(92,151,h));
  this.stats.intensity=strength;if(strength<.009){this._track=false;return;}
  const spacing=clamp(.42*span+.031*h,4.3,17),lag=.27*span+.42*h;
  at.copy(f.pos).addScaledVector(fw,-lag).normalize().multiplyScalar(R);
  if(!this._track){this._last.copy(at);this._track=true;this._deposit(at,fw,rgt,strength,span,h,this._clock);return;}
  const dist=this._last.distanceTo(at);
  if(dist>Math.max(1100,4*speed*dt+100)){this._last.copy(at);this._deposit(at,fw,rgt,strength,span,h,this._clock);return;}
  if(dist<spacing)return;
  this._from.copy(this._last);const count=Math.floor(dist/spacing);
  // On time warp, never queue arbitrarily many stale particle stamps.
  for(let j=Math.max(1,count-6);j<=count;j++){
   const t=Math.min(1,j*spacing/dist);p.lerpVectors(this._from,at,t).normalize().multiplyScalar(R);
   this._deposit(p,fw,rgt,strength,span,h,this._clock-dt*(1-t));
  }
  this._last.lerpVectors(this._from,at,Math.min(1,count*spacing/dist)).normalize().multiplyScalar(R);
 }
 update(f,origin,dt=0,mode=0,enabled=true){
  if(!f?.pos||!origin)return this.stats;dt=clamp(Number.isFinite(dt)?dt:0,0,2);
  const ft=Number.isFinite(f.time)?f.time:NaN;
  if(Number.isFinite(ft)&&Number.isFinite(this._lastT)&&ft+1e-6<this._lastT)this.reset();
  const elapsed=Number.isFinite(this._lastT)&&ft>this._lastT&&dt>0?Math.min(30,ft-this._lastT):dt;
  this._lastT=ft;this._clock+=elapsed;this.stats.intensity=0;
  const h=f.pos.length()-R;
  if(enabled&&dt>0&&!f.crashed&&!f.grounded&&f.vel&&h>=0&&h<151){this._emit(f,h,elapsed);}
  else if(!enabled||f.crashed||f.grounded||h>=151||h<0)this._track=false;
  let i=0,m=0;const ca=this._cent,la=this._lat,da=this._dir,sa=this._scale;
  const mp=this._mp,ma=this._ma,ms=this._ms,tmp=this._tmp[6];
  if(h<2800)for(const s of this._slots){
   const age=this._clock-s.birth;if(age<0||age>=LIFE)continue;
   tmp.copy(s.at).sub(origin);if(tmp.lengthSq()>9e6)continue;
   const fade=smooth(-.06,.22,age)*(1-smooth(.42,LIFE,age));
   const power=s.power*fade;
   if(power<.004)continue;
   ca.setXYZ(i,tmp.x,tmp.y,tmp.z);la.setXYZ(i,s.right.x,s.right.y,s.right.z);da.setXYZ(i,s.fw.x,s.fw.y,s.fw.z);
   sa.setXYZW(i,s.w+(1.9+2.9*s.power)*age,s.l+age*.55,Math.min(.83,power*.86),s.seed);i++;
   if(age>=SPRAYLIFE||s.spray<.025)continue;
   const mist=s.spray*smooth(-.04,.13,age)*(1-smooth(.18,SPRAYLIFE,age))*.58;
   const light=.18+.82*smooth(-.12,.30,s.up.dot(this.sun));
   for(let j=0;j<SPRAY_PER;j++){
    const a=fract(s.seed*.17458+j*.61803),b=fract(s.seed*.9346+j*.38197);
    const side=(j&1)?1:-1,lat=side*(s.w*(.32+.50*a)+age*(1.2+3.8*b));
    const along=s.l*(-.32+.66*b)-age*(1.+1.5*a);
    const high=Math.max(.12,.12+age*((2.+4.8*b)*s.spray)-3.4*age*age);
    const sea=this._ocean.readSpectrum(),wind=sea?.seaWind,drift=sea?Math.min(12,sea.windSpeed)*age*age*.55:0;
    mp.setXYZ(m,tmp.x+s.right.x*lat+s.fw.x*along+s.up.x*high+(wind?.x||0)*drift,tmp.y+s.right.y*lat+s.fw.y*along+s.up.y*high+(wind?.y||0)*drift,tmp.z+s.right.z*lat+s.fw.z*along+s.up.z*high+(wind?.z||0)*drift);
    ma.setX(m,mist*light*(.40+.53*a));ms.setX(m,.17+.21*b+.58*age);m++;
   }
  }
  this.water.visible=i>0;this.water.geometry.instanceCount=i;
  if(i>0){uploadPrefix(ca,i);uploadPrefix(la,i);uploadPrefix(da,i);uploadPrefix(sa,i);}
  this.spray.visible=m>0;this.spray.geometry.setDrawRange(0,m);
  if(m>0){uploadPrefix(mp,m);uploadPrefix(ma,m);uploadPrefix(ms,m);}
  this.stats.waves=i;this.stats.spray=m;this.stats.drawCalls=Number(i>0)+Number(m>0);return this.stats;
 }
 dispose(){if(this._disposed)return;this._disposed=true;const failures=[],attempt=fn=>{try{fn();}catch(error){failures.push(error);}};
  attempt(()=>this.reset());for(const o of [this.water,this.spray]){attempt(()=>o.removeFromParent());attempt(()=>o.geometry.dispose());attempt(()=>o.material.dispose());}
  if(failures.length)throw new AggregateError(failures,'SeaWake retirement failed');}

}
