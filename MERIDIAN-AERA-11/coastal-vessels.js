// Three fictional coastal boats. Metres, +X starboard, +Y above mean
// water, -Z forward. Fittings share the active boat's four paint batches.
import * as T from './vendor/three.module.min.js';
const tau=Math.PI*2,side=[-1,1],steel='#9fb5b7',bone='#e7e4cd',rubber='#19242b';
const orange='#ed6335',bronze='#a78150',ink='#16303b',navy='#254459';
const glass=['#344e5e','#395568','#718e96','#6a8b99'];
const across=new T.Quaternion().setFromAxisAngle(new T.Vector3(0,1,0),Math.PI/2);
const flat=new T.Quaternion().setFromAxisAngle(new T.Vector3(1,0,0),Math.PI/2);
const mix=(a,b,t)=>a+(b-a)*t;

// Each waterline has its own station offsets and chine profile. Weld
// the deck to the sheer so the outer edge survives mesh simplification.
function loft(p,tools,stations,section,deck,centre=0){
 const rows=tools.fairStations(stations);
 tools.stitchShell(p,rows,r=>{
  const [z,w,top,keel]=r;
  const contour=section.map(([x,y,c])=>[[centre+w*x,mix(keel,top,y),z],c]);
  const inset=typeof deck==='function'?deck(r):[top+.027,deck];
  const half=[[[centre+w*(typeof deck==='function'?.67:.85),inset[0],z],inset[1]],...contour];
  return [[[centre,inset[0]+.008,z],inset[1]],...half,
   [[centre,keel,z],section.at(-1)[2]],
   ...half.reverse().map(([[x,y,z],c])=>[[2*centre-x,y,z],c])].reverse();
 },true);
 return rows;
}

function ring(p,x,y,z,r,colour){
 p.tor(colour,[x,y,z],r,r*.23,undefined,'h',22);
 for(const k of side){
  p.box(bone,[x+k*r,y,z],[.49*r,.51*r,.48*r]);
  p.box(bone,[x,y+k*r,z],[.51*r,.49*r,.48*r]);
 }
}
function mooring(p,x,y,z,r){
 p.box(navy,[x,y,z],[2.7*r,.25*r,5*r]);
 for(const hand of side){
  const a=z+hand*r*1.25;
  p.rod(ink,[x,y,a],[x,y+2.25*r,a],r,'m',10,.8*r);
  p.rod(steel,[x,y+2.25*r,a],[x,y+2.53*r,a],1.08*r,'m',10);
 }
}
function prop(p,x,y,z,r){
 p.rod(steel,[x,y,z-r*2],[x,y,z+.23*r],r*.17,'m',10);
 p.rod(bronze,[x,y,z-.22*r],[x,y,z+.46*r],r*.24,'m',10,.16*r);
 for(let i=0;i<4;i++){
  const a=i*tau/4;
  const blade=(u,w,t)=>[x+r*(u*Math.cos(a)-w*Math.sin(a)),y+r*(u*Math.sin(a)+w*Math.cos(a)),z+r*t];
  p.quad('#b99452',blade(.12,-.13,-.08),blade(.83,-.12,-.16),blade(1,.21,.08),blade(.23,.19,.145),'m');
  p.quad(bronze,blade(1,.21,.08),blade(.82,.39,.14),blade(.49,.28,.175),blade(.23,.19,.145),'m');
 }
}
function rail(p,bent,base,height,r){
 const ring=h=>base.map(([x,y,z])=>[x,y+h,z]);
 const rim=ring(height);rim.unshift(base[0]);rim.push(base.at(-1));
 bent(p,steel,rim,r,'m',6,height*.24);
 bent(p,'#728994',ring(height*.52),r*.58,'m',5,height*.13);
 for(let i=1;i<base.length-1;i++){
  const [x,y,z]=base[i];
  p.rod(steel,base[i],[x,y+height,z],r*.86,'m',6);
  p.rod(navy,base[i],[x,y+.075,z],r*2.5,'h',7,r*1.52);
 }
}
function mast(p,base,height){
 const [x,y,z]=base,post=(t,a=0,b=0)=>[x+a,y+height*t,z+b];
 p.rod(bone,base,post(1),.081,'h',9,.043);
 p.rod(ink,post(.37,-.68),post(.37,.68),.039,'m',7);
 p.rod(steel,post(.73,-.43),post(.73,.43),.028,'m',6);
 for(const s of side){
  p.rod(s<0?'#ff755c':'#75e2af',post(.37,.64*s),post(.43,.64*s),.057,'l',7);
  p.rod(steel,post(.73,.40*s),post(1.14,.40*s),.015,'m',5,.009);
  p.rod(steel,post(.06,.41*s,.41),post(.50),.028,'m',6);
 }
 p.rod('#f8df9b',post(.97),post(1.04),.052,'l',8);
 p.rod(ink,post(0,0,-.37),post(.25,0,-.37),.104,'m',8);
 p.box(bone,post(.26,0,-.37),[1.36,.12,.19]);
}

