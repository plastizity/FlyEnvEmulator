import assert from 'node:assert/strict';import fs from 'node:fs';
import * as T from '../../vendor/three.module.min.js';import {R,landMask}from '../../terrain.js';import {surfaceFixture}from '../environment-owner-fixture.mjs';import {WeatherSystem} from '../../weather.js';import {seaIceCoverage} from '../../cryosphere.js';
import {createSeaEnvironment,sampleSeaEnvironment,sampleOceanWaves,createOceanWaveFrame,writeOceanWaveFrame,evaluateOceanFrame} from '../../ocean-waves.js';
import {RegionalSea,regionalSeaUniforms} from '../../regional-ocean.js';import {MarineState} from '../../marine-physics.js';import {MarineDisplay} from '../../marine-environment.js';import {SeaWake} from '../../sea-wake.js';import {oceanDepth} from '../../ocean-floor.js';
const D=Math.PI/180,V=(...a)=>new T.Vector3(...a),geo=(l,o)=>V(Math.cos(l*D)*Math.cos(o*D),Math.sin(l*D),-Math.cos(l*D)*Math.sin(o*D));
const calm=geo(30.833696842492166,17.593258189065626),storm=geo(30.761797549367518,17.572107333037053),mid=calm.clone().add(storm).normalize(),wx=new WeatherSystem(893),fixture=surfaceFixture(new T.Scene(),V(.3,.8,.5),wx),at=fixture.terra,pos=mid.clone().multiplyScalar(R+5500),T0=3600;
const packet=(p,t)=>sampleSeaEnvironment(wx,true,p,t,createSeaEnvironment()),S=fixture.hydrosphere;
fixture.prepare(pos,pos,T0,true);const distances=R*calm.angleTo(storm),points=[calm,storm].map(p=>{let s=packet(p,T0);return {state:s.strength,historyWindMps:s.windSpeed,HsM:s.significantHeight,waterDepth:oceanDepth(p),bilinearPacked:S.opticsAt(p)};});
assert(Math.abs(points[0].HsM-.34170)<.0001&&Math.abs(points[1].HsM-5.58)<.02);
assert(points.every(q=>q.waterDepth>0&&Math.abs(q.bilinearPacked-q.state)<.035));
let sampled=[];for(let i=0;i<=100;i++)sampled.push(S.opticsAt(calm.clone().lerp(storm,i/100).normalize()));const maxStep=Math.max(...sampled.slice(1).map((v,i)=>Math.abs(v-sampled[i])));assert(maxStep<.040);
const replayA=new RegionalSea(regionalSeaUniforms()),replayB=new RegionalSea(regionalSeaUniforms());
const update=(m,p,t)=>{if(m===S){const eye=p.clone().setLength(R+5500),ef=fixture.stamp(eye,eye,t,true);S.prepare(ef,eye,eye,fixture.source,()=>{});}else m.update(wx,p,t,1);},offset=geo(30.801,17.595);
update(replayA,offset,3625);update(replayA,mid,3600);update(replayB,mid,3600);
assert.equal(replayA.opticsAt(calm),replayB.opticsAt(calm));assert.deepEqual(replayA.bytes,replayB.bytes);
const both=[calm,storm].map(p=>S.opticsAt(p));fixture.prepare(pos,pos.clone().add(V(2345,-1357,1087)),T0,true);assert.deepEqual([calm,storm].map(p=>S.opticsAt(p)),both);
const positionSweep=[];for(let j=0;j<=24;j++){let c=mid.clone().lerp(offset,j/24).normalize();update(S,c,T0);positionSweep.push(S.opticsAt(storm));}
const reanchorMax=Math.max(...positionSweep)-Math.min(...positionSweep);assert(reanchorMax<2e-6);
update(S,mid,3624-.0001);const q0=S.opticsAt(storm);update(S,mid,3624+.0001);const q1=S.opticsAt(storm);assert(Math.abs(q1-q0)<.0001);
const seam=geo(22,180);update(S,seam,T0);const lonSeamErr=Math.abs(S.opticsAt(geo(22,179.99999))-S.opticsAt(geo(22,-179.99999)));assert(lonSeamErr<.001);
const polar=geo(86,144),findWater=(lat)=>{for(let o=-175;o<=180;o+=2.5){const p=geo(lat,o);if(oceanDepth(p)>45&&landMask(p)<-.0007)return p;}throw Error('no open site');};
const fsurface=surfaceFixture(new T.Scene(),V(1,1,1),wx),sw=new SeaWake(null,fsurface.hydrosphere.wakeBindings,()=>0,()=>-1),m=new MarineDisplay(new T.Scene(),fsurface.hydrosphere,V(1,1,1)),marine=[];
for(const p of [storm,findWater(74),polar]){
 const P=p.clone().multiplyScalar(R),x=V(p.z,0,-p.x).normalize(),z=V().crossVectors(x,p).normalize(),packet0=packet(P,T0),f=writeOceanWaveFrame(p,T0,x,z,createOceanWaveFrame(),packet0);
 const boat=new MarineState('speedboat',oceanDepth,p),b=boat.setOceanEnvironment(wx,true,T0),h=sampleOceanWaves(p,T0,{},b);
 const row={unit:p.toArray(),ice:seaIceCoverage(p.y),depthM:oceanDepth(p),HsM:packet0.significantHeight,linearWaveM:evaluateOceanFrame(f,0,0,{}).height,physicalWaveM:sampleOceanWaves(p,T0,{},packet0).height,boatAtRequestSite:boat.pos.clone().normalize().angleTo(p)<1e-6,boatMoveFromRequestedSiteM:boat.pos.clone().normalize().angleTo(p)*R,liveBoatAtSiteWaveM:boat.pos.clone().normalize().angleTo(p)<1e-6?boat.waveHeight:null,whitecapIndex:packet0.whitecap,periodS:packet0.meanPeriod};
 assert(Math.abs(row.linearWaveM-row.physicalWaveM)<1e-9);
 sw.reset();sw._emit({pos:p.clone().multiplyScalar(R+2),vel:x.clone().multiplyScalar(90),profile:{span:18}},2,1/60);
 m._clearTrail();m._deposit(P,x,z,1.5,3,9,0);
 row.shipWakeOpenFraction=m._records.find(q=>q.birth===0)?.open??0;row.airWakeIntensity=sw.stats.intensity;row.airWakeMarks=sw.stats.spawned;
 assert(Math.abs(row.shipWakeOpenFraction-(1-row.ice))<1e-8);
 if(row.ice===1){assert(row.HsM===0&&row.whitecapIndex===0&&row.physicalWaveM===0&&row.airWakeMarks===0&&row.periodS===0);assert(row.liveBoatAtSiteWaveM===null); // legacy high-latitude navigation block moved the actual boat; not an ice traversal
 }
 if(row.ice===0){assert(row.HsM>5&&row.airWakeMarks>0);}
 marine.push(row);
}
assert(marine[1].ice>0&&marine[1].ice<1&&marine[1].airWakeIntensity<marine[0].airWakeIntensity);
sw.dispose();m.dispose();fsurface.dispose();
const fresh=new RegionalSea(regionalSeaUniforms()),time=(t,p=mid)=>{const n0=fresh.stats.actualSeaSamples,start=performance.now();update(fresh,p,t);return {ms:performance.now()-start,n:fresh.stats.actualSeaSamples-n0};};
const cold=time(3600),dt=[];for(let i=1;i<24*60;i++)dt.push(time(3600+i/60).ms);dt.sort((a,b)=>a-b);const slot=time(3624),off=time(3624+.1,offset);
assert(cold.n===4*17*17&&slot.n===0&&off.n<cold.n&&fresh.stats.uploads<=3);
const report={source:'fixed 893 terrain/weather; actual Terrain packet; Node CPU only',chordArcMetres:distances,sceneTime:T0,points,maxParamStepIn82m:maxStep,rebasedCentreMaxSpread:reanchorMax,temporalBoundaryDiff:Math.abs(q1-q0),antimeridian2mDifference:lonSeamErr,identicalBytesAfterRewind:true,marine,textureBytes:fresh.bytes.length,firstFillWarmedCode:cold,steadyMedianMs:dt[719],steadyP95Ms:dt[1367],first24sBoundary:slot,smallMove:off,steadyMaxPrefetchNodesPerFrame:2,hardwareFpsCertified:false};
if(process.argv[2])fs.writeFileSync(process.argv[2],JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));fixture.dispose();
