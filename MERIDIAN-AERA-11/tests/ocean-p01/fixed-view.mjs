// Generates an environment-only GLES frame through the project's production
// Terrain, WeatherSystem, BufferGeometry, fragment sources and atlas. Keep
// world seed, weather seed, camera, solar direction and sim time fixed in A/B.
// Extra false-colour frame is explicitly a DIAGNOSTIC, not the beauty capture.
import fs from 'node:fs';import path from 'node:path';import {execFileSync} from 'node:child_process';import {fileURLToPath} from 'node:url';
const src=path.resolve(process.argv[2]),out=path.resolve(process.argv[3]);fs.mkdirSync(out,{recursive:true});
const d=Math.PI/180,site=(a,b)=>[Math.cos(a*d)*Math.cos(b*d),Math.sin(a*d),-Math.cos(a*d)*Math.sin(b*d)];
const a=site(30.833696842492166,17.593258189065626),b=site(30.761797549367518,17.572107333037053),m=a.map((v,i)=>v+b[i]),mid=m.map(v=>v/Math.hypot(...m));
const plan=[{id:'dual-ocean',point:mid,alt:5500,pitch:-89.75,solar:.69,heading:90}];
fs.writeFileSync(path.join(out,'plan.json'),JSON.stringify(plan,null,2));
let h=fs.readFileSync(path.join(src,'tests/environment-experience/fixtures.mjs'),'utf8');const replace=(s,v)=>{if(!h.includes(s))throw Error(s);h=h.replace(s,v);};
replace('q.heading,60,true)','q.heading,3600,false)');
if(h.includes('aColor:3,aShelf:1}')&&fs.readFileSync(path.join(src,'terrain.js'),'utf8').includes("setAttribute('aSurfaceMSL'"))replace('aColor:3,aShelf:1}','aColor:3,aShelf:1,aSurfaceMSL:1,aInlandWater:1}');
replace('if(terrain.material.uniforms.uOceanTime)terrain.material.uniforms.uOceanTime.value=7;',`surface.prepare(origin,origin,seconds,true,quality);
 const marks=${JSON.stringify([a,b])}.map(p=>{const n=new T.Vector3(...p),v=n.clone().multiplyScalar(R).sub(origin).project(cam);return {x:(v.x*.5+.5)*720,y:(.5-v.y*.5)*405,localIce:0,packedOptics:surface.hydrosphere.opticsAt(n)};});fs.writeFileSync('geometry.json',JSON.stringify({marks,simTime:seconds,terrainSeed:893,weatherSeed:weather.seed,solar,origin:origin.toArray(),view:cam.quaternion.toArray(),verticalFov:cam.fov,shadowOff:true,atmosphericFogOff:true},null,2));`);
replace('surface.prepare(origin,origin,terrain.material.uniforms.uOceanTime.value,false);','surface.prepareTerrainOnly(origin,origin);');
fs.writeFileSync(path.join(out,'fixture.mjs'),h);
const env={...process.env,MERIDIAN_SEED:'893',MERIDIAN_WEATHER_SEED:'893'};
execFileSync(process.execPath,[path.join(out,'fixture.mjs'),src,path.join(out,'plan.json')],{cwd:out,env,stdio:'inherit'});
let frag=fs.readFileSync(path.join(out,'terrain.frag'),'utf8');const mark='gl_FragColor=vec4(col,1.);';const i=frag.lastIndexOf(mark);if(i<0)throw Error('terrain shader output');
const px=frag.includes('vec4 regionalOcean(')?'regionalOcean(normalize(vRad),vec4(uSeaState,uSeaWind)).r':'uSeaState';
fs.writeFileSync(path.join(out,'terrain-diagnostic.frag'),frag.slice(0,i)+'float plotted='+px+';gl_FragColor=vec4(plotted,openWater,0.,1.);\n}');fs.copyFileSync(path.join(out,'terrain.vert'),path.join(out,'terrain-diagnostic.vert'));
const f=JSON.parse(fs.readFileSync(path.join(out,'dual-ocean.json')));f.terrain.key='terrain-diagnostic';f.name='dual-state';fs.writeFileSync(path.join(out,'dual-state.json'),JSON.stringify(f));
execFileSync('python',[path.join(src,'tests/environment-experience/render.py'),'dual-ocean','dual-state'],{cwd:out,env,stdio:'inherit'});