// Rubber-faced harbour tug, compact pilothouse with a reverse rake,
// tow winch, twin stacks and two ducted azimuth drives.
function tug(p,tools){
 const {bent,cushion}=tools,red='#b13d27',yellow='#e5ad3c',blue='#223949';
 const stations=[[-6.34,.16,1.62,.06],[-6.25,1.03,1.61,-.54],[-5.6,1.93,1.57,-.96],
  [-4.34,2.31,1.49,-1.31],[-2.04,2.45,1.31,-1.49],[.68,2.46,1.22,-1.51],
  [3.08,2.43,1.18,-1.17],[5.32,2.28,1.17,-.57],[6.17,1.95,1.23,-.32],[6.41,1.31,1.28,-.09]];
 const rows=loft(p,tools,stations,[[1,1,orange],[1,.949,red],[.995,.922,bone],[.997,.893,bone],
  [1,.873,blue],[.994,.54,blue],[.987,.45,'#192b35'],[.974,.42,red],[.919,.24,red],[.719,.062,'#763934'],[.21,.013,'#582b27']],'#586462');
 for(const s of side){
  const edge=rows.map(([z,w,y])=>[s*w,y+.065,z]);
  bent(p,rubber,edge,.125,'h',8);
  bent(p,'#5c6561',edge.map(([x,y,z])=>[x*1.035,y+.081,z]),.032,'m',5);
  // Each tyre hangs from a pair of light chains on the rubbing strake.
  for(const z of [-4.4,-2.55,-.63,1.31,3.49,5.12]){
   const [,w,h]=tools.stAt(stations,z),x=s*(w+.125),y=h-.46;
   p.tor('#202526',[x,y,z],.351,.132,across,'h',15);
   p.tor('#354044',[x+s*.107,y,z],.323,.026,across,'h',13);
   for(const d of side)p.rod('#6f736b',[s*w,h+.13,z+d*.28],[x+s*.09,y+.30,z+d*.12],.024,'m',6);
  }
  mooring(p,s*1.75,1.27,4.46,.143);mooring(p,s*1.54,1.54,-4.49,.116);
  rail(p,bent,[-3.63,-2.18,-.55,1.05,2.66,3.42].map(z=>{
   const [,w,y]=tools.stAt(stations,z);return [s*(w-.23),y+.01,z];
  }),.57,.031);
  // Walkways alongside the deckhouse and non-slip steel treads.
  for(let j=0;j<12;j++){
   const z=-2.72+j*.46,y=tools.stAt(stations,z)[2];
   p.box('#717c76',[s*1.83,y+.053,z],[.54,.025,.063],'m');
  }
  p.rod(blue,[s*1.04,-.32,4.38],[s*1.04,-1.17,4.63],.211,'h',10,.14);
  p.tor('#334447',[s*1.04,-1.16,4.74],.433,.123,undefined,'h',17);
  prop(p,s*1.04,-1.16,4.74,.294);
 }
 // The after rubbing strake is continuous across the square stern.
 for(const [y,r,c] of [[1.348,.127,rubber],[1.424,.031,'#4f6165'],[.991,.091,rubber]])
  p.rod(c,[-1.32,y,6.409],[1.32,y,6.409],r,'h',8);
 for(let k=-4;k<=4;k++){
  const x=.28*k,z=-6.426+.165*x*x;
  p.rod(k%2?'#303938':'#212929',[x,.64,z],[x,1.73,z+.012],.157,'h',9);
 }
 // Raised wheelhouse with bevelled corners and windows on all bearings.
 const shape=(w,f,b,d,y)=>[[-w+d,y,f],[w-d,y,f],[w,y,f+d],[w,y,b-d],[w-d,y,b],[-w+d,y,b],[-w,y,b-d],[-w,y,f+d]];
 const shell=(c,a,b,l='h')=>{for(let i=0;i<8;i++){const next=(i+1)%8;p.quad(c,a[i],a[next],b[next],b[i],l);}};
 const boot=shape(1.42,-3.18,1.28,.40,1.19),belt=shape(1.39,-3.16,1.21,.42,2.46);
 const toe=shape(1.32,-2.84,1.02,.41,2.65),lintel=shape(1.51,-3.09,1.24,.48,3.96);
 shell(bone,boot,belt);shell(orange,belt,toe);shell(glass,toe,lintel,'g');
 for(let k=0;k<8;k++){
  const a=toe[k],b=lintel[k],n=k===2||k===6?4:k%2?1:3;
  for(let i=0;i<n;i++){
   const at=(row,x)=>x.map((v,j)=>mix(v,row[(k+1)%8][j],i/n));
   p.rod(bone,at(toe,a),at(lintel,b),.054,'h',7);
  }
 }
 cushion(p,red,[0,4.02,-.925],[1.75,.13,2.37],.24,20);
 cushion(p,orange,[0,4.13,-.925],[1.71,.076,2.34],.24,18);
 mast(p,[0,4.18,-1.06],2.35);
 for(const s of side){
  p.box(ink,[s*1.46,3.984,-2.43],[.34,.26,.49]);
  p.box(s<0?'#ff7761':'#4ff3a5',[s*1.64,3.99,-2.42],[.05,.15,.27],'l');
  p.box(blue,[s*1.418,2.04,-.47],[.038,.62,1.14]);
  for(let j=0;j<5;j++)p.box('#788789',[s*1.45,1.824+.108*j,-.47],[.072,.043,1.04],'m');
  p.box(red,[s*.633,2.052,-3.18],[.512,.547,.046]);
  p.box(orange,[s*.633,2.052,-3.21],[.449,.47,.018]);
  p.rod(steel,[s*.562,2.142,-3.26],[s*.704,2.142,-3.26],.023,'m',8);
  p.box(blue,[s*.634,2.10,-3.232],[.051,.104,.041]);
  p.rod(steel,[s*1.417,1.416,-1.703],[s*1.417,2.458,-1.703],.024,'m',7);
  bent(p,steel,[[s*1.417,1.626,-1.703],[s*1.525,1.684,-1.703],[s*1.525,2.318,-1.703],[s*1.417,2.376,-1.703]],.02,'m',6,.046);
  // Twin exhaust trunks with striped heat guards and open dark throats.
  const end=h=>[s*1.035,h,1.37+(h-1.25)*.122];
  for(const [a,b,c,r] of [[1.23,2.96,orange,.291],[2.96,3.19,bone,.30],[3.19,3.54,red,.30],[3.54,3.91,rubber,.313],[3.91,4.07,steel,.327],[4.07,4.092,rubber,.24]])
   p.rod(c,end(a),end(b),r,'h',12);
  for(let i=0;i<6;i++)p.rod('#bca27d',end(1.69+i*.157),end(1.73+i*.157),.316,'m',11);
  p.box(bone,[s*.63,1.35,3.31],[.2,.51,.76]);
  p.rod(blue,[s*.51,1.73,3.25],[s*.64,1.73,3.25],.553,'m',14);
 }
 ring(p,-.65,2.013,1.255,.315,orange);
 p.box(steel,[.31,1.94,1.256],[.68,1.23,.079],'m');
 p.box(bone,[.31,1.94,1.302],[.58,1.14,.033]);
 p.box(glass[1],[.31,2.16,1.33],[.373,.37,.045],'g');
 p.box(ink,[.511,1.83,1.36],[.146,.036,.08]);
 p.rod('#9f7b58',[-.525,1.73,3.25],[.525,1.73,3.25],.376,'h',15);
 for(let i=-5;i<=5;i++)p.rod('#ccb28a',[i*.087-.027,1.73,3.25],[i*.087+.027,1.73,3.25],.391,'h',12);
 bent(p,'#ccb28a',[[.27,1.73,3.64],[.37,1.29,4.07],[.43,1.27,5.09],[0,1.39,5.82]],.045,'h',6);
 for(const s of side)p.rod(yellow,[s*.29,1.23,5.65],[s*.29,1.85,5.65],.094,'h',9);
 p.rod(yellow,[-.42,1.86,5.65],[.42,1.86,5.65],.1,'h',9);
 p.box(blue,[0,1.58,-4.03],[1.13,.21,.83]);
 p.box('#9ca294',[0,1.719,-4.03],[.94,.086,.69],'m');
 for(let i=-3;i<=3;i++)p.box('#596466',[0,1.77,-4.03+i*.076],[.78,.018,.035],'m');
 return {seat:[.13,3.35,-1.46],filmFocusY:2.44,filmDistance:1.69,sightPitch:-.111,chase:[5.25,5.64,15.84],look:[0,1.65,-2.35],orbitDistance:19.65};
}

