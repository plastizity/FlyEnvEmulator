// Offline GLES source/geometry exporter. Uses the same r162 shader library,
// onBeforeCompile, matrices, material values, render variants and opaque batches
// as the game. Optional reference checkout: both finishes use its exact shapes.
import fs from 'node:fs';import path from 'node:path';import {pathToFileURL,fileURLToPath} from 'node:url';
import * as T from '../vendor/three.module.min.js';
import {applyVehicleFinish as fresh} from '../vehicle-materials.js';import {VehicleLOD} from '../vehicle-lod.js';
const out=process.argv[2];if(!out)throw Error('node tests/vehicle-finish-fixture.mjs <out> [V8-directory]');fs.mkdirSync(out,{recursive:true});
const ref=process.argv[3],base=ref||fileURLToPath(new URL('..',import.meta.url)),imp=f=>import(pathToFileURL(path.resolve(base,f)).href);
const before=ref?(await imp('vehicle-materials.js')).applyVehicleFinish:()=>0,label=ref?'V8':'stock';
const {buildPropModel}=await imp('prop-models.js'),{buildMarineModel}=await imp('marine-models.js');
const W=400,H=268,vec=(...a)=>new T.Vector3(...a),up=vec(0,1,0),sun=vec(-.55,.53,-.64).normalize(),save=(p,v)=>fs.writeFileSync(path.join(out,p),v);
const expand=s=>s.replace(/#include *<([a-z_0-9]+)>/g,(_,n)=>expand(T.ShaderChunk[n]));
const opts='#define USE_COLOR\n#define USE_LOGDEPTHBUF\n#define USE_LOGDEPTHBUF_EXT\n#define DOUBLE_SIDED\n';
const prefix='#version 300 es\nprecision highp float;precision highp int;\n'+opts;
const sv='#define attribute in\n#define varying out\nuniform mat4 modelViewMatrix,projectionMatrix,modelMatrix,viewMatrix;uniform mat3 normalMatrix;uniform vec3 cameraPosition;uniform bool isOrthographic;in vec3 position,normal,color;in vec2 uv;\n';
const sf='#define texture2D texture\n#define textureCube texture\n#define varying in\n#define gl_FragDepthEXT gl_FragDepth\n#define gl_FragColor newFragColor\n#define TONE_MAPPING\nout vec4 newFragColor;uniform mat4 viewMatrix;uniform vec3 cameraPosition;uniform bool isOrthographic;\n'+
  T.ShaderChunk.tonemapping_pars_fragment+'\nvec3 toneMapping(vec3 v){return ACESFilmicToneMapping(v);}\n'+T.ShaderChunk.colorspace_pars_fragment+'\nvec4 linearToOutputTexel(vec4 v){return sRGBTransferOETF(v);}\n';
function body(s){return expand(s).replace(/\b(NUM_[A-Z_]+|UNION_CLIPPING_PLANES)\b/g,(_,k)=>/^(NUM_DIR_LIGHTS|NUM_HEMI_LIGHTS)$/.test(k)?'1':'0').replace(/UNROLLED_LOOP_INDEX/g,'0');}
const jobs={},written=new Set();
for(const id of ['trainer','sub'])for(const mode of id==='sub'?['water']:['day','night','far'])for(const [variant,apply] of [[label,before],['V9',fresh]]){
 const model=id==='trainer'?buildPropModel(id):buildMarineModel(id),g=model.plane;
 apply(g,{value:up});const lod=new VehicleLOD(g);g.updateMatrixWorld(true);
 const bbox=new T.Box3().setFromObject(g),center=bbox.getCenter(vec()),sz=bbox.getSize(vec()),length=Math.max(sz.x,sz.z);
 const cam=new T.PerspectiveCamera(30,W/H,.12,100000000);cam.position.copy(center).addScaledVector(vec(1.12,.49,-1.).normalize(),length*(mode==='far'?9.5:1.23));
 cam.lookAt(center);cam.updateMatrixWorld(true);cam.updateProjectionMatrix();
 if(mode==='far'){lod.prepare('low');lod.update(cam,H);}
 const objs=[],night=mode==='night',water=mode==='water',lv=mode==='far'?'far':'near';
 const amb=new T.Color(0xb7d7ff).multiplyScalar(night?.16:1.05),gr=new T.Color(0x5a5747).multiplyScalar(night?.16:1.05);
 g.traverseVisible(o=>{if(!o.isMesh)return;const m=o.material,k=m.isMeshBasicMaterial?'basic':'standard',prog=variant+'-'+k+'-'+(water?'fog':'air');
  const shader={vertexShader:T.ShaderLib[k].vertexShader,fragmentShader:T.ShaderLib[k].fragmentShader,uniforms:{}};
  m.onBeforeCompile(shader);
  if(!written.has(prog)){written.add(prog);for(const [key,fx,addition]of [['vertexShader','vert',sv],['fragmentShader','frag',sf]])
    save(prog+'.'+fx,prefix+(water?'#define USE_FOG\n#define FOG_EXP2\n':'')+addition+body(shader[key]));}
  const number=objs.length,key=id+'-'+lv+'-'+number;
  const geo=o.geometry;function bytes(name,b){const q=key+'-'+name+'.bin';if(!written.has(q)){written.add(q);save(q,Buffer.from(b.buffer,b.byteOffset,b.byteLength));}return q;}
  const attrs={};for(const [n,attr]of Object.entries(geo.attributes)){if(['position','normal','color'].includes(n))attrs[n]=[bytes(n,attr.array),attr.itemSize];}
  const mv=new T.Matrix4().multiplyMatrices(cam.matrixWorldInverse,o.matrixWorld),vu=sun.clone().transformDirection(cam.matrixWorldInverse),uu=up.clone().transformDirection(cam.matrixWorldInverse);
  const u={modelViewMatrix:mv,projectionMatrix:cam.projectionMatrix,modelMatrix:o.matrixWorld,viewMatrix:cam.matrixWorldInverse,normalMatrix:new T.Matrix3().getNormalMatrix(mv),cameraPosition:cam.position,
    'hemisphereLights[0].direction':uu,'hemisphereLights[0].skyColor':amb,'hemisphereLights[0].groundColor':gr,'directionalLights[0].direction':vu,
    'directionalLights[0].color':new T.Color(0xfff1db).multiplyScalar(night?0:2.35),diffuse:m.color,roughness:m.roughness||0,metalness:m.metalness||0,emissive:m.emissive||new T.Color(0),
    ambientLightColor:new T.Color(0),opacity:1,toneMappingExposure:1.12,logDepthBufFC:2/Math.log2(100000001),fogColor:water?new T.Color(.025,.098,.110):new T.Color(0),fogDensity:.014};
  for(const [n,p] of Object.entries(shader.uniforms))u[n]=p.value;
  for(const a of Object.keys(u))if(u[a].toArray)u[a]=u[a].toArray();
  objs.push({prog,attrs,index:bytes('index',geo.index.array),bytes:geo.index.array.BYTES_PER_ELEMENT,count:geo.index.count,u,side:m.side});
 });
 const job=id+'-'+mode+'-'+variant;jobs[job]=objs;console.log(job,objs.length,objs.reduce((s,o)=>s+o.count/3,0));
 lod.dispose();g.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});
}
save('finish-jobs.json',JSON.stringify({ref:label,W,H,jobs}));
