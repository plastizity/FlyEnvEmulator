/* Original light aircraft, model space in metres, nose along -Z.
 * Colour boundaries share their positions and normals with the surface.
 * Each moving part keeps a rigid pivot. No texture loads or per-frame uploads.
 */
import * as T from './vendor/three.module.min.js';

const PI=Math.PI,TAU=2*PI,vec=p=>new T.Vector3(...p),up=vec([0,1,0]);
const mix=(a,b,t)=>a+(b-a)*t, clamp=(x,a,b)=>Math.max(a,Math.min(x,b));
const tyre='#202429',steel='#a4afb0',ink='#233246',cream='#fff1d3',amber='#ffb42c',
      teal='#087d83',white='#f2f6f5',vermilion='#db302c',navy='#152b4d',orange='#f76c2a';

function finishes(){
 const enamel=(name,roughness,metalness)=>new T.MeshStandardMaterial({name,vertexColors:true,side:T.DoubleSide,roughness,metalness});
 return {
  paint:enamel('Sport aviation lacquer',.41,.08),
  glass:enamel('Tinted canopy glazing',.21,.14),
  metal:enamel('Brushed metal and rubber',.54,.24),
  light:new T.MeshBasicMaterial({name:'Navigation lenses',vertexColors:true,side:T.DoubleSide})
 };
}

// Build one indexed draw per finish within a rigid part. Keep the local origin
// on its physical hinge, including the swept ailerons on the long sailplane.
function part(name,pivot=[0,0,0]){
 const group=new T.Group(),bins=new Map(),color=new T.Color();
 group.name=name;group.position.fromArray(pivot);
 function bin(finish){
  if(!bins.has(finish))bins.set(finish,{p:[],n:[],c:[],i:[]});
  return bins.get(finish);
 }
 function vertex(b,p,n,tint){
  b.p.push(p[0]-pivot[0],p[1]-pivot[1],p[2]-pivot[2]);
  b.n.push(n.x,n.y,n.z);
  color.set(tint);b.c.push(color.r,color.g,color.b);
  return b.p.length/3-1;
 }
 function solid(mat,tint,g,at){
  const b=bin(mat),start=b.p.length/3,p=new T.Vector3(),n=new T.Vector3(),offset=vec(at);
  for(let i=0;i<g.attributes.position.count;i++)
   vertex(b,p.fromBufferAttribute(g.attributes.position,i).add(offset).toArray(),n.fromBufferAttribute(g.attributes.normal,i),tint);
  for(const i of g.index.array)b.i.push(i+start);
  g.dispose();
 }
 // Smooth tangents extend across pigment boundaries, even on moving panels.
 // Returning no colour leaves a cutout for another part.
 function loft(mat,rows,paint,flip=false,closed=false,shade=null){
  const b=bin(mat),m=rows.length-1,n=rows[0].length-1,cache=new Map();
  function index(i,j,tint){
   const key=(i*(n+1)+j)+tint;
   let id=cache.get(key);
   if(id===undefined){
    const row=rows[i],next=j===n?(closed?1:n):j+1,prev=j===0?(closed?n-1:0):j-1;
    const tangent=vec(row[next]).sub(vec(row[prev]));
    const span=vec(rows[Math.min(m,i+1)][j]).sub(vec(rows[Math.max(0,i-1)][j]));
    const normal=tangent.cross(span).normalize();if(flip)normal.negate();
    id=vertex(b,row[j],normal,shade?shade(i,j):tint);cache.set(key,id);
   }
   return id;
  }
  for(let i=0;i<m;i++)for(let j=0;j<n;j++){
   const tint=typeof paint==='function'?paint(i,j):paint;
   if(!tint)continue;
   const a=index(i,j,tint),d=index(i+1,j,tint),c=index(i+1,j+1,tint),e=index(i,j+1,tint);
   if(flip)b.i.push(a,d,e,e,d,c);else b.i.push(a,e,d,e,c,d);
  }
 }
 function finish(){
  for(const [material,b] of bins){
   if(!b.i.length)continue;
   const g=new T.BufferGeometry();
   for(const [k,data] of [['position',b.p],['normal',b.n],['color',b.c]])g.setAttribute(k,new T.Float32BufferAttribute(data,3));
   g.setIndex(b.i);g.computeBoundingSphere();g.userData.preserveLODBoundaries=true;
   const mesh=new T.Mesh(g,material);mesh.name=material.name;group.add(mesh);
  }
  bins.clear();return group;
 }
 return {group,solid,loft,finish};
}
function egg(b,m,c,p,r,n=12){
 b.solid(m,c,new T.SphereGeometry(1,n,Math.max(6,n>>1)).scale(...r),p);
}
function block(b,m,c,p,d){b.solid(m,c,new T.BoxGeometry(...d),p);}
function rod(b,m,c,p,q,r,t=r,n=8){
 const a=vec(p),v=vec(q).sub(a),l=v.length();
 if(l<1e-6)return;
 const g=new T.CylinderGeometry(t,r,l,n);
 g.applyQuaternion(new T.Quaternion().setFromUnitVectors(up,v.normalize()));
 b.solid(m,c,g,a.lerp(vec(q),.5).toArray());
}
function strake(b,m,c,points,r){
 for(let j=1;j<points.length;j++)rod(b,m,c,points[j-1],points[j],r,r,6);
}

