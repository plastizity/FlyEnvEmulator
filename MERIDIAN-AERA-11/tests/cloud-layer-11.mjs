// Resolve-only cloud target. No extra simulation sample or material
// state should escape this subpass, even on an interrupted submission.
import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.min.js';
import {FlightLayers} from '../flight-layers.js';

const scene=new T.Scene(),world=new T.Group(),cells=new T.Group(),jet=new T.Group();
const camera=new T.PerspectiveCamera(65,16/9,.18,1e8);
scene.add(world,cells,jet);
const u={uEye:{value:new T.Vector3(.5,.5,2)},uDims:{value:new T.Vector3(1400,800,1400)},
         uSteps:{value:8},uMistGain:{value:0}};
const m=new T.ShaderMaterial({uniforms:u,defines:{VOLUME_3D:1},transparent:true,depthWrite:false});
const mesh=new T.Mesh(new T.BoxGeometry(),m);
mesh.scale.copy(u.uDims.value);mesh.position.z=-2100;cells.add(mesh);
const layer=new FlightLayers(scene,world,null,null,cells);
const resize=(w,h,cw=1440,ch=810)=>layer.resize({width:w,height:h,capacityWidth:cw,capacityHeight:ch});
resize(1440,810);
const rt=layer.cloudTarget;
assert.equal(rt.width,960);assert.equal(rt.height,540);
assert(rt.depthTexture?.isDepthTexture);
resize(720,405);
assert.equal(layer.resizes,1);assert.equal(layer.cloudTarget,rt);
assert.equal(rt.viewport.z,480);assert.equal(rt.viewport.w,270);
assert(layer.useCloudTarget(camera));
mesh.position.z=2100;assert(!layer.useCloudTarget(camera));
mesh.position.z=-2100;
u.uEye.value.z=1.01;assert(!layer.useCloudTarget(camera));
u.uEye.value.z=2;u.uSteps.value=12;assert(!layer.useCloudTarget(camera));
u.uSteps.value=3;u.uMistGain.value=.01;assert(!layer.useCloudTarget(camera));
u.uMistGain.value=0;layer.quad.material.uniforms.uLens.value=1;
assert(!layer.useCloudTarget(camera));
layer.quad.material.uniforms.uLens.value=0;

let target=null,passes=0,loss=false,fail=0,alpha=.75;
const bg=new T.Color(0x789abc),colour=bg.clone();
const dev={info:{autoReset:true},getRenderTarget:()=>target,
 setRenderTarget(t){assert(!loss);target=t;},
 getClearAlpha:()=>alpha,getClearColor:out=>out.copy(colour),
 setClearColor(c,a){assert(!loss);colour.set(c);alpha=a;},
 render(root,c){
   assert.equal(c,camera);
   if(++passes===1){
     assert.equal(root,scene);assert.equal(target,layer.target);
     assert(world.visible&&!jet.visible&&!cells.visible);
   }else if(passes===2){
     assert.equal(root,cells);assert.equal(target,rt);
     assert(m.depthWrite&&m.depthFunc===T.AlwaysDepth&&cells.visible);
     assert.equal(alpha,0);assert(!dev.info.autoReset);
     if(fail===4)loss=true;
   }else{
     assert.equal(target,null);assert.equal(root,scene);assert(!cells.visible&&!world.visible);
     assert(layer.quad.visible&&jet.visible);assert.equal(alpha,.75);
     assert.equal(layer.snapshot().cloudWidth,480);
   }
   if(fail===passes)throw Error('injected render failure');
 }};
for(fail=0;fail<=4;fail++){
 passes=0;
 const run=()=>layer.render(dev,scene,camera,()=>!loss);
 if(fail&&fail!==4)assert.throws(run,/injected render failure/);else run();
 assert.equal(passes,fail===4?2:fail||3);
 assert(!m.depthWrite&&m.depthFunc===T.LessEqualDepth);
 assert(scene.matrixWorldAutoUpdate&&dev.info.autoReset&&cells.visible&&jet.visible&&world.visible);
 assert(!layer.quad.visible);
 if(!loss){assert.equal(target,null);assert.equal(alpha,.75);assert(colour.equals(bg));}
}
let disposed=0;rt.addEventListener('dispose',()=>disposed++);
layer.disableCloudTarget();assert(!layer.useCloudTarget(camera));
assert.equal(layer.snapshot().cloudWidth,0);
layer.dispose(false);assert.equal(disposed,1);
m.dispose();mesh.geometry.dispose();
console.log('PASS cloud layer sizing, near-field and high fallback, pass isolation, failure and loss cleanup');
