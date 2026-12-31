// MERIDIAN · local, meteorology-anchored cloud volumes. World scale is metres.
// A few convex proxies sample a genuine small 3D density field, never a full-screen
// march. Mid/upper sheets remain the independent planet-scale representation.
import * as T from './vendor/three.module.min.js';
import {stormPenumbra} from './cloud-column.js';
import {CLOUD_INVERSION_GLSL,createCloudBillows} from './cloud-optics.js';
import {PLANET_LIGHT_GLSL,lunarDirectionAtTime} from './natural-light.js';
import {CLOUD_TYPES,CLOUD_SPECIES,CLOUD_FEATURES,cloudGenusForConvective} from './cloud-taxonomy.js';
import {NX,NY,NZ,COLS,ROWS,TW,TH,HUMILIS,atlasIndex,bakeCloudAtlas} from './cloud-atlas.js';
const R=6371000, TAU=Math.PI*2, GRID=46000, FAIR_GRID=14200, CANDIDATE_LIMIT=66000;
const V=()=>new T.Vector3(), sat=x=>Math.max(0,Math.min(1,x));
const sm=(a,b,x)=>{x=sat((x-a)/(b-a));return x*x*(3-2*x);};
const lerp=(a,b,t)=>a+(b-a)*t;
const mix32=n=>{n^=n>>>16;n=Math.imul(n,0x7feb352d);n^=n>>>15;n=Math.imul(n,0x846ca68b);return (n^(n>>>16))>>>0;};
const rng=n=>()=>mix32(n=(n+0x9e3779b9)>>>0)/4294967296;
const QUAL=Object.freeze({economy:[2,2,44000],balanced:[4,3,52000],low:[2,4,46000],medium:[5,8,56000],high:[8,12,64000]});
const boundSeed=(x,y,z,seed)=>mix32(Math.imul(x,0x9e3779b1)^Math.imul(y,0x85ebca6b)^Math.imul(z,0xc2b2ae35)^seed);

const FAMILIES=[CLOUD_SPECIES.CuHumilis.name,CLOUD_SPECIES.CuMediocris.name,CLOUD_SPECIES.CuCongestus.name,'cumulonimbus'];
function volumeAtlas(result){
 const data=result?.data??null,shapes=result?.shapes;
 const texture=new T.DataTexture(data,TW,TH,T.RGBAFormat);texture.minFilter=texture.magFilter=T.LinearFilter;
 texture.wrapS=texture.wrapT=T.ClampToEdgeWrapping;texture.generateMipmaps=false;texture.needsUpdate=true;
 texture.name='Procedural density + light accessibility · Cu, Cb, seven detached humilis and independently sculpted congestus';texture.userData.shapes=shapes;texture.userData.layout=Object.freeze({nx:NX,ny:NY,nz:NZ,columns:COLS,rows:ROWS,families:4});return texture;
}
// Repack the generated atlas once. Trilinear sampling then runs in the
// WebGL2 texture unit, including along the old atlas' slice boundaries.
// The CPU sampler still uses its original 2D layout for passage queries.
function repackVolume(src){
 const bytes=new Uint8Array(src.length);
 for(let k=0;k<4;k++)for(let z=0;z<NZ;z++)for(let y=0;y<NY;y++){
   const i=atlasIndex(k,0,y,z);
   bytes.set(src.subarray(i,i+4*NX),((k*NZ+z)*NY+y)*4*NX);
 }
 return bytes;
}
function nativeVolumeTexture(atlas){
 const bytes=atlas.image.data?repackVolume(atlas.image.data):null;
 const tex=new T.Data3DTexture(bytes,NX,NY,NZ*4);
 tex.name='Convective clouds / trilinear density and sky access';
 tex.format=T.RGBAFormat;tex.minFilter=tex.magFilter=T.LinearFilter;
 tex.generateMipmaps=false;tex.unpackAlignment=1;tex.needsUpdate=true;
 return tex;
}
// Coarse Chebyshev distance to any nonzero red sample. A block contains
// 2×2×2 texels of a single template. The linear array neighbours include
// wraps at row/plane/template edges, which can only shorten the distance.
function clearanceMap(src){
 const nx=NX/2,ny=NY/2,nz=NZ/2,plane=nx*ny;
 const data=new Uint8Array(4*plane*nz).fill(255),queue=new Int32Array(data.length);
 let count=0;
 for(let z=0;z<4*NZ;z++)for(let y=0;y<NY;y++){
   const row=(z>>1)*plane+(y>>1)*nx;
   let i=(z*NY+y)*NX*4;
   for(let x=0;x<NX;x++,i+=4){
     if(!src[i])continue;
     const j=row+(x>>1);
     if(data[j]){data[j]=0;queue[count++]=j;}
   }
 }
 // Multi-source breadth-first search, one 26-neighbour step per shell.
 const offsets=[];
 for(let z=-1;z<=1;z++)for(let y=-1;y<=1;y++)for(let x=-1;x<=1;x++)
   if(x||y||z)offsets.push(x+y*nx+z*plane);
 for(let i=0;i<count;i++){
   const j=queue[i],next=data[j]+1;
   for(let k=0;k<offsets.length;k++){
     const v=j+offsets[k];
     if(data[v]===255){data[v]=next;queue[count++]=v;}
   }
 }
 return data;
}
function nativeClearanceTexture(src){
 const tex=new T.Data3DTexture(src?clearanceMap(src):null,NX/2,NY/2,2*NZ);
 tex.name='Convective clouds / minimum clear distance';
 tex.format=T.RedFormat;tex.minFilter=tex.magFilter=T.NearestFilter;
 tex.generateMipmaps=false;tex.unpackAlignment=1;tex.needsUpdate=true;
 return tex;
}
function density3(tex,k,x,y,z){if(x<=0||x>=1||y<=0||y>=1||z<=0||z>=1)return 0;
 x*=NX-1;y*=NY-1;z*=NZ-1;const ix=x|0,iy=y|0,iz=z|0,F=x-ix,G=y-iy,H=z-iz,d=tex.image.data;
 let out=0;for(let j=0;j<2;j++)for(let l=0;l<2;l++){const i=atlasIndex(k,ix,iy+j,iz+l);out+=lerp(d[i],d[i+4],F)*(j?G:1-G)*(l?H:1-H);}
 return out/255;
}
function opticalMamma(x,y,z){const a=x*11.8+2.1*z,b=z*13.2+.39*Math.sin(15*x),i=Math.floor(a),j=Math.floor(b);
 const h=((i*17+j*31)*.137)%1,H=h<0?h+1:h,px=a-i-.5+.084*(H-.5),pz=b-j-.5+.084*((H*7.3)%1-.5);
 const d=Math.max(0,1-4.13*(px*px+pz*pz)),u=(x-.674)/.27,v=(z-.464)/.225;
 return d**1.4*(.72+.28*H)*(1-sm(.49,1,u*u+v*v))*sm(.45,.64,y)*(1-sm(.696,.765,y));}
function opticalCap(x,y,z){const a=(x-.397)/.231,b=(z-.465)/.171,r=a*a+b*b,c=.946-.146*r+.006*Math.sin(12*z+4*x);return .54*(1-sm(.46,1.08,r))*(1-sm(.014,.044,Math.abs(y-c)));}
function opticalLens(x,y,z){let a=(x-.5)/.473,b=(z-.5)/.300,r=a*a+b*b,c=.45-.088*r+.013*Math.sin(5*z);const main=1-sm(.45,1,r+((y-c)/.119)**2);
 a=(x-.53)/.317;b=(z-.49)/.231;r=a*a+b*b;c=.642-.061*r;return .84*Math.max(main,.80*(1-sm(.45,1,r+((y-c)/.058)**2)));}