// Stations [z, half width, half height, centre y, squareness, stripe angle].
// A higher exponent rounds off the fabric-covered box sections at the tail.
function hull(b,mat,stations,colors){
 const bands=[0,7,9,10,18],profile=[];
 for(let j=0;j<18;j++){
  let k=0;while(j>=bands[k+1])k++;
  profile.push([k,(j-bands[k])/(bands[k+1]-bands[k])]);
 }
 profile.push([3,1]);
 const power=(x,e)=>Math.sign(x)*Math.abs(x)**e;
 for(const side of [-1,1]){
  const rings=stations.map(([z,w,h,y,e=1,a=0])=>{
   const angles=[-PI/2,a-.23,a+.02,a+.11,PI/2];
   return profile.map(([k,t])=>{
    const phi=mix(angles[k],angles[k+1],t);
    return [side*w*power(Math.cos(phi),e),y+h*power(Math.sin(phi),e),z];
   });
  });
  b.loft(mat,rings,(i,j)=>typeof colors==='function'?colors(i,j):colors[profile[j][0]],side<0);
 }
}

// A single crown shell with light-catching frames seated on its actual ribs.
// Canopy rows [z, half width, sill, height, cross-section exponent].
function canopy(b,m,rows,frames){
 const rings=rows.map(([z,w,y,h,e=1])=>Array.from({length:17},(_,j)=>{
  const a=PI*j/16;
  return [w*Math.sign(Math.cos(a))*Math.abs(Math.cos(a))**e,y+h*Math.sin(a)**e,z];
 }));
 const shade=['#152934','#1a3040','#203f50','#2e5263','#3a6478','#496f82','#4a7287','#547c8f','#5a8396'];
 b.loft(m.glass,rings,white,false,false,(_,j)=>shade[Math.min(j,16-j)]);
 for(const [i,color,w] of frames)strake(b,m.paint,color,rings[i],w);
 for(const k of [0,16])strake(b,m.metal,ink,rings.map(row=>row[k]),.017);
 return rings;
}

