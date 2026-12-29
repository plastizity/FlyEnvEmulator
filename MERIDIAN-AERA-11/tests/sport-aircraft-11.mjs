/* Node-only. Real Flight steps in still air and real exterior geometry.
 * Reference cruise and energy envelopes also run in civil-flight-envelope-v17.
 */
import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.min.js';
import {Flight} from '../flight.js';
import {PROFILES,civilHandling,gameReheatMode} from '../profiles.js';
import {buildSportAircraft} from '../sport-aircraft.js';

const up=new T.Vector3(1,0,0),ids=['bush','sailplane','aerobat'];
const round=x=>+x.toFixed(2);
const near=(actual,want,tolerance,label)=>assert.ok(Math.abs(actual-want)<tolerance,label+' '+actual+' vs '+want);
function fly(f,t,input={}){
 for(let i=0;i<Math.round(60*t);i++)f.step(1/60,input);
 assert.ok(!f.crashed&&f.assist==='off'&&Number.isFinite(f.airspeed));
 near(f.q.length(),1,1e-10,'unit orientation');
 return f;
}
function response(id){
 const p=PROFILES[id],f=new Flight(id),v=f.airspeed;
 assert.ok(Object.isFrozen(p)&&Object.isFrozen(p.inputFeel)&&Object.isFrozen(civilHandling(id)));
 assert.ok(!p.skinOnly&&!p.baseProfile&&f.civilAero&&p.shaftW>0);
 assert.equal(gameReheatMode(id),'off');
 fly(f,120);
 near(f.altitude,p.spawnAltitude,3,id+' hands-off height');
 near(f.airspeed,v,.25,id+' hands-off TAS');
 assert.equal(f.stallState,'normal');
 // Each axis receives exactly the same pulse in a fresh, trimmed aircraft.
 const bank=fly(new Flight(id),.8,{roll:.67}).bank;
 const yaw=fly(new Flight(id),.8,{yaw:.6}).heading-90;
 const pull=fly(new Flight(id),.8,{pitch:.6}).pitchAngle-p.trimDeg;
 const spool=fly(new Flight(id),.5,{throttleUp:true});
 near(spool.throttle-new Flight(id).throttle,.5*civilHandling(id).lever,1e-9,id+' lever');
 // Let the initial kinetic-energy transient settle before comparing glides.
 const idle=fly(new Flight(id),60,{throttleDown:true}),start=idle.pos.clone(),h=idle.altitude;
 fly(idle,90,{throttleDown:true});
 assert.equal(idle.throttle,0);assert.ok(idle.thrustN<1e-4);
 if(p.kind==='electric')assert.ok(idle.engineRPM<.01);else near(idle.engineRPM,477,.01,'piston idle');
 const glide=start.angleTo(idle.pos)*start.length()/(h-idle.altitude);
 // Same runway, entry speed and brake command, zero engine power.
 const ground=new Flight(id).reset(up,90,0),launch=ground.pos.clone();
 ground.vel.normalize().multiplyScalar(17);ground.enginePower=ground.throttle=0;
 fly(ground,12,{brake:true});
 assert.ok(ground.grounded&&ground.speed<.001);
 const stop=ground.pos.distanceTo(launch);
 return {bank:round(bank),yaw:round(yaw),pull:round(pull),glide:round(glide),stopM:round(stop)};
}
const results=Object.fromEntries(ids.map(id=>[id,response(id)]));
console.table(results);
const {bush,sailplane,aerobat}=results;
assert.ok(sailplane.bank>3&&sailplane.bank<7&&bush.bank>13&&bush.bank<18&&aerobat.bank>95&&aerobat.bank<114);
assert.ok(sailplane.yaw>1&&sailplane.yaw<3&&bush.yaw>7&&bush.yaw<9&&aerobat.yaw>10);
assert.ok(sailplane.pull>6&&sailplane.pull<10&&bush.pull>18&&bush.pull<24&&aerobat.pull>30);
assert.ok(sailplane.glide>21&&bush.glide<12&&aerobat.glide<11);
assert.ok(bush.stopM<30&&aerobat.stopM>30&&aerobat.stopM<35&&sailplane.stopM>55);

// A powered inside loop must pass through the vertical, inversion and back
// upright without rotating the player by fiat or snapping the quaternion.
const loop=new Flight('aerobat'),axis=new T.Vector3(),prev=loop.q.clone();
let low=0,high=0,inverted=false,recovered=false,minSpeed=Infinity;
for(let i=0;i<15*120;i++){
 loop.step(1/120,{pitch:1,throttleUp:true});
 assert.ok(Math.abs(loop.q.dot(prev))>.999);prev.copy(loop.q);
 minSpeed=Math.min(minSpeed,loop.airspeed);
 low=Math.min(low,loop.pitchAngle);high=Math.max(high,loop.pitchAngle);
 const upright=axis.set(0,1,0).applyQuaternion(loop.q).dot(loop.pos)/loop.pos.length();
 if(upright<-.99)inverted=true;
 if(inverted&&upright>.99&&loop.pitchAngle>=0){recovered=true;break;}
}
assert.ok(!loop.crashed&&inverted&&recovered&&minSpeed>18&&low< -89&&high>89);
console.log('Aerobat powered loop in',round(loop.time),'s, minimum TAS',round(minSpeed),'m/s');

