// Measure the bed at the resolution used by MarineDisplay. Check the
// actual habitat and height field independently of the scatter and shader.
import assert from 'node:assert/strict';
import {Vector3} from '../vendor/three.module.min.js';
import {R,WORLD_SEED,landMask} from '../terrain.js';
import {findOceanSpawn,findReefDive,sampleOceanFloor,oceanDepth} from '../ocean-floor.js';

const berth=findOceanSpawn(),{unit,heading}=findReefDive(berth);
assert(landMask(berth)<0&&oceanDepth(berth)>45);
if(WORLD_SEED===893){
 // Historical starting point and open-water option, before this refinement.
 const original=new Vector3(.8197910730310559,.5125546578488382,-.25540226955931744);
 assert(unit.distanceTo(original)*R<1);
 assert.equal(heading,90);
 assert(Math.abs(oceanDepth(berth)-59.1841259)<.001);
}
const east=new Vector3(unit.z,0,-unit.x).normalize(),south=east.clone().cross(unit);
const q=new Vector3(),habitat={},step=2.5,n=97,half=(n-1)/2;
const at=(x,z)=>q.copy(unit).addScaledVector(east,(x-half)*step/R)
 .addScaledVector(south,(z-half)*step/R).normalize();
const depth=new Float64Array(n*n),rock=new Float64Array(n*n);
for(let z=0;z<n;z++)for(let x=0;x<n;x++){
 const i=x+z*n,d=sampleOceanFloor(at(x,z),habitat);
 assert.equal(d,oceanDepth(q));
 assert(d>0&&habitat.reef>=0&&habitat.reef<=habitat.rock&&habitat.rock<=1);
 depth[i]=d;rock[i]=habitat.rock;
}

const error=[];
let sand=0,stone=0,sandRough=0,stoneRough=0,heads=0,channels=0;
for(let z=0;z<n-1;z++)for(let x=0;x<n-1;x++){
 const k=x+n*z,d=depth[k],ends=depth[k+1]+depth[k+n];
 // The shared diagonal midpoint and the centroid of each triangle.
 error.push(Math.abs(ends/2-oceanDepth(at(x+.5,z+.5))),
  Math.abs((d+ends)/3-oceanDepth(at(x+1/3,z+1/3))),
  Math.abs((depth[k+1+n]+ends)/3-oceanDepth(at(x+2/3,z+2/3))));
 if(!x||!z)continue;
 // Deviation from four neighbours cancels a planar slope. Deposited
 // sand should be smoother than rock, including on sloping aprons.
 const relief=Math.abs(d-(ends+depth[k-1]+depth[k-n])/4);
 if(rock[k]<.1){sand++;sandRough+=relief;}
 if(rock[k]>.7){stone++;stoneRough+=relief;}
 if(x<6||z<6||x>=n-6||z>=n-6)continue;
 // Count raised rocky samples clearing a ring of eight points 5–7 m
 // away. This distinguishes compact heads from a long, unbroken ridge.
 if(rock[k]>.4){
  let cap=true;
  for(const dir of [1,n,n+1,n-1])if(Math.min(depth[k-2*dir],depth[k+2*dir])<d+.25)cap=false;
  if(cap)heads++;
 }
 // Count cross sections, not individual channels. A sandy centre must
 // be flanked by two rocky shoulders, 15–25 m apart, both ≥1.5 m higher.
 if(rock[k]<.4)for(const dir of [1,n])for(let r=3;r<=5;r++){
  const a=k-r*dir,b=k+r*dir;
  if(rock[a]>.62&&rock[b]>.62&&Math.max(depth[a],depth[b])<=d-1.5){
   channels++;break;
  }
 }
}
error.sort((a,b)=>a-b);
const p95=error[Math.floor(error.length*.95)];
assert(p95<.60&&error.at(-1)<2.15,'terrain exceeds bed approximation budget');
assert(sand>500&&stone>500&&sandRough/sand<.62*stoneRough/stone,'smooth sand aprons');
assert(heads>60&&channels>250,'resolved heads and sand channels');

// A fine transect crosses the irregular channel and head boundaries.
// A discontinuity hidden between mesh vertices would still affect physics.
let last=sampleOceanFloor(at(0,half),habitat),hard=habitat.rock;
for(let i=1;i<=9600;i++){
 const d=sampleOceanFloor(at(i/100,half),habitat);
 assert(Math.abs(d-last)<.12&&Math.abs(habitat.rock-hard)<.05,'discontinuous shelf');
 last=d;hard=habitat.rock;
}
const m=x=>Number(x.toFixed(3));
console.log('PASS reef relief',WORLD_SEED,{heads,channels,sand:m(sandRough/sand),
 stone:m(stoneRough/stone),p95:m(p95),max:m(error.at(-1))});
