import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import * as T from '../vendor/three.module.min.js';
import {bakeCloudAtlas,beginCloudBake} from '../cloud-atlas.js';
import {CloudVolumes} from '../cloud-volumes.js';
import {bakeCloudFields} from '../cloud-fields.js';
import {GlobalCloudDisplay,beginCloudFields} from '../global-cloud-display.js';
import {WeatherPresentation,isCloudWeatherBinding} from '../weather-presentation.js';
import {WeatherSystem} from '../weather.js';
import {HydrosphereDisplay,makeOceanWaveUniforms} from '../hydrosphere-display.js';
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
  assert.equal(options.type,'module');
  const fields=options.name==='meridian-cloud-fields';
  assert(fields||options.name==='meridian-volume-atlas');
  assert(url.endsWith(fields?'/cloud-fields.js':'/cloud-atlas.js'));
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

// Compare the actual shipping compressed data with an independent fresh bake.
const html=readFileSync(new URL('../Planet-Flight-Offline.html',import.meta.url),'utf8');
const encoded=html.match(/<script id="cloud-atlas" type="application\/octet-stream">([^<]+)<\/script>/)?.[1];
assert(encoded,'Build the release with Node.js available');
const baked=beginCloudBake(null,encoded),decoded=await baked.ready;
assert.equal(decoded.source,'embedded');
assert.equal(hash(decoded.data),original);
assert.deepEqual(decoded.shapes,payload.shapes);
baked.dispose();
const previous=worker;
const broken=beginCloudBake(MockWorker,'truncated');
await new Promise(resolve=>setImmediate(resolve));
assert.notEqual(worker,previous);
worker.onmessage({data:payload});
assert.equal(await broken.ready,payload);
broken.dispose();
assert.equal(worker.terminations,1);

// The weather owner captures tile storage and version before pixels arrive.
const fields=bakeCloudFields(),weather=new WeatherSystem(893);
assert.equal(hash(fields.tile),'801b752ebf5f4ef8bc76aaad4b1bf2cb36317d15e93662c127374ab238ce1bd9');
assert.equal(hash(fields.detail),'16d302d2329926c4a4d328af321cd12b57fbe08d83f585296f4922b1c7ad0dc6');
assert.equal(hash(fields.billows),'116578b85d6ba00aff3596a4deb1360829410bf035aec5d47f05651671eb99e3');
assert.equal(beginCloudFields(null),null);
const fieldWork=beginCloudFields(MockWorker),clouds=new GlobalCloudDisplay(fieldWork);
const bindings=clouds.attach(scene,sun,{value:new T.Vector3(0,1,0)});
const wx=new WeatherPresentation(scene,weather);
assert(wx.bindCloudMaterial(bindings));
assert(isCloudWeatherBinding(bindings,weather));
worker.onmessage({data:fields});
await clouds.ready;
assert.equal(worker.terminations,1);
assert(isCloudWeatherBinding(bindings,weather));
assert.deepEqual(clouds.texture.image.data,fields.tile);
assert.equal(clouds.billows.image.data,fields.billows);
assert.equal(bindings.root.uniforms.uCloudShape.value.image.data,fields.detail);
wx.dispose();clouds.dispose();fieldWork.dispose();
const invalid=beginCloudFields(MockWorker),local=new GlobalCloudDisplay(invalid);
worker.onmessage({data:{...fields,tile:new Uint8Array(4)}});
await local.ready;
assert.deepEqual(local.texture.image.data,fields.tile);
assert.deepEqual(local.billows.image.data,fields.billows);
local.dispose();invalid.dispose();
const stale=beginCloudFields(MockWorker),disposed=new GlobalCloudDisplay(stale);
disposed.dispose();stale.dispose();await disposed.ready;
assert.equal(worker.terminations,1);

// Preflight must not advance or latch the flight/boat surface state.
const water=new HydrosphereDisplay(),surface=new TerraDisplay(scene,sun,water.uniforms);
water.attach(surface.material);
const dry=surface.material.fragmentShader,low=new T.Vector3(R+250,0,0),high=new T.Vector3(R+900,0,0);
const terrainSource=()=>surface.material.fragmentShader;
assert.equal(water.primeSurface(high,null,terrainSource),dry);
const wet=water.primeSurface(low,null,terrainSource);
assert(wet.includes('uniform float uWGerstner')&&wet!==dry);
assert.equal(terrainSource(),dry);
const hull={...makeOceanWaveUniforms(),uHullPosition:{value:new T.Vector4()}};
assert.throws(()=>water.primeSurface(low,hull,()=>{
 assert.equal(surface.material.uniforms.uHullPosition,hull.uHullPosition);
 throw Error('link probe');
}),/link probe/);
assert.equal(terrainSource(),dry);assert(!surface.material.uniforms.uHullPosition);
water.dispose();surface.dispose();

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
