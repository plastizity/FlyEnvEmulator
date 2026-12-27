"""Capture the released MERIDIAN terrain and sky GLSL on actual settled mesh.
Old checkout path required. The established report capture draws no vehicle or
HUD. Unchanged clear noon lighting isolates snow/ice. No browser or HW FPS claim.
"""
from pathlib import Path
import sys,os,tempfile,subprocess,json,shutil
import numpy as np
from PIL import Image,ImageDraw,ImageFont
root=Path(__file__).resolve().parents[2];hist=Path(sys.argv[1]).resolve()
report=root/'review-p01/cryosphere/visual';report.mkdir(exist_ok=True)
env={**os.environ,'LP_NUM_THREADS':'1','MERIDIAN_EGL_REPEATS':'4','MERIDIAN_WEATHER_SEED':'893'}
measure=[]
for t,scene in [(1089,'alpine-frozen-tarn'),(893,'sea-ice-margin')]:
    env['MERIDIAN_SEED']=str(t);plan=report/(scene+'-camera.json')
    subprocess.run(['node',str(root/'tests/cryosphere-p01/cameras.mjs'),str(plan)],check=True,env=env)
    for src,label in [(hist,'V22'),(root,'V23')]:
        dst=report/(scene+'-'+label+'.png')
        if os.environ.get('CRYO_REUSE_V22')=='1' and label=='V22' and dst.exists(): continue
        with tempfile.TemporaryDirectory(prefix='meridian-cryo-') as d:
            wd=Path(d)
            # Isolate material: same camera, lens, fixed sun, clear air, same at
            # all latitudes in both versions. Use the checkout's read-only
            # capture harness; add support for new MSL/water attributes even if
            # the stock diagnostic predates them.
            script=(src/'tests/environment-experience/fixtures.mjs').read_text()
            if 'aSurfaceMSL:1' not in script and label=='V23':
                raise RuntimeError('Terrain harness must export authoritative MSL and inland-water attributes')
            assert 'q.heading,60,true)' in script
            (wd/'fixtures.mjs').write_text(script.replace('q.heading,60,true)','q.heading,60,false)'))
            with open(report/(scene+'-'+label+'-capture.log'),'w') as log:
                subprocess.run(['node',str(wd/'fixtures.mjs'),str(src),str(plan)],cwd=wd,check=True,stdout=log,stderr=log,env=env)
                subprocess.run([sys.executable,str(src/'tests/environment-experience/render.py'),scene],cwd=wd,check=True,stdout=log,stderr=log,env=env)
            shutil.copy2(wd/(scene+'.png'),dst)
    a=np.asarray(Image.open(report/(scene+'-V22.png')).convert('RGB')).astype(float);b=np.asarray(Image.open(report/(scene+'-V23.png')).convert('RGB')).astype(float)
    # Central small patch is within tarn footprint for the fixed polar-lookdown
    # camera. Report also whole image and central 50% for the regional sea view.
    y,x=a.shape[:2];roi=(slice(y//2-6,y//2+7),slice(x//2-6,x//2+7)) if t==1089 else (slice(y//4,3*y//4),slice(x//4,3*x//4))
    vals={};diff=np.max(np.abs(a-b),axis=2)
    for label,z in [('V22',a),('V23',b)]:
        vals[label+'_ROI_mean_RGB']=(np.mean(z[roi],axis=(0,1))).round(2).tolist()
        vals[label+'_ROI_luminance_std']=round(float(z[roi].mean(axis=2).std()),3)
    vals.update({'id':scene,'width':x,'height':y,'seed':t,'pixelsChangingByAtLeastFive':int((diff>=5).sum()),'totalPixels':x*y,'ROI_XYXY':[roi[1].start,roi[0].start,roi[1].stop,roi[0].stop]});measure.append(vals)
    assert vals['pixelsChangingByAtLeastFive']>x*y*.06
    if t==1089: assert np.mean(vals['V23_ROI_mean_RGB'])>np.mean(vals['V22_ROI_mean_RGB'])+25,vals
fnt=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',17);hdr=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',22)
sheet=Image.new('RGB',(1088,725),(19,25,33));dr=ImageDraw.Draw(sheet)
dr.text((13,10),'MERIDIAN  /  Cryosphere',fill='#eaf1fc',font=hdr);dr.text((590,14),'Fixed light, camera & terrain seed   |   GLES 3',fill='#b8d4df',font=fnt)
for i,(scene,name) in enumerate([('alpine-frozen-tarn','Alpine tarn / terrain seed 1089'),('sea-ice-margin','Arctic pack edge / terrain seed 893')]):
    yy=45+335*i;dr.text((12,yy),name+'   ·   V22',fill='#d6e7ed',font=fnt);dr.text((555,yy),name+'   ·   V23',fill='#d6e7ed',font=fnt)
    for j,label in enumerate(['V22','V23']):
        im=Image.open(report/(scene+'-'+label+'.png')).convert('RGB');sheet.paste(im.resize((530,298),Image.Resampling.LANCZOS),(12+543*j,yy+27))
sheet.save(report/'cryo-before-after.jpg',quality=89,optimize=True)
(report/'metrics.json').write_text(json.dumps({'status':'PASS','evidence':'Actual scene shader and geometry, fixed views and sun, Mesa EGL software, 720×405. The capture omits cockpit, HUD and active weather. Rain/snow weather is validated separately by WorldContext probe; camera render does NOT establish gameplay interaction/hardware performance.', 'scenes':measure},indent=2)+'\n')
print('PASS',measure)
