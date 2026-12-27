// Actual HUD formatting for the new fictional weather metrics; no GPU.
import assert from 'node:assert/strict';import {bootEntry} from './entry-dom-fixture.mjs';
const {nativeModules,THREE}=await bootEntry();const hud=new nativeModules['./hud.js'].HUD({});const intro=hud.welcome;
hud.root.querySelector('#fh-intro-tab-2').click();const f={pos:new THREE.Vector3(6373500,0,0),q:new THREE.Quaternion(),vel:new THREE.Vector3(0,0,-120),airspeed:100,throttle:.5,crashed:false};
const info={gust:14.12,rainRate:61.25,verticalWind:-3.61,extreme:.875};hud.update(f,{weatherLabel:'强雷暴',weatherInfo:info});
const get=k=>intro.querySelector('[data-wxfield="'+k+'"]').textContent;
assert.equal(get('gust'),'14.1 m/s');assert.equal(get('rainRate'),'61.3 mm/h');assert.equal(get('verticalWind'),'-3.6 m/s');assert.equal(get('extreme'),'88%');
hud.wxUpdated=-Infinity;hud.update(f,{weatherEnabled:false,weatherInfo:info});for(const k of Object.keys(info))assert.equal(get(k),'—');
console.log('PASS: new weather HUD units, signed downdraft, extreme fraction, weather disabled values hidden.');
