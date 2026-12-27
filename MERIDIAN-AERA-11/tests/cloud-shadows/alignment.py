"""Does a photographed low-deck cloud correspond to the receiver it shadows?
Use actual settled Three.js meshes in an orthographic, sun-aligned camera so
parallel viewing rays coincide with sunlight, even over sloping terrain.
Read production optical coverage; only shader *outputs* are instrumented."""
import copy,json,subprocess,sys,os,shutil
from pathlib import Path
import numpy as np
from PIL import Image,ImageDraw,ImageFont
out=Path(sys.argv[1]);src=Path(__file__).resolve().parents[2]
d=json.loads(Path('sun.json').read_text());V=np.array(d['terrain']['mvp']).reshape(4,4,order='F')
sun=V[2,:3].tolist();eye=np.array(d['terrain']['u']['uShadowEyeDir']);mu=float(eye@sun)
near,far=.18,1e8;hy,hx=8200,8200*720/405
proj=[1/hx,0,0,0,0,1/hy,0,0,0,0,-2/(far-near),0,0,0,-(far+near)/(far-near),1]
d['projection']=proj
ground=copy.deepcopy(d);ground.update(clear=True);ground['sky']['count']=0;ground['terrain']['u'].update(uSun=sun,uShadowGain=1,uShadowPerVertex=0)
sky=copy.deepcopy(d);sky.update(clear=False);sky['terrain']['count']=0;sky['sky']['count']=0;sky['cloud']['count']=0;sky['extras']=[s for s in sky['extras'] if s['key']=='lowcloud']
sky['extras'][0]['u']['uSun']=sun
for k,j in [('aligned-ground',ground),('aligned-cloud',sky)]:Path(k+'.json').write_text(json.dumps(j))
p,q=Path('terrain.frag'),Path('lowcloud.frag');a,b=p.read_text(),q.read_text()
try:
 # Decode coverage from the production transmission (sun high, no heavy haze,
 # receiver below cloud, distance before fade). Store the below-deck/grazing
 # indicator separately for masking underpassing horizontal geometry.
 tag='gl_FragColor=vec4(col,1.);';assert tag in a
 p.write_text(a.replace(tag,'gl_FragColor=vec4((1.-sunThroughCloud)/.54,vShadowGate.x,1.,1.);return;'))
 tag='float coverage=meridianLowCoverage(body);';assert tag in b
 # The new true-clear early discard is physically zero optical coverage, not
 # absent diagnostic geometry. Mark those same samples valid, with zero red,
 # so a false shadow in a clear patch is counted instead of silently excluded.
 q.write_text(b.replace('if(presence<=0.)discard;',
                        'if(presence<=0.){gl_FragColor=vec4(0.,1.,1.,1.);return;}')
              .replace(tag,tag+'gl_FragColor=vec4(coverage*meridianLowOpacity(humidity),1.,1.,1.);return;'))
 subprocess.run([sys.executable,str(src/'tests/environment-review/render.py'),'aligned-ground','aligned-cloud'],env=dict(os.environ,MERIDIAN_EGL_REPEATS='4'),check=True)
finally:p.write_text(a);q.write_text(b)
g=np.array(Image.open('aligned-ground.png').convert('RGB')).astype(float)/255
s=np.array(Image.open('aligned-cloud.png').convert('RGB')).astype(float)/255
ok=(g[:,:,1]>.995)&(g[:,:,2]>.995)&(s[:,:,1]>.995)&(s[:,:,2]>.995)
gn,sn=g[:,:,0][ok],s[:,:,0][ok]
res={'method':'Parallel orthographic rays aligned with sun at cosine %.3f, for geometry-derived 1550 m cloud shell and receiver. 720x405 pixels compared in actual GLSL (output instrumentation).'%mu,
 'valid_pixels':int(ok.sum()),'correlation':round(float(np.corrcoef(gn,sn)[0,1]),4),'mean_abs_coverage_difference':round(float(np.mean(abs(gn-sn))),4),'p95_abs_coverage_difference':round(float(np.percentile(abs(gn-sn),95)),4),'lit_shadow_agreement_at_50pct':round(float(np.mean((gn>.5)==(sn>.5))),4)}
assert res['valid_pixels']>100000
(out/'optical-alignment.json').write_text(json.dumps(res,indent=2));print(res)
