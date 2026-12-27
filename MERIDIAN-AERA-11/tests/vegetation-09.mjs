// Native archipelago terrain. Keep both tree and ground scheduling on
// the real tile coordinate system without relying on a screenshot fixture.
import * as T from '../vendor/three.module.min.js';
import {TerraDisplay} from '../terra-display.js';
import {scatterLayer,scatterTrees,VEGETATION_RANGES} from '../forest-display.js';
import {CROWN_TYPES} from '../vegetation-atlas.js';
import {R,terrainShowcaseSpawn,elevation,landMask} from '../terrain.js';
import assert from 'node:assert/strict';
const scene=new T.Scene(),sun=new T.Vector3(1,1,0),tex=new T.DataTexture(),water={value:tex};
const t=new TerraDisplay(scene,sun,{surface:{uSeaAtlas:water},regional:{uSeaRegions:water}});
const f=t.forest,N=16,V=()=>new T.Vector3(),start=terrainShowcaseSpawn('archipelago');
const a=start.lat*Math.PI/180,b=-start.lon*Math.PI/180;
const up=V().set(Math.cos(b)*Math.cos(a),Math.sin(a),Math.sin(b)*Math.cos(a));
const east=V().set(up.z,0,-up.x).normalize(),north=V().crossVectors(up,east);
let q,at,palms;
for(let j=1;j<1100;j++){
 const n=up.clone().addScaledVector(east,350*Math.sqrt(j)*Math.cos(j*2.4)/R).addScaledVector(north,350*Math.sqrt(j)*Math.sin(j*2.4)/R).normalize();
 const h=elevation(n);if(h<16||h>75||landMask(n)>.009)continue;
 const {x,y,z}=n,axis=Math.abs(x)>Math.abs(z);
 const face=axis?(x>=0?0:1):(z>=0?4:5),u=axis?-z/x:x/z,v=y/Math.abs(axis?x:z);
 const tile=t._make(face,16,Math.floor((1+u)*32768),Math.floor((1+v)*32768));
 const trees=scatterTrees(tile,N,false);
 if(!trees?.some((k,i)=>i%10===7&&(k===6||k===7))||!scatterLayer(tile,N,false,4)||!scatterLayer(tile,N,false,5)){
   tile.g.dispose();continue;
 }
 q=tile;at=trees.findIndex((k,i)=>i%10===7&&(k===6||k===7))-7;palms=trees;break;
}
assert(q,'no mixed coastal stand');
const coords=[q.f,q.l,q.i,q.j];
const root=q.center.clone().add(V().fromArray(palms,at)),eye=root.clone().addScaledVector(up,9);
const active=new Set([q]),camera=new T.PerspectiveCamera();
const snapshot=(v)=>{
 t.setViewPolicy(camera,{mobile:false,relief:1},v);assert.equal(f.speed,v);for(let i=0;i<12;i++){f.timer=0;f.update(t.group,active,eye,north);}
 assert.equal(f.count,f.geometry.instanceCount);
 assert.equal(f.count,f.plants.canopy+f.plants.grass+f.plants.shrubs);
 return {...f.plants};
};
const low=snapshot(0),cruise=snapshot(85),jet=snapshot(250),returning=snapshot(0);
assert(low.grass&&low.shrubs&&low.palms);assert.equal(cruise.grass,0);assert.equal(cruise.shrubs,low.shrubs);
assert.equal(jet.palms,low.palms);assert.equal(jet.canopy,low.canopy);assert.equal(jet.grass+jet.shrubs,0);
assert.deepEqual(returning,low);
for(const mobile of [false,true]){
 const spec=mobile?VEGETATION_RANGES.mobile:VEGETATION_RANGES.desktop;
 for(const k of [0,4,5]){
   const m=scatterLayer(q,N,mobile,k);assert.deepEqual(m,scatterLayer(q,N,mobile,k));
   if(m)for(let i=0;i<m.length;i+=10){assert(Number.isFinite(m[i]));assert(m[i+6]>0);assert(m[i+7]>=0&&m[i+7]<CROWN_TYPES.length);}
 }
 assert(spec.shrubCap>spec.grassCap);
}
// A separate rendering lifetime matters because instance capacity is
// chosen at creation time. Exercise the phone path on the same native tile.
const phone=new TerraDisplay(new T.Scene(),sun,{surface:{uSeaAtlas:water},regional:{uSeaRegions:water}});
const mobile=phone.forest;
function deviceSnapshot(speed){
 phone.setViewPolicy(camera,{mobile:true,relief:.5},speed);
 for(let i=0;i<12;i++){mobile.timer=0;mobile.update(phone.group,active,eye,north);}
 assert.equal(mobile.count,mobile.geometry.instanceCount);
 assert.equal(mobile.shade.visible,false);
 assert.equal(mobile.values.length,7900*10);
 assert(mobile.plants.shrubs<=VEGETATION_RANGES.mobile.shrubCap);
 assert(mobile.plants.grass<=VEGETATION_RANGES.mobile.grassCap);
 assert.equal(mobile.uniforms.uSpeed.value,speed);
 return {...mobile.plants};
}
const handLow=deviceSnapshot(0),handJet=deviceSnapshot(250);
assert(handLow.grass>0&&handLow.shrubs>0&&handLow.canopy>0);
assert.equal(handJet.grass+handJet.shrubs,0);
assert.equal(handJet.canopy,handLow.canopy);
assert.deepEqual(deviceSnapshot(0),handLow);
phone.dispose();
const pine={...q,normal:V().set(0,1,0)};
assert(!scatterTrees(pine,N,false)?.some((v,i)=>i%10===7&&(v===6||v===7)));
q.g.attributes.aInlandWater.array.fill(1);
for(const k of [0,4,5])assert.equal(scatterLayer(q,N,false,k),null);
console.log(JSON.stringify({coords,root:root.toArray(),low,cruise,jet,handLow,handJet}));
q.g.dispose();t.dispose();tex.dispose();
