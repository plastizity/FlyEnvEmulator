// The same kernel and protocol run on a real second JS thread. Compare the
// final cut with the native builder and test failures without a GL driver.
import assert from 'node:assert/strict';
import {Worker,isMainThread,parentPort} from 'node:worker_threads';
import * as T from '../vendor/three.module.min.js';
import {R,WORLD_SEED,terrainShowcaseSpawn} from '../terrain.js';
import {TerraDisplay} from '../terra-display.js';
import {TerrainChannel} from '../terra-channel.js';
import {install} from '../terra-worker.js';
import {buildGroup,seedFields,transfers,validateGroup} from '../terra-mesh.js';

if(!isMainThread){
 const scope={postMessage:(data,list)=>parentPort.postMessage(data,list)};
 parentPort.on('message',data=>scope.onmessage({data}));
 install(scope);
}else{
 const scene=new T.Scene(),sun=new T.Vector3(0,1,0),tex=new T.DataTexture(),b={value:tex};
 const make=()=>new TerraDisplay(scene,sun,{surface:{uSeaAtlas:b},regional:{uSeaRegions:b}});
 const ref=make(),display=make();
 const camera=new T.PerspectiveCamera(),site=terrainShowcaseSpawn('archipelago');
 const lon=-site.lon*Math.PI/180,lat=site.lat*Math.PI/180;
 const eye=new T.Vector3(Math.cos(lon)*Math.cos(lat),Math.sin(lat),Math.sin(lon)*Math.cos(lat)).multiplyScalar(R+3200);
 const a=Object.freeze(eye.toArray()),key=q=>[q.f,q.l,q.i,q.j].join('/');
 camera.position.copy(eye);camera.lookAt(0,0,0);
 const policy={mobile:false,nearRelief:1,relief:.56,service:1};
 function draw(t){
  t.setViewPolicy(camera,policy,80);
  t.prepareView(eye,eye,Object.freeze({frameId:t.frame+1,eye:a,origin:a,glEpoch:1}));
  assert(t.active.size>0);
  for(const q of t.active){
   assert.equal(q.mesh.parent,t.group);assert(q.g.attributes.position.array.byteLength>0);
   assert(!q.children||q.children.length===4);
  }
  assert.equal([...t.group.children].filter(m=>m.name.startsWith('terrain ')).length,t.active.size);
 }
 const parent=ref.roots[0],job={owner:1,id:1,parentGen:4,p:parent};
 let tick=0;
 function fake(){
  const port={messages:[],postMessage(x){this.messages.push(structuredClone(x))},terminate(){this.dead=true}};
  const channel=new TerrainChannel(()=>port,()=>tick);
  port.onmessage({data:{ready:true,seed:WORLD_SEED}});
  assert(channel.request(job));assert(!channel.request(job));
  return {channel,port,answer:data=>port.onmessage({data:{...port.messages[0],...data}})};
 }
 {
  const {channel:c,port,answer}=fake();c.cancel(job);
  assert(!c.request({...job,id:2}));answer({tiles:[]});assert.equal(c.take(job),false);
  assert(c.request({...job,id:2}));assert.equal(port.messages.length,2);
  assert.equal(c.snapshot().discarded,1);c.stop();assert(port.dead);
 }
 for(const patch of [{seed:WORLD_SEED^1},{generation:9},{tiles:[1,2,3,4]}]){
  const {channel:c,port,answer}=fake();answer(patch);
  assert.equal(c.take(job),false);assert(port.dead);assert.equal(c.state,'fallback');
 }
 {
  const {channel:c,port}=fake();assert.equal(c.take(job),null);tick+=13000;
  for(let i=0;i<12;i++)c.poll();
  assert.equal(c.take(job),false);assert.equal(c.reason,'build-timeout');assert(port.dead);
 }
 {
  const raw=buildGroup(seedFields(parent));
  const copy=structuredClone(raw,{transfer:transfers(raw)});
  assert.equal(raw[0].pos.byteLength,0);assert(parent.g.attributes.position.array.byteLength>0);
  assert(validateGroup(parent,copy));copy[0].pos=copy[0].pos.subarray(3);
  assert(!validateGroup(parent,copy));
 }
 const bad=make();bad.setExecutionMode('cooperative');bad.enableWorker(()=>{throw Error('unavailable')});
 for(let i=0;i<300&&!bad.getTerraStats().counters.commits;i++)draw(bad);
 assert(bad.getTerraStats().counters.commits>0);assert.equal(bad.getTerraStats().worker.state,'fallback');bad.dispose();
 let next,thread;
 const waiting=()=>new Promise((ok,fail)=>{
  const timeout=setTimeout(()=>fail(Error('worker timeout')),12000);
  next=()=>{clearTimeout(timeout);ok()};
 });
 display.setExecutionMode('cooperative',{sliceMs:8,maxSteps:420});
 const ready=waiting();
 display.enableWorker(()=>{
  thread=new Worker(new URL(import.meta.url));
  const p={postMessage:msg=>thread.postMessage(msg),terminate:()=>thread.terminate()};
  thread.on('message',data=>{p.onmessage?.({data});next?.()});
  thread.on('error',err=>{throw err});return p;
 });
 try{
  await ready;
  assert.equal(display.getTerraStats().worker.state,'ready');
  for(let i=0;i<1200;i++){draw(ref);if(!ref._pending)break;}
  assert.equal(ref.stats.pending,0);
  for(let i=0;i<1200;i++){
   draw(display);
   const state=display.getTerraStats();
   assert.equal(state.worker.state,'ready');assert.equal(state.counters.faults,0);
   if(!display._pending)break;
   if(state.phase==='WorkerPending')await waiting();
  }
  const final=display.getTerraStats();
  assert.equal(display.stats.pending,0);assert.equal(final.worker.used,final.counters.commits);
  assert(final.worker.used>5);assert.equal(final.worker.discarded,0);
  const expected=new Map([...ref.active].map(q=>[key(q),q]));
  let bytes=0;
  for(const q of display.active){
   const other=expected.get(key(q));assert(other);expected.delete(key(q));
   for(const a of ['index',...Object.keys(other.g.attributes)]){
    const arr=g=>a==='index'?g.index.array:g.attributes[a].array;
    assert.deepEqual(arr(q.g),arr(other.g));bytes+=arr(q.g).byteLength;
   }
   assert.deepEqual(q.heights,other.heights);
   assert.equal(q.geomError,other.geomError);
  }
  assert.equal(expected.size,0);
  camera.rotateY(.025);display.setViewPolicy(camera,policy);assert(!display._pending);
  camera.rotateY(.18);display.setViewPolicy(camera,policy);assert(display._pending);
  const before=display.lastFocus.clone();draw(display);assert(display.lastFocus.distanceTo(before)>.12);
  display.noteTerraContextLoss();assert.equal(display.getTerraStats().worker.state,'closed');
  assert.throws(()=>draw(display),/context lost/);
  console.log('Pass: worker and native surface match',WORLD_SEED,final.worker.used,display.stats.tiles,bytes);
 }finally{display.dispose();ref.dispose();tex.dispose();await thread.terminate();}
 assert.equal(scene.children.length,0);
}
