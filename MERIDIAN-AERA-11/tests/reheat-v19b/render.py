"""Render exact production exhaust geometry/shaders via surfaceless GLES.
Body matte is diagnostic; not an in-browser screenshot. Sources are repo-local.
node tests/jet-effects/fixtures.mjs /tmp/meridian-jet-v18
python3 tests/jet-effects/render.py /tmp/meridian-jet-v18 [deliverable-dir]"""
import sys,os,json
from pathlib import Path
src=Path(__file__).resolve().parents[1];out=Path(sys.argv[2]).resolve() if len(sys.argv)>2 else Path(sys.argv[1]).resolve();out.mkdir(exist_ok=True,parents=True);os.chdir(Path(sys.argv[1]).resolve())
s=(src/'environment-review'/'render.py').read_text().split('from PIL import Image')[0].replace("['sky','terrain','cloud','lowcloud','highcloud']","['exhaust','matte']")
exec(compile(s,'production-egl-harness','exec'))
from PIL import Image,ImageDraw,ImageFont
cases=json.load(open('jet-cases.json'));result={};frames={};blend=gf('BlendFuncSeparate',None,U,U,U,U);color=gf('ClearColor',None,F,F,F,F)
def cmd_for(data,o): # The base harness submits one uniform set per program; here multiple body batches share one program.
 fn=compile_draw(data,o);pg=progs[o['key']]; params=dict(o['u'],projectionMatrix=data['projection'],modelViewMatrix=o['mvp'],modelMatrix=o['world'],logDepthBufFC=2/math.log2(100000001),toneMappingExposure=1.12)
 def draw():
  use(pg)
  for n,v in params.items():
   i=loc(pg,n.encode())
   if i<0:continue
   if isinstance(v,list) and len(v)==16: gf('UniformMatrix4fv',None,I,I,B,P)(i,1,0,floats(v))
   elif isinstance(v,list):gf('Uniform%sfv'%len(v),None,I,I,P)(i,1,floats(v))
   else:gf('Uniform1f',None,I,F)(i,v)
  fn()
 return draw
for x in cases:
 n=x['name'];p=json.load(open(n+'.json'));mats=[cmd_for(p,o) for o in p['mattes']];glows=[cmd_for(p,o) for o in p['glows']];jet=cmd_for(p,p['exhaust']);day=x['day'];bg=(.28,.42,.55) if day else (.02,.035,.06);color(*bg,1.)
 def capture(on):
  clear();state('opaque')
  for m in mats:m()
  state('fx');blend(0x0302,1,1,1)
  for g in glows:g()
  if on: jet()
  finish();return img()[::-1,:,:3].copy()
 before=capture(False);pix=capture(True);delta=pix.astype('int16')-before.astype('int16');m=np.max(abs(delta),axis=2)
 changed=int((m>=2).sum()); energy=int(np.abs(delta).sum());mx=int(m.max());assert gf('GetError',U)()==0,n;assert changed>0,n
 frames[n]=pix;result[n]={'changed_pixels_threshold_2':changed,'absolute_RGB_delta_sum':energy,'max_pixel_delta':mx,'ports':x['stats']['ports'],'rings':round(x['stats']['ringStrength'],4),'tris':x['stats']['triangles'],'gl_errors':0};print(n,result[n],flush=True)
pairs=['j20','f35','sr71','su47','xb70','swan']
for name in pairs:
 assert result[name+'-dry']['rings']==0 and result[name+'-show']['rings']>.95
 assert result[name+'-show']['absolute_RGB_delta_sum']>result[name+'-dry']['absolute_RGB_delta_sum'],name
assert result['civil-dry']['rings']==0 and result['civil-reheat']['rings']>.95
sheet=Image.new('RGB',(1008,105+7*290),'#101a27');dr=ImageDraw.Draw(sheet)
def fd(size):return ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',size)
dr.text((19,10),'MERIDIAN V19b  /  GAME EXHAUST SHOW',font=fd(24),fill='#f2f6fb')
dr.text((20,46),'Synthetic visual inputs only. Fixed game-art matte views; no actual aircraft performance.',font=fd(14),fill='#aec4d7')
for i,(name,a) in enumerate(frames.items()):
 x=17+i%2*495;y=86+i//2*290;sheet.paste(Image.fromarray(a).resize((480,270),Image.Resampling.LANCZOS),(x,y));dr.text((x,y+271),name,font=fd(13),fill='#e4edf4')
sheet.save(out/'reheat-visual-comparison.jpg',quality=92,optimize=True)
json.dump({'renderer':gs(0x1F01).decode(),'GLES':gs(0x1F02).decode(),'mode':'synthetic game-art visual renderer, no military flight or force model; not browser/FPS','size':[W,H],'cases':result},open(out/'reheat-visual-gpu.json','w'),indent=2)
