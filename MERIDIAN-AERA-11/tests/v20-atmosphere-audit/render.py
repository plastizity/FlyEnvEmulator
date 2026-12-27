"""Environment-only default 640x360 Mesa GLES3 rendering. Uses actual shader sources and settled terrain geometry, no vehicle, no UI, no browser. Combined terrain draw is for diagnostics; timings are not whole-game FPS or actual GPU benchmark."""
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
W,H=map(int,os.environ.get("MERIDIAN_QA_RES","640x360").split("x"))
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
progs={p.stem:link(p.stem) for p in pathlib.Path('.').glob('*.vert')}
en=gf('Enable',None,U);dis=gf('Disable',None,U);write=gf('DepthMask',None,B);depthf=gf('DepthFunc',None,U);clr=gf('Clear',None,U)
gf('Viewport',None,I,I,I,I)(0,0,W,H);gf('ClearColor',None,F,F,F,F)(.024,.035,.045,1.);gf('ClearDepthf',None,F)(1.)
gf('BlendFuncSeparate',None,U,U,U,U)(0x0302,0x0303,1,0x0303)
attr=gf('GetAttribLocation',I,U,S);loc=gf('GetUniformLocation',I,U,S)
bufs={};textures={}
for key,tex in json.load(open('textures.json')).items():
 w,h,ws,wt=tex['w'],tex['h'],tex['wrapS'],tex['wrapT']
 tx=U();gf('GenTextures',None,I,P)(1,C.byref(tx));textures[key]=tx.value;gf('BindTexture',None,U,U)(0xDE1,tx.value);by=pathlib.Path(key+'.rgba').read_bytes()
 gf('TexImage2D',None,U,I,I,I,I,I,U,U,P)(0xDE1,0,0x1908,w,h,0,0x1908,0x1401,by);gf('GenerateMipmap',None,U)(0xDE1)
 for k,v in [(0x2801,0x2703 if tex.get('mipmaps',True) else 0x2601),(0x2800,0x2601),(0x2802,0x2901 if ws else 0x812F),(0x2803,0x2901 if wt else 0x812F)]:gf('TexParameteri',None,U,U,I)(0xDE1,k,v)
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
 tex=[]
 for key,value in args.items():
  idx=loc(p,(key+'[0]' if key in ['wxAxis','wxCells'] else key).encode())
  if idx<0:continue
  if isinstance(value,str):
   gf('Uniform1i',None,I,I)(idx,len(tex));tex.append(textures[value])
  elif isinstance(value,list):
   if key in ['wxAxis','wxCells']:
    n=3 if key=='wxAxis' else 4;gf('Uniform%sfv'%n,None,I,I,P)(idx,len(value)//n,floats(value))
   elif len(value)==16:gf('UniformMatrix4fv',None,I,I,B,P)(idx,1,0,floats(value))
   else:gf('Uniform%sfv'%len(value),None,I,I,P)(idx,1,floats(value))
  else:gf('Uniform1f',None,I,F)(idx,value)
 mode={'points':0,'lines':1}.get(o['mode'],4);count=o['count'];typ=0x1403 if o.get('indext')==2 else 0x1405
 double=o['double']
 if o.get('instances',0):
  gl=gf('DrawElementsInstanced',None,U,I,U,P,I);draw=lambda:gl(mode,count,typ,None,o['instances'])
 elif o['idx']:
  gl=gf('DrawElements',None,U,I,U,P);draw=lambda:gl(mode,count,typ,None)
 else:
  gl=gf('DrawArrays',None,U,I,I);draw=lambda:gl(mode,0,count)
 def cmd():
  use(p);bindV(v)
  for unit,tx in enumerate(tex):
   gf('ActiveTexture',None,U)(0x84C0+unit);bindTex(0x0DE1,tx)
  (dis if double else en)(0x0B44);gf('CullFace',None,U)(0x0404 if o.get('side',0)==1 else 0x0405);draw()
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

from PIL import Image

summary=[]
def frac(a,other):
 delta=np.max(np.abs(a[:,:,:3].astype(np.int16)-other[:,:,:3].astype(np.int16)),axis=2)
 return {'pctDelta5':round(100*np.count_nonzero(delta>=5)/delta.size,3),'meanChannelMaxDelta':round(float(delta.mean()),3),'p95ChannelMaxDelta':float(np.percentile(delta,95))}
for name in sys.argv[1:]:
 d=json.load(open(name+'.json'));sky=compile_draw(d,d['sky']);land=compile_draw(d,d['terrain'])
 objects=[d['cloud'],*d.get('extras',[]),*d.get('volumes',[]),*d.get('rain',[])]
 allcmd=[(o['key'],compile_draw(d,o)) for o in sorted(objects,key=lambda o:o.get('order',0)) if o.get('count',0)>0]
 def scene(skip=()):
  clear();state('opaque');land();state('sky');sky();state('fx')
  for key,draw in allcmd:
   if not any(key.startswith(s) for s in skip):draw()
 def snap(skip=()):
  scene(skip);finish();return img()
 pixel=snap(); Image.fromarray(np.flipud(pixel)).convert('RGB').save(name+'.jpg',quality=91,subsampling=0)
 masks={}
 for cls,omit in [('all-clouds',['cloud','highcloud','lowcloud','volume']),('cirrus-high',['highcloud']),('middle',['cloud']),('low',['lowcloud']),('local-3d',['volume'])]:
  if not any(any(k.startswith(s) for s in omit) for k,x in allcmd):masks[cls]={'pctDelta5':0,'meanChannelMaxDelta':0,'p95ChannelMaxDelta':0};continue
  shadowless=snap(omit);masks[cls]=frac(pixel,shadowless)
 times=[]
 for i in range(int(os.environ.get('MERIDIAN_QA_REPS','4'))):
  finish();t=time.perf_counter();scene();finish();times.append((time.perf_counter()-t)*1000.)
 assert gf('GetError',U)()==0,name
 row={'scene':name,'altitudeM':d['altitudeM'],'quality':d['quality'],'tiles':d['tiles'],'triangles':d['triangles'],'threeDProxyDrawsSubmitted':len(d.get('volumes',[])),'rainDraws':len(d.get('rain',[])),'weather':d['shade'],'volumeStats':d['volumeStats'],'centers':d['centers'],'screenComponentAblation':masks,'offscreenSoftwareMs':{'n':len(times),'median':round(float(np.median(times)),2),'p95':round(float(np.percentile(times,95)),2)}}
 summary.append(row);print(name,masks['all-clouds'],row['threeDProxyDrawsSubmitted'],row['offscreenSoftwareMs'],flush=True)
json.dump({'description':'EGL real production Three.js GLSL + data; offscreen llvmpipe. Neither browser screenshots nor user hardware performance. Pixel ablation compares full color to identical scene with specified transparent cloud passes omitted; cloud shadow/ambient remain unchanged. No suppression in actual published reference images.','renderer':repr(gs(0x1F01))+' '+repr(gs(0x1F02)),'size':[W,H],'samples':summary},open('matrix-result.json','w'),indent=2)
