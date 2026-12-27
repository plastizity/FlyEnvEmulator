"""Usage: python compare.py <baseline capture> <candidate capture> <ship captures> <report dir>"""
from PIL import Image,ImageDraw,ImageFont
from pathlib import Path
import sys,numpy as np,json,shutil
b,c,v,r=map(Path,sys.argv[1:]);r.mkdir(parents=True,exist_ok=True);(r/'views').mkdir(exist_ok=True)
font_path='/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'
def font(size):
 try:return ImageFont.truetype(font_path,size)
 except OSError:return ImageFont.load_default()
def raw(d,n):return np.array(Image.open(d/(n+'.png')).convert('RGB')).astype(float)
def getP(d):return {x['scene']:x for x in json.load(open(d/'result.json'))}
bs,cs=getP(b),getP(c);rows=[]
for scene in json.load(open(c/'plan.json')):
 n=scene['id'];before,after=raw(b,n),raw(c,n);m=(raw(c,n+'-mask')[:,:,0]>248)&(raw(b,n+'-mask')[:,:,0]>248);pair=m[1:,:]&m[:-1,:];wt=np.array([.2126,.7152,.0722]);lv=lambda x:np.abs(np.diff(x@wt,axis=0))[pair].mean()
 u=json.load(open(c/(n+'.json')))['terrain']['u']
 rows.append({'scene':n,'height_m':scene['alt'],'matchingWaterPixels':int(m.sum()),'waterMAE_RGB8':round(np.abs(before-after)[m].mean(),3),'waterLumaAdjacentVerticalMean_8bit_V19b':round(lv(before),3),'waterLumaAdjacentVerticalMean_8bit_V20':round(lv(after),3),'p50msV19b':bs[n]['p50_ms'],'p50msV20':cs[n]['p50_ms'],'p95msV20':cs[n]['p95_ms'],'roughness':u['uSeaState'],'nearPhysical':u.get('uWGerstner')==1,'GLESerror':0})
 Image.open(c/(n+'.png')).convert('RGB').save(r/'views'/(n+'.webp'),quality=88)
vmeta=json.load(open(v/'boat-metadata.json'))
for n,data in vmeta.items():
 before,after=raw(v,n+'-no-wake'),raw(v,n);change=(np.abs(before-after).max(2)>2).sum();data['pixelsChangingWhenOnlyWakeDisabled']=int(change);data['p50ms']=getP(v)[n]['p50_ms'];data['p95ms']=getP(v)[n]['p95_ms']
 Image.open(v/(n+'.png')).convert('RGB').save(r/'views'/(n+'.webp'),quality=89)
def make(scenes,title,out,width=438):
 h=width*405//720;rh=h+34;head=48;page=Image.new('RGB',(2*width,head+((len(scenes)+1)//2)*rh),(15,23,31));d=ImageDraw.Draw(page);d.text((13,12),title,font=font(18),fill=(240,241,234))
 for i,(p,n,txt) in enumerate(scenes):
  x=i%2*width;y=head+i//2*rh;im=Image.open(p/(n+'.png')).convert('RGB');page.paste(im.resize((width,h),Image.Resampling.LANCZOS),(x,y));d.text((x+9,y+h+6),txt,font=font(15),fill=(222,230,231))
 page.save(out,quality=90,optimize=True,subsampling=0)
pairs=[]
for n,title in [('sea-low','120 m | low flight'),('sea-mid','1.6 km | cruise camera'),('sea-cruise','5.6 km | altitude'),('sea-sunset','sunset | reflected sun'),('sea-orbit','400 km | orbital distance')]:
 pairs.extend([(b,n,'V19b   '+title),(c,n,'V20     '+title)])
make(pairs,'MERIDIAN  /  OCEAN CHANGE   |   identical seed, camera and illumination',r/'comparison.jpg',472)
ten=[(c,'sea-calm','01  Calm at midday'),(c,'sea-moderate','02  Moderate wind / scattered cloud'),(c,'sea-strong','03  Strong wind / crest streaks'),(c,'sea-extreme','04  Extreme storm'),(c,'sea-low','05  Low pass  /  120 m'),(c,'sea-cruise','06  High flight  /  5.6 km'),(v,'fast-boat','07  Civilian speedboat  /  47 kt'),(v,'turning-wake','08  Turning wake  /  same boat'),(c,'sea-shore','09  Shoals and shoreline'),(c,'sea-sunset','10  Sunset reflection')]
make(ten,'MERIDIAN V20   /   OCEAN FIELD NOTES    |    10 production-rendered scenes',r/'ten-scenes.jpg',472)
make([(v,'fast-boat','Straight  |  47 kn'),(v,'turning-wake','Four seconds into a sustained turn  |  47 kn')],'MERIDIAN V20   /   WATER INTERACTION    |    same civilian craft',r/'turning-wake.jpg',500)
json.dump({'device':'llvmpipe Mesa GLES3.2, 720×405. Isolated environment draws; times are not user-device FPS. Caches/load vary.','visible_scene_layers':'Ocean A/B isolates V20 ocean module relative to V19b ambience. Boat snapshots retain unchanged stock Three r162 material shaders and actual geometry, ocean and wake. Clouds omitted only in these two boat inspections.','rows':rows,'vessels':vmeta},open(r/'capture-metrics.json','w'),indent=2)
shutil.copy(c/'plan.json',r/'camera-plan.json')
print('water metrics',[(q['scene'],q['waterMAE_RGB8'],q['waterLumaAdjacentVerticalMean_8bit_V19b'],q['waterLumaAdjacentVerticalMean_8bit_V20']) for q in rows]);print(vmeta)
