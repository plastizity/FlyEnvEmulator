// Cockpits are built once in eye coordinates (forward = -Z). All the
// chassis, frames and fasteners share one finish. The lit legends are a
// separate batch. Only the small instrument buffer and the pointer move.
import * as T from './vendor/three.module.min.js';

const DEG=Math.PI/180,TAU=2*Math.PI;
const limit=(x,a,b)=>Math.min(b,Math.max(a,x));
const finite=x=>Number.isFinite(x)?x:0;
const graphite='#1d2830',black='#0b151c',brass='#dfa558',alloy='#8c9b9f',
  ink='#0a1a22',paper='#d6e5df',mint='#68e2c5',frost='#80d0eb',amber='#ffc266';
const pigments=new Map();
function pigment(hex){
  let c=pigments.get(hex);
  if(!c){c=new T.Color(hex);pigments.set(hex,c);}
  return c;
}
function batch(){
  const pos=[],rgb=[],idx=[];
  const vertex=(p,c)=>{pos.push(...p);rgb.push(c.r,c.g,c.b);};
  function quad(a,b,c,d,h){
    const i=pos.length/3,q=pigment(h);
    vertex(a,q);vertex(b,q);vertex(c,q);vertex(d,q);
    idx.push(i,i+1,i+2,i,i+2,i+3);
  }
  function rect(x,y,z,w,h,color){
    w/=2;h/=2;
    quad([x-w,y-h,z],[x+w,y-h,z],[x+w,y+h,z],[x-w,y+h,z],color);
  }
  function line(x,y,X,Y,z,w,c){
    const k=.5*w/(Math.hypot(Y-y,X-x)||1),dx=(y-Y)*k,dy=(X-x)*k;
    quad([x+dx,y+dy,z],[x-dx,y-dy,z],[X-dx,Y-dy,z],[X+dx,Y+dy,z],c);
  }
  // A single profile can describe the flared case, bright rim and recessed
  // dial face. The rear cap is buried in the instrument rail.
  function turn(x,y,profile,color,n=20){
    let prev;
    for(const [r,z,h] of profile){
      const ring=[];
      for(let i=0;i<n;i++){
        const t=i*TAU/n;ring.push([x+Math.sin(t)*r,y+Math.cos(t)*r,z]);
      }
      if(prev)for(let i=0;i<n;i++){
        const j=(i+1)%n;quad(prev[i],ring[i],ring[j],prev[j],h);
      }
      prev=ring;
    }
    if(color){
      const i=pos.length/3,c=pigment(color);
      for(const p of prev)vertex(p,c);
      for(let j=1;j<n-1;j++)idx.push(i,i+j+1,i+j);
    }
  }
  function tube(p,q,r,color,n=8){
    const u=new T.Vector3(...p),v=new T.Vector3(...q),f=v.clone().sub(u).normalize();
    const a=new T.Vector3(f.y,-f.x,0);
    if(a.lengthSq()<1e-9)a.set(1,0,0);
    a.normalize();const b=new T.Vector3().crossVectors(f,a);
    let A,B;
    for(let i=0;i<=n;i++){
      const t=TAU*i/n,d=a.clone().multiplyScalar(r*Math.cos(t)).addScaledVector(b,r*Math.sin(t));
      const P=u.clone().add(d).toArray(),Q=v.clone().add(d).toArray();
      if(i)quad(A,P,Q,B,color);
      A=P;B=Q;
    }
  }
  // Chamfered panel bezel, with a dark undercut, a pitched front and an
  // inward bevel catching light independently of the screen itself.
  function bezel(x,y,w,h,z,trim=alloy){
    const rim=(extra,d)=>{
      const l=x-w/2-extra,r=x+w/2+extra,b=y-h/2-extra,t=y+h/2+extra,k=.006+extra*.25;
      return [[l+k,t,d],[r-k,t,d],[r,t-k,d],[r,b+k,d],[r-k,b,d],[l+k,b,d],[l,b+k,d],[l,t-k,d]];
    };
    let prev=rim(.019,z-.10);
    for(const [extra,d,c] of [[.019,z,black],[.014,z+.006,trim],[.004,z+.006,graphite],[0,z,black]]){
      const q=rim(extra,d);
      for(let i=0;i<8;i++){const j=(i+1)%8;quad(prev[i],q[i],q[j],prev[j],c);}
      prev=q;
    }
  }
  function finish(group,name,lit,host=null){
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
    geo.setIndex(idx);geo.computeVertexNormals();geo.computeBoundingSphere();
    // On the light and business aircraft the existing trim already has
    // this vertex layout and a double-sided finish. Retain that draw.
    if(host){
      const old=host.geometry,base=old.attributes.position.count;
      for(const key of ['position','normal','color']){
        const a=old.attributes[key].array,b=geo.attributes[key].array;
        const data=new Float32Array(a.length+b.length);
        data.set(a);data.set(b,a.length);geo.setAttribute(key,new T.BufferAttribute(data,3));
      }
      geo.setIndex([...old.index.array,...idx.map(i=>i+base)]);
      geo.computeBoundingSphere();
      host.geometry=geo;old.dispose();return host;
    }
    const props={name,side:T.DoubleSide,vertexColors:true};
    const mat=lit?new T.MeshBasicMaterial({...props,toneMapped:false}):
      new T.MeshStandardMaterial({...props,roughness:.53,metalness:.19});
    const mesh=new T.Mesh(geo,mat);mesh.name=name;group.add(mesh);return mesh;
  }
  return {quad,rect,line,tube,turn,bezel,finish,pos,rgb,idx};
}

