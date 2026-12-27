import assert from 'node:assert/strict';
import * as T from './vendor/three.module.min.js';
import {R,Terrain,elevation,landMask,mapColor,COAST_SPAWN} from './terrain.js';
import {Flight} from './flight.js';
import {Visuals} from './visuals.js';

const d = (lat,lon) => {
  const a=lat*Math.PI/180,b=lon*Math.PI/180;
  return new T.Vector3(Math.cos(a)*Math.cos(b),Math.sin(a),-Math.cos(a)*Math.sin(b));
};
const spawn=d(COAST_SPAWN.lat,COAST_SPAWN.lon);
assert.equal(R,6371000);
assert(Math.abs(spawn.length()-1)<1e-12);
let land=0, ocean=0, highest=0;
for(let i=0;i<36;i++)for(let j=0;j<72;j++){
  const u=d(-87.5+5*i,-180+5*j),h=elevation(u),c=mapColor(u);
  assert(Number.isFinite(h)&&h>=0&&h<10000);
  assert(c.length===3&&c.every(v=>Number.isFinite(v)&&v>=0&&v<=255));
  if(landMask(u)>0) land++; else {ocean++;assert.equal(h,0);}
  highest=Math.max(highest,h);
}
assert(land>200&&ocean>200&&highest>1500);
for (let lat of [-90,-60,0,60,90]){
  assert(Math.abs(elevation(d(lat,-180))-elevation(d(lat,180)))<1e-5);
}
const f=new Flight();
const noInput={pitch:0,roll:0,yaw:0,throttleUp:false,throttleDown:false,brake:false,boost:false,descend:false};
f.reset(spawn.clone(),COAST_SPAWN.heading,3500);
assert(f.pos.length()-R>3000&&f.pos.length()-R<7000);
assert(f.vel.length()>30);
let start=f.pos.clone();
for(let i=0;i<1200;i++)f.step(1/120,noInput,elevation);
assert(!f.crashed&&!f.stalled,'normal flight at coast should continue');
const initialMovement=f.pos.distanceTo(start);assert(initialMovement>100);
assert(Math.abs(f.q.length()-1)<1e-8);
const scene=new T.Scene(),camera=new T.PerspectiveCamera(65,16/9,.18,100000000);
const sunDir=new T.Vector3(1,.5,0).normalize();
const vis=new Visuals(scene,camera,sunDir,elevation);
for(const altitude of [100,3500,10000,50000,400000]){
  // Set independent camera/terrain states to cover endpoints; actual continuous assist tested separately.
  const u=d(0,30), height=elevation(u);
  f.pos.copy(u).multiplyScalar(R+height+altitude);
  f.vel.set(0,200,0);f.q.identity();
  for(const mode of [0,1,2]){
    vis.update(f,f.pos,.016,mode,{azimuth:.6,elevation:.38,distance:60});
    assert(camera.position.toArray().every(Number.isFinite));
    assert(camera.quaternion.toArray().every(Number.isFinite));
    assert(Math.abs(camera.quaternion.length()-1)<1e-6);
  }
}
console.log(JSON.stringify({R,land,ocean,highest,spawn:COAST_SPAWN,initialMovement,verifiedCameraModes:15},null,2));
