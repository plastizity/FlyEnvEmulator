// Real V6 HUD + JS entry + physics, independent of GPU/pixel rendering.
// node --experimental-vm-modules tests/civil-attitude-entry.mjs
import assert from 'node:assert/strict';
import {bootEntry} from './entry-dom-fixture.mjs';
const {sim,hudRoot,trigger,frame,THREE}=await bootEntry(),rad=Math.PI/180,h=new THREE.Vector3(1,0,0);
const text=k=>hudRoot.querySelector('#fh-'+k)?.textContent;
const panel=hudRoot.querySelector('#fh-aero');assert(panel,'HUD must have the civilian stall panel');
const btn=id=>hudRoot.querySelector('[data-do="'+id+'"]').click();
const key=k=>{trigger(k);window.dispatchEvent({type:'keyup',code:k,key:k.substring(3).toLowerCase(),target:window,preventDefault(){}});};
const frames=n=>{for(let i=0;i<n;i++)frame()};
btn('start');frames(22);key('KeyH');frames(10);assert(sim.started&&!sim.isMarine);
function state(id){
 if(sim.aircraftId!==id){
  btn('help');hudRoot.querySelector('#fh-hangar-help').querySelector('[data-aircraft="'+id+'"]').click();btn('switchAircraft');
 }
 frames(18);return sim.flight;
}
const results={};
for(const id of ['trainer','turboprop','business','airliner']){
 const f=state(id);assert.equal(f.profile.id,id);assert(f.civilAero);
 assert(!panel.hidden&&panel.dataset.stage==='normal',id+' normal panel');
 const initial={condition:panel.dataset.stage,alpha:text('aero-alpha'),limit:text('aero-limit'),separation:text('aero-separation'),eas:text('aero-eas'),authority:text('aero-authority'),load:text('aero-load')};
 for(const [k,v] of Object.entries(initial))assert(v!==undefined&&!/NaN|Infinity/.test(v),k);
 const start=f.pos.clone(),vel=f.vel.clone(),q=f.q.clone(),relq=(s=>q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(h,s-f.profile.trim)));
 // A constrained imposed-flow fixture for a persistent visible warning. All
 // HUD text is written by production main + HUD, not a mock telemetry record.
 let qq=relq(f.profile.positiveStall+28*rad);
 function jig(n){for(let j=0;j<n;j++){f.pos.copy(start);f.vel.copy(vel);f.q.copy(qq);f.rates.set(0,0,0);frame();}}
 jig(130);assert(f.stalled&&panel.dataset.stage==='stalled'&&!panel.hidden,id+' stall panel');
 assert(f.thrustN>0&&Number.parseFloat(text('aero-separation'))>35,'stall is not a power cut');
 assert(!/NaN|Infinity/.test(text('aero-eas')));
 const peak={condition:panel.dataset.stage,alpha:text('aero-alpha'),eas:text('aero-eas'),authority:text('aero-authority'),load:text('aero-load')};
 qq=relq(-f.profile.negativeStall-24*rad);jig(100);assert(/[-−]/.test(text('aero-alpha'))&&/[-−]/.test(text('aero-limit')),'signed negative incidence displayed');
 qq=q;jig(160);assert(!f.stalled&&panel.dataset.stage==='normal','recovered panel');
 key('KeyX');frames(12);assert(panel.hidden,'virtual assist must hide real-flight telemetry');key('KeyR');frames(12);assert(!panel.hidden);
 results[id]={initial,peak};
}
state('sub');assert(panel.hidden,'marine mode has no flight AoA warning');
state('trainer');assert(!panel.hidden,'returning to flight restores the HUD');
console.log(JSON.stringify({note:'Actual game entry/HUD with stub drawing context; states and text only',results},null,2));