function shape(id){
 const p=PROFILES[id],m=buildSportAircraft(id),{plane,camera,airflowAnchors,update}=m;
 const group=name=>plane.getObjectByName(name);
 const box=new T.Box3().setFromObject(plane,true),size=box.getSize(new T.Vector3());
 assert.ok(plane.isGroup&&plane.userData.aircraftId===id&&box.containsPoint(new T.Vector3(...camera.seat)));
 near(size.x,p.span,.01,id+' span');near(size.z,p.length,.02,id+' length');near(-box.min.y,p.clearance,.002,id+' tyre clearance');
 assert.ok(camera.look[2]<0&&camera.chase[2]>box.max.z+.5*p.length&&camera.orbitDistance>p.span);
 for(const k of ['tip','innerTip','overWing','nose'])assert.ok(box.containsPoint(new T.Vector3(...airflowAnchors[k])));
 const {tip}=airflowAnchors;
 near(tip[0],.5*p.span,.08,id+' tip attachment');
 assert.deepEqual(plane.userData.airflowAnchors.wingtipLeft,[-tip[0],tip[1],tip[2]]);
 assert.deepEqual(plane.userData.airflowAnchors.wingtipRight,tip);

 let triangles=0,draws=0;const materials=new Set(),a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3();
 plane.traverse(o=>{
  if(!o.isMesh)return;
  const {geometry:g,material}=o,{position,normal,color}=g.attributes,idx=g.index.array;
  assert.equal(idx.length%3,0);
  assert.ok(g.isBufferGeometry&&normal.count===position.count&&color.count===position.count);
  assert.ok(position.array.every(Number.isFinite)&&color.array.every(v=>v>=0&&v<=1));
  assert.ok(material.vertexColors&&!material.map&&!material.normalMap);materials.add(material);
  for(let j=0;j<normal.count;j++)near(a.fromBufferAttribute(normal,j).length(),1,.001,'unit normal');
  for(let j=0;j<idx.length;j+=3){
   a.fromBufferAttribute(position,idx[j]);b.fromBufferAttribute(position,idx[j+1]);c.fromBufferAttribute(position,idx[j+2]);
   assert.ok(b.sub(a).cross(c.sub(a)).lengthSq()>1e-14,id+' invalid or degenerate triangle');
  }
  draws++;triangles+=idx.length/3;
 });
 assert.ok(draws<=13&&triangles>8500&&triangles<18000);
 // Measure wing arrangement directly from intersections, independent of names.
 const probe=(x,z)=>new T.Raycaster(new T.Vector3(x,4,z),new T.Vector3(0,-1,0))
   .intersectObject(plane,true).map(hit=>hit.point.y);
 const wings=probe(1.812,-.51);
 if(id==='bush')assert.ok(wings.length===2&&Math.min(...wings)>.8);
 if(id==='aerobat')assert.ok(wings.length===4&&wings[1]>1&&wings[2]<0);
 if(id==='sailplane')assert.ok(wings.length===2&&wings[0]<.25&&probe(.889,4.867)[0]>1.3);

 const f=fly(new Flight(id),.3,{roll:.6,yaw:.6,pitch:.2,brake:true});
 const before=[...f.pos.toArray(),...f.vel.toArray(),...f.q.toArray(),...f.rates.toArray(),f.time,f.throttle];
 const rotors=plane.children.filter(o=>o.userData.propeller);assert.equal(rotors.length,1);
 const moving=[rotors[0],group('Port aileron'),group('Starboard aileron'),group('Elevator'),group('Rudder')];
 const state=()=>moving.map(o=>o.quaternion.toArray());
 const start=state();
 update(f,0,0);update(f,1/60,1);assert.deepEqual(state(),start,'paused and cockpit exterior');
 update(f,.08,2);
 state().forEach((q,i)=>assert.notDeepEqual(q,start[i],moving[i].name));
 assert.ok(group('Port aileron').quaternion.x*group('Starboard aileron').quaternion.x<0);
 assert.deepEqual([...f.pos.toArray(),...f.vel.toArray(),...f.q.toArray(),...f.rates.toArray(),f.time,f.throttle],before);
 if(id==='sailplane'){
  assert.ok(f.airbrake&&Math.abs(group('Port airbrake').rotation.x)>.5);
  fly(f,7,{throttleDown:true});
  assert.ok(!f.airbrake&&f.engineRPM<.01);
  for(let i=0;i<120;i++)update(f,1/60,0);
  assert.ok(group('Folding blade').rotation.x>1.2&&Math.abs(Math.cos(rotors[0].rotation.z))<.01);
  assert.ok(Math.abs(group('Port airbrake').rotation.x)<.01);
  fly(f,2,{throttleUp:true});
  for(let i=0;i<60;i++)update(f,1/60,0);
  assert.ok(group('Folding blade').rotation.x<.01&&f.engineRPM>1400);
 }
 plane.traverse(o=>o.geometry?.dispose());materials.forEach(q=>q.dispose());
 return {id,triangles,draws,spanM:round(size.x),lengthM:round(size.z)};
}
console.table(ids.map(shape));assert.throws(()=>buildSportAircraft('unknown'),RangeError);
