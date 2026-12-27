import assert from 'node:assert/strict';
import {bootEntry} from './entry-dom-fixture.mjs';
const {sim,frame,trigger,hudRoot}=await bootEntry();
const go=n=>{for(let i=0;i<n;i++)frame()};
const btn=val=>hudRoot.querySelector('[data-flowpick="'+val+'"]');
go(3);
const read=()=>sim.effectsDisplay.readAirflow();
const base=read().threshold;
assert.equal(read().width,1.85);
for(const width of [1,1.85,2.7]){
 const choice=hudRoot.querySelector('[data-flowwidth="'+width+'"]');
 choice.click();go(2);
 assert.equal(read().width,width);assert.equal(choice.getAttribute('aria-pressed'),'true');
 assert.equal(read().threshold,base);
}
const invalid=hudRoot.querySelector('[data-flowwidth="1"]');
invalid.dataset.flowwidth='Infinity';invalid.click();go(2);
assert.equal(read().width,2.7);invalid.dataset.flowwidth='1';
btn('0.9').click();go(3);assert.equal(read().threshold,base*.9);assert.equal(btn('0.9').getAttribute('aria-pressed'),'true');
hudRoot.querySelector('[data-do="start"]').click();go(45);assert(read().meshVisible);
trigger('KeyF');go(2);assert(!read().meshVisible);
sim.changeAircraft('speedboat');go(3);assert(!read().meshVisible&&!read().mistVisible);
assert.equal(read().width,2.7);
console.log('Menu selection, early onset, keyboard suppression and vessel switch PASS');
