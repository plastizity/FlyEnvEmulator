// Advected sky, solar column and the same marine receivers with the
// global cloud renderer asleep underwater. No browser/GPU dependency.
import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.min.js';
import {R} from '../terrain.js';
import {WeatherSystem} from '../weather.js';
import {sampleSeaEnvironment,createOceanWaveFrame,writeOceanWaveFrame} from '../ocean-waves.js';
import {causticTrain} from '../water-optics.js';
import {findOceanSpawn,findSeaFront} from '../ocean-floor.js';
import {GlobalCloudDisplay} from '../global-cloud-display.js';
import {CloudVolumes} from '../cloud-volumes.js';
import {MarineLight,CoastalHorizon} from '../marine-light.js';
const v=()=>new T.Vector3(),weather=new WeatherSystem(35),clouds=new GlobalCloudDisplay();
const probe=new MarineLight(),tex=clouds.texture.image;
const front=findSeaFront(weather,0),core=findSeaFront(weather,0,true);
const home=findOceanSpawn();
const field=weather.renderField;
const snapshot=()=>JSON.stringify([weather._initializedAt,weather._cellCore,field.phase,field.drift,field.qLow.value,field.qMid.value,field.qHigh.value]);
weather.sample(home,123);
const before=snapshot();
for(const t of [0,123,245.1,3702]){
 const f=weather.projectionFrame(t,probe.scratch);
 for(const p of [home,front.unit,core.unit])for(const layer of ['low','mid','high']){
  const ref=weather.cloudDeckClassAt(p,t,layer),q=weather.projectedDeck(p,f,layer,{});
  for(const k of ['humidity','x','y','z','presence'])assert(Math.abs(q[k]-ref[k])<1e-10,layer+' '+k);
 }
}
assert.equal(snapshot(),before);
const u={uSeaShade:{value:new T.Vector4()},uSeaLight:{value:new T.Vector4()},uSeaBreeze:{value:new T.Vector4()},uSeaSky:{value:new T.Vector4()},
 uWAxisX:{value:v()},uWAxisZ:{value:v()}};
