// Earthrace in the original silver finish. Public visual references:
// https://www.lomocean.com/projects/earthrace
// https://commons.wikimedia.org/wiki/File:Earthrace-1.jpg and Earthrace-2.jpg
import * as T from './vendor/three.module.min.js';

const mix=(a,b,t)=>a+(b-a)*t, tau=Math.PI*2;
const signed=(t,k)=>Math.sign(t)*Math.abs(t)**k;
const silver='#c1ccd0',dark='#31434b',keel='#445258',glass='#1b333e';
function sample(rows,t){
 let i=0;while(i+2<rows.length&&rows[i+1][0]<t)i++;
 const a=rows[i],b=rows[i+1],h=b[0]-a[0],u=Math.min(1,Math.max(0,(t-a[0])/h));
 return a.map((x,k)=>{
  if(!k)return t;
  const g=j=>(rows[j+1][k]-rows[j][k])/(rows[j+1][0]-rows[j][0]);
  const m=j=>{if(!j)return g(0);if(j===rows.length-1)return g(j-1);
   const l=g(j-1),r=g(j);return l*r<=0?0:2*l*r/(l+r);};
  return mix(x,b[k],u*u*(3-2*u))+h*u*(1-u)*((1-u)*m(i)-u*m(i+1));
 });
}
function sections(rows,n){
 const result=[];
 for(let i=1;i<rows.length;i++)for(let j=0;j<n;j++)
  result.push(sample(rows,mix(rows[i-1][0],rows[i][0],j/n)));
 return [...result,rows.at(-1)];
}
function batch(name,roughness,metalness){
 const pos=[],idx=[],cs=[],rgb=new T.Color();
 function point(v,c){pos.push(...v);rgb.set(c);cs.push(rgb.r,rgb.g,rgb.b);}
 function surface(rows,N,fn,color,rev=false,closed=true){
  const base=pos.length/3,stride=closed?N:N+1;
  rows.forEach((row,j)=>{for(let k=0;k<stride;k++){
   const a=closed?k*tau/N:k/N;
   point(fn(row,a),typeof color==='function'?color(row,a):color);
   if(j&&k<N){
    const l=base+(j-1)*stride+k,r=base+(j-1)*stride+(k+1)%stride;
    if(rev)idx.push(l,l+stride,r,r,l+stride,r+stride);else idx.push(l,r,l+stride,r,r+stride,l+stride);
   }
  }});
  if(closed)for(const j of [0,rows.length-1]){
   const start=pos.length/3;
   for(let k=0;k<N;k++){const ix=3*(base+j*N+k);pos.push(...pos.slice(ix,ix+3));cs.push(...cs.slice(ix,ix+3));}
   for(let k=1;k<N-1;k++)
    if((j===0)!==rev)idx.push(start,start+k+1,start+k);else idx.push(start,start+k,start+k+1);
  }
 }
 function sheet(n,m,fn,c,flip=false){
  surface(Array.from({length:n+1},(_,i)=>i/n),m,fn,c,flip,false);
 }
 function finish(){
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(cs,3));
  geo.setIndex(idx);geo.computeVertexNormals();geo.computeBoundingSphere();
  const mat=new T.MeshStandardMaterial({name,roughness,metalness,vertexColors:true,side:T.DoubleSide});
  const mesh=new T.Mesh(geo,mat);mesh.name=name;return mesh;
 }
 return {surface,sheet,finish};
}
// z, chine half-width, keel, chine height, deck crown. The almost vertical
// stem transitions into a wedge that widens all the way to the bridge.
const body=[
 [-12,.024,-.28,.91,1.015],[-11.65,.091,-.52,.949,1.099],[-10.47,.259,-.83,1.012,1.245],
 [-8.22,.521,-1.04,1.134,1.504],[-6.14,.798,-1.14,1.254,1.731],[-4.18,1.073,-1.23,1.363,1.92],
 [-2.76,1.224,-1.27,1.433,2.052],[-1.98,1.3,-1.29,1.47,2.176],[-.49,1.389,-1.3,1.55,2.744],
 [.66,1.426,-1.275,1.585,2.93],[1.86,1.438,-1.198,1.59,2.86],[3.58,1.402,-1.04,1.545,2.53],
 [5.32,1.304,-.929,1.406,2.019],[7.4,1.112,-.791,1.233,1.609],
 [9.47,.931,-.634,1.055,1.297],[11.02,.806,-.536,.879,1.091],[11.75,.753,-.49,.752,.895]];
const float=[
 [4.21,.022,-.084,.256,.343],[4.51,.083,-.177,.286,.449],[5.61,.234,-.309,.38,.702],
 [6.86,.346,-.427,.45,1.029],[8.12,.417,-.467,.484,1.31],[9.26,.43,-.451,.46,1.376],
 [10.42,.406,-.396,.416,1.284],[11.28,.356,-.315,.355,.964],[12,.28,-.218,.274,.721]];
