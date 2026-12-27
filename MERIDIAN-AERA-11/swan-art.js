/* MERIDIAN / 白天鹅. Aube / independent pearl-white moving sculpture.
   The two articulated "feathers" are visual animation only. No airframe
   mechanisms, aircraft performance data, stores, targeting or weapons. */
import * as T from './vendor/three.module.min.js';

const pi=Math.PI,tau=2*pi,clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),mix=(a,b,t)=>a+(b-a)*t;
// Ivory paint reads from its curvature, not a second blue/gold graphic layer.
const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t);};
const bump=(x,w)=>Math.exp(-(x*x)/(w*w)),signedPow=(x,e)=>Math.sign(x)*Math.abs(x)**e;
function table(lo,hi){const a=new T.Color(lo),b=new T.Color(hi);return Array.from({length:97},(_,i)=>a.clone().lerp(b,i/96).getHex());}
const pearl=table('#9ca9ad','#ebece5'),windowInk=table('#263038','#738b93'),seal=table('#626b6f','#bcc1bb');
const coat=(t,p=pearl)=>p[Math.round(96*clamp(t,0,1))];
const blue='#56656c';
const tints=new Map();
function color(s){if(!tints.has(s))tints.set(s,new T.Color(s));return tints.get(s);}
const standard=(name,roughness,metalness)=>{
 const m=new T.MeshStandardMaterial({vertexColors:true,roughness,metalness,side:T.DoubleSide});m.name=name;return m;
};
// Disconnected authored surfaces may share a finish. Indexed islands survive
// the existing exterior LOD builder, including the separately animated wings.
function batch(){
 const bins=new Map();
 function add(p,i,colors,m){if(!bins.has(m))bins.set(m,{p:[],i:[],c:[]});
  const b=bins.get(m),s=b.p.length/3;for(const v of p)b.p.push(v);for(const j of i)b.i.push(s+j);
  for(const col of colors){const c=color(col);b.c.push(c.r,c.g,c.b);}}
 function grid(nx,ny,fn,mat,col,flip=false){
   const v=[],i=[],cs=[];for(let y=0;y<=ny;y++)for(let x=0;x<=nx;x++){
     const a=x/nx,d=y/ny;v.push(...fn(a,d));cs.push(typeof col==='function'?col(a,d):col);
     if(y<ny&&x<nx){const l=y*(nx+1)+x,k=l+nx+1;
       if(flip)i.push(l,k,l+1,l+1,k,k+1);else i.push(l,l+1,k,l+1,k+1,k);}
   }add(v,i,cs,mat);
 }
 function rings(n,rows,fn,mat,col,flip=false){
   const v=[],i=[],cs=[];for(let j=0;j<rows.length;j++)for(let k=0;k<n;k++){
    const a=k*tau/n;v.push(...fn(rows[j],a));cs.push(typeof col==='function'?col(rows[j],a):col);
    if(j+1<rows.length){const l=j*n+k,r=j*n+(k+1)%n;if(flip)i.push(l,l+n,r,r,l+n,r+n);else i.push(l,r,l+n,r,r+n,l+n);}
   }
   // Separate cap vertices keep the side highlights soft and clean.
   for(const j of [0,rows.length-1]){
    const o=v.length/3;for(let k=0;k<n;k++){const idx=(j*n+k)*3;v.push(v[idx],v[idx+1],v[idx+2]);cs.push(cs[j*n+k]);}
    for(let k=1;k<n-1;k++){if((j===0)!==flip)i.push(o,o+k+1,o+k);else i.push(o,o+k,o+k+1);}
   }add(v,i,cs,mat);
 }
 function done(name){const g=new T.Group();g.name=name;
   for(const [m,b]of bins){const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(b.p,3));
    geo.setAttribute('color',new T.Float32BufferAttribute(b.c,3));geo.setIndex(b.i);geo.computeVertexNormals();geo.computeBoundingSphere();
    const mesh=new T.Mesh(geo,m);mesh.name=name+' · '+m.name;g.add(mesh);}return g;}
 return {grid,rings,done};
}
function segment(st,which){let i=0;while(i+2<st.length&&st[i+1][0]<which)i++;const a=st[i],b=st[i+1],t=clamp((which-a[0])/(b[0]-a[0]),0,1);return a.map((x,k)=>mix(x,b[k],t));}
// Own loft sampler. Each piece consists of a handful of hand-placed drawing
// strokes; these are not dimensions copied from a vehicle or its machinery.
function silkRows(knots,n=3){
 const A=[];for(let i=0;i<knots.length-1;i++){const a=knots[i],b=knots[i+1],d=b[0]-a[0];
  for(let j=0;j<n;j++){const t=j/n,t2=t*t,t3=t2*t,r=[mix(a[0],b[0],t)];
   for(let k=1;k<a.length;k++){const grad=z=>(knots[z+1][k]-knots[z][k])/(knots[z+1][0]-knots[z][0]),m=z=>{
    if(z===0)return grad(0);if(z===knots.length-1)return grad(z-1);const x=grad(z-1),y=grad(z);return x*y<=0?0:2*x*y/(x+y);};
    r.push((2*t3-3*t2+1)*a[k]+(t3-2*t2+t)*d*m(i)+(-2*t3+3*t2)*b[k]+(t3-t2)*d*m(i+1));}
   A.push(r);}
 }A.push(knots.at(-1));return A;
}
// V14 visual loft. Crown and keel are independent ink lines. The cabin
// crest fades into the spine before the broad, flatter wing glove starts.
const hull=silkRows([
 [-15.65,.018,-.32,-.37],[-15.38,.106,-.219,-.382],[-14.5,.293,.008,-.471],
 [-13.15,.514,.291,-.575],[-11.38,.70,.527,-.698],[-10.28,.782,.613,-.758],
 [-9.81,.817,.673,-.782],[-9.01,.879,1.057,-.817],[-8.64,.909,1.119,-.832],
 [-7.34,.965,1.102,-.874],[-6.02,1.005,1.022,-.927],[-4.47,1.045,.992,-.984],
 [-2.44,1.13,.954,-1.045],[.19,1.21,.918,-1.078],[2.68,1.19,.877,-1.054],
 [4.06,1.109,.853,-1.014],[5.33,1.028,.817,-.877],[6.55,.926,.788,-.639],
 [7.99,.773,.758,-.318],[9.51,.603,.72,-.004],[10.78,.465,.68,.164],
 [11.85,.327,.634,.281],[13.21,.136,.567,.422],[13.59,.048,.536,.469]
].map(([z,x,c,k])=>[z,x,(c-k)/2,(c+k)/2]),3);
const shoulder=silkRows([[-7.23,0],[-6.12,.208],[-4.34,1.011],[-2.48,2.117],
 [-.51,3.342],[1.16,4.27],[3.52,4.25],[4.72,3.98],[5.61,3.37],
 [6.22,2.61],[7.37,1.06],[8.62,.33],[10.8,0]],4);
