// AERA foundation. No scheduler clock, global sampler, render graph, plugin lookup
// or second renderer. All callbacks run synchronously on the existing RAF.
const STAGES=['authority-ready','world-ready','view-ready','marine-presentation-ready','global-cloud-ready','weather-ready','clouds-ready','atmosphere-ready','particulates-ready','lighting-ready','shadows-ready','decorations-ready','hydrosphere-ready','cryosphere-ready','terrain-ready','native-submit'];
const freeze = obj => { for(const v of Object.values(obj))if(v&&typeof v==='object'&&!Object.isFrozen(v))freeze(v);return Object.freeze(obj);};
const product=(id,contract,receiver,stage,revision,validity)=>({id,contract,receiver,stage,revision,validity});
const input=(id,contract,receiver,by)=>({id,contract,receiver,by});
const heightContract='unit sphere direction to spherical MSL metres + signed geographic land mask; native features';
const BASE_REGISTRY=freeze([
  {id:'TerrainAuthority',lifetime:'existing terrain.js functions bound once; never resampled by registry; no DEM switch',
    inputs:[],outputs:[product('nativeTerrainQuery',heightContract,'terrain authority','authority-ready','native P1 generator identity + uint32 terrain seed',
    'synchronous finite sample; zero elevation valid (not a water classifier); features are evidence, not independent genera')]},
  {id:'WorldContext',lifetime:'existing app owner; borrowed, no AERA tick or eager sampling',
    inputs:[input('nativeTerrainQuery',heightContract,'terrain authority','world-ready')],outputs:[product('worldClock','simulation seconds','world','world-ready','existing setFrame cadence','finite; zero and paused are valid'),
    product('regionalWeather','provider + enabled flag','world','world-ready','existing WeatherSystem instance/seed and world time','null provider differs from disabled and zero wind')]},
  {id:'PrimaryView',lifetime:'one current primary view; published scalars and vectors are immutable',
    inputs:[input('worldClock','simulation seconds','world','view-ready')],outputs:[
    product('displayView','ECEF metres, Three/WebGL projection, buffer and display px','camera eye','view-ready','frameId + pose/projection/viewport/GL epochs','unknown extent = null, genuine zero is valid'),
    product('displayOrigin','ECEF metres','floating-origin anchor','view-ready','originEpoch','finite; not the view eye')]},
  {id:'Terra',lifetime:'existing Terrain owner; shared material and scene nodes are never swapped here',
    inputs:[input('nativeTerrainQuery',heightContract,'terrain authority','terrain-ready'),input('displayView','ECEF metres, Three/WebGL projection, buffer and display px','camera eye','terrain-ready'),
    input('displayOrigin','ECEF metres','floating-origin anchor','terrain-ready'),
    input('regionalWeather','provider + enabled flag','world','terrain-ready')],outputs:[
    product('surfaceUpdate','published CPU-side update disposition','native scene','terrain-ready','frameId + Terra-owned demand/attempt state','updated or explicitly skipped underwater; not proof of upload/draw/coverage')]},
  {id:'RenderPipeline',lifetime:'owns native default framebuffer, renderer, pass submission and asynchronous timer; no retry after entry',
    inputs:[input('surfaceUpdate','published CPU-side update disposition','native scene','native-submit')],outputs:[
    product('sceneSubmission','native renderer returned','primary framebuffer','native-submit','frameId + glEpoch','logical submit only; driver completion is unknown')]}
]);
// AERA-02: one primary synchronous display transaction, not an independent simulation tick.
// Named slots control permission to consume per-frame outputs, not implementation algorithms.
// One canonical managed runtime. The immutable predecessor remains the archive.
export const ENVIRONMENT_DOMAIN_ORDER=Object.freeze(['marinePresentation','globalCloud','weather','clouds','atmosphere','particulates','lighting','shadows','decorations']);
const ALL_MANAGED=Object.freeze([...ENVIRONMENT_DOMAIN_ORDER,'hydrosphere','cryosphere','terra','nativeDisplay']);
const READS=freeze([[],['marinePresentation'],['globalCloud'],['globalCloud','weather'],['globalCloud','weather','clouds'],['atmosphere'],['weather','clouds','atmosphere'],['globalCloud','weather','clouds','lighting'],['atmosphere','lighting','shadows']]);
const HYDRO_INDEX=ENVIRONMENT_DOMAIN_ORDER.length,CRYO_INDEX=HYDRO_INDEX+1,TERRA_INDEX=CRYO_INDEX+1,NATIVE_DISPLAY_INDEX=TERRA_INDEX+1;
const managedMeta=[
 ['MarineDisplay','local marine rendering medium, wake and water bindings; no physical solver','marine-presentation-ready'],
 ['GlobalCloudDisplay','owned cloud shell view/clock and binding generation','global-cloud-ready'],
 ['WeatherPresentation','native weather presentation and bindings; no alternate weather field','weather-ready'],
 ['LocalCloudVolumes','camera-local immersion and updated volume bindings; unitless','clouds-ready'],
 ['CameraAtmosphere','native observer-local air look, visibility and haze','atmosphere-ready'],
 ['ParticulateOptics','camera-local attenuation and visual bindings; no new particle solver','particulates-ready'],
 ['SolarLighting','native direct and ambient lighting and planetary visibility','lighting-ready'],
 ['CloudShadow','native projected cloud-shadow bindings','shadows-ready'],
 ['SceneDecorations','native generic atmosphere/vehicle display feedback','decorations-ready']
];
const viewInput=()=>input('displayView','ECEF metres, Three/WebGL projection, buffer and display px','camera eye','view-ready');
const weatherInput=()=>input('regionalWeather','provider + enabled flag','world','world-ready');
const timeInput=()=>input('worldClock','simulation seconds','world','world-ready');
const ownProduct=k=>product('ef:'+ENVIRONMENT_DOMAIN_ORDER[k],managedMeta[k][1],'primary environment',managedMeta[k][2],
 'current primary view identity and authoritative world clock','disposition is synchronous; arbitrary owner return values are not GPU completion');
