import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.min.js';
import {scatterLayer} from '../forest-display.js';
import {crowns,CROWN_TYPES,CROWN_SIZE,ATLAS_COLUMNS,ATLAS_ROWS,PLAN_VIEWS,SIDE_VARIANTS,REDWOOD,SEQUOIA} from '../vegetation-atlas.js';
import {R,riverBasins,terrainFeatureSite,habitat,sampleSurfaceFeatures,sampleLandAndElevation} from '../terrain.js';
const atlas=crowns(),a=atlas.image;
assert.equal(CROWN_TYPES.length,26);
assert.equal(a.width,CROWN_SIZE*ATLAS_COLUMNS);assert.equal(a.height,CROWN_SIZE*ATLAS_ROWS);
assert(a.width<=2048&&a.height<=2048);
const covered=[];
for(let n=0;n<CROWN_TYPES.length+PLAN_VIEWS+SIDE_VARIANTS;n++){
 const ox=n%ATLAS_COLUMNS*CROWN_SIZE,oy=Math.floor(n/ATLAS_COLUMNS)*CROWN_SIZE;
 let amount=0,roots=0;
 for(let j=0;j<CROWN_SIZE;j++)for(let i=0;i<CROWN_SIZE;i++){
   if(a.data[4*(ox+i+a.width*(oy+j))+3]>72){
    amount++;if(!j)roots++;
    assert(i>0&&i<CROWN_SIZE-1&&j<CROWN_SIZE-1,'neighbour bleed');
   }
 }
 assert(amount>340&&amount<14800,(CROWN_TYPES[n]||'plan view')+' '+amount);
 if(n<CROWN_TYPES.length||n>=CROWN_TYPES.length+PLAN_VIEWS)assert(roots>0,CROWN_TYPES[n]+' missing roots');
 covered.push(amount);
}
atlas.dispose();
function stand({wet=0,tidal=0,alt=28,bank=0,dry=0,bare=0,lat=.25,water=0,steep=false,shelf=.06,green=dry<=.41}={}){
 const N=16,V=17*17,position=new T.BufferAttribute(new Float32Array(V*3),3);
 const up=new T.Vector3(Math.sqrt(1-lat*lat),lat,0);
 const e=new T.Vector3(-lat,up.x,0),north=new T.Vector3(0,0,1);
 const a={position,aShelf:{array:new Float32Array(V).fill(shelf)},
  aSurfaceMSL:{array:new Float32Array(V).fill(alt)},aInlandWater:{array:new Float32Array(V).fill(water)},
  aColor:{array:new Uint8Array(V*3)},aWaters:{array:new Uint8Array(V*4)},aHabitat:{array:new Uint8Array(V*3)}};
 for(let i=0;i<V;i++){
  a.aColor.array.set(green?[67,129,66]:[198,165,106],i*3);
  a.aWaters.array.set([0,wet*255,tidal*255,0],4*i);a.aHabitat.array.set([dry*255,bank*255,bare*255],3*i);
  const p=e.clone().multiplyScalar(i%17*12).addScaledVector(north,12*Math.floor(i/17));
  if(steep)p.addScaledVector(up,i%17*70);
  position.setXYZ(i,p.x,p.y,p.z);
 }
 const types=new Set();
 for(let row=0;row<8;row++)for(const kind of [0,4,5]){
  const q={l:16,f:0,i:3,j:7+row,normal:up,g:{attributes:a}};
  const m=scatterLayer(q,N,false,kind);
  if(!m)continue;
  for(let i=7;i<m.length;i+=10)types.add(m[i]);
 }
 return [...types].sort((a,b)=>a-b);
}
assert.deepEqual(stand({water:1}),[]);assert.deepEqual(stand({bare:1}),[]);assert.deepEqual(stand({steep:true}),[]);
assert.deepEqual(stand({shelf:-1}),[]);
const sets={reed:stand({wet:1,alt:2}),mangrove:stand({wet:1,tidal:1,alt:2}),
 cold:stand({wet:1,tidal:1,alt:2,lat:.65}),arid:stand({dry:1}),wash:stand({dry:1,bank:.93}),
 cool:stand({lat:.58,alt:128}),stream:stand({bank:1}),alpine:stand({alt:1550})};
assert.deepEqual(sets.reed,[8,23]);assert.deepEqual(sets.mangrove,[8,9]);assert.deepEqual(sets.cold,[8]);
assert.deepEqual(sets.arid,[10,11,22]);assert.deepEqual(sets.wash,[10,11,12]);
assert(sets.cool.includes(13)&&sets.stream.includes(14)&&sets.alpine.includes(15));
assert(sets.cool.includes(16)&&sets.cool.includes(REDWOOD));
assert(sets.stream.includes(20)&&sets.stream.includes(21)&&!sets.stream.includes(REDWOOD));
assert(stand().includes(18));
assert(stand({lat:.64,bank:.8}).includes(17));
assert(stand({lat:.51,dry:.17}).includes(19));
const upland=stand({lat:.64,alt:1680});
assert(upland.includes(SEQUOIA)&&!upland.includes(REDWOOD));
for(const params of [{lat:.82},{lat:.22},{lat:.64,shelf:.4},{lat:.64,alt:940},{lat:.64,wet:1},{lat:.64,dry:.9}]){
 const species=stand(params);
 assert(!species.includes(REDWOOD)&&!species.includes(SEQUOIA),JSON.stringify(params));
}
function sample(o,f,s){
 const k=R/1000;
 const p=new T.Vector3(o.ux,o.uy,o.uz).multiplyScalar(Math.sqrt(1-(f*f+s*s)/(k*k)))
  .addScaledVector(new T.Vector3(o.fx,o.fy,o.fz),f/(k*k)).addScaledVector(new T.Vector3(o.rx,o.ry,o.rz),s/(k*k));
 const r=sampleLandAndElevation(p,{});sampleSurfaceFeatures(p,r);
 const v=new Uint8Array(3);habitat(p,r.landMask,r.elevationM,r,v,0);
 return v;
}
assert.equal(sample(terrainFeatureSite(0),27,21)[2],255);
assert.equal(sample(terrainFeatureSite(0),0,0)[0],255);
const o=riverBasins.find(b=>b.warm);let shore=false;
for(let i=1;i<40;i++)if(sample(o,-5,o.basin.axis(-5)+i*.035)[1]>160)shore=true;
assert(shore);console.log(JSON.stringify({covered,sets}));
