// Fixed stations in docs/ENVIRONMENT-GENERATION.md. Run in a fresh process
// for each terrain seed, since the terrain module owns its seed at import.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {Vector3} from '../vendor/three.module.min.js';
import {R,riverBasins,elevation,WORLD_SEED} from '../terrain.js';
import {WorldContext} from '../world-context.js';
import {WeatherSystem} from '../weather.js';
import {Estuary,rainBias,delayedRain,sedimentSupply,SPECIFIC_EXTINCTION} from '../estuary.js';

const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-6,x+' != '+y);
if(!process.argv.includes('--single')){
 for(const seed of [893,42,63971]){
  execFileSync(process.execPath,[fileURLToPath(import.meta.url),'--single',...process.argv.slice(2)],{
   env:{...process.env,MERIDIAN_SEED:String(seed)},stdio:'inherit'});
 }
}else{
 const o=riverBasins.find(b=>b.warm),k=1000/R;
 function site(f,ds,basin=o){
  const s=basin.basin.axis(f)+ds;
  return new Vector3(basin.ux,basin.uy,basin.uz).multiplyScalar(Math.sqrt(1-(f*f+s*s)*k*k))
   .addScaledVector(new Vector3(basin.fx,basin.fy,basin.fz),f*k*k)
   .addScaledVector(new Vector3(basin.rx,basin.ry,basin.rz),s*k*k).multiplyScalar(R);
 }
 const centre=site(48,0),lateral=site(48,9),clear=site(48,22),land=site(28,3.4);
 const wet=468*60,dry=1288*60;
 const make=()=>new WorldContext({weather:new WeatherSystem(893).setSurfaceSampler(elevation),estuaryTrial:true});
 const world=make(),off=new WorldContext({weather:new WeatherSystem(893).setSurfaceSampler(elevation)});
 const sample=(p,t=wet,out)=>world.sampleEstuary(p,t,out);
 const trial=world.estuary;
 const empty=off.sampleEstuary(centre,wet);
 assert.equal(off.estuary,undefined);
 assert.equal(empty.turbidity,0);
 assert.equal(world.sampleSurface(land).isOcean,false);
 assert.ok(world.sampleSea(centre,wet).depthM>10);
 assert.deepEqual(world.sampleSea(centre,wet),off.sampleSea(centre,wet));
 assert.deepEqual(world.sampleAir(centre,wet),off.sampleAir(centre,wet));
 const work={};
 for(const p of [land,clear,site(48,0,riverBasins[1]),site(72,0)]){
  assert.deepEqual(sample(p,wet,work),empty);
 }
 assert.equal(trial.historyReads,0);
 const start=sample(centre);
 assert.equal(start.basinId,o.id);
 assert.equal(start.mask,1);
 assert.ok(trial.section.height>100);
 assert.equal(trial.historyReads,4);
 const other=sample(lateral);
 assert.ok(other.mask>0&&other.mask<1);
 near(other.turbidity,other.mask*start.turbidity);
 for(let n=0;n<1000;n++){
  const v=sample(centre,wet+n/30,work);
  assert.ok(v.turbidity>=0&&v.turbidity<=1);
 }
 assert.equal(trial.historyReads,4);
 sample(centre,wet+60);assert.equal(trial.historyReads,6);
 sample(centre,wet);assert.equal(trial.historyReads,8);
 assert.deepEqual(sample(clear,wet,work),empty);
 if(WORLD_SEED===893){
  near(trial.section.height,1294.870841);
  near(start.laggedMmHr,14.9436263);near(start.turbidity,.51727937);
  near(other.turbidity,.42163522);
  near(start.extinctionMInv,.062073525);
  near(Math.exp(-10*start.extinctionMInv),.53754906);
  assert.equal(sample(centre,dry).turbidity,0);
 }
 // Neither a paused frame nor a rewind changes any world fields.
 for(const time of [wet+.25,wet+1/30,dry,wet+2/60,-125,wet,wet+12.25,wet]){
  const cold=make().sampleEstuary(centre,time);
  const current=sample(centre,time);
  assert.deepEqual(cold,current);
  assert.deepEqual(current,sample(centre,time));
 }
 assert.deepEqual(world.sampleAir(centre,wet),off.sampleAir(centre,wet));
 assert.deepEqual(world.sampleSea(centre,wet),off.sampleSea(centre,wet));
 world.setFrame(wet,null,false);
 assert.deepEqual(sample(centre,wet,work),empty);
 world.setFrame(wet,null,true);
 assert.deepEqual(sample(centre),start);
 const prior=trial.historyReads;
 world.weather=new WeatherSystem(893);
 sample(centre);assert.equal(trial.historyReads,prior+4);
 world.weatherSeed=42;sample(centre);assert.equal(trial.historyReads,prior+8);
 world.terrainSeed=42+WORLD_SEED;sample(centre);assert.equal(trial.historyReads,prior+12);
 assert.throws(()=>sample(centre,NaN),RangeError);

 // Controlled forcing exercises the production history path independently
 // of when the procedural storm happens to cross this terrain seed.
 const pulse=make(),r=12;
 let wind=0,humidity=.9,snow=false;
 pulse.sampleAir=(pos,t,out)=>{
  out.humidityIndex=humidity;
  out.liquidMmHr=t>=0&&t<3600&&!snow?r:0;
  out.wind=new Vector3().copy(pulse.estuary.section.axis).multiplyScalar(wind);
  return out;
 };
 const flow=min=>pulse.sampleEstuary(centre,min*60).laggedMmHr;
 for(const [t,v] of [[0,0],[14,0],[15,.65],[44,.65],[45,1],[60,1],[74,1],[75,.35],[104,.35],[105,0]]){
  near(flow(t),v*r);
 }
 near(flow(44.5),.825*r);
 wind=15;pulse.estuary=new Estuary();const forward=flow(50);
 wind=-15;pulse.estuary=new Estuary();const reverse=flow(50);
 assert.ok(forward>r&&reverse<r);near(forward+reverse,2*r);
 for(const args of [[0,3000,.9],[20,0,.9],[20,2000,.4]])near(rainBias(...args),0);
 for(const speed of [1,10,24,100])near(rainBias(speed,1000,.8),-rainBias(-speed,1000,.8));
 near(delayedRain(0,0),0);
 snow=true;pulse.estuary=new Estuary();near(flow(50),0);
 snow=false;pulse.estuary=new Estuary(0);assert.equal(pulse.sampleEstuary(centre,3000).turbidity,0);
 for(const bad of [null,NaN]){
  humidity=bad;pulse.estuary=new Estuary();assert.deepEqual(pulse.sampleEstuary(centre,3000),empty);
 }
 humidity=.9;wind=NaN;pulse.estuary=new Estuary();assert.deepEqual(pulse.sampleEstuary(centre,3000),empty);
 pulse.sampleAir=()=>{assert.deepEqual(pulse.sampleEstuary(centre,3000),empty);return {wind:new Vector3(),humidityIndex:.8,liquidMmHr:5};};
 near(flow(50),5);
 for(const mask of [0,.5,1])for(const mud of [0,1])for(const d of [0,10,30]){
  let prior=1;
  for(const q of [0,5,18,26,100]){
   const C=mask*sedimentSupply(q,mud),T=Math.exp(-SPECIFIC_EXTINCTION*C*d);
   assert.ok(T<=prior&&T>=0&&C>=0&&C<=1);
   if(!mask||!mud||!q||!d)assert.equal(T,1);
   assert.ok(Math.abs(Math.round(255*mask)/255*sedimentSupply(q,mud)-C)<=1/255);
   prior=T;
  }
 }
 // Optional measured curves for the review packet. Keep the fixed survey
 // separate from the worlds that were mutated in the isolation tests.
 if(process.argv.includes('--profile')){
  const survey=make(),at=(p,min)=>survey.sampleEstuary(p,min*60);
  const stations=[[28,3.4],[48,0],[48,9],[48,22],[72,0]].map(([f,offset])=>{
   const p=site(f,offset),sea=survey.sampleSea(p,wet);
   return {f,offset,depthM:sea.depthM,isOcean:sea.isOcean,wet:at(p,468),dry:at(p,1288)};
  });
  const {position,axis,height}=survey.estuary.section;
  const slopes=min=>{
   const air=survey.sampleAir(position,min*60),wind=air.wind.dot(axis),r=air.liquidMmHr;
   const bias=rainBias(wind,height,air.humidityIndex);
   const a=r*(1+bias),b=r*(1-bias);
   near(a+b,2*r);near(b,r*(1+rainBias(-wind,height,air.humidityIndex)));
   return {min,wind,humidity:air.humidityIndex,liquid:r,source:a,opposite:b};
  };
  const history=[];
  for(let min=363;min<=1353;min+=5){
   const q=at(centre,min);
   near(q.laggedMmHr,delayedRain(slopes(min-15).source,slopes(min-45).source));
   history.push({...slopes(min),q:q.laggedMmHr,c:q.turbidity});
  }
  const transect=[];
  for(let km=-28;km<=28;km++){
   const p=site(48,km),sea=survey.sampleSea(p,wet);
   const {mask,turbidity,extinctionMInv}=at(p,468);
   transect.push({km,isOcean:sea.isOcean,depthM:sea.depthM,mask,c:turbidity,T10:Math.exp(-10*extinctionMInv)});
  }
  const run=hz=>{
   const w=make(),out={},values=[];
   for(let i=0;i<=hz*4;i++){
    const c=w.sampleEstuary(centre,wet-2+i/hz,out).turbidity;
    if(i%(hz/30)===0)values.push(c);
   }
   return values;
  };
  assert.deepEqual(run(30),run(60));
  console.log(JSON.stringify({seed:WORLD_SEED,height,stations,history,transect}));
 }else console.log(JSON.stringify({seed:WORLD_SEED,centre:start,lateral:other.turbidity,steadyReads:0}));
}
