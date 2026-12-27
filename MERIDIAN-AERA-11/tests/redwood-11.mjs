// Sample the actual departure, its native terrain and both density grids.
import assert from 'node:assert/strict';
import {Vector3} from '../vendor/three.module.min.js';
import {terrainShowcaseSpawn,R,WORLD_SEED} from '../terrain.js';
import {patch,N} from '../terra-mesh.js';
import {scatterTrees} from '../forest-display.js';
import {REDWOOD} from '../vegetation-atlas.js';
const spawn=terrainShowcaseSpawn('redwood');
assert.deepEqual(spawn,terrainShowcaseSpawn('redwood'));
assert.equal(spawn.altitudeMSL,spawn.peakM+100);
const lat=spawn.lat*Math.PI/180,lon=spawn.lon*Math.PI/180;
const up=new Vector3(Math.cos(lat)*Math.cos(lon),Math.sin(lat),-Math.cos(lat)*Math.sin(lon));
const {x,y,z}=up,max=Math.max(Math.abs(x),Math.abs(y),Math.abs(z));
const face=max===Math.abs(x)?(x>0?0:1):max===Math.abs(y)?(y>0?2:3):z>0?4:5;
const u=face<2?-z/x:face<4?x/max:x/z,v=face===2||face===3?-z/y:y/max;
function trees(q,coarse){
 const list=[],data=scatterTrees(q,N,coarse);
 if(data)for(let j=0;j<data.length;j+=10){
  if(data[j+7]!==REDWOOD)continue;
  assert(data[j+6]>=48&&data[j+6]<=94);
  assert(data[j+9]>=.21&&data[j+9]<.285);
  const root=q.center.clone().add(new Vector3().fromArray(data,j));
  assert(root.length()-R>31);
  list.push(data.slice(j,j+10));
 }
 return list.sort((a,b)=>a[8]-b[8]);
}
let count=0,maxHeight=0;
for(let row=-2;row<=2;row++)for(let col=-2;col<=2;col++){
 const q=patch(face,16,Math.floor((1+u)*32768)+col,Math.floor((1+v)*32768)+row);
 try{
  const full=trees(q,false),mobile=trees(q,true);
  assert.deepEqual(full,mobile,'old growth shifted when the scatter grid refined');
  count+=full.length;
  for(const tree of full)maxHeight=Math.max(maxHeight,tree[6]);
 }finally{q.g.dispose();}
}
assert(count>0,'no grove at redwood start for seed '+WORLD_SEED);
assert(maxHeight>60);
console.log(JSON.stringify({seed:WORLD_SEED,trees:count,maximumM:maxHeight,aglM:spawn.agl}));
