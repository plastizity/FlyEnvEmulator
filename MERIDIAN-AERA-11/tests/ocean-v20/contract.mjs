// Production Three terrain path: V20 chart transport/precision and state separation.
import * as T from '../../vendor/three.module.min.js';import{R}from'../../terrain.js';import{surfaceFixture}from'../environment-owner-fixture.mjs';import{WeatherSystem}from'../../weather.js';import{sampleOceanWaves}from'../../ocean-waves.js';import assert from'node:assert/strict';import fs from'node:fs';
const S=new T.Scene(),w=new WeatherSystem(1234),chartSurface=surfaceFixture(S,new T.Vector3(.35,.80,.12)),chartTerra=chartSurface.terra,chartU=chartTerra.material.uniforms,RNG=[new T.Vector3(.82,.51,-.25),new T.Vector3(-1,0,0.0000000001),new T.Vector3(.0001,.99999,.0003)].map(x=>x.normalize());
const dist=(a,b)=>{let d=a-b;return Math.abs(d-Math.round(d));},charts=[[[ -.123,.707,-.696],[-.535,.552,.640],3900,1.7,-12.8],[[.631,-.205,.749],[.382,.916,-.112],660,-1.6,-5.7],[[-.535,.552,.640],[.402,.791,-.457],72,.33,-1.38]],res={};let maxRebaseUV=0,maxBoundaryUV=0;const terrainSource=chartTerra.material.fragmentShader;
for(const n of RNG){const pos=n.clone().multiplyScalar(R+655),truePt=n.clone().multiplyScalar(R),timestamp=6404.1;const ref=[];
 for(const offset of [new T.Vector3(),new T.Vector3(127,-239,61),new T.Vector3(-3300,2209,1231)]){const origin=pos.clone().add(offset);chartSurface.prepare(pos,origin,timestamp,false);const vals=[...chartU.uSeaChart01.value.toArray(),...chartU.uSeaChart2.value.toArray()];
  const xyz=truePt.clone().sub(origin);
  for(let j=0;j<3;j++){const c=charts[j];for(let k=0;k<2;k++){const abs=vals[2*j+k]+xyz.dot(new T.Vector3(...c[k]))/c[2];const key=2*j+k;
    if(!offset.lengthSq())ref[key]=abs;else maxRebaseUV=Math.max(maxRebaseUV,dist(abs,ref[key]));}}
 }
 const stamps=[];for(const Tm of [31.999,32.001,86399.999,86400.001]){chartSurface.prepare(pos,pos,Tm,false);stamps.push([...chartU.uSeaChart01.value.toArray(),...chartU.uSeaChart2.value.toArray()]);}
 for(const step of [0,2])for(let j=0;j<6;j++)maxBoundaryUV=Math.max(maxBoundaryUV,dist(stamps[step+1][j],stamps[step][j]+.002*charts[j>>1][3+(j%2)]/charts[j>>1][2]));
}
assert(maxRebaseUV<1e-8&&maxBoundaryUV<1e-8);res.chart={maxRebaseUnitCycleError:maxRebaseUV,clockFractionErrorAcross32and86400s:maxBoundaryUV};
const im=chartU.uSeaAtlas.value.image;assert(im.width===256&&im.height===256&&chartU.uSeaAtlas.value.generateMipmaps&&chartU.uSeaAtlas.value.wrapS===T.RepeatWrapping&&chartU.uSeaAtlas.value.wrapT===T.RepeatWrapping);assert.equal(chartU.uSeaAtlas.value.minFilter,T.LinearMipmapLinearFilter);const sums=[0,0,0,0],sq=[0,0,0,0];for(let k=0;k<im.data.length;k++){sums[k%4]+=im.data[k];sq[k%4]+=im.data[k]**2;}const means=sums.map(n=>n/(256*256)),std=sq.map((n,k)=>Math.sqrt(n/(256*256)-means[k]**2));assert(means.slice(0,2).every(x=>x>124&&x<131));assert(std.every(x=>x>28));
res.atlas={dimensions:[im.width,im.height],cpuBytes:im.data.length,gpuBytesWithMipChain:(256**2*4)*4/3-4/3,means,std,perFrameTextureUploads:0};
chartSurface.dispose();
const surface=surfaceFixture(S,new T.Vector3(.35,.80,.12),w),t=surface.terra,hydro=surface.hydrosphere,u=t.material.uniforms;
const hydroOnly=(wx,on,p,tm,quality='standard')=>{const ef=surface.stamp(p,p,tm,on,quality);hydro.prepare(ef,p,p,surface.source,()=>{});};
const n=w.frontDirection(1,60),p=n.clone().multiplyScalar(R+900),q=n.clone().multiplyScalar(R+8500),off=n.clone().multiplyScalar(R+400000),before=sampleOceanWaves(n,60,{});let calls=0;const sample=w.sample.bind(w);w.sample=(...args)=>{calls++;return sample(...args);};
hydroOnly(w,true,p,60);const g=u.uSeaState.value;assert(g>.55);const wind=u.uSeaWind.value.clone();assert(Math.abs(wind.dot(n))<1e-10);
hydroOnly(w,true,q,60);assert.equal(calls-3*hydro.regionalDiagnostics().counts.actualSeaSamples,3);assert.equal(u.uSeaState.value,g);assert(u.uSeaWind.value.distanceTo(wind)<1e-10);
for(let i=0;i<61;i++)hydroOnly(w,true,p,60+i/60);const localCalls=calls-3*hydro.regionalDiagnostics().counts.actualSeaSamples;assert(localCalls<=6);
hydroOnly(w,false,p,61,'low');assert(Math.abs(u.uSeaState.value-g)<.01);hydroOnly(w,false,p,71,'low');assert.equal(u.uSeaState.value,.35);assert.equal(u.uSeaQuality.value,0);assert.equal(u.uSeaWind.value.lengthSq(),0);
assert(hydro.regionalDiagnostics().counts.actualSeaSamples<=1156+2*64);const afterCalls=calls;hydroOnly(w,true,off,72);assert.equal(calls,afterCalls);assert.deepEqual(sampleOceanWaves(n,60,{}),before);
res.state={stormRoughness:g,calmRoughness:.35,extraLocalWeatherCallsIn61Frames:localCalls-3,regionalRawSamples:hydro.regionalDiagnostics().counts.actualSeaSamples,regionalPositiveNodeBound:hydro.regionalDiagnostics().counts.actualSeaSamples<=1156+2*64,cameraAltitudeIndependence:true,polarChartTest:true,unchangedLegacyWave:before.height};
assert(terrainSource.includes('farOcean(')&&terrainSource.includes('seaNormal=normalize(seaNormal-slope)'));assert.equal(t.material.fragmentShader,terrainSource);assert.equal(t.material.transparent,false);
surface.dispose();assert.equal(S.children.length,0);console.log(JSON.stringify(res,null,2));if(process.argv[2])fs.writeFileSync(process.argv[2],JSON.stringify(res,null,2)+'\n');
