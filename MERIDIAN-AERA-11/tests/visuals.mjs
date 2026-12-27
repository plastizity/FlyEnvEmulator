/* No DOM or GPU required. Checks scale/precision, camera continuity at a pole
 * and during complete rotations, globe framing, and mesh/texture geometry. */
import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.min.js';
import {VehicleView} from '../vehicle-view.js';import {VehiclePresentation} from '../vehicle-presentation.js';import {planVehiclePresentation} from '../vehicle-render-demand.js';import {RadiationDisplay} from '../radiation-display.js';import {GlobalCloudDisplay} from '../global-cloud-display.js';
const R=6371000,s=new T.Scene(), c=new T.PerspectiveCamera(58,16/9,.2,1e8),radiation=new RadiationDisplay(s,new T.Vector3(.5,.7,.5)),globalCloud=new GlobalCloudDisplay();radiation.attachSky(globalCloud.texture);globalCloud.attach(s,radiation.displaySun,radiation.moonUniform);const view=new VehicleView(c,()=>0),v=new VehiclePresentation(s,radiation.radialUniform);let frameId=0;
const step=(state,origin,dt,mode,orbit)=>{const plan=planVehiclePresentation({frameId:++frameId,generation:v.generation,mode,observationView:!!v.model.observationView});const C=view.prepareVehicle(state,origin,dt,mode,orbit,v.model.camera,v.generation);v.prepareFrame(plan,{frameId,mode,state,origin,camera:c,dt});radiation.prepareView(c,C);return C;};
let count=0;const check=(x,msg)=>{count++;assert(x,msg);};
const q=new T.Quaternion(),p=new T.Vector3(),dir=new T.Vector3(),origin=new T.Vector3(),Y=new T.Vector3(0,1,0),Z=new T.Vector3(0,0,1);
const f={pos:p,q,agl:0,altitude:0};
for(const [label,up] of [['pole',Y],['coast',new T.Vector3(1,.6,.3).normalize()]]){
 for(const h of [100,3500,7900,400000]){p.copy(up).multiplyScalar(R+h);f.agl=h;f.altitude=h;origin.copy(p);
  for(const mode of [0,1,2])for(const dist of (mode===2?[25,3000,22e6]:[0])){
   const returned=step(f,origin,1/60,mode,{azimuth:1.15,elevation:.21,distance:dist});
   const C=dir.copy(c.position).add(origin);check(C.length()>R,'camera through surface '+label);
   check(Math.abs(c.quaternion.length()-1)<1e-9,'non-unit camera orientation');
   check(Number.isFinite(c.position.x+c.position.y+c.position.z),'nonfinite pos');
   check(returned.distanceTo(C)<1e-7,'floating origin mismatch');
   check(radiation.sky.material.uniforms.uRadial.value.distanceTo(C.normalize())<1.e-10,'sky observer incorrect');
   check(v.cockpit.visible===(mode===1),'cockpit visibility');
   check(v.plane.visible===(mode!==1),'airframe visibility');
   if(mode===2&&dist===22e6){const aim=new T.Vector3(0,0,-1).applyQuaternion(c.quaternion);
    check(aim.dot(C)>-.999999?false:true,'far camera does not center globe');}
  }
 }
}
// Equatorial east is -Z at longitude zero; use a known aircraft-independent anchor.
q.identity();p.set(R+3500,0,0);f.agl=f.altitude=3500;origin.copy(p);
step(f,origin,1/60,2,{azimuth:Math.PI/2,elevation:0,distance:28});
check(c.position.distanceTo(new T.Vector3(0,0,-28))<1e-6,'east orbit direction');
// Continuous orientation, no 180-degree jumps during a complete roll/loop. Cockpit
// is rigid; chase is damped and also tested. Relative quaternion sign is immaterial.
for(const mode of [0,1])for(const axis of [Z,new T.Vector3(1,0,0)]){
 q.identity();step(f,origin,0,mode,{});const last=c.quaternion.clone();
 for(let a=1;a<=494;a++){q.setFromAxisAngle(axis,a*Math.PI/180);step(f,origin,1/60,mode,{});
 check(last.angleTo(c.quaternion)<.045,'camera jumped through loop/roll '+mode);last.copy(c.quaternion);}
}
for(const object of [...v.plane.children,...v.cockpit.children]){
 const g=object.geometry,P=g.getAttribute('position');check(g.index.count>0 && g.index.count%3===0,'bad draw indexes');
 check(g.index.array.every(j=>j>=0&&j<P.count),'out of range vertex index');
 for(const n of ['position','normal','color'])check(g.getAttribute(n).array.every(Number.isFinite),n+' NaN');
}
v.dispose();radiation.dispose();globalCloud.dispose();check(s.children.length===0,'resource disposal');
console.log('Visuals: '+count+' assertions passed (camera poses, pole, near/orbit, roll/loops, materials).');
