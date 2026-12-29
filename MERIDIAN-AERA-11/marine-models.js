/* MERIDIAN • recreational marine fleet. All geometry and paint are procedural.
   Metres, +X starboard, +Y up, –Z forward; y=0 is the surface craft waterline.
   Only the active model is built. Opaque batched components and one ordinary
   alpha surface for the civil observation dome; no asset or texture fetch. */
import * as T from './vendor/three.module.min.js';
const PI=Math.PI,TAU=2*PI, V=a=>new T.Vector3(...a),UP=new T.Vector3(0,1,0),I=new T.Quaternion(),O=[0,0,0],ONE=[1,1,1];
const cream='#e8e2d1',ivory='#eceae2',teak='#9c7759',plank='#ad8d6d',steel='#b2b9b7',ink='#28343a',glass='#3e5057',orange='#c76e48',deep='#23333b';
const lim=(a,l,h)=>Math.max(l,Math.min(a,h)),lerp=(a,b,f)=>a+(b-a)*f;
function meshGeo(p,ix){let g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setIndex(ix);g.computeVertexNormals();return g;}
// Filter only exact zero-area index triplets after float transforms, then
// compact all remaining vertices. Keep every genuinely nonzero thin feature.
// A collapsed roof edge/ellipsoid pole is a triangle fan, never a zero quad.
function cleanBatch(b){const {p,n,c}=b,src=b.i,used=new Uint8Array(p.length/3),indices=[];
 for(let i=0;i<src.length;i+=3){const a=src[i],d=src[i+1],e=src[i+2],j=3*a,k=3*d,l=3*e;
  const ux=p[k]-p[j],uy=p[k+1]-p[j+1],uz=p[k+2]-p[j+2],vx=p[l]-p[j],vy=p[l+1]-p[j+1],vz=p[l+2]-p[j+2];
  const X=uy*vz-uz*vy,Y=uz*vx-ux*vz,Z=ux*vy-uy*vx;if(X===0&&Y===0&&Z===0)continue;indices.push(a,d,e);used[a]=used[d]=used[e]=1;
  for(const j2 of [j,k,l])if(n[j2]===0&&n[j2+1]===0&&n[j2+2]===0){const h=Math.hypot(X,Y,Z);n[j2]=X/h;n[j2+1]=Y/h;n[j2+2]=Z/h;}}
 const map=new Uint32Array(used.length);let k=0;for(let i=0;i<used.length;i++)if(used[i]){map[i]=k;for(const a of [p,n,c])for(let j=0;j<3;j++)a[3*k+j]=a[3*i+j];k++;}
 p.length=n.length=c.length=k*3;for(let i=0;i<indices.length;i++)indices[i]=map[indices[i]];b.i=indices;}
function painter(){
 const mats={h:new T.MeshStandardMaterial({name:'Marine enamel • timber and fabric',vertexColors:true,roughness:.51,metalness:.035,side:T.DoubleSide}),g:new T.MeshStandardMaterial({name:'Ocean-tinted glazing',vertexColors:true,roughness:.21,metalness:.09,side:T.DoubleSide}),m:new T.MeshStandardMaterial({name:'Brushed marine fittings',vertexColors:true,roughness:.29,metalness:.38,side:T.DoubleSide}),l:new T.MeshBasicMaterial({name:'Instrument and navigation lenses',vertexColors:true,side:T.DoubleSide})};
 const bins={},M=new T.Matrix4(),v=new T.Vector3(),s=new T.Vector3(),color=new T.Color();
 const add=(layer,col,g,xyz=O,scale=ONE,rot=I)=>{
   g.applyMatrix4(M.compose(v.fromArray(xyz),rot,s.fromArray(scale)));const palette=Array.isArray(col)?col.map(c=>new T.Color(c)):null;const live=typeof col==='function';if(!palette&&!live)color.set(col);
   const b=bins[layer]??=( {p:[],n:[],c:[],i:[]} ),p=g.attributes.position,n=g.attributes.normal,k=b.p.length/3;
   for(let i=0;i<p.count;i++){b.p.push(p.getX(i),p.getY(i),p.getZ(i));b.n.push(n.getX(i),n.getY(i),n.getZ(i));const cc=live?col(p.getX(i),p.getY(i),p.getZ(i),n.getX(i),n.getY(i),n.getZ(i),color):palette?palette[Math.min(i,palette.length-1)]:color;const facing=layer==='m'?(.85+.14*n.getY(i)+.035*Math.abs(n.getX(i))):1;b.c.push(cc.r*facing,cc.g*facing,cc.b*facing);}
   if(g.index){for(let j of g.index.array)b.i.push(j+k);}else{for(let j=0;j<p.count;j++)b.i.push(j+k);}g.dispose();
 };
 const box=(c,p,d,l='h')=>add(l,c,new T.BoxGeometry(...d),p);
 const ell=(c,p,rad,l='h',seg=24)=>add(l,c,new T.SphereGeometry(1,seg,Math.max(8,seg>>1)),p,rad);
 const quad=(c,a,b,d,e,l='h')=>add(l,c,meshGeo([...a,...b,...d,...e],[0,1,2,0,2,3]));
 const rod=(c,a,b,r,l='m',n=8,rad2=r)=>{const x=V(a),d=V(b).sub(x),len=d.length();if(len<1e-7)return;const q=new T.Quaternion().setFromUnitVectors(UP,d.clone().divideScalar(len));add(l,c,new T.CylinderGeometry(rad2,r,len,n),x.addScaledVector(d,.5).toArray(),ONE,q);};
 const line=(c,points,r,l='m',n=8)=>{for(let j=1;j<points.length;j++)rod(c,points[j-1],points[j],r,l,n);};
 const tor=(c,p,r,thick,rot=I,l='m',n=32)=>add(l,c,new T.TorusGeometry(r,thick,7,n),p,ONE,rot);
 const end=name=>{const g=new T.Group();g.name=name;for(const [key,b] of Object.entries(bins)){cleanBatch(b);let f=new T.BufferGeometry();for(const [n,a] of [['position',b.p],['normal',b.n],['color',b.c]])f.setAttribute(n,new T.Float32BufferAttribute(a,3));f.setIndex(b.i);f.computeBoundingSphere();const m=new T.Mesh(f,mats[key]);m.name=mats[key].name;g.add(m);}for(const k in mats)if(!bins[k])mats[k].dispose();return g;};
 return {add,box,ell,quad,rod,line,tor,end};
}
// Station: distance longitudinally, sheer halfwidth, sheer height, keel height.
// Keel progressively rises toward the stem. Separate chine strakes catch light.
const surf={speedboat:[[-4.5,.022,.744,.45],[-4.23,.49,.74,.036],[-3.58,.936,.701,-.24],[-2.48,1.223,.63,-.40],[-1.36,1.344,.556,-.49],[.25,1.361,.49,-.53],[1.83,1.339,.505,-.49],[3.00,1.23,.554,-.42],[3.64,1.10,.561,-.32]],yacht:[[-7.4,.035,1.53,.69],[-7.07,.601,1.48,-.10],[-6.39,1.168,1.32,-.63],[-5.10,1.667,1.19,-.91],[-3.33,2.041,1.13,-.99],[-.67,2.222,1.01,-1.04],[2.72,2.207,.955,-1.03],[5.20,2.166,.907,-.89],[6.70,1.960,.859,-.66]]};
// Shape-preserving Hermite stations. In close orbit the bow and its varnished
// deck now share a smooth continuous sheer; no overshoot beyond the game hull.
function stAt(st,z){let j=1;while(j+1<st.length&&st[j][0]<z)j++;const a=st[j-1],b=st[j],h=b[0]-a[0],f=lim((z-a[0])/h,0,1),f2=f*f,f3=f2*f;
 const slope=(i,d)=>{if(i===0)return(st[1][d]-st[0][d])/(st[1][0]-st[0][0]);if(i===st.length-1)return(st[i][d]-st[i-1][d])/(st[i][0]-st[i-1][0]);
  const l=st[i][0]-st[i-1][0],r=st[i+1][0]-st[i][0],m=(st[i][d]-st[i-1][d])/l,n=(st[i+1][d]-st[i][d])/r;return m*n<=0?0:3*(l+r)/((2*r+l)/m+(r+2*l)/n);};
 return [z,...[1,2,3].map(d=>(2*f3-3*f2+1)*a[d]+(f3-2*f2+f)*h*slope(j-1,d)+(-2*f3+3*f2)*b[d]+(f3-f2)*h*slope(j,d))];}
function fairStations(st){const r=[];for(let j=1;j<st.length;j++){const n=st[0][0]<-6?(j<5?5:3):(j<5?6:4);for(let k=0;k<n;k++)r.push(stAt(st,lerp(st[j-1][0],st[j][0],k/n)));}r.push(st.at(-1));return r;}
// One welded, capped strip for bent rails and piping. Filleted corner samples
// avoid the separate flat end-caps and pinched seams of chained cylinders.
function bent(p,col,input,r,layer='m',n=8,trim=.075){if(input.length<2)return;const src=input.map(V),pts=[src[0]];
 for(let i=1;i+1<src.length;i++){const a=src[i-1],b=src[i],c=src[i+1],l=a.distanceTo(b),h=b.distanceTo(c);if(l<1e-6||h<1e-6)continue;
  const inV=b.clone().sub(a).multiplyScalar(1/l),outV=c.clone().sub(b).multiplyScalar(1/h),cut=Math.min(l*.32,h*.32,trim);
  if(inV.dot(outV)>.993||cut<.001){pts.push(b);continue;}const e=b.clone().addScaledVector(inV,-cut),f=b.clone().addScaledVector(outV,cut);pts.push(e);
  for(let k=1;k<=3;k++){const t=k/3,z=1-t;pts.push(e.clone().multiplyScalar(z*z).addScaledVector(b,2*z*t).addScaledVector(f,t*t));}}
 pts.push(src.at(-1));const closed=pts[0].distanceToSquared(pts.at(-1))<1e-13;const vs=[],ix=[],axis=new T.Vector3(),B=new T.Vector3(),tmp=new T.Vector3();let N=null;
 for(let j=0;j<pts.length;j++){const q=pts[j],a=pts[closed&&j===0?pts.length-2:Math.max(0,j-1)],b=pts[closed&&j===pts.length-1?1:Math.min(pts.length-1,j+1)];axis.copy(b).sub(q).normalize().add(tmp.copy(q).sub(a).normalize()).normalize();
  if(!N||Math.abs(N.dot(axis))>.98)N=(Math.abs(axis.y)<.85?new T.Vector3(0,1,0):new T.Vector3(0,0,1));N.addScaledVector(axis,-N.dot(axis)).normalize();B.crossVectors(axis,N).normalize();
  for(let k=0;k<n;k++){const e=TAU*k/n,co=r*Math.cos(e),si=r*Math.sin(e);vs.push(q.x+co*N.x+si*B.x,q.y+co*N.y+si*B.y,q.z+co*N.z+si*B.z);
   if(j+1<pts.length){const a=j*n+k,b=j*n+(k+1)%n,c=a+n,d=b+n;ix.push(a,b,c,c,b,d);}}}
 if(closed){for(let k=0;k<n*3;k++)vs[(pts.length-1)*n*3+k]=vs[k];}
 else for(const [j,rev] of [[0,true],[pts.length-1,false]]){const v=vs.length/3,q=pts[j];vs.push(q.x,q.y,q.z);for(let k=0;k<n;k++){const a=j*n+k,b=j*n+(k+1)%n;if(rev)ix.push(v,b,a);else ix.push(v,a,b);}}
 p.add(layer,col,meshGeo(vs,ix));}
// Soft rectangular upholstery (l-p ball), with analytic normals rather than
// adding facets to a flat pad. Rounded shoulders preserve the silhouette.
function cushion(p,c,at,r,expo=.68,n=32){const g=new T.SphereGeometry(1,n,n/2),v=g.attributes.position,a=g.attributes.normal,tmp=new T.Vector3();
 const pow=(v,e)=>Math.sign(v)*Math.pow(Math.abs(v),e);for(let i=0;i<v.count;i++){const x=v.getX(i),y=v.getY(i),z=v.getZ(i);v.setXYZ(i,pow(x,expo),pow(y,expo),pow(z,expo));tmp.set(pow(x,2-expo),pow(y,2-expo),pow(z,2-expo)).normalize();a.setXYZ(i,tmp.x,tmp.y,tmp.z);}p.add('h',c,g,at,r);}
