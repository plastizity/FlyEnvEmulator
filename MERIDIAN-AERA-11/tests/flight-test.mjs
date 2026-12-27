// Run from any folder: node tests/flight-test.mjs   (no npm, no extra packages)
import assert from 'node:assert/strict';
import {Flight, FLIGHT_RADIUS as R} from '../flight.js';
import {elevation as realTerrain} from '../terrain.js';
import {Vector3 as V, Quaternion as Q} from '../vendor/three.module.min.js';
const equator=new V(1,0,0),Nose=new V(0,0,-1),Starboard=new V(1,0,0),Up=new V(0,1,0);
const flat=()=>0, dt=1/120, deg=180/Math.PI;const results=[];
function test(name,fn){const detail=fn();results.push({name,...detail});console.log('PASS',name,detail||'');}
function finite(f){assert.ok([...f.pos.toArray(),...f.vel.toArray(),...f.q.toArray(),f.pitchAngle,f.bank,f.heading,f.lat,f.lon,f.agl].every(Number.isFinite));assert.ok(Math.abs(f.q.length()-1)<1e-10);}
function fly(f,sec,c={},ground=flat,t=dt){for(let i=0;i<Math.round(sec/t);i++){f.step(t,c,ground);finite(f);}return f;}
function reset(heading=90,alt=3500){return new Flight().reset(equator,heading,alt);}
function round(x,d=3){return +x.toFixed(d);}
test('right-handed navigation and metre scale',()=>{let f=reset(90);assert.ok(Math.abs(f.pos.length()-(R+3500))<1e-5);fly(f,2);assert.ok(f.lon>0&&Math.abs(f.lat)<.001);assert.ok(Math.abs(f.heading-90)<.01);for(const y of [-1,1]){f=new Flight().reset(new V(0,y,0),0,3500);fly(f,.2);finite(f);}return {eastHeadingDeg:round(reset(90).heading)};});
test('hands-off trim with curved Earth',()=>{const f=reset(),baseline=f.speed;fly(f,120);assert.ok(Math.abs(f.altitude-3500)<10);assert.ok(Math.abs(f.speed-baseline)<.2);return {altitudeChangeM:round(f.altitude-3500),speedChangeMps:round(f.speed-baseline)};});
test('positive rudder turns right, right stick banks right, pull raises nose',()=>{let f=reset(0);fly(f,2,{yaw:1});const heading=f.heading;assert.ok(heading>8&&heading<40);f=reset(0);fly(f,.8,{roll:1});const bank=f.bank;assert.ok(bank>35&&bank<90);f=reset(0);fly(f,1,{pitch:1});assert.ok(f.pitchAngle>15);return {heading:round(heading),bank:round(bank),pitch:round(f.pitchAngle)};});
test('continuous full roll, no quaternion jump',()=>{const f=reset(0),dq=new Q(),lastAxis=new V(),axis=new V();let swept=0,inverted=false,minDot=1;
 for(let i=0;i<5/dt;i++){dq.copy(f.q);lastAxis.copy(Starboard).applyQuaternion(f.q);f.step(dt,{roll:1},flat);finite(f);minDot=Math.min(minDot,Math.abs(dq.dot(f.q)));swept+=axis.copy(Starboard).applyQuaternion(f.q).angleTo(lastAxis);inverted||=Math.abs(f.bank)>170;}
 assert.ok(swept*deg>360&&inverted&&minDot>.999);return {axisTravelDeg:round(swept*deg),inverted};});
test('display aircraft: full inside loop passes both verticals and inversion',()=>{const f=new Flight('fighter').reset(equator,0),a=new V(),b=new V(),r=new V(),up=new V(),q=new Q();let sum=0,maxPitch=-90,minPitch=90,minUp=1,minDot=1;
 for(let i=0;i<31/dt;i++){a.copy(Nose).applyQuaternion(f.q);q.copy(f.q);f.step(dt,{pitch:1,throttleUp:true,afterburner:true},flat);finite(f);minDot=Math.min(minDot,Math.abs(q.dot(f.q)));sum+=b.copy(Nose).applyQuaternion(f.q).angleTo(a);minUp=Math.min(minUp,up.copy(Up).applyQuaternion(f.q).dot(r.copy(f.pos).normalize()));maxPitch=Math.max(maxPitch,f.pitchAngle);minPitch=Math.min(minPitch,f.pitchAngle);}
 assert.ok(!f.crashed&&sum*deg>360&&maxPitch>89&&minPitch< -89&&minUp<-0.99&&minDot>.999);return {noseTravelDeg:round(sum*deg),maxPitch:round(maxPitch),minPitch:round(minPitch)};});
test('low speed causes sink; AoA crosses the stall threshold, then recovers in a nose drop',()=>{const f=reset();f.vel.multiplyScalar(.20);let sawStall=false,peakAoA=-180;
 for(let i=0;i<1.5/dt;i++){f.step(dt,{},flat);finite(f);sawStall||=f.stalled;peakAoA=Math.max(peakAoA,f.aoa);}
 assert.ok(sawStall&&peakAoA>=f.stallAngleDeg&&f.pitchAngle< -20&&f.verticalSpeed< -5);
 assert.ok(!f.stalled&&f.aoa<f.stallAngleDeg*.96);return {peakAoADeg:round(peakAoA),finalAoADeg:round(f.aoa),pitch:round(f.pitchAngle),verticalMps:round(f.verticalSpeed)};});
