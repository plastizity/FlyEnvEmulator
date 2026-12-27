// Reuse the frozen native triangulation/raster-attribute acceptance contract.
// Usage MERIDIAN_SEED=0 node tests/aera-foundation-legacy.mjs /path/to/pristine/P1
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {resolve,join} from 'node:path';
import {AeraRuntime,ENVIRONMENT_DOMAIN_ORDER} from '../aera-runtime.js';
import {RenderPipeline} from '../render-pipeline.js';
import {surfaceFixture} from './environment-owner-fixture.mjs';
const p=process.argv[2];if(!p)throw Error('pass unmodified P1 source dir');
assert.equal(createHash('sha256').update(readFileSync(join(p,'Planet-Flight-Offline.html'))).digest('hex'),'8d756d1e79bfb0406da55fa61d8928204764827032a724007700ba8de25bc253');
const load=(dir,f)=>import(pathToFileURL(resolve(dir,f)).href);
const R=6371000;
const cases=[[30.87,17.30,3100,0,false],[30.87,17.30,3100,0,false],[30.81,17.23,240,1,false],[30.81,17.23,240,2,true],[55,-35,400000,4,false],[30.87,17.30,150,5,false]];
async function run(dir,bridge){
 const [T,domain]=await Promise.all([load(dir,'vendor/three.module.min.js'),load(dir,'terrain.js')]);
 assert.equal(domain.WORLD_SEED,0);let clock=0;const prior=Object.getOwnPropertyDescriptor(globalThis,'performance');
 Object.defineProperty(globalThis,'performance',{configurable:true,value:{now:()=>clock+=10}});
 let terrain,pipeline,surface;
 try{
   const point=(lat,lon,h)=>{const a=lat*Math.PI/180,b=lon*Math.PI/180;return new T.Vector3(Math.cos(a)*Math.cos(b),Math.sin(a),-Math.cos(a)*Math.sin(b)).multiplyScalar(R+h);};
   const scene=new T.Scene(),camera=new T.PerspectiveCamera(65,16/9,.18,1e8),sun=new T.Vector3(1,0,0);
   const world={radiusM:R,terrainSeed:domain.WORLD_SEED,timeSeconds:0,weather:null,weatherSeed:null,weatherEnabled:false,solarDirection:sun};
   surface=bridge?surfaceFixture(scene,sun):null;terrain=bridge?surface.terra:new domain.Terrain(scene,sun);
   const mat=terrain.material;
   if(bridge){
     const renderer={capabilities:{isWebGL2:true},getRenderTarget(){return null},getViewport(v){return v.set(0,0,640,360)},getScissor(v){return v.set(0,0,640,360)},getScissorTest(){return false},setPixelRatio(){},setSize(){},render(){},dispose(){}};
     pipeline=new RenderPipeline({}, {nativeFactory:()=>({scene,camera,renderer,gl:{drawingBufferWidth:640,drawingBufferHeight:360}})});
     pipeline.resize(640,360,1);
   }
   const rt=bridge?new AeraRuntime({world,authority:{elevation:domain.elevation,sampleLandAndElevation:domain.sampleLandAndElevation,sampleSurfaceFeatures:domain.sampleSurfaceFeatures,seed:domain.WORLD_SEED,radiusM:R},terrain,renderPipeline:pipeline,hydrosphere:surface.hydrosphere,cryosphere:surface.cryosphere}):null;
   const rows=[];
   for(const [lat,lon,h,t,u] of cases){const eye=point(lat,lon,h),origin=point(lat,lon,h-17);world.timeSeconds=t;camera.position.copy(eye).sub(origin);camera.updateMatrixWorld();
     if(rt){assert(pipeline.beginAttempt(rt.frameId+1,16,false));const v=rt.capture(eye,origin),ef=rt.beginEnvironment(v,{underwater:u,quality:'standard',environmentEnabled:false,profile:false});for(const domain of ENVIRONMENT_DOMAIN_ORDER)rt.runDomain(ef,domain,()=>null);rt.updateTerrain(v,eye,origin,u,'standard');assert(rt.present(v));pipeline.finishAttempt();}
     else if(!u){terrain.setOceanConditions(null,false,eye,t,'standard');terrain.update(eye,origin);}
     const hash=createHash('sha256');let attributes=0,bytes=0;
     for(const tile of [...terrain.active].sort((a,b)=>a.f-b.f||a.l-b.l||a.i-b.i||a.j-b.j)){assert.equal(tile.mesh.material,mat);
       hash.update([tile.f,tile.l,tile.i,tile.j].join(':')+';');
       for(const [name,at] of Object.entries(tile.g.attributes).sort(([a],[b])=>a.localeCompare(b))){attributes++;hash.update(name);bytes+=at.array.byteLength;hash.update(Buffer.from(at.array.buffer,at.array.byteOffset,at.array.byteLength));}
       const a=tile.g.index.array;bytes+=a.byteLength;hash.update(Buffer.from(a.buffer,a.byteOffset,a.byteLength));}
     rows.push({count:terrain.active.size,attributes,bytes,hash:hash.digest('hex'),translation:terrain.group.position.toArray(),pending:terrain.stats.pending,cached:terrain.cacheTiles});
   }
   return rows;
 }finally{if(surface)surface.dispose();else terrain?.dispose();pipeline?.dispose();Object.defineProperty(globalThis,'performance',prior);}
}
const left=await run(p,false),right=await run(new URL('..',import.meta.url).pathname,true);assert.deepEqual(right,left);
console.log(JSON.stringify({kind:'actual legacy production owners vs candidate; real Three, deterministic synthetic work budget, no pixels or latency',seed:0,frames:cases,matched:right},null,2));
