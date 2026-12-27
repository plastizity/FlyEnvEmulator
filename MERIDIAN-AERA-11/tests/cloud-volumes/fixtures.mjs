// Isolated environment probes: real solar illumination, game volume proxy/atlas/GLSL;
// no aircraft, terrain mesh or alternate cloud model. Full-world integration in suite.
import fs from 'node:fs';import assert from 'node:assert/strict';
import * as T from '../../vendor/three.module.min.js';import {CloudVolumes} from '../../cloud-volumes.js';import {WeatherSystem} from '../../weather.js';
const out=process.argv[2]||'/tmp/meridian-cloud-v18';fs.mkdirSync(out,{recursive:true});process.chdir(out);
const R=6371000,D=Math.PI/180,V=()=>new T.Vector3(),home=V().set(Math.cos(30.87*D)*Math.cos(17.30*D),Math.sin(30.87*D),-Math.cos(30.87*D)*Math.sin(17.30*D));
const sc=new T.Scene(),wx=new WeatherSystem(1234),sun=V(),cam=new T.PerspectiveCamera(53,720/405,.18,1e8),start=performance.now(),vol=new CloudVolumes(sc,sun,wx),bake=performance.now()-start;
let dir=V(),east=V(),north=V();const frame=home.clone().multiplyScalar(R+3500);vol.update(frame,frame,60,true,cam);
const storm=vol.describeCenters().find(o=>o.id==='front-1'),cu=vol.describeCenters().find(o=>o.id==='front-0');assert(storm&&cu);
const prefix='#version 300 es\nprecision highp float;precision highp int;\n#define USE_LOGDEPTHBUF\n#define USE_LOGDEPTHBUF_EXT\n',vert='#define attribute in\n#define varying out\nuniform mat4 modelViewMatrix,modelMatrix,projectionMatrix; uniform vec3 cameraPosition; in vec3 position;\n',frag='uniform vec3 cameraPosition;\n#define texture2D texture\n#define varying in\n#define gl_FragDepthEXT gl_FragDepth\n#define gl_FragColor FragColor\n#define TONE_MAPPING\nout vec4 FragColor;\n'+T.ShaderChunk.tonemapping_pars_fragment+'\nvec3 toneMapping(vec3 c){return ACESFilmicToneMapping(c);}\n'+T.ShaderChunk.colorspace_pars_fragment+'\nvec4 linearToOutputTexel(vec4 c){return sRGBTransferOETF(c);}\n';
const expand=s=>s.replace(/#include\s*<([^>]+)>/g,(_,k)=>expand(T.ShaderChunk[k]));
const um=vol.group.children[0].material;fs.writeFileSync('volume.vert',prefix+vert+expand(um.vertexShader));fs.writeFileSync('volume.frag',prefix+frag+expand(um.fragmentShader));
const raw=(n,x)=>{fs.writeFileSync(n,Buffer.from(x.buffer,x.byteOffset,x.byteLength));return n;};raw('volume.rgba',vol.atlas.image.data);raw('pos.bin',vol.g.attributes.position.array);raw('indices.bin',vol.g.index.array);
fs.writeFileSync('textures.json',JSON.stringify({volume:{w:vol.atlas.image.width,h:vol.atlas.image.height,wrapS:false,wrapT:false}}));
const states=[];
function cameraFor(rec,dn,de,up,turn=0,offset=0){const anchor=V().fromArray(rec.xyz),normal=anchor.clone().normalize();east.set(normal.z,0,-normal.x).normalize();north.crossVectors(normal,east).normalize();
 const core=V().fromArray(rec.core),eye=core.clone().addScaledVector(north,dn).addScaledVector(east,de).addScaledVector(normal,up);
 const focus=core.clone().addScaledVector(east,turn).addScaledVector(normal,offset);cam.position.set(0,0,0);cam.up.copy(normal);cam.lookAt(focus.clone().sub(eye));cam.updateMatrixWorld(true);return {eye,normal};}
function renderCase(name,rec,dn,de,up,altSun,turn=0,offset=0,quality='medium'){
 const {eye,normal}=cameraFor(rec,dn,de,up,turn,offset);sun.copy(normal).multiplyScalar(altSun).addScaledVector(east,Math.sqrt(1-altSun*altSun)*.85).addScaledVector(north,Math.sqrt(1-altSun*altSun)*.5268).normalize();
 vol.setQuality(quality);const immersion=vol.update(eye,eye,60,true,cam);sc.updateMatrixWorld(true);
 const ob=vol.group.children.find(o=>o.visible&&o.name.endsWith('/ '+rec.id));assert(ob,name+' target culled');const u={};for(const [k,x] of Object.entries(ob.material.uniforms)){const q=x.value;u[k]=q?.isTexture?'volume':q?.toArray?q.toArray():q;}
 const o={key:'volume',attrs:{position:{size:3,file:'pos.bin'}},idx:'indices.bin',indext:2,count:36,mode:'triangles',mvp:new T.Matrix4().multiplyMatrices(cam.matrixWorldInverse,ob.matrixWorld).toArray(),world:ob.matrixWorld.toArray(),u,double:false};
 states.push({name,immersion,quality,kind:rec.kind});fs.writeFileSync(name+'.json',JSON.stringify({projection:cam.projectionMatrix.toArray(),camera:[0,0,0],volume:o}));
}
renderCase('cumulus-below',cu,4900,9700,-1480,.68,0,140);renderCase('cumulus-top',cu,2200,7200,4350,.68,0,100);
renderCase('anvil-side',storm,-7200,17500,-1200,.51,0,420);renderCase('anvil-three-quarter',storm,-15000,-8600,2600,.51,0,420);
renderCase('anvil-sunset',storm,-7200,17500,-1200,.07,0,420);renderCase('anvil-interior',storm,0,0,0,.51,1900,258);
renderCase('cumulus-low',cu,4900,9700,-1480,.68,0,140,'low');renderCase('cumulus-high',cu,4900,9700,-1480,.68,0,140,'high');
const c=V().fromArray(storm.core),l=c.length();let density=[],largest=0,prev=null;for(let i=0;i<=500;i++){const x=c.clone().normalize().multiplyScalar(l-6500+i*25);const d=vol.update(x,x,60,true,cam);density.push(d);if(prev!==null)largest=Math.max(largest,Math.abs(prev-d));prev=d;}
assert(largest<.09);assert(Math.max(...density)>.65);const result={procedural_atlas_bytes:vol.atlas.image.data.byteLength,atlas_bake_ms_on_this_host:bake,samples_core:vol.update(c,c,60,true),step_25m_density_max_delta:largest,transect_max:Math.max(...density),cases:states,tiers:{}};
for(const tier of ['low','medium','high']){vol.setQuality(tier);vol.update(frame,frame,60,true,cam);result.tiers[tier]={...vol.stats};assert(vol.stats.visibleCells<=vol.stats.maxCells);}
for(const [label,eye,allow] of [['toggleOff',frame,false],['underWater',home.clone().multiplyScalar(R-100),true],['orbit',home.clone().multiplyScalar(R+400000),true]]){assert.equal(vol.update(eye,eye,60,allow,cam),0);assert(!vol.group.visible&&vol.group.children.every(x=>!x.visible));result[label]=true;}
const repeat=vol.update(c,c,60,true,cam),repeat2=vol.update(c,c,60,true,cam);assert.equal(repeat,repeat2);result.replay_identical=repeat===repeat2;
fs.writeFileSync('volume-contract.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));vol.dispose();
