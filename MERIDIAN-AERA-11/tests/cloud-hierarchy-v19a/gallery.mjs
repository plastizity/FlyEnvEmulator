// Four actual game proxies, selected by species from runtime weather. Different
// framing is intentional; each panel records its witnessed physical extent.
import fs from 'node:fs';import assert from 'node:assert/strict';import path from 'node:path';import {spawnSync} from 'node:child_process';import {fileURLToPath} from 'node:url';
import * as T from '../../vendor/three.module.min.js';import {WeatherSystem} from '../../weather.js';import {CloudVolumes} from '../../cloud-volumes.js';
const out=path.resolve(process.argv[2]||'/tmp/mer-v19a-cloud-four');const emit=spawnSync(process.execPath,[fileURLToPath(new URL('../cloud-volumes/fixtures.mjs',import.meta.url)),out],{stdio:'ignore'});assert.equal(emit.status,0);process.chdir(out);
const R=6371000,V=()=>new T.Vector3(),sc=new T.Scene(),wx=new WeatherSystem(1234),sun=V().set(.52,.6,.36).normalize(),vol=new CloudVolumes(sc,sun,wx),cam=new T.PerspectiveCamera(45,720/405,.18,1e8);vol.setQuality('high');
const selected={};const phi=(1+Math.sqrt(5))/2;for(let i=0;i<3500&&Object.keys(selected).length<4;i++){
 const y=1-2*((i*1277%3500)+.5)/3500,b=i*2*Math.PI/phi,q=Math.sqrt(1-y*y),observer=V().set(q*Math.cos(b),y,q*Math.sin(b)).multiplyScalar(R+1600);vol.update(observer,observer,60,true,cam);
 for(const c of vol.describeCenters()){if(selected[c.species]||c.opacity<.85)continue;const h=Math.max(...c.individualDepths);if(c.species==='humilis'&&(c.memberCount!==7||h<250||h>340))continue;if(c.species==='mediocris'&&(h<900||h>1450))continue;if(c.species==='congestus'&&(h<4700||h>6500))continue;if(c.species==='cumulonimbus'&&(h<6500||h>12500))continue;selected[c.species]=c;}
}
assert.equal(Object.keys(selected).length,4);const cases=[];
for(const cls of ['humilis','mediocris','congestus','cumulonimbus']){const c=selected[cls],cent=V().fromArray(c.xyz),norm=cent.clone().normalize();vol.update(cent,cent,60,true,cam);
 const m0=vol.group.children.find(x=>x.visible&&x.name.endsWith('/ '+c.id));assert(m0,c.id);const ex=V().set(1,0,0).applyQuaternion(m0.quaternion),ez=V().set(0,0,1).applyQuaternion(m0.quaternion),extent=c.verticalExtent,w=c.horizontalSpans[0];
 const d0=Math.max(w*1.22,extent*1.80),pitch=cls==='humilis'?.52:cls==='mediocris'?.16:cls==='congestus'?.03:.10;
 const eye=cent.clone().addScaledVector(ez,d0*.88).addScaledVector(ex,d0*.39).addScaledVector(norm,d0*pitch),f=cent.clone().addScaledVector(norm,R+(c.base+c.top)*.5-cent.length());
 cam.position.set(0,0,0);cam.up.copy(norm);cam.lookAt(f.sub(eye));cam.updateMatrixWorld(true);sun.copy(norm).multiplyScalar(.64).addScaledVector(ex,.7).addScaledVector(ez,.26).normalize();
 vol.update(eye,eye,60,true,cam);sc.updateMatrixWorld(true);const ob=vol.group.children.find(x=>x.visible&&x.name.endsWith('/ '+c.id));assert(ob,cls+': not locally visible');const u={};for(const [k,x] of Object.entries(ob.material.uniforms)){const q=x.value;u[k]=q?.isTexture?'volume':q?.toArray?q.toArray():q;}
 const rec={key:'volume',attrs:{position:{size:3,file:'pos.bin'}},idx:'indices.bin',indext:2,count:36,mode:'triangles',mvp:new T.Matrix4().multiplyMatrices(cam.matrixWorldInverse,ob.matrixWorld).toArray(),world:ob.matrixWorld.toArray(),u,double:false};
 fs.writeFileSync(cls+'.json',JSON.stringify({projection:cam.projectionMatrix.toArray(),camera:[0,0,0],volume:rec}));cases.push({name:cls,id:c.id,metresPerPxAtCenter:2*Math.tan(Math.PI*45/360)*eye.distanceTo(cent)/405,widthM:c.horizontalSpans[0],individualDepths:c.individualDepths,densityWeight:u.uOpacity,weatherSeed:1234});
}
fs.writeFileSync('hierarchy-gallery.json',JSON.stringify(cases,null,2));fs.writeFileSync('volume-contract.json',JSON.stringify({cases}));vol.dispose();