// The load-bearing simulation is deliberately separate from this exterior artwork.
// These approximate artist's sections only break up the old constant V extrusion:
// a rising flared entry gives way to a soft tumblehome and a raked stern.
// Two distinct artist-authored shapes; only interpolation / vertex stitching
// is shared. Source samples are fictional display contours, not vessel design.
// At every station a single indexed contour connects keel, sides and deck.
// The earlier independent bands could be simplified apart and expose cracks.
const runT=[1,.91,.74,.61,.48,.34,.22,.12,0],runW=[1,.997,.981,.951,.891,.792,.653,.399,0];
const gtT=[1,.968,.85,.69,.555,.46,.44,.33,.18,.07,0],gtW=[1,.999,.998,.984,.964,.944,.899,.786,.566,.288,0];
function bandWidth(t,T,W){let j=1;while(j+1<T.length&&T[j]>t)j++;return lerp(W[j-1],W[j],lim((T[j-1]-t)/(T[j-1]-T[j]),0,1));}
function runPoint(r,t,side,pad=0){
 const u=(r[0]+4.50)/8.23,start=Math.max(0,1-u/.39),stern=ramp(.66,1,u);
 const w=bandWidth(t,runT,runW)-.275*start*start*Math.sin(PI*t)*ramp(.02,.26,t)+.052*stern*Math.sin(PI*t)*ramp(.19,.55,t);
 const z=r[0]+.78*start**3*(1-t)+.36*stern*(1-t);
 return [side*(r[1]*w+pad),lerp(r[3],r[2],t),z];}
function gtPoint(r,t,side,pad=0){
 const u=(r[0]+7.40)/14.15,entry=Math.max(0,1-u/.44),tail=ramp(.75,1,u);
 const shoulder=bandWidth(t,gtT,gtW)-.27*entry**1.9*(Math.sin(PI*t)**1.05)*ramp(.01,.28,t)+.022*tail*Math.sin(PI*t);
 const z=r[0]+.83*entry**2.6*(1-t)-.21*tail*(1-t);
 return [side*(r[1]*shoulder+pad),lerp(r[3],r[2],t),z];}
function stitchShell(p,rows,contour){const vs=[],colors=[],ix=[],N=rows.length;let n=0;
 for(let j=0;j<N;j++){const coords=contour(rows[j]);n=coords.length;for(let k=0;k<n;k++){const a=j*n+k,b=j*n+(k+1)%n;vs.push(...coords[k][0]);colors.push(coords[k][1]);if(j+1<N)ix.push(a,b,a+n,a+n,b,b+n);}}
 for(const [j,front] of [[0,true],[N-1,false]]){let x=0,y=0,z=0;for(let k=0;k<n;k++){const k3=(j*n+k)*3;x+=vs[k3];y+=vs[k3+1];z+=vs[k3+2];}const c=vs.length/3;vs.push(x/n,y/n,z/n);colors.push(colors[j*n+1]);for(let k=0;k<n;k++){const a=j*n+k,b=j*n+(k+1)%n;if(front)ix.push(c,b,a);else ix.push(c,a,b);}}
 p.add('h',colors,meshGeo(vs,ix));}
// Keep an open walk-through between the two consoles. The inlay and the
// closed hull use the same rim at every station.
const runOpening=z=>Math.max(bowOpen(z),.19*ramp(-2.2,-1.93,z)*(1-ramp(-1.31,-.89,z)),
 .81*ramp(-1.63,-1.10,z)*(1-ramp(2.05,2.56,z)));
function runHull(p){const st=surf.speedboat,rings=fairStations(st),pal=['#243e52','#233c50','#20384d','#1c3547','#283f48','#b7ad91','#acaa96','#77817c','#697672'];
 stitchShell(p,rings,r=>{const arr=[];for(let k=0;k<runT.length;k++)arr.push([runPoint(r,runT[k],-1),pal[k]]);for(let k=runT.length-2;k>=0;k--)arr.push([runPoint(r,runT[k],1),pal[k]]);
  const z=r[0],open=runOpening(z),d=r[2]+.022,dy=lerp(d,sole(z),ramp(.001,.20,open));
  arr.push([[r[1]*open,d,z],'#ab8963'],[[r[1]*open*.88,dy,z],'#bca788'],[[0,dy,z],'#9c7d5e'],[[-r[1]*open*.88,dy,z],'#bca788'],[[-r[1]*open,d,z],'#ab8963']);return arr;});
 finishHull(p,st,rings,runPoint,false);}
function gtHull(p){const st=surf.yacht,rings=fairStations(st),pal=['#e1e5df','#e9e9df','#ebece6','#e3e6e0','#d9dfd8','#c6ceca','#c4ceca','#a9b7b5','#727f81','#526166','#515e63'];
 stitchShell(p,rings,r=>{const arr=[];for(let k=0;k<gtT.length;k++)arr.push([gtPoint(r,gtT[k],-1),pal[k]]);for(let k=gtT.length-2;k>=0;k--)arr.push([gtPoint(r,gtT[k],1),pal[k]]);
  // A wide crowned single surface from one sheer to the other; the aft patio
  // remains a true closed deck even when every small plank trim is culled.
  arr.push([[r[1]*.775,r[2]+.014,r[0]],'#e1e2d7'],[[0,r[2]+.036,r[0]],'#d6d7cb'],[[-r[1]*.775,r[2]+.014,r[0]],'#e1e2d7']);return arr;});
 finishHull(p,st,rings,gtPoint,true);}
const ramp=(a,b,x)=>{const u=lim((x-a)/(b-a),0,1);return u*u*(3-2*u);};
const bowOpen=z=>.80*ramp(-4.11,-3.41,z)*(1-ramp(-2.00,-1.53,z));
const sole=z=>z< -1.6?.218:.153;
// Upholstered seats that actually follow the wrap-around forward hull of the
// open-bow runabout. Theatre props lie inside the recess, not on a solid deck.
function bowSalon(p,offset=O){
 const zs=[-3.90,-3.73,-3.53,-3.33,-3.08,-2.82,-2.57,-2.32,-2.10,-1.94,-1.81];
 const remap=(x,y,z)=>[x-offset[0],y-offset[1],z-offset[2]];
 for(const side of [-1,1]){
  const rows=zs.map(z=>{const r=stAt(surf.speedboat,z),opening=bowOpen(z),w=r[1]*opening,frac=ramp(-3.95,-3.45,z)*(1-ramp(-2.08,-1.75,z)),edge=frac*.22+.045,base=.235+.095*(1-frac);
   return {z,r,w,edge,base,frac};});
  for(let j=0;j<rows.length;j++){const e=rows[j],outer=Math.max(.045,e.w-.038),inner=Math.max(.025,outer-e.edge-.09*e.frac),top=Math.max(e.base+.08,e.r[2]-.056),rk=[];
   for(const [d,h] of [[inner,e.base],[inner-.018,e.base+.042],[inner+.008,e.base+.090],[inner+.048,e.base+.105],[outer-.050,e.base+.110],[outer-.064,top-.075],[outer-.045,top-.020],[outer-.012,top],[outer+.010,top-.020],[outer+.023,e.base+.03]])
    rk.push(remap(side*d,h,e.z));
   rows[j].rk=rk;}
  for(let j=1;j<rows.length;j++){let a=rows[j-1].rk,b=rows[j].rk;for(let k=1;k<a.length;k++){const c=k<3?'#bfa78b':k<5?'#e3d3b8':k<7?'#dcc9aa':'#ece1cd';let q=[a[k-1],b[k-1],b[k],a[k]];if(side<0)q.reverse();p.quad(c,...q);}
   if(j%3===0){const e=rows[j],a=e.rk[3],b=e.rk[4];p.rod('#b8a285',a,b,.008,'h',6);}}
  bent(p,'#c2ab8d',rows.map(e=>e.rk[6]),.012,'h',6,.042);
 }
}
function finishHull(p,st,rings,skin,yacht){
 for(const side of [-1,1]){bent(p,yacht?'#bdc3bc':'#a6b1ad',rings.map(r=>skin(r,1,side)),yacht?.042:.028,'m',8,.023);}
 // Smooth painted boot stripe at a *fixed* height above the water. Actual
 // cross-section widths are interpolated; the stripe dies out naturally at the stem.
 const at=(r,h,sgn)=>skin(r,lim((h-r[3])/(r[2]-r[3]),0,1),sgn,.006);
 for(const side of [-1,1])for(let j=1;j<rings.length;j++){const a=rings[j-1],b=rings[j];
  if(a[3]>.13&&b[3]>.13)continue;
  for(const [h,t,c] of [[.065,.048,yacht?'#45565e':'#d7d8ce'],[.126,.013,yacht?'#9ca8a4':'#9f9b83']]){
   const q=[at(a,h,side),at(b,h,side),at(b,h+t,side),at(a,h+t,side)];if(side<0)q.reverse();p.quad(c,...q);}
 }
 // A crowned fan of teak slats, caulking and a contrasting margin plank.
 // Flat conformal strips replace hundreds of separately capped grain cylinders.
 const deck=(z,k,add=.007)=>{
  const r=stAt(st,z),u=Math.abs(k);
  const crown=yacht?(u<=.775?lerp(.036,.014,u/.775):.014*(1-u)/.225):
   .022*lim((1-u)/(1-runOpening(z)),0,1);
  return [k*r[1],r[2]+crown+add,z];
 };
 const z0=st[0][0]+.13,z1=yacht?-2.92:-1.40;
 const zs=[z0,...rings.map(r=>r[0]).filter(z=>z>z0&&z<z1),z1];
 const stripe=(k,l,c,off=.007,path=zs)=>{
  const vs=[],ix=[],centre=Math.abs(k+l)<.08;
  for(let j=0;j<path.length;j++){
   const z=path[j],clip=v=>yacht||centre?v:(k+l>=0?1:-1)*Math.max(Math.abs(v),runOpening(z));
   const a=vs.length/3;
   vs.push(...deck(z,clip(k),off),...deck(z,clip(l),off));
   if(j&&(yacht||!centre||Math.max(runOpening(path[j-1]),runOpening(z))<=.015))
    ix.push(a-2,a,a-1,a-1,a,a+1);
  }
  p.add('h',c,meshGeo(vs,ix));
 };
 const wood=yacht?['#b2987a','#bba083','#b59b7e','#ba9e80']:['#946b4c','#9f7655','#a17855','#936c50'];
 const grain=c=>{const c0=new T.Color(c);return(x,y,z,nx,ny,nz,out)=>out.copy(c0).multiplyScalar(.98+.066*Math.sin(z*1.8+x*11+.33*Math.sin(z*1.4))+.021*Math.sin(z*3.1+x*17));};
 for(const side of [-1,1]){for(let n=0;n<5;n++){
  const a=.035+n*.1696,b=a+.1696;stripe(a*side,(b-.008)*side,grain(wood[(n+(side<0?1:0))%wood.length]));
  stripe((b-.008)*side,b*side,yacht?'#7c7264':'#665849');
 }stripe(.883*side,.926*side,grain('#8e755d'));stripe(.927*side,.944*side,'#c4b89e');}
 stripe(-.035,.035,grain(yacht?'#b39a7a':'#af916b'));
 if(!yacht){stripe(-.023,.023,'#244e59',.009);stripe(-.003,.003,'#f4deab',.010);}
 else{
  // Carry the actual camber through the saloon. The centre planks run
  // to the transom and stay in shade under the roof.
  const path=[z1,...rings.map(r=>r[0]).filter(z=>z>z1)];
  const plank=(k,l,c)=>stripe(k,l,c,.010,path);
  for(let i=-9;i<=9;i++){
   const k=(i-.5)*.092,l=k+.092,base=new T.Color(wood[(i+9)%4]);
   plank(k,l-.005,(x,y,z,nx,ny,nz,out)=>{
    const shade=(1-ramp(1.0,1.68,Math.abs(x)))*(1-ramp(1.65,3.45,z));
    return out.copy(base).multiplyScalar(1-.46*shade+.047*Math.sin(i*8+z*2));
   });
   plank(l-.005,l,'#604d3d');
  }
  for(const side of [-1,1])plank(.874*side,.903*side,'#8d6a4e');
 }
}
function railing(p,st,side,zs,h,r){const rail=(z,hh)=>{const q=stAt(st,z);return [side*q[1]*.90,q[2]+hh,z+.025];},zs1=[];
 for(let j=0;j<zs.length;j++){const z=zs[j],q=stAt(st,z);p.rod(steel,[side*q[1]*.91,q[2]+.024,z],rail(z,h),r*.70);
  if(j){const z0=zs[j-1],n=Math.ceil((z-z0)/(z< -2 ? .55 : 1.25));for(let k=0;k<n;k++)zs1.push(lerp(z0,z,k/n));}}
 zs1.push(zs.at(-1));bent(p,steel,zs1.map(z=>rail(z,h)),r,'m',10,.075);bent(p,steel,zs1.map(z=>rail(z,h*.54)),r*.53,'m',7,.075);}
