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
assert result['02-full']['absolute_RGB_delta_sum']>result['01-idle']['absolute_RGB_delta_sum']*2
assert result['06-on']['absolute_RGB_delta_sum']>result['05-dry']['absolute_RGB_delta_sum']*1.7
assert result['07-night']['absolute_RGB_delta_sum']>result['08-cool']['absolute_RGB_delta_sum']*1.7
assert result['06-on']['rings']>.95 and result['08-cool']['rings']==0
assert result['11-heron-full']['absolute_RGB_delta_sum']>result['10-heron-idle']['absolute_RGB_delta_sum']*2
assert result['11-heron-full']['rings']==0
sheet=Image.new('RGB',(1104,1170),'#101a27');dr=ImageDraw.Draw(sheet)
def fd(s): return ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',s)
dr.text((19,10),'MERIDIAN  /  V18c  ENGINE-OUTPUT FEEDBACK',font=fd(24),fill='#f2f6fb')
dr.text((20,46),'Production plume shader, real game meshes (matte diagnostic material), fixed cameras. No added lights or particles.',font=fd(15),fill='#aec4d7')
labels=['Business jet  /  idle','Business jet  /  full dry','Airliner  /  two exhausts','Concorde  /  four exhausts','Display skin  /  full dry','Display skin  /  boost on','Boost at night','After boost cancellation','Single-port generic interface','Heron art / idle','Heron art / full dry','Default chase view']
for i,(n,a) in enumerate(frames.items()):
 x=17+i%3*362;y=90+i//3*267;sheet.paste(Image.fromarray(a).resize((346,195),Image.Resampling.LANCZOS),(x,y));dr.text((x,y+203),labels[i],font=fd(17),fill='#e4edf4')
sheet.save(out/'jet-exhaust-comparison.jpg',quality=92,optimize=True)
json.dump({'renderer':gs(0x1F01).decode(),'GLES':gs(0x1F02).decode(),'mode':'isolated real effect with game exterior matte (not browser or hardware FPS)','size':[W,H],'cases':result},open(out/'jet-exhaust-gpu.json','w'),indent=2)
