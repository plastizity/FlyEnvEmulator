"""Deterministic, fixed 720x405 single-sample Mesa GLES3 comparison for the late sky optimization.
Run using the fixtures written by fixtures.mjs. Offline; optional Python 3 + numpy and EGL/GLES.
The sky/cloud/wake shaders and geometry are from the game. Terrain and trainer use actual stably
flattened geometry + game log-depth transform with flat diagnostic colors for occlusion testing.
This is an isolated pass benchmark on a software renderer, not browser or device FPS.
"""
import os,ctypes as C,json,math,pathlib,sys
import statistics,time
import numpy as np
os.environ['EGL_PLATFORM']='surfaceless';os.environ['LIBGL_ALWAYS_SOFTWARE']='1'
os.environ.setdefault('LP_NUM_THREADS','2')
os.environ.setdefault('MESA_SHADER_CACHE_DISABLE','true')
E=C.CDLL('libEGL.so.1');G=C.CDLL('libGLESv2.so.2')
P=C.c_void_p;I=C.c_int;U=C.c_uint;F=C.c_float;B=C.c_ubyte;S=C.c_char_p
def f(lib,name,out,*ins):
 fn=getattr(lib,name);fn.restype=out;fn.argtypes=ins;return fn
def ef(name,o,*i): return f(E,'egl'+name,o,*i)
def gf(name,o,*i): return f(G,'gl'+name,o,*i)
def ints(*x): return (I*len(x))(*x)
def floats(x):return (F*len(x))(*x)
W,H=720,405
d=ef('GetDisplay',P,P)(None);a=I();b=I();assert ef('Initialize',U,P,P,P)(d,C.byref(a),C.byref(b))
conf=P();num=I()
attrs=ints(0x3033,1,0x3040,0x40,0x3024,8,0x3023,8,0x3022,8,0x3021,8,0x3025,24,0x3038)
assert ef('ChooseConfig',U,P,P,P,I,P)(d,attrs,C.byref(conf),1,C.byref(num)) and num.value
assert ef('BindAPI',U,U)(0x30A0)
ctx=ef('CreateContext',P,P,P,P,P)(d,conf,None,ints(0x3098,3,0x3038))
surf=ef('CreatePbufferSurface',P,P,P,P)(d,conf,ints(0x3057,W,0x3056,H,0x3038))
assert ctx and surf and ef('MakeCurrent',U,P,P,P,P)(d,surf,surf,ctx),hex(ef('GetError',U)())
gs=gf('GetString',S,U);print(gs(0x1F01),gs(0x1F02))
def shader(kind,path):
 src=S(pathlib.Path(path).read_bytes());id=gf('CreateShader',U,U)(kind);gf('ShaderSource',None,U,I,P,P)(id,1,C.byref(src),None);gf('CompileShader',None,U)(id);ok=I();gf('GetShaderiv',None,U,U,P)(id,0x8B81,C.byref(ok));log=C.create_string_buffer(8192);gf('GetShaderInfoLog',None,U,I,P,P)(id,8192,None,log);assert ok.value,log.value.decode();return id
G_B=0x8892;G_I=0x8893
use=gf('UseProgram',None,U)
def link(name):
 p=gf('CreateProgram',U)();add=gf('AttachShader',None,U,U)
 for kind,part in [(0x8B31,'.vert'),(0x8B30,'.frag')]:add(p,shader(kind,name+part))
 gf('LinkProgram',None,U)(p);ok=I();gf('GetProgramiv',None,U,U,P)(p,0x8B82,C.byref(ok));assert ok.value,name
 return p
progs={k:link(k) for k in ['sky','opaque','wake','mist','cloud']}
en=gf('Enable',None,U);dis=gf('Disable',None,U);write=gf('DepthMask',None,B);depthf=gf('DepthFunc',None,U);clr=gf('Clear',None,U)
gf('Viewport',None,I,I,I,I)(0,0,W,H);gf('ClearColor',None,F,F,F,F)(.024,.035,.045,1.);gf('ClearDepthf',None,F)(1.)
gf('BlendFuncSeparate',None,U,U,U,U)(0x0302,0x0303,1,0x0303)
attr=gf('GetAttribLocation',I,U,S);loc=gf('GetUniformLocation',I,U,S)
bufs={};textures={}
for key,w,h,wr in [('cloud',256,256,True),('star',2048,1024,False)]:
 tx=U();gf('GenTextures',None,I,P)(1,C.byref(tx));textures[key]=tx.value;gf('BindTexture',None,U,U)(0xDE1,tx.value);by=pathlib.Path(key+'.rgba').read_bytes()
 gf('TexImage2D',None,U,I,I,I,I,I,U,U,P)(0xDE1,0,0x1908,w,h,0,0x1908,0x1401,by);gf('GenerateMipmap',None,U)(0xDE1)
 for k,v in [(0x2801,0x2703),(0x2800,0x2601),(0x2802,0x2901),(0x2803,0x2901 if wr else 0x812F)]:gf('TexParameteri',None,U,U,I)(0xDE1,k,v)
def buff(kind,name):
 if name not in bufs:
  by=pathlib.Path(name).read_bytes();b=U();gf('GenBuffers',None,I,P)(1,C.byref(b));bufs[name]=b.value;gf('BindBuffer',None,U,U)(kind,b.value);gf('BufferData',None,U,C.c_ssize_t,P,U)(kind,len(by),by,0x88e4)
 else:gf('BindBuffer',None,U,U)(kind,bufs[name])
