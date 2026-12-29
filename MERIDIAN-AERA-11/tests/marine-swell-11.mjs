// Shared six-wave field, weather history and actual hull contact.
// Run with node tests/marine-swell-11.mjs
import assert from 'node:assert/strict';
import {Vector3 as V} from '../vendor/three.module.min.js';
import {R} from '../terrain.js';
import {WeatherSystem} from '../weather.js';
import {MarineState} from '../marine-physics.js';
import {buildMarineModel} from '../marine-models.js';
import {
 GERSTNER_MODES,configureSea,createSeaEnvironment,createOceanWaveFrame,evaluateOceanFrame,
 mixSeaHistory,sampleOceanWaves,sampleSeaEnvironment,writeOceanWaveFrame
} from '../ocean-waves.js';

const near=(a,b,e)=>assert(Math.abs(a-b)<e,`${a} / ${b} (tolerance ${e})`);
const axis=new V(0,1,0),equator=new V(1,0,0),rad=Math.PI/180;
const coast=new V(.81948467617766,.51309189893828,-.25530681297981).normalize();
const front=new V(.81920419509447,.51147003224251,-.25942801093457).normalize();
const wind=new V(),x=new V(),z=new V(),frame=createOceanWaveFrame();
const vector=m=>new V(m.kx,m.ky,m.kz).normalize();
function chart(u,t,sea){
 x.crossVectors(axis,u).normalize();z.crossVectors(x,u).normalize();
 return writeOceanWaveFrame(u,t,x,z,frame,sea);
}

// The old storm is still in the long waves when the local wind reverses.
// No additional calls to the weather provider for spray or short waves.
const times=[],wx={seed:77,sample(pos,time,out){
 times.push(time);
 const now=time===300;
 out.wind.set(9,now?-5:12,0);
 out.storm=out.extreme=out.cloudiness=now?0:1;
 out.gust=now?7:2;out.rainRate=now?6:41;
 return out;
}};
const history=sampleSeaEnvironment(wx,true,equator,300);
assert.deepEqual(times,[60,225,300]);
near(history.windSpeed,.62*12+.38*5,1e-12);
near(history.cloudiness,.62,1e-12);
assert(history.seaWind.y>.99&&history.instantaneousWind.y===-5);
near(history.instantaneousWind.x,0,1e-12);
assert.equal(history.rainRate,6);
const calm=sampleSeaEnvironment(wx,false,equator,300);
assert.equal(times.length,3);
assert(!calm.instantaneousWind.lengthSq()&&!calm.cloudiness&&!calm.rainRate);
assert(history.significantHeight>calm.significantHeight&&history.meanPeriod>calm.meanPeriod);
const mixed=mixSeaHistory(createSeaEnvironment(),history,calm,.5);
near(mixed.instantaneousWind.y,-2.5,1e-12);near(mixed.rainRate,3,1e-12);

// Hold horizontal wind constant to isolate cloud and storm forcing.
function windSea(cloudiness,storm){
 const source={sample(pos,time,out){
  out.wind.set(0,8,0);
  out.cloudiness=cloudiness;out.storm=out.extreme=storm;
  return out;
 }};
 return sampleSeaEnvironment(source,true,equator,300);
}
const clear=windSea(0,0),overcast=windSea(1,0),squall=windSea(1,1);
assert(clear.significantHeight<overcast.significantHeight&&overcast.significantHeight<squall.significantHeight);
assert(clear.whitecap<overcast.whitecap&&overcast.whitecap<squall.whitecap);

