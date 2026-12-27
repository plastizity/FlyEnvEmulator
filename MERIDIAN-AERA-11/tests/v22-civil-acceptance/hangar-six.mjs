// Observe the actual merged hangar DOM. No flight-state or performance test of decorative names.
import {bootEntry} from '../entry-dom-fixture.mjs';import {PROFILES,civilAeroID} from '../../profiles.js';import fs from 'node:fs';import assert from 'node:assert/strict';
const {hudRoot}=await bootEntry(),h=hudRoot.querySelector('#fh-hangar-help'),out={};
for(const p of Object.values(PROFILES)){h.querySelector('[data-aircraft="'+p.id+'"]').click();const read=s=>h.querySelector(s).textContent;const boxes=h.querySelectorAll('.fh-civil-param'),visible=boxes.filter(x=>!x.hidden).length;
 if(civilAeroID(p.id)){
 const d=[read('.fh-ref-stall'),read('.fh-ref-cruise'),read('.fh-drag-rise'),read('.fh-max-mach'),read('.fh-max-g'),read('.fh-flight-assist')].map(x=>parseFloat(String(x).replaceAll(',','')));assert.deepEqual(d,[p.stallKts,p.cruiseKts,p.critMach,p.maxMach,p.maxG,Math.round(100*p.flightAssist)]);assert.equal(visible,4);assert.equal(read('.fh-cruise-unit'),'KTAS');assert.equal(read('.fh-stall-unit'),'KEAS');out[p.id]={sixDisplayed:d,extraDivsShown:visible};}
 else{assert.equal(visible,0,p.id);out[p.id]={civilParameterPanelsHidden:true};}
}
fs.writeFileSync(process.argv[2],JSON.stringify({classification:'PASS',where:'actual HUD.showAircraft triggered by existing button with event fixtures. Did not spawn selected noncivil names or run noncivil maneuver tests.',selection:out},null,2));console.log('PASS 5 civilian six-field views, 10 other selections with civil-only panels hidden');