const flareAt=z=>segment(shoulder,z)[1];
function pearlSkin(row,a,offset=0){
 const [z,rx,ry,cy]=row,c=Math.cos(a),t=Math.sin(a);
 const glove=flareAt(z),width=signedPow(c,.94),mid=smooth(-6,-1,z)*(1-smooth(5,9,z));
 // Ease from the rounded trunk into a thin flared shelf at the side.
 const lateral=Math.exp(-(((t-.12)/.54)**2))*Math.abs(c)**2;
 const fan=glove*lateral;
 const shelf=mid*lateral;
 const surface=cy+(ry+offset)*signedPow(t,.943);
 const high=mix(surface,.151+.42*t,.56*shelf);
 return [(rx+offset)*width+Math.sign(c)*fan,high,z];
}
const hullAt=(side,z,a,off=.014)=>{const v=pearlSkin(segment(hull,z),a,off);v[0]*=side;return v;};
const pearlTone=(row,a)=>{const z=row[0],s=Math.sin(a),up=smooth(-.65,.49,s);
 return coat(.16+.75*up+.037*bump(z+10.3,2.4)-.095*bump(z+.9,3.72)*bump(s+.22,.36)+.027*Math.cos(.59*z+.57*s)*up);
};
function window(b,M,s,points){
 const c=points.reduce((p,[x,y])=>[p[0]+x/4,p[1]+y/4],[0,0]);
 for(const [sc,off,mat,col]of [[1.085,.014,M.body,null],[1.02,.025,M.body,blue],[.955,.033,M.glass,null]]){
  const uv=points.map(([x,y])=>[mix(c[0],x,sc),mix(c[1],y,sc)]);
  b.grid(10,7,(u,v)=>{const top=uv[0].map((e,i)=>mix(e,uv[1][i],u)),bottom=uv[3].map((e,i)=>mix(e,uv[2][i],u));
    return hullAt(s,mix(top[0],bottom[0],v),mix(top[1],bottom[1],v),off+.013*Math.sin(pi*u)*Math.sin(pi*v));},mat,
    col||(mat===M.glass?((u,v)=>coat(.13+.41*(1-v)+.145*bump(v-.22-.095*u,.19)+.06*u,windowInk)):
      ((u,v)=>coat(.51+.24*(1-v),seal))),s>0);
 }
}
function ribbon(b,m,s,z0,z1,zFunc,w,col){
 b.grid(45,2,(u,v)=>{const z=mix(z0,z1,u);return hullAt(s,z,zFunc(z)+(v-.5)*w,.014);},m,col,s>0);
}
// Lenticular "feather" surfaces. They are sculpture, not design airfoils.
function feather(b,mat,rows,s,col,vertical=false){
 b.rings(48,rows,([span,h,lead,trail,r],a)=>{const u=.5-.5*Math.cos(a),bulge=r*Math.sin(a)*(1+.25*Math.cos(a)),z=mix(lead,trail,u);
   return vertical?[h+bulge,span,z]:[s*span,h+bulge+.07*Math.sin(pi*u),z];},mat,col,vertical||s<0);
}
// Broad root overlaps the shoulder as the visual pose changes.
const outer=silkRows([[0,.12,-1.84,5.35,.241],[.84,.122,-1.33,5.29,.256],[2.01,.124,-.56,5.25,.228],
 [3.70,.116,.26,5.10,.203],[5.51,.093,.96,4.98,.174],[7.15,.069,1.56,4.87,.146],
 [8.66,.043,2.107,4.77,.123],[9.86,.013,2.54,4.69,.106],[10.82,-.016,2.89,4.622,.086],
 [11.65,-.044,3.19,4.564,.059],[11.80,-.05,3.29,4.52,.031]],3);
