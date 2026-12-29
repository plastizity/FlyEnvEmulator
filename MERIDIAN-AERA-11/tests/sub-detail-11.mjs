// Close submersible geometry and whole-metre gauge, without a WebGL context.
import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.min.js';
import {buildMarineModel} from '../marine-models.js';
import {VehicleLOD} from '../vehicle-lod.js';
import {VehiclePresentation} from '../vehicle-presentation.js';

const {plane,cockpit,update,camera:mount}=buildMarineModel('sub');
const lens='Instrument and navigation lenses';
const triangles=g=>g.children.reduce((n,m)=>n+m.geometry.index.count/3,0);
assert.equal(plane.children.length,4);
assert.equal(cockpit.children.length,4);
assert(triangles(plane)<=19200&&triangles(cockpit)<5000);
assert.deepEqual(mount.seat,[0,.12,-.95]);
plane.updateMatrixWorld();
cockpit.updateMatrixWorld();
const ray=(x,y,z,d)=>new T.Raycaster(new T.Vector3(x,y,z),new T.Vector3(0,0,d));
for(const sign of [-1,1]){
 // The lamps stand proud of each bow. From aft, the hub, swept blades
 // and outside lip are three distinct depths within a common housing.
 const x=1.075*sign;
 assert.equal(ray(sign*1.201,-.456,-4,1).intersectObject(plane,true)[0].object.name,lens);
 const stern=dx=>ray(x+sign*dx,-.246,4,-1).intersectObject(plane,true)[0].point.z;
 assert(stern(.245)>stern(.001)&&stern(.001)>stern(.12));
 assert(ray(sign*1.08,.55,0,-1).intersectObject(cockpit,true).length>0);
 assert.equal(ray(sign*.69,.23,0,-1).intersectObject(cockpit,true).length,0);
}
const color=cockpit.getObjectByName(lens).geometry.attributes.color;
const base=color.count-3*7*4,staticColors=color.array.slice(0,base*3);
function readDepth(){
 const masks=[63,6,91,79,102,109,125,7,127,111];
 let reading='';
 for(let i=0;i<3;i++){
  let mask=0;
  for(let j=0;j<7;j++)if(color.getY(base+4*(7*i+j))>.5)mask|=1<<j;
  if(mask)reading+=masks.indexOf(mask);
 }
 return reading;
}
for(const [depth,value] of [[0,'0'],[9.5,'10'],[12.4,'12'],[179.7,'180'],[NaN,'0']]){
 update({depth},1/60,1);
 assert.equal(readDepth(),value);
 const version=color.version;
 update({depth},1/60,1);
 update({depth:75},1/60,0);
 assert.equal(color.version,version);
 assert.deepEqual(color.array.slice(0,base*3),staticColors);
}
// Signed UV tags must survive geometry reduction and belong exclusively to
// the five swept blades in each duct. The two radial bearings stay still.
const fittings='Brushed marine fittings';
const drive=plane.getObjectByName(fittings);
function checkBlades(g){
 const {position:p,uv}=g.attributes,counts=[0,0];
 for(let i=0;i<p.count;i++){
  const side=uv.getX(i);
  if(!side)continue;
  assert.equal(side,Math.sign(p.getX(i)));
  const radius=Math.hypot(p.getX(i)-side*1.075,p.getY(i)+.246);
  assert(radius>.044&&radius<.198&&p.getZ(i)>2.252&&p.getZ(i)<2.319);
  counts[side<0?0:1]++;
 }
 assert.deepEqual(counts,[80,80]);
 for(let i=0;i<g.index.count;i+=3){
  const side=uv.getX(g.index.getX(i));
  assert.equal(uv.getX(g.index.getX(i+1)),side);
  assert.equal(uv.getX(g.index.getX(i+2)),side);
 }
}
function compileHook(mesh){
 const shader={...T.ShaderLib.standard,uniforms:{}};
 mesh.material.onBeforeCompile(shader);
 assert(shader.vertexShader.includes('objectNormal.xy+=bladeDelta'));
 assert(shader.vertexShader.includes('transformed.xy+=bladeDelta'));
 return shader;
}
const original=drive.geometry,spin=compileHook(drive).uniforms.uSubSpin.value;
const revisions=()=>Object.values(original.attributes).map(a=>a.version);
const unchanged=revisions(),dt=1/30;
const ahead={horizontalSpeed:1.8,enginePower:.7};
assert.deepEqual(spin.toArray(),[0,0]);
update({horizontalSpeed:0,speed:2.1,enginePower:1},dt,0);
assert.deepEqual(spin.toArray(),[0,0],'vertical travel spun the propulsors');
update(ahead,dt,0);
const moving=spin.clone();
assert(moving.y>0&&Math.abs(Math.hypot(moving.x+1,moving.y)-1)<1e-12);
for(const [state,elapsed,mode] of [[ahead,0,0],[ahead,dt,1],[{speed:0},dt,0],
 [ahead,NaN,0],[{speed:Infinity},dt,0],[undefined,dt,0]]){
 update(state,elapsed,mode);assert(spin.equals(moving));
}
update({...ahead,horizontalSpeed:-1.8},dt,2);
assert(spin.length()<1e-12,'reverse should undo one equal forward step');
update({speed:-1.8,throttle:.2},dt,0);
assert(spin.y<0&&Math.abs(spin.y)<moving.y);
assert.deepEqual(revisions(),unchanged,'rotating blades uploaded geometry');

