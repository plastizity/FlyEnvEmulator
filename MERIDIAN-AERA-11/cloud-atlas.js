// Pure data for the four fixed cloud templates. This module has no imports
// so its own URL also works as a dedicated module worker in the offline HTML.
export const NX=80,NY=64,NZ=56,COLS=8,ROWS=NZ/COLS,TW=NX*COLS,TH=NY*ROWS*4;
const TAU=Math.PI*2,sat=x=>Math.max(0,Math.min(1,x));
const sm=(a,b,x)=>{x=sat((x-a)/(b-a));return x*x*(3-2*x);};
const lerp=(a,b,t)=>a+(b-a)*t;
const mix32=n=>{n^=n>>>16;n=Math.imul(n,0x7feb352d);n^=n>>>15;n=Math.imul(n,0x846ca68b);return (n^(n>>>16))>>>0;};
const rng=n=>()=>mix32(n=(n+0x9e3779b9)>>>0)/4294967296;
// Normalized control lobes (x,z in [-1,1], y in [0,1]). The small fair-weather
// cloud has a common flat base and asymmetric cauliflower terraces. The cumulonimbus
// has a feeder, offset deep updraft, raised overshooting top and downwind shelf.
const CU_PRIMARY=[[-.10,.28,-.02,.79,.16,.67],[-.49,.38,.08,.34,.21,.39],[-.25,.43,-.22,.38,.29,.32],
 [-.11,.55,.03,.38,.32,.43],[.09,.61,-.12,.29,.29,.29],[.30,.42,.13,.37,.25,.36],
 [.56,.32,-.09,.26,.17,.37],[-.47,.32,-.28,.31,.17,.28],[.02,.37,.36,.38,.21,.29],[-.69,.29,.14,.22,.13,.25],
 [-.30,.48,.16,.17,.14,.20],[-.16,.65,.18,.18,.16,.20],[.16,.58,.05,.17,.18,.16],[.45,.43,-.16,.20,.14,.20]];
// Attached daughter heads on selected mature turrets. Preserve the original
// condensation mass; carve the necks of three overlapping primary towers
// before adding shoulders. Separate heads without a detached particle field.
const CU=(()=>{
 const p=CU_PRIMARY.map(q=>q.slice());
 for(const i of [2,3,4,5]) {p[i][3]*=.77;p[i][5]*=.79;}
 const r=rng(0x83675af);
 for(const i of [1,2,3,4,5,6,8]){
  const [x,y,z,rx,ry,rz]=p[i],turn=r()*TAU;
  for(let j=0;j<5;j++){
   const a=turn+TAU*(j+.23*r())/5,rad=.72+.13*r(),h=y+(.05+.58*r())*ry,sz=.40+.21*r();
   const xx=x+rx*rad*Math.cos(a),zz=z+rz*rad*Math.sin(a);
   p.push([xx,h,zz,rx*sz,ry*(sz*.70+.06),rz*(sz+.02)]);
   if(j%2===0)p.push([xx+rx*.16*Math.cos(a+.28),h+.20*ry,zz+rz*.15*Math.sin(a-.35),rx*.24,ry*.20,rz*.24]);
  }
 }
 return p;
})(),
 CB=(()=>{
  // Each (x, z, top, half-width, half-depth, tilt-x, tilt-z) is a real feeder in
  // this optical model, not a spherical particle. Upwind towers mature at
  // different heights and remain individually readable along the flanking line.
  const p=[[-.14,.147,-.01,.65,.135,.62],[-.38,.145,.15,.42,.10,.34],
           [.13,.135,-.07,.43,.118,.42],[-.47,.13,-.24,.36,.092,.34]];
  const risers=[[-.24,-.09,.914,.265,.33,.055,.015],[-.41,.255,.754,.23,.23,-.037,.051],
   [-.59,-.17,.527,.19,.25,-.053,-.042],[-.01,-.375,.704,.204,.206,.085,-.026],
   [.18,.196,.460,.172,.208,.058,.064],[-.68,.245,.360,.163,.17,-.049,.032],
   [.04,.405,.512,.127,.16,.006,.058]];
  const random=rng(0xdbbd7182);
  for(const [x,z,top,rx,rz,tx,tz] of risers){
   const span=top-.13;
   // The column wall narrows, then swells at the buoyant crown. Differently
   // placed corona lobes create real gaps behind the flanking turrets.
   p.push([x+.38*tx,.13+.36*span,z+.38*tz,rx*.91,span*.45,rz*.89]);
   p.push([x+.73*tx,top-rx*.57,z+.73*tz,rx*.88,Math.min(rx*.73,span*.38),rz*.94]);
   p.push([x+tx,top-rx*.28,z+tz,rx*.62,rx*.35,rz*.65]);
   const turn=random()*TAU;
   for(let j=0;j<6;j++){
    const a=turn+TAU*(j+.27*random())/6,rr=.31+.29*random(),y=top-rx*(.34+.73*random());
    const px=x+tx+(.60+.16*random())*rx*Math.cos(a),pz=z+tz+(.58+.19*random())*rz*Math.sin(a);
    p.push([px,y,pz,rx*rr,rx*(rr*.70+.055),rz*(rr*.9+.065)]);
    if(j%2===0)p.push([px+.21*rx*Math.cos(a+.46),y+.11*rx,pz+.22*rz*Math.sin(a-.36),rx*.236,rx*.162,rz*.227]);
   }
  }
  return p;
 })();
