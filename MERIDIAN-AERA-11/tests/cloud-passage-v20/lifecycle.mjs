// Actual seeded cell across a full lifetime, not a contrived shader parameter demo.
import assert from 'node:assert/strict';import fs from 'node:fs';import path from 'node:path';
import * as T from '../../vendor/three.module.min.js';import {CloudVolumes} from '../../cloud-volumes.js';import {WeatherSystem} from '../../weather.js';
const out=path.resolve(process.argv[2]||'/tmp/mer-v20-passage-gpu');fs.mkdirSync(out,{recursive:true});process.chdir(out);const V=()=>new T.Vector3(),R=6371000,TWOPI=2*Math.PI;
const sc=new T.Scene(),wx=new WeatherSystem(1234),sun=V().set(.6,.75,.25).normalize(),vol=new CloudVolumes(sc,sun,wx),cam=new T.PerspectiveCamera(46,720/405,.18,1e8);vol.setQuality('high');
const phases=[.105,.25,.52,.78,.918],stages=['forming','growing','mature','eroding','dissipating'];const selected=new Set();
const raw=(n,x)=>{fs.writeFileSync(n,Buffer.from(x.buffer,x.byteOffset,x.byteLength));return n;},wr=(n,o)=>fs.writeFileSync(n,JSON.stringify(o,null,2));
let chosen,poses;
outer:for(let i=0;i<1900;i++){const y=1-2*((i*3271%1900)+.5)/1900,lon=i*2.3999632297,q=Math.sqrt(1-y*y),v=V().set(q*Math.cos(lon),y,q*Math.sin(lon)).multiplyScalar(R+2200);vol.update(v,v,680,true,cam);
 const cands=vol._live.filter(o=>o.type===2&&o.where==='regional'&&!selected.has(o.id)&&o.opacity>.42);
 for(const o of cands){selected.add(o.id);const a={id:o.id,seed:1234,dir:o.nominal.clone(),phase:o.phase,life:o.life,extent:o.extent,w:o.wNom},here=a.dir.clone().multiplyScalar(R+2000),valid=[];
  for(const phase of phases){const time=a.life*(2+phase-a.phase/TWOPI);vol.update(here,here,time,true,cam);const rec=vol.describeCenters().find(x=>x.id===a.id);
   if(!rec||rec.opacity<.10)break;valid.push(time);}
  if(valid.length===phases.length){chosen=a;poses=valid;break outer;}
 }}
assert(chosen,'No reproducible tower persisted through all five gated weather states');
function snapshot(o){const X=40,Y=36,Z=32,N=X*Y*Z,m=new Uint8Array(N);let cnt=0,sum=0,minY=1,maxY=0;for(let z=0;z<Z;z++)for(let y=0;y<Y;y++)for(let x=0;x<X;x++){const d=vol._field(o,x/(X-1),y/(Y-1),z/(Z-1));sum+=d;if(d<.12)continue;m[(z*Y+y)*X+x]=1;cnt++;minY=Math.min(minY,y/(Y-1));maxY=Math.max(maxY,y/(Y-1));}
 const q=new Int32Array(N),cc=[];for(let n=0;n<N;n++){if(!m[n])continue;m[n]=0;q[0]=n;let h=0,t=1;while(h<t){const k=q[h++],x=k%X,y=(k/X|0)%Y,z=k/(X*Y)|0;for(const n of [x?k-1:-1,x<X-1?k+1:-1,y?k-X:-1,y<Y-1?k+X:-1,z?k-X*Y:-1,z<Z-1?k+X*Y:-1])if(n>=0&&m[n]){m[n]=0;q[t++]=n;}}if(t>=12)cc.push(t);}
 return {densityMeanBeforeWeatherOpacity:sum/N,normalizedVoxelsAt012:cnt,componentsAt012:cc.sort((a,b)=>b-a),visibleDepthAt012M:(maxY-minY)*o.height,visibleVolumeAt012Km3:o.w*o.d*o.height*cnt/N/1e9};}
