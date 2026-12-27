// Fictional, deterministic recreational seascape. Metres; same Y-north ocean
// shoreline as the visible planet. This is not a real bathymetry dataset.
import {Vector3} from './vendor/three.module.min.js';
import {R,landMask,COAST_SPAWN} from './terrain.js';

export function oceanDepth(unit){
 const c=landMask(unit);if(!(c<0))return 0;
 // The shelf grows continuously from zero; cap its deep relief so this small
 // local exploration world remains legible. No artificial step at the shore.
 const shelf=1-Math.exp(37*c),inner=1-Math.exp(145*c);
 const x=unit.x*R,y=unit.y*R,z=unit.z*R;
 const banks=5.8*Math.sin((x*.32+y*.77-z*.54)/144)+3.1*Math.cos((z*.68-x*.74+y*.14)/61)
            +1.55*Math.sin((x*.88+z*.41-y*.22)/24)*Math.cos((y*.8+z*.55)/37);
 return Math.max(0,109*shelf+inner*(6.4+banks));
}
const d2r=Math.PI/180,p=COAST_SPAWN.lat*d2r,l=COAST_SPAWN.lon*d2r;
const home=new Vector3(Math.cos(p)*Math.cos(l),Math.sin(p),-Math.cos(p)*Math.sin(l));
const isSafe=(u)=>Math.abs(u.y)<.94&&oceanDepth(u)>45;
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
