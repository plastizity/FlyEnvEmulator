// MERIDIAN V14 | B-2 exterior study and retained B-21 game asset.
import * as T from './vendor/three.module.min.js';
const pi=Math.PI,tau=2*pi,clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),mix=(a,b,t)=>a+(b-a)*t;
const bell=(x,w)=>Math.exp(-(x*x)/(w*w)),soft=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t);};
function lut(lo,hi){const a=new T.Color(lo),b=new T.Color(hi);return Array.from({length:97},(_,k)=>a.clone().lerp(b,k/96).getHex());}
const ink=(p,t)=>p[Math.round(96*clamp(t,0,1))];
function standard(name,roughness,metalness){return new T.MeshStandardMaterial({name,roughness,metalness,vertexColors:true,side:T.DoubleSide});}
// A generic monotone drawing-table interpolator, not a universal vehicle builder.
function att(st,x,c){let i=0;while(i+2<st.length&&st[i+1][0]<x)i++;
  const l=st[i],r=st[i+1];
  // Preserve the corners of the drawn outline at each fold.
  return mix(l[c],r[c],clamp((x-l[0])/(r[0]-l[0]),0,1));}
function sculpt(name){
 const objects=new Map(),c=new T.Color();const group=new T.Group();group.name=name;
 function vertex(q,k,b){b.p.push(...q);c.set(k);b.c.push(c.r,c.g,c.b);}
 function mesh(mat){let b=objects.get(mat);if(!b)objects.set(mat,b={p:[],i:[],c:[]});return b;}
 return {group,
 patch(mat,nx,ny,xyz,color,reverse=false){
   const b=mesh(mat),base=b.p.length/3;for(let j=0;j<=ny;j++)for(let i=0;i<=nx;i++){
    const u=i/nx,v=j/ny;vertex(xyz(u,v),typeof color==='function'?color(u,v):color,b);
    if(i<nx&&j<ny){const a=base+i+(nx+1)*j,r=a+1,d=a+nx+1;if(reverse)b.i.push(a,d,r,r,d,d+1);else b.i.push(a,r,d,r,d+1,d);}
   }},
 wrap(mat,xs,n,fn,shade){const b=mesh(mat),base=b.p.length/3;
   for(let i=0;i<xs.length;i++)for(let j=0;j<n;j++){
    const angle=j*tau/n,u=clamp((1-Math.cos(angle))*.5,0,1),face=j<=n/2?1:-1;
    vertex(fn(xs[i],u,face),shade(xs[i],u,face),b);if(i+1<xs.length){const a=base+i*n+j,d=base+i*n+(j+1)%n;b.i.push(a,d,a+n,d,d+n,a+n);}
   }
   // Ends are small but genuinely closed; rims are their own lighting group.
   for(const k of [0,xs.length-1]){const x=xs[k],centre=fn(x,.5,1);centre[1]=.5*(centre[1]+fn(x,.5,-1)[1]);
    const off=b.p.length/3;vertex(centre,shade(x,.5,1),b);for(let j=0;j<n;j++){const a=j*tau/n,u=(1-Math.cos(a))*.5,f=j<=n/2?1:-1;vertex(fn(x,u,f),shade(x,u,f),b);}
    for(let j=0;j<n;j++){const a=off+j+1,d=off+1+(j+1)%n;if(k===0)b.i.push(off,d,a);else b.i.push(off,a,d);}}
 },
 tri(mat,a,d,e,col){const b=mesh(mat),k=b.p.length/3;for(const p of [a,d,e])vertex(p,col,b);b.i.push(k,k+1,k+2);},
 quad(mat,a,d,e,k,col){this.tri(mat,a,d,e,col);this.tri(mat,a,e,k,col);},
 finish(){for(const [mat,b] of objects){const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(b.p,3));g.setAttribute('color',new T.Float32BufferAttribute(b.c,3));g.setIndex(b.i);g.computeVertexNormals();g.computeBoundingSphere();const m=new T.Mesh(g,mat);m.name=mat.name;group.add(m);}return group;}
 };
}

