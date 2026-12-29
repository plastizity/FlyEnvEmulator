// Existing procedural vehicle asset factory only. Opaque appearance resources; no scene, camera or LOD owner.
import * as T from './vendor/three.module.min.js';
import { buildPropModel } from './prop-models.js';
import {createAerostatModel} from './aerostat-models.js';
import {MARINE_PROFILES} from './marine-physics.js';
import {highPair} from './high-pair.js';
import {deltaPair} from './delta-pair.js';
import {concorde} from './concorde.js';
import { buildJetModel, buildSportDeck, buildCivilDeck } from './jet-models.js';
import { buildStealthFighterModel } from './stealth-fighters.js';
import { buildFlyingWing } from './flying-wing.js';
import { buildSwanModel } from './swan-art.js';
import { buildMarineModel } from './marine-models.js';
const R=6371000, rad=Math.PI/180, clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const Z=new T.Vector3(0,0,1), X=new T.Vector3(1,0,0), Y=new T.Vector3(0,1,0);
const A=(x,y,z)=>new T.Vector3(x,y,z);

const ivory='#eeeae0', belly='#47596b', orange='#db623d', ink='#243341', metallic='#afb9be';
function vertexColorGeo(p,id,colors){const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(p,3));geo.setIndex(id);
  if(colors)geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));geo.computeVertexNormals();return geo;
}
function addC(buffer,c){const k=new T.Color(c);buffer.push(k.r,k.g,k.b);}
// Loft rings [z,x radius,y radius,y centre]. Increasing angular resolution gives
// clean silhouettes at cockpit range; line and color break up the fuselage side.
function loft(rings,colorFn,segments=48){const p=[],cs=[],id=[];
  for(let j=0;j<rings.length;j++){const [z,rx,ry,cy]=rings[j];for(let i=0;i<segments;i++){
    const ang=2*Math.PI*i/segments,xx=Math.cos(ang),yy=Math.sin(ang);
    p.push(xx*rx,cy+yy*ry,z);addC(cs,colorFn(z,xx,yy,j));
    if(j+1<rings.length){const a=j*segments+i,b=j*segments+(i+1)%segments;
      id.push(a,b,a+segments,b,b+segments,a+segments);}
  }}
  return vertexColorGeo(p,id,cs);
}
function wing(stations,side,fin=false,paint=()=>ivory){
  const p=[],cs=[],idx=[], samples=18,n=samples*2;
  for(let j=0;j<stations.length;j++){
    const [spanY,h,front,back,thick]=stations[j],c=back-front;
    for(let i=0;i<n;i++){
      const angle=2*Math.PI*i/n,u=(1.-Math.cos(angle))*.5,up=i<=samples?1:-1;
      const profile=5*(.2969*Math.sqrt(u)-.126*u-.3516*u*u+.2843*u**3-.1036*u**4);
      const z=front+c*u,ht=up*profile*thick*c+.017*c*4*u*(1-u);
      if(fin)p.push(side*(h+ht),spanY,z);else p.push(side*spanY,h+ht,z);
      addC(cs,paint(j,u,up));
      if(j+1<stations.length){
        let a=j*n+i,b=j*n+(i+1)%n, rev=fin?side>0:side<0;
        if(!rev)idx.push(a,b,a+n,b,b+n,a+n);else idx.push(a,a+n,b,b,a+n,b+n);
      }
    }
  }
  // Close exposed tip; root overlaps the body.
  const base=(stations.length-1)*n,flipped=fin?side>0:side<0;
  // The mirrored/vertical side shell reverses winding; its closing face must
  // reverse as well. No welding of nearby independent artistic details.
  for(let k=1;k<n-1;k++){if(flipped)idx.push(base,base+k+1,base+k);else idx.push(base,base+k,base+k+1);}
  return vertexColorGeo(p,idx,cs);
}
// Bake many static parts once, not one draw call per porthole/brace/nacelle.
function builder(){
  const batches=new Map();
  return {add(geo,mat,pos=A(0,0,0),q=new T.Quaternion(),scale=A(1,1,1),tint='#ffffff'){
    geo.applyMatrix4(new T.Matrix4().compose(pos,q,scale)); const ix=geo.index?.array;
    const posA=geo.getAttribute('position'),norm=geo.getAttribute('normal'),col=geo.getAttribute('color');
    let b=batches.get(mat);if(!b)batches.set(mat,b={p:[],n:[],c:[],i:[]});
    const start=b.p.length/3, c=new T.Color(tint);
    for(let j=0;j<posA.count;j++){
      b.p.push(posA.getX(j),posA.getY(j),posA.getZ(j));
      b.n.push(norm.getX(j),norm.getY(j),norm.getZ(j));
      b.c.push(c.r*(col?col.getX(j):1),c.g*(col?col.getY(j):1),c.b*(col?col.getZ(j):1));
    }
    if(ix){for(const j of ix)b.i.push(start+j);}else{for(let i=0;i<posA.count;i++)b.i.push(start+i);}
    geo.dispose();
  },finish(){const g=new T.Group();
    for(const [mat,d] of batches){
      const geo=new T.BufferGeometry();for(const [n,a] of [['position',d.p],['normal',d.n],['color',d.c]])geo.setAttribute(n,new T.Float32BufferAttribute(a,3));
      geo.setIndex(d.i);geo.computeBoundingSphere();g.add(new T.Mesh(geo,mat));
    }return g;}};
}
function std(rough=.55,metal=.12){return new T.MeshStandardMaterial({vertexColors:true,roughness:rough,metalness:metal,side:T.DoubleSide});}
function segment(b,a,p,r0,r1,mat,color){
  const v=p.clone().sub(a);b.add(new T.CylinderGeometry(r1,r0,v.length(),12),mat,a.clone().add(p).multiplyScalar(.5),new T.Quaternion().setFromUnitVectors(Y,v.normalize()),A(1,1,1),color);
}
function poly(b,vs,mat,color){
  const p=[],idx=[];for(const v of vs)p.push(...v);for(let j=1;j<vs.length-1;j++)idx.push(0,j,j+1);
  b.add(vertexColorGeo(p,idx,null),mat,undefined,undefined,undefined,color);
}
// MR-07 civil survey jet. All skin, markings and cabin parts are constructed in
// metres; there is no model, image, font, texture or request to an external host.
const cream='#e6e3d9', underside='#c5cccb', marine='#283e4b', teal='#376969', signal='#c75635', silver='#b9c3c2';
const qId=()=>new T.Quaternion();
function paintMaterial(name,r,m){const mat=std(r,m);mat.name=name;return mat;}
function gridPatch(fn,nu,nv){const p=[],id=[];for(let j=0;j<=nv;j++)for(let i=0;i<=nu;i++){
  p.push(...fn(i/nu,j/nv));if(i<nu&&j<nv){const a=j*(nu+1)+i;id.push(a,a+1,a+nu+1,a+1,a+nu+2,a+nu+1);}}
  return vertexColorGeo(p,id,null);}