const lod=new VehicleLOD(plane),camera=new T.PerspectiveCamera(65,16/9,.1,1e7);
lod.prepare('low');
for(const [z,level] of [[5,'high'],[22,'medium'],[70,'low']]){
 camera.position.z=z;
 assert.equal(lod.update(camera,720),level);
 checkBlades(drive.geometry);
 const dome=plane.getObjectByName('Observation acrylic • single surface');
 assert.deepEqual(plane.children.filter(m=>m.material.transparent),[dome]);
 // The glass precedes the arm grips and console. The tilted screen faces
 // the seats, with an opaque case behind it and clear sight over the top.
 for(const sign of [-1,1]){
  const [glass,grip]=ray(sign*.652,.119,-4,1).intersectObject(plane,true);
  assert.equal(glass.object,dome);assert(grip.point.z>-.81&&grip.point.z<-.70);
  const x=sign*.12,[pane,back]=ray(x,-.133,-4,1).intersectObject(plane,true);
  const [screen]=ray(x,-.133,mount.seat[2],-1).intersectObject(plane,true);
  assert.equal(pane.object,dome);assert.equal(screen.object.name,lens);
  assert(!back.object.material.transparent&&back.point.z<screen.point.z-.1);
  assert.equal(ray(x,mount.seat[1],mount.seat[2],-1).intersectObject(plane,true).length,0);
 }
 assert.equal(plane.children.length,4);
 assert.equal(compileHook(drive).uniforms.uSubSpin.value,spin);
}
lod.dispose();assert.equal(drive.geometry,original);
// The normal vehicle finish wraps the motion hook. Switching craft retires
// the original tagged geometry and material exactly once and resets phase.
const scene=new T.Scene(),view=new VehiclePresentation(scene,{value:new T.Vector3(0,1,0)});
const active=view.select('sub'),part=active.plane.getObjectByName(fittings);
const fitted=compileHook(part);
assert(fitted.uniforms.uVehicleCoat&&fitted.uniforms.uSubSpin);
let retired=0;
for(const item of [part.geometry,part.material])item.addEventListener('dispose',()=>retired++);
active.update(ahead,dt,0);
assert(fitted.uniforms.uSubSpin.value.equals(moving));
view.select('speedboat');assert.equal(retired,2);
const next=compileHook(view.select('sub').plane.getObjectByName(fittings));
assert.equal(next.uniforms.uSubSpin.value.length(),0);
view.dispose();view.dispose();
assert.equal(retired,2);assert.equal(scene.children.length,0);
console.log(JSON.stringify({sub:triangles(plane),cockpit:triangles(cockpit),draws:plane.children.length,bladeVertices:160}));
