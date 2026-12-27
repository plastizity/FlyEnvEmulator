"""Run exact game ECEF advection GLSL on GPU and check its backtraced normals
against CPU forward trajectories. Deliberately no vehicle, scene, screenshot."""
import os,sys
from pathlib import Path
base=Path(__file__).resolve().parents[1];data=Path(sys.argv[1]).resolve();os.chdir(data)
src=(base/'environment-review'/'render.py').read_text().split('G_B=')[0];exec(compile(src,'EGL-shared-loader','exec'))
outName='shear-gpu.json';n=np.fromfile('norm.bin',np.float32).reshape(-1,3);q=np.fromfile('q.bin',np.float32).reshape(-1,4);goal=np.fromfile('expected.bin',np.float32).reshape(-1,3)
pg=gf('CreateProgram',U)();add=gf('AttachShader',None,U,U)
for k,nm in [(0x8B31,'vert'),(0x8B30,'frag')]:add(pg,shader(k,'shear.'+nm))
names=(S*1)(S(b'back'))
gf('TransformFeedbackVaryings',None,U,I,P,U)(pg,1,C.cast(names,P),0x8C8C);gf('LinkProgram',None,U)(pg)
status=I();gf('GetProgramiv',None,U,U,P)(pg,0x8B82,C.byref(status));assert status.value
gf('UseProgram',None,U)(pg);b=U();gf('GenVertexArrays',None,I,P)(1,C.byref(b));gf('BindVertexArray',None,U)(b.value)
def buff(kind,arr,usage=0x88E4):
 bid=U();gf('GenBuffers',None,I,P)(1,C.byref(bid));gf('BindBuffer',None,U,U)(kind,bid.value);gf('BufferData',None,U,C.c_ssize_t,P,U)(kind,arr.nbytes,P(arr.ctypes.data),usage);return bid.value
for i,ar in enumerate([n,q]):
 bid=buff(0x8892,ar);gf('EnableVertexAttribArray',None,U)(i);gf('VertexAttribPointer',None,U,I,U,B,I,P)(i,ar.shape[1],0x1406,0,0,None)
drawn=np.zeros_like(n);ob=buff(0x8C8E,drawn,0x88E1)
gf('BindBufferBase',None,U,U,U)(0x8C8E,0,ob);gf('Enable',None,U)(0x8C89);gf('BeginTransformFeedback',None,U)(0x0000);gf('DrawArrays',None,U,I,I)(0,0,len(n));gf('EndTransformFeedback',None)();gf('Finish',None)()
loc=gf('MapBufferRange',P,U,C.c_ssize_t,C.c_ssize_t,U)(0x8C8E,0,drawn.nbytes,1);assert loc
C.memmove(P(drawn.ctypes.data),loc,drawn.nbytes);assert gf('UnmapBuffer',B,U)(0x8C8E)
delta=np.linalg.norm(drawn.astype('f8')-goal.astype('f8'),axis=1);err=gf('GetError',U)();peak=float(delta.max());assert err==0 and peak<3.5e-7,(err,peak)
r={'engine':gs(0x1F01).decode(),'GLES':gs(0x1F02).decode(),'kind':'production cloud-deck advection GLSL; transform feedback, not browser frame validation','samples':len(n),'max_float32_backtrace_normal_error':peak,'p95':float(np.percentile(delta,95)),'gl_errors':err};Path(outName).write_text(json.dumps(r,indent=2));print(r)
