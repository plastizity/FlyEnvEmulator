/* MERIDIAN / civil prop fleet. Everything is tessellated locally in real metres;
 * station axes: +X starboard, +Y upwards, -Z nose. Each stationary finish is
 * batched into one indexed mesh (including windows, livery, rivet-free seams).
 * Only the one or two prop hubs and the active cockpit needle are animated. */
import * as T from './vendor/three.module.min.js';

const PI=Math.PI, TAU=2*PI;
const v3=(a)=>new T.Vector3(...a), zeros=[0,0,0], ones=[1,1,1], idQ=new T.Quaternion(), up=new T.Vector3(0,1,0);
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const lin=(a,b,f)=>a+(b-a)*f;
const vecmix=(a,b,f)=>a.map((v,i)=>lin(v,b[i],f));
const ivory='#f1ece1', silver='#b6bcb9', navy='#263e50', rubber='#242a2d', glass='#345365', green='#218775', red='#bb412e', blue='#165b72', trim='#a3aca8';
const finish=()=>({
 paint:new T.MeshStandardMaterial({name:'Aviation lacquer',vertexColors:true,roughness:.44,metalness:.075,side:T.DoubleSide}),
 panes:new T.MeshStandardMaterial({name:'Smoked civil glazing',vertexColors:true,roughness:.24,metalness:.14,side:T.DoubleSide}),
 metal:new T.MeshStandardMaterial({name:'Anodised details',vertexColors:true,roughness:.53,metalness:.29,side:T.DoubleSide}),
 lamps:new T.MeshBasicMaterial({name:'Lenses and instrument print',vertexColors:true,side:T.DoubleSide}),
});
function geom(vertices,indices,colors){
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));g.setIndex(indices);
 if(colors)g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
 g.computeVertexNormals();return g;
}
function batch(){
 const bins=new Map(),m=new T.Matrix4(),tint=new T.Color(),p=new T.Vector3(),s=new T.Vector3();
 return {
 add(g,mat,hex='#fff',xyz=zeros,scale=ones,rot=idQ){
   m.compose(p.fromArray(xyz),rot,s.fromArray(scale));g.applyMatrix4(m);
   const a=g.attributes.position,n=g.attributes.normal,k=g.attributes.color,i=g.index;
   let b=bins.get(mat);if(!b)bins.set(mat,b={p:[],n:[],c:[],i:[]});
   const j0=b.p.length/3;tint.set(hex);
   for(let j=0;j<a.count;j++){
     b.p.push(a.getX(j),a.getY(j),a.getZ(j));b.n.push(n.getX(j),n.getY(j),n.getZ(j));
     b.c.push(tint.r*(k?k.getX(j):1),tint.g*(k?k.getY(j):1),tint.b*(k?k.getZ(j):1));
   }
   if(i)for(const j of i.array)b.i.push(j0+j);else for(let j=0;j<a.count;j++)b.i.push(j0+j);
   g.dispose();
 },
 finish(name){
  const group=new T.Group();group.name=name;
  for(const [material,b] of bins){
    const g=new T.BufferGeometry();for(const [key,val] of [['position',b.p],['normal',b.n],['color',b.c]])g.setAttribute(key,new T.Float32BufferAttribute(val,3));
    g.setIndex(b.i);g.computeBoundingSphere();
    const mesh=new T.Mesh(g,material);mesh.name=material.name;group.add(mesh);
  }
  return group;
 }
 };
}
function quad(b,m,col,pts){b.add(geom(pts.flat(),[0,1,2,0,2,3]),m,col);}
function box(b,m,col,pos,dim){b.add(new T.BoxGeometry(...dim),m,col,pos);}
function egg(b,m,col,pos,r,n=14){b.add(new T.SphereGeometry(1,n,Math.max(6,n>>1)),m,col,pos,r);}
function tube(b,m,col,p0,p1,r0,r1=r0,n=8){
 const a=v3(p0),d=v3(p1).sub(a),L=d.length();if(L<1e-6)return;
 b.add(new T.CylinderGeometry(r1,r0,L,n),m,col,a.addScaledVector(d,.5).toArray(),ones,new T.Quaternion().setFromUnitVectors(up,d.divideScalar(L)));
}
function path(b,m,col,p,r,n=7){for(let i=1;i<p.length;i++)tube(b,m,col,p[i-1],p[i],r,r,n);}
function grid(b,m,col,nU,nV,xyz,flip=false,glazed=false){
 const p=[],i=[];for(let v=0;v<=nV;v++)for(let u=0;u<=nU;u++){
   p.push(...xyz(u/nU,v/nV));if(v<nV&&u<nU){const a=u+(nU+1)*v,c=a+nU+1;
     if(flip)i.push(a,c,a+1,a+1,c,c+1);else i.push(a,a+1,c,a+1,c+1,c);}
 }
 // Broad reflected sky and darker sill, baked into the curved panes. This
 // gives readable depth without a reflection map, blending, or another draw.
 let c;if(glazed){let lo=Infinity,hi=-Infinity;c=[];
   for(let j=1;j<p.length;j+=3){lo=Math.min(lo,p[j]);hi=Math.max(hi,p[j]);}
   for(let j=1;j<p.length;j+=3){const t=(p[j]-lo)/Math.max(.0001,hi-lo),a=.33+.67*t;
     c.push(a*(.80+.20*t),a*(.88+.12*t),a);}
 }
 b.add(geom(p,i,c),m,col);
}
function section(st,z){
 let l=0,r=st.length-1;while(l+1<r){const j=(l+r)>>1;if(z<=st[j][0])r=j;else l=j;}
 return vecmix(st[l],st[r],clamp((z-st[l][0])/(st[r][0]-st[l][0]),0,1));
}
// Fair an authored civil hull through its exact stations. Monotone Hermite
// slopes on width, crown and keel keep envelope extrema; truly straight
// constant sections receive no extra rows. All applied markings share these rows.
export function civilHullRows(rows,multiple=2){
 const pts=rows.map(([z,x,h,c,e])=>[z,x,c+h,c-h,e??1]),n=pts.length,ret=[];
 const slope=(i,k)=>(pts[i+1][k]-pts[i][k])/(pts[i+1][0]-pts[i][0]);
 const tangent=(i,k)=>{if(!i)return slope(0,k);if(i===n-1)return slope(n-2,k);
   const l=slope(i-1,k),r=slope(i,k);
   return l*r<=0?0:2*l*r/(l+r);};
 for(let i=0;i<n-1;i++){
   const a=pts[i],d=pts[i+1],h=d[0]-a[0],mids=a.slice(1).some((v,j)=>v!==d[j+1])?multiple:1;
   ret.push(rows[i].length===5?rows[i]:[...rows[i],1]);for(let j=1;j<mids;j++){const t=j/mids,t2=t*t,t3=t2*t,q=[lin(a[0],d[0],t)];
     for(let k=1;k<5;k++)q[k]=(2*t3-3*t2+1)*a[k]+(t3-2*t2+t)*h*tangent(i,k)+
       (-2*t3+3*t2)*d[k]+(t3-t2)*h*tangent(i+1,k);
     const [,x,top,base,e]=q;ret.push([q[0],x,(top-base)*.5,(top+base)*.5,e]);
   }
 }ret.push(rows[n-1].length===5?rows[n-1]:[...rows[n-1],1]);return ret;
}
const spow=(x,e)=>Math.sign(x)*Math.abs(x)**e;
// Skin sections [z, halfwidth, halfheight, vertical centre, superellipse exponent].
// The slightly squarer trainer cabin and round ATR tube are real shape differences.
function skin(st,side,z,a,off=0){
 const [,rx,ry,cy,ex=1]=section(st,z);return [side*(rx+off)*spow(Math.cos(a),ex),cy+(ry+off)*spow(Math.sin(a),ex),z];
}
function body(b,m,st,paint,n=32,offset=zeros,cabinCut=null){
 const p=[],i=[],cs=[],c=new T.Color();
 for(let j=0;j<st.length;j++)for(let k=0;k<n;k++){
   const [z,rx,ry,cy,ex=1]=st[j],a=TAU*k/n,x=spow(Math.cos(a),ex),y=spow(Math.sin(a),ex);
   p.push(rx*x+offset[0],cy+ry*y+offset[1],z+offset[2]);
   c.set(paint(z,x,y,j));cs.push(c.r,c.g,c.b);
   if(j+1<st.length){const l=j*n+k,r=j*n+(k+1)%n;i.push(l,r,l+n,r,r+n,l+n);}
 }
 // Very small end rings are capped, including the nose and the tail.
 for(let k=1;k<n-1;k++)i.push(0,k+1,k,(st.length-1)*n,(st.length-1)*n+k,(st.length-1)*n+k+1);
 let shell=geom(p,i,cs);
 if(cabinCut)shell=cutCabin(shell,st,paint,cabinCut,n);
 b.add(shell,m);
}
// Clip only the trainer's few exterior window openings at model construction.
// UV is the authored hull's (station, ring angle). Keep smooth original skin
// normals on fresh edge vertices rather than faceting the large curved cowling.
function cutCabin(shell,st,paint,polys,n){
 const a=shell.attributes,pos=Array.from(a.position.array),normal=Array.from(a.normal.array),color=Array.from(a.color.array),out=[],cv=new T.Color();
 const cross=(a,b,p)=>(b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0]);
 const area=q=>q.reduce((v,a,j)=>{const b=q[(j+1)%q.length];return v+a[0]*b[1]-a[1]*b[0];},0);
 const apertures=[];
 for(const side of [-1,1])for(const pp of polys){const ctr=pp.reduce((x,q)=>[x[0]+q[0]/pp.length,x[1]+q[1]/pp.length],[0,0]);
  let q=pp.map(q=>vecmix(ctr,q,.958)).map(q=>[q[0],side>0?q[1]:PI-q[1]]);if(area(q)<0)q=q.reverse();apertures.push({q,z0:Math.min(...q.map(t=>t[0])),z1:Math.max(...q.map(t=>t[0])),a0:Math.min(...q.map(t=>t[1])),a1:Math.max(...q.map(t=>t[1]))});}
 const clip=(q,A,B,keep)=>{const ex=[];for(let i=0;i<q.length;i++){const a=q[i],d=q[(i+1)%q.length],v=cross(A,B,a)*keep,w=cross(A,B,d)*keep;
   if(v>=-1e-10)ex.push(a);if((v>1e-10&&w< -1e-10)||(v< -1e-10&&w>1e-10))ex.push(vecmix(a,d,v/(v-w)));}return ex;};
 const isFace=q=>q.length>=3&&Math.abs(area(q))>1e-10;
 const vertex=(q,j,r,c)=>{const [z,th]=q,t=clamp((z-st[j][0])/(st[j+1][0]-st[j][0]),0,1),u=clamp((th*n/TAU-r),0,1);
   const f=(id,k)=>[a.normal.getX(id),a.normal.getY(id),a.normal.getZ(id)][k],
    ns=[0,1,2].map(k=>lin(lin(f(j*n+r,k),f(j*n+c,k),u),lin(f((j+1)*n+r,k),f((j+1)*n+c,k),u),t)),d=Math.hypot(...ns)||1;
   const point=skin(st,1,z,th);const i=pos.length/3;pos.push(...point);normal.push(...ns.map(x=>x/d));cv.set(paint(z,Math.cos(th),Math.sin(th)));color.push(cv.r,cv.g,cv.b);return i;};
 const ix=shell.index.array;
 for(let j=0;j<st.length-1;j++)for(let r=0;r<n;r++){
   const zl=st[j][0],zr=st[j+1][0],al=r*TAU/n,ar=(r+1)*TAU/n,ci=(r+1)%n,
    active=apertures.filter(w=>w.z0<zr&&w.z1>zl&&w.a0<ar&&w.a1>al);
   const k=(j*n+r)*6;if(!active.length){for(let t=0;t<6;t++)out.push(ix[k+t]);continue;}
   let cells=[[[zl,al],[zl,ar],[zr,ar],[zr,al]]];
   for(const w of active){const next=[];for(const cell of cells){let inside=cell;const ext=[];
     for(let v=0;v<w.q.length&&isFace(inside);v++){const A=w.q[v],B=w.q[(v+1)%w.q.length],outside=clip(inside,A,B,-1);if(isFace(outside))ext.push(outside);inside=clip(inside,A,B,1);}
     next.push(...(isFace(inside)?ext:[cell]));}cells=next;}
   for(const cell of cells){const v=cell.map(q=>vertex(q,j,r,ci));for(let k=1;k+1<v.length;k++)out.push(v[0],v[k],v[k+1]);}
 }
 for(let k=(st.length-1)*n*6;k<ix.length;k++)out.push(ix[k]);
 const g=new T.BufferGeometry();for(const [attr,values] of [['position',pos],['normal',normal],['color',color]])g.setAttribute(attr,new T.Float32BufferAttribute(values,3));g.setIndex(out);shell.dispose();return g;
}
function ribbon(b,m,st,side,z0,z1,fn,width,paint,lift){
 grid(b,m,paint,88,1,(u,v)=>{const z=lin(z0,z1,u);return skin(st,side,z,fn(z)+(v-.5)*width,lift);},side>0);
}
function pane(b,m,st,side,poly,paint,lift,glazed=false){
 const fn=(u,v)=>{const a=vecmix(vecmix(poly[0],poly[1],u),vecmix(poly[3],poly[2],u),v);return skin(st,side,a[0],a[1],lift);};
 // Winding is corrected by lamp-exterior sidedness; conforms to curved glass.
 grid(b,m,paint,6,5,fn,side>0,glazed);
}
function glazing(b,f,st,side,corners,shade=glass,open=false){
 const center=corners.reduce((a,k)=>[a[0]+k[0]/4,a[1]+k[1]/4],[0,0]);
 if(!open)pane(b,f.paint,st,side,corners,'#263943',.017);
 pane(b,f.panes,st,side,corners.map(q=>vecmix(center,q,open?.965:.948)),shade,open?.015:.030,!open);
 // A dished gasket, not a painted outline; highlight on the upper reveal
 // shifts with the key light, while the centre stays dark and glassy.
 for(let j=0;j<4;j++){const a=corners[j],d=corners[(j+1)%4];
   grid(b,f.metal,open?'#76817d':'#778886',4,2,(u,v)=>{const q=vecmix(center,vecmix(a,d,u),lin(1.003,.941,v));
     return skin(st,side,q[0],q[1],.027+.012*Math.sin(v*PI*.65));},side>0);}
}
function window(b,m,st,side,z,a,w,h,paint,off,glazed=false){
 // Flat fan chords would sink into the cylinder. Rounded-rectangle strip grid
 // samples the skin analytically across the pane; frame is a larger copy.
 // The airliner tube is straight along a cabin pane; curvature and rounded
 // corners are transverse. Retain eight transverse rows, drop redundant columns.
 grid(b,m,paint,2,7,(u,v)=>{const y=2*v-1,rad=.36,yy=Math.abs(y);
  const wscale=yy<1-rad?1:(1-rad)+rad*Math.sqrt(Math.max(0,1-((yy-1+rad)/rad)**2));
  return skin(st,side,z+(2*u-1)*w*wscale,a+y*h,off);
 },side>0,glazed);
}
// Wing sections [halfspan, beam height, leading Z, trailing Z, thickness ratio].
// Cambered chord profiles have an actual pressure side and a continuous smooth
// leading edge; small gaps, tips and leading-edge protection use vertex colour.
function foilAt(st,side,s,u,top,vert=false,off=0){
 const [r,h,z0,z1,t]=section(st,s),ch=z1-z0;
 const yt=5*t*ch*(.2969*Math.sqrt(u)-.126*u-.3516*u*u+.2843*u**3-.1036*u**4),
       displacement=top*(yt+off)+(vert?0:.014)*ch*4*u*(1-u);
 return vert?[h+side*displacement,r,z0+u*ch]:[side*r,h+displacement,z0+u*ch];
}
function foil(b,m,st,side,col,vert=false){
 const p=[],i=[],cs=[],n=36,c=new T.Color();
 for(let j=0;j<st.length;j++)for(let k=0;k<n;k++){
   const u=.5*(1-Math.cos(TAU*k/n)),t=k<=n/2?1:-1;p.push(...foilAt(st,side,st[j][0],u,t,vert));c.set(col(j,u,t));cs.push(c.r,c.g,c.b);
   if(j+1<st.length){const a=j*n+k,r=j*n+(k+1)%n;const flip=vert?side>0:side<0;
     if(!flip)i.push(a,r,a+n,r,r+n,a+n);else i.push(a,a+n,r,r,a+n,r+n);}
 }
 const base=(st.length-1)*n,reverse=vert?side>0:side<0;for(let k=1;k<n-1;k++){
  if(reverse)i.push(base,base+k+1,base+k);else i.push(base,base+k,base+k+1);}b.add(geom(p,i,cs),m);
}
function seam(b,m,col,st,side,a,d,c0,c1,vert=false){
 grid(b,m,col,10,1,(u,v)=>foilAt(st,side,lin(a,d,u),lin(c0,c1,v),1,vert,.008),side>0);
}
// Swept wing bands conform to the same cambered sections as the skin.
function wingBand(b,m,st,s,a,z,lead,trail,col){
 grid(b,m,col,5,10,(u,v)=>foilAt(st,s,lin(a(v),z(v),u),lin(lead,trail,v),1,false,.009),s>0);
}
function streamlinedBrace(b,f,s){
 // Clean oval section, with broader root shoes instead of a round pipe through
 // the wing. Only one shared batch; no real-world airframe engineering data.
 const a=[s*.487,-.382,-1.96],d=[s*2.57,.861,-1.12],p=[],i=[],n=10,
   k=Math.hypot(d[0]-a[0],d[1]-a[1]),nx=-(d[1]-a[1])/k,ny=(d[0]-a[0])/k;
 for(const [j,[t,w,c]] of [[0,.055,.127],[.055,.040,.101],[.47,.033,.088],[.928,.028,.069],[1,.048,.102]].entries()){
   const q=vecmix(a,d,t);
   for(let h=0;h<n;h++){const a2=h*TAU/n,v=Math.cos(a2)*w;
     p.push(q[0]+nx*v,q[1]+ny*v,q[2]+c*Math.sin(a2));
     if(j<4){const l=j*n+h,r=j*n+(h+1)%n;i.push(l,l+n,r,r,l+n,r+n);}}
 }b.add(geom(p,i),f.paint,ivory);
}
// V11: independent civilian form studies. Dimensions below control the artwork,
// not the simulation. C172S datum is the rounded spinner, about z=-3.91;
// manufacturer's written total length/span/height/wheelbase take precedence
// over slight page distortion in the published orthographic illustration.
// Station coordinates in display metres. Crown, keel and half breadth
// are independent so the roof can follow the centre wing without lifting the floor.
const trainerHull=[
 // z, half width, crown, keel, corner exponent
 [-3.57,.11,.105,-.16,.84],[-3.50,.32,.22,-.29,.63],[-3.37,.447,.29,-.39,.56],
 [-3.12,.486,.322,-.442,.55],[-2.78,.503,.34,-.476,.54],[-2.51,.507,.346,-.482,.56],
 [-2.39,.519,.446,-.482,.58],[-2.22,.531,.61,-.483,.57],[-1.99,.553,.773,-.486,.51],
 [-1.77,.564,.81,-.49,.47],[-1.52,.57,.83,-.49,.47],[-.93,.563,.823,-.486,.47],
 [-.59,.549,.80,-.471,.51],[-.25,.512,.756,-.447,.54],[.08,.471,.55,-.417,.58],
 [.36,.43,.394,-.391,.64],[.67,.398,.342,-.358,.68],[1.15,.354,.326,-.306,.71],
 [1.9,.286,.306,-.221,.74],[2.62,.218,.286,-.135,.76],[3.16,.167,.267,-.071,.79],
 [3.54,.132,.251,-.026,.83],[3.81,.09,.229,.032,.91],[3.94,.014,.158,.126,1]];