function plinth(p,x,y,z,rx,ry,rz,c){
 // Moulded bases below the cushions need only three rounded rings.
 const vs=[],ix=[],colour=[],count=16;
 for(const [h,scale,col] of [[-1,.92,'#596669'],[-.62,.99,c],[1,1,c]]){
  for(let i=0;i<count;i++){
   const theta=TAU*i/count,s=Math.sin(theta),co=Math.cos(theta);
   const round=v=>Math.sign(v)*Math.abs(v)**.39;
   const a=vs.length/3,b=i===count-1?a-count+1:a+1;
   vs.push(x+rx*scale*round(co),y+h*ry,z+rz*scale*round(s));colour.push(col);
   if(a>=count)ix.push(a-count,a,b-count,b-count,a,b);
  }
 }
 for(let i=1;i<count-1;i++)ix.push(0,i,i+1,2*count,2*count+i+1,2*count+i);
 p.add('h',colour,meshGeo(vs,ix));
}
// Follow the upholstery profile with piping and double seams.
function sunpad(p,x,y,z,rx,ry,rz,colour){
 const e=.49;
 cushion(p,colour,[x,y,z],[rx,ry,rz],e,20);
 const shape=t=>Math.sign(t)*Math.abs(t)**e;
 const rim=[],ix=[];
 for(let j=0;j<40;j++){
  const a=TAU*j/40,A=2*j,B=(A+2)%80;
  for(const h of [-.017,.002]){
   const scale=(1-Math.abs(h/ry)**(2/e))**(e/2);
   rim.push(x+(rx*scale+.004)*shape(Math.cos(a)),y+h,z+(rz*scale+.004)*shape(Math.sin(a)));
  }
  ix.push(A,A+1,B,B,A+1,B+1);
 }
 p.add('h','#94684c',meshGeo(rim,ix));
 for(const dz of [-.55,-.38,.38,.55]){
  const zz=z+dz*rz,span=rx*.78;
  const at=k=>[x+k*span,y+ry*(1-Math.abs(k*.78)**(2/e)-Math.abs(dz)**(2/e))**(e/2)+.003,zz];
  for(let i=-3;i<3;i++){
   const a=at(i/3),b=at((i+1)/3);
   p.quad('#bb9470',a,[a[0],a[1],zz+.011],[b[0],b[1],zz+.011],b);
  }
 }
}
function seat(p,x,y,z,ww=.71){
 p.rod('#64716d',[x,.159,z],[x,.185,z],.157,'m',12);
 p.rod(steel,[x,.184,z],[x,y+.035,z],.078,'m',12);
 p.box('#604536',[x,y+.066,z],[ww*.72,.095,.46]);
 cushion(p,'#dfc9aa',[x,y+.21,z],[ww*.55,.109,.344],.66,20);cushion(p,cream,[x,y+.42,z+.26],[ww*.53,.263,.104],.68,22);
 cushion(p,'#a66842',[x,y+.422,z+.341],[ww*.414,.187,.041],.66,18);
 // Back welt and two leather channels are visible from chase as well as orbit.
 const ar=[];for(let i=0;i<=28;i++){const a=TAU*i/28,cp=Math.cos(a),sp=Math.sin(a);ar.push([x+ww*.427*Math.sign(cp)*Math.abs(cp)**.69,y+.421+.194*Math.sign(sp)*Math.abs(sp)**.69,z+.349]);}
 bent(p,'#e4cba5',ar,.010,'h',6,.018);for(const q of [-1,1]){bent(p,'#d1a787',[[x+ww*q*.17,y+.27,z+.367],[x+ww*q*.19,y+.33,z+.379],[x+ww*q*.195,y+.435,z+.385],[x+ww*q*.17,y+.548,z+.377]],.005,'h',5,.018);}}
function cleat(p,x,y,z,sz=1){p.box(ink,[x,y,z],[.09*sz,.045*sz,.26*sz],'m');p.rod(steel,[x,y+.012,z-.105*sz],[x,y+.05*sz,z+.105*sz],.025*sz);}
// A continuous low-poly elliptical bezel. One tube replaces many individually
// capped cylinders, freeing triangle budget for meaningful silhouettes and trim.
function bezel(p,c,origin,rx,ry,r,l='m',n=48){
 const [x,y,z]=origin,vs=[],ix=[],q=6;
 for(let i=0;i<n;i++){const a=TAU*i/n,co=Math.cos(a),si=Math.sin(a);
  for(let j=0;j<q;j++){const b=TAU*j/q,rr=r*Math.cos(b);vs.push(x+(rx+rr)*co,y+(ry+rr)*si,z+r*Math.sin(b));
   const k=i*q+j,kn=i*q+(j+1)%q,nn=((i+1)%n)*q+j,nkn=((i+1)%n)*q+(j+1)%q;ix.push(k,nn,kn,kn,nn,nkn);}
 }p.add(l,c,meshGeo(vs,ix));}
function speedboat(p){const st=surf.speedboat;runHull(p);bowSalon(p);
 // Deep inset well, open runabout glazing and twin leather seats.
 for(let i=-5;i<=5;i++){const x=i*.164;for(let j=0;j<4;j++){const z0=-.87+j*.72;const shade=(x,z)=>.88+.105*Math.sin(2.4*z+2*i)-.19*Math.exp(-((Math.abs(x)-.50)**2/.07+(z-.22)**2/.23));const c0=new T.Color(i%2?'#987a5d':'#a18364');const c=(x,y,z,nx,ny,nz,out)=>out.copy(c0).multiplyScalar(shade(x,z));p.quad(c,[x-.078,.160,z0],[x-.078,.160,z0+.712],[x+.078,.160,z0+.712],[x+.078,.160,z0]);}}
 for(const side of [-1,1]){p.quad(['#9d8b75','#aaa08c','#d7c8ad','#d9ceb7'],[side*1.02,.20,-.77],[side*1.04,.20,1.61],[side*1.09,.48,1.60],[side*1.05,.51,-.77]);p.line('#85634b',[[side*1.03,.40,-.64],[side*1.055,.38,.57],[side*1.04,.42,1.08]],.018,'h',6);}

 for(const s of [-1,1]){p.box('#9c7d60',[s*1.125,.514,.79],[.17,.049,2.53]);p.rod('#e0d6c1',[s*1.04,.534,-.48],[s*1.055,.523,1.73],.044,'h');seat(p,s*.52,.325,.21);}
 p.box('#766652',[0,.349,1.57],[1.96,.31,.59]);cushion(p,'#e3dac5',[0,.544,1.54],[.96,.095,.372],.57,24);cushion(p,'#d8cbb5',[0,.705,1.84],[.95,.20,.104],.58,24);
 const x=.985;for(const s of [-1,1]){const b=[s*x,.63,-1.0],t=[s*.884,1.155,-.72],tb=[s*1.018,.631,.51];
  const edge=(i,top)=>{const j=.192+.808*i/8;return [s*j*(top?.89:x),lerp(top?1.26:.672,top?1.155:.625,j*j),(top?-1.02:-1.44)+(top?.30:.44)*j*j];};const rim=[];
  for(let i=0;i<8;i++)p.quad(['#445459','#48585b','#929f9f','#8f9b9c'],edge(i,false),edge(i+1,false),edge(i+1,true),edge(i,true),'g');for(let i=0;i<=8;i++)rim.push(edge(i,true));
  const floor=i=>{const [x,,z]=edge(i,false);return [x,.47,z+.012];};
  for(let i=0;i<8;i++)p.quad('#a86b43',floor(i),edge(i,false),edge(i+1,false),floor(i+1));
  bent(p,steel,Array.from({length:9},(_,j)=>edge(j,false)),.018,'m',6,.012);
  p.quad(['#3b4b50','#465559','#819497','#6c8183'],b,[s*1.055,.539,.53],tb,t,'g');
  p.quad('#885c40',b,[s*1.059,.51,-.97],[s*1.055,.539,.53],tb);
  // Taper the pair of consoles to fit inside the swept windscreen.
  // The outboard corner follows the sill instead of protruding past it.
  const foot=[[.264,.156,-.618],[.263,.176,-1.136],[.814,.168,-.984],[.924,.160,-.618]];
  const ledge=[[.248,.686,-.551],[.232,.686,-1.291],[.82,.686,-1.003],[.945,.686,-.551]];
  for(let j=0;j<4;j++){
   foot[j][0]*=s;ledge[j][0]*=s;
  }
  const lift=([x,y,z])=>[x,y+.043,z];
  for(let j=0;j<4;j++){
   const k=(j+1)%4;
   p.quad(['#604733','#604733','#a16c4c','#a16c4c'],foot[j],foot[k],ledge[k],ledge[j]);
   p.quad('#806c51',ledge[j],ledge[k],lift(ledge[k]),lift(ledge[j]));
  }
  p.quad('#43403a',...ledge.map(lift));
  p.box('#b3895d',[s*.604,.462,-.562],[.574,.215,.047]);
  p.rod(steel,[s*.478,.536,-.535],[s*.721,.536,-.535],.017);
  bent(p,steel,[...rim,tb],.029,'m',10,.045);p.rod(steel,b,t,.026);p.rod(steel,edge(0,false),edge(0,true),.021,'m',8);for(const [za,zb] of [[-3.46,-2.94],[-2.63,-2.09]]){const railAt=(z,h)=>{const r=stAt(st,z);return [s*r[1]*.912,r[2]+h,z];};bent(p,steel,[railAt(za,.01),railAt(za+.065,.085),railAt(zb-.068,.09),railAt(zb,.012)],.022,'m',8,.067);}cleat(p,s*1.22,.50,2.46);p.ell(s<0?'#dd7157':'#77be9f',[s*1.177,.655,-2.38],[.055,.041,.09],'l',12);}
 p.box(ink,[.577,.805,-.672],[.634,.237,.346]);
 p.rod('#45423a',[.5,.859,-.535],[.5,.94,-.391],.049);
 for(const x of [.342,.522,.702]){
  p.rod('#d0b489',[x,.851,-.507],[x,.851,-.479],.055,'m',10);
  p.rod('#1e3340',[x,.851,-.48],[x,.851,-.471],.041,'h',10);
 }
 p.tor('#705545',[.50,.94,-.39],.151,.021,I,'h',38);
 for(let i=0;i<3;i++){const a=PI/2+TAU*i/3;p.rod(steel,[.50,.94,-.390],[.50+.139*Math.cos(a),.94+.139*Math.sin(a),-.389],.014,'m',8);}p.ell('#b7a184',[.50,.94,-.38],[.038,.038,.019],'m',14);
 p.box('#8c7255',[.978,.624,.12],[.123,.059,.29]);p.rod(steel,[.98,.64,.16],[.98,.82,.055],.026);p.ell('#5c4940',[.98,.827,.053],[.049,.038,.075],'h',18);
 // The boarding step is tucked inside the existing stern silhouette.
 for(const sx of [-.82,-.51])bent(p,steel,[[sx,.205,3.63],[sx,.249,3.80],[sx,.19,3.989],[sx,.025,4.03],[sx,-.113,4.008]],.022,'m',8,.056);
 for(const [y,z] of [[.012,4.021],[-.086,4.014]])p.rod('#b98c64',[-.82,y,z],[-.51,y,z],.029,'h',8);
 // The historical launch has an uninterrupted, low sun lounge, not an
 // outboard cap fitted behind the seat. A reverse transom and cambered deck
 // continue into a full-width inset teak swim shelf with softly cut corners.
 cushion(p,'#745141',[0,.560,2.675],[1.07,.094,.70],.44,16);
 // Raked teak transom face and louvered engine vents under the sun deck.
 const stern=(x,y)=>[x,y,3.64+.36*(.561-y)/.881+.015];
 for(let j=0;j<5;j++){
  const y=.256+.060*j;
  p.quad(j%2?'#865335':'#a36845',stern(-.965,y),stern(.965,y),stern(.965,y+.057),stern(-.965,y+.057));
 }
 for(const side of [-1,1]){
  for(let j=0;j<3;j++){
   const y=.324+j*.05,at=x=>{const q=stern(side*x,y);q[2]+=.009;return q;};
   p.rod('#26343b',at(.27),at(.738),.018,'h',6);
  }
  bent(p,steel,[[side*.84,.402,3.733],[side*.85,.477,3.819],[side*.86,.57,3.749],[side*.88,.58,3.54]],.023,'m',7);
 }
 for(const side of [-1,1]){
  sunpad(p,side*.55,.636,2.68,.52,.085,.705,'#f2e1c3');
  const lip=[[side*1.123,.584,3.22],[side*1.08,.581,3.49],[side*1.025,.52,3.64],[side*.88,.362,3.78]];bent(p,'#c7bc9d',lip,.021,'m',8,.07);}
 const swim=[[-1.07,.239,3.52],[-.94,.239,3.91],[-.66,.226,4.12],[0,.223,4.20],[.66,.226,4.12],[.94,.239,3.91],[1.07,.239,3.52]];
 for(let j=1;j<swim.length;j++){const a=swim[j-1],b=swim[j],aa=[a[0],a[1]-.083,a[2]],bb=[b[0],b[1]-.083,b[2]];p.quad('#d3d3c3',a,b,bb,aa);p.add('h','#a98a64',meshGeo([...a,...b,0,.24,3.58],[0,1,2]));p.add('h','#81908b',meshGeo([...aa,0,.156,3.58,...bb],[0,1,2]));}
 bent(p,'#aeb8ad',swim,.019,'m',8,.060);for(let k=0;k<4;k++){const z=3.73+.10*k,w=.96*(1-.11*k);p.rod('#75624e',[-w,.244,z],[w,.244,z],.006,'h',5);}
 // Broad aft-facing banquette and padded rolled corners join the cockpit to
 // the transom. Deck walkover and cushion seams are decorative only.
 for(const side of [-1,1]){cushion(p,'#dfcfb4',[side*.919,.55,1.22],[.208,.097,.48],.62,20);cushion(p,'#dac6a8',[side*1.065,.652,1.22],[.077,.163,.49],.60,20);}
 return {seat:[.48,1.44,.24],chase:[2.3,3.05,9.5],look:[0,.43,-2.25],orbitDistance:12.2};}
