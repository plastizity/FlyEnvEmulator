"""Real production GLSL (surfaceless GLES3), counterfactual at a fixed instant.
Draw frozen cloud cells identically, toggling only local optical passage/wisps.
No gameplay FPS claim. Output within requested review directory, no assets read
from flight physics or vehicle geometry."""
from pathlib import Path
import os,sys,json,copy,math
import numpy as np
from PIL import Image,ImageDraw,ImageFont
root=Path(__file__).resolve().parents[2];os.chdir(Path(sys.argv[1]).resolve())
loader=(root/'tests/environment-review/render.py').read_text().split('from PIL import Image')[0]
loader=loader.replace("['sky','terrain','cloud','lowcloud','highcloud']","['volume','wisp']").replace("(0x2801,0x2703)","(0x2801,0x2601)")
exec(compile(loader,'egl-init','exec'));bg=np.array([84,136,179]);result={'renderer':gs(0x1F01).decode(),'size':[W,H],'scope':'isolated production shaders, same cloud field and timestamp; differences are image space. Software EGL, not hardware FPS.','views':{}}
from time import perf_counter
imgset={}
def render(data,mode):
 gf('ClearColor',None,F,F,F,F)(*(bg/255),1.);clear();state('fx')
 for rec in data['draws']:
  if rec['key']=='wisp' and mode!='both':continue
  r=copy.deepcopy(rec)
  if mode=='off' and r['key']=='volume':r['u']['uMistGain']=0
  cmd=compile_draw(data,r);cmd()
 finish();assert gf('GetError',U)()==0
 return np.flipud(img())[:,:,:3].copy()
for name in ('chase','side','cockpit'):
 data=json.load(open(name+'.json'));images={k:render(data,k) for k in ('off','only-clearing','both')};off=images['off'].astype(np.int16);di=np.abs(images['both'].astype(np.int16)-off);cn=np.abs(images['only-clearing'].astype(np.int16)-off)
 result['views'][name]={'changed_pixels':int((di.max(2)>0).sum()),'changed_by_at_least_3_of_255':int((di.max(2)>=3).sum()),'outside_unchanged_pct':round(100*(di.max(2)==0).mean(),1),'max_RGB_change':int(di.max()),'clearing_alone_changed_pixels':int((cn.max(2)>0).sum()),'clearing_alone_max_change':int(cn.max()),'actual_wisps':data['passage']['wisps'],'range_of_frozen_cloud_positions':data['passage']['tailLengthM']}
 imgset[name]=images;images['difference']=np.clip(di*10,0,255).astype(np.uint8)
 for k in ('off','both','difference'):Image.fromarray(images[k]).save(name+'-'+k+'.png')
assert result['views']['side']['changed_by_at_least_3_of_255']>40,result
assert any(s['clearing_alone_changed_pixels']>80 for s in result['views'].values()),result
assert result['views']['side']['outside_unchanged_pct']>50;result['gl_errors']=0
lab=Image.new('RGB',(1110,510),(17,28,40));draw=ImageDraw.Draw(lab);f=lambda n:ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',n)
draw.text((15,8),'MERIDIAN / local cloud passage',font=f(23),fill='#ecf5f8');draw.text((15,43),'Same weather, camera & time.  Left: original  |  centre: local optical effect  |  right: 10x pixel difference',font=f(15),fill='#b4c9d8')
for y,n in enumerate(('chase','side')):
 for x,k in enumerate(['off','both','difference']):lab.paste(Image.fromarray(imgset[n][k]).resize((353,199),Image.Resampling.LANCZOS),(14+x*367,76+y*218))
lab.save('passage-visual.jpg',quality=90,optimize=True);open('passage-gpu.json','w').write(json.dumps(result,indent=2));print(json.dumps(result))
