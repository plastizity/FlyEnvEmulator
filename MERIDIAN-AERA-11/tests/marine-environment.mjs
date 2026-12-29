// node tests/marine-environment.mjs [--gpu /tmp/meridian-marine-fixtures]
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as T from '../vendor/three.module.min.js';
import {R,landMask} from '../terrain.js';
import {findOceanSpawn,oceanDepth} from '../ocean-floor.js';
import {MarineDisplay} from '../marine-environment.js';
import {RenderPipeline} from '../render-pipeline.js';
import {surfaceFixture} from './environment-owner-fixture.mjs';

const V=(...a)=>new T.Vector3(...a),spawn=findOceanSpawn(),E=V(spawn.z,0,-spawn.x).normalize(),
 N=V().crossVectors(spawn,E).normalize();
assert(spawn.distanceTo(findOceanSpawn())===0&&Math.abs(spawn.length()-1)<1e-12);
assert(oceanDepth(spawn)>45&&landMask(spawn)<0);
let land=0,sea=0,wet=null,dry=null;
for(let i=0;i<1536;i++){const y=1-(i+.5)/768,a=i*2.3999632297,x=Math.sqrt(1-y*y);
 let u=V(x*Math.cos(a),y,x*Math.sin(a)),d=oceanDepth(u);
 assert(Number.isFinite(d)&&d>=0&&d<160);assert.equal(d,oceanDepth(u));
 if(landMask(u)>=0){assert.equal(d,0);land++;if(!dry)dry=u;}else{assert(d>0);sea++;if(!wet)wet=u;}
}
assert(land>100&&sea>100);
for(const u of [dry,wet,V(0,1,0),V(0,0,0),V(NaN,0,0),spawn]){
 let q=findOceanSpawn(u);assert(Math.abs(q.length()-1)<1e-12&&oceanDepth(q)>45);
}
for(let i=0;i<54;i++){const m=dry.clone().lerp(wet,.5).normalize();if(landMask(m)<0)wet=m;else dry=m;}
assert(oceanDepth(wet)<1.e-5);assert.equal(oceanDepth(dry),0);