// A single low-draw fair-weather bank contains seven detached, flattened little
// clouds, not one 4-km-wide solid pancake. Each member has its own height, width,
// spacing and offset. Nonzero-space contours are measured below, not inferred
// from the empty proxy bounding box. x/z are normalized -1..1; y is 0..1.
export const HUMILIS=[[-.70,.285,-.37,.23,.105,.25],[-.19,.33,-.57,.27,.19,.23],
 [.43,.31,-.54,.23,.101,.19],[.75,.465,.02,.17,.14,.22],[-.37,.465,.11,.23,.19,.21],
 [.14,.46,.31,.21,.154,.26],[-.61,.55,.59,.215,.11,.17]];
const SHALLOW=HUMILIS.flatMap(([x,y,z,rx,ry,rz],j)=>[[x,y,z,rx,ry,rz],
 [x+rx*.28,y+ry*.56,z-rz*.06,rx*.62,ry*(.59+.08*(j%3)),rz*.63]]);
// Independent congestus template: a broad low feeder feeds three offset columns
// ending at unequal heights, with several small turrets. It is not a stretched
// mediocris or a cumulonimbus with its anvil removed.
const TOWER=[[-.03,.20,.02,.76,.145,.65],[-.42,.27,.08,.38,.21,.39],[.39,.28,-.12,.37,.19,.41],
 [-.19,.36,.00,.40,.29,.41],[-.16,.56,.01,.30,.31,.33],[-.10,.72,.01,.235,.229,.255],
 [-.08,.842,-.025,.155,.123,.170],[-.169,.798,-.11,.124,.126,.145],[-.012,.770,.09,.119,.13,.135],
 [.25,.43,-.14,.306,.23,.32],[.29,.575,-.16,.229,.178,.24],[.34,.684,-.18,.146,.10,.148],
 [.173,.618,-.275,.123,.12,.143],[.39,.585,-.080,.130,.123,.162],[-.46,.36,.25,.273,.207,.254],
 [-.48,.49,.26,.19,.20,.198],[-.48,.606,.27,.124,.116,.126],[-.57,.538,.34,.137,.110,.141],
 [-.350,.465,.30,.13,.112,.135],[.51,.32,.13,.232,.135,.231],[-.54,.25,-.21,.239,.13,.221]];
