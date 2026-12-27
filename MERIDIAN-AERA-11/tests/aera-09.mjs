// Deterministic new material bands, native quality changes and AERA ownership.
import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.min.js';
import {createCloudDetailTexture,createCloudBillows} from '../cloud-optics.js';
import {CloudVolumes} from '../cloud-volumes.js';
import {GlobalCloudDisplay} from '../global-cloud-display.js';
import {WeatherSystem} from '../weather.js';
import {WeatherPresentation} from '../weather-presentation.js';
import {bindTerrainCloudShadow,shadowUniforms} from '../cloud-shadow.js';

const scene=new T.Scene(),sun=new T.Vector3(1,0,0),display=new GlobalCloudDisplay(),weather=new WeatherSystem(1234);
const descriptor=display.attach(scene,sun,{value:new T.Vector3(-1,0,0)});
const wx=new WeatherPresentation(scene,weather);
assert(wx.bindCloudMaterial(descriptor));
const volumes=new CloudVolumes(scene,sun,weather,{cloudTile:display.texture});
const material=new T.ShaderMaterial({uniforms:shadowUniforms(display.texture)});
const previous=material.uniforms.uCloudShape;
const shadow=bindTerrainCloudShadow(material,descriptor,volumes);
const shape=descriptor.root.uniforms.uCloudShape.value,volume=volumes.billows;
assert.equal(material.uniforms.uCloudShape.value,shape);
for (const m of descriptor.secondary)assert.equal(m.uniforms.uCloudShape.value,shape);
const frequencies={};
for(const [texture,clone,size] of [[shape,createCloudDetailTexture(),512],[volume,createCloudBillows(),64]]){
 const {data,width,height,depth=1}=texture.image;
 assert.equal(width,size);assert.equal(height,size);assert.equal(depth,size===512?1:64);
 assert.equal(texture.wrapS,T.RepeatWrapping);assert.equal(texture.wrapT,T.RepeatWrapping);
 if(depth>1)assert.equal(texture.wrapR,T.RepeatWrapping);
 assert.equal(texture.generateMipmaps,size===512);
 assert.equal(data.byteLength,1048576);assert.deepEqual(data,clone.image.data);
 const stats=Array.from({length:4},()=>new Set());
 for(let i=0;i<data.length;i++)stats[i%4].add(data[i]);
 frequencies[texture.name]=stats.map(x=>x.size);
 assert(stats.every(x=>x.size>128),'an optical channel lacks dynamic range');
 clone.dispose();
}
const eye=new T.Vector3(6371800,0,0);
for(const [detail,quality] of [[2,'economy'],[1,'balanced'],[0,'high'],[2,'economy']]){
 display.setDetail(detail);volumes.setQuality(quality);
 for(const m of [descriptor.root,...descriptor.secondary])assert.equal(m.uniforms.uDeckDetail.value,detail);
 for(const ob of volumes.group.children){
   assert.equal(ob.material.uniforms.uBillows.value,volume);
   assert.equal(!!ob.material.defines.COMPACT_VOLUME,quality!=='high');
 }
 shadow.update({enabled:true,quality,cameraWorld:eye});
 assert.equal(material.uniforms.uShadowGain.value>0,quality!=='economy');
}
shadow.update({enabled:true,quality:'adaptive',cameraWorld:eye});
assert.equal(material.uniforms.uShadowPerVertex.value,2);
for(const params of [{enabled:false,cameraWorld:eye},{enabled:true,cameraWorld:new T.Vector3(6550000,0,0)}]){
 shadow.update(params);assert.equal(material.uniforms.uShadowGain.value,0);
}
let released=0;for(const map of [shape,volume])map.addEventListener('dispose',()=>released++);
shadow.dispose();assert.equal(previous,material.uniforms.uCloudShape);
wx.dispose();volumes.dispose();volumes.dispose();display.dispose();display.dispose();material.dispose();
assert.equal(released,2);assert.equal(scene.children.length,0);
console.log('PASS AERA-09 cloud optics, channels, shared uniforms, detail changes, shadows and disposal',frequencies);
