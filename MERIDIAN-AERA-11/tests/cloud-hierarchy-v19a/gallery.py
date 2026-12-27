"""Render four game proxies via existing GL harness and label their physical scales."""
import os,sys,subprocess,json,math
from pathlib import Path
from PIL import Image,ImageDraw,ImageFont
p=Path(__file__).resolve().parents[1];w=Path(sys.argv[1]).resolve();subprocess.run([sys.executable,str(p/'cloud-volumes/render.py'),str(w)],check=True);os.chdir(w)
sc=json.load(open('hierarchy-gallery.json'));D=Image.new('RGB',(1212,930),'#102030');d=ImageDraw.Draw(D);ch=Path('/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc');en=Path('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf');font=lambda n:ImageFont.truetype(str(ch if ch.exists() else en),n,index=2 if ch.exists() else 0)
d.text((28,12),'MERIDIAN   /   积云的四种尺度',font=font(31),fill='#eff5f8');d.text((29,66),'同一套游戏的真实体积渲染。各面板分别取景，白线表示图中云中心深度处的水平距离。',font=font(16),fill='#a8c3cf');names=['淡积云  ·  七朵各自独立','浓淡适中的积云  ·  独立云体','浓积云  ·  塔状发展','积雨云  ·  砧状顶'];
for i,c in enumerate(sc):
 x=23+i%2*596;y=116+i//2*399;im=Image.open(c['name']+'.png').convert('RGB').resize((571,320),Image.Resampling.LANCZOS);D.paste(im,(x,y));scale=[500,500,1000,5000][i];l=scale/c['metresPerPxAtCenter']*(571/720);sx=x+16;sy=y+290;d.line((sx,sy,sx+l,sy),fill='white',width=3);d.line((sx,sy-4,sx,sy+4),fill='white',width=2);d.line((sx+l,sy-4,sx+l,sy+4),fill='white',width=2);d.text((sx,sy-26),f'{scale/1000:g} km',font=font(15),fill='white',stroke_width=1,stroke_fill='#496378');
 hs=c['individualDepths'];desc=f'单朵垂直厚度 {min(hs):.0f}–{max(hs):.0f} 米' if i==0 else f'垂直厚度 {hs[0]/1000:.2f} km';d.text((x,y+326),names[i],font=font(21),fill='#ebf2f4');d.text((x,y+361),desc+f"　｜　整组长轴 {c['widthM']/1000:.2f} km",font=font(15),fill='#a4c2d4');
D.save('cloud-size-hierarchy.jpg',quality=88,optimize=True)