const ownInput=(source,k)=>input('ef:'+ENVIRONMENT_DOMAIN_ORDER[source],managedMeta[source][1],'primary environment',managedMeta[k][2]);
const weatherOwner=(v,k)=>({id:v[0],lifetime:v[0]==='GlobalCloudDisplay'?'independent GlobalCloudDisplay owns atlas/geometry/materials and publishes same-frame view/clock':'native owner; synchronous display invocation',
 inputs:[viewInput(),timeInput(),weatherInput(),...(['globalCloud','atmosphere','particulates'].includes(ENVIRONMENT_DOMAIN_ORDER[k])?[input(demandProduct.id,demandProduct.contract,demandProduct.receiver,managedMeta[k][2])]:[]),...READS[k].map(n=>ownInput(ENVIRONMENT_DOMAIN_ORDER.indexOf(n),k))],outputs:[ownProduct(k)]});
const demandProduct=product('renderRequest','immutable native display request and resource generation','primary display','view-ready','frameId+GL epoch+targetRevision','ordered native pass and demand; not an arbitrary renderer call');
const seaProduct=product('hydrosphereDisplay','optical chart and local water uniforms at the primary observer','regional sea','hydrosphere-ready','frame/region and provider','applied or explicitly skipped underwater; not an actual texture transfer');
const cryoProduct=product('cryosphereDisplay','view-dependent ice geometry and existing surface optical inputs','native scene','cryosphere-ready','frame and view','applied or explicitly skipped underwater');
export const ENVIRONMENT_REGISTRY=freeze([
 ...BASE_REGISTRY.slice(0,3),
 {id:'RenderPlanning',lifetime:'view-ready phase of the same RenderPipeline owner; publishes one native request, not another renderer',inputs:[viewInput(),timeInput(),weatherInput()],outputs:[demandProduct]},
 ...managedMeta.map(weatherOwner),
 {id:'Hydrosphere',lifetime:'independent ocean display atlas, regional chart and visible wave uniforms; no physical wave owner',
  inputs:[viewInput(),timeInput(),weatherInput()],outputs:[seaProduct]},
 {id:'Cryosphere',lifetime:'independent ice display mesh, authority climate is separate',inputs:[viewInput(),timeInput(),weatherInput()],outputs:[cryoProduct]},
 {...BASE_REGISTRY[3],inputs:[...BASE_REGISTRY[3].inputs,input(seaProduct.id,seaProduct.contract,seaProduct.receiver,'terrain-ready'),input(cryoProduct.id,cryoProduct.contract,cryoProduct.receiver,'terrain-ready')]},
 {...BASE_REGISTRY[4],inputs:[...BASE_REGISTRY[4].inputs,input(demandProduct.id,demandProduct.contract,demandProduct.receiver,'native-submit'),...managedMeta.map((m,k)=>input('ef:'+ENVIRONMENT_DOMAIN_ORDER[k],m[1],'primary environment','native-submit'))]}
]);
const OUTCOMES=Object.freeze(['not-run','running','returned','skipped-underwater','failed']);
const HISTORY=120,COUNT=ALL_MANAGED.length;
// Bounded optional JS wall-time ledger. Only requested frames touch a clock. Never pretends
// to time GPU completion. One bounded CPU ring, not an ever-growing frame/event array.
class EnvironmentWorkLedger{
 constructor(now){this.now=now;this.counts=Array.from({length:COUNT},()=>new Float64Array(5));
  this.states=new Uint8Array(COUNT);this.lastMs=new Float64Array(COUNT);this.lastMs.fill(NaN);
  this.history=null;this.head=0;this.filled=0;this.profile=false;this.frameId=null;this.profiledFrames=0;}
 resetTiming(){this.profile=false;this.head=0;this.filled=0;this.profiledFrames=0;this.lastMs.fill(NaN);}
 begin(id,profile){this.profile=profile;this.frameId=id;this.states.fill(0);this.lastMs.fill(NaN);
  if(profile){if(!this.history)this.history=new Float64Array(HISTORY*COUNT);this.slot=this.head;this.head=(this.head+1)%HISTORY;
   this.filled=Math.min(this.filled+1,HISTORY);this.profiledFrames++;this.history.fill(NaN,this.slot*COUNT,(this.slot+1)*COUNT);}}
 start(i){this.states[i]=1;this.counts[i][1]++;return this.profile?this.now():null;}
 finish(i,disposition,t){this.states[i]=disposition;this.counts[i][disposition]++;
  if(this.profile&&t!==null&&disposition!==3){const v=this.now()-t;
   if(Number.isFinite(v)&&v>=0){this.lastMs[i]=v;this.history[this.slot*COUNT+i]=v;}}}
 skip(i){this.finish(i,3,null);}
 snapshot(){const owners={};for(let k=0;k<COUNT;k++){const a=[],c=this.counts[k];if(this.history)for(let j=0;j<this.filled;j++){const x=this.history[j*COUNT+k];if(Number.isFinite(x))a.push(x);}
   a.sort((p,q)=>p-q);const quant=f=>a.length?a[Math.ceil(a.length*f)-1]:null;
   owners[ALL_MANAGED[k]]={disposition:OUTCOMES[this.states[k]],started:c[1],returned:c[2],skipped:c[3],failed:c[4],lastCpuWallMs:Number.isFinite(this.lastMs[k])?this.lastMs[k]:null,samples:a.length,p50CpuWallMs:quant(.5),p95CpuWallMs:quant(.95)};}
  return {managed:true,frameId:this.frameId,profile:this.profile,profiledFrames:this.profiledFrames,capacity:HISTORY,unit:'synchronous host wall ms; no GPU completion',owners};}
}
// Checked once at boot (also independently exercised with deliberately bad manifests).
export function validateEnvironmentRegistry(registry){
  const domains=new Map(), products=new Map();
  for(const d of registry){
    if(!d.id||domains.has(d.id)||!d.lifetime)throw TypeError('Duplicate/missing AERA owner or lifetime');domains.set(d.id,{dependencies:new Set(),mark:0});
    for(const p of d.outputs){if(products.has(p.id)||!p.id||!p.contract||!p.receiver||!p.revision||!p.validity||!STAGES.includes(p.stage))
      throw TypeError('Invalid/duplicate AERA product: '+p.id);products.set(p.id,{product:p,owner:d.id});}
  }
  for(const d of registry)for(const i of d.inputs){const producer=products.get(i.id),p=producer?.product;
    if(!p||p.contract!==i.contract||p.receiver!==i.receiver||!STAGES.includes(i.by)||STAGES.indexOf(p.stage)>STAGES.indexOf(i.by))
      throw TypeError('Unresolved, mismatched or premature AERA input: '+i.id);
    domains.get(d.id).dependencies.add(producer.owner);}
  // An owner is one synchronous execution boundary. Stage equality alone does
  // not permit reading one's own current-frame output, or mutual owner reads.
  // This is validation only; do not construct a dispatch order or runtime DAG.
  function visit(id){
    const d=domains.get(id);
    if(d.mark===1)throw TypeError('Cyclic AERA owner dependency: '+id);
    if(d.mark===2)return;
    d.mark=1;for(const other of d.dependencies)visit(other);d.mark=2;
  }
  for(const id of domains.keys())visit(id);
  return true;
}
const px=v=>Number.isFinite(v)&&v>=0?v:null;
function vec(old,x,y,z){
  if(old&&old[0]===x&&old[1]===y&&old[2]===z)return old;
  if(!Number.isFinite(x)||!Number.isFinite(y)||!Number.isFinite(z))throw TypeError('Invalid AERA vector');
  return Object.freeze([x,y,z]);
}
function matrix(old,e){
  if(!e||e.length!==16)throw TypeError('AERA projection matrix unavailable');
  if(old){let i=0;while(i<16&&e[i]===old[i])++i;if(i===16)return old;}
  const a=Array.from(e);if(!a.every(Number.isFinite))throw TypeError('Invalid AERA projection');return Object.freeze(a);
}
// Only the managed synchronous transaction borrows caller camera/eye/origin.
// Never retain these live objects in ViewStamp/world products or past a terminal frame.
// Direct native local coordinates avoid a lossy ECEF subtraction round trip.
const cameraLenses=Object.freeze(['fov','aspect','near','far','zoom','filmGauge','filmOffset']);
const cameraMatrices=Object.freeze(['matrix','matrixWorld','matrixWorldInverse','projectionMatrixInverse']);
const vectorIs=(a,b)=>!!a&&a.x===b[0]&&a.y===b[1]&&a.z===b[2];
class ManagedFrameGuard{
  constructor(){this.pose=new Float64Array(10);this.matrices=new Float64Array(16*cameraMatrices.length);
    this.lens=new Array(cameraLenses.length);this.eye=null;this.origin=null;this.parent=null;}
  capture(c,eye,origin){
    const p=c.position,q=c.quaternion,x=c.scale;
    this.pose.set([p.x,p.y,p.z,q.x,q.y,q.z,q.w,x.x,x.y,x.z]);
    for(let k=0;k<cameraMatrices.length;k++)this.matrices.set(c[cameraMatrices[k]].elements,k*16);
    for(let k=0;k<cameraLenses.length;k++)this.lens[k]=c[cameraLenses[k]];
    this.parent=c.parent;this.auto=c.matrixAutoUpdate;this.worldAuto=c.matrixWorldAutoUpdate;
    this.eye=eye;this.origin=origin;
  }
  match(c,v){
    if(!vectorIs(this.eye,v.eye)||!vectorIs(this.origin,v.origin)||c.parent!==this.parent||
      c.matrixAutoUpdate!==this.auto||c.matrixWorldAutoUpdate!==this.worldAuto)return false;
    const a=this.pose,p=c.position,q=c.quaternion,x=c.scale;
    if(p.x!==a[0]||p.y!==a[1]||p.z!==a[2]||q.x!==a[3]||q.y!==a[4]||q.z!==a[5]||q.w!==a[6]||
      x.x!==a[7]||x.y!==a[8]||x.z!==a[9])return false;
    for(let k=0;k<cameraLenses.length;k++)if(c[cameraLenses[k]]!==this.lens[k])return false;
    for(let k=0;k<cameraMatrices.length;k++){const e=c[cameraMatrices[k]].elements;for(let j=0;j<16;j++)if(e[j]!==this.matrices[k*16+j])return false;}
    const e=c.projectionMatrix.elements;for(let j=0;j<16;j++)if(e[j]!==v.projection[j])return false;
    return true;
  }
  close(){this.eye=this.origin=this.parent=null;}
}
const events=['view','surface-start','terrain-ready','underwater-skip','submit-start','submit-returned','stop','context-lost'];
const TRACE_CAPACITY=192;
class TraceRing {
  constructor(){this.records=new Float64Array(TRACE_CAPACITY*7);this.total=0;}
  write(kind,view,epoch,attempt=view?.frameId??0){const n=7*(this.total++%TRACE_CAPACITY),r=this.records;
    r[n]=kind;r[n+1]=attempt;r[n+2]=view?.simulationTimeS??NaN;r[n+3]=view?.originEpoch??0;
    r[n+4]=view?.cameraRevision??0;r[n+5]=view?.projectionRevision??0;r[n+6]=epoch;}
  read(){const first=Math.max(0,this.total-TRACE_CAPACITY),rows=[];
    for(let j=first;j<this.total;j++){const n=7*(j%TRACE_CAPACITY),r=this.records;
      rows.push({sequence:j+1,event:events[r[n]],frameId:r[n+1],simulationTimeS:Number.isNaN(r[n+2])?null:r[n+2],
        originEpoch:r[n+3],cameraRevision:r[n+4],projectionRevision:r[n+5],glEpoch:r[n+6]});}
    return {capacity:TRACE_CAPACITY,total:this.total,overwritten:first,rows};}
}
// Explicit, bounded boot options only; no arbitrary numeric URL input or auto tuning.
export function readTerraBootOptions(href){
  try{
    const q=new URL(href).searchParams,terrainMode=q.get('terra')==='cooperative'?'cooperative':'legacy';
    return {terrainMode,terrainBudget:terrainMode==='cooperative'&&q.get('terraBudget')==='balanced'?'balanced':'conservative'};
  }catch{return {terrainMode:'legacy',terrainBudget:'conservative'};}
}
export class AeraRuntime {
  constructor({world,authority,terrain,renderPipeline,getDpr,terrainMode='legacy',terrainBudget='conservative',hydrosphere,cryosphere,seaHistoryRevision=0,onDisplayLoss}){
    this.registry=ENVIRONMENT_REGISTRY;
    validateEnvironmentRegistry(this.registry);
    if(!world||typeof terrain?.prepareView!=='function'||typeof hydrosphere?.prepare!=='function'||typeof cryosphere?.update!=='function'||
        !renderPipeline||renderPipeline.stopped||typeof renderPipeline.prepare!=='function'||typeof renderPipeline.present!=='function')throw TypeError('Missing canonical AERA owner');
    if(typeof authority?.elevation!=='function'||typeof authority?.sampleLandAndElevation!=='function'||typeof authority?.sampleSurfaceFeatures!=='function'||
       !Number.isInteger(authority.seed)||authority.seed<0||authority.seed>0xffffffff||!Number.isFinite(authority.radiusM)||authority.radiusM<=0||
       authority.seed!==world.terrainSeed||authority.radiusM!==world.radiusM)throw TypeError('Missing or inconsistent native TerrainAuthority binding');
    // Witness existing provider identity, not an indirection injected into the hot samplers.
    // No alternate provider can be hot-swapped here. New sources require their own datum,
    // no-data semantics, provenance, inputs and revision; these fields are not a DEM API.
    this.authority=Object.freeze({...authority});
    if(!hydrosphere.isAttachedTo(terrain.material))throw TypeError('Independent Hydrosphere material must match Terra surface');
    this.hydrosphere=hydrosphere;this.cryosphere=cryosphere;
    this._seaSource=hydrosphere.bindSource(world.weather,world.weatherSeed??null,seaHistoryRevision);
    this.authorityInfo=Object.freeze({provider:'native-procedural',basis:'V28Q-P1',contractRevision:1,terrainSeed:authority.seed,radiusM:authority.radiusM,
      coordinates:'Y-north ECEF unit direction; height above native spherical MSL (m)'});
    this.world=world;this.terrain=terrain;this.renderPipeline=renderPipeline;this.camera=renderPipeline.borrowCamera();
    this.getDpr=getDpr??(()=>null);
    this.requestedMode=terrainMode==='cooperative'?'cooperative':'legacy';
    this.requestedBudget=this.requestedMode==='cooperative'&&terrainBudget==='balanced'?'balanced':'conservative';
    this.mode='legacy';this.budgetPreset=null;this.bootFallback=null;
    if(this.requestedMode==='cooperative'){
      try{
        const options=this.requestedBudget==='balanced'?{sliceMs:4,maxSteps:420,maxGroups:3}:{};
        if(terrain.setExecutionMode('cooperative',options)!=='cooperative')throw Error('Requested Terra candidate mode not available');
        this.mode='cooperative';this.budgetPreset=this.requestedBudget;
      }catch(error){
        // The Terra owner rolls back any partial initial hook registrations.
        // Only verified legacy state permits fallback, before any surface work.
        // Never use this to catch/replay a failed nontransactional frame.
        if(terrain.getTerraStats?.()?.mode!=='legacy')throw error;
        this.bootFallback=String(error?.message??error).slice(0,240);
      }
    }
    this.frameId=0;this.phase='idle';this.view=null;this.fault=null;this.lost=false;
    this.surfaceCount=0;this.skipCount=0;this.submitCount=0;this.tracing=false;this.ring=null;
    this.environmentFrame=null;this._envOwner=-1;this._envNext=0;this._surfaceProduct=null;
    this._envWork=new EnvironmentWorkLedger(renderPipeline.now);
    this._envOut=new Array(ENVIRONMENT_DOMAIN_ORDER.length);
    // The atmosphere adapters close over exactly the boot-time WeatherSystem;
    // a provider/seed swap without rebuilding that binding would split domains.
    this._nativeEnvironmentBinding=Object.freeze({weather:world.weather,weatherSeed:world.weatherSeed??null});
    this._frameGuard=new ManagedFrameGuard();
    renderPipeline.onContextLoss(epoch=>{this._contextLost(epoch);onDisplayLoss?.();});
  }
  get glEpoch(){return this.renderPipeline.glEpoch;}
  get stopped(){return this.lost||this.fault!==null;}
  resetEnvironmentTiming(){
    if(!['idle','submitted','stopped','lost'].includes(this.phase))return false;
    this._envWork.resetTiming();return true;
  }
  _event(i){if(this.tracing)this.ring.write(i,this.view,this.glEpoch);}
  setTrace(on){this.tracing=!!on;if(this.tracing&&!this.ring)this.ring=new TraceRing();}
  trace(){return this.ring?this.ring.read():{capacity:TRACE_CAPACITY,total:0,overwritten:0,rows:[]};}
  capture(eye,origin){
    if(this.stopped||!(this.phase==='idle'||this.phase==='submitted'))throw Error('AERA cannot begin another frame');
    const prev=this.view,c=this.camera,m=c.matrixWorld.elements,sim=this.world.timeSeconds;
    if(!Number.isFinite(sim)||!Number.isFinite(eye.x)||!Number.isFinite(eye.y)||!Number.isFinite(eye.z)||
      !Number.isFinite(origin.x)||!Number.isFinite(origin.y)||!Number.isFinite(origin.z))throw TypeError('Invalid AERA clock or ECEF position');
    // Visuals finalized this unscaled camera's matrixWorld in the native path. No second
    // scene traversal/getWorldDirection call. Only changed immutable arrays are copied.
    const e=vec(prev?.eye,eye.x,eye.y,eye.z),o=vec(prev?.origin,origin.x,origin.y,origin.z),
      right=vec(prev?.right,m[0],m[1],m[2]),up=vec(prev?.up,m[4],m[5],m[6]),forward=vec(prev?.forward,-m[8],-m[9],-m[10]);
    const projection=matrix(prev?.projection,c.projectionMatrix.elements);
    const {widthPx,heightPx,cssWidth,cssHeight}=this.renderPipeline.extent(),dpr=this.getDpr();
    const ratio=Number.isFinite(dpr)&&dpr>0?dpr:null,
      displayWidthPx=cssWidth===null||ratio===null?null:Math.round(cssWidth*ratio),displayHeightPx=cssHeight===null||ratio===null?null:Math.round(cssHeight*ratio);
    this.view=Object.freeze({frameId:++this.frameId,viewId:'primary',simulationTimeS:sim,glEpoch:this.glEpoch,
      originEpoch:(prev?.originEpoch??0)+(prev?.origin!==o),cameraRevision:(prev?.cameraRevision??0)+
        (prev?.eye!==e||prev?.right!==right||prev?.up!==up||prev?.forward!==forward),
      projectionRevision:(prev?.projectionRevision??0)+(prev?.projection!==projection),
      viewportRevision:(prev?.viewportRevision??0)+(prev?.widthPx!==widthPx||prev?.heightPx!==heightPx||
        prev?.cssWidth!==cssWidth||prev?.cssHeight!==cssHeight||prev?.dpr!==ratio),
      eye:e,origin:o,right,up,forward,projection,widthPx,heightPx,cssWidth,cssHeight,displayWidthPx,displayHeightPx,dpr:ratio});
    this._frameGuard.capture(c,eye,origin);
    this.phase='view';this._event(0);return this.view;
  }
  beginEnvironment(view,options={}){
    if(this.stopped||view!==this.view||this.phase!=='view')throw Error('Stale or duplicate environment entry');
    const w=this.world,{underwater,quality,environmentEnabled,profile=false,marineActive=underwater}=options;
    // Owner admission errors here represent real drift, not an out-of-order
    // caller typo. Stop once; restoring a mutated object must not allow replay.
    if(!this._nativeBindingCurrent()||!this._frameGuard.match(this.camera,view)){
      const err=Error('Native provider or camera/view changed before environment entry');this.stop('environment-begin',err);throw err;
    }
    if(typeof underwater!=='boolean'||typeof environmentEnabled!=='boolean'||typeof profile!=='boolean'||typeof quality!=='string'||!quality||
       environmentEnabled!==(!!w.weatherEnabled&&!underwater)||w.timeSeconds!==view.simulationTimeS||w.terrainSeed!==this.authority.seed||
       w.radiusM!==this.authority.radiusM)throw Error('Invalid or inconsistent AERA environment stamp');
    const s=w.solarDirection;if(!s||!Number.isFinite(s.x)||!Number.isFinite(s.y)||!Number.isFinite(s.z))throw Error('Missing finite solar direction in managed environment');
    const world=Object.freeze({timeSeconds:view.simulationTimeS,terrainSeed:w.terrainSeed,weatherSeed:w.weatherSeed??null,
      radiusM:w.radiusM,weatherEnabled:!!w.weatherEnabled,solarDirection:vec(this.environmentFrame?.world.solarDirection,s.x,s.y,s.z)});
    const renderRequest=this.renderPipeline.prepare(view,{underwater,quality,environmentEnabled,profile,marineActive});
    const ef=Object.freeze({frameId:view.frameId,simulationTimeS:view.simulationTimeS,view,world,underwater,quality,environmentEnabled,profile,marineActive,renderRequest});
    this._envWeather=w.weather;this._envNext=0;this._envOwner=-1;this._envOut.fill(undefined);this.environmentFrame=ef;
    this._envWork.begin(view.frameId,profile);this.phase='environment';return ef;
  }
  _nativeBindingCurrent(){
    const w=this.world,b=this._nativeEnvironmentBinding;
    return w.weather===b.weather&&(w.weatherSeed??null)===b.weatherSeed;
  }
  _viewUnchanged(ef){return this._frameGuard.match(this.camera,ef.view);}
  _frameUnchanged(ef){return this._worldUnchanged(ef)&&this._viewUnchanged(ef);}
  _worldUnchanged(ef){
    const w=this.world,a=ef.world,s=w.solarDirection;
    return w.timeSeconds===ef.simulationTimeS&&w.terrainSeed===a.terrainSeed&&(w.weatherSeed??null)===a.weatherSeed&&
      w.radiusM===a.radiusM&&!!w.weatherEnabled===a.weatherEnabled&&w.weather===this._envWeather&&this._nativeBindingCurrent()&&s&&
      s.x===a.solarDirection[0]&&s.y===a.solarDirection[1]&&s.z===a.solarDirection[2];
  }
  readDomain(ef,key){
    const k=ENVIRONMENT_DOMAIN_ORDER.indexOf(key),id=this._envOwner;
    if(this.stopped||ef!==this.environmentFrame||id<0||k<0||k>=id||!READS[id].includes(key))throw Error('Invalid undeclared or stale AERA domain read: '+key);
    return this._envOut[k];
  }
  runDomain(ef,key,fn){
    const k=this._envNext;
    if(this.stopped||ef!==this.environmentFrame||ef.view!==this.view||this.phase!=='environment'||
       this._envOwner!==-1||k>=ENVIRONMENT_DOMAIN_ORDER.length||ENVIRONMENT_DOMAIN_ORDER[k]!==key||typeof fn!=='function')throw Error('Stale, duplicate or out-of-order AERA owner: '+String(key));
    this._envOwner=k;const score=this._envWork,started=score.start(k);
    try{
      if(!this._frameUnchanged(ef))throw Error('World stamp or camera/view changed before '+key);
      const result=fn(ef);
      if(result&&(typeof result==='object'||typeof result==='function')&&typeof result.then==='function')throw Error('Asynchronous AERA owner not supported: '+key);
      if(this.stopped||!this._frameUnchanged(ef))throw Error('Lost or changed environment or camera/view during '+key);
      this._envOut[k]=result;this._envNext=k+1;score.finish(k,2,started);
      if(this._envNext===ENVIRONMENT_DOMAIN_ORDER.length){this._envOut.fill(undefined);this.phase='environment-ready';}
      return result;
    }catch(err){score.finish(k,4,started);this._envOut.fill(undefined);if(!this.stopped)this.stop('environment:'+key,err);throw err;}
    finally{this._envOwner=-1;}
  }
  updateTerrain(view,eye,origin,underwater,quality){
    const work=this._envWork,ef=this.environmentFrame;
    if(this.stopped||view!==this.view||this.phase!=='environment-ready')throw Error('Stale or duplicate Terra entry');
    if(!ef||ef.view!==view||underwater!==ef.underwater||quality!==ef.quality)throw Error('Inconsistent environment-to-surface handoff');
    if(!this._frameUnchanged(ef)){const err=Error('World stamp or camera/view changed before surface');this.stop('surface-admission',err);throw err;}
    if(!vectorIs(eye,view.eye)||!vectorIs(origin,view.origin))throw Error('Terra synchronous eye/origin differs from published view');
    if(ef.renderRequest.workPlan.surface==='skipped-underwater'){
      work.skip(HYDRO_INDEX);work.skip(CRYO_INDEX);work.skip(TERRA_INDEX);++this.skipCount;
      this._surfaceProduct=this.renderPipeline.surfaceReady(ef.renderRequest,'skipped-underwater');
      this.phase='surface-ready';this._event(3);return this._surfaceProduct;
    }
    // RenderPipeline is the sole owner of display work demand; AERA validates
    // world/view and records actual producer outcomes, never selects a second path.
    const order=ef.renderRequest.workPlan.surfaceStages;
    if(order.length!==3||order[0]!=='hydrosphere'||order[1]!=='cryosphere'||order[2]!=='terra')throw Error('Invalid surface plan');
    const verify=()=>{if(this.stopped||!this._frameUnchanged(ef)||!vectorIs(eye,view.eye)||!vectorIs(origin,view.origin))throw Error('Lost or changed surface frame');};
    this._event(1);let owner=-1,t;
    try{
      for(const id of order){
        owner=id==='hydrosphere'?HYDRO_INDEX:id==='cryosphere'?CRYO_INDEX:TERRA_INDEX;
        this.phase=id;t=work.start(owner);verify();
        if(id==='hydrosphere')this.hydrosphere.prepare(ef,eye,origin,this._seaSource,verify);
        else if(id==='cryosphere')this.cryosphere.update(eye,ef.renderRequest.workPlan.cryosphere);
        else this.terrain.prepareView(eye,origin,view);
        verify();work.finish(owner,2,t);owner=-1;
      }
      this._surfaceProduct=this.renderPipeline.surfaceReady(ef.renderRequest,'updated');
      ++this.surfaceCount;this.phase='surface-ready';this._event(2);return this._surfaceProduct;
    }catch(err){if(owner>=0)work.finish(owner,4,t);if(!this.stopped)this.stop(this.phase,err);throw err;}
  }
  present(view){
    if(this.stopped||view!==this.view||this.phase!=='surface-ready')throw Error('Stale or duplicate display without surface completion');
    const ef=this.environmentFrame,work=this._envWork,t=work.start(NATIVE_DISPLAY_INDEX);
    this.phase='submitting';this._event(4);let ok=false;
    try{
      const receipt=this.renderPipeline.present(ef.renderRequest,this._surfaceProduct,()=>!this.stopped&&this._frameUnchanged(ef));
      if(!receipt)return null;
      if(this.stopped)throw Error('Display authority retired before receipt');
      ok=true;++this.submitCount;this.phase='submitted';this._event(5);return receipt;
    }catch(err){if(!this.stopped)this.stop('native-submit',err);throw err;}
    finally{this._frameGuard.close();this._envWeather=null;this._surfaceProduct=null;work.finish(NATIVE_DISPLAY_INDEX,ok?2:4,t);}
  }
  stop(stage,err,attempt=this.frameId){
    if(!this.fault&&!this.lost){
      this._frameGuard.close();this._envOut.fill(undefined);this._envWeather=null;this._surfaceProduct=null;
      this.fault=Object.freeze({stage,frameId:attempt,reason:String(err?.message??err).slice(0,240)});
      this.phase='stopped';this.renderPipeline.abort(stage,err,attempt);
      if(this.tracing)this.ring.write(6,attempt===this.view?.frameId?this.view:null,this.glEpoch,attempt);
    }
  }
  _contextLost(epoch){
    if(this.lost)return;
    this._frameGuard.close();this._envOut.fill(undefined);this._envWeather=null;this._surfaceProduct=null;
    this.lost=true;this.phase='lost';this._event(7);
    try{this.hydrosphere.contextLost();this.terrain.noteTerraContextLoss?.();}catch(err){
      this.fault=Object.freeze({stage:'context-loss cleanup',frameId:this.frameId,reason:String(err?.message??err).slice(0,240)});
    }
  }
  snapshot(){return {owners:this.registry.map(d=>d.id),environment:this._envWork.snapshot(),renderPipeline:this.renderPipeline.snapshot(),hydrosphere:this.hydrosphere.diagnostics(),authority:this.authorityInfo,mode:this.mode,requestedMode:this.requestedMode,requestedBudget:this.requestedBudget,budgetPreset:this.budgetPreset,bootFallback:this.bootFallback,phase:this.phase,stopped:this.stopped,glEpoch:this.glEpoch,
    view:this.view,updated:this.surfaceCount,underwaterSkips:this.skipCount,submitted:this.submitCount,fault:this.fault,tracing:this.tracing};}
}
