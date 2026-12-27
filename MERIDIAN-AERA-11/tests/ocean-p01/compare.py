"""Combine true production-rendered frames with clearly labeled, independent diagnostic readbacks."""
import sys,json,pathlib,shutil
from PIL import Image,ImageDraw,ImageFont
import numpy as np
B,A,D=map(pathlib.Path,sys.argv[1:4]);D.mkdir(parents=True,exist_ok=True)
font='/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'
ft=lambda n:ImageFont.truetype(font,n)
canvas=Image.new('RGB',(1504,1044),'#0e202c');draw=ImageDraw.Draw(canvas)
draw.text((32,19),'MERIDIAN  /  THE OCEAN IS NO LONGER ONE WEATHER CELL',font=ft(29),fill='#f2f0e8')
draw.text((33,64),'Two water sites 8.246 km apart  |  seeds 893 / 893  |  3600 s  |  fixed camera, fixed sun, no fog/cloud overlay',font=ft(17),fill='#a8bcc6')
metrics={}
refpos=None
for (name,src,left) in [('V22',B,24),('V23',A,760)]:
 geo=json.load(open(src/'geometry.json'));img=Image.open(src/'dual-ocean.png').convert('RGB')
 diag=np.asarray(Image.open(src/'dual-state.png'));strength=diag[:,:,0]/255.;water=diag[:,:,1]/255
 marks=geo['marks'];assert all(abs(w['y'])<405 and 0<w['x']<720 for w in marks)
 if refpos is not None:assert geo['origin']==refpos['origin'] and geo['view']==refpos['view'] and geo['solar']==refpos['solar']
 refpos=geo
 draw.text((left+4,107),name+'  /  '+('Camera-local packet' if name=='V22' else 'World-position regional packets'),font=ft(22),fill='#eee6c9')
 # Fixed colour scale, not a contrast stretch, and neutral charcoal for land.
 xp=[0,.25,.5,.75,1.0];stops=np.array([[17,49,74],[47,101,112],[101,160,146],[225,186,115],[209,94,77]])
 rgb=np.stack([np.interp(strength,xp,stops[:,k]) for k in range(3)],axis=-1)*water[:,:,None]+np.array([53,57,58])*(1-water[:,:,None])
 mask=Image.fromarray(rgb.astype('uint8'))
 for source,top in ((img,145),(mask,616)):
  canvas.paste(source,(left,top));q=ImageDraw.Draw(canvas)
  for j,w in enumerate(marks):
   x,y=left+w['x'],top+w['y'];c=['#9ce5e4','#ffc48f'][j]
   q.ellipse((x-10,y-10,x+10,y+10),outline='#0b1521',width=4);q.ellipse((x-10,y-10,x+10,y+10),outline=c,width=2)
   xx=x+14 if j==0 else x-94;txt=['1  calm','2  storm'][j];q.rounded_rectangle((xx-2,y-13,xx+76,y+11),3,fill='#152833');q.text((xx+2,y-11),txt,fill=c,font=ft(14))
 vals=[]
 for m in marks:
  x,y=int(round(m['x'])),int(round(m['y']));v=diag[y-2:y+3,x-2:x+3,0];roi=np.asarray(img)[y-16:y+17,x-16:x+17];vals.append({'xy':[x,y],'centerRedOver255':float(diag[y,x,0]/255),'5x5MedianState':float(np.median(v)/255),'packedCPUAtCenter':m['packedOptics'],'openWaterFlagCenter':int(diag[y,x,1]),'33x33RgbStd':np.std(roi,axis=(0,1)).tolist()})
 metrics[name]={'marks':vals,'render':json.load(open(src/'result.json')),'camera':geo}
 draw.text((left+5,SL:=572),'FIELD DIAGNOSTIC (not beauty)   |   calm {:.3f}   /   storm {:.3f}'.format(*[v['centerRedOver255'] for v in vals]),fill='#a8c5cf',font=ft(17))
 shutil.copy(src/'dual-ocean.png',D/(name+'-same-camera.png'));shutil.copy(src/'dual-state.png',D/(name+'-raw-field.png'))
assert abs(metrics['V22']['marks'][0]['centerRedOver255']-metrics['V22']['marks'][1]['centerRedOver255'])<1/255
assert metrics['V23']['marks'][1]['centerRedOver255']-metrics['V23']['marks'][0]['centerRedOver255']>.82
assert all(v['openWaterFlagCenter']==255 and abs(v['centerRedOver255']-v['packedCPUAtCenter'])<.012 for v in metrics['V23']['marks'])
canvas.save(D/'regional-ocean-ab.jpg',quality=92,optimize=True);json.dump(metrics,open(D/'same-camera-pixel-readback.json','w'),indent=2)
