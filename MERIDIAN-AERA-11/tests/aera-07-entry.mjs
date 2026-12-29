// Test the current AERA interfaces rather than holding private mesh references.
// Uses the same DOM/RAF fixture as the foundation tests. No FPS is inferred.
import assert from 'node:assert/strict';
import {bootEntry} from './entry-dom-fixture.mjs';
const {sim:s,frame,hudRoot,trigger}=await bootEntry({href:'https://example.invalid/?seed=893&weatherSeed=893&terrainSite=coast'});
const go=n=>{for(let i=0;i<n;i++)frame();assert.equal(s.aera.snapshot().stopped,false);};
go(3);
const roster=new Set(hudRoot.querySelectorAll('[data-aircraft]').map(el=>el.dataset.aircraft));
for(const id of ['business','lz-127','hot-air-balloon','hypersonic-cruiser','bush','sailplane','aerobat','tug','foil','outrigger','reefpod','bathyscaphe','mantis'])assert.ok(roster.has(id),id);
assert.equal(roster.size,34);
const flow=()=>s.effectsDisplay.readAirflow();
const base=flow().threshold;
hudRoot.querySelector('[data-flowpick="0.9"]').click();go(3);assert.equal(flow().threshold,base*.9);
hudRoot.querySelector('[data-do="start"]').click();go(45);assert.ok(flow().meshVisible);
trigger('KeyF');go(2);assert.ok(!flow().meshVisible);
s.changeAircraft('speedboat');go(3);assert.ok(!flow().meshVisible&&!flow().mistVisible);
s.changeAircraft('hypersonic-cruiser');go(6);assert.equal(s.scenicPresentation.snapshot().exhaust,true);
const begin=s.flight.pos.clone();
trigger('ArrowRight');go(12);assert.ok(s.flight.bank>0&&s.flight.pos.distanceTo(begin)>0);
trigger('KeyP');go(3);
const paused=s.worldSeconds;
hudRoot.querySelector('[data-solar-hour="22"]').click();go(2);
assert.equal(paused,s.worldSeconds);assert.ok(s.flight.pos.dot(s.radiation.displaySun)<0);
for(const preset of ['high','low','standard','auto']){
 s.setEnvironmentQuality(preset);go(1);assert.equal(s.qualityBudget.mode,preset);
}
trigger('KeyP');go(2);assert.ok(s.worldSeconds>paused);
trigger('KeyC');go(1);assert.equal(s.scenicPresentation.visible,false);
trigger('KeyC');go(1);assert.equal(s.scenicPresentation.visible,true);
s.changeAircraft('business');go(2);
assert.equal(s.scenicPresentation.active,false);assert.equal(s.cruiserView.active,false);
console.log('OK - active roster, airflow, ship, Cruiser, lighting, quality, pause, cameras and cleanup');

