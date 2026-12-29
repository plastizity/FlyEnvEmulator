// Exercise production bathymetry and the actual camera mounts. Terrain
// chooses its world once on import, so run each seed in a fresh module graph.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import * as T from '../vendor/three.module.min.js';
import {WORLD_SEED,R,COAST_SPAWN,elevation} from '../terrain.js';
import {findOceanSpawn,findReefDive,oceanDepth,reefClearDepth,diveCameraDepth,sampleOceanFloor} from '../ocean-floor.js';
import {MarineState,MARINE_PROFILES} from '../marine-physics.js';
import {buildMarineModel} from '../marine-models.js';
import {VehicleView} from '../vehicle-view.js';
import {MarineDisplay} from '../marine-environment.js';

const vec=()=>new T.Vector3(),up=vec(),forward=vec(),side=vec(),q=vec();
const guardTolerance=2e-6;
// Recover heading from the final orientation. A failed translation must
// not leave an untested yaw over a ledge or a stale depth from the old pose.
function clearance(s){
 up.copy(s.pos).normalize();
 forward.set(0,0,-1).applyQuaternion(s.q).projectOnPlane(up).normalize();
 side.crossVectors(forward,up).normalize();
 let spare=Infinity;
 for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){
  const a=i*s.profile.length*.5*(j?.79:1),b=j*s.profile.span*.5*(i?.83:1);
  q.copy(up).addScaledVector(forward,a/R).addScaledVector(side,b/R).normalize();
  spare=Math.min(spare,reefClearDepth(oceanDepth(q))+s.altitude-s.profile.clearance);
 }
 assert(spare>=-guardTolerance,'hull clearance '+spare+' at '+s.time+' s, seed '+WORLD_SEED);
 return spare;
}

const berth=findOceanSpawn(),dive=findReefDive(berth),{unit,heading}=dive;
const s=new MarineState('sub',undefined,berth),mount=buildMarineModel('sub').camera;
const camera=new T.PerspectiveCamera(65,16/9,.1,1e8),view=new VehicleView(camera,elevation);
const origin=vec();
let generation=0,minimumEye=Infinity;
function reset(id,reef=false){
 const start=reef?unit:berth;
 s.setProfile(id).reset(start,reef?heading:COAST_SPAWN.heading);
 assert.equal(s.time,0);assert.equal(s.blockedBy,null);assert.equal(s.seaEnvironment,null);
 assert.equal(s.depth,s.profile.kind==='submersible'?12:0);
 assert.equal(s.glideHeight,0);assert(!s.atFloor&&!s.crashed);
 assert(q.copy(s.pos).normalize().distanceTo(start)<1e-12);
 s.setOceanEnvironment(null,false,519);
 generation++;
}
function cameras(){
 origin.copy(s.pos).multiplyScalar(1/20).round().multiplyScalar(20);
 const orbit={distance:11,azimuth:s.time,elevation:-1.2};
 for(const mode of [0,1,2]){
  const eye=view.prepareVehicle(s,origin,.1,mode,orbit,mount,generation);
  assert(q.copy(camera.position).add(origin).distanceTo(eye)<1e-7);
  assert(Math.abs(camera.quaternion.length()-1)<1e-8);
  const margin=eye.length()-R+diveCameraDepth(q.copy(eye).normalize());
  assert(margin>=(mode===1?0:1.6)-guardTolerance,'camera '+mode+' under reef guard');
  minimumEye=Math.min(minimumEye,margin);
 }
}
function run(seconds,input,check){
 for(let i=0;i<seconds*10;i++){
  s.step(.1,input);
  assert(Math.abs(s.q.length()-1)<1e-8&&Math.abs(s.pos.length()-R-s.altitude)<1e-7);
  assert(Math.abs(oceanDepth(q.copy(s.pos).normalize())-s.waterDepth)<1e-6);
  assert(s.bottomClearance>=s.profile.clearance-guardTolerance);
  if(check)check(i);
 }
}

