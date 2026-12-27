import {WeatherPresentation} from '../../weather-presentation.js';
// Browser-independent tests on the production optical state, material and tile.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as T from '../../vendor/three.module.min.js';
import {WeatherSystem} from '../../weather.js';
import {RadiationDisplay} from '../../radiation-display.js';import {GlobalCloudDisplay} from '../../global-cloud-display.js';
const R=6371000,seed=1234,sc=new T.Scene(),cam=new T.PerspectiveCamera(65,16/9,.18,1e8);
const wx=new WeatherSystem(seed),wxDisplay=new WeatherPresentation(sc,wx),radiation=new RadiationDisplay(sc,new T.Vector3(1,0,0)),globalCloud=new GlobalCloudDisplay();
radiation.attachSky(globalCloud.texture);globalCloud.attach(sc,radiation.displaySun,radiation.moonUniform);wxDisplay.bindCloudMaterial(globalCloud.bindings);
const p=new T.Vector3(),u=new T.Vector3(),out={},regimes={},sites={},a=wxDisplay._optics;
function snap(P,t=120,im=0){wxDisplay.visualState(P,t,0,false);return {...wxDisplay.visualState(P,t,0,true,im)};}
for(let i=0;i<12048;++i){
 const Y=(i+.5)*2/12048-1,theta=2.399963229728653*i,c=Math.sqrt(1-Y*Y);u.set(c*Math.cos(theta),Y,c*Math.sin(theta));
 const w=snap(p.copy(u).multiplyScalar(R+55));regimes[w.label]=(regimes[w.label]||0)+1;
 for(const k of ['fog','haze','immersion','cloudiness','precipitation','humidity','storm'])assert(w[k]>=0&&w[k]<=1+1e-12);
 if(!sites[w.label]&&((w.label!=='雾'||w.fog>.85)&&(w.label!=='少云'||(w.cloudiness>.30&&w.cloudiness<.52))))sites[w.label]=p.toArray();
}
for(const label of ['晴朗','少云','阴天','阵雨','雷暴','雾'])assert(regimes[label]>50,label);
out.regimesAt55m=regimes;
// Actual nonconstant cloud tile: even at layer centre some places are clear;
// cloudiness alone, altitude band alone, or a camera-attached fog box cannot pass.
let thick=0,empty=0,minD=1,maxD=0;let layerSite=null;
for(let i=0;i<1010;i++){
 const Y=2*(i+.5)/1010-1,c=Math.sqrt(1-Y*Y),az=2.3999632297*i;p.set(c*Math.cos(az),Y,c*Math.sin(az)).multiplyScalar(R+4900);
 const w=snap(p);minD=Math.min(minD,w.deck);maxD=Math.max(maxD,w.deck);if(w.deck<.03)empty++;if(w.deck>.7){thick++;if(!layerSite)layerSite=p.toArray();}
}
assert(empty>100&&thick>100&&minD<.001&&maxD>.90);out.midDeck={tested:1010,clear:empty,dense:thick,minD,maxD};
assert(sites['雾']);u.fromArray(sites['雾']).normalize();let w=snap(p.copy(u).multiplyScalar(R+55));assert(w.fog>.85&&w.visibility<460&&w.label==='雾');out.fog55m={fog:w.fog,visibility:w.visibility};
w=snap(p.copy(u).multiplyScalar(R+750));assert.equal(w.fog,0);
u.fromArray(layerSite).normalize();let maxChange=0,last=null;const traverse=[];
for(let alt=4000;alt<=5900;alt+=10){w=snap(p.copy(u).multiplyScalar(R+alt));if(last!==null)maxChange=Math.max(maxChange,Math.abs(last-w.immersion));last=w.immersion;if(alt%100===0)traverse.push([alt,+w.immersion.toFixed(3),+w.visibility.toFixed(1)]);}
assert(maxChange<.028);out.middleTraversal={maxJumpAt10m:maxChange,station100m:traverse};
u.fromArray(sites['晴朗']).normalize();p.copy(u).multiplyScalar(R+2500);
let fast=0;wxDisplay.visualState(p,600,0,false);for(let i=0;i<60;i++) {w=wxDisplay.visualState(p,600,1/60,true,0);assert.equal(w.immersion,0);}
const pre={...w},oldWind=wx.sample(p,600);for(let i=0;i<180;i++){let prev=w.immersion;w=wxDisplay.visualState(p,600,1/60,true,1);fast=Math.max(fast,w.immersion-prev);}
assert(w.immersion>.99&&w.visibility<90&&w.haze>.95&&fast<.04);assert.deepEqual(wx.sample(p,600),oldWind);
out.volumeEntry={preVisibility:pre.visibility,fullVisibility:w.visibility,maxStepAt60Hz:fast};
// Pause with the camera unmoved must not continue optical interpolation.
const paused={...w};for(let i=0;i<40;i++)wxDisplay.visualState(p,600,0,true,0);assert.deepEqual(wxDisplay._optics,paused);
wxDisplay.bindSkyOptics(radiation.sky.material,w,'low');assert.equal(radiation.sky.material.uniforms.uOptShaftGain.value,0);
wxDisplay.bindSkyOptics(radiation.sky.material,w,'standard');assert.equal(radiation.sky.material.uniforms.uOptShaftGain.value,.82);
assert.equal(radiation.sky.material.uniforms.uOptCloud.value,globalCloud.middle.material.uniforms.uCloud.value);
wxDisplay.visualState(p,600,1/60,false,1);wxDisplay.bindSkyOptics(radiation.sky.material);assert.equal(wxDisplay._optics.immersion,0);assert.equal(wxDisplay._optics.haze,0);assert.equal(radiation.sky.material.uniforms.uOptShaftGain.value,0);
w=snap(p.copy(u).multiplyScalar(R+400000),600,1);assert.equal(w.haze,0);assert.equal(w.immersion,0);assert.equal(w.cloudiness,0);assert.equal(w.label,'太空');
// The eye is aloft while the craft is under rain; no orbital local rain streaks.
const stormPos=new T.Vector3().fromArray(sites['雷暴']),flight={pos:stormPos,time:120,vel:new T.Vector3()};
cam.position.set(0,0,0);wxDisplay.update(flight,stormPos,1/60,2,cam,true,wx.sample(stormPos,120));assert(wxDisplay.rain.visible);
cam.position.copy(stormPos).normalize().multiplyScalar(400000);wxDisplay.update(flight,stormPos,1/60,2,cam,true,wx.sample(stormPos,120));assert(!wxDisplay.rain.visible);
out.source='Production WeatherSystem, actual 256² DataTexture and visual material; independent of solver wind. Labels are screenshot-selection conveniences, not weather transition gates.';
out.scenarioSites={...sites,midCloud:layerSite};if(process.argv[2])fs.writeFileSync(process.argv[2],JSON.stringify(out,null,2));
console.log(JSON.stringify({...out,scenarioSites:'recorded'},null,1));radiation.dispose();wxDisplay.dispose();globalCloud.dispose();