// Surface-piercing wings with a rounded leading edge, thin trailing
// edge and swept tips transitioning into the two load-bearing struts.
function wing(p,z,span,chord){
 const section=[[0,0],[.046,.046],[.19,.078],[.48,.062],[1,.004],
  [.91,-.013],[.42,-.037],[.11,-.034],[.024,-.022]];
 const stations=[[-1,.855,.49],[-.91,.63,.63],[-.60,.084,.88],[0,0,1],[.60,.084,.88],[.91,.63,.63],[1,.855,.49]];
 const point=([t,h,w],[dz,dy])=>[span*t,-1.87+h+chord*dy*w,z+chord*(.46*Math.abs(t)+dz*w-.46)];
 for(let i=1;i<stations.length;i++){
  const a=stations[i-1],b=stations[i];
  for(let j=0;j<section.length;j++){
   const v=section[j],w=section[(j+1)%section.length];
   p.quad(j===0?'#91b6b7':i===1||i===stations.length-1?'#438c97':'#34535f',
    point(a,v),point(b,v),point(b,w),point(a,w),'m');
  }
 }
 for(const s of side){
  const tip=stations[s<0?0:stations.length-1];
  for(let i=1;i<section.length-1;i+=2){
   p.quad(steel,point(tip,section[0]),point(tip,section[i]),point(tip,section[i+1]),point(tip,section[i+2]||section[0]),'m');
  }
  const rib=(u,l)=>[s*(1.22+span*.54*l),.54-1.81*l,z+(u+.23*l-.45)*chord*.71];
  const skin=(u,l,d)=>{const a=rib(u,l);a[0]+=d;return a;};
  const profile=[[0,-.02],[.19,-.076],[.95,-.022],[1,.003],[.32,.081],[.07,.043]];
  for(let j=0;j<profile.length;j++){
   const [u,d]=profile[j],[v,e]=profile[(j+1)%profile.length];
   p.quad(j===5?'#e7b443':'#61838c',skin(u,0,d),skin(v,0,e),skin(v,1,e),skin(u,1,d),'m');
  }
 }
}