// Transform each boulder at full scale, even those inside the fade band.
// Steep ledges once let individual tips overhang a fall of >4 m.
function checkRocks(){
 const display=new MarineDisplay(new T.Scene(),{setVesselDisplay(){},clearVesselDisplay(){}},unit);
 const state={profile:MARINE_PROFILES.sub,pos:unit.clone().multiplyScalar(R-12),q:new T.Quaternion()};
 const camera=state.pos,receipt=display.prepareMedium(state,camera,camera,0);
 const view={frameId:1,eye:camera.toArray(),origin:camera.toArray()};
 const renderRequest={view,frameId:1,underwater:true};
 display.present({view,renderRequest,frameId:1,underwater:true,quality:'standard'},receipt,camera,camera);
 const b=display.reef.batches.rock,data=b.rows,positions=b.mesh.geometry.attributes.position;
 const base=vec(),point=vec(),az=vec(),normal=vec(),axis=vec(),across=vec(),basis=new T.Matrix4();
 for(let i=0;i<b.count*10;i+=10){
  const size=data[i+6],theta=data[i+7],tone=data[i+8];
  base.fromArray(data,i);normal.fromArray(data,i+3);
  axis.set(0,1,0).lerp(normal,.65).normalize();
  az.set(Math.cos(theta),0,Math.sin(theta));across.crossVectors(az,axis).normalize();
  basis.makeBasis(az.crossVectors(axis,across),axis,across);
  for(let j=0;j<positions.count;j++){
   point.fromBufferAttribute(positions,j);
   point.x=point.x*(.73+.37*tone)+point.y*(tone-.5)*.56;
   point.y*=.78+.36*tone;point.z*=1.09-.31*tone;
   point.applyMatrix4(basis).multiplyScalar(size).add(base);
   point.applyQuaternion(display.world.quaternion).add(display._center);
   assert(point.length()-R+diveCameraDepth(q.copy(point).normalize())<guardTolerance,'boulder exceeds reef buffer');
  }
 }
 display.dispose();
}
checkRocks();
const habitat={},depth=sampleOceanFloor(unit,habitat);
assert(berth.equals(findOceanSpawn())&&oceanDepth(berth)>45);
assert.deepEqual(findReefDive(),dive);
assert(depth>=18&&depth<=23&&habitat.reef>0);
if(WORLD_SEED===893)assert.equal(heading,90);

// The open-water option and the reef start use the same solver across switches.
for(const id of Object.keys(MARINE_PROFILES)){
 reset(id);
 const pos=s.pos.clone(),speed=s.horizontalSpeed;
 run(3,{throttleUp:true,roll:.4,pitch:-1});
 assert(s.horizontalSpeed>speed&&!s.blockedBy&&s.heading>COAST_SPAWN.heading);
 assert(s.pos.distanceTo(pos)>speed*2);
 if(s.profile.kind==='submersible')assert(s.depth>(id==='sub'?14:12)&&s.submerged);
 else assert.equal(s.depth,0);
 run(4,{brake:true,yaw:-1});
 assert(s.horizontalSpeed<.01*speed,`${id} braking ${s.horizontalSpeed}/${speed}`);
}

reset('sub',true);
const pose=s.pos.clone(),orientation=s.q.clone();
let min=Infinity;
run(60,{},i=>{
 assert.equal(s.blockedBy,null);assert.equal(s.depth,12);
 min=Math.min(min,clearance(s));
 if(i%20===0)cameras();
});
const distance=s.pos.distanceTo(pose);
assert(Math.abs(distance-60*MARINE_PROFILES.sub.cruiseKts*1852/3600)<.01);
assert(min>.1);

reset('sub',true);
let contacts=0;
function stopped(i){
 clearance(s);
 if(s.blockedBy==='floor'){contacts++;assert.equal(s.horizontalSpeed,0);}
 if(i%10===0)cameras();
}
run(12,{pitch:-1,throttleUp:true},stopped);
assert(s.atFloor&&s.depth>12);
run(34,{pitch:-1,roll:1},stopped);
assert(contacts>0);
run(15,{pitch:1,throttleUp:true},i=>{clearance(s);if(i%10===0)cameras();});
assert(s.onSurface&&!s.submerged&&!s.blockedBy&&!s.atFloor);
assert(s.horizontalSpeed>1);

s.reset(new T.Vector3(0,1,0),90,-1000);
assert(s.waterDepth>45&&s.atFloor&&s.depth<=s.profile.maxDepth);
clearance(s);
reset('sub',true);
assert(s.pos.equals(pose)&&s.q.equals(orientation));
console.log('PASS reef navigation',WORLD_SEED,'course',heading,'travel',distance.toFixed(2),
 'spare',min.toFixed(2),'eye',minimumEye.toFixed(2),'floor contacts',contacts);

if(process.argv[2]!=='--world'){
 for(const seed of [893,0,2,42,63971,4294967295])if(seed!==WORLD_SEED)
  execFileSync(process.execPath,[fileURLToPath(import.meta.url),'--world'],
   {env:{...process.env,MERIDIAN_SEED:String(seed)},stdio:'inherit'});
}
