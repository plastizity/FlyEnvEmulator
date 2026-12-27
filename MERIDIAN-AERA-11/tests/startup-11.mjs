import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import * as T from '../vendor/three.module.min.js';
import {bakeCloudAtlas,beginCloudBake} from '../cloud-atlas.js';
import {CloudVolumes} from '../cloud-volumes.js';
import {TerraDisplay} from '../terra-display.js';
import {R,terrainShowcaseSpawn} from '../terrain.js';

const bytes=4587520;
const original='06965e505efff93e88748e0a98bac8b3a676620b6e3525c94ebade7775b8266f';
const hash=a=>createHash('sha256').update(a).digest('hex');
const payload=bakeCloudAtlas();
assert.equal(payload.data.byteLength,bytes);
assert.equal(hash(payload.data),original,'preflight changed density, normals or skylight');
let worker;
class MockWorker{
 constructor(url,options){
  assert(url.endsWith('/cloud-atlas.js')&&options.type==='module');
  worker=this;this.terminations=0;
 }
 terminate(){this.terminations++;}
}
assert.equal(beginCloudBake(null),null);
assert.equal(beginCloudBake(class {constructor(){throw Error('worker blocked')}}),null);
const sun=new T.Vector3(1,1,0).normalize(),scene=new T.Scene(),tile=new T.DataTexture();
const create=atlasWork=>new CloudVolumes(scene,sun,null,{atlasWork,cloudTile:tile,billows:tile});
const job=beginCloudBake(MockWorker),volume=create(job);
assert.equal(volume.stats.atlasSource,'pending');
assert.equal(volume.atlas.image.data,null);
const texture=volume.group.children[0].material.uniforms.uTrilinear.value;
worker.onmessage({data:payload});
await volume.ready;
assert.equal(volume.stats.atlasSource,'worker');
assert.equal(volume.atlas.image.data,payload.data);
assert.equal(volume.trilinear,texture);
assert.equal(texture.image.data.length,bytes);
job.dispose();assert.equal(worker.terminations,1);
const bad=beginCloudBake(MockWorker),fallback=create(bad);
worker.onmessage({data:{data:new Uint8Array(1)}});
await fallback.ready;
assert.equal(worker.terminations,1);
assert.equal(fallback.stats.atlasSource,'fallback');
assert.equal(hash(fallback.atlas.image.data),original);
assert.deepEqual(texture.image.data,fallback.trilinear.image.data);
const failed=beginCloudBake(MockWorker);
worker.onerror({preventDefault(){}});
assert.equal(await failed.ready,null);
const cancelled=beginCloudBake(MockWorker),aborted=create(cancelled);
aborted.dispose();cancelled.dispose();await aborted.ready;
assert.equal(aborted.atlas.image.data,null);
assert.equal(worker.terminations,1);
volume.dispose();fallback.dispose();

const binding={value:tile};
const t=new TerraDisplay(scene,sun,{surface:{uSeaAtlas:binding},regional:{uSeaRegions:binding}});
const s=terrainShowcaseSpawn('redwood'),lat=s.lat*Math.PI/180,lon=s.lon*Math.PI/180;
const eye=new T.Vector3(Math.cos(lat)*Math.cos(lon),Math.sin(lat),-Math.cos(lat)*Math.sin(lon)).multiplyScalar(R+s.altitudeMSL);
const forward=new T.Vector3(eye.z,0,-eye.x).normalize();
t.setExecutionMode('cooperative',{sliceMs:4,maxGroups:2});
for(let i=0;i<120&&t.primeDeparture(eye,forward);i++);
assert.equal(t.frame,0);assert.equal(t.active.size,0);
assert.equal(t.group.children.filter(m=>m.name.startsWith('terrain ')).length,0);
assert(t.cacheTiles>6&&t.cacheTiles<=154);
assert(t.getTerraStats().counters.commits>0);
const z=Object.freeze(eye.toArray());
t.prepareView(eye,eye,Object.freeze({frameId:1,glEpoch:1,eye:z,origin:z}));
assert(t.active.size>0);
assert.equal(t.primeDeparture(eye,forward),false);
assert.equal(t.getTerraStats().counters.faults,0);
t.dispose();tile.dispose();
console.log('PASS cloud atlas identity, worker ready, failure and release, preflight terrain isolation');
