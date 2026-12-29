// Verify actual mesh topology, every sampled sight ray, and the displacement
// error seen by a small boat crossing an energetic swell.
import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.min.js';
import {R,landMask} from '../terrain.js';
import {WeatherSystem} from '../weather.js';
import {findSeaFront} from '../ocean-floor.js';
import {vesselGrid,VesselSurface} from '../vessel-surface.js';
import {createOceanWaveFrame,writeOceanWaveFrame,evaluateOceanFrame,sampleSeaEnvironment} from '../ocean-waves.js';
const tau=2*Math.PI,weather=new WeatherSystem(35),v=()=>new T.Vector3();
const {unit:up}=findSeaFront(weather,0,true),origin=up.clone().multiplyScalar(R);
const ex=v().set(up.z,0,-up.x).normalize(),ez=v().crossVectors(ex,up).normalize();
const env=sampleSeaEnvironment(weather,true,origin,0),frame=createOceanWaveFrame();
const group=new T.Group(),uniforms={},mat={uniforms};
const patch=new VesselSurface(group,mat),eye=origin.clone().addScaledVector(up,5);
assert.equal(patch.update(eye,origin,ex,null,false),0);
assert.equal(group.children.length,0);
assert.equal(patch.samples,0);
uniforms.uWaterGrid={value:new T.Vector4()};uniforms.uWaterShelf={value:new T.Vector4()};
uniforms.uWAxisX={value:ex};uniforms.uWAxisZ={value:ez};
for(const low of [false,true]){
 const grid=vesselGrid(low),{sectors,per,span,rings}=grid.userData,indices=grid.index.array,p=grid.attributes.position;
 assert.equal(p.count,1+rings*sectors);
 assert.equal(span,per*sectors);
 assert.equal(indices.length,2*span);
 assert.deepEqual(indices.subarray(0,span),indices.subarray(span));
 const errors=[],edges=new Map(),q={};
 const height=(x,z)=>evaluateOceanFrame(frame,x,z,q).height;
 const t=low?3.75:1.95;
 writeOceanWaveFrame(up,t,ex,ez,frame,env);
 const samples=Array.from({length:p.count},(_,i)=>height(p.getX(i),p.getZ(i)));
 for(let i=0;i<span;i+=3){
  const a=indices[i],b=indices[i+1],c=indices[i+2];
  const x=p.getX(a),z=p.getZ(a),u=p.getX(b),w=p.getZ(b),r=p.getX(c),s=p.getZ(c);
  assert((w-z)*(r-x)-(u-x)*(s-z)>0,'degenerate or reversed sea face');
  for(const [j,k] of [[a,b],[b,c],[c,a]]){
   const edge=Math.min(j,k)*p.count+Math.max(j,k);
   edges.set(edge,(edges.get(edge)||0)+1);
  }
  const X=(x+u+r)/3,Z=(z+w+s)/3;
  if(X*X+Z*Z<24*24)errors.push(Math.abs((samples[a]+samples[b]+samples[c])/3-height(X,Z)));
 }
 let rim=0;
 for(const [key,n] of edges){
  if(n===2)continue;
  assert.equal(n,1);rim++;
  assert.equal(Math.floor(key/p.count)%rings,0);assert.equal((key%p.count)%rings,0);
 }
 assert.equal(rim,sectors);
 errors.sort((a,b)=>a-b);
 const p95=errors[Math.floor(errors.length*.95)];
 assert(p95<(low?.035:.016)&&errors.at(-1)<(low?.10:.055));
 let rays=0,tri=0,views=0,diagonal=0;
 const fwd=v(),across=v(),above=v(),ray=v();
 for(const fov of [38,65,88])for(const aspect of [.5,16/9,2.35])for(let j=0;j<31;j++){
  const yaw=(j-15)*.21,pitch=.9*Math.sin(j*7.2),roll=2.1*j;
  fwd.copy(ex).multiplyScalar(Math.cos(yaw)).addScaledVector(ez,Math.sin(yaw)).multiplyScalar(Math.cos(pitch)).addScaledVector(up,Math.sin(pitch));
  across.crossVectors(fwd,up).normalize().applyAxisAngle(fwd,roll);
  above.crossVectors(across,fwd);
  const projection=new T.PerspectiveCamera(fov,aspect,.1,1e4).projectionMatrix.toArray();
  const circular=patch.update(eye,origin,fwd,{projection},low);
  const drawn=patch.update(eye,origin,fwd,{projection,right:across.toArray(),up:above.toArray()},low);
  assert(drawn<=circular);
  diagonal+=circular;
  assert(drawn>0&&drawn<=span/3);tri+=drawn;views++;
  const range=patch.mesh.geometry.drawRange,first=range.start/per,count=range.count/per;
  for(let y=-1;y<=1;y+=.25)for(let x=-1;x<=1;x+=.25){
   ray.copy(fwd).addScaledVector(across,x/projection[0]).addScaledVector(above,y/projection[5]);
   const angle=Math.atan2(ray.dot(ez),ray.dot(ex)),index=(Math.floor(sectors*angle/tau)+sectors)%sectors;
   assert((index+sectors-first)%sectors<count,'visible sector culled');rays++;
  }
 }
 assert(tri/views<span/3*.78);
 assert(tri<.95*diagonal,'frustum corners should improve on the diagonal bound');
 assert.equal(group.children.length,1);
 console.log('wave mesh',{low,rays,p95mm:+(p95*1000).toFixed(2),maximumMM:+(errors.at(-1)*1000).toFixed(2),diagonal:Math.round(diagonal/views),meanTri:Math.round(tri/views)});
 grid.dispose();
}
const surveys=patch.samples;
patch.update(eye.clone().addScaledVector(ex,5),origin,ex,null,false);
assert.equal(surveys,patch.samples);
assert.equal(patch.update(eye.clone().addScaledVector(up,200),origin,ex,null,false),0);
assert.equal(uniforms.uWaterGrid.value.w,0);assert(!patch.mesh.visible);
const dry=v();
for(let j=0;j<420;j++){
 dry.set(Math.cos(1.53*j),Math.sin(.9*j),Math.sin(1.53*j)).normalize();
 if(landMask(dry)>.01)break;
}
assert(landMask(dry)>0);
dry.multiplyScalar(R);
assert.equal(patch.update(dry,dry,ex,null,false),0);assert.equal(uniforms.uWaterGrid.value.w,0);
delete uniforms.uWaterGrid;
assert.equal(patch.update(eye,origin,ex,null,false),0);
assert(!patch.mesh.visible);
patch.dispose();patch.dispose();assert(!group.children.length);
console.log('PASS vessel surface, sky/dry/flight fallback and sector continuity');
