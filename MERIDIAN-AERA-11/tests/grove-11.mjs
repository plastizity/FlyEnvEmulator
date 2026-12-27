// The subset on the GPU must include every visible crown as well as the
// roots that could cast an in-frame shadow. Exercise a fixed tile repeatedly
// so changes cannot be masked by the normal terrain selection invalidation.
import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.min.js';
import {R} from '../terrain.js';
import {ViewFrustum} from '../view-frustum.js';
import {ForestDisplay,BOUGH_LIMIT} from '../forest-display.js';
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
assert(forest.boughs.visible);assert.equal(forest.boughs.geometry.instanceCount,BOUGH_LIMIT);
assert(forest.boughs.material.uniforms.uMist===material.uniforms.uMist);
assert.equal(forest.boughs.geometry.index.count/3,36*4);
const attrs=forest.boughs.geometry.attributes,version=attrs.root.data.version;
for(let i=0;i<15;i++)update(forest);
assert.equal(attrs.root.data.version,version,'still camera uploaded an unchanged buffer');
const b=update(forest,Math.PI);assert(b.has(Math.fround(.992))&&!b.has(Math.fround(.993)));
assert(attrs.root.data.version>version);
for(let i=0;i<25;i++)update(forest,i*.31,i*.21);
forest.speed=230;update(forest);assert(!forest.boughs.visible);
forest.speed=60;update(forest);assert(forest.boughs.visible);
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
const mobile=new ForestDisplay(material,16);mobile.mobile=true;start(mobile);
assert(!mobile.boughs&&!mobile.shade.visible);mobile.dispose();
console.log('PASS clipped stand, projection margin, roll, bough budget, atlas isolation, mobile and disposal');
