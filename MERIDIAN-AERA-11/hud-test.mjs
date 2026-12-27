// Deterministic unit controls for the display frame and unit conversion.
import assert from 'node:assert/strict';
import { Vector3, Quaternion, Matrix4 } from './vendor/three.module.min.js';
import { Flight } from './flight.js';
import { instruments } from './hud.js';
const near=(a,b,t=1e-7)=>assert.ok(Math.abs(a-b)<t,'expected '+b+'; got '+a);
const f=new Flight();
for(const h of [0,33,90,179,180,270,359]){
  f.reset(new Vector3(1,0,0),h,3500);
  const t=instruments(f);near((t.heading-h+540)%360-180,0,1e-5);near(t.lat,0);near(t.lon,0);near(t.roll,0);
}
f.reset(new Vector3(0,0,-1),0,100);
near(instruments(f).lon,90);
f.reset(new Vector3(0,0,1),0,100);
near(instruments(f).lon,-90);
f.reset(new Vector3(1,0,0),90,400000);
f.q.setFromRotationMatrix(new Matrix4().makeBasis(new Vector3(0,-1,0),new Vector3(1,0,0),new Vector3(0,0,1)));
const neutral=f.q.clone();let t=instruments(f);near(t.pitch,0);near(t.roll,0);near(t.heading,90);near(t.altFt,400000/.3048,1e-5);
f.q.copy(neutral).multiply(new Quaternion().setFromAxisAngle(new Vector3(0,0,1),-Math.PI/4));near(instruments(f).roll,45);
f.q.copy(neutral).multiply(new Quaternion().setFromAxisAngle(new Vector3(1,0,0),Math.PI/6));near(instruments(f).pitch,30);
f.q.copy(neutral).multiply(new Quaternion().setFromAxisAngle(new Vector3(1,0,0),Math.PI/2));assert.ok(Number.isNaN(instruments(f).heading));
f.vel.set(10,0,0);
const stillAir={pos:f.pos,vel:f.vel,q:f.q,throttle:f.throttle};
t=instruments(stillAir);near(t.vsFpm,10*60/.3048);near(t.speedKt,10*3600/1852);
assert.ok(Number.isNaN(instruments({...stillAir,mach:22}).mach),'no aerodynamic Mach indication at orbital altitude');
const wind={...stillAir,pos:new Vector3(6372000,0,0),airspeed:32,mach:.22,thrustN:2340};
t=instruments(wind);near(t.speedKt,32*3600/1852);near(t.vsFpm,10*60/.3048);near(t.mach,.22);near(t.thrustKN,2.34);
near(instruments({...wind,airspeed:0}).speedKt,0);near(instruments({...wind,airspeed:NaN}).speedKt,10*3600/1852);
near(instruments({...wind,airspeed:-1}).speedKt,10*3600/1852);
assert.ok(Number.isNaN(instruments({...wind,mach:-1,thrustN:-1}).mach));assert.ok(Number.isNaN(instruments(stillAir).thrustKN));
f.reset(new Vector3(0,1,0),0,100);assert.ok(Number.isNaN(instruments(f).heading));
console.log('PASS: HUD 7 headings, longitudes ±90°, 400 km altitude, +45° bank, +30° pitch, vertical/polar heading, TAS distinct from ground velocity/vertical speed, Mach and kN.');
