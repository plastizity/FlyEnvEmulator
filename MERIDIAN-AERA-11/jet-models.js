// MERIDIAN · two original procedural jet airframes. Metres. +X starboard, +Y up, -Z nose.
// No texture assets. Static hardpoints, markings, windows and panels are baked together;
// only the two airliner fan disks, the demonstrator exhaust and the instruments can move.
import * as T from './vendor/three.module.min.js';
import {civilHullRows,civicLetters} from './prop-models.js';
const TAU=Math.PI*2,PI=Math.PI,clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),lerp=(a,b,t)=>a+(b-a)*t;
const norm=(v,fallback=0)=>Number.isFinite(v)?v:fallback;
const radial=(z,rx,ry,cy=0)=>[z,rx,ry,cy];
const C=new Map(),color=s=>{let c=C.get(s);if(!c){c=new T.Color(s);C.set(s,c)}return c};
function materials(){
  const lit=(n,r,m)=>{const a=new T.MeshStandardMaterial({vertexColors:true,roughness:r,metalness:m});a.name=n;return a};
  const signal=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide});signal.name='Night position lamps / instruments';
  return {paint:lit('Aviation enamel',.53,.11),glass:lit('Tinted polished glazing',.24,.18),metal:lit('Brushed metal',.37,.49),lamp:signal};
}
class Batch{
  constructor(name){this.name=name;this.parts=new Map()}
  put(g,m,col){const p=g.attributes.position,n=g.attributes.normal;if(!n)g.computeVertexNormals();const normals=g.attributes.normal;
    let a=this.parts.get(m);if(!a){a={p:[],n:[],c:[],i:[]};this.parts.set(m,a)}
    const o=a.p.length/3,f=typeof col==='function',staticColor=f?null:color(col);
    for(let k=0;k<p.count;k++){const c=f?color(col(p.getZ(k))):staticColor;a.p.push(p.getX(k),p.getY(k),p.getZ(k));a.n.push(normals.getX(k),normals.getY(k),normals.getZ(k));a.c.push(c.r,c.g,c.b)}
    if(g.index){for(const ix of g.index.array)a.i.push(ix+o)}else for(let k=0;k<p.count;k++)a.i.push(o+k);
    g.dispose();
  }
  done(){const group=new T.Group();group.name=this.name;
    for(const [m,d] of this.parts){const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(d.p,3));g.setAttribute('normal',new T.Float32BufferAttribute(d.n,3));g.setAttribute('color',new T.Float32BufferAttribute(d.c,3));g.setIndex(d.i);g.computeBoundingSphere();
      const mesh=new T.Mesh(g,m);mesh.name=this.name+' · '+m.name;group.add(mesh)}
    return group;
  }
}
function geo(p,i){const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setIndex(i);g.computeVertexNormals();return g}
function cross(a,b,c){const x=b[0]-a[0],y=b[1]-a[1],z=b[2]-a[2],X=c[0]-a[0],Y=c[1]-a[1],Z=c[2]-a[2];return [y*Z-z*Y,z*X-x*Z,x*Y-y*X]}
function sheet(b,pts,m,col,out){
  const i=[],n=cross(pts[0],pts[1],pts[2]),rev=out&&(n[0]*out[0]+n[1]*out[1]+n[2]*out[2]<0);
  for(let j=1;j<pts.length-1;j++)rev?i.push(0,j+1,j):i.push(0,j,j+1);
  b.put(geo(pts.flat(),i),m,col);
}
function rings(b,rows,m,col,reverse=false,cap=true){
  const p=rows.flat(2),i=[],n=rows[0].length;
  for(let k=0;k<rows.length-1;k++)for(let j=0;j<n;j++){
    const a=k*n+j,d=k*n+(j+1)%n,l=a+n,r=d+n;
    if(!reverse)i.push(a,d,l,d,r,l);else i.push(a,l,d,d,l,r);
  }
  // Separate vertices at the cap so the outer surface keeps its smooth silhouette.
  if(cap)for(const k of [0,rows.length-1]){
    const b0=p.length/3;for(const v of rows[k])p.push(...v);
    const same=(k!==0)!==reverse;
    for(let j=1;j<n-1;j++)same?i.push(b0,b0+j,b0+j+1):i.push(b0,b0+j+1,b0+j);
  }
  b.put(geo(p,i),m,col);
}
function ball(b,x,y,z,rx,ry,rz,m,col,seg=12){
  const g=new T.SphereGeometry(1,seg,Math.max(6,seg>>1));g.scale(rx,ry,rz).translate(x,y,z);b.put(g,m,col);
}
function strut(b,A,B,r1,r2,m,col,seg=8){
  const a=new T.Vector3(...A),v=new T.Vector3(...B).sub(a),len=v.length();if(len<1e-6)return;
  const g=new T.CylinderGeometry(r2,r1,len,seg);g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),v.normalize()));g.translate((A[0]+B[0])*.5,(A[1]+B[1])*.5,(A[2]+B[2])*.5);b.put(g,m,col);
}
function box(b,x,y,z,w,h,d,m,col){b.put(new T.BoxGeometry(w,h,d).translate(x,y,z),m,col)}
function sect(P,z){let k=0;while(k<P.length-2&&z>P[k+1][0])k++;const a=P[k],d=P[k+1],t=clamp((z-a[0])/(d[0]-a[0]),0,1);return [lerp(a[1],d[1],t),lerp(a[2],d[2],t),lerp(a[3],d[3],t)]}
function loft(b,P,m,c,x=0,n=32,cap=true){rings(b,P.map(([z,rx,ry,cy])=>Array.from({length:n},(_,j)=>[x+rx*Math.cos(TAU*j/n),cy+ry*Math.sin(TAU*j/n),z])),m,c,false,cap)}
function skin(P,s,z,y,e=.012){const [rx,ry,cy]=sect(P,z),a=clamp((y-cy)/ry,-.999,.999);return [s*(rx*Math.sqrt(1-a*a)+e),y,z]}
// A quad on a convex nose must follow the curvature: a flat windshield chord
// otherwise disappears into the hull, leaving broken flecks at grazing angles.
function curvedQuad(b,uv,project,m,col,out,n=5){const grid=[];
  for(let i=0;i<=n;i++){const r=[];for(let j=0;j<=n;j++){const u=i/n,v=j/n,a=uv[0],c=uv[1],d=uv[2],e=uv[3];r.push(project(lerp(lerp(a[0],c[0],u),lerp(e[0],d[0],u),v),lerp(lerp(a[1],c[1],u),lerp(e[1],d[1],u),v)))}grid.push(r)}
  for(let i=0;i<n;i++)for(let j=0;j<n;j++)sheet(b,[grid[i][j],grid[i+1][j],grid[i+1][j+1],grid[i][j+1]],m,col,out);
}
function skinPanel(b,P,s,pts,m,col,e=.014){if(pts.length===4&&Math.max(...pts.map(a=>a[0]))<-14)
  curvedQuad(b,pts,(z,y)=>skin(P,s,z,y,e),m,col,[s,.1,0],4);
  else sheet(b,pts.map(([z,y])=>skin(P,s,z,y,e)),m,col,[s,.1,0])}
