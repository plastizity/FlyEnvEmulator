// Camera-relative scenery on the same triangles as the submersible's
// depth field. Positions are local metres, +Y towards the water surface.
import * as T from './vendor/three.module.min.js';

import {waterLightGLSL} from './water-optics.js';
import {ViewFrustum} from './view-frustum.js';
import {R} from './terrain.js';

const reefVS=`
#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec3 anchor,ground;
attribute vec4 growth;
attribute vec3 pigment;
uniform float uTime;
uniform vec2 uPatch;
uniform vec3 uObserver;
varying vec3 vP,vN,vPaint;
varying vec2 vBed;
varying float vRange,vAO;
void main(){
 vec3 up=normalize(mix(vec3(0,1,0),ground,.65));
 vec3 az=vec3(cos(growth.y),0.,sin(growth.y));
 vec3 across=normalize(cross(az,up));mat3 basis=mat3(cross(up,across),up,across);
 vec3 local=position,n=normal;
 #ifdef FRONDS
 local.xz+=vec2(.15,.07)*max(local.y,0.)*sin(uTime*1.21+dot(anchor.xz+uPatch,vec2(.9,.7))+local.y);
 #endif
 #ifdef ROCK
 // Break up parallel bedding planes with per-boulder shear and erosion.
 vec3 scale=vec3(.73+.37*growth.z,.78+.36*growth.z,1.09-.31*growth.z);
 float shear=(growth.z-.5)*.56;
 local=local*scale+vec3(local.y*shear,0.,0.);
 // Inverse transpose of the stretch and shear above.
 n.xz/=scale.xz;
 n.y=(n.y-shear*n.x)/scale.y;
 #endif
 float d=length(anchor-uObserver);
 float fade=1.-smoothstep(.68*growth.w,growth.w,d);
 vP=anchor+basis*local*growth.x*fade;
 vBed=vP.xz+uPatch;
 vN=basis*n;
 vAO=.58+.47*smoothstep(-.05,.54,local.y);
 vPaint=pigment*mix(vec3(.55,.73,1.15),vec3(1.38,1.18,.54),growth.z);
 #ifdef CORAL
 // Group a few colour morphs within a colony, light calcified margins.
 vPaint*=mix(vec3(1.22,.55,1.05),vec3(1.08,.98,.90),smoothstep(.24,.47,growth.z));
 vPaint=mix(vPaint,vec3(1.14,.94,.65),.46*smoothstep(.65,1.21,pigment.r));
 #endif
 vec4 mv=modelViewMatrix*vec4(vP,1.);
 vRange=length(mv.xyz);
 gl_Position=projectionMatrix*mv;
 #include <logdepthbuf_vertex>
}`;
const reefFS=`
#include <common>
#include <logdepthbuf_pars_fragment>
varying vec3 vP,vN,vPaint;
varying vec2 vBed;
varying float vRange,vAO;
uniform sampler2D uRubble;
`+waterLightGLSL+`
void main(){
 #include <logdepthbuf_fragment>
 vec3 n=normalize(vN);
 if(!gl_FrontFacing)n=-n;
 vec2 p=vBed+vP.y*vec2(.6,.3);
 vec4 pores=texture2D(uRubble,p*1.13);
 float fine=1.-smoothstep(.018,.11,length(fwidth(p)));
 vec3 paint=vPaint*(.68+.54*stoneNoise(p*2.34)+fine*(pores.b-.56)*.92);
 #ifdef ROCK
 vec4 flakes=texture2D(uRubble,p*.249+.046*pores.rg);
 paint*=.56+.38*flakes.a+.53*(flakes.b-.5);
 paint*=mix(vec3(.73,.92,.91),vec3(1.53,.64,.72),smoothstep(.37,.85,pores.b));
 n=normalize(n+vec3(flakes.r-.5,.23*(pores.a-.5),flakes.g-.5)*.66);
 #else
 paint*=1.+(.53*pores.a-.31)*fine;
 #endif
 #ifdef CORAL
 paint*=vec3(1.64,.69,.78);
 #endif
 #ifdef MASSIVE
 float maze=stoneNoise(p*7.3+.41*sin(p.yx*15.));
 float seam=sin(maze*21.+6.*p.y);
 paint*=1.+.37*seam*fine;
 n=normalize(n+.46*vec3(pores.x-.5,0.,pores.y-.5)*fine);
 #endif
 gl_FragColor=vec4(waterLighting(vP,vBed,n,paint,vAO),1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 gl_FragColor.rgb=waterTransmission(gl_FragColor.rgb,vP,vRange);
}`;

