// Fictional, deterministic recreational seascape. Metres; same Y-north ocean
// shoreline as the visible planet. This is not a real bathymetry dataset.
import {Vector3} from './vendor/three.module.min.js';
import {R,landMask,COAST_SPAWN} from './terrain.js';
import {createSeaEnvironment,sampleSeaHistory} from './ocean-waves.js';

const smooth=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
export function oceanDepth(unit){return shelfDepth(unit,null,true);}
export function sampleOceanFloor(unit,out){return shelfDepth(unit,out,true);}

// Integer variation for one channel or one patch reef. Each feature
// vanishes smoothly at its cell boundary before the key can change.
function reefKey(h){
 h=Math.imul(h^(h>>>16),0x7feb352d);
 h=Math.imul(h^(h>>>15),0x846ca68b);
 return h^(h>>>16);
}

// One continuous radial surface for hull clearance, camera clamping and
// the rendered patch. The geology is fixed in Earth-centred metres, so
// flying over a chart boundary or changing origin cannot slide a ledge.
function shelfDepth(unit,out,detail){
 const c=landMask(unit);
 if(!(c<0)){if(out)out.rock=out.reef=0;return 0;}
 // The shelf grows continuously from zero; cap its deep relief so this small
 // local exploration world remains legible. No artificial step at the shore.
 const shelf=1-Math.exp(37*c),inner=1-Math.exp(145*c);
 const x=unit.x*R,y=unit.y*R,z=unit.z*R;
 const banks=5.8*Math.sin((x*.32+y*.77-z*.54)/144)+3.1*Math.cos((z*.68-x*.74+y*.14)/61)
            +1.55*Math.sin((x*.88+z*.41-y*.22)/24)*Math.cos((y*.8+z*.55)/37);
 const base=Math.max(0,109*shelf+inner*(6.4+banks));
 // Dissolved limestone ridges alternate with sand channels and shelves.
 // Attenuate inside the surf zone so the beach and waterline stay fixed.
 if(base<=4){if(out)out.rock=out.reef=0;return base;}
 const a=.59*x-.72*y+.37*z,b=.42*x+.67*y+.61*z;
 const warp=Math.sin(.052*b+.54*Math.sin(.024*a));
 const ridge=.56*Math.sin(a*.082+1.23*warp)+.33*Math.cos(b*.138-.14*a)
     +.19*Math.sin(.25*a+.127*b+warp)+.11*Math.sin(.27*b+.14*a+1.7*warp);
 const bench=smooth(-.24,.56,ridge);
 const fissure=Math.sin(a*.35+.191*b+1.65*warp);
 const grain=Math.sin(.53*b+.31*a)*Math.cos(.34*a-.17*b);
 const shoal=smooth(4,21,base),bank=shoal*(1-.36*smooth(68,121,base));
 const relief=8.1*bench+1.55*ridge+.68*fissure+.33*grain-2.4;
 let depth=base-bank*relief;
 let rock=out?smooth(.04,.89,bench+.17*fissure+.12*grain)*shoal:0;
 const warm=1-smooth(.45,.75,Math.abs(unit.y));
 if(detail&&warm>0&&depth>5&&depth<42){
   // Fade where projecting onto the two geological axes would stretch a
   // small head into a streak. Area is the projected cross product.
   const area=Math.abs(.6871*unit.x+.2045*unit.y-.6977*unit.z);
   const zone=warm*smooth(5,14,depth)*(1-smooth(29,42,depth))*smooth(.09,.53,area);
   // Sand channels cut across a bench, leaving fingers down its face.
   // Shape reference: https://floridakeys.noaa.gov/corals/coralreefs.html#formations
   // Vary each channel's width and course. Its bank must close inside
   // the lane (maximum half-width .432, minimum space to edge .434).
   const bend=Math.sin(.059*a-.024*b+.8*warp);
   const lane=(b+2.76*bend+3.15*warp+.09*a)/21.5;
   const i=Math.floor(lane),key=reefKey(i);
   const t=Math.abs(lane-i-.5-.066*((key&255)/127.5-1));
   const w=.19+.088*((key>>>8)&255)/255+.044*fissure;
   const channel=1-smooth(w-.136,w+.11,t);
   const bankFace=smooth(-.72,-.03,ridge);
   const edge=smooth(-.34,.34,ridge);
   const cut=channel*edge;
   const spur=(1-channel)*bankFace;
   // Detached heads have rounded shoulders on a skewed, jittered grid.
   // A 6 m radius spans several of the rendered bed's 2.5 m triangles.
   const u=(a+.27*b)/17.5,v=(b-.31*a)/18.5;
   const j=Math.floor(u),k=Math.floor(v);
   const h=reefKey(Math.imul(j,0x9e3779b1)^k);
   const dx=u-j-.37-.26*(h&255)/255,dz=v-k-.37-.26*((h>>>8)&255)/255;
   const dome=Math.max(0,1-8*(dx*dx+dz*dz));
   const head=dome*dome*Math.max(0,1.4*(h>>>16)/65535-.4);
   // Deposited sand buries fissures and fine grain at the foot of a
   // spur. Carry the same channel and outcrop shapes into the habitat.
   const sand=(1-bench)*(1-.73*spur);
   const change=spur*(1.2-.97*bench)-cut*(2.78+.68*bend)+1.53*head
                -sand*(.47*fissure+.25*grain);
   // Scalloped notches below the lip, loose talus just below the
   // notch. Follow the geological contours so relief stays continuous
   // and sand in adjoining grooves does not grow a checkerboard of humps.
   const lobes=.5+.5*Math.sin(.31*b-.116*a+1.72*bend+.58*grain);
   const lip=smooth(-.32,.34,ridge)*(1-smooth(.35,.74,ridge));
   const undercut=lip*(.17+.76*lobes)*(.4+.60*spur);
   const apron=smooth(-.71,-.32,ridge)*(1-smooth(-.32,.17,ridge))*(1-.89*channel);
   const detritus=apron*(.19+.18*grain+.32*lobes);
   depth-=zone*(change+detritus-undercut+.46*head*spur+.21*spur*fissure);
   if(out){
    const hard=rock*(1-.96*cut);
    rock+=zone*(smooth(.08,.86,hard+(1-hard)*(.53*spur+head+.28*undercut+.34*detritus))-rock);
   }
 }
 // Incised outer shelf. Broader than the shallow spurs, with smooth
 // sediment-filled axes and stepped rock shoulders on the channel walls.
 // Support fades before the shelf break can change a shallow-water spawn.
 if(detail&&depth>62){
   const weight=smooth(62,87,depth);
   const cross=Math.sin(.033*a-.012*b+.89*Math.sin(.043*b+.26*warp)+.18*warp);
   const lateral=Math.abs(cross+.061*grain);
   const channel=1-smooth(.03,.42,lateral);
   const ledge=smooth(.25,.54,lateral)*(1-smooth(.68,.97,lateral));
   const ramp=.54+.46*Math.sin(.038*b+.021*a+warp);
   depth+=weight*(channel*(4.9+2.75*ramp)-ledge*(2.05+1.52*ramp)
                  -.46*ledge*grain+.78*channel*bank*relief);
   if(out)rock+=(smooth(.06,.92,rock+.55*ledge)*(1-.88*channel)-rock)*weight;
 }
 if(out){
   out.rock=rock;
   // Shallow photic colonies thin into sponges and fans on deep walls.
   out.reef=warm*smooth(3,11,depth)*(1-smooth(27,69,depth))*out.rock;
 }
 return depth;
}
// A conservative keep-out envelope for small outcrops and sessile life.
// Its height is independent of the active camera, scatter budget and LOD.
// Retain the true rock depth for bathymetry, waves and the depth gauge.
export function reefClearDepth(depth){
 return depth-2.15*smooth(1.8,6.5,depth);
}
export function diveCameraDepth(unit){return reefClearDepth(oceanDepth(unit));}