function skin([z,w,k,h,c],a,pad=0){
 const co=Math.cos(a),sn=Math.sin(a),upper=sn>=0;
 const x=(w+pad)*signed(co,upper?.89:.69)*(1-(upper?.132:.064)*sn*sn);
 const y=h+(upper?c-h+pad:h-k+pad)*signed(sn,upper?.81:.72);
 return [x,y,z];
}
function side(s,z,a,d=.012){const v=skin(sample(body,z),a,d);v[0]*=s;return v;}
// Each arch is a continuous bent loft. Sections rotate in the transverse
// plane, so the underside turns down the outside of the arch into the float.
const bridge=[
 [0,.83,1.208,3.644,3.57,.582],[.12,1.407,1.518,4.12,3.54,.534],
 [.28,2.059,2.028,4.922,3.219,.463],[.43,2.691,2.389,5.817,2.773,.378],
 [.54,3.013,2.406,6.446,2.446,.319],[.65,3.319,2.259,7.158,2.162,.278],
 [.75,3.481,1.933,7.691,1.881,.257],[.88,3.537,1.377,8.448,1.661,.25],
 [1,3.562,.759,8.906,1.516,.263]];
function frame(t,guide){
 const [,x,y,z,w,r]=sample(guide,t),l=sample(guide,Math.max(0,t-.004)),b=sample(guide,Math.min(1,t+.004));
 const dx=b[1]-l[1],dy=b[2]-l[2],q=Math.hypot(dx,dy);
 return [x,y,z,w,r,-dy/q,dx/q];
}
function arch(s,[x,y,z,w,r,nx,ny],a,d=0){
 const c=Math.cos(a),v=(r+d)*Math.sin(a)*(1+.313*c)+.054*(1-c*c);
 return [s*(x+nx*v),y+ny*v,z-w*c];
}
// High scimitar-like aft cowls, drawn separately from the low broad arches.
const fins=[
 [0,.762,2.159,2.525,1.766,.234],[.22,1.082,2.578,3.685,1.678,.215],
 [.44,1.334,3.043,4.881,1.457,.191],[.69,1.691,3.612,6.074,1.122,.146],
 [.87,2.034,4.006,7.114,.736,.095],[.963,2.224,4.133,7.659,.38,.053],
 [1,2.304,4.158,7.887,.155,.036]];
