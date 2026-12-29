// A distance value larger than the nearest occupied block could punch a
// hole in the front of the cloud. Check the entire texture, including
// the asynchronously supplied atlas and the non-3D fallback.
import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.min.js';
import {CloudVolumes} from '../cloud-volumes.js';
import {NX,NY,NZ,atlasIndex,bakeCloudAtlas} from '../cloud-atlas.js';
import {WeatherSystem} from '../weather.js';

const atlas=bakeCloudAtlas(),sun=new T.Vector3(1,.2,.4).normalize();
const tile=new T.DataTexture(),weather=new WeatherSystem(893);
const make=cloudTile=>new CloudVolumes(null,sun,weather,{cloudTile,atlasWork:{ready:Promise.resolve(atlas)}});
const cells=make(tile),legacy=make(null);
assert.equal(legacy.clearance,null);
assert.equal(cells.clearance.image.data,null);
await Promise.all([cells.ready,legacy.ready]);
const map=cells.clearance;
assert(map.isData3DTexture&&map.format===T.RedFormat);
assert.equal(map.minFilter,T.NearestFilter);
assert.equal(map.magFilter,T.NearestFilter);
assert.equal(map.generateMipmaps,false);
const {width:w,height:h,depth:d,data}=map.image;
assert.deepEqual([w,h,d],[NX/2,NY/2,2*NZ]);
assert.equal(data.length,w*h*d);
const at=(x,y,z)=>x+w*(y+h*z);
let empty=0,occupied=0,far=0;
for(let z=0;z<d;z++)for(let y=0;y<h;y++)for(let x=0;x<w;x++){
 const i=at(x,y,z),dist=data[i],k=Math.floor(2*z/NZ);
 let wet=false;
 for(let j=0;j<8;j++){
   const id=atlasIndex(k,2*x+(j&1),2*y+((j>>1)&1),2*z%NZ+(j>>2));
   if(atlas.data[id]>0)wet=true;
 }
 assert.equal(dist===0,wet);
 if(wet){occupied++;continue;}
 empty++;
 if(dist>4)far++;
 // Zero at every occupied block and a maximum increment of one along
 // every king's move prove a lower bound for Chebyshev distance.
 for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++)for(let c=-1;c<=1;c++){
   if(x+a<0||y+b<0||z+c<0||x+a>=w||y+b>=h||z+c>=d)continue;
   assert(dist<=1+data[at(x+a,y+b,z+c)]);
 }
}
assert(occupied>1000&&far>10000);
const eye=cells._home.clone().multiplyScalar(6372325);
for(const time of [0,600,0]){
 const actual=cells.update(eye,eye,time),reference=legacy.update(eye,eye,time);
 assert.equal(actual,reference);
 assert.deepEqual(cells.describeCenters(),legacy.describeCenters());
 for(const m of cells.group.children)assert.equal(m.material.uniforms.uClearance.value,map);
 const i=cells._live.findIndex(o=>o.id==='front-1');
 assert(i>=0);
 assert.equal(!!cells.group.children[i].material.defines.MATURE_VOLUME,time===0);
}
let released=0;
map.addEventListener('dispose',()=>released++);
cells.dispose();legacy.dispose();cells.dispose();tile.dispose();
assert.equal(released,1);
console.log('PASS cloud clearance ownership, density support and advection', {bytes:data.byteLength,occupied,empty,far});