// At this location the two longest trains are parallel. Their crests
// propagate through the group at roughly twice the group speed.
const a=vector(GERSTNER_MODES[0]),b=vector(GERSTNER_MODES[1]);
const up=a.clone().sub(b).normalize(),along=a.clone().add(b).normalize();
for(const m of GERSTNER_MODES)near(m.omega*m.omega*m.invK,9.81,1e-12);
writeOceanWaveFrame(up,0,along,new V().crossVectors(up,along),frame,calm);
const group=(frame.omega[1]-frame.omega[0])/(frame.kX[1]-frame.kX[0]);
const crest=(frame.omega[1]+frame.omega[0])/(frame.kX[1]+frame.kX[0]);
near(group/crest,.5,.02);
chart(coast,0,calm);
const projected=2*Math.PI/Math.hypot(frame.kX[3],frame.kZ[3]);
near(projected,25,1);

// A gust redistributes the short-wave variance without rotating any phase
// or changing the long swell. A full circle returns to the original sea.
const gust=createSeaEnvironment();
gust.strength=.76;gust.storm=.7;gust.gust=10;
let phases,base,min=Infinity,max=0,hs;
for(let j=0;j<=72;j++){
 const angle=2*Math.PI*j/72;
 gust.instantaneousWind.set(0,14*Math.cos(angle),14*Math.sin(angle));
 configureSea(gust,equator,11);chart(equator,48,gust);
 if(!j){phases=frame.phase.slice();base=frame.amplitude.slice();hs=gust.significantHeight;}
 assert.deepEqual(frame.phase,phases);
 near(gust.significantHeight,hs,1e-12);
 for(let k=0;k<3;k++)near(frame.amplitude[k],base[k],1e-12);
 min=Math.min(min,frame.amplitude[4]);max=Math.max(max,frame.amplitude[4]);
}
assert(max>min*1.5);
for(let k=0;k<6;k++)near(frame.amplitude[k],base[k],1e-12);

// Test both poles of each wave train, the date line and a spread of
// latitudes. Compare a fixed local rendering patch to absolute samples.
const points=[coast,front,new V(-1,0,0)];
for(const m of GERSTNER_MODES)points.push(vector(m),vector(m).negate());
for(let i=0;i<96;i++){
 const y=1.8*(i+.5)/96-.9,r=Math.sqrt(1-y*y),l=2.399963*i;
 points.push(new V(r*Math.cos(l),y,r*Math.sin(l)));
}
let alignment=0,cases=0,maxError=0;
const sea=createSeaEnvironment(),q=new V(),sample={},value={};
sea.strength=sea.storm=1;sea.windSpeed=22;sea.gust=14;
for(const [i,u] of points.entries()){
 const t=86399.95+.1*i;
 chart(u,t,sea);
 for(let j=0;j<16;j++){
  const angle=j*Math.PI/8,dx=Math.cos(angle),dz=Math.sin(angle);
  wind.copy(x).multiplyScalar(dx).addScaledVector(z,dz);
  sea.seaWind.copy(wind);sea.instantaneousWind.copy(wind).multiplyScalar(22);
  configureSea(sea,u,i);chart(u,t,sea);
  assert(sea.maxMapDerivative<.4);
  let energy=0,downwind=0;
  for(let k=3;k<6;k++){
   const K=Math.hypot(frame.kX[k],frame.kZ[k]),slope=K*frame.amplitude[k];
   energy+=slope*slope;
   downwind-=frame.amplitude[k]*slope*(dx*frame.kX[k]+dz*frame.kZ[k]);
  }
  alignment+=downwind/energy;cases++;
  evaluateOceanFrame(frame,0,0,value);
  assert(value.det>.5&&value.mapResidualM<.001);
  near(value.height,sampleOceanWaves(u,t,sample,sea).height,1e-9);
  const at=d=>sampleOceanWaves(q.copy(u).addScaledVector(x,d/R).normalize(),t,sample,sea).height;
  near(value.slopeX,(at(.01)-at(-.01))/.02,.0003);
  evaluateOceanFrame(frame,50,0,value);
  maxError=Math.max(maxError,Math.abs(value.height-at(50)));
 }
}
assert(alignment/cases>.38&&maxError<.001);

