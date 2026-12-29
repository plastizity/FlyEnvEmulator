// Camera-pose preparation borrows RenderPipeline's actual camera; no scene,
// model, mesh, LOD, physical-state update or second rendering camera.
import * as T from './vendor/three.module.min.js';
import {VehicleCameraRig} from './camera-feel.js';
import {diveCameraDepth} from './ocean-floor.js';

const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export class VehicleView{
  #camera;
  #rig;
  #mode=-1;
  #generation=null;
  #camWorld=new T.Vector3();
  #up=new T.Vector3(0,1,0);
  #upLook=new T.Vector3(0,1,0);
  #look=new T.Vector3();
  constructor(camera,elevation=null){
    if(!camera?.isPerspectiveCamera)throw TypeError('VehicleView requires the primary perspective camera');
    this.#camera=camera;this.#rig=new VehicleCameraRig(T,camera,elevation,diveCameraDepth);
  }
  // Existing external presentation may borrow the same camera rig and read its
  // view record. It never acquires ownership of the primary camera.
  get rig(){return this.#rig;}
  prepareVehicle(state,origin,dt,mode,orbit,mount,generation){
    if(!Number.isSafeInteger(generation)||generation<1||!Number.isInteger(mode)||mode<0||mode>2||!mount)throw TypeError('Invalid VehicleView request');
    const change=mode!==this.#mode||generation!==this.#generation;
    this.#mode=mode;this.#generation=generation;
    const elapsed=clamp(Number.isFinite(dt)?dt:0,0,.15);
    return this.#rig.update(state,origin,elapsed,mode,orbit,mount,change);
  }
  // Existing camera-only observation chapter; no vehicle visibility or asset action here.
  prepareObservation(view,origin){
    const camera=this.#camera,C=this.#camWorld.copy(view.position),look=this.#look.copy(view.target),up=this.#upLook.copy(view.up);
    this.#mode=-1;
    this.#rig._lookQ(C,look,up,this.#up.copy(C).normalize());
    camera.position.copy(C).sub(origin);
    if(Math.abs(camera.fov-view.fov)>.001){camera.fov=view.fov;camera.updateProjectionMatrix();}
    camera.updateMatrixWorld(true);
    return C;
  }
}