function livery(b,P,m,col,lo,hi,z0,z1,x=0,offset=.012,n=12){
  const zz=[z0,...P.map(r=>r[0]).filter(z=>z>z0&&z<z1),z1],p=[],i=[];
  for(const z of zz){const [rx,ry,cy]=sect(P,z),l=typeof lo==='function'?lo(z):lo,h=typeof hi==='function'?hi(z):hi;
    for(let j=0;j<=n;j++){const a=lerp(l,h,j/n);p.push(x+(rx+offset)*Math.cos(a),cy+(ry+offset)*Math.sin(a),z);}
  }
  for(let k=0;k<zz.length-1;k++)for(let j=0;j<n;j++){const a=k*(n+1)+j,d=a+1,l=a+n+1;i.push(a,d,l,d,l+1,l)}
  b.put(geo(p,i),m,col)
}
// A continuous aerofoil cross section. A row is [x-centre,y-centre,leading Z,trailing Z,half-thickness].
// Surfaces and their livery use *the same* sampling function; no floating lines above the wings.
function at(r,f,side,vert,extra=0){
  const u=clamp(f,0,1),pr=10*(.2969*Math.sqrt(u)-.1260*u-.3516*u*u+.2843*u*u*u-.1036*u**4),
    off=(side*Math.max(0,pr)+(!vert?.12*Math.sin(PI*u):0))*r[4]+extra;
  return [r[0]+(vert?off:0),r[1]+(vert?0:off),lerp(r[2],r[3],u)];
}
function foil(b,rows,m,col,vert=false){const rev=vert?rows.at(-1)[1]>rows[0][1]:rows.at(-1)[0]<rows[0][0];
  rings(b,rows.map(r=>Array.from({length:24},(_,j)=>{const a=j*TAU/24;return at(r,(1-Math.cos(a))*.5,j<=12?1:-1,vert)})),m,col,rev);
}
function between(a,d,t){return a.map((v,j)=>lerp(v,d[j],t))}
function trim(b,rows,from,to,m,col,vert=false,face=1){
  for(let k=0;k<rows.length-1;k++){const a=rows[k],d=rows[k+1],F=typeof from==='function'?from:()=>from,G=typeof to==='function'?to:()=>to;
    const point=(r,f)=>at(r,f,face,vert,.015*face),vs=[point(a,F(a)),point(a,G(a)),point(d,G(d)),point(d,F(d))];
    sheet(b,vs,m,col,vert?[face,0,0]:[0,face,0]);}
}
function tipLamp(b,m,x,y,z,s,sz){ball(b,x,y,z,sz,sz*.75,sz*1.7,m,s<0?'#ff493a':'#62e0aa',8)}
function fan(m,r,sign,name){
  const b=new Batch(name);
  // Curved satin surfaces catch a moving highlight when the civil fan turns;
  // each complete fan remains one draw, including its rounded centre cap.
  for(let j=0;j<19;j++){const a=j*TAU/19,p=[],ix=[],nl=5,nc=4;
    for(let u=0;u<=nl;u++)for(let v=0;v<=nc;v++){
      const t=u/nl,w=v/nc,rr=(.175+.762*t-.012*t**4*Math.abs(2*w-1))*r,
        theta=a+sign*(.022+.23*t*t+(w-.45)*(.17+.041*Math.sin(t*PI)));
      p.push(rr*Math.cos(theta),rr*Math.sin(theta),.030+.08*w+.038*t*(1-w)-.046*Math.sin(w*PI)*(.4+.6*t));
      if(u<nl&&v<nc){const l=u*(nc+1)+v,d=l+nc+1;
        if(sign>0)ix.push(l,l+1,d,l+1,d+1,d);else ix.push(l,d,l+1,l+1,d,d+1);}
    }
    b.put(geo(p,ix),m,j%3?'#8b9a9b':'#62777b');}
  ball(b,0,0,-.008,r*.21,r*.21,r*.19,m,'#b9c8c7',24);return b.done()
}
function engine(b,M,s){
  const x=s*5.750,base=-1.53,dz=-3.865,old=new Map([...b.parts].map(([m,d])=>[m,d.p.length])),p=civilHullRows([[-3.65,1.08,1.08,base],[-3.53,1.23,1.21,base],[-3.21,1.29,1.29,base+.015],[-2.80,1.32,1.31,base+.025],[-2.05,1.33,1.32,base+.052],[-1.10,1.28,1.27,base+.068],[-.31,1.15,1.11,base+.085],[.38,1.02,.936,base+.104],[.66,.93,.858,base+.106]]),
   metal=M.metal,paint=M.paint;
  // Open nacelle with a rolled intake lip and an inset fan; nothing covers the intake.
  loft(b,p,paint,'#5f777a',x,48,false);
  // Quiet two-tone cowl with a warm pinline behind the rolled inlet lip.
  // Uses the same civil nacelle loft; no transparent shells or extra draws.
  livery(b,p,paint,'#d5dbd3',-.21,PI+.21,-3.53,.65,x,.018,18);
  for(const [z,thick,col] of [[-2.84,.026,'#95a3a1'],[-1.45,.021,'#88999b']])livery(b,p,paint,col,-1.18,PI+1.18,z,z+thick,x,.024,26);
  rings(b,[[-3.62,1.11],[-3.707,1.094],[-3.76,1.066],[-3.783,1.030],[-3.79,.985],[-3.766,.948],[-3.72,.912],[-3.58,.883],[-3.38,.86]].map(([z,r])=>Array.from({length:56},(_,j)=>[x+r*Math.cos(j*TAU/56),base+r*Math.sin(j*TAU/56),z])),metal,'#b9c8c9',true,false);
  loft(b,[[-3.4,.88,.88,base],[-3.28,.875,.875,base]],paint,'#22333a',x,32,true);
  loft(b,[[.33,1.01,.91,base+.06],[.88,.79,.71,base+.09],[1.12,.70,.63,base+.09]],metal,'#6d7879',x,28,false);
  loft(b,[[1.08,.69,.62,base+.09],[1.13,.65,.58,base+.09]],paint,'#283337',x,28);
  loft(b,[[.90,.51,.46,base+.09],[1.51,.39,.34,base+.1],[1.98,.09,.08,base+.12]],metal,'#727976',x,24);
  // Sculpted pylon bridges wing underside and nacelle; the engine is not free-floating.
  // Rake the top of the pod back under the wing. The old model sat beside
  // its wing's trailing edge; in the top view the inlet must lead the wing.
  // The whole nacelle gets the same modest enlargement and forward relocation,
  // including inward surfaces and fan; the pylon is authored afterwards.
  for(const [mat,d] of b.parts){for(let i=old.get(mat)||0;i<d.p.length;i+=3){
    d.p[i]=x+(d.p[i]-x)*1.113;d.p[i+1]=base+(d.p[i+1]-base)*1.113;d.p[i+2]+=dz;
    // Uniform radial expansion changes the normal for fore/aft cowl slopes.
    const nx=d.n[i]/1.113,ny=d.n[i+1]/1.113,nz=d.n[i+2],nn=Math.hypot(nx,ny,nz)||1;d.n[i]=nx/nn;d.n[i+1]=ny/nn;d.n[i+2]=nz/nn;
  }}
  foil(b,[[x,-.75,-5.94,-1.81,.221],[x,-.42,-5.53,-1.66,.201],[x,-.12,-4.67,-1.40,.153],[x,.047,-3.81,-1.16,.105]],paint,'#bbc4bc',true);
  const f=fan(metal,.866,s,'Spinning bypass fan');f.position.set(x,base,-3.50+dz);f.scale.set(1.113,1.113,1);return f
}
function windowBand(b,P,s,M){
  // Slightly tapered, rounded cabin window reveals, not a flat billboard.
  const shape=Array.from({length:16},(_,j)=>{const a=j*TAU/16,x=Math.cos(a),y=Math.sin(a);
    return [.149*Math.sign(x)*Math.abs(x)**.65,.218*Math.sign(y)*Math.abs(y)**.65];});
  for(let j=0;j<30;j++){
    const z=-10.28+j*.768;if((z>-.78&&z<1.09)||z>11.5)continue;
    // A narrow dished frame links the outer paint to the recessed oval.
    // Real curvature on the rim replaces a flat stack of overlapping polygons.
    for(let k=0;k<shape.length;k++){const [a,d]=shape[k],[e,h]=shape[(k+1)%shape.length];
      sheet(b,[skin(P,s,z+a*1.20,.6+d*1.16,.024),skin(P,s,z+e*1.20,.6+h*1.16,.024),
        skin(P,s,z+e*.998,.6+h*.998,.042),skin(P,s,z+a*.998,.6+d*.998,.042)],
        M.metal,'#a3b1b1',[s,0,0]);}
    skinPanel(b,P,s,shape.map(([a,d])=>[z+a,.60+d]),M.glass,j%4===1?'#445c67':'#263f48',.040);
    if(j===2||j===8||j===19||j===25){const yy=j%2?.61:.68;skinPanel(b,P,s,[[z-.118,yy],[z-.108,.755],[z+.108,.755],[z+.118,yy]],M.paint,'#acaea6',.050);}
  }
  for(const z of [-11.75,-.43,.49,12.05]){
    const h=z<-.8||z>1.1?1.48:.94,l=-.15;
    const door=[[-.37,-.18],[-.37,l+h-.1],[-.28,l+h],[.28,l+h],[.37,l+h-.11],[.37,-.18],[.27,-.28],[-.27,-.28],[-.37,-.18]];
    for(let j=0;j<door.length-1;j++){let [a,y]=door[j],[d,u]=door[j+1];strut(b,skin(P,s,z+a,y,.031),skin(P,s,z+d,u,.031),.014,.014,M.paint,'#708b8b',5);}
    skinPanel(b,P,s,[[-.11,.69],[-.11,.94],[.10,.94],[.10,.69]].map(([d,y])=>[z+d,y]),M.glass,'#304853',.039);
    skinPanel(b,P,s,[[z+.16,.28],[z+.16,.32],[z+.31,.32],[z+.31,.28]],M.paint,'#85918d',.032);
  }
}
function airlinerRoot(b,M,P,s){
  // The compound shoulder blends a swept wing into the lower round fuselage.
  // There is no free-floating closed pod. Both ends taper into the existing hull.
  // In plan the broad junction ends at the wing's true inboard trailing
  // edge. The aft belly fillet continues aft almost flush to the barrel;
  // making that fillet three metres wide gave the old wing a false chord.
  const rows=[[-6.94,-.62,1.870,-.66],[-6.09,-.45,2.050,-.51],[-5.21,-.21,2.435,-.38],
    [-3.55,.09,2.745,-.22],[-1.21,.14,2.710,-.20],[-.52,.06,2.452,-.24],
    [-.06,-.20,2.278,-.37],[.49,-.39,2.080,-.49],[1.86,-.48,2.022,-.54],
    [3.93,-.55,1.995,-.59],[5.69,-.56,1.950,-.60]];
  const pos=[],ix=[],n=7;
  for(let j=0;j<rows.length;j++){const [z,y,xOut,yOut]=rows[j],xIn=Math.abs(skin(P,s,z,y,0)[0])-.018;
    for(let k=0;k<n;k++){const t=k/(n-1);pos.push(s*lerp(xIn,xOut,t),yOut+(y-yOut)*(1-t)**2,z);
      if(j+1<rows.length&&k+1<n){const a=j*n+k,l=a+n;
        if(s>0)ix.push(a,l,a+1,a+1,l,l+1);else ix.push(a,a+1,l,a+1,l+1,l);}}
  }b.put(geo(pos,ix),M.paint,'#cad5ce');
}
function airlinerFinBadge(b,M,fin,s){
  // A single small compass, pieced directly onto the fin curvature. A motif
  // at thumbnail size rather than a skin filled with illegible serial text.
  const atFin=(y,u)=>{let k=0;while(k+2<fin.length&&fin[k+1][1]<y)k++;
    const a=fin[k],d=fin[k+1],r=between(a,d,(y-a[1])/(d[1]-a[1]));return at(r,u,s,true,.032*s);};
  const cy=5.17,cx=.36,mid=atFin(cy,cx);
  const a=[[.00,.83],[.042,.16],[.182,0],[.041,-.13],[0,-.60],[-.042,-.13],[-.158,0],[-.037,.15]];
  for(let i=0;i<a.length;i++){const p=a[i],q=a[(i+1)%a.length];
    sheet(b,[mid,atFin(cy+p[1],cx+p[0]),atFin(cy+q[1],cx+q[0])],M.paint,i%2?'#ead199':'#d6b87e',[s,0,0]);}
}
// A thin, original manufacturer-style civil mark carried by the two airliners.
// The lettering conforms to the existing nose instead of facing the camera.
function linerWindshield(b,P,M,s){
 const project=(z,a,e)=>{const [rx,ry,cy]=sect(P,z);return [s*(rx+e)*Math.cos(a),cy+(ry+e)*Math.sin(a),z];};
 // Shared lower and upper rails describe the continuous wrap around the nose.
 // A narrow boot and bevel are cut out of the same rails, so mullions do not
 // become large floating white wedges when viewed from a front-quarter angle.
 const low=[[-17.43,1.548],[-16.94,.49],[-16.12,.312],[-15.35,.276],[-14.85,.314]],
  high=[[-16.53,1.548],[-16.06,.863],[-15.68,.707],[-15.20,.648],[-14.81,.566]];
 const uv=(j,u,v)=>[lerp(lerp(low[j][0],low[j+1][0],u),lerp(high[j][0],high[j+1][0],u),v),lerp(lerp(low[j][1],low[j+1][1],u),lerp(high[j][1],high[j+1][1],u),v)];
 for(let j=0;j<4;j++){
  const panel=(u0,u1,v0,v1,pad,mat,col,grade=false)=>{const nu=5,nv=5,pp=[],ix=[],c=[];const top=new T.Color('#71868a'),base=new T.Color('#243d49'),t=new T.Color();
   for(let y=0;y<=nv;y++)for(let x=0;x<=nu;x++){const u=lerp(u0,u1,x/nu),v=lerp(v0,v1,y/nv),[z,a]=uv(j,u,v);pp.push(...project(z,a,pad));if(grade)c.push(...t.copy(base).lerp(top,.08+.74*v+.08*Math.sin(PI*u)-j*.015).toArray());
    if(x<nu&&y<nv){const k=y*(nu+1)+x,h=k+nu+1;ix.push(k,k+1,h,k+1,h+1,h);}}
   const N=cross(pp.slice(0,3),pp.slice(3,6),pp.slice((nu+1)*3,(nu+2)*3));if(N[0]*s+.32*N[1]-.22*N[2]<0)for(let k=0;k<ix.length;k+=3)[ix[k+1],ix[k+2]]=[ix[k+2],ix[k+1]];
   const g=geo(pp,ix),old=b.parts.get(mat)?.c.length||0;b.put(g,mat,col);if(grade){const d=b.parts.get(mat).c;for(let i=0;i<c.length;i++)d[old+i]=c[i];}
  };
  panel(0,1,0,1,.028,M.paint,'#495c63');
  panel(.023,.976,.048,.958,.041,M.glass,'#546d72',true);
 }
}
function linerWingMetals(b,M,rows,s){
 // Tapered metallic centre panels and a narrow dark root walkway are visible
 // from the chase camera. Each strip follows the camber on ten chord samples.
 const patch=(rs,lo,hi,mat,col)=>{const p=[],ix=[],n=8;for(let j=0;j<rs.length;j++)for(let k=0;k<=n;k++){
  const r=rs[j];p.push(...at(r,lerp(lo(j),hi(j),k/n),1,false,.014));if(j+1<rs.length&&k<n){const a=j*(n+1)+k,l=a+n+1;if(s>0)ix.push(a,a+1,l,a+1,l+1,l);else ix.push(a,l,a+1,a+1,l,l+1);}}
  b.put(geo(p,ix),mat,col);};
 patch(rows.slice(1,-1),j=>.182+.019*j,j=>.634-.017*j,M.metal,'#9da6a4');
 patch([between(rows[0],rows[1],.36),between(rows[0],rows[1],.64)],()=>.34,()=>.84,M.paint,'#7f8984');
 for(let j=1;j<rows.length-2;j++){const a=rows[j],d=rows[j+1];patch([between(a,d,.60),between(a,d,.607)],()=>.193,()=>.611,M.paint,'#88928f');}
}
function airliner(M){
  // A320neo reference form. The low cheek, separately rising flight deck,
  // nearly constant 3.95 m barrel and later upswept rear keel are traced as
  // independent crown/beam/keel stations, not a resized prop-aircraft shell.
  const b=new Batch('Meridian A35 · civilian twin turbofan'),P=civilHullRows([
    radial(-18.785,.048,.064,-.552),radial(-18.65,.415,.315,-.521),radial(-18.31,.775,.537,-.458),
    radial(-17.84,1.103,.707,-.374),radial(-17.24,1.399,.893,-.263),
    radial(-16.87,1.510,1.031,-.198),radial(-16.37,1.655,1.309,-.069),
    radial(-15.76,1.783,1.592,.006),radial(-15.02,1.883,1.803,.067),
    radial(-14.10,1.957,1.979,.056),radial(-12.90,1.975,2.041,.041),
    radial(-9.68,1.975,2.047,.040),radial(7.63,1.975,2.047,.040),
    radial(9.45,1.959,1.982,.091),radial(11.61,1.845,1.767,.248),
    radial(13.59,1.572,1.379,.516),radial(15.40,1.154,1.022,.723),
    radial(16.91,.747,.696,.865),radial(17.97,.405,.414,.942),
    radial(18.54,.174,.176,1.00),radial(18.785,.050,.070,1.021)]);
  const paint=M.paint;loft(b,P,paint,'#e6e7df',0,52);
  // Deep enamel belly, rising out of the cheatline into the rear. Thin turquoise fillet
  // echoes the winglets and tail. Only six longitudinal samples required on the straight barrel.
  const h=z=>clamp(-.24+Math.max(0,z-5)*.043,-.24,.30);
  livery(b,P,paint,'#3f5b66',z=>PI-h(z),z=>TAU+h(z),-18.40,18.45,0,.020,26);
  for(const s of [-1,1]){
    const lo=s===1?z=>h(z)+.014:z=>PI-h(z)-.078,
      hi=s===1?z=>h(z)+.078:z=>PI-h(z)-.014;
    livery(b,P,paint,'#61988e',lo,hi,-17.73,18.22,0,.034,3);
    windowBand(b,P,s,M);
    linerWindshield(b,P,M,s);
    civicLetters((q,c)=>sheet(b,q,paint,c,[s,.55,0]),(u,v)=>skin(P,s,lerp(-10.95,-5.13,s>0?1-u:u),lerp(.985,1.475,v),.041),'#375463','MERIDIAN');
    // A small service hatch beneath the cabin line breaks the uninterrupted
    // barrel without stamping a fake high-contrast panel grid onto the skin.
    if(s>0){const points=[[-8.22,-.44],[-8.12,-1.08],[-6.76,-1.08],[-6.65,-.41],[-8.22,-.44]];
     for(let k=1;k<points.length;k++)strut(b,skin(P,s,...points[k-1],.03),skin(P,s,...points[k],.03),.014,.014,paint,'#6d8180',6);}
    // At |x| near 4 m, the factory plan shows the inboard trailing edge
    // about 18.9 m aft of the nose, not ~21 m. The kink lives outboard.
    const wing=[[s*1.28,-.615,-6.29,.46,.449],[s*2.39,-.536,-5.72,.092,.389],
     [s*4.04,-.419,-4.84,.092,.322],[s*6.16,-.205,-3.74,.093,.254],
     [s*7.12,-.065,-3.265,.302,.217],[s*8.01,.006,-2.82,.593,.196],
     [s*11.58,.489,-.976,1.668,.152],[s*14.25,.874,.411,2.485,.113],
     [s*16.03,1.163,1.335,3.029,.080],[s*17.10,1.39,2.026,3.346,.058],
     [s*17.29,1.48,2.20,3.393,.053]];
    foil(b,wing,paint,'#d3d6cf');linerWingMetals(b,M,wing,s);trim(b,wing.slice(1),.014,.047,M.metal,'#a3acab');trim(b,wing.slice(2),.72,.733,paint,'#81989b');
    airlinerRoot(b,M,P,s);
    for(let k=2;k<wing.length-1;k++){
      const a=between(wing[k],wing[k+1],.18),d=between(wing[k],wing[k+1],.20);trim(b,[a,d],.49,.77,paint,'#9aa9a8');
    }
    // Swept scimitar tip with a continuous curved foot, narrower at the top.
    const wlet=[[s*17.22,1.45,2.13,3.37,.058],[s*17.36,1.54,2.28,3.51,.056],
     [s*17.49,1.72,2.47,3.64,.050],[s*17.63,2.04,2.79,3.86,.045],
     [s*17.75,2.43,3.18,4.13,.040],[s*17.855,3.68,3.93,4.64,.023]];
    foil(b,wlet,paint,'#4a7475',true);trim(b,wlet,.55,.70,paint,'#c5b692',true,s);
    tipLamp(b,M.lamp,s*17.37,1.56,2.42,s,.06);
    // Flap-track fairings, not missiles or external stores: faired into the trailing edge.
    for(const [xx,yy,z,span] of [[4.96,-.52,-.56,.194],[7.41,-.28,-.20,.147],[10.65,.16,.68,.122]])loft(b,[[z-1.63,span*.55,.08,yy],[z-.50,span,.18,yy],[z+.38,span*.68,.13,yy],[z+.96,.025,.035,yy+.035]],paint,'#a9b9b6',s*xx,12);
    // Horizontal tail is a distinct compact swept surface, NOT an aft
    // repeat of the main wing: its leading edge at x~4 m is >34 m aft.
    const tail=[[s*.86,.876,13.09,16.73,.200],[s*1.97,1.02,13.98,16.99,.181],
     [s*3.84,1.264,15.18,17.43,.147],[s*5.75,1.56,16.42,17.85,.095],
     [s*6.10,1.64,16.76,17.91,.070],[s*6.225,1.65,17.12,17.93,.051]];
    foil(b,tail,paint,'#d6deda');trim(b,tail,.70,.721,paint,'#93a6a6');
  }
  const fin=[[0,1.60,7.15,16.14,.315],[0,2.04,8.57,16.29,.299],[0,2.40,10.07,16.44,.276],
    [0,3.15,11.11,16.72,.238],[0,5.23,12.97,17.30,.184],
    [0,7.15,14.64,17.82,.125],[0,7.89,15.31,17.98,.091],[0,7.96,15.55,17.98,.073]];
  foil(b,fin,paint,'#285e6a',true);
  for(const s of [-1,1]){trim(b,fin,.73,.749,paint,'#204654',true,s);
    trim(b,fin.slice(1),r=>clamp(.84-(r[1]-3.1)*.116,.20,.88),r=>clamp(.98-(r[1]-3.1)*.116,.31,.985),paint,'#6bcebe',true,s);
    trim(b,fin.slice(1),r=>clamp(.66-(r[1]-3.1)*.100,.15,.75),r=>clamp(.71-(r[1]-3.1)*.100,.17,.81),paint,'#e2c783',true,s);
    airlinerFinBadge(b,M,fin,s);}
  // Dorsal radome, blade aerials, and the flared, inset APU outlet at the tail.
  loft(b,[[2.05,.08,.024,2.065],[2.44,.51,.152,2.049],[3.06,.66,.237,2.038],
    [3.93,.58,.184,2.038],[4.64,.26,.066,2.064],[4.88,.039,.025,2.067]],paint,'#d6d9d4',0,14);
  for(const z of [-8.78,-3.28,6.21]){
    const blade=[[0,2.07,z],[0,2.435,z+.24],[0,2.435,z+.33],[0,2.07,z+.35]];
    for(const s of [-1,1])sheet(b,blade.map(([,y,zz])=>[s*.021,y,zz]),paint,'#bdc7c5',[s,0,0]);
    for(let i=0;i<3;i++){
      const [,y,l]=blade[i],[,h,r]=blade[i+1];sheet(b,[[-.021,y,l],[.021,y,l],[.021,h,r],[-.021,h,r]],paint,'#ccd0ce',[0,r-l,y-h]);
    }
  }
  loft(b,[[18.45,.223,.21,1.003],[18.72,.174,.165,1.018],[18.808,.162,.156,1.019],
    [18.819,.136,.134,1.019],[18.756,.125,.12,1.018]],M.metal,'#738187',0,16,false);
  loft(b,[[18.789,.133,.129,1.019],[18.795,.133,.129,1.019]],paint,'#222e37',0,12);
  ball(b,0,2.10,-6.7,.085,.099,.13,M.lamp,'#ff7154',8);ball(b,0,-1.98,1.3,.075,.087,.10,M.lamp,'#ff7558',8);
  const f1=engine(b,M,-1),f2=engine(b,M,1),g=b.done();g.add(f1,f2);
  return {g,spin:[f1,f2],camera:{seat:[-.48,1.04,-15.05],chase:[2.45,11.2,50.5],look:[0,1.4,-14.8],orbitDistance:70},anchors:{tip:[17.26,1.48,3.37],innerTip:[14.35,.90,2.49],overWing:[4.43,-.12,-1.85],nose:[0,.77,-14.43]}};
}
function demoJet(M){
  const b=new Batch('F-22'),paint=M.paint;
  // Game-scale surface stations: z, outer chine, deck, spine, shoulder,
  // outer shoulder, keel and lateral belly. All dimensions are visual estimates.
  M.glass.transparent=true; M.glass.opacity=.758; M.glass.depthWrite=false;
  M.glass.roughness=.16; M.glass.metalness=.23;
  const silhouette=[
    [-7.92,.028,-.13,-.109,-.112,-.12,-.15,-.146],
    [-7.50,.258,-.12,.037,-.016,-.088,-.285,-.24],
    [-6.80,.403,-.082,.236,.137,-.021,-.378,-.30],
    [-6.02,.546,-.027,.401,.25,.061,-.418,-.321],
    [-5.34,.625,.006,.54,.34,.102,-.463,-.346],
    [-4.45,.68,.084,.673,.424,.161,-.515,-.39],
    [-3.978,.723,.175,.777,.472,.245,-.592,-.458],
    [-3.201,1.55,.192,.853,.538,.281,-.657,-.553],
    [-2.45,1.617,.178,.93,.572,.299,-.70,-.626],
    [-1.4,1.722,.104,1.01,.55,.233,-.729,-.654],
    [-.89,1.789,.065,.97,.54,.214,-.751,-.642],
    [-.03,2.063,.038,.931,.54,.214,-.751,-.642],
    [1.33,2.49,.033,.752,.617,.226,-.714,-.635],
    [2.55,2.31,.038,.509,.677,.229,-.608,-.62],
    [3.45,2.14,.035,.321,.662,.221,-.513,-.564],
    [4.14,1.95,.035,.22,.59,.211,-.398,-.519],
    [4.65,1.763,.023,.152,.486,.16,-.243,-.394],
    [5.12,1.568,.016,.104,.328,.099,-.163,-.279],
    [5.374,1.45,.022,.084,.21,.056,-.084,-.196]];
  // Monotone Hermite loft across the longitudinal drawing stations.
  const smoothRows=(raw,key,finer)=>{
    const coord=raw.map(r=>r[key]),rows=[],count=raw.length,sgn=Math.sign(coord.at(-1)-coord[0])||1;
    const knots=coord.map(t=>sgn*t);
    const deriv=(i,c)=>{if(c===key)return sgn;
      const slope=j=>(raw[j+1][c]-raw[j][c])/(knots[j+1]-knots[j]);
      if(i===0)return slope(0);if(i===count-1)return slope(count-2);
      const l=slope(i-1),r=slope(i);if(l*r<=0)return 0;
      const h0=knots[i]-knots[i-1],h1=knots[i+1]-knots[i],w0=2*h1+h0,w1=h1+2*h0;return (w0+w1)/(w0/l+w1/r);};
    const tang=raw.map((r,i)=>r.map((v,c)=>deriv(i,c)));
    for(let i=0;i<count-1;i++){const h=knots[i+1]-knots[i],n=Math.max(2,Math.ceil(h/finer));
      for(let j=0;j<n;j++){const t=j/n,t2=t*t,t3=t2*t;rows.push(raw[i].map((v,c)=>
        (2*t3-3*t2+1)*v+(t3-2*t2+t)*h*tang[i][c]+(-2*t3+3*t2)*raw[i+1][c]+(t3-t2)*h*tang[i+1][c]));}}
    rows.push(raw.at(-1));return rows;
  };
  const P=smoothRows(silhouette,0,.294);
  function shellRow([z,w,e,c,h,o,k,d]){
    // A narrow chine crease separates the rounded upper cross-section and belly.
    // Outboard ridges rise as the spine falls into the twin aft shoulders.
    const split=clamp((z-1.2)/3,0,1);
    const q=[[0,c],[.085,lerp(c,h,.055)],[.19,lerp(c,h,.26)],[.295,lerp(c,h,.66)],
      [.413,h],[.505,lerp(h,o,.132-.11*split)],[.595,lerp(h,o,.39-.2*split)],
      [.705,lerp(h,o,.732-.118*split)],[.835,o],[.973,lerp(o,e,.76)],[1,e],
      [.975,lerp(e,d,.083)],[.84,lerp(e,d,.46)],[.744,lerp(e,d,.83)],
      [.65,lerp(e,d,.96)],[.562,d],[.39,lerp(d,k,.28)],[.19,lerp(d,k,.78)],[0,k]];
    const half=q.map(([x,y],j)=>{
      const rise=clamp((z+.86)/2.94,0,1)*clamp((6.23-z)/1.63,0,1);
      const arch=j<10?rise*(.168*Math.exp(-(((x*w-.875)/.428)**2))-.075*Math.exp(-((x*w)**2)/.22)):0;
      return [x*w,y+arch,z];
    });
    return half.concat(half.slice(1,-1).reverse().map(([x,y])=>[-x,y,z]));
  }
  const startOf=m=>b.parts.get(m)?.p.length||0;
  const tone=(m,offset,fn)=>{const part=b.parts.get(m);if(!part)return;for(let i=offset;i<part.p.length;i+=3){const c=fn(part.p[i],part.p[i+1],part.p[i+2]);part.c[i]=c.r;part.c[i+1]=c.g;part.c[i+2]=c.b;}};
  const mix=new T.Color(),lerpTone=(a,c,f)=>mix.copy(color(a)).lerp(color(c),clamp(f,0,1));
  const vb=startOf(paint);
  rings(b,P.map(shellRow),paint,'#899299',true,false);
  const nose=shellRow(P[0]);
  for(let j=0;j<nose.length;j++)
    sheet(b,[[0,P[0][2],P[0][0]],nose[j],nose[(j+1)%nose.length]],paint,'#949ca1',[0,0,-1]);
  // Close the shallow aft saddle with paired top-to-keel strips.
  const stern=shellRow(P.at(-1));
  for(const sign of [-1,1]){
    const edge=i=>stern[(36+sign*i)%36];
    for(let i=0;i<6;i++)sheet(b,[edge(i),edge(i+1),edge(17-i),edge(18-i)],paint,'#555e63',[0,0,1]);
    sheet(b,[edge(6),edge(7),edge(12)],paint,'#555e63',[0,0,1]);
    sheet(b,[edge(7),edge(8),edge(12)],paint,'#555e63',[0,0,1]);
    sheet(b,[edge(8),edge(9),edge(12)],paint,'#555e63',[0,0,1]);
    sheet(b,[edge(9),edge(10),edge(11),edge(12)],paint,'#555e63',[0,0,1]);
  }
  tone(paint,vb,(x,y,z)=>{
   if(z<-6.26+.27*Math.abs(x))return lerpTone('#686667','#afa9a0',.57+y);
   const cloud=.52+.27*Math.cos(2.6*x+.83*z)+.17*Math.sin(z*2.31-x)+.09*Math.cos(5*z+4*x);
   return lerpTone('#525862','#979b9f',.16+.76*clamp((cloud-.23)*1.53,0,1));
  });
  const rect=(point,nu,nv,mat,tint,out)=>{
    const pts=[],indices=[];for(let j=0;j<=nv;j++)for(let i=0;i<=nu;i++)pts.push(point(i/nu,j/nv));
    const n=cross(pts[0],pts[1],pts[nu+1]),rev=n[0]*out[0]+n[1]*out[1]+n[2]*out[2]<0;
    for(let j=0;j<nv;j++)for(let i=0;i<nu;i++){const k=j*(nu+1)+i,v=k+nu+1;if(rev)indices.push(k,v,k+1,k+1,v,v+1);else indices.push(k,k+1,v,k+1,v+1,v);}
    b.put(geo(pts.flat(),indices),mat,tint);};

  const sampledFoil=(rows,fin=false,base='#596d78')=>{const seq=smoothRows(rows,fin?1:0,fin?.35:.46);
    // Keep the planform polygon corners while smoothing thickness.
    if(!fin)for(const r of seq){
      const x=Math.abs(r[0]);let j=1;while(j<rows.length-1&&Math.abs(rows[j][0])<x)j++;
      const lo=rows[j-1],hi=rows[j],a=(r[0]-lo[0])/(hi[0]-lo[0]);
      for(const n of [2,3])r[n]=lerp(lo[n],hi[n],a);
    }
    const negative=fin?seq.at(-1)[1]>seq[0][1]:seq.at(-1)[0]<seq[0][0];
    const n=36,off=startOf(paint);rings(b,seq.map(r=>Array.from({length:n},(_,j)=>{const a=TAU*j/n;return at(r,(1-Math.cos(a))*.5,j<=n/2?1:-1,fin)})),paint,base,negative);
    tone(paint,off,(x,y,z)=>lerpTone(base,fin?'#6e838c':'#84929a',fin?.22*clamp((y-.4)/2.45,0,1):
        .27*clamp((Math.abs(x)-1)/4,0,1)+.09*clamp((2.5-z)/3,0,1)));
    return seq;
  };
  const interp=(seq,t,k)=>{const v=lerp(seq[0][k],seq.at(-1)[k],t),sg=Math.sign(seq.at(-1)[k]-seq[0][k]);let j=1;
    while(j<seq.length-1&&sg*(v-seq[j][k])>0)j++;const a=seq[j-1],d=seq[j];return between(a,d,clamp((v-a[k])/(d[k]-a[k]),0,1));};
  const ribbon=(seq,lo,hi,f,g,c,fin=false,face=1)=>{const k=fin?1:0,out=fin?[face,0,0]:[0,face,0];
    rect((u,v)=>{const t=lerp(lo,hi,u),r=interp(seq,t,k);return at(r,lerp(f(t),g(t),v),face,fin,(fin?.010:.013)*face);},
      Math.max(3,Math.ceil((hi-lo)*18)),4,paint,c,out);};
  const solid=x=>()=>x;
  for(const s of [-1,1]){
    const W=[[s*1.32,.1,-1.28,4.572,.248],[s*1.79,.076,-.894,4.728,.205],
      [s*2.21,.042,-.506,4.929,.166],[s*2.43,.03,-.308,4.869,.158],
      [s*4.797,-.01,1.866,4.145,.078],[s*5.49,-.029,2.504,3.506,.045],[s*5.53,-.03,2.546,3.463,.034]];
    const wing=sampledFoil(W,false,'#90999f');
    // Muted irregular two-tone fields sampled directly on the upper skin.
    const field=(seq,lo,hi,fin=false,face=1)=>{
      const k=fin?1:0,offset=(fin?.012:.013)*face;
      const boundary=(t,v)=>{
        const r=interp(seq,lerp(lo,hi,t),k),q=.27+.73*Math.pow(Math.max(0,Math.sin(t*PI)),.26);
        const f=.46+.024*Math.cos(11*t+v*.94)+.024*Math.cos(7*t)+(v-.5)*q*(.681+.079*Math.sin(14*t+v));
        return at(r,f,face,fin,offset);
      };
      const first=startOf(paint);
      rect(boundary,26,8,paint,'#575c66',fin?[face,0,0]:[0,1,0]);
      tone(paint,first,(x,y,z)=>lerpTone('#525863','#707783',.51+.29*Math.sin(x*3.1+z*3.4)+.178*Math.cos(5.19*z-1.65*x)));
    };
    field(wing,.147,.941);
    for(const t of [.604,.834])ribbon(wing,t,t+.006,solid(.745),solid(.995),'#343a44');
    ribbon(wing,.18,.986,solid(.018),solid(.064),'#adb6bc');
    ribbon(wing,.24,.989,solid(.755),solid(.764),'#626c74');
    ribbon(wing,.943,.995,solid(.048),solid(.985),'#a6afb4');
    tipLamp(b,M.lamp,s*5.49,-.03,2.74,s,.045);
    const tail=sampledFoil([[s*.963,.032,4.377,6.54,.158],[s*1.596,.034,4.386,7.118,.134],
      [s*2.258,.028,4.997,7.83,.101],[s*2.324,.021,5.058,7.813,.099],[s*3.558,-.042,6.204,7.387,.051],[s*3.593,-.047,6.241,7.349,.032]],false,'#838d95');
    field(tail,.29,.881);
    ribbon(tail,.24,.975,solid(.739),solid(.758),'#4b515a');
    ribbon(tail,.32,.99,solid(.032),solid(.082),'#adb6bc');
    const fin=sampledFoil([[s*1.27,.015,1.97,5.74,.169],[s*1.43,.34,2.49,5.92,.157],
      [s*1.61,.72,2.9,5.81,.133],[s*2.43,2.63,4.055,5.31,.059],
      [s*2.45,2.68,4.11,5.29,.043]],true,'#808b94');
    for(const face of [-1,1]){
      field(fin,.267,.91,true,face);
      ribbon(fin,.17,.937,solid(.728),solid(.74),'#606c76',true,face);
      ribbon(fin,.952,.998,solid(.026),solid(.965),'#a3adb3',true,face);
    }
    // Raised deck strips and vents follow the sampled fuselage sections.
    const deckPoint=(z,u,h)=>{
      const row=shellRow(interp(P,(z-P[0][0])/(P.at(-1)[0]-P[0][0]),0)),j=Math.max(0,Math.floor(u));
      const [x,y]=between(row[j],row[j+1],u-j);return [s*x,y+h,z];
    };
    const stripe=(z0,z1,u0,u1,w,c,h=.013)=>rect((t,v)=>deckPoint(lerp(z0,z1,t),lerp(u0,u1,t)+w*(v-.5),h),16,1,paint,c,[0,1,0]);
    stripe(-2.96,1.55,6.37,6.05,.14,'#b1afa9');
    stripe(-2.85,-2.04,5.86,5.32,.47,'#303743');
    stripe(-1.687,-1.478,5.9,7.75,.54,'#3c4147');
    stripe(.5,5.58,2.4,1.98,.092,'#4a5059');
    stripe(1.16,5.35,5.79,6.37,.097,'#92969c');
    stripe(4.485,5.51,4.1,4.32,2.16,'#726e6b');
    for(let j=0;j<5;j++)stripe(4.66+.157*j,4.689+.157*j,3.11,5.22,.22,'#41444a',.022);
    stripe(-.6,.79,.06,1.521,.119,'#b9babe');
    stripe(.79,1.41,1.521,1.26,.119,'#b9babe');
    for(let j=0;j<4;j++)stripe(.16+.118*j,.224+.118*j,.05,.65+.125*j,.24,'#262931');
    // Breaks in the lower paint layer follow the actual belly stations.
    const seam=(path,w=.073)=>{
      for(let i=1;i<path.length;i++){
       const [u,z]=path[i-1],[v,d]=path[i];
       rect((t,f)=>deckPoint(lerp(z,d,t)+(f-.5)*.019,lerp(u,v,t)+(f-.5)*w,-.012),Math.max(3,Math.ceil(Math.abs(z-d)*6)),1,paint,'#565e66',[0,-1,0]);
      }
    };
    seam([[17.97,-2.27],[16.92,-2.418],[16.62,-2.34],[16.29,-2.43],[15.34,-2.25],[15.34,1.22],[16.752,1.4],[17.98,1.23]]);
    seam([[17.11,-2.28],[17.11,1.27]]);
    seam([[14.67,-2.21],[14.145,-2.31],[13.604,-2.24],[13.604,.722],[14.106,.89],[14.67,.768],[14.67,-2.21]]);
    seam([[16.9,-6.38],[15.23,-6.132],[15.23,-3.878],[16.77,-3.621],[16.9,-6.38]]);
    seam([[16.42,1.72],[15.236,1.52],[14.73,1.78],[14.73,2.3],[15.66,2.58],[16.42,2.312],[16.42,1.72]]);
    ribbon(wing,.28,.954,solid(.11),solid(.124),'#727980',false,-1);
    ribbon(wing,.26,.965,solid(.778),solid(.79),'#575d66',false,-1);
    loft(b,[[3.66,.103,.073,.151],[4.71,.371,.236,.145],[5.66,.328,.181,.118],[6.54,.208,.104,.089],[6.81,.065,.04,.063]],paint,'#696f77',s*1.338,14);
    // Flat-sided cheek with a shadowed inset. The rear rows disappear into the shoulder.
    const cheek=[[.72,.225,-3.57],[1.518,.182,-3.219],[1.548,.118,-3.198],
      [1.23,-.502,-2.996],[1.191,-.524,-2.977],[.78,-.50,-3.01],[.732,-.469,-3.04],[.69,.146,-3.50]];
    const frame=(f,offset,dx=0,dy=0)=>cheek.map(([x,y,z])=>[s*(1.125+(x-1.125)*f+dx),-.093+(y+.093)*f+dy,z+offset]);
    rings(b,[frame(1,0),frame(1.015,.13),frame(1.045,.42,.021,.018),frame(.93,.76,.018,.052),frame(.82,1.34,-.052,.10)],paint,'#959fa7',s>0,false);
    rings(b,[frame(1,0),frame(.918,.029),frame(.836,.266)],M.metal,'#64707b',s<0,false);
    sheet(b,frame(.836,.266),paint,'#27313b',[0,0,-1]);
    // Paired flat metal end caps. A rolled lip catches the light along the outer contour.
    const collar=(z,w,h,k)=>[[1,.78],[.84,1],[-.84,1],[-1,.78],[-1,-.78],[-.84,-1],[.84,-1],[1,-.78]]
      .map(([x,y])=>[s*(.602+.8*w*x),.005+h*y,z-1.55+k*(1-Math.abs(x))]);
    const trim=[collar(5.74,.716,.365,0),collar(6.31,.69,.336,0),collar(6.72,.633,.296,.37),
      collar(7.29,.594,.221,.56),collar(7.325,.554,.176,.56),collar(7.025,.503,.131,0)];
    rings(b,trim,M.metal,z=>z<5.0?'#687078':'#50585e',s<0,false);
    for(const side of [-1,1]){
      const plate=(u,v)=>{
        const x=2*v-1;
        return [s*(.602+x*lerp(.533,.466,u)),.005+side*lerp(.348,.229,u),lerp(4.76,5.73,u)+.15*u*(1-Math.abs(x))];
      };
      for(let j=0;j<8;j++)rect((u,v)=>plate(u,(j+.034+.932*v)/8),5,2,M.metal,j%2?'#545359':'#6d6969',[0,side,0]);
    }
    sheet(b,trim.at(-1),paint,'#232b30',[0,0,1]);
  }
  loft(b,[[3.62,.046,.052,.212],[4.65,.153,.225,.078],[5.85,.124,.143,.038],[6.573,.097,.086,.012],[6.68,.014,.017,.008]],paint,'#6c7179',0,14);
  const canopy=[[-5.81,.044,.039,.373],[-5.53,.222,.164,.437],[-5.14,.365,.34,.535],[-4.56,.501,.539,.609],[-3.91,.542,.606,.681],[-3.25,.53,.514,.731],[-2.73,.469,.367,.79],[-2.24,.30,.22,.81],[-1.88,.18,.126,.836],[-1.66,.06,.055,.84]];
  // Curved cockpit tub, headrest, upholstered shoulders and glare shield can
  // be seen through the canopy. They remain ordinary matte geometry; no
  // refraction textures or secondary scene render is needed.
  ball(b,0,.666,-3.62,.49,.105,1.42,paint,'#35413f',22);
  ball(b,0,.858,-3.14,.244,.216,.151,paint,'#675d4e',18);
  ball(b,0,1.043,-3.08,.134,.099,.092,paint,'#6d6557',14);
  ball(b,0,.751,-4.36,.366,.111,.33,paint,'#3f4441',16);
  for(const side of [-1,1])strut(b,[side*.180,.895,-3.263],[side*.099,.780,-3.53],.024,.016,paint,'#a2977a',8);
  const domed=smoothRows(canopy,0,.20),gc=startOf(M.glass);
  loft(b,domed,M.glass,'#536971',0,54);
  tone(M.glass,gc,(x,y,z)=>{const [,ry,cy]=sect(domed,z),k=clamp((y-cy)/(ry+.001),0,1);
    return lerpTone('#472319','#df8837',.14+.55*k+.11*Math.sin((z+5.5)*.79));});
  // The subdued arch and edge-gasket colours deliberately stop short of
  // self-illumination: the environment shader supplies moving highlights.
  for(const s of [-1,1]){
    const patch=(u,v)=>{const z=lerp(-4.73,-2.27,u),[rx,ry,cy]=sect(domed,z),aa=.68+.21*Math.sin(PI*u)+(.015+.025*Math.sin(PI*u))*(2*v-1);
     return [s*(rx+.009)*Math.cos(aa),cy+(ry+.009)*Math.sin(aa),z];};
    rect(patch,18,2,M.glass,'#e3af61',[s,.71,0]);}
  for(const [z,rx,ry,cy] of [canopy[2],canopy[6]]){
    let last=null;for(let j=0;j<=16;j++){const a=.01+(PI-.02)*j/16,pt=[(rx+.014)*Math.cos(a),cy+(ry+.016)*Math.sin(a),z];if(last)strut(b,last,pt,.022,.022,paint,'#b0a58f',6);last=pt}
  }
  for(const s of [-1,1])for(let k=1;k<canopy.length-2;k++){
    const one=r=>[s*r[1]*.986,r[3]+.016,r[0]];strut(b,one(canopy[k]),one(canopy[k+1]),.022,.022,paint,'#46545a',6);
  }

  // Separate baked glow object translated/scaled only during visual reheat. No particles/textures.
  const exhaust=new Batch('Heated nozzle glow'),plume=new T.MeshBasicMaterial({vertexColors:true,transparent:true,opacity:.60,depthWrite:false,blending:T.AdditiveBlending});plume.name='Soft amber demonstration exhaust';
  const fade=z=>z<.03?'#ffdf99':z<.18?'#ffae6b':z<.30?'#e27653':z<.49?'#a66b76':z<.70?'#65547a':'#090c1b';
  for(const s of [-1,1])loft(exhaust,[[0,.389,.111,0],[.115,.438,.117,0],[.22,.298,.091,0],[.4,.11,.053,0],[.6,.03,.02,0]],plume,fade,s*.602,18);
  const e=exhaust.done();e.position.z=5.75;e.visible=false;const g=b.done();g.add(e);
  return {g,exhaust:e,camera:{seat:[0,1.03,-3.82],chase:[1.10,5.2,22.9],look:[0,.42,-7.8],orbitDistance:28},anchors:{tip:[5.49,-.03,3.45],innerTip:[3.75,.01,4.41],overWing:[2.57,.234,.51],nose:[0,.45,-5.28]}};
}
// Flight decks are deliberately low, with only a spar along the periphery. Built in
// camera space, not behind the aeroplane. Glass is omitted so it cannot mask the landscape.
function deck(M,isAir){
  const b=new Batch(isAir?'Two-seat civil flight deck':'Single-seat sport cockpit'),paint=M.paint;
  const face=(x,y,w,h,z,c)=>sheet(b,[[x-w/2,y-h/2,z],[x+w/2,y-h/2,z],[x+w/2,y+h/2,z],[x-w/2,y+h/2,z]],M.lamp,c,[0,0,1]);
  const line=(b,x,y,X,Y,w,z,c)=>{const d=Math.hypot(X-x,Y-y)||1,xx=-(Y-y)/d*w*.5,yy=(X-x)/d*w*.5;
    sheet(b,[[x+xx,y+yy,z],[X+xx,Y+yy,z],[X-xx,Y-yy,z],[x-xx,y-yy,z]],M.lamp,c,[0,0,1]);};
  const edge=isAir?[[-1.35,-.59],[-.87,-.48],[-.46,-.406],[.47,-.406],[.87,-.46],[1.38,-.60]]:[[-1.15,-.75],[-.62,-.56],[-.33,-.42],[-.22,-.39],[.22,-.39],[.33,-.42],[.62,-.56],[1.15,-.75]];
  for(let k=1;k<edge.length;k++){const [x,y]=edge[k-1],[X,Y]=edge[k];sheet(b,[[x,y,-1.075],[X,Y,-1.075],[X,-.92,-1.045],[x,-.92,-1.045]],paint,isAir?'#313e46':'#354148',[0,0,1]);
    sheet(b,[[x,y,-1.075],[X,Y,-1.075],[X*.9,Y+.077,-1.58],[x*.9,y+.077,-1.58]],paint,isAir?'#2b383b':'#29373c',[0,1,0]);}
  if(isAir){
    for(const s of [-1,1]){strut(b,[s*1.04,-.57,-1.04],[s*.88,.76,-1.60],.035,.043,paint,'#4e5b60',8);
      strut(b,[s*.88,.76,-1.60],[s*.33,.97,-1.25],.040,.037,paint,'#526164',8);}
    // Off-centre split windscreen of a left-seat cabin, not a bar across the horizon.
    strut(b,[.63,-.44,-1.56],[.33,.97,-1.25],.017,.020,paint,'#637273',6);
  }else{
    let prev=null;for(let j=0;j<=28;j++){const a=-.58+(PI+1.16)*j/28,pt=[1.02*Math.cos(a),.88*Math.sin(a),-1.36+.15*Math.cos(2*a)];if(prev)strut(b,prev,pt,.026,.026,paint,'#646c68',7);prev=pt}
    for(const s of [-1,1])strut(b,[s*.78,-.51,-1.1],[s*.56,-.52,-.29],.047,.047,paint,'#465252',8);
  }
  // Glareshield rolls in front of the display recesses. The low forward
  // coaming gains depth under oblique light without moving the horizon line.
  for(let k=1;k<edge.length;k++){const [x,y]=edge[k-1],[X,Y]=edge[k];strut(b,[x,y-.009,-1.057],[X,Y-.009,-1.057],.014,.014,paint,isAir?'#455153':'#4c514c',8);}
  const y=-.487,cx=isAir?-.115:0,z=-1.027;
  if(isAir){
    // Parked wiper arms at the lower *outer* windscreen, never over the
    // horizon. A small recessed autopanel adds scale without extra draw calls.
    for(const s of [-1,1]){
      strut(b,[s*.97,-.52,-1.33],[s*.755,-.405,-1.47],.013,.008,paint,'#323f42',6);
      strut(b,[s*.850,-.428,-1.47],[s*.628,-.372,-1.49],.009,.009,paint,'#566265',6);
    }
    box(b,.457,y-.03,-1.052,.214,.135,.038,paint,'#29393c');
    for(let j=0;j<5;j++){
      const xx=.379+.038*j;face(xx,y-.004,.023,.007,z,j===4?'#c6a16e':'#809489');
      face(xx,y-.035,.019,.028,z,'#3d4b4d');
      line(b,xx-.004,y-.041,xx+.004,y-.027,.005,z+.002,'#a8b6ad');
    }
  }
  for(const [x,ww] of isAir?[[cx,.245],[.170,.19],[-.39,.16]]:[[cx,.235],[.236,.12],[-.236,.12]]){
    box(b,x,y-.028,-1.052,ww+.026,.170,.044,paint,'#1b2d32');face(x,y-.028,ww,.145,z,'#223b42');
  }
  // An unobtrusive stand-in for a primary flight display; fixed sky/earth and moving attitude line.
  face(cx,y+.003,.204,.064,z+.002,'#456c7a');face(cx,y-.059,.204,.058,z+.003,'#7b6145');
  for(let k=0;k<5;k++){
    const px=isAir?.143:.220,yy=y-.067+.022*k;face(px,yy,.047+.007*k,.005,z+.004,k<4?'#80b9a9':'#e4ac65');
    face(isAir?-.395:-.233,yy,.050,.004,z+.004,k%2?'#648e8c':'#9bab95');
  }
  line(b,cx-.035,y-.02,cx-.009,y-.02,.004,z+.008,'#ffe3a4');line(b,cx+.009,y-.02,cx+.035,y-.02,.004,z+.008,'#ffe3a4');
  const g=b.done(),mark=new Batch('Live roll needle');line(mark,-.063,0,.063,0,.0036,0,'#bde0d3');
  g.userData.panelCover=isAir?[1.21,.85,.223,.232]:[1.04,.85,.257,.50];
  const needle=mark.done();needle.position.set(cx,y-.029,z+.007);g.add(needle);return {g,needle,rest:needle.position.y};
}
/** Return a self-contained procedural static/dynamic airframe, not an aircraft loading or physics API. */
export function buildJetModel(id){
  if(id!=='airliner'&&id!=='fighter')throw new RangeError('Unknown jet model: '+id);
  const isAir=id==='airliner',M=materials(),p=isAir?airliner(M):demoJet(M),d=deck(M,isAir);
  let fanAngle=0,elapsed=0;
  const update=(flight={},dt=0,mode=0)=>{
    const step=clamp(norm(dt),0,.25),throttle=clamp(norm(flight.throttle),0,1);
    if(isAir){if(mode!==1&&step>0){fanAngle=(fanAngle+step*(4+throttle*49))%TAU;p.spin[0].rotation.z=fanAngle;p.spin[1].rotation.z=-fanAngle;}}
    else{elapsed=(elapsed+step)%100;const reheat=clamp(flight.afterburner===true?1:norm(flight.afterburner),0,1);
      p.exhaust.visible=reheat>.035;if(p.exhaust.visible)p.exhaust.scale.z=.38+reheat*(1.25+.070*Math.sin(33*elapsed));}
    if(mode===1){d.needle.quaternion.setFromAxisAngle(zAxis,-norm(flight.bank)*PI/180);d.needle.position.y=d.rest-clamp(norm(flight.pitchAngle),-16,16)*.0015;}
  };
  const sync=flight=>update(flight,0,1);d.g.userData.syncInstruments=sync;p.g.userData.variant=id;
  return {plane:p.g,cockpit:d.g,camera:p.camera,airflowAnchors:p.anchors,update};
}
const zAxis=new T.Vector3(0,0,1);

// Shared generic recreational cockpit for decorative airframe variants.
export function buildSportDeck(){return deck(materials(),false)}

export function buildCivilDeck(){return deck(materials(),true)}
