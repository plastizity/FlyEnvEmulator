// Normal flight uses real terrain topology, cloud data, and the same light as K.
import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.min.js';
import {R} from '../terrain.js';
import {N,TILE,topology,terrainPattern,selectTerrainEdges} from '../terra-mesh.js';
import {CloudVolumes,writeCloudBands} from '../cloud-volumes.js';
import {FlightLayers} from '../flight-layers.js';
import {GroundLight} from '../ground-light.js';

const V=()=>new T.Vector3();
// Every interior pattern is an outward, watertight tessellation. Coarser
// sea tiles must use all original outer segments with no T junctions.
for(const sea of [false,true]){
 const {array,count}=terrainPattern(0,sea);
 const boundary=new Set();let twiceArea=0;
 for(let i=0;i<count;i+=3){
  const a=array[i],b=array[i+1],c=array[i+2],s=N+1;
  const area=(b%s-a%s)*(Math.floor(c/s)-Math.floor(a/s))-
    (c%s-a%s)*(Math.floor(b/s)-Math.floor(a/s));
  assert(area>0);twiceArea+=area;
  for(const [x,y] of [[a,b],[b,c],[c,a]]){
   assert(x<TILE&&y<TILE);
   if(!boundary.delete(y*TILE+x))boundary.add(x*TILE+y);
  }
 }
 assert.equal(twiceArea,2*N*N);assert.equal(boundary.size,4*N);
 for(const edge of boundary)assert([1,N+1].includes(Math.abs(Math.floor(edge/TILE)-edge%TILE)));
 for(let i=0;i<16;i++){
  const q=terrainPattern(i,sea);
  assert.equal(q.array.length,topology.length);
  assert.equal(q.count,count+Array.from(i.toString(2)).filter(b=>b==='1').length*N*6);
 }
}
const mesh=(f,l,i,j)=>({f,l,i,j,g:new T.BufferGeometry().setIndex(new T.BufferAttribute(topology,1))});
const pair=[mesh(0,10,49,18),mesh(0,10,50,18)];
const all=2*topology.length/3;
assert.equal(selectTerrainEdges(pair,new Set()),all-4*N);
pair[0].l++;
assert.equal(selectTerrainEdges(pair,new Set()),all);
pair[0].l--;pair[1].f++;
assert.equal(selectTerrainEdges(pair,new Set()),all);
for(const t of pair)t.g.dispose();

const scene=new T.Scene(),light=new T.DirectionalLight(),ambient=new T.HemisphereLight();
const axis=new T.Vector3(0,1,0);
light.position.copy(axis).multiplyScalar(10000);
const aircraft=new T.Group(),layers=new FlightLayers(scene,new T.Group());
const shadow=light.shadow;
const draw=()=>layers.setCinemaLight(light,18,false,false,aircraft,'high');
draw();assert(shadow.needsUpdate);
assert.equal(layers.quad.material.uniforms.uLens.value,0);
shadow.map=new T.WebGLRenderTarget(1,1);shadow.needsUpdate=false;
draw();assert(!shadow.needsUpdate&&!shadow.autoUpdate);
aircraft.rotateZ(.004);draw();assert(shadow.needsUpdate);
shadow.needsUpdate=false;light.position.x=7;draw();assert(shadow.needsUpdate);
layers.setCinemaLight(light,0,false,false);assert(!layers.key&&shadow.autoUpdate);
layers.dispose(false);light.dispose();

// White snow, warm rock and blue open water use identical sun and sky.
function reflected(sea,alt,r,g,b){
 const a={};
 for(const [key,v] of Object.entries({position:[0,0,0],aGroundNormal:[32767,0,0],
  aShelf:[sea?-1:1],aInlandWater:[0],aSurfaceMSL:[alt],aColor:[r,g,b]}))
   a[key]={array:Array(TILE).fill(v).flat()};
 const normal=new T.Vector3(1,0,0);
 const point=normal.clone().multiplyScalar(R+alt);
 const probe=new GroundLight(),out=V();
 const q={l:14,normal,size:670,center:point,g:{attributes:a}};
 const tiles=new Set([q]),eye=point.clone().addScaledVector(normal,280);
 ambient.color.setRGB(.4,.52,.87);ambient.groundColor.setRGB(.09,.091,.104);
 const key=new T.DirectionalLight(0xffffff,2.46);
 probe.apply(tiles,eye,normal,alt+280,1,ambient,key,out);
 assert(probe.valid&&probe.samples>0);
 const result=out.clone();ambient.groundColor.setRGB(.03,.038,.057);
 probe.apply(tiles,eye,normal,alt+280,0,ambient,key,out);
 assert.deepEqual(out.toArray(),[.03,.038,.057]);
 key.dispose();return result;
}
const water=reflected(true,0,0,0,0),rock=reflected(false,100,164,93,54),snow=reflected(false,6100,104,104,104);
assert(water.z>water.x&&rock.x>rock.y&&snow.x>rock.x&&snow.z>water.z);

// Random points in the live CPU field, including analytic features. A
// single non-empty sample outside the support is a rendering regression.
const clouds=new CloudVolumes(null,axis,null),shapes=clouds.atlas.userData.shapes;
const lo=Array.from({length:4},V),hi=Array.from({length:4},V);
let seed=72,occupied=0;
const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
for(let tmpl=0;tmpl<4;tmpl++)for(let k=0;k<6;k++){
 const o={tmpl,ac:tmpl===2&&k>=3,acLens:random(),leanX:.16*random()-.08,leanZ:.16*random()-.08,
   morph:k?[random(),random(),random(),random()]:[1,1,0,0],evo:[0,0,0,0]};
 writeCloudBands(shapes,o,lo,hi);
 for(let i=0;i<12000;i++){
  const x=random(),y=random(),z=random();
  if(!clouds._field(o,x,y,z))continue;
  occupied++;
  assert(lo.some((a,j)=>x>=a.x&&y>=a.y&&z>=a.z&&x<=hi[j].x&&y<=hi[j].y&&z<=hi[j].z));
 }
}
clouds.dispose();assert(occupied>20000);
console.log('PASS water and land seams, local light, shadow reuse and cloud support',occupied);