const trbody=civilHullRows(trainerHull.map(([z,w,c,k,e])=>[z,w,(c-k)/2,(c+k)/2,e]),3);
// Continuous top across the cabin. Each half shares the centreline ring.
const trwing=[[0,.798,-1.936,-.26,.129],[.63,.798,-1.936,-.26,.129],[1.48,.82,-1.925,-.255,.128],
 [2.48,.846,-1.925,-.255,.126],[2.75,.853,-1.919,-.277,.121],[3.4,.87,-1.885,-.365,.115],
 [4.15,.89,-1.844,-.47,.109],[4.7,.905,-1.815,-.545,.105],[5.28,.921,-1.783,-.625,.101],
 [5.39,.924,-1.777,-.64,.096],[5.46,.916,-1.732,-.652,.082],[5.486,.90,-1.638,-.684,.058]];
const trtail=[[0,.121,2.58,3.94,.112],[.43,.122,2.66,3.88,.107],[.86,.124,2.758,3.812,.098],
 [1.33,.125,2.855,3.745,.092],[1.61,.124,2.918,3.702,.086],[1.70,.122,2.941,3.68,.072],[1.725,.12,2.995,3.632,.053]];
const trfin=[[.105,0,.76,3.73,.10],[.29,0,1.18,3.815,.09],[.404,0,2.59,3.86,.09],
 [.52,0,2.82,3.92,.092],[1.01,0,3.255,4.126,.085],[1.35,0,3.56,4.282,.077],
 [1.45,0,3.658,4.38,.07],[1.48,0,3.73,4.37,.055]];

