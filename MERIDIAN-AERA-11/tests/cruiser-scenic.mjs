import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import {createCruiserView,CRUISER_GAME,CRUISER_VIEW_HEIGHTS,cruiserGameKmh} from '../cruiser-view.js';
import {displayKmhFromKnots,displayKmhFromMps,instruments} from '../hud.js';
import {VehicleView} from '../vehicle-view.js';
import {ScenicPresentation} from '../scenic-presentation.js';
const scene=new THREE.Scene(),model=new ScenicPresentation(THREE,scene);
const camera=new THREE.PerspectiveCamera(60,1,.18,1e8),view=new VehicleView(camera);
const c=createCruiserView(THREE,{siteDirection:new THREE.Vector3(.8,.5,-.3),readView:()=>view.rig.view});
let frameId=0;
function present(mode=0,settings={}){
  c.setCamera(mode);
  camera.fov=settings.fov??65;
  const origin=c.displayState.pos;
  view.prepareVehicle(c.displayState,origin,.1,mode,settings,c.camera,1);
  model.applyDecor(camera,origin,mode,c.displayState,++frameId);
}
const checks=[];const check=(name,fn)=>{fn();checks.push(name);};
const step=(frames,input={})=>{for(let i=0;i<frames;i++)c.advance(.1,input);};
model.activate();
check('selection is stationary preview, no independent UI start',()=>{assert.ok(c.reset(false));assert.equal(c.active,true);assert.equal(c.playing,false);assert.equal(c.nominalPace,40);assert.equal(scene.children.length,1);step(10,{pitch:1,throttleUp:true});assert.equal(c.visualTime,0);});
check('standard Start and continuous throttle range',()=>{c.setPlaying(true);step(10,{throttleUp:true});assert.ok(c.nominalPace>40&&c.nominalPace<60);step(50,{throttleUp:true});assert.equal(c.nominalPace,60);assert.equal(c.displayState.throttle,1);step(10,{throttleDown:true});assert.ok(c.nominalPace<60&&c.nominalPace>40);step(80,{brake:true});assert.equal(c.nominalPace,40);assert.equal(c.displayState.throttle,0);});
check('exact nominal speed endpoints and linear midpoint, shared km/h conversion',()=>{assert.equal(cruiserGameKmh(40),48960);assert.equal(cruiserGameKmh(50),60480);assert.equal(cruiserGameKmh(60),72000);assert.equal(displayKmhFromKnots(100),185.20000000000002);assert.equal(displayKmhFromMps(100),360);});
check('editorial travel visibly scales with nominal speed ratio, not real aerodynamics',()=>{
 c.reset(true);step(100,{throttleDown:true});const lowStart=c.displayState.pos.clone();step(100);const lowAngle=lowStart.angleTo(c.displayState.pos);
 c.reset(true);step(100,{throttleUp:true});const highStart=c.displayState.pos.clone();step(100);const highAngle=highStart.angleTo(c.displayState.pos);
 assert.ok(Math.abs(highAngle/lowAngle-CRUISER_GAME.nominalKmhMax/CRUISER_GAME.nominalKmhMin)<.002);
 // Constant-height low/high steady camera travel over ten visual seconds.
 assert.ok(Math.abs(lowAngle*lowStart.length()/10-13600)<.1);
 assert.ok(Math.abs(highAngle*highStart.length()/10-20000)<.1);
});
check('bounded viewing altitude and finite prop transforms',()=>{
 step(360,{pitch:1});present();
 assert.ok(c.displayAltitudeKm>101.99&&c.displayAltitudeKm<=CRUISER_VIEW_HEIGHTS.max);
 assert.ok(c.view.position.toArray().every(Number.isFinite));assert.ok(c.displayState.q.toArray().every(Number.isFinite));
 assert.ok(Number.isFinite(instruments(c.displayState).heading));assert.ok(Math.abs(c.displayState.vel.length()-CRUISER_GAME.nominalKmhMax/3.6)<1e-5);assert.equal(c.displayState.mach,undefined);
 step(480,{pitch:-1});assert.ok(c.displayAltitudeKm>=12&&c.displayAltitudeKm<12.01);
});
check('normalized axes provide continuous camera movement; cancel and stale input safe',()=>{c.reset(true);const q0=c.displayState.q.clone();step(30,{roll:.3,pitch:.5});assert.ok(c.displayAltitudeKm>20);assert.ok(q0.angleTo(c.displayState.q)>.01);const visual=instruments(c.displayState);assert.ok(visual.pitch>0&&Math.abs(visual.roll)>1);step(5,{roll:NaN,pitch:Infinity});assert.ok(c.displayState.pos.toArray().every(Number.isFinite));});
check('pause freezes camera traversal; camera and zoom remain adjustable',()=>{c.setPlaying(false);const p=c.displayState.pos.clone(),t=c.visualTime,m=c.nominalPace;step(20,{roll:1,pitch:1,throttleUp:true});assert.ok(p.equals(c.displayState.pos));assert.equal(t,c.visualTime);assert.equal(m,c.nominalPace);present(1,{fov:70,followScale:1,distance:118,elevation:.38,azimuth:0});assert.ok(!scene.children[0].visible);assert.equal(c.view.fov,70);present(2,{fov:70,followScale:1,distance:200,elevation:.6,azimuth:.5});assert.ok(scene.children[0].visible);assert.ok(Math.abs(c.view.position.distanceTo(c.displayState.pos)-200)<1e-6);});
check('reset and switch lifecycle: dispose exactly one exterior, no stale game state',()=>{c.reset(true);assert.equal(scene.children.length,1);assert.equal(c.displayAltitudeKm,20);assert.equal(c.nominalPace,40);assert.equal(c.visualTime,0);assert.ok(c.exit());model.deactivate();assert.equal(scene.children.length,0);assert.equal(c.active,false);assert.ok(c.reset(false));model.activate();assert.equal(scene.children.length,1);model.dispose();c.dispose();assert.equal(scene.children.length,0);assert.equal(c.reset(true),false);});
console.log('PASS '+checks.length+'/'+checks.length,checks);
