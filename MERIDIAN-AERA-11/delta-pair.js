// Nonfunctional visual studies. Coordinates are artist-authored in the simulator's
// local display space, with the front along -Z. No flight parameters are read.
import * as T from './vendor/three.module.min.js';
const pi=Math.PI,tau=2*pi,mix=(a,b,t)=>a+t*(b-a),signPow=(x,k)=>Math.sign(x)*Math.abs(x)**k;
const sample=(n,fn)=>Array.from({length:n},(_,j)=>fn(j/n,j));

// Interpolate each coordinate independently, keeping straight edges at authored corners.
function fair(a,n=3){
  const tangent=(i,c)=>{
    const slope=k=>(a[k+1][c]-a[k][c])/(a[k+1][0]-a[k][0]);
    if(i===0)return slope(i);
    if(i===a.length-1)return slope(i-1);
    const u=slope(i-1),v=slope(i);
    return u*v>0?2*u*v/(u+v):0;
  };
  return a.slice(0,-1).flatMap((row,i)=>sample(n,t=>row.map((v,c)=>{
    const h=a[i+1][0]-row[0];
    return mix(v,a[i+1][c],t*t*(3-2*t))+h*t*(1-t)*((1-t)*tangent(i,c)-t*tangent(i+1,c));
  }))).concat([a.at(-1)]);
}
function studio(name){
  const plane=new T.Group();plane.name=name;
  const batches=new Map();
  function sweep(rows,color,reverse=false,finish='skin',cap=true){
    const n=rows[0].length,xyz=rows.flat(2),ix=[],rgb=[];
    if(!batches.has(finish))batches.set(finish,{p:[],i:[],n:[],c:[]});
    const d=batches.get(finish),off=d.p.length/3;
    const triangle=(a,b,c)=>reverse?ix.push(a,c,b):ix.push(a,b,c);
    for(let k=0;k<rows.length-1;k++)for(let j=0;j<n;j++){
      const a=k*n+j,b=k*n+(j+1)%n;
      triangle(a,b,a+n);triangle(b,b+n,a+n);
    }
    if(cap)for(const k of [0,rows.length-1]){
      const first=xyz.length/3;
      xyz.push(...rows[k].flat());
      const ctr=rows[k].reduce((a,p)=>a.map((x,j)=>x+p[j]/n),[0,0,0]);
      xyz.push(...ctr);
      for(let j=0;j<n;j++){
        const a=first+j,b=first+(j+1)%n;
        if(k===0)triangle(first+n,b,a);else triangle(first+n,a,b);
      }
    }
    const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
    geo.setIndex(ix);geo.computeVertexNormals();
    const tint=new T.Color();
    for(let i=0;i<xyz.length;i+=3){
      tint.set(typeof color==='function'?color(xyz[i],xyz[i+1],xyz[i+2]):color);
      rgb.push(tint.r,tint.g,tint.b);
    }
    d.p.push(...xyz);d.c.push(...rgb);d.n.push(...geo.attributes.normal.array);d.i.push(...ix.map(i=>i+off));geo.dispose();
  }
  function finish(){
    for(const [label,d] of batches){
      const g=new T.BufferGeometry();
      for(const [key,v] of [['position',d.p],['normal',d.n],['color',d.c]])g.setAttribute(key,new T.Float32BufferAttribute(v,3));
      g.setIndex(d.i);g.computeBoundingSphere();
      const mat=new T.MeshStandardMaterial({vertexColors:true,roughness:label==='glass'?.18:.51,metalness:label==='metal'?.61:.16});
      mat.name=name+' '+label;
      const mesh=new T.Mesh(g,mat);mesh.name=mat.name;plane.add(mesh);
    }
    return plane;
  }
  return {sweep,finish};
}
// Half contours around a chine. The centre crown, outboard shoulders, edge and
// underside have separate profiles. The rear bulges are integral to the skin.
function contour([z,w,top,cheek,edge,base,belly]){
  const side=[[0,top],[.11,mix(top,cheek,.07)],[.21,mix(top,cheek,.31)],
    [.34,mix(top,cheek,.72)],[.44,mix(top,cheek,.92)],[.54,cheek],
    [.63,mix(cheek,edge,.087)],[.74,mix(cheek,edge,.344)],[.86,mix(cheek,edge,.765)],
    [.968,mix(cheek,edge,.95)],[1,edge],[.967,mix(edge,belly,.086)],
    [.858,mix(edge,belly,.33)],[.777,mix(edge,belly,.7)],[.69,mix(edge,belly,.94)],
    [.54,belly],[.39,mix(belly,base,.11)],[.24,mix(belly,base,.65)],[.12,mix(belly,base,.92)],[0,base]];
  return side.concat(side.slice(1,-1).reverse().map(([x,y])=>[-x,y])).map(([x,y])=>[w*x,y,z]);
}
const widow=[
 [-9.2,.022,-.072,-.079,-.09,-.112,-.102],[-8.53,.327,.149,.077,-.058,-.289,-.203],
 [-7.51,.628,.342,.192,.023,-.365,-.283],[-6.18,.786,.554,.298,.124,-.469,-.353],
 [-5.13,.88,.686,.32,.159,-.57,-.432],[-4.12,1.042,.735,.375,.176,-.608,-.469],
 [-3.18,1.587,.826,.409,.17,-.649,-.505],[-2.31,2.138,.867,.438,.142,-.712,-.583],
 [-1.41,2.506,.821,.532,.1,-.737,-.663],[-.3,2.81,.694,.722,.077,-.724,-.671],
 [1.16,2.99,.472,.806,.068,-.557,-.623],[2.58,3.062,.285,.816,.059,-.377,-.6],
 [3.61,2.94,.196,.741,.048,-.246,-.548],[4.55,2.782,.153,.59,.034,-.186,-.462],
 [5.26,2.672,.137,.391,.022,-.149,-.395],[5.91,2.49,.129,.21,.016,-.127,-.3],
 [6.22,2.425,.119,.164,.012,-.116,-.245],[6.85,2.16,.098,.067,.007,-.088,-.129],
 [7.44,1.596,.067,.037,0,-.062,-.089],[8.34,.092,.024,.017,0,-.018,-.02]];