// A single raked wraparound wheelhouse and a shallow crowned hardtop, with
// open negative space under its aft cantilever. Unlike the older dark bimini,
// the cabin, windshield and roof describe one long, low express-cruiser gesture.
function yacht(p){const st=surf.yacht;gtHull(p);
 const roof=(k,u,dy=0)=>{const ak=Math.abs(k),f=ak**1.8,v=lerp(-2.12+.51*f,3.38-.66*f,u);
  return [k*(1.52+.16*Math.sin(u*PI)+.037*u),2.77+.083*Math.sin(PI*u)-.165*u+.102*(1-f)+dy,v];};
 // Weld each skin of the hardtop for a continuous glint across its crown.
 for(const underside of [false,true]){
  const verts=[],index=[],n=12;
  for(let i=0;i<=n;i++)for(let j=0;j<=n;j++){
   const a=verts.length/3,b=a+n+1;
   verts.push(...roof(-1+2*i/n,j/n,underside?-.093:0));
   if(i<n&&j<n)index.push(a,a+1,b,a+1,b+1,b);
  }
  if(underside)index.reverse();
  p.add('h',underside?'#939d98':'#e1e4df',meshGeo(verts,index));
 }
 for(const u of [0,1])for(let i=0;i<16;i++){const a=(u?1:-1)*(-1+i/8),b=a+(u?1:-1)/8;p.quad('#ecece4',roof(a,u),roof(b,u),roof(b,u,-.07),roof(a,u,-.07));p.quad('#546064',roof(a,u,-.07),roof(b,u,-.07),roof(b,u,-.10),roof(a,u,-.10));}
 for(const k of [-1,1])for(let j=0;j<16;j++){const a=j/16,b=(j+1)/16;p.quad('#e5e4de',roof(k,a),roof(k,b),roof(k,b,-.069),roof(k,a,-.069));p.quad('#626866',roof(k,a,-.069),roof(k,b,-.069),roof(k,b,-.102),roof(k,a,-.102));}
 const pane=(x,y,z,nx,ny,nz,out)=>out.set('#25404a').multiplyScalar(1.3+.32*z+.23*x);
 // Inset glass is visually nested in a real raised moulding on the crown.
 for(let i=0;i<8;i++)for(let j=0;j<8;j++){const a=-.75+1.5*i/8,b=a+1.5/8,u=.10+.45*j/8,v=u+.45/8;const rim=i===0||i===7||j===0||j===7;
  p.quad(rim?'#35484d':pane,roof(a,u,.013),roof(a,v,.013),roof(b,v,.013),roof(b,u,.013),rim?'m':'g');}
 const wFront=(x,h)=>{const e=Math.abs(x)**2.1;return [x*lerp(1.74,1.49,h),lerp(1.42-.08*e,2.69-.06*e,h),lerp(-3.29+.90*e,-1.99+.56*e,h)];};
 const zbase=(q)=>[q[0]*1.015,1.065+.037*Math.min(1,Math.abs(q[2])/3.3),q[2]-.17];
 const frontHaze=new T.Color('#778782'),frontColor=(x,y,z,nx,ny,nz,out)=>{const f=lim((y-1.36)/1.34,0,1);return out.set('#243a42').lerp(frontHaze,.14+.70*f);};
 for(let j=0;j<24;j++){const a=-1+j/12,b=a+1/12,q0=wFront(a,0),q1=wFront(b,0),tz=x=>{const q=wFront(x,1);return [q[0],q[1]+.066,q[2]-.035];};
  p.quad(['#d1d5ce','#dde0d7','#e1e1d9','#e4e3db'],zbase(q0),q0,q1,zbase(q1));p.quad(frontColor,wFront(a,0),wFront(a,1),wFront(b,1),wFront(b,0),'g');
  p.quad('#727c79',wFront(a,1),tz(a),tz(b),wFront(b,1),'m');
  const lower=(x,h)=>{const q=wFront(x,0);return[q[0],q[1]+h,q[2]-.011];};p.quad('#405354',lower(a,0),lower(a,.032),lower(b,.032),lower(b,0),'m');}
 // A roof-to-chair-height waist and fast, swept trailing pillar frame the
 // long smoke-coloured glass. All surfaces meet, rather than overlapping a box.
 const baseZ=[-2.39,-1.65,-.80,.05,.92,1.65,2.28,2.47];
 const topZ =[-1.43,-1.00,-.32,.39,1.13,1.70,2.07,2.20];
 const by=[1.34,1.36,1.41,1.43,1.46,1.51,1.56,1.61],
 ty=[2.63,2.65,2.69,2.72,2.72,2.70,2.67,2.65],
 bw=[1.74,1.78,1.79,1.79,1.77,1.74,1.69,1.59],
 tw=[1.49,1.505,1.526,1.555,1.555,1.54,1.53,1.50];
 for(const side of [-1,1]){
  const w=(j,h,pad=0)=>[side*(lerp(bw[j],tw[j],h)+pad),lerp(by[j],ty[j],h),lerp(baseZ[j],topZ[j],h)];
  const bot=j=>[side*(bw[j]+.029),1.023,baseZ[j]+(j===7?.17:0)];
  for(let i=0;i<7;i++){const a=w(i,0),b=w(i+1,0),c=w(i+1,1),d=w(i,1);
   const sidecol=i===0?'#ccd3cd':'#d4d7d0';p.quad(sidecol,bot(i),a,b,bot(i+1));
   if(i<3)p.quad(['#293e45','#738079','#626f6a','#2e444a'],a,d,c,b,'g');
   const s0=w(i,.023,.006),s1=w(i+1,.023,.006);p.quad('#4d5756',a,s0,s1,b,'m');
   if(i===2){const lo=w(i,.014,.012),hi=w(i,.99,.012),hi2=hi.map((v,k)=>k===2?v+.063:v),lo2=lo.map((v,k)=>k===2?v+.063:v);p.quad('#5e6866',lo,hi,hi2,lo2,'m');}}
  bent(p,'#778780',[w(0,.01,.015),w(0,.98,.015)],.037,'m',7);
  // The aft arch is triangular in side view, narrow in top view.
  const arh=[[side*1.535,2.635,1.68],[side*1.560,2.630,2.66],[side*1.809,1.265,3.73],[side*1.785,1.149,3.53],[side*1.690,1.427,2.81]],
   inside=arh.map(([x,y,z])=>[x-side*.128,y-.022,z-.031]);for(let k=1;k<arh.length-1;k++){const pts=[arh[0],arh[k],arh[k+1]].flat();p.add('h','#dadfd9',meshGeo(pts,[0,1,2]));const ip=[inside[0],inside[k+1],inside[k]].flat();p.add('h','#87938f',meshGeo(ip,[0,1,2]));}for(let j=0;j<arh.length;j++){let k=(j+1)%arh.length;p.quad('#aab6ae',arh[j],arh[k],inside[k],inside[j]);}
  // Extended hull lens tapers all the way to a curved point at the bow.
  const hpt=(z,v)=>{const r=stAt(st,z),expand=ramp(-5.67,-4.24,z)*(1-ramp(1.64,2.63,z)),yy=r[2]-.38-.055*Math.cos((z+5.7)*.43)+(.33*expand)*(v-.56),t=lim((yy-r[3])/(r[2]-r[3]),.02,.98);return gtPoint(r,t,side,.014);};
  for(let j=0;j<42;j++){const a=-5.66+8.26*j/42,b=-5.66+8.26*(j+1)/42;if(j===13||j===23||j===32)p.quad('#576260',hpt(a,0),hpt(a,1),hpt(b,1),hpt(b,0),'g');else p.quad(['#22353b','#627378','#59696c','#283b40'],hpt(a,0),hpt(a,1),hpt(b,1),hpt(b,0),'g');}
  // Low forward rails and inset mooring furniture identify the foredeck.
  railing(p,st,side,[-6.68,-5.57,-4.12,-2.51,-.67,.98,2.76,4.62,5.84],.55,.025);cleat(p,side*1.73,.988,5.62);
  // One long sun mattress per side, recessed stitched channels visible from orbit.
  cushion(p,'#e5d9bd',[side*.548,1.235,-4.36],[.492,.106,1.14],.58,22);cushion(p,'#ddd3b8',[side*.548,1.354,-3.58],[.465,.095,.247],.63,20);
  for(const k of [-1,0,1])p.rod('#c0b79f',[side*.548+k*.212,1.345,-4.97],[side*.548+k*.211,1.346,-3.97],.009,'h',5);
 }
 // The aft end is an actual open terrace: a single L lounge, a low table
 // and a curved transom. Avoid the two unrelated upright chairs of V9.
 // No rear glass wall: an unobstructed sightline reaches across this
 // salon and exits its other side, including the two rear corner openings.
 for(const side of [-1,1]){plinth(p,side*1.14,1.045,1.84,.465,.120,.831,'#b9b6a3');
  cushion(p,'#dad1bb',[side*1.15,1.227,1.91],[.448,.108,.868],.61,20);cushion(p,'#ccbea5',[side*1.491,1.40,1.88],[.115,.225,.913],.62,20);}
 // A low steering station partially visible through the open gallery.
 p.box('#886247',[.47,1.313,-1.53],[.91,.626,.53]);
 p.box('#546463',[.47,1.61,-1.40],[.96,.29,.43]);
 p.rod(steel,[.47,1.61,-1.19],[.47,1.64,-1.10],.045);
 for(let j=0;j<3;j++){
  const a=TAU*j/3;
  p.rod(steel,[.47,1.64,-1.108],[.47+.164*Math.sin(a),1.64+.164*Math.cos(a),-1.108],.013,'m',6);
 }
 p.tor('#47504b',[.47,1.64,-1.108],.173,.023,I,'h',28);
 for(const x of [.02,.78]){p.box('#816145',[x,1.115,-.31],[.51,.28,.441]);cushion(p,'#c8bfaa',[x,1.33,-.31],[.337,.093,.32],.60,20);cushion(p,'#c2b6a0',[x,1.541,-.085],[.319,.24,.098],.66,22);}
 // Dedicated aft sun bench, a wide horizontal volume in grey clay. A port
 // passage remains open. A stepped white fascia blends it with the hull.
 plinth(p,.24,1.074,4.95,1.565,.214,.857,'#e6e8df');
 for(const [c,x,hw] of [['#ead7b5',-.432,.737],['#e5cfa8',.995,.661]])
  sunpad(p,x,1.309,4.97,hw,.118,.824,c);
 cushion(p,'#d0c4a8',[.21,1.482,4.19],[1.47,.236,.118],.62,24);
 p.rod('#a4ada4',[.12,.96,2.76],[.12,1.43,2.76],.055);cushion(p,'#9c8061',[.12,1.45,2.76],[.54,.038,.383],.45,18);
 for(let j=0;j<3;j++){
  const y=.56+.137*j,z=7.08-.175*j;
  p.box('#e6e6dd',[-1.08,y,z],[.756,.142,.24]);
  p.box('#ae7d55',[-1.08,y+.08,z],[.706,.023,.205]);
 }
 bent(p,steel,[[-.61,.90,6.19],[-.61,1.24,6.22],[-.61,1.26,6.68],[-.61,.89,7.16],[-.61,.50,7.17]],.024,'m',8,.13);
 for(const s of [-1,1]){
  bent(p,steel,[[s*1.782,.885,5.93],[s*1.796,1.211,5.97],[s*1.804,1.216,6.37],[s*1.78,.87,6.47]],.026,'m',8,.093);
  p.box('#6a766e',[s*1.242,.89,6.514],[.293,.038,.15],'m');
 }
 // Folded swim ladder with rubber-topped treads at the starboard corner.
 for(const x of [.76,1.12]){
  bent(p,steel,[[x,.484,7.003],[x,.575,7.027],[x,.576,7.306],[x,.36,7.416],[x,.105,7.416]],.022,'m',8,.077);
 }
 for(const y of [.179,.321])p.box('#53585a',[.94,y,7.414],[.403,.048,.087]);
 const tail=[[-1.67,.505,6.29],[-1.66,.504,6.83],[-1.50,.498,7.11],[-1.17,.496,7.30],[0,.495,7.37],[1.17,.496,7.30],[1.50,.498,7.11],[1.66,.504,6.83],[1.67,.505,6.29]];
 const vs=[],ix=[],N=tail.length;for(const h of [0,-.147])for(const q of tail)vs.push(q[0],q[1]+h,q[2]);
 for(const [layer,y] of [[0,.507],[1,.351]]){const c=vs.length/3;vs.push(0,y,6.76);for(let j=0;j<N;j++){const a=layer*N+j,b=layer*N+(j+1)%N;ix.push(c,...(layer?[a,b]:[b,a]));}}
 for(let j=0;j<N;j++){const k=(j+1)%N;ix.push(j,k,k+N,j,k+N,j+N);}p.add('h','#c0b397',meshGeo(vs,ix));bent(p,'#a8b3a7',[...tail,tail[0]],.035,'m',8,.079);
 for(let j=0;j<7;j++){const z=6.42+j*.132,w=j<4?1.57:j===4?1.52:j===5?1.41:1.20;p.rod('#8e7c64',[-w,.51,z],[w,.51,z],.008,'h',5);}
 // A low radar arch spanning the aft crown, with two silver aerials.
 for(const s of [-1,1]){
  p.rod(steel,[s*.69,2.765,1.304],[s*.60,3.012,1.58],.047);
  p.rod(steel,[s*.57,3.011,1.577],[s*.568,3.984,1.903],.021,'m',8,.009);
  p.rod(ink,[s*.57,3.011,1.577],[s*.569,3.154,1.625],.036);
 }
 p.box('#d1d7d0',[0,3.027,1.58],[1.39,.077,.267]);
 p.rod('#505c5e',[0,3.056,1.58],[0,3.149,1.58],.239,'m',20);
 p.rod('#e2e4dc',[0,3.097,1.58],[0,3.259,1.58],.353,'h',24,.324);
 p.rod('#788486',[0,3.178,1.58],[0,3.204,1.58],.344,'m',24);
 p.ell('#e2e4dc',[0,3.247,1.58],[.324,.078,.324],'h',16);
 return {seat:[.52,2.27,-1.16],chase:[3.55,5.3,17.8],look:[0,.68,-3.90],orbitDistance:20.5};}