function sample(p,t,{enabled=true,underwater=false,mu=.86,az=0,quality='standard',mobile=false,shadows=null}={}){
 const pos=p.clone().multiplyScalar(R-(underwater?14:0));
 const x=u.uWAxisX.value.set(p.z,0,-p.x).normalize(),z=u.uWAxisZ.value.crossVectors(x,p).normalize();
 const lateral=Math.sqrt(1-mu*mu);
 const sun=p.clone().multiplyScalar(mu).addScaledVector(x,lateral*Math.cos(az)).addScaledVector(z,lateral*Math.sin(az));
 const env=sampleSeaEnvironment(weather,enabled,pos,t),look={cloudiness:env.cloudiness,haze:0};
 const direct=mu>0?1:0;
 const ef={simulationTimeS:t,world:{weatherEnabled:enabled},quality,renderRequest:{workPlan:{graphics:{mobile}}}};
 const daylight={intensity:direct?2.46*(1-.42*(underwater?0:env.cloudiness)):.13,color:new T.Color(1,.84,.7)};
 const ambient={groundColor:new T.Color(.04,.05,.06)},stats={};
 probe.update(ef,{state:{pos},env,underwater,h:underwater?-14:0},{direct,localWeatherFade:1,sunDot:mu},look,
  weather,tex,shadows,{displaySun:sun,daylight,ambient},u,stats);
 assert([...u.uSeaLight.value.toArray(),...u.uSeaBreeze.value.toArray(),...u.uSeaSky.value.toArray()].every(Number.isFinite));
 assert(u.uSeaShade.value.toArray().every(Number.isFinite));
 if(quality==='low'||mobile||!enabled||mu<0)assert.equal(u.uSeaShade.value.lengthSq(),0);
 assert(stats.sunTransmission>=0&&stats.sunTransmission<=1);
 assert.equal(stats.windMS,env.instantaneousWind.length());
 assert.equal(stats.rainMMH,env.rainRate);
 assert.equal(u.uSeaLight.value.z,.7*stats.seaKey);
 return {...stats,key:daylight.intensity,ground:ambient.groundColor.toArray()};
}
const wet=sample(core.unit,0),surface=sample(core.unit,0),version=probe.texture.version;
const pixels=probe.texture.image.data.slice();
assert(wet.reflectedClouds&&pixels.length===48*12*4);
assert(pixels.some((x,j)=>j%4<2&&x>40));
assert(wet.sunTransmission<.4&&wet.skyFill>.45&&wet.seaKey<wet.skyFill);
for(let j=0;j<8;j++)assert.deepEqual(sample(core.unit,0),surface);
assert.equal(probe.texture.version,version);
for(let t=1;t<30;t++)sample(core.unit,t*.1);
assert.notDeepEqual(probe.texture.image.data,pixels);
assert.deepEqual(sample(core.unit,0),wet);
assert.deepEqual(probe.texture.image.data,pixels);
const dive=sample(core.unit,0,{underwater:true});
assert(!dive.reflectedClouds);
assert(Math.abs(dive.sunTransmission-wet.sunTransmission)<1e-9);
const clear=sample(core.unit,0,{enabled:false});
assert.equal(clear.sunTransmission,1);assert.equal(clear.seaKey,1);
assert(!clear.reflectedClouds&&clear.skyFill>wet.skyFill&&clear.ground[2]>wet.ground[2]);
const night=sample(home,0,{mu:-.55});
assert(!night.reflectedClouds&&night.skyFill===0&&night.seaKey===0&&night.key===.13);
const low=sample(core.unit,0,{quality:'low'}),mobile=sample(core.unit,0,{mobile:true});
assert(!low.reflectedClouds&&!mobile.reflectedClouds);
const light=[];
for(let i=0;i<48;i++)light.push(sample(front.unit,0,{mu:.28,az:i*Math.PI/24}).sunTransmission);
const contrast=Math.max(...light)-Math.min(...light);
assert(contrast>.2,'project shadows along the solar bearing');
const normal=sample(home,0,{mu:1});
const centre=new T.Vector4(...home.toArray(),1),axis=new T.Vector4(...u.uWAxisX.value.toArray(),1/800);
const shadowed=sample(home,0,{mu:1,shadows:{uStormCentre0:{value:centre},uStormAxis0:{value:axis},uStormDims0:{value:new T.Vector4(2400,1/1700,5300,1)}}});
assert(shadowed.sunTransmission<normal.sunTransmission*.5);
// Put the vessel in a penumbra. Recover the two projected samples from
// the coefficients consumed by the water mesh and the benthos shader.
const eastBank=new T.Vector3(axis.x,axis.y,axis.z);
const shifted=home.clone().addScaledVector(eastBank,495/R).normalize();
centre.set(shifted.x,shifted.y,shifted.z,.87);
const edgeLight=sample(home,0,{mu:1,shadows:{uStormCentre0:{value:centre},uStormAxis0:{value:axis},
 uStormDims0:{value:new T.Vector4(2400,1/1700,5300,1)}}});
