// AERA-05. One WebGL2 display and simulation owner. The default framebuffer is a borrowed platform resource, the
// renderer and FramePerf are owned here. Mutable scene objects remain domain-owned.
import * as THREE from './vendor/three.module.min.js';
import {planNearEffects,planLateEffects} from './effects-render-demand.js';
import {planVehiclePresentation} from './vehicle-render-demand.js';
import {FlightLayers} from './flight-layers.js';
import {FramePerf} from './frame-perf.js';

export const NATIVE_PASS_ORDER=Object.freeze(['native-three-scene']);
const LAYERED_PASS_ORDER=Object.freeze(['linear-environment','depth-resolve-and-foreground']);
const SURFACE_WORK_ORDER=Object.freeze(['hydrosphere','cryosphere','terra']),NO_SURFACE_WORK=Object.freeze([]);
export class RenderUnavailable extends Error {}
function createNative(canvas,aspect,mobileAtBoot){
  // MSAA is a context attribute. On desktop spend it on silhouettes, not
  // on a second fullscreen pass. Touch panels keep the small surface path.
  const override=/(?:[?&])msaa=([01])(?:&|$)/.exec(globalThis.location?.search||'');
  const antialias=override?override[1]==='1':!mobileAtBoot;
  const gl=canvas.getContext('webgl2',{antialias,alpha:false,depth:true,powerPreference:'high-performance'});
  if(!gl)throw new RenderUnavailable('WebGL2 unavailable');
  const renderer=new THREE.WebGLRenderer({canvas,context:gl,antialias,logarithmicDepthBuffer:true,powerPreference:'high-performance'});
  renderer.outputColorSpace=THREE.SRGBColorSpace;
  renderer.toneMapping=THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.12;
  const scene=new THREE.Scene();scene.background=new THREE.Color(0x020612);
  const camera=new THREE.PerspectiveCamera(65,aspect,.18,100000000);
  return {gl,renderer,scene,camera};
}
const px=x=>Number.isFinite(x)&&x>=0?x:null;
const vecFrozen=(v,n)=>Array.isArray(v)&&v.length===n&&Object.isFrozen(v)&&v.every(Number.isFinite);
function renderInfo(renderer){
 const i=renderer.info??{};
 return Object.freeze({render:Object.freeze({...i.render}),memory:Object.freeze({...i.memory})});
}
import {RenderBudget,displayLayout} from './render-budget.js';

