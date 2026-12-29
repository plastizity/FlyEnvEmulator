// node --experimental-vm-modules tests/hud-marine-entry-11.mjs
// Exercise real boot query handling, menu callbacks and navigation state.
// Rendering and pointer events use the CPU fixture.
import assert from 'node:assert/strict';
import {bootEntry} from './entry-dom-fixture.mjs';

for(const open of [false,true]){
 const site=open?'开阔海域':'珊瑚礁';
 const href='file:///offline.html?aircraft=sub&seed=893&terrainSite=dunes&weatherSeed=893'+(open?'&dive=open':'');
 const {sim,hudRoot:root,frame,trigger}=await bootEntry({href});
 const get=k=>root.querySelector('#fh-'+k),text=k=>get(k).textContent;
 const pick=(panel,id)=>get('hangar-'+panel).querySelector('[data-aircraft="'+id+'"]').click();
 const command=name=>root.querySelector('[data-do="'+name+'"]').click();
 const hints=()=>root.querySelectorAll('.fh-sea-hint').map(n=>n.textContent);
 assert.equal(sim.aircraftId,'sub');
 assert.equal(text('start-note'),site+' · 水下 12 米');
 assert(get('terrain-picker').hidden&&!get('sea-start').hidden);
 assert.equal(root.dataset.touchmode,'keys');
 assert(root.querySelectorAll('[data-air-input]').every(n=>n.hidden));
 assert(root.querySelectorAll('[data-boat-input]').every(n=>!n.hidden));
 frame();
 const checkDepth=name=>assert.equal(text('berth'),name+' · 水深 '+Math.round(sim.flight.waterDepth)+' 米');
 checkDepth(site);
 assert(open?sim.flight.waterDepth>45:sim.flight.waterDepth<23);
 assert(hints().every(t=>t.includes('W 上浮')&&t.includes('触屏')&&t.includes('切换视角')));
 const layout=root.querySelector('.fh-layout');
 layout.value='azerty';layout.dispatchEvent({type:'change',bubbles:true});
 assert(hints().every(t=>t.includes('Z 上浮')&&t.includes('Q / D')));
 assert.match(text('help-note'),/Z 上浮/);
 pick('intro','yacht');frame();
 checkDepth('开阔海域');
 assert(hints().every(t=>!t.includes('上浮')&&!t.includes('下潜')));
 pick('intro','business');
 assert(!get('terrain-picker').hidden&&get('sea-start').hidden);
 assert.equal(root.dataset.touchmode,'stick');
 assert(root.querySelectorAll('[data-air-input]').every(n=>!n.hidden));
 assert.match(text('start-note'),/风积沙海/);
 pick('intro','sub');frame();checkDepth(site);
 command('start');frame();
 assert.equal(text('alt'),'12');
 trigger('KeyZ');assert.equal(sim.controls().pitch,1);
 window.dispatchEvent({type:'keyup',code:'KeyZ',preventDefault(){}});
 const rise=root.querySelector('[data-key="ArrowUp"]');
 assert.equal(rise.getAttribute('aria-label'),'上浮');
 const touch=type=>rise.dispatchEvent({type,pointerId:2,pointerType:'touch',bubbles:true,preventDefault(){}});
 touch('pointerdown');assert.equal(sim.controls().pitch,1);
 touch('pointerup');assert.equal(sim.controls().pitch,0);
 command('help');pick('help','speedboat');
 assert.match(root.querySelector('.fh-switch-note').textContent,/开阔海域/);
 assert.equal(sim.aircraftId,'sub');
 pick('help','sub');
 assert(root.querySelector('.fh-switch-note').textContent.includes(site));
}
console.log('PASS: reef and open-water links, water and dive depths, vessel previews, aircraft restoration, AZERTY and touch input.');