// Civil sightseeing craft, as exterior artwork only. The old round can with
// six portholes is replaced by a wide low cradle and one raised observation
// sphere. No access, controls, equipment layout or real vessel design is
// represented by the outside shapes.
const SUB_DUCT={x:1.075,y:-.246,blades:5,segments:4};
function research(p){
 const c0=new T.Color('#779197'),c1=new T.Color('#8caaa9'),c2=new T.Color('#adc6bf');
 const glow=(x,m,w)=>Math.exp(-(((x-m)/w)**2));
 const signed=(x,e)=>Math.sign(x)*Math.abs(x)**e;
 // Shaded moulded near-rectangular sections are original artist's curves.
 // Shared vertices preserve one smooth specular line across adjacent sections.
 function fair(c,rows,n=36,layer='h'){
  const pts=[],ix=[],N=rows.length;
  for(let j=0;j<N;j++){const [z,cx,cy,rx,ry,e]=rows[j];
   for(let k=0;k<n;k++){const a=TAU*k/n,i=j*n+k,nb=j*n+(k+1)%n;pts.push(cx+rx*signed(Math.cos(a),e),cy+ry*signed(Math.sin(a),e),z);
    if(j+1<N)ix.push(i,nb,i+n,i+n,nb,nb+n);}}
  for(const [j,fl] of [[0,true],[N-1,false]]){const ii=pts.length/3,row=rows[j];pts.push(row[1],row[2],row[0]);for(let k=0;k<n;k++){const a=j*n+k,b=j*n+(k+1)%n;if(fl)ix.push(ii,b,a);else ix.push(ii,a,b);}}
  p.add(layer,c,meshGeo(pts,ix));
 }
 const adaptive=(rows,n=3)=>{const out=[],last=rows.length-1;
  const slope=(i,k)=>{const sec=j=>(rows[j+1][k]-rows[j][k])/(rows[j+1][0]-rows[j][0]);if(i===0)return sec(0);if(i===last)return sec(i-1);const l=sec(i-1),r=sec(i);if(l*r<=0)return 0;const a=rows[i][0]-rows[i-1][0],b=rows[i+1][0]-rows[i][0];return 3*(a+b)/((2*b+a)/l+(b+2*a)/r);};
  for(let j=1;j<=last;j++){const a=rows[j-1],b=rows[j],h=b[0]-a[0];for(let k=0;k<n;k++){const t=k/n,u=t*t,v=u*t;out.push([lerp(a[0],b[0],t),...a.slice(1).map((q,i)=>(2*v-3*u+1)*q+(v-2*u+t)*h*slope(j-1,i+1)+(-2*v+3*u)*b[i+1]+(v-u)*h*slope(j,i+1))]);}}
  out.push(rows.at(-1));return out;};
 // One compact swept nacelle behind the glazed volume rather than a long
 // cylinder. The graphite lower apron and off-white shoulder keep the yellow
 // side fenders visually separate even without bright accent colours.
 const aft=[[.175,0,-.055,.522,.213,.76],[.295,0,.07,.775,.358,.63],[.51,0,.161,.94,.451,.58],[.85,0,.235,1.04,.489,.56],[1.24,0,.233,1.092,.483,.55],[1.59,0,.178,1.043,.437,.52],[1.89,0,.098,.97,.390,.52],[2.137,0,.018,.779,.336,.57],[2.24,0,-.040,.609,.238,.62]];
 const aftTint=(x,y,z,nx,ny,nz,out)=>{const w=lim((y-.16)/.51,0,1);out.set(y<-.03?'#354547':y<.035?'#858e82':'#ddab3d');if(z>1.34&&w>0)out.lerp(c1,.16*w);return out;};const hood=adaptive(aft,2);fair(aftTint,hood,36);
 const core=[[-1.81,0,-.686,.496,.117,.54],[-1.56,0,-.613,.727,.182,.54],[-1.06,0,-.54,.956,.205,.58],[-.34,0,-.441,1.103,.241,.61],[.57,0,-.396,1.106,.280,.62],[1.37,0,-.37,1.075,.224,.58],[1.96,0,-.337,.928,.155,.61],[2.19,0,-.316,.699,.106,.66]];
 fair('#455153',adaptive(core,2),24);
 // Lower surrounding crescents; the near bow is genuinely open between them.
 // The decorative base is broad in plan and low in profile, not two tubes.
 // Broad, nearly level plinths with squared-off leading ends and a generous
 // forward channel. They are sculpted independently of the rear hood / sphere.
 const pod=[[-2.19,1.196,-.475,.287,.196,.40],[-2.157,1.201,-.477,.349,.231,.36],[-2.073,1.221,-.473,.402,.272,.34],[-1.73,1.264,-.471,.419,.286,.35],[-1.25,1.288,-.455,.431,.299,.36],[-.63,1.300,-.428,.432,.321,.38],[.00,1.289,-.395,.428,.322,.39],[.48,1.259,-.363,.408,.320,.39],[.66,1.213,-.32,.372,.324,.43],[1.07,1.204,-.289,.382,.334,.45],[1.61,1.161,-.260,.369,.316,.46],[2.029,1.085,-.251,.333,.271,.45],[2.198,1.063,-.237,.220,.164,.48]];
 const sunAmber=new T.Color('#e0bc65');const kt=(x,y,z,nx,ny,nz,out)=>{if(y<-.61)return out.set('#3f4c4c');if(y<-.55)return out.set('#515e58');out.set('#dca538');if(ny>.60)out.lerp(sunAmber,.43);return out;};
 // Revolve a stepped section into an annular lip. Contiguous samples share
 // normals around the rim and the change in radius casts a true silhouette.
 function rim(x,y,sections,col,layer='m',n=28){
  const v=[],ix=[];
  for(let j=0;j<sections.length;j++){
   const [z,rx,ry=rx]=sections[j];
   for(let i=0;i<n;i++){
    const a=TAU*i/n,k=j*n+i,next=j*n+(i+1)%n;
    v.push(x+rx*Math.cos(a),y+ry*Math.sin(a),z);
    if(j)ix.push(k-n,next-n,k,k,next-n,next);
   }
  }
  p.add(layer,col,meshGeo(v,ix));
 }
 // The duct, lip and central bearing stay fixed as the blades turn.
 function duct(side){
  const x=side*SUB_DUCT.x,y=SUB_DUCT.y;
  rim(x,y,[[1.94,.276],[2.09,.296],[2.31,.282],[2.35,.264],[2.354,.23],[2.32,.218],[2.195,.212]],'#49565a');
  rim(x,y,[[2.277,.286],[2.312,.284],[2.341,.274]],'#ddb354','h');
  rim(x,y,[[2.346,.265],[2.358,.256],[2.358,.232]],'#bac5bf');
  p.rod('#13262a',[x,y,2.177],[x,y,2.204],.216,'h',24);
  rim(x,y,[[2.20,.073],[2.309,.072],[2.339,.056],[2.343,.028]],'#a4aea5','m',16);
  p.rod('#c5964d',[x,y,2.29],[x,y,2.35],.033,'h',10);
 }
 // Lens and reflected surround project from the prow on each runner.
 function lamp(x){
  rim(x,-.456,[[-2.09,.154],[-2.182,.161],[-2.241,.145],[-2.253,.118],[-2.246,.102],[-2.225,.091]],'#47565a','m',20);
  rim(x,-.456,[[-2.245,.143],[-2.254,.129],[-2.254,.119]],'#c3c7b7','m',20);
  p.ell('#d9f6ea',[x,-.456,-2.236],[.104,.104,.034],'l',12);
  // Curved glare shield, open beneath the lamp, with a rolled leading edge.
  const lip=(a,r,z)=>[x+r*Math.cos(a),-.456+r*Math.sin(a),z-.014*Math.sin(a)];
  for(let i=0;i<12;i++){
   const a=i*PI/12,b=(i+1)*PI/12;
   p.quad('#746344',lip(a,.173,-2.134),lip(b,.173,-2.134),lip(b,.164,-2.255),lip(a,.164,-2.255),'m');
   p.quad('#dbbc74',lip(a,.164,-2.255),lip(b,.164,-2.255),lip(b,.149,-2.256),lip(a,.149,-2.256));
   p.quad('#354449',lip(a,.149,-2.256),lip(b,.149,-2.256),lip(b,.156,-2.134),lip(a,.156,-2.134));
  }
  for(let i=0;i<4;i++){
   const a=(i+.5)*PI/2,X=x+.13*Math.cos(a),Y=-.456+.13*Math.sin(a);
   p.rod('#293638',[X,Y,-2.25],[X,Y,-2.263],.014,'m',6);
  }
 }
 // Follow the same Hermite stations as the painted shell. The rubber
 // tread, shoulder stripes and grille do not cut across the rounded ends.
 function top(row,side,k,h){
  const [z,x,y,rx,ry,e]=row;
  return [x+side*rx*k,y+ry*(1-Math.abs(k)**(2/e))**(e*.5)+h,z];
 }
 function band(rows,side,left,right,h,col,start=1,end=rows.length-2,layer='h'){
  for(let j=start;j<end;j++){
   const a=rows[j],b=rows[j+1];
   p.quad(col,top(a,side,left,h),top(b,side,left,h),top(b,side,right,h),top(a,side,right,h),layer);
  }
 }
 for(const side of [-1,1]){
  const row=adaptive(pod.map(r=>[r[0],side*r[1],r[2],r[3],r[4],r[5]]),2);
  fair(kt,row,28);
  band(row,side,-.66,0,.012,'#38494b',4,21);
  band(row,side,0,.66,.012,'#38494b',4,21);
  for(let j=0;j<4;j++){
   const k=-.59+j*.31;
   band(row,side,k,k+.252,.020,j%2?'#6a766d':'#727f77',4,21);
  }
  band(row,side,.699,.768,.009,'#efdcab',3,22);
  // Fenders curve with the sides instead of a straight bar on the flank.
  const flank=(j,h)=>{
   const [z,x,y,rx,ry,e]=row[j];
   return [x+side*(rx*(1-Math.abs(h)**(2/e))**(e*.5)+.009),y+h*ry,z];
  };
  for(let j=2;j<22;j++){
   for(const [a,b,c] of [[-.45,-.20,'#354549'],[-.20,-.135,'#b3c0b5']])
    p.quad(c,flank(j,a),flank(j+1,a),flank(j+1,b),flank(j,b));
  }
  // Recessed slats and their raised surround follow the curved pod.
  const port=(u,h,d)=>{
   const j=Math.floor(u),a=flank(j,h),b=flank(j+1,h);
   return [lerp(a[0],b[0],u-j)+side*d,lerp(a[1],b[1],u-j),lerp(a[2],b[2],u-j)];
  };
  for(let j=17;j<20;j++){
   p.quad('#233437',port(j,.08,0),port(j,.53,0),port(j+1,.53,0),port(j+1,.08,0));
   for(const h of [.055,.53])
    p.quad('#bac1ad',port(j,h,.004),port(j,h+.036,.012),port(j+1,h+.036,.012),port(j+1,h,.004),'m');
   for(let i=0;i<3;i++){
    const u=j+.12+i/3;
    p.quad('#7b8b81',port(u,.09,.004),port(u+.08,.515,.004),port(u+.205,.515,.027),port(u+.125,.09,.027),'m');
   }
  }
  for(const j of [5,7,14,16,20]){
   const [x,y,z]=flank(j,-.294);
   p.rod('#bac3b7',[x-side*.009,y,z],[x+side*.014,y,z],.024,'m',6,.019);
  }
  duct(side);lamp(side*1.201);
  // Both curled feet terminate inside their pod, with a cross stay to
  // the keel for each of the visible supports.
  bent(p,'#556668',[[side*1.21,-.63,-1.87],[side*1.14,-1.16,-1.54],[side*1.14,-1.209,-1.21],[side*1.13,-1.21,1.28],[side*1.10,-1.12,1.70],[side*1.075,-.43,1.88]],.066,'m',10,.198);
  for(const z of [-1.11,1.15]){
   const sole=[side*1.135,-1.18,z];
   p.rod('#86948f',[side*1.17,-.48,z],sole,.073,'m',8,.051);
   p.rod('#697979',[side*.75,-.438,z],sole,.041,'m',7);
   p.rod('#ceaa53',[side*1.15,-.84,z],[side*1.143,-.952,z],.073,'h',8);
  }
  bent(p,'#b4bdb4',[[side*.72,.372,.55],[side*.79,.694,.72],[side*.79,.705,1.43],[side*.73,.37,1.58]],.024,'m',8,.085);
 }
 // A single alpha-blended FRONT shell, ordinary triangle mesh (no screen
 // sampling or transmission buffer). These are real solid seats behind it,
 // visible from multiple angles, instead of coloured dots on an opaque ball.
 const G=[0,.214,-.68],rad=[1.055,1.02,1.048];
 const tint=(x,y,z,nx,ny,nz,out)=>{const ax=x/rad[0],ay=(y-G[1])/rad[1];return out.copy(c0).lerp(c1,.34+.32*ay).lerp(c2,.38*glow(ay,.32-.24*ax,.12));};
 p.add('g',tint,new T.SphereGeometry(1,52,18,0,TAU,0,Math.acos((-.437-G[1])/rad[1])),G,rad);

 for(const side of [-1,1]){
  const x=side*.392;const z=-.565;
  cushion(p,'#47595a',[x,-.239,z],[.282,.088,.322],.67,12);
  cushion(p,'#c6b99d',[x,-.145,z-.028],[.248,.079,.285],.64,14);
  cushion(p,'#4f5c59',[x,.126,z+.169],[.254,.29,.102],.69,14);
  for(let j=-1;j<=1;j++)
   cushion(p,j?'#ccbb9d':'#d9caaf',[x,.141+.151*j,z+.108],[.221,.084,.081],.52,10);
  // A sling lies over the three bolsters and terminates at a lap buckle.
  const strap=(u,w)=>[x+side*(.135-.270*u+w),.368-.44*u,z+.016+.035*Math.abs(2*u-1)**6];
  for(let i=0;i<8;i++){
   const a=i/8,b=(i+1)/8;
   p.quad('#9f5633',strap(a,-.022),strap(b,-.022),strap(b,.022),strap(a,.022));
  }
  p.box('#434949',[x-side*.122,-.038,z+.027],[.092,.067,.044]);
  p.box('#d18f59',[x-side*.122,-.035,z+.002],[.055,.034,.012]);
  cushion(p,'#bbc2b4',[x,.401,z+.164],[.152,.105,.073],.74,12);
  p.rod('#8c9b92',[x+side*.24,-.205,z-.15],[x+side*.26,-.010,z-.11],.024,'m',7);
  const arm=x+side*.26;
  cushion(p,'#485757',[arm,.003,z-.034],[.064,.043,.174],.56,10);
  p.rod('#92a199',[arm,.017,z-.157],[arm,.098,z-.194],.032,'m',7,.021);
  p.rod('#283a40',[arm,.070,z-.181],[arm,.174,z-.158],.027,'h',7,.039);
  p.rod('#e09947',[arm,.167,z-.16],[arm,.185,z-.155],.029,'h',7,.022);
 }
 // Third, smaller rear lounge seat rests lower than the rear brow.
 p.box('#374848',[0,-.245,-.022],[.335,.124,.18]);
 cushion(p,'#465859',[0,-.133,.012],[.215,.084,.240],.65,14);cushion(p,'#c4bda7',[0,.183,.092],[.202,.215,.072],.68,12);
 // The lower edge of the acrylic seats in a turned collar. A wraparound
 // arch follows a small circle on the actual dome down to both sockets.
 const collar=[[.71,-.652],[.884,-.546],[.918,-.456],[.916,-.424],[.851,-.384],[.793,-.409]];
 const vv=[],ix=[];
 for(let j=0;j<collar.length;j++)for(let i=0;i<48;i++){
  const [r,y]=collar[j],a=TAU*i/48,k=j*48+i,b=j*48+(i+1)%48;
  vv.push(r*Math.cos(a),y,G[2]+r*Math.sin(a));
  if(j)ix.push(k-48,k,b-48,b-48,k,b);
 }
 p.add('m','#536366',meshGeo(vv,ix));
 // Return the collar to an inset floor underneath the seat bases.
 const floor=[0,-.286,G[2]],faces=[];
 for(let i=0;i<48;i++){
  const a=i*TAU/48,k=1+2*i,b=1+2*((i+1)%48);
  for(const [r,y] of [[.768,-.286],collar.at(-1)])floor.push(r*Math.cos(a),y,G[2]+r*Math.sin(a));
  faces.push(0,b,k,k,b,b+1,k,b+1,k+1);
 }
 p.add('h','#26393d',meshGeo(floor,faces));
 const arch=[];
 for(let i=0;i<=48;i++){
  const a=-.756+(PI+1.512)*i/48;
  arch.push([rad[0]*.926*Math.cos(a),G[1]+rad[1]*.926*Math.sin(a),G[2]+rad[2]*.403]);
 }
 bent(p,'#667774',arch,.046,'m',8,.018);
 bent(p,'#dfb85d',arch.map(([x,y,z])=>[x,y,z+.037]),.018,'h',6,.014);
 for(let i=2;i<48;i+=4){
  const [x,y,z]=arch[i],boss=k=>[x*k,G[1]+k*(y-G[1]),z];
  p.rod('#d0b375',boss(1.032),boss(1.061),.024,'m',6,.019);
 }
 for(const side of [-1,1]){
  // A curved binnacle above the footwell. The tilted instrument faces
  // point toward the seats and the ribbed back is visible through the dome.
  const panel=(u,h,d=0)=>[side*.623*u,-.295+h-.038*u*u,-1.076+.227*u*u-.48*h+d];
  const section=[[0,0],[.262,0],[.282,-.026],[.282,-.125],[.245,-.158],[0,-.201]];
  const shell=['#2c4144','#bc965c','#536462','#8a998c','#435657'];
  for(let i=0;i<8;i++){
   const a=i/8,b=(i+1)/8;
   for(let j=0;j<shell.length;j++){
    const f=section[j],t=section[j+1];
    p.quad(shell[j],panel(a,...f),panel(b,...f),panel(b,...t),panel(a,...t));
   }
   if(i<6){
    const strip=(l,r,h,H,d,c)=>p.quad(c,panel(l,h,d),panel(r,h,d),panel(r,H,d),panel(l,H,d),'l');
    strip(a,b,.086,.236,.009,'#142e33');
    strip(a,b,.222,.230,.012,'#83af9d');
    for(let j=0;j<3;j++)
     strip(a+.018,b-.018,.116+.026*j,.126+.026*j,.014,j===1?'#e9af66':'#5fa096');
   }
   const edge=(u,h,d)=>panel(u,h,-.201+.043*h/.245-d);
   p.quad('#829287',edge(a,.062,.008),edge(a+.019,.062,.016),edge(a+.019,.213,.016),edge(a,.213,.008),'m');
  }
  p.add('h','#465453',meshGeo(section.flatMap(r=>panel(1,...r)),[0,1,2,0,2,3,0,3,4,0,4,5]));
  bent(p,'#98a79d',[panel(.69,.267,-.059),panel(.74,.386,-.047),
   panel(.91,.422,-.035),panel(.985,.275,-.065)],.022,'m',6,.041);
  // Long cream shoulder flash and a recessed cooling panel. Each louvre
  // is tilted so its bright edge survives in the normal chase view.
  band(hood,side,.462,.565,.012,'#f0d9a5',2,14);
  band(hood,side,.582,.605,.014,'#a97936',2,14);
  band(hood,side,.063,.405,.008,'#364648',9,15);
  for(let j=9;j<15;j++){
   const a=hood[j],b=hood[j+1];
   const louvre=(k,u,h)=>{
    const end=top(b,side,k,h);
    return top(a,side,k,h).map((v,i)=>lerp(v,end[i],u));
   };
   p.quad('#657676',louvre(.076,.23,.014),louvre(.076,.76,.046),louvre(.391,.76,.046),louvre(.391,.23,.014),'m');
   p.quad('#c3c4b5',louvre(.076,.76,.046),louvre(.076,.84,.047),louvre(.391,.84,.047),louvre(.391,.76,.046),'m');
  }
  p.rod('#526163',[side*.49,.027,2.191],[side*.49,.027,2.265],.053,'m',12);
  p.rod(side<0?'#e07b4b':'#8ddcbb',[side*.49,.027,2.251],[side*.49,.027,2.277],.036,'l',12);
 }
 // Inset longitudinal ribs and stern grille framed by the two shrouds.
 for(const x of [-.38,0,.38])bent(p,'#647474',[[x,-.697,-1.67],[x,-.749,-1.11],[x,-.733,-.49],[x,-.699,.59],[x,-.583,1.51],[x,-.428,2.03]],.033,'m',6,.1);
 rim(0,-.03,[[2.203,.418,.164],[2.261,.425,.166],[2.277,.406,.143],[2.269,.359,.112]],'#a4b2ab','m',30);
 p.ell('#203337',[0,-.03,2.241],[.391,.135,.029],'h',14);
 for(let i=-2;i<=2;i++){
  const w=.35-.036*i*i;
  p.rod('#88968f',[-w,-.03+i*.041,2.278],[w,-.03+i*.041,2.278],.011,'m',5);
 }
 cushion(p,'#364949',[0,.712,.909],[.295,.067,.296],.65,14);
 p.ell('#adb6a9',[0,.784,.909],[.259,.042,.248],'h',14);
 bent(p,'#6c7a76',[[-.115,.794,.91],[-.086,.863,.91],[.086,.863,.91],[.115,.794,.91]],.021,'m',7,.038);
 // Keep the swept blades last in the metal batch. Each nondegenerate
 // quad contributes four private vertices, so no tag can reach the hub.
 for(const side of [-1,1]){
  const x=side*SUB_DUCT.x,y=SUB_DUCT.y;
  for(let i=0;i<SUB_DUCT.blades;i++){
   const at=(u,v)=>{
    const a=TAU*i/SUB_DUCT.blades+side*(u*u*.61+v*(.76-.37*u)),r=.045+.152*u;
    return [x+r*Math.cos(a),y+r*Math.sin(a),2.267+.051*v-.014*u];
   };
   for(let j=0;j<SUB_DUCT.segments;j++){
    const a=j/SUB_DUCT.segments,b=(j+1)/SUB_DUCT.segments;
    p.quad(['#657577','#d2bd90','#decc9e','#657577'],at(a,0),at(a,1),at(b,1),at(b,0),'m');
   }
  }
 }
 return {seat:[0,.12,-.95],chase:[1.73,1.50,6.36],look:[0,.035,-.81],orbitDistance:7.45};}
