// Real entry and camera with the offline renderer fixture. Browser captures
// separately exercise shader compilation and the half-float foreground path.
import assert from 'node:assert/strict';
import {bootEntry} from './entry-dom-fixture.mjs';
import {FlightLayers} from '../flight-layers.js';
import {VehicleCameraRig} from '../camera-feel.js';
import {filmDeparture} from '../hud.js';
import {MARINE_PROFILES} from '../marine-physics.js';
import {diveCameraDepth} from '../ocean-floor.js';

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
// All marine profiles share the K command, menu and tap-to-exit.
// Exercise both signs of the lateral sunlight and the real raised decks.
for(const [i,id] of Object.keys(MARINE_PROFILES).entries()){
  sim.changeAircraft(id);
  sim.setSolarHour(i%2?9:16);
  trigger('KeyP');frame();
  const sea=sim.flight;
  for(let j=0;j<i%3;j++)trigger('KeyC');
  frame();
  const before=camera.position.clone(),previous=sim.mode;
  if(i%2){action('help');action('cinema');}else trigger('KeyK');
  frame();
  assert(sim.cinema&&sim.paused&&sim.mode===0&&camera.fov===33,id);
  assert.equal(hudRoot.dataset.cinema,'true');
  aircraftInFrame();
  const up=sea.pos.clone().normalize(),right=new T.Vector3(0,0,-1).applyQuaternion(sea.q).cross(up).normalize();
  const eye=camera.position.clone().add(sim.origin),delta=eye.clone().sub(sea.pos);
  assert(delta.dot(right)*sim.radiation.daylight.position.dot(right)>=0,id+' wrong side');
  assert(sim.vehicleView.rig.view.up.dot(up)>.99999);
  assert.equal(sim.marineDisplay.underwater,sea.profile.kind==='submersible');
  const checkWater=()=>{
    const p=camera.position.clone().add(sim.origin),h=p.length()-6371000;
    if(sea.profile.kind==='submersible'){
      assert(h<-.2&&sim.marineDisplay.underwater);
      assert(h+diveCameraDepth(p.normalize())>=1.59999);
    }else assert(h>=1.59999&&!sim.marineDisplay.underwater);
  };
  checkWater();
  const hull=sim.vehiclePresentation.model.plane,v=new T.Vector3();
  hull.updateMatrixWorld(true);
  hull.traverse(o=>{
    if(!o.isMesh)return;
    const attr=o.geometry.attributes.position;
    for(let i=0;i<attr.count;i++){
      v.fromBufferAttribute(attr,i).applyMatrix4(o.matrixWorld).project(camera);
      assert(Math.abs(v.x)<1&&Math.abs(v.y)<1&&Math.abs(v.z)<1,id+' cropped hull');
    }
  });
  const hold=camera.position.clone();frame();
  assert(hold.distanceTo(camera.position)<1e-6);
  if(sea.profile.kind==='submersible'){
    canvas.dispatchEvent({type:'wheel',deltaY:1200,deltaMode:0,preventDefault(){}});
    for(const y of [415,0]){
      pointer('pointerdown',100,200);pointer('pointermove',100,y);pointer('pointerup',100,y);
      frame();checkWater();
    }
  }
  pointer('pointerdown',50,50);pointer('pointerup',50,50);frame();
  assert(!sim.cinema&&sim.mode===previous&&before.distanceTo(camera.position)<1e-6);
  if(previous===1)trigger('KeyC');
  if(sim.mode===2)trigger('KeyC');
}
sim.changeAircraft('hot-air-balloon');trigger('KeyK');frame();assert(!sim.cinema);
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
// Simulate an abrupt swell and a sharp turn. The camera absorbs the
// high-frequency heave and keeps the previous bearing while paused.
{
 const cam=new T.PerspectiveCamera(33,.56,.1,1e7),mount={orbitDistance:14};
 let depthQueries=0;
 const rig=new VehicleCameraRig(T,cam,()=>0,()=>{depthQueries++;return 17;});
 const state={marine:true,pos:new T.Vector3(0,6371000,0),q:new T.Quaternion(),profile:MARINE_PROFILES.speedboat,heave:0};
 const orbit={cinema:{azimuth:1.08,elevation:.245,zoom:.5}};
 const origin=state.pos.clone(),follow=dt=>rig.update(state,origin,dt,0,orbit,mount).clone();
 const initial=follow(0);
 state.q.setFromAxisAngle(new T.Vector3(0,1,0),1);
 state.pos.y+=.5;state.heave=.5;
 const moved=follow(1/60);assert(Math.abs(moved.y-initial.y)<.02);
 assert(initial.sub(origin).angleTo(moved.clone().sub(origin))<.02);
 assert(follow(0).distanceTo(moved)<1e-6);
 assert.equal(depthQueries,0);
 state.profile=MARINE_PROFILES.sub;state.depth=12;state.heave=0;state.pos.y=6371000-12;
 orbit.cinema={azimuth:2.15,elevation:1.45,zoom:1};
 assert(follow(.1).length()<6371000-.9);
 orbit.cinema.elevation=-.78;
 assert(follow(.1).length()>6371000-17+1.5999);
 assert.equal(depthQueries,2,'one bathymetry reading per eye');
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
// Offline direct links enter the same marine mode as the HUD.
{
 const linked=await bootEntry({href:'file:///offline.html?terrainSite=coast&aircraft=sub&cinema=1'});
 linked.hudRoot.querySelector('#fh-start').click();linked.frame();
 assert(linked.sim.cinema&&linked.sim.marineDisplay.underwater);
 linked.trigger('Escape');linked.frame();
 assert(!linked.sim.cinema&&linked.sim.mode===0);
}
console.log('PASS marine and aircraft framing, pause, zoom, K / tap / Esc, menu, weather, vehicle swaps and foreground cleanup');
