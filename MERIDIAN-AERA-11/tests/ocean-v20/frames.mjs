// Fixed cameras for a before/after evaluation; run with V19b or V20 project path.
// Uses the shipping Terrain/WeatherSystem, settled level of detail and actual GLSL.
// The additional mask draw is diagnostic only; it cannot affect a beauty frame.
import fs from 'node:fs';import path from 'node:path';import {pathToFileURL,fileURLToPath} from 'node:url';import {execFileSync} from 'node:child_process';
const src=path.resolve(process.argv[2]),out=path.resolve(process.argv[3]);fs.mkdirSync(out,{recursive:true});const T=await import(pathToFileURL(path.join(src,'vendor/three.module.min.js'))),{R,COAST_SPAWN,landMask}=await import(pathToFileURL(path.join(src,'terrain.js'))),{WeatherSystem}=await import(pathToFileURL(path.join(src,'weather.js')));
const {lat,lon}=COAST_SPAWN,rad=Math.PI/180,home=new T.Vector3(Math.cos(lat*rad)*Math.cos(lon*rad),Math.sin(lat*rad),-Math.cos(lat*rad)*Math.sin(lon*rad)),east=new T.Vector3(home.z,0,-home.x).normalize(),north=new T.Vector3().crossVectors(home,east).normalize(),off=home.clone().addScaledVector(north,71000/R).addScaledVector(east,8500/R).normalize();if(landMask(off)>-.018)throw Error('Open-water reference point is not wet');const w=new WeatherSystem(1234),storm=w.frontDirection(1,60).toArray();
const s=(id,point,alt,pitch,solar,heading,seconds=60,enabled=false)=>({id,point,alt,pitch,solar,heading,seconds,enabled}),o=off.toArray(),h=home.toArray();
let plan=[s('sea-low',o,120,-12,.62,129),s('sea-mid',o,1600,-17,.53,129),s('sea-cruise',o,5600,-22,.53,129),s('sea-shore',h,720,-9,.29,129),s('sea-sunset',o,850,-6,.085,90),s('sea-night',o,1200,-16,-.32,129),s('sea-orbit',o,400000,-57,.47,129),s('sea-storm',storm,650,-12,.39,129,60,true),s('sea-later',o,1600,-17,.53,129,63.6),s('sea-glint',o,160,-10,.225,88)];
if(process.argv[4]&&fs.existsSync(process.argv[4]))plan=JSON.parse(fs.readFileSync(process.argv[4],'utf8'));
else{
 const wave=await import(pathToFileURL(path.join(src,'ocean-waves.js')));
 if(wave.sampleSeaEnvironment){const WX=new WeatherSystem(1234),env=wave.createSeaEnvironment(),pos=new T.Vector3(),candidates=[];
  for(let i=0;i<3200;i++){const y=1-2*(i+.5)/3200,rr=Math.sqrt(1-y*y),a=i*2.39996323,n=new T.Vector3(rr*Math.cos(a),y,rr*Math.sin(a));if(Math.abs(y)>.91||landMask(n)>-.007)continue;
   wave.sampleSeaEnvironment(WX,true,pos.copy(n).multiplyScalar(R+10),60,env);const w=WX.sample(pos,60);candidates.push({n:n.toArray(),s:env.strength,c:w.cloudiness});}
  for(const [name,rough,cover]of [['calm',.09,.04],['moderate',.39,.38],['strong',.63,.50],['extreme',.94,.99]]){let best=Infinity,q;for(const v of candidates){const e=Math.abs(v.s-rough)+.15*Math.abs(v.c-cover);if(e<best){q=v;best=e;}}plan.push(s('sea-'+name,q.n,48,-12,.72,129,60,true));}}
}
fs.writeFileSync(path.join(out,'plan.json'),JSON.stringify(plan,null,2));
const f=path.join(src,'tests/environment-experience/fixtures.mjs'),tmp=path.join(out,'create.mjs');let harn=fs.readFileSync(f,'utf8');
function sub(a,b){if(!harn.includes(a))throw Error('fixture drift: '+a);harn=harn.replace(a,b);}
sub('if(terrain.material.uniforms.uOceanTime)terrain.material.uniforms.uOceanTime.value=7;','surface.prepare(origin,origin,seconds-12,enable,quality);surface.prepare(origin,origin,seconds,enable,quality);');
sub('surface.prepare(origin,origin,terrain.material.uniforms.uOceanTime.value,false);','surface.prepareTerrainOnly(origin,origin);');
sub('q.heading,60,true)','q.heading,q.seconds??60,q.enabled!==false)');
sub("const rec=object('terrain',o);g.dispose();return rec;", "const rec=object('terrain',o);if(mat.vertexShader.includes('meridianGerstnerInverse')){rec.key='terrain-swell';program(rec.key,mat);}g.dispose();return rec;");
fs.writeFileSync(tmp,harn);execFileSync(process.execPath,[tmp,src,path.join(out,'plan.json')],{cwd:out,stdio:'inherit'});
// Mask excludes sky, land, sea ice and transition pixels for coverage/contrast statistics.
for(const key of ['terrain','terrain-swell']){if(!fs.existsSync(path.join(out,key+'.frag')))continue;const terrain=fs.readFileSync(path.join(out,key+'.frag'),'utf8'),end=terrain.lastIndexOf('gl_FragColor=vec4(col,1.);');if(end<0)throw Error('terrain output anchor');fs.writeFileSync(path.join(out,key+'-ocean-mask.frag'),terrain.slice(0,end)+'gl_FragColor=vec4(openWater,0.,0.,1.);\n}');fs.copyFileSync(path.join(out,key+'.vert'),path.join(out,key+'-ocean-mask.vert'));}
for(const b of plan){const d=JSON.parse(fs.readFileSync(path.join(out,b.id+'.json')));d.name=b.id+'-mask';d.terrain.key+='-ocean-mask';d.sky.count=0;d.cloud.count=0;d.extras=[];d.volumes=[];d.rain=[];fs.writeFileSync(path.join(out,d.name+'.json'),JSON.stringify(d));}
