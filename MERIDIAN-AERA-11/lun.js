// Lun | unarmed maritime game exterior, +Y up, -Z forward. All dimensions
// and surfaces are authored for the scene, with the waterline at local y=0.
import * as T from './vendor/three.module.min.js';
const tau=Math.PI*2,lerp=(a,b,t)=>a+(b-a)*t,blend=(a,b,t)=>a.map((v,i)=>lerp(v,b[i],t));
const silver='#a6b2b5',light='#c4cdcd',shadow='#75858d',edge='#657982',dark='#283841';
function sample(rows,z){
 let k=0;while(k+2<rows.length&&rows[k+1][0]<z)k++;
 const a=rows[k],b=rows[k+1];return blend(a,b,Math.max(0,Math.min(1,(z-a[0])/(b[0]-a[0]))));
}
function smooth(rows,n){
 const slope=(i,c)=>(rows[i+1][c]-rows[i][c])/(rows[i+1][0]-rows[i][0]);
 const d=(i,c)=>{if(!i)return slope(0,c);if(i===rows.length-1)return slope(i-1,c);
  const a=slope(i-1,c),b=slope(i,c);return a*b<=0?0:2*a*b/(a+b)};
 const out=[];
 for(let i=0;i<rows.length-1;i++)for(let j=0;j<n;j++){
  const u=j/n,a=rows[i],b=rows[i+1],h=b[0]-a[0];
  out.push(a.map((v,k)=>lerp(v,b[k],u*u*(3-2*u))+h*u*(1-u)*((1-u)*d(i,k)-u*d(i+1,k))));
 }return out.concat([rows.at(-1)]);
}
function workshop(){
 const parts=new Map(),color=new T.Color();
 function grid(key,n,m,xyz,paint,flip=false,closed=false,caps=false,disc=false){
  if(!parts.has(key))parts.set(key,{p:[],c:[],i:[]});
  const {p,c,i}=parts.get(key),w=closed?n:n+1,base=p.length/3;
  const tri=(a,b,d)=>flip?i.push(a,d,b):i.push(a,b,d);
  for(let j=0;j<=m;j++)for(let k=0;k<w;k++){
   if(disc&&j===0&&k>0)continue;
   const q=xyz(k/n,j/m,j,k);p.push(...q);
   color.set(typeof paint==='function'?paint(k/n,j/m,j,k,q):paint);c.push(color.r,color.g,color.b);
   if(disc&&j===0){
    for(let t=0;t<n;t++)tri(base,base+1+(t+1)%n,base+1+t);
   }else if(j<m&&k<n){
    const start=base+j*w-(disc?w-1:0),a=start+k,b=start+(k+1)%w;
    tri(a,b,a+w);tri(b,b+w,a+w);
   }
  }
  if(caps)for(const j of [0,m]){
   const a=base+j*w,center=p.length/3,q=[0,0,0];
   for(let k=0;k<w;k++)for(let t=0;t<3;t++)q[t]+=p[(a+k)*3+t]/w;
   p.push(...q);c.push(...c.slice(3*a,3*a+3));
   for(let k=0;k<w;k++){const b=a+k,d=a+(k+1)%w;j===0?tri(center,d,b):tri(center,b,d)}
  }
 }
 function finish(){
  const g=new T.Group();g.name='Lun';g.userData.aircraftId=g.userData.vehicleId='lun';g.userData.noAircraftAirflow=true;
  for(const [key,{p,c,i}] of parts){
   const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(p,3));
   geo.setAttribute('color',new T.Float32BufferAttribute(c,3));geo.setIndex(i);geo.computeVertexNormals();geo.computeBoundingSphere();
   const mat=new T.MeshStandardMaterial({name:'Lun '+key,vertexColors:true,side:T.DoubleSide,
    roughness:key==='glass'?.17:key==='alloy'?.37:.57,metalness:key==='alloy'?.52:.09});
   const mesh=new T.Mesh(geo,mat);mesh.name=mat.name;g.add(mesh);
  }return g;
 }
 return {grid,finish};
}
// Drawing of a cross section. Negative heights refer to the keel depth,
// positive heights to the crown. The hard turn at the chine stays explicit.
const half=[[0,1],[.26,.978],[.5,.898],[.705,.773],[.843,.612],[.922,.45],
 [.971,.252],[.996,.09],[1,0],[.988,-.114],[.955,-.345],[.902,-.53],
 [.939,-.606],[.797,-.654],[.57,-.77],[.242,-.899],[0,-1]];