const berkut=[
 [-9.08,.033,-.085,-.094,-.116,-.147,-.143],[-8.55,.24,.078,.041,-.111,-.317,-.299],
 [-7.53,.51,.326,.212,-.048,-.482,-.38],[-6.36,.706,.511,.349,.058,-.563,-.429],
 [-5.46,.821,.664,.452,.145,-.615,-.491],[-4.35,1.125,.802,.468,.211,-.668,-.543],
 [-3.65,1.658,.867,.472,.251,-.702,-.639],[-2.54,1.861,.918,.562,.266,-.791,-.737],
 [-1.22,1.997,.924,.627,.26,-.824,-.775],[.06,2.07,.89,.661,.236,-.784,-.815],
 [1.34,2.365,.789,.679,.199,-.676,-.779],[2.39,2.631,.679,.665,.184,-.565,-.782],
 [3.65,2.663,.481,.662,.127,-.443,-.716],[4.586,2.405,.342,.626,.087,-.32,-.695],
 [5.172,2.032,.197,.54,.073,-.204,-.647],[5.968,1.797,.121,.481,.061,-.174,-.603],
 [6.816,1.476,.092,.436,.027,-.126,-.547],[7.127,1.272,.046,.372,.008,-.082,-.451]];
export function deltaPair(id){
  if(id!=='yf23'&&id!=='su47')throw new RangeError(id);
  const yf=id==='yf23',{sweep,finish}=studio(yf?'YF-23':'Su-47');
  const skin=yf?'#525b62':'#30363c',pale=yf?'#777f85':'#adb5b8',rim=yf?'#46505a':'#272e36';
  const hull=fair(yf?widow:berkut,4).map(contour);
  // Project details onto the actual piecewise loft, including the falling aft shoulders.
  function deckHeight(x,z){
    const i=hull.findIndex(r=>r[0][2]>=z);
    const yAt=r=>{
      const j=r.slice(1,11).findIndex(q=>q[0]>=x);
      if(j<0)return r[10][1];
      return mix(r[j][1],r[j+1][1],(x-r[j][0])/(r[j+1][0]-r[j][0]));
    };
    return mix(yAt(hull[i-1]),yAt(hull[i]),(z-hull[i-1][0][2])/(hull[i][0][2]-hull[i-1][0][2]));
  }
  sweep(hull,(x,y,z)=>!yf&&z< -7.46?'#babbb5':y<-.16?rim:skin,true);
  // Separate bubble and a low continuous coaming registered to the same stations.
  const canopy=yf?
    [[-6.82,.062,.059,.406],[-6.35,.321,.29,.506],[-5.72,.471,.511,.59],[-5.02,.509,.593,.681],
    [-4.42,.451,.47,.728],[-3.92,.357,.288,.764],[-3.34,.133,.114,.794],[-3.19,.075,.039,.796]]:
    [[-6.92,.051,.055,.374],[-6.577,.266,.247,.428],[-5.87,.468,.481,.592],[-5.236,.552,.582,.706],
    [-4.679,.568,.536,.761],[-4.22,.518,.407,.812],[-3.69,.332,.21,.846],[-3.22,.117,.08,.858]];
  const dome=fair(canopy,4);
  sweep(dome.map(([z,w,h,y])=>sample(32,t=>[w*Math.cos(tau*t),y-.055+.98*h*Math.sin(tau*t),z])),
    (x,y,z)=>y<.79?'#202932':yf?(x<-.12?'#bca574':'#716650'):(x<-.12?'#718691':'#354758'),false,'glass');
  // Frame follows the exact control rows of the dome, including the rear arch.
  for(const i of [6,yf?17:19]){
    const [z,w,h,y]=dome[i];
    sweep([-.048,0,.048].map(d=>sample(32,t=>[1.047*w*Math.cos(tau*t),y-.055+(h+.019)*Math.sin(tau*t),z+d])),rim,false,'metal',false);
  }
  sweep(dome.map(([z,w,h,y])=>sample(28,t=>[w*1.16*Math.cos(tau*t),y-.155+Math.min(.146,h*.61)*Math.sin(tau*t),z])),rim);
  // Spanwise sections are [distance, elevation, forward edge, aft edge, thickness].
  // Cross section is perpendicular to the surface's local inclination.
  for(const s of [-1,1]){
    const blade=(points,angle,paint=skin)=>{
      const co=Math.cos(angle),sn=Math.sin(angle);
      const stations=fair(points,3);
      sweep(stations.map(([r,y,f,b,h])=>sample(32,t=>{
        const u=(1-Math.cos(t*tau))/2,th=h*Math.sin(t*tau)*(1.26-.64*u);
        return [s*(r*co-th*sn),y+r*sn+th*co,mix(f,b,u)];
      })),paint,s<0);
      // Narrow raised strips swept along the same span stations as the foil.
      for(const [a,w,tint] of [[.048,.036,yf?'#788289':'#545e66'],[.766,.012,yf?'#323941':'#191f25']]){
        sweep(stations.map(([r,y,f,b,h])=>sample(8,t=>{
          const u=a+.5*w*Math.cos(t*tau);
          const th=h*Math.sqrt(4*u*(1-u))*(1.26-.64*u)+.004+.01*Math.sin(t*tau);
          return [s*(r*co-th*sn),y+r*sn+th*co,mix(f,b,u)];
        })),tint,s>0);
      }
    };
    // Broad chamfered intake surrounds with a recessed shadow plane.
    const ox=yf?1.63:1.25,oy=yf?-.41:-.325,oz=yf?-2.37:-3.82;
    const mouth=(z,r)=>sample(24,t=>{
      const x=signPow(Math.cos(tau*t),.51),y=signPow(Math.sin(tau*t),.54);
      return [s*(ox+r*(.632*x+.092*y)),oy+.483*r*y,oz+z-.237*y+.076*x];
    });
    sweep([mouth(0,.958),mouth(.103,1.032),mouth(.71,1.063),mouth(1.7,.935),mouth(2.45,.639)],skin,s<0,'skin',false);
    sweep([mouth(.13,.76),mouth(.017,.875),mouth(0,.958)],(x,y,z)=>y<-.68?rim:'#6f7479',s<0,'metal',false);
    sweep([mouth(.098,.79),mouth(.158,.804)],'#10161a',s<0,'skin');
    if(yf){
      blade([[1.14,.079,-3.81,7.51,.332],[2.24,.082,-2.912,6.36,.254],[3.15,.092,-2.048,5.58,.169],
        [4.743,.084,-.522,4.193,.119],[5.92,.067,.612,3.167,.073],[6.65,.053,1.316,2.539,.048],[6.686,.053,1.37,2.473,.029]],0);
      blade([[2.639,-1.757,2.655,6.902,.169],[3.223,-1.757,3.432,7.39,.153],[4.396,-1.757,4.955,8.13,.108],
        [5.779,-1.757,6.763,8.862,.073],[5.861,-1.757,6.929,8.902,.047]],.713,(x,y)=>y>1.996?pale:skin);
      // Paired decorative satin inserts set into the rear deck.
      const panel=[[4.842,.38,.139,.322],[5.19,.52,.132,.318],[5.66,.573,.104,.237],[5.89,.581,.087,.211],
        [6.164,.545,.059,.152],[6.69,.429,.039,.088],[7.25,.197,.017,.039]];
      sweep(fair(panel,2).map(([z,w,h,y])=>sample(24,t=>{
        const x=1.34+Math.min(w,.42)*signPow(Math.cos(tau*t),.65);
        return [s*x,deckHeight(x,z)+.041*signPow(Math.sin(tau*t),.52)-.012,z];
      })),(x,y,z)=>z>5.86?'#2f3437':'#66696b',false,'metal');
      for(const side of [-1,1]){
        sweep(fair(panel,3).map(([z,w])=>sample(8,t=>{
          const x=1.34+side*Math.min(w,.42)+.036*Math.cos(tau*t);
          return [s*x,deckHeight(x,z)+.078*Math.sin(tau*t)+.026,z];
        })),pale,s<0,'metal');
      }
      for(let j=0;j<8;j++){
        const z=5.88+.118*j;
        sweep([z,z+.026].map(d=>sample(12,t=>{
          const x=1.34+.413*signPow(Math.cos(tau*t),.34);
          return [s*x,deckHeight(x,d)+.017*Math.sin(tau*t)+.035,d];
        })),'#4c5158',s<0,'metal');
      }
    }else{
      blade([[1.16,.177,.42,5.71,.278],[1.63,.223,.285,5.47,.314],[2.04,.228,.182,5.05,.24],[2.591,.18,.019,4.56,.189],
        [3.091,.165,-.16,4.077,.161],[5.691,.083,-1.28,1.31,.1],[7.093,.041,-1.873,-.18,.064],
        [7.213,.039,-1.894,-.362,.039]],0,x=>Math.abs(x)>6.82?pale:skin);
      blade([[.961,.224,-4.315,-1.81,.125],[1.54,.232,-4.019,-1.92,.104],[2.846,.24,-3.033,-2.115,.067],
        [3.088,.24,-2.812,-2.19,.031]],0);
      blade([[1.338,.042,4.31,7.332,.163],[2.19,.026,4.91,7.769,.147],[3.691,-.033,6.355,7.309,.073],
        [3.958,-.05,6.656,7.214,.031]],0);
      blade([[1.514,-.278,2.646,6.576,.199],[1.659,.172,3.174,6.927,.169],[1.778,1.32,4.361,6.953,.123],
        [1.887,2.49,5.52,6.946,.065],[1.912,2.615,5.726,6.922,.047]],.185,(x,y)=>y>2.724?pale:skin);
      const pod=[[3.67,.345,.277,-.044],[4.18,.552,.443,-.036],[4.903,.669,.554,-.022],[5.59,.684,.596,-.04],[6.44,.628,.587,-.068],
        [7.036,.605,.574,-.076],[7.449,.56,.527,-.087],[7.726,.498,.464,-.094],[7.783,.453,.427,-.092],[7.568,.413,.396,-.092]];
      sweep(pod.map(([z,w,h,y])=>sample(32,t=>[s*.799+w*Math.cos(t*tau),y+h*Math.sin(t*tau),z])),(x,y,z)=>z<6.417?skin:z<7.235?'#646b71':'#383d3e',false,'metal');
      for(let j=0;j<18;j++){
        sweep(pod.slice(5,9).map(([z,w,h,y])=>sample(8,t=>{
          const a=tau*(j+.45*signPow(Math.cos(tau*t),.6))/18,d=.01+.018*Math.sin(tau*t);
          return [s*.799+(w+d)*Math.cos(a),y+(h+d)*Math.sin(a),z];
        })),j%2?'#686877':'#5d5a62',true,'metal');
      }
      const boom=[[4.25,.179],[5.9,.228],[6.875,.209],[7.94,.141],[s<0?8.94:8.28,.043]];
      sweep(fair(boom).map(([z,r])=>sample(16,t=>[s*1.735+r*Math.cos(t*tau),.031+r*Math.sin(t*tau),z])),skin);
    }
  }
  const plane=finish();plane.userData.aircraftId=plane.userData.variant=id;
  const tip=yf?[6.65,.053,2.53]:[7.093,.041,-.18];
  plane.userData.airflowAnchors={wingtipLeft:[-tip[0],tip[1],tip[2]],wingtipRight:tip.slice()};
  const airflowAnchors={tip,innerTip:yf?[5.92,.067,3.167]:[5.691,.083,1.31],
    overWing:yf?[3.15,.269,.41]:[3.091,.345,1.06],nose:yf?[0,.554,-6.18]:[0,.511,-6.36]};
  return {plane,airflowAnchors,camera:{seat:[0,1.016,-5.01],chase:[1.12,6.21,26.4],look:[0,.43,-8.11],orbitDistance:33}};
}
