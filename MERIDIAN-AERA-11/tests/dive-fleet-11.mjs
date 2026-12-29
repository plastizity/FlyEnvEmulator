// Check the three civilian submersibles against identical helm inputs, a
// real reef, their pressure windows, the beam positions and the dive dials.
import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.min.js';
import {R,elevation} from '../terrain.js';
import {oceanDepth,reefClearDepth,diveCameraDepth,findOceanSpawn,findReefDive} from '../ocean-floor.js';
import {UNDERWATER_PROFILES} from '../dive-profiles.js';
import {MarineState,MARINE_PROFILES} from '../marine-physics.js';
import {buildMarineModel} from '../marine-models.js';
import {VehicleLOD} from '../vehicle-lod.js';
import {VehicleView} from '../vehicle-view.js';
import {MarineDisplay} from '../marine-environment.js';

const ids=['reefpod','bathyscaphe','mantis'],berth=findOceanSpawn();
assert.deepEqual(Object.keys(UNDERWATER_PROFILES).sort(),[...ids].sort());
const {unit,heading}=findReefDive(berth);
const camera=new T.PerspectiveCamera(65,16/9,.1,1e7),view=new VehicleView(camera,elevation);
const display=new MarineDisplay(new T.Scene(),{setVesselDisplay(){},clearVesselDisplay(){}},unit);
const v=(...a)=>new T.Vector3(...a),tolerance=2e-6,results={};
const samples=s=>({speed:s.horizontalSpeed,yaw:s.heading-90,pitch:s.pitchAngle,
 bank:s.bank,depth:s.depth,descent:-s.verticalSpeed});
function handling(id,hz){
 const s=new MarineState(id,()=>1600,berth),cruise=s.horizontalSpeed;
 const steer=(time,input)=>{for(let i=0;i<time*hz;i++)s.step(1/hz,input);};
 steer(1,{pitch:-1,roll:1,throttleUp:true});const early=samples(s);
 steer(3,{pitch:-1,roll:.66,throttleUp:true});const late=samples(s);
 steer(4,{brake:true,yaw:-1});
 assert(s.horizontalSpeed<.01*cruise,id+' did not stop');
 // A turn from rest discriminates between the low-speed thrusters and
 // the fast boat's dependence on flow across its control surfaces.
 steer(7,{brake:true});const a=s.heading;
 steer(2,{brake:true,yaw:1});const pivot=(s.heading-a+360)%360;
 s.reset(berth,90,1-s.profile.maxDepth);
 steer(5,{pitch:-1});
 assert.equal(s.depth,s.profile.maxDepth);
 assert.equal(s.verticalSpeed,0);assert(!s.atFloor);
 return {early,late,pivot};
}
const base=handling('sub',30);
for(const id of ids){
 const m=handling(id,30),fast=handling(id,120);
 for(const k of ['early','late']){
  for(const key of ['speed','depth','descent','bank'])assert(Math.abs(m[k][key]-fast[k][key])<.09,id+' '+key);
  assert(Math.abs(m[k].yaw-fast[k].yaw)<.9);
 }
 assert(Math.abs(m.pivot-fast.pivot)<1);
 results[id]=m;
}
const {reefpod:light,bathyscaphe:heavy,mantis:wing}=results;
assert(light.early.yaw>2*base.early.yaw&&light.late.yaw>2*wing.late.yaw);
assert(light.pivot>2*base.pivot&&heavy.pivot>wing.pivot*1.25);
assert(heavy.early.depth<light.early.depth&&heavy.late.descent>wing.late.descent);
assert(heavy.late.depth>wing.late.depth&&wing.late.depth>base.late.depth&&base.late.depth>light.late.depth);
assert(Math.abs(heavy.late.pitch)<3&&heavy.late.bank===0&&wing.late.bank>6&&light.late.bank>1);
assert(heavy.late.speed<.55*light.late.speed&&wing.late.speed>2*base.late.speed);

