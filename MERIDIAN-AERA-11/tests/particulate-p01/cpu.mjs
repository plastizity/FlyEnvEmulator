import {ParticulateDisplay} from '../../particulate-display.js';
// Actual WorldContext/WeatherSystem searches use only existing read-only sampling APIs.
// Forced cases keep all other inputs fixed to test causality and guard regressions.
import {writeFileSync} from 'node:fs';import assert from 'node:assert/strict';import {performance} from 'node:perf_hooks';
import {Scene,Vector3,ShaderMaterial} from '../../vendor/three.module.min.js';
import {R,WORLD_SEED,WORLD_LANDMARKS,elevation} from '../../terrain.js';
import {WorldContext} from '../../world-context.js';
import {WeatherSystem} from '../../weather.js';
import {PARTICULATE_SOURCES as S,sampleParticulate as sample,createParticulateSample,particulateVisibilityM,PARTICULATE_OPTICAL_SOURCE} from '../../particulate.js';
const V=(...a)=>new Vector3(...a),from=a=>V().fromArray(a),D=Math.PI/180;
const geo=(lat,lon)=>V(Math.cos(lat*D)*Math.cos(lon*D),Math.sin(lat*D),-Math.cos(lat*D)*Math.sin(lon*D));
const mark=id=>{const m=WORLD_LANDMARKS.find(x=>x.id===id);return geo(m.lat,m.lon)};
const east=u=>V(u.z,0,-u.x).normalize(),loc=(u,agl)=>u.clone().multiplyScalar(R+elevation(u)+agl),
 up=from(S.dunes),p=loc(up,70),t=538,wind=east(up).multiplyScalar(20),wx={temperatureK:301,humidityIndex:.22,liquidMmHr:0,wind,aglM:70},surf={aglM:70,iceCoverage:0,snowCoverage:0,isLand:true,isOcean:false,isWater:false,unitY:up.y};
const took={},checks={};
checks.dust=sample(p,t,wx,surf);assert(checks.dust.dust>.25);
const still=sample(p,t,{...wx,wind:V()},surf);assert.equal(still.extinctionPerM,0);
const elevated=sample(loc(up,5500),t,wx,{...surf,aglM:5500});assert(elevated.dust<checks.dust.dust*.02);
assert.equal(sample(loc(up,15000),t,wx,{...surf,aglM:15000}).extinctionPerM,0);
assert.equal(sample(p,t,{...wx,liquidMmHr:20,humidityIndex:.95},surf).dust,0);
assert.equal(sample(p,t,wx,{...surf,snowCoverage:1}).dust,0);
const gEast=east(up),down=up.clone().addScaledVector(gEast,44000/R).normalize(),pd=loc(down,70),sd={...surf,unitY:down.y};
checks.downwind=sample(pd,t,wx,sd).dust;checks.reversedWind=sample(pd,t,{...wx,wind:wind.clone().negate()},sd).dust;
assert(checks.downwind>checks.reversedWind*8);
checks.snow=sample(p,t,{...wx,temperatureK:263,humidityIndex:.65},{...surf,snowCoverage:.95});assert(checks.snow.blowingSnow>.4);assert.equal(checks.snow.dust,0);
assert.equal(sample(p,t,wx,{...surf,snowCoverage:1}).blowingSnow,0);
assert.equal(sample(p,t,{...wx,temperatureK:263},surf).blowingSnow,0);
const q=loc(from(S.caldera),280),ashWind=east(from(S.caldera)).multiplyScalar(12),ashS={...surf,aglM:280};
let bestAsh=0,bestAT=0;for(let s=0;s<=4200;s+=60){const ash=sample(q,s,{...wx,wind:ashWind},ashS).ash;if(ash>bestAsh){bestAsh=ash;bestAT=s;}}assert(bestAsh>.65);checks.ashMax={bestAsh,bestAT};
assert.equal(sample(p,bestAT,wx,surf).ash,0);
const marine={...surf,aglM:15,isLand:false,isOcean:true,isWater:true};const coast=geo(0,-177);
checks.spray=sample(loc(coast,15),t,{...wx,wind:east(coast).multiplyScalar(20)},marine);
assert(checks.spray.marineAerosol>.6);assert.equal(sample(loc(coast,15),t,wx,{...marine,iceCoverage:1}).marineAerosol,0);
assert.equal(sample(loc(coast,15),t,wx,{...marine,isOcean:false,surfaceType:'inland-water'}).marineAerosol,0);
const holder=createParticulateSample(),base=JSON.stringify(sample(p,t,wx,surf,holder));sample(q,0,wx,surf,holder);assert.equal(JSON.stringify(sample(p,t,wx,surf,holder)),base);assert.equal(sample(p,t,wx,surf,holder),holder);assert.equal(particulateVisibilityM(10000,still),10000);
const N=32000,work=()=>{let sum=0;const start=performance.now();for(let k=0;k<N;k++)sum+=sample(p,t+k*.07,wx,surf,holder).extinctionPerM;return {usPerProbe:1000*(performance.now()-start)/N,sum}};work();const runs=Array.from({length:5},work).sort((a,b)=>a.usPerProbe-b.usPerProbe);took.medianUs=runs[2].usPerProbe;took.N=N;
const sites={dust:{unit:up,h:80},ash:{unit:from(S.caldera),h:350},snow:{unit:mark('icefield'),h:25},spray:{unit:coast,h:16},surfaceDust:{unit:geo(30,115),h:10},clear:{unit:geo(4,17),h:14500}};
let sprayFound=false;const picker=new WorldContext();for(let i=0;i<100&&!sprayFound;i++){const u=geo(-25+i%7,((i*31+79)%360)-180);if(picker.sampleSurface(loc(u,15)).isOcean){sites.spray.unit=u;sprayFound=true;}}
const actual={};for(const [kind,site] of Object.entries(sites)){const pos=loc(site.unit,site.h);const key={dust:'dust',ash:'ash',snow:'blowingSnow',spray:'marineAerosol',surfaceDust:'surfaceDust',clear:'concentration'}[kind];
 let best=-1;for(const seed of [1234,2468,0,197,826,21113,9182,7501]){const w=new WeatherSystem(seed),ctx=new WorldContext({weather:w});for(let T=0;T<=2400;T+=60){const a=ctx.sampleAir(pos,T),s=ctx.sampleSurface(pos),c=ctx.sampleParticulates(pos,T,holder,a,s);
 if(c[key]>best){best=c[key];actual[kind]={terrainSeed:WORLD_SEED,weatherSeed:seed,timeS:T,ecefM:pos.toArray(),unit:site.unit.toArray(),aglM:s.aglM,mslM:s.mslM,surfaceType:s.surfaceType,windMS:a.wind.length(),temperatureK:a.temperatureK,humidity:a.humidity,extinctionPerM:c.extinctionPerM,dominant:c.dominantType,species:c[key],weatherVisM:a.visibility,resultingEfoldM:particulateVisibilityM(a.visibility,c),color:{...c.color}};} }
 }
 assert(kind==='clear'?best===0:best>.05,kind+' '+best);}