// Stable integer mixing keeps neighboring cells distinct, even across
// negative patch coordinates. No per-frame random calls or texture files.
function random(n){
 n=Math.imul(n^(n>>>16),0x7feb352d);
 n=Math.imul(n^(n>>>15),0x846ca68b);
 return ((n^(n>>>16))>>>0)/4294967296;
}
const tau=2*Math.PI;
// Tileable carbonate rubble, from centimetre-size chips to eroded seams.
// Bake once on first immersion. RG are local slopes, B is the mineral
// colour and A is the distance from the dark joints. Mips average both
// gradients towards neutral as fragments shrink in the distance.
function rubbleMap(){
 const cells=16,n=256,mask=n-1,wrap=cells-1;
 const map=new Uint8Array(n*n*4),height=new Float32Array(n*n);
 const points=[];
 for(let i=0;i<cells*cells;i++){
  points.push({x:.1+.8*random(i+1),z:.1+.8*random(i+1011),tone:random(i+2153)});
 }
 for(let z=0;z<n;z++)for(let x=0;x<n;x++){
  const k=x+n*z;
  const a=x*cells/n+.13*Math.sin(z*(tau*11/n))+.075*Math.cos((x-2*z)*(tau*7/n));
  const b=z*cells/n+.17*Math.sin(x*(tau*9/n))+.048*Math.cos((2*x+z)*(tau*5/n));
  const ix=Math.floor(a),iz=Math.floor(b);
  let d=9,next=9,tone=0;
  for(let j=iz-1;j<=iz+1;j++)for(let i=ix-1;i<=ix+1;i++){
   const cell=points[(i&wrap)+(j&wrap)*cells];
   const dx=a-i-cell.x,dz=b-j-cell.z,r=dx*dx+dz*dz;
   if(r<d){next=d;d=r;tone=cell.tone;}
   else if(r<next)next=r;
  }
  const grain=random(k+9320)-.5;
  const core=Math.min(1,3.6*(next-d));
  height[k]=core*(.36+.64*tone)+.24*grain;
  map[k*4+2]=Math.max(0,Math.min(255,55+105*tone+65*core+81*grain));
  map[k*4+3]=core*255;
 }
 const encode=x=>127.5+127.5*Math.max(-1,Math.min(1,1.68*x));
 for(let z=0;z<n;z++)for(let x=0;x<n;x++){
  const k=x+n*z;
  map[k*4]=encode(height[((x-1)&mask)+n*z]-height[((x+1)&mask)+n*z]);
  map[k*4+1]=encode(height[x+n*((z-1)&mask)]-height[x+n*((z+1)&mask)]);
 }
 const texture=new T.DataTexture(map,n,n);
 texture.wrapS=texture.wrapT=T.RepeatWrapping;
 texture.magFilter=T.LinearFilter;texture.minFilter=T.LinearMipmapLinearFilter;
 texture.generateMipmaps=texture.needsUpdate=true;
 texture.name='Reef / limestone fragments';return texture;
}