export function bakeCloudAtlas(){
 const vox=NX*NY*NZ,data=new Uint8Array(TW*TH*4),r=rng(0x3887d29f),nt=new Float32Array(32768);
 for(let i=0;i<nt.length;i++)nt[i]=r();
 function noise(x,y,z){const ix=Math.floor(x),iy=Math.floor(y),iz=Math.floor(z),bx=ix&31,by=(iy&31)<<5,bz=(iz&31)<<10,xx=(ix+1)&31,yy=((iy+1)&31)<<5,zz=((iz+1)&31)<<10;
  x-=ix;y-=iy;z-=iz;x=x*x*(3-2*x);y=y*y*(3-2*y);z=z*z*(3-2*z);
  return lerp(lerp(lerp(nt[bx|by|bz],nt[xx|by|bz],x),lerp(nt[bx|yy|bz],nt[xx|yy|bz],x),y),lerp(lerp(nt[bx|by|zz],nt[xx|by|zz],x),lerp(nt[bx|yy|zz],nt[xx|yy|zz],x),y),z);
 }
 // Distances to jittered 3-D feature points give liquid convection its
 // lobed growth fronts. The two scales are baked into the optical density,
 // not multiplied over a finished image. This shape reads from any viewpoint.
 function cell(x,y,z){
  const ax=Math.floor(x),ay=Math.floor(y),az=Math.floor(z);let m=3.1;
  for(let dz=-1;dz<=1;dz++)for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
   const xx=ax+dx,yy=ay+dy,zz=az+dz,i=(xx&31)|((yy&31)<<5)|((zz&31)<<10),
    a=xx+.10+.80*nt[i]-x,b=yy+.10+.80*nt[(i+6113)&32767]-y,c=zz+.10+.80*nt[(i+19609)&32767]-z;
   m=Math.min(m,a*a+b*b+c*c);
  }
  return Math.sqrt(m);
 }
 const shapes=[];const bounds=()=>({lo:[1,1,1],hi:[0,0,0]});
 const grow=(b,x,y,z)=>{b.lo[0]=Math.min(b.lo[0],x);b.lo[1]=Math.min(b.lo[1],y);b.lo[2]=Math.min(b.lo[2],z);b.hi[0]=Math.max(b.hi[0],x);b.hi[1]=Math.max(b.hi[1],y);b.hi[2]=Math.max(b.hi[2],z);};
 for(let k=0;k<4;k++){
  const bands=Array.from({length:4},bounds);
  const bulk=bounds(),parts=k===2?HUMILIS.map(bounds):[];
  const zones=(k===3?TOWER:k===2?SHALLOW:k===1?CB:CU).map(([x,y,z,rx,ry,rz])=>[x,y,z,1/rx,1/ry,1/rz]), d=new Float32Array(vox),plane=NX*NY;
  // Bin lobes by slice: ignores only ellipsoids far outside their support.
  // The anisotropic eroded billows themselves are evaluated in three dimensions.
  const sliceZones=Array.from({length:NZ},(_,zz)=>zones.filter(p=>Math.abs((zz/(NZ-1)*2-1)-p[2])<1.46/p[5]+.10));
  // Filter the slice once per row. Outside radius sqrt(2.45) no liquid
  // perturbation can reach the density threshold. Pad for the largest
  // Y and Z noise offsets. The anvil remains independent of liquid lobes.
  for(let z=1;z<NZ-1;z++)for(let y=1;y<NY-1;y++){
   const row=[],ty=y/(NY-1),tz=z/(NZ-1)*2-1;
   let left=1,right=-1;
   for(const p of sliceZones[z]){
    const dy=Math.max(0,Math.abs(ty-p[1])-.029)*p[4];
    const dz=Math.max(0,Math.abs(tz-p[2])-.028)*p[5];
    const square=2.45-dy*dy-dz*dz;
    if(square<=0)continue;
    const width=Math.sqrt(square)/p[3]+.061;
    left=Math.min(left,p[0]-width);right=Math.max(right,p[0]+width);
    row.push(p);
   }
   if(!row.length&&k!==1)continue;
   for(let x=1;x<NX-1;x++){
   const a=x/(NX-1)*2-1,b=y/(NY-1),c=z/(NZ-1)*2-1;
   if(k!==1&&(a<left||a>right))continue;
   const coarse=noise(2.7*a+7,4*b+1.8,2.7*c+11)-.5,grain=noise(7.6*a+16,11*b+21,7.6*c+3)-.5,
    fine=noise(17*a+4,19*b+12,17*c+21)-.5;
   const X=a+coarse*(k===2?.046:.12),Y=b+(noise(3.4*a+14,3.5*b+8,3.4*c+20)-.5)*(k===2?.023:.057),Z=c+grain*(k===2?.025:.055);
   let shape=-5,baseShape=-5;
   for(const p of row){
    const xx=(X-p[0])*p[3],yy=(Y-p[1])*p[4],zz=(Z-p[2])*p[5],value=1-(xx*xx+yy*yy+zz*zz);
    // Four broad low feeds must not inherit the radius-scaled turbulence of
    // the compact buoyant crowns: doing so makes them flat hovering discs.
    if(k===1&&p[1]<=.147)baseShape=Math.max(baseShape,value);else shape=Math.max(shape,value);
   }
   // Soft stochastic erosion is genuinely 3D. Break the idealized tops into
   // turrets without perforating the lower feeder. No frame-random alpha.
   let f=shape+coarse*.53+grain*.56+fine*.21, iceDensity=0;
   if(k===1){
    // 3-D, asymmetrical ice shelf over the actual updraft, glowing thin at
    // its feathered downshear end. The wedge pinches both vertically and
    // transversely; there is no horizontal plate spanning the entire top.
    const tail=sm(-.19,.89,X),u=(X-.273)/.644,span=(.48-.105*tail)*(1.+.12*(grain+.28)),
     v=(Z+.065+.13*tail*tail+.025*coarse)/span;
    // Shear stretches ice filaments along the existing downwind axis. Keep
    // a joined shelf near the updraft but let the far end become translucent
    // and vertically corrugated instead of one uniformly opaque convex lid.
    const feather=noise(2.7*a+19.+.7*coarse,13.*b+9.,13.*c+4.+.9*coarse)-.5;
    const billow=noise(3.1*a+14.2+.34*grain,4.1*b+8.1,5.55*c+4.1)-.5;
    const apron=sm(-.29,.30,X),crest=noise(2.45*a+9.3+coarse,4.1*b+4.7,5.4*c+18.2+.61*coarse)-.5;
    // Flow off the raised overshoot into a thinner, asymmetric, corrugated
    // downshear sheet. Folds are broad and advected with this very cloud;
    // their amplitude falls to zero where central liquid dominates.
    // Two connected outflow fans carry ice away from the overshoot. Toward
    // the edge they diverge and lower the surface between them; the exposed
    // windward crown remains liquid. These are broad density contours, not
    // bright streaks in the shader or periodic bands on a flat shell.
    const spread=sm(-.24,.83,X),bend=.034*coarse+.036*crest;
    const l0=(Z+.154+.158*spread-bend)/(.085+.077*spread),
     l1=(Z-.018-.125*spread+bend)/(.080+.063*spread),
     gap=(Z+.080+.014*spread-bend)/(.075+.059*spread);
    const fork=sm(-.26,.01,X)*(1.-.64*sm(.64,.97,X))*
     (.078*Math.exp(-l0*l0)+.064*Math.exp(-l1*l1)-.037*Math.exp(-gap*gap));
    const capY=fork+.764+.031*tail-.025*tail*tail+.030*coarse+.016*grain
     +apron*(.073*feather+.113*billow+.076*crest);
    const dy=Y-capY,thick=(dy>0?.082:.121)*(1.-.72*tail)*(1.+.36*tail*feather+.18*billow);
    const canopy=1.-u*u-v*v-(dy/thick)**2+.43*feather*tail+.30*coarse+.22*grain;
    // Sharper edges and organic cauliflower: medium-scale indentations
    // between strong lobes plus a much finer, correlated veil at boundaries.
    // Vary the vertical scales to keep strong liquid risers different from ice.
    // Below -1.45 the two cellular erosion terms together can add at
    // most 0.56 and the other perturbations less than 0.67. Avoid 54
    // neighbourhood probes when even that upper bound yields zero.
    if(shape> -1.45){
     const fold=noise(11.1*a+3.7*coarse+5.,13.0*b+2.0*grain+20.,11.2*c+1.8*coarse+13.)-.5;
     const body=sm(.15,.39,b);
     const sc=cell(6.2*a+1.40*coarse+12.,4.75*b+.80*grain+13.,6.8*c+1.22*coarse+24.);
     const smal=cell(14.8*a+1.8*coarse+15.,10.8*b+.79*grain+9.,15.6*c+1.42*coarse+8.);
     const boil=(.52-sc)*(2.10+.55*body)+(.53-smal)*.86;
     // Erosion is bounded to the surface of the explicit risers. Applying the
     // same additive displacement to the large feeder ellipse otherwise makes
     // horizontally stretched, disconnected patches with no supporting stem.
     const crownSupport=sm(-.85,-.05,shape);
     f=shape+.42*coarse+.46*grain+.29*fold+.12*fine+
       boil*(.27+.49*body)*(.40+.60*crownSupport);
     const riser=sm(.20,.52,b)*(1.-sm(.76,.91,b));
     f-=riser*.18*(.43+fold)*(1.-sm(.35,.84,shape));
    }else f=-5;
    const foundation=baseShape+.18*coarse+.19*grain+.08*fine;
    const baseDensity=.63*sm(-.08,.64,foundation);
    const silk=noise(1.76*a+8.8+.54*coarse,10.9*b+5.5+coarse,9.4*c+12.2+coarse);
    // Woven ice extends the silhouette at the downslope, but only its densest
    // filaments remain optically thick. Weather and world placement do not change.
    const expanse=.71+.29*silk+.15*billow-.14*tail*sm(.21,.66,.52-silk);
    iceDensity=Math.max(baseDensity,sm(-.10,.49,canopy+.47*feather-.126)*(1.-tail*(.47-.36*feather-.16*coarse))*expanse);
   }else if(k===0||k===3){
    // The old smooth, max-of-ellipsoids liquid core lost its visible boiling
    // fronts as soon as the common density gradient saturated. Keep that core;
    // scallop only the upper and lateral condensation fronts. These two
    // existing cellular scales are baked once, not sampled at screen-space
    // frequency or made temporal. Do not roughen the shared condensation base.
    if(shape> -1.45){
     const crown=sm(.16,.44,b),boundary=1.-sm(.46,.98,shape);
     const lobe=cell(4.4*a+1.3*coarse+11.,3.9*b+.8*grain+8.,4.5*c+1.24*coarse+15.),
      bud=cell(9.0*a+1.4*grain+6.,8.4*b+.86*coarse+19.,9.2*c+1.21*coarse+22.);
     f+=crown*boundary*(1.66*(.52-lobe)+.57*(.50-bud));
    }
   }
   const floor=k===1?sm(.087,.114,b+.012*coarse+.007*grain):sm(k?.045:.093,k?.105:.165,b+grain*.026),
    rim=sm(0,.044,Math.min(1-Math.abs(a),1-Math.abs(c),1-b));
   // Broad, nearly level condensation base, coherent interiors and a thin
   // sheared boundary. Do not soften every edge over the whole cell width.
   const liquid=k===1?sm(-.10,.43,f):(k===0||k===3?sm(-.12,.37,f):sm(-.14,.55,f));
   const val=d[z*plane+y*NX+x]=Math.max(liquid,iceDensity)*floor*rim*(.83+.27*grain+.15*fine+.09*coarse);
   if(val>=.12){const xx=x/(NX-1),yy=y/(NY-1),zz=z/(NZ-1);grow(bulk,xx,yy,zz);
    if(k===2){let g=0,v=1e6;for(let j=0;j<HUMILIS.length;j++){const q=HUMILIS[j],dd=((a-q[0])/q[3])**2+((c-q[2])/q[5])**2;if(dd<v){v=dd;g=j;}}grow(parts[g],xx,yy,zz);}}

  }
  }
  // Separable binomial smoothing before differentiating the optical mass;
  // unlike long-distance one-axis differences this does not invent bands
  // where a distant lobe happens to lie in the same row of the volume.
  const ca=new Float32Array(vox),cb=new Float32Array(vox);
  for(let kAxis=0;kAxis<3;kAxis++){
   const stride=kAxis===0?1:kAxis===1?NX:plane,limit=kAxis===0?NX:kAxis===1?NY:NZ;
   const src=kAxis===0?d:kAxis===1?ca:cb,dst=kAxis===1?cb:ca;
   for(let z=0;z<NZ;z++)for(let y=0;y<NY;y++)for(let x=0;x<NX;x++){
    const idx=z*plane+y*NX+x,w=kAxis===0?x:kAxis===1?y:z;
    dst[idx]=(6*src[idx]+4*((w?src[idx-stride]:0)+(w+1<limit?src[idx+stride]:0))+
      (w>1?src[idx-2*stride]:0)+(w+2<limit?src[idx+2*stride]:0))/16;
   }
  }
  for(let z=0;z<NZ;z++)for(let x=0;x<NX;x++){
   let cap=0;for(let y=NY-1;y>=0;y--){const i=z*plane+y*NX+x,here=d[i],idx=atlasIndex(k,x,y,z);
    // Cartesian direction-length packing in GBA. Direction tracks the smooth
    // density gradient in box coordinates; length carries the skylight
    // access integral. Cartesian filtering is continuous at the underside,
    // unlike interpolation across the octahedral normal map's fold.
    const gx=(ca[i-(x?1:0)]-ca[i+(x+1<NX?1:0)])*(NX-1),
     gy=(ca[i-(y?NX:0)]-ca[i+(y+1<NY?NX:0)])*(NY-1),
     gz=(ca[i-(z?plane:0)]-ca[i+(z+1<NZ?plane:0)])*(NZ-1);
    const n=Math.hypot(gx,gy,gz),sky=Math.exp(-cap*(k?.26:.245)*35/(NY-1)),size=.38+.62*sky,factor=size/Math.max(.005,n);
    data[idx]=Math.round(255*sat(here));data[idx+1]=Math.round(127.5*(1+gx*factor));
    data[idx+2]=Math.round(127.5*(1+(n<.005?size:gy*factor)));data[idx+3]=Math.round(127.5*(1+gz*factor));
    // Support of positive quantized extinction, independently of the
    // descriptive 12% envelope used by the weather system.
    if(data[idx])grow(bands[y>>4],x/(NX-1),y/(NY-1),z/(NZ-1));
    cap+=here;
   }
  }
  shapes[k]={bounds:bulk,bands,parts,tallest:k===2?Math.max(...parts.map(b=>b.hi[1]-b.lo[1])):bulk.hi[1]-bulk.lo[1]};
 }
 return {data,shapes};
}
export function atlasIndex(k,x,y,z){return 4*(((Math.floor(z/COLS)+ROWS*k)*NY+y)*TW+(z%COLS)*NX+x);}

