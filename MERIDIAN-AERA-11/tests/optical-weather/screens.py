"""Independent sky-only shader/scenario assertions. Run after sky-fixtures and
actual GLES3 environment-experience/render.py. No hardware FPS claims."""
import json,sys,pathlib
import numpy as np
from PIL import Image,ImageDraw
root=pathlib.Path(sys.argv[1]);out=pathlib.Path(sys.argv[2]);out.mkdir(parents=True,exist_ok=True)
def im(n): return np.asarray(Image.open(root/(n+'.png')).convert('RGB'),dtype=np.int16)
def diff(a,b):
 x=np.abs(im(a)-im(b));return dict(max=int(x.max()),mean=float(x.mean()),over2px=int(np.any(x>2,axis=2).sum()))
def light(a):return float(np.mean(im(a)@np.array([.2126,.7152,.0722])))
r={}
for pair in [('fog-actual','fog-off'),('dense-core','dense-off'),('storm','before-storm'),('broken-shafts','broken-flat'),('orbital','orbital-off')]:r['/'.join(pair)]=diff(*pair)
for name,key,limit in [('fog-actual/fog-off','mean',8),('dense-core/dense-off','mean',8),('storm/before-storm','mean',5),('broken-shafts/broken-flat','over2px',400)]:assert r[name][key]>limit,(name,r[name])
assert r['orbital/orbital-off']['max']==0,r
assert light('fog-night')<.48*light('fog-actual')
r['dayFogDisplayLuma']=light('fog-actual');r['nightFogDisplayLuma']=light('fog-night')
r['evidence']='720x405 sRGB8 pixels, actual production GLSL and two independent texture units, Mesa GLES. Isolated sky only; statistics compare matched pairs; not field validation of atmospheric radiometry or hardware performance.'
tiles=[('clear-midday','01  Clear / noon'),('broken-shafts','02  Broken cloud / lit gaps'),('fog-actual','03  Coastal fog / daylight'),('dense-core','04  Dense cloud / interior'),('glow-dusk','05  Sunset / warm aureole'),('storm','06  Storm / muted source'),('fog-night','07  Fog / night'),('orbital','08  Orbit / space')]
sheet=Image.new('RGB',(4*320,2*204),(24,30,41));d=ImageDraw.Draw(sheet)
for j,(k,title) in enumerate(tiles):
 x=320*(j%4);y=204*(j//4);sheet.paste(Image.open(root/(k+'.png')).convert('RGB').resize((320,180),Image.Resampling.LANCZOS),(x,y));d.text((x+8,y+184),title,fill=(230,232,239))
sheet.save(out/'isolated-sky.jpg',quality=91);(out/'gpu-optics.json').write_text(json.dumps(r,indent=2));print(json.dumps(r,indent=2))
