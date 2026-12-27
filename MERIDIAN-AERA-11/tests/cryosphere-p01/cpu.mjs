import {CRYOSPHERE_GLSL} from '../../cryosphere-display.js';
// Deterministic fixtures + CPU invariants, using floating point inputs identical
// to the GLES diagnostic. Writes tiny public results plus temporary GPU staging.
import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {temperatureK,precipitationPhase,snowCoverage,seaIceCoverage,lakeIceCoverage} from '../../cryosphere.js';
const dep=fileURLToPath(new URL('../../review-p01/cryosphere/',import.meta.url));
mkdirSync(dep,{recursive:true}); const tmp=process.argv[2];
const rad=d=>Math.sin(d*Math.PI/180), near=(a,b,e=1e-8)=>assert.ok(Math.abs(a-b)<=e,`${a} != ${b}`);
const phase={}; assert.strictEqual(precipitationPhase(273.65,phase),phase);
const point=(lat,alt,slope=0,humidity=.5,precipitationMmH=0)=>{
 const y=rad(lat),t=temperatureK(y,alt),p=precipitationPhase(t);
 return {latitudeDeg:lat,altitudeMSLM:alt,slope,humidityIndex:humidity,temperatureK:t,
 totalPrecipitationMmH:precipitationMmH,liquidMmH:precipitationMmH*p.liquidFraction,solidWaterEquivalentMmH:precipitationMmH*p.solidFraction,
 snowCoverage:snowCoverage(y,alt,slope,humidity),regionalSeaIce:seaIceCoverage(y),mappedFreshwaterIce:lakeIceCoverage(y,alt)};
};
const rainCases={equator:point(0,0,0,.5,10),departure:point(30.87,0,0,.5,10),mixed:point(0,(299.65-273.65)/.00645,0,.5,10),
 alpineAudit:point(-42,3683,0,.5,72.27),alpineSteep:point(-42,3683,.6,.5,72.27),arcticAudit:point(86,0,0,.5,73.78),marginalSeaIce:point(74,0)};
near(rainCases.mixed.liquidMmH,5);near(rainCases.mixed.solidWaterEquivalentMmH,5);
near(rainCases.alpineAudit.solidWaterEquivalentMmH,72.27);near(rainCases.arcticAudit.solidWaterEquivalentMmH,73.78);near(rainCases.arcticAudit.regionalSeaIce,1);
near(rainCases.departure.regionalSeaIce,0);near(rainCases.departure.liquidMmH,10);
near(rainCases.alpineAudit.snowCoverage,1);near(rainCases.alpineSteep.snowCoverage,.07);
assert.ok(rainCases.marginalSeaIce.regionalSeaIce>.2&&rainCases.marginalSeaIce.regionalSeaIce<.9);
const probe=(y,h,s,q)=>{const t=temperatureK(y,h);return [t,precipitationPhase(t).solidFraction,seaIceCoverage(y),snowCoverage(y,h,s,q),lakeIceCoverage(y,h)];};
const src=[],dest=[];let count=0,mono=0,stepMax=0,prev=0; const out={};
for(let lat=0;lat<=9000;lat++){const y=rad(lat*.01),ice=seaIceCoverage(y);assert.ok(ice>=prev&&ice>=0&&ice<=1);stepMax=Math.max(stepMax,ice-prev);near(ice,seaIceCoverage(-y));prev=ice;mono++;}
// Derivative bound: (1.5/3.5)*34.5*4*max(sin³(lat)cos(lat))*0.01° < .0034.
assert.ok(stepMax<.0034);
for(let j=0;j<=4000;j++){const t=255+j*.01,p=precipitationPhase(t,out);assert.ok(p.liquidFraction>=0&&p.liquidFraction<=1&&p.solidFraction>=0&&p.solidFraction<=1);near(p.liquidFraction+p.solidFraction,1);mono++;if(j){assert.ok(p.liquidFraction>=prev||j===1);}prev=p.liquidFraction;}
for(let lat=-90;lat<=90;lat+=2){const y=rad(lat);let last=Infinity,oldsnow=0;for(let z=-500;z<=24000;z+=125){const t=temperatureK(y,z),snow=snowCoverage(y,z);assert.ok(t<=last);assert.ok(snow>=oldsnow);last=t;oldsnow=snow;mono++;}}
for(let lat=-90;lat<=90;lat+=3){for(const z of [-500,0,1000,2500,3000,3400,4000,4750,5500,11000,400000]){
 for(const [s,q] of [[0,.5],[.18,.25],[.27,.75],[.5,1],[.6,0],[1,.5]]){
 const input=[rad(lat),z,s,q].map(Math.fround),v=probe(...input);src.push(...input);dest.push(...v);assert.ok(v.every(Number.isFinite));count++;}
}}
for(let i=0;i<=1800;i++){const lat=64+i*.01,val=[rad(lat),0,0,.5].map(Math.fround);src.push(...val);dest.push(...probe(...val));count++;}
for(let j=0;j<=320;j++){const val=[0,(299.65-(272.15+j*.01))/.00645,.27,.48].map(Math.fround);src.push(...val);dest.push(...probe(...val));count++;}
for(const fn of [()=>temperatureK(NaN,0),()=>precipitationPhase(NaN).solidFraction,()=>snowCoverage(0,NaN),()=>seaIceCoverage(NaN),()=>lakeIceCoverage(0,NaN)])assert.ok(Number.isNaN(fn()));
near(snowCoverage(0,0),0);near(precipitationPhase(0).solidFraction,1);near(snowCoverage(0,4100,0,0)<=snowCoverage(0,4100,0,1)?1:0,1);
if(tmp){
 mkdirSync(tmp,{recursive:true});
 writeFileSync(resolve(tmp,'inputs.bin'),Buffer.from(Float32Array.from(src).buffer));
 writeFileSync(resolve(tmp,'expected.bin'),Buffer.from(Float32Array.from(dest).buffer));
 writeFileSync(resolve(tmp,'probe.vert'),'#version 300 es\nprecision highp float;layout(location=0) in vec4 inputs;out vec4 sample4;out float lake;\n'+CRYOSPHERE_GLSL+
 '\nvoid main(){float t=meridianTemperatureK(inputs.x,inputs.y);sample4=vec4(t,meridianSolidFraction(t),meridianSeaIce(inputs.x),meridianSnowCover(inputs.x,inputs.y,inputs.z,inputs.w));lake=meridianLakeIce(inputs.x,inputs.y);gl_Position=vec4(0,0,0,1);gl_PointSize=1.;}');
 writeFileSync(resolve(tmp,'probe.frag'),'#version 300 es\nprecision highp float;out vec4 col;void main(){col=vec4(1.); }');
}
const report={evidence:'Production CPU pure module. Precipitation amounts named alpine/arctic are the published baseline audit inputs, not a new weather replay. See integration probe for rerun on live weather.',cpu_fixtures_for_gl:count,monotonic_climatology_grid_probes:mono,fraction_sum_preserved:true,max_sea_ice_step_per_point01_degree:stepMax,scenarios:rainCases};
writeFileSync(resolve(dep,'cpu.json'),JSON.stringify(report,null,2)+'\n');console.log('PASS',count,'GL fixtures;',mono,'bounded/monotonic climatology samples; edge and phase probes passed');
