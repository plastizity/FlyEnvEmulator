// Equirectangular viewport sampling. Only a visible rectangle is rasterised.
// The generator is also the time-sliced fallback on hosts without Workers.
import {WORLD_SEED,R,overviewColor,sampleCartography} from './terrain.js';
import {describeLandform} from './landform-elements.js';
const rad=Math.PI/180,clamp=(x,a,b)=>Math.max(a,Math.min(b,x));

export function* sampleAtlas(spec){
 const {width:w,height:h,lat,lon,dx,dy,zoom}=spec;
 const rgba=new Uint8ClampedArray(w*h*4),elev=new Float32Array(w*h);
 const p={x:0,y:0,z:0},f={rgb:[0,0,0]};
 const detailed=zoom>=48;
 const sinLon=new Float64Array(w),cosLon=new Float64Array(w),rowCos=new Float64Array(h);
 for(let x=0;x<w;x++){
  const l=(lon+(x+.5-w/2)*dx)*rad;
  cosLon[x]=Math.cos(l);sinLon[x]=-Math.sin(l);
 }
 let lo=Infinity,hi=-Infinity;
 for(let y=0;y<h;y++){
  const a=(lat+(h/2-y-.5)*dy)*rad;
  if(Math.abs(a)>Math.PI/2)continue;
  const c=rowCos[y]=Math.cos(a);p.y=Math.sin(a);
  for(let x=0;x<w;x++){
   const k=y*w+x,i=k*4;
   p.x=c*cosLon[x];p.z=c*sinLon[x];
   let r,g,b;
   if(!detailed)[r,g,b]=overviewColor(p,f.rgb);
   else{
    sampleCartography(p,f);
    const z=elev[k]=f.elevationM;
    lo=Math.min(lo,z);hi=Math.max(hi,z);
    [r,g,b]=f.rgb;
    const water=Math.max(f.lakeCoverage,f.riverCoverage);
    if(f.landMask<=0){
     const shoal=Math.max(f.reefCoverage,f.lagoon*.59);
     r+=(68-r)*shoal;g+=(193-g)*shoal;b+=(185-b)*shoal;
     r+=(101-r)*f.sediment*.7;g+=(128-g)*f.sediment*.7;
    }else if(water>.01){
     r+=(24-r)*water;g+=(146+41*f.saltCoverage-g)*water;b+=(170-b)*water;
    }else{
     r*=1-.34*f.wetlandCoverage;g+=14*f.wetlandCoverage;b+=29*f.wetlandCoverage;
    }
   }
   rgba[i]=r;rgba[i+1]=g;rgba[i+2]=b;rgba[i+3]=255;
   if((k&127)===127)yield;
  }
 }
 const spacing=dy*rad*R,interval=spacing<40?50:spacing<180?100:spacing<500?250:500;
 if(detailed){
  for(let y=1;y<h-1;y++){
   const d=Math.max(.02,rowCos[y])*dx*rad*R;
   for(let x=1;x<w-1;x++){
    const k=y*w+x,i=4*k,z=elev[k];
    if(!z)continue;
    const a=(elev[k+1]-elev[k-1])/(2*d),b=(elev[k+w]-elev[k-w])/(2*spacing);
    const light=clamp((.62*(a+b)+.68)/Math.sqrt(1+a*a+b*b),-.55,1);
    const isoline=zoom>=300&&z>interval&&(Math.floor(z/interval)!==Math.floor(elev[k+1]/interval)||Math.floor(z/interval)!==Math.floor(elev[k+w]/interval));
    const factor=clamp(.59+.6*light,.39,1.2)*(isoline?.83:1);
    rgba[i]*=factor;rgba[i+1]*=factor;rgba[i+2]*=factor;
   }
   if(!(y%6))yield;
  }
 }
 const c=Math.cos(lat*rad);
 p.x=c*Math.cos(lon*rad);p.y=Math.sin(lat*rad);p.z=-c*Math.sin(lon*rad);
 sampleCartography(p,f);
 const k=(h>>1)*w+(w>>1);
 const slope=detailed?Math.hypot((elev[k+1]-elev[k-1])/Math.max(.01,c),elev[k+w]-elev[k-w])/(2*spacing):0;
 const form=describeLandform(f,f.elevationM,f.landMask,slope);
 return {rgba,width:w,height:h,form,centerM:f.elevationM,spacing,interval:zoom>=300?interval:0,lo,hi,zoom,seed:WORLD_SEED};
}

// A tiny first pass unlocks the view while a non-blocking full sample finishes.
export function previewSpec(s){
 const k=108/Math.max(s.width,s.height);
 if(!s.progressive||k>=.72)return null;
 const width=Math.max(4,Math.round(s.width*k)),height=Math.max(4,Math.round(s.height*k));
 return {...s,width,height,dx:s.dx*s.width/width,dy:s.dy*s.height/height,progressive:false};
}
// Keep geographic coverage fixed when the preview reveals a slow CPU.
export function fineSpec(spec,small,elapsed){
 if(!spec.adaptive||!small||elapsed<=0)return spec;
 const edge=Math.max(spec.width,spec.height);
 const limit=Math.min(edge,Math.max(edge<=350?218:310,
   Math.round(Math.max(small.width,small.height)*Math.sqrt(2200/elapsed))));
 const width=Math.round(spec.width*limit/edge),height=Math.round(spec.height*limit/edge);
 return {...spec,width,height,dx:spec.dx*spec.width/width,dy:spec.dy*spec.height/height};
}
export function atlasWorker(scope){
 let current=0;
 scope.onmessage=({data})=>{
  const {id,spec}=data;
  current=id;
  const small=previewSpec(spec);
  const start=performance.now();
  let quick=!!small,iter=sampleAtlas(small||spec),last=start;
  function run(){
   if(id!==current)return;
   const end=performance.now()+18;
   do{
    const step=iter.next();
    if(step.done){
     const result=step.value;
     scope.postMessage({id,result,quick},[result.rgba.buffer]);
     if(!quick)return;
     quick=false;iter=sampleAtlas(fineSpec(spec,small,performance.now()-start));
     last=performance.now();
    }
   }while(performance.now()<end);
   if(spec.progressive&&performance.now()-last>650){
    last=performance.now();scope.postMessage({id,working:true});
   }
   setTimeout(run,0);
  }
  run();
 };
 scope.postMessage({ready:true,seed:WORLD_SEED});
}
if(typeof DedicatedWorkerGlobalScope!=='undefined'&&globalThis instanceof DedicatedWorkerGlobalScope)atlasWorker(globalThis);
