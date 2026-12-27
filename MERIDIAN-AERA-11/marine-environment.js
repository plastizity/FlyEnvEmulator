// Small local effects for civilian surface craft and a recreational research
// sub. All absolute positions stay in Float64 until rebased into the scene.
// The flight renderer/scene is restored by reference, not approximated.
import {seaIceCoverage} from './cryosphere.js';
import * as T from './vendor/three.module.min.js';
import {R,landMask} from './terrain.js';
import {marineWaveGLSL,makeOceanWaveUniforms,transportOceanWaves} from './hydrosphere-display.js';
import {createOceanWaveFrame,writeOceanWaveFrame,sampleOceanWaves,oceanWaveGain,OCEAN_WAVE_ENVELOPE} from './ocean-waves.js';
import {oceanDepth} from './ocean-floor.js';
const Y=new T.Vector3(0,1,0),V=()=>new T.Vector3(),sat=x=>Math.max(0,Math.min(1,x));
const ND=32,STEP=12,HALF=ND*STEP*.5,MARKS=42;
const vhead='#include <common>\n#include <logdepthbuf_pars_vertex>\n';
const fhead='#include <common>\n#include <logdepthbuf_pars_fragment>\n';
const fend='\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';
const logv='\n#include <logdepthbuf_vertex>\n';
const logf='\n#include <logdepthbuf_fragment>\n';
const sfvert=vhead+`
uniform vec2 uPatch;varying vec2 st;varying float d,viewRange;
void main(){st=position.xz+uPatch;d=-position.y;vec4 e=modelViewMatrix*vec4(position,1.);
 viewRange=length(e.xyz);gl_Position=projectionMatrix*e;`+logv+'}';
const fogFinish=`
 gl_FragColor=vec4(tint,1.);`+fend+`
 vec4 air=linearToOutputTexel(vec4(uMedium,1.));
 gl_FragColor.rgb=mix(gl_FragColor.rgb,air.rgb,smoothstep(20.,171.,viewRange));
}`;
const floorFrag=fhead+`
varying vec2 st;varying float d,viewRange;uniform vec3 uMedium;uniform float uTime,uDay;
void main(){`+logf+`
 // Long sand ripples with derivative filtering: no high-frequency glitter at
 // grazing angles. Narrow crossings catch two drifting caustic wave trains.
 float beds=.5+.5*sin(st.x*.074+sin(st.y*.046)*1.7+sin((st.x-st.y)*.09)*.44);
 float bands=st.x*2.4+st.y*.81+.87*sin(st.y*.58)+.71*sin(st.x*.39+st.y*.23);
 float rip=sin(bands)*(1.-smoothstep(.35,2.1,fwidth(bands)));
 float a=sin(st.x*.59+st.y*.41+sin(st.y*.49+uTime*.42)+uTime*.56);
 float b=sin(st.x*.35-st.y*.57+sin(st.x*.30-uTime*.29)-uTime*.40);
 float caust=exp2(-10.*abs(.56*a+.44*b))*(1.-smoothstep(.16,.65,fwidth(a)+fwidth(b)));
 vec3 sand=mix(vec3(.143,.225,.178),vec3(.270,.321,.233),beds);
 float stone=smoothstep(.23,.82,sin(st.x*.104+st.y*.093)+.44*sin(st.y*.37));
 sand=mix(sand,vec3(.082,.154,.122),.44*stone);
 float daylight=.30+.70*uDay;
 // Prefer subdued sediment and cool, soft caustics over uniform green
 // illumination. Keep the same seabed geometry and distance fog.
 vec3 sediment=mix(sand*.87,sand*vec3(1.08,1.01,.82),stone*.24);
 vec3 tint=sediment*daylight*(.76+.13*rip)+vec3(.27,.43,.34)*caust*exp(-max(0.,d)/75.)*daylight;
 `+fogFinish;
