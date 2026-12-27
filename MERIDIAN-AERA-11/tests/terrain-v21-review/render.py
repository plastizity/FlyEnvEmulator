"""Reproducible WYSIWYG capture: actual rebased production triangles and the identical supplied sky/terrain GLSL, evaluated on Mesa EGL in the stock test renderer. Not screenshots of the entire browser or a user's GPU. No production code changed."""
import pathlib as P,subprocess as sp,sys,tempfile,json,shutil,os
from PIL import Image,ImageDraw,ImageFont
old,new,plan,target=map(lambda a:P.Path(a).resolve(),sys.argv[1:5]); target.mkdir(parents=True,exist_ok=True)
cases=[q['id'] for q in json.loads(plan.read_text())]
def run(src,label):
 dst=target/label;dst.mkdir(exist_ok=True)
 with tempfile.TemporaryDirectory(prefix='meridian-terrain-shots-') as x:
  wd=P.Path(x); ff=(src/'tests/environment-experience/fixtures.mjs').read_text()
  # Explicit diagnostic condition: same clear daylight, no clouds or rain. Production terrain shader untouched.
  oldarg='q.heading,60,true);';newarg='q.heading,60,false);'
  assert oldarg in ff
  (wd/'fixtures.mjs').write_text(ff.replace(oldarg,newarg))
  renderer=(src/'tests/environment-experience/render.py').read_text()
  (wd/'render.py').write_text(renderer)
  env={**os.environ,'LP_NUM_THREADS':'2','MERIDIAN_SEED':str(json.loads(plan.read_text())[0]['seed'])}
  with open(dst/'fixture.log','w')as log:sp.run(['node',str(wd/'fixtures.mjs'),str(src),str(plan)],cwd=wd,check=True,stdout=log,stderr=log,env=env)
  with open(dst/'render.log','w')as log:sp.run([sys.executable,str(wd/'render.py'),*cases],cwd=wd,check=True,stdout=log,stderr=log,env=env)
  for n in [i+'.png' for i in cases]+['result.json']:shutil.copy2(wd/n,dst/n)
for src,label in [(old,'before'),(new,'after')]:
 if not ((os.environ.get('MERIDIAN_REUSE_BASELINE')=='1' and label=='before' or os.environ.get('MERIDIAN_RECUT_ONLY')=='1') and (target/label/'result.json').is_file()):run(src,label)
font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',18); title=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',22)
for biome in ['alpine','fjord','volcano','canyon']:
 ordered=[(i,n) for i,n in enumerate(cases) if n.startswith(biome+'-')]
 if not ordered:continue
 w,h=448,252;im=Image.new('RGB',(2*w+3,len(ordered)*(h+26)+46),(16,25,31)); dr=ImageDraw.Draw(im);dr.text((9,9),'V19b | fixed camera',fill='#e5ebee',font=title);dr.text((w+12,9),'V21 | '+biome,fill='#f8d98c',font=title)
 for r,(idx,n) in enumerate(ordered):
  entry=json.loads(plan.read_text())[idx];y=46+r*(h+26);dr.text((10,y),entry['description'],fill='#d2dce0',font=font)
  for k,label in enumerate(['before','after']):
   with Image.open(target/label/(n+'.png')) as pic: im.paste(pic.convert('RGB').resize((w,h),Image.Resampling.LANCZOS),(k*(w+3),y+26))
 im.save(target/(biome+'-AB.jpg'),quality=89,optimize=True)
