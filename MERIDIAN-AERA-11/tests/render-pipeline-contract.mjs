// Canonical new API. Deterministic mock GL only, real Three camera/scene mathematics.
// Original foundation tests and their exact assertions remain frozen in AERA-04.
import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.min.js';
import {RenderPipeline,NATIVE_PASS_ORDER} from '../render-pipeline.js';
import {AeraRuntime,ENVIRONMENT_REGISTRY,ENVIRONMENT_DOMAIN_ORDER,validateEnvironmentRegistry,readTerraBootOptions} from '../aera-runtime.js';
const result={kind:'real r162 scene/camera + mock rendering device; no hardware measurements',cases:[]};
const check=(name,fn)=>{fn();result.cases.push(name);};
function device(){
 let current=null,lost=false,disjoint=false,available=false,ns=0,next=0,deadCalls=0,calls=0,begins=0,ends=0,deletes=0,reads=0;
 const queries=new Set(),handlers=new Map(),canvas={width:640,height:360,addEventListener(k,f){handlers.set(k,f);},removeEventListener(k,f){if(handlers.get(k)===f)handlers.delete(k);}};
 const alive=()=>{calls++;if(lost){deadCalls++;throw Error('driver used after loss');}};
 const gl={drawingBufferWidth:640,drawingBufferHeight:360,CURRENT_QUERY:0,QUERY_RESULT:2,QUERY_RESULT_AVAILABLE:1,
  getExtension(){alive();return {TIME_ELAPSED_EXT:9,GPU_DISJOINT_EXT:11}},getParameter(){alive();return disjoint;},
  getQuery(){alive();return current;},createQuery(){alive();const x={n:++next};queries.add(x);return x;},
  beginQuery(_t,x){alive();assert.equal(current,null);assert(queries.has(x));current=x;begins++;},
  endQuery(){alive();assert(current&&!current.foreign);current=null;ends++;},deleteQuery(x){alive();assert(queries.delete(x));deletes++;},
  getQueryParameter(x,k){alive();assert(queries.has(x));if(k===1)return available;assert(available&&!disjoint);reads++;return ns;},
  isContextLost(){if(lost)deadCalls++;return lost;}};
 const vp=new T.Vector4(0,0,640,360),sc=new T.Vector4(0,0,640,360);
 let draws=0,disposed=0,target=null,scTest=false,handler=null,ratio=1;
 const renderer={capabilities:{isWebGL2:true,precision:'highp',logarithmicDepthBuffer:true,maxTextureSize:4096},info:{render:{calls:0,triangles:0},memory:{}},
  outputColorSpace:T.SRGBColorSpace,toneMapping:T.ACESFilmicToneMapping,toneMappingExposure:1.12,
  autoClear:true,autoClearColor:true,autoClearDepth:true,autoClearStencil:true,sortObjects:true,xr:{enabled:false},
  getRenderTarget(){return target;},getViewport(out){return out.copy(vp);},getScissor(out){return out.copy(sc);},getScissorTest(){return scTest;},
  setPixelRatio(x){alive();ratio=x;},setSize(w,h){alive();vp.set(0,0,w,h);gl.drawingBufferWidth=Math.floor(w*ratio);gl.drawingBufferHeight=Math.floor(h*ratio);},
  render(scene,camera){alive();assert(scene.isScene&&camera.isCamera);draws++;this.info.render.calls=draws;handler?.();},dispose(){alive();disposed++;}};
 const lose=()=>{lost=true;queries.clear();current=null;handlers.get('webglcontextlost')?.({preventDefault(){}});};
 return {canvas,gl,renderer,lose,restore:()=>handlers.get('webglcontextrestored')?.({}),ready(v){available=true;ns=v;},disjoint(x){disjoint=x;},
  changeTarget(x){target=x;},changeScissor(){scTest=!scTest;},hook(fn){handler=fn;},occupy(){current={foreign:true};},release(){current=null;},
  get draws(){return draws},get disposed(){return disposed},get current(){return current},get begins(){return begins},get ends(){return ends},
  get deletes(){return deletes},get reads(){return reads},get live(){return queries.size},get deadCalls(){return deadCalls},get calls(){return calls}};
}
function setup({audit=false,profile=false,query='',failInit=false,seed=0,authorityOverride={}}={}){
 const d=device(),scene=new T.Scene(),camera=new T.PerspectiveCamera(65,16/9,.18,1e8);
 let t=0;const pipe=new RenderPipeline(d.canvas,{audit,now:()=>++t,nativeFactory:()=>({gl:d.gl,renderer:d.renderer,scene,camera})});
 pipe.resize(640,360,1);pipe.setProfile(profile);
 let clears=0;const demand={clear(){clears++;},snapshot(){return {clears}}};pipe.bindDemand(demand);
 const events=[],world={radiusM:6371000,terrainSeed:seed,timeSeconds:0,weather:{seed:0},weatherSeed:0,weatherEnabled:true,solarDirection:new T.Vector3(1,0,0)};
 const eye=new T.Vector3(6371500,1,2),origin=new T.Vector3(6371490,1,0);
 camera.position.copy(eye).sub(origin);camera.updateMatrixWorld(true);
 const material={},modeCalls=[],fault={stage:null},counts={samples:0,terraLost:0,seaLost:0,displayLost:0,publishes:0};
 const terrain={material,prepareView(e,o,v){events.push('terrain');assert.equal(e,eye);assert.equal(o,origin);assert.equal(v.frameId,ar.frameId);if(fault.stage==='terrain')throw Error('terrain fixture fault');},setExecutionMode(m,o){modeCalls.push([m,o]);if(failInit)throw Error('verified callback rollback');return m;},getTerraStats(){return {mode:failInit==='unclean'?'unknown':'legacy'}},noteTerraContextLoss(){counts.terraLost++;}};
 const regional={isAttachedTo:m=>m===material,bindSource(p,s,r){return Object.freeze({provider:p,seed:s,revision:r})},prepare(ef,e,o,source,verify){verify();events.push('sea');assert.equal(source.provider,world.weather);assert.equal(e,eye);assert.equal(o,origin);assert.equal(ef.simulationTimeS,world.timeSeconds);if(fault.stage==='sea')throw Error('sea fixture fault');events.push('chart');counts.publishes++;if(fault.stage==='chart')throw Error('chart fixture fault');verify();},contextLost(){counts.seaLost++;},diagnostics(){return {};},snapshot(){return {};}};
 const cryosphere={update(e,on){events.push('cryo');assert.equal(e,eye);assert.equal(on,true);if(fault.stage==='cryo')throw Error('cryo fixture fault');},snapshot(){return {}}};
 const authority={seed,radiusM:world.radiusM,elevation(){counts.samples++;},sampleLandAndElevation(){counts.samples++;},sampleSurfaceFeatures(){counts.samples++;},...authorityOverride};
 const ar=new AeraRuntime({world,authority,terrain,renderPipeline:pipe,hydrosphere:regional,cryosphere,getDpr:()=>2,onDisplayLoss:()=>counts.displayLost++,...readTerraBootOptions(query)});
 function start({underwater=false}={}){
  const id=ar.frameId+1;assert(pipe.beginAttempt(id,16,pipe.profileEnabled));
  const v=ar.capture(eye,origin),ef=ar.beginEnvironment(v,{underwater,quality:'standard',environmentEnabled:!!world.weatherEnabled&&!underwater,profile:pipe.profileEnabled});
  return {v,ef,underwater};
 }
 function domains(x){
  for(const name of ENVIRONMENT_DOMAIN_ORDER)ar.runDomain(x.ef,name,()=>{events.push(name);if(name===fault.stage)throw Error(name+' fixture fault');return name;});
  return x;
 }
 function surface(x){ar.updateTerrain(x.v,eye,origin,x.underwater,'standard');return x;}
 function present(x){const r=ar.present(x.v);if(r){pipe.finishAttempt();}return r;}
 function run(opts){const x=start(opts);domains(x);surface(x);present(x);return x;}
 return {d,pipe,ar,camera,world,eye,origin,terrain,regional,authority,events,counts,fault,modeCalls,start,domains,surface,present,run};
}
check('one canonical acyclic typed registry incl separate planning and native submission; old unmanaged constructor unavailable',()=>{
 assert(validateEnvironmentRegistry(ENVIRONMENT_REGISTRY));assert(Object.isFrozen(ENVIRONMENT_REGISTRY));assert(Object.isFrozen(NATIVE_PASS_ORDER));
 const planner=ENVIRONMENT_REGISTRY.find(x=>x.id==='RenderPlanning'),native=ENVIRONMENT_REGISTRY.find(x=>x.id==='RenderPipeline');assert(planner.outputs.some(p=>p.id==='renderRequest'));assert(native.inputs.some(i=>i.id==='renderRequest'));
 for(const mutate of [r=>r[1].id=r[0].id,r=>r[0].lifetime='',r=>r.find(x=>x.id==='RenderPipeline').inputs[0].id='unknown',
  r=>{const a=r.find(x=>x.id==='RenderPlanning');a.inputs.push({id:a.outputs[0].id,contract:a.outputs[0].contract,receiver:a.outputs[0].receiver,by:a.outputs[0].stage})}]){
  const r=structuredClone(ENVIRONMENT_REGISTRY);mutate(r);assert.throws(()=>validateEnvironmentRegistry(r));
 }
 const x=setup();assert.equal(x.ar.submit,undefined);assert.throws(()=>new AeraRuntime({world:x.world,authority:x.authority,terrain:x.terrain,renderer:x.d.renderer,managedEnvironment:false}));
});
check('native authority and no eager sample; explicit Terra option with clean boot rollback',()=>{
 const x=setup({authorityOverride:{}});assert.equal(x.counts.samples,0);
 assert.throws(()=>setup({authorityOverride:{seed:1}}),/authority/i);assert.throws(()=>setup({authorityOverride:{radiusM:1}}));
 const t=setup({query:'file:///a?terra=cooperative&terraBudget=balanced'});assert.deepEqual(t.modeCalls,[['cooperative',{sliceMs:4,maxSteps:420,maxGroups:3}]]);
 assert.equal(t.ar.snapshot().budgetPreset,'balanced');t.run();assert.equal(t.modeCalls.length,1);
 const y=setup({query:'file:///a?terra=cooperative',failInit:true});assert.equal(y.ar.snapshot().mode,'legacy');y.run();
 assert.throws(()=>setup({query:'file:///a?terra=cooperative',failInit:'unclean'}));
 assert.deepEqual(readTerraBootOptions('file:///a?terra=oops'),{terrainMode:'legacy',terrainBudget:'conservative'});
});
check('one frozen request and returned receipt; exact ordered products, one native pass, no stale or duplicate presentation',()=>{
 const x=setup();const pre=x.pipe.snapshot().target.targetRevision;
 const y=x.start(),req=y.ef.renderRequest;assert(Object.isFrozen(req));assert(Object.isFrozen(req.target));assert.equal(req.view,y.v);assert.equal(req.target.targetRevision,pre);
 assert.throws(()=>x.pipe.beginAttempt(2,16,false));assert.throws(()=>x.pipe.prepare(y.v,{underwater:false,quality:'standard',environmentEnabled:true,profile:false}));
 assert.throws(()=>x.ar.present(y.v));assert.throws(()=>x.pipe.resize(100,100,1));
 assert.throws(()=>x.ar.runDomain(y.ef,'weather',()=>{}));assert.throws(()=>x.ar.runDomain(y.ef,'clouds',()=>{}));x.domains(y);assert.throws(()=>x.pipe.present(req,{},()=>true));
 x.surface(y);const p=x.ar._surfaceProduct;assert(Object.isFrozen(p));assert.equal(p.request,req);assert.throws(()=>x.pipe.surfaceReady(req,'updated'));
 const r=x.present(y);assert(Object.isFrozen(r));assert.equal(r.gpuCompletion,'unknown');assert.equal(r.disposition,'renderer-returned');assert.equal(x.d.draws,1);
 assert.throws(()=>x.ar.present(y.v));assert.throws(()=>x.pipe.present(req,p,()=>true));assert.throws(()=>x.pipe.finishAttempt());
 assert.deepEqual(x.events,[...ENVIRONMENT_DOMAIN_ORDER,'sea','chart','cryo','terrain']);assert.equal(x.pipe.snapshot().attemptsFinished,1);
});
check('separate camera, origin, projection, viewport and resource target revisions',()=>{
 const x=setup();const a=x.run();const t=x.pipe.snapshot().target.targetRevision;
 x.pipe.resize(640,360,1);assert.equal(x.pipe.snapshot().target.targetRevision,t);
 x.pipe.resize(360,640,1.5);const b=x.run();assert.equal(b.v.widthPx,540);assert.equal(b.v.heightPx,960);assert.equal(b.v.cssWidth,360);assert.equal(b.v.displayWidthPx,720);assert(b.v.viewportRevision>a.v.viewportRevision);assert(b.v.projectionRevision>a.v.projectionRevision);assert(b.ef.renderRequest.target.targetRevision>t);
 x.origin.x+=1;x.camera.position.copy(x.eye).sub(x.origin);x.camera.updateMatrixWorld(true);const c=x.run();assert.equal(c.v.cameraRevision,b.v.cameraRevision);assert(c.v.originEpoch>b.v.originEpoch);assert(Object.isFrozen(c.v.eye));
 x.eye.y+=3;x.camera.position.copy(x.eye).sub(x.origin);x.camera.updateMatrixWorld(true);const d=x.run();assert(d.v.cameraRevision>c.v.cameraRevision);assert.equal(a.v.origin[0],6371490);
});
check('underwater: explicit skip receipt and native draw; no regional chart or Terra invocation',()=>{
 const x=setup(),v=x.run({underwater:true});assert.equal(x.ar.snapshot().underwaterSkips,1);assert.equal(x.ar.snapshot().updated,0);assert.equal(x.d.draws,1);
 assert.equal(x.pipe.snapshot().lastFrame.surface,'skipped-underwater');assert.deepEqual(x.events,[...ENVIRONMENT_DOMAIN_ORDER]);
 assert.equal(x.ar.snapshot().environment.owners.terra.skipped,1);assert.equal(x.ar.snapshot().environment.owners.hydrosphere.skipped,1);assert.equal(x.ar.snapshot().environment.owners.cryosphere.skipped,1);assert.equal(v.ef.renderRequest.underwater,true);
});
check('domain, regional chart, surface and driver faults fail-stop without replay; driver call distinct from successful return',()=>{
 for(const stage of ['globalCloud','weather','shadows','sea','chart','cryo','terrain','native']){
  const x=setup(),y=x.start();x.fault.stage=stage;if(stage==='native')x.d.hook(()=>{throw Error('driver fault')});
  assert.throws(()=>{x.domains(y);x.surface(y);x.present(y)});assert(x.ar.stopped);assert(x.pipe.stopped);assert.equal(x.pipe.snapshot().nativeReturned,0);assert.equal(x.d.draws,stage==='native'?1:0);assert.throws(()=>x.start());
 }
});
check('world/camera/view mutation and wrong framebuffer/viewport before or during native return rejected',()=>{
 for(const stage of ['world-before','camera-before','target-before','scissor-before','camera-during','target-during']){
  const x=setup(),v=x.surface(x.domains(x.start()));
  if(stage==='world-before')x.world.timeSeconds++;
  if(stage==='camera-before')x.camera.position.x++;
  if(stage==='target-before')x.d.changeTarget({});
  if(stage==='scissor-before')x.d.changeScissor();
  if(stage==='camera-during')x.d.hook(()=>x.camera.position.x++);
  if(stage==='target-during')x.d.hook(()=>x.d.changeTarget({}));
  assert.throws(()=>x.present(v));assert(x.ar.stopped);assert.equal(x.d.draws,stage.endsWith('during')?1:0);assert.equal(x.pipe.snapshot().nativeReturned,0);
 }
});
check('context loss mid-submit and before frame; one epoch, no query end/delete on invalid context, no replay/restoration',()=>{
 const x=setup({profile:true});x.run();x.d.hook(()=>x.d.lose());const y=x.surface(x.domains(x.start()));assert.equal(x.present(y),null);
 assert.equal(x.pipe.snapshot().state,'lost');assert.equal(x.ar.snapshot().phase,'lost');assert.equal(x.pipe.glEpoch,2);assert.equal(x.counts.terraLost,1);assert.equal(x.counts.seaLost,1);assert.equal(x.counts.displayLost,1);assert.equal(x.d.begins,1);assert.equal(x.d.ends,0);assert.equal(x.d.deletes,0);assert.equal(x.d.deadCalls,0);
 x.d.restore();x.pipe.contextLost();assert.equal(x.pipe.glEpoch,2);assert.throws(()=>x.start());x.pipe.dispose();assert.equal(x.d.deadCalls,0);
 const q=setup();q.d.lose();assert.equal(q.counts.displayLost,1);assert.throws(()=>q.start());assert.equal(q.d.draws,0);
});
check('one GPU timing query at native pass; no nested foreign query; asynchronous result and issue/arrival frames',()=>{
 const x=setup({profile:true});
 x.run();x.d.occupy();x.run();assert(x.d.current.foreign);assert.equal(x.d.begins,0);x.d.release();
 for(let i=3;i<=14;i++)x.run();assert.equal(x.d.begins,1);assert.equal(x.d.ends,1);
 x.d.ready(0);for(let i=15;i<=25;i++)x.run();const p=x.pipe.perfSnapshot();assert.equal(p.gpuMs,0);assert.equal(p.gpuIssueFrame,14);assert.equal(p.gpuArrivalFrame,25);
 x.pipe.setProfile(false);assert.equal(x.d.live,0);
 const y=setup({profile:true});y.run();y.d.hook(()=>{throw Error('failed driver')});assert.throws(()=>y.run());assert.equal(y.d.begins,1);assert.equal(y.d.ends,1);assert.equal(y.d.live,0);
});
check('audit/preflight leases close; trace ring bounded and attempted frame before capture retained',()=>{
 const x=setup();assert.throws(()=>x.pipe.borrowRendererForAudit());assert.equal(x.pipe.borrowRendererForPreflight(),x.d.renderer);
 x.ar.setTrace(true);for(let i=0;i<50;i++)x.run();
 assert.throws(()=>x.pipe.borrowRendererForPreflight());assert.equal(x.ar.trace().rows.length,192);assert(x.ar.trace().overwritten>0);
 x.ar.stop('frame',new Error('pre-view'),51);assert.equal(x.ar.trace().rows.at(-1).frameId,51);assert.equal(x.ar.trace().rows.at(-1).simulationTimeS,null);assert.equal(x.ar.snapshot().view.frameId,50);
 const a=setup({audit:true});assert.equal(a.pipe.borrowRendererForAudit(),a.d.renderer);const f=a.start();assert.throws(()=>a.pipe.borrowRendererForAudit());a.present(a.surface(a.domains(f)));a.pipe.dispose();a.pipe.dispose();assert.equal(a.d.disposed,1);
});
console.log(JSON.stringify({...result,count:result.cases.length},null,2));
