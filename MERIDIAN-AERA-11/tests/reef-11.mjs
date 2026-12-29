// Row, triangle and shader-space continuity on the real underwater patch.
import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.min.js';
import {R,WORLD_SEED} from '../terrain.js';
import {MarineDisplay} from '../marine-environment.js';
import {REEF_SHADOW_SPAN} from '../reef-display.js';
import {findReefDive,findOceanSpawn,oceanDepth,sampleOceanFloor} from '../ocean-floor.js';

const {unit:home,heading}=findReefDive();
assert(oceanDepth(findOceanSpawn())>45);
assert(oceanDepth(home)>16&&oceanDepth(home)<23);
assert.equal(findReefDive().heading,heading);
const east=new T.Vector3(home.z,0,-home.x).normalize();
const south=east.clone().cross(home).normalize();
const scene=new T.Scene(),water={setVesselDisplay(){},clearVesselDisplay(){}};
const env=new MarineDisplay(scene,water,home);
const state={profile:{id:'sub'},pos:home.clone().multiplyScalar(R-12),vel:new T.Vector3(),q:new T.Quaternion()};
const reef=env.reef;
let frameId=0;
function move(x,z,quality='standard'){
 const eye=state.pos.clone().addScaledVector(east,x).addScaledVector(south,z);
 const receipt=env.prepareMedium(state,state.pos,eye,0);
 const view={frameId:++frameId,eye:eye.toArray(),origin:state.pos.toArray()};
 const renderRequest={view,frameId,underwater:true};
 assert(receipt.underwater);
 env.present({view,frameId,renderRequest,underwater:true,quality},receipt,state.pos,eye);
 assert.equal(env.stats.visibleReef,env.stats.reefInstances);
 return env.stats.reefInstances;
}
assert.deepEqual(Object.keys(reef.batches),[]);
assert.equal(reef.rubble.value,null);
assert.equal(reef.relief.value,null);
const initial=move(0,0),step=env.stats.seabedStep;
const p=env.bottom.geometry.attributes.position,n=Math.sqrt(p.count),centre=(n-1)/2;
const map=reef.rubble.value,relief=reef.relief.value;
assert(relief.isDataTexture&&relief.generateMipmaps&&relief.image.data.byteLength===128*128*4);
for(const {mesh} of Object.values(reef.batches))assert.equal(mesh.material.uniforms.uRelief.value,relief);
assert(map.isDataTexture&&map.generateMipmaps);
assert.equal(map.image.data.byteLength,256*256*4);
for(const mesh of [env.bottom,...Object.values(reef.batches).map(b=>b.mesh)])
 assert.equal(mesh.material.uniforms.uRubble.value,map);
const {skyAccess:sky,bedHorizon}=env.bottom.geometry.attributes;
assert(bedHorizon.normalized&&bedHorizon.array.some(Boolean));
const originalSky=sky.array.slice();
assert(originalSky.every(v=>v>=.49&&v<=1));
assert(originalSky.some(v=>v<.8)&&originalSky.some(v=>v===1));
function record(){
 const map=new Map();
 for(const [kind,b] of Object.entries(reef.batches)){
  const g=b.mesh.geometry,a=b.rows;
  assert(b.count*10<=a.length&&b.count===g.instanceCount);
  assert(g.attributes.position.array.every(Number.isFinite));
  assert(g.attributes.normal.array.every(Number.isFinite));
  for(let i=0;i<b.count*10;i+=10){
   const ix=a[i]/step+centre,iz=a[i+2]/step+centre;
   const k=Math.floor(ix)+n*Math.floor(iz);
   const u=ix%1,v=iz%1;
   const h=u+v<1?p.getY(k)*(1-u-v)+p.getY(k+1)*u+p.getY(k+n)*v:
     p.getY(k+1+n)*(u+v-1)+p.getY(k+n)*(1-u)+p.getY(k+1)*(1-v);
   assert(Math.abs(h-a[i+1])<.00003,'disconnected '+kind);
   assert(a[i+4]>=.6399&&Math.abs(Math.hypot(a[i+3],a[i+4],a[i+5])-1)<1e-6);
   const x=a[i]+env._gx,z=a[i+2]+env._gz;
   const key=Math.floor(x/step)+'/'+Math.floor(z/step);
   const h0=(i/10)*4,horizon=b.horizon.slice(h0,h0+4);
   assert.deepEqual(g.attributes.bedHorizon.array.subarray(h0,h0+4),horizon);
   for(let j=0;j<4;j++){
    const slope=i=>bedHorizon.array[4*i+j];
    const s=u+v<1?slope(k)*(1-u-v)+slope(k+1)*u+slope(k+n)*v:
      slope(k+1+n)*(u+v-1)+slope(k+n)*(1-u)+slope(k+1)*(1-v);
    assert(Math.abs(s-horizon[j])<.501,'detached horizon');
   }
   assert(!map.has(key),'reused root cell');
   map.set(key,{kind,x,z,y:a[i+1],traits:[...a.subarray(i+3,i+10),...horizon],radius:a[i+9]});
  }
 }
 assert.equal(map.size,env.stats.reefInstances);
 return map;
}
const start=record(),shade=reef.shadow.image.data.slice();
assert.equal(Object.keys(reef.batches).length,6);
assert(Object.values(reef.counts).every(n=>n>0));
assert(initial>150&&initial<1600);
assert(shade.some(v=>v>0));
const versions=()=>[env.stats.seabedRebuilds,sky.version,bedHorizon.version,map.version,relief.version,
 reef.shadow.version,...Object.values(reef.batches).flatMap(b=>[b.buffer.version,b.mesh.geometry.attributes.bedHorizon.version])];
