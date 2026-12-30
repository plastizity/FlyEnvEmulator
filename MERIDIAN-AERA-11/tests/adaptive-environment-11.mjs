// End-to-end invariants for the automatic environment choices. No renderer.
import assert from 'node:assert/strict';
import {Vector3,Scene,PerspectiveCamera} from '../vendor/three.module.min.js';
import {WeatherSystem} from '../weather.js';
import {WeatherPresentation} from '../weather-presentation.js';
import {R,riverBasins} from '../terrain.js';
import {localPeak} from '../departure.js';
import {chooseMarineStart,departureClear,findOceanSpawn,findReefDive} from '../ocean-floor.js';
import {MARINE_PROFILES} from '../marine-physics.js';
import {canopyRetention} from '../forest-display.js';
import {benthicLight} from '../reef-display.js';
import {RenderBudget} from '../render-budget.js';
import {WorldContext} from '../world-context.js';
import {estuaryURL} from '../hud.js';

const up=new Vector3(0,1,0),east=new Vector3(1,0,0),north=new Vector3(0,0,1);
const spur=p=>Math.abs(p.z*R-1140)<8&&Math.abs(p.x*R-48)<8?1650:10;
assert.equal(localPeak(up,east,north,R,spur),10);
assert.equal(localPeak(up,east,north,R,spur,0),1650);

const berth=findOceanSpawn(),reef=findReefDive(berth);
const count=Object.values(MARINE_PROFILES).length;
for(const p of Object.values(MARINE_PROFILES)){
 const start=p.kind==='submersible'?reef:{unit:berth,heading:90};
 const launch=chooseMarineStart(start.unit,start.heading,p,null,0,berth);
 assert(departureClear(launch.unit,launch.heading,p),p.id+' clearance');
 assert.equal(departureClear(launch.unit,launch.heading,p,0,()=>NaN),false);
 assert.equal(departureClear(launch.unit,launch.heading,p,0,()=>p.clearance),false);
}
const u=new Vector3(1,0,0),yacht=MARINE_PROFILES.yacht;
assert(departureClear(u,0,yacht,0,()=>3));
assert(!departureClear(u,0,yacht,3,()=>3));
assert(!departureClear(u,0,yacht,0,p=>Math.abs(p.z*R)>3?0:20),'turning room');
assert(!departureClear(u,0,MARINE_PROFILES.sub,0,()=>14),'allow for reef relief');
assert(departureClear(u,0,MARINE_PROFILES.sub,0,()=>23));

assert.equal(canopyRetention(.5,.5,1,.4,0),1);
assert(canopyRetention(.5,.1,.8,.38,0)<canopyRetention(.5,.7,.8,.38,0));
assert.equal(canopyRetention(.5,.1,.8,.38,0),canopyRetention(-.5,-.1,.8,.38,0));
assert.equal(canopyRetention(.5,.1,.8,.38,1),1);
assert(benthicLight(10,.8)>benthicLight(30,.8));
assert(benthicLight(25,.3)<benthicLight(25,.85));