function foil(p,tools){
 const {bent,cushion}=tools,white='#eef0e9',blue='#046879',aqua='#24b7be',sun='#efab32';
 const stations=[[-10.50,.032,1.36,.89],[-9.87,.76,1.53,.08],[-8.36,1.46,1.54,-.49],
  [-6.14,1.93,1.49,-.77],[-3.7,2.16,1.36,-.89],[1.16,2.22,1.24,-.83],
  [6.4,2.21,1.19,-.68],[8.54,2.02,1.15,-.51],[9.98,1.73,.94,-.39]];
 const rows=loft(p,tools,stations,[[.971,1,white],[1,.962,white],[1,.882,white],[.993,.86,aqua],
  [.992,.826,aqua],[.989,.798,blue],[.981,.556,blue],[.955,.49,'#143747'],
  [.941,.443,'#143747'],[.92,.422,steel],[.84,.356,'#395d6a'],[.59,.146,navy],[.25,.036,ink]],'#ccd6d1');
 for(const s of side){
  const rim=rows.map(([z,w,y,k])=>[s*w*.997,mix(k,y,.946),z]);
  bent(p,blue,rim,.045,'h',6);
  const nose=[-10.08,-9.47,-8.75,-7.91,-7.36].map(z=>{
   const [,w,h]=tools.stAt(stations,z);return [s*w*.84,h+.03,z];
  });
  rail(p,bent,nose,.29,.024);
  p.rod(s<0?'#f66e52':'#5fffa4',[s*1.94,1.28,-6.42],[s*1.94,1.37,-6.42],.094,'l',8);
  mooring(p,s*.89,1.54,-8.43,.079);
  p.rod(steel,[s*.95,-.381,7.04],[s*.95,-1.371,9.48],.136,'m',10,.101);
  for(const k of side)p.rod(blue,[s*.95+k*.39,-.233,8.497],[s*.95,-1.172,8.978],.053,'m',7);
  prop(p,s*.95,-1.368,9.46,.409);
 }
 wing(p,-4.53,3.7,1.42);wing(p,6.22,3.35,1.16);
 // The roof is narrower than the saloon. The windscreen slopes back
 // through its corners into a segmented ribbon of smoked side glass.
 const cab=[[-7.24,.41,1.65,1.44],[-6.75,1.29,1.99,1.40],[-5.67,1.74,2.94,1.36],
  [-4.64,1.92,3.29,1.32],[-2.92,1.997,3.37,1.16],[3.17,2.046,3.28,1.10],
  [6.31,1.984,3.17,1.09],[7.45,1.91,3.06,1.09],[8.56,1.84,2.84,1.06]];
 const cabin=tools.fairStations(cab);
 const roof=([z,w,h,k],s,u,t)=>[s*u*w,mix(k,h,t),z];
 tools.stitchShell(p,cabin,r=>{
  const points=[[0,1.025,white],[.73,1.005,white],[.868,.989,white],[.957,.954,white],[1,.807,white],
   [1,.235,white],[.994,.187,blue],[.992,.127,blue],[.975,0,white]];
  const ring=s=>points.map(([u,t,c])=>[roof(r,s,u,t),c]);
  return [...ring(-1),...ring(1).slice(1).reverse()];
 });
 for(const s of side){
  const edge=(z,t)=>roof(tools.stAt(cab,z),s,1.007,t);
  for(let j=0;j<11;j++){
   const z=-5.45+1.24*j,end=z+1.154;
   // Fit glass strips to the curved side wall, retaining the same
   // gradient at every shared edge. One frame spans the full reveal.
   const base=u=>edge(z+u*(end-z)-.024*u,.31);
   const top=u=>edge(z+.149+u*(end-z-.176),.766);
   for(let k=0;k<3;k++){
    const a=k/3,b=(k+1)/3;
    p.quad(glass,base(a),base(b),top(b),top(a),'g');
    p.rod(blue,base(a),base(b),.022,'h',5);
   }
   p.rod(steel,edge(z-.02,.279),edge(z+.112,.831),.026,'m',6);
  }
  bent(p,white,cabin.map(r=>roof(r,s,.98,.905)),.076,'h',6);
  bent(p,sun,cabin.map(r=>roof(r,s,1.003,.242)),.042,'h',5);
  // Recessed windscreen and its split centre and outer seals.
  const pane=(i,u)=>{
   const [z,w,h,k]=tools.stAt(cab,-6.943+1.725*i);
   return [s*w*u,h+.025*(h-k)+.047-.045*u*u,z];
  };
  const tint=['#193947','#203f50','#254c5c','#335e6c','#497585','#507b89','#587e89','#5a8492','#54798b'];
  for(let k=0;k<8;k++){
   const a=k/8,b=(k+1)/8;
   p.quad([tint[k],tint[k],tint[k+1],tint[k+1]],pane(a,0),pane(a,.879),pane(b,.879),pane(b,0),'g');
  }
  for(const edge of s<0?[0,.874]:[.874])
   bent(p,blue,Array.from({length:9},(_,i)=>pane(i/8,edge)),.028,'h',6);
  p.rod(ink,pane(0,0),pane(0,.881),.023,'h',5);
  p.rod(blue,pane(1,0),pane(1,.881),.032,'h',5);
  p.rod(ink,pane(.041,.138),pane(.412,.696),.013,'m',6);
  p.rod(ink,pane(.27,.61),pane(.602,.765),.017,'m',6);
  p.box(blue,[s*1.12,1.87,8.57],[1.33,1.41,.051]);
  p.box(glass[1],[s*1.15,2.25,8.613],[1.09,.58,.05],'g');
  p.box(white,[s*.244,1.97,8.623],[.44,1.56,.08]);
  p.box(glass[1],[s*.244,2.31,8.69],[.31,.55,.07],'g');
  p.box(steel,[s*.115,1.85,8.739],[.12,.06,.092],'m');
  rail(p,bent,[[s*1.81,1.14,8.42],[s*1.74,1.10,9.03],[s*1.53,1.03,9.69],[s*.89,1.03,9.70]],.74,.03);
  for(let j=0;j<3;j++){
   const x=s*1.29,z=4.36+.905*j;
   cushion(p,white,[x,3.265,z],[.43,.245,.415],.42,12);
   for(const d of side)p.box(blue,[x,3.478,z+.208*d],[.748,.03,.049]);
  }
 }
 for(let i=0;i<4;i++){
  const y=1.023-.154*i,z=9.57+.225*i;
  p.box(white,[0,y,z],[1.53,.17,.25]);
  p.box('#a2784e',[0,y+.099,z+.037],[1.48,.033,.196]);
 }
 for(let j=0;j<6;j++){
  const z=-2.43+j*.966,[,,h]=tools.stAt(cab,z);
  for(const s of side){
   p.box(steel,[s*.754,h+.102,z],[1.363,.085,.874],'m');
   p.box('#2c5266',[s*.754,h+.153,z],[1.29,.024,.809],'g');
   for(let i=-1;i<=1;i++)p.box('#799ba4',[s*.754+.323*i,h+.167,z],[.016,.006,.79],'m');
  }
 }
 cushion(p,white,[0,3.479,-3.60],[1.013,.22,.614],.57,16);
 mast(p,[0,3.52,-3.51],1.263);
 ring(p,1.19,1.61,8.635,.258,orange);
 p.box(aqua,[0,1.61,-8.59],[.674,.12,.89]);
 p.box('#6e96a2',[0,1.686,-8.59],[.53,.036,.713],'g');
 return {seat:[0,2.78,-4.34],sightPitch:-.079,chase:[6.81,6.44,23.19],look:[0,1.11,-4.32],orbitDistance:30.6};
}