const d2r=Math.PI/180,p=COAST_SPAWN.lat*d2r,l=COAST_SPAWN.lon*d2r;
const home=new Vector3(Math.cos(p)*Math.cos(l),Math.sin(p),-Math.cos(p)*Math.sin(l));
const isSafe=(u)=>Math.abs(u.y)<.94&&oceanDepth(u)>45;
// Rank crossings on the underlying shelf so small features don't move
// the entire chart. Validate launch and travel on the detailed bed.
export function findReefDive(berth=findOceanSpawn()){
 const east=new Vector3(berth.z,0,-berth.x).normalize();
 const north=new Vector3().crossVectors(berth,east).normalize(),q=new Vector3(),sample={};
 const candidates=[],p=new Vector3();
 const offset=(dst,o,a,r)=>dst.copy(o).addScaledVector(north,Math.cos(a)*r/R).addScaledVector(east,Math.sin(a)*r/R).normalize();
 for(let k=0;k<16;k++){
  const a=k*Math.PI/8;
  let lo=0;
  for(const hi of [200,500,1000,2000,4000,8000,16000,32000,64000,128000]){
   if(shelfDepth(offset(q,berth,a,hi))>19){lo=hi;continue;}
   let far=hi;
   for(let n=0;n<16;n++){
    const m=.5*(lo+far);
    if(shelfDepth(offset(q,berth,a,m))>19)lo=m;else far=m;
   }
   offset(p,berth,a,lo);
   if(shelfDepth(p)>23)break;
   for(let j=0;j<12;j++){
    const dir=j*Math.PI/6;
    let score=0;
    for(const r of [-8,4,10,17,25,36,54,80]){
     const d=shelfDepth(offset(q,p,dir,r),sample);
     if(d<15.4){score=-Infinity;break;}
     score+=sample.reef*(r<37?1:.45)-.058*Math.abs(d-18);
    }
    if(Number.isFinite(score))candidates.push({unit:p.clone(),heading:j*30,score});
   }
   break;
  }
 }
 // Scenic samples miss narrow ledges. Validate in score order so only
 // promising routes pay for the dense check. Rebuild the compass frame
 // at the dive itself, as the helm does after travelling from the berth.
 const ahead=new Vector3(),beam=new Vector3();
 candidates.sort((a,b)=>b.score-a.score);
 candidate:for(const {unit,heading} of candidates){
  const launch=sampleOceanFloor(unit,sample);
  if(launch<18||launch>23||sample.reef<=0)continue;
  east.set(unit.z,0,-unit.x).normalize();
  north.crossVectors(unit,east).normalize();
  ahead.copy(north).multiplyScalar(Math.cos(heading*d2r)).addScaledVector(east,Math.sin(heading*d2r));
  beam.crossVectors(ahead,unit).normalize();
  // Cover the first minute at four knots plus bow and stern. Check the
  // centre and both edges of the 3.25 m beam at metre intervals. Allow
  // 30 cm beyond the 12 m dive datum and 1.55 m hull clearance.
  for(let r=-3;r<=127;r++){
   p.copy(unit).addScaledVector(ahead,r/R);
   for(let side=-1;side<=1;side++){
    q.copy(p).addScaledVector(beam,side*1.625/R).normalize();
    if(reefClearDepth(oceanDepth(q))<12+1.55+.30)continue candidate;
   }
  }
  return {unit,heading};
 }
 return {unit:berth.clone(),heading:COAST_SPAWN.heading};
}