const up=v(),forward=v(),side=v(),point=v(),origin=v();
function guard(id,mount,generation){
 const s=new MarineState(id,undefined,unit).reset(unit,heading),spec=s.profile;
 assert.equal(s.depth,12);
 let spare=Infinity,eyeSpare=Infinity;
 for(let i=0;i<300;i++){
  s.step(.1,{pitch:i<160?-1:1,throttleUp:i<100,roll:i>40&&i<230?.68:0});
  assert(s.bottomClearance>=spec.clearance-tolerance&&!s.crashed);
  up.copy(s.pos).normalize();
  forward.set(0,0,-1).applyQuaternion(s.q).projectOnPlane(up).normalize();
  side.crossVectors(forward,up).normalize();
  // Reconstruct the hull footprint from the accepted pose, independently
  // of the state solver's proposed direction and stored depth.
  for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++){
   const along=a*spec.length*.5*(b?.79:1),across=b*spec.span*.5*(a?.83:1);
   point.copy(up).addScaledVector(forward,along/R).addScaledVector(side,across/R).normalize();
   spare=Math.min(spare,reefClearDepth(oceanDepth(point))+s.altitude-spec.clearance);
  }
  assert(spare>=-tolerance,id+' hull over reef');
  if(i%20===0){
   origin.copy(s.pos).multiplyScalar(.05).round().multiplyScalar(20);
   const orbit={distance:mount.orbitDistance,azimuth:s.time,elevation:-1.2};
   for(let mode=0;mode<3;mode++){
    const eye=view.prepareVehicle(s,origin,.1,mode,orbit,mount,generation);
    const safe=eye.length()-R+diveCameraDepth(point.copy(eye).normalize());
    assert(safe>=(mode===1?0:1.6)-tolerance,id+' camera '+mode+' under reef');
    eyeSpare=Math.min(eyeSpare,safe);
   }
  }
 }
 assert(s.onSurface&&!s.submerged);
 return {spare,eyeSpare};
}
const lenses='Instrument and navigation lenses',metal='Brushed marine fittings';
const ray=(a,d)=>new T.Raycaster(a,d.normalize());
function instruments({update,cockpit},spec){
 const needle=cockpit.getObjectByName('Live marine speed');
 const lens=cockpit.getObjectByName(lenses),color=lens.geometry.attributes.color;
 const k=color.count-66*4,prefix=color.array.slice(0,3*k);
 const on=i=>color.getY(k+4*i)>.2;
 const read=(start)=>{
  const digits=[63,6,91,79,102,109,125,7,127,111];
  let result='';
  for(let j=0;j<3;j++){
   let mask=0;
   for(let i=0;i<7;i++)if(on(start+j*7+i))mask|=1<<i;
   result+=mask===64?'-':mask===0?'':digits.indexOf(mask);
  }
  return result;
 };
 for(const [depth,hdg,d,h] of [[0,0,'0','000'],[12.7,89.6,'13','090'],
  [52.01,-.8,'52','359'],[319.7,359.5,'320','000'],[NaN,Infinity,'---','---']]){
  const state={depth,heading:hdg};
  update(state,.1,1);assert.equal(read(0),d);assert.equal(read(21),h);
  const revision=color.version;update(state,.1,1);update({depth:45},.1,2);
  assert.equal(color.version,revision);
 }
 for(const fraction of [0,.25,.5,.75,1]){
  const rate=2*fraction-1;
  update({indicatedSpeed:fraction*spec.maxSpeedKts*1852/3600,
   verticalSpeed:rate*spec.climbRate,enginePower:fraction},.1,1);
  for(let i=0;i<12;i++){
   assert.equal(on(42+i),i<12*fraction);
   assert.equal(on(54+i),i>=Math.min(6,12*fraction)&&i<Math.max(6,12*fraction));
  }
  const target=v(0,.053,0).applyQuaternion(needle.quaternion).add(needle.position);
  const [mark,face]=ray(target,v(0,0,-1)).intersectObject(lens);
  assert(face&&mark.point.z>face.point.z&&color.getX(mark.face.a)>color.getX(face.face.a)+.25);
 }
 assert.deepEqual(color.array.slice(0,3*k),prefix);
}
function helm(cockpit,id){
 cockpit.updateMatrixWorld();
 const sight=(x,y)=>ray(v(),v(x,y,-1)).intersectObject(cockpit,true)[0];
 for(const x of [-.45,-.26,0,.26,.45])for(const y of [-.18,0,.14,.47])
  assert(!sight(x,y),id+' obstructed sight line');
 for(const sign of [-1,1]){
  for(const x of [1.13,1.91,3.24])for(const y of [-1.07,-.43,.16,.49,1.07])
   assert(sight(sign*x,y),'open seam in '+id+' window return at wide zoom');
  assert(sight(sign*.16,1.07),'open seam above '+id+' window');
  if(id==='bathyscaphe')assert(sight(sign*.32,-.24)?.point.z< -1.4,'missing sampler');
 }
 const [halfWidth,base,top,curve]=cockpit.userData.panelCover;
 assert.equal(curve,0);
 for(let i=-8;i<=8;i++)for(let j=0;j<=5;j++){
  const hit=sight(halfWidth*i/8,-top-(base-top)*j/5);
  assert(hit&&hit.distance<2&&!hit.object.material.transparent,id+' masking clear water');
 }
}
function opticalFit({plane},spec){
 // Pitch, yaw and roll the pressure shell and compare in the reef frame.
 const s=new MarineState(spec.id,undefined,unit).reset(unit,heading);
 s.step(.8,{roll:1,pitch:-1});
 display._patch(s.pos,s.pos,s,false);
 const u=display._bed,pose=display._local.clone().multiply(s.q),inverse=pose.clone().invert();
 const lamp=spec.lamp;
 assert.equal(u.uColumn.value.w,0,'new port inherited the research flange');
 assert(u.uAim.value.clone().applyQuaternion(inverse).distanceTo(v(0,-lamp.pitch,-1).normalize())<1e-9);
 for(const sign of [-1,1]){
  const beam=u.uLamp.value.clone().addScaledVector(u.uLampArm.value,sign);
  beam.sub(u.uVessel.value).applyQuaternion(inverse);
  assert(beam.distanceTo(v(sign*lamp.x,lamp.y,lamp.z))<1e-9);
 }
 const body=u.uBodyAxis.value,axis=v(body.x,body.y,body.z).applyQuaternion(inverse);
 assert(axis.distanceTo(v(0,0,1))<1e-9);
 const shadow=u.uHullShadow.value,axes=u.uReefAxes.value;
 assert(Math.abs(axes.z*body.z-axes.w*body.x)<1e-9);
 assert(shadow.x>0&&shadow.y>0);
 assert(Math.abs(Math.sqrt(shadow.x/3.4)*5.4-spec.length)<1e-9);
 assert(Math.abs(Math.sqrt(shadow.y/1.52)*3.25-spec.span)<1e-9);
 for(const m of plane.children){
  const p=m.geometry.attributes.position,n=m.geometry.attributes.normal;
  for(let i=0;i<p.count;i++){
   point.fromBufferAttribute(p,i);
   point.z-=Math.max(-body.w,Math.min(body.w,point.z));
   assert(point.length()<u.uBodyRadius.value,spec.id+' extends beyond shoal avoidance');
   assert(Math.abs(point.fromBufferAttribute(n,i).length()-1)<1e-4);
  }
 }
}
function mechanics(model,spec){
 const {plane,camera:mount,update}=model;
 const dome=plane.getObjectByName('Observation acrylic • single surface');
 assert.deepEqual(plane.children.filter(o=>o.material.transparent),[dome]);
 assert(dome.userData.decorativeAcrylic&&dome.material.side===T.FrontSide&&!dome.material.depthWrite);
 const drive=plane.getObjectByName(metal),original=drive.geometry;
 const shader={...T.ShaderLib.standard,uniforms:{}};
 drive.material.onBeforeCompile(shader);
 const rotor=shader.uniforms.uDiveRotor.value;
 const motion={horizontalSpeed:1.6},still=rotor.clone();
 update(motion,0,0);update(motion,.1,1);update({horizontalSpeed:0,speed:4},.1,2);
 assert(rotor.equals(still));
 update(motion,.1,2);assert(rotor.w>0&&Math.abs(Math.hypot(rotor.z+1,rotor.w)-1)<1e-9);
 update({horizontalSpeed:-1.6},.1,0);assert(rotor.clone().sub(still).length()<1e-9);
 const lens=new T.PerspectiveCamera(65,16/9,.1,1e7),lod=new VehicleLOD(plane);lod.prepare('low');
 const blades={reefpod:4,bathyscaphe:5,mantis:6}[spec.id];
 for(const [factor,target] of [[.5,'high'],[4,'medium'],[20,'low']]){
  lens.position.set(0,0,spec.length*factor);
  lens.updateMatrixWorld();
  assert.equal(lod.update(lens,720),target);
  const {position:p,uv}=drive.geometry.attributes;
  for(const sign of [-1,1]){
   let marked=0;
   for(let i=0;i<p.count;i++)if(uv.getX(i)===sign){
    assert.equal(Math.sign(p.getX(i)),sign);
    assert(p.getZ(i)>spec.length*.35);marked++;
   }
   assert.equal(marked,blades*16);
   const {x,y,z}=spec.lamp;
   const [light]=ray(v(sign*x,y,z-2),v(0,0,1)).intersectObject(plane,true);
   assert.equal(light.object.name,lenses);assert(Math.abs(light.point.z-z)<tolerance);
   const sight=v(sign*.05,mount.seat[1],mount.seat[2]);
   assert.equal(ray(sight,v(0,0,-1)).intersectObject(plane,true).length,0,'opaque cap across port');
   const [pane,seat]=ray(sight.clone().setZ(-6),v(0,0,1)).intersectObject(plane,true);
   assert.equal(pane.object,dome);assert(seat.point.z>sight.z&&!seat.object.material.transparent);
  }
 }
 lod.dispose();assert.equal(drive.geometry,original);
}
const reports=[];
for(const id of ids){
 const spec=UNDERWATER_PROFILES[id],model=buildMarineModel(id),{plane,cockpit}=model;
 assert.equal(MARINE_PROFILES[id],spec);assert.equal(spec.kind,'submersible');
 const tris=root=>root.children.reduce((sum,m)=>sum+m.geometry.index.count/3,0);
 assert(plane.children.length<=4&&cockpit.children.length<=4);
 assert(tris(plane)<19200&&tris(cockpit)<6000);
 plane.updateMatrixWorld();
 const bounds=new T.Box3().setFromObject(plane,true);
 assert(-bounds.min.y<spec.clearance);
 for(const p of [bounds.min,bounds.max]){
  assert(Math.abs(p.z)<=spec.length/2&&Math.abs(p.x)<=spec.span/2);
 }
 const dimensions=bounds.getSize(v());
 assert(dimensions.z>.93*spec.length&&dimensions.x>.93*spec.span);
 helm(cockpit,id);instruments(model,spec);
 opticalFit(model,spec);mechanics(model,spec);
 const {late,pivot}=results[id],{eyeSpare}=guard(id,model.camera,ids.indexOf(id)+1);
 reports.push({id,hull:tris(plane),helm:tris(cockpit),speed:+late.speed.toFixed(2),
  yaw:+late.yaw.toFixed(2),pivot:+pivot.toFixed(2),eye:+eyeSpare.toFixed(3)});
}
display.dispose();
console.log('PASS dive fleet',JSON.stringify(reports));
