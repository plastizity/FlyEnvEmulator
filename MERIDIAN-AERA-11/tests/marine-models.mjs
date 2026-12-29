/** Decorative marine geometry/optics smoke tests; no DOM/WebGL/browser needed. */
import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.min.js';
import {buildMarineModel} from '../marine-models.js';
const expected={speedboat:{len:[8.5,9.1],beam:[2.7,3.05],under:[-.70,-.35],height:1.2},yacht:{len:[14.25,15.2],beam:[4.5,4.95],under:[-1.18,-.8],height:3.70},sub:{len:[4.4,5.25],beam:[2.95,3.50],under:[-1.50,-1.05],height:1.07}};
const inRange=(n,[lo,hi])=>n>=lo&&n<=hi;
const nums=a=>a.every(Number.isFinite);
function inspect(root,id,exterior){let calls=0,tris=0,ns=0;root.traverse(m=>{if(!m.isMesh)return;
 const {position:p,normal:n,color:c}=m.geometry.attributes,i=m.geometry.index;assert(i&&p&&n);assert.deepEqual(p.count,n.count);assert.equal(i.count%3,0);
 assert(nums(p.array)&&nums(n.array));if(c){assert.equal(c.count,p.count);assert(nums(c.array));assert(c.array.every(k=>k>=0&&k<=1));}
 assert(i.array.every(v=>Number.isInteger(v)&&v>=0&&v<p.count));assert(!m.material.map&&!m.material.normalMap,'no external surface assets');
 if(m.material.transparent){assert.equal(id,'sub');assert(exterior);assert.equal(m.name,'Observation acrylic • single surface');assert(m.userData.decorativeAcrylic);assert(m.material.isMeshStandardMaterial&&!m.material.isMeshPhysicalMaterial);assert(m.material.opacity>0&&m.material.opacity<.40);assert.equal(m.material.side,T.FrontSide);assert(m.material.depthTest&&!m.material.depthWrite&&m.material.forceSinglePass);}
 for(let k=0;k<i.count;k+=3){const a=i.getX(k),b=i.getX(k+1),c=i.getX(k+2),ux=p.getX(b)-p.getX(a),uy=p.getY(b)-p.getY(a),uz=p.getZ(b)-p.getZ(a),vx=p.getX(c)-p.getX(a),vy=p.getY(c)-p.getY(a),vz=p.getZ(c)-p.getZ(a);assert(uy*vz-uz*vy!==0||uz*vx-ux*vz!==0||ux*vy-uy*vx!==0,id+': exact degenerate');}
 
 // Source meshes compact orphan vertices and keep only nondegenerate triangles.
 for(let j=0;j<n.count;j++){let l=n.getX(j)**2+n.getY(j)**2+n.getZ(j)**2;assert(l<1.002&&l>.98,id+': unit normals');ns++;}
 assert(m.geometry.boundingSphere?.radius>0 || m.name==='Live marine speed');tris+=i.count/3;calls++;
 });assert(ns>1000);return {calls,tris};}