// One signed tag per blade vertex survives the ordinary static LOD path.
// The fittings use vertex colours, leaving their UV channel available.
function subPropulsors(plane){
 const {geometry,material}=plane.getObjectByName('Brushed marine fittings');
 const count=geometry.attributes.position.count,n=4*SUB_DUCT.blades*SUB_DUCT.segments;
 const tags=new Int8Array(2*count);
 for(let i=count-2*n;i<count;i++)tags[i*2]=i<count-n?-1:1;
 geometry.setAttribute('uv',new T.BufferAttribute(tags,2));

 // Store R - I so a stopped initial pose and every untagged vertex
 // receive an exact zero displacement. Rotate the lighting normals too.
 const spin={value:new T.Vector2()};
 material.onBeforeCompile=shader=>{
  const normal='#include <beginnormal_vertex>',point='#include <begin_vertex>';
  if(!shader.vertexShader?.includes(normal)||!shader.vertexShader.includes(point))return;
  shader.uniforms.uSubSpin=spin;
  shader.vertexShader='uniform vec2 uSubSpin;\n'+shader.vertexShader
   .replace(normal,normal+`
    float turnCos=abs(uv.x)*uSubSpin.x,turnSin=uv.x*uSubSpin.y;
    mat2 bladeDelta=mat2(turnCos,turnSin,-turnSin,turnCos);
    objectNormal.xy+=bladeDelta*objectNormal.xy;`)
   .replace(point,point+`
    vec2 hub=vec2(uv.x*${SUB_DUCT.x},${SUB_DUCT.y});
    transformed.xy+=bladeDelta*(transformed.xy-hub);`);
 };
 material.customProgramCacheKey=()=>'meridian-sub-propulsors-v1';
 let angle=0;
 return (state,dt)=>{
  // Through-water surge is signed. Depth changes and wave heave alone
  // should never turn a stopped propulsor. Use visual RPM to limit aliasing.
  const speed=state?.horizontalSpeed??state?.speed??state?.indicatedSpeed;
  if(!Number.isFinite(dt)||dt<=0||!Number.isFinite(speed)||Math.abs(speed)<.015)return;
  const knots=state.profile?.maxSpeedKts,power=state.enginePower??state.throttle;
  const surge=lim(speed/((Number.isFinite(knots)&&knots>0?knots:7)*1852/3600),-1,1);
  const load=Number.isFinite(power)?lim(Math.abs(power),0,1):Math.abs(surge);
  const rpm=surge*(86+58*load);
  angle=(angle+TAU*rpm*Math.min(dt,.15)/60)%TAU;
  spin.value.set(Math.cos(angle)-1,Math.sin(angle));
 };
}
function helm(id){const p=painter(),sub=id==='sub',motor=id==='speedboat',brass='#aa916b',dark='#283d42';
 const forward=-1.04,fr=-.982;const top=motor?-.338:sub?-.37:-.33;
 // Keep central glass genuinely unobstructed: no opaque tint over the scene.
 const q=(x,y,w,h,c,z=fr)=>p.quad(c,[x-w/2,y-h/2,z],[x+w/2,y-h/2,z],[x+w/2,y+h/2,z],[x-w/2,y+h/2,z],'l');
 const tick=(a,b,w,c,z=fr+.012)=>{const dx=b[0]-a[0],dy=b[1]-a[1],l=Math.hypot(dx,dy)||1,x=-dy*w/(2*l),y=dx*w/(2*l);p.quad(c,[a[0]+x,a[1]+y,z],[b[0]+x,b[1]+y,z],[b[0]-x,b[1]-y,z],[a[0]-x,a[1]-y,z],'l');};
 for(let i=0;i<8;i++){const x=-1.28+i*.32,x2=x+.32,curve=k=>top-Math.abs(k)**1.7*.060;p.quad(sub?'#222c2f':motor?'#625646':'#3f4748',[x,curve(x),forward],[x2,curve(x2),forward],[x2,-.94,forward],[x,-.94,forward]);p.quad(sub?'#394343':motor?'#82705c':'#575b55',[x,curve(x),forward],[x,curve(x)+.008,forward-.35],[x2,curve(x2)+.008,forward-.35],[x2,curve(x2),forward]);}
 if(sub){
  // A recessed porthole with a seal, rolled bronze edge, fastened
  // flange and padded return. The far edge closes the cockpit corners.
  const frame=[[.965,.753,-1.142],[.954,.739,-1.109],[.956,.742,-1.086],
   [.984,.759,-1.053],[.987,.762,-1.021],[.996,.771,-1.013],
   [1.061,.812,-1.013],[1.079,.826,-1.026],[1.107,.847,-1.043],[1.68,1.31,-.903]];
  const trim=['#687a78','#1b292e','#aa8c53','#667779','#a5b4aa','#5c6c6c','#ad9667','#35454a','#243438'];
  const edge=([x,y,z],a)=>[x*Math.cos(a),.02+y*Math.sin(a),z];
  for(let j=0;j<trim.length;j++){
   const vertices=[],indices=[];
   for(let i=0;i<64;i++){
    const a=i*TAU/64,k=2*i,b=(k+2)%128;
    vertices.push(...edge(frame[j],a),...edge(frame[j+1],a));
    indices.push(k,b,b+1,k,b+1,k+1);
   }
   p.add(j===8?'h':'m',trim[j],meshGeo(vertices,indices));
  }
  for(let j=0;j<18;j++){
   const [x,y]=edge([1.027,.79,-1],(j+.5)*TAU/18);
   if(y<-.42||y>.67)continue;
   p.rod('#202e32',[x,y,-1.022],[x,y,-1.006],.024,'h',10);
   p.rod('#c1c3b3',[x,y,-1.008],[x,y,-.995],.017,'m',6,.014);
   p.rod('#243337',[x,y,-.997],[x,y,-.993],.006,'h',6);
  }
 }else{for(const side of [-1,1]){const a=[side*.91,top-.06,-1.11],b=[side*(motor?.78:.81),motor?.30:.83,-1.40];p.rod(motor?steel:ivory,a,b,motor?.019:.031,'m');if(!motor)p.rod('#8e9c99',[side*.84,.81,-1.4],[side*.15,.90,-1.48],.022,'m');}}
 // In first person the near hull used to vanish completely, leaving a flat
 // dashboard in space. A small camera-relative copy of the visible FOREDECK
 // establishes scale and the siting of this particular helm. Only the deck in
 // front of the driver is drawn; the horizon and the centre glass stay clear.
 if(!sub){const st=surf[id],seat=motor?[.48,1.44,.24]:[.52,2.27,-1.16],z0=motor?-4.47:-7.37,z1=motor?-1.42:-3.57,sections=16;
  const on=(z,u,dy=0)=>{const r=stAt(st,z);return [u*r[1]-seat[0],r[2]+.023*(1-Math.abs(u))-seat[1]+dy,r[0]-seat[2]];};
  for(let j=0;j<sections;j++){const lo=lerp(z0,z1,j/sections),hi=lerp(z0,z1,(j+1)/sections);for(let k=0;k<10;k++){
   const a=-1+.2*k,b=a+.2;let c=motor?['#8d6e54','#9a795a','#9e7e61','#95775a'][k%4]:['#cccac0','#d0d0c8','#c9cbc3','#d2d0c5'][k%4];const cut=(u,z)=>motor?Math.sign(a+b||1)*Math.max(Math.abs(u),bowOpen(z)):u;
   if(!motor||Math.max(Math.abs(a),Math.abs(b))>Math.min(bowOpen(lo),bowOpen(hi)))p.quad(c,on(lo,cut(a,lo)),on(hi,cut(a,hi)),on(hi,cut(b,hi)),on(lo,cut(b,lo)));
   if(motor&&Math.abs(a)>.06&&Math.abs(a)>=Math.max(bowOpen(lo),bowOpen(hi)))p.quad('#78624b',on(lo,a,.003),on(hi,a,.003),on(hi,a+.007,.003),on(lo,a+.007,.003));}}
  for(const side of [-1,1]){const outer=[];for(let j=0;j<=sections;j++)outer.push(on(lerp(z0,z1,j/sections),side,.01));bent(p,motor?'#bab6a6':'#aeb5ad',outer,.015,'m',6,.025);}
  if(motor){bowSalon(p,seat);for(let j=1;j<=sections;j++){const a=lerp(z0,z1,(j-1)/sections),b=lerp(z0,z1,j/sections);for(const side of [-1,1]){const wet=(z)=>[side*bowOpen(z)*stAt(st,z)[1]*.84-seat[0],sole(z)-seat[1],z-seat[2]];const fa=wet(a),fb=wet(b);p.quad('#a08a6e',fa,fb,[-seat[0],sole(b)-seat[1],b-seat[2]],[-seat[0],sole(a)-seat[1],a-seat[2]]);}}}
  if(!motor){for(const side of [-1,1]){const z=-4.48;p.ell('#95988b',on(z,side*.29,.041),[.38,.135,.84],'h',12);p.quad('#455359',[side*.82,.82,-1.40],[side*1.20,.78,-1.27],[side*1.20,.94,-1.13],[side*.82,.925,-1.12]);}}
 }else{
  for(const side of [-1,1]){
   // Shaped side console with a continuous raised grab handle.
   const s=(x,y,z)=>[side*x,y,z];
   const hood=(u,v)=>s(.49+u*.58-v*.101,-.436+.053*Math.sin(PI*u)-.155*v,-1.044+.053*u+.278*v);
   const vertices=[],indices=[],lip=[];
   for(let j=0;j<=12;j++){
    const u=j/12,k=2*j;
    vertices.push(...hood(u,0),...hood(u,1));
    if(j)indices.push(k-2,k,k+1,k-2,k+1,k-1);
    lip.push(hood(u,.068));
   }
   const rear=new T.Color('#455a5b');
   p.add('h',(x,y,z,nx,ny,nz,out)=>out.set('#1c2c32').lerp(rear,lim((-z-.78)*4,0,1)),meshGeo(vertices,indices));
   bent(p,'#a89574',lip,.006,'m',5,.012);
   bent(p,'#91a29b',[s(.68,-.473,-.956),s(.723,-.349,-.924),s(.843,-.271,-.942),s(.976,-.239,-1.044)],.021,'m',9,.058);
   bent(p,'#48595a',[s(.737,-.341,-.926),s(.785,-.309,-.932),s(.843,-.271,-.942)],.029,'h',9,.036);
   for(let j=0;j<3;j++){
    const x=.575+.054*j;
    p.rod('#16272d',s(x,-.45,-1.02),s(x,-.391,-.952),.019,'h',9);
    p.rod(j===2?'#d5a367':'#7ab6aa',s(x,-.401,-.963),s(x,-.386,-.947),.011,'l',8);
   }
  }
  // Deep instrument case behind the display. The lip and recessed
  // shoulder sit below the centre sightline at every cockpit zoom.
  cushion(p,'#3e5557',[0,-.478,-1.038],[.445,.127,.049],.32,20);
  for(const side of [-1,1])for(const y of [-.40,-.53])
   p.rod('#a3afa5',[side*.398,y,-1.018],[side*.398,y,-.973],.008,'m',7);
 }
 const gy=top-.076,gx=motor?-.185:sub?-.262:-.236;
 // Contrasting coaming lip and gentle shoulder return keep low-third shapes
 // readable; the centre glass is always clear. No extra transparent pass.
 const seam=Array.from({length:19},(_,j)=>{const x=-1.16+j*2.32/18;return [x,top-Math.abs(x)**1.7*.060+.004,-1.026];});
 p.line(sub?'#b79a69':motor?'#f0d6ac':'#c6a474',seam,.006,'h',4);
 const face=(x,y,w,hh,c,z)=>q(x,y,w,hh,c,z);
 function ring(x,y,r,c){bezel(p,c,[x,y,fr+.013],r,r,r*.058,'m',32);}
 function dial(x,y,r){face(x,y,r*2.25,r*2.25,sub?'#213434':'#1c3033',fr+.010);ring(x,y,r,motor?'#d2b68a':'#9fb1a9');
  for(let j=0;j<17;j++){const a=(.73+1.54*j/16)*PI,L=j%4===0?.65:.79;tick([x+L*r*Math.cos(a),y+L*r*Math.sin(a)],[x+.90*r*Math.cos(a),y+.90*r*Math.sin(a)],j%4===0?.004:.002,cMark(j),fr+.019);}
 }
 function cMark(j){return j>=14?'#e7a365':'#e0e3c9';}
 // A tiny vector alphabet for etched instrument legends. The glyphs are
 // batched faces, not a texture or a font download.
 const strokes={K:[[[0,0],[0,1]],[[.66,0],[0,.54],[.68,1]]],T:[[[0,0],[.72,0]],[[.36,0],[.36,1]]],
  C:[[[.71,.12],[.52,0],[.18,0],[0,.22],[0,.78],[.17,1],[.55,1],[.71,.86]]],
  H:[[[0,0],[0,1]],[[.70,0],[.70,1]],[[0,.50],[.70,.50]]],
  A:[[[0,1],[.34,0],[.70,1]],[[.14,.64],[.54,.64]]],
  R:[[[0,1],[0,0],[.46,0],[.67,.16],[.67,.37],[.48,.51],[0,.51]],[[.37,.51],[.73,1]]],
  D:[[[0,1],[0,0],[.44,0],[.68,.23],[.68,.77],[.44,1],[0,1]]],E:[[[.71,0],[0,0],[0,1],[.71,1]],[[0,.49],[.53,.49]]],
  P:[[[0,1],[0,0],[.47,0],[.67,.17],[.67,.39],[.49,.55],[0,.55]]],L:[[[0,0],[0,1],[.64,1]]],O:[[[.19,0],[.50,0],[.68,.21],[.68,.79],[.49,1],[.18,1],[0,.78],[0,.22],[.19,0]]],
  G:[[[.7,.14],[.52,0],[.18,0],[0,.24],[0,.78],[.18,1],[.52,1],[.7,.80],[.7,.56],[.39,.56]]]};
 const word=(str,x,y,sz,c)=>{let cur=x;for(const ch of str){
  for(const line of strokes[ch]||[])for(let i=1;i<line.length;i++){const aa=line[i-1],bb=line[i];tick([cur+aa[0]*sz,y-aa[1]*sz],[cur+bb[0]*sz,y-bb[1]*sz],sz*.12,c,fr+.024);}cur+=sz*.96;}};
 const cardW=motor?.36:sub?.76:.78,cx=motor?gx+.006:0;face(cx,gy-.009,cardW,.161,sub?'#688079':motor?'#bb9869':'#8b9b90',fr-.001);
 face(cx,gy-.009,cardW-.014,.148,sub?'#223b3c':'#26383e',fr+.002);dial(gx,gy,.064);word('KT',gx-.015,gy-.013,.018,'#e5d0a3');
 if(motor){
  dial(.154,gy-.005,.051);word('LOG',.131,gy-.014,.016,'#cccfbd');
  tick([.154,gy-.005],[.174,gy+.022],.0035,'#eecb92',fr+.025);
  for(let j=0;j<3;j++)p.ell(j===0?'#d6a169':'#96b4a8',[.265+j*.033,gy-.006,fr+.015],[.008,.008,.004],'l',8);
 }else{
  const ux=sub?.016:.095,uy=gy+.004;face(ux,uy,.265,.114,'#4e6665',fr+.009);face(ux,uy,.254,.104,sub?'#203e41':'#2d5158',fr+.012);
  word(sub?'DEPTH':'CHART',ux-.114,uy+.042,.018,'#e2c68d');
  // A lightly etched contour diagram rather than a false moving GPS map.
  // Terrain-colour strokes remain visible without drawing over the horizon.
  for(let k=0;k<3;k++){const pts=[];for(let j=0;j<9;j++){const a=j/8,yy=sub?-.024+.010*k+.015*Math.sin(a*5.7+k*.4):-.023+.010*k+.014*Math.sin(a*7.5+k*.3);pts.push([ux-.111+.221*a,uy+yy]);}
   for(let j=1;j<pts.length;j++)tick(pts[j-1],pts[j],.0022,k===1?'#c9b880':'#78aaa6',fr+.018);}
  for(const side of [-1,1]){const ax=ux+side*.145;face(ax,uy+.01,.008,.028,'#c7b27f',fr+.016);face(ax,uy-.027,.008,.013,'#88a7a0',fr+.016);}
 }
 if(!sub){const wc=motor?-.393:.397,wy=motor?-.519:-.536,wz=-.855,rr=motor?.113:.122;p.tor(motor?'#7c5037':'#584c40',[wc,wy,wz],rr,.013,I,'h',28);
  for(let j=0;j<3;j++){const a=PI/2+j*TAU/3;p.rod(brass,[wc,wy,wz],[wc+rr*.90*Math.cos(a),wy+rr*.90*Math.sin(a),wz],.0065);}
  p.ell('#bda47b',[wc,wy,wz+.008],[.017,.017,.009],'m',10);}
 // Near-view helm furniture: a lever with a leather palm rest on the runabout,
 // twin warm-wood grips for the cruiser; rim detailing stays below the horizon.
 if(!sub){const z=-.988,x=motor?.572:-.566,y=top-.14;p.box('#394646',[x,y,z],[motor?.117:.173,.067,.043]);
  for(const side of motor?[0]:[-1,1]){const xx=x+side*.040;p.rod('#c4baa1',[xx,y,z+.016],[xx,y+.083,z+.061],.008,'m',7);cushion(p,motor?'#744f3f':'#916847',[xx,y+.085,z+.062],[.018,.014,.029],.75,12);}}
 // Keep the 21 depth segments last in the existing emissive batch.
 // Only their colours change, and only when a whole metre changes.
 if(sub){
  const x=.24,y=gy+.007;
  face(x+.021,y,.139,.091,'#142c31',fr+.012);
  const m=x+.061;
  for(const [a,b,c,d] of [[0,0,0,1],[0,1,.4,.46],[.4,.46,.8,1],[.8,1,.8,0]])
   tick([m+.021*a,y-.026+.021*b],[m+.021*c,y-.026+.021*d],.0026,'#d8c793',fr+.022);
  const bars=[[0,1,.79,1],[.8,.95,.8,.05],[.8,-.05,.8,-.95],
   [0,-1,.79,-1],[0,-.95,0,-.05],[0,-.05,0,.95],[0,0,.79,0]];
  for(let i=0;i<3;i++)for(const [a,b,c,d] of bars){
   const dx=x-.036+i*.031;
   tick([dx+.024*a,y+.026*b],[dx+.024*c,y+.026*d],.0047,'#26454a',fr+.021);
  }
 }
 const obj=p.end(sub?'Research bubble observation seat':motor?'Open runabout helm':'Wheelhouse helm');
 const needle=new T.Mesh(meshGeo([-.0022,-.008,0,.0022,-.008,0,.001,.049,0,-.001,.049,0],[0,1,2,0,2,3]),new T.MeshBasicMaterial({name:'Marine instrument needle',color:'#f6bb81',side:T.DoubleSide}));needle.name='Live marine speed';needle.position.set(gx,gy,fr+.026);obj.add(needle);obj.userData.syncInstruments=state=>{let val=Number(state?.indicatedSpeed??state?.speed??0);if(!Number.isFinite(val))val=0;needle.rotation.z=2.48-5.03*lim(Math.abs(val)/(state?.profile?.maxSpeedKts*1852/3600||(motor?25:sub?3.65:9.3)),0,1);};
 if(sub){
  const colors=obj.getObjectByName('Instrument and navigation lenses').geometry.attributes.color;
  const masks=[63,6,91,79,102,109,125,7,127,111],start=colors.count-21*4;
  const on=new T.Color('#a7edda'),off=new T.Color('#26454a'),speed=obj.userData.syncInstruments;
  let previous=-1;
  obj.userData.syncInstruments=state=>{
   speed(state);
   const depth=Number.isFinite(state?.depth)?lim(Math.round(state.depth),0,999):0;
   if(depth===previous)return;
   previous=depth;
   for(let digit=0,place=100;digit<3;digit++,place/=10){
    const mask=place>1&&depth<place?0:masks[Math.floor(depth/place)%10];
    for(let j=0;j<7;j++){
     const c=mask&(1<<j)?on:off;
     for(let k=0;k<4;k++)colors.setXYZ(start+(digit*7+j)*4+k,c.r,c.g,c.b);
    }
   }
   colors.clearUpdateRanges();colors.addUpdateRange(start*3,21*4*3);colors.needsUpdate=true;
  };
 }
 return obj;}
