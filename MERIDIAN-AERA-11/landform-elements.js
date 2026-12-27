// Scale-independent landform functions. Profiles take horizontal chart
// distances; callers select relief, spill heights and bank materials.
export const limit=x=>Math.min(1,Math.max(0,x));
export const mix=(a,b,t)=>a+(b-a)*t;
export const smooth=(a,b,x)=>{const k=limit((x-a)/(b-a));return k*k*(3-2*k)};
export function bedStep(x,top,toe,head){return head*(1-smooth(top,toe,x));}
export function trough(d,width,wall){return wall*(1-Math.exp(-Math.abs(d)/width));}
export function ellipse(x,y,a,b){return Math.hypot(x/a,y/b);}
export function bankOffset(cross,axis,halfWidth){return Math.abs(cross-axis)-halfWidth;}
export function catchmentWidth(km2,plain,roughness){
 return (.102+.0041*Math.sqrt(km2)+.15*plain)*Math.max(.5,1+roughness);
}
export function outflowSlope(profile,f,span=.09){
 return Math.max(0,profile(f-span)-profile(f+span))/(2*span*1000);
}
// An access-order cap per JS realm. Only the cached solution is retired.
// Deterministic parameters and any already published mesh remain valid.
export class RegionCache{
 constructor(capacity){this.capacity=capacity;this.live=new Map();this.evictions=0;this.last=null;}
 use(key,dispose){
  if(this.last===key)return;
  this.last=key;this.live.delete(key);this.live.set(key,dispose);
  if(this.live.size>this.capacity){
   const oldest=this.live.keys().next().value;this.live.get(oldest)();this.live.delete(oldest);this.evictions++;
  }
 }
 snapshot(){return {resident:[...this.live.keys()],evictions:this.evictions,limit:this.capacity};}
}
const {min,max,sqrt}=Math;
// One kilometre hydrological grid. Flood inward from the downstream sill,
// visiting each cell once. Receivers always precede donors in the flood
// order. The reverse sweep accumulates catchment rain, even on lake flats.
const W=129,H=81,L=W*H,at=(i,j)=>i+j*W;
export function drainage(height,axis){
 const z=new Float32Array(L),seen=new Uint8Array(L),heap=new Int32Array(L);
 const order=new Int32Array(L),parent=new Int32Array(L).fill(-1),area=new Float32Array(L);
 let n=0,fillCount=0,deepest=0;
 function add(k){
  let i=n++;while(i>0){const j=(i-1)>>1;if(z[heap[j]]<=z[k])break;heap[i]=heap[j];i=j;}
  heap[i]=k;seen[k]=1;
 }
 function pop(){
  const k=heap[0],last=heap[--n];let i=0;
  while(i*2+1<n){
   let j=i*2+1;if(j+1<n&&z[heap[j+1]]<z[heap[j]])j++;
   if(z[last]<=z[heap[j]])break;heap[i]=heap[j];i=j;
  }
  heap[i]=last;return k;
 }
 for(let i=0;i<W;i++){
  const f=i-80,x=axis(f);
  for(let j=0;j<H;j++){
   const k=at(i,j);z[k]=height(f,j-40-x);area[k]=1;
  }
 }
 const outlet=at(W-1,Math.round(40+axis(48)));
 add(outlet);
 for(let k=0;k<L;k++){
  const id=pop(),i=id%W,j=id/W|0;order[k]=id;
  for(let y=max(0,j-1);y<=min(H-1,j+1);y++)for(let x=max(0,i-1);x<=min(W-1,i+1);x++){
   const b=at(x,y);if(seen[b])continue;
   if(z[b]<z[id]){fillCount++;deepest=max(deepest,z[id]-z[b]);z[b]=z[id];}
   parent[b]=id;add(b);
  }
 }
 const erosion=new Float32Array(L),flow=new Float32Array(W);
 let bad=0;
 for(let k=L-1;k>0;k--){
  const id=order[k],down=parent[id],drop=z[id]-z[down];
  if(drop<0||down<0)bad++;
  area[down]+=area[id];
  flow[id%W]=max(flow[id%W],area[id]);
  // Stream-power proxy, limited to incision of the substrate. Do not
  // displace the controlled spill elevations or the surface of the lake.
  erosion[id]=min(104,2.8*area[id]**.38*sqrt(drop*.028));
 }
 for(let i=1;i<W;i++)flow[i]=max(flow[i-1],flow[i]);
 const lookup=(f,s)=>{
  const x=f+80,y=s+40,i=x|0,j=y|0;
  if(x<0||y<0||i>=W-1||j>=H-1)return 0;
  const k=at(i,j);
  return mix(mix(erosion[k],erosion[k+1],x-i),mix(erosion[k+W],erosion[k+W+1],x-i),y-j);
 };
 return {lookup,flow,report:{cells:L,drainedKm2:area[outlet],uphillLinks:bad,filledCells:fillCount,maxFillM:deepest}};
}


