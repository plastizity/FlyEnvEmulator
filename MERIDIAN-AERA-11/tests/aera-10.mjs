// Validate the display plan with real Three objects. No WebGL driver needed.
import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.min.js';
import {RenderBudget,displayLayout} from '../render-budget.js';
import {FlightLayers} from '../flight-layers.js';
import {VehicleLOD} from '../vehicle-lod.js';
import {createVehicleAsset} from '../vehicle-assets.js';

const budget=new RenderBudget();
budget.configure(1366,768,1,false);
const drive=(n,ms,work)=>{for(let i=0;i<n;i++){budget.notePreparation(work);budget.sample(ms);}};
const level=budget.level;
drive(25,30,7); drive(1,180,7);drive(23,30,7);
assert.equal(budget.level,level,'one transition must not change scene quality');
drive(90,43,40);
assert.equal(budget.level,level,'CPU-bound frames cannot be fixed with fewer pixels');
assert(budget.profile.service<1);
drive(240,44,8);
assert.equal(budget.level,7);
assert.equal(budget.profile.nearRelief,1);
assert.equal(budget.profile.service,1);
drive(500,19,7);assert(budget.level<7);
budget.select('high');const fixed=budget.profile;
for(let i=0;i<300;i++)budget.sample(60,false);
assert.equal(fixed,budget.profile);
budget.select('auto');
const scene=new T.Scene(),camera=new T.PerspectiveCamera(55,1366/768,.1,1e8);
const plane=createVehicleAsset('f35').model.plane;
const lod=new VehicleLOD(plane);
camera.position.z=42;
const env=[new T.Group(),new T.Mesh(),new T.Group(),new T.Group()];
const off=new T.Group(),light=new T.AmbientLight();off.visible=false;env[3].visible=false;
scene.add(...env,plane,light,off);
const layers=new FlightLayers(scene,...env);
const base=lod.stats.baseTriangles,observations=[];
for(const scale of [1,.86,.72,.6,.55,.6,.72,.86,1]){
 const l=displayLayout(1366,768,scale,budget.profile,true);
 assert.equal(l.output,1);
 assert.equal(l.modelPixels,768);
 layers.resize(l);
 assert.equal(lod.update(camera,l.modelPixels),'high');
 assert.equal(lod.stats.triangles,base);
 assert.equal(layers.snapshot().environmentHeight,Math.floor(768*scale));
 assert.equal(layers.target.scissor.z,l.width);
 observations.push([l.height,Math.round(lod.stats.projectedPx),lod.stats.triangles]);
}
assert.equal(layers.resizes,1);
assert.equal(displayLayout(1366,768,.55,budget.profile,false).output,.55);
camera.position.z=320;
assert.equal(lod.update(camera,768),'low','distant subjects still use geometry LOD');
camera.position.z=42;assert.equal(lod.update(camera,768),'high');
budget.configure(844,390,3,true);
for(const ratio of [.72,.88,1,1.17]){
 const l=displayLayout(844,390,ratio,budget.profile,true);
 assert.equal(l.modelPixels,390);assert(l.output>=ratio);
}
const before=scene.children.map(o=>o.visible);
for (const failure of [0,1,2,3]){
 let rt=null,calls=0,lost=false;
 const dev={info:{autoReset:true},getRenderTarget:()=>rt,setRenderTarget:q=>{assert(!lost);rt=q},
   render(s,c){
    assert.equal(s,scene);assert.equal(c,camera);
    assert(light.visible&&!off.visible&&!env[3].visible);
    if(++calls===1){
      assert(rt===layers.target&&!plane.visible&&!layers.quad.visible&&env[0].visible);
      if(failure===3)lost=true;
    }else{
      assert(rt===null&&plane.visible&&layers.quad.visible&&!env[0].visible);
      assert(!dev.info.autoReset);
    }
    if(failure===calls)throw Error('synthetic draw failure');
   }};
 const issue=()=>layers.render(dev,scene,camera,()=>!lost);
 if(failure===1||failure===2)assert.throws(issue,/synthetic draw/);else issue();
 assert.equal(calls,failure===1||failure===3?1:2);
 assert.deepEqual(scene.children.map(o=>o.visible),before);
 assert(scene.matrixWorldAutoUpdate&&dev.info.autoReset);
 if(!lost)assert.equal(rt,null);
}
let disposed=0;
for(const o of [layers.quad.geometry,layers.quad.material,layers.target])o.addEventListener('dispose',()=>disposed++);
layers.dispose(false);lod.dispose();
assert.equal(disposed,3);
assert(!scene.children.includes(layers.quad));
console.log('Pass: stable F-35, tier transitions, independent CPU budgets, pass visibility and cleanup',observations);
