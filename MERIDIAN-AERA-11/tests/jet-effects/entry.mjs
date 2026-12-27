// End-to-end input/flight/render plumbing; real game plus traversal renderer.
// node --experimental-vm-modules tests/jet-effects/entry.mjs
import assert from 'node:assert/strict';import {bootEntry} from '../entry-dom-fixture.mjs';
const {sim,hudRoot,trigger,frame}=await bootEntry(),run=n=>{for(let i=0;i<n;i++)frame();},release=k=>window.dispatchEvent({type:'keyup',code:k,key:'',target:window,preventDefault(){}});
hudRoot.querySelector('[data-do="start"]').click();run(7);assert(sim.jetEffects.stats.enabled);
sim.changeAircraft('fighter');run(15);trigger('ShiftLeft');run(295);release('ShiftLeft');
const full={...sim.jetEffects.stats};assert.equal(sim.flight.afterburner,false);assert.equal(full.state,'full');assert.equal(full.ringStrength,0);
trigger('KeyG');release('KeyG');run(108);assert.equal(sim.flight.afterburner,true);const on={...sim.jetEffects.stats};assert(on.ringStrength>.9);
trigger('KeyG');release('KeyG');run(150);assert.equal(sim.flight.afterburner,false);const off={...sim.jetEffects.stats};assert.equal(off.ringStrength,0);
sim.changeAircraft('trainer');run(1);assert(!sim.jetEffects.stats.enabled);sim.changeAircraft('concorde');run(7);assert.equal(sim.jetEffects.stats.ports,4);
trigger('KeyC');release('KeyC');run(1);assert.equal(sim.mode,1);assert(!sim.jetEffects.stats.enabled);
console.log(JSON.stringify({status:'PASS',production_main:true,civil_concorde_ports:4,prop_and_cockpit_hidden:true,display_skin:{full:full.ringStrength,afterburn:on.ringStrength,cooled:off.ringStrength},note:'actual game controls JS + solver + render handoff, traversal renderer, not browser FPS'}));
