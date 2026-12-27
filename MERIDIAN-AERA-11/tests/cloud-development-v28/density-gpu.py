"""Direct GLES transform-feedback test of the production local optical field using real linear-filtered atlas."""
from pathlib import Path
import os,sys
origin=Path(sys.argv[1]).resolve();work=Path(sys.argv[2]).resolve();os.chdir(work)
setup=(origin/'tests/environment-review/render.py').read_text().split('G_B=')[0];exec(compile(setup,'context','exec'))
info=json.load(open('info.json')); goal=np.fromfile('expected.bin',np.float32);pg=gf('CreateProgram',U)()
for k,n in [(0x8B31,'vert'),(0x8B30,'frag')]:gf('AttachShader',None,U,U)(pg,shader(k,'density.'+n))
names=(S*1)(S(b'D'));gf('TransformFeedbackVaryings',None,U,I,P,U)(pg,1,C.cast(names,P),0x8C8C);gf('LinkProgram',None,U)(pg)
status=I();gf('GetProgramiv',None,U,U,P)(pg,0x8B82,C.byref(status));assert status.value;gf('UseProgram',None,U)(pg)
vao=U();gf('GenVertexArrays',None,I,P)(1,C.byref(vao));gf('BindVertexArray',None,U)(vao.value)
t=U();gf('GenTextures',None,I,P)(1,C.byref(t));gf('BindTexture',None,U,U)(0x0de1,t.value);data=Path('atlas.bin').read_bytes()
gf('TexImage2D',None,U,I,I,I,I,I,U,U,P)(0xde1,0,0x1908,info['width'],info['height'],0,0x1908,0x1401,data)
for k,v in [(0x2801,0x2601),(0x2800,0x2601),(0x2802,0x812F),(0x2803,0x812F)]:gf('TexParameteri',None,U,U,I)(0xde1,k,v)
gf('Uniform1i',None,I,I)(gf('GetUniformLocation',I,U,S)(pg,b'uVolume'),0)
def buffer(kind,a):
 b=U();gf('GenBuffers',None,I,P)(1,C.byref(b));gf('BindBuffer',None,U,U)(kind,b.value);gf('BufferData',None,U,C.c_ssize_t,P,U)(kind,a.nbytes,P(a.ctypes.data),0x88e4);return b.value
for i,(s,n) in enumerate([('xyz',3),('params',3),('evo',4),('morph',4),('ac',2)]):
 a=np.fromfile(s+'.bin',np.float32);buffer(0x8892,a);gf('EnableVertexAttribArray',None,U)(i);gf('VertexAttribPointer',None,U,I,U,B,I,P)(i,n,0x1406,0,0,None)
rf=np.zeros_like(goal);rb=buffer(0x8c8e,rf);gf('BindBufferBase',None,U,U,U)(0x8c8e,0,rb);gf('Enable',None,U)(0x8c89);gf('BeginTransformFeedback',None,U)(0);gf('DrawArrays',None,U,I,I)(0,0,len(goal));gf('EndTransformFeedback',None)();gf('Finish',None)()
pt=gf('MapBufferRange',P,U,C.c_ssize_t,C.c_ssize_t,U)(0x8c8e,0,rf.nbytes,1);assert pt;C.memmove(P(rf.ctypes.data),pt,rf.nbytes);assert gf('UnmapBuffer',B,U)(0x8c8e);err=gf('GetError',U)()
diff=np.abs(rf-goal);r=dict(samples=len(goal),templates=4,lifecycleStates=4,developmentStages=8,features=['incus','pileus','mamma','Ac floccus','Ac lenticularis'],nonEmpty=int(sum(goal>.02)),maxDensityDifference=float(max(diff)),p99DensityDifference=float(np.percentile(diff,99)),rmsDensityDifference=float(np.mean(diff**2)**.5),glErrors=err,renderer=gs(0x1f01).decode(),scope='shared normalized [0,1] local cloud density, CPU to actual GLSL; texture-filter precision is implementation dependent')
print(r);assert err==0 and r['maxDensityDifference']<.009 and r['nonEmpty']>1000, r
Path(sys.argv[3]).write_text(json.dumps(r,indent=2))