// B-2 display shell. Local coordinates are artwork units at MERIDIAN scale.
// Each outline knot is also a mesh row, so diagonal creases stay straight.
const fan=[[0,-7.22,5.68],[2.56,-5.46,3.91],[4.52,-4.11,5.19],
 [8.57,-1.32,2.24],[14.05,2.45,5.98],[16.62,4.22,4.31]];
function fanBounds(x){const a=Math.abs(x);return [att(fan,a,1),att(fan,a,2)];}
// Cross sections carry a low common deck, a separate cabin crown and a belly.
function drape(x,u,face,lift=0){
 const a=Math.abs(x),[front,back]=fanBounds(a),z=mix(front,back,u);
 const s=a/16.62, d=z-front, aft=back-z;
 const edge=Math.sqrt(Math.max(0,1-(1-clamp(d/.32,0,1))**2));
 const end=soft(0,.72,aft),rim=edge*end;
 const section=Math.sqrt(Math.max(0,u))*(1-u)*(1-.36*u);
 const wing=(.21+1.22*(1-s)**.7)*section;
 const belt=(.131-.18*s)*(1-u)+.015*u+.04*Math.sin(pi*u);
 const shoulder=1-soft(1.75,5.75,a);
 const shell=(.21*shoulder+.055)*soft(0,1.36,d)*(1-soft(.22,1,u));
 const hood=soft(-6.77,-4.97,z)*(1-soft(-3.92,4.85,z));
 const width=1.06+.45*soft(-5.86,-3,z)+.23*soft(-3,2,z);
 const crown=.73*hood*(1-soft(.28,1.18,a/width))+.17*bell(a,1.68)*bell(z+3.45,3.7);
 const keel=.46*(1-soft(.55,3.28,a))*soft(-7.04,-4.05,z)*(1-soft(-3.81,4.83,z));
 // Broad fillets belong to the parent surface and remain continuous under the rims.
 const blend=.17*bell(a-2.48,1.42)*soft(-4.43,-2.26,z)*(1-soft(.63,3.44,z));
 return [x,belt+(face>0?wing+rim*(shell+crown+blend):-.73*wing-rim*keel)+face*lift,z];
}
function foldAt(x,z,lift=0){const [a,b]=fanBounds(x);return drape(x,clamp((z-a)/(b-a),0,1),1,lift);}
const indigo=lut('#353b44','#878f98'),smoke=lut('#101824','#516170');
function nocturne(){
 const h=sculpt('B-2'),skin=standard('B-2 graphite paint',.61,.12),
 glass=standard('B-2 cockpit glass',.21,.21),trim=standard('B-2 inset trim',.57,.17);
 const right=[0],steps=[17,10,10,9,5];
 for(let k=1;k<fan.length;k++)for(let j=1;j<=steps[k-1];j++)right.push(mix(fan[k-1][0],fan[k][0],j/steps[k-1]));
 h.wrap(skin,[...right.slice(1).reverse().map(x=>-x),...right],60,drape,
  (x,u,s)=>ink(indigo,(s>0?.49:.24)+.16*(1-soft(.006,.038,u))-.08*soft(.86,.91,u)));
 for(const side of [-1,1]){
  // Two inset-looking panes per side with a raised bevel. All contours follow the roof.
  for(const [xa,xb,za,zb,zc,zd] of [[.03,.68,-6.14,-5.94,-5.47,-5.37],[.704,1.11,-5.93,-5.31,-5.33,-4.65]]){
   const pane=(u,v,lift)=>{
    const x=side*mix(xa,xb,u)*(1+.035*v),z=mix(mix(za,zb,u),mix(zc,zd,u),v);
    return foldAt(x,z,lift);
   };
   h.patch(glass,8,5,(u,v)=>pane(u,v,.019),ink(smoke,.26),side>0);
   for(let e=0;e<4;e++)h.patch(trim,7,3,(t,v)=>{
    const a=e<2?t:e-2,b=e<2?e:t,k=1+v*.094;
    return pane(.5+(a-.5)*k,.5+(b-.5)*k,[.018,.039,.036,-.012][Math.round(v*3)]);
   },'#424a53',side*(e===0||e===3?1:-1)>0);
  }
  // Shallow relief with sealed, dark end faces. The rail profiles are purely visual.
  const c=2.48;
  // Both end recesses reuse the shoulder boundary. Reverse the profile
  // at the far end so the beveled border turns down towards the shell.
  function relief(t,v){
   const w=1.14+.32*Math.sin(pi*t),a=c+w*v,r=Math.abs(v);
   const z0=-3.81+.47*r-.24*soft(.35,.54,r),z1=2.27-.63*r;
   const z=mix(z0,z1,t), arch=1-soft(.265,.99,r);
   const height=(.40+.048*Math.sin(pi*t)-.096*t)*arch;
   return foldAt(side*a,z,height-.009);
  }
  h.patch(skin,24,14,(u,t)=>relief(t,2*u-1),(u,t)=>ink(indigo,.49+.062*bell(u-.5,.26)),side>0);
  for(const end of [0,1]){
   const sign=end?1:-1;
   function border(u,j){
    const r=u*2-1,p=relief(end,r),a=Math.abs(r),fade=1-soft(.42,.94,a);
    const reach=end?.85:.24, start=p[1], foot=foldAt(p[0],p[2])[1];
    const zs=[0,.071,.094,.017,.024,reach*.54,reach,reach+.052];
    p[2]+=sign*(zs[j]*fade+.009*j);
    const base=foldAt(p[0],p[2])[1];
    p[1]=[start,start-.012,start-.044,start-.067,foot+.036,base+.032,base+.027,base-.025][j];
    if(j>0)p[1]-=soft(.54,.88,a)*(.087+.004*j);
    return p;
   }
   const lip=(start,n,mat,col)=>h.patch(mat,24,n,(u,t)=>border(u,start+Math.round(t*n)),col,sign*side<0);
   lip(0,3,skin,'#727985');
   lip(3,3,trim,'#141a20');
   lip(6,1,skin,'#565e69');
   // Split each paired recess at the centre. The blade follows the lip
   // down into the well and extends onto the shallow exit ramp.
   h.patch(trim,3,5,(u,v)=>{
    const q=border(.5+.019*(u-.5),2+Math.round(5*v));
    q[1]+=[-.009,.026,.026,-.009][Math.round(3*u)];
    q[2]+=sign*.023;return q;
   },end?'#686f76':'#858b92',sign*side<0);
   if(end)for(const x of [.31,.69]){
    h.patch(trim,7,2,(u,v)=>{
     const a=border(x+.21*(u-.5),4),b=border(x+.21*(u-.5),6);
     return [a[0],mix(a[1],b[1],v)+.008,mix(a[2],b[2],v)];
    },(u,v)=>ink(smoke,.42+.29*v),side>0);
   }
  }
  // Painted walkway follows the loft. No copied image or decal.
  const path=[[1.63,-4.31],[2.48,-4.9],[4.02,-3.84],[4.02,-2.93],
   [5.01,-2.26],[5.01,.27],[4.05,.93],[4.05,1.56],[3.66,1.83]];
  for(let k=1;k<path.length;k++){
   const [a,z]=path[k-1],[b,y]=path[k],dx=b-a,dz=y-z,l=Math.hypot(dx,dz);
   h.patch(trim,7,1,(u,v)=>foldAt(side*(a+u*dx-v*.024*dz/l),z+u*dz+v*.024*dx/l,.014),'#818994',side>0);
  }
  for(const offset of [0,.07]){
   h.patch(trim,32,1,(u,v)=>{
    const x=mix(5.55,13.75,u),[a,b]=fanBounds(x);
    return foldAt(side*x,a+.46+offset+v*.022,.012);
   },'#7c838d',side>0);
  }
  // Segmented rear borders follow the polygonal perimeter.
  for(const x of [5.18,7.53,9.18,11.92,13.68,14.92]){
   h.patch(trim,1,6,(u,v)=>{
    const xx=x+.035*u,[a,z]=fanBounds(xx);
    return foldAt(side*xx,z-mix(.06,Math.min(.95,(z-a)*.27),v),.014);
   },'#353b44',side<0);
  }
  // The top access panel follows the curved centre section.
  for(const [d,col] of [[1,'#8c9399'],[.88,'#4c555d'],[.70,'#636c76']]){
   h.patch(trim,6,9,(u,v)=>foldAt(side*d*u*(.54-.15*soft(.27,.50,Math.abs(v-.5))),
    -1.95+d*(v-.5)*1.29,.022+.07*(1-d)),col,side>0);
  }
  for(let k=1;k<fan.length;k++){
   const row=(t,v)=>{const x=mix(fan[k-1][0],fan[k][0],t),[a,b]=fanBounds(x);
    return foldAt(side*x,b-Math.min(.42+v*.027,(b-a)*(.34+v*.02)),.013);};
   h.patch(trim,14,1,row,'#404753',side<0);
  }
 }
 return h.finish();
}