// Airfoil stations [span, y, leading z, trailing z, thickness / chord].
// The leading edge is rounded, maximum thickness forward of mid-chord.
// On the fin span is height, with the same section rotated to point upright.
function point(st,s,u,surface,camber=0,fin=false){
 const [x,y,z,end,t]=st,chord=end-z;
 const half=t*(1.39-.99*u)*Math.sqrt(Math.max(0,u*(1-u)));
 const h=y+chord*(4*camber*u*(1-u)+surface*half);
 return fin?[h,x,z+u*chord]:[s*x,h,z+u*chord];
}
const hinge=.74;
const chord=[0,.012,.045,.10,.18,.27,.36,.45,.54,.63,.706,.725,hinge,.762,.86,.944,1];
const arc=chord.slice(1).reverse().map(u=>-u).concat(chord);
function hingePart(rig,name,p,q,control){
 const b=part(name,p),axis=vec(q).sub(vec(p)).normalize();
 rig.controls.push({b,axis,control});return b;
}
function foil(rig,st,{paint,start=0,end=st.length-1,camber=.014,fin=false,elevator=false,rays=false}){
 const {body,m}=rig;
 let shared;
 if(elevator)shared=hingePart(rig,'Elevator',point(st[0],-1,hinge,0),point(st[0],1,hinge,0),'pitch');
 for(const side of fin?[1]:[-1,1]){
  const section=(i,t,h)=>point(st[i],side,t,h,camber,fin);
  const mover=shared||hingePart(rig,fin?'Rudder':side<0?'Port aileron':'Starboard aileron',
    section(start,hinge,0),section(end,hinge,0),fin?'yaw':'roll');
  const rows=st.map((s,i)=>arc.map(a=>{
   let u=Math.abs(a);
   if(rays&&u>=.10&&u<=.63)u=mix(u,.36,.79*(1-s[0]/st.at(-1)[0]));
   return section(i,u,Math.sign(a));
  }));
  const flip=fin||side<0;
  for(const moving of [false,true]){
   const target=moving?mover:body;
   target.loft(m.paint,rows,(i,j)=>{
    const u=Math.abs((arc[j]+arc[j+1])*.5),active=i>=start&&i<end;
    if(moving!==(active&&u>hinge))return null;
    if(active&&u>.725&&u<.762)return ink;
    return paint(i,u);
   },flip);
   // Close both cut faces at the hinge so deflected controls never expose
   // an open shell to a camera looking down the wing.
   target.loft(m.paint,st.slice(start,end+1).map((_,i)=>[section(i+start,hinge,-1),section(i+start,hinge,1)]),
    ink,moving!==flip);
  }
  const cap=i=>chord.slice(1,-1).map(t=>[section(i,t,-1),section(i,t,1)]);
  body.loft(m.paint,cap(st.length-1),paint(st.length-2,.5),flip);
  for(const i of [start,end]){
   const cut=cap(i).filter((_,j)=>chord[j+1]>=hinge);
   mover.loft(m.paint,cut,ink,flip!==(i===start));
  }
 }
}
function navigation(rig,st,tail){
 const {body:b,m}=rig;
 for(const s of [-1,1]){
  const p=point(st.at(-2),s,.27,.7),r=st.at(-1)[0]-st.at(-2)[0];
  egg(b,m.light,s<0?'#ff4246':'#47ffac',p,[r,Math.min(.033,1.4*r),Math.min(.058,1.9*r)],10);
 }
 egg(b,m.light,'#fff7d6',tail,[.043,.035,.050],8);
}
function anchors(st,inner,nose,camber){
 const on=(i,u)=>point(st[i],1,u,1,camber);
 return {tip:on(st.length-2,.994),innerTip:on(st.length-3,.994),overWing:on(inner,.38),nose};
}

function wheel(b,m,x,y,z,r,width,hub){
 const g=new T.TorusGeometry(.69*r,.31*r,10,24).rotateY(PI/2).scale(width/(.62*r),1,1);
 b.solid(m.metal,tyre,g,[x,y,z]);
 const axle=(d1,d2,radius,color)=>rod(b,m.metal,color,[x+width*d1,y,z],[x+width*d2,y,z],radius*r,radius*r,16);
 axle(-.34,.34,.5,ink);axle(-.39,.39,.37,steel);axle(-.43,.43,.27,hub);axle(-.48,.48,.10,steel);
}
function tailwheel(b,m,p,q,r){
 const [x,y,z]=q;
 rod(b,m.metal,ink,p,q,.031);
 wheel(b,m,x,y,z,r,.072,steel);
}

// Twisted, tapered blades. The glider's blades have separate transverse
// pivots at the spinner so they clear the nose when the motor winds down.
function propeller(rig,hub,radius,count,cap,tip,folding=false){
 const {body:b,m}=rig,[,y,z]=hub;
 const spinner=part('Propeller',hub),size=folding?.156:.218;
 spinner.group.userData.propeller=true;rig.spinner=spinner;
 rod(b,m.metal,ink,[0,y,z+.05],[0,y,z+.14],size*.68,size*.78,20);
 rod(spinner,m.paint,cap,[0,y,z+.052],[0,y,z-.058],size,size*.91,24);
 rod(spinner,m.paint,cap,[0,y,z-.058],[0,y,z-.155],size*.91,size*.6,24);
 egg(spinner,m.paint,cap,[0,y,z-.141],[.65*size,.65*size,.125],16);
 const sections=[[.16,.047,0,.56],[.31,.082,0,.45],[.56,.088,.024,.34],[.81,.073,.052,.25],
  [.87,.067,.061,.24],[.91,.06,.069,.22],[.98,.048,.084,.19],[1,.023,.089,.18]];
 for(let i=0;i<count;i++){
  const angle=TAU*i/count,sin=Math.sin(angle),cos=Math.cos(angle);
  const root=folding?.162:0;
  const blade=folding?part('Folding blade'):spinner;
  if(folding)rod(spinner,m.paint,ink,[-.031,y+root*cos,z],[.031,y+root*cos,z],.041);
  const rings=sections.map(([span,w,sweep,twist])=>Array.from({length:11},(_,j)=>{
    const a=TAU*j/10,k=w*Math.cos(a)*(folding?.78:1),h=.013*Math.sin(a)*(1.4-span);
    const x=radius*(sweep+k*Math.cos(twist)-h*Math.sin(twist)),dy=folding?(radius-root)*(span-.16)/.84:radius*span,dz=radius*(k*Math.sin(twist)+h*Math.cos(twist));
    return folding?[x,dy,dz]:[x*cos-dy*sin,y+dy*cos+x*sin,z+dz];
  }));
  blade.loft(m.paint,rings,j=>j===4?cream:j>4?tip:tyre,true,true);
  if(folding){
   const mount=new T.Group();mount.rotation.z=angle;
   const leaf=blade.finish();leaf.position.y=root;
   mount.add(leaf);spinner.group.add(mount);rig.blades.push(leaf);
  }
 }
}

