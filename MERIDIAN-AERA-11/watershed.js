// Regional drainage. Coordinates f (down valley), s (across valley) are
// orthographic kilometres. All reported heights are metres above mean sea level.
// A fixed channel profile constrains the bedrock barriers before erosion. Off
// the trunk the actual local relief determines runoff paths and contributing area.
import {limit,mix,smooth,drainage,bedStep,trough,ellipse,bankOffset,catchmentWidth,outflowSlope,interpretLandform} from './landform-elements.js';
const sq=x=>x*x;
const {sin,cos,abs,min,max,sqrt}=Math;
export const BASIN_KIND=10;
export const WATER_STARTS=Object.freeze({meltwater:'冰川源流',falls:'山地瀑布',lakes:'高山湖群',braids:'辫状河谷',marsh:'河漫湿地',delta:'三角洲',reef:'环礁潟湖'});

// Pick a real land-to-ocean crossing of the seeded planet. Keep the outflow
// facing open water and the upper catchment inland. No relocation of old sites.
export function findCatchments(T,R,shelf,rng,excluded,count=12){
 const km=R*.001,all=[],p=new T.Vector3(),a=new T.Vector3(),b=new T.Vector3();
 const sample=v=>shelf(v.x,v.y,v.z);
 for(let region=0;region<count;region++){
  const warm=region%3===0,polar=region%3===1;
  let best=0,found=null;
  for(let n=0;n<480;n++){
   const lat=(warm?5+15*rng():polar?48+13*rng():25+17*rng())*(region%2?-1:1)*Math.PI/180;
   const lon=rng()*Math.PI*2;
   const c=Math.cos(lat);p.set(c*cos(lon),sin(lat),-c*sin(lon));
   if(abs(sample(p))>.105)continue;
   const axis=new T.Vector3(-sin(lon),0,-cos(lon));
   const north=new T.Vector3().crossVectors(p,axis);
   const slope=d=>sample(a.copy(p).addScaledVector(d,-.017).normalize())-sample(b.copy(p).addScaledVector(d,.017).normalize());
   const forward=axis.clone().multiplyScalar(slope(axis)).addScaledVector(north,slope(north)).normalize();
   if(sample(a.copy(p).addScaledVector(forward,-.028).normalize())<=0||
      sample(b.copy(p).addScaledVector(forward,.028).normalize())>=0)continue;
   let lo=-.028,hi=.028;
   for(let i=0;i<14;i++){
    const mid=.5*(lo+hi);if(sample(a.copy(p).addScaledVector(forward,mid).normalize())>0)lo=mid;else hi=mid;
   }
   const up=p.clone().addScaledVector(forward,(lo+hi)*.5-49/km).normalize();
   if(excluded.some(e=>up.dot(e)>.996)||all.some(e=>up.dot(e.up)>.996))continue;
   const right=new T.Vector3().crossVectors(forward,up).normalize();
   forward.crossVectors(up,right).normalize();
   const check=f=>sample(a.copy(up).addScaledVector(forward,f/km).normalize());
   const grade=min(check(-143),check(-70),check(0),-check(89),-check(137));
   if(grade<=best)continue;
   best=grade;found={up,forward,right,warm,polar};if(grade>.013)break;
  }
  if(found)all.push(found);
 }
 return all;
}