test('separate throttle and aerodynamic brake affect energy',()=>{const a=reset(),b=reset(),c=reset();fly(a,4,{throttleUp:true});fly(b,4,{throttleDown:true});fly(c,4,{brake:true});assert.equal(a.throttle,1);assert.equal(b.throttle,0);assert.ok(a.speed>b.speed+2&&c.speed<b.speed-1);return {fullMps:round(a.speed),idleMps:round(b.speed),brakeMps:round(c.speed)};});
test('touchdown, overspeed, sink, bank, reset and wheel departure',()=>{const result={};
 for(const [name,spd,sink,bank]of[['gentle',40,1,0],['speed',90,3,0],['sink',35,13,0],['attitude',28,1,60]]){
 const f=reset(90,2);f.vel.normalize().multiplyScalar(spd).addScaledVector(equator,-sink);
 if(bank)f.q.multiply(new Q().setFromAxisAngle(Nose,bank/deg));
 fly(f,.8);if(name==='gentle'){assert.ok(f.grounded&&!f.crashed);result.gentle='landed'; fly(f,12,{throttleUp:true});fly(f,10,{pitch:.25,throttleUp:true});assert.ok(!f.grounded&&!f.crashed&&f.agl>5);}
 else {assert.ok(f.crashed);assert.equal(f.lastImpact.reason,name);result[name]=f.lastImpact.reason;const init=f.pos.clone();f.step(.2,{pitch:1},flat);assert.equal(init.distanceTo(f.pos),0);f.reset(equator);assert.ok(!f.crashed&&!f.grounded&&f.throttle>0&&f.agl>3000);}}
 return result;});
test('terrain height, not sea radius, is collision datum',()=>{const f=reset(0,1401.9);f.vel.normalize().multiplyScalar(40).addScaledVector(equator,-15);fly(f,.5,{},()=>1400);assert.ok(f.crashed&&Math.abs(f.agl-1.65)<1e-5);return {groundM:1400,impactHeightMSL:round(f.altitude)};});
test('continuous 100 m to 400 km and back to controllable flight',()=>{const f=reset(0,100);let prev=f.altitude,maxIncrement=0;for(let i=0;i<1400;i++){f.step(.1,{boost:true},flat);finite(f);maxIncrement=Math.max(maxIncrement,f.altitude-prev);assert.ok(f.altitude>=prev-1e-4&&f.altitude-prev<810);prev=f.altitude;}
 assert.equal(f.assist,'orbit');assert.ok(Math.abs(f.altitude-400000)<.01&&f.speed>7600&&f.speed<7750);
 const orbitalSpeed=f.speed;for(let i=0;i<1700;i++){f.step(.1,{descend:true},flat);finite(f);assert.ok(f.altitude>99.99&&prev-f.altitude<810);prev=f.altitude;}
 assert.equal(f.assist,'low');f.step(dt,{},flat);assert.equal(f.assist,'off');fly(f,5);assert.ok(!f.crashed&&Math.abs(f.agl-100)<5);return {maxIncrementMPer0_1s:round(maxIncrement),orbitalSpeedMps:round(orbitalSpeed),postReturnAGL:round(f.agl)};});
test('100 m AGL following real elevated terrain at 50°N 70°W',()=>{
 const lat=50/deg,lon=-70/deg,p=new V(Math.cos(lat)*Math.cos(lon),Math.sin(lat),-Math.cos(lat)*Math.sin(lon));
 const f=new Flight().reset(p,90,realTerrain(p)+1050);let low=Infinity,high=-Infinity,hLow=Infinity,hHigh=-Infinity;
 for(let i=0;i<600;i++){f.step(.1,{descend:true},realTerrain);finite(f);if(i>180){const g=realTerrain(f.pos.clone().normalize());hLow=Math.min(hLow,g);hHigh=Math.max(hHigh,g);low=Math.min(low,f.agl);high=Math.max(high,f.agl);}}
 assert.ok(hLow>2000&&hHigh-hLow>50&&low>93&&high<108&&!f.crashed);
 return {terrainMinM:round(hLow),terrainMaxM:round(hHigh),aglMinM:round(low),aglMaxM:round(high)};});
test('400 km normal ballistic orbit makes one unbroken lap',()=>{const f=reset(90,400000),period=2*Math.PI*(R+400000)/f.speed;let lo=Infinity,hi=-Infinity;const step=.23;for(let elapsed=0;elapsed<period;elapsed+=step){f.step(Math.min(step,period-elapsed),{},flat);finite(f);lo=Math.min(lo,f.altitude);hi=Math.max(hi,f.altitude);}
 assert.ok(Math.abs(f.lon)<.005&&Math.abs(f.lat)<1e-6&&hi-lo<1.0&&!f.stalled&&!f.crashed);return {periodMinutes:round(period/60),minAltitudeM:round(lo),maxAltitudeM:round(hi),closureDegrees:round(f.lon,6)};});
console.log(results.length+' flight checks passed.');
