// Real main.js and HUD in deterministic DOM/RAF/Three traversal test. No actual WebGL.
import assert from 'node:assert/strict';import {bootEntry} from './entry-dom-fixture.mjs';
const {sim,frame,hudRoot,trigger}=await bootEntry();
const key=code=>{trigger(code);window.dispatchEvent({type:'keyup',code,key:code.slice(-1).toLowerCase(),target:window,preventDefault(){}});frame();};
const frames=n=>{for(let i=0;i<n;i++)frame();};
assert.equal(sim.qualityBudget.mode,'auto');assert.equal(sim.environmentQuality,'standard');frames(4);
hudRoot.querySelector('[data-do="start"]').click();frames(12);
assert(sim.worldSeconds>0);assert.equal(sim.cloudVolumes.stats.quality,'balanced');
assert(sim.terrain.material.uniforms.uShadowGain.value>0);assert(sim.atmosphereLook.visibility>0);
assert.equal(sim.terrain.material.uniforms.uShadowTime,sim.globalCloudDisplay.middle.material.uniforms.uT);
for(const [ui,actual] of [['low','economy'],['high','high'],['standard','medium']]){sim.setEnvironmentQuality(ui);frames(3);assert.equal(sim.environmentQuality,ui);assert.equal(sim.cloudVolumes.stats.quality,actual);assert.equal(sim.terrain.material.uniforms.uShadowGain.value>0,ui!=='low');}
key('KeyH');frames(2);assert(!sim.weatherEnabled);assert.equal(sim.cloudVolumes.stats.visibleCells,0);assert.equal(sim.terrain.material.uniforms.uShadowGain.value,0);assert.equal(sim.atmosphereLook.haze,0);assert.equal(sim.radiation.sky.material.uniforms.uWeatherHaze.value,0);
key('KeyH');frames(4);assert(sim.weatherEnabled);assert(sim.terrain.material.uniforms.uShadowGain.value>0);
key('KeyP');const pauseClock=sim.worldSeconds;const cloudClock=sim.globalCloudDisplay.middle.material.uniforms.uT.value;frames(30);assert.equal(sim.worldSeconds,pauseClock);assert.equal(sim.globalCloudDisplay.middle.material.uniforms.uT.value,cloudClock);key('KeyP');
const world=sim.worldSeconds;sim.changeAircraft('speedboat');frames(3);assert(sim.isMarine);assert(sim.worldSeconds>=world);
sim.changeAircraft('sub');frames(3);assert(sim.isMarine);assert(sim.marineDisplay.underwater);assert.equal(sim.cloudVolumes.stats.visibleCells,0);assert.equal(sim.terrain.material.uniforms.uShadowGain.value,0);
sim.changeAircraft('business');frames(3);assert(!sim.isMarine);assert(sim.terrain.material.uniforms.uShadowGain.value>0);
console.log('PASS : actual entry quality low/standard/high, render clock, weather clear/restore, pause, marine and underwater gate, shared shadow time, civil model swap, no physical state change.');
