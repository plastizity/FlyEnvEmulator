// Uses real HUD markup and event delegation. Layout CSS checked statically; not a GPU benchmark.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {bootEntry} from './entry-dom-fixture.mjs';
const {nativeModules}=await bootEntry();
const calls=[];let scale=0,weather=0;
const hud=new nativeModules['./hud.js'].HUD({onEnvironmentQuality:l=>calls.push(l),onScale:()=>scale++,onWeather:()=>weather++});
const help=hud.root.querySelector('#fh-help'), group=help.querySelector('.fh-env-quality'),buttons=group.querySelectorAll('button[data-quality]');
assert.deepEqual(Array.from(buttons,b=>b.dataset.quality),['auto','low','standard','high']);
assert.equal(hud.environmentQuality,'auto');
const state=l=>{assert.equal(hud.environmentQuality,l);for(const b of buttons){assert.equal(b.getAttribute('aria-pressed'),String(b.dataset.quality===l));}};
state('auto');buttons[1].click();state('low');buttons[1].click();buttons[3].click();state('high');
assert.deepEqual(calls,['low','high']);assert.equal(scale,0);assert.equal(weather,0);
assert(hud.setEnvironmentQuality('standard'));state('standard');assert(!hud.setEnvironmentQuality('bad'));assert(!hud.setEnvironmentQuality('standard'));assert.deepEqual(calls,['low','high']);
help.querySelector('[data-do="scale"]').click();help.querySelector('[data-do="weather"]').click();assert.equal(scale,1);assert.equal(weather,1);state('standard');
const css=readFileSync(new URL('../hud.css',import.meta.url),'utf8');assert.match(css,/\.fh-quality-choices\{display:grid;grid-template-columns:repeat\(4,minmax\(0,1fr\)\)/);assert.match(css,/@media\(any-pointer:coarse\)\{#fh-shell \.fh-quality-choices button\{min-height:44px\}/);
console.log('PASS: real HUD event routing, 4 mutually exclusive quality settings, callback-free external sync, independent scale/weather controls, touch layout CSS.');
