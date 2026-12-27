// MERIDIAN air-show miniatures. Two fictional, non-functional exhibition sculptures.
// These characters share the civilian aerobatic game cockpit. Shape coordinates are
// composed by eye in game units, not external measurements or engineering reference.
import * as T from './vendor/three.module.min.js';
import {buildSportDeck} from './jet-models.js';
import {SLATE_EXHIBIT} from './slate-art-form.js';
const TAU=2*Math.PI,PI=Math.PI,cl=(x,a,b)=>Math.max(a,Math.min(b,x)),finite=(n,def=0)=>Number.isFinite(n)?n:def;
const mix=(x,y,s)=>x+(y-x)*s, colorCache=new Map();
function col(hex){if(!colorCache.has(hex))colorCache.set(hex,new T.Color(hex));return colorCache.get(hex)}
function mat(name,roughness,metalness){const m=new T.MeshStandardMaterial({vertexColors:true,roughness,metalness});m.name=name;return m}
function basic(name){const m=new T.MeshBasicMaterial({vertexColors:true});m.name=name;return m}
class Clay{
  constructor(name){this.name=name;this.parts=new Map()}
  add(pts,ids,material,hex,paintNormal=null){
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pts,3));g.setIndex(ids);g.computeVertexNormals();
    const n=g.getAttribute('normal');let p=this.parts.get(material);if(!p){p={v:[],n:[],i:[],c:[]};this.parts.set(material,p)}
    const base=p.v.length/3,fn=typeof hex==='function'?hex:null,baseColor=fn?null:col(hex);for(let j=0;j<pts.length;j++)p.v.push(pts[j]);for(const i of ids)p.i.push(i+base);for(let i=0;i<pts.length/3;i++){const k=3*i,px=pts[k],py=pts[k+1],pz=pts[k+2],N=paintNormal?paintNormal(px,pz):null,nx=N?N[0]:n.getX(i),ny=N?N[1]:n.getY(i),nz=N?N[2]:n.getZ(i);p.n.push(nx,ny,nz);const c=fn?fn(px,py,pz,nx,ny,nz):baseColor;p.c.push(c.r,c.g,c.b)}g.dispose();
  }
  face(pts,mat,hex,dir){const a=pts[0],e=pts[1],q=pts[2],A=e.map((v,i)=>v-a[i]),D=q.map((v,i)=>v-a[i]),
    reverse=dir[0]*(A[1]*D[2]-A[2]*D[1])+dir[1]*(A[2]*D[0]-A[0]*D[2])+dir[2]*(A[0]*D[1]-A[1]*D[0])<0,ids=[];
    for(let j=1;j<pts.length-1;j++)reverse?ids.push(0,j+1,j):ids.push(0,j,j+1);this.add(pts.flat(),ids,mat,hex)
  }
  end(){const group=new T.Group();group.name=this.name;for(const [m,p] of this.parts){const g=new T.BufferGeometry();
    for(const [name,a] of [['position',p.v],['normal',p.n],['color',p.c]])g.setAttribute(name,new T.Float32BufferAttribute(a,3));g.setIndex(p.i);g.computeBoundingSphere();
    const mesh=new T.Mesh(g,m);mesh.name=this.name+' · '+m.name;group.add(mesh)}return group}
}
const signed=(x,p)=>Math.sign(x)*Math.pow(Math.abs(x),p);
function lensPoint(r,a,x=0){return [x+r[1]*signed(Math.cos(a),r[4]??1),r[3]+r[2]*signed(Math.sin(a),r[4]??1),r[0]]}
function rows(b,rings,mat,hex,reverse=false,cap=true){
  const n=rings[0].length,v=rings.flat(2),ids=[];
  for(let k=0;k<rings.length-1;k++)for(let j=0;j<n;j++){const p=k*n+j,l=k*n+(j+1)%n,h=p+n,f=l+n;reverse?ids.push(p,h,l,l,h,f):ids.push(p,l,h,l,f,h)}
  if(cap)for(const k of [0,rings.length-1]){const start=v.length/3;for(const pt of rings[k])v.push(...pt);
    const fwd=(k!==0)!==reverse;for(let j=1;j<n-1;j++)fwd?ids.push(start,start+j,start+j+1):ids.push(start,start+j+1,start+j)}
  b.add(v,ids,mat,hex);
}
function lens(b,P,mat,hex,x=0,n=24,cap=true){rows(b,P.map(r=>Array.from({length:n},(_,j)=>lensPoint(r,j*TAU/n,x))),mat,hex,false,cap)}
function ellipse(b,m,hex,x,y,z,rx,ry,rz){const P=[];
 for(let j=0;j<=8;j++){const a=PI*j/8,s=Math.max(.012,Math.sin(a));P.push([z-Math.cos(a)*rz,rx*s,ry*s,y]);}lens(b,P,m,hex,x,14)}