function section([z,w,top,belt,base],p,s=1,off=0){
 const k=Math.min(15,Math.max(0,Math.floor(p))),[a,h]=blend(half[k],half[k+1],p-k);
 return [s*a*(w+off),belt+h*(h>0?top-belt+off:belt-base+off),z];
}
function hull(b){
 // Foredeck, raised bridge, long roof, rising stern. The two central rows
 // at the aft waterline give the underside a visible transverse step.
 const rows=smooth([
  [-22.55,.048,1.19,1.075,.95],[-22.29,.418,1.54,1.05,.54],
  [-21.68,.993,1.95,.985,-.035],[-20.58,1.405,2.30,.929,-.49],
  [-19.3,1.645,2.46,.911,-.755],[-18.61,1.74,2.66,.911,-.84],
  [-17.63,1.865,3.54,.908,-.96],[-17.14,1.918,3.735,.9,-1.027],
  [-15.59,2.005,3.785,.875,-1.147],[-12.45,2.111,3.656,.85,-1.25],
  [-7.75,2.173,3.523,.845,-1.30],[-2.9,2.19,3.50,.85,-1.30],
  [2.80,2.177,3.475,.862,-1.274],[3.05,2.17,3.471,.864,-1.256],
  [3.15,2.162,3.47,.867,-.818],[6.91,2.049,3.423,.951,-.46],
  [9.68,1.899,3.367,1.107,-.045],[12.75,1.641,3.34,1.447,.49],
  [15.67,1.281,3.32,1.838,1.15],[18.61,.86,3.34,2.274,1.899],
  [20.44,.502,3.29,2.552,2.262],[21.42,.11,2.941,2.806,2.699]
 ],3);
 b.grid('paint',32,rows.length-1,(u,v,j,k)=>section(rows[j],k<=16?k:32-k,k<=16?1:-1),
  (u,v,j,k,q)=>q[1]<-.06?'#424e58':k<5||k>27?light:k===12||k===20?shadow:silver,true,true,true);
 for(const s of [-1,1]){
  const point=(z,t,d)=>section(sample(rows,z),t,s,d);
  // Four front facets and side panes, set on the same cross sections as the roof.
  for(const [a,d,z0,z1,z2,z3] of [
   [.07,1.48,-18.35,-18.24,-17.64,-17.61],[1.59,2.84,-18.221,-17.739,-17.55,-17.33],
   [2.978,4.17,-17.526,-16.998,-17.18,-16.63]]){
   b.grid('glass',6,4,(u,v)=>point(lerp(lerp(z0,z1,u),lerp(z2,z3,u),v),lerp(a,d,u),.028),'#243943',s>0);
  }
  for(const [z0,z1] of [[-16.58,-15.75],[-15.61,-14.974]]){
   b.grid('glass',5,4,(u,v)=>point(lerp(z0,z1,v)-.17*u,lerp(3.08,4.26,u),.028),'#243943',s>0);
  }
  // Paint bands and inset inspection lights along both flanks.
  for(const [a,d,k,w,tint] of [[-21.91,17.74,8.15,.39,edge],[-21.41,16.05,8.62,.135,'#b45642'],[-20.83,15.68,6.57,.15,'#d7dfdd']]){
   // The stripe is linear between the same sampled hull stations.
   const line=[a,...rows.filter(r=>r[0]>a&&r[0]<d).map(r=>r[0]),d];
   b.grid('paint',line.length-1,1,(u,v,j,i)=>point(line[i],k+v*w,.021),tint,s<0);
  }
  for(const z of [-13.84,-11.7,-9.75,-7.8,-5.86,-3.94,-2.01,.01,2,4.15,6.25,8.29,10.23,12.12]){
   b.grid('glass',12,1,(u,v)=>point(z+.166*v*Math.cos(u*tau),5.05+.29*v*Math.sin(u*tau),.025),dark,s<0,true,false,true);
   b.grid('alloy',12,1,(u,v)=>point(z+(.166+.037*v)*Math.cos(u*tau),5.05+(.29+.067*v)*Math.sin(u*tau),.034),shadow,s<0);
  }
 }
}
// Rings are drawn through a common perimeter so taper and side projection
// remain independent, including the junctions at the wing roots.
function wing(b,r,s,type){
 const vert=type==='rudder',mark=type==='main'||type==='tail';
 const pin=([x,y,f,t,w],a,lift=0)=>{
  const u=.5-.5*Math.cos(a),z=lerp(f,t,u),h=w*Math.sin(a)*(1.45-.95*u)+lift;
  return vert?[x+h,y,z]:[x*s,y+h,z];
 };
 b.grid('paint',36,r.length-1,(u,v,j)=>pin(r[j],tau*u),
  (u,v,j,k)=>k===0?shadow:u<.5||vert?light:silver,vert||s<0,true,true);
 if(vert)for(const side of [-1,1]){
  // Hinge seam and swept livery follow the changing chord of the fin.
  b.grid('paint',1,r.length-1,(u,v,j)=>pin(r[j],side*(2.03+.026*u),side*.012),edge,side>0);
  for(const [offset,width,tint] of [[0,.115,edge],[.147,.056,'#ad533f']]){
   b.grid('paint',12,1,(u,v)=>pin(blend(r[3],r[4],.25+u*.32+offset+v*width),
     side*(.32+2.52*u),side*.013),tint,side>0);
  }
 }
 if(type==='main'){
  // Streamlined fairings tuck into the lower wing at the flap hinges.
  // Their rear ends extend just past the trailing edge.
  for(const k of [2,3,4,5]){
   const [x,y,f,t,w]=r[k];
   const stations=[[.645,.04,.012],[.755,.138,.034],[.845,.15,.08],[.967,.081,.115],[1.022,.022,.111]];
   b.grid('paint',8,stations.length-1,(u,v,j)=>{
    const [chord,radius,drop]=stations[j],q=Math.min(1,chord);
    const h=y-2*w*Math.sqrt(q*(1-q))*(1.45-.95*q)-drop;
    return [x*s+radius*Math.cos(u*tau),h+radius*Math.sin(u*tau),lerp(f,t,chord)];
   },(u,v,j)=>j===4?edge:silver,false,true,true);
   // Spanwise panel joints wrap the flap shoulder.
   b.grid('paint',6,1,(u,v)=>pin(blend(r[k],r[k+1],.01*v),2.18+.90*u,.012),edge,s<0);
  }
 }
 if(mark)for(let i=1;i<r.length;i++){
  const a=r[i-1],d=r[i];
  b.grid('paint',1,1,(u,v)=>pin(blend(a,d,u),2.16+.021*v,.012),edge,s>0);
 }
}
// Circular rings with return lips and closed, shaded end faces.
function pod(b,x,y,z0){
 const rows=[[-.55,.44],[-.82,.492],[-.946,.505],[-.978,.56],
  [-.921,.613],[-.78,.639],[-.35,.65],[.72,.646],[1.51,.592],[1.909,.514],
  [2.02,.487],[2.07,.477],[2.259,.439],[2.29,.387],[2.057,.368],[2.04,.049]];
 b.grid('alloy',24,rows.length-1,(u,v,j)=>{
  const [z,r]=rows[j];return [x+r*Math.cos(tau*u),y+r*Math.sin(tau*u)-.067*z,z0+z];
 },(u,v,j,k)=>j<=1||j>12?'#172028':j<=3?'#68757a':j<=8?light:j===9?shadow:k%2?'#414c54':'#616e75',false,true,true);
 b.grid('alloy',12,3,(u,v,j)=>{
  const [z,r]=[[-.84,.021],[-.795,.086],[-.684,.163],[-.49,.187]][j];
  return [x+r*Math.cos(tau*u),y+r*Math.sin(tau*u)+.046,z0+z];
 },'#64727a',false,true,true);
 // The nacelle return lip masks the ends of the curved static vanes.
 // Each vane runs from the spinner into the recessed inlet wall.
 for(let k=0;k<12;k++){
  b.grid('alloy',1,3,(u,v)=>{
   const r=lerp(.15,.482,v),a=tau*k/12+.31*v*v+(.30-.09*v)*u;
   const z=-.64+.064*u-.043*v;
   return [x+r*Math.cos(a),y+r*Math.sin(a)-.067*z,z0+z];
  },(u,v)=>u?'#293741':v>.95?'#586875':'#76868a');
 }
}
function float(b,s){
 const f=smooth([[-5.87,.052,.77,.65,.589],[-5.43,.249,.998,.51,.224],[-4.5,.462,1.211,.41,-.09],
  [-2.47,.553,1.31,.339,-.257],[1.45,.512,1.26,.321,-.211],[4.92,.414,1.135,.43,.107],
  [6.11,.241,1.022,.55,.288],[6.73,.072,.869,.682,.522]],2);
 b.grid('paint',32,f.length-1,(u,v,j,k)=>{
  const p=section(f[j],k<=16?k:32-k,k<=16?1:-1);
  p[0]+=s*13.13;return p;
 },(u,v,j,k,q)=>q[1]<.14?'#44525b':q[1]<.39?'#636f77':silver,true,true,true);
 // Low-profile coloured lenses set into the float shoulders.
 const lamp=[[-3.83,.021],[-3.69,.109],[-3.43,.122],[-3.27,.092],[-3.2,.025]];
 b.grid('glass',10,4,(u,v,j)=>{
  const [z,r]=lamp[j];
  return [s*13.495+r*Math.cos(tau*u),1.01+r*.9*Math.sin(tau*u),z];
 },(u,v,j)=>j>2?edge:s<0?'#bd4033':'#328e70',false,true,true);
}
export function lun(){
 const b=workshop();hull(b);
 for(const s of [-1,1]){
  // Low broad wing and two slim floats.
  wing(b,[[.69,1.295,-6.25,7.69,.594],[1.96,1.272,-6.08,7.46,.567],
   [3.31,1.091,-5.86,7.21,.51],[5.28,.919,-5.58,6.98,.454],
   [8.13,.816,-5.17,6.65,.394],[10.90,.736,-4.79,6.33,.319],[13.231,.68,-4.46,6.064,.253]],s,'main');
  float(b,s);
  // High forward crossbar and four display nacelles on each side.
  wing(b,[[.85,2.958,-14.07,-9.01,.373],[2.07,3.18,-13.991,-9.13,.34],
   [4.58,3.48,-13.526,-9.50,.276],[7.65,3.85,-13.041,-9.862,.155]],s,'crossbar');
  for(let j=0;j<4;j++)pod(b,s*(2.765+1.382*j),3.567+.162*j,-13.77+.241*j);
  // Elevated tailplane, broad against the narrow upper fin.
  wing(b,[[.01,9.81,15.11,21.25,.37],[1.45,9.804,15.407,21.31,.34],
   [5.54,9.73,16.376,21.47,.249],[8.07,9.68,17.003,21.519,.168],[8.49,9.67,17.236,21.467,.113]],s,'tail');
 }
 wing(b,[[0,2.46,7.33,21.12,.891],[0,3.46,10.09,21.34,.786],[0,4.11,11.51,21.55,.69],
 [0,5.621,12.987,21.815,.589],[0,8.836,15.489,22.30,.386],[0,9.94,16.265,22.436,.312],
 [0,10.52,16.69,22.367,.235],[0,10.616,16.868,22.296,.16]],1,'rudder');
 const plane=b.finish();
 return {plane,camera:{seat:[-.55,3.03,-16.07],chase:[3.93,13.91,56.7],look:[0,2.31,-5.62],orbitDistance:64}};
}
