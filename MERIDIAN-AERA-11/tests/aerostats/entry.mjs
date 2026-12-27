import assert from 'node:assert/strict';
import {bootEntry} from '../review-v23.3/adaptive-entry-fixture.mjs';
for(const mobile of [false,true]){
 const h=await bootEntry({mobile,sensorKind:'none',href:'https://meridian.test/?seed=1867981682&weatherSeed=1234&renderAudit=1'}),s=h.sim;
 const pause=async()=>{for(let i=0;i<8;i++)await Promise.resolve()};
 const click=async q=>{h.click(q,mobile?'touch':'mouse');await pause();h.advance(3)};
 const key=(type,code)=>window.dispatchEvent({type,code,key:code,preventDefault(){},target:window,isTrusted:true});
 for(const [i,id] of ['hot-air-balloon','lz-127'].entries()){
  if(i===0){await click('[data-aircraft="'+id+'"]');await click('[data-do="start"]')}
  else {s.changeAircraft(id);h.advance(8)}
  const f=s.flight;assert(s.started&&f.aerostat);assert.equal(f.profile.id,id);const p=f.throttle;
  key('keydown','ShiftLeft');h.advance(24);key('keyup','ShiftLeft');assert(f.throttle>p);
  key('keydown','KeyC');h.advance(2);key('keyup','KeyC');h.advance(2);
  assert(s.vehiclePresentation.plane.visible);assert.equal(s.effectAudit.jetEffects.portCount,0);assert.equal(s.effectAudit.airflow.mesh.visible,false);
  key('keydown','KeyF');key('keyup','KeyF');h.advance(3);assert.equal(s.effectAudit.airflow.mesh.visible,false);
  console.log(mobile?'touch UI fixture':'desktop UI fixture',id,f.time.toFixed(3),f.altitude.toFixed(1));
 }
 s.changeAircraft('trainer');h.advance(4);assert(!s.flight.aerostat);s.changeAircraft('speedboat');h.advance(3);assert(s.flight.marine);assert(!s.flight.aerostat);
}
