// Real Terra boot-only integration: explicit preset admission and rollback of
// an optional coordinator startup fault after installing real r162 callbacks.
import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.min.js';
import {R,WORLD_SEED,elevation,sampleLandAndElevation,sampleSurfaceFeatures} from '../terrain.js';
import {AeraRuntime,readTerraBootOptions,ENVIRONMENT_DOMAIN_ORDER} from '../aera-runtime.js';
import {RenderPipeline} from '../render-pipeline.js';
import {surfaceFixture} from './environment-owner-fixture.mjs';
const rows=[];
function context(){
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(65,16/9,.18,1e8),sun=new T.Vector3(1,0,0);
 const surface=surfaceFixture(scene,sun),{terra:terrain,hydrosphere,cryosphere}=surface;
 const world={terrainSeed:WORLD_SEED,radiusM:R,timeSeconds:0,weather:null,weatherSeed:null,weatherEnabled:false,solarDirection:sun};
 const renderer={calls:0,capabilities:{isWebGL2:true},getRenderTarget(){return null},getViewport(v){return v.set(0,0,640,360)},
 getScissor(v){return v.set(0,0,640,360)},getScissorTest(){return false},setPixelRatio(){},setSize(){},render(){this.calls++;},dispose(){}};
 const renderPipeline=new RenderPipeline({}, {nativeFactory:()=>({scene,camera,renderer,gl:{drawingBufferWidth:640,drawingBufferHeight:360}})});
 renderPipeline.resize(640,360,1);
 const eye=new T.Vector3(1,.13,.14).normalize().setLength(R+4e7),origin=eye.clone(),authority={elevation,sampleLandAndElevation,sampleSurfaceFeatures,seed:WORLD_SEED,radiusM:R};
 camera.updateMatrixWorld(true);
 const mk=href=>new AeraRuntime({world,authority,terrain,renderPipeline,hydrosphere,cryosphere,...readTerraBootOptions(href)});
 return {scene,camera,terrain,surface,world,renderer,eye,origin,mk,renderPipeline};
}
for(const [query,want,settings] of [
 ['','legacy',null],['?terra=cooperative','cooperative',[2.4,140,2]],
 ['?terra=cooperative&terraBudget=unknown','cooperative',[2.4,140,2]],
 ['?terraBudget=balanced','legacy',null],
 ['?terra=cooperative&terraBudget=balanced','cooperative',[4,420,3]]
]){
 const x=context();try{
  let modeCalls=0;const original=x.terrain.setExecutionMode;x.terrain.setExecutionMode=function(...args){modeCalls++;return original.apply(this,args);};
  const rt=x.mk('file:///candidate.html'+query),mode=x.terrain.getTerraStats().mode,actual=x.terrain._terra?[x.terrain._terra.ms,x.terrain._terra.maxSteps,x.terrain._terra.maxGroups]:null;
  assert.equal(mode,want);assert.equal(rt.snapshot().mode,want);assert.deepEqual(actual,settings);assert.equal(modeCalls,want==='legacy'?0:1);
  rows.push({query,mode,actual,modeCalls});
 }finally{x.surface.dispose();x.renderPipeline.dispose();}
}
{
 const x=context();try{
  const t=x.terrain,attrs=t.roots.flatMap(q=>[...Object.values(q.g.attributes),q.g.index]),oldAttrs=attrs.map(a=>a.onUploadCallback),oldAfter=t.roots.map(q=>q.mesh.onAfterRender);
  const bad=Object.values(t.roots[2].g.attributes)[2],original=bad.onUpload;let hit=0;
  bad.onUpload=function(f){const r=original.call(this,f);if(!hit++)throw Error('boot-test: failed after real callback registration');return r;};
  const rt=x.mk('file:///candidate.html?terra=cooperative&terraBudget=balanced');bad.onUpload=original;
  assert.equal(hit,1);assert.equal(rt.snapshot().mode,'legacy');assert.equal(rt.snapshot().requestedMode,'cooperative');
  assert.equal(rt.snapshot().bootFallback,'boot-test: failed after real callback registration');assert.equal(rt.snapshot().budgetPreset,null);
  assert.equal(t.getTerraStats().mode,'legacy');assert.deepEqual(attrs.map(a=>a.onUploadCallback),oldAttrs);assert.deepEqual(t.roots.map(q=>q.mesh.onAfterRender),oldAfter);
  assert(x.renderPipeline.beginAttempt(1,16,false));const v=rt.capture(x.eye,x.origin),ef=rt.beginEnvironment(v,{underwater:false,quality:'standard',environmentEnabled:false,profile:false});
 for(const domain of ENVIRONMENT_DOMAIN_ORDER)rt.runDomain(ef,domain,()=>null);rt.updateTerrain(v,x.eye,x.origin,false,'standard');assert(rt.present(v));x.renderPipeline.finishAttempt();
  assert(t.active.size>0);assert.equal(x.renderer.calls,1);assert.equal(rt.snapshot().updated,1);
  rows.push({query:'balanced injected real registration fault',fault:rt.snapshot().bootFallback,
    restoredAttributes:attrs.length,restoredMeshes:t.roots.length,firstLegacyActiveTiles:t.active.size,updated:rt.snapshot().updated,submitted:rt.snapshot().submitted});
 }finally{x.surface.dispose();x.renderPipeline.dispose();}
}
console.log(JSON.stringify({kind:'real Terrain+Three r162 CPU startup, synthetic fault; no GPU timing',seed:WORLD_SEED,cases:rows},null,2));