// Labels are short engraved strokes in the same batch as the dial marks.
// No Canvas2D, network fonts or per-frame uploads of a display texture.
const glyphs={
 A:'25755',D:'65556',E:'74647',G:'34553',H:'55755',K:'55655',L:'44447',M:'57755',
 P:'65644',R:'65655',S:'34216',T:'72222',V:'55552',W:'55575',X:'55255',
 N:'57775',F:'74644',O:'25552',I:'72227',C:'34443',B:'65656',U:'55557',
 '+':'02720','-':'00700','/':'11244','%':'51245',' ':'00000'
};
function stencil(b,x,y,z,msg,size,color=paper){
  let X=x-(msg.length*4-2)*size*.5;
  for(const ch of msg){
    const g=glyphs[ch];
    for(let row=0;row<5;row++)for(let col=0;col<3;col++){
      if(Number(g[row])&(4>>col))b.rect(X+size*col,y+(2-row)*size,z,size*1.02,size*1.02,color);
    }
    X+=size*4;
  }
}
function knob(b,x,y,z,r,cap=graphite){
  b.turn(x,y,[[r*1.35,z-.036],[r*1.35,z,black],[r*1.07,z+.003,alloy],
    [r,z+.018,'#455962'],[r*.85,z+.02,'#9da9ab']],cap,10);
  b.line(x,y,x+r*.24,y+.78*r,z+.021,.003,paper);
}
function switches(b,l,x,y,z,color,count=5){
  const w=count*.040;
  b.bezel(x,y,w,.073,z,'#4a5a61');
  b.rect(x,y,z-.001,w,.073,black);
  for(let j=0;j<count;j++){
    const X=x+(j-(count-1)*.5)*.040;
    const top=[X,y+.003,z+.012],base=[X,y-.023,z+.002];
    b.quad([X-.013,...base.slice(1)],[X+.013,...base.slice(1)],[X+.013,...top.slice(1)],[X-.013,...top.slice(1)],j===count-1?color:'#687b82');
    b.rect(X,y+.004,z+.013,.026,.005,alloy);
    l.rect(X,y+.021,z,.017,.005,j<count-1?'#639990':amber);
  }
  for(const sign of [-1,1])knob(b,x+sign*(w*.5+.042),y,z,.015);
}

