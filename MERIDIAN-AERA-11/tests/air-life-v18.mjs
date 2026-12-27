import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.min.js';
import {AirLife} from '../air-life.js';
import { R,landMask } from '../terrain.js';
const scene=new T.Scene(),a=new AirLife(scene,893),home=a.sites[0];
const c=new T.Vector3(),orig=new T.Vector3(456789,-2543,38620),o2=new T.Vector3(-4500000,372053,398733);
const clear={visibility:150000,cloudiness:0,precipitation:0};
assert.equal(a.sites.length,7);
for(const s of a.sites)if(s.birds){const m=landMask(s.birds.u);assert.ok(m<0&&m>=-.057);}
const stats=[];
for(const kind of ['birds','wisp']){
 const m=a[kind],site=kind==='birds'?home.birds:home;
 c.copy(site.u).multiplyScalar(R+(kind==='birds'?65:6500));
 a.update(c,orig,home.u,17,clear);assert.ok(m.visible);
 const position=m.position.clone().add(orig),arr=m.geometry.attributes.position.array,geo=m.geometry;
 const data=arr.slice(),opacity0=m.material.uniforms.opacity.value;
 a.update(c,o2,home.u,17,clear);
 assert.ok(m.position.clone().add(o2).distanceTo(position)<2e-8);
 assert.deepEqual(arr,data);assert.equal(m.material.uniforms.opacity.value,opacity0);
 // Move camera by 1 cm: fixed site never teleports; billboard changes sub-mm.
 c.addScaledVector(site.e,.01);a.update(c,c,home.u,17,clear);
 assert.ok(m.position.clone().add(c).distanceTo(position)<2e-8);
 assert.ok(data.every((n,i)=>Math.abs(n-arr[i])<.001));
 const bound=m.geometry.boundingSphere.radius;
 for(let k=0;k<arr.length;k+=3)assert.ok(Math.hypot(arr[k],arr[k+1],arr[k+2])<bound);
 a.update(c,c,home.u,18,clear);assert.equal(m.geometry,geo);assert.equal(m.geometry.attributes.position.array,arr);
 assert.ok(arr.every(Number.isFinite));assert.equal(m.material.forceSinglePass,true);
 for(const [sun,w,sub] of [[home.u.clone().negate(),clear,false],[home.u,clear,true],[home.u,{visibility:130,precipitation:.98},false]]){
  a.update(c,c,sun,17,w,sub);assert.ok(!m.visible);
 }
 stats.push({kind,vertices:arr.length/3,triangles:m.geometry.index.count/3});
}
c.copy(home.u).multiplyScalar(R+400000);a.update(c,c,home.u,1,clear);assert.ok(!a.birds.visible&&!a.wisp.visible);
for(const alt of [500,1000,1400]){c.copy(home.u).multiplyScalar(R+alt);a.update(c,c,home.u,1,clear);assert.ok(!a.birds.visible&&!a.wisp.visible);}
for(const alt of Array.from({length:301},(_,i)=>i*100)){c.copy(home.u).multiplyScalar(R+alt);a.update(c,c,home.u,1,clear);assert.ok(!(a.birds.visible&&a.wisp.visible));}
const b=new AirLife(scene,893),d=new AirLife(scene,0);
assert.deepEqual(b.pattern,a.pattern);assert.notDeepEqual(d.pattern,a.pattern);b.dispose();d.dispose();
a.dispose();assert.equal(scene.children.length,0);
console.log(JSON.stringify({result:'PASS',stats,maxSimultaneousDraws:1,registrySites:7,tests:['weather/light/altitude/underwater gating','fixed-absolute rebase, 1 cm camera continuity','seed reproducibility','bounded mesh buffers and culling spheres','single-pass, mutually exclusive visibility','disposal']}));