const near=(u,h)=>u.clone().multiplyScalar(R+h),scene=new T.Scene(),sky=new T.Group(),clouds=new T.Group();
scene.add(sky,clouds);clouds.visible=false;
const origBG=scene.background=new T.Color(0x020612),origFog=scene.fog=new T.FogExp2(0xffeeee,.05);
const sun=spawn.clone().addScaledVector(E,-.78).normalize();
const surfaceOwner=surfaceFixture(scene,sun),tg=surfaceOwner.terra.group,env=new MarineDisplay(scene,surfaceOwner.hydrosphere,sun);
assert.equal(scene.children.length,3);
const cam=new T.PerspectiveCamera(62,300/172,.12,1e8),state={profile:{id:'sub'},pos:near(spawn,-18),vel:V(),q:new T.Quaternion()};
const origin=state.pos.clone(),under=near(spawn,-17);
// The old fake Terrain is retired. Use the actual mixed-surface and marine
// owners plus the real RenderPipeline medium contract and native mock device.
// Sky/cloud stand-ins retain the original test's visibility assertions.
const vp=new T.Vector4(0,0,300,172);
const gl={drawingBufferWidth:300,drawingBufferHeight:172,isContextLost:()=>false};
const renderer={capabilities:{isWebGL2:true},getRenderTarget:()=>null,getViewport:v=>v.copy(vp),getScissor:v=>v.copy(vp),getScissorTest:()=>false,render(){},dispose(){}};
const pipe=new RenderPipeline({width:300,height:172},{nativeFactory:()=>({gl,renderer,scene,camera:cam})});
const owner=g=>({get visible(){return g.visible;},setVisible(v){g.visible=v;}});
pipe.bindMediumOwners([owner(sky),owner(clouds),owner(tg)]);
let frameId=0;
const reset=()=>{env.reset();pipe.restoreSurfaceMedium();};
const step=(eye,active=true,dt=1/60)=>{
 pipe.beginAttempt(++frameId,dt*1000,false);pipe.preparePrimaryView(()=>{cam.position.copy(eye).sub(origin);cam.updateMatrixWorld(true);});
 const medium=active?env.prepareMedium(state,origin,eye,dt):null;
 if(medium)pipe.selectMedium(medium,env);else reset();
 const underwater=medium?.underwater??false,time=medium?.time??0;
 const view=Object.freeze({...pipe.extent(),frameId,simulationTimeS:time,eye:Object.freeze(eye.toArray()),origin:Object.freeze(origin.toArray()),projection:Object.freeze(cam.projectionMatrix.toArray())});
 const renderRequest=pipe.prepare(view,{quality:'standard',underwater,environmentEnabled:false,profile:false,marineActive:active}),ef=Object.freeze({frameId,glEpoch:view.glEpoch,view,renderRequest,simulationTimeS:time,underwater,quality:'standard',world:{weatherSeed:null,weatherEnabled:false}});
 if(medium)env.present(ef,medium,origin,eye);
 if(!underwater){surfaceOwner.hydrosphere.prepare(ef,eye,origin,surfaceOwner.source,()=>{});surfaceOwner.terra.prepareView(eye,origin,view);surfaceOwner.cryosphere.update(eye,true);}
 scene.updateMatrixWorld(true);const ready=pipe.surfaceReady(renderRequest,renderRequest.workPlan.surface);pipe.present(renderRequest,ready,()=>true);pipe.finishAttempt();
};
step(under,false);assert.equal(scene.children.length,3);assert(!env.underwater);
step(under);assert(env.underwater&&env.world.visible&&!tg.visible&&!sky.visible&&!clouds.visible);assert.equal(scene.fog,env.waterFog);
assert.equal(scene.background,env.medium);const builds=env.stats.seabedRebuilds;step(under,true,0);assert.equal(env.stats.seabedRebuilds,builds);
const bed=env.bottom.geometry,ia=bed.attributes.position,nd=Math.sqrt(ia.count)-1,ii=(ia.count-1)/2;
assert(Number.isInteger(nd)&&nd>32&&env.stats.seabedStep<=2.5);
assert.equal(ia.getX(ii),0);assert.equal(ia.getZ(ii),0);
assert(Math.abs(ia.getY(ii)+oceanDepth(spawn))<1e-4);
assert(env.world.position.length()<25&&bed.index.count===nd*nd*6);
assert.equal(bed.attributes.normal.count,ia.count);
assert.equal(env.stats.geometryHeightSamples,ia.count);
const heights=ia.array.slice(),samples=env.stats.geometryHeightSamples;
const another=under.clone().addScaledVector(E,16);
step(another);assert.equal(env.stats.geometryHeightSamples-samples,6*(nd+1));
for(let i=0;i<ia.count;i++)if(i%(nd+1)+6<=nd)assert.equal(ia.getY(i),heights[3*(i+6)+1]);
step(under);assert.deepEqual(ia.array,heights);
const nested=env.stats.seabedRebuilds;
const follower=under.clone().addScaledVector(N,105);step(follower);assert.equal(env.stats.seabedRebuilds,nested+1);
step(near(spawn,8));assert(!env.underwater&&!env.world.visible&&sky.visible&&tg.visible&&!clouds.visible);
assert.equal(scene.fog,origFog);assert.equal(scene.background,origBG);
step(under);reset();assert.equal(scene.children.length,3);assert.equal(scene.fog,origFog);assert.equal(scene.background,origBG);assert.equal(clouds.visible,false);

