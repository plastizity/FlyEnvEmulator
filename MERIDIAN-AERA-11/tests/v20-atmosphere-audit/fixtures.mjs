// V20 independent, seed-driven whole environment audit. Source-identical to legacy fixture except shared clock/ocean setup, per-volume diagnostics and support for actual material uniforms. No weather overrides.
// Offline visual A/B fixtures for environment only; no aircraft/ship model, physics, or network.
import fs from 'node:fs';import path from 'node:path';import {pathToFileURL} from 'node:url';
const src=process.argv[2], planPath=process.argv[3], imp=n=>import(pathToFileURL(path.resolve(src,n)).href);
const T=await imp('vendor/three.module.min.js'),{R,elevation,landMask,COAST_SPAWN,WORLD_LANDMARKS}=await imp('terrain.js'),{RadiationDisplay}=await imp('radiation-display.js'),{GlobalCloudDisplay}=await imp('global-cloud-display.js'),{WeatherSystem}=await imp('weather.js'),{WeatherPresentation}=await imp('weather-presentation.js');
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z),D=Math.PI/180,geo=(a,b)=>V(Math.cos(a*D)*Math.cos(b*D),Math.sin(a*D),-Math.cos(a*D)*Math.sin(b*D));
const sc=new T.Scene(),cam=new T.PerspectiveCamera(65,16/9,.18,1e8),home=geo(COAST_SPAWN.lat,COAST_SPAWN.lon),east=V(home.z,0,-home.x).normalize(),north=V().crossVectors(home,east).normalize();
const forward=north.clone().multiplyScalar(Math.cos(135*D)).addScaledVector(east,Math.sin(135*D)).normalize(),right=east.clone().multiplyScalar(Math.cos(135*D)).addScaledVector(north,-Math.sin(135*D)).normalize();
const {surfaceFixture}=await imp('tests/environment-owner-fixture.mjs');
const radiation=new RadiationDisplay(sc,home),globalCloud=new GlobalCloudDisplay(),weather=new WeatherSystem(Number(process.env.MERIDIAN_WEATHER_SEED??1234)>>>0),weatherDisplay=new WeatherPresentation(sc,weather);
const surface=surfaceFixture(sc,home,weather),terrain=surface.terra;
radiation.attachSky(globalCloud.texture);globalCloud.attach(sc,radiation.displaySun,radiation.moonUniform);weatherDisplay.bindCloudMaterial(globalCloud.bindings);
const volumeModule=fs.existsSync(path.resolve(src,'cloud-volumes.js'))?await imp('cloud-volumes.js'):null;
const shadowModule=fs.existsSync(path.resolve(src,'cloud-shadow.js'))?await imp('cloud-shadow.js'):null;
const volumeSystem=volumeModule?new volumeModule.CloudVolumes(sc,radiation.displaySun,weather):null;
const shadowSystem=shadowModule?shadowModule.bindTerrainCloudShadow(terrain.material,globalCloud.bindings):null;
const quality=process.env.MERIDIAN_ENV_QUALITY||'standard';const cloudQuality=quality==='standard'?'medium':quality;volumeSystem?.setQuality(cloudQuality);
const cell=weather.cells[1],stormSite=home.clone().addScaledVector(forward,cell.x*1000/R).addScaledVector(right,cell.y*1000/R).normalize();
const sky=radiation.sky.material,cloud=globalCloud.middle.material,extra=[['lowcloud',globalCloud.low],['highcloud',globalCloud.high]];
const expand=s=>s.replace(/#include\s*<([^>]+)>/g,(_,k)=>expand(T.ShaderChunk[k]));
const prefix='#version 300 es\nprecision highp float;precision highp int;\n#define USE_LOGDEPTHBUF\n#define USE_LOGDEPTHBUF_EXT\n';
const vert='#define attribute in\n#define varying out\nuniform mat4 modelViewMatrix,modelMatrix,projectionMatrix; uniform vec3 cameraPosition; in vec3 position;\n';
const frag='uniform vec3 cameraPosition;\n#define texture2D texture\n#define varying in\n#define gl_FragDepthEXT gl_FragDepth\n#define gl_FragColor FragColor\n#define TONE_MAPPING\nout vec4 FragColor;\n'+T.ShaderChunk.tonemapping_pars_fragment+'\nvec3 toneMapping(vec3 c){return ACESFilmicToneMapping(c);}\n'+T.ShaderChunk.colorspace_pars_fragment+'\nvec4 linearToOutputTexel(vec4 c){return sRGBTransferOETF(c);}\n';
const programs=new Set();
function program(key,m){if(programs.has(key))return;programs.add(key);fs.writeFileSync(key+'.vert',prefix+vert+expand(m.vertexShader));fs.writeFileSync(key+'.frag',prefix+frag+expand(m.fragmentShader));}
for(const [key,m] of [['sky',sky],['cloud',cloud],['terrain',terrain.material],...extra.map(([key,obj])=>[key,obj.material]),['rain',weatherDisplay.rain.material]])program(key,m);
let seq=0;const save=(name,a)=>{fs.writeFileSync(name,Buffer.from(a.buffer,a.byteOffset,a.byteLength));return name;};
const textures={},texNames=new Map();function unis(m){let d={};for(const [k,q] of Object.entries(m.uniforms)){const x=q.value;if(x?.isTexture){if(!texNames.has(x)){const n='tex'+texNames.size;texNames.set(x,n);textures[n]={w:x.image.width,h:x.image.height,wrapS:x.wrapS===T.RepeatWrapping,wrapT:x.wrapT===T.RepeatWrapping,mipmaps:x.generateMipmaps!==false};save(n+'.rgba',x.image.data);}d[k]=texNames.get(x);}else d[k]=Array.isArray(x)?x.flatMap(z=>z?.toArray?z.toArray():z):ArrayBuffer.isView(x)?[...x]:x?.toArray?x.toArray():x;}return d;}
function object(key,ob){const g=ob.geometry,a={};for(const [n,b] of Object.entries(g.attributes)){if(!['terrain','rain'].includes(key)&&n!=='position')continue;a[n]={size:b.itemSize,file:save(seq+'-'+n+'.bin',b.array)};}const idx=g.index,rec={key,attrs:a,idx:idx?save(seq+'-index.bin',idx.array):null,indext:idx?.array.BYTES_PER_ELEMENT,count:Math.min(idx?.count||g.attributes.position.count,g.drawRange.count),mode:ob.isLineSegments?'lines':'triangles',mvp:new T.Matrix4().multiplyMatrices(cam.matrixWorldInverse,ob.matrixWorld).toArray(),world:ob.matrixWorld.toArray(),u:unis(ob.material),double:ob.material.side===T.DoubleSide,side:ob.material.side,order:ob.renderOrder};seq++;return rec;}
function mergedTerrain(){const attributes={position:3,aRadial:3,aGroundNormal:3,aColor:3,aShelf:1,aSurfaceMSL:1,aInlandWater:1},p={},idx=[];for(const k of Object.keys(attributes))p[k]=[];const mat=terrain.material;for(const q of terrain.active){const g=q.g,n=p.position.length/3,wp=q.center.clone().add(terrain.group.position);for(const [key] of Object.entries(attributes)){const attr=g.attributes[key],a=attr?.array??new Float32Array(g.attributes.position.count*attributes[key]);if(key==='position'){for(let j=0;j<a.length;j+=3)p[key].push(a[j]+wp.x,a[j+1]+wp.y,a[j+2]+wp.z);}else {const norm=key==='aColor'?255:key==='aGroundNormal'?32767:1;for(const v of a)p[key].push(v/norm);}}for(const v of g.index.array)idx.push(n+v);}const g=new T.BufferGeometry();for(const [k,s] of Object.entries(attributes))g.setAttribute(k,new T.BufferAttribute(new Float32Array(p[k]),s));g.setIndex(new T.BufferAttribute(new Uint32Array(idx),1));const o=new T.Mesh(g,mat);o.updateMatrixWorld();const rec=object('terrain',o);g.dispose();return rec;}
let ocean=home.clone();outer:for(let j=0;j<35;j++)for(let k=-30;k<30;k++){const p=geo(COAST_SPAWN.lat+j*.012,COAST_SPAWN.lon+k*.012);if(landMask(p)<-.025){ocean=p;break outer;}}
function pose(name,loc,alt,pitch,solar,haze,vis,heading=null,seconds=60,enable=true,solarAzimuth=90){const up=loc.clone(),origin=loc.clone().multiplyScalar(R+alt);cam.position.set(0,0,0);cam.up.copy(up);const E=V(loc.z,0,-loc.x).normalize(),N=V().crossVectors(loc,E).normalize();const tangent=heading===null?forward.clone().addScaledVector(up,-forward.dot(up)).normalize():N.multiplyScalar(Math.cos(heading*D)).addScaledVector(E,Math.sin(heading*D)).normalize(),dir=tangent.clone().multiplyScalar(Math.cos(pitch*D)).addScaledVector(up,Math.sin(pitch*D));cam.lookAt(dir);cam.updateMatrixWorld(true);
 const sunE=V(loc.z,0,-loc.x).normalize(),sunN=V().crossVectors(up,sunE);const sun=up.clone().multiplyScalar(solar).addScaledVector(sunE,Math.sin(solarAzimuth*D)*Math.sqrt(1-solar*solar)).addScaledVector(sunN,Math.cos(solarAzimuth*D)*Math.sqrt(1-solar*solar)).normalize();radiation.displaySun.copy(sun);terrain.material.uniforms.uSun.value.copy(sun);
 const shade=weather.sample(origin,seconds);haze=enable?shade.haze:0;vis=enable?shade.visibility:1e8;const u=sky.uniforms,t=Math.tan(cam.fov*D/2);u.uRadial.value.copy(up);u.uAlt.value=(origin.length()-R)/R;u.uRight.value.copy(V(1)).applyQuaternion(cam.quaternion).multiplyScalar(t*cam.aspect);u.uUp.value.copy(V(0,1)).applyQuaternion(cam.quaternion).multiplyScalar(t);u.uForward.value.copy(dir);u.uWeatherHaze.value=haze*.78;
 terrain.material.uniforms.uWeatherHaze.value=haze;terrain.material.uniforms.uWeatherVisibility.value=vis;if(terrain.material.uniforms.uOceanTime)terrain.material.uniforms.uOceanTime.value=7;
 
 weatherDisplay.update({pos:origin,time:seconds,vel:V()},origin,1/60,0,cam,enable,shade,seconds);
 globalCloud.prepareView(origin,origin,seconds);
 const immersion=volumeSystem?.update(origin,origin,seconds,enable,cam)||0;
 if(weatherDisplay.visualState){const look=weatherDisplay.visualState(origin,seconds,1,enable,immersion);weatherDisplay.bindSkyOptics(sky,look,quality);terrain.material.uniforms.uWeatherHaze.value=look.haze;terrain.material.uniforms.uWeatherVisibility.value=look.visibility;}
 shadowSystem?.update({enabled:enable,quality:cloudQuality,cameraWorld:origin});
 for(let i=0;i<1500;i++){surface.prepare(origin,origin,seconds,enable,quality);if(!terrain.stats.pending)break;}if(terrain.stats.pending)throw Error('terrain not settled');sc.updateMatrixWorld(true);
 const vol=[];let vi=0;
 if(volumeSystem)for(const o of volumeSystem.group.children.filter(o=>o.visible&&o.isMesh&&o.material.visible)){const k='volume'+vi++;program(k,o.material);vol.push(object(k,o));}
 const rain=weatherDisplay.rain.visible?[object('rain',weatherDisplay.rain)]:[];
 const centers=volumeSystem?.describeCenters?.()||[]; const lookAt=V(...loc.toArray()).multiplyScalar(R+alt);const prc=centers.map(c=>{const p=V(...(c.core||c.xyz)),q=p.clone().sub(lookAt).project(cam);return {id:c.id,species:c.species,base:c.base,top:c.top,opacity:c.opacity,xyz:c.xyz,core:c.core,xNDC:q.x,yNDC:q.y,inFront:lookAt.clone().sub(p).dot(dir)<0,slantM:p.distanceTo(lookAt),life:c.lifecycleStage??null};});const result={name,quality,altitudeM:alt,seed:weather.seed,seconds,immersion,centers:prc,volumeStats:{...volumeSystem.stats},shade:{cloudiness:shade.cloudiness,haze:shade.haze,humidity:shade.humidity,precipitation:shade.precipitation,rainRate:shade.rainRate,storm:shade.storm,wind:shade.wind.toArray(),visibility:shade.visibility},volumes:vol,rain,projection:cam.projectionMatrix.toArray(),camera:cam.position.toArray(),sky:object('sky',radiation.sky),terrain:mergedTerrain(),cloud:enable?object('cloud',globalCloud.middle):{...object('cloud',globalCloud.middle),count:0},extras:extra.filter(([key,obj])=>enable&&obj.visible&&obj.material.visible).map(([key,obj])=>object(key,obj)),tiles:terrain.stats.tiles,triangles:terrain.stats.triangles};fs.writeFileSync(name+'.json',JSON.stringify(result));console.log(name,terrain.stats.tiles,terrain.stats.triangles);}

const p=(id,point,alt,pitch,solar,heading)=>({id,point:point.toArray(),alt,pitch,solar,heading});
let plan;
if(planPath&&fs.existsSync(planPath))plan=JSON.parse(fs.readFileSync(planPath,'utf8'));
else{
 // Each case uses a deterministic regional weather seed and fixed sun angle/time/camera.
 const nearby=(f,r)=>home.clone().addScaledVector(forward,f*1000/R).addScaledVector(right,r*1000/R).normalize();
 const part=nearby(6,-3),overcast=nearby(6,-1),wet=nearby(28,5),clear=nearby(4,-1);
 let through=wet,throughAlt=3500;
 if(volumeSystem){const op=home.clone().multiplyScalar(R+3500);volumeSystem.update(op,op,60,true,cam);}
 const centers=volumeSystem?.describeCenters?.()||[];
 const core=centers.find(x=>x.kind==='cumulonimbus'&&x.core)||centers.find(x=>x.core);
 if(core){const q=V(...core.core);through=q.clone().normalize();throughAlt=q.length()-R;}
 plan=[p('clear-midday',clear,3500,-15,.85,135),p('partly-afternoon',part,1300,5,.38,135),p('dense-deck',overcast,1200,8,.6,135),p('cloud-penetration',through,throughAlt,0,.55,135),p('above-clouds',home,15000,-18,.7,135),p('sunset-ocean',home,1200,-4,.02,90),p('thunderstorm',wet,1300,12,.4,135),p('far-mountains',home,6500,-10,.35,130)];
 if(planPath)fs.writeFileSync(planPath,JSON.stringify(plan,null,2));
}
const filter=process.env.MERIDIAN_SCENES?.split(',');for(const q of plan.filter(x=>!filter||filter.includes(x.id)))pose(q.id,V(...q.point),q.alt,q.pitch,q.solar,0,1e8,q.heading,q.seconds??60,true,q.solarAzimuth??90);
fs.writeFileSync('textures.json',JSON.stringify(textures));shadowSystem?.dispose?.();radiation.dispose();volumeSystem?.dispose?.();weatherDisplay.dispose();globalCloud.dispose();surface.dispose();