const VERT=`
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec3 vBox;varying float vExitZ;
void main(){vBox=position+vec3(.5);vec4 mv=modelViewMatrix*vec4(position,1.);
 vExitZ=-mv.z;gl_Position=projectionMatrix*mv;
 #include <logdepthbuf_vertex>
}`;
const FRAG=`
#include <common>
#include <logdepthbuf_pars_fragment>
varying vec3 vBox;varying float vExitZ;
${PLANET_LIGHT_GLSL}
${CLOUD_INVERSION_GLSL}
uniform float uProxyMSL,uAerialEyeMSL;uniform vec4 uMorph,uMoonLocal;uniform vec2 uAc;
uniform vec3 uGroundReturn;
uniform mat3 uGroundLocal;
uniform vec3 uEye,uDims,uSunLocal;uniform vec2 uShear;uniform vec2 uLean;uniform sampler2D uVolume;
uniform sampler2D uFineField;uniform float uErode;
uniform float uKind,uTemplate,uShallow,uOpacity,uSteps,uMistGain,uStormCover;
uniform vec4 uMistHead,uMistMid,uMistEnd,uEvolution;
// Artistic, transient clear-air pocket. Coordinates are already eye-relative
// in metres in this cloud's basis, so no subtraction of planetary GPU floats.
// Return its analytic ray interval and the cross-ray falloff. A thin local
// pocket must not disappear between two kilometre-scale optical samples.
vec3 mistInterval(vec3 ray,vec4 a,vec4 b){
 float r=max(.25,.5*(a.w+b.w)),h=.5*length(a.xyz-b.xyz)+r;
 vec3 dv=b.xyz-a.xyz,ax=dv/max(.001,length(dv)),oc=-(a.xyz+b.xyz)*.5;
 // Scale the ray and offset into a unit-sphere frame for this ellipsoid.
 vec3 v=ray/r+ax*dot(ray,ax)*(1./h-1./r),o=oc/r+ax*dot(oc,ax)*(1./h-1./r);
 float vv=max(1e-9,dot(v,v)),at=-dot(o,v)/vv;
 vec3 c=o+at*v;float d=dot(c,c);if(d>=1.)return vec3(0.);
 float halfWidth=sqrt((1.-d)/vv);return vec3(at-halfWidth,at+halfWidth,(1.-d)*(1.-d));
}
// Integrated compact, parabolic density falloff over this portion of the ray.
// The outside is exactly unchanged; the rim tends continuously to zero.
float clearLength(vec3 q,float lo,float hi){float a=max(lo,q.x),b=min(hi,q.y);if(b<=a)return 0.;
 float c=.5*(q.x+q.y),hw=max(.01,.5*(q.y-q.x)),x=(a-c)/hw,y=(b-c)/hw;
 return max(0.,q.z*((b-a)-hw*(y*y*y-x*x*x)/3.));}
// Height of a local tangent-volume point above spherical MSL. Use the
// rationalized radius difference to avoid subtracting two ~6,371,000m floats.
float meridianProxyHeight(vec3 q){
 float h=uProxyMSL+q.y*uDims.y,r=6371000.+h;vec2 hxy=(q.xz-.5)*uDims.xz;
 float rho2=dot(hxy,hxy);return h+rho2/(sqrt(r*r+rho2)+r);
}
// At the limb, the change in radial across a 30 km anvil is comparable
// to the solar semidiameter. Use the radius at the actual scatter.
float meridianLocalSun(vec3 q,float h){
 vec2 offset=(q.xz-.5)*uDims.xz;
 return (uSunLocal.y*(6371000.+uProxyMSL+q.y*uDims.y)+dot(offset,uSunLocal.xz))/(6371000.+h);
}
vec2 atlasUV(vec2 xy,float z,float k){return (vec2(mod(z,${COLS}.)*${NX}.,(floor(z/${COLS}.)+${ROWS}.*k)*${NY}.)+vec2(.5)+xy*vec2(${NX-1}.,${NY-1}.))/vec2(${TW}.,${TH}.);}
#ifdef VOLUME_3D
uniform highp sampler3D uTrilinear;
uniform highp sampler3D uBillows;
float budGain;
uniform vec3 uBandLow[4],uBandHigh[4];
// Clip against the already bent ray. Never bridge an internal gap by
// stretching the step length. March the original intervals in the union.
vec2 supportWindow(vec3 eye,vec3 ray,float t0,float t1){
 vec3 r=mix(vec3(-1.),vec3(1.),step(vec3(0.),ray))/max(abs(ray),vec3(1.e-8));
 vec2 span=vec2(2.,-1.);
 for(int b=0;b<4;b++){
  vec3 a=(uBandLow[b]-eye)*r,c=(uBandHigh[b]-eye)*r;
  vec3 lo=min(a,c),hi=max(a,c);
  float p=max(max(lo.x,lo.y),max(t0,lo.z)),q=min(min(hi.x,hi.y),min(t1,hi.z));
  if(p<=q)span=vec2(min(span.x,p),max(span.y,q));
 }
 return span;
}

#if defined(MATURE_VOLUME) && !defined(COMPACT_VOLUME)
uniform highp sampler3D uClearance;
// Probe only the empty leading segment. Keep the original integration
// grid for the full march. Bound travel per step after inverse shear,
// whose derivative is .662+.52*y, in atlas voxels along each axis.
int clearPrefix(vec3 eye,vec3 ray,float t0,float t1,float dt,int first,float stop){
 const vec3 grid=vec3(${NX-1}.,${NY-1}.,${NZ-1}.);
 vec3 pace=abs(ray*dt);
 float yBound=max(abs(eye.y+ray.y*t0),abs(eye.y+ray.y*t1));
 pace.xz+=abs(uLean)*pace.y*(.662+.52*yBound);
 pace*=grid;
 float invStep=.999/max(.001,max(pace.x,max(pace.y,pace.z)));
 float index=float(first);
 for(int k=0;k<6;k++){
   // Look ahead, but jump only if the certified interval extends
   // back to the current sample. Both endpoints and midpoints stay dry.
   float probe=index+1.65;
   float t=t0+probe*dt;
   if(t>=t1)break;
   vec3 q=eye+ray*t;
   q.xz-=uLean*(q.y-.30)*(.74+.26*q.y);
   vec3 p=clamp(q,0.,1.)*grid;
   vec3 cell=floor(.5*(p+.5));
   vec3 d=abs(p-(2.*cell+.5));
   // The nearest occupied block may touch a face half a texel from
   // its centre. Trilinear support expands that by one more texel.
   // Keep another .08 texel for rounding and hardware filtering.
   // The R8 value counts blocks of two atlas voxels.
   float gap=(2.*255.)*texelFetch(uClearance,ivec3(cell)+ivec3(0,0,${NZ/2}*int(uTemplate)),0).r;
   float span=(gap-1.58-max(d.x,max(d.y,d.z)))*invStep;
   if(span<1.65)break;
   index=floor(probe+span);
   if(index>=stop)break;
 }
 return int(index);
}
#endif
// Sample the condensed liquid at its actual scattering point. Larger
// turrets on storms, attenuated relief on thin lenses and ice shelves.
vec4 meridianTurret(vec3 q){
 vec3 metres=q*uDims;
 float span=clamp(uDims.y*.42,285.,2480.);
 vec3 p=metres/span;
 p.x+=.22*p.z;p.z-=.24*p.x;
 p+=vec3(-uShear.x,-uShear.y,uShear.x);
 vec4 f=(textureLod(uBillows,p,0.)-.5)*budGain;
 f.gba=vec3(f.g+.22*f.a,f.b,f.a-.24*f.g);
 return f*(1.-.68*uAc.y)*(1.-.64*uKind*smoothstep(.60,.82,q.y));
}
#endif
vec4 atlasField(vec3 p,float k){p=clamp(p,vec3(0.),vec3(1.));
#ifdef VOLUME_3D
 return textureLod(uTrilinear,(p*vec3(${NX-1}.,${NY-1}.,${NZ-1}.)+vec3(.5,.5,.5+k*${NZ}.))/vec3(${NX}.,${NY}.,${4*NZ}.),0.);
#else
 float z=p.z*${NZ-1}.,i=floor(z);return mix(texture2D(uVolume,atlasUV(p.xy,i,k)),texture2D(uVolume,atlasUV(p.xy,min(${NZ-1}.,i+1.),k)),fract(z));
#endif
}
// Compact pulse cell, zero on each cell boundary, with a very weak hashed
// offset: a hanging protrusion warps an actual anvil rather than adding balls.
float mammaBulge(vec3 q){vec2 a=vec2(q.x*11.8+2.1*q.z,q.z*13.2+.39*sin(15.*q.x)),c=floor(a),p=fract(a)-.5;
 float hash=fract((c.x*17.+c.y*31.)*.137);
 p+=.084*vec2(hash-.5,fract(hash*7.3)-.5);
 float h=max(0.,1.-4.13*dot(p,p)),z=(q.z-.464)/.225,x=(q.x-.674)/.27;
 return pow(h,1.40)*(.72+.28*hash)*(1.-smoothstep(.49,1.,x*x+z*z))*smoothstep(.45,.64,q.y)*(1.-smoothstep(.696,.765,q.y));}
float capLayer(vec3 q){vec2 p=(q.xz-vec2(.397,.465))/vec2(.231,.171);float r=dot(p,p),c=.946-.146*r+.006*sin(12.*q.z+4.*q.x);
 return .54*(1.-smoothstep(.46,1.08,r))*(1.-smoothstep(.014,.044,abs(q.y-c)));}
float lensStack(vec3 q){vec2 p=(q.xz-.5)/vec2(.473,.300);float r=dot(p,p);float c=.45-.088*r+.013*sin(5.*q.z);
 float w=(q.y-c)/.119;float lens=1.-smoothstep(.45,1.,r+w*w);p=(q.xz-vec2(.53,.49))/vec2(.317,.231);r=dot(p,p);c=.642-.061*r;
 w=(q.y-c)/.058;return .84*max(lens,.80*(1.-smoothstep(.45,1.,r+w*w)));}
vec4 field(vec3 q){q.xz-=uLean*(q.y-.30)*(.74+.26*q.y);q=clamp(q,vec3(0.),vec3(1.));
#ifdef MATURE_VOLUME
 // The inverse shear, billows, lighting and optical intervals remain live.
 // Only the identity template deformation and zero erosion drop out.
 return atlasField(q,uTemplate);
#else
 vec4 f;
 if(uAc.x>.5){
  vec3 p=q;p.xz=fract(vec2(2.70*q.x+.34*q.z+.07*sin(5.*q.z),1.62*q.z+.071*sin(15.*q.x)));
  f=atlasField(p,2.);float edge=smoothstep(0.,.068,min(min(q.x,1.-q.x),min(q.z,1.-q.z)));
  f.r=.76*edge*mix(f.r,lensStack(q),uAc.y);vec2 delta=q.xz-.5;float upper=q.y-.515;
  vec3 nl=normalize(vec3(2.9*delta.x,upper>=0.?1.:-1.,4.3*delta.y));
  f.gba=mix(f.gba,.5+.5*nl*(.38+.62*(.63+.35*q.y)),uAc.y);
 }else if(uTemplate>.5&&uTemplate<1.5){
  vec3 p=q;p.x+=smoothstep(.54,.745,q.y)*max(0.,q.x-.465)*(1.-uMorph.y)*2.7;
  // Outside the analytic droop's compact support its contribution is
  // identically zero. This applies to sun rays as well as camera rays.
  if(uMorph.z>.002&&q.y>.45&&q.y<.765&&abs(q.z-.464)<.225&&abs(q.x-.674)<.27)
    p.y+=.148*uMorph.z*mammaBulge(q);
  f=atlasField(p,1.);if(uMorph.x<.999){vec3 young=q;young.x+=.072;f=mix(atlasField(young,3.),f,uMorph.x);}
  if(uMorph.w>.002&&q.y>.73){float cap=uMorph.w*capLayer(q);if(cap>f.r){vec2 delta=q.xz-vec2(.397,.465);vec3 nc=normalize(vec3(4.1*delta.x,1.,6.4*delta.y));
    f.gba=.5+.5*.88*nc;f.r=cap;}}
 }else f=atlasField(q,uTemplate);
 // Remove weak edges first; dying cells also break into separate islands.
 // Modulate the actual 3D density, not screen-noise alpha or whole-cloud scale.
 if(f.r>0.&&dot(uEvolution.xyz,vec3(1.))>.0001){
  float n=.52+.255*sin(14.*q.x+7.*q.y+3.*q.z+uEvolution.w)*cos(11.*q.z-4.*q.y+2.*q.x-.32*uEvolution.w)
               +.194*sin(21.*q.z+5.*q.y-5.*q.x+.6*uEvolution.w);
  float cut=.070*uEvolution.x*(.40+.60*q.y)+uEvolution.y*(.052+.172*n)
           +uEvolution.z*(.13+1.28*smoothstep(.40,.74,n));
  if(uEvolution.z>.02){float cleft=abs(q.x-.51-.10*cos(6.*q.y-3.*q.z+uEvolution.w)-.066*sin(11.*q.z+.41*uEvolution.w));
   cut+=uEvolution.z*uEvolution.z*uEvolution.z*(1.-smoothstep(.024,.112,cleft))*(.87+.24*q.y);}
  f.r=max(0.,f.r-cut)*(1.-.16*uEvolution.x);
 }return f;
#endif
}
// Invert the monotone mass of two linear half-segments. Returns the
// fractional distance where a requested fraction of the optical mass lies.
float massDistance(float m,float d0,float mid,float d1){
 float left=d0+mid,total=left+mid+d1,k=m*total;
 bool low=k<=left;float a=low?d0:mid,b=low?mid:d1;
 if(!low)k-=left;
 return .5*((low?0.:1.)+clamp(k/max(.000001,a+sqrt(max(0.,a*a+(b-a)*k))),0.,1.));
}
void main(){
 vec3 dir=vBox-uEye,inv=1./(dir+vec3(0.0000001)),lo=(vec3(0.)-uEye)*inv,hi=(vec3(1.)-uEye)*inv;
 vec3 start=min(lo,hi),end=max(lo,hi);float t0=max(0.,max(start.x,max(start.y,start.z))),t1=min(1.000001,min(end.x,min(end.y,end.z)));
 #ifdef VOLUME_3D
  // Direction derivatives are valid here, before any lane has discarded.
  // The same cone controls extinction warp and the scattering normal.
  vec3 rayUnit=normalize(dir*uDims);
  float cone=max(length(dFdx(rayUnit)),length(dFdy(rayUnit)));
  float rayMetres=length(dir*uDims)*mix(t0,t1,.38);
  // Retire sub-pixel gradients continuously. The shared 3D field needs
  // no mip-chain allocation or second trilinear fetch.
  budGain=1.-smoothstep(.62,3.2,cone*rayMetres*43./clamp(uDims.y*.42,285.,2480.));
 #endif
 if(t0>=t1)discard;
 float len=length(dir*uDims),traceLen=(t1-t0)*len;
 // Wide anvils need extra optical samples only on long oblique rays. External
 // empty pixels and ordinary cumulus stay at the selected tier.
 // Straight-line integration of a piecewise-linear extinction field.
 // A slab with a sharp front must not suddenly colour the entire long step:
 // integrate the mass between endpoint samples, and shade at the median
 // first-scatter point of that segment. No frame/screen noise or depth jitter.
 // Oblique rays must resolve optical structures rather than integrate one
 // kilometre-scale front into a soft slab. No jitter in screen space.
 // Follow atlas voxels actually crossed rather than metre range alone.
 // Endpoint quadrature cannot recover a whole billow between two samples.
 vec3 crossed=abs(dir)*(t1-t0)*vec3(${NX-1}.,${NY-1}.,${NZ-1}.);
 float cells=max(crossed.x,max(crossed.y,crossed.z));
 // The optical integral already samples both the centre and the end of
 // every interval. Keep at least one density sample per crossed voxel on
 // the standard path, retaining the denser high-tier integration.
 float rate=mix(.51,.89,smoothstep(8.,12.,uSteps));
 float ordinary=clamp(cells*rate,2.*uSteps,min(85.,8.*uSteps));
 float storm=min(88.,max(cells*rate,max(17.,uSteps*3.5)+smoothstep(1500.,20000.,traceLen)*uSteps*4.0));
 float steps=mix(ordinary,storm,uKind),dt=(t1-t0)/steps,trans=1.,first=2.,prevT=t0;vec3 sum=vec3(0.);float visibleT=0.;
 float sun=uSunLocal.y,day=smoothstep(-.14,.28,sun),dusk=(1.-smoothstep(.02,.45,abs(sun)))*smoothstep(-.23,-.015,sun);
 vec3 toExit=normalize(dir*uDims),mist0=vec3(0.),mist1=vec3(0.);bool hasMist=uMistGain>.0001;
 if(hasMist){mist0=mistInterval(toExit,uMistHead,uMistMid);mist1=mistInterval(toExit,uMistMid,uMistEnd);}
 float mu=clamp(dot(toExit,uSunLocal),-1.,1.);
 float facing=max(0.,mu),rim=pow(facing,7.);
 // Two scattering lobes. The forward peak stays narrow on a thin veil,
 // while the weaker backscatter broadens over water droplets.
 float peak=.039/max(.04,1.04-mu),back=.23*max(.0,-mu);
 float returnWeight=1.-smoothstep(6000.,24500.,t0*len);
 vec3 ground=uGroundReturn*returnWeight;
 vec3 sunStep=uSunLocal/max(uDims,vec3(1.));float lightStride=clamp(min(uDims.y*.082,min(uDims.x,uDims.z)*.10),38.,870.);
 vec3 night=vec3(.022,.035,.068),skyFill=mix(vec3(.238,.310,.408),vec3(.119,.176,.251),uKind);
 // Near the horizon a solar column varies nonlinearly over the height
 // of a tower. Fade to the exact column at each scatter, so moving the
 // view through a box edge cannot move a warm band across the cloud.
 float grazing=1.-smoothstep(.055,.18,sun);
 float shadowWeight=smoothstep(-.09,-.078,sun);
 // Away from twilight, interpolate two incident columns per ray.
 // Initialize only at the first accepted scattering. The original trans starts
 // at 1 and tau > .0008 makes its first accepted multiplier strictly less than 1.
 // Use that existing optical state instead of a separate loop-carried flag.
 vec3 entrySun=vec3(0.),exitSun=vec3(0.);
 // Resolve a sunlit outer skin separately from the cloud interior. The old
 // 500-metre e-fold smeared the fronts of ~1-km towers across their full
 // visible diameter. Effective visual extinction, not measured microphysics.
 float ext=mix(mix(.0105,.0035,uKind),.0050,uShallow)*uOpacity;
// Adaptive path: integrate density and encoded orientation first. Shade the
// visible mass once per ray instead of marching five solar rays at each step.
// It uses the same moving atlas, camera passage, spherical depth and aerial path.
 if(uSteps<4.){
   // A constant interval count per volume avoids contour lines when
   // crossing integer ray lengths. Distort in the cloud's own basis.
   float count=mix(16.,23.,uSteps-2.)+uKind*9.;
   float delta=(t1-t0)/count;
   float tc=clamp(dot((vec3(.5)-uEye)*uDims,toExit)/max(.001,len),t0,t1);
   vec3 closest=uEye+dir*tc;
   // Keep erosion isotropic in metres even across a very wide anvil.
   // Avoid projecting a single warp over the whole height of the tower.
   float span=clamp(uDims.y*1.27,880.,7300.);
   vec3 patchUV=closest*uDims/span;
   #ifdef VOLUME_3D
    // One 3D lookup per frequency eliminates six projected 2D taps and
    // locks the curl to the air mass as the cockpit rolls.
    vec3 drift=vec3(-uShear.x,-uShear.y,uShear.x);
    vec4 eddy=textureLod(uBillows,patchUV+drift,0.)-.5;
    vec3 tuft=.79*eddy.gba+.24*eddy.r;
    vec4 fray=(textureLod(uBillows,patchUV*3.24+.069*tuft+drift,0.)-.5)*budGain;
    vec3 wisp=.62*fray.gba+.34*fray.r;
   #else
   vec3 blend=toExit*toExit;blend*=blend;blend/=dot(blend,vec3(1.));
   vec3 tuft=texture2D(uFineField,patchUV.yz).rgb*blend.x+
             texture2D(uFineField,patchUV.zx).rgb*blend.y+
             texture2D(uFineField,patchUV.xy).rgb*blend.z-.5;
   patchUV=patchUV*3.24+.079*tuft+vec3(-uShear.x,-uShear.y,uShear.x);
   vec3 wisp=texture2D(uFineField,patchUV.yz).rgb*blend.x+
             texture2D(uFineField,patchUV.zx).rgb*blend.y+
             texture2D(uFineField,patchUV.xy).rgb*blend.z-.5;
   #endif
   vec3 bend=(.042*tuft+.017*wisp)*min(span/uDims,vec3(1.05))*uErode*
        smoothstep(.02,.39,t0*len/max(1.,uDims.y))*(1.-.65*uAc.y);
   float offset=clamp(.19*tuft.y+.088*wisp.z,-.15,.15);
   vec4 weighted=vec4(0.),moments=vec4(0.);
   float secondMoment=0.,skyAccess=0.;
   int beginIndex=0;float stop=count;
   #ifdef VOLUME_3D
    vec2 window=supportWindow(uEye+bend,dir,t0,t1);
    if(window.x>window.y)discard;
    beginIndex=max(0,int(floor((window.x-t0)/delta-offset))-1);
    if(beginIndex>0)prevT=t0+(float(beginIndex)+offset)*delta;
    stop=min(stop,(window.y-t0)/delta-offset+1.);
   #endif
   vec4 sample0=field(uEye+dir*prevT+bend);
   for(int j=beginIndex;j<32;j++){
     if(float(j)>=stop||trans<.025)break;
     float endT=float(j)+1.>=count?t1:t0+(float(j)+1.+offset)*delta;
     vec4 sample1=field(uEye+dir*endT+bend);
     float mass=sample0.r+sample1.r;
     if(mass>.0001){
       float seg=len*(endT-prevT);
       if(hasMist){
         float cut=max(clearLength(mist0,prevT*len,endT*len),clearLength(mist1,prevT*len,endT*len));
         seg-=min(seg,cut)*uMistGain*.76;
       }
       float tau=.50*mass*seg*ext;
       float remaining=exp(-tau);
       float weight=trans*(1.-remaining);
       float centre=massDistance(tau>.002?-log(.5+.5*remaining)/tau:.5,sample0.r,.5*mass,sample1.r);
       float ts=mix(prevT,endT,centre);
       if(first>1.5&&trans*remaining<=.98){
         first=mix(prevT,endT,massDistance(clamp(log(trans/.98)/tau,0.,1.),sample0.r,.5*mass,sample1.r));
       }
       // GBA stores an orientation even across very thin edges.
       vec4 scatter=mix(sample0,sample1,clamp(.33*centre+.67*sample1.r/mass,0.,1.));
       weighted+=weight*scatter;
       // Separately average the accessible sky. Opposing lobes along a
       // ray may have opposite normals without both being in shadow.
       skyAccess+=weight*length(2.*scatter.gba-1.);
       float depth=(ts-t0)*len/lightStride;
       secondMoment+=weight*depth*depth;
       #ifdef VOLUME_3D
        // Weight the perturbation before compositing. Sampling the average
        // of two separate depth peaks makes cloud fronts appear torn.
        moments+=weight*meridianTurret(uEye+dir*ts+bend);
       #endif
       visibleT+=weight*ts;
       trans*=remaining;
     }
     sample0=sample1;
     prevT=endT;
   }
   float coverage=1.-trans;
   if(coverage<.007)discard;
   vec4 fog=weighted/coverage;
   vec3 scatterPoint=uEye+dir*(visibleT/coverage),qs=scatterPoint+bend;
   vec3 solarPoint=mix(qs,scatterPoint,grazing);
   float alt=meridianProxyHeight(solarPoint);
   vec3 access=2.*fog.gba-1.;
   float openness=sqrt(clamp((mix(length(access),skyAccess/coverage,.53)-.35)/.65,0.,1.));
   float depth=(visibleT/coverage-t0)*len/lightStride;
   float splitDepth=(.14+.74*uKind)*smoothstep(.16,5.48,secondMoment/coverage-depth*depth);
   vec3 grad=access/max(uDims,vec3(1.));
   vec3 normal=grad*inversesqrt(max(1e-17,dot(grad,grad)));
   // Bias fine relief into the tangent plane so a side-lit lobe has a
   // bright lip and cool recesses, including with the low cloud budget.
   vec4 billow=moments/coverage;
   vec3 relief=.44*tuft+.29*wisp+1.19*billow.gba;
   normal=normalize(normal+uErode*(relief-normal*dot(relief,normal))*.78+vec3(0.,.00002,0.));
   float diffuse=smoothstep(-.51,.94,dot(normal,uSunLocal));
   diffuse=mix(diffuse,.32+.41*openness,.72*splitDepth);
   float radialSun=grazing>0.?mix(sun,meridianLocalSun(solarPoint,alt),grazing):sun;
   vec3 incident=meridianSolarTransmission(alt,radialSun);
   float direct=meridianSolarVisibility(radialSun,alt)*(1.-uStormCover);
   float beam=0.;
   if(direct>.001){
     vec3 L=sunStep*lightStride;
     float nearD=field(qs+.71*L).r,farD=field(qs+3.65*L).r;
     float shade=lightStride*ext*(.28*fog.r+1.23*nearD+2.64*farD);
     // A longer path reveals occlusion from a separate turret. Keep the
     // two-tap solution on economy devices and for small fair-weather puffs.
     if(uSteps>2.5 && uKind>.5)shade+=lightStride*ext*2.60*field(qs+7.85*L).r;
     // A two-lobed ray's centroid can be in another cloud entirely.
     // Blend the centroid shadow with the segment-integrated sky access.
     float indirect=.041+.51*openness*(.59+.41*diffuse);
     beam=mix(exp(-shade),indirect,.85*splitDepth);
   }
   vec3 ambient=mix(night*(.55+.52*openness)+vec3(.028,.04,.068)*max(uMoonLocal.y,0.)*uMoonLocal.w,
                    skyFill*(.38+.49*openness+.14*diffuse),day);
   float rimFacing=pow(facing,26.);
   float edge=(1.-smoothstep(.12,.78,fog.r))*(.079+.51*rim+.94*rimFacing);
   float thinPath=(1.-smoothstep(.24,.96,coverage))*(.27+.73*openness);
   // The bright rim comes from thin sun-facing fibres. A broad, weaker
   // multiple-scatter term survives into the lee of thick turrets.
   // Successive orders lose directionality. The return through deep
   // liquid has a shorter blue path to the sky than to the sun.
   float wide=sqrt(beam);
   float secondary=wide*(.11+.21*openness)+.076*(sqrt(wide)-wide)*openness;
   // Short, optically thin paths catch side light. In a recess,
   // multiple scattering travels farther but loses directionality.
   float skin=1.-smoothstep(.13,.83,fog.r);
   float powder=(.80+.36*smoothstep(.04,.55,fog.r))*(1.+back);
   float bottom=(1.-smoothstep(.04,.66,qs.y))*(.67-.33*normal.y);
   float cavity=(1.-diffuse)*(1.-.58*openness);
   float recess=clamp(.51-.61*billow.r-.54*dot(uSunLocal,billow.gba),0.,1.);
   cavity*=.79+.49*recess;
   ambient*=1.-day*vec3(.29,.19,.085)*recess*coverage;
   beam*=powder*(1.-.39*cavity);
   float iceShelf=smoothstep(.59,.87,qs.y)*uKind;
   float diffuseFill=(.041+.097*openness+.091*diffuse)*(.49+.51*qs.y);
   vec3 light=incident*direct*(beam*(.082+.77*diffuse+edge+.39*skin*peak)+secondary+diffuseFill);
   float fill=.23+.77*smoothstep(.06,.85,qs.y);
   float variation=.52*tuft.x+.29*wisp.r+.17*wisp.g+.34*billow.r;
   float detail=uErode*variation*(.41+.45*openness);
   // Indirect skylight and a weak, desaturated ground return remain
   // under thick cores. Translucent ice above them catches cooler light.
   float darkBase=(1.-fill)*(.39+.61*uKind)*(1.-openness);
   ambient*=mix(vec3(.64,.76,.95),vec3(1.02),fill)*(1.-day*.36*cavity);
   ambient+=day*(ground+returnWeight*(uGroundLocal*normal))*bottom*(.48+.32*openness);
   light*=1.-.33*cavity-.23*bottom;
   ambient+=day*(vec3(.016,.021,.031)*(1.-.70*darkBase)+vec3(.040,.065,.093)*iceShelf);
   light+=incident*direct*(.105+.54*rimFacing+.46*peak)*thinPath;
   vec3 sunColor=light*mix(vec3(1.06,1.015,.958),vec3(1.34,.91,.67),dusk);
   ambient+=vec3(.062,.028,.017)*dusk*direct*openness;
   sum=(ambient+sunColor*(.30+.71*smoothstep(.12,.77,qs.y)))*(1.+detail)*coverage;
 }
 #ifndef COMPACT_VOLUME
 else{
 // Resolve fine condensation fronts on the full march, too. The same
 // metre offset is used for extinction, sun visibility and the local
 // normal. Leave the mist and depth-test endpoints in real eye space.
 vec3 traceEye=uEye;
 #ifdef VOLUME_3D
  float tc=clamp(dot((vec3(.5)-uEye)*uDims,toExit)/max(.001,len),t0,t1);
  vec3 local=uEye+dir*tc;
  // Resolve broad domes first. Only the fine layer of the front curls,
  // so distant silhouettes stay coherent at oblique incidence.
  vec4 firstBud=meridianTurret(local*.49+vec3(.05)),curls=meridianTurret(local);
  // Condensation builds into upright lobes while the upper wind shears
  // the anvil. Keep the warp fixed in metres on slices of one air mass.
  vec3 bud=.022*firstBud.gba+.006*curls.gba;
  bud.y-=.021*firstBud.r*(1.-uAc.y);
  bud.xz+=uLean*.12*firstBud.r;
  traceEye+=bud*min(uDims.y/uDims,vec3(1.))*
          smoothstep(.02,.44,t0*len/max(1.,uDims.y));
 #endif
 int beginIndex=0;float stop=steps;
 #ifdef VOLUME_3D
  vec2 window=supportWindow(traceEye,dir,t0,t1);
  if(window.x>window.y)discard;
  beginIndex=max(0,int(floor((window.x-t0)/dt))-1);
  stop=min(steps,(window.y-t0)/dt+1.);
  #ifdef MATURE_VOLUME
   beginIndex=clearPrefix(traceEye,dir,t0,t1,dt,beginIndex,stop);
   if(float(beginIndex)>=stop)discard;
  #endif
  prevT=t0+float(beginIndex)*dt;
 #endif
 vec4 prior=field(traceEye+dir*prevT);
 for(int i=beginIndex;i<88;i++){
   if(float(i)>=stop||trans<.022)break;
   float t=t0+min(steps,float(i)+1.)*dt;vec4 now=field(traceEye+dir*t);
   float d0=prior.r,d1=now.r,opticalStep=(t-prevT)*len;
   float mt=.5*(prevT+t);vec4 middle=field(traceEye+dir*mt);
   float dm=middle.r;
   if(hasMist){float begin=prevT*len,finish=t*len;
    float cut=max(clearLength(mist0,begin,finish),clearLength(mist1,begin,finish));
    opticalStep-=min(opticalStep,cut)*uMistGain*.76;}
   float tau=.25*(d0+2.*dm+d1)*opticalStep*ext;
   if(tau>.0008){
    if(trans==1.&&grazing<1.){
     entrySun=meridianSolarTransmission(meridianProxyHeight(traceEye+dir*t0),sun);
     exitSun=meridianSolarTransmission(meridianProxyHeight(traceEye+dir*t1),sun);
    }
    float Tseg=exp(-tau),a=1.-Tseg;
    // Fraction of mass to the median scattering event, conditional on a hit.
    float m=tau<.002?.5:-log(.5+.5*Tseg)/tau;
    float along=massDistance(m,d0,dm,d1),ts=mix(prevT,t,along);
    // Opaque depth uses the first integrated 2% extinction, not the first
    // endpoint whose raw density exceeded a fixed threshold at an arbitrary
    // camera-ray sample. This stabilizes the existing proxy depth approximation.
    if(first>1.5&&trans*Tseg<=.98){
     float where=massDistance(clamp(log(max(trans,.98)/.98)/tau,0.,1.),d0,dm,d1);
     first=mix(prevT,t,where);
    }
    // Evaluate orientation and accessibility AT the first scatter location;
    // linearly mixing lit colours across an empty gap creates sliced edges.
    vec4 f=field(traceEye+dir*ts);
    vec3 access=2.*f.gba-1.;float crown=clamp((length(access)-.38)/.62,0.,1.);
    vec3 dw=access/max(uDims,vec3(1.));vec3 normal=dw*inversesqrt(max(1e-17,dot(dw,dw)));
    vec2 lateral=normal.xz;float litSide=dot(lateral,uSunLocal.xz);
    // Geocentric altitude is proxy base + sample height (not camera AGL).
    vec3 qs=traceEye+dir*ts;
    vec3 scatterPoint=uEye+dir*ts;
    float altitude=meridianProxyHeight(scatterPoint);
    float radialSun=grazing>0.?meridianLocalSun(scatterPoint,altitude):sun;
    float disc=sun>.011?1.:(sun<-.09?0.:meridianSolarVisibility(radialSun,altitude));
    disc*=1.-uStormCover;
    // Directional optical depth through this exact evolving field toward the
    // real world sun. Nearby samples catch cauliflower self-shadowing, longer
    // taps distinguish a translucent ice edge from a roof over an opaque tower.
    float tauL=0.;
    // On this uniform proxy-local branch the existing finite solar-disc gate is zero.
    // Only the sun-path field reads are skipped; ambient/moon, scatter and depth remain.
    if(!(sun<-.09)){
     vec3 L=sunStep*lightStride;
     // Reuse the same three evaluations over the bright skin and two
     // deeper layers. Only the high tier takes two further samples.
     bool dense=uSteps>10.;
     vec3 stepsL=dense?vec3(.20,.70,1.73):vec3(.34,1.56,4.37);
     float n1=field(qs+stepsL.x*L).r,n2=field(qs+stepsL.y*L).r,n3=field(qs+stepsL.z*L).r;
     if(dense){
       float n4=field(qs+4.15*L).r;
       float longT=field(qs+8.2*L).r;
       tauL=ext*lightStride*(.10*f.r+.35*n1+.765*n2+1.725*n3+3.235*n4+2.025*longT);
     }else tauL=ext*lightStride*(.17*f.r+.78*n1+2.015*n2+3.32*n3);
    }
    // Some diffuse fill also depends on the shadow taps. Retire it
    // continuously before the uniform night branch stops those taps.
    tauL*=shadowWeight;
    float dirT=exp(-tauL),skyT=sqrt(max(0.,crown));
    // Non-negative diffuse fill comes from the sky even when the solar beam
    // is extinguished. This keeps cloud bases blue-grey, not soot-black.
    // A broad secondary-scatter term retains soft return light under the
    // tower, while the direct beam is occluded by intermediate billows.
    // Keep solar visibility, sky access and direction separate; an upward
    // escape route alone must not be painted as direct sunlight.
    // A recess blocked from the side and zenith receives less broad fill
    // even if some direct light can still cross its immediate thin front.
    
    // This optical orientation changes only how much forward and diffuse
    // light escapes; real sun-path transmission still supplies the shadow.
    // Apply less normal-based contrast to the thinner orographic lens.
    vec4 billow=vec4(0.);
    #ifdef VOLUME_3D
     billow=meridianTurret(qs);
     vec3 ridges=billow.gba-normal*dot(normal,billow.gba);
     normal=normalize(normal+1.07*ridges+vec3(0.,.00002,0.));
    #endif
    float hemi=smoothstep(-.25,1.,dot(normal,uSunLocal));
    float side=mix(hemi,.51+.17*litSide,.08+.23*uAc.y);
    float openness=clamp(.10+.43*side+.54*skyT,0.,1.);
    // A denser shoulder reflects more than a thin sheet at the same
    // solar depth. The interior still receives broad indirect skylight.
    float powder=(.79+.37*smoothstep(.03,.52,f.r))*(1.+back);
    float bottom=(1.-smoothstep(.04,.66,qs.y))*(.67-.33*normal.y);
    float cavity=(1.-side)*(1.-.58*skyT);
    // Resolve warm convex lobes and occlude their blue-grey hollows.
    float shoulder=clamp(.52+billow.r+.36*dot(uSunLocal,billow.gba),0.,1.);
    cavity*=1.23-.38*shoulder;
    float beam=dirT*(.046+1.08*side)*powder*(.90+.24*shoulder);
    float propagation=exp(-.38*tauL);
    float broad=(.19+.095*max(0.,1.-side))*propagation*(.29+.71*openness);
    broad+=.079*sqrt(propagation)*skyT*(1.-dirT);
    float diffuseScatter=.084*sqrt(propagation)*(.27+.73*skyT);
    float direct=disc*(beam+broad+diffuseScatter)*(1.-.29*bottom-.36*cavity);
    vec3 ambient=skyFill*(.41+.41*skyT+.09*max(0.,litSide));
    ambient+=vec3(.022,.028,.04)+vec3(.087,.117,.14)*uKind*smoothstep(.59,.87,qs.y);
    ambient*=mix(vec3(.56,.69,.89),vec3(1.03),smoothstep(.06,.72,qs.y))*(1.-.36*cavity);
    // A sunlit shell above a shaded pocket still illuminates it. Let
    // the secondary lobe broaden in the core and lose warm components
    // where the sky is the dominant source, without a glow at night.
    float recess=(1.-shoulder)*(.44+.56*cavity)*(1.-dirT);
    ambient*=1.-vec3(.41,.29,.16)*recess;
    ambient+=skyFill*(.10*skyT*(1.-side)*propagation);
    ambient+=(ground+returnWeight*(uGroundLocal*normal))*bottom*(.48+.32*skyT);
    vec3 column=mix(entrySun,exitSun,clamp((ts-t0)/max(.000001,t1-t0),0.,1.));
    if(grazing>0.&&disc>0.)column=mix(column,meridianSolarTransmission(altitude,radialSun),grazing);
    vec3 sunColor=column*vec3(1.29,1.28,1.29);
    vec3 directLit=sunColor*(.91*direct);
    float moonUp=meridianSolarVisibility(uMoonLocal.y,altitude),moonSide=max(0.,dot(lateral,uMoonLocal.xz));
    vec3 moonlit=night*(.43+.24*skyT)+vec3(.040,.056,.088)*moonUp*uMoonLocal.w*(.14+.70*skyT+.47*moonSide);
    // Only diffuse sky uses local twilight weighting; the already occulted and
    // spectrally extinguished incident beam must not be attenuated again.
    vec3 col=mix(moonlit,ambient,day)+directLit;
    // Sun-facing thin surfaces scatter light forward. Only thin ice/liquid
    // gets a silver lining; do not paint a glow over the entire silhouette.
    float thin=dirT*(1.-smoothstep(.09,.79,f.r))*(.40+.60*skyT);
    col+=disc*day*(.013+.32*rim+.61*peak)*thin*mix(vec3(.91,.96,1.),sunColor,dusk);
    visibleT+=trans*a*ts;
    sum+=trans*a*col*(1.+.16*billow.r);trans*=Tseg;
   }
   prior=now;prevT=t;
 }
 }
 #endif
 float alpha=1.-trans;if(alpha<.007)discard;if(first>1.5)first=visibleT/max(.00001,alpha);
 // Reversed proxy triangles show the exit faces even from inside. Depth-test
 // at the first actual optical sample, never at that back wall or the box's
 // nearest empty corner. Nearby console/terrain geometry can occlude clouds.
 #ifdef USE_LOGDEPTHBUF
   #ifdef USE_LOGDEPTHBUF_EXT
    gl_FragDepthEXT=vIsPerspective==0.?gl_FragCoord.z:log2(1.+max(18.,first*vExitZ))*logDepthBufFC*.5;
   #endif
 #endif
 float scatterT=visibleT/alpha;
 #ifdef VOLUME_3D
  // Finer corrugations cast into the adjacent lobe. One short light
  // baseline per ray, in cloud-local metres. Keep this off the economy
  // path and avoid over-sharpening a crossing through the cloud core.
  if(uSteps>2.5 && day>.02){
   // Weight detail towards the entry surface. The mass centroid may
   // lie in clear air between two separate towers along the same ray.
   vec3 point=uEye+dir*mix(first,scatterT,.34);
   float radius=clamp(uDims.y*.42,285.,2480.);
   vec4 bank=meridianTurret(point+sunStep*(.091*radius));
   vec4 front=meridianTurret(point*1.74+vec3(.15,.43,.32)+.031*bank.gba);
   float fold=.55*dot(front.gba,uSunLocal)+.31*front.r-.38*bank.r;
   float relief=day*smoothstep(.04,.51,scatterT*len/radius);
   float shade=clamp(fold+.21*dot(bank.gba,uSunLocal),-.38,.36);
   sum*=1.+relief*shade*smoothstep(.08,.76,alpha);
   // Attenuate the translucent rim by its local condensed mass.
   // Preserve the unassociated colour, near-camera mist and thick cores.
   float fringe=1.+relief*(1.-alpha)*clamp(.63*front.r+.35*bank.r,-.30,.29);
   alpha*=fringe;sum*=fringe;
  }
 #endif
 // Recover unassociated radiance before fading the distant coverage.
 // Dividing by attenuated alpha made receding banks brighten unnaturally.
 vec3 frontColor=meridianAerialPath(sum/alpha,len*scatterT,uAerialEyeMSL,meridianProxyHeight(uEye+scatterT*dir),sun,dot(toExit,uSunLocal));
 // The first extinction sample can be just in front of a fogged cliff.
 // Fade the visible volume through that same air column, not at its box.
 float veil=meridianInversion(len*scatterT,toExit.y);
 if(veil>.001){
  vec3 air=meridianWeatherAir(sun,uAerialEyeMSL,dot(toExit,uSunLocal),smoothstep(-.10,.17,sun));
  frontColor=mix(frontColor,air,veil);
  alpha*=1.-.68*veil;
 }
 alpha*=mix(1.,.81,smoothstep(14500.,48000.,len*scatterT));
 gl_FragColor=vec4(frontColor,alpha);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`;
