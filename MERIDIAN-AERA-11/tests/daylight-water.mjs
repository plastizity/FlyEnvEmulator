// Full day at known phases + live controller/lighting/HUD bindings. Uses the
// actual JS entry and Three scene, but not a framebuffer or hardware FPS check.
import assert from 'node:assert/strict';
import fs from 'node:fs';import vm from 'node:vm';
import {bootEntry} from './entry-dom-fixture.mjs';
const {sim,hudRoot,trigger,frame,THREE,here}=await bootEntry({href:'https://fixture.invalid/?terrainSite=coast'}); // daylight coastal fixture
const frames=n=>{for(let i=0;i<n;i++)frame();},key=k=>{trigger(k);window.dispatchEvent({type:'keyup',code:k,key:k.slice(-1).toLowerCase(),preventDefault(){},target:window});frame();};
const at=id=>hudRoot.querySelector('#fh-'+id),T=THREE;
const near=(x,y,eps=1e-8,msg)=>assert.ok(Math.abs(x-y)<=eps,msg||String(x)+' != '+String(y));
const eqDir=(a,b,msg)=>assert(a.distanceTo(b)<1e-12,msg||'mismatched sun directions');
const {sunAtTime,SOLAR_DAY}=await import('../solar-state.js');assert.equal(SOLAR_DAY,86400);
const v=new T.Vector3(),x=new T.Vector3(1,0,0),sun0=sim.radiation.displaySun.clone();
for(const [t,expect] of [[0,[1,0,0]],[21600,[0,0,1]],[43200,[-1,0,0]],[64800,[0,0,-1]],[86400,[1,0,0]]])eqDir(sunAtTime(v,x,t),new T.Vector3(...expect),'westward rotation at '+t);
for(const t of [-90000,0,403,86400,6e7,7e12+.25]){sunAtTime(v,sun0,t);near(v.length(),1,1e-13);near(v.y,sun0.y,1e-13);eqDir(v,sunAtTime(new T.Vector3(),sun0,t+86400));}
const initialMat=sim.terrain.material,origV=initialMat.vertexShader,origF=initialMat.fragmentShader;
const light=sim.scene.children.find(o=>o.isDirectionalLight);assert(light);
function checkBindings(){
 const expected=sunAtTime(new T.Vector3(),sun0,sim.worldSeconds);near(expected.length(),1,1e-13);
 for(const data of [sim.radiation.displaySun,sim.radiation.sky.material.uniforms.uSun.value,sim.globalCloudDisplay.middle.material.uniforms.uSun.value,sim.terrain.material.uniforms.uSun.value,sim.effectAudit.seaWake.sun,sim.effectAudit.seaWake.water.material.uniforms.uSun.value,light.position.clone().sub(light.target.position).normalize()])eqDir(data,expected);
 if(sim.marineDisplay)eqDir(sim.marineDisplay.sun,expected,'marine light');
 if(sim.isMarine){
  const env=sim.marineDisplay,d=Math.max(0,Math.min(1,(sim.flight.pos.dot(expected)/sim.flight.pos.length()+.12)/.39));
  near(env._day.value,d,1e-12,'underwater/ship daylight level');
  near(env.stats.waveTime,sim.flight.time,1e-9,'wave shader and physics need the very same local clock');
 }
}
frames(10);near(sim.worldSeconds,0);checkBindings();
hudRoot.querySelector('[data-do="start"]').click();frames(10);checkBindings();assert(sim.worldSeconds>0);
assert(!at('sun-row').hidden);assert.match(at('solar-local').textContent,/\d\d:\d\d · (日间|晨光|暮光|夜间)/);
const originalTime=sim.worldSeconds;sim.changeAircraft('speedboat');near(sim.worldSeconds,originalTime);near(sim.flight.time,0);
frames(12);checkBindings();assert(!at('waterline').hidden);for(const id of ['wave-height','vessel-heave'])assert.match(at(id).textContent,/^[+−]?\d+\.\d\d$/);
const hull0=sim.flight.heave,wave0=sim.flight.waveHeight,phys0=sim.flight.time,world0=sim.worldSeconds;
frames(80);assert(Math.abs(sim.flight.heave-hull0)+Math.abs(sim.flight.waveHeight-wave0)>.001);near(sim.worldSeconds-world0,sim.flight.time-phys0,1e-8);checkBindings();
key('KeyP');const ptime=sim.worldSeconds,wtime=sim.flight.time,snapshot=sim.radiation.displaySun.clone();frames(30);near(ptime,sim.worldSeconds,0);near(wtime,sim.flight.time,0);eqDir(snapshot,sim.radiation.displaySun);checkBindings();key('KeyP');
for(const mul of [10,100]){
 key('KeyT');assert.equal(sim.timeScale,mul);const before=sim.worldSeconds;frames(6);near(sim.worldSeconds-before,6/60*mul,.051,'accelerated planet clock: '+mul);checkBindings();
}
sim.changeAircraft('sub');frames(8);assert(at('waterline').hidden);checkBindings();
const beforeR=sim.worldSeconds,phase=sim.radiation.displaySun.clone();sim.reset();
near(sim.worldSeconds,beforeR,0);near(sim.flight.time,0,0);eqDir(phase,sim.radiation.displaySun);frames(8);checkBindings();
const beforeAir=sim.worldSeconds;sim.changeAircraft('business');
near(sim.worldSeconds,beforeAir,0);near(sim.flight.time,0,0);assert.equal(sim.terrain.material,initialMat);
assert.equal(sim.terrain.material.fragmentShader,origF);assert.equal(sim.terrain.material.vertexShader,origV);
const waveStamp=sim.marineDisplay.stats.waveTime;
frames(14);checkBindings();assert.equal(sim.marineDisplay.stats.waveTime,waveStamp,'marine shader should no longer tick after return to air');
assert(at('waterline').hidden);assert(!at('aero').hidden);assert(!at('sun-row').hidden);assert(!sim.marineDisplay.underwater);
console.log('PASS: 24 h westward normalized sun phases; actual shaders, aircraft lighting and sea fog agree. Intro/pause freeze; T 10×/100× advance, R/vehicle swaps do not rewind world clock. Hull and shader uniforms use one local phase; water readings and shader restore on return to air.');
