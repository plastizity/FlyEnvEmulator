// Camera-relative scenery on the same triangles as the submersible's
// depth field. Positions are local metres, +Y towards the water surface.
import * as T from './vendor/three.module.min.js';

import {waterLightGLSL} from './water-optics.js';
import {ViewFrustum} from './view-frustum.js';
import {R} from './terrain.js';

// Long-term bottom illumination proxy, independent of the current hour or
// instantaneous suspended silt. Soft sediments attenuate light faster.
export function benthicLight(depth,rock){
 const path=Math.max(0,depth-8)*(.026+.016*(1-rock));
 return 1/(1+path+.5*path*path);
}

const reefVS=`
#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec3 anchor,ground;
attribute float apron;
attribute vec4 growth,pigment,sky,bedHorizon;
uniform float uTime;
uniform vec2 uPatch;
uniform vec3 uObserver,uRefract;
uniform sampler2D uBedHeight;
uniform vec2 uBedGrid;
varying vec3 vP,vN,vPaint;
varying float vAO,vTissue,vSunAccess;
#ifdef MASSIVE
varying vec2 vDome;
#endif
// The bed uses two planes per cell. Bilinear filtering would bridge
// the cut across their diagonal and let a skirt float above a groove.
float bedHeight(vec2 xz){
 vec2 p=xz*uBedGrid.x+uBedGrid.y,v=fract(p);
 ivec2 ij=ivec2(floor(p)),dir=ivec2(1,0);
 if(v.x+v.y>1.){ij+=ivec2(1);dir=-dir;v=1.-v;}
 float a=texelFetch(uBedHeight,ij,0).r;
 float b=texelFetch(uBedHeight,ij+dir,0).r;
 float c=texelFetch(uBedHeight,ij+dir.yx,0).r;
 return a+(b-a)*v.x+(c-a)*v.y;
}
void main(){
 vec3 up=normalize(mix(vec3(0,1,0),ground,.65));
 vec3 az=vec3(cos(growth.y),0.,sin(growth.y));
 vec3 across=normalize(cross(az,up));mat3 basis=mat3(cross(up,across),up,across);
 vec3 local=position,n=normal;
 float trait=growth.z-.5;
 #ifdef FRONDS
 local.xz+=vec2(.15,.07)*max(local.y,0.)*sin(uTime*1.21+dot(anchor.xz+uPatch,vec2(.9,.7))+local.y);
 #else
 #ifdef ROCK
 vec3 scale=vec3(.73+.37*growth.z,.78+.36*growth.z,1.09-.31*growth.z);
 float shear=trait*.56;
 #else
 vec3 scale=vec3(1.+.18*trait,1.-.22*trait,1.-.28*trait);
 float shear=trait*.28;
 #endif
 local=local*scale+vec3(local.y*shear,0.,0.);
 n.xz/=scale.xz;
 n.y=(n.y-shear*n.x)/scale.y;
 #endif
 float d=length(anchor-uObserver);
 float fade=1.-smoothstep(.68*growth.w,growth.w,d);
 vP=anchor+basis*local*growth.x*fade;
 // Only open lower rims can sink. Follow the actual tapered footprint
 // at every fade distance and leave the crown and anchor undisturbed.
 if(apron>.5)vP.y=min(vP.y,bedHeight(vP.xz)-.075*growth.x*fade);
 vN=basis*n;
 // Four sky quadrants baked on the actual crown. Blend in colony space,
 // so an overhanging shelf shelters its stem as the sunlight turns.
 vec2 light=clamp((uRefract*basis).xz+.5,0.,1.);
 float direct=mix(mix(sky.x,sky.y,light.x),mix(sky.z,sky.w,light.x),light.y);
 float openSky=.25*dot(sky,vec4(1.));
 vAO=(.56+.46*smoothstep(-.12,.34,local.y))*(.46+.54*openSky);
 // Follow the bank's shadow across the holdfast. Taller tips can see
 // over the nearest 7.5 m shoulder. Keep the direct term off the lamps.
 vec4 path=max(vec4(0.),vec4(uRefract.xz,-uRefract.xz));
 float rise=max(0.,local.y)*growth.x*fade/7.5;
 float horizon=dot(max(vec4(0.),3.*bedHorizon-rise),path);
 vSunAccess=smoothstep(-.18,.27,uRefract.y-horizon)*(.38+.62*direct);
 vTissue=pigment.a;
 #ifdef MASSIVE
 vDome=uv*growth.x;
 #endif
 vec3 hue=mix(vec3(.83,.76,.83),vec3(1.16,1.19,1.08),growth.z);
 #ifdef CORAL
 // Ochre, red-brown and a few dusty rose colonies. Only exposed growing
 // margins have the pale skeleton showing through the living tissue.
 vec3 morph=mix(vec3(1.49,.69,1.38),vec3(1.36,.87,.80),smoothstep(.05,.32,growth.z));
 hue*=mix(vec3(1.),morph,step(.5,vTissue));
 #endif
 vPaint=pigment.rgb*hue;
 vec4 mv=modelViewMatrix*vec4(vP,1.);
 gl_Position=projectionMatrix*mv;
 #include <logdepthbuf_vertex>
}`;
const reefFS=`
#include <common>
#include <logdepthbuf_pars_fragment>
varying vec3 vP,vN,vPaint;
varying float vAO,vTissue,vSunAccess;
#ifdef MASSIVE
varying vec2 vDome;
#endif
uniform sampler2D uRubble,uRelief;
`+waterLightGLSL+`
void main(){
 #include <logdepthbuf_fragment>
 if(belowPanel()){gl_FragColor=vec4(0.,0.,0.,1.);return;}
 vec2 vBed=vP.xz+uPatch;
 vec3 n=normalize(vN);
 if(!gl_FrontFacing)n=-n;
 vec3 paint=vPaint;
 #ifndef FRONDS
 // The two projections distort in different directions on a wall. Warp
 // the mineral joints with a broader encrusting layer to break up tiling.
 vec2 p=vBed+vP.y*vec2(.54,-.81),q=vBed-vP.y*vec2(.76,.46);
 vec4 stain=texture2D(uRelief,q*.422);
 vec4 crust=texture2D(uRubble,p*.314+.17*stain.rg);
 vec4 pores=texture2D(uRubble,mat2(.91,-.59,.59,.91)*q+.11*stain.gr);
 float living=step(.5,vTissue);
 float tint=smoothstep(.31,.72,stain.r+.66*(crust.b-.54)+.39*(pores.b-.5));
 vec3 mineral=mix(vec3(.55,.71,.84),vec3(1.59,.87,.76),tint)
             *(.62+.43*crust.a+.32*(crust.b-.51)+.47*(stain.g-.5));
 vec3 face=normalize(cross(dFdx(vP),dFdy(vP)));
 vec2 bump=(pores.rg-.5)*.91+(crust.rg-.5)*(.89-.6*living);
 n=normalize(mix(n,face,.27-.20*living)+vec3(bump.x,.21*(pores.b-.5),bump.y));
 #ifdef CORAL
 float lip=smoothstep(1.72,2.04,vTissue+.19*(pores.b-.58)+.15*(stain.g-.5));
 paint=mix(paint,vec3(1.06,.69,.333),lip*(.43+.38*crust.a));
 #ifdef MASSIVE
 // Unfold the dome radially to carry the valleys around its shoulders.
 vec4 ridges=texture2D(uRelief,vDome*1.45);
 float ridge=(ridges.a-.63)*living;
 paint*=1.+.89*ridge;
 n=normalize(n+vec3(.33,-.17,.2)*ridge);
 #else
 float mouths=texture2D(uRelief,p*4.93).b-.63;
 float bands=sin(79.*vTissue+4.*stain.r)*(1.-smoothstep(.009,.034,fwidth(vTissue)));
 paint*=1.+living*(.78*mouths+.12*bands);
 #endif
 #endif
 paint*=mix(mineral,vec3(.74+.35*stain.r),living)*(.55+.45*pores.a+.48*(pores.b-.48));
 #endif
 gl_FragColor=vec4(waterLighting(vP,vBed,n,paint,vAO,vSunAccess),1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 vec3 sight=vP-uObserver;float d=max(.001,length(sight));
 gl_FragColor.rgb=waterTransmission(gl_FragColor.rgb,sight/d,d);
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
 const points=[],wave=Float64Array.from({length:n},(_,i)=>Math.sin(tau*i/n));
 for(let i=0;i<cells*cells;i++){
  points.push({x:.1+.8*random(i+1),z:.1+.8*random(i+1011),tone:random(i+2153)});
 }
 for(let z=0;z<n;z++)for(let x=0;x<n;x++){
  const k=x+n*z;
  const a=x*cells/n+.13*wave[z*11&mask]+.075*wave[((x-2*z)*7+n/4)&mask];
  const b=z*cells/n+.17*wave[x*9&mask]+.048*wave[((2*x+z)*5+n/4)&mask];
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
 return tile('Reef / limestone fragments',map,n);
}

function tile(name,map,n){
 const texture=new T.DataTexture(map,n,n);
 texture.wrapS=texture.wrapT=T.RepeatWrapping;
 texture.magFilter=T.LinearFilter;texture.minFilter=T.LinearMipmapLinearFilter;
 texture.generateMipmaps=texture.needsUpdate=true;
 texture.name=name;return texture;
}

// One small repeating, mip-filtered map. RG warp carbonate joints,
// B contains rows of corallite cups and A the meandering valleys of
// brain coral. Mirrored quarter arcs meet smoothly at the tile edges.
function coralMap(){
 const n=128,mask=n-1,map=new Uint8Array(n*n*4);
 const wave=Float32Array.from({length:n},(_,i)=>Math.sin(tau*i/n));
 for(let j=0;j<n;j++)for(let i=0;i<n;i++){
  const k=(i+j*n)*4;
  const x=.48*wave[(3*j+i)&mask]+.25*wave[(i*7-j*4)&mask]+.15*wave[(i*13+j*6)&mask]+.11*wave[(i*9-j*21)&mask];
  const z=.48*wave[(i*4-j)&mask]+.25*wave[(j*7-i*3)&mask]+.15*wave[(j*14-i*5)&mask]+.11*wave[(j*9+i*18)&mask];
  map[k]=127.5*(1+x);map[k+1]=127.5*(1+z);
  const u=i/16+.35*x,v=j/16+.35*z;
  const a=Math.floor(u),b=Math.floor(v),t=u-a,w=v-b;
  const cup=(t-.5)**2+(w-.5)**2;
  map[k+2]=255*Math.max(0,1-Math.abs(.095-cup)*4.1);
  const r=random((a&7)+8*(b&7)+917)<.5?t:1-t;
  const d=Math.sqrt(Math.min(r*r+w*w,(1-r)**2+(1-w)**2));
  map[k+3]=255*Math.min(1,25*(d-.5)**2);
 }
 return tile('Reef / living surface',map,n);
}

// One indexed colony per growth habit. Shared ribs keep the silhouettes
// light enough to draw a whole grove without swapping meshes as it passes.
function colony(kind){
 const g=new T.InstancedBufferGeometry(),p=[],index=[],color=[],uv=[],apron=[];
 const rock=[.254,.169,.088];
 function add(x,y,z,c,l=1,tissue=1,root=false,u=x,v=z){
  apron.push(root?1:0);
  if(kind==='brain')uv.push(u,v);
  p.push(x,y,z);color.push(c[0]*l,c[1]*l,c[2]*l,tissue);
 }
 function join(start,n){
  for(let i=0;i<n;i++){
   const a=start+i,b=start+(i+1)%n;
   index.push(a,a+n,b,b,a+n,b+n);
  }
 }
 function cap(n){
  const top=p.length/3-1;
  for(let i=0;i<n;i++)index.push(top-n+i,top,top-n+(i+1)%n);
 }
 // Stepped limestone cut by fluted ridges and undercuts. The
 // lower apron also ties each living crown to the displaced seabed.
 function ledge(x,z,w,h,phase,n,split=false){
  const base=p.length/3;
  const rows=split?[[.98,-1.5,.49],[1,.19,.81],[.77,.38,.5],[1.,.66,.79],[.81,.84,1.11],[.42,1.02,1.03]]:
                   [[.96,-1.31,.45],[1.04,.31,.82],[.61,.89,1.04]];
  for(let j=0;j<rows.length;j++){
   const [r,y,l]=rows[j];
   for(let i=0;i<n;i++){
    const a=tau*(i+.34*random(57*i+phase))/n;
    const flutes=.12*Math.cos(3*a+phase)+.103*Math.sin(5*a-phase)+.19*(random(i+phase)-.5);
    const q=w*r*(.87+flutes+.08*(random(i+37*j+phase)-.5));
    const bench=y+.24*Math.sin(a+phase)+flutes*.8+.36*(random(i+71*j+phase)-.5);
    add(x+.09*w*y+q*Math.cos(a),h*bench,z+.83*q*Math.sin(a),rock,l*(1.+flutes),0,j===0);
   }
   if(j)join(base+(j-1)*n,n);
  }
  add(x,h*1.07,z,rock,1.04,0);cap(n);
 }
 function twig(a,b,r,w,c,tip=false){
  const dir=b.clone().sub(a).normalize();
  const ex=new T.Vector3(dir.y,-dir.x,0).normalize();
  const ez=ex.clone().cross(dir),n=tip?3:4,start=p.length/3;
  const vertex=new T.Vector3();
  for(let j=0;j<2;j++){
   for(let i=0;i<n;i++){
    const t=tau*i/n,width=j?w:r;
    vertex.copy(j?b:a).addScaledVector(ex,width*Math.cos(t)).addScaledVector(ez,width*Math.sin(t));
    add(vertex.x,vertex.y,vertex.z,c,j?1.17:.74,j&&tip?1.88:1);
   }
  }
  join(start,n);
  vertex.copy(b).addScaledVector(dir,tip?w*1.34:w*.53);
  add(vertex.x,vertex.y,vertex.z,c,1.18,tip?2:1);cap(n);
 }
 function dome(x,z,w,h,n,phase){
  const start=p.length/3,c=[.57,.364,.135];
  const rows=[[1.08,-.36,.49,1.78],[1,.32,.87,1.32],[.86,.73,1.13,.86],[.54,.94,1.16,.49]];
  for(let j=0;j<rows.length;j++){
   const [r,y,l,f]=rows[j];
   for(let i=0;i<n;i++){
    const a=tau*i/n,fold=.09*Math.sin(5*a+phase)+.083*Math.cos(3*a-phase);
    const radius=r*w*(1+fold);
    add(x+radius*Math.cos(a),h*(y+fold*.68),z+radius*.86*Math.sin(a),c,l+fold,1,j===0,
        x+w*f*Math.cos(a),z+w*f*Math.sin(a));
   }
   if(j)join(start+(j-1)*n,n);
  }
  add(x,h,z,c,1.04);cap(n);
 }
 if(kind==='rock'){
  ledge(-.15,.09,.88,.317,14,11,true);
  ledge(.49,-.17,.58,.241,39,6);
  ledge(-.39,-.46,.47,.197,175,6);
  ledge(.31,.54,.46,.159,157,6);
 }else if(kind==='antler'){
  // Tabulate Acropora. Broad ascending arms fork outwards, then short
  // corallites turn back towards the light across the top of the table.
  ledge(-.12,.03,.76,.223,149,8);
  ledge(.46,-.14,.58,.151,44,6);
  const c=[.726,.296,.124],centre=new T.Vector3(.03,.228,-.02);
  twig(new T.Vector3(0,-.02,0),centre,.19,.122,c);
  const branch=(o,a,r,y)=>o.clone().add(new T.Vector3(r*Math.cos(a),y,r*Math.sin(a)));
  for(let i=0;i<7;i++){
   const a=i*2.399963+.37*random(63+i),rise=.104+.085*random(489+i);
   const arm=branch(centre,a,.24+.174*random(773+i),rise);
   twig(centre,arm,.099,.071,c);
   twig(arm,branch(arm,a+2.74,.148,.258+.135*random(88+i)),.059,.030,c,true);
   const inner=arm.clone().lerp(centre,.44);
   twig(inner,branch(inner,a+2.05,.105,.325+.092*random(i+414)),.059,.027,c,true);
   twig(arm,branch(arm,a+4.43,.134,.208+.124*random(782+i)),.049,.026,c,true);
   for(let j=0;j<2;j++){
    const k=i*2+j,dir=a+(j-.5)*1.38;
    const elbow=branch(arm,dir,.177+.14*random(93+k),.117+.108*random(19+k));
    twig(arm,elbow,.066,.042,c);
    for(let t=0;t<3;t++){
     const u=k*3+t,w=dir+(t-1)*1.77+.53*random(981+u);
     const bud=branch(elbow,w,.084+.082*random(123+u),.093+.126*random(732+u));
     twig(elbow,bud,.046,.024+.01*random(253+u),c,true);
    }
   }
  }
 }else if(kind==='plate'){
  // Ruffled shelves unfurl from a common spine. The taper and angle of
  // each sector leave windows between overlapping tiers. Share one
  // inner vertex per shelf where all the ribs meet inside the spine.
  ledge(0,0,.81,.276,94,9);
  const spine=[.39,.135,.077];
  twig(new T.Vector3(0,.087,0),new T.Vector3(.04,.49,-.036),.246,.09,spine);
  const rows=[[.55,.018,.92,1.49],[.87,.094,1.16,1.75],[1,.099,1.11,2]];
  for(let i=0;i<5;i++){
   const a=i*2.399963,arc=3.15+.83*random(736+i),r=.964-.063*i;
   const c=i%2?[.65,.224,.086]:[.52,.182,.099],n=13,base=p.length/3;
   add(.036,.107+i*.091,-.029,c,.58);
   for(let j=0;j<=n;j++){
    const t=(j/n-.5)*arc,b=a+t;
    const w=r*(.087+(.88+.041*Math.sin(b*7)+.054*Math.cos(b*5+a))*Math.max(0,Math.sin(Math.PI*(j/n)))**.54);
    const flute=.065*Math.sin(7*b-a)+.079*Math.cos(3*b+a)+.07*Math.sin(b+a);
    const k=p.length/3;
    for(const [f,h,l,s] of rows){
     add(.036+f*w*Math.cos(b),.107+i*.091+h+w*f*flute,-.029+f*w*Math.sin(b),c,l+flute,s);
    }
    if(j){
     index.push(k-3,base,k);
     for(let m=k;m<k+2;m++)index.push(m-3,m,m-2,m-2,m,m+1);
    }
   }
  }
 }else if(kind==='sponge'){
  ledge(0,0,.85,.251,193,8);
  const c=[.596,.127,.051],n=8;
  for(let i=0;i<5;i++){
   const a=i*2.399963,w=.096+.085*random(5+i),h=.35+.49*random(i+114);
   const base=p.length/3;
   const rows=[[w*.71,-.037,.52,1],[w*1.07,h*.68,1.,1],[w*1.16,h,1.29,2],
               [w*.86,h*.98,.73,1.43],[w*.69,h*.84,.18,1.12]];
   for(let j=0;j<rows.length;j++){
    const [r,y,l,s]=rows[j];
    for(let k=0;k<n;k++){
     const t=tau*k/n,d=.17+.32*y,wrinkle=.092*Math.cos(3*t+a);
     add(d*Math.cos(a)+r*(1+wrinkle)*Math.cos(t),y+r*(wrinkle+.2*Math.sin(t-a)),
         d*Math.sin(a)+r*(1+wrinkle)*Math.sin(t),c,l,s,j===0);
    }
    if(j)join(base+(j-1)*n,n);
   }
   const d=.17+.29*h;
   add(d*Math.cos(a),h*.69,d*Math.sin(a),c,.018);cap(n);
  }
 }else if(kind==='brain'){
  dome(.07,-.06,.591,.665,11,1.9);
  dome(-.52,.16,.405,.477,8,4.3);
  dome(.28,.406,.391,.374,8,3.1);
  ledge(-.28,-.36,.515,.186,131,7);
 }else{
  const c=[.17,.299,.089];
  for(let i=0;i<20;i++){
   const a=i*2.399963,r=.46*random(i+279),h=.39+.61*random(132+i);
   for(let j=0;j<2;j++){
    const k=p.length/3,t=j/2,d=r+.31*t*t,w=.038*(1-.91*t);
    for(const sign of [-1,1]){
     add(d*Math.cos(a)+sign*w*Math.sin(a),h*t-.13,d*Math.sin(a)-sign*w*Math.cos(a),c,.56+t,1,j===0);
    }
    if(j)index.push(k-2,k-1,k,k,k-1,k+1);
   }
   const tip=p.length/3;
   add((r+.31)*Math.cos(a),h-.13,(r+.31)*Math.sin(a),c,1.56);
   index.push(tip-2,tip-1,tip);
  }
 }
 g.setAttribute('position',new T.Float32BufferAttribute(p,3));
 g.setAttribute('apron',new T.Uint8BufferAttribute(apron,1));
 if(uv.length)g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
 g.setAttribute('pigment',new T.Float32BufferAttribute(color,4));
 g.setIndex(index);g.computeVertexNormals();
 // Growth ran from the ground upwards. Submit in reverse to let the
 // crown occlude its base early. Keep winding, normals and the local
 // sequence of shared vertices, including on two-sided shelves.
 const triangles=g.index.array;
 for(let i=0,j=triangles.length-3;i<j;i+=3,j-=3){
  for(let k=0;k<3;k++){
   const v=triangles[i+k];triangles[i+k]=triangles[j+k];triangles[j+k]=v;
  }
 }
 return g;
}

// The geometry is instanced, so bake the light paths only once at first
// immersion. Orthographic depth from four sky directions gives soft
// self-shadow on lower plates and branch junctions. The vertical pass
// also supplies the contact silhouette, independent of the sun angle.
// Zero padding keeps the inverse-rotated footprint in bounds even
// at the most elongated trait (30 source texels x 1.5 axis ratio).
const stampSize=64,stampScale=20,stampStride=96;
function crownDepth(g,x,z,height){
 const p=g.attributes.position.array,index=g.index.array,n=stampSize;
 height.fill(-2);
 for(let k=0;k<index.length;k+=3){
  const a=index[k],b=index[k+1],c=index[k+2],ax=x[a],az=z[a];
  const bx=x[b]-ax,bz=z[b]-az,cx=x[c]-ax,cz=z[c]-az;
  const det=bx*cz-bz*cx;
  if(Math.abs(det)<1e-6)continue;
  const x0=Math.max(0,Math.ceil(Math.min(ax,x[b],x[c]))),x1=Math.min(n-1,Math.max(ax,x[b],x[c]));
  const z0=Math.max(0,Math.ceil(Math.min(az,z[b],z[c]))),z1=Math.min(n-1,Math.max(az,z[b],z[c]));
  const ay=p[3*a+1],by=p[3*b+1]-ay,cy=p[3*c+1]-ay;
  for(let j=z0;j<=z1;j++)for(let i=x0;i<=x1;i++){
   const u=((i-ax)*cz-(j-az)*cx)/det,v=((j-az)*bx-(i-ax)*bz)/det;
   if(u>=0&&v>=0&&u+v<=1)height[i+j*n]=Math.max(height[i+j*n],ay+by*u+cy*v);
  }
 }
}
// A moving box filter. Transpose on write, then repeat for the other axis.
function soften(src,dst,r){
 const n=stampSize;
 for(let j=0;j<n;j++){
  let sum=0;
  for(let i=-r;i<n;i++){
   if(i+r<n)sum+=src[i+r+j*n];
   if(i>r)sum-=src[i-r-1+j*n];
   if(i>=0)dst[j+i*n]=sum/(2*r+1);
  }
 }
}
function exposure(g,kind){
 const P=g.attributes.position,n=stampSize;
 const x=new Float32Array(P.count),z=x.slice(),height=new Float32Array(n*n);
 const sky=new Uint8Array(P.count*4);
 for(let d=0;d<5;d++){
  for(let i=0;i<P.count;i++){
   const h=d===4?0:.46*P.getY(i);
   x[i]=n*.5+stampScale*(P.getX(i)+(d&1?-h:h));
   z[i]=n*.5+stampScale*(P.getZ(i)+(d&2?-h:h));
  }
  crownDepth(g,x,z,height);
  if(d<4)for(let k=0;k<P.count;k++){
   const i=Math.round(x[k])+n*Math.round(z[k]);
   sky[k*4+d]=255*Math.max(0,Math.min(1,1.41+7*(P.getY(k)-height[i])));
  }
 }
 g.setAttribute('sky',new T.Uint8BufferAttribute(sky,4,true));
 const temp=new Float32Array(n*n);
 for(let i=0;i<height.length;i++)height[i]=height[i]>-.09?1:0;
 for(const r of [2,4]){soften(height,temp,r);soften(temp,height,r);}
 const strength=kind==='grass'?122:kind==='rock'?208:189;
 const stamp=new Uint8Array(stampStride**2);
 let radiusSq=0;
 for(let k=0;k<height.length;k++){
  const value=Math.round(height[k]*strength);
  if(value){
   const u=k%n-n*.5,v=Math.floor(k/n)-n*.5;
   stamp[u+stampStride/2+(v+stampStride/2)*stampStride]=value;
   radiusSq=Math.max(radiusSq,u*u+v*v);
  }
 }
 // Include the half-texel diagonal of a nearest sample.
 return {stamp,stampRadius:(Math.sqrt(radiusSq)+Math.SQRT1_2)/stampScale};
}

// In metres from the eye, independent of the patch centre. Keep an outer
// ring large enough for all possible positions before the next grid snap.
const kinds={rock:46,antler:33,plate:35,brain:37,sponge:29,grass:24};
export const REEF_SHADOW_SPAN=72;
const shadowSize=384,texels=shadowSize/REEF_SHADOW_SPAN;
// 27 m contact fade + 1 m of refracted shadow + 7.5 m camera travel
// leaves a half-metre filter guard on either side of the map.
// At the 28 m tap boundary allow another 4.5 m for overlapping crowns.
// The larger rock batch keeps at least 37 m even at low quality.
const shadowReach=32.5;
// Shift only the common disc. Corner pixels can be incomplete because
// the root list is radial. Copy in the same direction as memmove.
function shiftContact(dst,dx,dz,radius){
 const n=shadowSize,c=n*.5-.5,step=dz<0?-1:1;
 const edge=y=>Math.max(0,Math.ceil(c-Math.sqrt(Math.max(0,radius*radius-(y-c)**2))));
 for(let z=dz<0?n-1:0;z>=0&&z<n;z+=step){
  const src=z+dz,k=z*n;
  if(src<0||src>=n){dst.fill(0,k,k+n);continue;}
  const a=edge(z),b=edge(src);
  const lo=Math.max(a,b-dx),hi=Math.min(n-a,n-b-dx);
  if(hi<=lo){dst.fill(0,k,k+n);continue;}
  dst.copyWithin(k+lo,src*n+dx+lo,src*n+dx+hi);
  dst.fill(0,k,k+lo);dst.fill(0,k+hi,k+n);
 }
}
export class ReefDisplay{
 constructor(parent,uniforms,step){
  this.parent=parent;this.uniforms=uniforms;this.step=step;
  this.offsets=[];this.batches={};this.counts={};
  // Six cells per grid snap, plus the maximum root jitter inside a cell.
  this.margin=3.5*Math.SQRT2*step;
  this.frame=new ViewFrustum();this.planes=this.frame.planes.map(p=>p.clone());
  this.eye=new T.Vector3();this.fresh=false;
  this.rubble={value:null};this.relief={value:null};
  this.heights={value:null};this.metric={value:new T.Vector2()};
  this.shadow=new T.DataTexture(new Uint8Array(shadowSize**2),shadowSize,shadowSize,T.RedFormat);
  this.shadow.magFilter=this.shadow.minFilter=T.LinearFilter;
  this.shadow.name='Reef / local contact occlusion';
 }
 init(){
  this.rubble.value=rubbleMap();this.relief.value=coralMap();
  // Within this disc even the sparsest patch includes every relevant
  // root. Allow for jitter and the largest projected stamp per family
  // (4.1 m for a branching table and 6.2 m for a limestone outcrop).
  const inset=.42*Math.SQRT2*this.step;
  const complete=this.margin-inset+Math.min(shadowReach-4.1,kinds.rock*.81-6.2);
  this.copyRadius=complete*texels;
  this.patchRadius=Math.ceil((complete+6.2)/this.step)+2;
  const r=this.patchRadius;
  this.patch=new Float32Array(3*(2*r+1)**2);
  this.sizes=new Float64Array((2*r+1)**2);
  const radius=Math.max(shadowReach,...Object.values(kinds))+this.margin;
  const steps=Math.ceil(radius/this.step);
  for(let x=-steps;x<steps;x++)for(let z=-steps;z<steps;z++){
   const d=this.step*Math.hypot(x+.5,z+.5);
   // Cache the growth limit only where its entire 4 x 4 stencil
   // belongs to the validated grid. Slot zero denotes the outer ring.
   const cell=x> -r&&x<r-1&&z> -r&&z<r-1 ? x+r+(z+r)*(2*r+1) : 0;
   if(d<radius)this.offsets.push({x,z,d,cell});
  }
  for(const [kind,radius] of Object.entries(kinds)){
   // At most one root per cell. Fixed capacity cannot truncate a dense
   // colony or change which of its neighbours survive when moving.
   const limit=this.offsets.filter(o=>o.d<Math.max(shadowReach,radius)+this.margin).length;
   const g=colony(kind),buffer=new T.InstancedInterleavedBuffer(new Float32Array(limit*10),10,1).setUsage(T.DynamicDrawUsage);
   g.setAttribute('anchor',new T.InterleavedBufferAttribute(buffer,3,0));
   g.setAttribute('ground',new T.InterleavedBufferAttribute(buffer,3,3));
   g.setAttribute('growth',new T.InterleavedBufferAttribute(buffer,4,6));
   const horizon=new Uint8Array(limit*4);
   g.setAttribute('bedHorizon',new T.InstancedBufferAttribute(new Uint8Array(limit*4),4,true).setUsage(T.DynamicDrawUsage));
   const m=new T.ShaderMaterial({uniforms:{...this.uniforms,uRubble:this.rubble,uRelief:this.relief,
     uBedHeight:this.heights,uBedGrid:this.metric},side:T.DoubleSide,vertexShader:reefVS,fragmentShader:reefFS,
    defines:kind==='brain'?{MASSIVE:1,CORAL:1}:kind==='grass'?{FRONDS:1}:kind==='rock'?{ROCK:1}:{CORAL:1}});
   const mesh=new T.Mesh(g,m);mesh.name=m.name='Seabed / '+kind;
   mesh.frustumCulled=false;mesh.visible=false;this.parent.add(mesh);
   // Maximum vertex distance over both endpoints of the affine
   // deformation, including the grass sway envelope.
   const extent=kind==='rock'?1.42:1.24;
   this.batches[kind]={mesh,buffer,horizon,...exposure(g,kind),rows:new Float32Array(limit*10),
    drop:new Float32Array(limit),radius,extent,count:0};
  }
 }
 // Only reuse projected shadows when the source samples (including
 // the slope-limit neighbourhood) agree exactly. A changed seabed,
 // quality change or teleport must never leave a persistent silhouette.
 moveContact(pos,field,n,mid,gx,gz,seed,low){
  const step=this.step,r=this.patchRadius,side=r*2+1,old=this.patch,sizes=this.sizes;
  const dx=(gx-this.gx)/step,dz=(gz-this.gz)/step;
  // Heights and both substrate channels are Float32 on the fixed
  // metric grid. Walk against the shift to reuse the same cache.
  const shift=dx+dz*side,stride=shift<0?-1:1;
  let same=seed===this.seed&&low===this.low&&Math.abs(dx)+Math.abs(dz)>0&&
    Number.isInteger(dx)&&Number.isInteger(dz)&&Math.max(Math.abs(dx),Math.abs(dz))<=6&&
    Number.isInteger(dx*step*texels)&&Number.isInteger(dz*step*texels);
  for(let i=shift<0?side*side-1:0;i>=0&&i<side*side;i+=stride){
   const x=i%side-r,z=Math.floor(i/side)-r,k=mid+x+n*z;
   const y=pos.getY(k),hard=field.getX(k),live=field.getY(k);
   if(same&&Math.abs(x+dx)<=r&&Math.abs(z+dz)<=r){
    const t=3*(i+shift);
    same=old[t]===y&&old[t+1]===hard&&old[t+2]===live;
    sizes[i]=x> -r&&x<r-1&&z> -r&&z<r-1?sizes[i+shift]:0;
   }else sizes[i]=0;
   old[3*i]=y;old[3*i+1]=hard;old[3*i+2]=live;
  }
  this.gx=gx;this.gz=gz;this.seed=seed;this.low=low;
  this.reuse=same;
  if(same){
   this.shiftX=dx*step*texels;this.shiftZ=dz*step*texels;
   shiftContact(this.shadow.image.data,this.shiftX,this.shiftZ,this.copyRadius);
  }else{
   sizes.fill(0);this.shadow.image.data.fill(0);
  }
 }
 // Stamp projected crowns into the curved bed's AO field. The 15 m
 // grid snap is exactly 80 texels, so the patch needs no resampling.
 shade(batch,kind,row,fx,fz){
  const src=batch.rows,stamp=batch.stamp,dst=this.shadow.image.data;
  const size=src[row+6],angle=src[row+7],trait=src[row+8],rock=kind==='rock';
  const sx=rock ? .73+.37*trait : 1+.18*(trait-.5);
  const sz=rock ? 1.09-.31*trait : 1-.28*(trait-.5);
  const unit=size*texels*(rock?1.24:1.16);
  const span=unit*batch.stampRadius*Math.max(sx,sz);
  const rx=fx*texels,rz=fz*texels;
  if(this.reuse){
   // Redraw straddling stamps in full. The max blend is idempotent.
   const x1=rx+this.shiftX,z1=rz+this.shiftZ;
   if(Math.max(Math.abs(x1),Math.abs(z1))+span<shadowSize*.5&&
      Math.max(rx*rx+rz*rz,x1*x1+z1*z1)<(this.copyRadius-span)**2)return;
  }
  const x=rx+shadowSize*.5-.5,z=rz+shadowSize*.5-.5;
  const z0=Math.max(0,Math.ceil(z-span)),z1=Math.min(shadowSize-1,z+span);
  if(x+span<0||x-span>shadowSize-1||z0>z1)return;
  const c=Math.cos(angle)*stampScale/unit,s=Math.sin(angle)*stampScale/unit;
  const du=c/sx,dv=-s/sz;
  // Walk the inverse rotation across each scanline of the blurred stamp.
  for(let j=z0;j<=z1;j++){
   const half=Math.sqrt(Math.max(0,span*span-(j-z)**2));
   const x0=Math.max(0,Math.ceil(x-half)),x1=Math.min(shadowSize-1,x+half);
   let u=(x0-x)*du+(j-z)*s/sx+stampStride*.5+.5;
   let v=(x0-x)*dv+(j-z)*c/sz+stampStride*.5+.5;
   const end=j*shadowSize+x1;
   for(let k=j*shadowSize+x0;k<=end;k++,u+=du,v+=dv){
    dst[k]=Math.max(dst[k],stamp[(u|0)+(v|0)*stampStride]);
   }
  }
 }
 rebuild(geometry,gx,gz,seed,low){
  if(!this.offsets.length)this.init();
  const pos=geometry.attributes.position,field=geometry.attributes.substrate;
  const bank=geometry.attributes.bedHorizon?.array;
  const n=Math.round(Math.sqrt(pos.count)),mid=((n-1)>>1)*(n+1);
  const A=new T.Vector3(),B=A.clone(),C=A.clone(),N=A.clone();
  const step=this.step,range=low ? .81 : 1;
  // One shared R32F copy on a grid snap, with exactly the rounded heights
  // used to render the seabed. No additional bathymetry queries.
  if(this.heights.value?.image.width!==n){
   this.heights.value?.dispose();
   this.heights.value=new T.DataTexture(new Float32Array(pos.count),n,n,T.RedFormat,T.FloatType);
   this.heights.value.name='Reef / triangular bed support';
   this.metric.value.set(1/step,(n-1)*.5);
  }
  const heights=this.heights.value.image.data;
  for(let i=0;i<pos.count;i++)heights[i]=pos.getY(i);
  this.heights.value.needsUpdate=true;
  this.moveContact(pos,field,n,mid,gx,gz,seed,low);
  for(const batch of Object.values(this.batches))batch.count=0;
  for(const {x,z,d,cell} of this.offsets){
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
   const light=benthicLight(depth,rock);
   const coral=reef*(.57+.17*light);
   let kind,size;
   const r=random(hash+5);
   if(choice<coral){
    // Local patches share recruitment conditions. Branching tables
    // favour lit crests. Overlapping fans extend down the shoulders.
    const nursery=.25*Math.sin(.37*fx+.58*fz)+.24*Math.cos(.63*fx-.31*fz);
    const species=random(hash+2)+.43*nursery;
    kind=species<.31-.007*(depth-16)?'antler':species<.68+.12*(1-light)?'plate':'brain';
    size=.98+.69*r+.18*nursery+.42*reef;
   }else if(choice<coral+(.14+.045*(1-light))*rock&&depth<96){
    kind='sponge';size=.79+.76*r;
   }else if(choice>.967-.32*rock){
    kind='rock';size=.42+(.89+1.77*rock)*r;
   }else if(depth<37&&rock<.48&&random(hash+2)<.66*light){
    kind='grass';size=.41+.70*r;
   }else continue;
   const batch=this.batches[kind];
   const radius=range*batch.radius;
   // Shadows are sampled out to 27 m even at low graphics quality.
   if(d>=Math.max(shadowReach,radius)+this.margin)continue;
   A.fromBufferAttribute(pos,a);B.fromBufferAttribute(pos,b).sub(A);C.fromBufferAttribute(pos,c).sub(A);
   N.crossVectors(B,C).normalize().negate();
   if(N.y<.64||(kind==='grass'&&N.y<.86))continue;
   // Same diagonal and weights as the depth mesh. Never root on the old
   // patch, the undisplaced tangent plane or a sample of the waterline.
   A.addScaledVector(B,u).addScaledVector(C,v);
   // A large colony leaning with the local slope can still overhang the
   // opposite face of a ridge. Limit the footprint by the downhill grade
   // relative to the same tilted basis as the vertex shader. Reuse the
   // surrounding height samples instead of doing new bathymetry queries.
   if(this.sizes[cell])size=this.sizes[cell];
   else if(size>.84||N.y<.87){
    let drop=0;
    const tilt=.65/(.35+.65*N.y);
    for(let dz=-1;dz<=2;dz++)for(let dx=-1;dx<=2;dx++){
     const k=i+dz*n+dx,ex=pos.getX(k)-A.x,ez=pos.getZ(k)-A.z;
     const dy=A.y-tilt*(N.x*ex+N.z*ez)-pos.getY(k);
     if(dy>0)drop=Math.max(drop,dy*dy/Math.max(.25,ex*ex+ez*ez));
    }
    const height=kind==='rock' ? .61 : kind==='antler' ? 1.02 : .87;
    // The bed triangles can bridge a narrow erosion notch. Leave
    // additional clearance on the steep faces most prone to that error.
    const clearance=1.87-1.72*Math.max(0,.87-N.y);
    size=Math.min(size,clearance/(height+1.15*Math.sqrt(drop)));
    if(cell)this.sizes[cell]=size;
   }
   const slot=batch.count++;
   // A skirt may extend downward beyond the undeformed bounding sphere.
   // Bound the lowest triangle in its entire footprint, including fades.
   const reachCells=(size*batch.extent+.005)/step,s=flip?1-u:u,t=flip?1-v:v;
   let bottom=A.y;
   for(let j=Math.floor(t-reachCells);j<=Math.ceil(t+reachCells);j++)
    for(let k=Math.floor(s-reachCells);k<=Math.ceil(s+reachCells);k++)bottom=Math.min(bottom,heights[i+j*n+k]);
   batch.drop[slot]=A.y-bottom+.075*size+.005;
   // Same triangle as the anchor. The four normalized bytes remain
   // separate from the Float32 rows, including in the compact GPU prefix.
   for(let t=0;t<4;t++)batch.horizon[4*slot+t]=bank?
    Math.round(bank[4*a+t]*(1-u-v)+bank[4*b+t]*u+bank[4*c+t]*v):0;
   const j=slot*10,dst=batch.rows;
   A.toArray(dst,j);N.toArray(dst,j+3);
   // A small crown resolves for fewer metres than its larger neighbours.
   // Vary its continuous fade distance without changing the root set.
   const reach=Math.min(1,.54+.27*size);
   dst[j+9]=kind==='grass'?radius:Math.max(27*range,radius*reach);
   dst[j+6]=size;dst[j+7]=tau*random(hash+6);dst[j+8]=random(hash+7);
   this.shade(batch,kind,j,fx-gx,fz-gz);
  }
  let total=0;
  for(const [kind,b] of Object.entries(this.batches)){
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
  // A short guard avoids submitting distant branches just beyond the
  // view. Rechecking the prefix only uploads batches that really changed.
  const eye=this.uniforms.uObserver.value,travel=.14,turn=.005;
  if(this.fresh&&this.clipped===clip&&(!clip||this.eye.distanceToSquared(eye)<travel**2&&
    planes.every((p,i)=>p.distanceToSquared(this.planes[i])<turn**2)))return this.drawn;
  this.eye.copy(eye);this.fresh=true;this.clipped=clip;
  if(clip)for(let i=0;i<4;i++)this.planes[i].copy(planes[i]);
  let drawn=0;
  for(const {mesh,rows,buffer,horizon,count,extent,drop} of Object.values(this.batches)){
   const dst=buffer.array,slopes=mesh.geometry.attributes.bedHorizon;
   let n=0,changed=false,slopesChanged=false;
   for(let k=0;k<count*10;k+=10){
    if(clip){
     const x=rows[k]-eye.x,y=rows[k+1]-eye.y,z=rows[k+2]-eye.z;
     const d2=x*x+y*y+z*z;
     if(d2>(rows[k+9]+travel)**2)continue;
     const d=Math.sqrt(d2);
     // At the nearest possible eye, the shader can only shrink further.
     const t=Math.max(0,((d-travel)/rows[k+9]-.68)/.32);
     const guard=travel+turn*d+rows[k+6]*extent*(1-t*t*(3-2*t));
     let outside=false;
     for(let i=0;i<4;i++){
      const p=planes[i];
      if(p.x*x+p.y*y+p.z*z< -guard+Math.min(0,p.y-turn)*drop[k/10]){outside=true;break;}
     }
     if(outside)continue;
    }
    for(let j=0;j<4;j++){
     const v=horizon[4*(k/10)+j],i=4*(n/10)+j;
     if(slopes.array[i]!==v){slopes.array[i]=v;slopesChanged=true;}
    }
    for(let j=0;j<10;j++){
     const v=rows[k+j];
     if(dst[n]!==v){dst[n]=v;changed=true;}
     n++;
    }
   }
   if(n&&(slopesChanged||n>mesh.geometry.instanceCount*10)){
    slopes.clearUpdateRanges();slopes.addUpdateRange(0,4*(n/10));slopes.needsUpdate=true;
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
  this.relief.value?.dispose();this.relief.value=null;
  this.heights.value?.dispose();this.heights.value=null;
  this.shadow.dispose();this.offsets.length=0;this.batches={};this.patch=this.sizes=null;this.seed=undefined;
 }
}