function tangent(n,a,x,z){x.set(n.z,0,-n.x);if(x.lengthSq()<1e-10)x.set(1,0,0);else x.normalize();z.crossVectors(x,n);x.multiplyScalar(Math.cos(a)).addScaledVector(z,Math.sin(a)).normalize();z.crossVectors(x,n).normalize();}
// The ranges are vertical extent, not top MSL. WMO's ranges constrain the
// species; probabilities, bases, widths and terrain-independent cell placements
// here are game choices, not measured global climatology. The quoted ~24 km
// NOAA storm diameter informs horizontal span only; precipitation retains its
// own smoothly varying weather footprint.
function fixture(id,species,where,dir,tag,r,strong=false){
 const type=species===3?1:0,isolated=species===0&&where==='regional-bank'&&r()<.43,tmpl=species===2?3:species===0&&!isolated?2:type,base=species===3?490+950*r():830+1280*r();
 let extent,w,d;const q=r();
 if(species===0){extent=58+370*q**1.05;w=isolated?extent*(1.9+2.7*r()):1250+3400*r();d=w*(.55+.42*r());}
 else if(species===1){extent=strong?1000+810*q:310+1660*q**1.15;w=extent*(1.55+1.50*r());d=w*(.64+.35*r());}
 else if(species===2){extent=2250+4400*q**1.5;w=extent*(.58+.47*r());d=w*(.74+.33*r());}
 else {extent=strong?8000+3000*q:3020+11920*q**.83;
  // Approximate progressively lower stable-layers at polar latitudes; a warm
  // humid tropical cell can tower to ~15 km deep, but not every cell does.
  if(where==='regional')extent=Math.min(extent,15000-5450*dir.y*dir.y);
  w=18100+13300*(.5*r()+.5*r());d=w*(.71+.29*r());}
 const q0={id,kind:type,species:FAMILIES[species],type:species,tmpl,where,base,seedBase:base,landProbe:null,terrainOffsetM:0,ridgeLift:0,extent,wNom:w,dNom:d,height:0,w:0,d:0,
  angle:TAU*r(),phase:TAU*r(),life:(species===3?2100:species===2?1600:species===1?1320:900)*(.85+.64*r()),
  birthGate:.09+.54*r(),windCycle:NaN,wind:V(),windTo:V(),baseWind:V(),topWind:V(),shearCycle:NaN,windShear:V(),lifecyclePhase:null,lifecycleStage:'anchored',evo:[0,0,0,0],extentAge:1,footprintAge:1,nominal:dir.clone(),windSample:null,lifecycle:1,leanX:0,leanZ:0,breath:1,
  up:dir,tag,center:V(),core:V(),x:V(),z:V(),opacity:0,dist:Infinity,score:Infinity,wx:null,
  ac:false,acLens:0,morph:[1,1,0,0],sourcePhase:null,thermalPotential:1,convectiveStage:'fair',visualGenus:cloudGenusForConvective(FAMILIES[species]),visualSpecies:FAMILIES[species]};
 // A subset of the already-seeded regional banks occupies the middle level.
 // Consume no extra PRNG values: unrelated placements, weather and dry regions remain identical.
 if(where==='regional-bank'&&tmpl===2&&q0.phase/TAU>.747&&q0.phase/TAU<.941){
  q0.ac=true;q0.base=q0.seedBase=lerp(...CLOUD_TYPES.Ac.baseMSLRangeM,.125+.62*q);
  q0.wNom=Math.min(CLOUD_TYPES.Ac.horizontalExtentM[1],w*(1.28+.71*q));q0.dNom=d*(1.12+.37*q);
  q0.visualGenus='Ac';q0.visualSpecies='floccus';
 }return q0;
}
function prepareShape(a,atlas,humidity){const layout=atlas.userData.shapes[a.tmpl],b=layout.bounds;
 // Developing towers are shorter on weakly humid fringes. Other populations
 // keep stable seeded sizes, including the guaranteed rainy coastal showcase.
 const dev=a.type===2?.78+.22*sm(.48,.86,humidity):1;const h=Math.max(a.type===3?360:a.type===2?1650:a.type===1?300:50,Math.min(a.type===3?15000:a.type===1?2000:a.type===0?430:6800,a.extent*dev*a.breath*a.extentAge));
 a.height=h/layout.tallest;
 if(a.ac)a.height=Math.max(860,Math.min(2300,805+3.46*h)); // a flattened mid-level volume, not a 20m ground-level humid puff
 a.proxyBase=a.base-b.lo[1]*a.height;a.top=a.proxyBase+b.hi[1]*a.height;
 a.w=a.wNom*a.footprintAge/(b.hi[0]-b.lo[0]);a.d=a.dNom*a.footprintAge/(b.hi[2]-b.lo[2]);}