// B-21 visual study. These are estimated game-art curves. In particular the
// trailing outline is an interpretation, not a measurement from a plan.
const plateRows=[
 [0,-7.84,5.45],[.38,-7.64,5.19],[1.46,-6.91,4.47],
 [3.76,-5.36,2.94],[6.54,-3.48,1.09],[9.23,-1.67,1.81],
 [13.61,1.29,2.98],[16.46,3.21,3.34]];
function station(x){
 const a=Math.abs(x);return [x,att(plateRows,a,1),att(plateRows,a,2)];
}
function pointOn([x,front,back],u,top=true){
 const a=Math.abs(x),s=a/16.46,z=mix(front,back,u),f=z-front;
 // Sharply defined outline with a low arched central deck and dropped beak.
 const edge=mix(.10-.22*s-.22*bell(a,.87),-.022,u);
 const radius=Math.sqrt(Math.max(0,u))*(1-u);
 const sheet=radius*(.14+1.34*(1-s)**.74)*(1-.33*u);
 const fair=soft(0,.95,f)*soft(0,1.42,back-z);
 const hull=(1-soft(.76,5.27,a))*soft(-7.8,-5.72,z)*(1-soft(-3.7,5.4,z));
 const hood=soft(-7.47,-5.05,z)*(1-soft(-4.72,2.4,z));
 const cabin=(1-soft(.32,1.83+.34*soft(-6,-2,z),a))*hood;
 const shoulder=bell(a-2.59,1.32)*soft(-5.66,-3.21,z)*(1-soft(-1.4,2.22,z));
 const belly=(1-soft(.83,3.65,a))*soft(-7.78,-5.7,z)*(1-soft(-2.4,5.2,z));
 const y=top?sheet+fair*(.43*hull+.84*cabin+.38*shoulder):
             -.68*sheet-fair*(.61*belly+.18*hull);
 return [x,edge+y,z];
}
function lunette(){
 const h=sculpt('B-21'),skin=standard('B-21 satin ash grey',.58,.085),
 glass=standard('B-21 smoked glazing',.21,.18),inset=standard('B-21 panel reveals',.62,.09);
 const tones=lut('#666f78','#d5d7d8'),right=[0],steps=[4,10,17,10,6,6,5];
 for(let k=1;k<plateRows.length;k++)for(let j=1;j<=steps[k-1];j++)
  right.push(mix(plateRows[k-1][0],plateRows[k][0],j/steps[k-1]));
 h.wrap(skin,[...right.slice(1).reverse().map(x=>-x),...right],80,
  (x,u,face)=>pointOn(station(x),u,face>0),
  (x,u,face)=>ink(tones,(face>0?.62:.37)+.12*(1-soft(.014,.037,u))-.09*soft(.84,.88,u)));
 // Features use this common projection onto the same sculpted roof.
 const roof=(x,z,offset=0)=>{
  const row=station(x),q=pointOn(row,clamp((z-row[1])/(row[2]-row[1]),0,1));
  q[1]+=offset;return q;
 };
 for(const side of [-1,1]){
  // Paired swept front panes and tapered side lights, each with a rolled frame.
  for(const [xa,xb,f0,f1,b0,b1] of [
   [.035,.79,-6.84,-6.31,-6.06,-5.96],
   [.86,1.39,-6.18,-5.36,-5.83,-5.11]]){
   const pane=(u,v,pad)=>roof(side*mix(xa,xb-.055*v,u),
    mix(mix(f0,f1,u),mix(b0,b1,u),v),pad);
   h.patch(glass,9,5,(u,v)=>pane(u,v,.026),'#172432',side>0);
   for(let e=0;e<4;e++)h.patch(skin,9,3,(t,v)=>{
    const i=e<2?t:e-2,j=e<2?e:t;
    return pane(.5+(i-.5)*(1+.087*v),.5+(j-.5)*(1+.123*v),
     [.026,.041,.034,-.013][Math.round(v*3)]);
   },'#90989f',side*(e===0||e===3?1:-1)>0);
  }
  // A broad shallow fold dissolving into the common crown, with a dark
  // closed reveal under its leading lip. No interior machinery or ducts.
  function fold(v,t){
   const x=2.78+v*(1.35+.27*Math.sin(t*pi))+.19*t;
   const z=mix(-4.42+.69*v+.18*v*v,1.02-.37*v,t);
   const fade=(1-soft(.22,.98,Math.abs(v)))*(1-soft(.04,1,t));
   return roof(side*x,z,.235*fade-.012);
  }
  h.patch(skin,24,16,(u,t)=>fold(2*u-1,t),
   (u,t)=>ink(tones,.62+.035*Math.sin(pi*u)),side>0);
  const lip=(v,k)=>{
   const q=fold(v,0),fade=1-soft(.2,.96,Math.abs(v));
   const z=q[2]-[0,.053,.075,.012,.13,.21][k]*fade-.006*k;
   return roof(q[0],z,[.235,.228,.19,.034,.017,-.022][k]*fade-.012);
  };
  for(const [i,n,m,col] of [[0,2,skin,'#acb3ba'],[2,3,inset,'#28323c']])
   h.patch(m,24,n,(u,t)=>lip(2*u-1,i+Math.round(t*n)),col,side<0);
  // Narrow swept cheek recess at the rear of each fairing. A raised
  // rim fades to zero height as the satin paint resumes.
  h.patch(inset,24,6,(u,v)=>{
   const x=mix(2.0,4.04,u),a=Math.sin(pi*u)**.63;
   return roof(side*x,1.26-.59*u+v*(.12+.33*a),.016+a*[.004,.051,.046,.016,.011,.005,0][Math.round(v*6)]);
  },(u,v)=>v<.32?'#9ca4ae':v<.7?'#46515b':'#818992',side>0);
  // Recessed-looking sawtooth trim on the long, unbroken wing panels.
  for(const x of [4.92,7.85,10.64,12.83,14.22]){
   h.patch(inset,1,10,(u,v)=>{
    const row=station(side*(x+.027*u+.085*Math.max(0,1-5*Math.abs(v-.5))));
    return roof(row[0],mix(row[2]-.09,row[2]-.25*(row[2]-row[1]),v),.015);
   },'#79838d',side<0);
  }
  for(const [x0,x1] of [[4.53,6.54],[6.54,9.23],[9.23,13.61],[13.61,15.47]]){
   h.patch(skin,14,2,(u,v)=>{
    const [x,z]=station(side*mix(x0,x1,u));
    return roof(x,z+.242+.045*v,.016);
   },'#bfc3c7',side>0);
  }
  // Narrow edge bands trace each straight outline segment independently.
  for(let k=1;k<plateRows.length;k++){
   const [x0]=plateRows[k-1],[x1]=plateRows[k];
   h.patch(inset,18,1,(u,v)=>{
    const row=station(side*mix(x0,x1,u));
    const d=Math.min(.32,(row[2]-row[1])*.2);
    return roof(row[0],row[2]-d*(1+.078*v),.012);
   },'#828b94',side<0);
  }
 }
 const plane=h.finish();
 for(const m of plane.children)m.geometry.userData.preserveLODBoundaries=true;
 return plane;
}
function deck(){
 const h=sculpt('Nocturne / recreational panorama deck'),metal=new T.MeshStandardMaterial({name:'Recreational dash',roughness:.71,metalness:.04,vertexColors:true,side:T.DoubleSide}),
  lcd=new T.MeshBasicMaterial({name:'Civil instrument screen',vertexColors:true,side:T.DoubleSide});
 const face=(x,y,w,k,z,m,c)=>h.quad(m,[x-w/2,y-k/2,z],[x+w/2,y-k/2,z],[x+w/2,y+k/2,z],[x-w/2,y+k/2,z],c);
 const bar=(x1,y1,x2,y2,w,col,z=-.993)=>{const dx=x2-x1,dy=y2-y1,L=Math.hypot(dx,dy)||1,nx=-dy*w/(2*L),ny=dx*w/(2*L);h.quad(lcd,[x1+nx,y1+ny,z],[x2+nx,y2+ny,z],[x2-nx,y2-ny,z],[x1-nx,y1-ny,z],col);};
 const pts=[[-1.26,-.57,-1.16],[-.81,-.412,-1.078],[-.37,-.348,-1.039],[.40,-.348,-1.039],[.85,-.421,-1.078],[1.26,-.57,-1.16]];
 for(let j=1;j<pts.length;j++){const p=pts[j-1],q=pts[j];h.quad(metal,p,q,[q[0]*.94,q[1]+.015,q[2]-.58],[p[0]*.94,p[1]+.015,p[2]-.58],'#394247');h.quad(metal,p,q,[q[0],-.89,q[2]],[p[0],-.89,p[2]],'#293338');}
 for(const s of [-1,1])h.quad(metal,[s*1.065,-.57,-1.185],[s*1.12,-.57,-1.185],[s*.735,.79,-1.54],[s*.708,.79,-1.54],'#535e61');
 // Rounded leather coaming, almost-black pocket beneath the brow and inset
 // screen rims lend depth without adding batches or narrowing the sightline.
 const lipY=x=>-.351-.22*Math.pow(Math.abs(x)/1.24,2.2),lipZ=x=>-1.04-.13*(x/1.24)**2;
 h.patch(metal,49,12,(u,v)=>{const x=mix(-1.235,1.235,u),a=mix(-1.15,2.95,v);return [x,lipY(x)+.033*Math.sin(a),lipZ(x)+.036*Math.cos(a)];},(u,v)=>v<.16?'#2b3537':v>.77?'#3f4848':'#4d5553',true);
 for(const side of [-1,1])h.patch(metal,12,3,(u,v)=>{const x=side*mix(.59,1.14,u);return [x,lipY(x)-.025-.14*v,lipZ(x)-.009+.008*v];},'#293235',side<0);
 const my=-.477;
 for(const x of [-.245,.067,.355]){
  face(x,my,.276,.185,-1.020,metal,'#1e282d');face(x,my+.002,.261,.172,-1.016,metal,'#616964');face(x,my,.250,.159,-1.013,metal,'#303c40');face(x,my,.238,.147,-1.008,lcd,'#1a2e36');
 }
 face(-.245,my+.035,.223,.071,-1.005,lcd,'#477286');face(-.245,my-.034,.223,.067,-1.005,lcd,'#806a52');
 for(let j=-2;j<=2;j++)bar(-.27,my+j*.021,-.22,my+j*.021,.002,'#d0d8c7');
 bar(-.29,my,-.254,my,.0036,'#eac78e');bar(-.237,my,-.202,my,.0036,'#eac78e');
 for(let n=0;n<3;n++){const r=.027+n*.023;for(let j=0;j<16;j++){const aa=(18+j*9)*pi/180,bb=aa+pi*.05;bar(.067+r*Math.cos(aa),my-.03+r*Math.sin(aa),.067+r*Math.cos(bb),my-.03+r*Math.sin(bb),.0016,'#74a297');}}
 bar(.039,my-.049,.068,my-.003,.0026,'#97c6ab');bar(.068,my-.003,.12,my+.036,.0026,'#97c6ab');
 for(let j=0;j<7;j++){const x=.333+j*.014;bar(x,my-.038,x,my-.017+j*.006,.006,'#81b4a4');}
 const g=h.finish();
 const pointer=new T.Mesh(new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute([-.002,-.004,0,.002,-.004,0,0,.039,0],3)),new T.MeshBasicMaterial({name:'Display throttle needle',color:'#edc58d',side:T.DoubleSide}));
 pointer.name='Civil throttle indicator';pointer.position.set(.287,my-.005,-.986);g.add(pointer);
 g.userData.syncInstruments=f=>pointer.rotation.z=2.25-4.5*clamp(Number(f?.throttle)||0,0,1);
 return g;
}

