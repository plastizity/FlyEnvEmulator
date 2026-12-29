// Use the actual menu and key handlers, including the application startup
// URL, with the offline traversal renderer. Full WebGL tests live separately.
import assert from 'node:assert/strict';
import {bootEntry} from './entry-dom-fixture.mjs';

const roster=['bush','reefpod','tug','aerobat','bathyscaphe','foil','sailplane','mantis','outrigger','business'];
const {sim:s,hudRoot:h,frame,trigger}=await bootEntry({href:'file:///offline.html?aircraft=bush&view=cockpit&terrainSite=coast&seed=893&weatherSeed=893'});
const act=k=>h.querySelector('[data-do="'+k+'"]').click();
const frames=n=>{while(n--)frame();assert(!s.aera.snapshot().stopped);};
const release=code=>window.dispatchEvent({type:'keyup',code,key:code,preventDefault(){},target:window});
assert.equal(s.aircraftId,'bush');
act('start');frames(2);
for(const id of roster){
 if(s.aircraftId!==id){
  const before=s.aircraftId;
  act('help');assert(s.paused);
  const menu=h.querySelector('#fh-hangar-help');
  menu.querySelector('[data-fleet="all"]').click();
  menu.querySelector('[data-aircraft="'+id+'"]').click();
  assert.equal(s.aircraftId,before,'preview changed the solver');
  act('switchAircraft');frames(3);
 }
 assert.equal(s.aircraftId,id);assert.equal(s.vehiclePresentation.aircraftId,id);
 const f=s.flight,kind=f.profile.kind,dive=kind==='submersible';
 assert.equal(s.isMarine,!!f.marine);assert.equal(s.mode,1);
 assert.equal(!!s.marineDisplay?.underwater,dive);
 assert(s.vehiclePresentation.cockpit.visible);
 assert.equal(h.querySelector('[data-key="ArrowDown"]').hidden,kind==='surface');
 assert.equal(h.querySelector('#fh-start-label').textContent,dive?'开始潜航':s.isMarine?'出航':'起飞');
 const t=s.worldSeconds,initial=f.pos.clone();
 trigger('KeyP');frames(3);
 assert.equal(t,s.worldSeconds);assert(initial.equals(f.pos));
 trigger('KeyP');
 const angle=f.marine?f.heading:f.bank;
 trigger('ArrowRight');frames(24);release('ArrowRight');
 if(!f.marine)assert(f.stickRoll>.5,id+' stick roll feedback');
 assert(Math.abs((f.marine?f.heading:f.bank)-angle)>.1,id+' roll/helm');
 if(dive){
  const start=f.depth;
  trigger('ArrowDown');frames(35);release('ArrowDown');
  assert(f.depth>start+.1&&f.bottomClearance>f.profile.clearance,id+' submerge');
 }
 trigger('KeyC');frames(1);assert.equal(s.mode,2);
 trigger('KeyC');frames(1);assert.equal(s.mode,0);
 assert(s.vehiclePresentation.plane.visible&&!s.vehiclePresentation.cockpit.visible);
 trigger('KeyK');frames(2);assert(s.cinema);
 trigger('KeyK');trigger('KeyC');frames(1);
 trigger('KeyR');frames(2);
 assert(!s.cinema&&s.mode===1&&!s.paused);
 assert(s.flight.pos.toArray().every(Number.isFinite)&&s.camera.matrixWorld.elements.every(Number.isFinite));
 assert.equal(s.flight.profile.id,id);assert(s.flight.time<.1&&s.flight.pos.distanceTo(initial)<20);
 if(dive)assert.equal(s.flight.depth,12);
}
console.log('PASS: cockpit launch, menu preview, steering, diving, reset, pause, camera sequence and air/water restoration.');
