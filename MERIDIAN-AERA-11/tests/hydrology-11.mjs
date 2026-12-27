import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.min.js';
import {WORLD_SEED,R,overviewColor,terrainCacheStats,riverBasins,terrainFeatureSite,terrainShowcaseSpawn,sampleSurfaceFeatures,elevation,landMask,geomorphologyInfo} from '../terrain.js';
import {TERRAIN_SITES} from '../departure.js';
import {interpretLandform} from '../landform-elements.js';
import {seasonalFlow} from '../basin-weather.js';

function point(o,f,s){
 const k=R/1000;
 return new T.Vector3(o.ux,o.uy,o.uz).multiplyScalar(Math.sqrt(1-(f*f+s*s)/(k*k)))
  .addScaledVector(new T.Vector3(o.fx,o.fy,o.fz),f/(k*k)).addScaledVector(new T.Vector3(o.rx,o.ry,o.rz),s/(k*k));
}
for(const o of riverBasins)overviewColor(point(o,0,0));
const stats=terrainCacheStats();
assert.deepEqual(stats.basins.resident,[]);assert.deepEqual(stats.erosion.resident,[]);
assert.equal(riverBasins.length,12);
const old=riverBasins[0].basin.sample(-30,.3,{});
const totals={grids:0,cells:0,uphillLinks:0,filled:0,channelSamples:0};
const {WorldContext}=await import('../world-context.js');
const world=new WorldContext();
for(const o of riverBasins){
 const b=o.basin,r=b.report();
 assert.equal(r.cells,129*81);assert.equal(r.drainedKm2,r.cells);
 totals.grids++;totals.cells+=r.cells;totals.uphillLinks+=r.uphillLinks;totals.filled+=r.filledCells;
 assert.equal(r.uphillLinks,0);
 let prior=Infinity;let sea=false;
 for(let k=-680;k<=545;k++){
  const f=k/10,p=point(o,f,b.axis(f)),h=elevation(p);
  assert(h<=prior+.05,'channel rose by '+(h-prior)+' at '+o.id+' / '+f);
  prior=h;totals.channelSamples++;
  if(landMask(p)<=0)sea=true;
 }
 assert(sea);assert.equal(prior,0);
 const lip=point(o,b.lip,b.axis(b.lip));
 const a=world.sampleSurface(lip.clone().multiplyScalar(R+200));
 assert(a.waterfall>.95&&a.isInlandWater);
 assert(world.sampleSea(lip.clone().multiplyScalar(R+400),500).currentSpeedMS>0);
 const lake=point(o,-31.8,b.axis(-31.8));assert(sampleSurfaceFeatures(lake).lakeCoverage>.98);
 assert(Math.abs(elevation(lake)-b.sill)<.01);
 if(o.warm){
  assert(sampleSurfaceFeatures(point(o,b.reefF,b.reefS)).lagoon>.99);
  assert(landMask(point(o,b.reefF,b.reefS))<0);
 }
}
assert.deepEqual(old,riverBasins[0].basin.sample(-30,.3,{}));
for(const key of ['alpine','fjord','volcano','canyon'])geomorphologyInfo(key,true);
for(const r of Object.values(terrainCacheStats())){
 assert(r.evictions>=1);assert(r.resident.length<=r.limit);
}
const o=terrainFeatureSite(0),center=point(o,27,21);
assert.equal(elevation(center),53);
const water=world.sampleSea(center.clone().multiplyScalar(R+100),1);
assert(water.valid&&water.localWaterElevationM===53&&water.surface.saltCoverage>.95);
let rim=0,pan=0,salt=0;
for(let i=0;i<180;i++){
 const a=Math.PI*2*i/180;
 for(let r=0;r<=2;r+=.05){
  const p=point(o,27+r*5.56*Math.cos(a),21+r*2.71*Math.sin(a));
  const h=elevation(p),f=sampleSurfaceFeatures(p);
  if(f.lakeCoverage>.55){assert(Math.abs(h-53)<.01);pan++;}
  if(f.saltCoverage>.75&&f.lakeCoverage<.05)salt++;
  if(r>1.88&&h>53)rim++;
 }
}
assert(salt>0&&pan>0&&rim>=180);
const west=riverBasins.find(b=>b.warm),fields={wet:0,tide:0,reeds:0,mangrove:0,plume:0,reef:0};
for(let f=9;f<83;f+=.38)for(let s=-17;s<34;s+=.31){
 const a=sampleSurfaceFeatures(point(west,f,s));
 for(const [k,v] of Object.entries({wet:a.wetlandCoverage,tide:a.tidalFlat,reeds:a.reeds,mangrove:a.mangrove,plume:a.sediment,reef:a.reefCoverage}))if(v>.44)fields[k]++;
}
for(const n of Object.values(fields))assert(n>0);
const dry=seasonalFlow(0,0,0,0,0,1),rain=seasonalFlow(0,0,25,21,0,1);
assert(rain.pulse>dry.pulse&&rain.pools>dry.pools);
assert(seasonalFlow(5400,0,0,21,0,1).receding>0);
assert(seasonalFlow(10701,0,0,0,0,1).tide>dry.tide);
const e={depression:1,closed:1,aridity:.97,supply:0};
assert.equal(interpretLandform(e).saltCrust,1);
assert.equal(interpretLandform({...e,supply:1}).lake,1);
assert.equal(interpretLandform({...e,closed:0}).salt,0);
assert.equal(interpretLandform({saturation:1,slope:.5}).wet,0);
assert.equal(interpretLandform({saturation:1,slope:.005}).wet,1);
for(const id of Object.keys(TERRAIN_SITES)){
 const p=terrainShowcaseSpawn(id);
 assert.equal(p.altitudeMSL,p.peakM+100);assert(p.peakM>=p.groundM-.001);
}
console.log(JSON.stringify({seed:WORLD_SEED,totals,fields,salt,pan,rim,cache:terrainCacheStats()}));
