// Two non-functional display silhouettes. Coordinates are game units, +Y up, bow -Z.
import * as T from './vendor/three.module.min.js';
const blend=(a,b,t)=>a.map((x,i)=>x+t*(b[i]-x));
const ring=(n,fn)=>Array.from({length:n},(_,i)=>fn(i*2*Math.PI/n,i));
const sides=[-1,1];

// Each folded panel owns its corner normals. Planar relief is projected from
// the very same corner data as its backing plate, including the slanted walls.
function shipyard(name){
  const groups=new Map();
  function polygon(points,tint,out,kind='plate'){
    if(!groups.has(kind))groups.set(kind,{p:[],c:[],ix:[]});
    const g=groups.get(kind),o=g.p.length/3,t=new T.Color(tint);
    const [a,b,c]=points;
    const normal=new T.Vector3(...b).sub(new T.Vector3(...a)).cross(new T.Vector3(...c).sub(new T.Vector3(...a)));
    const invert=normal.dot(new T.Vector3(...out))<0;
    for(const xyz of points){g.p.push(...xyz);g.c.push(t.r,t.g,t.b)}
    for(let k=1;k<points.length-1;k++)if(invert)g.ix.push(o,o+k+1,o+k);else g.ix.push(o,o+k,o+k+1);
  }
  function rim(A,B,pigment,ctr,kind){
    for(let i=0;i<A.length;i++){
      const j=(i+1)%A.length,P=[A[i],A[j],B[j],B[i]];
      const out=blend(A[i],A[j],.5).map((v,k)=>v-ctr[k]);
      polygon(P,typeof pigment==='function'?pigment(i):pigment,out,kind);
    }
  }
  function pillar(x,y,z,r,h,top,tint,n=12,kind='trim'){
    const make=(size,level)=>ring(n,a=>[x+Math.sin(a)*size,level,z+Math.cos(a)*size]);
    const A=make(r,y),B=make(top,y+h);
    rim(A,B,tint,[x,y,z],kind);polygon(B,tint,[0,1,0],kind);
  }
  function wall(quad,out,base){
    if(base)polygon(quad,base,out);
    const uv=(u,v,d)=>blend(blend(quad[0],quad[1],u),blend(quad[3],quad[2],u),v).map((x,j)=>x+d*out[j]);
    const tile=(l,r,b,t,d,color,kind='trim')=>polygon([uv(l,b,d),uv(r,b,d),uv(r,t,d),uv(l,t,d)],color,out,kind);
    function frame(l,r,b,t,d,color,kind='trim'){
      const dx=.055*(r-l),dy=.083*(t-b);
      const corners=(x,y,h)=>[[l+x,b+y],[r-x,b+y],[r-x,t-y],[l+x,t-y]].map(([u,v])=>uv(u,v,h));
      const A=corners(0,0,d*.14),B=corners(dx*.54,dy*.55,d),C=corners(dx,dy,d*.57);
      for(let i=0;i<4;i++){
        const j=(i+1)%4;
        polygon([A[i],A[j],B[j],B[i]],i===2?'#849298':'#526066',out,'trim');
        polygon([B[i],B[j],C[j],C[i]],'#222c32',out,'trim');
      }
      polygon(C,color,out,kind);
    }
    const windows=(lo,hi,b,t,count,depth)=>{
      const step=(hi-lo)/count;
      for(let i=0;i<count;i++)frame(lo+step*(i+.048),lo+step*(i+.952),b,t,depth,i%3===0?'#25404e':'#1a3443','glass');
    };
    return {uv,tile,frame,windows};
  }
  // A level is [elevation, half beam, forward extent, aft extent, corner setback].
  function house(rows,paint,roofColor){
    const levels=rows.map(([y,w,f,a,c])=>[
      [-w+c,y,f],[w-c,y,f],[w,y,f+c],[w,y,a-c],[w-c,y,a],[-w+c,y,a],[-w,y,a-c],[-w,y,f+c]]);
    const dirs=[[0,0,-1],[.707,0,-.707],[1,0,0],[.707,0,.707],[0,0,1],[-.707,0,.707],[-1,0,0],[-.707,0,-.707]];
    const walls=[];
    for(let k=0;k<levels.length-1;k++){
      const A=levels[k],B=levels[k+1];
      walls.push(A.map((p,i)=>{const j=(i+1)%8;return wall([p,A[j],B[j],B[i]],dirs[i],paint[k]);}));
    }
    polygon(levels.at(-1),roofColor,[0,1,0]);polygon(levels[0],paint[0],[0,-1,0]);
    return walls;
  }
  function finish(){
    const plane=new T.Group();plane.name=name;
    for(const [kind,d] of groups){
      const g=new T.BufferGeometry();
      g.setAttribute('position',new T.Float32BufferAttribute(d.p,3));
      g.setAttribute('color',new T.Float32BufferAttribute(d.c,3));g.setIndex(d.ix);
      g.computeVertexNormals();g.computeBoundingSphere();
      const mat=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:kind==='glass'?.136:.63,metalness:kind==='plate'?.11:.34});
      mat.name=name+' '+kind;
      const m=new T.Mesh(g,mat);m.name=mat.name;plane.add(m);
    }
    return plane;
  }
  return {polygon,rim,pillar,wall,house,finish};
}
function shadow(yard){
  const {polygon,wall,pillar,house}=yard;
  const dark='#26323b',steel='#35424a',edge='#4a565e',boot='#191e22';
  // Open central tunnel. Two raked sponsons carry the broad folded shell.
  for(const s of sides){
    const cross=[
      [8.10,-.34,-18,18],[7.87,.13,-17.72,17.7],[6.46,2.48,-14.88,15.33],
      [5.29,2.48,-14.88,15.33],[6.76,.13,-17.72,17.7],[6.84,-.34,-18,18]];
    const stations=cross.map(([x,y,a,b])=>[[s*x,y,a],[s*x,y,b]]);
    const dirs=[[s,.1,0],[s,.36,0],[0,1,0],[-s,-.35,0],[-s,0,0],[0,-1,0]];
    const colors=[boot,dark,steel,'#202930',boot,boot];
    const plates=stations.map(([a,b],i)=>{
      const [c,d]=stations[(i+1)%stations.length];
      return wall([a,b,d,c],dirs[i],colors[i]);
    });
    for(const end of [0,1])polygon(stations.map(a=>a[end]),dark,[0,0,end?1:-1]);
    plates[1].tile(.003,.997,.028,.076,.008,'#182127');
    for(let i=1;i<13;i++)plates[1].tile(i/13,i/13+.0017,.078,.981,.009,'#1e2931');
    // Soft submerged lobes end below the waterline.
    const keel=[[-17.96,.06],[-17.42,.48],[-16.27,.845],[-14.8,.96],[-11,1],[-3,1],[7,1],[13.4,.98],[15.8,.78],[17.34,.33],[17.85,.039]];
    const bands=keel.map(([z,r])=>ring(32,a=>[s*7.38+.716*r*Math.cos(a),-1.012+.942*r*Math.sin(a),z]));
    for(let k=1;k<bands.length;k++)yard.rim(bands[k-1],bands[k],boot,[s*7.38,-1.012,keel[k-1][0]]);
    for(const i of [0,bands.length-1])polygon(bands[i],boot,[0,0,i?1:-1]);
  }
  const body=house([[2.39,6.528,-15.04,15.48,.29],[5.865,4.405,-10.88,11.85,.43],
    [6.016,4.235,-10.69,11.635,.46]],[dark,edge],steel);
  const face=body[0][0],aft=body[0][4];
  face.windows(.172,.828,.638,.863,7,.066);
  face.tile(.095,.905,.571,.589,.021,'#141f26');
  face.frame(.41,.59,.086,.448,.046,'#303e45');
  aft.frame(.217,.783,.094,.736,.068,'#16232a');
  for(let j=0;j<11;j++)aft.tile(.254,.747,.16+j*.047,.176+j*.047,.06,'#354149');
  for(const i of [2,6]){
    const side=body[0][i];
    for(let k=1;k<12;k++)side.tile(k/12,k/12+.0016,0,.996,.008,'#1a242c');
    side.frame(.335,.414,.182,.768,.06,'#2d3c47');
    side.frame(.548,.627,.182,.768,.06,'#2d3c47');
    for(const l of [.195,.698]){
      side.frame(l,l+.084,.39,.676,.04,'#131e25');
      for(let j=0;j<6;j++)side.tile(l+.007,l+.077,.43+j*.036,.439+j*.036,.044,edge);
    }
    for(const l of [.033,.878])side.windows(l,l+.082,.722,.876,3,.046);
  }
  const roof=wall([[-3.78,6.016,-10.22],[3.78,6.016,-10.22],[3.78,6.016,11.17],[-3.78,6.016,11.17]],[0,1,0]);
  for(let j=0;j<4;j++)for(const u of [.029,.704])roof.frame(u,u+.257,.057+j*.226,.23+j*.226,.043,dark);
  // Secured hatch fasteners and slatted low-profile vents on the roof.
  for(let k=0;k<4;k++)for(const u of [.029,.704]){
    const b=.057+k*.226;
    for(const x of [u+.023,u+.234])for(const v of [b+.014,b+.158]){
      const [xx,y,zz]=roof.uv(x,v,.029);
      pillar(xx,y,zz,.064,.038,.052,'#627179',8);
    }
    for(let j=0;j<10;j++){
      const v=b+.029+j*.0121;
      roof.tile(u+.038,u+.219,v,v+.0078,.036,'#131e25');
      roof.tile(u+.038,u+.219,v+.0078,v+.0091,.037,edge);
    }
  }
  for(const u of [.338,.595])for(let k=0;k<12;k++){
    const [x,y,z]=roof.uv(u,.038+k*.083,0);
    pillar(x,y,z,.079,.084,.069,'#42515b',10);
  }
  house([[6.01,1.07,-2.25,3.12,.19],[6.315,.87,-2.01,2.91,.17]],[dark],edge);
  for(const z of [-6.4,6.28]){
    pillar(0,6.016,z,.47,.11,.424,edge,20);
    pillar(0,6.126,z,.29,.239,.19,steel,16);
    pillar(0,6.365,z,.092,.647,.035,'#74838c');
  }
  return {seat:[.32,5.34,-12.62],chase:[4.5,13.1,40.8],look:[0,2.86,-4.12],orbitDistance:53};
}
function zumwalt(yard){
  const {polygon,wall,pillar,house}=yard;
  const skin='#89969e',side='#7d8b94',deck='#505f68',trim='#56636a',lip='#9fadad';
  // Different sheer, chine and keel trajectories give the stem a reverse rake.
  const hull=[[-50,.036,5.51],[-48,.641,5.44],[-44,1.995,5.228],[-39,3.377,4.951],
    [-34,4.485,4.71],[-28,5.463,4.489],[-21,6.23,4.313],[-13,6.55,4.228],
    [-4,6.6,4.20],[9,6.59,4.20],[20,6.54,4.20],[33,6.34,4.20],[44,6.046,4.20],[50,5.786,4.2]];
  const rows=hull.map(([z,w,h])=>{
    const a=Math.max(0,1-(z+50)/41),r=Math.max(0,(z-36)/14);
    return [[w*.817,h,z+3.9*a-.56*r],[w*.828,h-.149,z+3.79*a-.545*r],
      [w*.988,.233,z+.166*a],[w,0,z],[w*.98,-.55,z+.41*a],
      [w*.863,-1.579,z+1.76*a-.26*r],[w*.684,-2.272,z+3.57*a-.54*r],
      [w*.386,-2.598,z+5.19*a-.77*r],[0,-2.69,z+6.07*a-.88*r]];
  });
  const mirror=(p,s)=>[s*p[0],p[1],p[2]];
  for(let k=1;k<rows.length;k++){
    const A=rows[k-1],B=rows[k];
    polygon([A[0],B[0],mirror(B[0],-1),mirror(A[0],-1)],deck,[0,1,0]);
    for(const s of sides)for(let i=0;i<A.length-1;i++){
      const q=[A[i+1],B[i+1],B[i],A[i]].map(p=>mirror(p,s));
      const panel=wall(q,[s,i<2?.32:-.21,0],i===0?lip:i===1?skin:i===2?'#262f34':'#523636');
      if(i===1&&k>=5){
        panel.tile(.01,.99,.942,.96,.012,trim);
        if([6,10,11,12].includes(k))panel.frame(.34,.637,.355,.76,.053,side);
        for(const t of [.064,.82])panel.frame(t,t+.067,.812,.884,.042,'#26313a');
      }
    }
  }
  for(const k of [0,rows.length-1]){
    const row=rows[k],out=[0,0,k?1:-1];
    for(let j=0;j<row.length-2;j++){
      const q=[mirror(row[j+1],-1),row[j+1],row[j],mirror(row[j],-1)];
      const end=wall(q,out,j===0?lip:j<2?side:'#543938');
      if(k&&j===1)end.frame(.23,.77,.19,.77,.046,trim);
    }
    polygon([row.at(-1),row.at(-2),mirror(row.at(-2),-1)],'#543938',out);
  }
  // Single tapered tower and an adjoining low gallery on the after deck.
  const tower=house([[4.14,5.34,-14.67,12.65,.75],[9.51,4.339,-12.18,11.122,.64],
    [12.751,3.728,-10.664,10.21,.72],[14.115,3.477,-10.04,9.817,.66],
    [18.806,2.599,-7.852,8.506,.51],[19.05,2.54,-7.75,8.44,.49]],[side,skin,side,skin,lip],trim);
  tower[2][0].windows(.02,.98,.057,.777,9,.073);
  for(const i of [1,7])tower[2][i].windows(.023,.975,.053,.77,1,.067);
  for(const i of [2,6]){
    const f=i===2?.016:.71;
    tower[2][i].windows(f,f+.274,.057,.777,7,.072);
    for(let j=0;j<9;j++){
      const l=.021+j*.106;
      tower[0][i].tile(l,l+.003,.02,.995,.012,'#6b7b83');
      tower[1][i].tile(l,l+.003,.02,.995,.012,'#76878e');
    }
    for(const u of [.102,.497,.67,.84]){
      tower[0][i].frame(u,u+.071,.06,.443,.088,'#687881');
      tower[0][i].frame(u+.015,u+.056,.568,.697,.04,'#3c4a53');
    }
    for(const u of [.205,.656]){
      const a=tower[3][i];
      a.frame(u,u+.141,.13,.566,.061,trim);
      for(let j=0;j<7;j++)a.tile(u+.011,u+.129,.181+.051*j,.203+.051*j,.056,side);
    }
    tower[1][i].frame(.24,.43,.119,.876,.062,'#85929a');
  }
  tower[0][0].frame(.408,.592,.016,.407,.07,'#657780');
  tower[3][0].frame(.171,.829,.12,.725,.064,'#8c999f');
  const gallery=house([[4.177,5.14,9.27,25.265,.624],[10.362,4.059,10.11,23.931,.677],
    [10.546,3.997,10.167,23.878,.678]],[skin,lip],deck);
  gallery[0][4].frame(.069,.931,.013,.864,.111,'#37434b');
  for(let j=0;j<16;j++)gallery[0][4].tile(.126,.874,.096+.044*j,.129+.044*j,.081,'#75838d');
  for(const i of [2,6]){
    const p=gallery[0][i];p.frame(.093,.325,.433,.726,.104,trim);
    for(let j=0;j<11;j++)p.tile(.115+.0174*j,.124+.0174*j,.46,.7,.096,skin);
    p.frame(.646,.911,.058,.68,.081,'#808d95');
  }
  house([[19.045,.962,-3.61,.69,.26],[21.52,.597,-3.126,.356,.18]],[side],trim);
  for(let j=0;j<6;j++){
    const z=-6.624+j*2.71;
    for(const s of sides){
      pillar(s*1.962,19.047,z,.182,.154,.129,lip,10);
      pillar(s*1.962,19.201,z,.053,j===1?2.205:.87,.026,deck,8);
    }
  }
  pillar(0,21.52,-1.29,.137,2.444,.049,trim);
  for(const z of [-29,-20.9]){
    const h=z< -25?4.815:4.632;
    house([[4.207,2.023,z-2.47,z+2.47,.36],[h,1.872,z-2.32,z+2.32,.36]],[side],trim);
    for(const s of sides)for(let k=0;k<5;k++)pillar(s*1.564,h,z-1.812+k*.902,.085,.06,.068,skin,8);
  }
  const aft=wall([[-4.657,4.2,25.4],[4.657,4.2,25.4],[4.657,4.2,48.8],[-4.657,4.2,48.8]],[0,1,0]);
  for(const u of [.075,.913])aft.tile(u,u+.012,.043,.954,.026,'#d1d4cc');
  for(let i=0;i<11;i++)aft.tile(.493,.507,.033+.088*i,.069+.088*i,.028,'#c3c8c1');
  for(let i=0;i<64;i++){
    const at=(angle,r)=>[r*Math.cos(angle),4.232,37.96+r*Math.sin(angle)];
    const a=i*Math.PI/32,b=(i+1)*Math.PI/32;
    polygon([at(a,3.46),at(b,3.46),at(b,3.614),at(a,3.614)],'#d6d8ce',[0,1,0],'trim');
  }
  for(const s of sides)for(let j=0;j<10;j++){
    const z=26.62+j*2.225;
    pillar(s*4.561,4.196,z,.091,.12,.081,trim,8);
    pillar(s*4.561,4.316,z,.057,.269,.031,lip,8);
  }
  return {seat:[.419,13.325,-11.06],chase:[10,29,98],look:[0,5.08,-7.11],orbitDistance:144};
}
export function facetedShip(id){
  if(id!=='seashadow'&&id!=='zumwalt')throw new RangeError(id);
  const sea=id==='seashadow',yard=shipyard(sea?'Sea Shadow':'Zumwalt');
  const camera=sea?shadow(yard):zumwalt(yard),plane=yard.finish();
  plane.userData.aircraftId=plane.userData.vehicleId=id;
  plane.userData.noAircraftAirflow=true;
  return {plane,camera};
}