function at(arr,z){let i=1;while(i+1<arr.length&&arr[i][0]<z)i++;const a=arr[i-1],b=arr[i],u=clamp((z-a[0])/(b[0]-a[0]),0,1);
  return a.map((v,k)=>v+(b[k]-v)*u);}
const shellStations=[[-8.65,.012,.016,-.21],[-8.51,.23,.18,-.19],[-8.12,.52,.40,-.14],[-7.55,.74,.57,-.12],
  [-6.86,.88,.72,-.095],[-6.13,1.00,.92,-.015],[-5.24,1.095,1.07,.035],[-4.27,1.15,1.15,.050],
  [-2.65,1.17,1.18,.055],[.65,1.17,1.18,.055],[2.35,1.13,1.14,.085],[3.98,1.01,1.045,.13],
  [5.36,.815,.86,.19],[6.72,.58,.65,.29],[7.79,.36,.43,.40],[8.40,.145,.20,.465],[8.65,.022,.058,.485]];
// Shape-preserving cubic envelope. Unlike straight section interpolation, the
// highlight and neck/forebody silhouette stay continuous when orbiting the jet.
function shellFrame(z){let i=1;while(i+1<shellStations.length&&shellStations[i][0]<z)i++;const s=shellStations,
    a=s[i-1],b=s[i],h=b[0]-a[0],u=clamp((z-a[0])/h,0,1),v=1-u;
  const slope=(i,k)=>{if(i===0)return(s[1][k]-s[0][k])/(s[1][0]-s[0][0]);if(i===s.length-1)return(s[i][k]-s[i-1][k])/(s[i][0]-s[i-1][0]);
    const h0=s[i][0]-s[i-1][0],h1=s[i+1][0]-s[i][0],d0=(s[i][k]-s[i-1][k])/h0,d1=(s[i+1][k]-s[i][k])/h1;
    if(d0*d1<=0)return 0;return(3*(h0+h1))/((2*h1+h0)/d0+(h1+2*h0)/d1);};
  return [z,...[1,2,3].map(k=>a[k]*v*v*(3-2*v)+b[k]*u*u*(3-2*u)+h*(slope(i-1,k)*u*v*v-slope(i,k)*u*u*v))];}
function skin(side,z,angle,h=.014){const [,rx,ry,cy]=shellFrame(z);return [side*(rx+h)*Math.cos(angle),cy+(ry+h)*Math.sin(angle),z];}
function panel(b,mat,side,quad,color,h=0.024,nu=8,nv=6){
  // Each panel is parameterised on the pressure skin; no flat decals clipping
  // into the curved fuselage. Corners are [longitudinal, azimuth from side].
  b.add(gridPatch((u,v)=>{const a=quad[0],d=quad[1],e=quad[2],k=quad[3];
    return skin(side,(1-v)*(a[0]*(1-u)+d[0]*u)+v*(k[0]*(1-u)+e[0]*u),(1-v)*(a[1]*(1-u)+d[1]*u)+v*(k[1]*(1-u)+e[1]*u),h);},nu,nv),mat,undefined,undefined,undefined,color);
}
function band(b,mat,side,z0,z1,angle,w,col,h=.010){b.add(gridPatch((u,v)=>{const z=z0+(z1-z0)*u;return skin(side,z,angle(z)+(v-.5)*w,h);},32,1),mat,undefined,undefined,undefined,col);}
function ellipsePanel(b,mat,side,z,ang,rz,ra,col,h){
  // Superelliptical, flush civil cabin windows; trim and glass share silhouette.
  const p=skin(side,z,ang,h),pos=[...p],id=[];for(let i=0;i<24;i++){const a=Math.PI*2*i/24;
    const cv=Math.cos(a),sn=Math.sin(a);pos.push(...skin(side,z+rz*Math.sign(cv)*Math.pow(Math.abs(cv),.70),ang+ra*Math.sign(sn)*Math.pow(Math.abs(sn),.70),h));id.push(0,1+i,1+(i+1)%24);}
  b.add(vertexColorGeo(pos,id,null),mat,undefined,undefined,undefined,col);}
const mainWing=[[.46,-.24,-3.17,3.04,.128],[1.10,-.20,-2.87,2.83,.121],[2.45,-.112,-2.01,2.74,.115],[4.75,.055,-.54,2.88,.105],
 [6.63,.228,.48,3.13,.097],[7.73,.326,1.14,3.30,.09],[8.67,.428,1.87,3.49,.083],
 [8.98,.475,2.11,3.53,.077],[9.13,.533,2.28,3.56,.072],[9.245,.675,2.43,3.58,.062],[9.337,.906,2.55,3.605,.058],
 [9.414,1.234,2.75,3.62,.054],[9.52,1.59,2.96,3.64,.048]];
const horizontal=[[.015,3.08,5.66,7.80,.10],[.48,3.09,5.77,7.82,.099],[1.55,3.18,6.12,7.97,.094],
 [2.82,3.31,6.68,8.06,.088],[3.55,3.38,7.04,8.08,.078],[3.79,3.405,7.28,8.01,.064]];
const vertical=[[.54,0,2.64,8.18,.126],[.90,0,3.56,8.17,.121],[1.31,0,4.30,8.14,.113],
 [2.14,0,5.19,8.08,.106],[2.80,0,5.73,8.05,.097],[3.12,0,5.98,8.035,.087],[3.43,0,6.23,8.015,.083],[3.66,0,6.45,7.98,.070]];
function foilXYZ(st,side,span,u,face=1,fin=false,gap=0){
  const [sx,y,front,back,t]=at(st,span),c=back-front,profile=5*(.2969*Math.sqrt(u)-.126*u-.3516*u*u+.2843*u**3-.1036*u**4);
  const height=face*(profile*t*c+gap)+.017*c*4*u*(1-u);
  return fin?[side*(y+height),sx,front+c*u]:[side*sx,y+height,front+c*u];}
function wingBand(b,st,side,mat,left,right,u0,u1,color,fin=false,face=1,gap=.012){
  b.add(gridPatch((t,v)=>foilXYZ(st,side,left+(right-left)*t,u0+(u1-u0)*v,face,fin,gap),12,2),mat,undefined,undefined,undefined,color);}
function stroke3D(b,points,mat,col,r=.018){for(let k=1;k<points.length;k++)segment(b,A(...points[k-1]),A(...points[k]),r,r,mat,col);}
const glyphs={M:['10001','11011','10101','10001','10001','10001','10001'],R:['11110','10001','10001','11110','10100','10010','10001'],
 E:['11111','10000','10000','11110','10000','10000','11111'],I:['111','010','010','010','010','010','111'],D:['11110','10001','10001','10001','10001','10001','11110'],
 A:['01110','10001','10001','11111','10001','10001','10001'],N:['10001','11001','11001','10101','10011','10011','10001'],
 '0':['01110','10001','10011','10101','11001','10001','01110'],'7':['11111','00001','00010','00100','01000','01000','01000'],'-':['000','000','000','111','000','000','000']};