function inspectHelm({cockpit,update},id){
 const sight=(x,y)=>new T.Raycaster(new T.Vector3(),new T.Vector3(x,y,-1).normalize()).intersectObject(cockpit,true)[0];
 for(const x of [-.45,-.26,0,.26,.45])for(const y of [-.06,0,.14,.47])
  assert(!sight(x,y),id+': clear horizon and centre glass');
 if(id==='speedboat'||id==='yacht'){
  // Continuous roof across the enclosed helm, open sky and two swept
  // side frames on the runabout. No gaps through the forward seat well.
  for(let i=-8;i<=8;i++)assert.equal(!!sight(i*.08,.625),id==='yacht',id+': roof line');
  if(id==='speedboat')for(const side of [-1,1])for(const x of [.62,.75,.89])
   assert(sight(side*x,.152),'speedboat: unsupported windscreen pillar');
  for(const x of [-.18,-.13,-.11,-.08,-.04,0])for(const y of [-.17,-.19,-.21])
   assert(sight(x,y)?.point.z < -2,id+': open seam through the foredeck');
 }
 // At rest and each quarter of its sweep the speed needle must point to
 // a light engraving on the recessed face. Probe the static batch alone.
 const pointer=cockpit.getObjectByName('Live marine speed');
 const lens=cockpit.getObjectByName('Instrument and navigation lenses');
 const color=lens.geometry.attributes.color;
 for(const f of [0,.25,.5,.75,1]){
  update({indicatedSpeed:f*20*1852/3600,profile:{maxSpeedKts:20}},1/60,1);
  const at=new T.Vector3(0,.053,0).applyQuaternion(pointer.quaternion).add(pointer.position);
  const [mark,face]=new T.Raycaster(at,new T.Vector3(0,0,-1)).intersectObject(lens);
  assert(face&&mark.point.z>face.point.z&&color.getX(mark.face.a)>color.getX(face.face.a)+.25,
    id+': misaligned speed scale at '+f);
 }
}
const results=[]; const ray=new T.Raycaster(new T.Vector3(),new T.Vector3(0,0,-1));
for(const [id,e] of Object.entries(expected)){
 const model=buildMarineModel(id),{plane,cockpit,camera,airflowAnchors}=model;assert.equal(plane.userData.aircraftId,id);assert(plane.userData.noAircraftAirflow);assert.notEqual(plane,cockpit);
 const body=inspect(plane,id,true),helm=inspect(cockpit,id,false);assert(body.calls<=4&&helm.calls<=4);assert(body.tris<23000&&helm.tris<6000);
 plane.updateMatrixWorld(true);cockpit.updateMatrixWorld(true);const b=new T.Box3().setFromObject(plane,true),dim=b.getSize(new T.Vector3());assert(inRange(dim.z,e.len)&&inRange(dim.x,e.beam));assert(inRange(b.min.y,e.under)&&b.max.y>e.height);assert(b.min.z<0&&b.max.z>0);
 assert([camera.seat,camera.look,camera.chase,...Object.values(airflowAnchors)].every(a=>Array.isArray(a)&&a.length===3&&nums(a)));assert(camera.chase[1]>0&&camera.chase[2]>b.max.z&&camera.look[2]<0&&camera.orbitDistance>1.3*dim.z);
 // Forward unobstructed world view: not a black glass quad covering scene.
 assert.equal(ray.intersectObject(cockpit,true).length,0,id+': horizon');for(const x of [-.26,.26])for(const y of [-.15,.14]){const r=new T.Raycaster(new T.Vector3(),new T.Vector3(x,y,-1).normalize());assert.equal(r.intersectObject(cockpit,true).length,0,id+': central window');}
 inspectHelm(model,id);
 if(id==='sub'){const dome=plane.getObjectByName('Observation acrylic • single surface');assert(dome);assert.equal(plane.children.filter(o=>o.material?.transparent).length,1);
   // The forward rays must first hit acrylic, then interior seat geometry
   // behind it. These seats genuinely exist; they aren't baked onto the dome.
   for(const x of [-.48,-.40,-.31,.32,.40,.49])for(const y of [.02,.14,.27]){
     const hits=new T.Raycaster(new T.Vector3(x,y,-4),new T.Vector3(0,0,1)).intersectObject(plane,true);assert(hits.length>1);
     assert.equal(hits[0].object,dome);assert(hits[0].point.z< -1.48);assert(!hits[1].object.material.transparent&&hits[1].point.z>-.58&&hits[1].point.z<-.48);}
 }else assert.equal(plane.children.filter(o=>o.material?.transparent).length,0);
 const needle=cockpit.getObjectByName('Live marine speed');assert(needle);model.update({indicatedSpeed:0},1/60,1);const zero=needle.rotation.z;model.update({indicatedSpeed:10},1/60,1);assert.notEqual(needle.rotation.z,zero);model.update({indicatedSpeed:Infinity},NaN,1);assert(Number.isFinite(needle.rotation.z));model.update(undefined,0,0);assert(plane.quaternion.equals(new T.Quaternion()));
 results.push({id,exterior:body,cockpit:helm,dimensionsM:[dim.x,dim.y,dim.z].map(v=>+v.toFixed(2))});
}
// Probe the visible cap at several distances. Transform each hit back to
// hull coordinates and compare it with an independent ray from above.
// The camera-space cutaway can sit lower behind the sill, but its shape
// must match the actual longitudinal profile, including Earthrace's hatch.
const deckSamples={
 earthrace:[[-.04,-.093,7,9],[-.08,-.11,4,5],[0,-.2,2,3]],
 lun:[[.14,-.19,3.9,4.6],[.14,-.20,3.5,4],[.16,-.21,3.3,3.8]],
 zumwalt:[[0,-.182,32,35],[0,-.239,26,29],[0,-.291,23,26]],
 seashadow:[]
};
for(const [id,samples] of Object.entries(deckSamples)){
 const model=buildMarineModel(id),{cockpit,plane,camera,update}=model;
 cockpit.updateMatrixWorld(true);plane.updateMatrixWorld(true);
 const helm=inspect(cockpit,id,false);
 assert(helm.calls<=4&&helm.tris<6000,id+' bridge budget');
 inspectHelm(model,id);
 const hit=(x,y)=>new T.Raycaster(new T.Vector3(),new T.Vector3(x,y,-1).normalize()).intersectObject(cockpit,true)[0];
 for(let x=-8;x<=8;x++)assert(hit(x*.1,.625),id+' canopy joint');
 if(id==='seashadow'){
  // Only the steeply raked apron is visible beneath these windows.
  for(const x of [-.3,0,.3]){
   assert(!hit(x,-.18));
   assert(inRange(-hit(x,-.24).point.z,[1.4,1.9]));
  }
 }
 let inset;
 for(const [x,y,min,max] of samples){
  const p=hit(x,y)?.point;
  assert(p&&inRange(-p.z,[min,max]),id+' foredeck distance');
  p.applyAxisAngle(new T.Vector3(1,0,0),camera.sightPitch).add(new T.Vector3(...camera.seat));
  const down=new T.Raycaster(new T.Vector3(p.x,30,p.z),new T.Vector3(0,-1,0));
  const gap=down.intersectObject(plane,true)[0].point.y-p.y;
  inset??=gap;
  assert(inRange(gap,[-.01,.46])&&Math.abs(gap-inset)<.012,id+' exterior profile');
 }
 // Decode the last lens quads and ensure only changing values are uploaded.
 const colors=cockpit.getObjectByName('Instrument and navigation lenses').geometry.attributes.color;
 const start=colors.count-31*4,staticColor=colors.array.slice(0,start*3);
 const lit=i=>colors.getY(start+4*i)>.4;
 const readDigit=i=>{
  let mask=0;for(let j=0;j<7;j++)if(lit(10+i*7+j))mask|=1<<j;
  return mask===64?'-':String([63,6,91,79,102,109,125,7,127,111].indexOf(mask));
 };
 for(const [heading,enginePower,reading,bars] of [[359.6,0,'000',0],[-2,.51,'358',5],[45.2,1,'045',10],[NaN,NaN,'---',0]]){
  update({heading,enginePower},1/60,1);
  assert.equal([0,1,2].map(readDigit).join(''),reading,id+' heading');
  for(let j=0;j<10;j++)assert.equal(lit(j),j<bars,id+' power');
  const version=colors.version;
  update({heading,enginePower},1/60,1);update({heading:90,enginePower:.9},1/60,0);
  assert.equal(colors.version,version);assert.deepEqual(colors.array.slice(0,start*3),staticColor);
 }
 results.push({id,cockpit:helm});
}
assert.throws(()=>buildMarineModel('missing vehicle'),/Unknown marine craft/);
console.log('PASS seven marine helms, sightlines, source deck profiles, heading, power and calibrated speed gauges\n'+JSON.stringify(results));
