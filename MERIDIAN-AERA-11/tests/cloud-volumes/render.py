"""Isolated V18 volume validation. Re-use V17's surfaceless EGL/GLES3 loader.
Usage: node tests/cloud-volumes/fixtures.mjs /tmp/mer-v18-cloud-qa; python3 tests/cloud-volumes/render.py /tmp/mer-v18-cloud-qa"""
from pathlib import Path
import sys,os
base=Path(__file__).resolve().parents[1];fixture=Path(sys.argv[1]).resolve();os.chdir(fixture)
loader=(base/'environment-review'/'render.py').read_text().split('from PIL import Image')[0]
loader=loader.replace("['sky','terrain','cloud','lowcloud','highcloud']","['volume']").replace("(0x2801,0x2703)","(0x2801,0x2601)");exec(compile(loader,'environment-review/egl-loader','exec'))
from PIL import Image,ImageDraw,ImageFont
from time import perf_counter
contract=json.load(open('volume-contract.json'));names=[q['name'] for q in contract['cases']];results={};bg=np.array([84,136,179],dtype=np.int16)
flo=gf('ClearColor',None,F,F,F,F);flo(*(bg/255),1.)
for n in names:
 data=json.load(open(n+'.json'));cmd=compile_draw(data,data['volume']);
 def rd():
  clear();state('fx');cmd();finish();return img()
 pix=rd();rgb=np.flipud(pix)[:,:,:3].astype(np.int16);mask=np.max(np.abs(rgb-bg[None,None]),axis=2)>5
 assert mask.sum()>800,n;assert gf('GetError',U)()==0
 warm=[]
 for _ in range(9):
  finish();t=perf_counter();clear();state('fx');cmd();finish();warm.append((perf_counter()-t)*1000)
 m={'isolated_llvmpipe_draw_p50_ms':round(float(np.median(warm[2:])),3),'isolated_llvmpipe_draw_p95_ms':round(float(np.percentile(warm[2:],95)),3),'color_changed_pixels_of_291600':int(mask.sum()),'range_rgb8_in_cloud':[rgb[mask].min(axis=0).tolist(),rgb[mask].max(axis=0).tolist()]};results[n]=m
 if n=='anvil-side':
  # Place a foreground depth rectangle 75m away; its RGB must remain unaffected
  # by the distant rendered cloud, while adjacent sky pixels remain identical.
  clear();en(0x0C11);gf('Scissor',None,I,I,I,I)(W//3,H//3,W//3,H//3);flo(.125,.25,.375,1.);gf('ClearDepthf',None,F)(math.log2(75+1)/math.log2(100000001));clr(0x4100);dis(0x0C11);flo(*(bg/255),1.);gf('ClearDepthf',None,F)(1.);state('fx');cmd();finish();oc=np.flipud(img())[:,:,:3].astype(np.int16);y=H//2;x=W//2;assert max(abs(oc[y,x]-[32,64,96]))<=1;assert np.array_equal(oc[:H//4],rgb[:H//4]);m['opaque_foreground_depth_gate']=True
 Image.fromarray(rgb.astype(np.uint8)).save(n+'.png');
 print(n,m,flush=True)
ims=[Image.open(n+'.png').convert('RGB') for n in names[:6]];sheet=Image.new('RGB',(1080,700),'#101d2e');draw=ImageDraw.Draw(sheet);font=lambda s:ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',s);draw.text((18,12),'MERIDIAN  /  LOCAL CLOUD VOLUMES',font=font(24),fill='#e0eef5');draw.text((18,46),'One procedural 3D density atlas. Isolated game shader under fixed viewpoints; no aircraft or terrain in these probes.',font=font(15),fill='#98b4cb');
for i,(n,im) in enumerate(zip(names,ims)):
 x=13+(i%3)*354;y=89+(i//3)*288;sheet.paste(im.resize((344,194),Image.Resampling.LANCZOS),(x,y));draw.text((x,y+205),n.replace('-',' ').title(),font=font(18),fill='#e7f1f6');
sheet.save('volume-views.jpg',quality=88,optimize=True);json.dump({'renderer':gs(0x1F01).decode(),'mode':'offscreen GLES3, isolated game shader, not browser FPS','size':[W,H],'gl_errors':0,'cases':results},open('volume-gpu.json','w'),indent=2)