// ATR 72-600: the upper crown and near-flat passenger floor transition to
// a low nose and an early-rising rear keel, rather than a trainer-like waist.
const tbbody=civilHullRows([
 [-13.56,.070,.080,-.358,.96],[-13.39,.439,.346,-.340,.95],[-13.05,.778,.603,-.296,.90],
 [-12.58,1.031,.793,-.230,.88],[-12.24,1.145,.906,-.139,.84],[-11.95,1.242,1.152,.023,.80],
 [-11.58,1.318,1.371,.130,.80],[-11.15,1.384,1.499,.153,.86],[-10.44,1.422,1.545,.131,.92],
 [-9.23,1.435,1.546,.101,.92],[-5.1,1.436,1.544,.096,.91],[3.85,1.436,1.544,.096,.91],
 [6.06,1.432,1.522,.107,.93],[7.38,1.381,1.455,.188,.94],[8.64,1.278,1.293,.313,.96],
 [9.94,1.092,1.069,.491,.97],[11.19,.839,.798,.703,.97],[12.18,.561,.546,.924,.99],
 [13.05,.311,.344,1.069,1],[13.42,.164,.182,1.129,1],[13.606,.046,.056,1.149,1]],2);
// The published 61 m² planform leaves only about 2.3 m of chord at
// mid-semispan. The former outer panels had nearly twice that chord.
const tbwing=[[.37,1.379,-2.587,.166,.163],[1.47,1.395,-2.577,.156,.159],[2.47,1.416,-2.566,.147,.155],
 [4.06,1.445,-2.555,.102,.150],[5.21,1.462,-2.54,.074,.148],[6.63,1.478,-2.463,.024,.143],
 [8.22,1.516,-2.353,-.110,.138],[9.96,1.551,-2.229,-.142,.127],[11.68,1.586,-2.107,-.208,.117],
 [12.72,1.604,-2.024,-.252,.113],[13.25,1.601,-1.987,-.284,.107],[13.48,1.567,-1.930,-.330,.084]];
const tbfin=[[1.07,0,4.39,11.95,.143],[1.55,0,6.12,12.08,.151],[2.03,0,7.39,12.26,.14],
 [2.61,0,8.40,12.49,.134],[3.22,0,8.92,12.72,.127],[4.49,0,9.89,13.08,.109],
 [5.36,0,10.54,13.32,.094],[5.72,0,10.92,13.46,.078],[5.80,0,11.10,13.50,.062]];
