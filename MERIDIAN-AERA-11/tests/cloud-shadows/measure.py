"""Run after fixtures.py in its scratch directory. Saved frames are actual production
terrain rendered using surfaceless GLES. The ID-only rerender is instrumentation
(mixed shore pixels excluded from class stats), not production output."""
from pathlib import Path
import json,os,sys,subprocess,shutil
import numpy as np
from PIL import Image,ImageDraw,ImageFont
src=Path(__file__).resolve().parents[2]
renderer=str(src/'tests/environment-review/render.py')
out=Path(sys.argv[1] if len(sys.argv)>1 else 'shadow-evidence');out.mkdir(parents=True,exist_ok=True)
names=['off','full','standard','precise80','short','later','pause','low','wxoff','night-on','night-off']
def render(ns,repeat):
 subprocess.run([sys.executable,renderer,*ns],check=True,env=dict(os.environ,MERIDIAN_EGL_REPEATS=str(repeat)))
if os.environ.get('SHADOW_REUSE_FRAMES')!='1':render(names,4)
# Use a production fragment variable to identify *actual* terrain/land and
# diffuse transmission for each rendered pixel in identical GL camera/depth.
# This branch is applied to the disposable expanded shader ONLY.
p=Path('terrain.frag');orig=p.read_text()
try:
 tag='gl_FragColor=vec4(col,1.);'
 assert tag in orig
 p.write_text(orig.replace(tag,'gl_FragColor=vec4(land,1.-sunThroughCloud,1.-land,1.);return;'))
 for s,d in [('full','mask'),('later','masklater')]:
  data=json.loads(Path(s+'.json').read_text());Path(d+'.json').write_text(json.dumps(data))
 render(['mask','masklater'],4)
finally:p.write_text(orig)
def rgb(n):return np.asarray(Image.open(n+'.png').convert('RGB'),dtype=np.float32)
r={k:rgb(k) for k in [*names,'mask','masklater']}
m=r['mask']; masks={'land':(m[:,:,0]>250)&(m[:,:,2]<4),'water':(m[:,:,2]>250)&(m[:,:,0]<4)}
def metrics(d,mask):
 x=np.abs(d)[mask];return {'pixels':int(len(x)),'changed_ge_1_code_pct':round(float(100*np.mean(x.max(1)>=1)),3),'changed_gt_2_codes_pct':round(float(100*np.mean(x.max(1)>2)),3),'mean_abs_RGB_8bit':round(float(x.mean()),3),'p95_abs_RGB_8bit':round(float(np.percentile(x.mean(1),95)),3)}
dump={};checks={}
for tag,mask in masks.items():
 re={'shadow_on_vs_off':metrics(r['full']-r['off'],mask),'motion_10s':metrics(r['short']-r['full'],mask),'motion_300s':metrics(r['later']-r['full'],mask),'standard_vs_same_gain_per_pixel':metrics(r['standard']-r['precise80'],mask),
  'sun_transmission_attenuation_min_max':np.round(np.array([m[:,:,1][mask].min(),m[:,:,1][mask].max()])/255,4).tolist()}
 assert re['shadow_on_vs_off']['pixels']>2000 and re['shadow_on_vs_off']['changed_gt_2_codes_pct']>5 and re['motion_10s']['changed_ge_1_code_pct']>2 and re['motion_300s']['changed_gt_2_codes_pct']>5,tag
 dump[tag]=re
for a,b in [('off','low'),('off','wxoff'),('full','pause'),('night-off','night-on')]:
 e=int(np.count_nonzero(np.any(r[a]!=r[b],axis=2)));assert e==0,(a,b)
 checks[a+' vs '+b+' (changed pixels)']=e
def thumb(n): return Image.open(n+'.png').convert('RGB').resize((480,270),Image.Resampling.LANCZOS)
def heat(d):return Image.fromarray(np.uint8(np.clip(np.abs(d)*5,0,255))).resize((480,270),Image.Resampling.LANCZOS)
panel=Image.new('RGB',(960,608),'#18222c');draw=ImageDraw.Draw(panel)
font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',16)
for i,(im,title) in enumerate([(thumb('off'),'01 / Direct light, no cloud shadows'),(thumb('full'),'02 / Same sun + camera, projected clouds'),(thumb('later'),'03 / Same camera, cloud clock +300 s'),(heat(r['later']-r['full']),'04 / Motion only: |03 - 02| x5')]):
 x=(i%2)*480;y=(i//2)*304;panel.paste(im,(x,y+29));draw.text((x+8,y+5),title,fill='#e7edf2',font=font)
panel.save(out/'coast-shadow-comparison.png',optimize=True)
for name in ('off','full','standard','short','later','mask'):
 shutil.copyfile(name+'.png',out/(name+'.png'))
report={'method':'720x405 actual GLES 3.2 llvmpipe; fixed camera, sim sun, fog and waves; opaque terrain only. Render contribution test, not browser FPS. Time=60s, +10s and +300s. Land/water by separate render of actual land classifier (mixed shoreline pixels excluded).',
 'shader':'Visible low deck and ground share meridianLowField, meridianLowBody and meridianLowCoverage; sun ray hits 1550 m shell. Low shell evaluates exact coastal cells; global humidity/terrain receiver still interpolate on different meshes, not a volumetric oracle.',
 **dump,'controls':checks}
(out/'checks.json').write_text(json.dumps(report,ensure_ascii=False,indent=2));print(json.dumps(report,ensure_ascii=False))
