// Real game entry / HUD with deterministic DOM and RAF, no physical sensors or GPU.
// Controller-level mapping is generic browser game input, not a flight model.
import assert from 'node:assert/strict';
import {bootEntry} from './entry-dom-fixture.mjs';
const {sim,frame,trigger,hudRoot}=await bootEntry();
const frames=n=>{for(let i=0;i<n;i++)frame();};
function up(code){window.dispatchEvent({type:'keyup',code,key:code.startsWith('Arrow')?code:code.slice(-1).toLowerCase(),target:window,preventDefault(){}});}
frames(2);
assert.equal(sim.controls().pitch,0);assert.equal(sim.controls().roll,0);
hudRoot.querySelector('[data-do="start"]').click();frames(2);
sim.setJoystick(.6,-.38,true);
assert.equal(sim.controls().pitch,.6);assert.equal(sim.controls().roll,-.38);
trigger('ArrowUp');assert.equal(sim.controls().pitch,1);assert.equal(sim.controls().roll,-.38);up('ArrowUp');
trigger('ArrowDown');trigger('ArrowUp');assert.equal(sim.controls().pitch,0);up('ArrowUp');up('ArrowDown');
sim.setJoystick(6,-6,true);assert.equal(sim.controls().pitch,1);assert.equal(sim.controls().roll,-1);
sim.setJoystick(0,0,false);assert.equal(sim.controls().pitch,0);assert.equal(sim.controls().roll,0);
sim.setJoystick(.9,.9,true);trigger('KeyP');frame();up('KeyP');assert.equal(sim.controls().pitch,0);assert.equal(sim.controls().roll,0);
trigger('KeyP');frame();up('KeyP');sim.setJoystick(.5,.9,true);sim.reset();assert.equal(sim.controls().pitch,0);assert.equal(sim.controls().roll,0);
sim.changeAircraft('speedboat');frames(2);sim.setJoystick(0,.5,true);assert.equal(sim.controls().roll,.5);sim.setJoystick(0,0,false);
sim.changeAircraft('business');frames(2);assert.equal(sim.controls().roll,0);
console.log('PASS: actual entry normalized stick; per-axis desktop key priority including neutral opposed keys; release/paused/reset clear; existing civil/marine generic controls; no real mobile sensor or GPU claim.');