const sat=x=>cl(x,0,1),ease=(a,b,x)=>{let t=sat((x-a)/(b-a));return t*t*(3-2*t)};
function blendColor(a,b,k){const x=col(a),y=col(b),t=sat(k);return {r:mix(x.r,y.r,t),g:mix(x.g,y.g,t),b:mix(x.b,y.b,t)}}
const grad=(a,b)=> a*b<=0?0:2*a*b/(a+b);
// Shape-preserving cubic interpolation for an artist's sparse strokes.
function at(P,x,axis=0){
 if(x<=P[0][axis])return P[0].slice();let k=0;while(k+2<P.length&&P[k+1][axis]<x)k++;
 const a=P[k],b=P[k+1],d=b[axis]-a[axis],t=sat((x-a[axis])/d),t2=t*t,t3=t2*t;
 return a.map((value,i)=>{if(i===axis)return mix(a[i],b[i],t);const sec=(b[i]-value)/d;
 const l=k?grad((value-P[k-1][i])/(a[axis]-P[k-1][axis]),sec):sec;
 const h=k+2<P.length?grad(sec,(P[k+2][i]-b[i])/(P[k+2][axis]-b[axis])):sec;
 return (2*t3-3*t2+1)*value+(t3-2*t2+t)*l*d+(-2*t3+3*t2)*b[i]+(t3-t2)*h*d;});
}
const range=(n,lo=0,hi=1)=>Array.from({length:n},(_,i)=>mix(lo,hi,i/(n-1)));
function sheet(b,pts,m,paint,dir){
 const nr=pts.length,nc=pts[0].length,ids=[];let sign=0;
 for(let i=0;i<nr-1;i++)for(let j=0;j<nc-1;j++){
 const a=i*nc+j,e=a+1,h=a+nc,f=h+1;
 const P=pts[i][j],Q=pts[i][j+1],R=pts[i+1][j],u=Q.map((x,k)=>x-P[k]),v=R.map((x,k)=>x-P[k]);
 const d=dir[0]*(u[1]*v[2]-u[2]*v[1])+dir[1]*(u[2]*v[0]-u[0]*v[2])+dir[2]*(u[0]*v[1]-u[1]*v[0]);
 if(!sign&&Math.abs(d)>1e-10)sign=Math.sign(d);
 if((sign||1)>0)ids.push(a,e,h,e,f,h);else ids.push(a,h,e,e,h,f);
 }b.add(pts.flat(2),ids,m,paint,b.projectedNormal??null);
}
function ribbon(b,fn,count,m,color,dir=[0,1,0]){sheet(b,range(count).map(t=>[fn(t,0),fn(t,1)]),m,color,dir)}
// Transparent glass is intentionally outside the common opaque paint pipeline. The image
// below is reflected sky/ground radiance, not a painted white arc. It fades in the dark.
function exhibitGlass(){
 const m=new T.MeshStandardMaterial({name:'Smoked laminated glass',vertexColors:true,roughness:.15,metalness:.07,transparent:true,opacity:.51,depthWrite:false});
 m.onBeforeCompile=shader=>{if(!shader.fragmentShader.includes('#include <lights_fragment_end>'))return;
 shader.fragmentShader=shader.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
 #if NUM_HEMI_LIGHTS > 0
  vec3 expoRay=reflect(-geometryViewDir,geometryNormal);
  float expoH=dot(expoRay,hemisphereLights[0].direction);
  float expoF=.07+.87*pow(1.-clamp(dot(geometryNormal,geometryViewDir),0.,1.),3.);
  float expoSky=smoothstep(-.13,.22,expoH);float expoHorizon=1.-smoothstep(.035,.36,abs(expoH-.08));
  vec3 exhibitEnv=mix(hemisphereLights[0].groundColor*.28,hemisphereLights[0].skyColor*.69,expoSky);
  #if NUM_DIR_LIGHTS > 0
   float expoKey=pow(clamp(dot(expoRay,directionalLights[0].direction)*.5+.5,0.,1.),5.);
   exhibitEnv+=hemisphereLights[0].skyColor*expoHorizon*(.22+.60*expoKey);
  #endif
  reflectedLight.indirectSpecular+=exhibitEnv*expoF*.58;
  diffuseColor.a=min(.86,diffuseColor.a+expoF*.28);
 #endif`);};m.customProgramCacheKey=()=>'meridian-exhibit-glass-v10';return m;
}
// Render the separate Slate art master. This is a static fictional exhibition skin;
// it does not participate in the flight/physics, controls, cockpit or effects logic.
function slateExhibition(L){
 const A=SLATE_EXHIBIT,C=A.color,b=new Clay(A.name);
 L.paint.roughness=.55;L.paint.metalness=.14;
 L.glass.roughness=.17;L.glass.opacity=.74; // slight, colourless shine still follows the light

 const mixLin=(a,d,t)=>a+(d-a)*t,unique=a=>a.sort((x,y)=>x-y).filter((x,i,a)=>!i||x-a[i-1]>.00001);
 // Local soft bevel of an original polyline. The long runs remain long runs rather
 // than turning uniformly into round corners. The little blend is purely graphical.
 const pick=(table,z)=>{
   if(z<=table[0][0])return table[0][1];if(z>=table.at(-1)[0])return table.at(-1)[1];
   let k=0;while(table[k+1][0]<z)k++;let q=table[k],r=table[k+1];return mixLin(q[1],r[1],(z-q[0])/(r[0]-q[0]));
 };
 const edge=z=>.22*pick(A.outline,z-.047)+.56*pick(A.outline,z)+.22*pick(A.outline,z+.047);
 const z0=A.glaze[0][0],z1=A.glaze.at(-1)[0],zStart=A.core[0][0],zEnd=A.core.at(-1)[0],U=.30;
 const allZ=unique([...range(64,zStart,zEnd),...A.core.map(a=>a[0]),...A.glaze.map(a=>a[0]),...A.outline.map(a=>a[0]),
   ...[2.02,2.64,2.88,3.8].flatMap(z=>[z-.060,z+.060])]);
 const cache=new Map();
 function station(z){
  if(cache.has(z))return cache.get(z);const q=at(A.core,z),[_,B,S,H,D,F,E]=q,glass=at(A.glaze,cl(z,z0,z1));
  // Continue the visor paint line smoothly into the surrounding volume, rather than
  // a decal clipping through a second solid body.
  const mixG=z<z0?ease(z0-.88,z0,z):1-ease(z1,z1+.91,z);
  const G=Math.min(B*.82,mixLin(B*.45,glass[1],mixG)),W=Math.max(S+.009,edge(z)),ext=W-S;
  const dome=glass[2]*ease(z0,z0+.14,z)*(1-ease(z1-.13,z1,z));
  const F0=F+.054*Math.min(1,B),fY=F0+(.08+.11*(1-ease(1.7,3.7,z)))*Math.min(1,B);
  const knee=E-.036*ease(.5,2.5,ext),back=.029*ease(1.6,4.4,z);
  const thick=(.032+.038*(1-ease(1.4,3.0,ext)))*Math.min(B*2.3,1);
  // Three large planes: a light roof, a turned shoulder with a narrow highlight,
  // and a dark undercut. Widths are dictated by the independent drawn outline.
  const X=[0,G*.53,G,mixLin(G,B,.70),B,mixLin(B,S,.49),S,
    S+ext*.16,S+ext*.43,S+ext*.80,S+ext*.968,W];
  const Y=[H,H*.985,H*.875,H*.725,H*.58,fY,F0,knee+.120*Math.min(1,ext)+.07*F,
    knee+.098*Math.min(1,ext)+.029*F,knee+.069*Math.min(1,ext),knee+thick,knee+back];
  const lower=[-D,-D*.992,-D*.945,-D*.840,-D*.64,-D*.392,-D*.19,
    knee-.11-.07*F,knee-.085-.03*F,knee-.047,knee-thick,knee+back];
  // Where a lateral skin is deliberately almost absent, its usual thickness
  // must fade back into the existing bevel. Otherwise a very thin strip would
  // make a full-size scallop on the underside of the nose in a head-on view.
  const breadth=ease(.10,.86,ext),end=knee+back;
  for(const [i,f] of [[7,.18],[8,.44],[9,.75],[10,.94]]){
   Y[i]=mixLin(mixLin(F0,end,f),Y[i],breadth);
   lower[i]=mixLin(mixLin(-D*.19,end,f),lower[i],breadth);
  }
  // Round the aft spine into the circular fairing. Keep the side booms low.
  for(let i=0;i<=5;i++){
   const k=ease(3.42,5.84,z),h=Math.sqrt(Math.max(0,1-(X[i]/.799)**2));
   Y[i]=mixLin(Y[i],.032+.695*h,k);lower[i]=mixLin(lower[i],.032-.695*h,k);
  }
  // Ease the shoulder into the raised cheek instead of leaving a free top edge.
  const shoulder=ease(-3.35,-2.79,z)*(1-ease(-1.48,.57,z));
  for(let i=5;i<=9;i++)Y[i]+=shoulder*[.03,.101,.123,.111,.05][i-5];
  const recess=ease(-4.37,-3.61,z)*(1-ease(-3.18,-1.2,z));
  for(let i=3;i<X.length;i++)X[i]=mixLin(X[i],mixLin(G,.878,(i-2)/9),recess);
  const out={X,Y,lower,G,B,S,H,D,F,E,W,dome};cache.set(z,out);return out;
 }
 const uv=[0,.15,U,.442,.51,.582,.652,.72,.801,.907,.966,1];
 function point(z,p,isTop=1){
  const a=Math.abs(p),s=p<0?-1:1,P=station(z),list=isTop>0?P.Y:P.lower;
  let i=0;while(i<uv.length-2&&uv[i+1]<a)i++;
  let t=cl((a-uv[i])/(uv[i+1]-uv[i]),0,1),v=t;
  if(i===10){v=Math.sin(t*PI*.5);t=1-Math.cos(t*PI*.5);}
  const x=mixLin(P.X[i],P.X[i+1],v),y=mixLin(list[i],list[i+1],t);
  return [x*s,y,z];
 }
 const param=unique([...range(13),...uv]),leftRight=[...param.slice(1).reverse().map(p=>-p),...param],
  under=[...leftRight.filter(p=>p>=0).reverse(),...leftRight.filter(p=>p<=0).reverse()],
  ring=[...leftRight.map(p=>[p,1]),...under.map(p=>[p,-1])],N=ring.length;
 // Baked tone is low-frequency neutral coat variation. Light bands come from normal
 // changes & the actual light, not saturated gold or white stripes painted on.
 const paint=(x,y,z,nx,ny,nz)=>{
  if(z<-5.31+.211*Math.abs(x))return blendColor('#817e7a','#b6b2ac',.43+.44*ny);
  const w=Math.abs(x),tone=.125+.29*ease(-.04,.84,ny)+.13*ease(-4.1,1.2,z)+.06*Math.cos(.48*z+w*.54);
  const k=.32*ease(.2,1,Math.abs(nx))*(1-ease(-.02,.66,ny)),sun=blendColor(C.mainDark,C.mainLight,tone);
  const flank=blendColor(C.flankDark,C.flankLight,.49+.15*Math.cos(.52*z));
  const low=blendColor(C.lowerDark,C.lowerLight,.51+.10*Math.cos(.67*z-w*.5));
  const f=(1-ease(-.61,-.08,ny))*.83;
  return {r:mixLin(mixLin(sun.r,flank.r,k),low.r,f),g:mixLin(mixLin(sun.g,flank.g,k),low.g,f),b:mixLin(mixLin(sun.b,flank.b,k),low.b,f)};
 };
 const xyz=[],ii=[];for(const z of allZ)for(const [p,h] of ring)xyz.push(...point(z,p,h));
 for(let r=0;r+1<allZ.length;r++)for(let j=0;j<N;j++){
  const u=ring[j],v=ring[(j+1)%N];if(u[1]!==v[1]||u[0]===v[0])continue; if(allZ[r]>=z0-1e-8&&allZ[r+1]<=z1+1e-8&&
     u[1]===1&&v[1]===1&&u[0]>=-U-1e-8&&v[0]<=U+1e-8)continue;
  const a=r*N+j,k=r*N+(j+1)%N,d=a+N,e=k+N;
  ii.push(a,d,k,k,d,e);
 }
 // Close the near and far ends with an indexed star fan; the lower and upper skin
 // are already stitched along the entire lateral perimeter.
 for(const [row,dz] of [[0,-1],[allZ.length-1,1]]){
  const off=xyz.length/3,z=allZ[row],ry=station(z).E;xyz.push(0,ry,z);
  for(const [p,h] of ring)xyz.push(...point(z,p,h));
  for(let i=0;i<N;i++){
   const j=(i+1)%N;if(dz<0)ii.push(off,off+1+i,off+1+j);else ii.push(off,off+1+j,off+1+i);
  }
 }
 b.add(xyz,ii,L.paint,paint);
 const visor=(z,p,side)=>{
  const q=point(z,p,1),P=station(z),v=cl(Math.abs(p)/U,0,1);
  const crown=(1-v**1.75);if(side===1)q[1]+=P.dome*crown;
  else q[1]-=(.16+.22*ease(z0+.05,z0+.9,z)*(1-ease(z1-.88,z1,z))) * crown * ease(z0,z0+.20,z)*(1-ease(z1-.20,z1,z));
  return q;
 };
 const winZ=allZ.filter(z=>z>=z0-1e-8&&z<=z1+1e-8),winP=leftRight.filter(u=>Math.abs(u)<=U+1e-8);
 for(const sign of [-1,1]){
  const half=winP.filter(p=>sign*p>=0);
  sheet(b,winZ.map(z=>half.map(p=>visor(z,p,1))),L.glass,(x,y,z,nx,ny)=>blendColor('#101319','#8b7241',.065+.27*Math.abs(nx)+.045*Math.cos(z+.7*x)),[0,1,0]);
 }
 sheet(b,winZ.map(z=>winP.map(p=>visor(z,p,-1))),L.paint,(x,y,z)=>blendColor('#18242b','#414b51',.36+.10*Math.cos(z*1.8)+.10*Math.abs(x)),[0,1,0]);
 // Inside the glass: a pair of subdued gallery plinths, not a model of a cockpit.
 for(const [zl,w,h] of [[-3.63,.236,.12],[-3.22,.181,.085]]){
  const base=visor(zl,0,-1);lens(b,[[-.24,.11,.023],[-.15,w,.079],[.10,w*.91,h],[.20,w*.74,.046]].map(([d,a,k])=>[zl+d,a,k,base[1]+.07,.72]),L.paint,'#34414a',0,20);
 }
 const roof=(p,z,offset=.012)=>{const q=point(z,p,1);q[1]+=offset;return q;};
 for(const s of [-1,1]){
  ribbon(b,(t,f)=>{const z=mixLin(z0,z1,t);return roof(s*(U+(f-.03)*.012),z,.012)},35,L.paint,'#4e5a62');
  ribbon(b,(t,f)=>{const z=mixLin(-4.68,-2.01,t);return roof(s*(.564+(f-.5)*.006),z,.011)},26,L.paint,'#718087');
 }
 // A single, short frame lip, shaped as part of the ribbon and kept below its roof
 // highlight. Tinted surface is actually transparent; no second opaque visor.
 ribbon(b,(t,f)=>{const p=mixLin(-U,U,t),z=-2.344-.18*(1-(p/U)**2)+(f-.5)*.045,q=visor(z,p,1);q[1]+=.010;return q},25,L.paint,'#526069');
 function foldedStroke(sign,up){
  const D=up?A.crests:A.rearLeaves,M=up?23:19,K=28;
  const rings=unique([...range(M),...D.map(q=>q[0])]).map(t=>{const [_,x,y,lead,trail,thick]=up?at(D,t):D[0].map((v,k)=>pick(D.map(q=>[q[0],q[k]]),t));return range(K,0,K-1).map(k=>{
    const a=TAU*k/K,u=(1-Math.cos(a))*.5;
    const depth=thick*signed(Math.sin(a),.76)*(1.30-.53*u);
    const mid=.051*Math.sin(PI*u)*(.25+.75*Math.sin(PI*t)),z=mixLin(lead,trail,u);
    return up?[sign*(x+depth+mid),y+(.058-.018*t)*(u-.34),z]:[sign*x,y+depth+mid,z];})});
  const body=up?(x,y,z,nx)=>blendColor(C.flankDark,C.mainLight,.282+.22*ease(.25,1.96,y)+.12*(nx*sign+.8)+.055*Math.cos(z*.61)):paint;
  rows(b,rings,L.paint,body,up?sign>0:sign<0);
 }
 for(const sign of [-1,1]){foldedStroke(sign,true);foldedStroke(sign,false);}
 // Annular fairing, layered petals and a recessed liner, in game units.
 const polar=(a,r,z)=>[Math.cos(a)*r,.032+Math.sin(a)*r,z];
 const annulus=(profile,color)=>rows(b,profile.map(([z,r])=>range(90,0,89).map(j=>polar(j*TAU/90,r,z))),L.metal,color,false,false);
 annulus([[5.18,.63],[5.59,.748],[5.84,.74],[5.97,.733]],'#646974');
 annulus([[5.94,.736],[6.01,.744],[6.05,.712],[6.15,.709],[6.68,.584]],'#363944');
 annulus([[6.68,.584],[6.68,.539],[6.55,.527],[6.26,.484],[6.13,.438]],(x,y,z)=>blendColor('#16121b','#a29285',ease(6.13,6.72,z)));
 const disc=range(60,0,59).map(j=>polar(j*TAU/60,.444,6.13));
 b.face(disc,L.metal,'#1d1417',[0,0,1]);
 for(let i=0;i<15;i++){
  const a=i*TAU/15,dir=[Math.cos(a),Math.sin(a),0];
  const panel=(j,r,z)=>polar(a+j*TAU/15,r,z);
  const patch=(profile,tint,d=dir)=>sheet(b,profile.map(([r,z,tip,w])=>[-1,-.72,0,.72,1].map(u=>panel(u*w,r+.009*(1-Math.abs(u)),z+tip*(1-Math.abs(u))))),L.metal,tint,d);
  patch([[.74,5.96,-.14,.49],[.754,6.024,.07,.492],[.722,6.18,.043,.49]],'#777781');
  patch([[.725,6.174,.043,.486],[.676,6.42,.012,.46],[.609,6.673,.105,.44]],i%2?'#575461':'#65616b');
  patch([[.61,6.673,.105,.44],[.548,6.67,.105,.44]],'#a89d92',[0,0,1]);
  patch([[.548,6.67,.105,.44],[.52,6.535,0,.445],[.482,6.28,0,.45]],'#857669',dir.map(x=>-x));
  patch([[.49,6.33,0,.042],[.53,6.61,0,.042]],'#38323a',dir.map(x=>-x));
 }
 for(const s of [-1,1]){
  // Bevelled cheek lips. Each edge keeps its own normal across the crease.
  const cheek=[[.83,.32,-3.15],[1.137,.431,-3.33],[1.493,.132,-3.623],[1.218,-.487,-3.184],[1.07,-.586,-3.152],[.662,-.356,-3.113]];
  const loop=(scale,dz,dx=0,dy=0)=>cheek.map(([x,y,z])=>[s*(1.187+(x-1.187)*scale+dx),-.113+(y+.113)*scale+dy,z+dz]);
  const shell=[loop(.85,.249),loop(.89,.064),loop(.94,.008),loop(1,0),loop(1.07,.18),loop(1.19,.92,-.058,.047),loop(1.24,1.74,-.074,.039),loop(1.09,2.81,-.145,.023),loop(.84,4.22,-.24,.032)];
  for(let i=0;i<6;i++){
   const j=(i+1)%6,side=cheek[j][1]-cheek[i][1],up=cheek[j][0]-cheek[i][0];
   for(const [l,h,c,d] of [[0,1,'#0b1016',[-s*side,up,-.4]],[1,2,'#4d5661',[s*.4,0,-1]],[2,3,'#a2a7ac',[0,0,-1]],[3,8,i<2?'#808994':i===2?'#687380':'#46515c',[-s*side,up,0]]]){
    sheet(b,shell.slice(l,h+1).map(q=>[q[i],q[j]]),L.paint,c,d);
   }
  }
  b.face(shell[0],L.paint,'#080c12',[0,0,-1]);
  // Chined tail booms bridge the wing roots and horizontal stabilisers.
  const boom=[[2.57,.18,.11,.196],[3.33,.32,.21,.149],[4.76,.318,.185,.08],[5.72,.263,.136,.052],[6.13,.18,.086,.034],[6.32,.035,.019,.043]];
  lens(b,boom.map(q=>[...q,.69]),L.paint,'#666f7a',s*1.167,16);
  // Conformal wing panels, hinge gaps, serrated boundaries and access covers.
  const skin=(x,z,dy=.009)=>{
   const xs=station(z).X;let i=0;
   while(i<10&&xs[i+1]<x)i++;
   return roof(s*mixLin(uv[i],uv[i+1],sat((x-xs[i])/(xs[i+1]-xs[i]))),z,dy);
  };
  const line=(pts,w,c)=>{for(let i=1;i<pts.length;i++){
   const [x,z]=pts[i-1],[X,Z]=pts[i],len=Math.hypot(X-x,Z-z);
   ribbon(b,(t,f)=>skin(mix(x,X,t)+(f-.5)*w*(Z-z)/len,mix(z,Z,t)-(f-.5)*w*(X-x)/len,.012),Math.max(3,Math.ceil(len*8)),L.paint,c);
  }};
  const seam='#46505a',tape='#939ba1';
  line([[1.98,-.33],[4.62,2.14],[4.62,2.99],[1.87,3.74],[1.66,3.43]],.042,tape);
  line([[2.05,-.12],[4.5,2.23]],.016,seam);
  line([[1.89,3.08],[3.31,2.71],[3.42,2.81],[4.64,2.5]],.029,seam);
  line([[3.31,2.71],[3.42,3.33]],.026,seam);
  line([[1.97,.12],[1.84,1.83],[2.23,2.17],[1.88,2.57],[1.89,3.62]],.023,seam);
  line([[.55,-1.78],[.79,-1.43],[.79,.8],[.96,1.02],[.96,1.86]],.021,'#525c66');
  line([[.062,-1.31],[.37,-1.31],[.479,-1.11],[.479,-.4],[.312,-.207],[.02,-.207]],.029,'#505863');
  line([[.015,2.91],[.28,2.74],[.46,2.93],[.7,2.76],[.7,4.88],[.56,5.09]],.024,'#515864');
  const ram='#a4a5a1';
  for(const z of [.8,1.53,2.27,3.02,3.72]){
   line([[.551,z],[.88,z-.167],[1.28,z-.303],[1.41,z-.476],[1.62,z-.501]],.068,ram);
  }
  line([[.551,.8],[.551,3.72]],.071,ram);
  line([[1.62,.299],[1.62,3.219]],.073,ram);
  line([[.032,-1.53],[.295,-1.37],[.295,-1.19]],.084,ram);
  line([[.07,-.226],[.335,-.226],[.455,-.411],[.455,-.991]],.067,ram);
  line([[.79,-1.984],[1.18,-2.233],[1.23,-1.66],[1.432,-1.532],[1.45,-.51],[.85,-.088],[.85,-.498],[1.166,-.718]],.052,ram);
  for(const z of [.22,4.08,4.45])line([[.013,z],[.293,z-.105],[.48,z-.292]],.079,ram);
  line([[3.39,2.81],[4.64,2.51],[4.64,2.05],[4.29,1.76]],.066,'#969b9c');
  line([[1.97,3.17],[3.28,2.819]],.068,'#999d9e');
  // Tailplane edge tape follows the polygonal span stations.
  const stabilizer=(t,f)=>{
   const [_,x,y,l,r,w]=A.rearLeaves[0].map((v,k)=>pick(A.rearLeaves.map(q=>[q[0],q[k]]),t));
   return [s*x,y+w*Math.pow(2*Math.sqrt(f*(1-f)),.76)*(1.3-.53*f)+.051*Math.sin(PI*f)*(.25+.75*Math.sin(PI*t))+.009,mix(l,r,f)];
  };
  for(const f of [.095,.786])ribbon(b,(t,g)=>stabilizer(.245+.709*t,f+.018*g),32,L.paint,f<.2?'#90989d':'#525966');
  // Narrow radome seam follows the compound cross-section.
  for(const h of [-1,1])ribbon(b,(t,f)=>{const q=point(-5.363+.175*t+.028*f,t*s,h);q[1]+=.007*h;return q},31,L.paint,'#575d65',[0,h,0]);
  // Fin cap and rudder boundary on both sides, sampled on the fin surface.
  for(const u of [-1,1]){
   const fin=(t,f)=>{
    const [_,x,y,l,r,w]=at(A.crests,t);
    const d=w*Math.pow(2*Math.sqrt(f*(1-f)),.76)*(1.30-.53*f);
    return [s*(x+.051*Math.sin(PI*f)*(.25+.75*Math.sin(PI*t))+u*(d+.009)),y+(.058-.018*t)*(f-.34),mix(l,r,f)];
   };
   for(const [t,w,color] of [[.90,.018,'#434a56'],[.923,.053,'#838a91'],[.27,.011,'#484f5c']])
    ribbon(b,(a,g)=>fin(t+w*g,.04+.921*a),19,L.paint,color,[s*u,0,0]);
   ribbon(b,(t,g)=>fin(.225+.68*t,.707+.023*g),17,L.paint,'#474e56',[s*u,0,0]);
  }
 }
 // Faceted under-nose window and seat under the amber glazing.
 lens(b,[[-5.29,.038,.047,-.423,.55],[-4.99,.218,.15,-.492,.59],[-4.71,.212,.136,-.524,.54],[-4.47,.082,.031,-.556,.63]],L.metal,'#38414e',0,8);
 lens(b,[[-3.31,.19,.18,.856,.45],[-3.19,.249,.266,.907,.47],[-3.017,.236,.227,.894,.49],[-2.92,.175,.169,.81,.42]],L.paint,'#222933',0,14);
 // Tiny wing position jewels share a single existing pass; never light the body.
 for(const s of [-1,1]){const a=roof(s*.980,2.36,.016);ellipse(b,L.ink,s<0?'#b27469':'#81aaa2',...a,.030,.028,.090);}
 const root=b.end();
 // The axial path remains geometrically smooth after splitting the two halves
 // for LOD: the transverse derivative on this mirror line is zero.
 for(const mesh of root.children)if(mesh.material===L.paint||mesh.material===L.glass){
  const g=mesh.geometry,p=g.attributes.position,n=g.attributes.normal;
  for(let i=0;i<p.count;i++)if(Math.abs(p.getX(i))<.000001&&Math.abs(n.getY(i))>.15)n.setX(i,0);
 }
 polishExhibitBuffers(root);
 // Each pair of bevel skins shares spatial boundary samples but separate normals.
 // Keep both edges at exactly the authored positions when the local LOD is built.
 for(const mesh of root.children)if(mesh.material===L.paint||mesh.material===L.glass||mesh.material===L.metal)mesh.geometry.userData.preserveLODBoundaries=true;
 root.userData.jetFxPorts=[[0,.032,6.682,.538]];
 root.userData.sculpture='Slate / 岩序 • folded pewter, original game artwork';root.userData.artMaster='slate-art-form-v1';
 return root;
}

function polishExhibitBuffers(root){
 // Compact used indexed vertices and reject exactly or numerically empty triangles once,
 // before LOD construction. Keep different normals/colours on deliberately unmixed seams.
 for(const mesh of root.children){
  const old=mesh.geometry,attr=old.attributes,idx=old.index.array,p=attr.position.array;
  const ii=[],map=new Map(),vp=[],vn=[],vc=[],geomNormals=[];
  const remap=i=>{if(map.has(i))return map.get(i);const n=vp.length/3;map.set(i,n);
   vp.push(p[3*i],p[3*i+1],p[3*i+2]);vn.push(attr.normal.getX(i),attr.normal.getY(i),attr.normal.getZ(i));vc.push(attr.color.getX(i),attr.color.getY(i),attr.color.getZ(i));geomNormals.push(0,0,0);return n;};
  for(let k=0;k<idx.length;k+=3){const [a,d,e]=[idx[k],idx[k+1],idx[k+2]],ux=p[d*3]-p[a*3],uy=p[d*3+1]-p[a*3+1],uz=p[d*3+2]-p[a*3+2],vx=p[e*3]-p[a*3],vy=p[e*3+1]-p[a*3+1],vz=p[e*3+2]-p[a*3+2];
   const nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;if(nx*nx+ny*ny+nz*nz<=1e-18)continue;
   for(const i of [a,d,e]){const n=remap(i);ii.push(n);geomNormals[n*3]+=nx;geomNormals[n*3+1]+=ny;geomNormals[n*3+2]+=nz;}}
  for(let i=0;i<vn.length;i+=3){let x=vn[i],y=vn[i+1],z=vn[i+2],l=Math.hypot(x,y,z);
   if(l<1e-7){x=geomNormals[i];y=geomNormals[i+1];z=geomNormals[i+2];l=Math.hypot(x,y,z);}
   if(l<1e-12)throw Error('Undefined exhibition surface normal');vn[i]=x/l;vn[i+1]=y/l;vn[i+2]=z/l;}
  const g=new T.BufferGeometry();for(const [k,v]of [['position',vp],['normal',vn],['color',vc]])g.setAttribute(k,new T.Float32BufferAttribute(v,3));g.setIndex(ii);g.computeBoundingSphere();mesh.geometry=g;old.dispose();
 }
}
// HERON / 夜鹭. This second exhibition sculpture has an independent control net:
// a long "porcelain reed", with two lateral apertures from which folded extension
// surfaces emerge. The central floor for its long glass inset is depressed.
// Numbers describe an invented digital art piece; no real aircraft was measured.
function heronExhibition(L){
 const b=new Clay('J-20');
 // t, z, centre height, half-breadth, crown height, belly depth, upper ridge bias.
 const reed=[[0,-8.68,-.10,.036,.044,.038,.05],[.047,-7.98,-.045,.26,.20,.182,.08],
  [.13,-6.70,.04,.491,.38,.33,.075],[.235,-5.12,.126,.655,.53,.45,.067],
  [.32,-3.76,.116,.791,.615,.52,.095],[.435,-1.94,.098,1.268,.662,.58,.13],
  [.54,-.30,.089,1.462,.594,.589,.18],[.685,1.98,.081,1.564,.506,.56,.23],
  [.80,3.8,.07,1.481,.426,.48,.25],[.90,5.39,.063,1.321,.403,.44,.20],
  [.973,6.55,.04,1.058,.32,.32,.16],[1,6.82,.026,.74,.196,.224,.12]];
 const NT=71,NA=60,T0=27,T1=61,AK=4,open0=10,open1=23,GL=6,zen=NA/4;
 const id=(t,a)=>t*NA+(a+NA)%NA,xyz=[],faces=[];
 const axialCache=new Map(),axial=t=>{let q=axialCache.get(t);if(!q){q=at(reed,t);axialCache.set(t,q)}return q;};
 function wrap(t,a){
  const p=axial(t),cs=Math.cos(a),sn=Math.sin(a),ab=Math.abs(cs);
  const frontBow=Math.exp(-(((t-open0/NT)/.048)**2)),rearBow=Math.exp(-(((t-open1/NT)/.053)**2)),roof=ease(.57,.91,sn);
  // Chined bow softens into a broad shoulder. Rear crown splits into two lobes.
  const waist=ease(.235,.47,t), split=ease(.365,.775,t);
  const x=p[3]*signed(cs,.86-.29*waist)*(1-.24*roof*(frontBow+.60*rearBow));
  const zArt=p[1]+(frontBow*.43-rearBow*.48)*cs*cs*roof;
  const ridge=Math.exp(-(((ab-.53)/.295)**2)),groove=Math.exp(-((ab/.31)**2));
  const h=p[4]*(1-.28*ab**2)+split*(.207*ridge-.152*groove),
   k=p[5]*(.94+.07*groove)+split*(.093*ridge-.094*groove);
  const chine=1-.43*(1-waist)*ab**4;
  return [x,p[2]+chine*(sn>=0?h*signed(sn,.88-.365*waist):k*signed(sn,.84-.19*waist)),zArt];
 }
 const node=q=>{const n=xyz.length/3;xyz.push(...q);return n;};
 for(let t=0;t<=NT;t++)for(let a=0;a<NA;a++)node(wrap(t/NT,a*TAU/NA));
 // The artwork's lateral openings are purely geometric seams, filled by the wings'
 // own stitches. No exterior or interior technical component is represented.
 for(let t=0;t<NT;t++)for(let a=0;a<NA;a++){
  const middle=(a+.5),edge=Math.min(middle,NA-middle,Math.abs(middle-NA/2));
  if(t>=T0&&t<T1&&edge<AK)continue;
  if(t>=open0&&t<open1&&a>=zen-GL&&a<zen+GL)continue;
  const p=id(t,a),l=id(t,a+1),h=id(t+1,a),m=id(t+1,a+1);faces.push(p,l,h,l,m,h);
 }
 const hullpaint=(x,y,z,nx,ny,nz)=>{
  const ax=Math.abs(x),m=.48+.13*Math.cos(.71*z+.60*ax)+.08*Math.sin(.76*ax-.4*z);
  const joint=.16*Math.exp(-(((ax-.88)/.34)**2)-(((z-4.4)/1.4)**2));
  const color=blendColor('#424d59','#969fa7',m+.14*ny-joint);
  const bottom=blendColor('#737e7d','#969e92',.47+.19*Math.cos(.63*z+ax*.4)),f=.48*ease(.12,.88,-ny);
  return {r:mix(color.r,bottom.r,f),g:mix(color.g,bottom.g,f),b:mix(color.b,bottom.b,f)};
 };
 const ends=[T0/NT,T1/NT],aEnd=AK*TAU/NA;
 // Straight outer edges with a short clipped corner at the tips.
 const tracing=[[0,0,0,0,.225,0],[.12,.13,-2.18,4.93,.202,.01],[.31,.33,-.91,4.85,.158,-.018],
 [.53,.55,.5,4.76,.122,-.028],[.69,.72,1.59,4.69,.092,-.034],[.83,.85,2.42,4.64,.071,-.042],
 [.94,.952,3.08,4.6,.046,-.047],[1,1,3.43,4.48,.028,-.052]];
 const tip=5.53;const p0=at(reed,ends[0])[1],p1=at(reed,ends[1])[1];tracing[0][2]=p0;tracing[0][3]=p1;
 function sailPoint(sign,span,u,side){
  const t=mix(ends[0],ends[1],u),root=wrap(t,sign>0?side*aEnd:PI-side*aEnd),stroke=at(tracing,span),
   chordBias=(.075-.13*u)*Math.sin(PI*span),ax=mix(Math.abs(root[0]),tip,stroke[1])+chordBias,
   arc=Math.sin(PI*u)**.82,transition=ease(0,.26,span),z=mix(stroke[2],stroke[3],u),
   mid=.078+stroke[5]+.028*Math.sin(PI*span)+.028*(u-.32)*span,
   target=mid+side*stroke[4]*(.33+.77*arc)+.032*arc*Math.sin(PI*span);
  // Begin tangentially at the flank, not as a board placed through a cylinder.
  return [sign*ax,mix(root[1],target,transition),mix(root[2],z,ease(0,.12,span))];
 }
 for(const sign of [-1,1]){
  const ring=[],baseA=sign>0?0:NA/2, ang=s=>baseA+sign*s;
  // Around the aperture: upper side to rear, around the end, back along underside, close at fore end.
  for(let t=T0;t<=T1;t++)ring.push([t,AK]);
  for(let k=AK-1;k>=-AK;k--)ring.push([T1,k]);
  for(let t=T1-1;t>=T0;t--)ring.push([t,-AK]);
  for(let k=-AK+1;k<AK;k++)ring.push([T0,k]);
  let prev=ring.map(([t,a])=>id(t,ang(a)));
  for(const span of range(19,.036,1)){
   const next=ring.map(([t,a])=>{const q=sailPoint(sign,span,(t-T0)/(T1-T0),a/AK);return node(q)});
   for(let j=0;j<ring.length;j++){const k=(j+1)%ring.length,p=prev[j],l=prev[k],h=next[j],n=next[k];
    if(sign>0)faces.push(p,l,h,l,n,h);else faces.push(p,h,l,l,h,n);}
   prev=next;
  }
  const outside=prev.map(i=>xyz.slice(i*3,i*3+3));b.face(outside,L.paint,'#7d9190',[sign,0,0]);
 }
 b.add(xyz,faces,L.paint,hullpaint);
 for(const t of [0,1]){const pts=range(NA,0,NA-1).map(a=>wrap(t,a*TAU/NA));b.face(pts,L.paint,'#71807f',[0,0,t?1:-1]);}
 const glazed=(t,a,f)=>{const q=wrap(t/NT,a*TAU/NA),u=(t-open0)/(open1-open0),d=Math.abs(a-zen)/GL;
  const v=Math.max(0,1-d*d)*Math.max(0,Math.sin(PI*u))**.72;
  q[1]+=(f>0?.495:-.20)*v;return q};
 const deckGrid=(f,material,pigment)=>sheet(b,range(open1-open0+1,open0,open1).map(t=>range(2*GL+1,zen-GL,zen+GL).map(a=>glazed(t,a,f))),material,pigment,[0,1,0]);
 deckGrid(-1,L.paint,'#24363c');
 L.glass.opacity=.66;
 deckGrid(1,L.glass,(x,y,z,nx,ny)=>blendColor('#1b2838','#a8976d',.23+.18*ny+.09*Math.sin(3.*nx)));
 const c0=glazed(17,zen,-1);
 lens(b,[[-.33,.12,.075],[-.19,.22,.123],[.13,.22,.117],[.26,.15,.073]].map(([z,x,h])=>[c0[2]+z,x,h,c0[1]+.10,.68]),L.paint,'#344447',0,20);
 for(const q of [-1,1])ribbon(b,(t,f)=>{const p=glazed(mix(open0,open1,t),zen+q*(GL+(f-.49)*.21),1);p[1]+=.009;return p},22,L.paint,'#5d7075');
 for(const j of [open0,open1])ribbon(b,(t,f)=>{const p=glazed(j+(f-.50)*.11,zen+GL*(2*t-1),1);p[1]+=.009;return p},19,L.paint,'#6e7d7e');
 ribbon(b,(t,f)=>{let a=zen+GL*(t*2-1),p=glazed(19.75+(f-.5)*.195+.54*Math.abs(2*t-1),a,1);p[1]+=.008;return p},25,L.paint,'#637479');
 function sculptures(sign,plume){
  // Two different auxiliary art strokes share only the closed-ring batch primitive.
  const sections=plume?[[0,1.08,.09,2.75,6.12,.145],[.17,1.25,.44,3.16,6.15,.124],
    [.44,1.53,1.02,3.86,6.19,.095],[.9,2,1.98,5.03,6.27,.052],[1,2.08,2.13,5.23,6.23,.031]]:
    [[0,.55,.18,-4.55,-1.55,.112],[.22,1.06,.182,-4.12,-1.68,.094],
    [.52,1.79,.19,-3.54,-1.89,.064],[.91,2.74,.201,-2.77,-2.17,.039],[1,2.92,.209,-2.61,-2.23,.025]];
  const rings=range(17).map(t=>{const r=at(sections,t);return range(28,0,27).map(j=>{
    const a=j*TAU/28,u=(1-Math.cos(a))*.5,z=mix(r[3],r[4],u),bump=r[5]*Math.sin(a)*(1.35-.55*u),
    bow=Math.sin(PI*u)*Math.sin(PI*t)*(plume?.019:.016);
    return plume?[sign*(r[1]+bow+bump),r[2]+.065*Math.sin(PI*u)*t,z]:[sign*r[1],r[2]+bow+bump,z]})});
  rows(b,rings,L.paint,plume?((x,y,z)=>blendColor('#45525c','#909daa',.29+.35*ease(.3,2.1,y)+.10*Math.cos(.79*z))):hullpaint,plume?sign>0:sign<0);
  // Chord-following hinge seam on both canards and canted fins.
  for(const face of [1,-1]){
   const trace=(span,u)=>{
    const [_,x,y,lo,hi,w]=at(sections,span),f=Math.sin(PI*u)*Math.sin(PI*span),
     r=face*(2*w*Math.sqrt(u*(1-u))*(1.35-.55*u)+.008),z=mix(lo,hi,u);
    return plume?[sign*(x+.019*f+r),y+.065*Math.sin(PI*u)*span,z]:[sign*x,y+.016*f+r,z];
   };
   const normal=plume?[sign*face,0,0]:[0,face,0];
   ribbon(b,(t,v)=>trace(.17+.795*t,.743+.017*v),21,L.paint,'#424d55',normal);
   if(plume){
    ribbon(b,(t,v)=>trace(.912+.036*v,.053+.883*t),15,L.paint,'#adb3b7',normal);
    ribbon(b,(t,v)=>trace(.291+.019*v,.108+.61*t),15,L.paint,'#46515c',normal);
   }
  }
 }
 for(const sign of [-1,1]){
  sculptures(sign,false);sculptures(sign,true);
  const strip=(lo,hi,v0,v1,color,side=1)=>sheet(b,range(16,lo,hi).map(s=>range(5).map(f=>{
   const q=sailPoint(sign,s,mix(v0(s),v1(s),f),side);q[1]+=.016*side;return q})),L.paint,color,[0,side,0]);
  strip(.165,.987,s=>.022,s=>.056+.028*s,'#a6b0b6');
  strip(.215,.95,s=>.13,s=>.137,'#525d65');
  strip(.239,.959,s=>.805-.105*s,s=>.814-.105*s,'#44525c');
  for(const span of [.242,.514,.823,.954]){
   ribbon(b,(t,f)=>{
    const q=sailPoint(sign,span+.005*f,mix(.805-.105*span,.972,t),1);
    q[1]+=.015;return q;
   },8,L.paint,'#465460');
  }
  // V-shaped seam tracking the break between the spine and aft shoulders.
  for(const offset of [0,.14])ribbon(b,(u,v)=>{
   const p=wrap(.533+.265*u,PI/2-sign*(.28+offset+.027*Math.cos(3*PI*u)+.015*v));
   p[1]+=.012;return p;
  },32,L.paint,'#515e65');
  strip(.20,.76,s=>.47-.19*s,s=>.59-.23*s,'#8f9a93',-1);
  for(let i=0;i<2;i++){const q=sailPoint(sign,.967,.42+i*.04,1);q[1]+=.022;ellipse(b,L.ink,sign<0?'#a96f62':'#78a7a0',...q,.027,.019,.044);}
 }
 // Faceted flanks, shallow dark insets and bevels are visual shells.
 for(const side of [-1,1]){
  const profile=[[.68,.26],[1.32,.32],[1.48,.22],[1.24,-.39],[.68,-.32]];
  const section=(z,w,h,shift)=>profile.map(([x,y])=>[side*(shift+(x-1)*w),y*h,z-(y+.02)*.78]);
  const rings=[[-4.24,.86,.91,.93],[-4.12,.96,.97,.94],[-3.58,1.03,1,.98],[-2.38,1.1,1.04,1],
   [-1.4,1.06,.92,1.03],[.21,.92,.81,1.02],[1.4,.74,.63,.94]].map(q=>section(...q));
  rows(b,rings,L.paint,hullpaint,side>0,false);
  const bevel=[rings[0],section(-4.265,.825,.863,.928),section(-4.252,.744,.775,.933),section(-4.045,.645,.68,.927)];
  rows(b,bevel,L.metal,'#626d75',side<0,false);
  b.face(bevel.at(-1),L.paint,'#242d33',[0,0,-1]);
  // Paired rounded tail fairings merge into the hull before separating.
  const end=[[3.31,.546,.33,.71],[4.62,.632,.48,.704],[5.62,.585,.487,.693],
   [6.25,.533,.459,.669],[6.41,.498,.428,.653],[6.65,.478,.417,.65],[7.12,.415,.38,.65]];
  const ring=([z,w,h,x])=>range(36,0,35).map(i=>[side*x+w*Math.cos(i*TAU/36),.03+h*Math.sin(i*TAU/36),z]);
  rows(b,end.slice(0,5).map(ring),L.paint,hullpaint,false,false);
  rows(b,[...end.slice(4),[7.135,.366,.331,.65],[7.05,.334,.302,.65]].map(ring),L.metal,
   (x,y,z)=>blendColor('#364047','#7c8282',.36+.14*Math.cos(z*44)+.21*Math.cos(12*Math.atan2(y-.03,x-side*.65))),false,false);
  b.face(ring([7.05,.334,.302,.65]),L.paint,'#1d2329',[0,0,1]);
  // Overlapping metallic petals with a shallow sawtooth end.
  for(let i=0;i<12;i++){
   const a=TAU*i/12;
   sheet(b,range(5).map(t=>range(5).map(u=>{
    const phi=a+(u-.5)*.495,crest=1-2*Math.abs(u-.5);
    const z=6.53+.57*t+.065*crest*t;
    const r=.01+.009*crest;
    return [side*.65+(.497-.082*t+r)*Math.cos(phi),.03+(.425-.045*t+r)*Math.sin(phi),z];
   })),L.metal,i%2?'#565968':'#70737b',[Math.cos(a),Math.sin(a),0]);
  }
  const lower=[[0,1.04,-.105,4.49,6.17,.083],[.65,1.33,-.60,5.17,6.03,.061],[1,1.46,-.85,5.56,5.96,.025]];
  rows(b,lower.map(([t,x,y,f,r,w])=>range(20,0,19).map(i=>[side*x+w*Math.sin(i*TAU/20),y,mix(f,r,.5-.5*Math.cos(i*TAU/20))])),L.paint,hullpaint,true);
 }
 const root=b.end();polishExhibitBuffers(root);root.userData.sculpture='Heron • independent axial ribbon original';return root;
}

const axis=new T.Vector3(0,0,1);
/** Air-show visual adapters only. Both model IDs refer to decorative game appearances. */
export function buildStealthFighterModel(id){
 if(id!=='j20'&&id!=='f35')throw new RangeError('Unknown show appearance: '+id);
 const long=id==='j20',L={paint:mat('Satin pewter paint',.48,.18),glass:exhibitGlass(),metal:mat('Satin alloy trim',.38,.49),ink:basic('Position lamps')},plane=long?heronExhibition(L):slateExhibition(L),deck=buildSportDeck();
 const camera=long?{seat:[0,1.02,-4.48],chase:[1.12,5.52,23.6],look:[0,.54,-7.7],orbitDistance:29}:{seat:[0,1.08,-3.54],chase:[.98,4.80,20.8],look:[0,.49,-6.8],orbitDistance:25};
 const airflowAnchors=long?{tip:[5.49,.04,4.44],innerTip:[4.32,.09,4.61],overWing:[1.83,.24,.69],nose:[0,.56,-5.25]}:{tip:[4.75,-.05,2.74],innerTip:[3.72,-.10,3.02],overWing:[1.61,.08,.38],nose:[0,.67,-4.6]};
 for(const mesh of plane.children){
  if(mesh.material===L.glass)mesh.renderOrder=6;
  // Heron's painted hull has deliberately open borders shared with the separate
  // glass/inset parts. Preserve those border vertices across screen-size tiers.
  if(long&&mesh.material===L.paint)mesh.geometry.userData.preserveLODBoundaries=true;
 }
 plane.userData.variant=id;plane.userData.category='Decorative air-show miniature';
 const update=(flight={},dt=0,mode=0)=>{if(mode===1){deck.needle.quaternion.setFromAxisAngle(axis,-finite(flight.bank)*PI/180);deck.needle.position.y=deck.rest-cl(finite(flight.pitchAngle),-16,16)*.0015}};
 deck.g.userData.syncInstruments=flight=>update(flight,0,1);
 return {plane,cockpit:deck.g,camera,airflowAnchors,update};
}
