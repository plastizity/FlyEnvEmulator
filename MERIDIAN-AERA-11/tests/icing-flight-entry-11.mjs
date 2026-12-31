// Use the actual menu URL, fixed-step solver and cockpit HUD. View changes,
// pause and weather toggles must not substitute a camera air sample.
import assert from 'node:assert/strict';
import {bootEntry} from './entry-dom-fixture.mjs';
import {windshieldDeparture} from '../hud.js';
const href=windshieldDeparture('file:///offline.html?aircraft=sub&sea=storm&estuaryDemo=wet&cinema=1','icing');
const {sim,frame,hudRoot,trigger}=await bootEntry({href});
const field=id=>hudRoot.querySelector('#fh-'+id);
const wait=n=>{for(let i=0;i<n;i++)frame();};
assert(hudRoot.querySelector('[data-glass-route="icing"]'));
field('start').click();wait(3);
assert.equal(sim.aircraftId,'turboprop');assert.equal(sim.mode,1);
const f=sim.flight,ice=f.icing;
assert(ice.water>.3&&ice.level>0&&sim.weatherDisplay.windshield.mesh.visible);
trigger('KeyT');
assert.equal(sim.timeScale,10);
let peak=0,run=false,released=false;
const history=[];
for(let i=0;i<35;i++){
 frame();
 peak=Math.max(peak,ice.level);
 if(!run&&ice.active&&!field('ice').hidden&&field('ice-mode').textContent==='自动除冰'){
  run=true;
  assert(+field('ice-vs').textContent>Math.round(f.profile.stallKts*1.852));
  trigger('KeyP');const fixed=ice.level,clock=sim.worldSeconds;
  wait(6);assert.equal(ice.level,fixed);assert.equal(sim.worldSeconds,clock);
  trigger('KeyC');wait(4);
  assert.notEqual(sim.mode,1);assert(!sim.weatherDisplay.windshield.mesh.visible);
  assert.equal(ice.level,fixed);trigger('KeyP');
 }
 if(run&&!ice.active&&ice.level<.05)released=true;
 history.push([sim.worldSeconds,ice.level,ice.active,ice.polar.stallKts]);
}
assert(peak>=.149&&run&&released&&!sim.flight.crashed);
assert(ice.level>0&&!field('ice').hidden);
trigger('KeyP');trigger('KeyH');wait(6);
assert(Math.abs(f.stallAngleDeg-f.profile.positiveStall*180/Math.PI)<1e-8);
trigger('KeyP');
assert(!sim.weatherEnabled&&ice.level===0&&!ice.active&&field('ice').hidden);
trigger('KeyH');wait(8);assert(ice.level>0);
sim.reset();assert.equal(sim.flight.icing.level,0);
sim.changeAircraft('fighter');wait(5);
assert.equal(sim.controls().air,null);assert(sim.controls().icingAir&&sim.flight.icing.level>0);
sim.changeAircraft('yacht');wait(6);
assert(!sim.flight.icing&&field('ice').hidden&&!sim.aera.snapshot().stopped);
console.log(JSON.stringify({href,peak,history}));