export function createCatchment(o,noise,cache){
 const {p,q,warm,polar}=o;
 const drop=174+92*(.5+.5*sin(q)),lip=-43+1.45*cos(p),sill=742+92*sin(q);
 const ice=polar?1:0;
 const axis=f=>2.13*sin(.163*f+p)+1.28*sin(.32*f+q)+.68*sin(.67*f+p+sin(f*.21))+
    (1-smooth(21,44,f))*smooth(-27,3,f)*2.04*sin(.26*f-.7*sin(.31*f+q));
 const grade=f=>{
  // Water falls toward the sea. The glacial basin has a level spillway.
  const floodplain=bedStep(f,3,44,13)+bedStep(f,-13,9,46);
  const stairs=bedStep(f,-20.2,-19.55,27)+bedStep(f,-17,-16.75,18);
  return floodplain+stairs+bedStep(f,-25,-6,sill-104)+
   bedStep(f,lip,-37.5,180)+bedStep(f,lip-.035,lip+.095,drop)+
   bedStep(f,-59,lip-.18,470)+bedStep(f,-81,-55,1970);
 };
 function upland(f,d){
  const x=abs(d),ridge=1-abs(.58*sin(.32*f+.21*d+p)+.42*sin(.69*d-.16*f+q));
  return (1-smooth(-26,33,f))*trough(x,1/.18,93+bedStep(f,-53,3,1470))*(.41+.89*ridge*ridge)
    +smooth(2,23,x)*(48+264*(1-smooth(-20,54,f))*(.6+.36*sin(.31*d-.18*f+p)));
 }
 let grid=null;
 const release=()=>{grid=null};
 function prepare(){
  cache.use(o.id,release);
  return grid??=drainage((f,d)=>grade(f)+upland(f,d)-98*Math.exp(-sq((f+31)/3.6)-sq(d/1.78)),axis);
 }
 const reefF=72+2*cos(p),reefS=23+4*sin(q);
 function mouth(f,s){
  const inlet=sin(s*.36+q)+.45*sin(s*1.13+p)+.20*sin(2.37*s-.33*f+q);
  return 42-f+9*Math.exp(-sq(s/12))+1.73*inlet+2.45*sin(s*.11+p);
 }
 // Evaluate on demand, at the same world direction used for collision,
 // material selection and tile normals. Avoid per-vertex graph allocation.
 const evidence={warmth:warm?1:0,cold:ice};
 function sample(f,s,out){
  const center=axis(f),d=s-center,x=abs(d),g=prepare();
  const grain=noise(f*.67,s*.73,p),detail=noise(f*1.76+4,s*2.58,q);
  const coast=mouth(f,s)+.61*grain;
  const flood=smooth(-6,16,f),fan=smooth(22,50,f);
  const mountain=1-smooth(-30,10,f);
  const rainArea=g.flow[max(0,min(128,Math.round(f+80)))];
  const width=catchmentWidth(rainArea,flood,.17*sin(.99*f+p)+.13*grain);
  const braid=smooth(-8,-3,f)*(1-smooth(7,13,f));
  const bend=1.46*sin(.51*f+p)+.61*sin(1.13*f+q);
  let bank=x-width*(1-.24*braid-.5*fan),tributary=0;
  // Tributaries join the trunk at the same water level. Their extra head
  // dies off at the confluence. Split paths rejoin around gravel bars.
  for(let side=-1;side<=1;side+=2){
   const join=side>0?-8:16;
   const t=join-f;
   if(t>0&&t<47){
    const offset=(.62*t+.74*sin(t*.65+p)+.51*sin(t*.34+q))*smooth(0,4,t);
    const b=bankOffset(d,side*offset,.06+bedStep(t,0,46,.22))+smooth(41,47,t)*.18;
    if(b<bank){bank=b;tributary=smallerHead(t);}
   }
   if(braid>0){
    const b=abs(d-side*braid*(1.07+.53*bend+.17*detail))-.16*(.56+braid);
    if(b<bank){bank=b;tributary=0;}
   }
   if(fan>0){
    const bend2=1.8*sin(f*.43+q+side)+.45*sin(f*1.2+p);
    const offset=side*fan*(11.6+bend2);
    bank=min(bank,bankOffset(d,offset,.31+.09*grain),
         bankOffset(d,.51*offset+.51*fan*sin(.95*f+p),.17+.065*grain));
   }
  }
  if(f<-67)bank+=smooth(-67,-75,f)*1.1;
  const cross=bank+.041*detail;
  const channel=1-smooth(-.047,.057,cross);
  
  const lakeDist=min(ellipse(f+31.8,s-axis(-31.8)-.24*sin(f+p),5.15,2.8),
     ellipse(f+29,s-axis(-31.8)-3.31,3.53,1.36),
     ellipse(f+34.2,s-axis(-31.8)+4.4,2.2,1.04))+.086*grain+.033*detail;
  const lake=1-smooth(.92,1.045,lakeDist);
  const slope=outflowSlope(grade,f);
  const fall=abs(f-lip)<.26?1-smooth(.08,.26,abs(f-lip)):0;
  const hill=upland(f,d),base=grade(f);
  const shoulder=max(0,cross);
  const alpine=smooth(-22,-47,f);
  const steep=smooth(.06,4.8,shoulder)*(1-smooth(-16,21,f));
  const rock=abs(noise(.21*f+7,.27*s,p))+.36*abs(noise(.62*f,.85*s,q));
  const high=hill+steep*(.95-rock)*(214+970*alpine)+(.38+grain)*35*mountain+detail*8*mountain;
  const dredge=g.lookup(f,s)*smooth(1,4,shoulder);
  const gravel=braid*(1-smooth(.035,1.2,shoulder));
  const bar=gravel*(1-channel);
  const flats=smooth(-5,13,f)*(1-smooth(6,15,x*(1-fan)))*(1-smooth(47,58,f));
  const swale=.49+.29*sin(.93*f+1.38*s+p)+.22*sin(s*2.9-f*.67+q)+.36*grain+.18*detail;
  const floodHeight=.42+3.7*limit(swale)+.7*max(0,shoulder-2);
  const valley=mix(max(.12,high-dredge),floodHeight,flats);
  const rim=1-smooth(1,1.36,lakeDist);
  const waterBase=base+tributary*(1-rim);
  let h=waterBase+mix(0,5+valley,smooth(-.01,mix(.32,2.35,mountain),shoulder));
  h=mix(h,base+floodHeight*smooth(.0,.62,shoulder),flats);
  h=mix(h,sill+max(0,lakeDist-1)*55,rim);
  // Protect the spill and river beds from bank noise.
  h=mix(h,waterBase,channel);
  // Irregular low spurs confine the floodplain. Channels always interrupt
  // a spur, including distributaries that cross a former headland.
  const sideA=smooth(3.7,7.6,abs(d)+1.06*sin(f*.64+q)+.54*grain);
  const headland=sideA*smooth(1.5,8,f)*(1-smooth(28,43,f))*
    smooth(.13,2.4,shoulder)*smooth(1,4,coast);
  const ridgeLine=1-abs(.49*sin(.53*f+.63*s+p)+.34*sin(.42*s-.29*f+q)+.17*grain);
  if(headland>0)h+=headland*(67+472*ridgeLine**2+63*detail);
  const marsh=flats*(1-smooth(.02,.21,headland))*(1-smooth(1.1,3.75,h-base))*(1-smooth(.21,.93,swale));
  const intertidal=smooth(31,41,f)*(1-smooth(.8,4.3,abs(coast)));
  // Smooth the upstream step into the valley walls away from the spill.
  // Its full height belongs only on the channel and its immediate shoulders.
  const transition=smooth(.03,.68,shoulder);
  if(transition>0&&abs(f-lip)<3.3){
   const ramp=bedStep(f,lip-1.9,lip+1.96,drop);
   const sharp=bedStep(f,lip-.035,lip+.095,drop);
   h+=transition*(ramp-sharp);
  }
  let basin=coast;
  const channels=smooth(34,44,f);
  if(channels>0)basin=mix(coast,min(coast,cross*3.2),channels);
  
  const plume=smooth(31,48,f)*(1-smooth(48,68,f))*(1-smooth(3,17,abs(d+2.7*sin(.24*f)+grain)));
  let reef=0,lagoon=0;
  if(warm&&f>55){
   const a=(f-reefF)/6.1,b=(s-reefS)/8.4,r=sqrt(a*a+b*b);
   const edge=abs(r-1+.072*sin(4*b+q)+.068*grain+.047*detail);
   const pass=smooth(.06,.27,abs(b-.38))+(a>0?1:0);
   reef=(1-smooth(.04,.24,edge))*min(1,pass);
   lagoon=1-smooth(.76,1.14,r+.08*grain);
   if(r<1.58){
    // Submerged rim and open passes. Only the highest crests form cays.
    const cay=reef*(.73+.31*sin(8*a+3*b+p)+.21*detail);
    basin=max(basin,-1.85+1.36*lagoon+1.15*reef+.94*cay);
    if(basin>0)h=2.5+9*cay;
    // A remnant of the original island on the windward reef rim.
    const remnant=1-ellipse(f-reefF+5.53+.25*grain,s-reefS+3.1,1.67,2.53)+.105*detail;
    if(remnant>-.29){
     basin=max(basin,remnant*.94);
     if(remnant>0)h=max(h,remnant**1.61*(436+63*grain+54*detail));
    }
   }
  }
  const land=smooth(0,1.74,coast);
  if(f>31&&f<56)h=mix(max(0,.46*coast+.55*swale),h,land);
  evidence.snowStock=smooth(2080,3120,h)*(1-smooth(1.18,3.5,x));
  evidence.slope=slope;evidence.scarp=fall;evidence.depression=lake;
  evidence.channel=channel;evidence.saturation=marsh;evidence.tidalReach=intertidal;
  interpretLandform(evidence,out);
  out.c=.006*max(-35,min(31,basin));out.h=max(0,h);
  out.reef=reef;out.lagoon=lagoon;out.plume=plume;out.bar=bar;
  out.rate=out.river*(.16+.064*mountain)+.76*max(out.rapid,out.falls);
  out.bank=(1-smooth(.01,.48,max(0,min(cross,(lakeDist-1)*2.8))))*(1-out.river)*(1-lake)*(1-out.tidal);
  out.rock=limit(rock*.76);out.grain=grain;out.warm=warm;
  return out;
 }
 function smallerHead(t){return (.042*t*t+.7*t)*smooth(0,4,t);}
 function route(name){
  switch(name){
   case 'meltwater':return [-67,axis(-67)+.74,-55,axis(-55)];
   case 'falls':return [lip+3.2,axis(lip)+.84,lip-.3,axis(lip)];
   case 'lakes':return [-24,axis(-31)+.5,-34,axis(-32)];
   case 'braids':return [-3.5,axis(-3)-1.1,6,axis(6)];
   case 'marsh':return [15,axis(15)+2.2,23,axis(23)];
   case 'delta':return [28,axis(28)+3.4,44,axis(44)];
   case 'reef':return [reefF-6.45,reefS-.38,reefF+1,reefS+1];
  }
 }
 return {axis,grade,lip,drop,sill,reefF,reefS,sample,route,report:()=>({...prepare().report})};
}