function bush(rig){
 const {body:b,m}=rig;
 // High-lift wing, blunt tips and dark walkways above the cockpit.
 const wing=[[.001,.98,-1.13,.65,.146],[.52,.98,-1.13,.65,.146],[.61,.98,-1.13,.65,.146],
  [2.64,1.03,-1.10,.64,.14],[3.13,1.04,-1.09,.64,.14],[4.65,1.09,-1.05,.62,.135],
  [4.82,1.094,-1.046,.617,.135],[4.91,1.10,-1.044,.616,.135],[5.34,1.11,-1.029,.611,.132],
  [5.57,1.12,-1.014,.61,.13],[5.79,1.13,-.91,.54,.121],[5.88,1.13,-.74,.38,.087],[5.90,1.13,-.53,.19,.035]];
 foil(rig,wing,{start:4,end:9,camber:.022,paint:(i,u)=>{
  if(i===1||i===5||i>=9)return ink;
  if(i===6)return cream;
  if(i<4&&u>.725&&u<.762)return ink;
  return i===0&&u<.54?'#324958':amber;
 }});
 const tail=[[.035,.29,3.02,4.18,.09],[.65,.29,3.08,4.024,.094],[1.33,.29,3.24,3.97,.09],
  [1.48,.29,3.34,3.935,.083],[1.56,.29,3.52,3.81,.07],[1.58,.29,3.62,3.71,.03]];
 foil(rig,tail,{elevator:true,end:3,camber:0,paint:i=>i>=3?ink:i===2?cream:amber});
 const fin=[[.22,0,2.75,4.35,.082],[.58,0,3.15,4.27,.092],[1.13,0,3.39,4.18,.102],
  [1.19,0,3.42,4.158,.105],[1.38,0,3.54,4.105,.103],[1.475,0,3.64,4.03,.092],[1.5,0,3.76,3.89,.06]];
 foil(rig,fin,{fin:true,end:4,camber:0,paint:i=>i>2?ink:i===2?cream:amber});
 navigation(rig,wing,[0,1.47,3.81]);
 // Box-section fabric fuselage, tapered root fairing and upswept pinstripe.
 hull(b,m.paint,[[-2.96,.33,.32,.056,.85,-.39],[-2.84,.442,.417,.01,.73,-.38],
  [-2.45,.46,.45,.004,.70,-.34],[-1.56,.50,.467,-.02,.67,-.32],[-1.34,.544,.441,-.063,.63,-.32],
  [-.86,.575,.407,-.121,.55,-.24],[.32,.584,.404,-.114,.54,-.16],[.82,.548,.401,-.077,.55,-.18],
  [1.24,.462,.39,-.004,.61,-.16],[1.56,.393,.358,.039,.68,-.12],[2.03,.315,.293,.092,.70,-.01],
  [2.68,.22,.217,.151,.73,.14],[3.59,.113,.133,.183,.8,.30],[4.08,.029,.063,.198,.94,.36]],
  [ink,cream,ink,amber]);
 const cockpit=canopy(b,m,[[-1.52,.405,.31,.10,.73],[-1.39,.529,.308,.21,.68],[-.85,.544,.268,.735,.40],
  [-.11,.559,.264,.759,.36],[.56,.543,.259,.734,.38],[1.14,.447,.316,.42,.57],[1.52,.302,.331,.04,.89]],
  [[1,ink,.026],[2,amber,.025],[3,amber,.031],[4,ink,.029],[5,amber,.03]]);
 strake(b,m.paint,amber,cockpit.map(r=>r[8]),.019);
 egg(b,m.paint,amber,[0,.056,-2.947],[.34,.318,.062],18);
 for(const s of [-1,1]){
  // Raised filler caps, hinged inspection covers and a door latch.
  const cap=[s*1.136,1.16,-.51];
  rod(b,m.metal,ink,[cap[0],1.124,cap[2]],cap,.107,.087,16);
  rod(b,m.metal,steel,cap,[cap[0],1.172,cap[2]],.067,.063,14);
  block(b,m.metal,ink,[s*.575,.11,-.218],[.037,.074,.216]);
  for(const z of [-.74,-.56])rod(b,m.metal,steel,[s*.559,.19,z],[s*.559,.29,z],.014);
  // V lift struts with short jury braces.

  const foot=[s*.51,-.33,-.69];
  for(const z of [-.82,.37]){
   const wingJoint=[3.64*s,1.012,z];
   rod(b,m.paint,amber,foot,wingJoint,.043,.031);
   rod(b,m.metal,ink,[s*1.98,.30,mix(foot[2],z,.47)],[s*1.98,.976,z],.017);
  }
  rod(b,m.metal,ink,[1.98*s,.30,-.76],[1.98*s,.30,-.192],.016);
  rod(b,m.metal,steel,[s*.56,-.41,-.99],[s*.96,-.282,-.9],.022);
  block(b,m.metal,ink,[s*.78,-.275,-.58],[.16,.048,.49]);
  block(b,m.metal,steel,[s*.59,.094,-.19],[.03,.047,.139]);
  // Split axles, shock cords, tundra tyres and tail spring.
  const axle=[s*1.074,-1.045,-.776];
  for(const z of [-1.255,.20])rod(b,m.metal,ink,[s*.428,-.366,z],axle,.053,.04);
  rod(b,m.metal,steel,[s*.156,-.405,-.83],axle,.033);
  rod(b,m.paint,amber,[s*.156,-.405,-.83],[s*.66,-.755,-.8],.064);
  wheel(b,m,...axle,.435,.35,amber);
  // Cowling openings, cheek exhausts and landing lights.
  egg(b,m.metal,tyre,[s*.246,.091,-2.945],[.136,.113,.069]);
  for(let j=0;j<4;j++)block(b,m.metal,ink,[s*.461,.029,-2.44+.097*j],[.037,.253,.056]);
  rod(b,m.metal,ink,[s*.326,-.284,-2.404],[s*.412,-.571,-2.19],.062,.05);
  egg(b,m.light,'#fff4c6',[s*4.07,1.078,-1.046],[.102,.05,.046],10);
  rod(b,m.metal,steel,[s*.037,1.06,3.65],[s*1.12,.311,3.61],.012);
 }
 tailwheel(b,m,[0,.072,3.63],[0,-.237,3.94],.137);
 rod(b,m.metal,ink,[0,1.022,.18],[0,1.528,.339],.016,.007);
 rod(b,m.metal,ink,[0,1.012,.44],[0,1.123,.44],.074,.055);
 egg(b,m.light,'#f2492e',[0,1.149,.44],[.046,.067,.046],8);
 propeller(rig,[0,.051,-3.084],1.079,2,amber,amber);
 return {camera:{seat:[-.22,.64,-.52],chase:[.68,3.25,12.2],look:[0,.23,-4.5],orbitDistance:16.8},
  airflowAnchors:anchors(wing,3,[.409,.176,-2.806],.022)};
}

