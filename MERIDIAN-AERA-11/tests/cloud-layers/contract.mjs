import {lowDeckBounds} from '../../cloud-deck-regimes.js';
import {CloudVolumes} from '../../cloud-volumes.js';
import {WeatherPresentation} from '../../weather-presentation.js';
// No aircraft or flight profile is exercised by these tests. Validates environment-only lifecycle.
import assert from 'node:assert/strict';
import * as T from '../../vendor/three.module.min.js';
import {RadiationDisplay} from '../../radiation-display.js';import {GlobalCloudDisplay} from '../../global-cloud-display.js';
import {WeatherSystem} from '../../weather.js';
import {highCloudM,tropopauseM,atmosphereLabel,LOW_CLOUD_M,MID_CLOUD_M} from '../../atmosphere.js';
const sc=new T.Scene(),cam=new T.PerspectiveCamera(67,1,.18,1e8),radiation=new RadiationDisplay(sc,new T.Vector3(1,0,0)),globalCloud=new GlobalCloudDisplay(),w=new WeatherSystem(1234),wDisplay=new WeatherPresentation(sc,w);radiation.attachSky(globalCloud.texture);globalCloud.attach(sc,radiation.displaySun,radiation.moonUniform);
const {low,middle,high}=globalCloud,g=low.geometry,tex=middle.material.uniforms.uCloud.value;
assert.equal(g,high.geometry);assert.equal(low.parent,middle);assert.equal(high.parent,middle);
for(const ob of [low,high]){assert.equal(tex,ob.material.uniforms.uCloud.value);assert.ok(!ob.geometry.attributes.normal&&!ob.geometry.attributes.uv);}
// Each index range must include both surfaces with opposite winding.
for(const geo of [g,middle.geometry]){
 const {angles,ringEnd,sides}=geo.userData,p=geo.attributes.position,idx=geo.index.array;
 const nv=1+sides*angles.length;
 assert(angles[0]*6371000<=450.01);
 assert.equal(p.count,2*nv);
 let last=0;
 for(const end of ringEnd){assert(end>last&&end%6===0);last=end}
 assert.equal(last,idx.length);
 const a=new T.Vector3(),b=a.clone(),c=a.clone();
 for(let i=0;i<idx.length;i+=6){
   for(let k=0;k<3;k++)assert.equal(idx[i+k]-nv,idx[i+5-k]);
   a.fromBufferAttribute(p,idx[i]);b.fromBufferAttribute(p,idx[i+1]);c.fromBufferAttribute(p,idx[i+2]);
   assert(b.sub(a).cross(c.sub(a)).dot(a)>0,'reversed or collapsed outer triangle');
 }
}
const scBounds=lowDeckBounds({x:1,y:0,z:0},.8,.92),stBounds=lowDeckBounds({x:0,y:1,z:0},.8,.92);
assert(scBounds.baseM<1550&&scBounds.topM>2100&&scBounds.topM<2510);
assert(stBounds.baseM>810&&stBounds.baseM<1115&&stBounds.topM>1115&&stBounds.topM<1550);
const shared=globalCloud.billows;let releases=0;
shared.addEventListener('dispose',()=>releases++);
assert(shared.isData3DTexture&&shared.image.depth===64);
for(const ob of [low,middle,high]){
 assert.equal(ob.material.uniforms.uDeckBillows.value,shared);
 assert(ob.material.fragmentShader.includes('meridianDeckVolume('));
}
const local=new CloudVolumes(sc,radiation.displaySun,w,{cloudTile:tex,billows:shared});
assert.equal(local.billows,shared);local.dispose();assert.equal(releases,0);
assert.equal(LOW_CLOUD_M,1550);assert.equal(MID_CLOUD_M,4900);
for(const sin of [-1,-.55,0,.55,1]){assert(highCloudM(sin)>MID_CLOUD_M&&highCloudM(sin)<tropopauseM(sin));assert.equal(atmosphereLabel(tropopauseM(sin)-1,sin),'对流层');assert.equal(atmosphereLabel(tropopauseM(sin)+1,sin),'平流层');}
for(const [alt,band] of [[-20,'海面以下'],[20000,'平流层'],[77000,'中间层'],[400000,'热层'],[800000,'外逸层']])assert.equal(atmosphereLabel(alt,.42),band);
assert.ok(wDisplay.bindCloudMaterial(globalCloud.bindings));const mats=[low,middle,high].map(o=>o.material);
for(const m of mats)assert(m.uniforms.wxAxis.value===w.axes);
const ordered=()=>[low,middle,high].sort((a,b)=>a.renderOrder-b.renderOrder).map(c=>c===low?'L':c===high?'H':'M').join('');
let prevCount=0;
for(const [h,expect] of [[500,'HML'],[4000,'HML'],[10000,'HLM'],[20000,'LMH'],[400000,'LMH']]){
 const U=new T.Vector3(.8,.35,.3).normalize(),C=U.clone().multiplyScalar(6371000+h);globalCloud.prepareView(C,new T.Vector3(),0);
 for(const cap of [g,middle.geometry]){
   assert.equal(cap.drawRange.start+cap.drawRange.count,cap.index.count);
   assert.equal(cap.index.array.at(-1),0,'central triangle is drawn last');
 }
 assert.equal(ordered(),expect);assert(g.drawRange.count>=prevCount&&g.drawRange.count<=g.index.count);prevCount=g.drawRange.count;
 const poles=new T.Vector3(0,1,0).applyQuaternion(low.quaternion);assert(poles.distanceTo(U)<1e-12);assert(high.quaternion.angleTo(low.quaternion)<1e-7);
}
let previousFade=1;
for(const h of [0,500,70000,80000,105000,140000,159500,160000,400000]){
 globalCloud.prepareView(new T.Vector3(6371000+h,0,0),new T.Vector3(),0);const fade=low.material.uniforms.uDeckAlpha.value;
 assert(fade<=previousFade&&fade>=0);assert.equal(low.visible,h<160000);assert.equal(high.visible,h<160000);assert.equal(high.material.uniforms.uDeckAlpha.value,fade);
 if(h>70000&&h<160000)assert(fade>0&&fade<1);previousFade=fade;
}
globalCloud.prepareView(new T.Vector3(6371500,0,0),new T.Vector3(),0);
wDisplay.update(null,null,0,0,null,false);assert(mats.every(m=>!m.visible));wDisplay.update(null,null,0,0,null,true);assert(mats.every(m=>m.visible));middle.visible=false;
let draws=0;sc.traverseVisible(o=>{if([low,middle,high].includes(o))draws++;});assert.equal(draws,0,'underwater parent should hide all 3');middle.visible=true;
wDisplay.dispose();assert(mats.every(m=>!m.uniforms.wxAxis));let gd=0,td=0;g.addEventListener('dispose',()=>gd++);tex.addEventListener('dispose',()=>td++);radiation.dispose();globalCloud.dispose();
assert.equal(releases,1,'shared 3D cloud texture must be disposed by its owner once');
assert.equal(gd,1,'shared cap disposed more than once');assert.equal(td,1,'shared noise texture disposed more than once');assert.equal(sc.children.length,0);
console.log('PASS: layer heights/latitude bands; bounded cap shared geometry/texture; camera-relative orient and draw order; weather on/off; underwater; single-dispose/restore.');
