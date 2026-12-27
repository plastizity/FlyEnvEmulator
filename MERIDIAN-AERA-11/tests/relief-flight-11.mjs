// Stable ECEF survey, independent of named departure and cockpit camera.
import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.min.js';
import {R,WORLD_SEED,elevation,landMask} from '../terrain.js';
import {TILE,N,patch,selectTerrainEdges,TerrainSubmissions,topology} from '../terra-mesh.js';
import {GroundLight} from '../ground-light.js';
import {Airflow} from '../airflow.js';
const V=(...a)=>new T.Vector3(...a);
function survey(up,k){
 const east=V(up.z,0,-up.x).normalize(),north=V().crossVectors(up,east),p=V();
 let lo=Infinity,hi=-Infinity,sum=0,n=0,last=0;
 for(let y=-k;y<=k;y++)for(let x=-k;x<=k;x++){
  const h=elevation(p.copy(up).addScaledVector(east,x*250/R).addScaledVector(north,y*250/R).normalize());
  if(x>-k){sum+=Math.abs(h-last);n++;}
  lo=Math.min(h,lo);hi=Math.max(h,hi);last=h;
 }
 return [hi-lo,sum/(n*250)*100];
}
const rows=[];
for(let i=0;rows.length<128&&i<2500;i++){
 const y=.86*(1-2*((i*521)%2501)/2501),lon=i*2.399963,c=Math.sqrt(1-y*y);
 const p=V(Math.cos(lon)*c,y,-Math.sin(lon)*c);
 if(landMask(p)>.05)rows.push(survey(p,12));
}
assert.equal(rows.length,128);
const distribution=[0,1].map(col=>[.1,.5,.9].map(q=>
 rows.map(r=>r[col]).sort((a,b)=>a-b)[Math.floor(rows.length*q)]));
const lat=-40.94635684392416*Math.PI/180,lon=.8577709458768368*Math.PI/180;
const redwood=survey(V(Math.cos(lat)*Math.cos(lon),Math.sin(lat),-Math.cos(lat)*Math.sin(lon)),24);
if(WORLD_SEED===893){
 assert(redwood[0]>200&&redwood[1]>1);
 assert(distribution[0][1]>220&&distribution[0][1]<950);
 assert(distribution[1][1]>3&&distribution[1][1]<15);
}
console.log({seed:WORLD_SEED,redwood,rangeM:distribution[0],gradePct:distribution[1]});

// A red slope on one side and a blue slope on the other should give
// opposite responses, with zero directional bias on uniform ground.
function probe(split,shade){
 const sky=new T.HemisphereLight(),light=new T.DirectionalLight(0xffffff,2);
 const g=new GroundLight(),mean=V(),lobe=new T.Matrix3(),point=V(0,0,R+120),eye=V(0,0,R+370);
 const attributes={};
 for(const [name,channel] of Object.entries({aGroundNormal:[0,0,32767],aShelf:[1],aSurfaceMSL:[120],aInlandWater:[0]}))
  attributes[name]={array:Array(TILE).fill(channel).flat()};
 const rgb=[],pos=[];
 for(let j=0;j<=N;j++)for(let i=0;i<=N;i++){
  pos.push((i-8)*40,(j-8)*40,0);
  if(split&&i<8)rgb.push(63,82,182);else rgb.push(182,82,63);
 }
 attributes.position={array:pos};attributes.aColor={array:rgb};
 const up=V(0,0,1),tiles=new Set([{normal:up,l:14,center:point,size:640,g:{attributes}}]);
 const pixels=new Uint8Array(112*112*4);if(shade)pixels.fill(255);
 const horizon={active:{x:V(1,0,0),y:V(0,1,0),col:0,row:0,cell:113,pixels},uniforms:{uHorizon:{value:{w:1}}}};
 sky.color.setScalar(.46);
 g.apply(tiles,eye,up,370,1,sky,light,mean,lobe,horizon);
 assert(g.valid);
 const side=V(1,0,0).applyMatrix3(lobe);
 assert(up.clone().applyMatrix3(lobe).length()<1e-10);
 g.apply(tiles,eye,up,370,0,sky,light,V(),lobe,horizon);
 assert(lobe.elements.every(x=>x===0));
 light.dispose();sky.dispose();return {side,mean};
}
const split=probe(true,false);
assert(split.side.x>.02&&split.side.z<-.02&&Math.abs(split.side.y)<1e-8);
assert(probe(false,false).side.length()<1e-8);
assert(probe(true,true).mean.length()<split.mean.length());

// A camera rotating within the reuse margin may reveal no dropped triangle.
// Test both face directions, skirts, several tile boundaries and capacity.
const tiles=new Set();
for(let j=510;j<514;j++){
 const q=patch(0,10,512,j);q.mesh={visible:true};tiles.add(q);
}
selectTerrainEdges(tiles,new Set());
const pool=new TerrainSubmissions(3),planes=[V(1,0,-1),V(-1,0,-1),V(0,1,-1),V(0,-1,-1)].map(p=>p.normalize());
const eye=V(R+3100,6100,1100);
let savings=0;
for(let step=0;step<24;step++){
 eye.y+=step%4===0?350:7;
 for(const n of planes)n.applyAxisAngle(V(1,0,0),.017);
 savings+=pool.update(tiles,eye,planes);
 assert(pool.bytes<=3*topology.byteLength);
 for(const q of tiles){
  const g=q.g,a=g.attributes.position.array,visible=new Set(),src=q.surface.array;
  for(let i=0;i<g.drawRange.count;i+=3)visible.add(g.index.array.slice(i,i+3).join());
  const v=i=>V().fromArray(a,3*src[i]).add(q.center).sub(eye);
  for(let i=0;i<q.surface.count;i+=3){
   if(visible.has(src.slice(i,i+3).join()))continue;
   const a=v(i),b=v(i+1),c=v(i+2);
   if(planes.some(n=>a.dot(n)<0&&b.dot(n)<0&&c.dot(n)<0))continue;
   assert(b.sub(a).cross(c.sub(a)).dot(a)>0,'a front-facing triangle was removed');
  }
 }
}
assert(savings>0);
pool.dispose();assert.equal(pool.bytes,0);
for(const q of tiles){assert.equal(q.g.index.array,q.surface.array);q.g.dispose();}

const scene=new T.Scene(),flow=new Airflow(scene),u=flow.material.uniforms;
const flight={pos:eye,q:new T.Quaternion(),vel:V(0,0,-126),density:1,loadFactor:3.8};
const geo=flow.mesh.geometry,frame=(dt,mode)=>flow.update(flight,eye,dt,mode);
for(let i=0;i<24;i++)frame(.05,0);
assert(u.uLoad.value>.98&&u.uWidth.value===1.85);
const now=flow.phase,load=u.uLoad.value;
flight.loadFactor=1;flow.settings.width=2.7;frame(0,1);
assert.equal(u.uWidth.value,2.7);assert.equal(u.uLoad.value,load);assert.equal(flow.phase,now);
assert.equal(geo.drawRange.count,geo.userData.cabinIndexCount);
for(let i=0;i<24;i++)frame(.05,0);
assert(u.uLoad.value<.02);assert.equal(geo,flow.mesh.geometry);
flow.dispose();
console.log('PASS directional diffuse, horizon, terrain clip guard, pool and airflow');