function sailplane(rig){
 const {body:b,m}=rig;
 // Slender gull wing with integral upturned winglets and orange visibility tips.
 const wing=[[.19,.018,-.535,.624,.13],[.57,.028,-.556,.61,.123],[1.46,.104,-.54,.56,.12],
  [3.32,.248,-.482,.463,.116],[4.79,.354,-.412,.398,.113],[5.26,.399,-.392,.39,.111],
  [6.9,.567,-.283,.286,.104],[7.13,.593,-.26,.276,.105],[7.25,.607,-.246,.27,.106],
  [7.58,.646,-.201,.25,.10],[8.33,.748,-.107,.215,.103],[8.63,.79,-.057,.198,.115],
  [8.79,.837,-.013,.19,.119],[8.86,.961,.044,.211,.125],[8.94,1.224,.154,.264,.137],
  [8.991,1.327,.222,.282,.116],[9,1.342,.254,.278,.10]];
 foil(rig,wing,{start:5,end:11,camber:.012,paint:(i,u)=>{
  if(i===6||i>=12&&i<=13)return teal;
  if(i===8||i===11||i>=14)return orange;
  if(i>=2&&i<5&&u>.725&&u<.762)return '#62828b';
  return white;
 }});
 const fin=[[.126,0,3.76,5.2,.087],[.376,0,4.042,5.166,.09],[.666,0,4.266,5.146,.098],
  [.744,0,4.307,5.141,.099],[1.106,0,4.461,5.101,.101],[1.288,0,4.527,5.08,.104],[1.46,0,4.602,5.047,.101]];
 foil(rig,fin,{fin:true,end:5,camber:0,paint:i=>i===1?orange:i===3?teal:white});
 const tail=[[.029,1.429,4.477,5.14,.106],[.64,1.429,4.575,5.106,.099],[1.143,1.429,4.687,5.067,.093],
  [1.31,1.429,4.725,5.054,.088],[1.366,1.429,4.794,4.986,.079],[1.4,1.429,4.871,4.926,.04]];
 foil(rig,tail,{elevator:true,end:3,camber:0,paint:i=>i>=3?orange:i===2?teal:white});
 navigation(rig,wing,[0,1.465,4.857]);

 // Hinged airbrakes fold flush with the slope of each upper surface.
 for(const s of [-1,1]){
  const strip=(dy,range)=>[wing[2],wing[3]].map(st=>range.map(u=>{
   const q=point(st,s,u,1,.012);q[1]+=dy;return q;
  }));
  const blade=strip(.005,[.54,.63,.69,.706]);
  const brake=hingePart(rig,s<0?'Port airbrake':'Starboard airbrake',blade[0][0],blade[1][0],'brake');
  b.loft(m.paint,strip(.002,[.53,.63,.713]),ink,s<0);
  brake.loft(m.paint,blade,(_,j)=>j<2?teal:orange,s<0);
  brake.loft(m.paint,strip(.001,[.54,.63,.69,.706]),ink,s>0);
 }
 hull(b,m.paint,[[-2.21,.147,.15,.028,1,-.14],[-2.131,.211,.199,.012,1,-.13],
  [-1.932,.289,.261,-.021,1,-.12],[-1.611,.353,.34,-.077,.974,-.14],[-1.308,.399,.388,-.101,.965,-.16],
  [-.823,.416,.417,-.086,.965,-.146],[-.469,.397,.438,-.048,.976,-.119],[-.21,.376,.438,-.031,.982,-.089],
  [.19,.336,.403,.003,1,-.012],[.527,.293,.353,.033,1,.119],[.94,.24,.283,.071,1,.213],
  [1.53,.175,.205,.122,1,.28],[2.258,.124,.147,.176,1,.27],[3.38,.098,.112,.215,1,.19],
  [3.87,.09,.103,.231,1,.048],[4.409,.078,.096,.24,1,-.028],[4.985,.015,.029,.231,1,-.059]],
  [white,teal,orange,white]);
 canopy(b,m,[[-2.081,.123,.159,.027],[-1.934,.213,.157,.187],[-1.711,.287,.151,.348],
  [-1.48,.328,.155,.451],[-1.22,.368,.16,.516],[-.999,.38,.166,.53],[-.789,.373,.18,.51],
  [-.451,.345,.201,.407],[-.19,.316,.22,.296],[.172,.28,.257,.135],[.336,.231,.284,.044]],
  [[1,white,.012],[7,teal,.013],[9,white,.021]]);
 for(const s of [-1,1]){
  rod(b,m.metal,ink,[s*.369,.175,-1.112],[s*.376,.175,-.731],.012);
  for(let j=0;j<3;j++)block(b,m.metal,ink,[s*(.236+j*.025),.017,-2.071+.064*j],[.017,.084,.023]);
 }
 wheel(b,m,0,-.511,-.069,.219,.161,steel);
 egg(b,m.paint,teal,[0,-.386,-.063],[.148,.142,.386]);
 tailwheel(b,m,[0,.205,4.309],[0,.084,4.442],.076);
 propeller(rig,[0,.014,-2.334],.703,2,white,orange,true);
 return {camera:{seat:[0,.39,-1.10],chase:[.62,3.24,16.4],look:[0,.18,-5.39],orbitDistance:22.4},
  airflowAnchors:anchors(wing,3,[.241,.088,-1.94],.012)};
}