// Seven strokes, clockwise from the top, followed by the waist.
const segments=[[-1,2,1,2],[1,2,1,0],[1,0,1,-2],[1,-2,-1,-2],[-1,-2,-1,0],[-1,0,-1,2],[-1,0,1,0]];
const digits=[63,6,91,79,102,109,125,7,127,111];
function readouts(g,lights,config){
  const {x,y,r,analog,hdgX,pwrX,pointer,speedDial,powerDial,scale,glider}=config;
  // Worst case is six height digits, four speed digits and all heading
  // and power segments illuminated. Indexed quads cost four vertices each.
  // The engraved scales occupy the immutable prefix of the same draw.
  // Each update uploads just the new tail, leaving this prefix in VRAM.
  const base=lights.pos.length,first=lights.idx.length,capacity=160;
  const positions=new Float32Array(base+capacity*12),colors=new Float32Array(positions.length);
  const normals=new Float32Array(positions.length),idx=lights.idx.slice();
  positions.set(lights.pos);colors.set(lights.rgb);
  for(let i=2;i<base;i+=3)normals[i]=1;
  for(let i=0;i<capacity;i++){
    const k=base/3+4*i;
    idx.push(k,k+1,k+2,k,k+2,k+3);
    for(let j=k;j<k+4;j++)normals[3*j+2]=1;
  }
  const geo=new T.BufferGeometry(),attr=a=>new T.BufferAttribute(a,3).setUsage(T.DynamicDrawUsage);
  geo.setAttribute('position',attr(positions));geo.setAttribute('color',attr(colors));
  geo.setAttribute('normal',new T.BufferAttribute(normals,3));geo.setIndex(idx);
  const mesh=new T.Mesh(geo,new T.MeshBasicMaterial({name:'Backlit flight data',toneMapped:false,vertexColors:true,side:T.DoubleSide}));
  geo.boundingSphere=new T.Sphere(new T.Vector3(x,y,-.98),1.3);
  mesh.frustumCulled=false;mesh.name='Flight data • EAS ALT HDG PWR';g.add(mesh);
  let n=0;
  function vertex(X,Y,Z,c){
    positions[n]=X;positions[n+1]=Y;positions[n+2]=Z;
    colors[n]=c.r;colors[n+1]=c.g;colors[n+2]=c.b;n+=3;
  }
  function line(X,Y,A,B,z,w,c){
    const k=w*.5/(Math.hypot(B-Y,A-X)||1),dx=(Y-B)*k,dy=(A-X)*k;
    vertex(X+dx,Y+dy,z,c);vertex(X-dx,Y-dy,z,c);
    vertex(A-dx,B-dy,z,c);vertex(A+dx,B+dy,z,c);
  }
  function number(X,Y,value,width,u,c,pad=false){
    let v=Math.abs(value);
    for(let i=0;i<width;i++){
      const L=X+((width-1)/2-i)*u*3.25;
      const mask=digits[v%10];
      for(let j=0;j<7;j++){
        const t=segments[j];
        if(mask&(1<<j))line(L+t[0]*u,Y+t[1]*u,L+t[2]*u,Y+t[3]*u,-.972,.52*u,c);
      }
      v=Math.floor(v/10);
      if(!v&&!pad){if(value<0)line(L-4.25*u,Y,L-2.25*u,Y,-.972,.52*u,c);break;}
    }
  }
  const white=pigment(paper),gold=pigment(amber),blue=pigment(frost),green=pigment(mint),earth=pigment(analog?'#987352':'#945b3e');
  // Intersect the attitude disc with a moving half-plane analytically.
  // The horizon and ladder remain inside the opening even when inverted.
  function attitude(b,p){
    const c=Math.cos(b),s=Math.sin(b),d=limit(-p*r/27,-r,r);
    if(d> -r){
      const a=Math.asin(d/r),step=(Math.PI+2*a)/24;
      const X=x-s*d,Y=y+c*d;
      let U=x+r*Math.cos(a+b),V=y+r*Math.sin(a+b);
      for(let i=1;i<=24;i++){
        const t=a+b-step*i,A=x+r*Math.cos(t),B=y+r*Math.sin(t);
        vertex(X,Y,-.984,earth);vertex(A,B,-.984,earth);vertex(U,V,-.984,earth);vertex(U,V,-.984,earth);
        U=A;V=B;
      }
    }
    for(let k=-2;k<=2;k++){
      const t=(10*k-p)*r/27;
      if(Math.abs(t)>=r*.97)continue;
      const W=Math.min(Math.sqrt(r*r-t*t),k===0?r:k%2?.27*r:.42*r),A=x-s*t,B=y+c*t;
      line(A-c*W,B-s*W,A+c*W,B+s*W,-.982,k?.0024:.0036,white);
    }
  }
  const z=-.974;
  let lastBank,lastPitch,lastHeading,lastPower,lastSpeed,lastAltitude,lastVario;
  function sync(f={}){
    const bank=finite(f.bank),pitch=limit(finite(f.pitchAngle),-90,90);
    const heading=(Math.round(finite(f.heading))%360+360)%360;
    const power=Math.round(100*limit(finite(f.throttle),0,1));
    const speed=limit(Math.round(finite(f.indicatedSpeed)*3.6),0,9999);
    const height=limit(Math.round(finite(f.altitude)),-99999,999999);
    const vario=glider?Math.round(limit(finite(f.verticalSpeed),-5,5)*10):0;
    if(bank===lastBank&&pitch===lastPitch&&heading===lastHeading&&power===lastPower&&
       speed===lastSpeed&&height===lastAltitude&&vario===lastVario)return;
    lastVario=vario;
    lastBank=bank;lastPitch=pitch;lastHeading=heading;lastPower=power;lastSpeed=speed;lastAltitude=height;
    n=base;
    attitude(bank*DEG,pitch);
    if(speedDial||powerDial)pointer.rotation.z=2.49-4.98*(speedDial?limit(speed/scale,0,1):power*.01);
    else{
      pointer.rotation.z=bank*DEG;
      const offset=limit(-pitch*r/27,-r*.79,r*.79);
      pointer.position.set(x-Math.sin(pointer.rotation.z)*offset,y+Math.cos(pointer.rotation.z)*offset,-.980);
    }
    const a=heading*DEG,u=Math.sin(a)*r,v=Math.cos(a)*r;
    line(hdgX+.62*u,y-.62*v,hdgX-.75*u,y+.75*v,z,.004,white);
    line(hdgX-.44*u,y+.44*v,hdgX-.75*u,y+.75*v,z+.001,.007,green);
    number(hdgX,y-.101,heading,3,.0056,green,true);
    if(!powerDial){
      const p=2.49-power*.0498;
      line(pwrX,y,pwrX-.77*r*Math.sin(p),y+.77*r*Math.cos(p),z,.004,gold);
    }
    number(pwrX,y-.101,power,3,.0056,gold);
    if(analog){
      number(x-.338,y-.101,speed,speed>=1000?4:3,.0056,blue);
      number(x+.362,y+.008,height,6,.0056,white);
      if(glider){
        const X=x+.362+vario*.00088;
        line(X,y-.041,X,y-.019,z,.0055,vario<0?gold:green);
      }
    }else{
      number(x-.115,y+.008,speed,4,.0054,blue);
      number(x+.115,y+.008,height,6,.00435,white);
      const t=limit(speed/scale,0,1)*.045;
      line(x-.145,y-.057,x-.145+t,y-.057,z,.006,blue);
    }
    if(n>positions.length)throw Error('Instrument capacity exceeded');
    geo.setDrawRange(0,first+(n-base)/2);
    for(const a of [geo.attributes.position,geo.attributes.color]){
      a.clearUpdateRanges();a.addUpdateRange(base,n-base);a.needsUpdate=true;
    }
  }
  sync();return sync;
}