// Composable surface rules. Inputs are continuous evidence, independent of any
// map coordinates, region ID or presentation. slope is a rise/run ratio.
// Outputs may overlap (e.g. a tidal marsh); only a text label needs priority.
export function interpretLandform(e,out={}){
 const dry=limit(e.aridity??0),flat=1-smooth(.015,.105,e.slope??0);
 const supply=limit(e.supply??1),salinity=limit(e.closed??0)*smooth(.48,.92,dry);
 const pool=limit(e.depression??0),bed=limit(e.channel??0);
 const lake=pool*smooth(.08,.42,supply);
 const river=bed*(1-lake)*smooth(.06,.34,supply);
 const floodable=flat*(1-river)*(1-lake);
 const tide=limit(e.tidalReach??0)*floodable;
 const wet=Math.max(tide,limit(e.saturation??0)*floodable*(1-dry));
 const drop=smooth(.20,.8,e.slope??0)*limit(e.scarp??1);
 out.lake=lake;out.river=river;
 out.salt=salinity*Math.max(pool,limit(e.fringe??0));
 out.saltCrust=out.salt*(1-lake);
 out.wet=wet;out.tidal=tide;
 out.rapid=river*smooth(.032,.26,e.slope??0);out.falls=river*drop;
 out.ice=limit(e.cold??0)*limit(e.snowStock??0);
 out.mangrove=wet*limit(e.warmth??0)*smooth(.08,.6,tide);
 out.reeds=wet*(1-out.mangrove)*(1-out.ice);
 return out;
}

// A closed desert pan, with wind-elongated shore, evaporite apron and dry washes.
// A single water plane is used by the mesh, collision queries and atlas.
export function closedPan(f,s,p,q,h,noise,out,inputs){
 const u=f-27,v=s-21;
 if(Math.abs(u)>16||Math.abs(v)>12){out.salt=out.saltCrust=out.lake=out.wash=0;return h;}
 const grain=noise(f*.48,s*.63,p),grit=noise(f*1.9,s*1.8,q);
 const r=ellipse(u+.64*Math.sin(v*.72+p),v+.52*Math.sin(u*.81+q)-u*.24,5.56,2.71)
    +.137*grain+.039*grit;
 const pool=1-smooth(.95,1.025,r);
 inputs.depression=pool;inputs.fringe=1-smooth(1.07,1.34,r+.045*grain);
 interpretLandform(inputs,out);
 const a=.39*u+1.01*Math.sin(.63*u+p)+.34*Math.sin(1.7*u+q);
 const wash=1-smooth(.05,.29,Math.abs(v-a+.18*grain));
 const edge=1-smooth(1.39,2.22,r);
 const apron=53+Math.max(0,r-1)**1.68*(78+19*grain+9*grit);
 out.wash=wash*smooth(1.04,1.48,r)*(1-smooth(1.86,2.36,r));
 const floor=mix(h,apron,edge);
 return mix(floor,Math.min(floor,53+Math.max(0,r-1)*23),out.wash*.93);
}

export function describeLandform(f,height,land,slope=0){
 if(land<=0)return f.reefCoverage>.35?'珊瑚礁':f.lagoon>.48?'潟湖':f.sediment>.33?'河口浑水':land>-.026?'浅海':'海洋';
 if(f.waterfall>.28)return '瀑布';
 if(f.lakeCoverage>.48)return f.saltCoverage>.4?'沙漠盐湖':height>1050?'高山湖泊':'湖泊';
 if(f.saltCoverage>.28)return '盐滩';
 if(f.riverCoverage>.45)return f.rapids>.4?'急流':f.glacier>.25?'冰川融水':'河道';
 if(f.glacier>.38)return '冰川';
 if(f.mangrove>.34)return '红树林滩地';
 if(f.tidalFlat>.3)return '潮滩';
 if(f.wetlandCoverage>.3)return '湿地';
 if(f.sand>.54)return f.wash>.4?'干河谷':'风积沙地';
 if(f.ashCoverage>.22)return '火山灰坡';
 if(slope>.72)return '陡崖';
 if(height<15)return land<.028?'海岸':'低地';
 if(slope>.28)return '山坡';
 return height>3000?'高山':height>900?'山地':height>240?'丘陵':'平原';
}
