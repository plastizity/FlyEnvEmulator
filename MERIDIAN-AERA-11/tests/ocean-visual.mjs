// Production terrain/material fixtures; no imagery, internet or GL in this step.
// node tests/ocean-visual.mjs /tmp/water7 [../planet-flight-v6]
// python3 tests/marine-gpu.py /tmp/water7
import fs from 'node:fs';import assert from 'node:assert/strict';import path from 'node:path';import {pathToFileURL} from 'node:url';
import * as T from '../vendor/three.module.min.js';
import {R,landMask} from '../terrain.js';import {MarineDisplay} from '../marine-environment.js';import {surfaceFixture} from './environment-owner-fixture.mjs';
import {findOceanSpawn,oceanDepth} from '../ocean-floor.js';import {sampleOceanWaves} from '../ocean-waves.js';
const dir=process.argv[2],base=process.argv[3];if(!dir)throw Error('Pass an output fixture directory');fs.mkdirSync(dir,{recursive:true});
const U=findOceanSpawn(),E=new T.Vector3(U.z,0,-U.x).normalize(),dry=U.clone().multiplyScalar(R).addScaledVector(E,-44000).normalize();assert(landMask(dry)>.001);
const sun=U.clone().addScaledVector(E,.63).normalize(),sce=new T.Scene(),surface=surfaceFixture(sce,sun),t=surface.terra,env=new MarineDisplay(sce,surface.hydrosphere,sun);
const cam=new T.PerspectiveCamera(62,300/172,.12,100000000),snap={v:t.material.vertexShader,f:t.material.fragmentShader,k:Object.keys(t.material.uniforms)};
if(base){const V6=await import(pathToFileURL(path.resolve(base,'terrain.js')).href),t6=new V6.Terrain(new T.Scene(),sun);
 assert.equal(snap.v,t6.material.vertexShader);assert.equal(snap.f,t6.material.fragmentShader);assert.deepEqual(snap.k,Object.keys(t6.material.uniforms));t6.dispose();}
function tile(u){assert(Math.abs(u.x)>Math.abs(u.y)&&Math.abs(u.x)>Math.abs(u.z)&&u.x>0);
 const s=2**17,i=Math.floor((1-u.z/u.x)*s/2),j=Math.floor((1+u.y/u.x)*s/2);
 return t._make(0,17,i,j);}