function colony(kind){
 const g=new T.InstancedBufferGeometry(),p=[],index=[],color=[];
 function add(x,y,z,c,l=1){
  p.push(x,y,z);color.push(c[0]*l,c[1]*l,c[2]*l);
 }
 function join(start,n){
  for(let i=0;i<n;i++){
   const a=start+i,b=start+(i+1)%n;
   index.push(a,a+n,b,b,a+n,b+n);
  }
 }
 // Piecewise radial loft. An inward final ring makes the mouth of a sponge,
 // or a lighter rounded growth margin on a plating colony.
 function rings(cx,cy,cz,rows,n,c,s,stretch=1,wave=.14){
  const start=p.length/3;
  for(let j=0;j<rows.length;j++){
   const [r,h,l]=rows[j];
   for(let i=0;i<n;i++){
    const a=tau*i/n,wrinkle=.61*Math.sin(3*a+s)+.39*Math.cos(5*a-2*s);
    const radius=r*(1+wave*wrinkle);
    add(cx+radius*Math.cos(a),cy+h+wave*r*(.73*wrinkle+.7*Math.sin(a+s)),
        cz+stretch*radius*Math.sin(a),c,l*(1+.10*wrinkle));
   }
   if(j)join(start+(j-1)*n,n);
  }
 }
 function finger(a,b,r,tip,c){
  const ray=b.clone().sub(a).normalize();
  const ex=new T.Vector3(ray.y,-ray.x,0).normalize();
  const ez=ex.clone().cross(ray),n=5,start=p.length/3;
  for(const [centre,width,brightness] of [[a,r,.79],[b,tip,1.17],[b.clone().addScaledVector(ray,tip),tip*.10,1.74]]){
   for(let i=0;i<n;i++){
    const v=centre.clone().addScaledVector(ex,width*Math.cos(tau*i/n)).addScaledVector(ez,width*Math.sin(tau*i/n));
    add(v.x,v.y,v.z,c,brightness);
   }
  }
  join(start,n);join(start+n,n);
 }
 if(kind==='antler'){
  const c=[.74,.29,.131],zero=new T.Vector3(0,-.09,0);
  const crown=new T.Vector3(.03,.23,-.02);
  finger(zero,crown,.139,.088,c);
  for(let k=0;k<7;k++){
   const a=2.399963*k,r=.27+.23*random(143+k);
   const elbow=new T.Vector3(r*Math.cos(a),.24+random(k+83)*.29,r*Math.sin(a));
   finger(crown,elbow,.071,.047,c);
   for(let j=0;j<3;j++){
    const w=a+(j-1)*1.32,d=j===1?.19:.103;
    const to=elbow.clone().add(new T.Vector3(d*Math.cos(w),.18+.29*random(144+k*3+j),d*Math.sin(w)));
    finger(elbow,to,.053,.023,j===1?[.9,.405,.19]:c);
   }
  }
 }else if(kind==='plate'){
  // Plates attach to a common holdfast rather than hanging over a slope.
  const root=new T.Vector3(0,-.15,0);
  for(let i=0;i<5;i++){
   const a=2.399963*i,r=.50-.043*i;
   finger(root,new T.Vector3(.32*Math.cos(a),.113*i,.32*Math.sin(a)),.086,.083,[.33,.135,.08]);
   rings(.32*Math.cos(a),.113*i,.32*Math.sin(a),
    [[.08,-.19,.38],[.49*r,.014,.55],[r,.074,1.24],[r*.97,.106,1.72],[.72*r,.072,.97],[.003,.058,.68]],
    13,i%2?[.64,.243,.09]:[.53,.201,.137],a,.77,.18);
  }
 }else if(kind==='sponge'){
  for(let i=0;i<6;i++){
   const a=i*2.399963,w=.084+.052*random(5+i),h=.37+.56*random(i+114);
   rings(.244*Math.cos(a),0,.244*Math.sin(a),
    [[w*.7,-.21,.46],[w*1.12,.15,.84],[w,h*.91,1],[w*1.13,h,1.71],
      [w*.73,h*1.01,.98],[w*.43,h*.64,.17],[.002,h*.60,.05]],8,[.615,.202,.24],a);
  }
 }else if(kind==='grass'){
  for(let i=0;i<14;i++){
   const a=i*2.399963,r=.37*random(i+279),h=.43+.55*random(132+i),c=[.135,.31,.112];
   for(let j=0;j<4;j++){
    const k=p.length/3,t=j/3,d=r+.34*t*t,w=.048*(1-.88*t);
    for(const sign of [-1,1]){
     add(d*Math.cos(a)+sign*w*Math.sin(a),h*t-.13,d*Math.sin(a)-sign*w*Math.cos(a),c,.56+t);
    }
    if(j)index.push(k-2,k-1,k,k,k-1,k+1);
   }
  }
 }else if(kind==='brain'){
  rings(0,0,0,[[.45,-.18,.57],[.62,.125,.8],[.61,.33,1],[.48,.56,1.1],[.32,.68,1.16],[.004,.73,1.18]],
   15,[.61,.445,.173],1.9,.93,.118);
 }else{
  rings(0,0,0,[[.74,-.62,.43],[1,-.126,.65],[.94,.084,.9],[.74,.285,1.13],
   [.43,.327,.94],[.004,.351,1]],11,[.206,.227,.176],2.76,.73,.236);
 }
 g.setAttribute('position',new T.Float32BufferAttribute(p,3));
 g.setAttribute('pigment',new T.Float32BufferAttribute(color,3));
 g.setIndex(index);g.computeVertexNormals();
 return g;
}