// Gauge furniture. The two sides are recessed in the coaming; the centre
// bezel has its own mechanical horizon reference and four captive screws.
function dial(b,l,x,y,r,kind,trim){
  const face=kind==='ATT';
  b.turn(x,y,[[r+.013,-1.064],[r+.013,-.998,graphite],[r+.009,-.989,trim],
      [r+.004,-.987,'#526069'],[r,-.992,black]],black,32);
  l.turn(x,y,[[r,-.986]],face?'#38799f':ink,32);
  if(face){
    for(const side of [-1,1]){
      l.rect(x+side*.42*r,y,-.976,r*.48,.0045,amber);
      l.rect(x+side*.195*r,y-.004,-.976,.004,.010,amber);
    }
    l.rect(x,y,-.975,.008,.006,amber);
    for(let i=-3;i<=3;i++){
      const a=i*.31;
      l.line(x+Math.sin(a)*r*.84,y+Math.cos(a)*r*.84,x+Math.sin(a)*r,y+Math.cos(a)*r,-.979,.003,paper);
    }
    return;
  }
  const compass=kind==='HDG',ticks=compass?32:26;
  for(let i=0;i<ticks;i++){
    const a=compass?i*TAU/ticks:2.49-i*4.98/(ticks-1),sn=Math.sin(a)*r,cs=Math.cos(a)*r;
    const major=i%(compass?4:5)===0,inner=major?.71:.83;
    l.line(x+sn*inner,y+cs*inner,x+sn*.95,y+cs*.95,-.983,major?.004:.0025,
        compass&&i===0?mint:!compass&&i<5?amber:major?paper:'#73979b');
  }
  l.turn(x,y,[[.006,-.969]],'#a1b6ba',10);
  stencil(l,x,y-.027,-.981,kind,.0024,compass?mint:paper);
}
function flightPanel(g,b,l,id){
  const twin=id==='turboprop',prop=twin||id==='trainer';
  const traditional=id==='trainer'||id==='bush'||id==='aerobat';
  const glider=id==='sailplane',analog=traditional||glider;
  const x=id==='airliner'?-.070:twin?-.046:id==='trainer'?-.029:glider?.012:0;
  const y=prop?-.460:analog?-.459:-.485;
  const r=analog?.062:.066;
  const hdgX=x-(analog?.169:.282),pwrX=x+(analog?.169:.282);
  const speedX=x-.338;
  const trim=id==='aerobat'?'#d8a574':id==='bush'?'#c49137':glider?'#78bfb6':id==='b21'||id==='swan'?'#dac599':alloy;
  const speedDial=analog,powerDial=twin||id==='b2'||id==='b21';
  const scale=glider?240:id==='bush'?250:id==='aerobat'?350:id==='trainer'?320:twin?650:1100;
  if(analog){
    dial(b,l,speedX,y,r,'EAS',trim);
    const a=x+.362;
    b.bezel(a,y,.122,.111,-.991,trim);l.rect(a,y,-.988,.122,.111,ink);
    stencil(l,a,y+.036,-.984,'ALT M',.0029,glider?mint:frost);
    if(glider)stencil(l,a,y-.086,-.982,'V/S M/S',.0027,mint);
    for(let j=-4;j<=4;j++)l.rect(a+.011*j,y-.029,-.982,.003,j%2?.010:.016,'#83b4bc');
    stencil(l,x,y-.102,-.983,'ATT',.0031,paper);
    stencil(l,speedX+.056,y-.101,-.983,'KM/H',.002,'#a8bfca');
  }else{
    b.bezel(x,y,.337,.168,-.991,trim);
    l.rect(x,y,-.988,.335,.167,ink);
    for(const s of [-1,1]){
      const X=x+s*.12;
      stencil(l,X,y+.053,-.984,s<0?'EAS':'ALT M',.003,s<0?frost:mint);
      for(let i=-3;i<=3;i++)l.rect(x+s*(.153+(i%2)*.002),y+.008+i*.014,-.983,.009,.002,'#77939c');
    }
    stencil(l,x-.115,y-.031,-.984,'KM/H',.0024,paper);
    stencil(l,x+.115,y-.036,-.984,'MSL',.0024,paper);
    for(const s of [-1,1])for(const v of [-1,1]){
      const X=x+s*.176,Y=y+v*.078;
      b.turn(X,Y,[[.004,-.981]],'#b3bbc1',6);b.rect(X,Y,-.980,.005,.0013,black);
    }
    for(let j=-3;j<=3;j++){
      b.rect(x+j*.041,y-.103,-.992,.033,.013,graphite);
      l.rect(x+j*.041,y-.103,-.989,.017,.003,j===0?frost:'#69918c');
    }
  }
  dial(b,l,x,y,r,'ATT',trim);
  dial(b,l,hdgX,y,r,'HDG',trim);dial(b,l,pwrX,y,r,'PWR',trim);
  for(const X of [hdgX,pwrX,...(analog?[speedX]:[])]){
    b.rect(X,y-.101,-.997,.079,.036,black);l.rect(X,y-.101,-.984,.071,.031,ink);
  }
  stencil(l,pwrX+.041,y-.102,-.983,'%',.0023,amber);
  const mark=batch(),lever=speedDial||powerDial;
  if(lever)mark.line(0,-.011,0,r*.75,0,.004,amber);
  else mark.line(-r*.37,0,r*.37,0,0,.0036,paper);
  const pointer=mark.finish(g,lever?'Live needle':'Live roll needle',true);
  pointer.position.set(lever?(speedDial?speedX:pwrX):x,y,-.976);
  if(lever)pointer.name=speedDial?'Indicated airspeed needle':twin?'Twin power dial':'Civil throttle indicator';
  g.userData.syncInstruments=readouts(g,l,{x,y,r,analog,hdgX,pwrX,pointer,speedDial,powerDial,scale,glider});
  g.userData.flightPanel={id,analog,x,y,r,hdgX,pwrX};
}


