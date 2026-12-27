// Native effect display lifecycle and dispatch. Existing effect owners retain
// their own rendering algorithms. No simulation, steering/propulsion or scene
// submit logic resides here. The renderer supplies explicit near/late plans.
import {Airflow} from './airflow.js';
import {SeaWake} from './sea-wake.js';
import {AirLife} from './air-life.js';
import {JetEffects} from './jet-effects.js';
let nextGeneration=0;
export class EffectsDisplay{
  #scene;#worldSeed;#wakeReceiver;#audit;
  #airflow=null;#wake=null;#life=null;#jet=null;
  #state='near';#generation=++nextGeneration;#selection=0;
  #nearFrame=0;#lateFrame=0;#nearReady=false;
  #counts={nearStages:0,lateStages:0,wakeUpdates:0,airflowUpdates:0,lifeUpdates:0,jetUpdates:0};
  constructor(scene,{wakeBindings,elevation,worldSeed,renderAudit=false}){
    if(!scene?.isScene||!wakeBindings?.isCurrent?.()||typeof elevation!=='function'||!Number.isInteger(worldSeed))throw TypeError('Invalid EffectsDisplay bindings');
    this.#scene=scene;this.#worldSeed=worldSeed;this.#wakeReceiver=wakeBindings;this.#audit=renderAudit===true;
    // Preserve the original native insertion order before weather/radiation
    // late resources enter the primary scene.
    try{this.#airflow=new Airflow(scene);this.#wake=new SeaWake(scene,wakeBindings,elevation);}
    catch(error){this.#failedAttach(error);}
  }
  attachLate(){
    if(this.#state!=='near')throw Error('EffectsDisplay late attachment is one-shot');
    try{this.#life=new AirLife(this.#scene,this.#worldSeed);this.#jet=new JetEffects(this.#scene);this.#state='attached';}
    catch(error){this.#failedAttach(error);}
  }
  #failedAttach(error){
    try{this.dispose();}catch(cleanup){throw new AggregateError([error,cleanup],'EffectsDisplay attach/cleanup failed',{cause:error});}
    throw error;
  }
  get generation(){return this.#generation;}
  get selectionRevision(){return this.#selection;}
  get state(){return this.#state;}
  get hasDecorativePorts(){return (this.#jet?.portCount??0)>0;}
  #live(){if(this.#state!=='attached'||!this.#wakeReceiver?.isCurrent())throw Error('EffectsDisplay not live');}
  #check(plan,frameId,kind){
    this.#live();
    if(!Object.isFrozen(plan)||plan?.kind!==kind||plan.frameId!==frameId||!Number.isSafeInteger(frameId)||frameId<1||
      plan.generation!==this.#generation||plan.selectionRevision!==this.#selection)throw Error('Stale effect render demand');
  }
  selectAsset(id,model){this.#live();this.#jet.setAircraft(id,model);this.#selection++;}
  bindAirflow(anchors,referenceSpeed){this.#live();this.#airflow.setAircraft(anchors,referenceSpeed);}
  hideAirflow(state,origin,mode){this.#live();this.#airflow.update(state,origin,0,mode,false);}
  resetWakes(){this.#live();this.#wake.reset();}
  setQuality(level){this.#live();this.#life.setQuality?.(level);}
  setSolarDirection(sun){this.#live();this.#wake.sun.copy(sun);this.#airflow.sun.copy(sun);}
  setAirflowWidth(v){this.#live();if(![1,1.85,2.7].includes(v))return false;this.#airflow.settings.width=v;return true;}
  setAirflowTrigger(v){this.#live();if(![.9,1,1.15].includes(v))return false;this.#airflow.settings.trigger=v;return true;}
  readAirflow(){
    const a=this.#airflow;if(!a)return null;
    return Object.freeze({threshold:a.threshold,mistVisible:a.mist.visible,meshVisible:a.mesh.visible,intensity:a.intensity,trigger:a.settings.trigger,width:a.settings.width});
  }
  // Actual resource handles are restricted to explicitly enabled test/audit
  // fixtures. Normal HUD uses the immutable airflow snapshot.
  borrowForAudit(){
    if(!this.#audit||this.#state!=='attached')throw Error('EffectsDisplay forensic access unavailable');
    return Object.freeze({airflow:this.#airflow,seaWake:this.#wake,airLife:this.#life,jetEffects:this.#jet});
  }
  snapshot(){return Object.freeze({state:this.#state,generation:this.#generation,selectionRevision:this.#selection,
    nearFrame:this.#nearFrame,lateFrame:this.#lateFrame,...this.#counts,airflow:this.readAirflow()});}
  prepareNear(plan,{frameId,state,origin,dt,mode,humidity}){
    this.#check(plan,frameId,'near-effects');
    if(frameId<=this.#nearFrame||this.#nearFrame!==this.#lateFrame||[plan.wakeUpdate,plan.airflowUpdate,plan.wakeEnabled,plan.airflowEnabled].some(v=>typeof v!=='boolean')||
       plan.wakeUpdate!==plan.airflowUpdate||(!plan.wakeUpdate&&(plan.wakeEnabled||plan.airflowEnabled))||(!plan.wakeEnabled&&plan.airflowEnabled))
      throw Error('Duplicate, incomplete or invalid near-effect plan');
    this.#nearFrame=frameId;this.#nearReady=false;
    if(plan.wakeUpdate){this.#wake.update(state,origin,dt,mode,plan.wakeEnabled);this.#counts.wakeUpdates++;}
    if(plan.airflowUpdate){this.#airflow.update(state,origin,dt,mode,plan.airflowEnabled,humidity);this.#counts.airflowUpdates++;}
    this.#counts.nearStages++;this.#nearReady=true;
    return Object.freeze({frameId,generation:this.#generation,selectionRevision:this.#selection,kind:plan.kind,
      wakePrepared:plan.wakeUpdate,airflowPrepared:plan.airflowUpdate,wakeEnabled:plan.wakeEnabled,airflowEnabled:plan.airflowEnabled});
  }
  prepareLate(plan,{frameId,state,origin,eye,sun,time,look,camera,dt,mode,direct,decorativeCue}){
    this.#check(plan,frameId,'late-effects');
    if(frameId!==this.#nearFrame||!this.#nearReady||frameId<=this.#lateFrame||typeof plan.airLifeSuppressed!=='boolean'||typeof plan.jetEnabled!=='boolean'||
      !['low','standard','high'].includes(plan.quality)||typeof decorativeCue!=='number'||!Number.isFinite(decorativeCue))throw Error('Duplicate, incomplete or invalid late-effect plan');
    this.#lateFrame=frameId;this.#nearReady=false;
    this.#life.update(eye,origin,sun,time,look,plan.airLifeSuppressed);this.#counts.lifeUpdates++;
    this.#jet.update(state,origin,dt,camera,mode,plan.quality,direct,plan.jetEnabled,decorativeCue);this.#counts.jetUpdates++;
    this.#counts.lateStages++;
    return Object.freeze({frameId,generation:this.#generation,selectionRevision:this.#selection,kind:plan.kind,
      airLifePrepared:true,airLifeSuppressed:plan.airLifeSuppressed,jetPrepared:true,jetEnabled:plan.jetEnabled});
  }
  dispose(){
    if(this.#state==='disposed')return;this.#state='disposed';this.#nearReady=false;
    const owners=[this.#jet,this.#life,this.#wake,this.#airflow],failures=[];
    this.#jet=this.#life=this.#wake=this.#airflow=null;
    for(const owner of owners)if(owner)try{owner.dispose();}catch(error){failures.push(error);}
    if(failures.length)throw new AggregateError(failures,'EffectsDisplay cleanup failed');
  }
}