// A shallow, flared dugout with a single port ama, not twin sponsons.
// The sheer stays high at the stem while the footwell falls inside it.
function outrigger(p,tools){
 const {bent,cushion}=tools,teal='#108586',foam='#67d2c6',mahogany='#8d4829';
 const bamboo='#cb8c4a',flax='#d6bb80',gasket='#392c25',black='#163239';
 const stations=[[-3.90,.012,.81,.36],[-3.74,.175,.72,.04],[-3.34,.323,.621,-.22],
  [-2.67,.456,.526,-.347],[-2.02,.543,.481,-.393],[-.61,.609,.441,-.405],
  [.67,.604,.427,-.388],[1.96,.551,.449,-.341],[2.78,.499,.489,-.247],
  [3.18,.435,.51,-.165],[3.357,.368,.532,-.057]];
 const slots=[[1,1,mahogany],[1,.96,bamboo],[.994,.931,black],[.987,.88,teal],[.98,.811,teal],
  [.968,.793,bone],[.934,.711,bone],[.923,.67,orange],[.895,.62,orange],[.884,.592,foam],
  [.851,.54,teal],[.76,.36,teal],[.63,.24,black],[.45,.123,black],[.23,.034,ink]];
 const floor=([z,,h])=>[mix(.079,h,Math.max(0,Math.min(1,(Math.abs(z+.15)-2.45)*3.9))),mahogany];
 const rows=loft(p,tools,stations,slots,floor);
 const ama=[[-3.11,.015,.52,.33],[-2.85,.125,.419,-.026],[-2.06,.197,.322,-.164],
  [-.68,.236,.284,-.22],[.44,.236,.284,-.228],[1.64,.197,.304,-.184],
  [2.37,.147,.352,-.095],[2.73,.023,.416,.13]];
 const pads=loft(p,tools,ama,[[.36,1,orange],[.86,.925,orange],[1,.835,bone],[1,.762,bone],
  [.99,.679,teal],[.96,.32,teal],[.73,.15,black],[.32,.024,black]],orange,-2.74);
 bent(p,bamboo,pads.map(([z,,h])=>[-2.74,h+.033,z]),.029,'h',6);
 for(const s of side){
  const points=rows.map(([z,w,h])=>[s*w,h+.018,z]);
  bent(p,mahogany,points,.04,'h',8);
  bent(p,bamboo,points.map(([x,y,z])=>[x,y+.043,z]),.012,'h',5);
 }
 for(let j=-3;j<=3;j++){
  const x=.095*j;
  p.box(j%2?'#b16c39':'#b87a44',[x,.102,-.143],[.088,.034,4.85]);
 }
 // Lashed arched crossbeams clear choppy water; struts terminate on
 // the float's top stringer. A spare paddle sits under the rear beam.
 for(const z of [-1.65,1.43]){
  const [,w,h]=tools.stAt(stations,z),a=tools.stAt(ama,z)[2];
  bent(p,bamboo,[[w+.015,h+.085,z],[-w,h+.085,z],[-1.22,.70,z],[-1.95,.69,z],[-2.74,a+.17,z]],.057,'h',9,.31);
  bent(p,mahogany,[[-w,h+.052,z],[-1.42,.431,z],[-2.74,a+.086,z]],.029,'h',7);
  p.rod(mahogany,[-2.74,a,z],[-2.74,a+.204,z],.056,'h',8);
  for(const x of [w-.052,-w+.052,-2.69])for(const d of [-.025,0,.025]){
   const y=x< -2?a+.164:h+.085;
   p.tor(flax,[x+d,y,z],.068,.011,across,'h',10);
  }
 }
 for(const z of [-1.34,.81,2.06]){
  const [,w]=tools.stAt(stations,z);
  for(const s of side)p.box(mahogany,[s*(w-.13),.221,z],[.089,.241,.324]);
  for(let i=-1;i<=1;i++)p.box(i===0?'#d79b52':bamboo,[0,.34,z+i*.127],[1.87*w,.052,.118]);
  for(const s of side)p.rod(bronze,[s*(w-.13),.365,z],[s*(w-.13),.375,z],.023,'m',7);
 }
 cushion(p,black,[0,.399,.805],[.421,.038,.175],.34,16);
 cushion(p,black,[0,.59,.998],[.392,.21,.064],.48,14);
 for(let i=-3;i<=3;i++)p.box('#365557',[.093*i,.599,.934],[.073,.276,.015]);
 for(const s of side)p.rod(steel,[s*.339,.36,.99],[s*.339,.737,1.041],.016,'m',8);
 // Rolled fabric kit, webbing, a forward locker and a short bow line.
 for(const [z,y,r,col] of [[-2.141,.285,.164,orange],[2.485,.353,.232,'#c9a444']]){
  p.rod(col,[-.322,y,z],[.322,y,z],r,'h',16);
  for(const s of side){
   p.rod(ink,[s*.181,y,z],[s*.22,y,z],r+.006,'h',15);
   p.rod(col,[s*.322,y,z],[s*.346,y,z],r*.9,'h',12,r*.69);
  }
  bent(p,ink,[[-.135,y+r,z],[0,y+r+.079,z],[.135,y+r,z]],.014,'h',6);
 }
 for(let j=-2;j<=2;j++)p.box(bamboo,[j*.104,.578,-2.967],[.098,.051,.347]);
 bent(p,flax,[[0,.819,-3.84],[.124,.637,-3.24],[.255,.582,-2.89],[.347,.552,-2.55]],.012,'h',6);
 p.rod(bamboo,[.54,.565,-.243],[.54,.565,2.369],.023,'h',8);
 p.rod(mahogany,[.462,.565,-.243],[.618,.565,-.243],.03,'h',8);
 cushion(p,bamboo,[.54,.56,2.51],[.026,.101,.363],.53,14);
 p.box(orange,[.567,.559,2.59],[.006,.178,.117]);
 // Swing bracket, long shaft, tiller, cowling seam and telltale slots.
 p.box(steel,[0,.367,3.411],[.299,.338,.158],'m');
 p.rod(black,[0,.572,3.531],[0,-.308,3.66],.132,'h',12,.071);
 p.box(ink,[0,-.173,3.64],[.275,.027,.396]);
 prop(p,0,-.31,3.776,.131);
 for(const [y,r,c] of [[.591,.127,black],[.735,.045,orange],[.87,.116,bone]])
  cushion(p,c,[0,y,3.591],[.176,r,.279],.46,16);
 for(let i=-2;i<=2;i++)p.box(ink,[0,.854+.024*i,3.871],[.186,.012,.008]);
 bent(p,steel,[[-.104,.665,3.564],[-.207,.63,3.28],[-.247,.65,2.47]],.025);
 p.rod(rubber,[-.247,.65,2.47],[-.258,.655,2.261],.04,'h',9);
 for(const s of side)p.box(s<0?'#ff7d61':'#66f6b5',[s*.21,.689,-3.569],[.059,.06,.074],'l');
 // A glazed hand compass on the thwart in front of the steering seat.
 p.rod(ink,[0,.111,-.198],[0,.541,-.198],.061,'m',8);
 p.box(mahogany,[0,.512,-.197],[.507,.135,.236]);
 p.ell('#4b7782',[0,.576,-.187],[.099,.083,.097],'g',12);
 p.tor(bronze,[0,.58,-.187],.098,.016,flat,'m',16);
 return {seat:[0,1.492,.62],sightPitch:-.061,chase:[-2.65,2.87,8.39],look:[-.78,.309,-1.26],orbitDistance:11.6};
}

