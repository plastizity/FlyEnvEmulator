// The new vessels use the same production meshes, gauges and SI-valued
// steering solver as the game. No browser, network or image fixtures.
import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.min.js';
import {buildMarineModel} from '../marine-models.js';
import {MarineState,MARINE_PROFILES as profiles} from '../marine-physics.js';
import {VehicleLOD} from '../vehicle-lod.js';
import {R} from '../terrain.js';

const ids=['tug','foil','outrigger'],K=1852/3600;
const eye=new T.Vector3(1,0,0),flat=()=>80;
const make=(id,bed=flat)=>new MarineState(id,bed,eye).reset(eye,0,0);
function run(s,seconds,input,h=1/60){
 for(let i=0;i<Math.round(seconds/h);i++)s.step(h,input);
 return s;
}
function inspect(id,model,max){
 let tris=0;
 assert(model.children.length<=4);
 const a=new T.Vector3(),b=a.clone(),c=a.clone();
 for(const m of model.children){
  const {position:p,normal:n,color}=m.geometry.attributes,index=m.geometry.index.array;
  assert(m.isMesh&&!m.material.transparent&&!m.material.map);
  assert.equal(index.length%3,0);
  assert.equal(new Set(index).size,p.count);
  assert.equal(p.count,n.count);
  if(color){
   assert.equal(p.count,color.count);
   assert(color.array.every(k=>k>=0&&k<=1));
  }
  for(let i=0;i<n.count;i++)assert(Math.abs(a.fromBufferAttribute(n,i).length()-1)<.001);
  for(let i=0;i<index.length;i+=3){
   a.fromBufferAttribute(p,index[i]);b.fromBufferAttribute(p,index[i+1]);c.fromBufferAttribute(p,index[i+2]);
   assert(b.sub(a).cross(c.sub(a)).lengthSq()>1e-16,id+' collapsed or nonfinite face');
  }
  tris+=index.length/3;
 }
 assert(tris<max,id+' triangle budget');
 return tris;
}

// The speed, depth or lift, throttle and heading occupy 66 lens quads.
function screens({update,cockpit},id){
 // A helm or tiller follows the signed yaw rate. The movement is
 // baked only into its own spans and a full return leaves no drift.
 const dynamic=cockpit.children.map(m=>m.geometry.attributes)
  .filter(a=>a.position.usage===T.DynamicDrawUsage);
 const saved=dynamic.map(({position,normal})=>[position.array.slice(),normal.array.slice()]);
 const steering={profile:profiles[id],rates:{y:-profiles[id].turn},throttle:.1};
 update(steering,1/60,1);
 assert(dynamic.length>=1&&dynamic.length<=2);
 assert(dynamic.some((a,i)=>a.position.array.some((v,j)=>v!==saved[i][0][j])));
 let bytes=0;
 for(const {position,normal} of dynamic){
  for(const attr of [position,normal]){
   assert(attr.array.every(Number.isFinite));
   for(const range of attr.updateRanges){
    assert(range.start>=0&&range.count>0&&range.start+range.count<=attr.array.length);
    bytes+=4*range.count;
   }
  }
 }
 assert(bytes>0&&bytes<=32768,id+' helm motion upload budget');
 const versions=dynamic.map(a=>a.position.version);
 update(steering,1/60,1);
 update({...steering,rates:{y:profiles[id].turn}},1/60,0);
 assert.deepEqual(dynamic.map(a=>a.position.version),versions);
 update({},0,1);
 for(const [i,a] of dynamic.entries()){
  assert.deepEqual(a.position.array,saved[i][0]);
  assert.deepEqual(a.normal.array,saved[i][1]);
 }
 const attr=cockpit.getObjectByName('Instrument and navigation lenses').geometry.attributes.color;
 const start=attr.count-66*4,lit=i=>attr.getY(start+4*i)>.4;
 const decode=(offset,count=3)=>[0,7,14].slice(0,count).map(j=>{
  let mask=0;
  for(let i=0;i<7;i++)if(lit(offset+i+j))mask|=1<<i;
  return mask===64?'-':mask===0?' ':String([63,6,91,79,102,109,125,7,127,111].indexOf(mask));
 }).join('');
 const before=attr.array.slice(0,start*3);
 const values={heading:-1,enginePower:.61,speed:0,waterDepth:113.6,glideHeight:.834,profile:profiles[id]};
 const foil=id==='foil';
 update(values,1/60,1);
 assert.equal(decode(0,2),' 0');assert.equal(decode(14),foil?' 83':'114');
 assert.equal(decode(45),'359');
 for(let i=0;i<10;i++)assert.equal(lit(35+i),i<6);
 assert.equal(attr.updateRanges.reduce((v,r)=>v+r.count,0),66*4*3);
 const pointer=cockpit.getObjectByName('Live marine speed');
 const zero=pointer.rotation.z,full={...values,speed:profiles[id].maxSpeedKts*K};
 update(full,1/60,1);
 assert.equal(decode(0,2),String(Math.round(profiles[id].maxSpeedKts)).padStart(2));
 assert.deepEqual(attr.updateRanges,[{start:start*3,count:14*4*3}]);
 const version=attr.version;
 update(full,1/60,1);
 assert(Math.abs(pointer.rotation.z-zero+5.03)<1e-6);
 update({heading:88,waterDepth:21},1/60,0);
 assert.equal(attr.version,version,id+' unchanged displays and exterior view avoid uploads');
 update({...full,glideHeight:.291,waterDepth:6.3},1/60,1);
 assert.equal(decode(14),foil?' 29':'  6');
 assert.deepEqual(attr.updateRanges,[{start:(start+14*4)*3,count:21*4*3}]);
 update({indicatedSpeed:Infinity,heading:NaN,waterDepth:Infinity,glideHeight:NaN},1/60,1);
 assert.equal(decode(0,2),'--');assert.equal(decode(14),'---');assert.equal(decode(45),'---');
 assert.deepEqual(attr.array.slice(0,start*3),before);
}

