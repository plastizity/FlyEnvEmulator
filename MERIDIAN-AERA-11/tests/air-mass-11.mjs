import assert from 'node:assert/strict';
import {Vector3} from '../vendor/three.module.min.js';
import {Flight,FLIGHT_RADIUS as R} from '../flight.js';
import {FlightAir,airProperties,groundEffect,windComponents} from '../flight-air.js';
import {AircraftShadow} from '../aircraft-shadow.js';
import {densityAt} from '../profiles.js';

const up=new Vector3(1,0,0),wind=new Vector3(0,0,-12);
const near=(a,b,eps=1e-8)=>assert(Math.abs(a-b)<eps,`${a} vs ${b}`);
const air=(t,rh=0,h=0)=>airProperties(h,t,rh);
near(air(288.15).densityFactor,1,.0001);
near(air(255.65,0,5000).densityFactor*densityAt(5000),.736,.001);
near(air(216.65,0,11000).densityFactor*densityAt(11000),.364,.001);
assert(air(300).densityFactor>air(300,.85).densityFactor);
assert(air(300).soundFactor<air(300,.85).soundFactor);
assert(air(268).densityFactor>air(299).densityFactor);
assert.deepEqual(air(250,.5,20000),{densityFactor:1,soundFactor:1});
for(const altitude of [11000,18000]){
  const l=air(224,.7,altitude-.001),r=air(224,.7,altitude+.001);
  near(l.densityFactor,r.densityFactor,.00001);near(l.soundFactor,r.soundFactor,.00001);
}
const sample=(slope,agl,flow=wind)=>{
  const weather={sample(p,t,out={}){
    out.wind??=new Vector3();
    out.wind.copy(flow).addScaledVector(up,.5);
    return Object.assign(out,{humidity:.5,temperatureK:285,verticalWind:.5});
  }};
  const source=new FlightAir(weather,p=>1600-p.z*R*slope);
  const pos=up.clone().multiplyScalar(R+1600+agl);
  const a=source.sample(pos,0),v=a.wind;
  assert.equal(source.sample(pos,1,a),a);assert.equal(a.wind,v);
  near(a.wind.dot(up),a.verticalWind);
  near(a.wind.z,flow.z);
  return a;
};
const rising=sample(.2,100),falling=sample(-.2,100);
assert(rising.terrainWind>1.9&&rising.terrainWind<2.4);
near(rising.terrainWind,-falling.terrainWind);
near(sample(.2,2050).terrainWind,0);near(sample(0,50).terrainWind,0);
near(sample(.2,40,new Vector3(0,10,0)).terrainWind,0);
assert(sample(.2,1300).terrainWind<rising.terrainWind);
assert(sample(7,300).terrainWind<=4);
const cold=air(271,.2,1700),hot=air(297,.9,1700);
for(const id of ['trainer','business','turboprop','airliner','concorde']){
  const fresh=a=>new Flight(id).reset(up,90,1700,wind,a);
  const f=fresh(cold),hotFlight=fresh(hot);
  assert(f.airspeed<hotFlight.airspeed);
  const start=f.altitude;
  for(let i=0;i<600;i++)f.step(1/120,{air:cold,wind});
  near(f.altitude,start,.03);
  assert(f.density>hotFlight.density);
  const low=fresh(cold),high=fresh(cold);
  low.step(1/120,{air:cold,wind},()=>1700-f.profile.clearance-1);
  high.step(1/120,{air:cold,wind},()=>1550);
  assert(low.groundEffect>0&&high.groundEffect===0);
  assert(low.speed>high.speed);near(low.thrustN,high.thrustN);
  const climb=fresh(cold),sink=fresh(cold);
  for(let i=0;i<120;i++){
    climb.step(1/120,{air:cold,wind:rising.wind});
    sink.step(1/120,{air:cold,wind:falling.wind});
  }
  assert(climb.altitude>sink.altitude);
}
assert.equal(groundEffect(40,30,1,0),0);
assert.equal(groundEffect(1,30,-1,0),0);
assert.equal(groundEffect(1,30,1,1),0);
near(groundEffect(2,32,1,0),.5);
const fromRight=windComponents(-8,-3,0,{});
near(fromRight.headwind,3);near(fromRight.crosswind,8);
const eastbound=windComponents(5,11,90,{});
near(eastbound.headwind,-5);near(eastbound.crosswind,11);
const normal=new Flight('trainer').reset(up,90,1700,wind,{});
normal.step(1/120,{air:{densityFactor:NaN,soundFactor:0},wind});
near(normal.density,densityAt(normal.altitude));assert(Number.isFinite(normal.mach));
const legacy=new Flight('fighter').reset(up,90,1700,wind,cold);
legacy.step(1/120,{air:cold,wind});
near(legacy.density,densityAt(legacy.altitude));assert.equal(legacy.groundEffect,0);
const shadow=new AircraftShadow(),f=new Flight('trainer').reset(up,90,28);
const eye=f.pos.clone().add(new Vector3(0,0,25)),sun=new Vector3(.8,.6,0);
shadow.update(f,eye,sun);
const u=shadow.uniforms;
assert(u.uShadowAircraft.value.w>.9);
const point=f.pos.clone().addScaledVector(sun,-35),toEye=eye.clone().sub(point);
const delta=new Vector3().copy(u.uShadowAircraft.value).sub(toEye);
near(-delta.dot(u.uWingNormal.value),35);
near(delta.addScaledVector(sun,35).length(),0);
shadow.update(f,eye,sun.clone().negate());assert.equal(u.uShadowAircraft.value.w,0);
shadow.update(null,eye,sun);assert.equal(u.uShadowAircraft.value.w,0);
console.log('PASS moist air, windward/lee response, civil trim, induced drag and shadow projection');