const tbtail=[[.07,5.00,11.03,13.33,.113],[.52,5.011,11.14,13.32,.108],[1.42,5.045,11.31,13.29,.10],
 [2.44,5.078,11.49,13.23,.09],[3.12,5.10,11.62,13.20,.081],[3.49,5.10,11.69,13.17,.068],[3.63,5.07,11.78,13.10,.048]];
function ring(b,m,col,x,y,z,r0,r1){tube(b,m,col,[x,y,z-.018],[x,y,z+.018],r0,r1,20);}
function civilWheel(b,f,x,y,z,r,w){
 // Rounded tread shoulder, recessed brushed hub and a bead catch different
 // highlights on close passes. Shared axis/envelope with the original wheel.
 r=Math.fround(r); // match the old Float32 tyre radius at the contact extremum
 const turn=(st,mat,col,n)=>{const p=[],ix=[];
   for(let j=0;j<st.length;j++){const [xx,rr]=st[j];for(let k=0;k<n;k++){
    const a=k*TAU/n;p.push(x+xx*w,y+rr*r*Math.cos(a),z+rr*r*Math.sin(a));
    if(j+1<st.length){const l=j*n+k,d=j*n+(k+1)%n;ix.push(l,d,l+n,d,d+n,l+n);}}}
   b.add(geom(p,ix),mat,col);};
 turn([[-1,.49],[-1,.65],[-.90,.85],[-.63,.960],[0,1],[.63,.960],[.90,.85],[1,.65],[1,.49]],f.paint,'#303536',32);
 for(const s of [-1,1]){
   turn([[s*.86,.05],[s*.89,.28],[s*.95,.43],[s*1.01,.49],[s*.98,.53]],f.metal,'#b8bbae',32);
   for(let j=0;j<5;j++){const a=j*TAU/5,vv=.316*r;
     const yy=y+vv*Math.cos(a),zz=z+vv*Math.sin(a);tube(b,f.metal,'#66706b',[x+s*w*.98,yy,zz],[x+s*w*1.01,yy,zz],.032*r,.028*r,6);}
 }
}
function wingCap(b,f,st,s,x,ch,r){
 const p=foilAt(st,s,x,ch,1,false,.009);
 const y=p[1],xx=p[0],z=p[2];
 tube(b,f.metal,'#7c8983',[xx,y+.003,z],[xx,y+.009,z],r,r*.94,28);
 tube(b,f.paint,'#aaa79a',[xx,y+.010,z],[xx,y+.013,z],r*.72,r*.70,24);
 box(b,f.metal,'#68756f',[xx,y+.017,z],[r*.98,.007,r*.18]);
}
function nav(b,f,side,p,scale=1){
 egg(b,f.metal,'#738480',p,[.067*scale,.054*scale,.155*scale],10);
 egg(b,f.lamps,side<0?'#ff6a4d':'#45e3a8',[p[0]+side*.032*scale,p[1]+.012*scale,p[2]-.020*scale],[.051*scale,.046*scale,.131*scale],10);
}
// All six blades (or two for the trainer), safety tips and spinner are one
// moving draw call, not six full meshes. Blade pitch, sweep and taper are explicit.
function propeller(id,count,radius,xyz){
 const b=batch(),mat=new T.MeshStandardMaterial({name:'Propeller blade and cone',vertexColors:true,roughness:.42,metalness:.20,side:T.DoubleSide});
 const blade=[[.12,.060,0,33],[.24,.102,.015,35],[.44,.117,.032,29],[.65,.104,.050,23],[.82,.077,.073,17],[.941,.056,.10,12],[.977,.044,.103,10],[1,.018,.104,10]];
 const crossCount=count===2?16:10;
 for(let k=0;k<count;k++){
  const theta=TAU*k/count,ss=Math.sin(theta),cc=Math.cos(theta),p=[],i=[],cs=[],c=new T.Color();
  for(let j=0;j<blade.length;j++){const [r,w,sweep,pitch]=blade[j],a=pitch*PI/180;
    for(let q=0;q<crossCount;q++){const ang=TAU*q/crossCount,ww=Math.cos(ang)*w,depth=Math.sin(ang)*(.016*(1-r)+.005);
     const bent=count===2?sweep*.50:sweep;
     const dx=ww*Math.cos(a)+bent,dy=r,dz=ww*Math.sin(a)+depth;
     p.push(radius*(dx*cc-dy*ss),radius*(dx*ss+dy*cc),radius*dz);
     c.set(j>=6?(count===2?'#f5c667':'#eeeadd'):(count===6&&j===5?'#8b9a9a':'#222d30'));cs.push(c.r,c.g,c.b);
     if(j+1<blade.length){const l=j*crossCount+q,rr=j*crossCount+(q+1)%crossCount;i.push(l,l+crossCount,rr,rr,l+crossCount,rr+crossCount);}
    }
  }b.add(geom(p,i,cs),mat);
 }
 const rr=radius*(count===2?.175:.19),L=radius*(count===2?.26:.39);
 body(b,mat,civilHullRows([[-L,.009,.009,0],[-L*.83,rr*.48,rr*.48,0],[-L*.59,rr*.76,rr*.76,0],[-L*.29,rr*.922,rr*.922,0],[.04*radius,rr,rr,0],[.10*radius,rr*.96,rr*.96,0]]),
   z=>z>=.04*radius?'#818a87':count===2?'#d0d3ca':'#bbc6c4',count===2?48:32);
 const g=b.finish(id);g.position.fromArray(xyz);g.userData.propeller=true;return g;
}
// Original hand-lettered registration and civil wordmark. Stroke rectangles lie
// on the compound skin, so no fonts, bitmap decals, alpha sorting or extra draw.
export function civicLetters(b,project,col,text){const glyph={
 'M':[[0,0,0,1],[0,1,.50,.33],[.5,.33,1,1],[1,1,1,0]],'E':[[0,0,0,1],[0,1,1,1],[0,.5,.83,.5],[0,0,1,0]],
 'R':[[0,0,0,1],[0,1,.72,1],[.72,1,1,.82],[1,.82,1,.62],[1,.62,.74,.5],[.74,.5,0,.5],[.42,.5,1,0]],
 'I':[[.5,0,.5,1]],'D':[[0,0,0,1],[0,1,.56,1],[.56,1,.95,.74],[.95,.74,.95,.26],[.95,.26,.56,0],[.56,0,0,0]],
 'A':[[0,0,.45,1],[.45,1,.56,1],[.56,1,1,0],[.2,.39,.8,.39]],'N':[[0,0,0,1],[0,1,1,0],[1,0,1,1]],
 '0':[[.21,0,0,.2],[0,.2,0,.82],[0,.82,.20,1],[.2,1,.80,1],[.8,1,1,.82],[1,.82,1,.20],[1,.20,.8,0],[.8,0,.21,0]],
 '1':[[.22,.79,.54,1],[.54,1,.54,0]],'-':[[.2,.46,.80,.46]]};
 const spacing=1.52,scale=1/Math.max(1,spacing*(text.length-1)+1);
 for(let i=0;i<text.length;i++)for(const [x,y,X,Y] of glyph[text[i]]||[]){const dx=X-x,dy=Y-y,l=Math.hypot(dx,dy),w=.079,ex=-dy*w/l,ey=dx*w/l;
  b([project((i*spacing+x+ex)*scale,y+ey),project((i*spacing+X+ex)*scale,Y+ey),project((i*spacing+X-ex)*scale,Y-ey),project((i*spacing+x-ex)*scale,y-ey)],col);}
}
function propLetter(b,f,st,side,z0,z1,a0,a1,col,txt){
 civicLetters((p,c)=>quad(b,f.paint,c,p),(u,v)=>skin(st,side,lin(z0,z1,side>0?1-u:u),lin(a0,a1,v),.035),col,txt);
}
const trainerPanes=[
 [[-2.481,1.506],[-2.499,.44],[-2.07,.470],[-1.741,1.506]],
 [[-2.074,.885],[-2.116,.048],[-1.106,.048],[-1.058,.869]],
 [[-.982,.849],[-1.012,.071],[-.311,.093],[-.365,.722]],
 [[-.281,.939],[-.238,.304],[.312,.286],[.219,.687]]];