const surfaceVert=vhead+marineWaveGLSL+`
uniform vec2 uPatch;varying vec2 st,vWaveCoord;varying float d,viewRange;varying vec3 vSurfaceEye;
void main(){st=position.xz+uPatch;d=-position.y;
 vec3 wp=(modelMatrix*vec4(position,1.)).xyz;vWaveCoord=marineXY(wp);
 vec3 p=position;p.y+=marineHeight(vWaveCoord);
 vSurfaceEye=cameraPosition-(modelMatrix*vec4(p,1.)).xyz;
 vec4 e=modelViewMatrix*vec4(p,1.);viewRange=length(e.xyz);gl_Position=projectionMatrix*e;`+logv+'}';
const surfaceFrag=fhead+marineWaveGLSL+`
varying vec2 st,vWaveCoord;varying float d,viewRange;varying vec3 vSurfaceEye;uniform vec3 uMedium;uniform float uTime,uDay;
void main(){`+logf+`
 vec2 slopes=marineSlope(vWaveCoord);
 float a=st.x*.43+st.y*.23+sin(st.y*.32-uTime*.33)+uTime*.75;
 float b=st.x*.19-st.y*.39+.62*sin(st.x*.37+uTime*.39)-uTime*.61;
 float q=.56*sin(a)+.44*sin(b);float trace=exp2(-12.*abs(q))*(1.-smoothstep(.5,1.2,fwidth(a)+fwidth(b)));
 // A restrained Snell-window approximation: overhead light transmits,
 // while shallow view angles reflect the darker underwater environment.
 vec3 up=normalize(cross(uWAxisZ,uWAxisX));
 vec3 norm=normalize(up-slopes.x*uWAxisX-slopes.y*uWAxisZ);
 float face=max(0.,dot(-norm,normalize(vSurfaceEye)));
 float window=smoothstep(.56,.76,face);
 vec3 tint=mix(vec3(.020,.077,.108),vec3(.105,.342,.418),window);
 tint+=vec3(.072,.14,.15)*q*window+vec3(.11,.20,.19)*trace*(.28+.72*window);
 tint*= (.16+.84*uDay)*clamp(1.+1.6*dot(slopes,vec2(.83,-.53)),.72,1.28);
 `+fogFinish;
const bubbleV=vhead+`
uniform vec3 uEye;uniform float uTime,uViewport,uLevel;
varying float a;
void main(){vec3 box=vec3(47.,25.,47.);
 vec3 p=position+vec3(.17*sin(position.x+uTime*.5),uTime*(.32+fract(position.x*.73)*.29),.13*sin(position.z+uTime*.42));
 p=mod(p-uEye+.5*box,box)+uEye-.5*box;
 vec4 mv=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*mv;
 a=(1.-smoothstep(11.,22.,length(p-uEye)))*(1.-smoothstep(-.40,-.04,p.y-uLevel))*.46;
 gl_PointSize=clamp((.010+.018*fract(position.x))*uViewport/max(.15,-mv.z),1.,4.);`+logv+'}';
const bubbleF=fhead+`varying float a;void main(){`+logf+`
 vec2 xy=gl_PointCoord*2.-1.;float r=dot(xy,xy);float k=smoothstep(.10,.42,r)*(1.-smoothstep(.48,1.,r));
 float v=a*k*(.58+.42*(xy.y*.5+.5));if(v<.004)discard;
 gl_FragColor=vec4(.46,.77,.70,v);`+fend+'}';
const wakeV=vhead+marineWaveGLSL+`
attribute vec3 mCenter,mSide,mForward;attribute vec4 mShape;
varying vec2 p,vFoam;varying float e,age;
uniform float uClock;
void main(){p=position.xy;e=mShape.z;age=mShape.w;
 // A mark's birth time is constant. Its foam stays with the expanding patch
 // across camera and terrain-origin changes. Aged bubbles drift apart.
 float birth=uClock-age;
 vFoam=p*mShape.xy*vec2(.081,.049)+birth*vec2(.723,.514)+vec2(.016,-.022)*age;
 vec3 n=normalize(cross(mSide,mForward));
 vec3 loc=mCenter+mSide*(p.x*mShape.x)+mForward*(p.y*mShape.y)+n*.17;
 loc+=n*marineHeight(marineXY(loc));
 vec4 mv=modelViewMatrix*vec4(loc,1.);gl_Position=projectionMatrix*mv;`+logv+'}';
