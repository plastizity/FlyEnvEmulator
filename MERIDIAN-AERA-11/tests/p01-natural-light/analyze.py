"""Validate actual GLES readbacks; retain small illustrative frames not transient terrain binaries."""
import hashlib,json,pathlib,shutil,sys
import numpy as np
from PIL import Image,ImageDraw,ImageFont
b,a,d=map(pathlib.Path,sys.argv[1:4]);d.mkdir(parents=True,exist_ok=True)
def img(src,scene): return np.asarray(Image.open(src/(scene+'.png')).convert('RGB')).astype(float)
def illum(x): return x@np.array([.2126,.7152,.0722])
rows=json.loads((a/'gpu-expected.json').read_text());grid=img(a,'gpu-samples');read=[grid[404-int((i//7+.5)*405/11),int((i%7+.5)*720/7)] for i in range(len(rows))]
redmax=max(q[0] for q in read);greenerr=max(abs(q[1]/255-r['expected']) for r,q in zip(rows,read))
# Do not accept a cleared, unpainted diagnostic buffer.
assert len(rows)==77 and np.ptp([q[1] for q in read])==255 and redmax<=2 and greenerr<.00201
S=illum(img(a,'audit-mountain'));Old=illum(img(a,'audit-legacy-gate'));Base=illum(img(b,'audit-mountain'))
assert (S-Old).mean()>15 and ((S-Old)>5).mean()>.60
assert np.isfinite(S).all()
L=img(a,'moon-crop');Loff=img(a,'moon-off');diff=np.abs(L-Loff).max(2);moonCount=int((diff>8).sum());assert 350<moonCount<2700 and diff.max()>100
Hg=illum(img(a,'clear-high-day'));Ng=illum(img(a,'clear-orbit-night'));assert Hg.mean()>20 and Hg.mean()>Ng.mean()*6 and Ng.mean()<9 and (Ng>35).sum()>50
manifest={}
for tag,src in [('V22',b),('V23',a)]:
 manifest[tag]={n:hashlib.sha256((src/n).read_bytes()).hexdigest() for n in ['terrain.frag','terrain.vert','sky.frag','sky.vert','textures.json']};
 if (src/'result.json').exists():shutil.copyfile(src/'result.json',d/(tag+'-mesa-timings.json'))
for key in ['poses.json']:shutil.copyfile(a/key,d/key)
stats={'radiusM':6371000,'seedTerrain':893,'seedWeather':893,'weatherRendering':'off for lighting attribution; not a cloud or cyclone test',
 'framebuffer':'Mesa llvmpipe GLES 3.2, 720x405, actual offline environment shader readPixels, not a browser or hardware',
 'gpuGate':{'tests':77,'maxErrorTimesThousandU8':int(redmax),'conservativeAbsoluteErrorUpperBound':round((redmax+1)/(255*1000),8),'displayGateMaxUNormError':round(greenerr,8)},
 'auditScene':{'controlledSingleDifference':'V23 projection gate replaced temporarily with V22 sea-level gate in same V23 material, not another game version',
 'timeS':73810.3670318142,'meanLuma_0_255':{'V22':round(float(Base.mean()),3),'V23_legacyGate':round(float(Old.mean()),3),'V23':round(float(S.mean()),3)},
 'fractionPixelsGainGt5_control':round(float(((S-Old)>5).mean()),5),'meanGain_control':round(float((S-Old).mean()),3)},
 'moon':{'diagnosticFovDeg':5.5,'gameFovDeg':63,'changedPixelsGt8_0_255':moonCount},
 'highAltitude':{'clear30kmDayMean':round(Hg.mean(),4),'clear400kmNightMean':round(Ng.mean(),4),'nightPixelsLumaAbove35_0_255':int((Ng>35).sum())},'programHashes':manifest}
(d/'gles-probes.json').write_text(json.dumps(stats,indent=2)+'\n')
# Filmstrip labels make the controlled same-build difference explicit.
w,h=480,270;items=[(a,'audit-legacy-gate','01   SAME BUILD / Legacy sea-level gate'),(a,'audit-mountain','02   SAME BUILD / Altitude-aware gate'),
 (a,'whole-sunrise','03   16 km / Sunrise / actual terrain'),(a,'whole-sunset','04   16 km / Sunset / actual terrain'),
 (a,'clear-orbit-night','05   400 km / Clear orbital night'),(a,'moon-crop','06   Analytic moon / 5.5 degree inspection crop')]
im=Image.new('RGB',(w*2,(h+29)*3),(17,26,35));dr=ImageDraw.Draw(im)
f=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',15) if pathlib.Path('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf').exists() else ImageFont.load_default()
for i,(P,s,cap) in enumerate(items):
 x=i%2*w;y=i//2*(h+29);im.paste(Image.open(P/(s+'.png')).convert('RGB').resize((w,h),Image.Resampling.LANCZOS),(x,y));dr.text((x+8,y+h+4),cap,font=f,fill=(232,240,244))
im.save(d/'lighting-comparison.jpg',quality=91,optimize=True)
for src,name,new in [(b,'audit-mountain','audit-mountain-V22'),(a,'audit-mountain','audit-mountain-V23'),(a,'audit-legacy-gate','audit-mountain-control'),(a,'whole-sunrise','sunrise-16km'),(a,'whole-sunset','sunset-16km')]:
 Image.open(src/(name+'.png')).convert('RGB').save(d/(new+'.jpg'),quality=91,optimize=True)
print(json.dumps({k:v for k,v in stats.items() if k not in ('programHashes',)},indent=2))