const fit=u.uSeaShade.value;
assert(fit.x<0&&fit.toArray().every(Number.isFinite));
const scale=.8,mid=edgeLight.sunTransmission;
for(const dist of [-132,132]){
 const v=probe.transmission(home,scale,0,eastBank,dist);
 assert(Math.abs(v-mid*(1.+dist*(fit.x+dist*fit.z)))<1e-9);
}
assert.equal(snapshot(),before,'optics must not publish weather time or outflow');
// The moving caustic sheet must have the same phase at a stationary
// seabed point when the origin and local tangent basis change together.
const east=v().set(home.z,0,-home.x).normalize(),south=v().crossVectors(east,home);
const air=sampleSeaEnvironment(weather,true,home,23),local=createOceanWaveFrame(),wave=new T.Vector4();
for(const band of [4,5]){
 let prev;
 for(const d of [0,15,-30,62]){
  const p=home.clone().addScaledVector(east,d/R).normalize();
  const ex=v().set(p.z,0,-p.x).normalize(),ez=v().crossVectors(ex,p);
  const offset=p.clone().sub(home).multiplyScalar(R);
  writeOceanWaveFrame(p,23,ex,ez,local,air);
  causticTrain(wave,local,band,1,ex,ez,east,south,offset);
  const atRock=Math.sin(wave.x*17+wave.y*8+wave.z);
  if(prev!=null)assert(Math.abs(prev-atRock)<.002,'caustic phase jumped on rebase');
  else prev=atRock;
  assert.equal(wave.w,local.amplitude[band]);
 }
}
// A detached fair-weather cell below a storm shelf is screened when
// the sun is above the shelf, then lights up as it emerges at the edge.
const system=new WeatherSystem(893),up=findSeaFront(system,0,true).unit;
const across=v().set(up.z,0,-up.x).normalize(),eye=up.clone().multiplyScalar(R+6);
const key=up.clone(),cells=new CloudVolumes(new T.Scene(),key,system);
function lightAt(slope){
 key.copy(up).addScaledVector(across,slope).normalize();
 cells.update(eye,eye,1.3,true);
 return cells.group.children.filter(m=>m.visible).map(m=>[m.name,m.material.uniforms.uStormCover.value]);
}
const noon=lightAt(-.39),edge=lightAt(6);
assert.deepEqual(noon.map(a=>a[0]),edge.map(a=>a[0]));
assert(noon.some(([name,f])=>name.startsWith('cumulonimbus')&&f===0));
assert(noon.some(([name,f],i)=>name.startsWith('humilis')&&f>.5&&edge[i][1]<.02));
assert.deepEqual(lightAt(-.39),noon);
cells.dispose();
// This foggy departure looks into a high ridge. Check that pausing,
// looking through a different window or diving cannot reopen the beam.
{
 const {elevation}=await import('../terrain.js');
 const {WeatherPresentation}=await import('../weather-presentation.js');
 const mist=new WeatherSystem(248),u0=findSeaFront(mist).unit;
 const sun=v().set(.26595301478252503,.2822393555520543,.9217428817765001);
 const mu=sun.dot(u0),pos=u0.clone().multiplyScalar(R+10);
 const sea=sampleSeaEnvironment(mist,true,pos,0);
 const scene=new T.Scene(),sky=new WeatherPresentation(scene,mist);
 const look=sky.visualState(pos,0,0,true,0);
 assert(look.fog>.94&&look.visibility<390&&mu>.12&&mu<.13);
 const ef={simulationTimeS:0,world:{weatherEnabled:true},quality:'low',renderRequest:{workPlan:{graphics:{mobile:true}}}};
 function test(wet,enabled=true){
  const daylight={intensity:2.46,color:new T.Color(1,.8,.7)},ambient={groundColor:new T.Color()},stats={};
  ef.world.weatherEnabled=enabled;
  const state={pos:u0.clone().multiplyScalar(R+(wet?-9:2))};
  probe.update(ef,{state,env:sea,underwater:wet,h:wet?-9:2},{direct:1,localWeatherFade:1,sunDot:mu},wet?{}:look,
    mist,tex,null,{displaySun:sun,daylight,ambient},u,stats);
  return stats;
 }
 const marineFog=test(false);
 assert(marineFog.seaKey<.08&&marineFog.sunTransmission>0);
 assert(Math.abs(marineFog.surfaceFog-look.fog)<.0001);
 assert.equal(marineFog.sunTransmission,test(true).sunTransmission);
 let count=0;
 mist.setSurfaceSampler(p=>{count++;return elevation(p);});
 const shaded=test(false),reads=count;
 assert(reads>20&&reads<58&&shaded.skyFill>.5);
 assert.equal(shaded.shoreTransmission,0);
 assert.equal(shaded.seaKey,0);
 assert.equal(test(true).seaKey,0);
 assert.equal(test(false,false).shoreTransmission,0);
 assert.equal(count,reads,'vessel altitude does not move the coastal horizon');
 // The open ocean cannot cast a second planetary shadow. A very
 // distant, low island drops below a curved horizon.
 const horizon=new CoastalHorizon();
 const distant=p=>p.distanceTo(u0)*R>45000?70:0;
 assert.equal(horizon.transmission(u0,sun,distant),1);
 const peak=p=>Math.abs(p.distanceTo(u0)*R-5000)<720?620:0;
 const tangent=sun.clone().addScaledVector(u0,-mu).normalize();
 const along=k=>horizon.transmission(u0,tangent.clone().addScaledVector(u0,k).normalize(),peak);
 assert.equal(along(.07),0);
 assert.equal(along(.19),1);
 const twilight=Array.from({length:91},(_,i)=>along(.09+i*.001));
 assert(twilight.some(v=>v>.05&&v<.95)&&twilight.every((v,i)=>!i||v>=twilight[i-1]));
 assert.equal(horizon.transmission(u0,sun,()=>0),1);
 sky.dispose();
}
probe.dispose();clouds.dispose();
console.log('PASS sea light, ray contrast',contrast.toFixed(3),'core direct / fill',wet.seaKey.toFixed(3),wet.skyFill.toFixed(3),'pause, rewind, weather toggle, moon, underwater, mobile');
