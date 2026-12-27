// Exercise real regional air masses independently of the graphics driver.
// The columns remain fixed as the observer changes altitude or quality.
import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.min.js';
import {WeatherSystem} from '../weather.js';
import {CloudVolumes} from '../cloud-volumes.js';

const scene=new T.Scene(),weather=new WeatherSystem(893);
const volumes=new CloudVolumes(scene,new T.Vector3(1,0,0),weather);
const report={worldColumns:0,wetColumns:0,suppressedBelow:0,minimumHumidity:1,peakByTier:{}};
const eye=new T.Vector3();
function probe(tier,h){
 eye.setLength(6371000+h);
 volumes.setQuality(tier);
 volumes.update(eye,eye,0,true);
 const {visibleCells,maxCells}=volumes.stats;
 assert(visibleCells<=maxCells);
 report.peakByTier[tier]=Math.max(report.peakByTier[tier]||0,visibleCells);
 return volumes._live.filter(o=>o.where==='regional-crest').map(o=>{
    assert(o.wx.humidity>.62&&o.opacity>0&&o.base<o.top);
    report.minimumHumidity=Math.min(o.wx.humidity,report.minimumHumidity);
    return [o.id,o.base,o.top];
 });
}
try{
 for(let i=0;i<96;i++){
   const y=1-(2*i+1)/96,r=Math.sqrt(1-y*y),az=i*2.399963229728653;
   eye.set(r*Math.cos(az),y,r*Math.sin(az));
   const test=probe('high',3100);report.worldColumns++;
   for(const tier of ['economy','balanced']){
     const reduced=probe(tier,3100);
     for(const e of reduced)assert.deepEqual(e,test.find(f=>f[0]===e[0]));
   }
   if(!test.length)continue;
   report.wetColumns++;
   assert.deepEqual(probe('high',450),[]);
   report.suppressedBelow++;
   assert.deepEqual(probe('high',3100),test);
 }
 assert(report.wetColumns>0&&report.wetColumns<96);
 console.log(JSON.stringify(report));
}finally{volumes.dispose()}
assert.equal(scene.children.length,0);