function trainer(f){
 const b=batch();f.panes.transparent=true;f.panes.opacity=.34;f.panes.depthWrite=false;f.panes.forceSinglePass=true;f.panes.roughness=.18;f.panes.metalness=.045;
 body(b,f.paint,trbody,(z,x,y)=>y<-.46?'#c6c5bc':'#ebe9df',64,zeros,trainerPanes);
 // A real hollow window line: the far window, leather headrests, slim posts
 // and parcel shelf remain visible behind the one-pass laminated glazing.
 for(const s of [-1,1])for(const [z,co] of [[-1.10,'#695e4e'],[-.43,'#58605b']]){
  egg(b,f.paint,co,[s*.253,.162,z],[.190,.210,.130],12);
  egg(b,f.paint,co,[s*.253,.402,z+.025],[.105,.085,.065],12);
 }
 box(b,f.paint,'#454a44',[0,.103,-.139],[.78,.052,.23]);box(b,f.paint,'#383e3d',[0,.075,-2.06],[.84,.16,.25]);

 for(const side of [-1,1]){
  const l=z=>-.31+.64*clamp((z-1.38)/2.82,0,1)**1.63;
  ribbon(b,f.paint,trbody,side,-3.34,3.83,l,.148,'#783f34',.018);
  ribbon(b,f.paint,trbody,side,-3.26,3.83,z=>l(z)-.124,.035,'#4a5353',.021);
  for(const [i,poly] of trainerPanes.entries())glazing(b,f,trbody,side,poly,i?'#79949a':'#9dadae',true);
  propLetter(b,f,trbody,side,1.19,2.83,.02,.57,'#344750','MR-11');
  // Wrap the door reveals around the barrel, including the turn under the sill.
  cabinJoint(b,f,trbody,side,[[-2.13,.11],[-2.069,-.682],[-1.974,-.798],[-1.14,-.782],[-1.046,-.620],[-1.043,.042],[-1.067,.862]],.018);
  path(b,f.metal,silver,[skin(trbody,side,-1.564,-.012,.040),skin(trbody,side,-1.361,-.012,.040)],.021);
  for(let j=0;j<4;j++){const zz=-2.83+.115*j;pane(b,f.metal,trbody,side,[[zz-.03,-.274],[zz+.012,-.285],[zz+.073,-.079],[zz+.032,-.067]],'#475354',.027);}
  foil(b,f.paint,trwing,side,(j,u,y)=>j>=10?'#8f4937':u<.013?'#adb8b5':y>0?'#e3e2d8':'#c1c0b8');
  seam(b,f.paint,'#8e968d',trwing,side,.89,3.48,.741,.752);
  seam(b,f.paint,'#859189',trwing,side,3.55,5.29,.737,.751);
  wingCap(b,f,trwing,side,1.09,.33,.072);
  wingBand(b,f.paint,trwing,side,v=>5.05+.23*v,v=>5.42+.018*v,.042,.94,'#864837');
  wingBand(b,f.paint,trwing,side,v=>4.99+.29*v,v=>5.025+.29*v,.042,.94,'#ac946f');
  wingBand(b,f.paint,trwing,side,v=>.74+.04*v,v=>.97+.041*v,.39,.885,'#657071');
  // Hinge divide and chordwise stiffeners on the corrugated flap.
  grid(b,f.metal,'#697570',1,4,(u,v)=>foilAt(trwing,side,3.51+.017*u,.744+.246*v,1,false,.011),side>0);
  for(let j=0;j<13;j++){
   const x=1.037+j*.19;
   grid(b,f.paint,'#d7d6c9',2,3,(u,v)=>foilAt(trwing,side,x+u*.023,.775+.189*v,1,false,.004+.012*Math.sin(PI*u)),side>0);
  }
  box(b,f.metal,'#899391',[side*.783,-.557,-1.368],[.272,.035,.218]);
  box(b,f.paint,'#485053',[side*.792,-.537,-1.368],[.235,.013,.187]);
  // Fixed wing strut, V-section spring main gear and faired fixed wheels.
  streamlinedBrace(b,f,side);
  tube(b,f.metal,trim,[side*.461,-.390,-1.46],[side*.559,-.392,-1.449],.064,.060,10);
  // A leaf-shaped, raked fixed undercarriage silhouette. The former V pair
  // read like scaffolding in side view; one broad sprung leg enters the fairing.
  const spring=[[.46,-.385,-1.463,.092],[.64,-.469,-1.416,.098],[.91,-.628,-1.303,.086],[1.19,-.823,-1.136,.067],[1.263,-.906,-1.085,.054]],row=[];
  for(const [xx,yy,zz,hh] of spring)row.push(Array.from({length:10},(_,k)=>{const a=k*TAU/10;
   return [side*(xx+.025*Math.cos(a)),yy+.019*Math.cos(a),zz+hh*Math.sin(a)];}));
  const pi=[];for(let j=0;j+1<row.length;j++)for(let k=0;k<10;k++){const l=j*10+k,r=j*10+(k+1)%10;pi.push(l,l+10,r,r,l+10,r+10);}
  b.add(geom(row.flat(2),pi),f.metal,'#9ba6a3');
  const wx=side*1.27,wz=-1.085;
  civilWheel(b,f,wx,-.98,wz,.240,.085);
  body(b,f.paint,[[-.34,.031,.061,.012],[-.25,.106,.128,.029],[-.10,.140,.169,.044],[.085,.140,.177,.058],[.26,.106,.145,.080],[.39,.052,.090,.096],[.46,.008,.020,.108]],(z,x,y)=>y<-.28?'#b7b9ae':'#e2dfd3',22,[wx,-.888,wz]);
  egg(b,f.paint,'#853e32',[wx+side*.136,-.850,wz+.014],[.009,.012,.136],10);
  nav(b,f,side,[side*5.44,.918,-1.417],.78);
  foil(b,f.paint,trtail,side,(j,u,y)=>j>=5?red:y>0?ivory:'#c8c6b8');
  seam(b,f.paint,'#9ba095',trtail,side,.31,1.63,.716,.73);
  grid(b,f.paint,red,12,2,(u,v)=>foilAt(trfin,side,lin(.50,1.422,u),lin(.40+.13*u,.67+.13*u,v),1,true,.023),side<0);
 }
 // Twin recessed landing lamps in the port leading edge and a swept probe.
 const [xw,yw,zw]=foilAt(trwing,-1,3.992,0,1);
 egg(b,f.metal,'#35424a',[xw,yw,zw+.021],[.194,.056,.047],12);
 for(const dx of [-.081,.081])egg(b,f.lamps,'#fff4cd',[xw+dx,yw,zw-.012],[.051,.039,.025],8);
 const pitot=foilAt(trwing,-1,3.31,.18,-1);
 const elbow=[pitot[0],pitot[1]-.136,pitot[2]-.116];
 tube(b,f.metal,trim,pitot,elbow,.023,.018);
 tube(b,f.metal,silver,elbow,[elbow[0],elbow[1],elbow[2]-.25],.015,.011);
 egg(b,f.lamps,'#e24331',[0,1.501,4.221],[.042,.051,.061],10);
 foil(b,f.paint,trfin,1,(j,u)=>j>=6?red:u>.83?'#d5d1bf':ivory,true);
 seam(b,f.paint,'#8c9489',trfin,1,.55,1.467,.785,.802,true);seam(b,f.paint,'#8c9489',trfin,-1,.55,1.467,.785,.802,true);
 // Small intake mouths are set into the flat-front engine cowl on both sides.
 for(const s of [-1,1]){
  const grille=(u,v)=>{const a=u*TAU,co=Math.cos(a);
   const xx=.268+.133*co*(1-.16*Math.sin(a))*v,yy=.046+.066*Math.sin(a)*v;
   // Conform the inset colour and rolled perimeter to the actual cowling;
   // a flat insert would vanish behind its curved shoulder in quarter view.
   let lo=trbody[0][0],hi=-3.12;for(let k=0;k<14;k++){const z=(lo+hi)*.5,[,rx,ry,cy,e]=section(trbody,z);
    if(Math.abs(xx/rx)**(2/e)+Math.abs((yy-cy)/ry)**(2/e)>1)lo=z;else hi=z;}
   return [s*xx,yy,(lo+hi)*.5-.004-.009*Math.exp(-((v-.95)**2)/.005)];};
  grid(b,f.paint,'#353c3b',23,2,(u,v)=>grille(u,.04+.89*v),s<0);
  grid(b,f.metal,'#9eaaa3',23,2,(u,v)=>grille(u,.91+.12*v),s<0);
 }
 tube(b,f.metal,trim,[0,-.345,-2.66],[0,-.950,-2.73],.051,.041);
 civilWheel(b,f,0,-1.040,-2.735,.180,.064);
 egg(b,f.paint,ivory,[0,-.952,-2.724],[.122,.149,.290],18);
 tube(b,f.metal,'#706d62',[-.31,-.39,-2.85],[-.342,-.577,-2.77],.056,.048);
 tube(b,f.metal,'#696f70',[.032,.675,-.39],[.032,.932,-.205],.018,.007);
 const plane=b.finish('L-11 / high-wing two-blade civil trainer');
 // The real window cut-outs share their perimeter with clipped patches.
 for(const m of plane.children)if(m.material===f.paint||m.material===f.panes)m.geometry.userData.preserveLODBoundaries=true;
 const props=[propeller('Trainer / two-blade propeller',2,.969,[0,-.020,-3.663])];props[0].rotation.z=.43;plane.add(...props);
 return {plane,props,camera:{seat:[-.255,.715,-1.07],chase:[.67,3.08,11.86],look:[0,.24,-4.42],orbitDistance:16.2},
  airflowAnchors:{tip:foilAt(trwing,1,5.45,.98,1),innerTip:foilAt(trwing,1,5.11,.98,1),overWing:foilAt(trwing,1,2.61,.43,1),nose:[.454,.216,-2.82]}};
}
function cabinJoint(b,f,st,s,polygon,w){
 for(let j=1;j<polygon.length;j++){
  const [z,a]=polygon[j-1],[zz,aa]=polygon[j],dx=zz-z,da=aa-a,len=Math.hypot(dx,da);
  grid(b,f.metal,'#798886',2,Math.max(2,Math.ceil(len*10)),(u,v)=>{
   const d=(u-.5)*w/len;
   return skin(st,s,z+v*dx-d*da,a+v*da+d*dx,.032+.006*Math.sin(u*PI));
  },s<0);
 }
}
function regional(f){
 const b=batch();body(b,f.paint,tbbody,(z,x,y)=>y<-.49?'#8d9f9c':y<-.29?'#b7c2bc':'#eaeae0',52);
 const engineX=4.05,engineZ=-2.19,engineY=.833,props=[];
 for(const s of [-1,1]){
  const line=z=>-.282+.54*Math.pow(clamp((z-4.35)/8.82,0,1),1.40);
  ribbon(b,f.paint,tbbody,s,-13.11,13.29,line,.151,blue,.021);
  ribbon(b,f.paint,tbbody,s,-13.0,13.25,z=>line(z)+.121,.066,green,.027);
  // One continuous windscreen across both sides of the nose. Shared edge
  // stations keep mullions aligned instead of three floating blue wedges.
  const low=[[-12.11,1.55],[-11.93,.58],[-11.37,.282],[-10.73,.236]],
   roof=[[-11.56,1.55],[-11.43,.827],[-11.06,.686],[-10.71,.595]];
  for(let j=0;j<3;j++){const poly=[low[j],low[j+1],roof[j+1],roof[j]];glazing(b,f,tbbody,s,poly,['#54717a','#435f68','#3b555f'][j]);}
  propLetter(b,f,tbbody,s,-9.36,-5.14,.574,.844,'#37545a','MERIDIAN');
  // Regional cabins use pairs of rounded panes with dark rubber reveals; their
  // uniform rhythm is interrupted by the front and rear exits, not texture dots.
  for(let j=0;j<24;j++){
   const z=-8.917+j*.6825;if((j===10&&s>0)||j===23)continue;
   window(b,f.paint,tbbody,s,z,.26,.223,.172,'#b3bcb8',.018);
   const h=.145;window(b,f.panes,tbbody,s,z,.26,.185,h,j%5===0?'#52666c':'#314e58',.028,true);
   if(j===3||j===12||j===18){const shade=.32+(j%3)*.09;grid(b,f.paint,'#a9afa7',2,3,(u,v)=>{
    const yy=lin(shade,.93,v);return skin(tbbody,s,z+(2*u-1)*.172*(1-.15*yy**3),.26+h*yy,.035);},s>0);}
  }
  for(const zz of [-9.84,7.90]){
   const shape=[[-.46,.70],[-.38,.754],[.38,.754],[.47,.64],[.49,-.73],[.39,-.84],[-.365,-.84],[-.47,-.72],[-.46,.70]]
    .map(([z,a])=>[zz+z,a]);
   cabinJoint(b,f,tbbody,s,shape,.026);
   window(b,f.paint,tbbody,s,zz,.273,.167,.152,'#909e9a',.023);
   window(b,f.panes,tbbody,s,zz,.273,.128,.116,'#4b6972',.040,true);
   path(b,f.metal,'#738887',[skin(tbbody,s,zz+.21,-.040,.038),skin(tbbody,s,zz+.35,-.04,.038)],.023);
  }
  foil(b,f.paint,tbwing,s,(j,u,face)=>j>=11?'#548580':u<.048?'#444f52':face>0?'#dbe0d6':'#bec8c3');
  wingBand(b,f.paint,tbwing,s,v=>12.66+.24*v,v=>13.40+.025*v,.046,.935,'#4b7776');
  wingBand(b,f.paint,tbwing,s,v=>12.55+.24*v,v=>12.61+.24*v,.046,.935,'#9eb5a6');
  wingBand(b,f.paint,tbwing,s,v=>1.69+.18*v,v=>2.05+.19*v,.32,.88,'#919e99');
  for(const [a,z,fraction] of [[1.51,4.76,.69],[4.88,8.94,.714],[9.03,13.05,.752]]){
   seam(b,f.metal,'#8a9591',tbwing,s,a,z,fraction,fraction+.010);
  }
  // The rubber leading-edge boot wraps around the nose of each wing.
  for(const t of [-1,1])grid(b,f.paint,'#39474b',16,5,(u,v)=>
   foilAt(tbwing,s,lin(4.79,13.23,u),.084*v*v,t,false,.011),s*t>0);
  for(const x of [6.42,8.38,9.01,11.44])grid(b,f.paint,'#839293',1,5,(u,v)=>
   foilAt(tbwing,s,x+.024*u,lin(.725,.986,v),1,false,.013),s>0);
  for(const x of [6.42,8.38]){
   const anchor=foilAt(tbwing,s,x,.746,-1);
   body(b,f.paint,[[-.48,.021,.018,0],[-.29,.106,.092,-.027],[.05,.152,.121,-.039],[.71,.114,.107,-.04],[1.53,.022,.021,-.052]],()=> '#bcc8c1',14,[anchor[0],anchor[1]-.064,anchor[2]]);
  }
  nav(b,f,s,[s*13.425,1.57,-1.23],1.22);
  // Inboard nacelle: a faired cowling below the high wing with a recessed
  // annular inlet, separated spinner and aft taper. No visible landing tyres
  // on this retractable-gear airliner; main gear doors sit in body sponsons.
  const ec=civilHullRows([[-2.158,.36,.349,.07],[-2.064,.534,.683,-.018],[-1.78,.67,.796,-.066],[-1.22,.73,.807,-.049],[-.20,.75,.833,.021],[.71,.732,.91,.152],[1.55,.647,.875,.272],[2.35,.547,.809,.398],[2.91,.463,.703,.528],[3.52,.375,.568,.679],[3.89,.289,.448,.797],[4.02,.349,.36,.880]]);
  body(b,f.paint,ec,(z,x,y,j)=>j===0?'#58625f':j<=2?'#a2b0aa':y<-.39?'#798b89':'#d9dfd6',24,[s*engineX,engineY,engineZ]);
  for(const [zz,dz,col] of [[-1.52,.105,'#31716f'],[-1.39,.040,'#d9b679']])
   grid(b,f.paint,col,2,36,(u,v)=>{const a=v*TAU,z=zz+u*dz+.12*Math.sin(a),[,rx,ry,cy]=section(ec,z);
     return [s*engineX+(rx+.012)*Math.cos(a),engineY+cy+(ry+.012)*Math.sin(a),engineZ+z];},true);
  egg(b,f.metal,'#34474c',[s*engineX,engineY-.369,engineZ-2.037],[.321,.155,.086],12);
  // Exhaust slot on the outer forward shoulder; layered metal lip reads at
  // close range, nav lens and control-surface details remain subpixel far away.
  egg(b,f.metal,'#78817d',[s*(engineX+.64),engineY-.09,engineZ-.914],[.125,.157,.514],12);
  egg(b,f.metal,'#35474a',[s*(engineX+.716),engineY-.092,engineZ-.86],[.069,.106,.366],12);
  // Recess lines and three raised cooling louvers on the nacelle shoulder.
  for(const az of [.51,.615,.72])grid(b,f.metal,'#647072',5,2,(u,v)=>{
    const z=-1.08+.56*u,a=az+.066*v,h=.014+.023*Math.sin(PI*v),
     [,rx,ry,cy]=section(ec,z);
    return [s*(engineX+(rx+h)*Math.cos(a)),engineY+cy+(ry+h)*Math.sin(a),engineZ+z];
  },s>0);
  // The photo references show the two carriage blisters breaking the belly
  // below the cabin and an upswept exhaust above the wing, not a capsule
  // hanging clear of it. Both are substantial volumes in the clay profile.
  body(b,f.paint,civilHullRows([[-3.72,.06,.06,.12,.75],[-3.26,.348,.25,.04,.71],[-2.52,.565,.342,-.065,.64],[-1.15,.667,.412,-.10,.60],[.56,.688,.456,-.104,.61],[2.03,.623,.410,-.082,.65],[2.99,.451,.27,.01,.72],[3.74,.206,.122,.11,.82],[4.12,.05,.054,.170,.91]]),(z,x,y)=>y<-.05?'#506568':'#99a8a0',22,[s*1.225,-1.028,.68]);
  body(b,f.metal,[[3.70,.239,.262,.90],[3.97,.303,.285,.91],[4.158,.256,.232,.95],[4.17,.209,.164,.963]],z=>z>4.16?'#3b4546':'#7c8481',20,[s*engineX,engineY,engineZ]);
  const gearDoor=[[1.864,-1.111,-1.2],[1.890,-1.125,-.2],[1.893,-1.119,1.21],[1.868,-1.11,2.25]].map(([x,y,z])=>[s*x,y,z]);path(b,f.metal,'#9aa9a2',gearDoor,.019);
  const one=propeller(s<0?'Port / six-blade propeller':'Starboard / six-blade propeller',6,1.973,[s*engineX,engineY+.054,engineZ-2.15]);
  one.rotation.z=s<0?.32:.04;props.push(one);
  foil(b,f.paint,tbtail,s,(j,u,face)=>j>=5?green:u<.038?'#9eaba6':face>0?'#e5e7dc':'#bdc9bf');
  seam(b,f.metal,'#99a49c',tbtail,s,.74,3.50,.71,.722);
 }
 foil(b,f.paint,tbfin,1,(j,u)=>j>=4?green:blue,true);
 // Tail livery unambiguously visible from either side: two broad rising
 // ribbons converge into the top, using fin coordinates, never flat decals.
 for(const s of [-1,1]){
  grid(b,f.paint,'#eee8d4',12,2,(u,v)=>foilAt(tbfin,s,lin(1.57,5.46,u),lin(.62-.43*u,.71-.43*u,v),1,true,.022),s<0);
  grid(b,f.paint,'#87c5b5',12,2,(u,v)=>foilAt(tbfin,s,lin(1.64,5.46,u),lin(.74-.44*u,.77-.44*u,v),1,true,.024),s<0);
  seam(b,f.metal,'#809792',tbfin,s,2.16,5.42,.776,.784,true);
 }
 // Dorsal wing box, ground plane blade aerial, anticollision blisters.
 body(b,f.paint,[[-3.97,.095,.031,0],[-3.46,.87,.201,.01],[-2.71,1.35,.355,.022],[-.21,1.46,.369,.08],[1.03,1.251,.25,.091],[2.17,.35,.121,.041],[2.56,.028,.018,0]],()=> '#e6e7da',24,[0,1.42,0]);
 egg(b,f.lamps,'#df6a50',[0,1.791,.013],[.133,.062,.137],12);
 tube(b,f.metal,'#a2acaa',[.07,1.632,-6.31],[.07,1.992,-6.14],.034,.015);
 const plane=b.finish('Aster 72 / six-blade twin regional turboprop');plane.add(...props);
 return {plane,props,camera:{seat:[-.54,1.11,-11.64],chase:[2.14,9.02,34.96],look:[0,.67,-13.27],orbitDistance:42.8},
  airflowAnchors:{tip:[13.43,1.58,-.362],innerTip:[12.22,1.59,-.273],overWing:[6.26,1.540,-1.60],nose:[1.13,.57,-11.87]}};
}
function cabin(f,twin){
 const b=batch(),front=-.990,lens=-.974,white='#d3d8ca',dark='#22353b';
 const face=(x,y,ww,hh,col,z=lens)=>quad(b,f.lamps,col,[[x-ww/2,y-hh/2,z],[x+ww/2,y-hh/2,z],[x+ww/2,y+hh/2,z],[x-ww/2,y+hh/2,z]]);
 const stroke=(x,y,x2,y2,w,col,z=lens+.003)=>{const dx=x2-x,dy=y2-y,L=Math.hypot(dx,dy)||1,nx=-dy*w/(2*L),ny=dx*w/(2*L);quad(b,f.lamps,col,[[x+nx,y+ny,z],[x2+nx,y2+ny,z],[x2-nx,y2-ny,z],[x-nx,y-ny,z]]);};
 const disc=(x,y,r,col,z)=>{const p=[x,y,z],idx=[];for(let j=0;j<28;j++){const a=TAU*j/28;p.push(x+r*Math.cos(a),y+r*Math.sin(a),z);idx.push(0,1+j,1+(j+1)%28);}b.add(geom(p,idx),f.lamps,col);};
 const top=twin?-.321:-.356,sl=twin?.059:.071;
 const c=[[-1.25,top-sl*2,-1.25],[-.81,top-sl*.91,-1.11],[-.42,top-.004,-1.057],[.45,top-.004,-1.057],[.91,top-sl*1.33,-1.11],[1.22,top-sl*2.6,-1.25]];
 for(let j=1;j<c.length;j++){
   const a=c[j-1],d=c[j],shell=twin?'#323e40':'#525044';quad(b,f.paint,shell,[a,d,[d[0],-.88,d[2]],[a[0],-.88,a[2]]]);
   quad(b,f.paint,twin?'#293335':'#404034',[a,d,[d[0]*.97,d[1]+.018,d[2]-.56],[a[0]*.97,a[1]+.018,a[2]-.56]]);
   tube(b,f.paint,twin?'#293435':'#35382e',a,d,.014,.014);
 }
 const posts=twin?[[[-.99,-.56,-1.05],[-.865,.860,-1.48]],[[.847,-.51,-1.16],[.536,.820,-1.47]]]:[[[-.925,-.56,-1.08],[-.703,.82,-1.34]],[[.924,-.56,-1.08],[.715,.822,-1.34]]];
 for(const [a,d] of posts){tube(b,f.paint,twin?'#566566':'#b6b5a4',a,d,twin?.035:.027,twin?.032:.022);tube(b,f.metal,twin?'#84918b':'#888d84',[a[0]+.022,a[1],a[2]],[d[0]+.014,d[1],d[2]],.009,.007);}
 const dash=twin?-.456:-.435;
 // Soft glare-shield edge and a recessed row of guarded switches. The
 // analogue cabin has warm dark leather; the regional deck is cool graphite.
 for(let j=1;j<c.length;j++){
   const a=c[j-1],d=c[j];const shifted=q=>[q[0],q[1]-.013,q[2]+.005];
   tube(b,f.paint,twin?'#465451':'#74624f',shifted(a),shifted(d),.007,.007,6);
 }
 const sx=twin?-.51:.55;
 box(b,f.paint,twin?'#263332':'#343936',[sx,dash-.028,-1.012],[.158,.097,.047]);
 for(let j=0;j<4;j++){const xx=sx-.053+j*.035;
   face(xx,dash-.008,.024,.021,j===3?'#ac8061':'#798882');
   face(xx,dash-.047,.019,.034,'#465956',lens+.001);
   stroke(xx,dash-.052,xx+.003,dash-.037,.005,'#c5c8b8',lens+.005);
 }
 const dial=(x,y,r,type)=>{
  disc(x,y,r+.007,'#85918d',front+.007);disc(x,y,r+.003,'#242f31',front+.009);disc(x,y,r,'#1d2c31',lens);
  for(let j=0;j<20;j++){const a=(35+j*290/19)*PI/180,dx=-Math.sin(a),dy=-Math.cos(a),inner=j%3===0?.74:.86;stroke(x+dx*r*inner,y+dy*r*inner,x+dx*r*.947,y+dy*r*.947,.0021,'#c7cdbf');}
  if(type===1){face(x,y-.009,r*1.29,.003,'#d9ab76',lens+.005);stroke(x-r*.33,y+.005,x+r*.33,y+.005,.0036,'#cbd8cc',lens+.006);}
  else if(type===0){for(let j=0;j<4;j++){const a=(.07+.091*j)*PI;stroke(x+r*.83*Math.cos(a),y+r*.83*Math.sin(a),x+r*.83*Math.cos(a+.05*PI),y+r*.83*Math.sin(a+.05*PI),.003,'#7dac88',lens+.006);}}
  else{stroke(x-.021,y-.015,x+.014,y+.022,.003,'#e6d8a7',lens+.005);}
 };
 let dialAt;
 // A sculpted yoke sits below the gauges, not in the sight line. The
 // flattened wheel has properly radiused handles with a satin rubber finish.
 for(const cx of twin?[-.265,.293]:[-.148]){
  const cy=-.695,zz=-.842;const pt=(x,y,d)=>[cx+x,cy+y,zz+d];
  tube(b,f.paint,'#394240',pt(0,0,-.16),pt(0,0,.035),.034,.044,10);
  path(b,f.paint,'#323a38',[[ -.128,.112,0],[-.132,.070,.02],[-.126,.006,.034],[-.085,-.018,.042],[.085,-.018,.042],[.126,.006,.034],[.132,.070,.02],[.128,.112,0]].map(q=>pt(...q)),.018,10);
  box(b,f.metal,'#64706b',pt(0,.007,.044),[.128,.044,.033]);
 }
 if(!twin){
   // Classic six-pack and restrained radio stack. Faces occupy only the lowest
   // quarter of the useful forward field; no opaque glass plane over the sky.
   for(const [x,y,t] of [[-.307,dash,0],[-.139,dash,1],[.029,dash,2],[-.307,dash-.109,2],[-.139,dash-.109,2],[.029,dash-.109,2]])dial(x,y,.051,t);
   for(let i=0;i<2;i++){const x=.237,y=dash-.005-i*.081;box(b,f.paint,'#303b3c',[x,y,-1.014],[.267,.070,.046]);face(x,y,.205,.034,'#233b3e');
    for(let j=0;j<5;j++){face(x-.069+j*.031,y,.015,.0036,i?'#81b6a9':'#e2ae6c',lens+.004);face(x-.075+j*.031,y+.008,.003,.013,i?'#81b6a9':'#e2ae6c',lens+.004);}}
   dialAt=[-.307,dash,.039];
 }else{
   // Wide glass flight deck: blue/brown split, attitude ladder, speed tape and
   // map rings. Keep the central field clear even on narrow handheld displays.
   const x=-.214,y=dash+.006,ww=.278,hh=.169;
   for(const bx of [x,.144]){box(b,f.metal,'#5e706e',[bx,y,-1.015],[.321,.212,.047]);face(bx,y,ww+.006,hh+.010,'#21383f');}
   face(x,y+.038,ww*.95,hh*.44,'#426d85',lens+.002);face(x,y-.038,ww*.95,hh*.44,'#78644b',lens+.002);
   for(let j=-3;j<=3;j++)if(j!==0)stroke(x-.023,y+j*.015,x+.023,y+j*.015,.0014,white,lens+.005);
   stroke(x-.041,y,x-.009,y,.0034,'#eed099',lens+.006);stroke(x+.009,y,x+.041,y,.0034,'#eed099',lens+.006);
   for(let j=-4;j<=4;j++){stroke(x-.125,y+j*.015,x-.110,y+j*.015,.002,'#b4d5cd',lens+.005);stroke(x+.125,y+j*.015,x+.114,y+j*.015,.002,'#b4d5cd',lens+.005);}
   const bx=.144;for(let rr=1;rr<4;rr++)for(let j=0;j<18;j++){const a=(20+j*140/18)*PI/180,e=a+140/18*PI/180,r=.033*rr;stroke(bx+r*Math.cos(a),y-.044+r*Math.sin(a),bx+r*Math.cos(e),y-.044+r*Math.sin(e),.0014,'#71968c',lens+.004);}
   stroke(bx-.008,y-.052,bx+.023,y+.024,.003,'#8bc4aa',lens+.005);stroke(bx+.023,y+.024,bx+.083,y+.039,.003,'#8bc4aa',lens+.005);
   dial(.424,dash,.059,2);dialAt=[.424,dash,.044];
 }
 const g=b.finish(twin?'Aster / glass flight deck':'L-11 / analogue flight deck');
 g.userData.panelCover=[.95,.68,.226,.281];
 const [xx,yy,rr]=dialAt;
 const pointer=new T.Mesh(geom([-.002,-.006,0, .002,-.006,0, .001,rr,0, -.001,rr,0],[0,1,2,0,2,3]),new T.MeshBasicMaterial({name:'Live needle',color:'#f6b671',side:T.DoubleSide}));
 pointer.name=twin?'Twin torque dial':'Indicated airspeed needle';pointer.position.set(xx,yy,lens+.012);g.add(pointer);
 g.userData.syncInstruments=flight=>{
  const v=twin?clamp(Number(flight?.throttle)||0,0,1):clamp((Number(flight?.indicatedSpeed)||0)/95,0,1);
  pointer.rotation.z=2.49-v*4.98;
 };
 return g;
}
export function buildPropModel(id){
 if(id!=='trainer'&&id!=='turboprop')throw new RangeError('Unknown prop aircraft: '+id);
 const twin=id==='turboprop',f=finish(),{plane,props,camera,airflowAnchors}=twin?regional(f):trainer(f),cockpit=cabin(f,twin);
 plane.userData.aircraftId=id;
 plane.userData.airflowAnchors={wingtipLeft:[-airflowAnchors.tip[0],airflowAnchors.tip[1],airflowAnchors.tip[2]],wingtipRight:airflowAnchors.tip.slice()};
 // Low-rate blade phase kept below one turn for numerical stability; the
 // visible stroboscopic rate is deliberately unlike rotation of the aircraft.
 const update=(flight,dt,mode)=>{
  if(mode!==1){const throttle=clamp(Number(flight?.throttle)||0,0,1),d=clamp(Number(dt)||0,0,.2),w=twin?lin(14,46,throttle):lin(11,44,throttle);
    for(const p of props)p.rotation.z=(p.rotation.z-w*d)%TAU;
  }else cockpit.userData.syncInstruments(flight);
 };
 return {plane,cockpit,camera,airflowAnchors,update};
}