const workerName='meridian-volume-atlas';
if(typeof DedicatedWorkerGlobalScope!=='undefined'&&self instanceof DedicatedWorkerGlobalScope&&self.name===workerName){
 const result=bakeCloudAtlas();
 self.postMessage(result,[result.data.buffer]);
}

function validAtlas(result){
 const bounds=b=>[b?.lo,b?.hi].every(v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite));
 return result?.data instanceof Uint8Array&&result.data.length===TW*TH*4&&
  Array.isArray(result.shapes)&&result.shapes.length===4&&result.shapes.every((s,k)=>
   Number.isFinite(s?.tallest)&&bounds(s.bounds)&&Array.isArray(s.bands)&&s.bands.length===4&&
   s.bands.every(bounds)&&Array.isArray(s.parts)&&s.parts.length===(k===2?HUMILIS.length:0)&&s.parts.every(bounds));
}

// Standalone builds carry the fixed optical templates, never live weather.
// Keep the data outside the import map so workers don't parse a copy.
async function unpackAtlas(encoded){
 let bytes;
 if(Uint8Array.fromBase64)bytes=Uint8Array.fromBase64(encoded);
 else{
  const raw=atob(encoded);
  bytes=new Uint8Array(raw.length);
  for(let i=0;i<bytes.length;i++)bytes[i]=raw.charCodeAt(i);
 }
 const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'));
 const packed=new Uint8Array(await new Response(stream).arrayBuffer()),end=packed.indexOf(10);
 if(end<=0||packed.length-end-1!==TW*TH*4)throw Error('Invalid cloud template size');
 const shapes=JSON.parse(new TextDecoder().decode(packed.subarray(0,end)));
 const result={data:packed.subarray(end+1),shapes,source:'embedded'};
 if(!validAtlas(result))throw Error('Invalid cloud template metadata');
 return result;
}

