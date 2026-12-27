// Check live upload ranges and submission subsets without requiring WebGL.
import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.min.js';
import {R} from '../terrain.js';import {Airflow} from '../airflow.js';import {RadiationDisplay} from '../radiation-display.js';import {GlobalCloudDisplay} from '../global-cloud-display.js';import {SeaWake} from '../sea-wake.js';
const scene=new T.Scene(),camera=new T.PerspectiveCamera(),radiation=new RadiationDisplay(scene,new T.Vector3(1,0,0)),globalCloud=new GlobalCloudDisplay();radiation.attachSky(globalCloud.texture);globalCloud.attach(scene,radiation.displaySun,radiation.moonUniform);
assert(!radiation.sky.material.transparent&&radiation.sky.material.depthTest&&!radiation.sky.material.depthWrite&&radiation.sky.renderOrder>0&&radiation.sky.material.depthFunc===T.EqualDepth);
const l=new Airflow(scene),w=new SeaWake(scene,()=>0,()=>-1);
let f={pos:new T.Vector3(),vel:new T.Vector3(),q:new T.Quaternion(),density:1.11,time:0,profile:{span:18}};
for(let i=0;i<=120;i++){const a=105*(f.time=i/60)/R;f.pos.set((R+4)*Math.cos(a),0,-(R+4)*Math.sin(a));f.vel.set(-105*Math.sin(a),0,-105*Math.cos(a));w.update(f,f.pos,1/60,0,true);l.update(f,f.pos,1/60,0,true);}
assert.equal(w.stats.waves,28);assert.equal(w.stats.spray,60);let total=0;
for(const [a,n] of [[w._cent,28],[w._lat,28],[w._dir,28],[w._scale,28],[w._mp,60],[w._ma,60],[w._ms,60]]){
 assert.deepEqual(a.updateRanges,[{start:0,count:n*a.itemSize}]);total+=4*a.updateRanges[0].count;
}
assert.equal(total,2656);
for(const m of [0,1,2]){
 l.update(f,f.pos,1/60,m,true);const g=l.mesh.geometry,{start,count}=g.drawRange,k=g.attributes.aType;
 assert.equal(count,(m===1?2:8)*28*6);for(const ix of g.index.array.subarray(start,start+count))assert.equal(k.getX(ix)>1.5,m===1);
}
console.log('PASS: equal-depth opaque-last sky; identical retained airflow strips with 448 exterior/112 cockpit triangles; wake fixture 2,656 bytes per steady update instead of 17,024 full-pool bytes.');
w.dispose();l.dispose();radiation.dispose();globalCloud.dispose();