const wakeF=fhead+`
varying vec2 p,vFoam;varying float e,age;uniform float uDay;
uniform sampler2D uFoam;
void main(){`+logf+`
 float swell=texture2D(uFoam,vFoam*.26).r-.5;
 vec2 uv=vFoam+vec2(.051,-.037)*swell;
 float clumps=texture2D(uFoam,uv).r;
 float beads=texture2D(uFoam,uv*3.8).r;
 float turbulence=.60*clumps+.40*beads;
 float x=abs(p.x)+.106*swell+.073*(clumps-.5);
 float q=(x-.78+.074*p.y-.036*sin(age*3.+p.y*1.1))/.081;
 float q2=(x-.63+p.y*.078)/.054;
 float crest=exp(-q*q)+.32*exp(-q2*q2);
 float flakes=smoothstep(.28,.72,turbulence+.25*swell);
 float foam=exp(-9.*x*x-age*.98)*(.12+.89*flakes);
 float a=min(1.,crest*(.29+.80*flakes)+foam)*e*(1.-smoothstep(.44,1.,abs(p.y)))*(1.-smoothstep(.91,1.,abs(p.x)));
 if(a<.005)discard;
 gl_FragColor=vec4(mix(vec3(.035,.078,.095),vec3(.64,.80,.84),uDay),a);`+fend+'}';