// Each basin receives a separate forcing. A return at the same minute must
// be a cache hit on that basin only, even after visiting the others.
const world=new WorldContext({weather:{seed:893},estuaryTrial:'all'});
const fixed=world.estuary,points=[];
let rain=0;
world.sampleAir=()=>({wind:new Vector3(),humidityIndex:.8,liquidMmHr:rain});
for(const o of riverBasins){
 const f=48,k=1000/R,s=o.basin.axis(f);
 const p=new Vector3(o.ux,o.uy,o.uz).multiplyScalar(Math.sqrt(1-(f*f+s*s)*k*k))
  .addScaledVector(new Vector3(o.fx,o.fy,o.fz),f*k*k).addScaledVector(new Vector3(o.rx,o.ry,o.rz),s*k*k);
 rain=points.length+1;
 const record=world.sampleEstuary(p.clone().multiplyScalar(R),28080);
 if(!record.basinId)continue;
 assert.equal(record.basinId,o.id);
 assert(Math.abs(record.laggedMmHr-rain)<1e-6);
 assert.equal(fixed.forBasin(o).historyReads,4);
 points.push({o,p:p.multiplyScalar(R),record});
}
assert(points.length>=3);
rain=0;
for(const {o,p,record} of points.reverse()){
 assert.deepEqual(world.sampleEstuary(p,28080),record);
 assert.equal(fixed.forBasin(o).historyReads,4);
 assert.equal(world.sampleEstuary(p,28140).laggedMmHr,record.laggedMmHr);
 assert.equal(fixed.forBasin(o).historyReads,6);
 assert.equal(world.sampleEstuary(p,28200).laggedMmHr,0);
}
assert(fixed.others.size<riverBasins.length);
assert.equal(fixed.forBasin({id:'not-a-catchment'}),null);
world.setFrame(28080,null,false);
assert.equal(world.sampleEstuary(points[0].p).turbidity,0);

const budget=new RenderBudget();
budget.configure(1280,720,1,false);
for(let i=0;i<180;i++)budget.sample(1000/30);
assert.equal(budget.level,2,'a steady 30 Hz display must not ratchet down');
for(let i=0;i<180;i++)budget.sample(i%6===0?62:18);
assert(budget.level>2,'repeated long frames should reduce the budget');
assert(budget.snapshot().p95BucketMs>=60);
budget.level=5;budget.setView(true,false,true);
assert.equal(budget.profile.quality,'low');
const shore=budget.profile.relief;
budget.setView(true,true,true);assert.equal(budget.profile.quality,'standard');
budget.setView(false,false,false);assert(budget.profile.relief>shore);
budget.select('high');const manual=budget.profile;
budget.setView(true,false,true);
for(let i=0;i<120;i++)budget.sample(90,false);
assert.equal(budget.profile,manual);
const url=new URL(estuaryURL('file:///offline.html?seed=42&weatherSeed=91&view=cockpit',true,'sub'));
assert.equal(url.searchParams.get('estuaryTrial'),'all');
assert.equal(url.searchParams.get('aircraft'),'sub');
assert.equal(url.searchParams.get('seed'),'42');
assert.equal(url.searchParams.get('view'),'cockpit');
assert(!new URL(estuaryURL(url.href,false,'sub')).searchParams.has('estuaryTrial'));

const weather=new WeatherSystem(0x0c0ff33),scene=new Scene();
const display=new WeatherPresentation(scene,weather);
const camera=new PerspectiveCamera(60,16/9,.1,1e8);
const craft={profile:yacht,pos:weather.frontDirection(1,0).multiplyScalar(R+650),vel:new Vector3()};
const pane=(mode=1,on=true,t=0)=>display.update(craft,craft.pos,0,mode,camera,on,weather.sample(craft.pos,t),t);
pane(0);
assert(!display.windshield);
pane();
const glass=display.windshield;
assert(glass.mesh.visible&&glass.glass.y===0);
const run=glass.run.clone(),clock=glass.glass.clone();
pane();assert(clock.equals(glass.glass));
craft.vel.z=-190;pane();assert(glass.run.y>run.y);
craft.pos.setLength(R+3500);pane();
assert(glass.glass.y===1&&glass.mesh.visible);
pane(1,false);assert(!glass.mesh.visible);
pane(2);assert(!glass.mesh.visible);
craft.profile=MARINE_PROFILES.outrigger;pane();assert(!glass.mesh.visible);
let disposed=0;
for(const item of [glass.mesh.geometry,glass.mesh.material])item.addEventListener('dispose',()=>disposed++);
display.dispose();display.dispose();
assert.equal(disposed,2);
assert.equal(scene.children.length,0);
console.log(JSON.stringify({vessels:count,outlets:points.length,adaptiveBudget:true}));
