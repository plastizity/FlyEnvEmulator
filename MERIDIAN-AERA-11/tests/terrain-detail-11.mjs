// A diagonal crest on a small local grid. Intersect each generated root
// with both triangles, independent of the scatterer's barycentric formula.
import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.min.js';
import {N,TILE,topology,patch,selectTerrainEdges,TerrainSubmissions} from '../terra-mesh.js';
import {scatterTrees} from '../forest-display.js';

const v=(...a)=>new T.Vector3(...a),stride=N+1,end=N*N*6;
const q=patch(4,15,16384,16384),adjacent=patch(4,15,16385,16384);
const g=q.g,a=g.attributes,p=a.position,source=topology.slice(),pool=new TerrainSubmissions();
q.heights=new Float64Array(TILE);q.normal.set(0,0,1);
g.userData.deepWater=false;
for(let j=0;j<=N;j++)for(let i=0;i<=N;i++){
 const k=i+j*stride,h=200-.45*(i-j)**2;
 q.heights[k]=a.aSurfaceMSL.array[k]=h;
 p.setXYZ(k,20*i,20*j,h);
 a.aColor.array.set([65,143,59],k*3);
}
a.aWaters.array.fill(0);a.aHabitat.array.fill(0);a.aShelf.array.fill(1);
a.aInlandWater.array.fill(0);a.aInlandWater.array[5*stride+5]=1;
const cell=(i,j)=>6*(i+j*N),select=(...tiles)=>selectTerrainEdges(new Set(tiles),new Set(),pool);
select(q);
const index=q.ridgeIndex,version=g.index.version;
assert(index&&index!==topology&&g.index.array===index);
assert.equal(index[cell(2,3)+2],2+3*stride+stride+1,'diagonal missed the crest');
select(q);assert.equal(g.index.version,version);
for(let j=0;j<N;j++)for(let i=0;i<N;i++){
 const start=cell(i,j);
 if(!i||!j||i===N-1||j===N-1||[4,5].includes(i)&&[4,5].includes(j))
   assert.deepEqual(index.slice(start,start+6),source.slice(start,start+6),'rim or water changed');
 for(let t=start;t<start+6;t+=3){
  const [x,y,z]=[0,1,2].map(k=>v().fromBufferAttribute(p,index[t+k]));
  assert(y.sub(x).cross(z.sub(x)).z>0,'inverted triangle');
 }
}
const trees=scatterTrees(q,N,false),triangle=new T.Triangle(),nearest=v();
assert(trees&&trees.length>200);
let updated=0;
for(let k=0;k<trees.length;k+=10){
 const root=v().fromArray(trees,k),start=cell(Math.floor(root.x/20),Math.floor(root.y/20));
 if(index[start+2]!==source[start+2])updated++;
 let error=Infinity;
 for(let t=start;t<start+6;t+=3){
  triangle.setFromAttributeAndIndices(p,index[t],index[t+1],index[t+2]);
  error=Math.min(error,root.distanceTo(triangle.closestPointToPoint(root,nearest)));
 }
 assert(error<.0001,'tree detached by '+error+' m');
}
assert(updated>10);
const cut=index.slice();
select(q,adjacent);
assert.equal(g.drawRange.count,topology.length-6*N);
assert.deepEqual(index.subarray(0,end),cut.subarray(0,end));
select(q);assert.deepEqual(index,cut);
select();assert.equal(g.index.array,topology);assert.equal(pool.ridges.size,0);
select(q);assert.deepEqual(q.ridgeIndex,cut);
pool.dispose();assert.equal(pool.bytes,0);
assert.deepEqual(topology,source);
g.dispose();adjacent.g.dispose();
console.log('PASS terrain seams, winding, water, pool reuse and',updated,'roots on reoriented cells');
