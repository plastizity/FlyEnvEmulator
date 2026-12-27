// Static inland surfaces are distinct from the wind-driven ocean. Exercise
// the real surface and water queries along the two authored valleys.
import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.min.js';
import {R,terrainFeatureSite,WORLD_SEED,WORLD_LANDMARKS} from '../terrain.js';
import {TERRAIN_SITES} from '../departure.js';
import {SEA_STATES} from '../ocean-waves.js';
import {WorldContext} from '../world-context.js';
const context=new WorldContext();
const findings=[];
for(const [type,kind,field,f0] of [['alpine',6,'lakeCoverage',4.4],['canyon',9,'riverCoverage',0]]){
 const q=terrainFeatureSite(kind);
 const up=new T.Vector3(q.ux,q.uy,q.uz);
 const east=new T.Vector3(q.rx,q.ry,q.rz).normalize(),forward=new T.Vector3(q.fx,q.fy,q.fz).normalize();
 const line=[];
 for(let j=0;j<=128;j++){
  const s=(j-64)/8;
  const p=up.clone().multiplyScalar(R).addScaledVector(forward,f0*1000).addScaledVector(east,s*1000).normalize().multiplyScalar(R+6000);
  const a=context.sampleSurface(p);
  if(a[field]<=.5)continue;
  assert(a.isInlandWater&&!a.isOcean&&a.isWater);
  const first=context.sampleSea(p,0),second=context.sampleSea(p,3600);
  assert(first.valid&&second.valid);
  assert.equal(first.localWaterElevationM,second.localWaterElevationM);
  assert.equal(first.localWaterElevationM,a.collisionElevationM);
  assert.equal(first.verticalVelocityMS,0);
  assert.equal(first.waveParameters,null);
  line.push({s,elevation:a.elevationM,coverage:a[field],state:a.surfaceType});
 }
 assert(line.length>0,type);
 findings.push({type,sectionKm:f0,samples:line.length,middle:line[line.length>>1]});
}
console.log(JSON.stringify({seed:WORLD_SEED,startSites:Object.keys(TERRAIN_SITES).length,regions:WORLD_LANDMARKS.length,seaStates:SEA_STATES.length,findings}));