// Fixed storm input isolates integration step size. Accelerate into the
// swell, then cross successive crests at full power at 30 and 120 Hz.
const weather=new WeatherSystem(893),gas={throttleUp:true};
function boat(id='speedboat'){
 const s=new MarineState(id,()=>200,front).reset(front,315);
 s.setOceanEnvironment(weather,true,3600);return s;
}
const slow=boat(),fast=boat();
for(let i=0;i<1200;i++){slow.step(1/60,gas);fast.step(1/60,gas);}
const h=1/30,k=h/4,arm=.32*slow.profile.length,mount=buildMarineModel('speedboat').camera.seat;
let drops=0,delta=0,tilt=0,seat=Infinity;
for(let i=0;i<600;i++){
 const oldImmersion=slow.bowImmersion,oldSpeed=slow.bowEntrySpeed;
 slow.step(h,gas);
 for(let j=0;j<4;j++){
  const before=fast.heaveRate;
  fast.step(k,gas);
  const acceleration=(fast.heaveRate-before)/k;
  assert(acceleration>=-9.81-1e-8);
  if(acceleration< -9.80)drops++;
 }
 delta=Math.max(delta,Math.abs(fast.heave-slow.heave));
 tilt=Math.max(tilt,Math.abs(fast.wavePitch-slow.wavePitch),Math.abs(fast.waveRoll-slow.waveRoll));
 near((slow.bowImmersion-oldImmersion)/h,.5*(slow.bowEntrySpeed+oldSpeed),.04);
 const u=slow.pos.clone().normalize(),env=slow.seaEnvironment;
 x.set(0,0,-1).applyQuaternion(slow.q).projectOnPlane(u).normalize();
 z.crossVectors(x,u).normalize();
 writeOceanWaveFrame(u,slow.time,x,z,frame,env);evaluateOceanFrame(frame,arm,0,value);
 near(slow.bowImmersion,value.height-slow.altitude-arm*Math.tan(slow.pitchAngle*rad),1e-7);
 near(slow.bowSideSlope,value.slopeZ+Math.tan(slow.bank*rad)/Math.cos(slow.pitchAngle*rad),1e-7);
 q.fromArray(mount).applyQuaternion(slow.q).add(slow.pos);
 seat=Math.min(seat,q.length()-R-sampleOceanWaves(q.normalize(),slow.time,sample,env).height);
}
assert(drops>10&&delta<.015&&tilt<.05&&seat>.25);

const yacht=boat('yacht'),initial=yacht.seaEnvironment.amplitudes.slice();
const off=yacht.setOceanEnvironment(weather,false,3600);
assert.deepEqual(initial,off.amplitudes);
yacht.setOceanEnvironment(weather,false,3609);
assert(!off.instantaneousWind.lengthSq()&&!off.cloudiness&&!off.rainRate);
// During a turn the spray root also sweeps sideways across the waves.
for(let i=0;i<360;i++){
 const before=yacht.bowImmersion,speed=yacht.bowEntrySpeed;
 yacht.step(k,{yaw:1});
 if(i>120)near((yacht.bowImmersion-before)/k,.5*(speed+yacht.bowEntrySpeed),.001);
}
assert(yacht.bank-yacht.waveRoll>1);
for(let i=0;i<900;i++)yacht.step(1/60,{yaw:1,brake:true});
near(yacht.bank,yacht.waveRoll,.001);
const sub=boat('sub');
for(let i=0;i<360;i++)sub.step(1/60,{});
assert.equal(sub.heave,0);assert.equal(sub.bowEntrySpeed,0);
for(let i=0;i<540;i++)sub.step(1/60,{pitch:1});
assert.equal(sub.depth,0);assert.equal(sub.waveRoll,0);
near(sub.heave,sub.waveHeight,1e-12);
console.log({cases,projectedWavelengthM:projected,windAlignment:alignment/cases,
 maxErrorAt50m:maxError,stormHeaveDeltaM:delta,stormAttitudeDeltaDeg:tilt,minimumSeatClearanceM:seat});
