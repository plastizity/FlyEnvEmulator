"""Measure actual rendered heights/paired skin gaps using GLES3 transform feedback."""
from pathlib import Path
import os,sys,ctypes as C, numpy as np,json,math
root=Path(__file__).resolve().parents[2];fixture,output=map(lambda x:Path(x).resolve(),sys.argv[1:3]);os.chdir(fixture)
source=(root/'tests/environment-review/render.py').read_text().split('summary=[]')[0];exec(compile(source,'egl', 'exec'),globals(),globals())
j=json.load(open('8k.json'));o=j['cloud'];p=gf('CreateProgram',U)()
for k,ext in [(0x8B31,'.vert'),(0x8B30,'.frag')]:gf('AttachShader',None,U,U)(p,shader(k,'cloud'+ext))
names=(S*2)(b'vRelCamera',b'vMidShape');gf('TransformFeedbackVaryings',None,U,I,P,U)(p,2,names,0x8C8C);gf('LinkProgram',None,U)(p);linked=I();gf('GetProgramiv',None,U,U,P)(p,0x8B82,C.byref(linked));assert linked.value
progs['cloud']=p;identity=np.eye(4).flatten().tolist()
j['projection']=identity;j['camera']=[0,0,0];o['world']=identity;o['mvp']=identity;rec=dict(o);rec['count']=0
cmd=compile_draw(j,rec);cmd(); # use the constructor's exact positions, climate, sun & advection uniforms
nv=Path(o['attrs']['position']['file']).stat().st_size//12;assert nv%2==0;N=nv//2
x=U();gf('GenBuffers',None,I,P)(1,C.byref(x));gf('BindBuffer',None,U,U)(0x8C8E,x.value);gf('BufferData',None,U,C.c_ssize_t,P,U)(0x8C8E,nv*6*4,None,0x88e1);gf('BindBufferBase',None,U,U,U)(0x8C8E,0,x.value)
en(0x8c89);gf('BeginTransformFeedback',None,U)(0);gf('DrawArrays',None,U,I,I)(0,0,nv);gf('EndTransformFeedback',None)();dis(0x8c89);finish()
q=gf('MapBufferRange',P,U,C.c_ssize_t,C.c_ssize_t,U)(0x8c8e,0,nv*6*4,1);assert q
vals=np.ctypeslib.as_array((F*(nv*6)).from_address(q)).reshape(nv,6).copy();gf('UnmapBuffer',B,U)(0x8c8e);assert gf('GetError',U)()==0
R=6371000;lo,hi=vals[:N,:].astype(float),vals[N:,:].astype(float)
assert np.all(lo[:,3]==-1) and np.all(hi[:,3]==1)
L=np.linalg.norm(lo[:,:3],axis=1)-R;H=np.linalg.norm(hi[:,:3],axis=1)-R;z=H-L
quant=lambda x:[round(float(y),1) for y in np.percentile(x,[0,10,50,90,100])]
s={'method':'Same normal, seeded high-altitude draw; both height skins read independently from the GLES vertex program via transform feedback. These samples include clear areas masked by fragments; geometry envelopes are not cloud cover measurements.','columns':N,'quantiles':'min,p10,p50,p90,max in metres','top':quant(H),'base':quant(L),'verticalThickness':quant(z),'invertedColumns':int((z<=0).sum()),'oldSingleSurfaceThicknessM':0}
assert s['invertedColumns']==0 and min(z)>160 and max(z)>850 and max(z)<1100 and np.ptp(H)>400 and np.ptp(L)>100,s
(output/'height-readback.json').write_text(json.dumps(s,indent=2));print(s)
