// Sparse local sky sightings, all original procedural decoration. Absolute sites
// are Earth-fixed doubles. Geometry is metre-scale local; only its rebased
// anchor reaches the GPU. These are not vehicles and never enter physics.
import * as T from './vendor/three.module.min.js';
import { R, WORLD_SEED, COAST_SPAWN, WORLD_LANDMARKS, landMask } from './terrain.js';
const rad=Math.PI/180,clamp=x=>Math.max(0,Math.min(1,x));
function smooth(a,b,x){const n=clamp((x-a)/(b-a));return n*n*(3-2*n);}
function rnd(seed){let s=seed>>>0;return ()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296;};}
function anchor(lat,lon,h){
 const a=lat*rad,b=lon*rad,u=new T.Vector3(Math.cos(a)*Math.cos(b),Math.sin(a),-Math.cos(a)*Math.sin(b));
 const e=new T.Vector3(-Math.sin(b),0,-Math.cos(b)),south=new T.Vector3().crossVectors(e,u);
 return {u,e,south,p:u.clone().multiplyScalar(R+h),q:new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(e,u,south))};
}
function material(color,fragment,depthWrite=false){
 return new T.ShaderMaterial({side:T.DoubleSide,transparent:true,depthWrite,uniforms:{color:{value:new T.Color(color)},opacity:{value:0}},
 vertexShader:`#include <common>
#include <logdepthbuf_pars_vertex>
varying vec2 p;
void main(){p=uv;vec4 mv=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*mv;
#include <logdepthbuf_vertex>
}`,
 fragmentShader:`#include <common>
#include <logdepthbuf_pars_fragment>
uniform vec3 color;uniform float opacity;varying vec2 p;
void main(){
#include <logdepthbuf_fragment>
gl_FragColor=vec4(color,opacity*(${fragment}));
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`});
}
function makeMesh(n,indices,uv,mat,name){
 const g=new T.BufferGeometry(),pos=new T.BufferAttribute(new Float32Array(n*3),3).setUsage(T.DynamicDrawUsage);
 g.setAttribute('position',pos);g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(indices);
 const m=new T.Mesh(g,mat);m.name=name;m.visible=false;
 // The shader is transparent and double-sided; bypass Three's two-pass default.
 m.material.forceSinglePass=true;
 return m;
}
const NUM=7,SEG=12;
const gullParts=[0,.33,0,-.52,-.08,.13,0,-.37,-.02,-1.13,-.30,0,.47,-.03,.19,1.14,-.30,0,.29,-.19,.01];
export class AirLife{
 constructor(scene,seed=WORLD_SEED){
  this.scene=scene;this.seed=seed>>>0;this.sites=[];const r=rnd(this.seed^0x908db99a);
  const places=[COAST_SPAWN,...WORLD_LANDMARKS];
  // Only scenic coastal water has gulls: inspect real seeded shoreline once,
  // not per render/update. Dry/too-far-offshore sites never become bird sites.
  for(const p of places){
   const a=anchor(p.lat,p.lon,0);a.phase=r()*6.28;a.yaw=.55+r()*.80;
   a.birds=null;
   if(p===COAST_SPAWN||p.id==='strait'||p.id==='archipelago'){
    const base=a.p.clone(),v=new T.Vector3();outer:for(const d of [0,400,1000,2000,4000,7500])
     for(let j=0;j<(d?12:1);j++){
      v.copy(base).addScaledVector(a.e,Math.cos(j*Math.PI/6)*d).addScaledVector(a.south,Math.sin(j*Math.PI/6)*d).normalize();
      const c=landMask(v);if(c>=0||c<-.057)continue;
      const bird=anchor(Math.asin(v.y)/rad,Math.atan2(-v.z,v.x)/rad,38);
      a.birds=bird;break outer;
     }
   }
   this.sites.push(a);
  }
  const uv=[],idx=[];for(let i=0;i<NUM;i++){
   for(let j=0;j<7;j++)uv.push(0,0);
   const k=i*7;idx.push(k,k+1,k+2,k+2,k+1,k+3,k,k+2,k+4,k+4,k+5,k+6,k,k+4,k+6);
  }
  this.birds=makeMesh(NUM*7,idx,uv,material(0x39464c,'1.0'),'Coastal gull formation');
  this.birds.geometry.boundingSphere=new T.Sphere(new T.Vector3(),260);
  const su=[],si=[];for(let j=0;j<=SEG;j++){su.push(j/SEG,-1,j/SEG,1);if(j<SEG){let k=j*2;si.push(k,k+1,k+2,k+1,k+3,k+2);}}
  this.wisp=makeMesh(2*(SEG+1),si,su,material(0xf4ede4,'(1.-smoothstep(.10,1.,abs(p.y)))*smoothstep(0.,.18,p.x)*(1.-smoothstep(.65,1.,p.x))'),'Distant high condensation streak');
  this.wisp.geometry.boundingSphere=new T.Sphere(new T.Vector3(),4500);
  this.cam=new T.Vector3();this.centre=new T.Vector3();this.eye=new T.Vector3();this.sweep=new T.Vector3();this.offset=new T.Vector3();this.inv=new T.Quaternion();
  this.pattern=Array.from({length:NUM},(_,i)=>[r()*6.28,(r()-.5)*2, .85+.33*r()]);
  scene.add(this.birds,this.wisp);
 }
 update(cameraWorld,origin,sunDir,time,weather=null,underwater=false){
  this.birds.visible=this.wisp.visible=false;if(underwater)return;
  const alt=cameraWorld.length()-R;if(alt< -2||alt>19000)return;
  const visibility=weather?.visibility??140000,cover=weather?.cloudiness??0,precip=weather?.precipitation??0;
  const light=this.cam.copy(cameraWorld).normalize().dot(sunDir),day=smooth(-.07,.13,light);
  if(day<=.001||visibility<1300)return;
  if(alt<460){
   let site=null,d2=1050*1050;
   for(const a of this.sites){if(!a.birds)continue;const d=cameraWorld.distanceToSquared(a.birds.p);if(d<d2){site=a;d2=d;}}
   const alpha=.90*day*(1-smooth(230,460,alt))*(1-smooth(500,1050,Math.sqrt(d2)))*(1-smooth(.12,.65,precip))*smooth(1300,3900,visibility);
   if(site&&alpha>.005){
    const b=this.birds,h=site.birds;b.visible=true;b.position.copy(h.p).sub(origin);b.quaternion.copy(h.q);
    const arr=b.geometry.attributes.position.array,t=time*.071+site.phase,cs=Math.cos(t),sn=Math.sin(t);
    // A drifting bank, seven gulls on irregular alternating stations. True
    // depth/width produces a moving silhouette, rather than screen glyphs.
    for(let i=0;i<NUM;i++){const [phase,jitter,size]=this.pattern[i],lane=(i+1)>>1,side=i%2?1:-1;
     const x=cs*(102+side*lane*4.5)+sn*(lane*5+jitter)+18,z=sn*(86+side*lane*4.5)-cs*(lane*5+jitter)+92;
     const y=4*Math.sin(.25*t+phase)+1.1*Math.sin(t*2),flutter=Math.sin(time*3.65+phase)*.44;
     let k=i*21;for(let j=0;j<21;j+=3){const w=gullParts[j],l=gullParts[j+1],v=j===9||j===15?flutter:gullParts[j+2];
      arr[k++]=x+size*(cs*w-sn*l);arr[k++]=y+size*v;arr[k++]=z+size*(sn*w+cs*l);}
    }
    b.geometry.attributes.position.needsUpdate=true;b.material.uniforms.opacity.value=alpha;
   }
  }
  if(alt<1500)return;
  let site=null,d2=57000*57000;
  for(const a of this.sites){const d=cameraWorld.distanceToSquared(a.p);if(d<d2){site=a;d2=d;}}
  if(!site)return;
  const a=site,w=this.wisp;
  // A site-specific high-altitude corridor, not a camera-relative sky overlay.
  const t=time*.0029+a.phase;this.centre.copy(a.p).addScaledVector(a.u,10180+390*Math.sin(a.phase))
   .addScaledVector(a.e,4300+6200*Math.sin(t)).addScaledVector(a.south,5200+2400*Math.cos(t));
  const dist=this.centre.distanceTo(cameraWorld);
  const fade=day*smooth(1500,4300,alt)*(1-smooth(14500,19000,alt))*(1-smooth(26000,46000,dist))*smooth(2200,9500,dist)
   *(1-smooth(.23,.89,cover))*(1-smooth(.06,.45,precip))*smooth(7000,35000,visibility);
  if(fade<.005)return;
  w.visible=true;w.position.copy(this.centre).sub(origin);w.quaternion.copy(a.q);
  const dx=Math.cos(a.yaw),dz=Math.sin(a.yaw);
  this.eye.copy(cameraWorld).sub(this.centre).applyQuaternion(this.inv.copy(a.q).invert()).normalize();
  this.sweep.set(dx,0,dz);
  this.offset.crossVectors(this.sweep,this.eye);
  if(this.offset.lengthSq()<.00001){w.visible=false;return;}this.offset.normalize();
  const arr=w.geometry.attributes.position.array;
  for(let i=0;i<=SEG;i++){
   const s=i/SEG,dist=(s-.5)*6500,spread=7+27*s,bend=68*s*s+8*Math.sin(s*8+a.phase)*s;
   for(let j=0;j<2;j++){const k=(i*2+j)*3,h=(j?1:-1)*spread;
    arr[k]=dx*dist-dz*bend+this.offset.x*h;arr[k+1]=s*s*23+this.offset.y*h;arr[k+2]=dz*dist+dx*bend+this.offset.z*h;
   }
  }
  w.geometry.attributes.position.needsUpdate=true;w.material.uniforms.opacity.value=fade*.54;
 }
 dispose(){
  if(this._displayDisposed)return;this._displayDisposed=true;
  const failures=[],attempt=fn=>{try{fn();}catch(error){failures.push(error);}};
  for(const m of [this.birds,this.wisp]){attempt(()=>this.scene.remove(m));attempt(()=>m.geometry.dispose());attempt(()=>m.material.dispose());}
  if(failures.length)throw new AggregateError(failures,'AirLife display cleanup failed');
 }
}
