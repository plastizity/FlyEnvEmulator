import {WeatherPresentation} from '../../weather-presentation.js';
// Deterministic synthetic climate verification; does not load/change vehicle
// models, dispatch tasks or call a weather service.
import * as T from '../../vendor/three.module.min.js';import {WeatherSystem,cloudPresence} from '../../weather.js';
import assert from 'node:assert/strict';import fs from 'node:fs';
const R=6371000,D=Math.PI/180,PI=Math.PI,V=(...v)=>new T.Vector3(...v),calm=(x,y,t)=>assert(Math.abs(x-y)<t);
const norm=(lat,lon)=>V(Math.cos(lat)*Math.cos(lon),Math.sin(lat),-Math.cos(lat)*Math.sin(lon));
const res={dimensions:'metres, seconds, m/s, simulated mm/h; area-weighted grid, not a real weather forecast'};
const p=V(),q=V(),u=V(),z=V();
const seeds=[7,41,777,202610],samples=[],windRows=[],bandRows=[];
let n=0;const test=(label,fn)=>{fn();console.log('✓',++n,label);};
test('true zero cloud, large contiguous components, great-circle traverses, seed variance',()=>{
 const W=216,H=108,da=2*PI/W,db=PI/H;res.clearSectors=[];
 for(const seed of seeds){
  const w=new WeatherSystem(seed),wDisplay=new WeatherPresentation(null,w),cells=new Uint8Array(W*H),areas=new Float64Array(H),counts={};
  for(let j=0;j<H;j++){const lat=-PI/2+(j+.5)*db;areas[j]=da*(Math.sin(lat+db/2)-Math.sin(lat-db/2))/(4*PI);
   for(let i=0;i<W;i++){const r=w.sample(p.copy(norm(lat,da*i-PI)).multiplyScalar(R+650),300,w.current);
    assert(r.cloudPresence===cloudPresence(r.humidity));cells[j*W+i]=r.cloudPresence===0?1:0;
    if(cells[j*W+i])assert.equal(r.cloudiness,0);counts[r.label]=(counts[r.label]||0)+1;
  }}
  const total=cells.reduce((sum,v,k)=>sum+v*areas[Math.floor(k/W)],0),visit=new Uint8Array(W*H),queue=new Int32Array(W*H);let maxPatch=0,components=0;
  for(let k=0;k<cells.length;k++){if(!cells[k]||visit[k])continue;components++;let h=0,t=1,area=0;queue[0]=k;visit[k]=1;
   while(h<t){const id=queue[h++],j=Math.floor(id/W),i=id%W;area+=areas[j];
    for(const adj of [j*W+(i+W-1)%W,j*W+(i+1)%W,id-W,id+W])if(adj>=0&&adj<cells.length&&cells[adj]&&!visit[adj]){queue[t++]=adj;visit[adj]=1;}
   }maxPatch=Math.max(maxPatch,area);
  }
  let longest={km:0},minWet=1,maxWet=0;const dist=2*PI*(R/1000)/1440;
  for(let j=0;j<48;j++){const b=(j+.5)*2/48-1,th=j*2.399963229728653,axis=norm(Math.asin(b),th),first=V().crossVectors(axis,Math.abs(axis.y)<.9?V(0,1,0):V(1,0,0)).normalize(),second=V().crossVectors(axis,first).normalize();
   let run=0;const clear=new Uint8Array(1440);
   for(let i=0;i<1440;i++){const a=2*PI*i/1440;p.copy(first).multiplyScalar(Math.cos(a)).addScaledVector(second,Math.sin(a)).multiplyScalar(R+650);
    const r=w.sample(p,300,w.current);clear[i]=r.cloudPresence===0?1:0;minWet=Math.min(minWet,r.cloudPresence);maxWet=Math.max(maxWet,r.cloudPresence);}
   for(let i=0;i<2880;i++){run=clear[i%1440]?Math.min(1440,run+1):0;const km=(run-1)*dist;if(km>longest.km)longest={km,route:j,endSample:i%1440};}
  }
  assert(total>.12&&total<.58,'sky area '+total);assert(maxPatch>.004,'clear should not be isolated pinholes: '+maxPatch);assert(longest.km>1500);assert.equal(minWet,0);assert.equal(maxWet,1);
  res.clearSectors.push({seed,weightedFraction:total,components,largestComponentEarthFraction:maxPatch,largestComponentMillionKm2:(4*PI*(R/1000)**2)*maxPatch/1e6,longestSampledClearGreatCircleKm:longest.km,labels:counts});
  bandRows.push(w.layout);wDisplay.dispose();
 }
 assert(new Set(res.clearSectors.map(k=>k.weightedFraction.toFixed(3))).size>=3);
});
test('seed changes gust/rain spatial widths, coast centres; same-time probe history does not',()=>{
 const w=new WeatherSystem(41),wDisplay=new WeatherPresentation(null,w),k=new WeatherSystem(41),kDisplay=new WeatherPresentation(null,k),f=new WeatherSystem(42);assert.deepEqual(w.layout,k.layout);assert.notDeepEqual(w.layout,f.layout);
 const pt=w.frontDirection(1,317.3,V()).multiplyScalar(R+285);const saved=w.sample(pt,317.3);for(let i=0;i<1800;i++)w.sample(p.set(Math.cos(i*.04),.3,Math.sin(i*.04)).normalize().multiplyScalar(R+60000*i),91+i*7200,w.current);
 assert.deepEqual(w.sample(pt,317.3),saved);assert.deepEqual(k.sample(pt,317.3),saved);
 for(let i=0;i<3;i++)assert.deepEqual(w.frontDirection(i,317.3,V()),k.frontDirection(i,317.3,V()));
 function snap(a){a.visualState(pt,317.3,0,false);return {...a.visualState(pt,317.3,0,true)};}
 assert.deepEqual(snap(wDisplay),snap(kDisplay));res.seedDimensions=bandRows;
 for(const v of [wDisplay,kDisplay])v.dispose();
});
test('seamless wet fronts, local downbursts and gusts, heavy rain, cloud associations and altitude clearing',()=>{
 let maxRate=0,maxWind=0,maxGust=0,minVis=1e8,mins=1e8,maxs=-1e8,maxTimeDelta=0,maxSpaceDelta=0,extremeCount=0,maxVertical=0;
 const vals=[];for(let seed=0;seed<96;seed++){
  const w=new WeatherSystem(seed),wDisplay=new WeatherPresentation(null,w);let seedMax=0;
  for(let t=0;t<160;t+=2){const n=w.frontDirection(1,t,V()),P=n.clone().multiplyScalar(R+110),a=w.sample(P,t),b=w.sample(P,t+.02);
   assert.equal(a.wind.distanceTo(w.sample(P,t).wind),0);assert(a.extreme>.90&&a.rainRate>55&&a.precipitation>.93&&a.cloudPresence===1);
   maxTimeDelta=Math.max(maxTimeDelta,a.wind.distanceTo(b.wind));maxSpaceDelta=Math.max(maxSpaceDelta,a.wind.distanceTo(w.sample(P.clone().add(V(1.5,-.7,.6)),t).wind));
   maxWind=Math.max(maxWind,a.wind.length());maxRate=Math.max(maxRate,a.rainRate);maxGust=Math.max(maxGust,a.gust);minVis=Math.min(minVis,a.visibility);
   maxVertical=Math.max(maxVertical,Math.abs(a.verticalWind));seedMax=Math.max(seedMax,a.wind.length());extremeCount++;calm(a.wind.dot(n),a.verticalWind,1e-11);
   const h=w.sample(p.copy(n).multiplyScalar(R+5000),t);maxVertical=Math.max(maxVertical,Math.abs(h.verticalWind));
   const clear=w.sample(p.copy(n).multiplyScalar(R+11000),t),orbit=w.sample(p.copy(n).multiplyScalar(R+4e5),t);
   assert.equal(clear.precipitation,0);assert.equal(clear.rainRate,0);assert.equal(clear.extreme,0);assert.equal(orbit.wind.length(),0);
  }
  vals.push(seedMax);wDisplay.dispose();
 }
 assert(maxRate>96&&maxRate<128);assert(maxWind>25&&maxWind<43);assert(maxGust>10&&maxGust<42);assert(maxVertical>5&&maxVertical<=11);assert(minVis>350&&minVis<750);assert(maxTimeDelta<.36&&maxSpaceDelta<.22);
 vals.sort((a,b)=>a-b);res.extreme={extremeCount,seedCount:96,minVisibilityM:minVis,maxWindMS:maxWind,maxHorizontalGustExcessMS:maxGust,maxAbsVerticalMS:maxVertical,maxRainRateMMH:maxRate,nearSurfaceSeedPeakWindMedian:vals[48],maxWindDeltaOver20ms:maxTimeDelta,maxWindDeltaOver1p8m:maxSpaceDelta};
});
test('cloud backtrace and deterministic true spherical translation agree with steering velocity at three layer altitudes',()=>{
 const w=new WeatherSystem(7),wDisplay=new WeatherPresentation(null,w);let maxSpeedErr=0,maxBackErr=0,maxUniformErr=0,avgAlignment=0,N=0;
 for(const h of [1550,4900,10050])for(let i=0;i<520;i++){
  const y=2*(i+.5)/520-1,dir=norm(Math.asin(y),i*2.399963229728653),t=i*597.43,wp=w.advectNormal(dir,t,h,V()),ret=w.advectNormal(wp,t,h,V(),true),next=w.advectNormal(dir,t+.25,h,V()),vel=next.sub(wp).multiplyScalar((R+h)/.25);
  const steer=w.steeringWindAt(wp,h,V());maxBackErr=Math.max(maxBackErr,dir.distanceTo(ret));maxSpeedErr=Math.max(maxSpeedErr,steer.distanceTo(vel));w._setTime(t);
  const quat=(h===1550?w._qLow:h===4900?w._qMid:w._qHigh).value;const stored=wp.clone().applyQuaternion(new T.Quaternion(...quat.toArray()));maxUniformErr=Math.max(maxUniformErr,stored.distanceTo(ret));
  const s=w.sample(p.copy(wp).multiplyScalar(R+h),t,w.current);if(s.cloudPresence<.02&&steer.length()>3){avgAlignment+=steer.normalize().dot(s.wind.clone().normalize());N++;}
 }
 assert(maxBackErr<2e-14&&maxUniformErr<2e-14&&maxSpeedErr<.00012&&avgAlignment/N>.85);
 res.transport={maxNormalRoundtripError:maxBackErr,maxRenderQuatVsBacktraceError:maxUniformErr,maxVelocityErrorMS:maxSpeedErr,clearSkyMeanWindCosine:avgAlignment/N,clearSamples:N};wDisplay.dispose();
});
test('same packet drives camera optical feedback, local rain and bounded cloud light; pause/off/underwater/space cleanly gate',()=>{
 const scene=new T.Scene(),w=new WeatherSystem(41),wDisplay=new WeatherPresentation(scene,w),cam=new T.PerspectiveCamera(),n=w.frontDirection(1,60,V()),P=n.clone().multiplyScalar(R+150);
 const m=new T.ShaderMaterial({vertexShader:'void main(){vNormal=normalize(position);}',fragmentShader:'void main(){float alpha=cov*1.;gl_FragColor=vec4(color,alpha);}'});
 const descriptor=Object.freeze({generation:1,root:m,secondary:Object.freeze([]),tile:null,isCurrent:()=>true});wDisplay.bindCloudMaterial(descriptor);const f={pos:P,time:60,vel:V()},s=w.sample(P,60),o=wDisplay.visualState(P,60,0,true);
 for(const k of ['extreme','gust','verticalWind','rainRate','cloudPresence'])calm(s[k],o[k],1e-9);
 wDisplay.update({...f,time:0},P,1/60,0,cam,true,s,60);assert.equal(w._initializedAt,60,'shared sim clock must override a reset craft clock');assert(wDisplay.rain.visible&&wDisplay.rain.geometry.drawRange.count<=840);assert(wDisplay.rain.material.uniforms.uRainLoad.value>.94);
 let maxSlope=0,last=0,peak=0,samplesOn=0,intervals=0;for(let i=0;i<9000;i++){w.sample(P,i*.02,w.current);const v=m.uniforms.wxGlow.value;assert(v>=0&&v<=1);if(i)maxSlope=Math.max(maxSlope,Math.abs(v-last)/.02);if(v>0)samplesOn++;if(v>0&&last===0)intervals++;last=v;peak=Math.max(peak,v);}
 assert(peak>.98&&maxSlope<1.5&&intervals<7&&samplesOn<1100);assert.match(m.fragmentShader,/smoothstep\(3000\.,10500\.,length\(vRelCamera\)\)/);
 const off=wDisplay.visualState(P,60,0,false);assert.equal(off.extreme+off.gust+off.verticalWind+off.rainRate+off.cloudPresence,0);
 wDisplay.update(f,P,0,0,cam,false,s);assert(!wDisplay.rain.visible);cam.position.copy(n).multiplyScalar(4e5);wDisplay.update(f,P,.016,2,cam,true,s);assert(!wDisplay.rain.visible);assert.equal(scene.children.length,1);
 res.cloudBloom={periodSeconds:w.layout.cellPulsePeriod,maxNormalizedSlopeSec:maxSlope,litSampleFraction:samplesOn/9000,intervalsOver180Sec:intervals,extraSceneObjects:0};wDisplay.dispose();m.dispose();
});
res.bounds='Connected components: 216×108 four-neighbour longitude-wrapped latitude/longitude raster with exact row area. Traverses: 48 great circles, 1,440 samples per circle; lengths characterize sampled continuous clear routes, not a guarantee every distant horizon ray is cloud-free. 96 seeds, 80 successive times per coastal core for extreme envelope.';
console.log(JSON.stringify(res,null,2));if(process.argv[2])fs.writeFileSync(process.argv[2],JSON.stringify(res,null,2));