function aerobat(rig){
 const {body:b,m}=rig;
 // Staggered biplane, different upper and lower spans. Three cream rays
 // flare out from the cockpit centre, bounded by a navy wingtip.
 const top=[[.001,1.2,-1.491,-.382,.137],[.374,1.2,-1.482,-.364,.138],[.85,1.2,-1.469,-.334,.14],
  [1.28,1.2,-1.448,-.324,.139],[2.31,1.2,-1.417,-.298,.135],[2.79,1.2,-1.38,-.297,.133],
  [2.87,1.2,-1.367,-.299,.13],[3.086,1.2,-1.318,-.328,.125],[3.226,1.2,-1.238,-.38,.107],
  [3.322,1.2,-1.118,-.491,.090],[3.35,1.2,-.911,-.642,.045]];
 const lower=top.map(([x,,z,t,h])=>[.938*x,-.263+x*.028,z*.89+.634,t*.89+.641,h]);
 const rays=(i,u)=>{
  if(i>=7)return navy;
  if(i===6)return cream;
  if(i===5)return vermilion;
  if(i===0)return navy;
  if(u>.10&&u<.18||u>.27&&u<.36||u>.45&&u<.54)return cream;
  return u>.63&&u<.706?navy:vermilion;
 };
 for(const wing of [top,lower])foil(rig,wing,{start:3,end:7,camber:0,rays:true,paint:rays});
 const tail=[[.048,.136,1.717,2.88,.098],[.679,.136,1.857,2.831,.091],[.986,.136,1.964,2.79,.093],
  [1.174,.136,2.055,2.758,.094],[1.296,.136,2.217,2.701,.084],[1.368,.136,2.323,2.574,.069],[1.39,.136,2.414,2.501,.041]];
 foil(rig,tail,{elevator:true,end:3,camber:0,paint:(i,u)=>i>=4?navy:i===3||u>.45&&u<.54?cream:vermilion});
 const fin=[[.064,0,1.673,3.025,.086],[.383,0,1.967,3.01,.097],[.59,0,2.032,2.98,.098],
  [.78,0,2.094,2.954,.102],[.968,0,2.164,2.91,.112],[1.144,0,2.254,2.848,.123],
  [1.262,0,2.364,2.764,.126],[1.317,0,2.48,2.643,.097]];
 foil(rig,fin,{fin:true,end:5,camber:0,paint:(i,u)=>{
  if(i===0||i>=5)return vermilion;
  const band=+(u>.18)+ +(u>.36)+ +(u>.54)+ +(u>hinge);
  return (band+i)%2?cream:navy;
 }});
 navigation(rig,top,[0,1.318,2.555]);
 hull(b,m.paint,[[-2.291,.461,.462,.026,1,-.21],[-2.251,.543,.533,.029,1,-.19],
  [-2.166,.586,.576,.027,1,-.173],[-1.778,.591,.587,.021,1,-.16],[-1.689,.586,.582,.021,1,-.148],
  [-1.63,.55,.56,.014,.99,-.137],[-1.341,.514,.528,.002,.946,-.108],[-.91,.484,.503,-.004,.882,-.138],
  [-.417,.471,.478,-.032,.854,-.26],[.162,.456,.452,-.053,.849,-.35],[.645,.422,.433,-.043,.849,-.27],
  [1.021,.364,.413,-.011,.879,-.05],[1.262,.319,.378,.034,.903,.162],[1.564,.257,.302,.059,.945,.278],
  [2.151,.158,.202,.085,.982,.426],[2.602,.094,.123,.108,1,.462],[2.936,.027,.068,.123,1,.386]],
  (i,j)=>i<1?navy:i===1||i===3?cream:i<=4?vermilion:j<7?navy:j<9?cream:j<10?navy:vermilion);
 const bubble=canopy(b,m,[[-.593,.229,.301,.084],[-.298,.355,.259,.364],[-.14,.391,.25,.49],
  [.078,.402,.24,.599],[.295,.396,.234,.631],[.514,.379,.231,.604],[.784,.334,.236,.504],
  [1.059,.277,.263,.361],[1.346,.229,.291,.157],[1.619,.132,.311,.028]],
  [[0,navy,.027],[2,vermilion,.027],[6,navy,.026],[8,vermilion,.025]]);
 strake(b,m.paint,navy,bubble.slice(6).map(r=>r[8]),.019);
 // Radial intake, pushrod fairings and exhaust stubs.
 rod(b,m.metal,ink,[0,.026,-2.307],[0,.026,-2.24],.449,.45,28);
 for(let j=0;j<9;j++){
  const a=j*TAU/9,p=r=>[r*Math.cos(a),.026+r*Math.sin(a),-2.316];
  rod(b,m.metal,steel,p(.245),p(.417),.036,.067);
  rod(b,m.metal,tyre,p(.29),p(.339),.054,.060);
 }
 for(const s of [-1,1]){
  // Cabane and interplane N-struts, paired flying and landing wires.
  const a=[s*2.33,1.201,-1.17],d=[s*2.33,1.2,-.603],e=[s*2.181,-.202,-.414],h=[s*2.182,-.201,.109];
  for(const [v,w] of [[a,e],[d,h],[d,e]])rod(b,m.paint,navy,v,w,.028);
  for(const [v,w] of [[a,[s*.38,-.244,-.39]],[h,[s*.414,1.203,-.571]]])rod(b,m.metal,steel,v,w,.009);
  for(const [z,w] of [[-1.317,-1.189],[-.29,-.624],[-1.17,-.624]])
   rod(b,m.paint,navy,[s*.32,.206,z],[s*.636,1.201,w],.027);
  rod(b,m.metal,ink,[s*2.474,-.188,.285],[s*2.593,1.201,-.403],.017);
  rod(b,m.metal,tyre,[s*.348,-.343,-1.854],[s*.426,-.54,-1.548],.064);
  const axle=[s*.878,-1.01,-.744];
  for(const z of [-1.275,-.127])rod(b,m.paint,vermilion,[s*.343,-.281,z],axle,.062,.054);
  wheel(b,m,...axle,.26,.168,navy);
  egg(b,m.paint,vermilion,[s*.878,-.921,-.716],[.171,.223,.489],16);
  egg(b,m.paint,cream,[s*.878,-.897,-.742],[.18,.066,.475],14);
  egg(b,m.paint,navy,[s*1.019,-.934,-.742],[.046,.040,.262],12);
 }
 tailwheel(b,m,[0,.008,2.314],[0,-.299,2.547],.118);
 propeller(rig,[0,.026,-2.498],1.073,3,cream,vermilion);
 return {camera:{seat:[0,.65,.26],chase:[.44,2.3,8.35],look:[0,.17,-3.19],orbitDistance:11.86},
  airflowAnchors:anchors(top,3,[.471,.285,-2.133],0)};
}

