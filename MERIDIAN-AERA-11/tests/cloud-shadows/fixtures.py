"""Prepare the actual production terrain shader/geometry and independent, fixed-camera control cases.
Transient files go to the current working directory; run this script from a scratch directory."""
from pathlib import Path
import sys,subprocess
src=Path(__file__).resolve().parents[2]
f=(src/'tests/environment-review/fixtures.mjs').read_text()
f=f.replace('weatherDisplay.bindCloudMaterial(globalCloud.bindings);',"""weatherDisplay.bindCloudMaterial(globalCloud.bindings);
const {bindTerrainCloudShadow}=await imp('cloud-shadow.js');const shadows=bindTerrainCloudShadow(terrain.material,globalCloud.bindings);
if(terrain.material.uniforms.uShadowCloud!==globalCloud.middle.material.uniforms.uCloud||terrain.material.uniforms.wxCells!==globalCloud.middle.material.uniforms.wxCells)throw Error('Field mismatch');
""")
f=f.replace(' const result={name,',' shadows.update({enabled:true,quality:"high",cameraWorld:origin});\n const result={name,',1).replace("clear:process.argv.includes('--clear')","clear:true",1)
s0=f.index('if(process.argv.includes(\'--landmarks\'))');s1=f.index("fs.writeFileSync('textures.json'",s0)
f=f[:s0]+"""
// The spawn column itself can now be fully dry. Deliberately choose the wet
// coast of the reproducible seed=1234 near its large departure cell instead.
const wetCoast=geo(30.662,17.452);
pose('sun',wetCoast,8000,-64,.7,.07,160000,120);
pose('night',wetCoast,8000,-64,-.55,.07,160000,120);
const scene=JSON.parse(fs.readFileSync('sun.json'));const night=JSON.parse(fs.readFileSync('night.json'));
const write=(name,doc,updates)=>fs.writeFileSync(name+'.json',JSON.stringify({...doc,terrain:{...doc.terrain,u:{...doc.terrain.u,...updates}}}));
const transport=t=>{weather.sample(wetCoast.clone().multiplyScalar(R+1550),t);
 return {uCloudBackLow:terrain.material.uniforms.uCloudBackLow.value.toArray(),uShadowTime:t};};
write('full',scene,{uShadowGain:1});write('off',scene,{uShadowGain:0});write('later',scene,{uShadowGain:1,...transport(360)});write('short',scene,{uShadowGain:1,...transport(70)});write('standard',scene,{uShadowGain:.80,uShadowPerVertex:1});write('precise80',scene,{uShadowGain:.80,uShadowPerVertex:0});write('pause',scene,{uShadowGain:1});write('night-off',night,{uShadowGain:0});write('night-on',night,{uShadowGain:1});
const eye=home.clone().multiplyScalar(R+8000);shadows.update({enabled:true,quality:'low',cameraWorld:eye});if(terrain.material.uniforms.uShadowGain.value!==0)throw Error('low');write('low',scene,{uShadowGain:terrain.material.uniforms.uShadowGain.value});
shadows.update({enabled:false,quality:'high',cameraWorld:eye});if(terrain.material.uniforms.uShadowGain.value!==0)throw Error('off switch');write('wxoff',scene,{uShadowGain:terrain.material.uniforms.uShadowGain.value});
shadows.update({enabled:true,quality:'high',cameraWorld:home.clone().multiplyScalar(R+400000)});if(terrain.material.uniforms.uShadowGain.value!==0)throw Error('orbit');
"""+f[s1:]
p=Path('shadow-fixture.mjs');p.write_text(f)
subprocess.run(['node',str(p),str(src)],check=True)
