// Compare the ordinary 65 degree camera with and without projected-error
// refinement. Cast the same radial rays against the actual displaced mesh,
// excluding skirts. This is a graphics error relative to the simulation.
import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.min.js';
import {R,WORLD_SEED,elevation,terrainShowcaseSpawn} from '../terrain.js';
import {N} from '../terra-mesh.js';
import {TerraDisplay} from '../terra-display.js';

// Seed 893. Keep the coast well below the former 45 m mean and
// 209 m upper percentile, and bound the active cut on all five views.
const limits={
 coast:[20,80,370],alpine:[16.8,63,680],redwood:[6.9,25,260],
 archipelago:[7.2,31,320],snowpeaks:[17.2,63,700]
};
for(const [which,[mean,p95,tiles]] of Object.entries(limits)){
const site=terrainShowcaseSpawn(which),deg=Math.PI/180;
const lat=site.lat*deg,lon=site.lon*deg,heading=site.heading*deg;
const up=new T.Vector3(Math.cos(lon)*Math.cos(lat),Math.sin(lat),-Math.sin(lon)*Math.cos(lat));
const east=new T.Vector3(up.z,0,-up.x).normalize(),north=new T.Vector3().crossVectors(up,east);
const f=north.multiplyScalar(Math.cos(heading)).addScaledVector(east,Math.sin(heading));
const side=new T.Vector3().crossVectors(f,up),eye=up.clone().multiplyScalar(R+site.altitudeMSL);
const camera=new T.PerspectiveCamera(65,16/9,.1,1e8);
camera.up.copy(up);camera.lookAt(f);camera.updateMatrixWorld(true);
const stamp=Object.freeze(eye.toArray()),water=new T.DataTexture(),b={value:water};
const basis=[[1,0,0,0,0,-1,0,1,0],[-1,0,0,0,0,1,0,1,0],
 [0,1,0,1,0,0,0,0,-1],[0,-1,0,1,0,0,0,0,1],[0,0,1,1,0,0,0,1,0],[0,0,-1,-1,0,0,0,1,0]];
const points=[];
for(let row=0;row<80;row++)for(let col=0;col<64;col++){
 const length=3000+(row+.5)*275;
 const p=up.clone().addScaledVector(f,length/R).addScaledVector(side,length/R*((col+.5)/32-1)).normalize();
 const dot=(a,i)=>p.x*a[i]+p.y*a[i+1]+p.z*a[i+2];
 const d=basis.map(a=>dot(a,0)),s=Math.max(...d),face=d.indexOf(s);
 const u=.5+.5*dot(basis[face],3)/s,v=.5+.5*dot(basis[face],6)/s;
 const h=elevation(p);
 if(h>0&&Math.abs(h-site.altitudeMSL)<length*Math.tan(32.5*deg))points.push({p,face,u,v,h});
}
function measure(height){
 const t=new TerraDisplay(new T.Scene(),up,{surface:{uSeaAtlas:b},regional:{uSeaRegions:b}});
 t.setExecutionMode('cooperative',{sliceMs:10,maxGroups:4});
 t.setViewPolicy(camera,{mobile:false,nearRelief:.92,relief:.92},90,false,height);
 for(let frameId=1;frameId<=1000&&t._pending;frameId++)
   t.prepareView(eye,eye,Object.freeze({frameId,eye:stamp,origin:stamp,glEpoch:1}));
 assert(!t._pending,'unfinished terrain cut');
 const tiles=Array.from(t.active),a=new T.Vector3(),b1=a.clone(),c=a.clone(),hit=a.clone(),ray=new T.Ray();
 const errors=[];
 for(const {p,face,u,v,h} of points){
  const q=tiles.find(q=>q.f===face&&Math.floor(u*2**q.l)===q.i&&Math.floor(v*2**q.l)===q.j);
  assert(q&&!q.g.userData.deepWater);
  const i=Math.floor((u*2**q.l-q.i)*N),j=Math.floor((v*2**q.l-q.j)*N);
  const offset=6*(j*N+i),indices=q.g.index.array,pos=q.g.attributes.position;
  ray.origin.copy(p).multiplyScalar(R+26000).sub(q.center);
  ray.direction.copy(p).negate();
  for(let k=offset;k<offset+6;k+=3){
   a.fromBufferAttribute(pos,indices[k]);b1.fromBufferAttribute(pos,indices[k+1]);c.fromBufferAttribute(pos,indices[k+2]);
   if(ray.intersectTriangle(a,b1,c,false,hit)){
    errors.push(Math.abs(hit.add(q.center).length()-R-h));break;
   }
  }
 }
 assert.equal(errors.length,points.length);errors.sort((a,b)=>a-b);
 const n=errors.length;
 assert(n>0);
 t.dispose();assert.equal(t.submissions.bytes,0);
 return {tiles:tiles.length,mean:errors.reduce((a,b)=>a+b,0)/n,p50:errors[n>>1],p95:errors[Math.floor(.95*n)],max:errors[n-1]};
}
if(which==='alpine'){
 const baseline=measure(0),projected=measure(504);
 console.log(JSON.stringify({seed:WORLD_SEED,which,points:points.length,baseline,projected}));
 if(WORLD_SEED===893)assert(projected.mean<baseline.mean&&projected.p95<=baseline.p95&&projected.max<baseline.max);
}
const projected=measure(540);
water.dispose();
console.log(JSON.stringify({seed:WORLD_SEED,which,points:points.length,projected}));
if(WORLD_SEED===893){
 assert(projected.mean<mean&&projected.p95<p95,which+' height residuals '+JSON.stringify(projected));
 assert(projected.tiles<=tiles,which+' active tiles '+projected.tiles);
}
}