function windowBand(s,paint,pane){
 // Project each framed pane onto the hull. Equal trim width at the centre
 // prevents a dark overlap along the centreline.
 const low=new T.Color(glass),sky=new T.Color('#618995'),tint=new T.Color();
 const reflection=(u,v)=>tint.copy(low).lerp(sky,.16+.50*v-.09*Math.cos(Math.PI*u));
 const edge=[[0,-1.942,-.621,1.552],[.42,-1.712,-.480,.905],[.746,-1.184,-.196,.545],
   [1,.72,1.116,.398]];
 for(const [lo,hi] of [[0,.409],[.432,.733],[.762,.991]]){
  for(const [m,d,gap,col] of [[paint,.024,-.009,'#637379'],[pane,.046,0,reflection]]){
   m.sheet(12,5,(u,v)=>{
     const [t,bottom,top,angle]=sample(edge,mix(lo+gap,hi-gap,u)),q=mix(gap*3,1-gap*3,v);
     return side(s,mix(bottom,top,q),angle+q*.192*t,d);
   },col,s<0);
  }
 }
}
// Fit banks of cooling slots to the sloping fairing. The blades have a
// raised leading edge so that glancing light can catch their upper faces.
function aftVents(s,paint,metal){
 const vent=(u,v,d)=>{
  const spread=.46+.54*Math.sin(.24+u*2.8);
  const a=.898+(v-.5)*.735*spread;
  return side(s,3.68+u*2.22+.31*v,a,d);
 };
 paint.sheet(12,5,(u,v)=>vent(u,v,.023),dark,s<0);
 paint.sheet(10,4,(u,v)=>vent(.03+.94*u,.055+.89*v,.037),'#172b32',s<0);
 for(let i=0;i<6;i++){
  const u=.092+.145*i;
  metal.sheet(1,5,(a,b)=>vent(u+.073*a,.086+.828*b,.052+.038*a),
    a=>a?'#a7b9bd':'#47616a',s<0);
 }
 // The fork in the silver stern echoes the taper on the forward hull.
 paint.sheet(24,2,(u,v)=>side(s,mix(5.40,11.73,u),
   .07+.386*u+.262*v*(.1+Math.sin(Math.PI*u)),.019),dark,s<0);
 paint.sheet(19,1,(u,v)=>side(s,mix(6.27,11.66,u),
   .118+.155*u+.052*v,.018),'#52747d',s<0);
}
// A framed inspection hatch sits flush with the curved back of the
// central hull. Offset the trim along the surface, respecting its slope.
function sternHatch(metal){
 const at=(t,v,d)=>side(1,8.68+.84*t,Math.PI/2+.573*v,d);
 for(const [r,d,col] of [[1,.023,dark],[.924,.046,'#889ea6'],[.825,.062,'#aab9bc']]){
  metal.sheet(7,8,(u,v)=>{
   const a=2*u-1,b=2*v-1;
   return at(r*a*Math.sqrt(1-.44*b*b),r*b*Math.sqrt(1-.44*a*a),d);
  },col);
 }
 for(const z of [-.58,.58]){
  metal.sheet(2,5,(u,v)=>at(z+.098*u,.59*v-.295,.077),dark);
 }
}
export function earthrace(){
 const paint=batch('Earthrace | silver hull',.34,.39),pane=batch('Earthrace | smoke glass',.155,.33),metal=batch('Earthrace | trim',.303,.55);
 const hullTone=([z],a)=>Math.sin(a)<-.63?keel:Math.sin(a)<-.04?'#a7b4b9':silver;
 // Each Hermite span retains both end stations; dense transverse
 // rings carry the highlights around the keel and slender wave piercer.
 paint.surface(sections(body,3),60,skin,hullTone);
 for(const s of [-1,1]){
  paint.surface(sections(float,3),36,(r,a)=>{const [x,y,z]=skin(r,a);return [3.57*s+x,y,z];},hullTone);
  for(const path of [bridge,fins]){
   const rings=sections(path,4).map(([t])=>frame(t,path));
   paint.surface(rings,path===bridge?32:24,(f,a)=>arch(s,f,a),
    (f,a)=>Math.sin(a)<-.25?'#677982':silver,s<0);
  }
  windowBand(s,paint,pane);
  aftVents(s,paint,metal);
  // Fine dark stroke around the shoulder and down to the stem.
  paint.sheet(62,2,(u,v)=>side(s,mix(-11.955,4.2,u),-.034-.116*v-.061*Math.sin(Math.PI*u),.015),dark,s<0);
  paint.sheet(32,2,(u,v)=>side(s,mix(-10.87,-5.29,u),-.606+.5*u+.089*v*Math.sin(.012+u*3.1),.019),dark,s<0);
  paint.sheet(29,2,(u,v)=>side(s,mix(-4.9,-.15,u),-.13-.54*u+.144*v*(1-u*.93),.019),dark,s<0);
  paint.sheet(32,2,(u,v)=>{const [x,y,z]=skin(sample(float,mix(4.46,11.94,u)),-.21+.103*v,.015);return [s*(x+3.57),y,z];},dark,s<0);
  for(const [guide,a] of [[bridge,5.81],[fins,.98]]){
   paint.sheet(33,2,(u,v)=>arch(s,frame(.14+u*.766,guide),a+.16*v,.012),dark,s<0);
  }
  // Follow the crest all the way around the arch to the outer hull.
  // The tapered stripe tightens as it turns under the aft edge.
  paint.sheet(30,2,(u,v)=>arch(s,frame(.093+.807*u,bridge),
   2.26+.34*u+(.052+.21*Math.sin(u*Math.PI))*v,.024),dark,s<0);
  paint.sheet(21,2,(u,v)=>arch(s,frame(.086+.78*u,fins),
   4.27+.24*u+(.068+.197*Math.sin(u*Math.PI))*v,.013),'#405965',s<0);
  const lamp=s<0?'#e74b37':'#29a884';
  for(const [extent,offset,tone] of [[1,.029,dark],[.77,.058,lamp]]){
   metal.sheet(6,3,(u,v)=>{
    const t=.573+(u-.5)*.094*extent;
    return arch(s,frame(t,bridge),.592+.31*extent*(v-.5)*(.47+.53*Math.sin(u*Math.PI)),offset);
   },tone,s<0);
  }
  // The cap sits inside the outer float, above the nominal waterline.
  for(const [scale,z,tone] of [[1,12.006,dark],[.76,12.013,'#789198']])
   metal.sheet(5,2,(u,v)=>[s*(3.57+.353*scale*(u-.5)),.427+.157*scale*(v-.5),z],tone,s<0);
 }
 sternHatch(metal);
 // Low foredeck hatch and the small crown above the windscreen.
 function head(x,z,rows,n,col){
  metal.surface(rows,n,([y,r,l],a)=>[x+r*Math.cos(a),y,z+l*Math.sin(a)],col,true);
 }
 head(0,.882,[[2.819,.415,.57],[2.933,.408,.547],[3.116,.344,.454],[3.164,.328,.429]],32,'#c4cdd0');
 head(0,.882,[[3.163,.323,.427],[3.205,.316,.416],[3.227,.22,.297]],32,'#adbabd');
 head(0,.882,[[3.22,.068,.068],[3.301,.065,.066],[3.353,.025,.024]],16,dark);
 head(0,-4.884,[[1.73,.32,.469],[1.886,.311,.46],[1.918,.271,.402]],24,dark);
 head(0,-4.884,[[1.913,.223,.341],[1.942,.212,.321]],24,'#607880');
 const plane=new T.Group();plane.name='Earthrace';plane.add(paint.finish(),pane.finish(),metal.finish());
 plane.userData.aircraftId=plane.userData.vehicleId='earthrace';plane.userData.noAircraftAirflow=true;
 return {plane,camera:{seat:[.365,2.27,-.402],chase:[4.41,6.65,24.95],look:[0,1.06,-3.51],orbitDistance:32}};
}