function wf(v,f,u,o={}){return new T.ShaderMaterial({vertexShader:v,fragmentShader:f,uniforms:u,...o});}
function grid(){
 const g=new T.BufferGeometry(),n=ND+1,positions=new Float32Array(n*n*3),indices=[];
 for(let j=0;j<n;j++)for(let i=0;i<n;i++){
  let k=j*n+i;positions[3*k]=i*STEP-HALF;positions[3*k+2]=j*STEP-HALF;
  if(i<ND&&j<ND)indices.push(k,k+n,k+1,k+1,k+n,k+n+1);
 }
 g.setAttribute('position',new T.BufferAttribute(positions,3).setUsage(T.DynamicDrawUsage));g.setIndex(indices);return g;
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
 const g=new T.InstancedBufferGeometry(),patch=new T.PlaneGeometry(2,2,6,2);
 g.setAttribute('position',patch.attributes.position);g.setIndex(patch.index);g.instanceCount=0;
 for(const [k,w] of [['mCenter',3],['mSide',3],['mForward',3],['mShape',4]])g.setAttribute(k,new T.InstancedBufferAttribute(new Float32Array(MARKS*w),w).setUsage(T.DynamicDrawUsage));
 const wake=new T.Mesh(g,wf(wakeV,wakeF,{uDay:day,uClock:clock,uFoam:{value:tex},...waves},{side:T.DoubleSide,transparent:true,depthWrite:false}));
 wake.material.forceSinglePass=true;wake.frustumCulled=false;wake.renderOrder=2;wake.name='Marine / stern and bow wake';wake.visible=false;return wake;
}
function whiteNoise(n){const x=Math.sin(n*127.1+91.71)*43758.5453123;return x-Math.floor(x);}
export class MarineDisplay{
 #prepared=null;#lastFrame=0;#disposed=false;
 constructor(scene,hydrosphere,sunDir){
  if(!scene?.isScene||typeof hydrosphere?.setVesselDisplay!=='function'||typeof hydrosphere.clearVesselDisplay!=='function')throw TypeError('MarineDisplay needs explicit water receiver');
  this.scene=scene;this.hydrosphere=hydrosphere;this.sun=(sunDir||new T.Vector3(0,1,0)).clone().normalize();
  this._waveFrame=createOceanWaveFrame();this._sampledSurface={};this._waveRad=V();
  this._waveU=makeOceanWaveUniforms();
  this.medium=new T.Color();this.waterFog=new T.FogExp2(0x15585b,.015);
  this._clock={value:0};this._day={value:1};this.underwater=false;
  this.world=new T.Group();this.world.name='Marine / local underwater environment';this.world.visible=false;
  this.bottom=new T.Mesh(grid(),wf(sfvert,floorFrag,fieldU(this._clock,this._day,this.medium)));
  this.bottom.name='Seabed / fictional bathymetry and moving caustics';this.bottom.frustumCulled=false;
  const span=HALF+50,surface=new T.PlaneGeometry(2*span,2*span,32,32);surface.rotateX(-Math.PI/2);
  // Preserve a large fogged area above the observer but spend vertices nearby.
  const pts=surface.attributes.position,warp=x=>x*(.12+.88*Math.abs(x)/span);
  for(let i=0;i<pts.count;i++)pts.setXYZ(i,warp(pts.getX(i)),0,warp(pts.getZ(i)));
  this.surface=new T.Mesh(surface,wf(surfaceVert,surfaceFrag,{...fieldU(this._clock,this._day,this.medium),...this._waveU},{side:T.BackSide}));
  this.surface.name='Sea surface / seen from below';this.surface.frustumCulled=false;
  const bg=new T.BufferGeometry(),samples=new Float32Array(128*3);
  for(let i=0;i<samples.length;i++)samples[i]=whiteNoise(i+1)*(i%3===1?25:47);
  bg.setAttribute('position',new T.BufferAttribute(samples,3));
  this.bubbles=new T.Points(bg,wf(bubbleV,bubbleF,{uTime:this._clock,uEye:{value:V()},uViewport:{value:720},uLevel:{value:0}},{transparent:true,depthWrite:false}));
  this.bubbles.frustumCulled=false;this.bubbles.renderOrder=2;this.bubbles.name='Drifting plankton / bubbles';
  const viewport=new T.Vector2();this.bubbles.onBeforeRender=renderer=>{renderer.getDrawingBufferSize(viewport);this.bubbles.material.uniforms.uViewport.value=viewport.y;};
  this.world.add(this.bottom,this.surface,this.bubbles);
  this.wake=makeWake(this._day,this._waveU,this._clock);
  this._base=V();this._east=V();this._south=V();this._up=V();this._center=V();this._pt=V();this._eye=V();
  this._mat=new T.Matrix4();this._fwd=V();this._side=V();this._dir=V();this._stern=V();this._last=V();this._prev=V();
  this._records=Array.from({length:MARKS},()=>({pos:V(),fwd:V(),right:V(),birth:-1e6,speed:0,width:0,len:0}));
  this._idx=0;this._track=false;this._gx=NaN;this._gz=NaN;this._basis=false;this._active=false;
  this.stats={underwater:false,seabedRebuilds:0,wakeMarks:0,geometryHeightSamples:0};
 }
 _setOwnUnderwater(on){
  if(on===this.underwater)return;
  if(on)this._basis=false;
  this.world.visible=this.underwater=this.stats.underwater=on;
 }
 _patch(cameraWorld,origin){
  const up=this._up,E=this._east,S=this._south;
  if(!this._basis||this._base.distanceToSquared(cameraWorld)>1e8){
   up.copy(cameraWorld).normalize();this._base.copy(up).multiplyScalar(R);
   E.set(up.z,0,-up.x);if(E.lengthSq()<1e-12)E.set(0,0,1);E.normalize();S.crossVectors(E,up).normalize();
   this.world.quaternion.setFromRotationMatrix(this._mat.makeBasis(E,up,S));this._gx=this._gz=NaN;this._basis=true;
  }
  const delta=this._pt.copy(cameraWorld).sub(this._base),x=delta.dot(E),z=delta.dot(S);
  const gx=Math.round(x/(STEP*3))*STEP*3,gz=Math.round(z/(STEP*3))*STEP*3;
  this._center.copy(this._base).addScaledVector(E,gx).addScaledVector(S,gz);
  this.world.position.copy(this._center).sub(origin);
  // Tangent-plane height correction uses local ECEF, not millions of metres in float.
  const curve=-((gx*gx+gz*gz)/(2*R));this.surface.position.y=curve;this.surface.quaternion.setFromUnitVectors(Y,this._eye.set(gx/R,1,gz/R).normalize());
  this.bubbles.material.uniforms.uLevel.value=curve;
  this.bubbles.material.uniforms.uEye.value.set(x-gx,delta.dot(up),z-gz);
  if(gx===this._gx&&gz===this._gz)return;
  // Grid centres snap to whole STEP multiples; overlapping old/new vertices
  // have identical tangent-plane (px,pz), basis and base. Reuse their actual
  // Float32 heights (including spherical correction). New basis/teleport has
  // no valid overlap. The former path sampled ALL 1,089 vertices per shift.
  const dx=(gx-this._gx)/STEP,dz=(gz-this._gz)/STEP,n=ND+1;
  const overlap=Number.isInteger(dx)&&Number.isInteger(dz)&&Math.abs(dx)<n&&Math.abs(dz)<n;
  this._gx=gx;this._gz=gz;
  for(const obj of [this.bottom,this.surface])obj.material.uniforms.uPatch.value.set(gx,gz);
  const a=this.bottom.geometry.attributes.position;
  // A monotone traversal is memmove-safe for every retained vertex: its
  // source always sits at the same signed linear offset; no temporary cache.
  const stride=dz*n+dx,step=overlap&&stride<0?-1:1;
  let samples=0;
  for(let i=step<0?a.count-1:0;i>=0&&i<a.count;i+=step){
   if(overlap){
    const oldCol=i%n+dx,oldRow=Math.floor(i/n)+dz;
    if(oldCol>=0&&oldCol<n&&oldRow>=0&&oldRow<n){a.setY(i,a.getY(i+stride));continue;}
   }
   samples++;
   const ox=a.getX(i),oz=a.getZ(i),px=ox+gx,pz=oz+gz;
   this._pt.copy(this._base).addScaledVector(E,px).addScaledVector(S,pz).normalize();
   // Accurate tangent-plane intersection on the radius R-depth shell.
   const depth=oceanDepth(this._pt),r=R-depth;
   const sq=px*px+pz*pz;
   a.setY(i,-depth-sq/(r+Math.sqrt(Math.max(0,r*r-sq))));
  }
  a.needsUpdate=true;this.stats.seabedRebuilds++;this.stats.geometryHeightSamples+=samples;
 }
 _clearTrail(){this._track=false;this._idx=0;for(const r of this._records)r.birth=-1e6;this.wake.geometry.instanceCount=0;this.wake.visible=false;this.stats.wakeMarks=0;}
 _deposit(c,f,r,width,len,speed,birth){
  // Do not draw a broadened old stern trail onto a dry beach. Four oversized
  // footprint samples reuse the exact same shore classifier as the terrain.
  this._dir.copy(c).normalize();const open=1-seaIceCoverage(this._dir.y);
  if(open<.0001||landMask(this._dir)>=0)return;
  for(const sign of [-1,1]){
   if(landMask(this._dir.copy(c).addScaledVector(r,sign*(width+speed*.33*6)).normalize())>=0)return;
   if(landMask(this._dir.copy(c).addScaledVector(f,sign*len*1.3).normalize())>=0)return;
  }
  const k=this._records[this._idx++%MARKS];k.pos.copy(c).normalize().multiplyScalar(R);k.fwd.copy(f);k.right.copy(r);k.width=width;k.len=len;k.speed=speed;k.birth=birth;k.open=open;
 }
 _trail(s,origin,dt){
  const now=this._clock.value,fwd=this._fwd,right=this._side,dir=this._dir.copy(s.pos).normalize(),g=this.wake.geometry;
  const alt=s.pos.length()-R-(s.waveHeight||0);
  if(dt>0&&s.vel&&alt>-.84&&!(s.glideHeight>=1.45)&&!s.crashed){
   fwd.copy(s.vel).addScaledVector(dir,-s.vel.dot(dir));const speed=fwd.length();
   if(speed>.62){
    fwd.multiplyScalar(1/speed);right.crossVectors(fwd,dir).normalize();
    const id=s.profile?.id||s.id,yacht=id==='yacht',sub=id==='sub';
    const beam=s.profile?.wakeBeam??(yacht?2.38:sub?1.30:1.42),lag=s.profile?.wakeLag??(yacht?6.7:sub?2.4:3.7);
    const step=Math.max(.89,Math.min(3.9,speed*.165));
    const stern=this._stern.copy(s.pos).addScaledVector(fwd,-lag).normalize().multiplyScalar(R);
    if(this._track&&this._last.distanceToSquared(stern)>Math.max(10000,(speed*dt*6+30)**2))this._clearTrail();
    if(!this._track){this._track=true;this._last.copy(stern);this._deposit(stern,fwd,right,beam,step*1.1,speed,now);}
    else{const d=this._last.distanceTo(stern),n=Math.floor(d/step);
     if(n){this._prev.copy(this._last);
      for(let j=Math.max(1,n-6);j<=n;j++){let t=j*step/d;this._pt.lerpVectors(this._prev,stern,t);this._deposit(this._pt,fwd,right,beam,step*1.1,speed,now-dt*(1-t));}
      this._last.lerpVectors(this._prev,stern,n*step/d);}
    }
   }else this._track=false;
  }else if(s.crashed||alt<=-.84||s.glideHeight>=1.45)this._track=false;
  if(this.underwater){g.instanceCount=0;this.wake.visible=false;this.stats.wakeMarks=0;return;}
  let i=0;const b=g.attributes;
  for(const q of this._records){const age=now-q.birth;
   if(age<0||age>=6)continue;
   const strength=(q.open??1)*(.12+.72*sat((q.speed-.6)/11.5))*(1-sat((age-.6)/5.4))**1.4;
   if(strength<.01)continue;
   this._pt.copy(q.pos).sub(origin);
   b.mCenter.setXYZ(i,this._pt.x,this._pt.y,this._pt.z);b.mSide.setXYZ(i,q.right.x,q.right.y,q.right.z);
   b.mForward.setXYZ(i,q.fwd.x,q.fwd.y,q.fwd.z);b.mShape.setXYZW(i,q.width+.33*q.speed*age,q.len,strength,age);i++;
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
  this.hydrosphere.setVesselDisplay(env,state.pos,wu);
  this._day.value=sat((state.pos.dot(this.sun)/state.pos.length()+.12)/.39);
  this._setOwnUnderwater(submerged);
  if(submerged){
   const d=-h,light=(.39+.61*this._day.value)*Math.exp(-d/104);
   this.medium.setRGB(.005+.030*light,.019+.128*light,.028+.133*light);
   this.waterFog.color.copy(this.medium);this.waterFog.density=.010+Math.min(.012,d*.000105);
   this._patch(cameraWorld,origin);
  }
  this._trail(state,origin,receipt.dt);return this.stats;
 }
 reset(){this.#prepared=null;this.hydrosphere.clearVesselDisplay(this._waveU);this._setOwnUnderwater(false);this._clearTrail();this._clock.value=0;this._basis=false;this._active=false;this.scene.remove(this.world,this.wake);}
 dispose(){if(this.#disposed)return;this.#disposed=true;const failures=[],attempt=fn=>{try{fn();}catch(error){failures.push(error);}};
  attempt(()=>this.reset());attempt(()=>this.wake.material.uniforms.uFoam.value.dispose());
  for(const obj of [this.bottom,this.surface,this.bubbles,this.wake]){attempt(()=>obj.geometry.dispose());attempt(()=>obj.material.dispose());}
  attempt(()=>this.scene.remove(this.world,this.wake));if(failures.length)throw new AggregateError(failures,'MarineDisplay retirement failed');}

}
