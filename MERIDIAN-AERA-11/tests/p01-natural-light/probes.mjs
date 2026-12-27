// Standalone CPU numerical/source contracts; GLES render is a separate evidence tier.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {Vector2,Vector3} from '../../vendor/three.module.min.js';
import {solarDiskVisibility as gate,planetHorizonCos as limb,lunarDirectionAtTime as lunar,GAME_LUNATION_SECONDS as month,SUN_RADIUS_SIN as width,solarWarmth,stellarFrameAtTime as sidereal,GAME_SIDEREAL_SECONDS as starDay} from '../../natural-light.js';
import {WORLD_SEED,elevation,COAST_SPAWN,R} from '../../terrain.js';
const D=Math.PI/180, nx=(a,b)=>new Vector3(Math.cos(a*D)*Math.cos(b*D),Math.sin(a*D),-Math.cos(a*D)*Math.sin(b*D));
const n=nx(30,110),home=nx(COAST_SPAWN.lat,COAST_SPAWN.lon),west=new Vector3(-home.z,0,home.x).normalize(),s0=home.clone().multiplyScalar(.55).addScaledVector(west,.835).normalize(),t=73810.3670318142,ang=-2*Math.PI*t/86400;
const sun=new Vector3(s0.x*Math.cos(ang)+s0.z*Math.sin(ang),s0.y,-s0.x*Math.sin(ang)+s0.z*Math.cos(ang)).normalize();
const e=elevation(n),solar=n.dot(sun),E=new Vector3(n.z,0,-n.x).normalize(),N=new Vector3().crossVectors(n,E),d=25;
const H=(axis,dm)=>elevation(n.clone().addScaledVector(axis,dm/R).normalize());
const slope=n.clone().addScaledVector(E,-(H(E,d)-H(E,-d))/(2*d)).addScaledVector(N,-(H(N,d)-H(N,-d))/(2*d)).normalize();
const summit={lat:30,lon:110,terrainSeed:WORLD_SEED,weatherSeed:893,worldSeconds:t,heightMSL_m:e,solarDot:solar,slopeSunDot:slope.dot(sun),limb:limb(e),oldTerrainGate:0,sceneGate:gate(solar,e),groundGate:gate(solar,e),seaLevelGate:gate(solar,0)};
if(WORLD_SEED===893)assert(e>2200&&e<2350&&solar<-.013&&solar>-.015&&summit.groundGate===1&&summit.seaLevelGate===0&&summit.slopeSunDot>.38);
const rows=[];let exactMax=0,monotone=0;
for(const m of [-100,0,.01,1,100,1000,e,5000,16000,85000,400000]){
 const approx=-Math.sqrt(1-(R/(R+Math.max(0,m)))**2);exactMax=Math.max(exactMax,Math.abs(approx-limb(m)));
 assert(Math.abs(limb(m)-approx)<2e-12);
 let prev=-1;const z=limb(m),w=width*Math.sqrt(1-z*z);
 for(const j of [-2,-1,-.5,0,.5,1,2]){
  const ds=z+j*w,v=gate(ds,m);assert(v>=prev&&v>=0&&v<=1);prev=v;monotone++;
  rows.push({h:m,ds,horizon:z,cover:v});
 }
}
assert(Number.isNaN(gate(0,undefined)));assert(Number.isNaN(limb(0,0)));assert.equal(limb(-10),0);
let moonMax=0,phaseMax=0;
for(const s of [sun,s0,new Vector3(0,1,0),new Vector3(0,-1,0)])for(const tm of [-1000000,0,2700,86000,1e6,1e7]){
 const m=lunar(new Vector3(),s,tm),p=2.43+2*Math.PI*(tm%month)/month;
 moonMax=Math.max(moonMax,Math.abs(m.length()-1));phaseMax=Math.max(phaseMax,Math.abs(m.dot(s)-Math.cos(p)));
 assert(m.distanceTo(lunar(new Vector3(),s,tm+month))<1e-13);
}
assert(moonMax<1e-13&&phaseMax<1e-13);
const warmth={seaHorizon:solarWarmth(0,0),landSunrise:solarWarmth(solar,e),thinAirHorizontal:solarWarmth(0,120000),orbitalTangent:solarWarmth(limb(400000),400000),noon:solarWarmth(.9,2000)};
assert(warmth.seaHorizon===1&&warmth.landSunrise>.79&&warmth.thinAirHorizontal<1e-5&&warmth.orbitalTangent>.9999&&warmth.noon===0);
const sx=new Vector2();for(const [j,k] of [[0,[1,0]],[.25,[0,1]],[.5,[-1,0]],[.75,[0,-1]],[1,[1,0]]]){
 sidereal(sx,j*starDay);assert(Math.abs(sx.x-k[0])<1e-12&&Math.abs(sx.y-k[1])<1e-12);}
const rec={solarRayWarmth: warmth,stellarPeriodSeconds:starDay,scope:"CPU: sphere without local hills/buildings or atmospheric refraction. Direct-sun disk area approximate smoothstep.",summit,rows,analyticHorizonMaxAbsError:exactMax,monotonicCases:monotone,lunarMaxUnitError:moonMax,lunarMaxCosPhaseError:phaseMax};
if(process.argv[2])fs.writeFileSync(process.argv[2],JSON.stringify(rec,null,2));console.log('PASS solar/lunar CPU',summit,'rows',monotone);