import {lun} from './lun.js';
import {earthrace} from './earthrace.js';
import {facetedShip} from './faceted-ships.js';
const surfaceFactories={lun,earthrace,seashadow:facetedShip,zumwalt:facetedShip};
export function buildMarineModel(id){
 if(Object.hasOwn(surfaceFactories,id)){
  const {plane,camera}=surfaceFactories[id](id),cockpit=helm(id==='earthrace'?'speedboat':'yacht');
  const box=new T.Box3().setFromObject(plane,true),w=box.max.x;
  const tip=[w,0,0],airflowAnchors={tip,innerTip:[w*.8,0,0],overWing:[w*.6,0,0],nose:[0,0,box.min.z]};
  Object.assign(plane.userData,{aircraftId:id,vehicleId:id,noAircraftAirflow:true,airflowAnchors:{wingtipLeft:[-w,0,0],wingtipRight:tip}});
  return {plane,cockpit,camera,airflowAnchors,update(state,dt,mode){if(mode===1)cockpit.userData.syncInstruments(state);}};
 }
 if(id!=='speedboat'&&id!=='yacht'&&id!=='sub')throw new RangeError('Unknown marine craft: '+id);
 const pp=painter(),maker=id==='speedboat'?speedboat:id==='yacht'?yacht:research;const camera=maker(pp),plane=pp.end(id==='speedboat'?'Caletta • open runabout':id==='yacht'?'Capella • coastal motoryacht':'Nerita • coastal research pod'),cockpit=helm(id);
 const drive=id==='sub'?subPropulsors(plane):null;
 if(id==='sub'){const pane=plane.getObjectByName('Ocean-tinted glazing'),m=pane.material;
  pane.name=m.name='Observation acrylic • single surface';m.transparent=true;m.opacity=.27;m.side=T.FrontSide;m.depthTest=true;m.depthWrite=false;m.forceSinglePass=true;m.roughness=.17;m.metalness=.045;
  // Cheap view-angle Fresnel for tinted acrylic. The centre stays optically
  // light; the rim remains visible. Ordinary alpha queue after opaque seats.
  m.onBeforeCompile=shader=>{const tok='#include <opaque_fragment>';if(shader.fragmentShader.includes(tok))shader.fragmentShader=shader.fragmentShader.replace(tok,
   'float paneF=1.-abs(dot(normalize(normal),normalize(vViewPosition)));diffuseColor.a*=.57+1.18*paneF*paneF;\n'+tok);};
  m.customProgramCacheKey=()=>'meridian-civil-visitor-pane-v1';pane.userData.decorativeAcrylic=true;}
 plane.userData.aircraftId=id;plane.userData.vehicleId=id;plane.userData.noAircraftAirflow=true;
 // Placeholders support shared camera/FX interfaces. Marine wake/bubbles are separate effects.
 const w=id==='yacht'?2.30:id==='speedboat'?1.39:1.20;const airflowAnchors={tip:[w,.04,1.0],innerTip:[.85*w,.03,.95],overWing:[.72*w,.06,.1],nose:[.21*w,.20,-1.0]};
 plane.userData.airflowAnchors={wingtipLeft:[-w,.04,1.0],wingtipRight:airflowAnchors.tip.slice()};
 return {plane,cockpit,camera,airflowAnchors,update(state,dt,mode){if(mode===1)cockpit.userData.syncInstruments(state);
   else drive?.(state,dt);}};
}