// A second, independently laid out salon keeps Lunette's first-person view
// as identifiable as the outer sculpture. Generic decorative travel gauges.
function pearlSalon(){
 const h=sculpt('Lunette / panoramic porcelain salon'),paint=standard('Lunette cream cockpit trim',.72,.04);
 const lit=new T.MeshBasicMaterial({name:'Lunette travel display',side:T.DoubleSide,vertexColors:true});
 const y=x=>-.407-.18*Math.abs(x/1.24)**2.1,z=x=>-1.10-.15*(x/1.24)**2;
 h.patch(paint,55,11,(u,v)=>{const x=mix(-1.25,1.25,u),a=mix(-1.4,3.13,v);return [x,y(x)+.04*Math.sin(a),z(x)+.043*Math.cos(a)];},'#7d827b',true);
 h.patch(paint,48,5,(u,v)=>{const x=mix(-1.25,1.25,u);return [x,y(x)-.02-.46*v,z(x)-.012+.04*v];},'#384143',true);
 for(const x of [-.32,0,.32]){
   h.patch(paint,36,4,(u,v)=>{const a=mix(.005,tau-.005,u),r=mix(.093,.11,v);return [x+r*Math.cos(a),-.567+r*Math.sin(a),-1.05];},'#aaa596',true);
   for(let j=0;j<12;j++){const a=mix(.3,2.85,j/11),cx=x+.075*Math.cos(a),cy=-.567+.075*Math.sin(a);
    h.quad(lit,[cx-.002,cy-.004,-1.041],[cx+.002,cy-.004,-1.041],[cx+.002,cy+.004,-1.041],[cx-.002,cy+.004,-1.041],'#c3c4ad');}
 }
 const g=h.finish(),ng=new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute([-.003,0,0,.003,0,0,0,.069,0],3)),
 needle=new T.Mesh(ng,new T.MeshBasicMaterial({name:'Lunette travel dial',side:T.DoubleSide,color:0xd4ae7e}));needle.position.set(0,-.567,-1.021);g.add(needle);
 g.userData.syncInstruments=f=>needle.rotation.z=2.1-4.2*clamp(Number(f?.throttle)||0,0,1);return g;
}
export function buildFlyingWing(id='b2'){
 if(id!=='b2'&&id!=='b21')throw new RangeError('Unknown exhibition piece: '+id);
 const crescent=id==='b21',plane=crescent?lunette():nocturne(),cockpit=crescent?pearlSalon():deck();
 const camera=crescent?{seat:[-.48,1.24,-4.54],chase:[1.50,8.35,28.1],look:[0,.21,-7.96],orbitDistance:39.8}:{seat:[-.55,1.285,-4.85],chase:[1.65,8.82,30.15],look:[0,.21,-8.95],orbitDistance:42};
 const rp=(x,u)=>pointOn(station(x),u,true);
 const airflowAnchors=crescent?{tip:rp(16.39,.63),innerTip:rp(14.91,.64),overWing:rp(6.09,.36),nose:rp(.85,.21)}:
   {tip:drape(16.44,.68,1,.009),innerTip:drape(14.98,.74,1,.009),overWing:drape(6.1,.38,1,.012),nose:foldAt(.85,-5.61,.011)};
 plane.userData.aircraftId=id;const tip=airflowAnchors.tip;plane.userData.airflowAnchors={wingtipLeft:[-tip[0],tip[1],tip[2]],wingtipRight:tip.slice()};
 return {plane,cockpit,camera,airflowAnchors,update(f,dt,mode){if(mode===1)cockpit.userData.syncInstruments(f);}};
}