export class RenderPipeline{
  budget=new RenderBudget();
  #canvas;#gl;#renderer;#scene;#camera;#perf;#now;#state='ready';#epoch=1;#target=null;#targetRev=0;
  #attempt=null;#started=0;#nativeCalls=0;#returned=0;#finished=0;#lastFrame=null;#fault=null;
  #lossHandler=null;#lostListener;#restoredListener;#demand=null;#sceneWork=null;#mediumOwners=null;#mediumState=null;#inSubmit=false;#audit=false;
  #layers=null;#hasWorld=false;#alive=()=>this.#live();#layout=null;#fallback='unbound';
  #capabilities;#viewportScratch=new THREE.Vector4();#scissorScratch=new THREE.Vector4();
  // Dependency injection at construction is for deterministic native-device contract
  // tests, NOT another submission path. Production invokes the sole native factory.
  constructor(canvas,{aspect=1,now=()=>performance.now(),nativeFactory=createNative,audit=false,mobileAtBoot=false}={}){
    if(!canvas||typeof now!=='function'||!Number.isFinite(aspect)||aspect<=0)throw TypeError('Missing native canvas or aspect');
    const {gl,renderer,scene,camera}=nativeFactory(canvas,aspect,mobileAtBoot);
    if(!gl||!renderer||!scene||!camera||typeof renderer.render!=='function'||typeof renderer.getRenderTarget!=='function')throw TypeError('Invalid native primary display device');
    this.#canvas=canvas;this.#gl=gl;this.#renderer=renderer;this.#scene=scene;this.#camera=camera;this.#now=now;
    this.#perf=new FramePerf(gl,now);this.#audit=audit===true;
    this.#capabilities=Object.freeze({webgl2:!!renderer.capabilities?.isWebGL2,threeRevision:THREE.REVISION,
      precision:renderer.capabilities?.precision??null,logarithmicDepthBuffer:!!renderer.capabilities?.logarithmicDepthBuffer,
      depthBits:gl.getParameter?.(gl.DEPTH_BITS)??0,
      maxTextureSize:renderer.capabilities?.maxTextureSize??null,nativeDefaultFramebuffer:true});
    if(!this.#capabilities.webgl2){renderer.dispose?.();throw new RenderUnavailable('Renderer requires WebGL2');}
    this.#lostListener=e=>{e?.preventDefault?.();this.contextLost();};
    // The native renderer may rebuild internal resources on restoration. The game
    // deliberately requires reload; never replay an incomplete pre-loss frame.
    this.#restoredListener=()=>{};
    canvas.addEventListener?.('webglcontextlost',this.#lostListener);
    canvas.addEventListener?.('webglcontextrestored',this.#restoredListener);
    this.#readTarget(null,null,null);
  }
  setCinemaLight(light,extent,mobile,cinema,plane,lod,time){
    this.#layers?.setCinemaLight(light,extent,mobile,cinema,plane,lod,time);
  }
  bindFlightLayers(terrain,sky,decks,cells,surface){
    if(this.#hasWorld)throw Error('World layers already bound');
    this.#hasWorld=true;
    this.#fallback='single-pass device';
    if(!this.#renderer.isWebGLRenderer||this.#renderer.xr?.isPresenting)return;
    if(/[?&]layers=0(?:&|$)/.test(globalThis.location?.search||'')){
      this.#fallback='disabled by URL';return;
    }
    if(!this.#gl.getExtension?.('EXT_color_buffer_float')){
      this.#fallback='no float color attachment';return;
    }
    this.#layers=new FlightLayers(this.#scene,terrain,sky,decks,cells,surface);
    this.#fallback=null;
  }
  get stopped(){return this.#state!=='ready';}
  get lost(){return this.#state==='lost';}
  get glEpoch(){return this.#epoch;}
  // At 100 m, a 24-bit buffer and 18 cm near plane resolve about 3 mm.
  // The submerged scene is local and uses the native framebuffer only.
  get localWaterDepth(){return this.#capabilities.depthBits>=24&&this.#camera.near>=.15;}
  get profileEnabled(){return this.#perf.enabled;}
  // Prime shader programs against the correct colour space without a draw or
  // private render loop. An unattached mesh supplies only the material list.
  // Native scene lights, tone mapping and the one camera remain authoritative.
  primeMaterials(materials){
    const r=this.#renderer;
    // Three also submits shader links without KHR_parallel_shader_compile.
    // This lets the driver start while the volume worker is still baking.
    if(this.stopped||!r.compileAsync)return null;
    const geometry=new THREE.BufferGeometry(),candidate=new THREE.Mesh(geometry,materials);
    try{
      if(this.#layers)r.setRenderTarget(this.#layers.target);
      try{return r.compileAsync(candidate,this.#camera,this.#scene).finally(()=>geometry.dispose());}
      finally{if(this.#layers&&!this.stopped)r.setRenderTarget(null);}
    }catch(error){
      geometry.dispose();
      return Promise.reject(error);
    }
  }
  get now(){return this.#now;}
  // Scene/camera remain native synchronous borrows for producer setup and view rig.
  borrowScene(){return this.#scene;}
  borrowCamera(){return this.#camera;}
  // The world target is sampleable only during the layered foreground draw.
  // Never expose an attachment while it is being written or after fallback.
  borrowGlassBackground(){
    const quad=this.#layers?.quad;
    return quad?.visible?quad.material.uniforms:null;
  }
  // Optional volume shader link/preflight, not runtime native scene submission.
  // It may retain renderer identity for onBeforeRender/driver-link checks.
  borrowRendererForPreflight(){
    if(this.#state!=='ready'||this.#started!==0)throw Error('Renderer setup borrow closed');
    return this.#renderer;
  }
  borrowRendererForAudit(){
    if(!this.#audit)throw Error('Raw inspection requires explicit renderAudit=1');
    if(this.#state!=='ready'||this.#attempt)throw Error('Audit borrow allowed between completed attempts only');
    return this.#renderer;
  }
  bindDemand(owner){
    if(!owner||typeof owner.snapshot!=='function'||typeof owner.clear!=='function'||this.#demand||this.#started!==0||this.stopped)
      throw Error('One render demand owner binds before the first frame');
    this.#demand=owner;return owner;
  }
  // The render layer, not environment/vehicle owners, owns the ordered
  // per-frame preparation schedule. Producers publish data/resources only.
  bindSceneWork(order,producers,validate=null){
    if(this.#sceneWork||this.#started!==0||this.stopped||!Array.isArray(order)||
       !order.length||new Set(order).size!==order.length||Object.keys(producers??{}).length!==order.length||(validate!==null&&typeof validate!=='function')||
       !order.every(id=>typeof id==='string'&&Object.hasOwn(producers,id)&&typeof producers[id]==='function'))
      throw Error('Invalid or duplicate native scene work graph');
    this.#sceneWork=Object.freeze({order:Object.freeze(order.slice()),producers:Object.freeze({...producers}),validate});
  }
  bindMediumOwners(owners){
    if(this.#mediumOwners||this.#started!==0||this.stopped||!Array.isArray(owners)||owners.length!==3||
       new Set(owners).size!==owners.length||!owners.every(o=>typeof o.setVisible==='function'&&typeof o.visible==='boolean'))
      throw Error('Invalid or duplicate display medium owners');
    this.#mediumOwners=Object.freeze(owners.slice());
  }
  selectMedium(receipt,marineDisplay){
    const a=this.#attempt;
    if(this.stopped||!a||a.stage!=='begun'||!a.viewPrepared||a.mediumSelected||
       !this.#mediumOwners||typeof receipt?.underwater!=='boolean'||!Object.isFrozen(receipt)||
       !marineDisplay?.medium?.isColor||!marineDisplay?.waterFog)
      throw Error('Invalid marine medium demand');
    a.mediumSelected=true;a.mediumUnderwater=receipt.underwater;
    if(receipt.underwater&&!this.#mediumState){
      const previous=this.#mediumOwners.map(o=>[o,o.visible]);
      this.#mediumState={previous,background:this.#scene.background,fog:this.#scene.fog};
      for(const [owner] of previous)owner.setVisible(false);
      this.#scene.background=marineDisplay.medium;this.#scene.fog=marineDisplay.waterFog;
    }else if(!receipt.underwater)this.restoreSurfaceMedium();
    return receipt.underwater;
  }
  restoreSurfaceMedium(){
    const saved=this.#mediumState;if(!saved)return false;
    this.#mediumState=null;let fault=null;
    for(const [o,visible] of saved.previous){try{o.setVisible(visible);}catch(error){fault??=error;}}
    this.#scene.background=saved.background;this.#scene.fog=saved.fog;
    if(fault)throw fault;return true;
  }
  planVehicle(input){
    const a=this.#attempt;
    if(this.stopped||!a||a.stage!=='begun'||a.vehiclePlan)throw Error('Invalid or duplicate vehicle render plan');
    return a.vehiclePlan=planVehiclePresentation({...input,frameId:a.frameId});
  }
  acceptVehiclePresentation(receipt){
    const a=this.#attempt,plan=a?.vehiclePlan;
    if(this.stopped||!plan||a.vehicleReceipt||receipt?.frameId!==plan.frameId||receipt.generation!==plan.generation||receipt.kind!==plan.kind||
       receipt.modelPose!==plan.modelPose||receipt.exteriorVisible!==plan.exteriorVisible||receipt.cockpitVisible!==plan.cockpitVisible||receipt.cockpitPose!==plan.cockpitPose||receipt.lodUpdated!==plan.exteriorLOD||receipt.externalDecorated!==plan.externalDecor)
      throw Error('Invalid vehicle presentation completion');
    a.vehicleReceipt=receipt;return receipt;
  }
  acceptObservationPresentation(receipt){
    const a=this.#attempt,plan=a?.vehiclePlan,active=plan?.kind==='observation';
    if(this.stopped||!plan||a.observationReceipt||receipt?.frameId!==plan.frameId||receipt.active!==active||
       receipt.prepared!==active||typeof receipt.lightUpdated!=='boolean')
      throw Error('Invalid observation presentation completion');
    return a.observationReceipt=receipt;
  }
  prepareNearEffects(input,producer){
    const a=this.#attempt;
    if(this.stopped||!a||a.stage!=='begun'||!a.viewPrepared||a.nearEffectsPlan||typeof producer!=='function')
      throw Error('Invalid or duplicate near effect display demand');
    const plan=planNearEffects({...input,frameId:a.frameId});a.nearEffectsPlan=plan;
    a.nearEffectsInput=Object.freeze({...input});
    const r=producer(plan);
    if(r?.frameId!==plan.frameId||r.generation!==plan.generation||r.selectionRevision!==plan.selectionRevision||
       r.kind!==plan.kind||r.wakePrepared!==plan.wakeUpdate||r.airflowPrepared!==plan.airflowUpdate||
       r.wakeEnabled!==plan.wakeEnabled||r.airflowEnabled!==plan.airflowEnabled)
      throw Error('Invalid near-effect display completion');
    return a.nearEffectsReceipt=r;
  }
  acceptLateEffects(request,receipt){
    const a=this.#attempt,plan=request?.workPlan?.lateEffects;
    if(this.stopped||!a||a.request!==request||!plan||a.lateEffectsReceipt||!a.workStarted||
       receipt?.frameId!==plan.frameId||receipt.generation!==plan.generation||receipt.selectionRevision!==plan.selectionRevision||
       receipt.kind!==plan.kind||receipt.airLifePrepared!==true||receipt.jetPrepared!==true||
       receipt.airLifeSuppressed!==plan.airLifeSuppressed||receipt.jetEnabled!==plan.jetEnabled)
      throw Error('Invalid or duplicate late effect display completion');
    return a.lateEffectsReceipt=receipt;
  }
  preparePrimaryView(fn){
    const a=this.#attempt;
    if(!this.#live()||!a||a.stage!=='begun'||a.viewPrepared||typeof fn!=='function')
      throw Error('Invalid duplicate or stale primary view work');
    a.viewPrepared=true;
    const value=fn();
    if(value&&typeof value.then==='function')throw Error('Primary view work must be synchronous');
    if(!this.#live()||this.#attempt!==a)throw Error('Primary view work retired');
    return value;
  }
  executeSceneWork(request,context,runDomain){
    const a=this.#attempt,g=this.#sceneWork;
    if(this.stopped||!a||a.stage!=='prepared'||a.request!==request||!g||
       a.workStarted||request.workPlan.stages!==g.order||typeof runDomain!=='function')
      throw Error('Invalid duplicate or stale scene preparation');
    a.workStarted=true;
    try{
      for(const id of request.workPlan.stages){
        if(this.stopped||this.#attempt!==a)throw Error('Scene preparation retired');
        let calls=0;
        const value=runDomain(id,()=>{
          if(++calls!==1)throw Error('Duplicate scene producer '+id);
          const output=g.producers[id](context,request);
          if(output&&typeof output.then==='function')throw Error('Asynchronous scene producer '+id);
          return output;
        });
        if(calls!==1||this.stopped||this.#attempt!==a)throw Error('Scene producer did not return exactly once: '+id);
        if(value&&typeof value.then==='function')throw Error('Asynchronous scene producer invocation');
      }
      if(this.stopped||this.#attempt!==a||!a.lateEffectsReceipt)throw Error('Scene preparation retired or missing late effect receipt');
      a.workGuard=g.validate?()=>g.validate(context,request):null;
      if(a.workGuard&&a.workGuard()!==true)throw Error('Scene resource binding failed before receipt');
      a.workFinished=true;
      return Object.freeze({frameId:request.frameId,disposition:'scene-work-returned',stageCount:g.order.length});
    }catch(error){this.abort('scene-work',error);throw error;}
  }
  onContextLoss(fn){
    if(typeof fn!=='function'||this.#lossHandler)throw TypeError('Single display context-loss receiver required');
    this.#lossHandler=fn;if(this.lost)fn(this.#epoch);
  }
  #clearDemand(){this.#demand?.clear();}
  contextLost(){
    if(this.#state==='lost'||this.#state==='disposed')return;
    this.#state='lost';++this.#epoch;this.#attempt=null;
    // Never end/delete old driver queries after physical loss.
    this.#perf.contextLost();this.#clearDemand();
    this.#lossHandler?.(this.#epoch);
  }
  #live(){
    if(this.#state!=='ready')return false;
    if(this.#gl.isContextLost?.()){this.contextLost();return false;}
    return true;
  }
  #readTarget(width,height,scale){
    const r=this.#renderer,viewport=r.getViewport(this.#viewportScratch),scissor=r.getScissor(this.#scissorScratch),old=this.#target;
    const reuse=(a,v)=>a&&a[0]===v.x&&a[1]===v.y&&a[2]===v.z&&a[3]===v.w?a:Object.freeze([v.x,v.y,v.z,v.w]);
    const data={environmentWidth:this.#layout?.width,environmentHeight:this.#layout?.height,kind:'default-framebuffer',cssWidth:px(width),cssHeight:px(height),pixelRatio:px(scale),
      widthPx:px(this.#gl.drawingBufferWidth),heightPx:px(this.#gl.drawingBufferHeight),
      viewport:reuse(old?.viewport,viewport),scissor:reuse(old?.scissor,scissor),scissorTest:r.getScissorTest(),
      outputColorSpace:r.outputColorSpace,toneMapping:r.toneMapping,exposure:r.toneMappingExposure,
      autoClear:r.autoClear,autoClearColor:r.autoClearColor,autoClearDepth:r.autoClearDepth,autoClearStencil:r.autoClearStencil,
      sortObjects:r.sortObjects,xrEnabled:r.xr?.enabled??false};
    if(old&&Object.keys(data).every(k=>old[k]===data[k]))return old;
    return this.#target=Object.freeze({...data,modelPixels:this.#layout?.modelPixels,targetRevision:++this.#targetRev});
  }
  extent(){
    const t=this.#target;
    return Object.freeze({widthPx:t.widthPx,heightPx:t.heightPx,cssWidth:t.cssWidth,cssHeight:t.cssHeight,
      environmentWidth:t.environmentWidth,environmentHeight:t.environmentHeight,
      pixelRatio:t.pixelRatio,targetRevision:t.targetRevision,glEpoch:this.#epoch});
  }
  resize(width,height,scale){
    if(!this.#live()||this.#attempt&&this.#attempt.stage!=='begun')throw Error('Resize requires idle or pre-view display');
    if(!Number.isFinite(width)||!Number.isFinite(height)||!Number.isFinite(scale)||width<=0||height<=0||scale<=0)
      throw RangeError('Invalid primary display size');
    let layout=displayLayout(width,height,scale,this.budget.profile,!!this.#layers);
    if(this.#layers){
      const r=this.#renderer,gl=this.#gl,rt=this.#layers.target;
      const allocate=rt.width!==layout.capacityWidth||rt.height!==layout.capacityHeight;
      const max=this.#capabilities.maxTextureSize;
      let valid=layout.capacityWidth<=max&&layout.capacityHeight<=max;
      if(valid){
        this.#layers.resize(layout);
        if(allocate){
          // Check once at allocation. No synchronising framebuffer checks
          // during ordinary scene submission or automatic tier changes.
          try{
            r.setRenderTarget(rt);
            valid=gl.checkFramebufferStatus(gl.FRAMEBUFFER)===gl.FRAMEBUFFER_COMPLETE;
            const cloud=this.#layers.cloudTarget;
            if(valid&&cloud){
              r.setRenderTarget(cloud);
              if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)
                this.#layers.disableCloudTarget();
            }
          }finally{if(this.#live())r.setRenderTarget(null);}
        }
      }
      if(!valid){
        this.#fallback='unsupported environment framebuffer';
        this.#layers.dispose(!this.#live());this.#layers=null;
        layout=displayLayout(width,height,scale,this.budget.profile,false);
      }
    }
    this.#layout=layout;scale=layout.output;
    if(!this.#target||this.#target.pixelRatio!==scale)this.#renderer.setPixelRatio(scale);
    if(!this.#target||this.#target.cssWidth!==width||this.#target.cssHeight!==height||
       !this.#renderer.isWebGLRenderer)this.#renderer.setSize(width,height,false);
    this.#camera.aspect=width/height;this.#camera.updateProjectionMatrix();
    return this.#readTarget(width,height,scale);
  }
  setProfile(on){
    if(this.#attempt||this.stopped)throw Error('Profile mode changes between display attempts');
    this.#perf.set(!!on);
  }
  resetTiming(){
    if(this.#attempt||this.stopped)return false;
    const on=this.#perf.enabled;if(on){this.#perf.set(false);this.#perf.set(true);}return true;
  }
  beginAttempt(frameId,rawMs,profile=this.profileEnabled){
    if(this.stopped||this.#attempt||!Number.isSafeInteger(frameId)||frameId!==this.#started+1||profile!==this.profileEnabled)
      throw Error('Duplicate, stale or invalid display attempt');
    ++this.#started;
    this.#attempt={frameId,stage:'begun',profile,request:null,surface:null};
    if(profile)this.#perf.begin(rawMs,frameId);
    if(!this.#live())return false;
    return true;
  }
  mark(index){if(this.#attempt?.profile)this.#perf.mark(index);}
  #checkTarget(){
    const t=this.#target,r=this.#renderer,v=r.getViewport(this.#viewportScratch),s=r.getScissor(this.#scissorScratch);
    const vv=(v,a)=>v.x===a[0]&&v.y===a[1]&&v.z===a[2]&&v.w===a[3];
    return r.getRenderTarget()===null&&px(this.#gl.drawingBufferWidth)===t.widthPx&&px(this.#gl.drawingBufferHeight)===t.heightPx&&
      vv(v,t.viewport)&&vv(s,t.scissor)&&r.getScissorTest()===t.scissorTest&&
      r.autoClear===t.autoClear&&r.autoClearColor===t.autoClearColor&&r.autoClearDepth===t.autoClearDepth&&r.autoClearStencil===t.autoClearStencil&&
      r.sortObjects===t.sortObjects&&(r.xr?.enabled??false)===t.xrEnabled&&
      r.outputColorSpace===t.outputColorSpace&&r.toneMapping===t.toneMapping&&r.toneMappingExposure===t.exposure;
  }
  prepare(view,{underwater,quality,environmentEnabled,profile,marineActive=underwater}){
    const a=this.#attempt,t=this.#target;
    if(this.stopped||!a||a.stage!=='begun'||view?.frameId!==a.frameId||view.glEpoch!==this.#epoch||
      (this.#sceneWork&&!a.viewPrepared)||view.widthPx!==t.widthPx||view.heightPx!==t.heightPx||view.cssWidth!==t.cssWidth||view.cssHeight!==t.cssHeight||
      !Object.isFrozen(view)||!vecFrozen(view.eye,3)||!vecFrozen(view.origin,3)||!vecFrozen(view.projection,16)||
      !Number.isFinite(view.simulationTimeS)||profile!==a.profile||typeof underwater!=='boolean'||typeof environmentEnabled!=='boolean'||
      (underwater&&environmentEnabled)||typeof quality!=='string'||!quality||typeof marineActive!=='boolean'||(underwater&&!marineActive)||
      (this.#mediumOwners&&(marineActive!==!!a.mediumSelected||(marineActive&&a.mediumUnderwater!==underwater)))||!this.#checkTarget())
      throw Error('Invalid or stale native render request');
    if(this.#sceneWork&&(!a.vehicleReceipt||!a.observationReceipt||!a.nearEffectsReceipt))throw Error('Vehicle/near effect presentation did not publish a current frame product');
    const lateEffects=a.nearEffectsInput?planLateEffects({...a.nearEffectsInput,frameId:a.frameId,underwater,quality}):null;
    const workPlan=Object.freeze({graphics:this.budget.profile,stages:this.#sceneWork?.order??Object.freeze([]),vehicle:a.vehiclePlan??null,nearEffects:a.nearEffectsPlan??null,lateEffects,
      surface:underwater?'skipped-underwater':'updated',surfaceStages:underwater?NO_SURFACE_WORK:SURFACE_WORK_ORDER,marinePresentation:marineActive,
      weatherVisuals:environmentEnabled,localCloudVolumes:environmentEnabled,localAtmosphericOptics:environmentEnabled,
      particulateOptics:environmentEnabled,cloudShadows:environmentEnabled,cryosphere:!underwater,hydrosphereSurface:!underwater,
      nativeOutput:'tone-mapped-srgb-default-framebuffer'});
    const passes=this.#layers&&!underwater?LAYERED_PASS_ORDER:NATIVE_PASS_ORDER;
    const req=Object.freeze({frameId:a.frameId,glEpoch:this.#epoch,view,target:t,passes,workPlan,
      quality,underwater,environmentEnabled,marineActive,profile,simulationTimeS:view.simulationTimeS});
    a.request=req;a.stage='prepared';return req;
  }
  // A producer receipt is a same-frame disposition, not a claim of GPU upload,
  // visible coverage, depth or CPU authority replacement.
  surfaceReady(request,disposition){
    const a=this.#attempt;
    if(this.stopped||!a||a.stage!=='prepared'||a.request!==request||
      (this.#sceneWork&&!a.workFinished)||disposition!==request.workPlan.surface)
      throw Error('Invalid, duplicate or stale surface completion');
    const product=Object.freeze({frameId:a.frameId,glEpoch:this.#epoch,targetRevision:request.target.targetRevision,request,disposition});
    a.surface=product;a.stage='surface-ready';return product;
  }
  present(request,surface,guard){
    const a=this.#attempt;
    if(this.stopped||!a||a.stage!=='surface-ready'||request!==a.request||surface!==a.surface||
       request.target!==this.#target||typeof guard!=='function')throw Error('RenderPipeline requires current surface product');
    // No state or resource may change during query admission or driver return.
    // Caller owns world/camera authority check; pipeline owns the target gates.
    a.stage='submitting';this.#inSubmit=true;
    let ticket=null,ok=false;
    const verify=()=>{if(!guard()||!this.#checkTarget()||(a.workGuard&&a.workGuard()!==true))throw Error('World/view, scene resource or primary framebuffer changed during display');};
    try{
      if(!this.#live())return null;
      verify();
      if(a.profile)ticket=this.#perf.beginGPU(request.frameId);
      if(!this.#live())return null;
      verify();++this.#nativeCalls;
      if(request.passes===LAYERED_PASS_ORDER)this.#layers.render(this.#renderer,this.#scene,this.#camera,this.#alive);
      else this.#renderer.render(this.#scene,this.#camera);
      if(!this.#live())return null;
      verify();
      if(this.#attempt!==a||this.stopped)throw Error('Display attempt retired during native render');
      const receipt=Object.freeze({frameId:request.frameId,glEpoch:request.glEpoch,targetRevision:request.target.targetRevision,
        pass:request.passes.at(-1),passes:request.passes,surface:surface.disposition,disposition:'renderer-returned',gpuCompletion:'unknown',
        render:Object.freeze({...this.#renderer.info?.render})});
      this.#lastFrame=receipt;++this.#returned;a.stage='presented';ok=true;return receipt;
    }catch(error){this.abort('native-submit',error);throw error;}
    finally{
      if(ticket)this.#perf.endGPU(ok,ticket);
      this.#inSubmit=false;if(this.#state==='stopped')this.#perf.clear();
    }
  }
  finishAttempt(){
    const a=this.#attempt;
    if(this.stopped||!a||a.stage!=='presented')throw Error('A finished native display requires a returned pass');
    if(a.profile)this.#perf.end();
    this.#attempt=null;this.#clearDemand();++this.#finished;return this.#lastFrame;
  }
  abort(stage,error,frameId=this.#attempt?.frameId??this.#started){
    if(this.#state!=='ready')return;
    this.#state='stopped';this.#fault=Object.freeze({stage,frameId,reason:String(error?.message??error).slice(0,240)});
    this.#attempt=null;this.#clearDemand();
    if(!this.#inSubmit)this.#perf.clear();
  }
  getRenderInfo(){return renderInfo(this.#renderer);}
  perfSnapshot(){return this.#perf.snapshot();}
  snapshot(){
    return {layers:this.#layers?.snapshot()??null,fallback:this.#fallback,state:this.#state,glEpoch:this.#epoch,target:this.#target,
      capabilities:this.#capabilities,passes:this.#lastFrame?.passes??NATIVE_PASS_ORDER,
      attemptsStarted:this.#started,nativeCalls:this.#nativeCalls,nativeReturned:this.#returned,attemptsFinished:this.#finished,
      activeStage:this.#attempt?.stage??null,activeFrameId:this.#attempt?.frameId??null,lastFrame:this.#lastFrame,
      fault:this.#fault,sceneWork:this.#sceneWork?{stages:this.#sceneWork.order,prepared:this.#attempt?.workFinished??false}:null,profileEnabled:this.profileEnabled,demand:this.#demand?.snapshot()??null};
  }
  dispose(){
    if(this.#state==='disposed')return;
    if(this.#inSubmit)throw Error('Display resources cannot be disposed inside a native pass');
    if(!this.lost&&this.#gl.isContextLost?.())this.contextLost();
    const lost=this.lost;
    if(!lost)this.#perf.set(false);
    this.#attempt=null;this.#clearDemand();this.#demand=null;this.#sceneWork=null;this.#lossHandler=null;this.#mediumState=null;this.#mediumOwners=null;
    this.#canvas.removeEventListener?.('webglcontextlost',this.#lostListener);
    this.#canvas.removeEventListener?.('webglcontextrestored',this.#restoredListener);
    this.#state='disposed';
    // Producers dispose their own scene objects before retiring the driver. Lost
    // contexts have no valid GPU objects to delete; the page reloads.
    this.#layers?.dispose(lost);this.#layers=null;
    if(!lost)this.#renderer.dispose();
  }
}