export const COASTAL_STYLES={
 tug:{coast:true,name:'Redbank • azimuth tug',top:-.324,sill:-1.34,
  panel:'#405651',pad:'#2e413d',edge:'#b99765',light:'#ffca80',
  speedX:0,courseX:.183,powerX:-.187,maxSpeed:6.69,
  deckZ:-3.32,deckY:1.27,drop:0},
 foil:{coast:true,name:'Silverline • coastal hydrofoil',top:-.337,sill:-1.43,
  panel:'#324754',pad:'#20313d',edge:'#9dbcc5',light:'#7aeaec',
  speedX:-.179,courseX:.007,powerX:.187,maxSpeed:23.15,
  deckZ:-7.31,deckY:1.23,drop:0},
 outrigger:{coast:true,name:'Tide • outrigger canoe',top:-.354,sill:-1.225,
  panel:'#854528',pad:'#ac7042',edge:'#dca45a',light:'#ffd679',
  speedX:0,courseX:.183,powerX:-.187,maxSpeed:11.32,
  deckZ:-.79,deckY:.16,drop:0}
};
export function buildCoastalVessel(id,tools){
 const p=tools.painter(),camera=({tug,foil,outrigger})[id](p,tools);
 return {plane:p.end(COASTAL_STYLES[id].name),camera};
}