function outAt(s,x,u){const [k,h,f,b,r]=segment(outer,x),ang=Math.acos(clamp(1-2*u,-1,1));
 return [s*k,h+r*Math.sin(ang)*(1+.25*Math.cos(ang))+.07*Math.sin(pi*u)+.010,mix(f,b,u)];}
function wing(m,s){
 const b=batch();feather(b,m,outer,s,(row,a)=>{const u=(1-Math.cos(a))*.5,up=smooth(-.55,.51,Math.sin(a));
  return coat(.27+.59*up+.058*(1-u)-.069*smooth(.73,.96,u)+.06*smooth(8.0,11.3,row[0]));});
 for(const [a,k,w]of [[2.65,4.83,.0064],[5.16,7.76,.0064],[8.67,9.73,.0062]]){
  b.grid(14,2,(u,v)=>outAt(s,mix(a,k,u),.73+.054*Math.sin(pi*u)+w*v),m,'#b7bfba',s>0);}
 // Narrow half-moon of silver where the outer ribbon turns towards the light.
 b.grid(20,2,(u,v)=>outAt(s,mix(8.40,10.85,u),.40+.18*Math.sin(pi*u)+.011*v),m,'#9ba8a9',s>0);
 // Split flap bays and a narrow leading-edge strip remain attached to
 // the moving outer panel through the entire sweep animation.
 for(const x of [3.82,5.17,6.59,7.92,9.72,10.98]){
   b.grid(1,7,(u,v)=>outAt(s,x+.026*u+.043*v,.743+.239*v),m,'#829299',s>0);
 }
 for(const [f,w,tint] of [[.086,.017,'#c3cacf'],[.103,.006,'#929ea2'],[.737,.009,'#8b989b']])
  b.grid(32,1,(u,v)=>outAt(s,mix(2.64,11.66,u),f+w*v),m,tint,s>0);
 const g=b.done(s<0?'Aube · port outer ribbon':'Aube · starboard outer ribbon');g.position.set(s*3.02,.016,.02);
 g.userData.decorativeWing=s;return g;
}
// An independent soft, mid-century observation salon. The tiny animated
// horizon is shared only as an interface, not as an airliner cabin mesh.
function observationRoom(){
 const B=batch(),M=standard('Aube saddle-leather trim',.69,.055),M2=new T.MeshBasicMaterial({name:'Aube travel map glow',side:T.DoubleSide,vertexColors:true});
 const floor=x=>-.372-.30*Math.abs(x/1.33)**2.3,front=x=>-1.13-.24*Math.abs(x/1.3)**2;
 const canvas=(u,v)=>{const x=mix(-1.32,1.32,u);return [x,floor(x)-.017-.59*v,front(x)+.11*Math.sin(.9*pi*v)];};
 B.grid(54,9,canvas,M,(u,v)=>v<.28?'#514f45':'#3e433e',true);
 B.grid(54,15,(u,v)=>{const x=mix(-1.32,1.32,u),a=mix(-1.55,2.94,v);return [x,floor(x)+.047*Math.sin(a),front(x)+.056*Math.cos(a)];},M,'#8e8979',true);
 for(const s of [-1,1]){
  B.grid(5,26,(u,v)=>[s*(mix(.71,1.13,1-v)+.043*u),mix(-.65,.64,v),-1.26-.33*v],M,'#737b72',s<0);
 }
 // Cream index and soft ink face, entirely ornamental and below the horizon.
 const z=-1.019,y=-.544;B.grid(24,9,(u,v)=>[mix(-.35,.35,u),y+mix(-.081,.081,v),z],M2,'#20353a',true);
 for(let j=0;j<13;j++){const x=mix(-.29,.29,j/12);B.grid(1,1,(u,v)=>[x+(u-.5)*.003,y+.044+v*(j%3?.009:.019),z+.004],M2,'#c3c8ae',true);}
 const g=B.done('Aube / observation lounge'),needle=new T.Mesh(new T.BufferGeometry().setAttribute('position',
 new T.Float32BufferAttribute([-.075,0,0, .062,-.004,0,.078,.006,0],3)),
 new T.MeshBasicMaterial({side:T.DoubleSide,name:'Aube horizon pointer',color:'#d4bf94'}));needle.position.set(0,y,-1.008);g.add(needle);
 return {g,needle,rest:y};
}
// Closed decorative shells only. The pair of small rear reliefs remains
// visible in grey clay without a painted shadow or functional interiors.
function bellyShell(b,M,s){
 const shell=silkRows([
  [-2.65,2.27,.967,.469,-.472,.31],[-2.51,2.27,1.011,.512,-.477,.34],
  [-1.77,2.303,1.042,.583,-.477,.39],[.24,2.383,1.036,.674,-.485,.47],
  [2.59,2.473,1.012,.675,-.486,.52],[4.73,2.542,.947,.594,-.46,.61],
  [5.98,2.571,.888,.518,-.424,.68],[6.86,2.601,.817,.425,-.379,.74]
 ],3);
 b.rings(40,shell,([z,x,w,h,y,e],a)=>{
   const u=signedPow(Math.cos(a),e),v=signedPow(Math.sin(a),e);
   const bevel=1-smooth(-2.65,-1.4,z);
   return [s*(x+w*u),y+h*v,z+bevel*(.21*u-.31*v)];
 },M.body,([z],a)=>coat(.37+.29*Math.sin(a)+.09*smooth(3,6,z)),s<0);
 // Raised front rim with an inset centre. End discs are opaque.
 const lip=[[.17,.856,.397],[.035,.955,.45],[-.022,.974,.473],[-.051,.947,.44],[-.048,.875,.368],[.037,.847,.349],[.089,.814,.329]];
 b.rings(36,lip,([z,w,h],a)=>{
   const u=signedPow(Math.cos(a),.32),v=signedPow(Math.sin(a),.32);
   return [s*(2.27+u*w),-.472+v*h,-2.65+z+.21*u-.31*v];
 },M.metal,([z,w])=>w<.86?'#354249':'#939da0',s>0);
 // Centre splitter on each inlet, brushed lip and two dark well faces.
 for(const side of [-1,1]){
  b.grid(6,8,(u,v)=>{
   const x=side*mix(.037,.817,u),y=(v-.5)*(.67-.032*u**5);
   return [s*(2.27+x),-.472+y,-2.72+.21*x/.94-.31*y/.45];
  },M.metal,(u,v)=>coat(.04+.14*(1-v),windowInk),s*side>0);
 }
 b.grid(4,2,(u,v)=>[s*(2.27+.071*(u-.5)),-.472+.711*(v-.5),
  -2.736-.49*(v-.5)-.036*Math.sin(pi*u)],M.metal,'#a6b0ae',s>0);
 for(const j of [-1,1]){
   const rim=[[6.16,.427],[6.54,.454],[6.84,.449],[7.15,.427],[7.73,.386],[7.815,.381],
     [7.818,.322],[7.69,.302],[7.58,.275]];
   b.rings(32,rim,([z,r],a)=>[s*(2.592+.467*j+r*Math.cos(a)),-.392+.032*(z-6)+r*Math.sin(a),z],
    M.metal,([z,r])=>r<.335?'#374149':z>7.13?'#79888b':'#a8b0af',s<0);
   for(let k=0;k<16;k++)b.grid(2,3,(u,v)=>{
    const a=tau*(k+.04+.92*u)/16,z=7.14+.66*v+.038*v*Math.sin(pi*u),
     r=mix(.434,.389,v)+.009*Math.sin(pi*u);
    return [s*(2.592+.467*j+r*Math.cos(a)),-.392+.032*(z-6)+r*Math.sin(a),z];
   },M.metal,(u,v)=>coat(.18+.24*Math.sin(pi*u)+.24*(1-v),seal),s<0);
 }
}
export function buildSwanModel(){
 const M={body:standard('Aube satin pearl enamel',.47,.044),metal:standard('Aube pearl brushed metal',.41,.23),glass:standard('Aube salon glazing',.19,.085)};
 const b=batch();b.rings(72,hull,pearlSkin,M.body,pearlTone);
 // Dorsal sweep with the horizontal planes rooted partway up the fin.
 const eddy=silkRows([[.23,0,4.68,12.94,.342],[.77,0,5.57,13.02,.358],
 [1.12,0,7.30,13.09,.294],[1.41,0,7.95,13.12,.239],[2.43,0,9.12,13.19,.18],
 [3.19,0,10.01,13.25,.133],[4.26,0,11.25,13.327,.076],[4.33,0,11.39,13.29,.047]],3);
 feather(b,M.body,eddy,1,([y],a)=>coat(.63+.19*smooth(.70,4.14,y)+.056*Math.cos(a)),true);
 for(const s of [-1,1]){
  bellyShell(b,M,s);
  // Conform the rudder joints and two-colour star to both sides of
  // the tapered fin, without a texture or an extra draw call.
  const finAt=(y,z,lift)=>{
   const [_,x,f,a,w]=segment(eddy,y),t=clamp((z-f)/(a-f),.001,.999);
   return [s*(x+2*w*Math.sqrt(t*(1-t))*(1.25-.50*t)+lift),y,z];
  };
  b.grid(24,1,(u,v)=>{
   const y=mix(1.16,4.19,u),[_,x,f,a]=segment(eddy,y);
   return finAt(y,mix(f,a,.776)+v*.029,.009);
  },M.body,'#818f94',s<0);
  for(const [r,lift,color] of [[.789,.012,'#a44b47'],[.742,.019,'#faf9f2'],[.652,.026,'#ae3735']]){
   for(let k=0;k<10;k++){
    const edge=i=>{const a=i*pi/5,d=r*(i%2?.414:1);return [d*Math.cos(a),d*Math.sin(a)];};
    const a=edge(k),c=edge(k+1);
    b.grid(1,3,(u,v)=>{
     const t=.005+.995*v;
     return finAt(3.052+t*mix(a[0],c[0],u),11.555+t*mix(a[1],c[1],u),lift);
    },M.body,color,s>0);
   }
  }
  const tail=silkRows([[0,2.15,8.97,13.07,.172],[.64,2.14,9.49,13.17,.161],
   [2.0,2.115,10.66,13.41,.125],[3.23,2.076,11.72,13.62,.099],[4.22,2.04,12.57,13.80,.079],
   [4.90,2.012,13.16,13.92,.041],[4.98,2.011,13.28,13.912,.023]],3);
  feather(b,M.body,tail,s,(r,a)=>coat(.22+.61*smooth(-.48,.60,Math.sin(a))+.05*smooth(3.7,4.92,r[0])));
  for(const p of [[[-9.72,1.516],[-8.94,1.516],[-8.76,.657],[-9.38,.579]],
    [[-9.30,.53],[-8.73,.626],[-8.01,.68],[-8.24,.35]],[[-8.17,.351],[-7.95,.679],[-7.54,.65],[-7.58,.353]]])window(b,M,s,p);
  ribbon(b,M.body,s,-11.53,-6.10,z=>-.21+.045*Math.sin(.51*z),.031,'#afb4aa');
  ribbon(b,M.body,s,8.52,11.37,z=>-.28+.26*smooth(8.52,11.37,z),.028,'#acb7b3');
 }
 const plane=b.done('图-160（白天鹅）'),L=wing(M.body,-1),R=wing(M.body,1);plane.add(L,R);
 plane.userData.variant=plane.userData.aircraftId='swan';
 const d=observationRoom(),cockpit=d.g;
 const axes=new T.Vector3(0,0,1),finite=(x,v=0)=>Number.isFinite(x)?x:v;let elapsed=0,pose=0;
 const update=(flight={},dt=0,mode=0)=>{
   const h=clamp(finite(dt),0,.25);elapsed=(elapsed+h)%16;
   // A showroom breath, with an optional explicit display override; never
   // driven by speed, engine state or real swept-wing behaviour.
   const desired=Number.isFinite(flight?.displayWingPose)?clamp(flight.displayWingPose,0,1):.5-.5*Math.cos(tau*elapsed/16);
   pose+=(desired-pose)*-Math.expm1(-2.75*h);
   L.rotation.y=.45*pose;R.rotation.y=-.45*pose;
   if(mode===1){d.needle.quaternion.setFromAxisAngle(axes,-finite(flight?.bank)*pi/180);
     d.needle.position.y=d.rest-clamp(finite(flight?.pitchAngle),-16,16)*.0015;}
 };
 cockpit.userData.syncInstruments=f=>update(f,0,1);
 // Fixed shoulder wisps avoid detached free-air trails when the cosmetic
 // outer wings change pose. All four anchors remain on the static silhouette.
 const airflowAnchors={tip:hullAt(1,5.28,.06,.008),innerTip:hullAt(1,6.32,.11,.008),overWing:hullAt(1,1.18,.50,.008),nose:hullAt(1,-8.42,.64,.008)};
 const [tx,ty,tz]=airflowAnchors.tip;
 plane.userData.airflowAnchors={wingtipLeft:[-tx,ty,tz],wingtipRight:airflowAnchors.tip.slice()};
 return {plane,cockpit,camera:{seat:[-.34,.86,-7.72],chase:[1.55,8.5,36.8],look:[0,.55,-9.6],orbitDistance:45},airflowAnchors,update};
}