// Fixed-world shader phase/clock tests, independent of the paired actual GPU pixels.
const tm=new ShaderMaterial({fragmentShader:'void main(){gl_FragColor=vec4(col,1.);}',uniforms:{}}),sm=new ShaderMaterial({fragmentShader:'void main(){gl_FragColor=vec4(color,1.);}',uniforms:{}}),bind=new ParticulateDisplay(PARTICULATE_OPTICAL_SOURCE).attachReceivers(tm,sm);
const axes=[[.004,.002,-.0031],[-.007,.005,.002],[.0019,-.0032,.006]];
const phaseTest=(cam,instant,fixed,medium=checks.dust)=>{
 bind.update(medium,cam,instant,wind);const u=bind.uniforms;const x=fixed.clone().sub(cam);
 const H=v=>v.toArray().map((angle,k)=>{const [a,b,c]=axes[k];const arg=angle+a*x.x+b*x.y+c*x.z,ff=arg/(2*Math.PI)+.25;const ww=Math.abs(ff-Math.floor(ff)-.5)*2;return ww*ww*(3-2*ww)}).reduce((sum,v,n)=>sum+v*[.43,.32,.17][n],.08);
 return (1-u.uPartOpt.value.z)*H(u.uPartPhaseA.value)+u.uPartOpt.value.z*H(u.uPartPhaseB.value);
};
const fixed=p.clone().addScaledVector(wind,12),trans=p.clone().addScaledVector(wind,3);
assert(Math.abs(phaseTest(p,452,fixed)-phaseTest(trans,452,fixed))<.0002);
for(const k of [20.5,41,41*10000]){
 assert(Math.abs(phaseTest(p,k-.0001,fixed)-phaseTest(p,k+.0001,fixed))<.0001);
}
const m1={...checks.dust,dominantType:'ash'},m2={...checks.dust,dominantType:'dust'};
assert.equal(phaseTest(p,55,fixed,m1),phaseTest(p,55,fixed,m2));
assert.equal(sample(q,bestAT,{...wx,weatherEnabled:false},ashS).extinctionPerM,0);
checks.phaseContinuity='PASS: rebased viewpoint, two window wrap ages (incl long run), classification change, disabled weather';
const output={kind:'Deterministic CPU + production WorldContext at simulation time. Controlled/genuine cases separated; process benchmarks are not frame rate.',tests:'PASS',clock:new Date().toISOString(),controlled:checks,productionScenarios:actual,cost:took};
if(process.argv[2])writeFileSync(process.argv[2],JSON.stringify(output,null,2));console.log(JSON.stringify({actual,cost:took},null,2));