const builders={bush,sailplane,aerobat};
export function buildSportAircraft(id){
 if(!Object.hasOwn(builders,id))throw new RangeError('Unknown sport aircraft: '+id);
 const rig={body:part(id),m:finishes(),controls:[],blades:[]};
 const {camera,airflowAnchors}=builders[id](rig);
 const {controls,blades}=rig,plane=rig.body.finish(),prop=rig.spinner.finish();
 plane.add(prop);
 for(const c of controls){plane.add(c.b.finish());c.angle=0;}
 const {tip}=airflowAnchors;
 Object.assign(plane.userData,{aircraftId:id,variant:id,
  airflowAnchors:{wingtipLeft:[-tip[0],tip[1],tip[2]],wingtipRight:tip.slice()}});
 // Read only the game's measured response. The exterior never drives the
 // controls, simulation clock or the flight dynamics.
 function update(f,dt,mode){
  if(mode===1||!Number.isFinite(dt)||dt<=0)return;
  const h=Math.min(dt,.2),power=clamp(Number(f?.enginePower??f?.throttle)||0,0,1);
  const rpm=Number.isFinite(f?.engineRPM)?f.engineRPM:blades.length?2400*Math.sqrt(power):477+2173*power;
  prop.rotation.z=(prop.rotation.z-h*44*clamp(rpm/2650,0,1))%TAU;
  if(blades.length){
   const stow=1-clamp(rpm/450,0,1);
   // Park horizontally so neither folded blade intersects the canopy.
   const park=PI/2-prop.rotation.z;
   prop.rotation.z+=(park-PI*Math.round(park/PI))*(1-Math.exp(-11*h*stow));
   for(const leaf of blades)leaf.rotation.x=mix(leaf.rotation.x,1.256*stow,1-Math.exp(-6*h));
  }
  const roll=.40*clamp((f?.rates?.z||0)/(f?.profile?.rollRate||1),-1,1);
  const pitch=-.38*clamp((f?.rates?.x||0)/.39,-1,1);
  const yaw=-.46*clamp((f?.rates?.y||0)/.34,-1,1);
  const blend=1-Math.exp(-15*h);
  for(const c of controls){
   const target=c.control==='brake'?(f?.airbrake?-Math.sign(c.axis.x)*1.29:0):
      c.control==='pitch'?pitch:c.control==='yaw'?yaw:roll;
   c.angle=mix(c.angle,target,blend);
   c.b.group.setRotationFromAxisAngle(c.axis,c.angle);
  }
 }
 return {plane,camera,airflowAnchors,update};
}
