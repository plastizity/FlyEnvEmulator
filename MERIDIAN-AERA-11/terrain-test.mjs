// No DOM/GPU required: collision field, LOD and float-rebased seams.
import assert from 'node:assert/strict';
import * as T from './vendor/three.module.min.js';
import {Terrain, elevation, landMask, R, COAST_SPAWN,mapColor} from './terrain.js';
const s=new T.Scene(), sun=new T.Vector3(1,1,.4).normalize(),terrain=new Terrain(s,sun);
const dt=Math.PI/180;
function direction(lat,lon){return new T.Vector3(Math.cos(lat*dt)*Math.cos(lon*dt),Math.sin(lat*dt),-Math.cos(lat*dt)*Math.sin(lon*dt));}
let maxSeam=0;
for(const lat of [-90,-84,-60,-30,0,15,30,60,84,90]){
 const a=direction(lat,-180),b=direction(lat,180);
 maxSeam=Math.max(maxSeam,Math.abs(elevation(a)-elevation(b)));assert.ok(Math.abs(landMask(a)-landMask(b))<1e-12);
 for(const pole of [-90,90]){const c=direction(pole,lat),d=direction(pole,lat+100);assert.ok(Math.abs(elevation(c)-elevation(d))<1e-7);}
}
assert.ok(maxSeam<1e-7);console.log('max ±180° elevation seam in m',maxSeam);
let count=0,max=0,min=Infinity,ice0=0,ice1=0,sand=0,nonseaLow=0;
for(let k=0;k<7500;k++) {
 const u=direction(Math.asin(2*(k+.5)/7500-1)/dt,k*137.50776),h=elevation(u),c=landMask(u),rgb=mapColor(u);
 assert.ok(Number.isFinite(h)&&c===landMask(u)&&h===elevation(u));if(c<0) assert.equal(h,0); else {count++;if(h<500)nonseaLow++;}
 if(rgb[0]>180&&rgb[1]>192&&rgb[2]>200&&u.y>.93)ice0++;if(rgb[0]>180&&rgb[1]>192&&rgb[2]>200&&u.y<-.93)ice1++;
 if(c>0&&Math.abs(u.y)<.65&&rgb[0]-rgb[2]>64)sand++;
 min=Math.min(min,h);max=Math.max(h,max);
}
assert.ok(count>1500&&count<5000&&max>3500&&min===0&&ice0>25&&ice1>25&&sand>25);
console.log('world: land samples/7500, max m, two ice caps, warm sand',count,max.toFixed(1),ice0,ice1,sand);
const results=[];
for(const [lat,lon,agl] of [[COAST_SPAWN.lat,COAST_SPAWN.lon,3100],[COAST_SPAWN.lat,COAST_SPAWN.lon,100],[30.742,17.23,100],[45,0,100],[0,45,100],[90,0,100],[-70,-100,100],[COAST_SPAWN.lat,COAST_SPAWN.lon,400000],[COAST_SPAWN.lat,COAST_SPAWN.lon,15000000]]) {
 const u=direction(lat,lon),h=elevation(u),eye=u.clone().multiplyScalar(R+h+agl);
 let i=0,st=performance.now();do {terrain.update(eye,eye);i++} while(terrain.stats.pending&&i<500);
 s.updateMatrixWorld(true);
 const ray=new T.Raycaster(new T.Vector3(0,0,0),u.clone().negate(),0,3*(R+agl));
 const matches=ray.intersectObjects(terrain.group.children);assert.ok(matches.length,`no ground beneath camera ${lat} ${lon} ${agl} ${JSON.stringify(terrain.stats)}`);let err=matches[0].distance-agl;
 assert.ok(agl>=3000||Math.abs(err)<2,`collision geometry difference at ${lat},${lon}: ${err}`);
 assert.ok(terrain.stats.pending===0&&terrain.stats.tiles>1);
 results.push([lat,lon,agl,terrain.stats.tiles,terrain.stats.maxLevel,Math.round(err*100)/100,Math.round(performance.now()-st)]);
}
assert.ok(results[1][4]>results[7][4]);assert.ok(results[7][4]>results[8][4]);
console.table(results.map(([lat,lon,agl,tiles,lvl,error,ms])=>({lat,lon,agl,tiles,lvl,error,converge_ms:ms})));
// Verify independent cross-face root samples are coincident in double after local mesh rebase;
// this measures original 32-bit vertex quantization on ~6000km far-field patches.
const keys=new Map();let adjacent=0, farError=0;
for(const q of terrain.roots){
 const a=q.g.getAttribute('position'),r=q.g.getAttribute('aRadial');
 for(let j=0;j<=16;j++)for(let i=0;i<=16;i++){if(j!==0&&j!==16&&i!==0&&i!==16)continue;
  const t=j*17+i,key=[r.getX(t),r.getY(t),r.getZ(t)].map(x=>Math.round(x*1e7)).join('/');
  const v=new T.Vector3().fromBufferAttribute(a,t).add(q.center);
  if(keys.has(key)){adjacent++;farError=Math.max(farError,v.distanceTo(keys.get(key)))}else keys.set(key,v);
 }
}
assert.ok(adjacent>=180&&farError<.75);console.log('cross-face duplicate edge samples, max radial join m (distant root)',adjacent,farError);
// The opening view should have a coastline with islands and visible relief, not
// just a material recolour. Use physically measured points in the spawn's local frame.
const cu=direction(COAST_SPAWN.lat,COAST_SPAWN.lon),ce=new T.Vector3(cu.z,0,-cu.x).normalize();
const cn=new T.Vector3().crossVectors(cu,ce),hdg=COAST_SPAWN.heading*dt;
const cf=cn.clone().multiplyScalar(Math.cos(hdg)).addScaledVector(ce,Math.sin(hdg));
const cr=ce.clone().multiplyScalar(Math.cos(hdg)).addScaledVector(cn,-Math.sin(hdg));
function coastalPoint(f,r){
 const F=1000*f/R,D=1000*r/R;
 return cu.clone().multiplyScalar(Math.sqrt(1-F*F-D*D)).addScaledVector(cf,F).addScaledVector(cr,D);
}
const shoreCrossings=[];
for(const f of [8.4,13.6,17,24.6,31.3,39.5]){
 let changes=0,before=null;
 for(let r=-24;r<=20;r+=.25){
  const p=coastalPoint(f,r),isLand=landMask(p)>0;
  if(before!==null&&isLand!==before)changes++;
  before=isLand;
 }
 shoreCrossings.push(changes);
}
assert.ok(shoreCrossings.filter(k=>k>=3).length>=4); 
assert.equal(elevation(coastalPoint(15,-13)),0);
const islandHeights=[[8.4,-5.9],[13.6,-8.1],[24.6,-7.1],[31.3,-17.9]].map(([f,r])=>Math.round(elevation(coastalPoint(f,r))));
assert.ok(islandHeights.every(h=>h>100&&h<1000));
const ridgeHeight=elevation(coastalPoint(26,21));
assert.ok(ridgeHeight>4000&&ridgeHeight<6500);
const shorePoint=coastalPoint(13.6,-8.1),shoreEye=shorePoint.clone().multiplyScalar(R+elevation(shorePoint)+100);
for(let n=0;n<500;n++){terrain.update(shoreEye,shoreEye);if(!terrain.stats.pending)break;}
s.updateMatrixWorld(true);
const islandHit=new T.Raycaster(new T.Vector3(),shorePoint.clone().negate(),0,1000).intersectObjects(terrain.group.children);
assert.ok(islandHit.length&&Math.abs(islandHit[0].distance-100)<2);
for(const q of terrain.active){
 const normals=q.g.attributes.aGroundNormal;
 for(let t=0;t<normals.count;t+=13)assert.ok(Math.abs(Math.hypot(normals.getX(t),normals.getY(t),normals.getZ(t))-1)<.00009);
}
console.log('coastal transects / island elevations / visible ridge / mesh-vs-contact error (m)',shoreCrossings,islandHeights,Math.round(ridgeHeight),+(islandHit[0].distance-100).toFixed(4));
terrain.dispose();assert.equal(terrain.cacheTiles,0);console.log('terrain: PASS');