const rows=[],cases=[];for(let i=0;i<poses.length;i++){
 const t=poses[i],base=chosen.dir.clone().multiplyScalar(R+2200);vol.update(base,base,t,true,cam);const o=vol._live.find(x=>x.id===chosen.id),re=vol.describeCenters().find(x=>x.id===chosen.id);
 assert(o.tmpl===3&&o.lifecycleStage===stages[i]);assert(Math.abs(re.lifecyclePhase-phases[i])<1e-12);const d=vol._component(o,o.core);assert.equal(d,re.coreDensity);const sn=snapshot(o);
 const dir=o.up.clone(),x=o.x.clone(),z=o.z.clone();const ref=dir.clone().multiplyScalar(R+o.base+chosen.extent*.47),dist=Math.max(chosen.w*1.55,chosen.extent*1.92);
 const eye=ref.clone().addScaledVector(z,dist*.87).addScaledVector(x,dist*.48).addScaledVector(dir,dist*.08);
 sun.copy(dir).multiplyScalar(.53).addScaledVector(x,.76).addScaledVector(z,.28).normalize();
 cam.position.set(0,0,0);cam.up.copy(dir);cam.lookAt(ref.clone().sub(eye));cam.updateMatrixWorld(true);vol.update(eye,eye,t,true,cam);sc.updateMatrixWorld(true);
 const ob=vol.group.children.find(a=>a.visible&&a.name.endsWith('/ '+chosen.id));assert(ob,'cell not found at camera range '+stages[i]);const u={};for(const [n,h] of Object.entries(ob.material.uniforms)){const v=h.value;u[n]=v?.isTexture?'volume':v?.toArray?v.toArray():v;}
 const key='stage-'+stages[i],cmd={key:'volume',attrs:{position:{size:3,file:raw('pos.bin',vol.g.attributes.position.array)}},idx:raw('indices.bin',vol.g.index.array),indext:2,count:36,mode:'triangles',mvp:new T.Matrix4().multiplyMatrices(cam.matrixWorldInverse,ob.matrixWorld).toArray(),world:ob.matrixWorld.toArray(),u,double:false};
 wr(key+'.json',{projection:cam.projectionMatrix.toArray(),camera:[0,0,0],volume:cmd});cases.push({name:key});rows.push({stage:stages[i],phase:re.lifecyclePhase,weatherSeconds:t,recordedOpacity:re.opacity,coreDensity:d,templateEnvelopeDepthM:re.verticalExtent,footprintX:re.horizontalSpans[0],...sn});
}
const [a,b,m,e,d]=rows;assert(a.templateEnvelopeDepthM<m.templateEnvelopeDepthM*.92);assert(a.footprintX<m.footprintX*.96&&e.footprintX>m.footprintX);assert(d.densityMeanBeforeWeatherOpacity<m.densityMeanBeforeWeatherOpacity*.7);assert(d.normalizedVoxelsAt012<m.normalizedVoxelsAt012*.9);
assert.equal(m.componentsAt012.length,1);assert(d.componentsAt012.filter(q=>q>60).length>=2,'actual split at late stage');let max1=0;{const eye=chosen.dir.clone().multiplyScalar(R+2000),t=poses[4];vol.update(eye,eye,t,true,cam);let o=vol._live.find(o=>o.id===chosen.id);const samples=[];for(let i=0;i<1000;i++){const x=(i*.61803)%1,y=(i*.3713)%1,z=(i*.1967)%1;samples.push([x,y,z,vol._field(o,x,y,z)]);}
 vol.update(eye,eye,t+1,true,cam);o=vol._live.find(o=>o.id===chosen.id);for(const [x,y,z,d] of samples)max1=Math.max(max1,Math.abs(vol._field(o,x,y,z)-d));assert(max1<.042);}
const result={seed:1234,cell:chosen.id,template:'separately sculpted multi-column congestus',atlasBytes:vol.stats.atlasBytes,worldPosition:chosen.dir.toArray(),realSecondsPerLifetime:chosen.life,edgeFieldAtFixedNormalizedCoordinatesMaxChangeInOneSecond:max1,measurements:rows,componentCut:'six-connected, minimum 12 occupied voxels in 40×36×32, normalized optical density threshold .12 independent of opacity; camera recentred on the same drifting cell, fixed distance and solar angle, no cloud physics/vehicle geometry'};
wr('cloud-lifecycle.json',result);wr('lifecycle-render-input.json',{cases});console.log(JSON.stringify(result));vol.dispose();