// Continuous rolled surround. Sharing the transverse profile at every
// station closes the small triangular holes between separate cylinders.
function hoop(b,rx,ry,cy,z,width,col,start=-.76){
  const section=[[-.62,-.30,black],[-.54,.38,black],[-.31,.55,'#43535b'],[.32,.55,col],[.52,.29,'#76838a'],[.61,-.34,black]];
  let previous;
  for(let i=0;i<=72;i++){
    const a=start+(Math.PI-2*start)*i/72,s=Math.sin(a),c=Math.cos(a),d=z+.132*Math.cos(2*a);
    const edge=section.map(([u,v])=>[(rx+u*width)*c,cy+(ry+u*width)*s,d+v*width]);
    if(i){
      for(let j=1;j<section.length;j++)b.quad(previous[j-1],edge[j-1],edge[j],previous[j],section[j][2]);
      if(i%6===0)b.turn(rx*c,cy+ry*s,[[.0058,d+.62*width]],'#c4c8bf',7);
    }
    previous=edge;
  }
}
function coaming(b,edge,point,color){
  const rib=(x,u,h)=>[x*(1-.12*u),edge(x)+u*.048+Math.sin(Math.PI*u)*.024+h,point(x)-.59*u];
  // Shadowed instrument rail, shaped visor and soft rolled front.
  for(let j=0;j<48;j++){
    const x=(j-24)*.06,X=x+.06;
    b.quad(rib(x,0,0),rib(X,0,0),[X,-1.18,point(X)],[x,-1.18,point(x)],color);
    for(let k=0;k<6;k++){
      const v=k/6,w=(k+1)/6;
      b.quad(rib(x,v,0),rib(X,v,0),rib(X,w,0),rib(x,w,0),k===5?'#141d22':color);
    }
    for(let k=0;k<5;k++){
      const h=k=>1.7-.65*k;
      const lip=(x,k)=>[x,edge(x)+.021*Math.sin(h(k)),point(x)+.021*Math.cos(h(k))];
      b.quad(lip(x,k),lip(X,k),lip(X,k+1),lip(x,k+1),k===1?'#455459':black);
    }
    b.quad(rib(x,.18,.003),rib(X,.18,.003),rib(X,.19,.003),rib(x,.19,.003),'#806e56');
  }
}
function vents(b,x,y,z){
  const pt=(d,h)=>[x+d,y+.08*h,z-h];
  b.quad(pt(-.165,0),pt(.165,0),pt(.165,.119),pt(-.165,.119),black);
  for(let k=0;k<5;k++){
    const v=.012+.022*k;
    b.quad(pt(-.15,v),pt(.15,v),pt(.15,v+.008),pt(-.15,v+.008),'#819196');
  }
  for(let j=-4;j<=4;j++)b.tube(pt(.034*j,0),pt(.034*j,.12),.003,graphite,5);
}
function sidewalls(b,s,col){
  const p=(x,y,z)=>[s*x,y,z];
  b.quad(p(.74,-.484,-1.11),p(1.48,-.51,-1.07),p(1.04,-.42,-.20),p(.73,-.46,-.23),col);
  b.quad(p(.74,-.484,-1.11),p(.73,-.46,-.23),p(.72,-1.28,-.2),p(.74,-1.23,-1.13),graphite);
  b.tube(p(.74,-.475,-1.11),p(.73,-.45,-.23),.019,black);
  b.tube(p(.72,-.47,-1.11),p(.72,-.45,-.23),.006,alloy,6);
}
function visor(b,l,id){
  for(const s of [-1,1]){
    if(id==='fighter'){
      sidewalls(b,s,graphite);
      b.tube([s*.794,-.535,-1.34],[s*.844,-.42,-1.18],.047,graphite,10);
      b.tube([s*.844,-.42,-1.18],[s*.768,-.53,-.88],.043,graphite,10);
    }else if(id==='business'){
      knob(b,.411*s,-.49,-.992,.017);knob(b,.411*s,-.559,-.992,.014);
      b.bezel(s*.675,-.495,.105,.045,-.982,'#617079');
      for(let j=-1;j<=1;j++)l.rect(s*.675+j*.03,-.493,-.975,.017,.008,j===1?amber:'#609f89');
    }else{
      sidewalls(b,s,'#394953');
      const isProp=id==='trainer'||id==='turboprop';
      const y=id==='turboprop'?-.283:id==='trainer'?-.32:-.368;
      vents(b,.32*s,y,-1.33);
      // Captive foot of the side post and a small grab rail.
      if(isProp){
        const a=id==='trainer'?s*.93:s<0?-.99:.847;
        b.tube([a,-.61,-1.05],[a,-.422,-1.098],.048,graphite);
        b.tube([a,-.501,-1.062],[a-s*.086,-.422,-1.15],.013,alloy);
      }else{
        for(const u of [.378,.420])knob(b,s*u,-.482,-.998,.012,graphite);
      }
    }
  }
  if(id==='fighter')hoop(b,1.02,.88,0,-1.36,.053,'#646d6b');
}