function lettering(b,text,point,mat,col){
  let width=0;for(const c of text)width+=glyphs[c][0].length+1;
  let x=0;for(const c of text){const g=glyphs[c];for(let row=0;row<7;row++){let t=0;while(t<g[row].length){if(g[row][t]==='0'){t++;continue;}
    let e=t+1;while(e<g[row].length&&g[row][e]==='1')e++;
    const x1=(x+t)/width,x2=(x+e)/width,y0=(6-row)/7,y1=(7-row)/7;
    poly(b,[point(x1,y0),point(x2,y0),point(x2,y1),point(x1,y1)],mat,col);t=e;}}x+=g[0].length+1;}}
function buildPlane(){
  // MR-07 is an independently authored game mesh, not aircraft engineering.
  // Only the exterior proportions use the SAME civil Phenom 300E reference:
  // Embraer 2025 brochure p10 (17.30 m remains our game length). The original
  // game flight proxy and cameras intentionally do not inherit these widths.
  const LEN=17.30,wingHalf=LEN*(15.91/15.64)*.5,tailHalf=LEN*(5.97/15.64)*.5;
  const b=builder(),paint=paintMaterial('Pearl enamel',.39,.065),metal=paintMaterial('Satin nickel',.35,.38),
    rubber=paintMaterial('Carbon and seals',.76,.03),glass=paintMaterial('Laminated civil glazing',.22,.09),
    lamps=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide});lamps.name='Navigation lenses';
  const white='#ddded9',cool='#b8c1c2',navy='#20323b',pale='#a9b7b7',gold='#b8a98f',rub='#25343b';
  const paintGeom=(g,m,tint)=>b.add(g,m,undefined,undefined,undefined,tint);
  // z, half-width, half-depth, centreline. A distinct nose shoulder, rising
  // windshield brow, long even cabin crown, and low attenuated tailcone.
  const S=[[-8.65,.011,.015,-.325],[-8.51,.177,.115,-.32],[-8.20,.34,.217,-.285],[-7.72,.493,.311,-.218],
    [-7.15,.640,.437,-.152],[-6.68,.771,.601,-.066],[-6.17,.845,.797,.025],[-5.63,.904,.949,.095],
    [-5.03,.948,1.045,.121],[-4.23,.975,1.092,.134],[-2.33,.984,1.107,.138],[.35,.985,1.107,.140],
    [1.53,.960,1.078,.150],[2.60,.904,.996,.153],[3.49,.818,.895,.163],[4.40,.696,.742,.185],
    [5.12,.560,.583,.215],[5.82,.421,.410,.245],[6.42,.276,.267,.281],[6.91,.126,.139,.305],[7.08,.042,.080,.318]];
  const slope=(j,k)=>{if(!j)return(S[1][k]-S[0][k])/(S[1][0]-S[0][0]);
    if(j===S.length-1)return(S[j][k]-S[j-1][k])/(S[j][0]-S[j-1][0]);
    const h0=S[j][0]-S[j-1][0],h1=S[j+1][0]-S[j][0],p=(S[j][k]-S[j-1][k])/h0,q=(S[j+1][k]-S[j][k])/h1;
    return p*q<=0?0:(3*(h0+h1))/((2*h1+h0)/p+(h1+2*h0)/q);};
  const slopes=S.map((r,j)=>[0,slope(j,1),slope(j,2),slope(j,3)]);
  function section(z){let j=1;while(j+1<S.length&&S[j][0]<z)j++;const l=S[j-1],r=S[j],d=r[0]-l[0],u=clamp((z-l[0])/d,0,1),v=1-u;
    const blend=k=>l[k]*v*v*(3-2*v)+r[k]*u*u*(3-2*u)+d*(slopes[j-1][k]*u*v*v-slopes[j][k]*u*u*v);
    return [z,blend(1),blend(2),blend(3)];}
  const sg=(n,e)=>Math.sign(n)*Math.abs(n)**e;
  function onRing(RR,co,si,gap=0){const [z,xr,yr,cy]=RR;
    const cheek=.96-.09*clamp((z+7.4)/1.8,0,1)*clamp((7.6-z)/2.5,0,1);
    return [(xr+gap)*sg(co,cheek)*(1+.027*si),cy+(yr+gap)*sg(si,si<0?.94:1),z];}
  function P(side,z,a,h=0){return onRing(section(z),side*Math.cos(a),Math.sin(a),h);}
  const zs=[];for(let j=0;j<S.length-1;j++)for(let k=0;k<3;k++)zs.push(S[j][0]+(S[j+1][0]-S[j][0])*k/3);zs.push(S.at(-1)[0]);
  const pp=[],nn=[],ii=[],cc=[],seg=56;
  for(let j=0;j<zs.length;j++){const z=zs[j],ss=section(z),lo=section(Math.max(S[0][0],z-.004)),hi=section(Math.min(S.at(-1)[0],z+.004));
    for(let k=0;k<seg;k++){const a=k*Math.PI*2/seg,c=Math.cos(a),v=Math.sin(a),p=onRing(ss,c,v);pp.push(...p);
      const p0=onRing(ss,Math.cos(a-.0015),Math.sin(a-.0015)),p1=onRing(ss,Math.cos(a+.0015),Math.sin(a+.0015)),l=onRing(lo,c,v),h=onRing(hi,c,v);
      const ax=p1[0]-p0[0],ay=p1[1]-p0[1],dx=h[0]-l[0],dy=h[1]-l[1],dz=h[2]-l[2],nx=ay*dz,ny=-ax*dz,nz=ax*dy-ay*dx,n=Math.hypot(nx,ny,nz)||1;
      nn.push(nx/n,ny/n,nz/n);addC(cc,v<-.5?navy:v<-.38?'#43535b':white);
      if(j+1<zs.length){const A=j*seg+k,D=j*seg+(k+1)%seg;ii.push(A,D,A+seg,D,D+seg,A+seg);}}}
  for(const end of [0,1]){const j=end?zs.length-1:0,c=pp.length/3;
    pp.push(0,section(zs[j])[3],zs[j]);nn.push(0,0,end?1:-1);addC(cc,end?navy:white);
    for(let k=0;k<seg;k++){const A=j*seg+k,D=j*seg+(k+1)%seg;ii.push(c,end?A:D,end?D:A);}}
  const hull=vertexColorGeo(pp,ii,cc);hull.setAttribute('normal',new T.Float32BufferAttribute(nn,3));b.add(hull,paint);
  // Root chord and mid-span chord are visibly narrower than the old generic
  // planform. The wing rises outboard and the small tips rake aft and out,
  // instead of looking like vertical rectangles glued onto a straight plank.
  const w=[[.48,-.465,-2.45,1.80,.144],[1.04,-.415,-2.155,1.55,.136],[1.90,-.333,-1.71,1.39,.122],
    [2.71,-.284,-1.35,1.35,.114],[4.02,-.217,-.71,1.38,.108],[5.49,-.145,-.025,1.57,.100],
    [6.85,-.089,.634,1.87,.094],[7.61,-.059,1.035,2.07,.089],[8.04,-.026,1.31,2.23,.083],
    [8.26,.064,1.51,2.35,.071],[8.45,.243,1.72,2.50,.061],[8.61,.464,1.943,2.672,.053],[wingHalf,.766,2.17,2.81,.045]];
  const htail=[[.016,3.49,5.92,8.13,.109],[.43,3.49,6.04,8.16,.105],[1.31,3.505,6.58,8.25,.096],
    [2.30,3.516,7.10,8.42,.084],[3.08,3.53,7.61,8.58,.072],[tailHalf,3.54,7.88,8.65,.052]];
  const fin=[[.39,0,3.83,6.80,.114],[.66,0,4.18,6.85,.113],[.96,0,4.57,7.02,.108],[1.40,0,4.96,7.17,.105],
    [2.00,0,5.31,7.41,.102],[2.68,0,5.66,7.71,.092],[3.24,0,5.92,7.93,.080],[3.48,0,6.05,8.03,.067],[3.604,0,6.13,8.04,.056]];
  function ck(p0,mat,col){paintGeom(p0,mat,col);}
  const blend=(a,b,u)=>a+(b-a)*u;
  const edge=z=>-.305+.70*(u=>u*u*(3-2*u))(clamp((z-1.15)/6.30,0,1));
  const conduit=(side,z0,z1,az,width,color,gap=.016)=>ck(gridPatch((u,v)=>{const z=blend(z0,z1,u);return P(side,z,az(z)+(v-.5)*width,gap);},47,1),paint,color);
  for(const side of [-1,1]){
    ck(gridPatch((u,v)=>{const z=blend(-8.40,7.06,u);return P(side,z,blend(-.61,edge(z),v),.015);},52,4),paint,navy);
    conduit(side,-8.22,7.02,edge,.018,gold,.021);
    // Three connected tapered panes have a continuous brow in the side view.
    // Their upper edges follow the new cabin crown instead of the old loft.
    const front=[[-6.53,1.531],[-6.34,.405],[-5.88,.333],[-5.38,.313]],
          rear=[[-5.78,1.53],[-5.56,.938],[-5.24,.796],[-4.98,.659]];
    for(let j=0;j<3;j++){
      const pane=(margin,gap)=>gridPatch((u,v)=>{u=blend(margin,1-margin,u);v=blend(margin,1-margin,v);
        const z=blend(blend(front[j][0],front[j+1][0],u),blend(rear[j][0],rear[j+1][0],u),v),
        az=blend(blend(front[j][1],front[j+1][1],u),blend(rear[j][1],rear[j+1][1],u),v);return P(side,z,az,gap);},8,5);
      ck(pane(.003,.024),rubber,'#25353b');
      const g=pane(.030,.036),C=[],lo=new T.Color('#22323a'),hi=new T.Color('#657882'),t=new T.Color();
      for(let y=0;y<=5;y++)for(let x=0;x<=8;x++){t.copy(lo).lerp(hi,.10+.61*y/5+.08*(1-x/8));C.push(t.r,t.g,t.b);}
      g.setAttribute('color',new T.Float32BufferAttribute(C,3));b.add(g,glass);
    }
    // Flanged passenger windows use an oval rim with a shallow actual reveal.
    for(const z of [-2.91,-2.15,-1.47,-.75,.45]){const ang=.445,n=22;
      const point=(a,x,h,d)=>P(side,z+x*sg(Math.cos(a),.91),ang+h*sg(Math.sin(a),.93),d);
      const ring=(profiles,mat)=>{const vec=[],cl=[],ix=[];for(let t=0;t<profiles.length;t++){
        const [x,h,d,color]=profiles[t];for(let k=0;k<n;k++){vec.push(...point(2*Math.PI*k/n,x,h,d));addC(cl,color);
          if(t+1<profiles.length){const a=t*n+k,c=t*n+(k+1)%n;ix.push(a,c,a+n,c,c+n,a+n);}}}b.add(vertexColorGeo(vec,ix,cl),mat);};
      ring([[.222,.222,.013,'#aab4b5'],[.216,.214,.033,'#bdc6c4'],[.203,.201,.034,'#6c777c']],metal);
      ring([[.205,.203,.034,rub],[.190,.187,.018,'#152832']],rubber);
      const pts=[...P(side,z,ang,.023)],cs=[],ix=[];addC(cs,'#3c515a');
      for(let k=0;k<n;k++){const a=k*2*Math.PI/n;pts.push(...point(a,.191,.189,.023));const col=new T.Color('#24343e').lerp(new T.Color('#657e89'),.12+.64*Math.max(0,Math.sin(a)));cs.push(col.r,col.g,col.b);ix.push(0,k+1,1+(k+1)%n);}
      b.add(vertexColorGeo(pts,ix,cs),glass);
    }
    if(side<0){
      // The long door jambs run on the curved hull. Straight chords disappear
      // through the cabin wall in the middle of their span.
      const outline=[[-4.46,.81],[-3.60,.81],[-3.48,.68],[-3.49,-.74],[-3.6,-.85],[-4.46,-.85],[-4.54,-.72],[-4.54,.66],[-4.46,.81]];
      for(let j=1;j<outline.length;j++){
        const [z,a]=outline[j-1],[zz,aa]=outline[j],l=Math.hypot(zz-z,aa-a);
        ck(gridPatch((u,v)=>{
          const d=(v-.5)*.018/l;
          return P(side,blend(z,zz,u)+d*(aa-a),blend(a,aa,u)-d*(zz-z),.028+.003*Math.sin(v*Math.PI));
        },Math.max(2,Math.ceil(l*11)),2),metal,'#728085');
      }
      ck(gridPatch((u,v)=>P(side,-3.92+.325*u,-.077+.087*v,.033),4,2),rubber,rub);
      segment(b,A(...P(side,-3.86,-.034,.048)),A(...P(side,-3.65,-.035,.048)),.014,.014,metal,pale);
    }
    // Wrap the contrasting nose cap seam around the raised windscreen brow.
    ck(gridPatch((u,v)=>P(side,-7.313+.014*v,Math.PI*(u-.5),.019),28,1),metal,'#949ea1');
    // Distinct inboard shoulder; this blends to the top skin below the windows.
    const fair=gridPatch((u,v)=>{const z=-1.98+3.61*u,S=Math.sin(Math.PI*u),ox=.98+.74*S,st=at(w,ox),c=st[3]-st[2],
      yy=foilXYZ(w,side,ox,clamp((z-st[2])/c,.012,.994),1)[1]+.011,yi=yy+.19*S,
      rr=section(z),az=Math.asin(clamp((yi-rr[3])/rr[2],-.96,.96)),inner=Math.abs(P(side,z,az)[0])-.012;
      return [side*blend(inner,ox,v),yy+(yi-yy)*(1-v)**2,z];},22,6);
    ck(fair,paint,'#d8dad5');
    b.add(wing(w,side,false,(j,u,face)=>j>=11?(j===12?white:navy):u<.020?pale:face<0?cool:white),paint);
    wingBand(b,w,side,metal,1.17,8.03,.003,.019,'#a7b5b7',false,1,.009);
    for(const [x0,x1,u] of [[1.22,3.23,.735],[3.32,5.82,.75],[5.93,7.92,.767]]){
      wingBand(b,w,side,rubber,x0,x1,u,u+.009,'#819090',false,1,.011);
      for(const x of [x0,x1])wingBand(b,w,side,rubber,x,x+.010,u+.010,.96,'#8f9c99',false,1,.012);}
    if(side<0)lettering(b,'MR-07',(u,v)=>foilXYZ(w,side,6.95-2.21*u,.585-.115*v,1,false,.015),paint,'#708180');
    // The T arm is genuinely at the crown, not halfway up a tall fin.
    b.add(wing(htail,side,false,(j,u,face)=>j===5?navy:u<.022?pale:face>0?white:cool),paint);
    wingBand(b,htail,side,rubber,.39,tailHalf-.17,.72,.733,'#83918e');
    b.add(wing([[.70,.45,2.08,4.07,.162],[1.11,.59,2.35,4.19,.146],[1.66,.72,2.60,4.25,.122]],side,false,()=>cool),paint);
    // Articulated cowl silhouette: a rolled intake, oval maximum section set
    // forward, and a much narrower aft cone leave a readable tailcone gap.
    const ex=side*1.69,ey=.753,ez=3.14,radialScale=.773,axialScale=.822,loc=A(ex,ey,ez),podScale=A(radialScale,radialScale,axialScale);
    const cowl=[[-2.03,.393,.421,0],[-2.095,.47,.495,0],[-2.10,.525,.553,0],[-2.06,.571,.600,0],
      [-1.92,.62,.650,.01],[-1.61,.658,.683,.018],[-1.14,.67,.697,.021],[-.53,.668,.675,.018],
      [.12,.632,.63,.012],[.73,.562,.543,.007],[1.20,.462,.45,.003],[1.535,.366,.35,.008],[1.58,.334,.317,.011]];
    b.add(loft(cowl,(z,c,v,i)=>i<4?pale:i>10?'#58646a':v<-.40?navy:v<-.25?'#53696a':white,40),paint,loc,undefined,podScale);
    // Narrow stepped joins wrap all the way around the two aft-mounted pods.
    const casing=(z,a,lift)=>{
      const [,rx,ry,cy]=at(cowl,z);
      return [ex+side*radialScale*(rx+lift)*Math.cos(a),ey+radialScale*(cy+(ry+lift)*Math.sin(a)),ez+axialScale*z];
    };
    for(const station of [-1.587,.737])ck(gridPatch((u,v)=>
      casing(station+.026*v,u*2*Math.PI,.008+.007*Math.sin(Math.PI*v)),40,2),metal,'#899497');
    for(let i=0;i<4;i++)ck(gridPatch((u,v)=>
      casing(-.8+.116*i+.047*v+.104*u,.27+.328*u,.011+.022*Math.sin(Math.PI*v)),5,2),rubber,'#4f6269');
    // Paired ventral strakes taper into the underside of the tailcone.
    const ridge=[[side*.334,-.526,3.54],[side*.363,-.716,4.61],[side*.322,-.487,5.84],
      [side*.239,-.095,6.28],[side*.174,.12,6.07],[side*.186,-.232,4.61]];
    const outer=ridge.map(([x,y,z])=>[x+side*.038,y,z]);
    poly(b,ridge,paint,navy);poly(b,outer,paint,navy);
    for(let k=1;k<ridge.length;k++)poly(b,[ridge[k-1],ridge[k],outer[k],outer[k-1]],metal,pale);
    b.add(loft([[-2.03,.392,.421,0],[-1.89,.397,.42,0],[-1.65,.392,.408,0]],()=>rub,36),rubber,loc,undefined,podScale);
    const axial=new T.Quaternion().setFromUnitVectors(Y,Z);
    b.add(new T.CylinderGeometry(.413,.413,.039,32),rubber,A(ex,ey,ez-1.623*axialScale),axial,A(radialScale,axialScale,radialScale),'#17242c');
    for(let k=0;k<14;k++){const a=2*Math.PI*k/14,f=(r,t,z)=>[ex+.965*radialScale*r*Math.cos(t),ey+1.028*radialScale*r*Math.sin(t),ez+axialScale*z];
      poly(b,[f(.09,a,-1.683),f(.392,a+.19,-1.66),f(.386,a+.30,-1.662),f(.101,a+.20,-1.682)],metal,'#899b99');}
    b.add(loft([[-1.84,.009,.009,0],[-1.784,.065,.066,0],[-1.702,.118,.122,0],[-1.65,.124,.124,0]],()=>pale,22),metal,loc,undefined,podScale);
    b.add(loft([[1.15,.313,.292,.013],[1.34,.33,.306,.015],[1.57,.331,.316,.009],
      [1.595,.311,.298,.01]],(z,c,v,j)=>j===3?'#97a6a5':'#454f53',34),metal,loc,undefined,podScale);
    b.add(new T.CylinderGeometry(.318,.318,.03,28),rubber,A(ex,ey+.008*radialScale,ez+1.30*axialScale),axial,A(radialScale,axialScale,radialScale),'#1b232a');
    b.add(loft([[1.28,.173,.159,.01],[1.47,.142,.134,.011],[1.68,.077,.069,.013],[1.786,.009,.008,.015]],()=> '#788180',26),metal,loc,undefined,podScale);
    const rr=(st,side)=>[side*st[0],st[1],st[2]+.10*(st[3]-st[2])],pTip=rr(w[11],side);
    b.add(new T.SphereGeometry(1,12,7),rubber,A(...pTip),undefined,A(.040,.045,.107),'#45525a');
    b.add(new T.SphereGeometry(1,10,6),lamps,A(pTip[0]+.013*side,pTip[1]+.015,pTip[2]-.043),undefined,A(.023,.026,.067),side>0?'#75bba7':'#dc8275');
  }
  b.add(wing(fin,1,true,(j,u,face)=>j>=7?white:u<.022?pale:navy),paint);
  for(const side of [-1,1]){
    const fp=(a,u)=>foilXYZ(fin,1,a,u,side,true,.016);
    ck(gridPatch((u,v)=>fp(1.37+1.94*v,.81+.007*u),8,1),rubber,'#768582');
    // The emblem is quiet enough to leave the form legible in profile.
    ck(gridPatch((u,v)=>fp(2.05+1.20*v,.38+.18*v+.062*u),9,2),paint,'#aea893');
    ck(gridPatch((u,v)=>fp(2.16+1.07*v,.32+.20*v+.024*u),8,2),paint,'#8c9c9d');
  }
  // A small continuous cap articulates the stabiliser/fin junction.
  // The belly is part of the pressure shell; a separate flattened pod gave
  // the fixed front elevation an implausible saucer beneath the fuselage.
  b.add(loft([[5.89,.014,.013,3.478],[6.20,.068,.065,3.527],[6.80,.087,.082,3.538],[7.45,.078,.076,3.536],[8.00,.049,.042,3.526],[8.20,.010,.010,3.510]],()=>white,16),paint);
  b.add(loft([[-.46,.010,.013,0],[-.27,.15,.044,0],[.01,.19,.065,0],[.285,.14,.043,0],[.46,.012,.01,0]],()=>white,18),paint,A(0,1.240,-.33));
  const g=b.finish();g.name='MR-07 Meridian civil survey jet';
  const tip=[wingHalf,w[12][1],w[12][3]],inner=foilXYZ(w,1,w[10][0],.94),sheen=foilXYZ(w,1,4.02,.25),nose=P(1,-6.34,.57);
  g.userData.airflowAnchors={wingtipLeft:[-tip[0],tip[1],tip[2]],wingtipRight:tip.slice()};
  g.userData.flowPorts={tip:tip.slice(),innerTip:inner,overWing:sheen,nose};

  return g;
}
function buildCockpit(){
  const b=builder(),shell=paintMaterial('Embossed cockpit charcoal',.88,.04),trim=paintMaterial('Machined bezels',.51,.25);
  const display=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide});display.name='Flight deck instruments';
  const box=(x,y,z,w,h,d,mat,color)=>b.add(new T.BoxGeometry(w,h,d),mat,A(x,y,z),undefined,undefined,color);
  const face=(x,y,w,h,col,z=-1.062)=>poly(b,[[x-w/2,y-h/2,z],[x+w/2,y-h/2,z],[x+w/2,y+h/2,z],[x-w/2,y+h/2,z]],display,col);
  const line=(x,y,x2,y2,w,col,z)=>{const d=Math.hypot(x2-x,y2-y)||1,nx=-(y2-y)*w/(2*d),ny=(x2-x)*w/(2*d);
    poly(b,[[x+nx,y+ny,z],[x2+nx,y2+ny,z],[x2-nx,y2-ny,z],[x-nx,y-ny,z]],display,col);};
  // A single upholstered glare shield, not five unconnected facets. The
  // softened double curvature is legible in daylight without a woven bitmap.
  const edge=x=>-.399-.19*(Math.abs(x)/1.09)**2.12;
  const front=x=>-1.044-.035*(Math.abs(x)/1.08)**2;
  const shield=gridPatch((u,v)=>{const x=(u-.5)*2.21,round=Math.sin(v*Math.PI)*.016;
    return [x*(1-.116*v),edge(x)+.06*v+round,front(x)-.57*v];},32,8),shade=[];
  const shA=new T.Color('#1b252b'),shB=new T.Color('#35424a'),sw=new T.Color();
  for(let v=0;v<=8;v++)for(let x=0;x<=32;x++){const fine=x/32;
    sw.copy(shA).lerp(shB,.24+.56*Math.sin(v*Math.PI/8)+.13*(1-(fine*2-1)**2));shade.push(sw.r,sw.g,sw.b);}
  shield.setAttribute('color',new T.Float32BufferAttribute(shade,3));b.add(shield,shell);
  const skinFront=gridPatch((u,v)=>{const x=(u-.5)*2.21,y=edge(x)-.48*v;return [x,y,front(x)+.027*Math.sin(v*Math.PI)];},32,3);
  b.add(skinFront,shell,undefined,undefined,undefined,'#2c363a');
  const wire=(pts,r,mat,color)=>{const curve=new T.CatmullRomCurve3(pts.map(p=>A(...p)),false,'centripetal');
    b.add(new T.TubeGeometry(curve,Math.max(16,pts.length*5),r,8,false),mat,undefined,undefined,undefined,color);};
  const seam=[],roll=[];for(let k=0;k<=12;k++){const x=(k/12-.5)*2.21;
    roll.push([x,edge(x),front(x)+.011]);seam.push([x*.971,edge(x)+.028,front(x)-.15]);}
  wire(roll,.019,shell,'#182529');wire(seam,.0028,trim,'#706d63');
  // Recessed demister vents follow the shield curvature. Baked into the
  // existing shell and trim batches, with a rolled lip and aluminium vanes.
  const vent=(x,v,h)=>[x*(1-.116*v),edge(x)+.06*v+.016*Math.sin(v*Math.PI)+h,front(x)-.57*v];
  for(const side of [-1,1]){
    const strip=(width,start,end,h,mat,col)=>b.add(gridPatch((s,t)=>
      vent(.47*side+width*(s-.5),start+t*(end-start),h),12,2),mat,undefined,undefined,undefined,col);
    strip(.472,.545,.766,.002,trim,'#586266');
    strip(.452,.562,.747,.003,shell,'#080e13');
    for(const v of [.593,.635,.677,.719])strip(.431,v,v+.014,.0047,trim,'#5e696a');
    for(let j=-4;j<=4;j++){
      const x=.47*side+.045*j;
      b.add(gridPatch((u,v)=>vent(x+.004*(u-.5),.557+.19*v,.0056),1,2),
        trim,undefined,undefined,undefined,'#313e43');
    }
    // A second seam and the folded edge of the windscreen gasket.
    const gasket=[];
    for(let i=0;i<=10;i++)gasket.push(vent(side*(.06+i*.09),.946,.003));
    wire(gasket,.006,shell,'#152025');
  }
  // Narrow matte pillars + seals, two genuine rails instead of surrounding the
  // scene with an opaque mesh, retaining peripheral terrain visibility.
  for(const k of [-1,1]){
    segment(b,A(k*1.08,-.58,-1.14),A(k*.92,.705,-1.57),.042,.035,shell,'#445152');
    segment(b,A(k*1.048,-.54,-1.16),A(k*.897,.698,-1.57),.014,.010,trim,'#8b9691');
    segment(b,A(k*.919,.705,-1.57),A(k*.47,.97,-1.25),.036,.027,shell,'#485453');
    segment(b,A(k*1.03,-.58,-1.02),A(k*.80,-.56,.02),.054,.041,shell,'#344344');
  }
  const pfd={x:-.192,y:-.513,w:.248,h:.155},hsi={x:.093,y:-.52,r:.063},eng={x:.294,y:-.522,r:.045};
  for(const [cx,cy,w,h] of [[pfd.x,pfd.y,pfd.w+.020,pfd.h+.016],[hsi.x,hsi.y,.167,.154],[eng.x,eng.y,.164,.154]]){
    box(cx,cy,-1.041,w+.020,h+.020,.043,trim,'#6e7a79');
    box(cx,cy,-1.015,w,h,.020,shell,'#233034');
  }
  face(pfd.x,pfd.y,pfd.w,pfd.h,'#417995',-1.001);
  face(hsi.x,hsi.y,.157,.140,'#10232b',-1.001);
  face(eng.x,eng.y,.155,.14,'#13252c',-1.001);
  // Fixed bezel legends, not simulated numeric readouts. Drawn once, with
  // coarse strokes and high contrast; no live text textures or extra batches.
  const legends={A:['111','101','111','101','101'],T:['111','010','010','010','010'],
    H:['101','101','111','101','101'],D:['110','101','101','101','110'],G:['111','100','101','101','111'],
    P:['111','101','111','100','100'],W:['10001','10001','10101','10101','01010'],R:['110','101','110','101','101']};
  const legend=(text,cx,cy)=>{const unit=.0032,sz=(text.length-1)+[...text].reduce((n,c)=>n+legends[c][0].length,0);let col=0;
    for(const ch of text){const g=legends[ch];for(let y=0;y<5;y++)for(let i=0;i<g[y].length;){
      if(g[y][i]==='0'){i++;continue;}let j=i+1;while(j<g[y].length&&g[y][j]==='1')j++;
      face(cx+unit*(col+(i+j)/2-sz/2),cy+unit*(2-y),(j-i)*unit,unit,'#c4cec8',-.997);i=j;}col+=g[0].length+1;}};
  for(const [x,y,t] of [[pfd.x,-.421,'ATT'],[hsi.x,-.423,'HDG'],[eng.x,-.423,'PWR']]){
    box(x,y,-1.019,.074,.034,.021,shell,'#202d32');legend(t,x,y);}
  for(const side of [-1,1]){const x=.59*side,y=-.54;
    box(x,y,-1.044,.215,.100,.039,trim,'#465453');box(x,y,-1.014,.195,.079,.017,shell,'#19282b');
    for(let i=0;i<8;i++)face(x-.078+.0225*i,y,.006,.061,'#536366',-.998);}
  const dial=(x,y,r,col)=>{for(let n=0;n<12;n++){const a=n*Math.PI/6,rr=(n%3===0?.74:.86)*r,c=Math.cos(a),s=Math.sin(a);
    line(x+rr*s,y+rr*c,x+r*s,y+r*c,.0027,col,-.996);}};
  dial(hsi.x,hsi.y,hsi.r,'#a4c9c4');dial(eng.x-.007,eng.y,eng.r,'#c1cac3');
  // Unlike the moving compass pointer, these witness marks are fixed.
  for(const [cx,cy,r] of [[hsi.x,hsi.y,hsi.r],[eng.x-.007,eng.y,eng.r]]){
    poly(b,[[cx-.005,cy+r+.002,-.994],[cx+.005,cy+r+.002,-.994],[cx,cy+r-.006,-.994]],display,'#e4c48c');}
  for(let j=0;j<9;j++){const a=(-105+j*24)*Math.PI/180,d=a+15*Math.PI/180,r=eng.r*.85;
    line(eng.x-.007+r*Math.sin(a),eng.y+r*Math.cos(a),eng.x-.007+r*Math.sin(d),eng.y+r*Math.cos(d),.0027,j<7?'#6aa29b':'#d3a365',-.995);}
  for(let k=0;k<4;k++)face(eng.x+.052,eng.y-.037+k*.022,.020,.006,k<3?'#6b9d85':'#bd9c6d',-.994);
  for(let k=-2;k<=2;k++){const y=pfd.y+k*.022;line(pfd.x+pfd.w*.34,y,pfd.x+pfd.w*.46,y,.002,'#c7d3c7',-.991);
    line(pfd.x-pfd.w*.46,y,pfd.x-pfd.w*.40,y,.002,'#c7d3c7',-.991);}
  line(pfd.x-.044,pfd.y,pfd.x-.013,pfd.y,.004,'#f5ce82',-.990);line(pfd.x+.013,pfd.y,pfd.x+.044,pfd.y,.004,'#f5ce82',-.990);
  line(pfd.x-.013,pfd.y,pfd.x,pfd.y-.009,.003,'#f5ce82',-.990);line(pfd.x,pfd.y-.009,pfd.x+.013,pfd.y,.003,'#f5ce82',-.990);
  // Selector knobs surrounding the screens are shallow cylinders (no draw per knob).
  const axial=new T.Quaternion().setFromUnitVectors(Y,Z);
  for(const [cx,cy] of [[-.35,-.464],[-.35,-.535],[.408,-.485],[.408,-.548]]){
    b.add(new T.CylinderGeometry(.014,.018,.018,12),trim,A(cx,cy,-1.029),axial,undefined,'#879291');
    b.add(new T.CylinderGeometry(.013,.014,.017,12),shell,A(cx,cy,-1.014),axial,undefined,'#394749');}
  // Tactile non-functional cabin controls belong to the interior model
  // itself. They stay low and outboard, clear of the live primary instruments
  // and horizon; all grip stitching/bezels share the existing three materials.
  for(const side of [-1,1]){
    const x=side<0?-.57:.596, y=-.557;
    b.add(new T.SphereGeometry(1,14,9),shell,A(x,y-.035,-.917),undefined,A(.055,.049,.125),'#263339');
    wire([[x-.145,y+.059,-.917],[x-.124,y-.006,-.901],[x-.067,y-.039,-.894],
          [x,y-.048,-.901],[x+.069,y-.033,-.9],[x+.12,y+.004,-.912],[x+.144,y+.060,-.919]],
          .0125,trim,'#58656a');
    for(const h of [-1,1]){
      const pts=[[x+h*.138,y+.061,-.916],[x+h*.145,y+.102,-.928],[x+h*.139,y+.118,-.934]];
      wire(pts,.0155,shell,'#273238');
      b.add(new T.SphereGeometry(1,10,7),shell,A(...pts[2]),undefined,A(.018,.014,.021),'#344047');
    }
    const cx=x+side*.13,cy=-.489;
    box(cx,cy,-1.032,.154,.062,.027,trim,'#404e51');box(cx,cy,-1.012,.144,.051,.015,shell,'#253135');
    for(let k=0;k<4;k++)box(cx+(k-1.5)*.030,cy,-.999,.017,.021,.009,shell,k===2?'#9d8c70':'#737f7c');
  }
  const g=b.finish();g.name='MR-07 glass flight deck';
  // Inscribed silhouette in camera slopes (right / forward, down / forward).
  // Half-width, lower edge, top intercept and quadratic drop across the shield.
  g.userData.panelCover=[.98,.805,.222,.39];
  // A single persistent buffer paints a clipped attitude display, magnetic
  // compass and thrust needle. No canvas textures, per-frame meshes or uploads
  // when in either exterior view. Bank/pitch are presentation only.
  const cap=36,pos=new Float32Array(cap*3),color=new Float32Array(cap*3),nor=new Float32Array(cap*3);
  for(let i=0;i<cap;i++)nor[i*3+2]=1;
  const geo=new T.BufferGeometry();geo.setAttribute('position',new T.BufferAttribute(pos,3).setUsage(T.DynamicDrawUsage));
  geo.setAttribute('normal',new T.BufferAttribute(nor,3));geo.setAttribute('color',new T.BufferAttribute(color,3).setUsage(T.DynamicDrawUsage));
  geo.setIndex(Array.from({length:cap},(_,i)=>i));const m=new T.Mesh(geo,display);m.frustumCulled=false;m.name='Live attitude, compass and thrust';g.add(m);
  const colors=['#805e47','#e8e0c8','#80e0d3','#f0bd76'].map(c=>new T.Color(c));
  const xs=[-pfd.w/2,pfd.w/2,pfd.w/2,-pfd.w/2],ys=[-pfd.h/2,-pfd.h/2,pfd.h/2,pfd.h/2];
  const xx=new Float32Array(8),yy=new Float32Array(8),bx=new Float32Array(2),by=new Float32Array(2);
  let n=0;const vert=(x,y,z,k)=>{const c=colors[k],i=3*n++;pos[i]=x;pos[i+1]=y;pos[i+2]=z;color[i]=c.r;color[i+1]=c.g;color[i+2]=c.b;};
  const strip=(x0,y0,x1,y1,w,z,k)=>{const l=Math.hypot(x1-x0,y1-y0)||1,px=-(y1-y0)*w/(2*l),py=(x1-x0)*w/(2*l);
    vert(x0+px,y0+py,z,k);vert(x0-px,y0-py,z,k);vert(x1-px,y1-py,z,k);vert(x0+px,y0+py,z,k);vert(x1-px,y1-py,z,k);vert(x1+px,y1+py,z,k);};
  const deckState={bank:NaN,pitch:NaN,heading:NaN,power:NaN};
  const sync=(flight={})=>{const bank=Number.isFinite(flight.bank)?flight.bank:0,pitch=clamp(Number(flight.pitchAngle)||0,-90,90),heading=Number(flight.heading)||0,throttle=clamp(Number(flight.throttle)||0,0,1);
    if(bank===deckState.bank&&pitch===deckState.pitch&&heading===deckState.heading&&throttle===deckState.power)return;
    deckState.bank=bank;deckState.pitch=pitch;deckState.heading=heading;deckState.power=throttle;n=0;
    const cb=Math.cos(bank*rad),sb=Math.sin(bank*rad),offset=-pitch*.0040;
    let k=0,ni=0;for(let j=0;j<4;j++){const i=(j+3)%4,da=-sb*xs[i]+cb*ys[i]-offset,db=-sb*xs[j]+cb*ys[j]-offset;
      if((da<0)!==(db<0)){const a=da/(da-db),x=xs[i]+a*(xs[j]-xs[i]),y=ys[i]+a*(ys[j]-ys[i]);xx[k]=x;yy[k++]=y;if(ni<2){bx[ni]=x;by[ni++]=y;}}
      if(db<=0){xx[k]=xs[j];yy[k++]=ys[j];}}
    for(let i=1;i+1<k;i++)for(const j of [0,i,i+1])vert(pfd.x+xx[j],pfd.y+yy[j],-.999,0);
    if(ni===2)strip(pfd.x+bx[0],pfd.y+by[0],pfd.x+bx[1],pfd.y+by[1],.0027,-.997,1);
    const h=heading*rad;strip(hsi.x-.024*Math.sin(h),hsi.y-.024*Math.cos(h),hsi.x+.047*Math.sin(h),hsi.y+.047*Math.cos(h),.0036,-.993,2);
    const a=(-130+260*throttle)*rad;strip(eng.x-.007,eng.y,eng.x-.007+.034*Math.sin(a),eng.y+.034*Math.cos(a),.004,-.992,3);
    geo.setDrawRange(0,n);geo.attributes.position.needsUpdate=true;geo.attributes.color.needsUpdate=true;
  };
  g.userData.syncInstruments=sync;sync();return g;
}
// Exterior generators share the existing two cockpit and instrument implementations.
const additionalAirframes={sr71:highPair,xb70:highPair,yf23:deltaPair,su47:deltaPair,concorde};
function additionalModel(id){
  const shape=additionalAirframes[id](id);
  const deck=(id==='xb70'||id==='concorde')?buildCivilDeck():buildSportDeck();
  const axis=new T.Vector3(0,0,1),tip=shape.airflowAnchors.tip;
  const sync=(f={})=>{
    deck.needle.quaternion.setFromAxisAngle(axis,-(Number(f.bank)||0)*Math.PI/180);
    deck.needle.position.y=deck.rest-clamp(Number(f.pitchAngle)||0,-16,16)*.0015;
  };
  deck.g.userData.syncInstruments=sync;
  Object.assign(shape.plane.userData,{aircraftId:id,variant:id,
    airflowAnchors:{wingtipLeft:[-tip[0],tip[1],tip[2]],wingtipRight:tip.slice()}});
  return {...shape,cockpit:deck.g,update(f,dt,mode){if(mode===1)sync(f);}};
}
export function createVehicleAsset(id='business'){
    let model;
    if(id==='trainer'||id==='turboprop')model=buildPropModel(id);
    else if(id==='airliner'||id==='fighter')model=buildJetModel(id);
    else if(id==='j20'||id==='f35')model=buildStealthFighterModel(id);
    else if(id==='b2'||id==='b21')model=buildFlyingWing(id);
    else if(id==='swan')model=buildSwanModel();
    else if(id==='hot-air-balloon'||id==='lz-127')model=createAerostatModel(id);
    else if(Object.hasOwn(additionalAirframes,id))model=additionalModel(id);
    else if(Object.hasOwn(MARINE_PROFILES,id))model=buildMarineModel(id);
    else{
      id='business';const plane=buildPlane(),cockpit=buildCockpit();
      model={plane,cockpit,camera:{seat:[0,1.25,-5.15],chase:[1.65,7.1,28.5],look:[0,1.15,-13.4],orbitDistance:60},
        airflowAnchors:plane.userData.flowPorts,
        update(flight,dt,mode){if(mode===1)cockpit.userData.syncInstruments?.(flight);}};
    }
    if(!model?.plane?.isGroup||!model?.cockpit?.isGroup)throw new Error('Aircraft model contract: '+id);
    return {id,model};
}
