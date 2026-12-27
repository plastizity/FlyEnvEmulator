import assert from 'node:assert/strict';
import {sampleAtlas,atlasWorker,fineSpec} from '../terrain-atlas.js';
import {scenicMapZoom,scenicMapProjection} from '../map-overlay.js';
import {WORLD_SEED,elevation,terrainShowcaseSpawn,sampleSurfaceFeatures,sampleLandAndElevation,terrainCacheStats} from '../terrain.js';
import * as T from '../vendor/three.module.min.js';
function render(spec){
 const t=sampleAtlas(spec);let r;
 do{r=t.next();}while(!r.done);
 assert.equal(r.value.rgba.byteLength,spec.width*spec.height*4);return r.value;
}
const p=terrainShowcaseSpawn('saltlake',6.6,2);
const base={lat:p.lat,lon:p.lon,width:113,height:71};
const spec=(z,view=base)=>({...view,dx:360/(z*base.width),dy:360/(z*base.width),zoom:z});
const low=render(spec(10)),high=render(spec(scenicMapZoom(100)));
assert.equal(high.form,'沙漠盐湖');assert.equal(high.centerM,53);
assert(high.spacing<low.spacing*.01&&high.interval>0);
assert.notDeepEqual(low.rgba,high.rgba);
const wrap=render(spec(8192,{...base,lon:base.lon+360}));assert.deepEqual(wrap.rgba,high.rgba);
assert.equal(scenicMapProjection(640,300,1,60,15).centerLat,0);
const polar=scenicMapProjection(300,600,2000,90,519);assert(polar.centerLat<90&&polar.centerLon===159);
const p2=terrainShowcaseSpawn('falls'),valley=render(spec(1540,{...base,lat:p2.lat,lon:p2.lon}));
assert(valley.hi-valley.lo>330);
assert(Math.abs(valley.centerM-p2.groundM)<.0001);
let posted=0;
const completion=new Promise(resolve=>{
 const scope={postMessage(v){if(v.ready){assert.equal(v.seed,WORLD_SEED);return;}
  ++posted;assert.equal(v.id,2);assert.deepEqual(v.result.rgba,high.rgba);resolve();}};
 atlasWorker(scope);
 scope.onmessage({data:{id:1,spec:{...spec(1700),width:700,height:360}}});
 scope.onmessage({data:{id:2,spec:spec(8192)}});
});
await completion;assert.equal(posted,1);
const messages=[];
await new Promise(resolve=>{
 const scope={postMessage(v){if(v.ready||v.working)return;
  messages.push([v.quick,v.result.width]);if(!v.quick)resolve();}};
 atlasWorker(scope);
 scope.onmessage({data:{id:3,spec:{...spec(1000),progressive:true,width:256}}});
});
assert.deepEqual(messages,[[true,108],[false,256]]);
const view={...spec(750),width:610,height:310,adaptive:true};
const light=fineSpec(view,{width:108,height:55},900);
assert(light.width===310&&Math.abs(light.width*light.dx-view.width*view.dx)<1e-7);
assert(Math.abs(light.height*light.dy-view.height*view.dy)<1e-7);
// Check global samples outside authored areas, regardless of call order.
let water=0,dry=0,wet=0;
const n=16384,u=new T.Vector3(),f={},other={},h={};
for(let i=0;i<n;i++){
 const y=(i+.5)*2/n-1,v=Math.sqrt(1-y*y);
 u.set(v*Math.cos(i*2.39996),y,v*Math.sin(i*2.39996));
 sampleSurfaceFeatures(u,f);sampleLandAndElevation(u,h);sampleSurfaceFeatures(u,other);
 assert.deepEqual(f,other);assert.equal(elevation(u),h.elevationM);
 if(f.lakeCoverage>.65)water++;
 if(f.saltCoverage>.65)dry++;
 if(f.wetlandCoverage>.3)wet++;
}
assert(water>0&&dry>0&&wet>0);
console.log(JSON.stringify({seed:WORLD_SEED,water,dry,wet,posted,form:high.form,spacing:high.spacing,cache:terrainCacheStats()}));
