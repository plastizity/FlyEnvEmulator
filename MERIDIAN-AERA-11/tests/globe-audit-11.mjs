import * as T from '../vendor/three.module.min.js';
import {R,WORLD_SEED,WORLD_LANDMARKS,sampleLandAndElevation,sampleSurfaceFeatures,terrainFeatureSite} from '../terrain.js';
import {TERRAIN_SITES} from '../departure.js';
const N=Number(process.argv[2]||65536),step=Math.PI*(3-Math.sqrt(5));
const p=new T.Vector3(),s={},feature={},elev=[],caps=WORLD_LANDMARKS.map((_,i)=>terrainFeatureSite(i)).filter(Boolean);
let land=0,wet=0,water=0,waterOutside=0,saline=0,cap=0,capLand=0,bad=0,min=Infinity,max=0;
for(let i=0;i<N;i++){
 const y=(i+.5)*2/N-1,z=Math.sqrt(1-y*y);
 p.set(z*Math.cos(step*i),y,z*Math.sin(step*i));sampleLandAndElevation(p,s);
 const here=caps.some(q=>p.x*q.ux+p.y*q.uy+p.z*q.uz>q.outer);
 if(here)cap++;
 if(!Number.isFinite(s.elevationM)||!Number.isFinite(s.landMask))bad++;
 if(s.landMask<=0)continue;
 land++;if(here)capLand++;
 const h=s.elevationM;elev.push(h);min=Math.min(min,h);max=Math.max(max,h);
 sampleSurfaceFeatures(p,feature);
 if(feature.wetlandCoverage>.4)wet++;
 if(feature.saltCoverage>.5)saline++;
 if(Math.max(feature.riverCoverage,feature.lakeCoverage)>.5){water++;if(!here)waterOutside++;}
}
elev.sort((a,b)=>a-b);const pct=n=>+(100*n/N).toFixed(3);
console.log(JSON.stringify({seed:WORLD_SEED,points:N,nominalSpacingKm:+(Math.sqrt(4*Math.PI/N)*R/1000).toFixed(1),land,landPct:pct(land),seaPct:pct(N-land),insideCaps:cap,capPct:pct(cap),theoreticalCapsPct:100*caps.reduce((n,q)=>n+(1-q.outer)/2,0),capLand,medianLandM:elev[land>>1],p95LandM:elev[Math.floor(land*.95)],sampleMaxM:max,water,waterOutside,wet,saline,bad,regions:caps.length,starts:Object.keys(TERRAIN_SITES).length}));
if(bad)process.exitCode=1;
