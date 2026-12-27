// Production regional mountain to cloud clearance. Two game terrain seeds,
// same weather and real coastal front. The prior base/top are reconstructed by
// removing the separately recorded final optical MSL offset (not a physics test).
import assert from 'node:assert/strict';import fs from 'node:fs';import path from 'node:path';
import {spawnSync} from 'node:child_process';import {pathToFileURL,fileURLToPath} from 'node:url';
const [rootArg,output,caseSeed]=process.argv.slice(2),root=path.resolve(rootArg),imp=n=>import(pathToFileURL(path.join(root,n)).href);
if(caseSeed==null){const cases=[];for(const seed of ['893','1867981682']){
 const r=spawnSync(process.execPath,[fileURLToPath(import.meta.url),root,output,seed],{encoding:'utf8',env:{...process.env,MERIDIAN_SEED:seed}});if(r.status!==0)throw Error(r.stderr);cases.push(JSON.parse(r.stdout));}
 fs.writeFileSync(output,JSON.stringify({note:'Rendered and immersion proxy share one world-space shift. Numeric projection on two independent actual game terrains, not screenshots.',tests:cases},null,2)+'\n');console.log(cases.map(q=>({seed:q.terrainSeed,rows:q.samples.map(z=>[z.tag,+z.terrain.toFixed(0),+z.priorTop.toFixed(0),+z.top.toFixed(0),+z.verticalOffset.toFixed(0)])})));
}else{
 const T=await imp('vendor/three.module.min.js'),{CloudVolumes}=await imp('cloud-volumes.js'),{WeatherSystem}=await imp('weather.js'),{R,elevation,WORLD_SEED}=await imp('terrain.js');assert.equal(WORLD_SEED,+caseSeed);
 const V=(...a)=>new T.Vector3(...a),w=new WeatherSystem(1234);w.setSurfaceSampler(elevation);const c=new CloudVolumes(null,V(.6,.7,-.22).normalize(),w);c.setQuality('medium');
 const rows=[],life=c._coast[1].life;for(const [tag,t] of [['hero',60],...([.107,.202,.28,.428,.55,.715,.856,.949].map(z=>[String(z),60+(z-.54+1)*life]))]){
  const u=V();w.frontDirection(1,t,u);const eye=u.clone().multiplyScalar(R+3700);c.update(eye,eye,t,true);
  const q=c._live.find(o=>o.id==='front-1');assert.ok(q);const ground=q.deepTerrainMSL,n=elevation(q.up),lift=q.terrainOffsetM;
  const s={tag,t,stage:q.convectiveStage,rawBase:q.base-lift,priorTop:q.top-lift,terrain:ground,terrainAtProxy:n,base:q.base,top:q.top,coreAltitude:q.core.length()-R,verticalOffset:lift,coreDensity:c._component(q,q.core)};
  const altEye=eye.clone().addScaledVector(q.z,550);c.update(altEye,altEye,t,true);const r=c._live.find(o=>o.id==='front-1');assert.ok(r);assert.ok(Math.abs(r.base-s.base)<1.e-8);assert.ok(Math.abs(r.top-s.top)<1.e-8);
  if(tag==='hero')assert.ok(lift<1.e-8,`mature screenshot unexpectedly shifted by ${lift}`);
  if(s.priorTop<ground){assert.ok(s.base-ground>=300.,'raw crown was underground, revised base must clear');assert.ok(s.coreAltitude>ground);}
  if(+tag>0&&+tag<.37)assert.ok(s.coreAltitude>ground,'juvenile core below terrain');rows.push(s);
 }console.log(JSON.stringify({terrainSeed:WORLD_SEED,weatherSeed:1234,samples:rows}));c.dispose();
}