// Generic V20 optical interaction. World positions are ECEF doubles. Only the
// rendering system sees this path: no aircraft, aerodynamic, or control input.
const MIST_VERT=`
 #include <common>
 #include <logdepthbuf_pars_vertex>
 attribute vec4 aPuff;varying vec2 vUv;varying vec2 vStyle;
 void main(){vUv=uv;vStyle=aPuff.zw;vec4 mv=modelViewMatrix*vec4(position,1.);float a=aPuff.y;
  vec2 pt=(uv*2.-1.)*vec2(1.,.47),off=vec2(pt.x*cos(a)-pt.y*sin(a),pt.x*sin(a)+pt.y*cos(a));
  mv.xy+=off*aPuff.x;gl_Position=projectionMatrix*mv;
  #include <logdepthbuf_vertex>
 }`;
const MIST_FRAG=`
 #include <common>
 #include <logdepthbuf_pars_fragment>
 varying vec2 vUv;varying vec2 vStyle;uniform float uDay;
 void main(){vec2 p=vUv*2.-1.;float phase=vStyle.y;
  float bend=.27*sin(p.x*2.75+phase)+.13*cos(p.x*5.2-.7*phase);
  float plume=exp(-4.8*(p.y-bend)*(p.y-bend))*(.66+.15*sin(2.45*p.x+phase));
  plume+=.20*exp(-14.*(p.y-bend-.53)*(p.y-bend-.53))*(1.-smoothstep(.30,.92,abs(p.x+.17)));
  float a=vStyle.x*plume*(1.-smoothstep(.12,1.,dot(p,p)));if(a<.002)discard;
  #include <logdepthbuf_fragment>
  gl_FragColor=vec4(mix(vec3(.060,.084,.132),vec3(.48,.57,.68)+.13*sin(phase),uDay),a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
 }`;
