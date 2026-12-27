"""Paired fixed-camera production GLES renders; no browser or hardware FPS claim.
Usage: python tests/particulate-p01/render.py [dust snow ash spray surfaceDust clear]
Read-only reuse of environment-experience serialization; renderer uses actual GLSL/real terrain.
For diagnostic isolation cloud meshes, vehicles and precipitation streaks are not drawn.
Only particle uniforms change in each disabled/enabled pair. Preserve base sky/weather fog.
"""
from pathlib import Path
import tempfile,subprocess as sp,json,sys,shutil,os
import numpy as np
from PIL import Image,ImageDraw
project=Path(__file__).resolve().parents[2]; evidence=project/'review-p01/particulate'
cases=json.loads((evidence/'cpu.json').read_text())['productionScenarios']
fixture=project/'tests/environment-experience/fixtures.mjs'
renderer=project/'tests/environment-experience/render.py'
common=fixture.read_text().split('let ocean=home.clone();')[0]
assert 'function mergedTerrain()' in common
common=common.replace('const programs=new Set();',"""const {PARTICULATE_OPTICAL_SOURCE}=await imp('particulate.js'),{ParticulateDisplay}=await imp('particulate-display.js');
const {WorldContext}=await imp('world-context.js');
const {useMarineSurfaceShader,makeOceanWaveUniforms}=await imp('hydrosphere-display.js');
const bindParticles=new ParticulateDisplay(PARTICULATE_OPTICAL_SOURCE).attachReceivers(terrain.material,sky),context=new WorldContext({weather});
const programs=new Set();""")
common=common.replace("['terrain',terrain.material],",'')
extra="""
const C=JSON.parse(fs.readFileSync(planPath)),loc=V(...C.unit),P=V(...C.ecefM),alt=P.length()-R,sec=C.timeS,kind=process.env.KIND;
const E=V(loc.z,0,-loc.x).normalize(),N=V().crossVectors(loc,E).normalize(),solar=.42;
const sun=loc.clone().multiplyScalar(solar).addScaledVector(E,Math.sqrt(1-solar*solar)).normalize();radiation.displaySun.copy(sun);terrain.material.uniforms.uSun.value.copy(sun);
const pitch=-4*D,heading=85*D,fw=N.clone().multiplyScalar(Math.cos(heading)).addScaledVector(E,Math.sin(heading)).multiplyScalar(Math.cos(pitch)).addScaledVector(loc,Math.sin(pitch)).normalize();
const rt=V().crossVectors(fw,loc).normalize(),ud=V().crossVectors(rt,fw).normalize(),su=sky.uniforms,tt=Math.tan(cam.fov*D/2);
cam.position.set(0,0,0);cam.up.copy(loc);cam.lookAt(fw);cam.updateMatrixWorld(true);
su.uRadial.value.copy(loc);su.uAlt.value=alt/R;su.uForward.value.copy(fw);su.uRight.value.copy(rt).multiplyScalar(tt*cam.aspect);su.uUp.value.copy(ud).multiplyScalar(tt);
const actualAir=context.sampleAir(P,sec),actualSurface=context.sampleSurface(P),sample=context.sampleParticulates(P,sec,undefined,actualAir,actualSurface);
const look=weatherDisplay.visualState(P,sec,1,true,0);weatherDisplay.bindSkyOptics(sky,look,'standard');
for(let i=0;i<1500;i++){surface.prepare(P,P,sec,false);if(!terrain.stats.pending)break;}
if(terrain.stats.pending)throw Error('terrain did not settle');
terrain.material.uniforms.uWeatherHaze.value=look.haze;terrain.material.uniforms.uWeatherVisibility.value=look.visibility;
const wu=makeOceanWaveUniforms();useMarineSurfaceShader(terrain.material,kind==='spray',wu);
if(!terrain.material.fragmentShader.includes('meridianPartRadiance'))throw Error('particles lost during shader switch');
if(!sky.fragmentShader.includes('meridianPartRadiance'))throw Error('sky lacks particulate transfer');
program('terrain',terrain.material);sc.updateMatrixWorld(true);
const land=mergedTerrain(),skyRec=object('sky',radiation.sky),counts={tiles:terrain.stats.tiles,triangles:terrain.stats.triangles},blank={...skyRec,count:0};
const M={projection:cam.projectionMatrix.toArray(),camera:[0,0,0]};
for(const enabled of [false,true]){
 bindParticles.update(sample,P,sec,actualAir.wind,enabled);const su=unis(sky),tu=unis(terrain.material);
 const name=enabled?'on':'off';const rec={name,...M,...counts,sky:{...skyRec,u:su},terrain:{...land,u:tu},cloud:blank,extras:[]};fs.writeFileSync(name+'.json',JSON.stringify(rec));}
fs.writeFileSync('textures.json',JSON.stringify(textures));fs.writeFileSync('optical-check.json',JSON.stringify({dominant:sample.dominantType,extinctionPerM:sample.extinctionPerM,marineVariant:kind==='spray',terrainShaderPresent:true,skyShaderPresent:true,counts}));
"""
env=dict(os.environ,LP_NUM_THREADS='2'); out={}; cols=[]
for kind in (sys.argv[1:] or ['dust','snow','ash','spray','surfaceDust','clear']):
 with tempfile.TemporaryDirectory(prefix='meridian-p01-particle-') as td:
  d=Path(td); (d/'run.mjs').write_text(common+extra);(d/'pose.json').write_text(json.dumps(cases[kind]))
  env.update(KIND=kind,MERIDIAN_SEED=str(cases[kind]['terrainSeed']),MERIDIAN_WEATHER_SEED=str(cases[kind]['weatherSeed']))
  sp.run(['node',str(d/'run.mjs'),str(project),str(d/'pose.json')],check=True,cwd=d,env=env)
  sp.run([sys.executable,str(renderer),'off','on'],check=True,cwd=d,env=env)
  g=json.loads((d/'optical-check.json').read_text());A=Image.open(d/'off.png').convert('RGB');B=Image.open(d/'on.png').convert('RGB');delta=abs(np.asarray(A).astype('int16')-np.asarray(B).astype('int16'));frac=float(np.mean(np.max(delta,axis=2)>2)); mae=float(np.mean(delta));
  assert (mae==0 and frac==0) if kind=='clear' else frac>.015,(kind,mae,frac)
  out[kind]={'kind':'production GLSL, software Mesa GLES3 720x405; not a browser','fixedWeather':cases[kind]['weatherSeed'],'timeS':cases[kind]['timeS'],'maeRGB255':mae,'fractionAbove2RGB':frac,'softwareRenderTiming':json.loads((d/'result.json').read_text()),**g}
  m=Image.new('RGB',(960,306),'#14191e'); dr=ImageDraw.Draw(m);dr.text((8,6),f'{kind.upper()}   |   PARTICULATE OFF',fill='white');dr.text((488,6),f'ON   |   same camera, lighting, weather, terrain, time',fill='white');m.paste(A.resize((480,270),Image.Resampling.LANCZOS),(0,27));m.paste(B.resize((480,270),Image.Resampling.LANCZOS),(480,27));m.save(evidence/(kind+'-ab.jpg'),quality=90);cols.append(m)
  print(kind,mae,frac,flush=True)
old=evidence/'gles.json'; prior=json.loads(old.read_text()) if old.is_file() else {};prior.update(out);old.write_text(json.dumps(prior,indent=2)+'\n')
