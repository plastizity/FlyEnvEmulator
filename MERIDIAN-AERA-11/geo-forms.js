// MERIDIAN • authored synthetic geomorphic provinces, not geographically registered DEMs.
// Coordinates along/cross province in km; output elevation in m. No geometry,
// LOD, flight, water renderer, or weather dependency. Source + consumers share one bed.
const sat=x=>Math.max(0,Math.min(1,x)),sm=(a,b,x)=>{x=sat((x-a)/(b-a));return x*x*(3-2*x);};
const ga=x=>Math.exp(-x*x),lerp=(x,y,a)=>x+(y-x)*a;
const sq=x=>x*x;

const types=['alpine','fjord','volcano','canyon'];
export const GEO_TYPES=Object.freeze(types.slice());
function axis(f,p,q){return 2.15*Math.sin(f*.112+p)+.92*Math.sin(.274*f+q)+.055*f;}
function fjAxis(f,p,q){return 2.85*Math.sin(.115*f+p)+1.48*Math.sin(.184*f+q)+.086*f;}
function canyonAxis(f,p,q){return 3.65*Math.sin(f*.139+p)+1.38*Math.sin(f*.312+q)+.048*f;}
// Elevation and classifier refer to the SAME estuary/sea; never a material-only blue stripe.
// Its inner end pinches inland and its seaward mouth widens into an open basin.
export function fjordShore(f,s,p,q){
 const a=fjAxis(f,p,q),g=s-a,d=Math.abs(g),w=1.28+.57*(1+Math.sin(f*.115+q))+.31*(1+Math.sin(.28*f+p))+.9*sm(6,-16,f)+7*sm(-12,-42,f);
 const main=Math.max(d-w,(f-26)*.85);
 const spur=Math.max(Math.abs(f-10.5-.40*g-.63*Math.sin(.55*g+q))-.62,Math.max(-g-1.0,g-7.4));
 const cross=Math.max(Math.abs(f+7.2+.27*g+.48*Math.sin(.44*g+p))-.46,Math.max(g+.1,-g-6.3));
 return .006*Math.min(main,spur,cross, f+39+2.7*Math.sin(s*.1+q));
}
// result h, material signatures, basin waterline; allocation-free across vertex sampling.
function bed(kind,f,s,p,q,scale,out){
 const grain=.55*Math.sin(.37*f+.23*s+1.15*Math.sin(.23*s+p))+.45*Math.cos(.28*f-.57*s+q);
 const growth=.65+.35*Math.cos(.11*f+.067*s+q);
 let h,rock=0,wet=0,ash=0,snow=0,tarn=0,tarnZ=0,band=0,shore=.19,relax=0,river=0,bedBlend=0,waterZ=0;
 if(kind===6){
  const a=axis(f,p,q),x=s-a,d=Math.abs(x),side=x<0?-1:1;
  const floor=1030+210*Math.tanh((f+6)/19)+54*Math.sin(.11*f+p)+12*grain;
  const valleyWidth=1.04+.37*(1+Math.sin(.23*f+q))+.30*ga((f-5.9)/3.4);
  const ar=5.4+1.1*Math.sin(.18*f+side*p)+.61*Math.sin(.51*f+q)+.16*f*side;
  const mounts=1810+1730*ga((f-10.8+2.8*side)/3.25)+1310*ga((f-21.8-2.45*side)/4.1)+960*ga((f+7.5-2.7*side)/2.8);
  const wall=1-Math.exp(-sq(Math.max(0,d-.18)/2.25));
  const ribA=.20+.80*Math.pow(Math.max(0,.5+.5*Math.cos(.74*f+.67*side*d+1.2*Math.sin(.20*f+p)+q)),1.4);
  const outer=.51*ga((d-ar-6)/6.5);
  const mountain=(.79+.21*ribA)*mounts*(Math.exp(-Math.abs(d-ar)/(d<ar?3.10:4.55))+outer);
  // Hanging tributary trough on the left, which meets the main trough above the valley floor.
  const branch=Math.abs(f-8.8-.49*Math.max(0,-x)+1.03*Math.sin(-.32*x+p)),tributary=side<0?ga(branch/1.03)*sm(1.7,3.75,d):0;
  const bowl=ga((f-4.4)/3.35)*ga((x+.42)/.96);
  h=floor+knot(f,p)*58+wall*(330+mountain+grain*85)-360*tributary-158*bowl;
  // A small moraine-dammed tarn is a static lake surface on the ground collision field.
  // Bottom is deeper than one geological grid cell and the explicit rim is above sill.
  const dx=(f-4.4)/2.72,dz=(x+.42+.23*Math.sin(1.52*f+p)+.082*Math.sin(3.72*f+q))/.94;
  const rr=dx*dx+dz*dz*(1+.25*Math.cos(2.7*f+q))+.06*Math.sin(5*f-4.8*dz);
  if(rr<2.56){const sill=(1030+210*Math.tanh(10.4/19)+54*Math.sin(.11*4.4+p)-47)*scale;
    const lakeBed=sill/scale-72+108*rr,blend=1-sm(.90,2.56,rr);
    h=lerp(h,lakeBed,blend);tarnZ=sill;tarn=blend; }
  rock=sm(1.1,4.3,d)*(.48+.52*ribA);snow=sm(1450,3650,h*scale);
  wet=1-sm(.12,valleyWidth,d);relax=.48;
 }else if(kind===7){
  shore=fjordShore(f,s,p,q);const d=Math.max(0,shore/.006),a=fjAxis(f,p,q),wall=sm(0,1.75,d);
  const crest=3.0+1.15*Math.sin(f*.19+p)+.76*grain;
  const benches=sm(.07,.44,d)*165+sm(.55,1.28,d)*268+sm(1.45,2.5,d)*126;
  const spine=(560+480*growth+380*ga((f-11.4)/4.6))*Math.exp(-Math.abs(d-crest)/3.3);
  const hanging=ga((f-16.4-.37*(s-a)-1.14*Math.sin(d*.45+q))/1.1)*sm(.56,1.45,d);
  h=shore<=0?0:Math.max(1,benches+wall*(spine+85*grain-260*hanging));
  rock=wall*sm(.1,2,d)*(.80+.18*grain);wet=ga(d/.79)+.62*hanging;relax=.48;
 }else if(kind===8){
  const xx=f-9.45,yy=s-.75-1.3*Math.sin(p),ang=Math.atan2(yy,xx),r=Math.hypot(xx*1.01,yy*.91);
  const rim=1.42+.135*Math.sin(3*ang+p)+.080*Math.cos(5*ang+q);
  // Inside caldera is a broad basin; the outer flank is a sloping shield, not a Gaussian bump.
  const flank=1630*Math.exp(-Math.max(0,r-rim)/4.25)+250*ga((r-4)/8);
  const inner=1-sm(.37,rim,r),breach=ga(Math.sin((ang-.7-q*.08)*.5)/.20)*ga((r-rim)/1.00);
  const channel=yy-(.36*xx+1.07*Math.sin(.36*xx+p)),flow=ga(channel/(.62+.045*Math.abs(xx)))*sm(0,3,xx)*sm(23,12,xx);
  const shield=180+flank-910*inner-200*breach;
  const cone=(cx,cy,R,H)=>{const k=Math.hypot(f-cx,s-cy)/R;return H*Math.pow(Math.max(0,1-k),1.25)*(1-.48*ga(k/.19));};
  const cones=cone(-2,4.2,2.4,473)+cone(.5,6.2,1.3,253)+cone(2.6,8.0,1.7,290);
  const raft=(.5+.5*Math.sin(.8*f-.52*s+1.37*Math.sin(.45*s+p)))*.46+.54*growth;
  h=shield+cones+41*grain+flow*(33+24*raft)+47*raft;
  ash=.38+.54*flow+.13*grain;rock=sat(.65*sm(5,1.5,Math.abs(r-rim))+.25*flow+.19*raft);band=raft;relax=.39;
 }else{
  const a=canyonAxis(f,p,q),x=s-a,ax=Math.abs(x);
  // Confluences: real signed distance from tributaries that expand down to the trunk, not line decals.
  let eff=ax;
  for(let i=0;i<4;i++){const sd=i%2?1:-1,along=x*sd;if(along<-.65||along>17)continue;
   const seam=-12+i*9.1+.66*along+1.75*Math.sin(.25*along+p+i)-1.75*Math.sin(p+i);
   const near=Math.abs(f-seam);const width=Math.max(.01,1-sm(10,17,along));
   const d=(near+.36+.085*Math.max(0,along))/(.55+.39*width)+6*(1-width);
   eff=Math.min(eff,d);
  }
  const plateau=1510+153*Math.sin(.044*f+p)+111*Math.cos(.062*s+q)+48*grain;
  const floor=258+1.02*f+22*Math.sin(f*.088+p)+14*grain;
  // Meandering, graded main reach. At its wetted width the water surface falls
  // towards -f, rather than following each local hill/noise sample uphill.
  // Local game layer only, not a sea/navigable hydrodynamic surface.
  const reach=x-.115*Math.sin(.60*f+q)-.079*Math.sin(.31*f+p);
  const half=.056+.021*(1+Math.sin(.19*f+p))+.012*Math.cos(.41*f+q),side=Math.abs(reach);
  river=1-sm(.81*half,1.16*half,side);bedBlend=1-sm(half,half+.155,side);
  waterZ=(240+f*.98+4.2*Math.tanh(f/9)+Math.max(0,side-half)*26)*scale;
  const w=1.+.17*Math.sin(f*.23+q)+.07*grain, u=eff/w;
  const ledge=.18*sm(.24,1.05,u)+.30*sm(1.34,1.87,u)+.16*sm(2.00,2.83,u)+.24*sm(3.12,3.68,u)+.12*sm(3.8,5.4,u);
  const scree=36*ga((u-1.03)/.30)+63*ga((u-2.0)/.28);
  h=lerp(floor,plateau,ledge)+scree;wet=ga(ax/.48);rock=sm(.21,.84,ledge)*(1-sm(.91,1,ledge));
  band=.5+.5*Math.sin((h-.85*f+1.6*s)*.049+.2*grain);relax=.32;
 }
 out.h=Math.max(0,h*scale);out.rock=sat(rock);out.wet=sat(wet);out.snow=sat(snow);out.ash=sat(ash);out.band=sat(band);out.tarn=tarn;out.sill=tarnZ;out.shore=shore;out.river=river;out.bedBlend=bedBlend;out.waterZ=waterZ;out.relax=relax;return out;
}
function knot(f,p){return .5+.5*Math.sin(.127*f+p);}
// Priority-flood spill receivers across flats; D8 steepest descent off flats.
// Integrate a single dimensionless runoff/storm event on the local chart, NOT every frame.
// Eroded bed load is either redeposited downstream or explicitly exported. A talus
// relaxation pass redistributes large drops downslope. No evolving NWP, CFD or DEM claims.
const N=65,L=44,step=2*L/(N-1),m=step*1000,K=N*N,dx=[-1,1,0,0,-1,1,-1,1],dy=[0,0,-1,1,-1,-1,1,1];
function* bake(kind,p,q,v){
 const temp={};const threshold=kind===6||kind===7?.48:kind===8?.39:.32;
 const raw=new Float32Array(K),height=new Float32Array(K),par=new Int32Array(K).fill(-1),rank=new Int32Array(K),seen=new Uint8Array(K),acc=new Float32Array(K).fill(1),incoming=new Float64Array(K),delta=new Float32Array(K),wet=new Float32Array(K),rock=new Float32Array(K),talus=new Float32Array(K),sink=new Int32Array(K).fill(-1),heap=[];
 function before(i,j){return height[i]<height[j]||(height[i]===height[j]&&i<j);}
 function push(n){let k=heap.length;heap.push(n);while(k){let j=(k-1)>>1;if(!before(n,heap[j]))break;heap[k]=heap[j];k=j;}heap[k]=n;}
 function pop(){let first=heap[0],x=heap.pop();if(heap.length){let k=0;for(;;){let a=k*2+1;if(a>=heap.length)break;let b=a+1,bi=b<heap.length&&before(heap[b],heap[a])?b:a;if(!before(heap[bi],x))break;heap[k]=heap[bi];k=bi;}heap[k]=x;}return first;}
 const order=new Int32Array(K);
 for(let i=0;i<K;i++){if(i&&!(i&63))yield; const x=i%N,y=(i/N)|0;const h=bed(kind,-L+x*step,-L+y*step,p,q,v,temp).h;raw[i]=height[i]=h;if(!x||!y||x===N-1||y===N-1||h===0){seen[i]=1;push(i);}}
 for(let k=0;k<K;k++){if(k&&!(k&127))yield;const i=pop(),x=i%N,y=Math.floor(i/N);order[k]=i;rank[i]=k;for(let b=0;b<8;b++){const xx=x+dx[b],yy=y+dy[b];if(xx<0||yy<0||xx>=N||yy>=N)continue;const j=yy*N+xx;if(seen[j])continue;seen[j]=1;par[j]=i;height[j]=Math.max(raw[j],height[i]);push(j);}}
 let terminals=0,maxAcc=0,carved=0,deposited=0,exported=0,thermal=0,minD=0,maxD=0,marineReceivers=0,maxChain=0,thermalToSea=0;
 const path=new Int16Array(K);
 for(let k=0;k<K;k++){if(k&&!(k&127))yield;const i=order[k],x=i%N,y=(i/N)|0;let best=(par[i]===-1?Infinity:0),jBest=par[i];if(jBest>=0)for(let b=0;b<8;b++){const j=(y+dy[b])*N+x+dx[b];const slope=(height[i]-height[j])/(b<4?1:Math.SQRT2);if(slope>best&&rank[j]<k){best=slope;jBest=j;}}
  par[i]=jBest;sink[i]=jBest>=0?sink[jBest]:i;path[i]=jBest>=0?path[jBest]+1:0;maxChain=Math.max(maxChain,path[i]);if(jBest<0)terminals++;
 }
 for(let k=K-1;k>=0;k--){const i=order[k],j=par[i];if(j>=0)acc[j]+=acc[i];}
 for(let k=K-1;k>=0;k--){if(!(k&127))yield;const i=order[k],j=par[i];maxAcc=Math.max(maxAcc,acc[i]);
  const gt=j>=0?(raw[i]-raw[j])/(m*(Math.abs(j-i)==1||Math.abs(j-i)==N?1:Math.SQRT2)):0;
  const wetMass=sat(Math.log1p(acc[i])/Math.log(210)),slope=Math.max(0,gt);
  const window=sm(0,5,Math.min(i%N,N-1-i%N,(i/N)|0,N-1-((i/N)|0)));
  const E=j<0?0:Math.min(raw[i]*.19,135,(2.3+24*Math.pow(acc[i]/12,.48))*Math.pow(slope,.44))*window;
  const dep=j<0?0:Math.min(incoming[i],(incoming[i]+E)*(.04+.48*(1-sm(.022,.24,slope))))*window;
  delta[i]+=dep-E;wet[i]=wetMass*window;
  rock[i]=sm(.1,.65,slope)*window;const load=incoming[i]+E-dep;carved+=E;deposited+=dep;
  if(j>=0){incoming[j]+=load;if(raw[j]===0&&raw[i]>0)marineReceivers++;
   const transfer=Math.max(0,slope-threshold)*m*.15*window;
   if(transfer>0){const a=Math.min(raw[i]*.06,transfer,55);delta[i]-=a;thermal+=a;if(raw[j]>0){delta[j]+=a;talus[j]+=a;}else thermalToSea+=a;}
  }else exported+=load;
 }
 for(let i=0;i<K;i++){minD=Math.min(minD,delta[i]);maxD=Math.max(maxD,delta[i]);}
 const counts=new Set(sink).size;
 const area=m*m;
 const stats={grid:N,cellKm:step,chartKm:L*2,outputBytes:delta.byteLength*4,peakCatchmentKm2:maxAcc*step*step,terminalCount:terminals,drainageBasins:counts,maxReceiverChain:maxChain,waterOutletEdges:marineReceivers,incisionVolumeM3:carved*area,depositionVolumeM3:deposited*area,hydraulicExportM3:exported*area,thermalToSeaM3:thermalToSea*area,exportVolumeM3:(exported+thermalToSea)*area,thermalTransferM3:thermal*area,maxIncisionM:-minD,maxDepositM:maxD};
 // Only height and physical material proxies remain resident; flow graph is transient.
 return {delta,wet,rock,talus,stats};
}
function interp(a,i,tx,ty){return lerp(lerp(a[i],a[i+1],tx),lerp(a[i+N],a[i+N+1],tx),ty);}
export function makeProvince(kind,p,q,scale){
 let g=null,steps=null;function pump(remaining){if(g)return true;steps??=bake(kind,p,q,scale);do{const next=steps.next();if(next.done){g=next.value;steps=null;return true;}}while(remaining());return false;}
 function grid(){if(!g)pump(()=>true);return g;}
 return {release(){g=null;steps=null;},get ready(){return !!g;},warmSome(budgetMs=2){const end=performance.now()+budgetMs;return pump(()=>performance.now()<end);},sample(f,s,out){const r=bed(kind,f,s,p,q,scale,out);if(r.shore<=0){out.h=0;out.lake=0;out.talus=0;return out;}
  if(Math.max(Math.abs(f),Math.abs(s))<L){const c=grid(),u=Math.min(N-1-1e-9,(f+L)/step),v=Math.min(N-1-1e-9,(s+L)/step),x=Math.floor(u),y=Math.floor(v),i=x+N*y,tx=u-x,ty=v-y;
   out.h=Math.max(0,out.h+interp(c.delta,i,tx,ty));
   out.wet=Math.max(out.wet,.79*interp(c.wet,i,tx,ty));out.rock=Math.max(out.rock,.63*interp(c.rock,i,tx,ty));
   out.talus=interp(c.talus,i,tx,ty);
  }else out.talus=0;
  const fill=out.tarn>0?Math.max(0,out.sill-out.h):0;out.lake=out.tarn*sm(0,18,fill);
  if(fill>0)out.h+=fill*out.tarn;if(out.bedBlend)out.h=lerp(out.h,out.waterZ,out.bedBlend);return out;},diagnostics(){return {...grid().stats};}};
}
// Tributary cuts / sediment fan at the playable departure coast. Existing shelf, beach,
// islands and pass remain authoritative. Only above-water mainland relief is adjusted.
export function coastDrainage(f,r,d,h,seedPhase){
 if(d<.12||r<-.3||r>52||f< -35||f>79)return h;
 const co=Math.sin(seedPhase),si=Math.cos(seedPhase);
 let incision=0,talus=0;
 for(let i=0;i<3;i++){
  const cp=i===0?12:i===1?36:52,side=i===1?-1:1;
  const t=r*.93,axis=cp+side*(.29*t+1.45*Math.sin(.17*t+.41*i+.4*co)+.62*Math.sin(.43*t+.6*si));
  const x=f-axis,branch=Math.abs(x-side*(3.12+.49*(t-9))+.40*Math.sin(.43*t));
  const w=1.08+.37*sm(9,0,t),main=ga(x/w),tributary=ga(branch/.76)*sm(1,8,t);
  const cut=Math.max(main,.66*tributary)*sm(.12,1.8,d);
  incision=Math.max(incision,cut);talus=Math.max(talus,ga((Math.abs(x)-1.85*w)/.65)*sm(.15,1.2,d)*ga((d-3)/5));
 }
 const edge=sm(-35,-29,f)*sm(79,72,f)*sm(-.3,1.5,r)*sm(52,43,r);
 return h+edge*(-Math.min(280,h*.32)*incision+Math.min(39,h*.03)*talus);
}

// Camera positions (chart km) and subjects, not real-world locations. Heading and
// safety altitude are computed in terrain.js from the same authoritative height.
export function showcaseChart(id,p,q){
 // Follow the existing landmark's tangent axes. The terrain authority then
 // samples the next six kilometres and chooses clearance for the same route.
 if(id==='dunes')return [-4.1,-1.1,5.6,2.4,480];
 if(id==='snowpeaks')return [-6.2,-.9,7.1,1.2,1170];
 if(id==='archipelago')return [-4.5,.1,8.,1.1,870];
 if(id==='alpine'){const f=-2.1;return [f,axis(f,p,q)+.25,8.6,axis(8.6,p,q)+2.45,870];}
 if(id==='fjord'){const f=-9.0;return [f,fjAxis(f,p,q),8,fjAxis(8,p,q),740];}
 if(id==='volcano'){const center=.75+1.3*Math.sin(p);return [4.1,center-2.0,9.45,center,1040];}
 if(id==='canyon'){const f=-4.5;return [f,canyonAxis(f,p,q)+.16,4.5,canyonAxis(4.5,p,q),710];}
 return null;
}