const PUFF_N=8, PATH_N=18, RECOVER=2.05;
class CloudPassage{
 constructor(owner,scene){
  this.o=owner;this.prev=V();this.head=V();this.mid=V();this.end=V();this.d=V();this.axis=V();this.a=V();this.b=V();this.pos=V();
  this.path=Array.from({length:PATH_N},()=>({v:V(),t:-1e20}));this.puffs=Array.from({length:PUFF_N},()=>({v:V(),wind:V(),t:-1e20,life:1,rad:8,angle:0,phase:0,gain:0}));
  this.stats={gain:0,wisps:0,drawCalls:0,affectedClouds:0,storedPoints:0,createdWisps:0,actorDensity:0,radiusM:0,tailLengthM:0};
  const geo=new T.BufferGeometry(),n=PUFF_N*4;this.pa=new T.BufferAttribute(new Float32Array(n*3),3).setUsage(T.DynamicDrawUsage);
  this.fa=new T.BufferAttribute(new Float32Array(n*4),4).setUsage(T.DynamicDrawUsage);const uv=new Float32Array(n*2),ind=[];
  for(let i=0;i<PUFF_N;i++){uv.set([0,0,1,0,1,1,0,1],i*8);for(const k of [0,1,2,0,2,3])ind.push(i*4+k);}
  geo.setAttribute('position',this.pa);geo.setAttribute('aPuff',this.fa);geo.setAttribute('uv',new T.BufferAttribute(uv,2));geo.setIndex(ind);geo.setDrawRange(0,0);
  const mat=new T.ShaderMaterial({uniforms:{uDay:{value:1}},vertexShader:MIST_VERT,fragmentShader:MIST_FRAG,transparent:true,depthWrite:false,depthTest:true});
  this.mesh=new T.Mesh(geo,mat);this.mesh.name='Local mist wisps · existing cloud only';this.mesh.frustumCulled=false;this.mesh.renderOrder=4.78;this.mesh.visible=false;if(scene)scene.add(this.mesh);
  this.live=false;this.reset();
 }
 reset(){if(this.live){for(const m of this.o.group.children)m.material.uniforms.uMistGain.value=0;
   for(const p of this.puffs)p.t=-1e20;this.mesh.geometry.setDrawRange(0,0);this.mesh.visible=false;}
  this.live=false;this.prevT=NaN;this.count=this.cur=this.pi=this.serial=0;this.lastT=this.storeT=this.wispT=-1e20;this.gain=0;this.r=10;
  const st=this.stats;st.gain=st.wisps=st.drawCalls=st.affectedClouds=st.storedPoints=st.actorDensity=st.radiusM=st.tailLengthM=0;
 }
 _store(v,t){const n=this.path[this.cur];n.v.copy(v);n.t=t;this.cur=(this.cur+1)%PATH_N;this.count=Math.min(this.count+1,PATH_N);this.storeT=t;}
 _past(want,out){let v=this.head,t=this.lastT;for(let j=1;j<=this.count;j++){const n=this.path[(this.cur+PATH_N-j)%PATH_N];
  if(n.t<=want){out.copy(n.v).lerp(v,sat((want-n.t)/Math.max(.00001,t-n.t)));return;}v=n.v;t=n.t;}out.copy(v);}
 _unit(o,p){return this.o._component(o,p);}
 _puff(actor,t,src){const rd=rng(mix32((this.o.seed||0)^Math.imul((this.serial++) + 13,0x856d33c9)^Math.round(t*23)));
  this.a.copy(actor).normalize();this.b.crossVectors(this.axis,this.a);if(this.b.lengthSq()<.0001){this.a.set(.79,.28,-.55);this.b.crossVectors(this.axis,this.a);}this.b.normalize();this.a.crossVectors(this.b,this.axis).normalize();
  const a=rd()*TAU,ring=this.r*(.74+.52*rd());this.pos.copy(actor).addScaledVector(this.b,ring*Math.cos(a)).addScaledVector(this.a,ring*Math.sin(a)).addScaledVector(this.axis,-2.-rd()*9.);
  if(this.o.sampleDensity(this.pos)<.026)return; // Never manufacture puffs in clear air.
  const p=this.puffs[this.pi];this.pi=(this.pi+1)%PUFF_N;p.v.copy(this.pos);if(src?.wx?.wind)p.wind.copy(src.wx.wind).multiplyScalar(.41);else p.wind.set(0,0,0);
  p.wind.addScaledVector(this.a,(rd()-.35)*2.).addScaledVector(this.b,(rd()-.5)*2.);
  p.t=t;p.life=.95+1.18*rd();p.rad=4.+this.r*(.21+.35*rd());p.phase=TAU*rd();p.angle=(rd()-.5)*2.40;p.gain=this.gain*(.39+.31*rd());this.stats.createdWisps++;this.wispT=t;
 }
 _send(o,u,eye,p,r){const d=this.d.subVectors(p,eye);u.set(d.dot(o.x),d.dot(o.up),d.dot(o.z),r);}
 _limit(v,cap){const n=this.d.subVectors(v,this.head).length();if(n>cap)v.copy(this.head).addScaledVector(this.d,cap/n);}
 update(actor,eye,origin,t){
  if(!actor||!this.o._live.length||!Number.isFinite(t)||eye.distanceToSquared(actor)>1800*1800){if(this.live)this.reset();return;}
  let dt=t-this.prevT;const step=Number.isFinite(dt)?actor.distanceTo(this.prev):0;
  if(dt<0||dt>.75||step>Math.max(1700*Math.max(dt,0),120)||(!dt&&step>1.0)){this.reset();dt=NaN;}
  this.live=true;const st=this.stats,raw=actor===eye?this.o.stats.immersion:this.o.sampleDensity(actor);st.actorDensity=raw;
  const speed=dt>0&&step>.008?step/dt:0;
  if(raw>.025&&speed>2.5){const desire=sm(.025,.44,raw)*sm(2.5,40,speed);
   if(t-this.lastT>.33||!this.count){this.count=this.cur=0;this._store(this.prev,t-dt);this.gain=0;}
   this.gain=lerp(this.gain,desire,1-Math.exp(-dt*8.));this.lastT=t;this.head.copy(actor);this.r=9.+16.*sm(12.,215.,speed);
   if(t-this.storeT>=.055)this._store(actor,t);this.axis.subVectors(actor,this.prev).normalize();
   if(t-this.wispT>=.113&&this.gain>.08){let src=null,m=0;for(const o of this.o._live){const q=this._unit(o,actor);if(q>m){m=q;src=o;}}this._puff(actor,t,src);}
  }
  this.prevT=t;this.prev.copy(actor);const age=t-this.lastT;let gain=this.gain*(1-sm(.04,RECOVER,age));
  if(age>=RECOVER){this.gain=0;this.count=0;gain=0;}st.gain=gain;st.radiusM=gain>0?this.r:0;st.storedPoints=this.count;st.affectedClouds=0;st.tailLengthM=0;
  if(gain>.0003){this._past(this.lastT-.32,this.mid);this._past(this.lastT-.78,this.end);this._limit(this.mid,154);this._limit(this.end,315);
   st.tailLengthM=this.head.distanceTo(this.mid)+this.mid.distanceTo(this.end);}
  const r=this.r*(1+.13*sm(0,RECOVER,age));
  for(let i=0;i<this.o._live.length;i++){const o=this.o._live[i],u=this.o.group.children[i].material.uniforms;
   const use=gain>.0003&&(this._unit(o,this.head)>.018||this._unit(o,this.mid)>.018||this._unit(o,this.end)>.018);
   u.uMistGain.value=use?gain:0;if(!use)continue;this._send(o,u.uMistHead.value,eye,this.head,r*.91);this._send(o,u.uMistMid.value,eye,this.mid,r);this._send(o,u.uMistEnd.value,eye,this.end,r*.73);st.affectedClouds++;
  }
  this._wisps(eye,origin,t);
 }
 _wisps(eye,origin,t){const max=this.o.steps<=4?2:this.o.quality==='high'?8:5;let n=0;
  for(let j=1;j<=PUFF_N&&n<max;j++){const p=this.puffs[(this.pi+PUFF_N-j)%PUFF_N],age=t-p.t;if(age<0||age>=p.life)continue;
   this.pos.copy(p.v).addScaledVector(p.wind,age);const dist=eye.distanceTo(this.pos);if(dist<3.||dist>1050)continue;
   const raw=this.o.sampleDensity(this.pos);if(raw<=.015)continue;const w=age/p.life,a=p.gain*sm(0,.16,w)*(1-sm(.43,1,w))*sm(3,11,dist)*(1-sm(530,1050,dist))*sm(.015,.32,raw);
   if(a<.007)continue;this.pos.sub(origin);for(let k=0;k<4;k++){const j=n*4+k;this.pa.setXYZ(j,this.pos.x,this.pos.y,this.pos.z);this.fa.setXYZW(j,p.rad*(.67+.72*w),p.angle+.10*w,a,p.phase+.21*w);}n++;
  }
  this.stats.wisps=n;this.stats.drawCalls=n?1:0;this.mesh.visible=!!n;this.mesh.geometry.setDrawRange(0,n*6);
  if(n){this.pa.needsUpdate=true;this.fa.needsUpdate=true;this.mesh.material.uniforms.uDay.value=sm(-.16,.35,this.a.copy(eye).normalize().dot(this.o.sun));}
 }
 dispose(){this.reset();this.mesh.removeFromParent();this.mesh.material.dispose();this.mesh.geometry.dispose();}
}

