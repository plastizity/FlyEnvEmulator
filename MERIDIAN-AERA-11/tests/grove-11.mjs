// The subset on the GPU must include every visible crown as well as the
// roots that could cast an in-frame shadow. Exercise a fixed tile repeatedly
// so changes cannot be masked by the normal terrain selection invalidation.
import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.min.js';
import {R} from '../terrain.js';
import {ViewFrustum} from '../view-frustum.js';
import {ForestDisplay,BOUGH_LIMIT,WOOD_LIMIT} from '../forest-display.js';
import {REDWOOD,SEQUOIA,ATLAS_COLUMNS,BOUGH_START,CROWN_SIZE} from '../vegetation-atlas.js';

const eye=new T.Vector3(0,R+220,0),group=new T.Group(),sun=new T.Vector3(.25,1,.1).normalize();
const material={uniforms:{uSun:{value:sun},uHeight:{value:220},uMist:{value:.5}}};
const forest=new ForestDisplay(material,16),frame=new ViewFrustum();
const q={l:13,center:eye.clone(),size:3400,g:{userData:{hasLand:true}}};
const data=[];
for(let i=0;i<190;i++){
  const a=i*2.39996,d=210+(i%8)*27;
  data.push(Math.sin(a)*d,-110,Math.cos(a)*d,0,1,0,68,i%2?REDWOOD:SEQUOIA,i/192,.25);
}
// At 30 degree FOV the first trunk is just outside, but its shadow
// may enter by 175 m. The far rear trunk is out even at grazing sun.
data.push(358,-110,-796,0,1,0,90,REDWOOD,.991,.22);
data.push(0,-110,1640,0,1,0,71,REDWOOD,.992,.22);
data.push(0,-110,-1640,0,1,0,70,REDWOOD,.993,.22);
// Farthest first, so selecting a simple prefix would starve nearby
// stems. Palms, brush, bamboo and giant redwoods have separate profiles.
for(let i=0;i<300;i++)data.push(0,-15,i-320,0,1,0,16,[0,1,2,3,9,12,13,14,16,17,18,19][i%12],i/310,.87);
for(const kind of [4,6,7,15,20])data.push(0,-15,-18,0,1,0,12,kind,.56,.92);
const rows=new Float32Array(data);
const camera=new T.PerspectiveCamera(30,1,.1,1e7);
function update(f,yaw=0,roll=0){
  camera.rotation.set(0,yaw,roll,'YXZ');camera.updateMatrixWorld(true);
  const m=camera.matrixWorld.elements,forward=camera.getWorldDirection(new T.Vector3());
  assert(frame.set({forward:forward.toArray(),right:m.slice(0,3),up:m.slice(4,7),projection:camera.projectionMatrix.toArray()}));
  f.update(group,[q],eye,forward,frame);
  const shown=new Set();
  for(let i=0;i<f.count;i++)shown.add(f.values[10*i+8]);
  for(let i=0;i<rows.length;i+=10){
    const v=new T.Vector3().fromArray(rows,i).project(camera);
    if(Math.max(Math.abs(v.x),Math.abs(v.y),Math.abs(v.z))<=1)assert(shown.has(rows[i+8]));
  }
  return shown;
}
const start=f=>{f.speed=80;f.cache.set(q,rows);return update(f);};
const a=start(forest);
assert(a.has(Math.fround(.991))&&!a.has(Math.fround(.992))&&a.has(Math.fround(.993)));
assert(forest.wood.visible);
const wood=forest.wood.geometry,roots=wood.attributes.root,stamp=roots.data.version;
function checkPrefix(mesh,range,capacity){
 const {geometry:g,userData:{uploaded}}=mesh,root=g.attributes.root;
 assert.equal(uploaded,capacity);
 let previous=0;
 for(let i=0;i<uploaded;i++){
  const distance=new T.Vector3().fromBufferAttribute(root,i).length();
  assert(distance>=previous,'branches must be nearest first');
  assert.equal(i<g.instanceCount,distance<range,'guard root submitted or visible root skipped');
  previous=distance;
 }
 assert(g.instanceCount>0&&g.instanceCount<uploaded);
}
checkPrefix(forest.wood,forest.uniforms.uWoodRange.value,WOOD_LIMIT);
assert.equal(wood.index.count/3,6*2+14*4);
assert.equal(roots.getZ(0),-21);
for(let i=1;i<WOOD_LIMIT;i++)assert(roots.getZ(i)<roots.getZ(i-1));
assert(forest.uniforms.uWoodRange.value<-roots.getZ(WOOD_LIMIT-1));
assert(forest.boughs.visible);
checkPrefix(forest.boughs,forest.uniforms.uBoughRange.value,BOUGH_LIMIT);
assert(forest.boughs.material.uniforms.uMist===material.uniforms.uMist);
assert.equal(forest.boughs.geometry.index.count/3,8*4+24*4);
const attrs=forest.boughs.geometry.attributes,version=attrs.root.data.version;
assert.equal(attrs.position.count,8*3+24*6);
for(let i=0;i<8*3;i+=3){
 assert(attrs.limb.getX(i)<0);
 assert(attrs.position.getY(i)<0&&attrs.position.getY(i+2)>.65);
 assert(attrs.position.getX(i)>attrs.position.getX(i+1)&&attrs.position.getX(i+1)>attrs.position.getX(i+2));
}
const branchStats=mesh=>[mesh.geometry.instanceCount,mesh.geometry.instanceCount*mesh.geometry.index.count/3];
console.log(JSON.stringify({ordinary:branchStats(forest.wood),oldGrowth:branchStats(forest.boughs)}));
for(let i=0;i<15;i++)update(forest);
assert.equal(roots.data.version,stamp);
assert.equal(attrs.root.data.version,version,'still camera uploaded an unchanged buffer');
const b=update(forest,Math.PI);assert(b.has(Math.fround(.992))&&!b.has(Math.fround(.993)));
assert(attrs.root.data.version>version);
for(let i=0;i<25;i++)update(forest,i*.31,i*.21);
update(forest,0);forest.speed=162;update(forest);assert(!forest.wood.visible&&forest.boughs.visible);
forest.speed=230;update(forest);assert(!forest.boughs.visible);
forest.speed=60;update(forest);assert(forest.boughs.visible&&forest.wood.visible);
forest.update(group,[],new T.Vector3(0,R+8500,0),new T.Vector3(0,0,-1));
assert(!forest.wood.visible&&wood.instanceCount===0);
const {data:pixels,width}=forest.atlas.image;
for(let i=BOUGH_START;i<BOUGH_START+2;i++){
 const base=CROWN_SIZE*(i%ATLAS_COLUMNS+width*Math.floor(i/ATLAS_COLUMNS));
 let count=0;
 for(let y=0;y<CROWN_SIZE;y++)for(let x=0;x<CROWN_SIZE;x++){
   const alpha=pixels[4*(base+y*width+x)+3];
   if(alpha>72){count++;assert(x>0&&x<CROWN_SIZE-1&&y<CROWN_SIZE-1);}
 }
 assert(count>800&&count<12000);
}
forest.dispose();assert.equal(group.children.length,0);
// Both roots are initially outside detail range, then the aircraft flies
// 50 m towards them without refreshing the tile selection or instance data.
const pass=new ForestDisplay(material,16),forward=new T.Vector3(0,0,-1);
pass.cache.set(q,new Float32Array([0,0,-275,0,1,0,14,2,.43,1,0,0,-480,0,1,0,74,REDWOOD,.17,.25]));
pass.update(group,[q],eye,forward);
const detail=[pass.wood,pass.boughs],versions=detail.map(m=>m.geometry.attributes.root.data.version);
assert(detail.every(m=>!m.visible&&m.geometry.instanceCount===0));
pass.update(group,[q],eye.clone().addScaledVector(forward,50),forward);
assert(detail.every(m=>m.visible&&m.geometry.instanceCount===1));
assert.deepEqual(detail.map(m=>m.geometry.attributes.root.data.version),versions);
pass.update(group,[q],eye,forward);
assert(detail.every(m=>!m.visible&&m.geometry.instanceCount===0));
pass.dispose();
const mobile=new ForestDisplay(material,16);mobile.mobile=true;start(mobile);
assert(!mobile.boughs&&!mobile.wood&&!mobile.shade.visible);mobile.dispose();
console.log('PASS clipped stand, projection margin, roll, bough budget, atlas isolation, mobile and disposal');
