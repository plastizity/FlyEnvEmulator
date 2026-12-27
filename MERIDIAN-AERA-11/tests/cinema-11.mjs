// Real entry and camera with the offline renderer fixture. Browser captures
// separately exercise shader compilation and the half-float foreground path.
import assert from 'node:assert/strict';
import {bootEntry} from './entry-dom-fixture.mjs';
import {FlightLayers} from '../flight-layers.js';
import {VehicleCameraRig} from '../camera-feel.js';
import {filmDeparture} from '../hud.js';

const {sim,hudRoot,frame,trigger,THREE:T}=await bootEntry({
 href:'file:///offline.html?seed=893&terrainSite=redwood&weatherSeed=56&aircraft=trainer&cinema=1'
});
// Presets travel with the local HTML file and preserve unrelated options.
assert.equal(filmDeparture('https://example.invalid/', 'unknown'),null);
assert.equal(filmDeparture('data:text/plain,flight','redwood'),null);
for(const [site,aircraft] of [['redwood','trainer'],['coast','business'],['archipelago','airliner']]){
 const u=new URL(filmDeparture('file:///sky.html?renderAudit=1&pickOnce=1',site));
 assert.equal(u.pathname,'/sky.html');assert(!u.searchParams.has('pickOnce'));
 for(const [k,v] of Object.entries({renderAudit:'1',cinema:'1',terrainSite:site,aircraft,seed:'893'}))
   assert.equal(u.searchParams.get(k),v);
}
const action=id=>hudRoot.querySelector('[data-do="'+id+'"]').click();
const canvas=document.querySelector('#flight-view'),camera=sim.camera;
const pointer=(type,x,y)=>canvas.dispatchEvent({type,pointerId:1,clientX:x,clientY:y});
assert.equal(sim.aircraftId,'trainer');assert.equal(sim.cinema,false);
trigger('KeyK');assert.equal(sim.cinema,false);
action('start');trigger('KeyP');frame();
assert.equal(sim.cinema,true);assert.equal(hudRoot.dataset.cinema,'true');
assert.equal(camera.fov,33);assert.equal(sim.paused,true);
const pose=sim.flight.pos.clone(),attitude=sim.flight.q.clone(),time=sim.worldSeconds;
const initial=camera.position.clone(),z=sim.cameraZoom;
const aircraftInFrame=()=>{
  const centre=sim.flight.pos.clone().sub(sim.origin).project(camera);
  assert(Math.abs(centre.x)<.55&&Math.abs(centre.y)<.55);
  const {span,length}=sim.flight.profile;
  for(const [x,y,d] of [[-.5*span,0,0],[.5*span,0,0],[0,0,-.5*length],[0,0,.5*length]]){
    const v=new T.Vector3(x,y,d).applyQuaternion(sim.flight.q).add(sim.flight.pos).sub(sim.origin).project(camera);
    assert(Math.abs(v.x)<1&&Math.abs(v.y)<1&&Math.abs(v.z)<1,sim.aircraftId+' failed framing');
  }
};
aircraftInFrame();
pointer('pointerdown',50,50);pointer('pointermove',200,65);pointer('pointerup',200,65);frame();
assert(sim.cinema&&camera.position.distanceTo(initial)>2);
const after=camera.position.clone();frame();assert(after.equals(camera.position));
canvas.dispatchEvent({type:'wheel',deltaY:160,deltaMode:0,preventDefault(){}});
frame();assert(camera.position.length()>after.length());
assert(sim.flight.pos.equals(pose)&&sim.flight.q.equals(attitude));assert.equal(sim.worldSeconds,time);
assert.equal(sim.cameraZoom,z);assert(sim.terrain.material.uniforms.uMist.value>0);
trigger('KeyH');frame();assert.equal(sim.terrain.material.uniforms.uMist.value,0);
trigger('KeyH');trigger('Escape');frame();
assert(!sim.cinema&&sim.mode===0&&camera.fov===65);
trigger('KeyC');frame();assert.equal(sim.mode,1);
action('cinema');frame();assert(sim.cinema&&sim.mode===0);
pointer('pointerdown',100,80);pointer('pointerup',100,80);frame();
assert(!sim.cinema&&sim.mode===1&&sim.paused);
trigger('KeyC');frame();const orbit=camera.position.clone();
trigger('KeyK');frame();trigger('KeyK');frame();
assert(sim.mode===2&&orbit.equals(camera.position));
trigger('KeyC');action('help');trigger('KeyK');assert(!sim.cinema);
action('cinema');frame();assert(sim.cinema&&sim.paused);
trigger('KeyC');frame();assert(!sim.cinema&&sim.mode===1);trigger('KeyC');trigger('KeyC');
for(const id of ['business','turboprop','airliner','concorde']){
  sim.changeAircraft(id);trigger('KeyP');trigger('KeyK');frame();
  assert(sim.cinema);aircraftInFrame();
  assert(sim.vehiclePresentation.plane.children.some(c=>c.castShadow)||sim.vehiclePresentation.plane.getObjectByProperty('receiveShadow',true));
}
trigger('KeyR');frame();assert(!sim.cinema);
sim.changeAircraft('speedboat');trigger('KeyK');frame();assert(!sim.cinema);
assert(!sim.aera.snapshot().stopped);

