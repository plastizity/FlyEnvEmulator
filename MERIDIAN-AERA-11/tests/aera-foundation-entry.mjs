// Execute actual candidate main/HUD modules, r162 scene, WorldContext and Terrain.
// This test's DOM/RAF and renderer are simulated, never used as a browser FPS result.
import assert from 'node:assert/strict';
import {bootEntry} from './entry-dom-fixture.mjs';
const {sim,frame}=await bootEntry({href:'https://aera.invalid/?seed=0&weatherSeed=0&terra=legacy'});
const r=[],original={};
function observe(obj,name,label){const fn=obj[name];original[label]=fn;obj[name]=function(...a){r.push(label);return fn.apply(this,a);};}
observe(sim.worldContext,'setFrame','world');observe(sim.hydrosphere,'prepare','sea');observe(sim.cryosphere,'update','cryo');observe(sim.terrain,'prepareView','terrain');const nativeForAudit=sim.renderer;observe(nativeForAudit,'render','native');
const material=sim.terrain.material,scene=sim.scene,ref=()=>({...sim.aera.snapshot(),clock:sim.worldSeconds});
sim.aera.setTrace(true);
let views=[];
for(let i=0;i<4;i++){const before=r.length;frame();assert.deepEqual(r.slice(before),['world','sea','cryo','terrain','native']);
  const s=ref();assert(!s.stopped);assert.equal(s.view.frameId,i+1);assert.equal(s.view.simulationTimeS,0);assert.equal(s.view.widthPx,null,'mock GL does not report the drawing buffer');views.push(s.view);}
assert(sim.terrain.material===material&&scene===sim.scene);
assert.equal(sim.aera.trace().rows.length,20);assert.equal(sim.aera.snapshot().submitted,4);
let logCount=0;const prior=console.error;console.error=(...args)=>{if(args[0]==='MERIDIAN frame stopped')++logCount;else prior(...args);};
try {
 const oldSea=sim.hydrosphere.prepare;sim.hydrosphere.prepare=function(...a){oldSea.apply(this,a);throw Error('test-only fault AFTER original regional update');};
 const before=r.length;frame();assert.equal(logCount,1);assert.deepEqual(r.slice(before),['world','sea']);
 const stopped=sim.aera.snapshot();assert.equal(stopped.fault.stage,'hydrosphere');assert.equal(stopped.submitted,4);
 frame();assert.deepEqual(r.slice(before),['world','sea']);assert.equal(logCount,1); // already-enqueued RAF only; no second tick
}finally{console.error=prior;}
console.log(JSON.stringify({kind:'actual source entry plus real terrain/material/world; simulated DOM/display, fixed test host, not GPU',seed:0,weatherSeed:0,
 regularFrames:4,regularInvocations:r.slice(0,20),afterFaultInvocations:r.slice(20),renderedFrames:nativeForAudit.renders,
 stockMaterialRetained:sim.terrain.material===material,sceneRetained:sim.scene===scene,viewEyeEqualsOrigin:views[0].eye.every((x,i)=>x===views[0].origin[i]),
 equalTimeDistinctFrameId:views.map(x=>[x.simulationTimeS,x.frameId]),finalFault:sim.aera.snapshot().fault},null,2));
