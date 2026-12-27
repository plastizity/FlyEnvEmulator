import {WeatherPresentation} from '../../weather-presentation.js';
// Diagnostic ONLY: isolate output of the PRODUCTION sky material on a single
// screen quad. Paired renders hold pose and solar direction fixed. No fake sky.
// Usage: node tests/optical-weather/sky-fixtures.mjs OUTPUT_TMP [contract.json]
import fs from 'node:fs';import path from 'node:path';import * as T from '../../vendor/three.module.min.js';
import {WeatherSystem} from '../../weather.js';import {RadiationDisplay} from '../../radiation-display.js';import {GlobalCloudDisplay} from '../../global-cloud-display.js';
const dst=process.argv[2];if(!dst)throw Error('pass working output directory');fs.mkdirSync(dst,{recursive:true});process.chdir(dst);
const D=Math.PI/180,R=6371000,V=(...v)=>new T.Vector3(...v),cam=new T.PerspectiveCamera(61,720/405,.18,1e8),sc=new T.Scene(),radiation=new RadiationDisplay(sc,V(1,0,0)),globalCloud=new GlobalCloudDisplay(),wx=new WeatherSystem(1234),wxDisplay=new WeatherPresentation(sc,wx);
radiation.attachSky(globalCloud.texture);globalCloud.attach(sc,radiation.displaySun,radiation.moonUniform);wxDisplay.bindCloudMaterial(globalCloud.bindings);const m=radiation.sky.material,U=m.uniforms;const contract=JSON.parse(fs.readFileSync(process.argv[3]||new URL('../../review-v18/sky-weather/optical-contract.json',import.meta.url)));const sites=contract.scenarioSites;
const expand=s=>s.replace(/#include\s*<([^>]+)>/g,(_,k)=>expand(T.ShaderChunk[k]));
const header='#version 300 es\nprecision highp float;precision highp int;\n';
fs.writeFileSync('sky.vert',header+'#define varying out\nin vec3 position;\n'+expand(m.vertexShader));
fs.writeFileSync('sky.frag',header+'#define texture2D texture\n#define varying in\n#define gl_FragColor FragColor\n#define TONE_MAPPING\nout vec4 FragColor;\n'+T.ShaderChunk.tonemapping_pars_fragment+'\nvec3 toneMapping(vec3 c){return ACESFilmicToneMapping(c);}\n'+T.ShaderChunk.colorspace_pars_fragment+'\nvec4 linearToOutputTexel(vec4 c){return sRGBTransferOETF(c); }\n'+expand(m.fragmentShader));
fs.writeFileSync('blank.vert',header+'in vec3 position;void main(){gl_Position=vec4(position,1.); }');
fs.writeFileSync('blank.frag',header+'out vec4 c;void main(){c=vec4(0.);}');
const save=(n,v)=>{fs.writeFileSync(n,Buffer.from(v.buffer,v.byteOffset,v.byteLength));return n;};
const verts=radiation.sky.geometry.getAttribute('position'),tri=radiation.sky.geometry.index;save('quad-p.bin',verts.array);save('quad-i.bin',tri.array);
const texList={};for(const [name,v] of [['stars',U.uStars.value],['density',U.uOptCloud.value]]){const im=v.image;save(name+'.rgba',im.data);texList[name]={w:im.width,h:im.height,wrapS:v.wrapS===T.RepeatWrapping,wrapT:v.wrapT===T.RepeatWrapping,mipmaps:v.generateMipmaps};}
fs.writeFileSync('textures.json',JSON.stringify(texList));
const I=new T.Matrix4().toArray(),id={attrs:{position:{size:3,file:'quad-p.bin'}},idx:'quad-i.bin',indext:2,count:6,mode:'triangles',mvp:I,world:I,double:true,side:2,order:0},blank={...id,key:'blank',count:0,u:{}},matrix={projection:I,camera:[0,0,0]};
function frame(name,site,alt,solar,on=true,im=0,quality='standard',tilt=31.2,viewToward=76,shine=82,time=120){
 const up=V(...sites[site]).normalize(),P=up.clone().multiplyScalar(R+alt);let east=V(up.z,0,-up.x).normalize(),north=V().crossVectors(up,east);
 const horiz=a=>north.clone().multiplyScalar(Math.cos(a*D)).addScaledVector(east,Math.sin(a*D));
 const sun=horiz(shine).multiplyScalar(Math.sqrt(1-solar*solar)).addScaledVector(up,solar);radiation.displaySun.copy(sun);
 const fw=horiz(viewToward).multiplyScalar(Math.cos(tilt*D)).addScaledVector(up,Math.sin(tilt*D)).normalize(),rt=V().crossVectors(fw,up).normalize(),ud=V().crossVectors(rt,fw).normalize(),tan=Math.tan(cam.fov*D/2);
 U.uRadial.value.copy(up);U.uAlt.value=alt/R;U.uForward.value.copy(fw);U.uRight.value.copy(rt).multiplyScalar(tan*cam.aspect);U.uUp.value.copy(ud).multiplyScalar(tan);
 globalCloud.middle.material.uniforms.uT.value=time;wxDisplay.visualState(P,time,0,false);const optical=wxDisplay.visualState(P,time,0,on,im);wxDisplay.bindSkyOptics(m,optical,quality);
 const u={};for(const [k,v] of Object.entries(U)){const a=v.value;u[k]=a.isTexture?k==='uStars'?'stars':'density':a.toArray?a.toArray():a;}
 const rec={name,...matrix,sky:{...id,key:'sky',u},terrain:blank,cloud:blank,tiles:0,triangles:2,extras:[]};fs.writeFileSync(name+'.json',JSON.stringify(rec));
}
frame('clear-midday','晴朗',400,.85,true,0,'standard',34,42);
frame('broken-shafts','少云',90,.18,true,0,'high',31.2);frame('broken-flat','少云',90,.18,true,0,'low',31.2);
frame('fog-actual','雾',55,.52);frame('fog-off','雾',55,.52,false);
frame('dense-core','midCloud',4900,.47);frame('dense-off','midCloud',4900,.47,false);
frame('glow-dusk','晴朗',350,.023,true,0,'standard',31.2);
frame('before-storm','雷暴',800,.48,false);frame('storm','雷暴',800,.48);
frame('orbital','雷暴',400000,-.42,true,1,'standard',60);frame('orbital-off','雷暴',400000,-.42,false,0,'low',60);
frame('fog-night','雾',55,-.48);frame('clouds-above','midCloud',13000,.48);
radiation.dispose();wxDisplay.dispose();globalCloud.dispose();