// Collect just the moving end of the trim batch. Offsets are recorded while
// authoring, so motion never depends on colours, world axes or mesh searches.
// Geometry is reconstructed from its neutral pose on each change.
function mountControls(g,b,id,host=null){
  const business=id==='business',twin=id==='turboprop';
  const yoke=business||twin||id==='bush'||id==='trainer'||id==='airliner';
  const left=business||twin?[-.537,.548]:id==='trainer'?[-.55]:[-.493];
  const trim=id==='bush'?'#b78431':id==='aerobat'?'#b44932':id==='sailplane'?'#659294':'#657881';
  const z=-.887,y=-.529;
  const pedestal=(business||twin) ? .777 : .5;
  // Gate and shafts stay fixed, the wheel can slide along the column.
  if(yoke)for(const x of left){
    b.tube([x,y,-1.086],[x,y,z+.015],.031,'#32434a',10);
    b.turn(x,y,[[.046,-1.04],[.044,-.964,black],[.037,-.960,trim]],graphite,12);
  }
  const ty=-.481,tz=-.867;
  b.bezel(pedestal,ty,.057,.135,tz-.059,trim);
  b.rect(pedestal,ty,tz-.060,.057,.135,black);
  for(let i=-3;i<=3;i++)b.rect(pedestal+.019,ty+i*.018,tz-.056,.009,.003,paper);
  const ranges=[],start=b.pos.length;
  for(const x of left){
    const first=b.pos.length;
    if(yoke){
      const P=(u,v,w=0)=>[x+u,y+v,z+w];
      b.turn(x,y,[[.038,z-.015],[.038,z+.015,graphite],[.032,z+.02,trim]],'#19272c',14);
      b.rect(x,y,z+.021,.035,.007,alloy);
      for(const d of [-1,1]){
        b.tube(P(0,0),P(.078*d,.003),.014,trim);
        b.tube(P(.073*d,.001),P(.104*d,.032),.014,trim);
        b.tube(P(.104*d,.026),P(.104*d,.092),.018,graphite);
        b.tube(P(.104*d,.078),P(.103*d,.091),.019,'#53636a');
        b.turn(x+.104*d,y+.092,[[.018,z-.015],[.017,z+.009,graphite]],'#313d43',10);
        b.turn(x+.104*d,y+.092,[[.008,z+.010],[.007,z+.014,black]],d<0?'#b14e34':alloy,8);
      }
    }else{
      const X=x+.026;
      b.tube([X,y-.212,z],[X,y,z],.02,trim);
      b.tube([X,y-.026,z],[X+.008,y+.066,z],.028,'#202e33',10);
      b.turn(X+.006,y+.07,[[.034,z-.025],[.032,z+.022,graphite],[.027,z+.025,trim]],'#162329',10);
      b.turn(X+.011,y+.076,[[.011,z+.029]],'#b76441',8);
      b.rect(X-.002,y+.056,z+.03,.019,.004,alloy);
    }
    ranges.push({first:first-start,end:b.pos.length-start,x:yoke?x:x+.026,y:yoke?y:y-.20,lever:false});
  }
  const stickEnd=b.pos.length-start;
  b.tube([pedestal,ty,tz-.08],[pedestal,ty,tz],.011,alloy);
  b.tube([pedestal-.031,ty,tz],[pedestal+.031,ty,tz],.017,'#303f44',10);
  for(const s of [-1,1])b.tube([pedestal+.024*s,ty,tz],[pedestal+.032*s,ty,tz],.0175,trim);
  b.rect(pedestal,ty,tz+.018,.026,.006,amber);
  const end=b.pos.length-start;
  ranges.push({first:stickEnd,end,x:pedestal,y:ty,lever:true});
  const m=b.finish(g,'Machined panel and surrounds',false,host);
  const {position:p,normal:n}=m.geometry.attributes;
  const base=p.array.length-end,source=p.array.slice(base),normal=n.array.slice(base);
  const sync=g.userData.syncInstruments;
  let lastRoll,lastPitch,lastPower;
  const upload=(a,offset,count)=>{
    a.clearUpdateRanges();a.addUpdateRange(base+offset,count);a.needsUpdate=true;
  };
  g.userData.syncInstruments=(f={})=>{
    sync(f);
    const roll=limit(finite(f.stickRoll),-1,1),pitch=limit(finite(f.stickPitch),-1,1);
    const power=limit(finite(f.throttle),0,1);
    const stickMoved=roll!==lastRoll||pitch!==lastPitch,leverMoved=power!==lastPower;
    if(!stickMoved&&!leverMoved)return;
    lastRoll=roll;lastPitch=pitch;lastPower=power;
    for(const {first,end,x,y,lever} of ranges){
      if(!(lever?leverMoved:stickMoved))continue;
      const angle=lever?(power-.5)*1.03:-roll*(yoke?.52:.188);
      const c=Math.cos(angle),s=Math.sin(angle);
      for(let i=first;i<end;i+=3){
        const j=i+base,X=source[i]-x,Y=source[i+1]-y,Z=source[i+2]-(tz-.08);
        if(lever){
          p.array[j+1]=y+c*Y+s*Z;p.array[j+2]=tz-.08-s*Y+c*Z;
          n.array[j+1]=c*normal[i+1]+s*normal[i+2];n.array[j+2]=-s*normal[i+1]+c*normal[i+2];
        }else{
          p.array[j]=x+c*X-s*Y;p.array[j+1]=y+s*X+c*Y;p.array[j+2]=source[i+2]+.029*pitch;
          n.array[j]=c*normal[i]-s*normal[i+1];n.array[j+1]=s*normal[i]+c*normal[i+1];
        }
      }
    }
    // Both ranges are contiguous at the end of the original static mesh.
    const offset=stickMoved?0:stickEnd,count=(leverMoved?end:stickEnd)-offset;
    upload(p,offset,count);upload(n,offset,count);
  };
}

