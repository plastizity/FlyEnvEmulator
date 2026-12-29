// Optional pixel checks use the same offscreen runner as ocean-visual.mjs.
// node tests/vessel-film-11.mjs --gpu /tmp/vessel-film
// python3 tests/marine-gpu.py /tmp/vessel-film
import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import * as T from '../vendor/three.module.min.js';
import {WeatherSystem} from '../weather.js';
import {findSeaFront} from '../ocean-floor.js';
import {MarineState} from '../marine-physics.js';
import {MarineDisplay} from '../marine-environment.js';
import {createOceanWaveFrame,evaluateOceanFrame,sampleOceanWaves} from '../ocean-waves.js';
import {surfaceFixture} from './environment-owner-fixture.mjs';

const path=process.argv[2]==='--gpu'?process.argv[3]:null;
const wx=new WeatherSystem(35),{unit,heading}=findSeaFront(wx,0,true);
const boat=new MarineState('speedboat',()=>75,unit).reset(unit,heading);
for(let i=0;i<144;i++){boat.setOceanEnvironment(wx,true,boat.time);boat.step(1/120);}
const origin=boat.pos.clone(),up=origin.clone().normalize(),fwd=boat.vel.clone().projectOnPlane(up).normalize();
const across=new T.Vector3().crossVectors(fwd,up),eye=origin.clone().addScaledVector(fwd,-11).addScaledVector(up,4);
const sun=up.clone().addScaledVector(fwd,1.3).addScaledVector(across,.46).normalize();
const scene=new T.Scene(),fixture=surfaceFixture(scene,sun,wx),{hydrosphere:h,terra}=fixture;
const display=new MarineDisplay(scene,h,sun),surface=terra.vesselSurface,env=boat.seaEnvironment;
const frame=createOceanWaveFrame(),probe={},sample={};
let maxError=0,windward=0,sheltered=0;
function observe(base,low=false){
 const ef=fixture.stamp(eye,base,boat.time,true,low?'low':'standard');
 const receipt=display.prepareMedium(boat,base,eye,surface.mesh?0:1/60);
 display.present(ef,receipt,base,eye);
 h.prepare(ef,eye,base,fixture.source,()=>{});
 terra.group.position.copy(base).negate();
 assert(surface.update(eye,base,fwd,null,low)>0);
 scene.updateMatrixWorld(true);
 const u=surface.mesh.material.uniforms;
 for(const name of ['uSeaWash','uSeaAtlas','uSeaRun','uWPhaseB','uWAmp','uSeaBreeze']){
  assert.equal(u[name],terra.material.uniforms[name]);
 }
 // Hold illumination fixed while comparing wind and foam at one phase.
 u.uSeaLight.value.set(.14,.12,.09,.69);
 u.uSeaSky.value.set(0,.14,env.significantHeight,.82);
 u.uSeaBreeze.value.set(...env.instantaneousWind.toArray(),1);
 frame.count=6;
 for(const [name,target] of [['uWPhase','phase'],['uWAmp','amplitude'],['uWKX','kX'],['uWKZ','kZ'],['uWChop','chop']]){
  u[name].value.toArray(frame[target]);u[name+'B'].value.toArray(frame[target],3);
 }
 const point=new T.Vector3(),local=new T.Vector3();
 for(let x=-12;x<=12;x+=2)for(let z=-12;z<=12;z+=2){
  point.copy(origin).addScaledVector(fwd,x).addScaledVector(across,z);
  local.subVectors(point,base);
  evaluateOceanFrame(frame,local.dot(u.uWAxisX.value),local.dot(u.uWAxisZ.value),probe);
  sampleOceanWaves(point.normalize(),boat.time,sample,env);
  maxError=Math.max(maxError,Math.abs(probe.height-sample.height));
  const climb=env.instantaneousWind.dot(u.uWAxisX.value)*probe.slopeX+env.instantaneousWind.dot(u.uWAxisZ.value)*probe.slopeZ;
  windward+=climb>.75;sheltered+=climb<-.75;
 }
 local.subVectors(origin,base);
 return u.uSeaWash.value.clone().add(new T.Vector2(local.dot(u.uSeaRun.value),local.dot(u.uSeaReach.value)));
}
try{
 const fixed=observe(origin);
 assert(fixed.distanceTo(observe(origin.clone().addScaledVector(fwd,33).addScaledVector(across,-12),true))<1e-7);
 assert(fixed.distanceTo(observe(origin))<1e-7);
 assert(maxError<.001&&windward>35&&sheltered>35);
 const {material:m,geometry:g}=surface.mesh;
 // Keep the hot path to one trilinear gust and one foam-film lookup.
 assert.equal((m.fragmentShader.match(/texture2D\(uDetail,/g)||[]).length,2);
 assert(!display.bowSpray.points.material.vertexShader.includes('meridianGerstnerInverse'));
 console.log('PASS local sea phase, rebase, quality, windward and sheltered samples',{maxError,windward,sheltered});
 if(path){
  mkdirSync(path,{recursive:true});
  const camera=new T.PerspectiveCamera(65,300/172,.1,1e7);
  camera.position.subVectors(eye,origin);camera.up.copy(up);camera.lookAt(0,0,0);camera.updateMatrixWorld();
  const expand=s=>s.replace(/#include\s*<([^>]+)>/g,(_,id)=>expand(T.ShaderChunk[id]));
  const pre='#version 300 es\nprecision highp float;precision highp int;\n#define USE_LOGDEPTHBUF\n#define USE_LOGDEPTHBUF_EXT\nuniform vec3 cameraPosition;\n';
  const vertex=pre+'#define varying out\nuniform mat4 modelViewMatrix,projectionMatrix;in vec3 position;\n'+expand(m.vertexShader);
  const fragment=pre+'#define varying in\n#define texture2D texture\n#define gl_FragDepthEXT gl_FragDepth\n#define gl_FragColor colour\nout vec4 colour;\nvec4 linearToOutputTexel(vec4 v){return v;}\n'+expand(m.fragmentShader);
  const uniforms={modelViewMatrix:camera.matrixWorldInverse.toArray(),cameraPosition:camera.position.toArray(),
   projectionMatrix:camera.projectionMatrix.toArray(),logDepthBufFC:2/Math.log2(camera.far+1)};
  for(const [k,{value:v}] of Object.entries(m.uniforms)){
   if(v?.isDataTexture&&['uDetail','uSeaDome','uSeaAtlas'].includes(k)){
    const {width:w,height:h,data}=v.image;
    uniforms[k]={rgba:Buffer.from(data).toString('base64'),w,h};
   }else if(Number.isFinite(v)||v?.toArray)uniforms[k]=v?.toArray?v.toArray():v;
  }
  const a={position:{data:[...g.attributes.position.array],size:3}};
  const idx=[...g.index.array.subarray(0,g.drawRange.count)],names=[];
  function write(name,override={}){
   names.push(name);
   writeFileSync(join(path,name+'.json'),JSON.stringify({a,idx,uniforms:{...uniforms,...override},mode:'tri',instances:0,side:m.side}));
   writeFileSync(join(path,name+'.vert'),vertex);writeFileSync(join(path,name+'.frag'),fragment);
  }
  const data=Buffer.from(uniforms.uDetail.rgba,'base64');
  for(let i=3;i<data.length;i+=4)data[i]^=255;
  write('storm');write('canopy',{uDetail:{...uniforms.uDetail,rgba:data.toString('base64')}});
  write('reverse',{uSeaBreeze:uniforms.uSeaBreeze.map((v,i)=>i<3?-v:v)});
  write('noHull',{uHullPosition:[0,0,0,0]});
  write('low',{uSeaQuality:0});
  writeFileSync(join(path,'jobs.json'),JSON.stringify({names,pairs:names.slice(1).map(n=>['storm',n,n==='canopy'])}));
 }
}finally{display.dispose();fixture.dispose();}
