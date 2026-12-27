import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.min.js';
import {SeaWake} from '../sea-wake.js';
import {R,landMask,elevation} from '../terrain.js';
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z),simScene=new T.Scene();
function make(mask=()=>-1,h=()=>0){return new SeaWake(simScene,h,mask);}
function frame(w,t,alt=5,v=105,on=true,dt=1/60,origin=null){
 const angle=v*t/R,u=V(Math.cos(angle),0,-Math.sin(angle)),tangent=V(-Math.sin(angle),0,-Math.cos(angle));
 const f={pos:u.multiplyScalar(R+alt),vel:tangent.multiplyScalar(v),time:t,profile:{span:18},grounded:false};
 return w.update(f,origin||f.pos,dt,0,on);
}
let count=0;const test=(s,fn)=>{fn();count++;console.log('✓',s);};
test('sea level and horizontal speed gate all emissions; no land/ambiguous shore/ice',()=>{
 for(const [mask,e,alt,speed] of [[1,0,6,95],[-.00008,0,9,95],[-1,3,6,95],[-1,0,400,95],[-1,0,6,2]]){
  const w=make(()=>mask,()=>e);for(let n=0;n<50;n++)frame(w,n/60,alt,speed);
  assert.equal(w.stats.spawned,0);assert.equal(w.stats.drawCalls,0);w.dispose();
 }
 const p=V(0,R+6,0),w=make();w.update({pos:p,vel:V(100,0,0),time:0},p,.02);assert.equal(w.stats.spawned,0);w.dispose();
});
test('100 m pass has broad faint ripples only; strong/near pass has faint spray and two batched draws',()=>{
 const low=make(),high=make(),tooHigh=make();
 for(let i=0;i<=120;i++){frame(low,i/60,4);frame(high,i/60,100);frame(tooHigh,i/60,170);}
 assert.ok(high.stats.waves>=12&&high.stats.intensity>.14);assert.equal(high.stats.spray,0);assert.equal(high.stats.drawCalls,1);
 assert.ok(low.stats.spray>15&&low.stats.intensity>high.stats.intensity*2);assert.equal(low.stats.drawCalls,2);assert.equal(tooHigh.stats.drawCalls,0);
 console.log('  4 m:',low.stats.waves,'wave patches,',low.stats.spray,'spray points; 100 m:',high.stats.waves,'wave patches; 170 m: none.');low.dispose();high.dispose();tooHigh.dispose();
});
test('floating-origin rebasing keeps residues in Float64 ECEF anchorage, curvature follows radius; no frozen trails',()=>{
 const w=make(),o1=V(R+10,0,-50),o2=V(R+110,15,-85);
 for(let i=0;i<100;i++)frame(w,i/60,5,90,true,1/60,o1);
 const at=w._slots.find(a=>a.birth>0);assert.ok(Math.abs(at.at.length()-R)<1e-7);
 const a=w._cent.array.slice(0,3);frame(w,99/60,5,90,true,0,o2);const b=w._cent.array.slice(0,3);assert.ok(Math.abs(b[0]-a[0]+100)<.001&&Math.abs(b[1]-a[1]+15)<.001&&Math.abs(b[2]-a[2]-35)<.001);
 const before=w.stats.spawned;for(let i=100;i<150;i++)frame(w,i/60,200,90);assert.equal(w.stats.spawned,before);assert.ok(w.stats.waves>0);
 for(let i=150;i<500;i++)frame(w,i/60,200,90,false);assert.equal(w.stats.waves,0);assert.equal(w.stats.drawCalls,0);w.dispose();
});
test('rejects wakes whose future lateral extent would cover shore, and no bridge at a reset',()=>{
 const coast=make(p=>p.y*R>14?1:-1);for(let i=0;i<120;i++)frame(coast,i/60);assert.equal(coast.stats.spawned,0);coast.dispose();
 const w=make();for(let i=0;i<90;i++)frame(w,i/60);assert.ok(w.stats.waves>0);w.reset();assert.equal(w.stats.waves,0);assert.equal(w.water.visible,false);assert.equal(w.spray.visible,false);
 for(let i=0;i<60;i++)frame(w,i/60);frame(w,0,500);assert.equal(w.stats.waves,0);w.dispose();
});
test('real operational terrain mask: allows open water, cannot emit on dry land',()=>{
 const w=new SeaWake(simScene,elevation,landMask);let sea=null,land=null;
 for(let lat=-60;lat<=60;lat+=8){for(let lon=-174;lon<180;lon+=11){
   const la=lat*Math.PI/180,lo=lon*Math.PI/180,u=V(Math.cos(la)*Math.cos(lo),Math.sin(la),-Math.cos(la)*Math.sin(lo)),m=landMask(u);
   if(m<-.045&&!sea)sea=u;if(m>.045&&elevation(u)>4&&!land)land=u;
 }}
 assert.ok(sea&&land);for(const [u,should] of [[sea,true],[land,false]]){
  const v=V().crossVectors(u,V(0,1,0)).normalize().multiplyScalar(80),p=u.clone().multiplyScalar(R+7);
  w.update({pos:p,vel:v,time:0},p,.02);assert.equal(w.stats.spawned>0,should);w.reset();
 }
 w.dispose();assert.equal(simScene.children.length,0);
});
console.log(count+'/5 sea-wake test groups passed.');