// The working launch has a reverse-raked cabin. The ferry has swept
// posts with an inner reveal. The canoe has open air above the thwart.
export function coastalWindows(p,id,s,strip,curve){
 if(id==='outrigger')return;
 const tug=id==='tug',head=(x,h,d)=>[x,(tug?.74:.711-.044*x*x)+h,(tug?-1.419:-1.103+.066*x*x)+d];
 const arc=(h,d)=>Array.from({length:15},(_,i)=>head((i-7)*.25,h,d));
 strip(arc(0,0),arc(.027,.02),rubber);
 strip(arc(.027,.02),arc(.047,.034),s.edge,'m');
 strip(arc(.047,.034),arc(.36,.13),s.pad);
 for(const k of side){
  const xs=tug?[[.757,.81,.038],[1.26,1.38,.049]]:[[1.105,.657,.057]];
  for(const [a,b,w] of xs){
   const post=(dx,dz)=>[[k*a+dx,curve(a)-.011,s.sill+.032+dz],head(b*k+dx,.045,dz)];
   strip(post(-w-.011,0),post(-w,.024),rubber);
   strip(post(-w,.024),post(-w*.66,.042),s.edge,'m');
   strip(post(-w*.66,.042),post(w*.66,.042),s.panel);
   strip(post(w*.66,.042),post(w,.024),s.edge,'m');
   strip(post(w,.024),post(w+.011,0),rubber);
   p.box(s.pad,[k*a,curve(a)+.014,s.sill+.057],[w*3.48,.067,.093]);
   p.rod(s.edge,[k*a,curve(a)+.023,s.sill+.1],[k*a,curve(a)+.023,s.sill+.112],.013,'m',7);
  }
  if(tug){
   // Park the pair of wiper linkages at the edges of the centre glass.
   const base=[k*.642,-.279,-1.374],tip=[k*.696,.294,-1.391];
   p.rod(rubber,base,tip,.008,'m',6);
   p.rod(rubber,[k*.678,.093,-1.384],[k*.718,.542,-1.40],.011,'h',6);
   p.box(s.pad,[base[0],-.317,-1.327],[.082,.108,.081]);
   p.rod(steel,base,[base[0],base[1],-1.275],.027,'m',9);
   p.rod(rubber,[base[0],base[1],-1.275],[base[0],base[1],-1.262],.013,'h',7);
  }
 }
}