const gpuPath=process.argv[2]==='--gpu'?process.argv[3]:null;
function fixture(name,ob,eye,look,mode='tri'){
 if(!gpuPath)return;
 fs.mkdirSync(gpuPath,{recursive:true});cam.position.copy(eye).sub(origin);cam.up.copy(spawn);cam.lookAt(look.clone().sub(origin));cam.updateMatrixWorld(true);scene.updateMatrixWorld(true);
 const uniforms={},m=ob.material;
 for(const [k,w] of Object.entries(m.uniforms)){
  const v=w.value;
  if(v?.isDataTexture){
   const {data,width,height}=v.image,rgba=Buffer.alloc(width*height*4,255);
   if(v.format===T.RedFormat){for(let i=0;i<data.length;i++)rgba[4*i]=data[i];}else rgba.set(data);
   uniforms[k]={rgba:rgba.toString('base64'),w:width,h:height};
  }else uniforms[k]=v?.toArray?v.toArray():v;
 }
 uniforms.modelMatrix=ob.matrixWorld.toArray();uniforms.cameraPosition=cam.position.toArray();uniforms.projectionMatrix=cam.projectionMatrix.toArray();uniforms.modelViewMatrix=new T.Matrix4().multiplyMatrices(cam.matrixWorldInverse,ob.matrixWorld).toArray();
 uniforms.logDepthBufFC=2/Math.log2(cam.far+1);uniforms.toneMappingExposure=1.12;
 const g=ob.geometry,a={};for(const [k,b] of Object.entries(g.attributes)){if((k==='normal'&&ob!==env.bottom)||k==='uv')continue;
  a[k]={data:[...b.array],size:b.itemSize,instanced:!!b.isInstancedBufferAttribute};}
 fs.writeFileSync(gpuPath+'/'+name+'.json',JSON.stringify({a,idx:g.index?[...g.index.array]:null,uniforms,mode,
  instances:g.isInstancedBufferGeometry?g.instanceCount:0,side:m.side}));
 const expand=s=>s.replace(/#include\s*<([^>]+)>/g,(_,id)=>expand(T.ShaderChunk[id]));
 const prefix='#version 300 es\nprecision highp float;precision highp int;\n#define USE_LOGDEPTHBUF\n#define USE_LOGDEPTHBUF_EXT\n';
 const vs='#define attribute in\n#define varying out\nuniform mat4 modelViewMatrix,modelMatrix,projectionMatrix;uniform vec3 cameraPosition;in vec3 position;in vec3 normal;\n';
 const ff='#define texture2D texture\n#define varying in\n#define gl_FragDepthEXT gl_FragDepth\n#define gl_FragColor FragColor\n#define TONE_MAPPING\nout vec4 FragColor;\n'+T.ShaderChunk.tonemapping_pars_fragment+'\nvec3 toneMapping(vec3 c){return ACESFilmicToneMapping(c);}\n'+T.ShaderChunk.colorspace_pars_fragment+'\nvec4 linearToOutputTexel(vec4 c){return sRGBTransferOETF(c);}\n';
 fs.writeFileSync(gpuPath+'/'+name+'.vert',prefix+vs+expand(m.vertexShader));fs.writeFileSync(gpuPath+'/'+name+'.frag',prefix+ff+expand(m.fragmentShader));
}
const bottomCam=near(spawn,-oceanDepth(spawn)+8),top=near(spawn,-5);
step(bottomCam);fixture('sand',env.bottom,bottomCam,bottomCam.clone().addScaledVector(E,16).addScaledVector(spawn,-7));
fixture('bubbles',env.bubbles,bottomCam,bottomCam.clone().addScaledVector(E,16),'points');
step(top);fixture('surface',env.surface,top,top.clone().addScaledVector(E,13).addScaledVector(spawn,8));
step(near(spawn,2.1));state.profile.id='yacht';state.vel.copy(E).multiplyScalar(6);
for(let i=0;i<300;i++){
 state.pos.copy(spawn).multiplyScalar(R).addScaledVector(E,i*.1).normalize().multiplyScalar(R);origin.copy(state.pos);
 step(origin.clone().addScaledVector(spawn,8));
}
assert(env.stats.wakeMarks>15);const g=env.wake.geometry,n=g.instanceCount;
for(const k of ['mCenter','mSide','mForward','mShape'])assert.equal(g.attributes[k].updateRanges[0].count,n*g.attributes[k].itemSize);
const right=V().fromBufferAttribute(g.attributes.mSide,0),fwd=V().fromBufferAttribute(g.attributes.mForward,0);
assert(V().crossVectors(right,fwd).normalize().dot(spawn)>.999999);
fixture('wake',env.wake,origin.clone().addScaledVector(E,-41).addScaledVector(N,6).addScaledVector(spawn,13),
 origin.clone().addScaledVector(E,-18));
const clock=env._clock.value;
step(origin.clone().addScaledVector(spawn,7),true,0);assert.equal(clock,env._clock.value);
state.vel.set(0,0,0);for(let i=0;i<94;i++)step(origin.clone().addScaledVector(spawn,5),true,.1);assert.equal(env.wake.visible,false);
step(origin.clone().addScaledVector(spawn,-9));step(origin,false);assert(!env.underwater&&scene.children.length===3&&env.wake.geometry.instanceCount===0);
env.dispose();assert.equal(scene.children.length,3);surfaceOwner.dispose();pipe.dispose();assert.equal(scene.children.length,2);
console.log('marine environment passed: '+land+' land + '+sea+' sea; default depth '+oceanDepth(spawn).toFixed(2)+' m; yacht wake '+n+' displayed marks; seabed sample, moving origin, surface/orbit, fog/background restoration, pause/inactive passed.');
