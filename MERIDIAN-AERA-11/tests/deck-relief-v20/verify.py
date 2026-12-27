"""Reproduce the environment-only middle bank before/after. Run: python3 tests/deck-relief-v20/verify.py BASELINE CANDIDATE OUTPUT [SCRATCH].
Actual production geometry and GLSL in EGL/GLES3. Opaque terrain, local Cu and other sheets are
removed ONLY from this isolation; the separate V20 atmosphere matrix tests actual combined frames.
"""
import copy,json,math,os,pathlib,shutil,subprocess,sys,tempfile
import numpy as np
from PIL import Image,ImageDraw
tool=pathlib.Path(__file__).resolve().parents[2]
base,cand,out=map(lambda p:pathlib.Path(p).resolve(),sys.argv[1:4]);out.mkdir(parents=True,exist_ok=True)
work=pathlib.Path(sys.argv[4]).resolve() if len(sys.argv)>4 else pathlib.Path(tempfile.mkdtemp(prefix='mer-v20-relief-'));work.mkdir(exist_ok=True,parents=True)
# Same synthetic open ocean column, camera and sun. Avoid attributing new terrain, ocean
# or vehicle visual changes to clouds. Seed=1234, simulation t=60 seconds.
cases=[['5k',5000,1,.61],['8k',8000,-13,.61],['11k',11000,-18,.61],['14k',14000,-19,.61],['17k',17000,-22,.61],['base',4200,10,.52],['sunset',8000,-13,.035]]
rows={}
for source,label in [(base,'V19b'),(cand,'V20')]:
 d=work/label;d.mkdir(exist_ok=True);os.chdir(d)
 f=(tool/'tests/cloud-layers/fixtures.mjs').read_text();a=f.index('for(const [alt,pitch] of ');b=f.index("fs.writeFileSync('textures.json'",a)
 f=f[:a]+"for(const [id,a,p,s] of "+json.dumps(cases)+")pose(id,geo(-25,57.2),a,p,s,0,140000,62);\n"+f[b:]
 pathlib.Path('pose.mjs').write_text(f);subprocess.run(['node','pose.mjs',str(source)],check=True,stdout=open('fixtures.log','w'))
 frames=[]
 for name,alt,pitch,solar in cases:
  j=json.load(open(name+'.json'));r=copy.deepcopy(j);r['extras']=[];r['sky']['count']=0;r['terrain']['count']=0;r['clear']=False;n=name+'-middle-only';frames.append(n);pathlib.Path(n+'.json').write_text(json.dumps(r))
 subprocess.run([sys.executable,str(tool/'tests/environment-review/render.py'),*frames],env=dict(os.environ,MERIDIAN_EGL_REPEATS='6'),check=True,stdout=open('gpu.log','w'))
 rows[label]=json.load(open('result.json'))
rows['comparisons']={};bounds={}
for name,alt,*_ in cases:
 old,new=[np.asarray(Image.open(work/v/(name+'-middle-only.png')).convert('RGB'),dtype=np.int16) for v in ['V19b','V20']]; delta=np.abs(old-new)
 inputs={v:json.load(open(work/v/(name+'.json'))) for v in ['V19b','V20']}
 rows['comparisons'][name]={'altitudeM':alt,'countChangedPixelsGT2':int((np.max(delta,2)>2).sum()),'meanAbsRGBDelta':round(float(delta.mean()),4),'drawTriangles':{v:r['cloud']['count']//3 for v,r in inputs.items()}}
 assert rows['comparisons'][name]['countChangedPixelsGT2']>2000,(name,rows['comparisons'][name])
# Explicitly inspect top/base height using actual vertex outputs at the active
# samples whose view cameras can resolve relief.
if not os.path.isfile(work/'V20'/'5k-middle-only.png'): raise RuntimeError('missing EGL capture')
subprocess.run([sys.executable,str(pathlib.Path(__file__).parent/'height.py'),str(work/'V20'),str(out)],check=True)
for name,_,_,_ in cases:
 if name in ('5k','8k','14k','base','sunset'):
  for v in ('V19b','V20'):
   Image.open(work/v/(name+'-middle-only.png')).convert('RGB').resize((480,270),Image.Resampling.LANCZOS).save(out/(name+'-'+v+'.jpg'),quality=91)
names=['base','5k','8k','14k'];panel=Image.new('RGB',(960,4*288),'#151e2a');pen=ImageDraw.Draw(panel)
for n,k in enumerate(names):
 for i,v in enumerate(('V19b','V20')):
  panel.paste(Image.open(out/(k+'-'+v+'.jpg')),(i*480,n*288));pen.text((i*480+6,n*288+270),k+' / '+v+' / isolated middle bank',fill='#e2ebf2')
panel.save(out/'middle-bank-before-after.jpg',quality=91)
rows['scope']='Actual production middle-cloud draw only on neutral background; 720x405 GLES3 software, identical photos, seed=1234; no vehicle or clear-sky layers, not a browser. No claimed 60 FPS. Relief height diagnostic uses transform feedback of actual production vertex shader.'
rows['initial']=dict(seed=1234,latitude=-25,longitude=57.2,heading=62,timeSeconds=60)
(out/'controls.json').write_text(json.dumps(rows,indent=2));print(json.dumps(rows['comparisons'],indent=2))
