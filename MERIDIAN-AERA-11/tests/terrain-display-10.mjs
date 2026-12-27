// Compare the actual AERA display scheduler with the synchronous builder
// shipped in the same release, including exact vertex and index data.
import * as T from '../vendor/three.module.min.js';
import {TerraDisplay} from '../terra-display.js';
import {R,terrainShowcaseSpawn} from '../terrain.js';
import assert from 'node:assert/strict';
const site=terrainShowcaseSpawn('archipelago'),lon=-site.lon*Math.PI/180,lat=site.lat*Math.PI/180;
const eye=new T.Vector3(Math.cos(lon)*Math.cos(lat),Math.sin(lat),Math.sin(lon)*Math.cos(lat)).multiplyScalar(R+3200);
const z=Object.freeze(eye.toArray()),cam=new T.PerspectiveCamera();
cam.position.copy(eye);cam.lookAt(0,0,0);
const water=new T.DataTexture(),b={value:water},scene=new T.Scene(),sun=new T.Vector3(1,1,-.2).normalize();
const make=()=>new TerraDisplay(scene,sun,{surface:{uSeaAtlas:b},regional:{uSeaRegions:b}});
const reference=make(),cooperative=make();
const tag=q=>[q.f,q.l,q.i,q.j].join('/');
function verify(t){
 const children=t.group.children.filter(m=>m.name.startsWith('terrain '));
 assert(t.active.size>0&&children.length===t.active.size);
 for(const q of t.active){
  assert.equal(q.mesh.parent,t.group);
  assert(!q.children||q.children.length===4);
 }
}
function settle(t,defer){
 let frameId=0;
 for(;frameId<1600;++frameId){
  const limit=defer&&frameId<64?.62:1;
  t.setViewPolicy(cam,{mobile:false,relief:.56,nearRelief:1,service:limit},75);
  assert.equal(t.nearDetail,1);assert.equal(t.service,limit);
  t.prepareView(eye,eye,Object.freeze({frameId:frameId+1,eye:z,origin:z,glEpoch:1}));
  verify(t);if(!t.stats.pending&&!t._pending)break;
 }
 assert(frameId<1600,'streaming did not converge');
 return new Map([...t.active].map(q=>[tag(q),q.g]));
}
cooperative.setExecutionMode('cooperative',{sliceMs:8,maxGroups:2});
const expected=settle(reference,false),actual=settle(cooperative,true);
const counters=cooperative.getTerraStats().counters;
assert.equal(counters.faults,0);assert(counters.commits>0);
assert.deepEqual([...actual.keys()].sort(),[...expected.keys()].sort());
let bytes=0;
for(const [id,mesh] of actual){
 const base=expected.get(id);
 assert.deepEqual(Object.keys(mesh.attributes),Object.keys(base.attributes));
 for(const key of ['index',...Object.keys(base.attributes)]){
  const a=(key==='index'?mesh.index:mesh.attributes[key]).array;
  const b=(key==='index'?base.index:base.attributes[key]).array;
  assert.deepEqual(a,b);bytes+=a.byteLength;
 }
}
console.log('Pass: cooperative and synchronous display agree',actual.size,bytes,counters.commits);
assert.throws(()=>cooperative.prepareView(eye,eye,Object.freeze({frameId:1,eye:z,origin:z,glEpoch:1})),/Stale/);
cooperative.dispose();reference.dispose();water.dispose();assert.equal(scene.children.length,0);
