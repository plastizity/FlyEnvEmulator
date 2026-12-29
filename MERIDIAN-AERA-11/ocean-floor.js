// Fictional, deterministic recreational seascape. Metres; same Y-north ocean
// shoreline as the visible planet. This is not a real bathymetry dataset.
import {Vector3} from './vendor/three.module.min.js';
import {R,landMask,COAST_SPAWN} from './terrain.js';

const smooth=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
export function oceanDepth(unit){return sampleOceanFloor(unit,null);}

// One continuous radial surface for hull clearance, camera clamping and
// the rendered patch. The geology is fixed in Earth-centred metres, so
// flying over a chart boundary or changing origin cannot slide a ledge.
export function sampleOceanFloor(unit,out){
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
 const depth=base-bank*relief;
 if(out){
   out.rock=smooth(.04,.89,bench+.17*fissure+.12*grain)*shoal;
   // Shallow photic colonies thin into sponges and fans on deep walls.
   const warm=1-smooth(.45,.75,Math.abs(unit.y));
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
// Find a shallow, traversable shelf beside the open-water berth. First
// find a crossing with a coarse radial search, then walk the ledge for a
// line of sight with clearance above the rock. No global chart changes.
export function findReefDive(berth=findOceanSpawn()){
 const east=new Vector3(berth.z,0,-berth.x).normalize();
 const north=new Vector3().crossVectors(berth,east).normalize(),q=new Vector3(),sample={};
 const candidates=[],p=new Vector3();
 const offset=(dst,o,a,r)=>dst.copy(o).addScaledVector(north,Math.cos(a)*r/R).addScaledVector(east,Math.sin(a)*r/R).normalize();
 for(let k=0;k<16;k++){
  const a=k*Math.PI/8;
  let lo=0;
  for(const hi of [200,500,1000,2000,4000,8000,16000,32000,64000,128000]){
   if(oceanDepth(offset(q,berth,a,hi))>19){lo=hi;continue;}
   let far=hi;
   for(let n=0;n<16;n++){
    const m=.5*(lo+far);
    if(oceanDepth(offset(q,berth,a,m))>19)lo=m;else far=m;
   }
   offset(p,berth,a,lo);
   if(oceanDepth(p)>23)break;
   for(let j=0;j<12;j++){
    const dir=j*Math.PI/6;
    let score=0;
    for(const r of [-8,4,10,17,25,36,54,80]){
     const d=sampleOceanFloor(offset(q,p,dir,r),sample);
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
