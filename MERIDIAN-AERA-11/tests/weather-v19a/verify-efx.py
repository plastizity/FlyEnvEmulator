"""Pixel difference of actual offscreen GLES3 draws; no synthetic painting/overrides to atmospheric density."""
import json, sys
from pathlib import Path
from PIL import Image,ImageDraw
import numpy as np
root=Path(sys.argv[1]); dest=Path(sys.argv[2]);dest.mkdir(parents=True,exist_ok=True)
def frame(name):return Image.open(root/(name+'.png')).convert('RGB')
data={}
for a,b,key in [('wx-core','wx-core-rain-off','rain'),('wx-bloom-on','wx-bloom-off','localizedCloudLight')]:
 A=frame(a);B=frame(b); d=np.abs(np.asarray(A,dtype=np.int16)-np.asarray(B,dtype=np.int16)); m=d.max(axis=2);total=m.size
 data[key]={'changed':int((m>0).sum()),'changed2Plus':int((m>=2).sum()),'changed6Plus':int((m>=6).sum()),'visibleFraction':float((m>0).sum()/total),'maxChannelDifference8bit':int(m.max()),'meanAbsoluteAllChannels8bit':float(d.mean()),'format':[A.width,A.height]}
 assert data[key]['changed2Plus']>80,key+' effect not visible'
 if key=='localizedCloudLight':assert data[key]['visibleFraction']<.60,'must not flash the entire screen'
sheet=Image.new('RGB',(960,2*297),(14,22,32)); draw=ImageDraw.Draw(sheet)
for i,(name,title) in enumerate([('wx-core-rain-off','Same storm, rain draw disabled (control)'),('wx-core','Same storm, pooled rain draw enabled'),('wx-bloom-off','Isolated middle deck, gentle cloud light OFF'),('wx-bloom-on','Same view, localized peak light ON')]):
 im=frame(name).resize((470,264),Image.Resampling.LANCZOS);x=(i%2)*480+5;y=(i//2)*297+4;sheet.paste(im,(x,y));draw.text((x,y+269),title,fill=(219,231,241))
sheet.save(dest/'weather-efx.jpg',quality=88,optimize=True)
data['renderer']='Mesa llvmpipe OpenGL ES 3.2 offline, 720×405. Rain case full seeded environment, holding camera/time/sky fixed. Lower cases isolate middle stratum and force OFF vs localized peak at the actual seeded storm; not evidence of whole-game frame rate or authentic lightning.'
data['draws']=json.load(open(root/'result.json'))
(dest/'weather-efx.json').write_text(json.dumps(data,indent=2,ensure_ascii=False))
print(json.dumps({k:v for k,v in data.items() if k in ('rain','localizedCloudLight')},indent=2))
