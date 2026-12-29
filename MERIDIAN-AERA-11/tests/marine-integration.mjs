// Integration QA. Real game entry, DOM controls, all simulation/scene modules.
// Simulated RAF and renderer/Canvas2D stand-ins: no pixel, GPU or FPS claims.
// Run: node --experimental-vm-modules tests/marine-integration.mjs
import assert from 'node:assert/strict';
import {bootEntry} from './entry-dom-fixture.mjs';
const {sim,hudRoot,trigger,frame,THREE,nativeModules,here}=await bootEntry({href:'https://fixture.invalid/?terrainSite=coast'}); // daylight coastal fixture
const {R}=nativeModules['./terrain.js'];
const {oceanDepth}=await import(here('ocean-floor.js'));
const marineIds=['speedboat','yacht','sub','lun','seashadow','zumwalt','earthrace'];
const sel=(id,prefix='aircraft')=>'[data-'+prefix+'="'+id+'"]';
const act=id=>{const e=hudRoot.querySelector(sel(id,'do'));assert(e,'UI action '+id);e.click();};
const tab=(part,id)=>{const panel=hudRoot.querySelector('#fh-hangar-'+part);assert(panel);const e=panel.querySelector(sel(id));assert(e,part+' marine card '+id);e.click();};
const frames=(n=1)=>{for(let i=0;i<n;i++)frame()};
const release=code=>window.dispatchEvent({type:'keyup',code,key:code.startsWith('Key')?code.slice(-1).toLowerCase():code,preventDefault(){},target:window});
const hold=(code,n)=>{trigger(code);frames(n);release(code)};
const hit=k=>{trigger(k);release(k);frames(1)};
const cameraMode=m=>{for(let i=0;i<3&&sim.mode!==m;i++)hit('KeyC');frames(1);assert.equal(sim.mode,m);};
const worldEye=()=>sim.camera.position.clone().add(sim.origin);
const height=v=>v.length()-R;
const depthAt=v=>oceanDepth(v.clone().normalize());
function finitePose(){
 for(const v of [sim.flight.pos,sim.flight.vel,sim.flight.q,sim.camera.position,sim.camera.quaternion])assert(v.toArray().every(Number.isFinite),'non-finite pose');
 for(const q of [sim.flight.q,sim.camera.quaternion])assert(Math.abs(q.length()-1)<1e-6,'quaternion length');
 assert(!sim.flight.crashed);assert(sim.camera.near>0&&sim.camera.far>sim.camera.near);
}
function checkCameras(id){
 const eyes=[];
 for(const m of [0,1,2]){
  cameraMode(m);finitePose();
  const eye=worldEye(),h=height(eye),floor=-depthAt(eye);
  assert(h>=floor-0.05,`${id}/${m}: camera below ocean floor ${h},${floor}`);
  if(id!=='sub')assert(h>0,`${id}/${m}: camera under water ${h}`);
  assert.equal(sim.vehiclePresentation.plane.visible,m!==1);assert.equal(sim.vehiclePresentation.cockpit.visible,m===1);
  if(Math.abs(h)>1)assert.equal(sim.marineDisplay.underwater,h<0,`${id}/${m}: wrong medium for camera height ${h}`);
  eyes.push(sim.camera.position.clone());
 }assert(eyes[0].distanceTo(eyes[1])>.5&&eyes[1].distanceTo(eyes[2])>.5,'camera modes genuinely distinct');
}
function go(id){
 const old=sim.aircraftId;assert.notEqual(old,id);
 act('help');assert(sim.paused);
 tab('help',id);assert.equal(sim.aircraftId,old,'pending preview should not switch active solver');
 act('switchAircraft');frames(8);
 assert(!sim.paused&&sim.started);assert.equal(sim.aircraftId,id);assert.equal(sim.vehiclePresentation.aircraftId,id);
 finitePose();
}
const air=sim.flight;assert(!sim.isMarine);assert.equal(sim.aircraftId,'business');assert.equal(sim.started,false);
const startRadial=height(air.pos),airBg=sim.scene.background,airFog=sim.scene.fog;
const report={note:'Game entry JS/geometry/controls; stub Canvas/WebGL, no framebuffer or FPS measurement',boats:{},sub:{},modeSwitches:[]};
const systems={air:0,wake:0,marineWeather:true};for(const [obj,fn,k] of [[sim.effectAudit.airflow,'update','air'],[sim.effectAudit.seaWake,'update','wake']]){const orig=obj[fn];obj[fn]=function(...args){systems[k]++;return orig.apply(this,args);};}
const wUpdate=sim.weatherDisplay.update;sim.weatherDisplay.update=function(...args){systems.marineWeather=args[5];return wUpdate.apply(this,args);};
for(const id of marineIds){assert(hudRoot.querySelector('#fh-hangar-intro').querySelector(sel(id)),'missing berth '+id);}
tab('intro','speedboat');assert(sim.isMarine&&!sim.started,'choosing a hull must not dismiss start overlay');
act('start');frames(10);
const waterSolver=sim.flight;assert.notEqual(air,waterSolver);
for(const id of ['speedboat','yacht','seashadow','zumwalt','earthrace']){
 if(sim.aircraftId!==id)go(id);
 assert(sim.isMarine&&sim.flight.marine);assert.equal(sim.flight.profile.id,id);
 const f=sim.flight,deep=depthAt(f.pos);assert(deep>5&&f.bottomClearance>1,'spawn dry or grounded');
 assert(Math.abs(height(f.pos))<5&&f.depth<3,'surface boat spawn');
 const tally=[systems.air,systems.wake],latched=sim.airflowEnabled;assert.equal(hudRoot.dataset.domain,'sea');
 for(const k of ['KeyX','KeyV','KeyF','KeyG'])hit(k);
 assert(!sim.boost&&!sim.descend&&!sim.afterburner);assert.equal(sim.airflowEnabled,latched);
 assert(!sim.effectAudit.airflow.mesh.visible&&!sim.effectAudit.seaWake.water.visible);
 const before=f.throttle,from=f.pos.clone();
 hold('ShiftLeft',150);assert(f.throttle>before,'throttle response');
 const q0=f.q.clone();hold('ArrowRight',100);assert(q0.angleTo(f.q)>.005,'helm');
 assert(f.pos.distanceTo(from)>2,'forward propulsion');
 assert(Math.abs(height(f.pos))<5&&f.bottomClearance>1,'remained afloat');
 assert(sim.marineDisplay.wake.visible&&sim.marineDisplay.stats.wakeMarks>0,'visible surface trail');
 assert(!sim.marineDisplay.underwater&&systems.marineWeather,'surface camera keeps weather');
 hit('KeyH');assert(!sim.weatherEnabled&&!systems.marineWeather);
 hit('KeyH');assert(sim.weatherEnabled&&systems.marineWeather);
 assert(!sim.effectAudit.airflow.mesh.visible&&!sim.effectAudit.seaWake.water.visible);
 checkCameras(id);assert.deepEqual([systems.air,systems.wake],tally,'aircraft-only systems running afloat');
 const moved=f.pos.distanceTo(from);
 const save=f.time;hit('KeyP');frames(12);assert.equal(f.time,save);hit('KeyP');frames(2);assert(f.time>save);
 hit('KeyR');assert.equal(sim.aircraftId,id);assert(f.time<.15);finitePose();
 report.boats[id]={spawnWaterDepthM:+f.waterDepth.toFixed(2),traveledM:+moved.toFixed(2),cameras:3};
}
// Surface to low glide and back. The old foam must fade before fresh marks resume.
go('lun');cameraMode(0);
assert(sim.isMarine&&sim.flight.onSurface);
checkCameras('lun');cameraMode(0);
hold('ShiftLeft',660);
assert(!sim.flight.onSurface&&sim.flight.glideHeight>4);
assert.equal(sim.marineDisplay.stats.wakeMarks,0);
const crest=sim.flight.glideHeight;
hold('KeyB',240);
assert(sim.flight.onSurface&&sim.flight.glideHeight<.18);
frames(45);assert(sim.marineDisplay.stats.wakeMarks>0);
report.lun={crest,returnToWater:true,cameras:3};
hit('KeyR');assert(sim.flight.glideHeight===0);
// Drive a real hull into the *actual procedural shoreline*, rather than
// accepting a water-depth HUD number as a proxy for a working collision.
go('speedboat');cameraMode(0);
{
 const f=sim.flight,home=f.pos.clone().normalize(),axisY=new THREE.Vector3(0,1,0);
 const east=axisY.clone().cross(home).normalize(),north=home.clone().cross(east).normalize();
 let land=null;
 for(const r of [8000,22000,55000,120000,280000]){for(let i=0;i<36;i++){const a=i*Math.PI/18;
  const c=home.clone().addScaledVector(east,r/R*Math.cos(a)).addScaledVector(north,r/R*Math.sin(a)).normalize();
  if(oceanDepth(c)===0){land=c;break;}}if(land)break;}
 assert(land,'need both land and ocean in the real deterministic fixture');
 let lo=0,hi=1;
 for(let n=0;n<48;n++){const k=(lo+hi)/2,p=home.clone().lerp(land,k).normalize();if(oceanDepth(p)>f.profile.clearance)lo=k;else hi=k;}
 const edge=home.clone().lerp(land,lo).normalize(),into=land.clone().addScaledVector(edge,-land.dot(edge)).normalize();
 const start=edge.clone().addScaledVector(into,-24/R).normalize(),e=axisY.clone().cross(start).normalize(),n=start.clone().cross(e).normalize();
 const heading=Math.atan2(into.dot(e),into.dot(n))*180/Math.PI;
 f.reset(start,heading,0);assert(f.pos.clone().normalize().distanceTo(start)*R<1,'shore fixture cannot silently respawn');
 hold('ShiftLeft',190);const remain=oceanDepth(f.pos.clone().normalize());assert(remainingSafe());
 function remainingSafe(){return f.nearShore&&!f.crashed&&remain>=f.profile.clearance-1e-4&&f.speed<.2;}
 const sailed=f.pos.distanceTo(start.clone().multiplyScalar(R));assert(sailed>4&&sailed<28,'grounding slowed in place without relocation');
 report.shore={depthM:+remain.toFixed(3),distanceToStopM:+sailed.toFixed(3)};
 hit('KeyR');assert(depthAt(f.pos)>10&&f.time<.15&&!f.nearShore);
}
go('sub');cameraMode(1);const sub=sim.flight;
assert(sim.isMarine&&sub.marine);
const d0=sub.depth;
hold('ArrowDown',270);
assert(sub.depth>d0+1,'S/down must dive'); assert(sub.bottomClearance>0);
assert(sim.marineDisplay.underwater,'sub cabin below water');
assert(!sim.weatherDisplay.rain.visible&&!systems.marineWeather&&!sim.effectAudit.airflow.mesh.visible&&!sim.effectAudit.seaWake.water.visible);
assert(!sim.radiation.sky.visible&&!sim.globalCloudDisplay.middle.visible,'air-only shell hidden below');
{
 const env=sim.marineDisplay,eye=worldEye(),up=eye.clone().normalize();
 assert(env.world.visible&&env.bottom.visible&&env.surface.visible&&!env.wake.visible);
 // Confirm real render meshes (not CPU state flags) face the underwater camera.
 // Position and ray use the same rebased local coordinates as the production camera.
 sim.scene.updateMatrixWorld(true);
 const cast=(mesh,direction)=>new THREE.Raycaster(sim.camera.position,direction,.05,200).intersectObject(mesh,false)[0]?.distance;
 const toBed=cast(env.bottom,up.clone().negate());
 assert(Number.isFinite(toBed)&&Math.abs(toBed-(height(eye)+depthAt(eye)))<1,'rendered seabed agrees with terrain field');
 // Look through the upper part of the port. The point directly overhead
 // lies outside the pilot's frustum and can be absent from this draw.
 sim.camera.updateMatrixWorld(true);
 const port=new THREE.Raycaster();
 port.setFromCamera({x:0,y:.85},sim.camera);
 const toward=port.ray.direction,visibleRay=cast(env.surface,toward);
 assert(Number.isFinite(visibleRay)&&Math.abs(visibleRay*toward.dot(up)+height(eye))<.02,
  'visible ceiling connects to sea level through the port');
 env.ceilingVisibility.restore();
 assert.equal(cast(env.surface,toward),visibleRay,'ceiling clipping changed the visible intercept');
 const toSurface=cast(env.surface,up);
 assert(Number.isFinite(toSurface)&&Math.abs(toSurface+height(eye))<.02,'water ceiling connects to sea level');
 report.subVisual={floorRayM:+toBed.toFixed(3),surfaceRayM:+toSurface.toFixed(3)};
}
checkCameras('sub');
const dive=sub.depth;
cameraMode(1);hold('ArrowUp',110);assert(sub.depth<dive-.2,'W/up must surface');
const depth2=sub.depth;
// Use normal controls at 10x simulated time to reach the bottom with horizontal
// brakes applied; ensure camera height, clearance and underwater display agree.
hit('KeyT');assert.equal(sim.timeScale,10);trigger('KeyB');trigger('ArrowDown');frames(600);
release('ArrowDown');release('KeyB');assert(sub.atFloor&&sub.bottomClearance>=sub.profile.clearance-0.005,'seafloor clamp');
const bottom={depth:+sub.depth.toFixed(2),clearance:+sub.bottomClearance.toFixed(2)};
checkCameras('sub');cameraMode(1);
trigger('KeyB');hold('ArrowUp',650);release('KeyB');assert(sub.depth<.05&&sub.onSurface&&!sub.submerged,'surfaced using controls');
assert(!sim.marineDisplay.underwater&&sim.radiation.sky.visible&&sim.globalCloudDisplay.middle.visible,'surface restored');
assert(systems.marineWeather);
trigger('KeyB');hold('ArrowDown',100);release('KeyB');assert(sub.submerged&&sim.marineDisplay.underwater,'re-submerge before switch to flight');
report.bottom=bottom;
go('business');cameraMode(0);
assert(!sim.isMarine&&sim.flight===air);assert.equal(sim.weatherEnabled,true);
assert(!sim.marineDisplay.underwater);assert(sim.radiation.sky.visible&&sim.globalCloudDisplay.middle.visible&&sim.terrain.group.visible);
assert(systems.marineWeather&&height(sim.flight.pos)>1000,'airframe spawn and weather restored');
assert.equal(sim.scene.background,airBg);assert.equal(sim.scene.fog,airFog);assert(!sim.marineDisplay.world.visible&&!sim.marineDisplay.wake.visible);assert.equal(hudRoot.dataset.domain,'air');
const callA=systems.air,callW=systems.wake;frames(5);assert(systems.air>callA&&systems.wake>callW);
assert(Math.abs(startRadial-height(sim.flight.pos))<100);
go('speedboat');assert(sim.isMarine);cameraMode(0);assert(!sim.marineDisplay.underwater);
const tBefore=sim.flight.time;sim.changeAircraft('not-a-vehicle');assert.equal(sim.aircraftId,'speedboat');frames(4);assert(sim.flight.time>tBefore);
go('sub');hit('KeyR');finitePose();assert(sim.flight.bottomClearance>0&&sim.flight.time<.15);
report.sub={initialDepthM:+d0.toFixed(2),afterDive:+dive.toFixed(2),afterRise:+depth2.toFixed(2),cameras:3};report.modeSwitches=['business → speedboat (intro)','speedboat → yacht','yacht → speedboat (shore test)','speedboat → sub','sub → business','business → speedboat','speedboat → sub','reset/invalid selection'];
console.log('PASS: '+JSON.stringify(report));