def vao(p,rec):
 b=U();gf('GenVertexArrays',None,I,P)(1,C.byref(b));bindV(b.value)
 for n,a in rec['attrs'].items():
  i=attr(p,n.encode())
  if i<0:continue
  buff(G_B,a['file']);gf('EnableVertexAttribArray',None,U)(i);gf('VertexAttribPointer',None,U,I,U,B,I,P)(i,a['size'],0x1406,0,0,None)
  if a.get('instance'):gf('VertexAttribDivisor',None,U,U)(i,1)
 if rec['idx']:buff(G_I,rec['idx'])
 return b.value
bindV=gf('BindVertexArray',None,U)
bindTex=gf('BindTexture',None,U,U)
def compile_draw(d,o):
 k=o['key'];p=progs[k];use(p);v=vao(p,o);args=dict(o['u'],projectionMatrix=d['projection'],modelViewMatrix=o['mvp'],modelMatrix=o['world'],cameraPosition=d['camera'],logDepthBufFC=2/math.log2(100000001),toneMappingExposure=1.12)
 tex=None
 for key,value in args.items():
  idx=loc(p,(key+'[0]' if key in ['wxAxis','wxCells'] else key).encode())
  if idx<0:continue
  if isinstance(value,str):
   tex=textures[value];gf('Uniform1i',None,I,I)(idx,0)
  elif isinstance(value,list):
   if key in ['wxAxis','wxCells']:
    n=3 if key=='wxAxis' else 4;gf('Uniform%sfv'%n,None,I,I,P)(idx,len(value)//n,floats(value))
   elif len(value)==16:gf('UniformMatrix4fv',None,I,I,B,P)(idx,1,0,floats(value))
   else:gf('Uniform%sfv'%len(value),None,I,I,P)(idx,1,floats(value))
  else:gf('Uniform1f',None,I,F)(idx,value)
 mode=0 if o['mode']=='points' else 4;count=o['count'];typ=0x1403 if o.get('indext')==2 else 0x1405
 double=o['double']
 if o.get('instances',0):
  gl=gf('DrawElementsInstanced',None,U,I,U,P,I);draw=lambda:gl(mode,count,typ,None,o['instances'])
 elif o['idx']:
  gl=gf('DrawElements',None,U,I,U,P);draw=lambda:gl(mode,count,typ,None)
 else:
  gl=gf('DrawArrays',None,U,I,I);draw=lambda:gl(mode,0,count)
 def cmd():
  use(p);bindV(v)
  if tex is not None:bindTex(0xDE1,tex)
  (dis if double else en)(0x0B44);draw()
 return cmd
def img():
 r=np.empty((H,W,4),np.uint8);gf('ReadPixels',None,I,I,I,I,U,U,P)(0,0,W,H,0x1908,0x1401,r.ctypes.data);return r
finish=gf('Finish',None)
def state(stage):
 if stage=='oldsky':dis(0xB71);write(0);dis(0xBE2)
 elif stage=='opaque':en(0xB71);depthf(0x0203);write(1);dis(0xBE2)
 elif stage=='sky':en(0xB71);depthf(0x0202);write(0);dis(0xBE2)
 else:en(0xB71);depthf(0x0203);write(0);en(0xBE2)
def clear():write(1);clr(0x4100)
def percentile(vals,f):return float(np.percentile(vals,f))
summary=[]
for name in ['coast100','cockpit3500','orbit400k','skim4']:
 d=json.load(open(name+'.json'));sky=compile_draw(d,d['sky']);op=compile_draw(d,d['op']);effects=[(o['key'],compile_draw(d,o)) for o in d['effects']]
 def scene(late,layers=False):
  clear()
  if not late:state('oldsky');sky()
  state('opaque');op()
  if late:state('sky');sky()
  if layers:
   state('fx')
   for _,draw in effects:draw()
 clear();state('opaque');op();opaque=img()
 # Distinct from clear color; this is opaque coverage, not an estimate from CPU.
 coverage=float(np.mean(np.any(opaque[:,:,:3]>40,axis=2)))
 part=int(np.sum(opaque[:,:,0]>60));horizonChecks=[]
 for full in [False,True]:
  scene(False,full);left=img();scene(True,full);right=img()
  dif=int(np.max(np.abs(left.astype(np.int16)-right)));assert dif==0,(name,full,dif)
  horizonChecks.append(dif)
 scene(True,False);base=img();layerchanges={}
 state('fx')
 for k,draw in effects:
  draw();nextimg=img();layerchanges[k]=int(np.sum(np.any(base!=nextimg,axis=2)));base=nextimg
 if name=='cockpit3500':assert part>100,'trainer cockpit must cover pixels'
 if name=='skim4':assert layerchanges.get('wake',0)>20 and layerchanges.get('mist',0)>0,layerchanges
 if name=='orbit400k':assert layerchanges.get('cloud',0)>100
 # Isolated sky cost. Keep exactly the same opaque depth in buffer; alternate order
 # of before/after trial within pairs. Warm shader program and finish each timed batch.
 scene(True,False);finish()
 timings=[[],[]];batch=3
 for i in range(15):
  for kind in ([0,1] if i%2==0 else [1,0]):
   state('sky' if kind else 'oldsky');finish();start=time.perf_counter()
   for j in range(batch):sky()
   finish();ms=(time.perf_counter()-start)*1000/batch
   if i>=3:timings[kind].append(ms)
 row={'scene':name,'opaquePixelsPct':round(coverage*100,1),'trainerPixels':part,'changedRGBA8':horizonChecks,
      'effectPixels':layerchanges,'oldSkyMs':round(statistics.median(timings[0]),3),'lateSkyMs':round(statistics.median(timings[1]),3),
      'oldP95':round(percentile(timings[0],95),3),'lateP95':round(percentile(timings[1],95),3)}
 summary.append(row);print(row,flush=True);assert gf('GetError',U)()==0
json.dump(summary,open('result.json','w'),indent=2)
