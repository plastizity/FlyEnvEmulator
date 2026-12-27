"""Compare full frames against isolated omissions; no FPS or meteorology claims."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
import numpy as np,json,sys
hs=(500,4000,10000,20000,400000)
scene=lambda p:np.asarray(Image.open(p).convert('RGB')).astype('int16')
thumbs=[];rows=[]
for h in hs:
 n=f'alt-{h}';all_=scene(n+'.png'); diff={}
 for k in ['no-low','no-mid','no-high','clear','wxoff']:
  x=np.abs(all_-scene(n+'-'+k+'.png'));diff[k]=int((x.max(axis=-1)>2).sum())
  # Count changed pixels, not the number of isolated cloud fragments.
 clear=scene(n+'-clear.png');off=scene(n+'-wxoff.png')
 assert np.array_equal(clear,off), f'{n}: H-off reveals clouds'
 sh=json.load(open(n+'.json'))
 row={'altitude_msl_m':h,'changed_pixels_gt_2_rgb8':diff,'H_off_equal_to_zero_cloud_draws':True,'mid_triangles':sh['cloud']['count']//3,'each_extra_triangles':sh['extras'][0]['count']//3 if sh['extras'] else 0,'render_order':[q['key'] for q in sorted([sh['cloud']]+sh['extras'],key=lambda a:a['order'])]}
 assert diff['clear']>250,n
 if h>=160000:assert not sh['extras'] and diff['no-low']==0 and diff['no-high']==0 and diff['no-mid']>250, 'orbit must use broad layer only'
 else:assert len(sh['extras'])==2 and all(diff[k]>100 for k in ('no-low','no-mid','no-high')), 'every nearby cloud deck must contribute'
 rows.append(row);thumbs.append(Image.open(n+'.png').convert('RGB').resize((568,320),Image.Resampling.LANCZOS))
assert all(sum(i['changed_pixels_gt_2_rgb8'][k] for i in rows)>5000 for k in ('no-low','no-mid','no-high'))
def font(n,b=False):
    p=Path('/usr/share/fonts/opentype/noto/NotoSansCJK-'+('Bold' if b else 'Regular')+'.ttc')
    return ImageFont.truetype(str(p),n,index=2) if p.is_file() else ImageFont.load_default()
def label(pt,words,n=20,col='#d2e1e9',b=False):
    try:d.text(pt,words,font=font(n,b),fill=col)
    except UnicodeEncodeError:d.text(pt,words.encode('ascii','ignore').decode('ascii'),fill=col)
sheet=Image.new('RGB',(1216,1250),'#101d29');d=ImageDraw.Draw(sheet)
label((32,15),'MERIDIAN    /    ATMOSPHERE',16,'#85d8d2',True);label((32,43),'同一片天空，从海岸飞到轨道',34,'#f1f4f4',True)
label((752,53),'30.87°N　｜　同一地理位置 · 不同海拔',18,'#b4c8d3')
notes=['对流层 · 从低云下方望向海岸','对流层 · 低云在下，中云在上','对流层 · 接近高空卷云','平流层 · 常规云层已在下方','热层 · 轨道视角切换为广域云图']
for i,(h,im) in enumerate(zip(hs,thumbs)):
    x=32+(i%2)*584;y=108+(i//2)*378;sheet.paste(im,(x,y));label((x,y+327),f'{h/1000:g} km',25,'#f0f5f6',True);label((x+142,y+335),notes[i],16,'#abc5d0')
x,y=616,864;d.rounded_rectangle((x,y,x+567,y+320),radius=10,fill='#1a2d3a')
label((x+25,y+19),'在这个纬度，云在哪里？',25,'#edf3f4',True)
for j,(title,alt) in enumerate([('高云  /  冰晶纤维般的薄卷云','约 10.4 km'),('中云  /  受天气锋面控制的云幕','4.90 km'),('低云  /  破碎的积云云块','1.55 km')]):
    yy=y+78+j*54;d.line((x+25,yy+34,x+541,yy+34),fill='#354956',width=1);label((x+25,yy),title,17);label((x+409,yy),alt,17,'#a1d9d4',True)
label((x+25,y+263),'海平面为零点；云带是实时渲染近似，非气象预报。',15,'#a4b6bf')
label((32,1210),'MERIDIAN V17   /   实际环境着色器 · 五组定机位 GLES 画面；不代表浏览器帧率。',15,'#8fa6b2')
sheet.save('cloud-altitudes.jpg',quality=89,optimize=True)
json.dump({'renderer':'Mesa EGL GLES3, game shaders and terrain, fixed 720x405; this is not WebGL/browser FPS.','reference':'MSL altitudes, latitude 30.87N, seed for weather 1234, time 60 s, environment-only frames','cases':rows},open('cloud-differentials.json','w'),indent=2)
print(json.dumps(rows,indent=1))
