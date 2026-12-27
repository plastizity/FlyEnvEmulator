// Actual production sky/terrain GLSL and quadtree positions; no drawing of scenic results
// in JS/Python. The only synthetic image is the explicitly marked numerical probe grid.
import fs from 'node:fs';import path from 'node:path';import {pathToFileURL} from 'node:url';
const [source,out,selection='sky,terrain,probe']=process.argv.slice(2);if(!out)throw Error('usage: node fixtures.mjs SOURCE_DIR OUTPUT_DIR [sky,terrain,probe]');
const sourceDir=path.resolve(source),outDir=path.resolve(out),opts=new Set(selection.split(','));fs.mkdirSync(outDir,{recursive:true});
const imp=p=>import(pathToFileURL(path.join(sourceDir,p)));
const T=await imp('vendor/three.module.min.js'),{RadiationDisplay}=await imp('radiation-display.js'),{GlobalCloudDisplay}=await imp('global-cloud-display.js'),{elevation,COAST_SPAWN,R}=await imp('terrain.js');
const l=fs.existsSync(path.join(sourceDir,'natural-light.js'))?await imp('natural-light.js'):null;
const V=(...a)=>new T.Vector3(...a),D=Math.PI/180,geo=(a,b)=>V(Math.cos(a*D)*Math.cos(b*D),Math.sin(a*D),-Math.cos(a*D)*Math.sin(b*D));
const home=geo(COAST_SPAWN.lat,COAST_SPAWN.lon),west=V(-home.z,0,home.x).normalize(),sun0=home.clone().multiplyScalar(.55).addScaledVector(west,.835).normalize(),sun=sun0.clone();
const sunAt=t=>sun.copy(sun0).applyAxisAngle(V(0,1,0),-2*Math.PI*(t%86400)/86400);
const up=geo(30,110),elev=elevation(up),east=V(up.z,0,-up.x).normalize(),north=V().crossVectors(up,east).normalize(),auditT=73810.3670318142;
const {surfaceFixture}=await imp('tests/environment-owner-fixture.mjs');
const sc=new T.Scene(),cam=new T.PerspectiveCamera(63,720/405,.18,1e8),radiation=new RadiationDisplay(sc,sun),globalCloud=new GlobalCloudDisplay(),surface=opts.has('terrain')?surfaceFixture(sc,sun):null,terrain=surface?.terra??null;
radiation.attachSky(globalCloud.texture);globalCloud.attach(sc,radiation.displaySun,radiation.moonUniform);
const m=radiation.sky.material,u=m.uniforms;const fp=(f,data)=>fs.writeFileSync(path.join(outDir,f),data);
const expand=s=>s.replace(/#include\s*<([^>]+)>/g,(_,k)=>expand(T.ShaderChunk[k]));
const prefix='#version 300 es\nprecision highp float;precision highp int;\n#define USE_LOGDEPTHBUF\n#define USE_LOGDEPTHBUF_EXT\n';
const vert='#define attribute in\n#define varying out\nuniform mat4 modelViewMatrix,modelMatrix,projectionMatrix; uniform vec3 cameraPosition; in vec3 position;\n';
const frag='uniform vec3 cameraPosition;\n#define texture2D texture\n#define varying in\n#define gl_FragDepthEXT gl_FragDepth\n#define gl_FragColor FragColor\n#define TONE_MAPPING\nout vec4 FragColor;\n'+T.ShaderChunk.tonemapping_pars_fragment+'\nvec3 toneMapping(vec3 c){return ACESFilmicToneMapping(c);}\n'+T.ShaderChunk.colorspace_pars_fragment+'\nvec4 linearToOutputTexel(vec4 c){return sRGBTransferOETF(c);}\n';
const emitShader=(key,mat)=>{fp(key+'.vert',prefix+vert+expand(mat.vertexShader));fp(key+'.frag',prefix+frag+expand(mat.fragmentShader));};
emitShader('sky',m);if(terrain)emitShader('terrain',terrain.material);
const saveArr=(key,a)=>{fp(key,Buffer.from(a.buffer,a.byteOffset,a.byteLength));return key;};
const textures={},used=new Map();function unis(mat){let d={};for(const [k,{value:x}] of Object.entries(mat.uniforms)){
 if(x?.isTexture){if(!used.has(x)){let n='tx'+used.size;used.set(x,n);textures[n]={w:x.image.width,h:x.image.height,wrapS:x.wrapS===T.RepeatWrapping,wrapT:x.wrapT===T.RepeatWrapping,mipmaps:x.generateMipmaps!==false};saveArr(n+'.rgba',x.image.data);}d[k]=used.get(x);}
 else d[k]=Array.isArray(x)?x.flatMap(z=>z?.toArray?z.toArray():z):x?.toArray?x.toArray():x;}
 return d;}
const I=new T.Matrix4().toArray(),q=radiation.sky.geometry,quad={attrs:{position:{size:3,file:saveArr('quad.bin',q.attributes.position.array)}},idx:saveArr('quad.idx',q.index.array),indext:2,count:6,mode:'triangles',mvp:I,world:I,double:true,side:2,order:0};
const blank={...quad,key:'sky',u:{},count:0},voidScene={tiles:0,triangles:2,camera:[0,0,0],projection:I,extras:[],terrain:blank,cloud:blank};
function record(name,data){fp(name+'.json',JSON.stringify(data));}
const nightT=10000,solarElev=t=>up.dot(sunAt(t));
function crossing(goal,rising){
 for(let t=0;t<86400;t+=120){
  const a=solarElev(t),b=solarElev(t+120);if((a-goal)*(b-goal)>0||(b>a)!==rising)continue;
  let lo=t,hi=t+120;for(let i=0;i<36;i++){let p=(lo+hi)/2;if((solarElev(p)<goal)===rising)lo=p;else hi=p;}
  return (lo+hi)/2;
 }throw Error('solar crossing not found');
}
const times={sunrise:crossing(-.035,true),sunset:crossing(-.035,false),night:crossing(-.65,false),day:crossing(.75,true),audit:auditT};
let cameras={};
function setSky(eye,dir,time,fov,moonOff=false){
 const n=eye.clone().normalize(),rt=V().crossVectors(dir,n).normalize(),ud=V().crossVectors(rt,dir).normalize(),tan=Math.tan(fov*D/2);cam.position.set(0,0,0);cam.fov=fov;cam.updateProjectionMatrix();cam.up.copy(ud);cam.lookAt(dir);cam.updateMatrixWorld(true);
 radiation.displaySun.copy(sunAt(time));l.lunarDirectionAtTime(u.uMoon.value,radiation.displaySun,time);l.stellarFrameAtTime(u.uStarSpin.value,time);u.uAuroraPhase.value=2*Math.PI*((time%1300)/1300);if(moonOff&&u.uMoon)u.uMoon.value.set(0,0,0);
 u.uRadial.value.copy(n);u.uAlt.value=eye.length()/R-1;u.uRight.value.copy(rt).multiplyScalar(tan*cam.aspect);u.uUp.value.copy(ud).multiplyScalar(tan);u.uForward.value.copy(dir); 
 return {...quad,key:'sky',u:unis(m)};
}
const flat=(sun,n)=>sun.clone().addScaledVector(n,-sun.dot(n)).normalize();
if(opts.has('sky')){
 const at=(n,h)=>n.clone().multiplyScalar(R+h);
 for(const [name,t,h,pitch] of [['alpine-sunrise',times.sunrise,16000,3],['alpine-sunset',times.sunset,16000,3],['clear-high-day',times.day,30000,18],['clear-orbit-night',times.night,400000,35]]){
  const ss=sunAt(t).clone(),dir=flat(ss,up).multiplyScalar(Math.cos(pitch*D)).addScaledVector(up,Math.sin(pitch*D));
  const eye=at(up,h);record(name,{name,...voidScene,sky:setSky(eye,dir,t,63)});cameras[name]={eye:eye.toArray(),direction:dir.toArray(),worldSeconds:t,sun:ss.toArray(),weather:'off',fov_deg:63};
 }
 // Moon-free baseline uses the same current-version-specified sightline, not a different pointing.
 const {lunarDirectionAtTime}=await import(new URL('../../natural-light.js',import.meta.url));
 const t=82647,ss=sunAt(t).clone(),luna=lunarDirectionAtTime(V(),ss,t),n=luna.clone().multiplyScalar(.8).addScaledVector(up,.2).normalize(),eye=at(n,50000);
 for(const [name,off] of [['moon-crop',false],['moon-off',true],['moon-full-game-fov',false]]){
  const f=name.includes('game')?63:5.5,dir=luna.clone(),sky=setSky(eye,dir,t,f,off);record(name,{name,...voidScene,sky});
  cameras[name]={eye:eye.toArray(),direction:dir.toArray(),worldSeconds:t,sun:ss.toArray(),weather:'off',fov_deg:f,moonDisabled:off};
 }
}
function merge(prefix){
 let count=0,nI=0;const tiles=[...terrain.active];for(const b of tiles){count+=b.g.attributes.position.count;nI+=b.g.index.count;}
 const idx=new Uint32Array(nI),arrays={},attrs={};const allowed=Object.entries(tiles[0].g.attributes);
 for(const [k,att] of allowed)arrays[k]=new Float32Array(count*att.itemSize);
 let start=0,io=0;for(const q of tiles){
  const g=q.g,offset=q.center.clone().add(terrain.group.position).toArray();for(const [k,att] of Object.entries(g.attributes)){
    if(!arrays[k])continue;let a=att.array,size=att.itemSize,div=att.normalized?att.array.BYTES_PER_ELEMENT===1?255:32767:1;
    for(let i=0;i<a.length;i++)arrays[k][start*size+i]=a[i]/div+(k==='position'?offset[i%3]:0);
  }
  for(const n of g.index.array)idx[io++]=start+n;start+=g.attributes.position.count;
 }
 for(const [k,a] of Object.entries(arrays))attrs[k]={size:tiles[0].g.attributes[k].itemSize,file:saveArr(prefix+'-'+k+'.bin',a)};
 return {key:'terrain',attrs,idx:saveArr(prefix+'.idx',idx),indext:4,count:nI,mode:'triangles',mvp:cam.matrixWorldInverse.toArray(),world:I,double:false,side:0,order:0,u:unis(terrain.material)};
}
if(opts.has('terrain')){
 const ss=sunAt(auditT).clone(),target=up.clone().multiplyScalar(R+elev),towardSun=flat(ss,up);
 const eye=target.clone().addScaledVector(up,1050).addScaledVector(towardSun,1850),dir=target.clone().sub(eye).normalize();
 const sky=setSky(eye,dir,auditT,48),sm=terrain.material;sm.uniforms.uSun.value.copy(ss);
 for(let i=0;i<2400;i++){surface.prepare(eye,eye);if(!terrain.stats.pending)break;}
 if(terrain.stats.pending)throw Error('unsettled tiles');
 sc.updateMatrixWorld(true);const name='audit-mountain',land=merge('summit');record(name,{name,...voidScene,projection:cam.projectionMatrix.toArray(),sky,terrain:land,tiles:terrain.stats.tiles,triangles:land.count/3});
 cameras[name]={target:target.toArray(),lat:30,lon:110,surfaceMSL:elev,eye:eye.toArray(),direction:dir.toArray(),worldSeconds:auditT,sun:ss.toArray(),weather:'off',fov_deg:48,geometry:'actual settled cube-sphere'};
 // Controlled negative: toggle just the old sea-level direct gate in the exact
 // candidate material. Same seed, planet, geometry, optics, camera and clock.
 const anchor='meridianSolarVisibility(ds,vSurfaceMSL)';if(sm.fragmentShader.includes(anchor)){
  emitShader('legacygate',{vertexShader:sm.vertexShader,fragmentShader:sm.fragmentShader.replace(anchor,'smoothstep(-.008,.015,ds)')});
  record('audit-legacy-gate',{name:'audit-legacy-gate',...voidScene,projection:cam.projectionMatrix.toArray(),sky,terrain:{...land,key:'legacygate'},tiles:terrain.stats.tiles,triangles:land.count/3});
 }
 // Whole-background sunrise and sunset, not a screen quad in isolation. The
 // quadtree mesh is reused between times at the same eye. No substitute sky.
 const eyeH=up.clone().multiplyScalar(R+16000);let highLand;
 for(const [nm,t] of [['whole-sunrise',times.sunrise],['whole-sunset',times.sunset],['whole-night',times.night]]){
  const sol=sunAt(t).clone(),d=flat(sol,up).multiplyScalar(Math.cos(1*D)).addScaledVector(up,Math.sin(1*D));
  const sk=setSky(eyeH,d,t,57);sm.uniforms.uSun.value.copy(sol);
  for(let i=0;i<2400;i++){surface.prepare(eyeH,eyeH);if(!terrain.stats.pending)break;}
  if(terrain.stats.pending)throw Error('unsettled horizon');sc.updateMatrixWorld(true);highLand??=merge('horizon');
  const tl={...highLand,mvp:cam.matrixWorldInverse.toArray(),u:unis(sm)};record(nm,{name:nm,...voidScene,projection:cam.projectionMatrix.toArray(),sky:sk,terrain:tl,tiles:terrain.stats.tiles,triangles:tl.count/3});
  cameras[nm]={lat:30,lon:110,heightMSL:16000,eye:eyeH.toArray(),direction:d.toArray(),worldSeconds:t,sun:sol.toArray(),weather:'off',fov_deg:57,geometry:'actual settled cube-sphere'};
 }
}
if(opts.has('probe')&&l){
 // One cell per CPU test. R=full precision CPU-vs-GPU finite-disc error (scaled),
 // G=linear GPU gate, B=height in a normalized display, not a scene screenshot.
 const hs=[-100,0,.01,1,100,1000,elev,5000,16000,85000,400000],fracs=[-2,-1,-.5,0,.5,1,2];
 const rows=hs.flatMap(h=>{const limb=l.planetHorizonCos(h),w=l.SUN_RADIUS_SIN*Math.sqrt(1-limb*limb);return fracs.map(f=>({h,ds:limb+f*w,expected:l.solarDiskVisibility(limb+f*w,h)}));});
 const nums=a=>a.map(x=>Number(x).toExponential(13)).join(',');
 fp('meter.vert',prefix+vert+'void main(){gl_Position=vec4(position.xy,1.,1.);}');
 fp('meter.frag',prefix+'out vec4 FragColor;'+l.PLANET_LIGHT_GLSL+`\nconst int N=${rows.length};const float vals[N]=float[N](${nums(rows.map(r=>r.ds))}); const float h[N]=float[N](${nums(rows.map(r=>r.h))});const float expected[N]=float[N](${nums(rows.map(r=>r.expected))});void main(){int ix=clamp(int(gl_FragCoord.x/720.*7.),0,6)+7*clamp(int(gl_FragCoord.y/405.*11.),0,10);float vis=meridianSolarVisibility(vals[ix],h[ix]);FragColor=vec4(abs(vis-expected[ix])*1000.,vis,(h[ix]+100.)/400100.,1.);}`);
 record('gpu-samples',{name:'gpu-samples',...voidScene,sky:{...quad,key:'meter',u:{}}});fp('gpu-expected.json',JSON.stringify(rows));
}
fp('textures.json',JSON.stringify(textures));fp('poses.json',JSON.stringify(cameras,null,2));surface?.dispose();radiation.dispose();globalCloud.dispose();console.log('Lighting fixtures ready',sourceDir,[...Object.keys(cameras)]);
