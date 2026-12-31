// Native vehicle appearance owner. Existing model resources are opaque to the
// world/flight simulation. Demand is issued by the renderer after camera pose
// resolution; this owner never updates a camera or solver.
import {createVehicleAsset} from './vehicle-assets.js';
import {MARINE_PROFILES} from './marine-physics.js';
import {VehicleLOD} from './vehicle-lod.js';
import {applyVehicleFinish} from './vehicle-materials.js';
import {planVehiclePresentation} from './vehicle-render-demand.js';
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
let nextGeneration=0;
export class VehiclePresentation{
  #scene;
  #radial;
  #factory;
  #groundLobe;
  #hullLight;
  #cabin={value:0};
  #record=null;
  #closed=false;
  #lastMode=-1;
  #lastFrame=0;
  #viewportHeightPx=720;
  #counts={prepared:0,modelPoses:0,cockpitPoses:0,modelUpdates:0,lodUpdates:0,externalDecorations:0,observationHides:0};
  constructor(scene,radialUniform,factory=createVehicleAsset,groundLobe=undefined,hullLight=null,initialAircraft='business'){
    if(!scene?.isScene||!radialUniform?.value?.isVector3||typeof factory!=='function')throw TypeError('Invalid VehiclePresentation resources');
    this.#scene=scene;this.#radial=radialUniform;this.#factory=factory;this.#groundLobe=groundLobe;
    this.#hullLight=hullLight;
    this.select(initialAircraft);
  }
  get model(){return this.#record?.model??null;}
  get aircraftId(){return this.#record?.id??null;}
  get generation(){return this.#record?.generation??null;}
  get plane(){return this.model?.plane??null;}
  get cockpit(){return this.model?.cockpit??null;}
  get viewportHeightPx(){return this.#viewportHeightPx;}
  get vehicleLODStats(){const r=this.#record;return r?(this.#lastMode===1&&!r.model.observationView?r.cockpitStats:r.lod.stats):null;}
  snapshot(){return Object.freeze({generation:this.generation,aircraftId:this.aircraftId,lastFrameId:this.#lastFrame,closed:this.#closed,viewportHeightPx:this.#viewportHeightPx,...this.#counts});}
  setViewportHeight(height){
    if(this.#closed)throw Error('VehiclePresentation disposed');
    if(!Number.isFinite(height)||height<=0)throw TypeError('Invalid vehicle display extent');
    this.#viewportHeightPx=Math.max(1,Math.round(height));
  }
  #resources(model){
    const geometries=new Set(),materials=new Set(),textures=new Set();
    for(const o of [model?.plane,model?.cockpit])if(typeof o?.traverse==='function')o.traverse(m=>{
      if(m.geometry)geometries.add(m.geometry);
      if(m.material)for(const mat of Array.isArray(m.material)?m.material:[m.material]){
        materials.add(mat);for(const u of Object.values(mat.uniforms||{}))if(u?.value?.isTexture)textures.add(u.value);
      }
    });
    return {geometries,materials,textures};
  }
  #release(record,errors){
    if(!record)return;
    const attempt=fn=>{try{fn();}catch(error){errors.push(error);}};
    // VehicleLOD owns all decimated variants and returns native base geometry
    // before base asset disposal. The opaque factory owns its two root subtrees.
    attempt(()=>record.lod?.dispose());
    const original=record.resources??this.#resources(record.model);
    for(const o of [record.model?.plane,record.model?.cockpit])if(typeof o?.removeFromParent==='function')attempt(()=>o.removeFromParent());
    for(const g of original.geometries)attempt(()=>g.dispose());
    for(const m of original.materials)attempt(()=>m.dispose());
    for(const t of original.textures)attempt(()=>t.dispose());
  }
  select(id='business'){
    if(this.#closed)throw Error('VehiclePresentation disposed');
    if(this.model&&this.aircraftId===id)return this.model;
    const built=this.#factory(id),record={id:built.id,model:built.model,lod:null,resources:null,cockpitStats:null,generation:null};
    const m=record.model;
    try{
      if(!m?.plane?.isGroup||!m?.cockpit?.isGroup)throw Error('Vehicle asset contract: '+id);
      record.resources=this.#resources(m);
      if(this.#record){const old=this.#record;this.#record=null;const failures=[];this.#release(old,failures);
        if(failures.length)throw new AggregateError(failures,'Previous vehicle release failed');}
      applyVehicleFinish(m.plane,this.#radial,{groundLobe:this.#groundLobe,cabin:this.#cabin,
        hullLight:MARINE_PROFILES[id]?.kind==='submersible'?this.#hullLight:null});
      // Only the exterior opaque batches participate in the small airframe
      // shadow map. Lights, prop discs, glass overlays and wakes stay clear.
      m.plane.traverse(o=>{
        if(o.isMesh&&o.material?.isMeshStandardMaterial&&!o.material.transparent)
          o.castShadow=o.receiveShadow=true;
      });
      applyVehicleFinish(m.cockpit,this.#radial,{cockpit:true,groundLobe:this.#groundLobe,cabin:this.#cabin,
        hullLight:MARINE_PROFILES[id]?.kind==='submersible'?this.#hullLight:null});
      record.lod=new VehicleLOD(m.plane);
      let cockpitTri=0;m.cockpit.traverse(o=>{if(o.isMesh&&o.geometry)cockpitTri+=(o.geometry.index?.count||o.geometry.attributes.position.count)/3;});
      record.cockpitStats={level:'cockpit',projectedPx:null,triangles:cockpitTri,baseTriangles:cockpitTri};
      m.plane.visible=true;m.cockpit.visible=false;this.#scene.add(m.plane,m.cockpit);
      record.generation=++nextGeneration;this.#record=record;this.#lastMode=-1;
      return m;
    }catch(error){
      const failures=[];this.#release(record,failures);
      if(failures.length)throw new AggregateError([error,...failures],'Vehicle asset attach/cleanup failed',{cause:error});
      throw error;
    }
  }
  prepareFrame(plan,{frameId,mode,observation=false,state,origin,camera,dt,external=null}){
    const r=this.#record;
    if(this.#closed||!r||!plan||frameId!==plan.frameId||mode!==plan.mode||frameId<=this.#lastFrame||plan.generation!==r.generation)throw Error('Stale or duplicate VehiclePresentation plan');
    const expected=planVehiclePresentation({frameId,generation:r.generation,mode,
      observation,external:!!external,observationView:!!r.model.observationView});
    if(Object.keys(expected).some(k=>plan[k]!==expected[k]))throw Error('VehiclePresentation plan/asset disagreement');
    if(!origin?.isVector3||!camera?.isPerspectiveCamera||(plan.modelPose&&(!state?.pos?.isVector3||!state?.q?.isQuaternion))||
       (plan.externalDecor&&typeof external?.applyDecor!=='function'))throw TypeError('Invalid vehicle display inputs');
    // A partially failed frame may not be replayed. RenderPipeline owns its
    // global fault decision; this owner consumes its frame identifier once.
    this.#lastFrame=frameId;
    const m=r.model,elapsed=clamp(Number.isFinite(dt)?dt:0,0,.15);
    this.#lastMode=plan.kind==='observation'?-1:mode;
    if(plan.modelPose){m.plane.position.copy(state.pos).sub(origin);m.plane.quaternion.copy(state.q);this.#counts.modelPoses++;}
    this.#cabin.value=plan.cockpitVisible?1:0;
    m.plane.visible=plan.exteriorVisible;m.cockpit.visible=plan.cockpitVisible;
    if(plan.kind==='observation')this.#counts.observationHides++;
    if(plan.externalDecor){external.applyDecor(camera,origin,mode,state,frameId);this.#counts.externalDecorations++;}
    if(plan.cockpitPose){m.cockpit.position.copy(camera.position);m.cockpit.quaternion.copy(camera.quaternion);this.#counts.cockpitPoses++;}
    let modelUpdated=false;
    if(plan.modelUpdate&&typeof m.update==='function'){m.update(state,elapsed,mode);modelUpdated=true;this.#counts.modelUpdates++;}
    if(plan.exteriorLOD){r.lod.update(camera,this.#viewportHeightPx);this.#counts.lodUpdates++;}
    this.#counts.prepared++;
    return Object.freeze({frameId,generation:r.generation,kind:plan.kind,modelPose:plan.modelPose,
      exteriorVisible:plan.exteriorVisible,cockpitVisible:plan.cockpitVisible,cockpitPose:plan.cockpitPose,
      modelUpdated,lodUpdated:plan.exteriorLOD,externalDecorated:plan.externalDecor});
  }
  dispose(){
    if(this.#closed)return;this.#closed=true;const r=this.#record;this.#record=null;
    const failures=[];this.#release(r,failures);
    if(failures.length)throw new AggregateError(failures,'VehiclePresentation cleanup failed');
  }
}