// An optional departure on the moving coastal front. Search only on
// entry, never steer the craft or force a storm to follow the camera.
// The front option sails towards rain from a navigable break in the squall.
export function findSeaFront(weather,time=0,core=false){
 const centre=weather.frontDirection(1,time),east=new Vector3(centre.z,0,-centre.x).normalize();
 const north=new Vector3().crossVectors(centre,east),p=new Vector3(),env=createSeaEnvironment();
 let unit=null,score=Infinity;
 if(!core){
  for(const radius of [6100,8100,4700,9800]){
   for(let i=0;i<16;i++){
    const a=i*Math.PI/8;
    p.copy(centre).addScaledVector(east,Math.sin(a)*radius/R).addScaledVector(north,Math.cos(a)*radius/R).normalize();
    if(!isSafe(p))continue;
    sampleSeaHistory(weather,true,p,time,env);
    // Prefer the edge of a rain band, with enough wind to build a sea.
    const cost=Math.abs(env.rainRate-10)/28+Math.abs(env.strength-.68)+.11*Math.max(0,11-env.windSpeed);
    if(cost<score){score=cost;unit=p.clone();}
   }
  }
 }
 unit??=findOceanSpawn(centre);
 if(centre.distanceToSquared(unit)<1e-14)return {unit,heading:COAST_SPAWN.heading};
 east.set(unit.z,0,-unit.x).normalize();north.crossVectors(unit,east);
 return {unit,heading:(360+Math.atan2(centre.dot(east),centre.dot(north))/d2r)%360};
}