export function beginCloudBake(WorkerType=globalThis.Worker,encoded=null){
 const generate=()=>beginCloudWorker(WorkerType,import.meta.url,workerName,validAtlas);
 if(!encoded||typeof DecompressionStream==='undefined')return generate();
 let closed=false,fallback;
 const ready=unpackAtlas(encoded).catch(()=>{
  if(closed)return null;
  fallback=generate();
  return fallback?.ready??null;
 });
 return {ready,dispose(){closed=true;fallback?.dispose();}};
}

// No WebGL resources cross the worker boundary. Both cloud producers
// transfer their buffers once and release the worker even on failure.
export function beginCloudWorker(WorkerType,url,name,validate){
 if(!WorkerType)return null;
 let worker;
 try{worker=new WorkerType(url,{type:'module',name});}
 catch{return null;}
 let timer,resolve;
 const ready=new Promise(done=>{resolve=done;});
 const finish=result=>{
  if(!worker)return;
  clearTimeout(timer);
  worker.onmessage=worker.onerror=worker.onmessageerror=null;
  worker.terminate();worker=null;
  resolve(result);
 };
 worker.onmessage=({data})=>finish(validate(data)?data:null);
 worker.onerror=event=>{event.preventDefault?.();finish(null);};
 worker.onmessageerror=()=>finish(null);
 timer=setTimeout(()=>finish(null),12000);
 return {ready,dispose:()=>finish(null)};
}