// Cross vertical in a loop with both wide and portrait lenses. Preserve a
// continuous observer bearing as horizontal flight reverses.
for(const aspect of [.56,1,16/9,2.4]){
  const cam=new T.PerspectiveCamera(33,aspect,.1,1e7),rig=new VehicleCameraRig(T,cam);
  const mount={orbitDistance:60},origin=new T.Vector3(0,6372000,0);
  const state={pos:origin.clone(),q:new T.Quaternion(),profile:{span:19,length:17}};
  const orbit={cinema:{azimuth:.82,elevation:.155,zoom:.5}},axis=new T.Vector3(1,0,0);
  let previous;
  for(let i=0;i<=220;i++){
    state.q.setFromAxisAngle(axis,i*.016);
    rig.update(state,origin,1/60,0,orbit,mount);
    const offset=cam.position.clone().normalize();
    if(previous)assert(previous.angleTo(offset)<.04);
    previous=offset;
    const centre=new T.Vector3().project(cam);
    assert(Math.abs(centre.x)<.6&&Math.abs(centre.y)<.6);
    assert(Math.abs(cam.quaternion.length()-1)<1e-8);
  }
}
// The foreground key is scoped to the final pass even if the driver throws.
const scene=new T.Scene(),w=new T.Group(),plane=new T.Group(),light=new T.DirectionalLight();
scene.add(w,plane,light);light.position.set(0,10000,0);
const layers=new FlightLayers(scene,w,null,null,null);
let current=null,fail=false,pass=[];
const r={info:{autoReset:true},getRenderTarget:()=>current,setRenderTarget:v=>current=v,
  shadowMap:{enabled:false,type:1},render(){
    pass.push([w.visible,plane.visible,this.shadowMap.enabled,light.castShadow]);
    if(fail&&plane.visible)throw Error('render fault');
  }};
for(const mobile of [false,true]){
  pass=[];layers.setCinemaLight(light,18,mobile);layers.render(r,scene,camera,()=>true);
  assert.deepEqual(pass,[[true,false,false,false],[false,true,!mobile,!mobile]]);
}
layers.setCinemaLight(light,18,false);fail=true;
assert.throws(()=>layers.render(r,scene,camera,()=>true),/render fault/);
assert(!light.castShadow&&!r.shadowMap.enabled&&r.shadowMap.type===1&&plane.visible&&w.visible);
assert.equal(current,null);assert(!layers.quad.visible&&r.info.autoReset&&scene.matrixWorldAutoUpdate);
layers.setCinemaLight(light,0,false);assert.equal(layers.quad.material.uniforms.uLens.value,0);
layers.dispose(false);light.dispose();
console.log('PASS framing, pause, zoom, K / tap / Esc, menu, weather, vehicle swaps and foreground cleanup');