const stats=[];
for(const id of ids){
 const {span,length,clearance}=profiles[id],model=buildMarineModel(id);
 const {plane,camera,cockpit}=model;
 plane.updateMatrixWorld();cockpit.updateMatrixWorld();
 assert(plane.userData.noAircraftAirflow&&plane.userData.vehicleId===id&&cockpit.userData.marineHelm);
 const body=inspect(id,plane,23000),helm=inspect(id,cockpit,6000);
 const box=new T.Box3().setFromObject(plane,true),dims=box.getSize(new T.Vector3());
 assert(Math.abs(dims.x/span-1)<.02&&Math.abs(dims.z/length-1)<.02);
 assert(box.min.y<0&&-box.min.y<clearance);
 assert(camera.chase[2]>box.max.z&&camera.orbitDistance>length*1.3);
 const hit=(x,y)=>new T.Raycaster(new T.Vector3(),new T.Vector3(x,y,-1).normalize()).intersectObject(cockpit,true)[0];
 for(const x of [-.45,-.26,0,.26,.45])for(const y of [-.06,0,.14,.47])
  assert(!hit(x,y),id+' opaque horizon');
 // The cap in pilot view must coincide with the corresponding exterior
 // point. A decorative silhouette floating above that profile would fail.
 const down=(x,z)=>new T.Raycaster(new T.Vector3(x,25,z),new T.Vector3(0,-1,0)).intersectObject(plane,true);
 const probes={tug:[[.1,-.215],[-.1,-.225]],foil:[[.1,-.17],[-.1,-.215]],outrigger:[[0,-.145],[.1,-.185]]};
 for(const [x,y] of probes[id]){
  const v=hit(x,y).point;
  assert(v.z< -2);
  v.applyAxisAngle(new T.Vector3(1,0,0),camera.sightPitch).add(new T.Vector3(...camera.seat));
  assert(Math.abs(down(v.x,v.z)[0].point.y-v.y)<.01,id+' mismatched foredeck');
 }
 if(id==='outrigger'){
  assert(down(-2.74,0).at(-1).point.y<0&&down(0,0).at(-1).point.y<0);
  assert(!down(-1.76,0).length&&!down(1,0).length);
  assert(down(-1.76,-1.65).at(-1).point.y>.3);
 }else if(id==='foil'){
  for(const k of [-1,1])for(const z of [-4,6.64])assert(down(3*k,z).at(-1).point.y< -1.1);
  assert(!down(3,0).length);
 }else{
  assert(box.max.y>6.5&&down(0,3.25)[0].point.y>2);
  assert(camera.filmFocusY>2&&camera.filmDistance>1.5);
 }
 screens(model,id);
 const lod=new VehicleLOD(plane),cam=new T.PerspectiveCamera(65,16/9,.1,1e5);
 lod.prepare('low');cam.position.z=35*length;
 assert.equal(lod.update(cam,720),'low');
 assert(lod.stats.triangles<body*.85);
 stats.push({id,body,helm,distant:lod.stats.triangles});
 lod.dispose();
}
// The older surface helms get the same readable actual depth and power.
for(const id of ['speedboat','yacht','lun','earthrace','seashadow','zumwalt'])screens(buildMarineModel(id),id);

const handling=ids.map(id=>{
 const s=make(id),v0=s.speed;
 run(s,1,{throttleUp:true});
 const launch=(s.speed-v0)/(profiles[id].maxSpeedKts*K-v0);
 run(s,40,{throttleUp:true});
 const max=s.speed;
 if(id==='foil'){
  assert(Math.abs(s.glideHeight-.92)<.001&&s.onSurface);
  assert(s.altitude-s.heave>.91&&Number.isFinite(s.bowEntrySpeed));
 }
 run(s,3,{throttleDown:true});
 const coast=s.speed/max;
 run(s,8,{brake:true,throttleDown:true});
 assert(s.glideHeight<.01);
 run(s,2,{brake:true,roll:1});
 const pivot=s.heading;
 const snapshot=[s.pos.clone(),s.q.clone(),s.glideHeight,s.bowWater.height];
 s.step(0,{roll:-1,throttleUp:true});
 assert.deepEqual([s.pos,s.q,s.glideHeight,s.bowWater.height],snapshot);
 return {id,launch,coast,pivot};
});
const [tug,foil,canoe]=handling;
assert(tug.pivot>canoe.pivot*1.65&&canoe.pivot>foil.pivot*3);
assert(canoe.launch>foil.launch*4&&foil.launch>tug.launch*1.38);
assert(canoe.coast<.50&&tug.coast>.84&&foil.coast>tug.coast+.03);
function turn(id,roll){
 const s=make(id);
 run(s,25,{throttleUp:true});return run(s,6,{roll});
}
assert(turn('foil',1).glideHeight<.83);
const lean=s=>Math.abs(s.bank-s.waveRoll);
assert(lean(turn('outrigger',-1))<lean(turn('outrigger',1))*.65);
// A reef beside the channel catches only the float on the port side.
for(const sign of [-1,1]){
 const s=make('outrigger',q=>q.z*R*sign>2.9&&q.y*R>12?0:100);
 run(s,8,{throttleUp:true});
 if(sign>0)assert(s.blockedBy==='shore'&&s.pos.y<9.4&&s.speed===0);
 else assert(s.pos.y>65&&s.speed>10&&!s.blockedBy);
}
console.log('PASS coastal geometry, pilot displays, lift, pivot, coast and asymmetric float',stats);
