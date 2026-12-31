import assert from 'node:assert/strict';
import {Group,PerspectiveCamera,Vector2,Vector3} from '../vendor/three.module.min.js';
import {Windshield} from '../windshield.js';
import {PROFILES} from '../profiles.js';
import {MARINE_PROFILES} from '../marine-physics.js';
import {windshieldDeparture} from '../hud.js';
import {WeatherSystem} from '../weather.js';
import {R,terrainShowcaseSpawn} from '../terrain.js';

const fixture='https://localhost/flight.html?seed=43&cinema=1&estuaryDemo=wet&sea=front&dive=open&msaa=0';
for(const id of ['rain','snow','squall']){
 const q=new URL(windshieldDeparture(fixture,id)).searchParams;
 for(const k of ['cinema','estuaryDemo','pickOnce','dive'])assert(!q.has(k));
 assert.equal(q.get('view'),'cockpit');
 assert.equal(q.get('msaa'),'0');
 assert.equal(q.get('seed'),'893');
 assert.equal(q.get('aircraft'),id==='squall'?'yacht':'business');
 if(id==='squall'){assert.equal(q.get('sea'),'storm');continue;}
 assert(!q.has('sea'));
 const site=terrainShowcaseSpawn(q.get('terrainSite')),a=site.lat*Math.PI/180,b=site.lon*Math.PI/180;
 const point=new Vector3(Math.cos(a)*Math.cos(b),Math.sin(a),-Math.cos(a)*Math.sin(b)).multiplyScalar(R+site.altitudeMSL);
 const w=new WeatherSystem(+q.get('weatherSeed')).sample(point,0);
 assert(site.agl>=99&&w.precipitation>.5);
 assert.equal(w.solidFraction,id==='rain'?0:1);
}
assert.equal(windshieldDeparture(fixture,'__proto__'),null);
assert.equal(windshieldDeparture('about:blank','rain'),null);

const parent=new Group(),camera=new PerspectiveCamera(58,16/9,.1,1e8);
const up=new Vector3(0,1,0),velocity=new Vector3(0,0,-83);
const air={wind:new Vector3(),precipitation:.8,solidFraction:1,temperatureK:263};
const {business}=PROFILES;
let background=null,accesses=0;
const glass=new Windshield(parent,()=>.35,()=>{accesses++;return background});
const update=(time,profile=business,low=false)=>glass.update(time,air,up,velocity,camera,1,low,profile);
assert.equal(parent.children.length,1);
assert(!glass.mesh.visible);
const {sweep,uniforms:u}=glass;
const close=(a,b)=>assert(Math.abs(a-b)<1e-9,a+' vs '+b);
const simulate=hz=>{
 glass.reset();
 for(let i=0;i<=hz*8;i++)update(i/hz);
 return [...sweep.toArray(),u.uFrost.value];
};
const thirty=simulate(30),result=simulate(60);
result.forEach((val,i)=>close(val,thirty[i]));
assert(result[4]>.65&&result[4]<1&&sweep.w===1);
for(let i=0;i<100;i++)update(8);
assert.deepEqual([...sweep.toArray(),u.uFrost.value],result);
glass.mesh.onBeforeRender();assert.equal(accesses,0,'solid snow cannot read radiance');
update(2);
assert.equal(sweep.x,0);
const cold=u.uFrost.value;
assert(cold<result[4]);
update(2.2);
const pos=sweep.x,duration=sweep.y;
air.precipitation=.14;air.solidFraction=0;air.temperatureK=286;
update(2.2);
assert.equal(sweep.x,pos);
assert.equal(sweep.y,duration,'hold speed until the blade parks');
update(7);
assert(u.uFrost.value<cold/4);
velocity.z=-180;update(8);
assert.equal(sweep.w,0);
velocity.z=-60;
for(const id of ['fighter','sailplane','bush']){update(9,PROFILES[id]);assert.equal(sweep.w,0);}
for(const id of ['tug','foil','yacht']){update(10,MARINE_PROFILES[id]);assert.equal(sweep.w,1);assert.equal(sweep.x,0);}
for(const id of ['sub','outrigger']){update(11,MARINE_PROFILES[id]);assert.equal(sweep.w,0);}
assert.equal(u.uFrost.value,0);

const pass=val=>({value:val});
background={uScene:pass({}),uSize:pass(new Vector2(960,480)),uInvCapacity:pass(new Vector2(1/1280,1/640)),
 uCloudSize:pass(new Vector2(480,240)),uInvCloud:pass(new Vector2(1/640,1/320)),
 uDepth:pass({}),uCloud:pass({}),uCloudZ:pass({})};
update(12,business,true);glass.mesh.onBeforeRender();
assert.equal(accesses,0);assert.equal(u.uWorld.value,null);
assert(glass.mesh.geometry.instanceCount<=88);
update(12);glass.mesh.onBeforeRender();
assert.equal(accesses,1);assert.equal(u.uWorld.value,background.uScene.value);
assert.deepEqual(u.uWorldUV.value.toArray(),[.75,.75,.5/1280,.5/640]);
assert.deepEqual(u.uCloudUV.value.toArray(),[.75,.75,.5/640,.5/320]);
assert.equal(u.uAirDepth.value,background.uCloudZ.value);
glass.mesh.onAfterRender();
for(const key of ['uWorld','uDepth','uAir','uAirDepth'])assert.equal(u[key].value,null);
background.uCloudSize.value.set(0,0);
glass.mesh.onBeforeRender();assert(u.uWorld.value&&!u.uCloudUV.value.x&&!u.uAir.value);
glass.mesh.onAfterRender();background=null;
glass.mesh.onBeforeRender();assert.equal(u.uWorldUV.value.x,0);
// Actual foreground canvas height selects the instance cap. Exposure and
// storm clocks are independent of resolution, including while paused.
air.precipitation=1;update(14);
for(const [height,count] of [[432,160],[720,192],[1080,228]]){
 glass.mesh.onBeforeRender({domElement:{height}});
 assert.equal(glass.mesh.geometry.instanceCount,count);
 assert.equal(u.uHeight.value,height);
 glass.mesh.onAfterRender();
}
update(14,business,true);assert.equal(glass.mesh.geometry.instanceCount,88);
glass.reset();update(20);update(20.3);
const level=glass.glass.z,stroke=sweep.x;
air.precipitation=0;update(20.5);
assert(glass.mesh.visible&&glass.glass.z<level&&sweep.x>stroke,'finish the stroke after a shower');
close(u.uDry.value,.2);
update(21.7);assert(!sweep.w);
update(25);assert(!glass.mesh.visible&&!glass.wetness);
Object.assign(air,{temperatureK:260,solidFraction:1,precipitation:1});
update(30);update(34);const packed=u.uFrost.value;
air.precipitation=0;update(39);
assert(glass.mesh.visible&&u.uFrost.value>0&&u.uFrost.value<packed);
assert.equal(glass.mesh.geometry.instanceCount,25);assert(!glass.refract);
const frozen=u.uFrost.value;update(39);assert.equal(u.uFrost.value,frozen);
air.temperatureK=287;update(51);
assert(!glass.mesh.visible&&!u.uFrost.value);
glass.dispose();
assert(!parent.children.length&&!glass.readBackground&&!glass.mesh.visible);
console.log('PASS windshield routes, pause, thaw, sweep, aircraft and wet-glass target lifetime');