// AERA-03 C1b + C1c. Conservative support for individual transformed RED atlas lookups,
// NOT a macrocell skip along the ray. Full optical/scatter queries retain their original GBA.
export function cloudColumnAtlasEligible(t){
 const l=t?.userData?.layout,i=t?.source?.data;
 return Boolean(t?.isDataTexture && l?.nx===80&&l.ny===64&&l.nz===56&&l.columns===8&&l.rows===7&&l.families===4&&
  i?.width===640&&i.height===1792&&i.data instanceof Uint8Array&&i.data.length===640*1792*4&&
  t.type===T.UnsignedByteType&&t.format===T.RGBAFormat&&(t.internalFormat===null||t.internalFormat==='RGBA8')&&
  t.colorSpace===T.NoColorSpace&&t.minFilter===T.LinearFilter&&t.magFilter===T.LinearFilter&&t.wrapS===T.ClampToEdgeWrapping&&t.wrapT===T.ClampToEdgeWrapping&&
  t.anisotropy===1&&t.flipY===false&&t.premultiplyAlpha===false&&t.generateMipmaps===false&&t.mipmaps?.length===0);
}
export function buildCloudColumnMask(bytes){
 if(!(bytes instanceof Uint8Array)||bytes.length!==640*1792*4)throw RangeError('Expected packed 640x1792 RGBA8 cloud atlas');
 // Per slice: one pixel of halo read with GLOBAL packed-image clamp, not local slice clamp.
 // 82*66=5412 maximum prefix count fits uint16. The left/top zero padding is never overwritten.
 const out=new Uint16Array(20*14*4),prefix=new Uint16Array(83*67),pitch=83;
 for(let k=0;k<4;k++)for(let z=0;z<56;z++){
  const ox=(z%8)*80,oy=((z>>3)+k*7)*64;
  for(let sy=0;sy<66;sy++){
   const gy=Math.max(0,Math.min(1791,oy+sy-1)),row=(sy+1)*pitch,prev=sy*pitch;let sum=0;
   for(let sx=0;sx<82;sx++){
    const gx=Math.max(0,Math.min(639,ox+sx-1));sum+=+(bytes[(gy*640+gx)*4]!==0);
    prefix[row+sx+1]=prefix[prev+sx+1]+sum;
   }
  }
  // Conservative XY footprint [4b-1, min(N-1,4b+4)+1]; z [4b-1,4b+5] clipped to slices.
  const first=Math.max(0,Math.ceil((z-5)/4)),last=Math.min(13,Math.floor((z+1)/4));
  for(let x=0;x<20;x++){
   const lo=x*4,hi=Math.min(79,(x+1)*4)+3;let word=0;
   for(let y=0;y<16;y++){
    const low=y*4*pitch,high=(Math.min(63,(y+1)*4)+3)*pitch;
    if(prefix[high+hi]-prefix[low+hi]-prefix[high+lo]+prefix[low+lo]>0)word|=(1<<y);
   }
   if(word)for(let b=first;b<=last;b++)out[x+20*(b+14*k)]|=word;
  }
 }
 return out;
}
// Specialize ONLY the known stock red-only sites. Reuse the complete original field body
// so the lens, young family, pileus, mamma and erosion are computed at the normal location.
// If a source anchor drifts, fail outside production/default before assigning any candidate material.
function makeCloudColumn2Fragment(native){
 // A runtime tripwire for unexpected density/consumer source changes; the release manifest
 // separately pins full modules by SHA-256. This small checksum is NOT an integrity/authentication API.
 const tail=native.slice(native.indexOf('vec2 atlasUV('));let h=2166136261;
 for(let i=0;i<tail.length;i++)h=Math.imul(h^tail.charCodeAt(i),16777619);
 if(tail.length!==30588||(h>>>0)!==0x913affd4||(tail.match(/\bfield\s*\(/g)||[]).length!==15)
  throw Error('Unreviewed atlas, field or optical consumer source');
 const once=(s,a,b)=>{
  const i=s.indexOf(a);if(i<0||s.indexOf(a,i+a.length)>=0)throw Error('Unknown cloud shader contract: '+a);
  return s.slice(0,i)+b+s.slice(i+a.length);
 };
 const between=(s,a,b)=>{
  const i=s.indexOf(a),j=s.indexOf(b,i+a.length);if(i<0||j<0||s.indexOf(a,i+a.length)>=0||s.indexOf(b,j+b.length)>=0)throw Error('Unknown cloud shader range');
  return s.slice(i,j);
 };
 const atlas=between(native,'vec4 atlasField(vec3 p,float k){','// Compact pulse cell');
 const field=between(native,'vec4 field(vec3 q){','// Invert the monotone');
 let lookup=once(atlas,'vec4 atlasField(','vec4 atlasRedField(');
 lookup=once(lookup,'float z=p.z*55.',`
  ivec3 bc=ivec3(floor(p*vec3(79.,63.,55.)/4.));int ci=bc.z+14*int(k),key=bc.x+20*ci;
  uint activeWord;
  if(int(k)==3){
   if(youngCol!=key){youngCol=key;youngWord=texelFetch(uMask,ivec2(bc.x,ci),0).r;}
   activeWord=youngWord;
  }else{
   if(lastCol!=key){lastCol=key;colWord=texelFetch(uMask,ivec2(bc.x,ci),0).r;}
   activeWord=colWord;
  }
  if(((activeWord>>uint(bc.y))&1u)==0u)return vec4(0.);
  float z=p.z*55.`);
 lookup=once(lookup,'texture2D(uVolume,atlasUV(p.xy,i,k))','textureLod(uVolume,atlasUV(p.xy,i,k),0.)');
 lookup=once(lookup,'texture2D(uVolume,atlasUV(p.xy,min(55.,i+1.),k))','textureLod(uVolume,atlasUV(p.xy,min(55.,i+1.),k),0.)');
 const alternative=once(field,'vec4 field(','vec4 redField(').replaceAll('atlasField(','atlasRedField(');
 const insert='uniform highp usampler2D uMask;\nint lastCol=-1;uint colWord=0u;int youngCol=-1;uint youngWord=0u;\n'+lookup+'\n'+alternative;
 let out=once(native,'// Invert the monotone',insert+'// Invert the monotone');
 for(const prefix of ['vec4 prior=','vec4 now=','vec4 middle=','float n1=',',n2=',',n3=','float n4=','float longT='])out=once(out,prefix+'field(',prefix+'redField(');
 if(!out.includes('vec4 f=field(traceEye+dir*ts);'))throw Error('Missing unmodified full scatter lookup');
 return out;
}

// Four overlapping local boxes cover every positive trilinear sample.
// The original sample grid and extinction are unchanged, even inside a
// cloud. This is intentionally a superset for morphing storm templates.
const shearAt=y=>(y-.30)*(.74+.26*y);
export function writeCloudBands(shapes,o,low,high){
 const bands=shapes?.[o.tmpl]?.bands,storm=o.tmpl===1;
 const m=o.morph,dx=1/(NX-1),dy=1/(NY-1),dz=1/(NZ-1);
 for(let i=0;i<4;i++){
  const a=bands?.[i],lo=low[i],hi=high[i];
  if(!a||(storm&&!shapes[3]?.bands?.[i])){lo.setScalar(-1);hi.setScalar(2);continue;}
  if(a.lo[1]>a.hi[1]&&o.ac){lo.setScalar(-3);hi.setScalar(-2);continue;}
  lo.fromArray(a.lo);hi.fromArray(a.hi);
  if(storm){
   // The growing anvil stretches only the lookup x coordinate. The
   // pendants displace the lookup upwards, never below the query.
   lo.x=Math.min(lo.x,.465);
   if(m[2]>.002&&hi.y+dy>.45)lo.y-=.148*m[2];
   if(m[0]<.999){
    const young=shapes[3].bands[i];
    lo.x=Math.min(lo.x,young.lo[0]-.072);hi.x=Math.max(hi.x,young.hi[0]-.072);
    lo.y=Math.min(lo.y,young.lo[1]);hi.y=Math.max(hi.y,young.hi[1]);
    lo.z=Math.min(lo.z,young.lo[2]);hi.z=Math.max(hi.z,young.hi[2]);
   }
   if(i===3&&m[3]>.002){
    // Analytic pileus including its elliptical feather and vertical oscillation.
    lo.x=Math.min(lo.x,.156);lo.y=Math.min(lo.y,.736);lo.z=Math.min(lo.z,.286);
    hi.x=Math.max(hi.x,.638);hi.y=1;hi.z=Math.max(hi.z,.644);
   }
  }
  if(o.ac){
   // The quilt repeats horizontally and the two lenses are independent.
   lo.x=lo.z=0;hi.x=hi.z=1;
   if(i===1){lo.y=.18;hi.y=.72;}
  }
  lo.x-=dx;lo.y-=dy;lo.z-=dz;hi.x+=dx;hi.y+=dy;hi.z+=dz;
  // Monotone on the whole proxy, including the small adverse bend just
  // outside its ends. Pad any clamped face extending beyond the unit box.
  const a0=shearAt(lo.y),a1=shearAt(hi.y);
  lo.x=lo.x<=0?-.1:lo.x+Math.min(o.leanX*a0,o.leanX*a1);
  hi.x=hi.x>=1?1.1:hi.x+Math.max(o.leanX*a0,o.leanX*a1);
  lo.z=lo.z<=0?-.1:lo.z+Math.min(o.leanZ*a0,o.leanZ*a1);
  hi.z=hi.z>=1?1.1:hi.z+Math.max(o.leanZ*a0,o.leanZ*a1);
  if(lo.y<=0)lo.y=-.1;
  if(hi.y>=1)hi.y=1.1;
  lo.addScalar(-.0006);hi.addScalar(.0006);
 }
}

export class CloudVolumes{
 constructor(scene,sun,weather,options=null){
  // Local 3D extinction owns its density atlas; borrows weather and solar state.
  this.weather=weather;this.sun=sun;this.seed=weather?.seed>>>0;this.group=new T.Group();this.group.name='Local convective volumes · world-anchored';if(scene)scene.add(this.group);this._moon=V();this._terrainStill=V();this._terrainFlow=V();this._terrainAnchor=V();
  // The optional column-mask preflight needs CPU texels immediately.
  // Normal launches only need the material for shader compilation.
  const bake=options?.acceleration!=='column2'?options?.atlasWork:null;
  this.atlas=volumeAtlas(bake?null:bakeCloudAtlas());
  const want=options?.acceleration==='column2',state=this.acceleration={requested:want?'column2':'native',active:'native',reason:want?'checking':'not-requested',driverLinked:false,maskBytes:0,setupMs:0};
  let support=null;
  const start=want?performance.now():0;
  if(want){
   const renderer=options.renderer,gl=renderer?.getContext?.();
   if(!renderer?.capabilities?.isWebGL2||!gl||typeof gl.texStorage2D!=='function'||typeof renderer.initTexture!=='function')state.reason='webgl2-required';
   else if(renderer.capabilities.precision!=='highp'||!gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER,gl.HIGH_FLOAT)?.precision)state.reason='highp-required';
   else if(!cloudColumnAtlasEligible(this.atlas))state.reason='atlas-contract';
   else if(T.REVISION!=='162')state.reason='unverified-renderer-revision';
   else{
    try{const shader=makeCloudColumn2Fragment(FRAG);
     const mask=new T.DataTexture(buildCloudColumnMask(this.atlas.image.data),20,56,T.RedIntegerFormat,T.UnsignedShortType);
     mask.internalFormat='R16UI';mask.wrapS=mask.wrapT=T.ClampToEdgeWrapping;mask.minFilter=mask.magFilter=T.NearestFilter;
     mask.generateMipmaps=false;mask.flipY=false;mask.unpackAlignment=1;mask.needsUpdate=true;mask.name='AERA red-density column support B4 · R16UI';
     support={shader,mask,maskRevision:mask.version,maskSource:mask.source,maskSourceRevision:mask.source.version,maskBytes:mask.image.data,atlas:this.atlas,revision:this.atlas.version,source:this.atlas.source,sourceRevision:this.atlas.source.version,bytes:this.atlas.image.data,renderer,gl};
    }catch(e){state.reason='mask-or-shader-contract';}
   }
  }
  this._column2=support;
  this.g=new T.BoxGeometry(1,1,1);this.g.deleteAttribute('normal');this.g.deleteAttribute('uv');
  const ind=this.g.index.array;for(let i=0;i<ind.length;i+=3){const t=ind[i+1];ind[i+1]=ind[i+2];ind[i+2]=t;} // Exit faces, single pass, also inside.
  this.g.clearGroups();this._v=V();this._point=V();this._occluders=Array.from({length:6},()=>new T.Vector4());this._m=new T.Matrix4();this._local=V();this._rad=V();this._chunk='';this._fairChunk='';this._fair=[];this._global=[];this._near=[];this._live=[];
  this._home=V().set(Math.cos(30.87*Math.PI/180)*Math.cos(17.30*Math.PI/180),Math.sin(30.87*Math.PI/180),-Math.cos(30.87*Math.PI/180)*Math.sin(17.30*Math.PI/180));
  this._homeEast=V().set(this._home.z,0,-this._home.x).normalize();const north=V().crossVectors(this._home,this._homeEast);
  this._forward=north.clone().multiplyScalar(-Math.SQRT1_2).addScaledVector(this._homeEast,Math.SQRT1_2);
  this._right=this._homeEast.clone().multiplyScalar(-Math.SQRT1_2).addScaledVector(north,-Math.SQRT1_2);
  const rd=rng(this.seed^0x33c26);const patchSeed=rng(this.seed^0x7ca24521);this._patchShift=[TAU*patchSeed(),TAU*patchSeed(),TAU*patchSeed()];
  // One approachable rain feeder and real coastal storm keep the established
  // route. Its retrospective fair-weather bank sits on the third seeded front.
  this._coast=(weather?.cells||[]).map((c,i)=>fixture('front-'+i,i===1?3:i===0?1:0,'coast-front',V(),i,rd,i!==2));
  if(this._coast[0]){const q=fixture('coast-fair',0,'coast-flank',V(),0,rd);q.along=-4500-1700*rd();q.across=(rd()<.5?-1:1)*(2000+2000*rd());this._coast.push(q);}
  this.trilinear=!support&&options?.cloudTile?nativeVolumeTexture(this.atlas):null;
  this.clearance=this.trilinear?nativeClearanceTexture(this.trilinear.image.data):null;
  this.ownsBillows=!options?.billows;
  this.billows=this.trilinear?(options?.billows??createCloudBillows()):null;
  for(let i=0;i<QUAL.high[0];i++){
   const m=new T.ShaderMaterial({uniforms:{uDeckFog:options?.deckFog??{value:new T.Vector4(0,1e8,0,0)},uStormCover:{value:0},uGroundLocal:{value:new T.Matrix3().multiplyScalar(0)},uGroundReturn:{value:V().set(.09,.091,.104)},uEye:{value:V()},uDims:{value:V()},uSunLocal:{value:V()},uProxyMSL:{value:0},uAerialEyeMSL:{value:0},uMorph:{value:new T.Vector4(1,1,0,0)},uAc:{value:new T.Vector2(0,0)},uMoonLocal:{value:new T.Vector4(0,-1,0,0)},uVolume:{value:this.atlas},uFineField:{value:options?.cloudTile??this.atlas},uShear:{value:new T.Vector2()}, uErode:{value:options?.cloudTile?1:0},uKind:{value:0},uTemplate:{value:0},uShallow:{value:0},uLean:{value:new T.Vector2()},uOpacity:{value:0},uSteps:{value:8},uEvolution:{value:new T.Vector4()},uMistGain:{value:0},uMistHead:{value:new T.Vector4()},uMistMid:{value:new T.Vector4()},uMistEnd:{value:new T.Vector4()}},
    vertexShader:VERT,fragmentShader:FRAG,transparent:true,side:T.FrontSide,depthTest:true,depthWrite:false});
   if(this.trilinear){
    // Keep the define order stable across tier changes and slot re-use.
    // Three omits false defines from the shader but keys on their order.
    m.defines={VOLUME_3D:1,COMPACT_VOLUME:false,MATURE_VOLUME:false};
    m.uniforms.uTrilinear={value:this.trilinear};m.uniforms.uBillows={value:this.billows};
    m.uniforms.uClearance={value:this.clearance};
    m.uniforms.uBandLow={value:Array.from({length:4},()=>V().setScalar(-1))};
    m.uniforms.uBandHigh={value:Array.from({length:4},()=>V().setScalar(2))};
   }
   if(support){m.fragmentShader=support.shader;m.uniforms.uMask={value:support.mask};}
   const o=new T.Mesh(this.g,m);o.frustumCulled=true;o.visible=false;o.renderOrder=4.4;this.group.add(o);
  }
  if(support){
   // Preflight THIS material/program and the active scene, before its first draw. No extra render target, draw or pass.
   // renderer.properties.currentProgram is deliberately pinned to r162. Unrecognized shape fails closed.
   try{
    support.renderer.compile(this.group,options.camera||new T.PerspectiveCamera(),scene||new T.Scene());
    const programs=new Set(this.group.children.map(o=>support.renderer.properties.get(o.material).currentProgram?.program));
    const linked=programs.size>0&&[...programs].every(p=>p&&support.gl.getProgramParameter(p,support.gl.LINK_STATUS)&&support.gl.getUniformLocation(p,'uMask')!==null);
    if(!linked)this._fallbackColumn2('program-link');
    else{
     // Upload the two immutable images from the SAME CPU revision. Do not call gl.getError: it would consume unrelated errors.
     support.renderer.initTexture(this.atlas);support.renderer.initTexture(support.mask);
     state.active='column2';state.reason='validated';state.driverLinked=true;state.maskBytes=support.mask.image.data.byteLength;
     const restore=()=>this._fallbackColumn2('context-lost');
     support.onLost=restore;support.renderer.domElement?.addEventListener?.('webglcontextlost',restore);
     // Extra draw-time guards are installed ONLY on this opt-in version.
     for(const obj of this.group.children)obj.onBeforeRender=r=>r!==support.renderer?this._fallbackColumn2('renderer-changed'):this._checkColumn2(obj.material);
    }
   }catch(e){this._fallbackColumn2('program-preflight-or-upload');}
  }
  if(want)state.setupMs=performance.now()-start;
  this.passage=new CloudPassage(this,scene);this.stats={acceleration:state,quality:'medium',visibleCells:0,candidates:0,maxCells:5,steps:8,immersion:0,atlasBytes:this.atlas.image.data?.byteLength??0,atlasSource:bake?'pending':'local'};this.setQuality('medium');
  this.ready=bake?bake.ready.then(result=>{
   if(this._cloudDisposed)return;
   const {data,shapes}=result??bakeCloudAtlas();
   this.atlas.image.data=data;this.atlas.userData.shapes=shapes;this.atlas.needsUpdate=true;
   if(this.trilinear){
    this.trilinear.image.data=repackVolume(data);
    this.trilinear.needsUpdate=true;
    this.clearance.image.data=clearanceMap(this.trilinear.image.data);
    this.clearance.needsUpdate=true;
   }
   this.stats.atlasBytes=data.byteLength;
   this.stats.atlasSource=result?.source??(result?'worker':'fallback');
  }):null;
 }
 _fallbackColumn2(reason){
  const c=this._column2;if(!c)return;
  // Drop once; the next normal draw compiles the ORIGINAL shader, never retry the failed variant.
  this._column2=null;
  if(c.onLost)c.renderer.domElement?.removeEventListener?.('webglcontextlost',c.onLost);
  for(const ob of this.group.children){const m=ob.material;ob.onBeforeRender=T.Object3D.prototype.onBeforeRender;if(c.renderer.properties?.get(m)?.currentProgram)m.dispose();m.fragmentShader=FRAG;delete m.uniforms.uMask;m.needsUpdate=true;}
  c.mask.dispose();Object.assign(this.acceleration,{active:'native',reason,driverLinked:false,maskBytes:0});
 }
 _checkColumn2(material=null){
  const c=this._column2;if(!c)return;
  const a=this.atlas;
  if(a!==c.atlas||a.version!==c.revision||a.source!==c.source||a.source?.version!==c.sourceRevision||a.image?.data!==c.bytes||!cloudColumnAtlasEligible(a))
   this._fallbackColumn2('atlas-changed');
  else if(c.mask.version!==c.maskRevision||c.mask.source!==c.maskSource||c.mask.source?.version!==c.maskSourceRevision||c.mask.image?.data!==c.maskBytes||
    c.mask.image.width!==20||c.mask.image.height!==56||c.mask.internalFormat!=='R16UI'||c.mask.format!==T.RedIntegerFormat||c.mask.type!==T.UnsignedShortType||
    c.mask.minFilter!==T.NearestFilter||c.mask.magFilter!==T.NearestFilter||c.mask.flipY!==false||c.mask.generateMipmaps||c.mask.mipmaps?.length!==0||
    c.mask.anisotropy!==1||c.mask.premultiplyAlpha||c.mask.colorSpace!==T.NoColorSpace||c.mask.wrapS!==T.ClampToEdgeWrapping||c.mask.wrapT!==T.ClampToEdgeWrapping)
   this._fallbackColumn2('mask-changed');
  else if(material){
   const u=material.uniforms,k=u.uTemplate?.value;
   if(u.uVolume?.value!==a||u.uMask?.value!==c.mask||!Number.isInteger(k)||k<0||k>3)this._fallbackColumn2('uniform-contract');
  }
 }
 setQuality(name='medium'){const n=Object.hasOwn(QUAL,name)?name:'medium',q=QUAL[n];
  // Compile the long scatter loop only for the two explicit fidelity presets.
  // Economy and balanced share the same compact loop for each field variant.
  if(this.trilinear)for(const {material:m} of this.group.children){
    if(!!m.defines.COMPACT_VOLUME===(q[1]<4))continue;
    m.defines.COMPACT_VOLUME=q[1]<4?1:false;
    m.needsUpdate=true;
  }
  this.quality=n;this.cap=q[0];this.steps=q[1];this.range=q[2];this.stats.quality=n;this.stats.maxCells=this.cap;this.stats.steps=this.steps;this.stats.maxStormSteps=this.steps<4?(this.steps===2?25:32):Math.ceil(Math.min(88,Math.max((NX-1)*lerp(.52,.89,sm(4,12,this.steps)),Math.max(17,this.steps*3.5)+this.steps*4)));return this;}
 _grid(u){const xx=Math.floor(u.x*R/GRID),yy=Math.floor(u.y*R/GRID),zz=Math.floor(u.z*R/GRID),key=xx+','+yy+','+zz;if(key===this._chunk)return;this._chunk=key;this._global=[];
  for(let a=xx-2;a<=xx+2;a++)for(let b=yy-2;b<=yy+2;b++)for(let c=zz-2;c<=zz+2;c++){
   const h=boundSeed(a,b,c,this.seed),r=rng(h),v=V().set((a+.14+.72*r())*GRID,(b+.14+.72*r())*GRID,(c+.14+.72*r())*GRID),l=v.length();
   if(Math.abs(l-R)>GRID*.46)continue;v.multiplyScalar(1/l);
   // The coastal synthetic front has its own seeded positions, never double it.
   if(v.distanceToSquared(this._home)*R*R<27000**2)continue;
   const t=r(),species=t<.25?0:t<.70?1:t<.86?2:3;
   this._global.push(fixture('cell-'+h,species,'regional',v,-1,r));
  }
 }
 _fairGrid(u){const xx=Math.floor(u.x*R/FAIR_GRID),yy=Math.floor(u.y*R/FAIR_GRID),zz=Math.floor(u.z*R/FAIR_GRID),key=xx+','+yy+','+zz;if(key===this._fairChunk)return;this._fairChunk=key;this._fair=[];
  for(let a=xx-2;a<=xx+2;a++)for(let b=yy-2;b<=yy+2;b++)for(let c=zz-2;c<=zz+2;c++){
   const h=boundSeed(a,b,c,this.seed^0xe42f504f),r=rng(h),crest=r()<.46;
   const v=V().set((a+.12+.76*r())*FAIR_GRID,(b+.12+.76*r())*FAIR_GRID,(c+.12+.76*r())*FAIR_GRID),l=v.length();if(Math.abs(l-R)>.45*FAIR_GRID)continue;
   v.multiplyScalar(1/l);if(v.distanceToSquared(this._home)*R*R<9000**2)continue;
   if(crest){
    // Potential turrets over a moist bank. Reuse the unused cells, while
    // leaving the seed sequence of existing shallow and ice banks intact.
    const o=fixture('crest-'+h,1,'regional-crest',v,-1,r,true);
    o.base=o.seedBase=1080+520*r();this._fair.push(o);
   }else this._fair.push(fixture('fair-'+h,0,'regional-bank',v,-1,r));
  }
 }
 _coastAt(o,t){const wx=this.weather;if(wx?.frontDirection){wx.frontDirection(o.tag,t,o.up);if(o.along)o.up.addScaledVector(this._forward,o.along/R).addScaledVector(this._right,o.across/R).normalize();return;}
  // Compatibility with the unmodified V17 weather API. Read the public bound
  // weather drift uniform rather than starting a separate time/noise model.
  const c=wx.cells[o.tag],dr=wx._bound?.uniforms?.wxDrift?.value,k=1000/R;
  o.up.copy(this._home).addScaledVector(this._forward,(c.x+(dr?.x||0)+(o.along||0)*.001)*k).addScaledVector(this._right,(c.y+(dr?.y||0)+(o.across||0)*.001)*k).normalize();
 }
 // A low-frequency seeded mesoscale envelope controls *whether cells exist*.
 // No noise is attached to screen coordinates or to the position of the viewer.
 _patch(up,t){const x=up.x,y=up.y,z=up.z,b=this._patchShift,
  a=Math.sin((.43*x+.70*y-.57*z)*185.+b[0]+t*.000042),
  c=Math.sin((-.64*x+.39*y+.66*z)*407.+b[1]-.40*a+t*.000063),
  d=Math.sin((.76*x-.41*y+.47*z)*621.+b[2]+.48*c-t*.000115);
  return sat(.50+.23*a+.18*c+.09*d);}
 _stage(o,at,eyeAlt,t,skyfade){
  const fixed=o.where==='coast-front',coastal=fixed||o.where==='coast-flank';
  if(coastal)o.nominal.copy(o.up);else o.up.copy(o.nominal);
  const coarse=o.nominal.distanceTo(at)*R;if(coarse>CANDIDATE_LIMIT+6700)return;
  const wx=this.weather,nom=o.nominal;
  const age0=t/o.life+o.phase/TAU,cycle=Math.floor(age0),phase=age0-cycle;
  if(!fixed&&o.windCycle!==cycle){
   // Use one deterministic weather sample for this cloud generation, not the
   // frame's gust multiplied by a long age. No incremental drift or teleport
   // as the camera bounces between grids; no high-frequency shape jitter.
   const layer=o.ac?o.seedBase:o.type===3?3800:1900;
   if(wx.steeringWindAt)wx.steeringWindAt(nom,layer,o.wind);
   else {const birth=(cycle-o.phase/TAU)*o.life;o.windSample=wx.sample(this._point.copy(nom).multiplyScalar(R+layer),birth,o.windSample||undefined);o.wind.copy(o.windSample.wind);wx._setTime?.(t);}
   o.wind.addScaledVector(nom,-nom.dot(o.wind));o.windCycle=cycle;
  }
  // Position on the named coastal front is anchored to the existing weather.
  // Its vapor, however, evolves; t=60 reproduces the mature reference case.
  const anchored=fixed&&!o.kind,cp=fixed&&o.kind?((.54+(t-60)/o.life)%1+1)%1:phase;
  if(anchored){o.lifecycleStage='anchored';o.lifecyclePhase=null;}else{
   o.lifecyclePhase=cp;o.lifecycleStage=cp<.12?'forming':cp<.34?'growing':cp<.67?'mature':cp<.86?'eroding':'dissipating';}
  const grow=anchored?1:sm(.045,.34,cp),erode=anchored?0:sm(.65,.94,cp),fragment=anchored?0:sm(.79,.949,cp);
  o.evo[0]=1-grow;o.evo[1]=erode;o.evo[2]=fragment;o.evo[3]=o.phase+.72*cp;
  // Population bounds are maintained, while the *same cloud* first develops
  // upward, then spreads horizontally and becomes a lower, fragmenting residue.
  o.extentAge=1-(1-grow)*(o.kind?.15:.19)-erode*(o.kind?.08:.105);
  o.footprintAge=fixed?1:.83+.17*sm(.055,.51,phase)+.044*erode;
  o.lifecycle=anchored?1:sm(.005,.15,cp)*(1-sm(.78,.995,cp));if(o.lifecycle<.0003)return;
  if(!fixed){const ws=o.wind.length(),range=o.type===0?3900:6500;
   const advance=ws>.05?range*Math.tanh(((phase-.5)*o.life)*ws/range)/ws:0;
   o.up.copy(nom).addScaledVector(o.wind,advance/R).normalize();}
  const arc=o.up.distanceTo(at)*R;
  // A tiny cloud that is many tens of kilometres away is subpixel; retain
  // regional sheets at that scale and spend local draws near individual puffs.
  const crest=o.where==='regional-crest';
  // The farthest traveller moves 6.5 km. Fade to zero before a grid shift
  // can evict a visible candidate (2.12 * 14.2 km to the next grid).
  const range=crest?21800:o.type===0?Math.min(this.range,12500+2.7*o.wNom):this.range;
  if(arc>=Math.min(CANDIDATE_LIMIT,range))return;
  const w=this.weather;o.wx=w.sample(this._point.copy(o.up).multiplyScalar(R+(o.ac?o.seedBase:1450)),t,o.wx||undefined);
  // Local clouds obey the regional humidity cut *exactly*. Even a geometrically
  // possible lattice cell does not become a visible object in a clear mass.
  const presence=o.wx.cloudPresence??sm(.32,.68,o.wx.humidity);if(presence<=0)return;
  const patch=this._patch(o.up,t),p=sat(.64*presence+.36*patch),th=o.birthGate+(o.type===0?(o.tmpl===2?.09:-.14):o.type===2?.15:0);
  // Moisture alone does not imply widespread lifting. Some broad, seeded
  // buoyant-air basins favour only isolated deep storms; otherwise clear
  // surroundings are possible. This is a world field, not a camera count rule.
  const n=o.up,bias=this._patchShift;
  const org=.50+.31*Math.sin((.73*n.x-.64*n.y+.19*n.z)*57.+bias[1]+t*.000021)+.19*Math.sin((-.28*n.x+.36*n.y+.89*n.z)*93.+bias[2]-t*.000016);
  const isolated=(1-sm(.22,.46,org))*sm(.67,.865,o.wx.humidity);
  const admission=crest?sm(.62,.90,o.wx.humidity)*sm(.39,.74,p)*(.91-.34*isolated):
    (fixed?1:sm(th,th+.185,p))*(o.kind||fixed?1:1-isolated);
  if(admission<=0)return;
  const chill=o.phase+t*(o.kind?.0019:.0038);
  o.breath=1+(o.kind?.012:o.type===0?.028:.023)*(.68*Math.sin(chill)+.32*Math.sin(1.63*chill+.71*o.phase));
  // Ground context affects only a pre-existing moist regional candidate.
  // Existing seed placement/advection/dry gates remain authoritative. A
  // source revision invalidates cached ridge data; no per-frame terrain sweep.
  if(!coastal&&o.type!==3&&wx.cloudTerrainAt){
   if(o.landRevision!==wx.cloudTerrainRevision){
    o.landProbe=wx.cloudTerrainAt(nom,o.wind,o.landProbe||{});o.landRevision=wx.cloudTerrainRevision;
   }
   if(o.landProbe){
    const h=o.landProbe.elevationM,moist=sm(.48,.80,o.wx.humidity);
    o.ridgeLift=o.landProbe.windwardLiftIndex*moist;
    // Moist upslope flow lowers the condensation level relative to ground.
    // This is visual environment art, not diagnosed parcel thermodynamics.
    o.terrainOffsetM=h*sm(220,1300,h)-.38*o.seedBase*o.ridgeLift;
    o.base=o.seedBase+o.terrainOffsetM;
   }
  }
  if(o.kind){
   // A future storm is not born with an anvil. Sunlight, humidity and upper
   // wind remain shared game state; this is an optical life history, not CFD.
   const vigor=fixed?1:sat(.16+.77*sm(.809,.976,o.wx.humidity)+.145*Math.sin(o.phase*2.3+.32));
   const build=sm(.140,.458,cp),capable=sm(.41,.85,vigor);
   const cb=build*capable*(1.-.42*erode),incus=sm(.312,.513,cp)*sm(.53,.87,vigor)*(1.-.63*fragment);
   o.morph[0]=cb;o.morph[1]=incus;
   o.morph[2]=sm(.54,.66,cp)*(1-sm(.82,.94,cp))*incus*capable*sm(.58,.89,o.wx.humidity);
   o.morph[3]=sm(.17,.25,cp)*(1-sm(.338,.476,cp))*sm(.57,.86,vigor);
   o.thermalPotential=vigor;o.extentAge=(.035+.965*sm(.100,.530,cp)-.37*erode)*(.42+.58*vigor);
   o.footprintAge=(.14+.86*sm(.09,.48,cp)+.075*erode)*(.55+.45*vigor);
   o.convectiveStage=cp<.12?'formation':cp<.23?'growth':cp<.373||capable<.48&&cp<.65?'congestus':cp<.47?'cumulonimbus':cp<.65?'anvil':cp<.813?'weakening':cp<.928?'fragmentation':'dissipation';
   o.visualGenus=cb>.42&&vigor>.55?'Cb':'Cu';o.visualSpecies=o.visualGenus==='Cb'?(incus>.63?'capillatus':'calvus'):(cp<.145?'humilis':cp<.23?'mediocris':'congestus');
  }else if(o.ac){
   // Anchored lenses require substantial relief AND coherent flow across a
   // real uphill sample. Flat terrain, calm air and dry air cannot create a lens.
   const ridge=o.landProbe?.windwardLiftIndex||0,alt=o.landProbe?.elevationM||0,ws=o.wind.length();
   o.acLens=sm(.055,.35,ridge)*sm(450,1250,alt)*sm(5.,12.,ws)*sm(.42,.79,o.wx.humidity);
   // Wave lens stays fixed over the terrain; ordinary mid-level puffs advect.
   if(o.acLens>0){
    // The windward slope supplies a mountain barrier; the standing crest
    // that forms the lens sits a short distance DOWNWIND of that barrier.
    // This distance is a visual approximation, not a solved gravity wave.
    o.up.lerp(o.nominal,o.acLens).addScaledVector(o.wind,o.acLens*(1100+1250*o.acLens)/(R*Math.max(1.,ws))).normalize();
    o.wx=wx.sample(this._point.copy(o.up).multiplyScalar(R+o.seedBase),t,o.wx);
    if((o.wx.cloudPresence??sm(.32,.68,o.wx.humidity))<=0)return;
   }
   o.visualSpecies=o.acLens>=.48?CLOUD_SPECIES.AcLenticularis.name:'floccus';
  }
  if(o.kind)o.base=o.seedBase;
  prepareShape(o,this.atlas,o.wx.humidity);
  if(o.kind&&wx.cloudTerrainAt){
   // The selected juvenile cell may sit over a mountain. Use the same actual
   // terrain as collision, at the proxy anchor AND the centre of its feeder;
   // a high point at the edge of a km-wide mature anvil is allowed to pierce it.
   // Passing zero wind requests only elevation from the existing surface API.
   o.deepGround=wx.cloudTerrainAt(o.up,this._terrainStill,o.deepGround||{});
   let ground=o.deepGround.elevationM;
   if(wx.steeringWindAt){
    const dir=wx.steeringWindAt(o.up,o.seedBase+o.extent,this._terrainFlow);
    dir.addScaledVector(o.up,-o.up.dot(dir));const speed=dir.length();
    if(speed>1){const tower=this._terrainAnchor.copy(o.up).addScaledVector(dir,-.118*o.w/(R*speed)).normalize();
     o.towerGround=wx.cloudTerrainAt(tower,this._terrainStill,o.towerGround||{});ground=Math.max(ground,o.towerGround.elevationM);}
   }
   const reserve=Math.min(590,310+.20*o.seedBase),needed=Math.max(0,ground+reserve-o.base);
   // Set the condensation level above the mountain when the whole young
   // cloud would be underground. Once its raw crown clears the ridge by
   // enough, recover the original broad front and coastal storm. Transition
   // width >= 2*offset keeps the top monotonic as the cell grows at fixed relief.
   const rawClear=o.top-ground,width=Math.max(2600,2.05*needed);
   const lift=needed*(1-sm(reserve+120,reserve+120+width,rawClear));
   o.deepTerrainMSL=ground;o.terrainOffsetM=lift;o.base+=lift;o.top+=lift;o.proxyBase+=lift;
  }
  if(o.ac&&o.acLens>.01){o.w*=1.+.47*o.acLens;o.d*=1.-.30*o.acLens;}
  if(o.ridgeLift>.001){o.w*=1.+.22*o.ridgeLift;o.d*=1.-.08*o.ridgeLift;}
  const dist=Math.hypot(arc,Math.max(0,eyeAlt-o.top));if(dist>=range)return;
  const rho=o.kind?sm(.805,.975,o.wx.humidity):presence*(.64+.36*sm(.37,.78,o.wx.humidity));
  // Below a saturated bank the upper turrets are screened by its base.
  // Ease the transition as the eye rises through the moist column.
  const clear=crest?sm(o.base-100,o.base+320,eyeAlt):1;
  const alpha=skyfade*(1-sm(range*.64,range,dist))*rho*admission*o.lifecycle*clear;if(alpha<.001)return;
  o.dist=dist;o.score=(o.type===0?4200+dist*1.52:dist)*(o.where==='coast-front'?(o.kind?.65:.88):1);o.opacity=alpha;
  tangent(o.up,o.angle,o.x,o.z);
  if(o.ac&&o.acLens>.01&&o.wind.lengthSq()>1.){
   // Lens elongates across the mountain-wave propagation direction.
   const side=this._point.crossVectors(o.up,o.wind).normalize();if(side.dot(o.x)<0.)side.negate();
   o.x.lerp(side,o.acLens).normalize();o.z.crossVectors(o.x,o.up).normalize();
  }
  o.center.copy(o.up).multiplyScalar(R+o.proxyBase+o.height*.5);
  // Animate a bounded, wind-aligned shear through cloud height. The optical
  // field and CPU immersion use the identical inverse world-space deformation.
  const wind=fixed?o.wx.wind:o.wind;
  // Signed horizontal change between the same steering field at base and top.
  // Layer transport direction can differ; do not add a camera-relative sway.
  if(wx.steeringWindAt&&o.shearCycle!==cycle){wx.steeringWindAt(nom,o.base,o.baseWind);wx.steeringWindAt(nom,o.base+o.extent,o.topWind);o.windShear.subVectors(o.topWind,o.baseWind);o.shearCycle=cycle;}
  // A mature anvil's long axis must follow upper air rather than an arbitrary
  // random compass heading. Actual world-ECEF bases also drive immersion and
  // shadow projection; do not rotate just the rendered mesh. Near a steering
  // pole there is no reliable downwind direction; retain the seeded orientation.
  if(o.kind&&o.topWind.lengthSq()>1.){
   o.x.copy(o.topWind).addScaledVector(o.up,-o.up.dot(o.topWind)).normalize();
   o.z.crossVectors(o.x,o.up).normalize();
  }
  const shearAge=o.type===3?69:o.type===2?29:o.type===1?12:7;
  const e=o.kind?.012:.014;o.leanX=.065*Math.tanh((wind.dot(o.x)+1.8*o.windShear.dot(o.x))*shearAge/(.065*o.w))+e*Math.sin(chill*1.13);
  o.leanZ=.065*Math.tanh((wind.dot(o.z)+1.8*o.windShear.dot(o.z))*shearAge/(.065*o.d))+e*Math.cos(chill*.83);
  if(o.kind)o.core.copy(o.center).addScaledVector(o.x,-.119*o.w).addScaledVector(o.up,.026*o.height).addScaledVector(o.z,-.02*o.d);
  else if(o.ac){o.core.copy(o.center).addScaledVector(o.up,-.055*o.height);}
  else if(o.tmpl===2){const a=HUMILIS[1];o.core.copy(o.center).addScaledVector(o.x,.5*a[0]*o.w).addScaledVector(o.up,(a[1]-.5)*o.height).addScaledVector(o.z,.5*a[2]*o.d);}
  else o.core.copy(o.center).addScaledVector(o.x,-.055*o.w).addScaledVector(o.up,-.05*o.height);
  const stageY=o.kind?.526:o.tmpl===2?HUMILIS[1][1]:.45,def=(stageY-.30)*(.74+.26*stageY);
  o.core.addScaledVector(o.x,o.leanX*def*o.w).addScaledVector(o.z,o.leanZ*def*o.d);this._near.push(o);
 }
 update(eye,origin,time=0,enabled=true,camera=null,passageWorld=null){if(this._column2)this._checkColumn2();this._live.length=0;this._near.length=0;const st=this.stats;st.candidates=0;st.visibleCells=0;st.cloudObjects=0;st.immersion=0;
  for(const ob of this.group.children)ob.visible=false;
  if(!enabled||!eye||!origin||!this.weather||eye.length()>=R+43000){this.group.visible=false;this.passage.reset();return 0;}
  const at=this._rad.copy(eye).normalize(),h=eye.length()-R,fade=1-sm(17500,43000,h);
  // Avoid all local-volume work in orbit or while submerged.
  if(h< -6||fade<=.001){this.group.visible=false;this.passage.reset();return 0;}this._grid(at);this._fairGrid(at);
  if(!this.weather.frontDirection&&this.weather._setTime)this.weather._setTime(time); // V17 fallback only.
  for(const o of this._coast){this._coastAt(o,time);this._stage(o,at,h,time,fade);}for(const o of this._global)this._stage(o,at,h,time,fade);for(const o of this._fair)this._stage(o,at,h,time,fade);
  lunarDirectionAtTime(this._moon,this.sun,time);const moonPhase=.5*(1-this.sun.dot(this._moon));
  // Priority is bounded, monotonic in staged visible opacity, and zero
  // when the optical contribution is zero. An almost absent contender cannot
  // force a mature cloud through a kilometre-sized inverse-alpha score jump.
  // A camera inside or immediately approaching a local proxy must not
  // lose immersion to many distant but bright volumes. Use the same
  // actual three oriented proxy extents that bound the raster field.
  // The priority tapers over a world-space margin, never by a Boolean inside.
  for(const o of this._near){
   const v=this._position(o,eye);
   const dx=Math.max(0,Math.abs(v.x-.5)-.5)*o.w,dy=Math.max(0,Math.abs(v.y-.5)-.5)*o.height,dz=Math.max(0,Math.abs(v.z-.5)-.5)*o.d;
   const support=1+7*(1-sm(0,12000,Math.hypot(dx,dy,dz)));
   o.merit=o.opacity*support/(1+o.score/20000);
  }
  const near=this._near.sort((a,b)=>b.merit-a.merit||a.id.localeCompare(b.id));st.candidates=near.length;
  const cutoff=near[this.cap]?.merit??0,children=this.group.children;
  for(let i=0;i<Math.min(this.cap,near.length);i++){
   const o=near[i];if(cutoff>0)o.opacity*=Math.max(0,1-Math.pow(cutoff/o.merit,1));
   if(o.opacity<.004)continue;const m=children[this._live.length],u=m.material.uniforms;
   this._live.push(o);m.visible=true;m.name=o.species+' / '+o.id;
   m.position.copy(o.center).sub(origin);m.quaternion.setFromRotationMatrix(this._m.makeBasis(o.x,o.up,o.z));m.scale.set(o.w,o.height,o.d);
   if(this.groundLobe)u.uGroundLocal.value.setFromMatrix4(this._m).premultiply(this.groundLobe);
   if(this.trilinear){
    writeCloudBands(this.atlas.userData.shapes,o,u.uBandLow.value,u.uBandHigh.value);
    // A mature coastal front often fills the frame. Specialize field() once
    // per material state, so every camera and solar tap can read the atlas
    // directly. Check the actual coefficients, even for an anchored cell.
    const [growth,erosion,fragment]=o.evo,[storm,spread,mamma,cap]=o.morph;
    const mature=!o.ac&&growth===0&&erosion===0&&fragment===0&&
      (o.tmpl!==1||(storm===1&&spread===1&&mamma===0&&cap===0));
    if(!!m.material.defines.MATURE_VOLUME!==mature){
     m.material.defines.MATURE_VOLUME=mature?1:false;
     m.material.needsUpdate=true;
    }
   }
   u.uMorph.value.fromArray(o.morph);u.uAc.value.set(o.ac?1:0,o.acLens);u.uMoonLocal.value.set(this._moon.dot(o.x),this._moon.dot(o.up),this._moon.dot(o.z),moonPhase);u.uEvolution.value.fromArray(o.evo);u.uDims.value.copy(m.scale);u.uEye.value.copy(this._position(o,eye));u.uKind.value=o.kind;u.uTemplate.value=o.tmpl;u.uShallow.value=o.type===0?1:0;u.uLean.value.set(o.leanX,o.leanZ);u.uOpacity.value=o.opacity;u.uSteps.value=this.steps;
   // The whole cell is transported by weather. Drift only the finer
   // scales relative to its body, continuously in simulation seconds.
   u.uShear.value.set((time*.00061+.18*o.leanX)%1,(time*.00094+.13*o.leanZ)%1);
   u.uSunLocal.value.set(this.sun.dot(o.x),this.sun.dot(o.up),this.sun.dot(o.z));u.uProxyMSL.value=o.proxyBase;u.uAerialEyeMSL.value=h;
  }
  // Small cumulus banks can sit below another volume's storm shelf.
  // Screen only their direct illumination. Do not change density, the
  // immersion field, or the seeded visibility/lifecycle of either cloud.
  const [c0,a0,d0,c1,a1,d1]=this._occluders;
  const storms=this.writeStormShadowFootprints(c0,a0,d0,c1,a1,d1);
  for(let i=0;i<this._live.length;i++){
   const o=this._live[i],u=children[i].material.uniforms.uStormCover;
   u.value=0;
   if(!storms||o.kind||o.up.dot(this.sun)<-.09)continue;
   const height=.5*(o.base+o.top);
   const f=stormPenumbra(this._point,o.up,this.sun,c0,a0,d0,height);
   const g=stormPenumbra(this._point,o.up,this.sun,c1,a1,d1,height);
   u.value=1-Math.exp(-2.42*(f+g-f*g));
  }
  this.group.visible=!!this._live.length;st.visibleCells=this._live.length;for(const o of this._live)st.cloudObjects+=o.tmpl===2?HUMILIS.length:1;st.immersion=this.sampleDensity(eye);
  this.passage.update(passageWorld,eye,origin,time);return st.immersion;
 }
 _position(o,world){const d=this._v.copy(world).sub(o.center);return this._local.set(d.dot(o.x)/o.w+.5,d.dot(o.up)/o.height+.5,d.dot(o.z)/o.d+.5);}
 _field(o,x,y,z){
  const w=(y-.30)*(.74+.26*y);x-=o.leanX*w;z-=o.leanZ*w;const m=o.morph||[1,1,0,0],e=o.evo;let den;
  // Outside the analytic features' footprint remains exactly zero, including
  // the hard-bounded world proxy used by the GPU and cloud-immersion query.
  if(x<0||y<0||z<0||x>1||y>1||z>1)return 0;
  if(o.ac){const fract=t=>t-Math.floor(t);
   const px=fract(2.70*x+.34*z+.07*Math.sin(5.*z)),pz=fract(1.62*z+.071*Math.sin(15.*x)),edge=sm(0,.068,Math.min(x,1-x,z,1-z));
   const lens=opticalLens(x,y,z);den=.76*edge*lerp(density3(this.atlas,2,px,y,pz),lens,o.acLens||0);
  }else if(o.tmpl===1){const px=x+sm(.54,.745,y)*Math.max(0,x-.465)*(1-m[1])*2.7,py=m[2]>.002?y+.148*m[2]*opticalMamma(x,y,z):y;
   den=density3(this.atlas,1,px,py,z);if(m[0]<.999)den=lerp(density3(this.atlas,3,x+.072,y,z),den,m[0]);
   if(m[3]>.002)den=Math.max(den,m[3]*opticalCap(x,y,z));
  }else den=density3(this.atlas,o.tmpl,x,y,z);
  if(den<=0.||e[0]+e[1]+e[2]<=.0001)return den;
  const n=.52+.255*Math.sin(14*x+7*y+3*z+e[3])*Math.cos(11*z-4*y+2*x-.32*e[3])+.194*Math.sin(21*z+5*y-5*x+.6*e[3]);
  let cut=.070*e[0]*(.40+.60*y)+e[1]*(.052+.172*n)+e[2]*(.13+1.28*sm(.40,.74,n));
  if(e[2]>.02){const cleft=Math.abs(x-.51-.10*Math.cos(6*y-3*z+e[3])-.066*Math.sin(11*z+.41*e[3]));cut+=e[2]*e[2]*e[2]*(1-sm(.024,.112,cleft))*(.87+.24*y);}
  return Math.max(0,den-cut)*(1.-.16*e[0]);
 }
 _component(o,world){const p=this._position(o,world);return o.opacity*this._field(o,p.x,p.y,p.z);}
 sampleDensity(world){let trans=1;for(const o of this._live)trans*=1-sat(this._component(o,world));return 1-trans;}
 // Bounded, no-allocation penumbra descriptors taken from rendered storm
 // cores only. These are broad optical footprints, not per-voxel ray shadows.
 writeStormShadowFootprints(c0,a0,d0,c1,a1,d1){
  c0.w=0;c1.w=0;let slot=0;
  for(const o of this._live){if(!o.kind||o.opacity<.01)continue;
   const c=slot?c1:c0,a=slot?a1:a0,d=slot?d1:d0,len=o.core.length();
   c.set(o.core.x/len,o.core.y/len,o.core.z/len,o.opacity*(1-.45*o.evo[2])*(.25+.75*o.morph[0]));
   a.set(o.x.x,o.x.y,o.x.z,1/Math.max(1,.42*o.wNom*o.footprintAge));
   d.set(len-R,1/Math.max(1,.42*o.dNom*o.footprintAge),o.top,0);
   if(++slot===2)break;
  }return slot;
 }
 describeCenters(){return this._live.map(o=>{const pol=this.atlas.userData.shapes[o.tmpl];return {id:o.id,kind:o.ac?'altocumulus':o.kind?'cumulonimbus':'cumulus',species:o.species,potentialSpecies:o.species,
  genus:o.visualGenus,presentedSpecies:o.visualSpecies,convectiveStage:o.convectiveStage,thermalPotential:o.thermalPotential,
  morphology:{stormBlend:o.kind?o.morph[0]:0,anvilSpread:o.kind?o.morph[1]:0,mamma:o.morph[2],pileus:o.morph[3],orographicLens:o.acLens},
  evidentFeatures:[...(o.kind&&o.morph[1]>.58?[CLOUD_FEATURES.incus.name]:[]),...(o.morph[2]>.33?[CLOUD_FEATURES.mamma.name]:[]),...(o.morph[3]>.33?[CLOUD_FEATURES.pileus.name]:[])],memberCount:o.ac?(o.acLens>.99?2:null):o.tmpl===2?HUMILIS.length:1,anchor:o.where,xyz:o.center.toArray(),core:o.core.toArray(),base:o.base,top:o.top,
  verticalExtent:o.top-o.base,terrainOffsetM:o.terrainOffsetM,deepTerrainAnchorMSL:o.deepTerrainMSL??null,windwardLiftIndex:o.ridgeLift,individualDepths:pol.parts.length?pol.parts.map(p=>(p.hi[1]-p.lo[1])*o.height):[o.top-o.base],horizontalSpans:[o.w*(pol.bounds.hi[0]-pol.bounds.lo[0]),o.d*(pol.bounds.hi[2]-pol.bounds.lo[2])],axes:[o.w,o.height,o.d],opacity:o.opacity,lifecycleStage:o.lifecycleStage,lifecyclePhase:o.lifecyclePhase,coreDensity:this._component(o,o.core),sizeBasis:o.ac?'mid-level patch conservative template bounds, not a segmented cloud or lens count':'undepleted 0.12 template envelope; growth, special features and late optical erosion change the realized support'};});}
 dispose(){if(this._cloudDisposed)return;this._cloudDisposed=true;const c=this._column2;if(c){this._column2=null;if(c.onLost)c.renderer.domElement?.removeEventListener?.('webglcontextlost',c.onLost);c.mask.dispose();Object.assign(this.acceleration,{active:'native',reason:'disposed',driverLinked:false,maskBytes:0});}
  this.passage.dispose();this.group.removeFromParent();for(const o of this.group.children)o.material.dispose();this.g.dispose();this.trilinear?.dispose();this.clearance?.dispose();if(this.ownsBillows)this.billows?.dispose();this.atlas.dispose();this.group.clear();}
}