// Add a recessed selector strip, dial furniture and continuously driven
// instruments to the airframe-specific trimmed cabin.
export function fitFlightPanel(g,id,b=batch()){
  const l=batch();
  const classic=id==='trainer',twin=id==='turboprop',jet=id==='business';
  const sport=['aerobat','sailplane','bush'].includes(id);
  const salon=id==='swan'||id==='b2'||id==='b21';
  if(salon){
    for(const s of [-1,1]){
      const pale=id==='b21',wide=id==='swan';
      const metal=pale?'#b8ada0':wide?'#a09278':'#566469';
      switches(b,l,s*.575,pale?-.537:-.488,-1.012,metal,pale?3:5);
      if(!pale){
        // Sweep the original flat pillar into the roof return.
        const knee=wide?[s*.732,.64,-1.59]:[s*.72,.79,-1.54];
        b.tube([s*1.09,-.60,-1.2],knee,.027,metal);
        b.tube(knee,[0,1.03,-1.27],.027,metal);
      }else{
        b.tube([s*1.25,-.55,-1.22],[s*.631,-.402,-.231],.042,metal);
      }
    }
  }else if(!sport){
    visor(b,l,id);
    if(!jet){
      for(const s of [-1,1])switches(b,l,s*.595,classic?-.478:twin?-.462:-.542,-.994,'#b86541');
    }
    // The original pillars stopped in the middle of the sky on wide FOVs.
    if(classic||twin||jet||id==='airliner'){
      for(const s of [-1,1]){
        const post=classic?(s<0?[-.703,.82,-1.34]:[.715,.822,-1.34]):
          twin?(s<0?[-.865,.86,-1.48]:[.536,.82,-1.47]):
          jet?[s*.92,.705,-1.57]:[s*.88,.76,-1.60];
        const foot=classic?[s*.925,-.56,-1.08]:twin?(s<0?[-.99,-.56,-1.05]:[.847,-.51,-1.16]):
          jet?[s*1.08,-.58,-1.14]:[s*1.04,-.57,-1.04];
        const pick=(t,dx=0,dz=0)=>[foot[0]+(post[0]-foot[0])*t+s*dx,foot[1]+(post[1]-foot[1])*t,foot[2]+(post[2]-foot[2])*t+dz];
        const r=classic?.027:twin?.035:.042;
        b.tube(pick(0,-r*.73,.006),pick(1,-r*.73,.006),.011,black);
        b.tube(pick(0,r*.66,.006),pick(1,r*.66,.006),.009,'#3b4e57');
        for(const t of [.10,.32,.56,.79,.969]){
          const [X,Y,Z]=pick(t,0,r);
          b.turn(X,Y,[[.008,Z-.012],[.007,Z+.004,black]],'#96a3a3',7);
          b.rect(X,Y,Z+.005,.007,.002,black);
        }
        const end=classic||twin?[s*.35,1.03,-1.31]:jet?[s*.47,.97,-1.25]:[s*.33,.97,-1.25];
        if(classic||twin)b.tube(post,end,r,classic?'#a99d83':'#667475');
        b.tube(end,[0,end[1],end[2]],r,graphite);
        b.tube([s*.71,-.42,-1.29],[s*.43,-.36,-1.43],.006,black);
        b.tube([s*.785,-.47,-1.28],[s*.63,-.402,-1.34],.009,'#34454b');
      }
    }
  }
  flightPanel(g,b,l,id);
  const host=(classic||twin||jet||salon)?g.children[jet||classic||twin?1:0]:null;
  mountControls(g,b,id,host);
  return g;
}

