"""Render controls with the shipped shaders, sphere meshes and procedural texture on EGL/GLES.
Usage: python3 tests/clear-sky-decks-v19a/check.py [--project-source /path/to/baseline] [--output /tmp/report].
Controls remove only a draw or its receiving shadow, with camera, material settings, lighting and seed frozen.
"""
import argparse,copy,json,os,pathlib,subprocess,sys,tempfile,shutil
import numpy as np
from PIL import Image,ImageDraw
here=pathlib.Path(__file__).resolve().parents[2]
parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('--project-source',type=pathlib.Path,default=here);parser.add_argument('--output',type=pathlib.Path,default=here/'review-v19a/decks');parser.add_argument('--baseline',action='store_true');args=parser.parse_args()
out=args.output.resolve();out.mkdir(parents=True,exist_ok=True);src=args.project_source.resolve()
# Reuse the project's actual production-shader/terrain compiler fixture rather
# than independently implementing clouds, texture sampling or optical blending.
scenarios=[
 ['dry',19.827,-23.2146,14500,-77,.68,135],
 ['broken',36.1635,17.4998,12500,-67,.68,145],
 ['wet',-25.0,57.2,15000,-58,.68,155],
 ['wisps',38.5755,118.9284,7400,12,.56,72],
 ['gold',38.5755,118.9284,7400,12,.045,72],
]
with tempfile.TemporaryDirectory(prefix='mer-clear-decks-') as tmp_dir:
 os.chdir(tmp_dir);src_js=(here/'tests/cloud-layers/fixtures.mjs').read_text()
 lhs=src_js.index('for(const [alt,pitch] of ');rhs=src_js.index("fs.writeFileSync('textures.json'",lhs)
 src_js=src_js[:lhs]+"""
 const rows="""+json.dumps(scenarios)+""";
 const meta=[];
 for (const [id,lat,lon,alt,pitch,sun,head] of rows){const p=geo(lat,lon), wx=weather.sample(p.clone().multiplyScalar(R+alt),60);
   meta.push({id,lat,lon,alt,pitch,sun,heading:head,humidity:wx.humidity,cloudiness:wx.cloudiness,seed:1234,t:60});pose(id,p,alt,pitch,sun,wx.haze,wx.visibility,head);}
 fs.writeFileSync('coverage-inputs.json',JSON.stringify(meta));
 """+src_js[rhs:]
 src_js=src_js.replace('weatherDisplay.bindCloudMaterial(globalCloud.bindings);',"""weatherDisplay.bindCloudMaterial(globalCloud.bindings);
 const {bindTerrainCloudShadow}=await imp('cloud-shadow.js'),shadow=bindTerrainCloudShadow(terrain.material,globalCloud.bindings);""")
 src_js=src_js.replace(' const result={name,',' shadow.update({enabled:true,quality:"high",cameraWorld:origin});\n const result={name,')
 pathlib.Path('still.mjs').write_text(src_js);subprocess.run(['node','still.mjs',str(src)],check=True)
 jobs=[]
 for id,*_ in scenarios:
  d=json.load(open(id+'.json'));shell=[d['cloud'],*d['extras']]
  for label in ('none','middle','low','high','all','shadow-off'):
   v=copy.deepcopy(d)
   if label!='all':
    if label not in ('middle','shadow-off'):v['cloud']['count']=0
    if label=='shadow-off':v['terrain']['u']['uShadowGain']=0
    else:v['extras']=[o for o in v['extras'] if o['key']==label+'cloud']
   n=id+'-'+label;jobs.append(n);pathlib.Path(n+'.json').write_text(json.dumps(v))
 subprocess.run([sys.executable,str(here/'tests/environment-review/render.py'),*jobs],env=dict(os.environ,MERIDIAN_EGL_REPEATS='4'),check=True,stdout=open('runtime.log','w'))
 def pixels(n):return np.asarray(Image.open(n+'.png').convert('RGB'),dtype=np.int16)
 def metrics(a,b):
  # Count a pixel if ANY 8-bit sRGB channel differs. Two-level threshold is less
  # sensitive to framebuffer quantisation when describing visible area.
  x=np.abs(a-b);d=x.max(axis=2)
  return dict(visiblePercent=round(float((d>2).mean()*100),3),anyPixels=int((d>0).sum()),meanRGBDelta=round(float(x.mean()),3),maxRGBDelta=int(x.max()))
 r={'renderer':pathlib.Path('runtime.log').read_text().splitlines()[0], 'size':[720,405],'samples':json.load(open('coverage-inputs.json')),'comparisons':{}}
 for id,*_ in scenarios:
  clear=pixels(id+'-none');base=pixels(id+'-all')
  r['comparisons'][id]={k:metrics(pixels(id+'-'+k),clear) for k in ['low','middle','high','all']}
  r['comparisons'][id]['shadowSwitch']=metrics(pixels(id+'-shadow-off'),base)
  # Only matched wet/dry controls are claims; the camera may legitimately see
  # another cloud outside the current region in other framings.
  if not args.baseline and id=='dry':
   assert r['comparisons'][id]['all']['anyPixels']==0,r['comparisons'][id]
   assert r['comparisons'][id]['shadowSwitch']['anyPixels']==0,r['comparisons'][id]
 if not args.baseline:
  assert all(r['comparisons']['wet'][s]['anyPixels']>500 for s in ('low','middle','high')),r['comparisons']['wet']
  assert r['comparisons']['wisps']['high']['anyPixels']>1500,r['comparisons']['wisps']
 for id in ['dry','wet','wisps','gold']:
  shutil.copyfile(id+'-all.png',out/(id+'.png'))
 tiles=[('dry','all','True dry column / 14.5 km'),('broken','all','Broken field / 12.5 km'),('wet','all','Wet deck / 15 km'),('wisps','high','Ice filaments only / daylight'),('gold','high','Same camera / low sun'),('wet','high','Ice layer only / from above')]
 sheet=Image.new('RGB',(360*3,225*2),(24,30,41));draw=ImageDraw.Draw(sheet)
 for i,(n,k,l) in enumerate(tiles):
  xy=(360*(i%3),225*(i//3));sheet.paste(Image.open(n+'-'+k+'.png').convert('RGB').resize((360,203),Image.Resampling.LANCZOS),xy);draw.text((xy[0]+7,xy[1]+205),l,fill='#ebeff5')
 sheet.save(out/'controlled-deck-scenes.jpg',quality=90)
 r['notes']='720x405 actual shipped GLSL/settled terrain via Mesa GLES software renderer. Same scene with one/all draw toggles. Not browser or user-GPU FPS; screen pixels ≠ hemispheric cloud fraction.'
 (out/'controls.json').write_text(json.dumps(r,indent=2));print(json.dumps(r['comparisons'],indent=1),flush=True)