const sea=tile(U),land=tile(dry);assert(Math.max(...sea.g.attributes.aShelf.array)<-.001);assert(Math.min(...land.g.attributes.aShelf.array)>0);
const state={pos:new T.Vector3(),profile:{id:'yacht'},vel:new T.Vector3(),time:0,waveStrength:1},origin=new T.Vector3(),eye=new T.Vector3(),look=new T.Vector3();
const expand=s=>s.replace(/#include\s*<([^>]+)>/g,(_,id)=>expand(T.ShaderChunk[id]));
const pre='#version 300 es\nprecision highp float;precision highp int;\n#define USE_LOGDEPTHBUF\n#define USE_LOGDEPTHBUF_EXT\n';
const vs='#define attribute in\n#define varying out\nuniform mat4 modelViewMatrix,modelMatrix,projectionMatrix;uniform vec3 cameraPosition;in vec3 position;\n';
const ff='uniform mat4 viewMatrix;uniform vec3 cameraPosition;\n#define texture2D texture\n#define varying in\n#define gl_FragDepthEXT gl_FragDepth\n#define gl_FragColor FragColor\n#define TONE_MAPPING\nout vec4 FragColor;\n'+T.ShaderChunk.tonemapping_pars_fragment+'\nvec3 toneMapping(vec3 c){return ACESFilmicToneMapping(c);}\n'+T.ShaderChunk.colorspace_pars_fragment+'\nvec4 linearToOutputTexel(vec4 c){return sRGBTransferOETF(c);}\n';
function presentMarine(state,origin,eye,dt=0){
 const receipt=env.prepareMedium(state,origin,eye,dt),stamp=surface.stamp(eye,origin,state.time,false);
 const ef=Object.freeze({...stamp,underwater:receipt.underwater,renderRequest:Object.freeze({...stamp.renderRequest,underwater:receipt.underwater})});
 env.present(ef,receipt,origin,eye);return ef;
}
function fixture(name,tile,time,marine){
 const ob=tile.mesh,m=t.material,g=ob.geometry,u=tile.normal;
 const height=tile.center.length()-R;state.pos.copy(u).multiplyScalar(R+.12);state.time=time;
 origin.copy(state.pos);eye.copy(u).multiplyScalar(R+height+16).addScaledVector(E,-8);
 cam.position.copy(eye).sub(origin);cam.up.copy(u);look.copy(tile.center).sub(origin).addScaledVector(E,13);cam.lookAt(look);cam.updateMatrixWorld(true);
 if(marine)presentMarine(state,origin,eye);else env.reset();
 ob.position.copy(tile.center).sub(origin);ob.updateMatrix();ob.updateMatrixWorld(true);m.uniforms.uHeight.value=height+16;
 const uniforms={};for(const [k,z] of Object.entries(m.uniforms)){let y=z.value;
  if(y?.isDataTexture){uniforms[k]={rgba:Buffer.from(y.image.data).toString('base64'),w:y.image.width,h:y.image.height};}
  else uniforms[k]=Array.isArray(y)?y.flatMap(v=>v?.toArray?v.toArray():[v]):y?.toArray?y.toArray():y;}
 uniforms.viewMatrix=cam.matrixWorldInverse.toArray();uniforms.modelMatrix=ob.matrixWorld.toArray();uniforms.projectionMatrix=cam.projectionMatrix.toArray();uniforms.modelViewMatrix=new T.Matrix4().multiplyMatrices(cam.matrixWorldInverse,ob.matrixWorld).toArray();
 uniforms.cameraPosition=cam.position.toArray();uniforms.logDepthBufFC=2/Math.log2(cam.far+1);uniforms.toneMappingExposure=1.12;
 const a={};for(const [k,b] of Object.entries(g.attributes)){let flat=[];for(let i=0;i<b.count;i++){for(let j=0;j<b.itemSize;j++)flat.push(b.getComponent(i,j));}
  a[k]={data:flat,size:b.itemSize};}
 fs.writeFileSync(path.join(dir,name+'.json'),JSON.stringify({a,idx:[...g.index.array],uniforms,mode:'tri',instances:0,side:m.side}));
 fs.writeFileSync(path.join(dir,name+'.vert'),pre+vs+expand(m.vertexShader));fs.writeFileSync(path.join(dir,name+'.frag'),pre+ff+expand(m.fragmentShader));
}
fixture('original',sea,0,false);fixture('swell0',sea,0,true);fixture('swell2',sea,2.15,true);
// Same displaced surface and phase with a yacht above the waterline.
state.profile.length=14.62;state.q=new T.Quaternion().setFromUnitVectors(new T.Vector3(0,0,-1),E);
fixture('yacht',sea,0,true);
fixture('restored',sea,2.15,false);assert.equal(t.material.vertexShader,snap.v);assert.equal(t.material.fragmentShader,snap.f);assert.deepEqual(Object.keys(t.material.uniforms),snap.k);
fixture('landOriginal',land,0,false);fixture('landMarine',land,2.15,true);
const s=new T.Vector3(),c=new T.Vector3(),tmp={},D=[0,2,10,35,100],gu=env._waveU;let err=0;
for(const u of [U,new T.Vector3(-1,0,1e-8).normalize(),new T.Vector3(0,1,0)]){
 for(const time of [0,1023.9,86401.7]){
 state.pos.copy(u).multiplyScalar(R+.22);state.time=time;presentMarine(state,state.pos,state.pos.clone().addScaledVector(u,3));
 for(const x of D)for(const z of D){
  const phase=gu.uWPhase.value,kx=gu.uWKX.value,kz=gu.uWKZ.value,amp=gu.uWAmp.value;
  const h=amp.x*Math.sin(phase.x+x*kx.x+z*kz.x)+amp.y*Math.sin(phase.y+x*kx.y+z*kz.y)+amp.z*Math.sin(phase.z+x*kx.z+z*kz.z);
  const unit=s.copy(state.pos).addScaledVector(gu.uWAxisX.value,x).addScaledVector(gu.uWAxisZ.value,z).normalize();
  err=Math.max(err,Math.abs(h-sampleOceanWaves(unit,time,tmp).height));
 }
}
}
assert(err<.00015,err);console.log('Maximum local wave vs exact spherical sampler through 141m:',err,'m');
fs.writeFileSync(path.join(dir,'jobs.json'),JSON.stringify({names:['original','swell0','swell2','yacht','restored','landOriginal','landMarine'],
 pairs:[['swell0','yacht',false],['original','restored',true],['swell0','swell2',false],['original','swell0',false],['landOriginal','landMarine',true]],
 time:['original','swell0','restored']}));
env.dispose();surface.dispose();sea.g.dispose();land.g.dispose();