// In metres from the eye, independent of the patch centre. Keep an outer
// ring large enough for all possible positions before the next grid snap.
const kinds={rock:54,antler:32,plate:33,brain:35,sponge:27,grass:24};
const shadowSize=384,texels=2;
export class ReefDisplay{
 constructor(parent,uniforms,step){
  this.parent=parent;this.uniforms=uniforms;this.step=step;
  this.offsets=[];this.batches={};this.counts={};
  // Six cells per grid snap, plus the maximum root jitter inside a cell.
  this.margin=3.5*Math.SQRT2*step;
  this.frame=new ViewFrustum();this.planes=this.frame.planes.map(p=>p.clone());
  this.eye=new T.Vector3();this.fresh=false;
  this.rubble={value:null};
  this.shadow=new T.DataTexture(new Uint8Array(shadowSize**2),shadowSize,shadowSize,T.RedFormat);
  this.shadow.magFilter=this.shadow.minFilter=T.LinearFilter;
  this.shadow.name='Reef / local contact occlusion';
 }
 init(){
  this.rubble.value=rubbleMap();
  const radius=Math.max(...Object.values(kinds))+this.margin;
  const steps=Math.ceil(radius/this.step);
  for(let x=-steps;x<steps;x++)for(let z=-steps;z<steps;z++){
   const d=this.step*Math.hypot(x+.5,z+.5);
   if(d<radius)this.offsets.push({x,z,d});
  }
  for(const [kind,radius] of Object.entries(kinds)){
   // At most one root per cell. Fixed capacity cannot truncate a dense
   // colony or change which of its neighbours survive when moving.
   const limit=this.offsets.filter(o=>o.d<radius+this.margin).length;
   const g=colony(kind),buffer=new T.InstancedInterleavedBuffer(new Float32Array(limit*10),10,1).setUsage(T.DynamicDrawUsage);
   g.setAttribute('anchor',new T.InterleavedBufferAttribute(buffer,3,0));
   g.setAttribute('ground',new T.InterleavedBufferAttribute(buffer,3,3));
   g.setAttribute('growth',new T.InterleavedBufferAttribute(buffer,4,6));
   const m=new T.ShaderMaterial({uniforms:{...this.uniforms,uRubble:this.rubble},side:T.DoubleSide,vertexShader:reefVS,fragmentShader:reefFS,
    defines:kind==='brain'?{MASSIVE:1,CORAL:1}:kind==='grass'?{FRONDS:1}:kind==='rock'?{ROCK:1}:{CORAL:1}});
   const mesh=new T.Mesh(g,m);mesh.name=m.name='Seabed / '+kind;
   mesh.frustumCulled=false;mesh.visible=false;this.parent.add(mesh);
   this.batches[kind]={mesh,buffer,rows:new Float32Array(limit*10),radius,count:0};
  }
 }
 // Soft shadows live on the curved bed, avoiding hovering flat decals.
 shade(x,z,size,weight){
  const data=this.shadow.image.data;
  const s=size*texels,xc=x*texels+shadowSize*.5-.5,yc=z*texels+shadowSize*.5-.5;
  for(let y=Math.ceil(yc-s);y<=yc+s;y++)for(let i=Math.ceil(xc-s);i<=xc+s;i++){
   const d=((i-xc)**2+(y-yc)**2)/(s*s);
   if(d<1){const k=y*shadowSize+i;data[k]=Math.max(data[k],Math.round(weight*(1-d)**2));}
  }
 }
 rebuild(geometry,gx,gz,seed,low){
  if(!this.offsets.length)this.init();
  const pos=geometry.attributes.position,field=geometry.attributes.substrate;
  const n=Math.round(Math.sqrt(pos.count)),mid=((n-1)>>1)*(n+1);
  const A=new T.Vector3(),B=A.clone(),C=A.clone(),N=A.clone();
  const step=this.step,range=low?.81:1;
  this.shadow.image.data.fill(0);
  for(const batch of Object.values(this.batches))batch.count=0;
  for(const {x,z,d} of this.offsets){
   const hash=Math.imul(x+gx/step,0x3de29b3d)^Math.imul(z+gz/step,0x1f123bb5)^seed;
   if(low&&random(hash+8)>.67)continue;
   const i=mid+x+n*z;
   let u=.08+.84*random(hash),v=.08+.84*random(hash+1);
   const flip=u+v>1;
   const a=flip?i+n+1:i,b=flip?i+n:i+1,c=flip?i+1:i+n;
   if(flip){u=1-u;v=1-v;}
   const rock=field.getX(a)*(1-u-v)+field.getX(b)*u+field.getX(c)*v;
   const reef=field.getY(a)*(1-u-v)+field.getY(b)*u+field.getY(c)*v;
   const fx=gx+step*(x+(flip?1-u:u)),fz=gz+step*(z+(flip?1-v:v));
   const depth=-(pos.getY(a)*(1-u-v)+pos.getY(b)*u+pos.getY(c)*v)-(fx*fx+fz*fz)/(2*R);
   if(depth<3||depth>132)continue;
   const choice=random(hash+3);
   let kind,size;
   const r=random(hash+5);
   if(choice<.69*reef){
    const species=random(hash+2);
    kind=species<.31?'antler':species<.69?'plate':'brain';size=.62+1.04*r;
   }else if(choice<.69*reef+.21*rock&&depth<96){
    kind='sponge';size=.49+.84*r;
   }else if(choice>.93-.22*rock){
    kind='rock';size=.47+(1.05+1.79*rock)*r;
   }else if(depth<37&&rock<.48&&random(hash+2)<.53){
    kind='grass';size=.41+.70*r;
   }else continue;
   const batch=this.batches[kind];
   const radius=range*batch.radius;
   if(d>=radius+this.margin)continue;
   A.fromBufferAttribute(pos,a);B.fromBufferAttribute(pos,b).sub(A);C.fromBufferAttribute(pos,c).sub(A);
   N.crossVectors(B,C).normalize().negate();
   if(N.y<.64)continue;
   // Same diagonal and weights as the depth mesh. Never root on the old
   // patch, the undisplaced tangent plane or a sample of the waterline.
   A.addScaledVector(B,u).addScaledVector(C,v);
   // A large rock leaning with the local slope can still overhang the
   // opposite face of a ridge. Limit the footprint by the downhill grade
   // relative to the same tilted basis as the vertex shader. Reuse the
   // surrounding height samples instead of doing new bathymetry queries.
   if(kind==='rock'&&size>.84){
    let drop=0;
    const tilt=.65/(.35+.65*N.y);
    for(let dz=-1;dz<=2;dz++)for(let dx=-1;dx<=2;dx++){
     const k=i+dz*n+dx,ex=pos.getX(k)-A.x,ez=pos.getZ(k)-A.z;
     const dy=A.y-tilt*(N.x*ex+N.z*ez)-pos.getY(k);
     if(dy>0)drop=Math.max(drop,dy/Math.sqrt(Math.max(.25,ex*ex+ez*ez)));
    }
    size=Math.min(size,1.87/(.61+1.15*drop));
   }
   const j=batch.count++*10,dst=batch.rows;
   A.toArray(dst,j);N.toArray(dst,j+3);dst[j+9]=radius;
   dst[j+6]=size;dst[j+7]=tau*random(hash+6);dst[j+8]=random(hash+7);
  }
  let total=0;
  for(const [kind,b] of Object.entries(this.batches)){
   const data=b.rows;
   const strength=kind==='grass'?95:kind==='rock'?186:163;
   for(let i=0;i<b.count*10;i+=10){
    this.shade(data[i],data[i+2],(data[i+6]+.57)*(kind==='rock'?1.2:.88),strength);
   }
   this.counts[kind]=b.count;total+=b.count;
  }
  this.shadow.needsUpdate=true;this.fresh=false;
  return total;
 }
 // Keep the full deterministic patch for shade and anchoring. Upload a
 // separate, conservative prefix for this view, including travel, turn
 // and plant sway. A missing projection falls back to the whole patch.
 show(view,orientation){
  const clip=this.frame.set(view,orientation),planes=this.frame.planes;
  const eye=this.uniforms.uObserver.value,travel=1.5,turn=.045;
  if(this.fresh&&this.clipped===clip&&(!clip||this.eye.distanceToSquared(eye)<travel**2&&
    planes.every((p,i)=>p.distanceToSquared(this.planes[i])<turn**2)))return this.drawn;
  this.eye.copy(eye);this.fresh=true;this.clipped=clip;
  if(clip)for(let i=0;i<4;i++)this.planes[i].copy(planes[i]);
  let drawn=0;
  for(const {mesh,rows,buffer,count} of Object.values(this.batches)){
   const dst=buffer.array;let n=0,changed=false;
   for(let k=0;k<count*10;k+=10){
    if(clip){
     const x=rows[k]-eye.x,y=rows[k+1]-eye.y,z=rows[k+2]-eye.z;
     const d2=x*x+y*y+z*z;
     if(d2>(rows[k+9]+travel)**2)continue;
     const guard=travel+turn*Math.sqrt(d2)+rows[k+6]*1.68;
     let outside=false;
     for(let i=0;i<4;i++){
      const p=planes[i];
      if(p.x*x+p.y*y+p.z*z< -guard){outside=true;break;}
     }
     if(outside)continue;
    }
    for(let j=0;j<10;j++){
     const v=rows[k+j];
     if(dst[n]!==v){dst[n]=v;changed=true;}
     n++;
    }
   }
   if(n&&(changed||n>mesh.geometry.instanceCount*10)){
    buffer.clearUpdateRanges();buffer.addUpdateRange(0,n);buffer.needsUpdate=true;
   }
   mesh.visible=n>0;mesh.geometry.instanceCount=n/10;drawn+=n/10;
  }
  return this.drawn=drawn;
 }
 dispose(){
  for(const {mesh} of Object.values(this.batches)){
   mesh.removeFromParent();mesh.geometry.dispose();mesh.material.dispose();
  }
  this.rubble.value?.dispose();this.rubble.value=null;
  this.shadow.dispose();this.offsets.length=0;this.batches={};
 }
}