// Three civil sports cockpits have different sill heights and view frames.
// None of these elements is part of the world-space exterior or shadow pass.
export function buildSportCockpit(id){
  const bush=id==='bush',glider=id==='sailplane';
  const g=new T.Group(),b=batch(),l=batch();
  g.name=bush?'High wing • utility cabin':glider?'Sailplane • energy panel':'Biplane • open front ring';
  const edge=x=>glider?-.347-.22*Math.min(1,(x/.65)**2):bush?-.339-.097*x*x:-.338-.178*x*x;
  const point=x=>-1.072-.08*x*x;
  coaming(b,edge,point,glider?'#25363f':bush?'#363b36':'#382e2b');
  g.userData.panelCover=glider?[1.03,.845,.276,.45]:[1.08,.86,.241,.30];
  for(const s of [-1,1]){
    const p=(x,y,z)=>[x*s,y,z];
    sidewalls(b,s,glider?'#b9ced0':bush?'#d59428':'#822825');
    if(bush){
      // A close-set tubular steel frame with a triangular corner brace.
      const base=p(.89,-.525,-1.13),top=p(.663,.81,-1.32);
      b.tube(base,top,.042,'#bc852a',10);
      b.tube(p(.84,-.525,-1.13),p(.624,.81,-1.32),.014,graphite);
      b.tube(p(.819,-.14,-1.175),p(1.46,.155,-1.12),.02,'#ae7b2a');
      b.tube(top,p(.53,.89,-.95),.034,'#967126');
      b.tube(top,p(0,.81,-1.32),.044,'#303735');
      b.tube(p(.82,-.43,-1.20),p(.54,-.325,-1.36),.012,black);
      switches(b,l,s*.58,-.463,-.991,'#d0802b',4);
      vents(b,s*.368,-.32,-1.30);
      for(let j=0;j<6;j++)b.turn(s*(.877-j*.033),-.43+.19*j,[[.007,-1.104-.026*j]],paper,6);
    }else if(glider){
      // Laminated canopy rails, a low transparent bubble, no centre post.
      b.tube(p(.56,-.478,-1.09),p(.41,.038,.17),.041,'#d4dfda',14);
      b.tube(p(.527,-.478,-1.09),p(.375,.038,.17),.014,'#283133');
      b.tube(p(.594,-.48,-1.09),p(.436,.038,.17),.014,'#548a83');
      // The latch sits on the inner sill, inboard of the acrylic return.
      b.tube(p(.536,-.420,-.958),p(.519,-.411,-.855),.021,graphite);
      b.tube(p(.519,-.411,-.855),p(.493,-.413,-.85),.018,alloy);
      knob(b,s*.48,-.494,-.964,.02,s>0?'#326b94':'#c38026');
    }else{
      // Upper wing, centre-section struts and fine bracing wires.
      b.quad(p(0,.576,-1.58),p(2.9,.596,-1.58),p(2.9,.587,-.32),p(0,.548,-.32),'#8c302b');
      b.quad(p(0,.576,-1.58),p(2.9,.596,-1.58),p(2.9,.63,-1.55),p(0,.614,-1.55),'#d69765');
      for(const r of [.48,1.09,1.76])b.tube(p(r,.568,-1.58),p(r,.542,-.43),.009,'#5c2424',6);
      b.tube(p(0,.58,-1.58),p(2.9,.60,-1.58),.021,'#9a5d42',8);
      b.tube(p(.88,-.545,-1.39),p(1.36,.58,-1.42),.028,'#b24835');
      b.tube(p(.88,-.545,-1.39),p(.74,.58,-1.43),.023,'#863231');
      b.tube(p(.8,-.462,-1.38),p(1.96,.56,-1.51),.003,alloy,5);
      switches(b,l,s*.587,-.49,-.992,'#c23f2a',4);
    }
  }
  if(!glider&&!bush)hoop(b,.81,.613,-.21,-1.225,.036,'#985033',-.574);
  let yarn;
  if(glider){
    // The spring-centred yaw string responds to signed sideslip. Its base
    // remains attached to the forward acrylic at the same angular position.
    const p=batch();
    p.line(0,0,0,.048,0,.0036,'#e25141');
    l.rect(0,-.163,-1.028,.022,.01,'#c5ceca');
    yarn=p.finish(g,'Yaw string',true);
    yarn.position.set(0,-.162,-1.021);
  }
  flightPanel(g,b,l,id);
  if(yarn){
    const sync=g.userData.syncInstruments;
    g.userData.syncInstruments=(f={})=>{sync(f);yarn.rotation.z=limit(finite(f.beta)*.072,-1.22,1.22);};
  }
  mountControls(g,b,id);
  return g;
}