// Sample the swept beam from the stern to a 24-second departure and two
// gentle turns. The bed is a height field, so a clear column also leaves
// room to surface. This is a spawn survey, not a navigation guarantee.
export function departureClear(unit,heading,profile,waveHeight=0,depth=oceanDepth){
 const sub=profile.kind==='submersible';
 const required=profile.clearance+Math.max(0,-profile.spawnAltitude)+
  (sub?.30:Math.max(.6,Math.min(5,waveHeight)));
 const half=profile.span*.5,end=profile.length*.5;
 const span=Math.max(28,profile.cruiseKts*(1852/3600)*24);
 const angle=heading*d2r,east=new Vector3(unit.z,0,-unit.x).normalize();
 const front=new Vector3().crossVectors(unit,east).multiplyScalar(Math.cos(angle)).addScaledVector(east,Math.sin(angle));
 const right=new Vector3().crossVectors(front,unit),point=new Vector3();
 function clear(x,z){
  point.copy(unit).addScaledVector(front,x/R).addScaledVector(right,z/R).normalize();
  const d=depth(point);
  return Number.isFinite(d)&&(sub?reefClearDepth(d):d)>=required;
 }
 const step=sub?2:Math.max(4,Math.min(12,profile.length*.35));
 const n=Math.ceil((span+2*end)/step);
 for(let i=0;i<=n;i++){
  const along=-end+i*(span+2*end)/n;
  const t=Math.max(0,along-end),drift=.12*t*t/span;
  if(!clear(along,0)||!clear(along,-half)||!clear(along,half))return false;
  if(drift>.5&&(!clear(along,half+drift)||!clear(along,-half-drift)))return false;
 }
 return true;
}

export function chooseMarineStart(preferred,heading,profile,weather,time,berth){
 const sub=profile.kind==='submersible',env=!sub&&weather?createSeaEnvironment():null;
 function tryHeading(unit){
  if(env)sampleSeaHistory(weather,true,unit,time,env);
  if(oceanDepth(unit)<profile.clearance+Math.max(0,-profile.spawnAltitude))return null;
  for(const offset of [0,30,-30,60,-60,90,-90,120,-120,150,-150,180]){
   const h=(heading+offset+360)%360;
   if(departureClear(unit,h,profile,env?.maxHeight??0))return {unit,heading:h};
  }
  return null;
 }
 const local=tryHeading(preferred);
 if(local)return local;
 const safe=berth??findOceanSpawn(preferred);
 if(safe!==preferred){
  const alternative=tryHeading(safe);
  if(alternative)return alternative;
 }
 // Only a confined bay pays for an additional offshore search.
 const east=new Vector3(safe.z,0,-safe.x).normalize();
 const north=new Vector3().crossVectors(safe,east),p=new Vector3();
 for(const metres of [600,2400,9600])for(let i=0;i<8;i++){
  const a=i*Math.PI/4;
  p.copy(safe).addScaledVector(east,Math.cos(a)*metres/R).addScaledVector(north,Math.sin(a)*metres/R).normalize();
  if(!isSafe(p))continue;
  const result=tryHeading(p);
  if(result)return result;
 }
 return {unit:safe,heading:COAST_SPAWN.heading};
}

export function findOceanSpawn(preferred=home){
 const v=new Vector3(preferred?.x,preferred?.y,preferred?.z);
 if(!Number.isFinite(v.lengthSq())||v.lengthSq()<.000001)v.copy(home);
 v.normalize();
 if(isSafe(v))return v;
 const east=new Vector3().crossVectors(new Vector3(0,1,0),v);
 if(east.lengthSq()<1e-10)east.set(0,0,1);east.normalize();
 const north=new Vector3().crossVectors(v,east).normalize(),q=new Vector3();
 // Nearest adequate sample in this finite polar search; fallback to a known
 // open-water coastal patch instead of accidentally spawning on a continent.
 for(const r of [400,900,1800,3600,6000,11000,18000,30000,60000,120000,300000]){
  for(let i=0;i<16;i++){const a=i*Math.PI/8;
   q.copy(v).addScaledVector(east,Math.cos(a)*r/R).addScaledVector(north,Math.sin(a)*r/R).normalize();if(isSafe(q))return q;
  }
 }
 if(v.distanceToSquared(home)>1.e-10)return findOceanSpawn(home);
 // Independently classified equatorial fallback for a future terrain seed.
 for(let i=0;i<320;i++){const y=1-(i+.5)/160,r=Math.sqrt(1-y*y),a=i*2.3999632297;
  q.set(r*Math.cos(a),y,r*Math.sin(a));if(isSafe(q))return q;}
 throw new Error('No safe open water on this procedural world');
}