const paused=versions();move(0,0);move(5,6);assert.deepEqual(versions(),paused);
// Check the two pod lenses against their model coordinates. Rotate off
// the tangent and rebase the view, then look under a non-diving vessel.
const {uLamp,uAim,uLampArm,uVessel,uObserver,uLampPath,uLampLength2,uDay}=env.bottom.material.uniforms;
state.q.setFromEuler(new T.Euler(.31,.57,-.43));
for(const x of [0,15]){
 move(x,0);
 for(const side of [-1,1]){
  const actual=uLamp.value.clone().addScaledVector(uLampArm.value,side).sub(uVessel.value)
    .applyQuaternion(env.world.quaternion);
  const expected=new T.Vector3(1.201*side,-.456,-2.27).applyQuaternion(state.q);
  assert(actual.distanceTo(expected)<1e-9);
  const axis=uAim.value,origin=uLamp.value.clone().sub(uObserver.value).addScaledVector(uLampArm.value,side);
  const projected=origin.addScaledVector(axis,-.76*origin.dot(axis));
  const base=new T.Vector3().copy(uLampPath.value).addScaledVector(uLampArm.value,side);
  assert(base.distanceTo(projected)<1e-9);
  for(const [k,d] of [[0,.35],[2,1.30]]){
   const centre=projected.clone().addScaledVector(axis,d);
   const len2=uLampLength2.value.getComponent(k+(side>0?1:0));
   assert(Math.abs(len2-centre.lengthSq())<1e-9);
   // The packed chord length equals the original point-to-ray distance.
   for(let i=0;i<25;i++){
    const dir=new T.Vector3(Math.sin(i),.2+.13*i,Math.cos(i)).normalize();
    const t=dir.dot(centre);
    const miss=centre.clone().addScaledVector(dir,-t);
    assert(Math.abs(miss.lengthSq()-(len2-t*t))<1e-9);
   }
  }
  assert(Math.abs(uLampPath.value.w-(1-.49*uDay.value))<1e-10);
 }
 assert(Math.abs(uAim.value.dot(uLampArm.value))<1e-9);
 assert(Math.abs(uAim.value.length()-1)<1e-9);
}
state.profile.id='yacht';move(0,0);assert.equal(uLampArm.value.length(),0);assert.equal(uLampPath.value.w,0);
state.profile.id='sub';state.q.identity();move(0,0);
// At a corner the eye may be 7.5 m from BOTH axes. Every nonzero root
// on either side of the transition must occur in both patches.
let checked=0;
function checkOverlap(a,b,x,z){
 for(const [key,r] of a){
  if(Math.hypot(x-r.x,z-r.z)>=r.radius)continue;
  const other=b.get(key);
  assert(other&&r.kind===other.kind,'drawn colony lost at '+key);
  assert(Math.abs(r.x-other.x)+Math.abs(r.z-other.z)<.00001);
  assert.equal(r.y,other.y);assert.deepEqual(r.traits,other.traits);
  checked++;
 }
}
// On a patch boundary every contact texel that can reach the eye must
// survive exactly. Include the bilinear footprint and diagonal snaps.
let shadowChecks=0;
function checkShadow(before,x,z){
 const {width:n,data}=reef.shadow.image,k=n/REEF_SHADOW_SPAN;
 const dx=x*k,dz=z*k;
 assert(Number.isInteger(dx)&&Number.isInteger(dz));
 // Include the offset tap along the refracted sun (up to 1 m).
 const reach=(28*k+Math.SQRT2)**2;
 for(let j=0;j<n;j++)for(let i=0;i<n;i++){
  if((i+.5-n*.5+dx*.5)**2+(j+.5-n*.5+dz*.5)**2>reach)continue;
  assert(i+dx>=0&&i+dx<n&&j+dz>=0&&j+dz<n);
  assert.equal(data[i+j*n],before[i+dx+(j+dz)*n],'contact changed on grid snap');
  shadowChecks++;
 }
}
// Include the newly exposed strips and the corners beyond the common
// disc. A second rebuild at the same centre forces a full rasterization.
function checkRestamp(low=false){
 assert(reef.reuse);
 const before=reef.shadow.image.data.slice(),roots=record();
 assert.equal(reef.rebuild(env.bottom.geometry,env._gx,env._gz,WORLD_SEED,low),env.stats.reefInstances);
 assert(!reef.reuse);
 assert.deepEqual(reef.shadow.image.data,before,'shift and full contact map disagree');
 reef.show(null);
 assert.deepEqual(record(),roots,'shift and full colony scatter disagree');
}
for(const [x,z] of [[15,0],[15,15],[0,-15],[-15,-15],[-15,0]]){
 move(x,z);const shifted=record();checkShadow(shade,x,z);
 if(x===15)checkRestamp();
 // A translated bed must give the same occlusion at an overlapping point.
 for(let i=12;i<n-12;i+=6)for(let j=12;j<n-12;j+=6)
  assert.equal(sky.getX(i+j*n),originalSky[i+x/step+(j+z/step)*n]);
 checkOverlap(start,shifted,x*.5,z*.5);checkOverlap(shifted,start,x*.5,z*.5);
}
assert(checked>800);
move(0,0);assert.deepEqual(record(),start);assert.deepEqual(reef.shadow.image.data,shade);
assert.deepEqual(sky.array,originalSky);
assert.equal(reef.rubble.value,map);
const low=move(0,0,'low');assert(low<initial*.68&&low>0);
for(const [key,r] of record()){
 const prev=start.get(key);
 assert(prev&&prev.kind===r.kind&&prev.y===r.y&&r.radius<prev.radius);
}
const lowShade=reef.shadow.image.data.slice();
move(-15,15,'low');checkShadow(lowShade,-15,15);checkRestamp(true);
assert(shadowChecks>300000);
move(0,0);assert.deepEqual(record(),start);
const habitat={};
for(let i=0;i<2000;i++){
 const y=(i+.5)/1000-1,r=Math.sqrt(1-y*y),a=i*2.399963;
 const u=new T.Vector3(r*Math.cos(a),y,r*Math.sin(a)),d=sampleOceanFloor(u,habitat);
 assert.equal(d,oceanDepth(u));
 assert(habitat.rock>=0&&habitat.rock<=1&&habitat.reef>=0&&habitat.reef<=habitat.rock);
 if(d>=69||d<=3||Math.abs(y)>=.75)assert.equal(habitat.reef,0);
}
// A long, barely submerged orbit is permitted. It cannot keep rebasing
// onto the vessel every frame when the eye is beyond the patch threshold.
const remote=state.pos.clone().addScaledVector(south,-10100);
const eye=remote.clone().setLength(R-4);
if(oceanDepth(eye.clone().normalize())>0){
 const present=()=>{
  const receipt=env.prepareMedium(state,state.pos,eye,0);
  const view={frameId:++frameId,eye:eye.toArray(),origin:state.pos.toArray()};
  const renderRequest={view,frameId,underwater:true};
  env.present({frameId,view,renderRequest,underwater:true},receipt,state.pos,eye);
 };
 present();const samples=env.stats.geometryHeightSamples;present();
 assert.equal(env.stats.geometryHeightSamples,samples);
}
let disposed=0;
for(const b of Object.values(reef.batches)){
 for(const o of [b.mesh.geometry,b.mesh.material])o.addEventListener('dispose',()=>disposed++);
}
reef.shadow.addEventListener('dispose',()=>disposed++);
map.addEventListener('dispose',()=>disposed++);
relief.addEventListener('dispose',()=>disposed++);
env.dispose();env.dispose();assert.equal(disposed,15);assert.equal(scene.children.length,0);
console.log('PASS reef roots, patch margin, shading, pause, habitat and disposal',{initial,low,checked,shadowChecks});