export function coastalControls(p,id,s,{gy,fr,plate,face,levers,switches,bent}){
 if(id==='tug'){
  // Independent azimuth controls with a toothed surround and detents.
  for(const k of side){
   const x=k*.474,y=gy+.013,z=-.935;
   p.rod(ink,[x,y,-1.056],[x,y,z],.113,'h',15,.106);
   p.rod(s.edge,[x,y,z],[x,y,z+.008],.098,'m',15);
   p.rod(rubber,[x,y,z+.008],[x,y,z+.018],.086,'h',15);
   for(let i=-4;i<=4;i++){
    const a=.47*i;
    face(x+.076*Math.sin(a),y+.076*Math.cos(a),.008,.008,i===0?orange:s.light,z+.02);
   }
   p.hinge('wheel',x,y,1.048,()=>{
    p.rod(steel,[x,y,z+.018],[x,y+.021,z+.095],.032,'m',10,.021);
    p.rod(rubber,[x-.071,y+.021,z+.094],[x+.071,y+.021,z+.094],.026,'h',11);
    p.rod(k<0?orange:'#53bb99',[x-.009,y+.021,z+.094],[x+.009,y+.021,z+.094],.029,'m',9);
   });
   switches(k*.773,4,s.light);
  }
 }else if(id==='foil'){
  // Narrow forked yoke with anodised horns and a paired thrust gate.
  const x=-.468,y=gy-.018,z=-.888;
  p.rod(s.edge,[x,y,-1.068],[x,y,z],.047,'m',11,.037);
  p.rod(rubber,[x,y,z],[x,y,z+.027],.034,'h',11,.024);
  for(const k of side)for(let i=0;i<4;i++)p.box('#16252e',[k*.798,gy+.012*i,fr-.015],[.182,.008,.111]);
  p.hinge('wheel',x,y,.67,()=>{
   for(const k of side){
    const point=(a,b)=>[x+k*a,y+b,z];
    bent(p,s.edge,[point(0,0),point(.078,-.023),point(.121,.024),point(.101,.096)],.015,'m',8,.048);
    p.rod(ink,point(.119,.019),point(.096,.105),.023,'h',9);
    p.rod('#6ed5ca',point(.096,.105),point(.094,.113),.015,'m',8);
   }
  });
  levers(.478,2,.085,'#1d374a');
 }else{
  // Varnished tiller extension, stitched grip and red stop lanyard.
  const root=[.649,gy+.022,-1.055],end=[.367,gy+.066,-.829];
  p.hinge('tiller',root[2],root[0],.235,()=>{
   p.rod('#cf8d48',root,end,.029,'h',10,.023);
   const at=t=>root.map((v,i)=>mix(v,end[i],t));
   p.rod(rubber,at(.57),end,.032,'h',10);
   for(let i=0;i<6;i++)p.rod(i===5?s.edge:'#454f4c',at(.59+.071*i),at(.604+.071*i),.034,'m',9);
  });
  p.rod(bronze,[.328,gy+.05,-1.042],[.328,gy+.05,-.978],.019,'m',9);
  p.rod(orange,[.328,gy+.05,-.978],[.328,gy+.05,-.967],.015,'h',8);
  bent(p,orange,[root,[.526,gy-.068,-.912],[.446,gy-.079,-.873],[.361,gy-.083,-.961],[.328,gy+.05,-.992]],.006,'h',6,.049);
  plate(-.472,gy,.168,.123,-.951,bronze,'#773c28');
  for(let i=-1;i<=1;i++){
   const x=-.472+i*.046;
   p.rod(ink,[x,gy,-.956],[x,gy,-.932],.021,'h',8);
   p.rod(i===-1?orange:bone,[x,gy,-.932],[x,gy+.012,-.915],.015,'m',8,.012);
   face(x,gy+.039,.019,.006,i?bone:s.light,-.942);
  }
 }
}
