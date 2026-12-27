// Civil passenger game solver and generic synthetic visual emitter only.
import assert from 'node:assert/strict';import * as T from '../vendor/three.module.min.js';import {PROFILES,gameReheatMode} from '../profiles.js';import {Flight} from '../flight.js';import {JetEffects} from '../jet-effects.js';import {bootEntry} from './entry-dom-fixture.mjs';
const ids=Object.keys(PROFILES);assert.equal(ids.filter(id=>gameReheatMode(id)!=='off').length,8);assert.equal(ids.filter(id=>gameReheatMode(id)==='show').length,6);
for(const id of ids.filter(id=>gameReheatMode(id)==='show'))assert(!PROFILES[id].abFactor,'show-only profile must not receive a thrust factor');
for(const id of ['trainer','turboprop','business','airliner','b2','b21','yf23','sub'])assert.equal(gameReheatMode(id),'off');
const scene=new T.Scene(),fx=new JetEffects(scene),camera=new T.PerspectiveCamera(48,1.5,.18,1e8);camera.position.set(6,2,16);fx.setAircraft('fictional-emitter',{jetFxPorts:[[0,0,0,.4]]});
const f={profile:{kind:'jet',staticN:1000},pos:new T.Vector3(),q:new T.Quaternion(),enginePower:1,thrustN:800,afterburner:false,afterburnerLevel:0,assist:'off'};
for(let i=0;i<100;i++)fx.update(f,f.pos,1/60,camera,0,'standard',1,true,1);
assert(fx.stats.ringStrength>.95&&fx.stats.enabled);assert.equal(f.thrustN,800);assert.equal(f.afterburner,false);assert.equal(f.afterburnerLevel,0);
for(let i=0;i<100;i++)fx.update(f,f.pos,1/60,camera,0,'standard',1,true,0);
assert.equal(fx.stats.ringStrength,0);fx.dispose();
const {sim,hudRoot,trigger,frame}=await bootEntry();const up=k=>window.dispatchEvent({type:'keyup',code:k,target:window,preventDefault(){}});const n=k=>{for(let i=0;i<k;i++)frame();};
hudRoot.querySelector('[data-do="start"]').click();sim.changeAircraft('concorde');n(4);trigger('ShiftLeft');n(240);up('ShiftLeft');assert(sim.flight.throttle>.85);trigger('KeyG');up('KeyG');n(105);assert(sim.flight.afterburner&&sim.flight.afterburnerLevel>.9&&sim.jetEffects.stats.ringStrength>.8);trigger('KeyG');up('KeyG');n(120);assert(!sim.flight.afterburner&&sim.jetEffects.stats.ringStrength===0);sim.changeAircraft('business');n(2);trigger('KeyG');up('KeyG');n(2);assert(!sim.controls().afterburner);
console.log(JSON.stringify({status:'PASS',eligible:8,showOnly:6,civilConcorde:'real game entry G on/off + visual state',syntheticShow:'rings; no propulsion state changes',unsupported:'off; existing game models retained'}));
