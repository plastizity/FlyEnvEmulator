// Select real native terrain charts, never assign habitat colours by hand.
import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.min.js';
import {R,terrainFeatureSite,riverBasins,sampleSurfaceFeatures,WORLD_SEED} from '../terrain.js';
import {patch,N} from '../terra-mesh.js';
import {scatterLayer} from '../forest-display.js';
import {CROWN_TYPES} from '../vegetation-atlas.js';
const km=R/1000;
function point(o,f,s){
 return new T.Vector3(o.ux,o.uy,o.uz).multiplyScalar(Math.sqrt(1-(f*f+s*s)/(km*km)))
  .addScaledVector(new T.Vector3(o.fx,o.fy,o.fz),f/(km*km)).addScaledVector(new T.Vector3(o.rx,o.ry,o.rz),s/(km*km));
}
function coords(p){
 const {x,y,z}=p,max=Math.max(Math.abs(x),Math.abs(y),Math.abs(z));
 const f=max===Math.abs(x)?(x>0?0:1):max===Math.abs(y)?(y>0?2:3):z>0?4:5;
 const u=f<2?-z/x:f<4?x/max:x/z,v=f>=2&&f<=3?-z/y:y/max;
 return [f,16,Math.floor((1+u)*32768),Math.floor((1+v)*32768)];
}
function samples(o,field,points,required){
 const list=new Set(),types=new Array(CROWN_TYPES.length).fill(0);
 for(const [f,s] of points){
  const p=point(o,f,s),data=sampleSurfaceFeatures(p),c=coords(p);
  if((field&&data[field]<.4)||list.has(c.join()))continue;
  list.add(c.join());
  const q=patch(...c);
  for(const k of [0,4,5]){
   const a=scatterLayer(q,N,false,k);
   if(!a)continue;
   for(let i=7;i<a.length;i+=10)types[a[i]]++;
  }
  q.g.dispose();
  if(list.size>=32||required.every(i=>types[i]))break;
 }
 const distribution=Object.fromEntries(CROWN_TYPES.map((n,i)=>[n,types[i]]).filter(e=>e[1]));
 assert(required.every(i=>types[i]>0),JSON.stringify({field,required,distribution}));
 return {tiles:list.size,distribution};
}
const warm=riverBasins.find(b=>b.warm);
function* points(x0,x1,y0,y1,step=.15){
 for(let x=x0;x<x1;x+=step)for(let y=y0;y<y1;y+=step)yield [x,y];
}
function* banks(){for(let f=-6;f<12;f+=.22)for(let s=.2;s<1.8;s+=.08)yield [f,warm.basin.axis(f)+s];}
const result={
 saltLake:samples(terrainFeatureSite(0),'wash',points(12,42,12,31,.12),[10,11,12]),
 intertidal:samples(warm,'mangrove',points(35,47,-13,12),[8,9]),
 floodplain:samples(warm,'reeds',points(12,24,-4,4),[8]),
 riparian:samples(warm,'riparian',banks(),[14])
};
console.log(JSON.stringify({seed:WORLD_SEED,result}));
