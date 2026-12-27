// Reads a real V23 WorldContext at the V20 environmental audit locations, and
// the centre of the V21 authoritative moraine-dammed lake. No mock fields.
// Run: node tests/cryosphere-p01/world-probe.mjs [optional old checkout]
import assert from 'node:assert/strict';
import {writeFileSync,readFileSync,mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {spawnSync} from 'node:child_process';
const me=fileURLToPath(import.meta.url),root=fileURLToPath(new URL('../../',import.meta.url)),dir=resolve(root,'review-p01/cryosphere'),D=Math.PI/180;
if(!process.env.CRYO_IS_CHILD){
 const rows=[];
 for(const seed of [893,1089]){const r=spawnSync(process.execPath,[me,...process.argv.slice(2)],{encoding:'utf8',env:{...process.env,CRYO_IS_CHILD:'yes',MERIDIAN_SEED:String(seed)}});if(r.status!==0)throw Error(r.stderr||r.stdout);rows.push(JSON.parse(r.stdout));}
 mkdirSync(dir,{recursive:true});writeFileSync(resolve(dir,'game-probe.json'),JSON.stringify({evidence:'Current production weather, terrain, ocean and WorldContext. Optionally compares old checkout at the exact same positions; time 3600 s, weather seed 893 in both terrain seeds.',results:rows},null,2)+'\n');console.log('PASS',rows.length,'seeded production worlds, frozen/open V21 tarn, old/new audit points.');process.exit();
}
const terrain=await import('../../terrain.js'),{WorldContext}=await import('../../world-context.js'),{WeatherSystem}=await import('../../weather.js'),{Vector3}=await import('../../vendor/three.module.min.js');
const seed=terrain.WORLD_SEED,w=new WeatherSystem(893),ctx=new WorldContext({weather:w}),time=3600;
let before=null;
if(process.argv[2]){
 const target=resolve(process.argv[2]),load=x=>import(pathToFileURL(resolve(target,x)).href);const oldTerrain=await load('terrain.js'),oldOcean=await load('ocean-waves.js'),{WeatherSystem:OldWeather}=await load('weather.js');before={terrain:oldTerrain,ocean:oldOcean,weather:new OldWeather(null,893)};
}
const u=(la,lo)=>new Vector3(Math.cos(D*la)*Math.cos(D*lo),Math.sin(D*la),-Math.cos(D*la)*Math.sin(D*lo));
const ll=unit=>[Math.asin(unit.y)/D,Math.atan2(-unit.z,unit.x)/D],near=(a,b,t=1e-6)=>assert.ok(Math.abs(a-b)<t,`${a} != ${b}`);
const m=terrain.WORLD_LANDMARKS.find(s=>s.id==='alpine'),form=terrain.geomorphologyInfo('alpine'),origin=u(m.lat,m.lon),e=new Vector3(origin.z,0,-origin.x).normalize(),n=new Vector3().crossVectors(origin,e),H=m.heading*D,
 forward=n.clone().multiplyScalar(Math.cos(H)).addScaledVector(e,Math.sin(H)),side=e.clone().multiplyScalar(Math.cos(H)).addScaledVector(n,-Math.sin(H));
const axes=f=>2.15*Math.sin(.112*f+form.p)+.92*Math.sin(.274*f+form.q)+.055*f;
const chart=(f,s)=>{const x=f*1000/terrain.R,y=s*1000/terrain.R;return origin.clone().multiplyScalar(Math.sqrt(1-x*x-y*y)).addScaledVector(forward,x).addScaledVector(side,y).normalize();};
// Static drainage can raise a nominal lake-centre bed above the sill for a
// given seed. Pick a genuine filled pixel near the intended centre, not a
// click at an assumed symmetric position.
let lakeScore=-1,lakeUnit=null,lakeF=null,lakeS=null;const tempFeature={};
for(let fi=0;fi<=38;fi++)for(let si=0;si<=23;si++){
 const f=2.5+fi*.1,s=axes(f)-1.52+si*.1,p=chart(f,s),cover=terrain.sampleSurfaceFeatures(p,tempFeature).lakeCoverage;
 const score=cover-.001*((f-4.4)**2+(s-axes(f)+.42)**2);
 if(score>lakeScore){lakeUnit=p;lakeScore=score;lakeF=f;lakeS=s;}
}
const sample=(dir,above)=>{
 const h=terrain.elevation(dir),p=dir.clone().multiplyScalar(terrain.R+h+above),a=ctx.sampleAir(p,time),s=ctx.sampleSurface(p),q=ctx.sampleSea(p,time);
 assert.ok(a.temperatureK>170&&a.temperatureK<325); near(a.liquidMmHr+a.solidMmHr,a.precipitationMmHr);near(a.aglM,above);near(s.elevationM,h);
 let old=null;
 if(before){const oh=before.terrain.elevation(dir),ww=before.weather.sample(p,time,{});near(oh,h);const sea=before.ocean.sampleSeaEnvironment(before.weather,true,p,time);old={elevationM:oh,mapColor:before.terrain.mapColor(dir),legacyTotalMmHr:ww.rainRate,significantWaveHeightM:s.isOcean?sea.significantHeight:null};}
 return {latLonDeg:ll(dir),groundM:h,aglM:above,physicalTemperatureK:a.temperatureK,totalMmHr:a.precipitationMmHr,liquidMmHr:a.liquidMmHr,solidMmHr:a.solidMmHr,
 surfaceType:s.surfaceType,terrainLandMask:s.landMask,lakeCoverage:s.lakeCoverage,seaDepthM:q.depthM,iceCoverage:s.iceCoverage,snowCoverage:s.snowCoverage,
 significantWaveHeightM:q.waveParameters?.significantHeight??null,waterElevationM:q.localWaterElevationM,mapColor:terrain.mapColor(dir),before:old};
};
const row={terrainSeed:seed,weatherSeed:893,simulationS:time,tarnLocalKm:[lakeF,lakeS],tarn:sample(lakeUnit,5)};
assert.ok(row.tarn.lakeCoverage>.99,JSON.stringify(row.tarn));assert.ok(row.tarn.terrainLandMask>0);near(row.tarn.groundM,row.tarn.waterElevationM);
const beside=chart(4.4,axes(4.4)+3.2);const rock=ctx.sampleSurface(beside.multiplyScalar(terrain.R+2000));
assert.ok(rock.isLand);assert.ok(rock.lakeCoverage<.01);
if(seed===1089) {assert.ok(row.tarn.iceCoverage>.8&&row.tarn.surfaceType==='frozen-inland-water');if(before){const dif=row.tarn.mapColor.map((v,i)=>v-row.tarn.before.mapColor[i]);assert.ok(dif[0]>70&&dif[1]>40&&dif[2]>40);}}
if(seed===893){
 assert.ok(row.tarn.iceCoverage===0&&row.tarn.surfaceType==='inland-water');
 row.arctic=sample(u(86,144),10);row.alpine=sample(u(-42,112),5);
 assert.ok(row.arctic.iceCoverage===1&&row.arctic.surfaceType==='sea-ice'&&row.arctic.seaDepthM>90);
 near(row.arctic.totalMmHr,73.7788782774713);near(row.arctic.liquidMmHr,0);near(row.arctic.significantWaveHeightM,0);near(row.arctic.waterElevationM,0);
 near(row.alpine.totalMmHr,72.2744708127106);near(row.alpine.liquidMmHr,0);near(row.alpine.groundM,3678.1396722129116);
 if(before){near(row.arctic.before.significantWaveHeightM,2.78713039518);near(row.alpine.before.legacyTotalMmHr,row.alpine.totalMmHr);}
}
console.log(JSON.stringify(row));
