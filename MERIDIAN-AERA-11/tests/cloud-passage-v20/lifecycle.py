"""Render the five actual ages of one seeded specimen with the game GLSL.
Each camera follows the cloud's drifting base at a fixed distance and sun angle."""
from pathlib import Path
import sys,os,json,subprocess,shutil
from PIL import Image,ImageDraw,ImageFont
here=Path(__file__).resolve().parent;w=Path(sys.argv[1]).resolve();w.mkdir(exist_ok=True,parents=True)
f=w/'volume-contract.json';old=f.read_bytes() if f.exists() else None
try:
 f.write_bytes((w/'lifecycle-render-input.json').read_bytes())
 subprocess.run([sys.executable,str(here.parent/'cloud-volumes/render.py'),str(w)],check=True)
 shutil.copy(w/'volume-gpu.json',w/'lifecycle-gpu.json')
finally:
 if old is not None:f.write_bytes(old)
rows=json.loads((w/'cloud-lifecycle.json').read_text())['measurements'];d=Image.new('RGB',(1240,610),'#142331');s=ImageDraw.Draw(d)
f=lambda n:ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',n)
s.text((15,10),'MERIDIAN / a seeded cumulus congestus through its lifetime',font=f(26),fill='#f2f6f8');s.text((16,49),'Same cell, distance and sun angle; the camera follows the base. Visible cloud volume is measured at density 0.12.',font=f(16),fill='#b4cad6')
for i,r in enumerate(rows):
 x=14+411*(i%3);y=92+251*(i//3);im=Image.open(w/('stage-'+r['stage']+'.png'));d.paste(im.resize((395,199),Image.Resampling.LANCZOS),(x,y))
 s.text((x,y+203),r['stage'].capitalize()+f"  /  {r['visibleVolumeAt012Km3']:.1f} km^3",font=f(17),fill='#e7f0f4')
s.text((846,398),'No new cloud draw pass.',font=f(18),fill='#d9e8ef');s.text((846,431),'Edge erosion splits the old crown.',font=f(16),fill='#9fb8c4');s.text((846,466),'No aircraft geometry or physics.',font=f(16),fill='#9fb8c4')
d.save(w/'cloud-lifecycle.jpg',quality=90,optimize=True)
