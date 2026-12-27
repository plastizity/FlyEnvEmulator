// Two independent display shells, drawn in local game units. The dark recesses
// are sealed reliefs. All surfaces, including glazing and trim, are built here.
import * as T from './vendor/three.module.min.js';
const pi=Math.PI, mix=(a,b,t)=>a+(b-a)*t;
const pow=(x,n)=>Math.sign(x)*Math.abs(x)**n;
function row(rows,z){
 let i=0;while(i+2<rows.length&&rows[i+1][0]<z)i++;
 const a=rows[i],b=rows[i+1],t=Math.max(0,Math.min(1,(z-a[0])/(b[0]-a[0])));
 return a.map((x,k)=>mix(x,b[k],t));
}
// Monotone height and breadth interpolation keeps each authored shoulder.
function fair(rows,n=3){
 const out=[],slope=(i,k)=>(rows[i+1][k]-rows[i][k])/(rows[i+1][0]-rows[i][0]);
 function tangent(i,k){if(!i)return slope(0,k);if(i===rows.length-1)return slope(i-1,k);
  const a=slope(i-1,k),b=slope(i,k);return a*b<=0?0:2*a*b/(a+b)}
 for(let j=1;j<rows.length;j++)for(let i=0;i<n;i++){
  const a=rows[j-1],b=rows[j],u=i/n,h=b[0]-a[0];
  out.push(a.map((v,k)=>mix(v,b[k],u*u*(3-2*u))+h*u*(1-u)*((1-u)*tangent(j-1,k)-u*tangent(j,k))));
 }return [...out,rows.at(-1)];
}
function atelier(id){
 const plane=new T.Group(),batches=new Map(),col=new T.Color();
 plane.name=id==='sr71'?'SR-71':'XB-70';plane.userData.aircraftId=id;
 function grid(mat,n,m,xyz,tint,flip=false,loop=false,ends=false){
  if(!batches.has(mat))batches.set(mat,{p:[],c:[],i:[]});
  const {p,c,i}=batches.get(mat),base=p.length/3,w=loop?n:n+1;
  const tri=(a,b,d)=>flip?i.push(a,d,b):i.push(a,b,d);
  for(let j=0;j<=m;j++)for(let k=0;k<w;k++){
   const q=xyz(k/n,j/m,j);
   p.push(...q);col.set(typeof tint==='function'?tint(k/n,j/m,j,q):tint);c.push(col.r,col.g,col.b);
   if(j<m&&k<n){const a=base+j*w+k,b=base+j*w+(k+1)%w;tri(a,b,a+w);tri(b,b+w,a+w)}
  }
  if(ends)for(const j of [0,m]){
   const a=base+j*w,o=p.length/3,centre=[0,0,0];
   for(let k=0;k<w;k++)for(let d=0;d<3;d++)centre[d]+=p[(a+k)*3+d]/w;
   p.push(...centre);c.push(...c.slice(3*a,3*a+3));
   for(let k=0;k<w;k++){const b=a+k,d=a+(k+1)%w;j?tri(o,b,d):tri(o,d,b)}
  }
 }
 function finish(){
  for(const [kind,{p,c,i}] of batches){
   const g=new T.BufferGeometry();
   g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setAttribute('color',new T.Float32BufferAttribute(c,3));
   g.setIndex(i);g.computeVertexNormals();g.computeBoundingSphere();
   const mat=new T.MeshStandardMaterial({name:plane.name+' '+kind,vertexColors:true,side:T.DoubleSide,
    roughness:kind==='glass'?.16:kind==='alloy'?.39:.55,metalness:kind==='alloy'?.48:.1});
   const mesh=new T.Mesh(g,mat);mesh.name=mat.name;plane.add(mesh);
  }return plane;
 }
 return {grid,finish};
}
// Body sections are z, half width, centre height, crown, keel, corner exponent,
// and optional lateral chine width. The upper and lower surfaces share the rim.
function surface(q,a,pad=0){
 const [z,w,y,h,d,e,ch=0]=q,c=Math.cos(a),s=Math.sin(a);
 return [(w+pad)*pow(c,e)+ch*pow(c,13),y+(s>=0?h+pad:d+pad)*pow(s,e),z];
}
function body(b,rows,tint,n=48){
 const f=fair(rows);
 b.grid('paint',n,f.length-1,(u,v,j)=>surface(f[j],2*pi*u),tint,false,true,true);
 return (z,a,side,h)=>{const q=surface(row(f,z),a,h);q[0]*=side;return q};
}
function windows(b,shell,panes){
 for(const s of [-1,1])for(const [a,d,f,g,h,k] of panes){
  const p=(u,v,off)=>shell(mix(mix(f,g,u),mix(h,k,u),v),mix(a,d,u),s,off);
  b.grid('glass',9,9,(u,v)=>p(u,v,.018),'#1b303e',s<0);
  for(let j=0;j<4;j++)b.grid('alloy',9,2,(t,v)=>{
   const u=j<2?t:j-2,w=j<2?j:t;
   return p(.5+(u-.5)*(1+.058*v),.5+(w-.5)*(1+.047*v),[.018,.031,-.008][Math.round(v*2)]);
  },'#59636b',s*(j===0||j===3?1:-1)<0);
 }
}
// Independent leading and trailing outlines may include explicit hard folds.
function foil(b,rows,s,vert,tint,line){
 const point=([x,y,f,k,r],a,lift=0)=>{
  const u=.5-.5*Math.cos(a),v=r*Math.sin(a)*(1.32-.82*u)+lift;
  return vert?[s*x+v,y,mix(f,k,u)]:[s*x,y+v,mix(f,k,u)];
 };
 b.grid('paint',32,rows.length-1,(u,v,j)=>point(rows[j],2*pi*u),tint,vert||s<0,true,true);
 // Reuse the actual folded span stations so the edge strip follows the drooping tips.
 const light=tint==='#ecebe4';
 const edge=(r,a,face)=>{
  const p=point(r,a,.012);
  if(vert)p[0]=s*r[0]+face*(p[0]-r[0]*s);
  return p;
 };
 for(const face of vert?[-1,1]:[1]){
  for(const [a,w,c] of [[.12,.21,light?'#bfc5c6':'#48515e'],[2.14,.031,light?'#878d94':'#161b23']]){
   b.grid('paint',2,rows.length-1,(u,v,j)=>edge(rows[j],a+w*u,face),c,vert?face<0:s<0);
  }
 }
 if(!vert&&light&&rows.length>7){
  for(const j of [3,4,6,7]){
   b.grid('alloy',16,2,(u,v)=>edge(rows[j].map((x,k)=>mix(x,rows[j+1][k],v*(j===4?.99:.018))),.19+2.73*u,1),j===4?'#7e8286':'#aaaeb1',s<0);
  }
 }
 if(line)for(let j=1;j<rows.length;j++){
  const a=rows[j-1],d=rows[j];
  b.grid('paint',3,1,(u,v)=>point(a.map((x,k)=>mix(x,d[k],u)),2.11+.026*v,.009),line,s>0);
 }
}
function barrel(b,x,y,rows,n,tint,kind='alloy',caps=true){
 b.grid(kind,n,rows.length-1,(u,v,j)=>{
  const [z,r,ry=r]=rows[j];return [x+r*Math.cos(2*pi*u),y+ry*Math.sin(2*pi*u),z];
 },tint,false,true,caps);
}
function blackbird(b){
 const shell=body(b,[
  [-15.9,.025,.00,.025,.019,1,.012],[-15.46,.24,.01,.12,.12,.94,.24],
  [-14.37,.49,.025,.29,.24,.94,.49],[-12.62,.65,.04,.51,.43,.86,.69],
  [-11.58,.72,.07,.68,.55,.86,.76],[-10.6,.755,.08,1.10,.66,.91,.79],
  [-9.96,.77,.08,1.22,.70,.95,.81],[-9.02,.80,.08,1.14,.72,.94,.81],
  [-8.53,.81,.08,1.07,.74,.94,.83],[-7.75,.84,.08,1.19,.78,.94,.86],
  [-6.89,.86,.08,1.15,.81,.93,.89],[-5.48,.91,.07,1.03,.86,.91,.96],
  [-3.2,.97,.055,.98,.89,.90,1.26],[.1,1.02,.03,.96,.91,.86,1.96],
  [4.34,1.02,.03,.90,.86,.86,1.86],[8.99,.89,.03,.76,.72,.92,1.63],
  [12.29,.68,.03,.52,.54,.99,.65],[14.46,.45,.03,.30,.34,.94,.31],
  [15.52,.10,.03,.098,.094,.91,.04],[15.66,.023,.03,.02,.019,.93,.01]
 ],(u,v,j,q)=>q[1]<-.15?'#202731':'#343c48',64);
 windows(b,shell,[[.68,1.536,-10.65,-11.21,-9.27,-9.32],[.70,1.43,-7.98,-8.34,-7.29,-7.30]]);
 for(const s of [-1,1]){
  const wing=[[.52,.02,-5.2,13.46,.32],[1.61,.02,-4.82,13.14,.28],[2.42,.02,-3.58,12.73,.25],
   [3.61,.02,-.54,12.07,.217],[4.68,.02,2.32,11.56,.21],[5.33,.015,3.87,11.37,.181],
   [6.43,0,6.24,11.21,.147],[7.84,-.03,8.86,11.04,.085],[8.41,-.035,9.97,10.96,.044],
   [8.53,-.035,10.34,10.92,.026]];
  foil(b,wing,s,false,'#313946','#171e28');
  const x=4.62*s,y=.035;
  const pod=fair([[-.87,.84],[-.54,.91],[.65,1.015],[3.58,1.094],[6.72,1.06],[9.89,.932],[11.76,.86],[12.14,.86]],3);
  barrel(b,x,y,pod,40,'#303945','paint');
  // Interrupted service bands and inlet slats lie on the curved nacelle skin.
  const patch=(z0,z1,a,breadth,d,tint)=>b.grid('alloy',Math.ceil(breadth*8),z1-z0>.25?3:1,(u,v)=>{
   const z=mix(z0,z1,v),r=row(pod,z)[1]+d,t=a+u*breadth;
   return [x+r*Math.cos(t),y+r*Math.sin(t),z];
  },tint);
  for(const z of [-.54,.62,3.61,6.42,9.92,11.62])patch(z,z+.045,0,2*pi,.013,'#171e28');
  for(let i=0;i<12;i++){
   const a=(i+.04)*pi/6;
   patch(-.41,.32,a,.43,.023,'#171e26');
   for(let j=0;j<3;j++)patch(-.33+.235*j,-.241+.235*j,a,.43,.032,'#47505a');
  }
  for(const z of [10.24,10.57,10.90])patch(z,z+.15,0,2*pi,.019,'#444852');
  barrel(b,x,y,[[-.859,.84],[-.95,.837],[-.99,.805],[-.95,.757],[-.88,.74]],40,
   (u,v,j)=>j<3?'#59616a':'#0d1219');
  barrel(b,x,y,[[-3.24,.014],[-2.72,.146],[-1.68,.409],[-1.13,.548],[-.967,.58],[-.83,.599]],32,'#343b45','paint');
  barrel(b,x,y,[[12.06,.868],[12.22,.876],[12.31,.831],[13.12,.766],[13.21,.752],[13.21,.666],[12.43,.61]],48,
   (u,v,j)=>j>4?'#11151b':j<2?'#555961':Math.round(u*48)%2?'#494b50':'#373d46');
  for(let j=0;j<24;j++)b.grid('alloy',3,3,(u,v)=>{
   const t=(j+.06+.88*u)*pi/12,r=mix(.871,.758,v)+.012*Math.sin(u*pi);
   return [x+r*Math.cos(t),y+r*Math.sin(t),12.24+.968*v];
  },j%2?'#494c55':'#5a5c65');
  foil(b,[[4.65,.58,6.52,12.02,.14],[4.53,.95,7.03,12.07,.128],[3.72,2.88,9.34,12.49,.084],
   [3.55,3.26,9.89,12.58,.054],[3.54,3.29,10.01,12.56,.038]],s,true,'#303844');
  // Paired red pinstripes break up the charcoal upper surface.
  for(const off of [0,.14])b.grid('paint',30,1,(u,v)=>{
   const z=mix(-4.01,10.51,u),a=.262+off+.019*v;return shell(z,a,s,.017);
  },'#a3453c',s>0);
 }
 return {camera:{seat:[0,.93,-10.05],chase:[1.08,7.93,36.7],look:[0,.36,-11.1],orbitDistance:44},
  airflowAnchors:{tip:[8.43,-.03,10.89],innerTip:[7.71,-.01,10.93],overWing:[5.89,.18,7.8],nose:[.52,.35,-12.68]}};
}
function valkyrie(b){
 const ivory='#ecebe4',shell=body(b,[
  [-18.55,.015,.32,.018,.015,1],[-17.21,.166,.42,.17,.167,.91],
  [-14.47,.46,.57,.42,.42,.91],[-13.24,.57,.67,.50,.57,.84],
  [-12.14,.68,.83,.78,.66,.77],[-11.43,.73,.91,.94,.71,.77],
  [-10.26,.75,.94,.90,.72,.79],[-8.20,.77,.94,.76,.72,.81],
  [-4.18,.83,.89,.72,.76,.81],[-1.68,.95,.72,.72,.82,.82],
  [1.49,1.15,.47,.68,.74,.87],[5.27,1.27,.19,.57,.57,.89],
  [9.34,1.06,.09,.41,.45,.91],[13.15,.63,.025,.24,.24,.96],
  [15.16,.084,0,.08,.08,1]],(u,v,j,q)=>q[1]<.12?'#cdced0':ivory);
 windows(b,shell,[[.53,1.532,-12.18,-12.68,-11.63,-11.64],[.41,1.11,-11.54,-11.54,-10.59,-10.73]]);
 // Deep central fairing tapering from a narrow blade to a broad squared stern.
 body(b,[[-3.63,.12,-.44,.29,.78,.54],[-2.25,.73,-.52,.45,.87,.43],
  [.35,1.46,-.61,.66,.94,.37],[3.91,2.03,-.66,.73,.99,.34],
  [9.31,2.52,-.68,.77,1.05,.32],[14.44,2.64,-.68,.73,1.02,.29],
  [16.25,2.61,-.70,.68,.94,.31],[16.73,2.54,-.72,.66,.86,.35]],'#d7d8d6',48);
 for(const s of [-1,1]){
  foil(b,[[.45,.76,-10.01,-6.83,.13],[1.06,.78,-9.72,-6.79,.113],
   [2.92,.8,-8.33,-6.65,.074],[3.11,.8,-8.13,-6.64,.043]],s,false,ivory,'#aeb0b1');
  foil(b,[[.05,.12,-5.02,16.49,.34],[.93,.11,-4.40,16.45,.31],[2.77,.08,-.83,16.31,.254],
   [4.99,.04,3.43,16.16,.202],[7.32,0,7.90,15.99,.145],[7.35,-.012,7.96,15.99,.143],
   [8.09,-.57,9.75,15.92,.125],[9.52,-1.65,13.23,15.78,.09],[10.31,-2.25,15.14,15.71,.041]],s,false,ivory,'#a8acb1');
  foil(b,[[3.29,-.09,8.27,15.94,.18],[3.29,.34,9.50,16.04,.164],[3.29,.69,10.15,16.1,.148],
   [3.29,3.55,12.46,16.56,.097],[3.29,3.94,12.84,16.59,.061],[3.29,3.98,12.98,16.55,.039]],s,true,ivory);
  // Recessed dark cheek panels inside the swept lower fairing.
  const cheek=(u,v,t=0)=>[s*mix(.082,1.39-.26*t,u),
   mix(-.34+.063*t,-1.34-.05*t,v),-3.46+2.36*u+.34*v+1.43*t];
  b.grid('alloy',8,4,(u,v)=>cheek(u,v,.046),'#292e32',s<0);
  for(const t of [.32,.67])b.grid('alloy',2,4,(u,v)=>cheek(t+.016*u,v,.005),'#747981',s<0);
  for(const j of [0,1,2,3]){
   b.grid('alloy',5,1,(u,v)=>shell(-11.34+.19*j+.064*v,.02+.22*u,s,.014),'#5e656a',s<0);
  }
  for(const edge of [0,1]){
   b.grid('paint',10,4,(u,t)=>cheek(u,edge,t),'#dcdddb',edge?s<0:s>0);
   b.grid('paint',4,4,(v,t)=>cheek(edge,v,t),'#c4c8c8',edge?s>0:s<0);
  }
  for(const j of [0,1,2]){
   const x=s*(.435+.863*j);
   barrel(b,x,-.85,[[16.39,.421],[16.84,.417],[17.26,.388],[17.39,.383],[17.39,.333],[16.98,.304]],28,
    (u,v,k)=>k>=4?'#181c21':k<2?'#626369':Math.round(u*28)%2?'#494f55':'#363a40');
   barrel(b,x,-.85,[[17.29,.391],[17.365,.395],[17.415,.382],[17.414,.337],[17.33,.34]],28,
    (u,v,k)=>k>=3?'#33333b':'#87898a','alloy',false);
  }
 }
 return {camera:{seat:[0,1.42,-11.54],chase:[1.21,8.89,43.6],look:[0,.36,-10.2],orbitDistance:52},
  airflowAnchors:{tip:[10.27,-2.22,15.58],innerTip:[9.35,-1.52,15.67],overWing:[5.27,.24,9.33],nose:[.44,.72,-13.94]}};
}
export function highPair(id){
 if(id!=='sr71'&&id!=='xb70')throw new RangeError('Unknown display aircraft: '+id);
 const b=atelier(id),data=id==='sr71'?blackbird(b):valkyrie(b);
 return {plane:b.finish(),...data};
}
