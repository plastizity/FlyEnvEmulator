"""Paint / glass / metal: real draw of production r162 GLSL on a GLES3 pbuffer.
Offline optional test (requires Mesa, numpy; Pillow optional for contact sheet):
  d=$(mktemp -d)
  node tests/vehicle-finish-fixture.mjs "$d" [../planet-flight-v8]
  python3 tests/vehicle-finish-gpu.py "$d"
Both passes use the SAME geometry/camera, only the finish differs. Times are
isolated renderer times, not a laptop or browser frame rate.
"""
import ctypes as c, os, pathlib, sys, json, time, statistics
import numpy as np
os.environ.setdefault('EGL_PLATFORM','surfaceless');os.environ.setdefault('LIBGL_ALWAYS_SOFTWARE','1');os.environ.setdefault('LP_NUM_THREADS','2')
p=pathlib.Path(sys.argv[1]);q=json.loads((p/'finish-jobs.json').read_text());W,H=q['W'],q['H'];ref=q['ref']
E=c.CDLL('libEGL.so.1');G=c.CDLL('libGLESv2.so.2')
I=c.c_int;U=c.c_uint;F=c.c_float;P=c.c_void_p;S=c.c_char_p;B=c.c_ubyte
def f(lib,k,ret,*args):
 t=getattr(lib,k);t.restype=ret;t.argtypes=args;return t
def e(k,r,*a):return f(E,'egl'+k,r,*a)
def g(k,r,*a):return f(G,'gl'+k,r,*a)
def ints(*v):return (I*len(v))(*v)
def floats(v):return (F*len(v))(*v)
D=e('GetDisplay',P,P)(None);x=I();y=I();assert e('Initialize',U,P,P,P)(D,c.byref(x),c.byref(y))
co=P();n=I();assert e('ChooseConfig',U,P,P,P,I,P)(D,ints(0x3033,1,0x3040,0x40,0x3024,8,0x3023,8,0x3022,8,0x3021,8,0x3025,24,0x3038),c.byref(co),1,c.byref(n)) and n.value
assert e('BindAPI',U,U)(0x30A0);ctx=e('CreateContext',P,P,P,P,P)(D,co,None,ints(0x3098,3,0x3038));su=e('CreatePbufferSurface',P,P,P,P)(D,co,ints(0x3057,W,0x3056,H,0x3038))
assert ctx and su and e('MakeCurrent',U,P,P,P,P)(D,su,su,ctx)
g('Viewport',None,I,I,I,I)(0,0,W,H);print(g('GetString',S,U)(0x1f01).decode(),g('GetString',S,U)(0x1f02).decode(),flush=True)
good=g('GetError',U);use=g('UseProgram',None,U);bvao=g('BindVertexArray',None,U);bind=g('BindBuffer',None,U,U);enable=g('Enable',None,U);disable=g('Disable',None,U);draw=g('DrawElements',None,U,I,U,P)
programs={};buffers={};vaos={}
def program(name):
 if name in programs:return programs[name]
 pr=g('CreateProgram',U)()
 for i,t in [(0x8B31,'vert'),(0x8B30,'frag')]:
  text=S((p/(name+'.'+t)).read_bytes());s=g('CreateShader',U,U)(i);g('ShaderSource',None,U,I,P,P)(s,1,c.byref(text),None);g('CompileShader',None,U)(s)
  ok=I();g('GetShaderiv',None,U,U,P)(s,0x8B81,c.byref(ok));msg=c.create_string_buffer(8192);g('GetShaderInfoLog',None,U,I,P,P)(s,8192,None,msg)
  assert ok.value,(name,t,msg.value.decode())
  g('AttachShader',None,U,U)(pr,s)
 g('LinkProgram',None,U)(pr);ok=I();g('GetProgramiv',None,U,U,P)(pr,0x8B82,c.byref(ok));msg=c.create_string_buffer(8192)
 g('GetProgramInfoLog',None,U,I,P,P)(pr,8192,None,msg);assert ok.value,(name,msg.value.decode());programs[name]=pr;return pr
def data(kind,name):
 if name in buffers:bind(kind,buffers[name]);return
 b=U();g('GenBuffers',None,I,P)(1,c.byref(b));bind(kind,b.value);v=(p/name).read_bytes();g('BufferData',None,U,c.c_ssize_t,P,U)(kind,len(v),v,0x88E4);buffers[name]=b.value
def prep(o):
 pr=program(o['prog']);use(pr);key=(pr,o['index'])
 if key not in vaos:
  v=U();g('GenVertexArrays',None,I,P)(1,c.byref(v));bvao(v.value);vaos[key]=v.value
  for name,(fn,num) in o['attrs'].items():
   i=g('GetAttribLocation',I,U,S)(pr,name.encode())
   if i<0:continue
   data(0x8892,fn);g('EnableVertexAttribArray',None,U)(i);g('VertexAttribPointer',None,U,I,U,B,I,P)(i,num,0x1406,0,0,None)
  data(0x8893,o['index'])
 vao=vaos[key];setters=[]
 for k,val in o['u'].items():
  i=g('GetUniformLocation',I,U,S)(pr,k.encode())
  if i<0:continue
  if isinstance(val,list):
   b=floats(val)
   if len(val) in (9,16):n=3 if len(val)==9 else 4;setters.append((g('UniformMatrix%dfv'%n,None,I,I,B,P),(i,1,0,b)))
   else:setters.append((g('Uniform%dfv'%len(val),None,I,I,P),(i,1,b)))
  else:setters.append((g('Uniform1f',None,I,F),(i,val)))
 count=o['count'];tp=0x1403 if o['bytes']==2 else 0x1405
 def render():
  use(pr);bvao(vao)
  for fn,args in setters:fn(*args)
  (disable if o['side']==2 else enable)(0x0B44)
  draw(4,count,tp,None)
 return render
def img():
 out=np.empty((H,W,4),np.uint8);g('ReadPixels',None,I,I,I,I,U,U,P)(0,0,W,H,0x1908,0x1401,out.ctypes.data);assert good()==0;return out[::-1].copy()
g('ClearColor',None,F,F,F,F)(.075,.100,.128,0.);g('ClearDepthf',None,F)(1.);enable(0x0B71);g('DepthFunc',None,U)(0x0203)
clear=g('Clear',None,U);finish=g('Finish',None);frames={};imgs={};times={};summary={}
for job,objs in q['jobs'].items():
 cmds=[prep(o) for o in objs]
 def render(cs=cmds):
  clear(0x4100)
  for j in cs:j()
 frames[job]=render;render();imgs[job]=img();times[job]=[]
for stem in ['trainer-day','trainer-night','trainer-far','sub-water']:
 ids=[stem+'-'+ref,stem+'-V9'];a,b=[imgs[i] for i in ids];mask=a[:,:,3]>0;assert np.array_equal(mask,b[:,:,3]>0),(stem,'silhouette')
 vis=int(mask.sum());delta=np.abs(a[mask,:3].astype('int16')-b[mask,:3].astype('int16'));change=int((delta.max(axis=1)>0).sum())
 assert vis>(55 if 'far' in stem else 2100) and change>vis*.30,(stem,vis,change)
 ts=range(18);batch=6
 for i in ts:
  for job in (ids if i%2==0 else list(reversed(ids))):
   finish();start=time.perf_counter_ns()
   for _ in range(batch):frames[job]()
   finish()
   if i>=4:times[job].append((time.perf_counter_ns()-start)/1e6/batch)
 metrics={i.split('-')[-1]:[round(float(np.percentile(times[i],z)),3) for z in (50,90)] for i in ids}
 summary[stem]=dict(modelPixels=vis,changedPixels=change,rgbMeanAbs=round(float(delta.mean()),2),
           silhouetteChanged=0,batches=len(q['jobs'][ids[1]]),timingMedianP90ms=metrics)
 print(stem,summary[stem],flush=True)
assert np.mean(imgs['trainer-day-V9'][imgs['trainer-day-V9'][:,:,3]>0,:3])>np.mean(imgs['trainer-night-V9'][imgs['trainer-night-V9'][:,:,3]>0,:3])+10
assert good()==0
(p/'finish-result.json').write_text(json.dumps(summary,indent=2))
try:
 from PIL import Image,ImageDraw
 sheet=Image.new('RGB',(W*2,(H+25)*2),'#202830');pen=ImageDraw.Draw(sheet)
 for r,stem in enumerate(['trainer-day','sub-water']):
  for j,variant in enumerate([ref,'V9']):
   im=Image.fromarray(imgs[stem+'-'+variant][:,:,:3]);sheet.paste(im,(W*j,(H+25)*r));pen.text((W*j+8,(H+25)*r+H+4),variant+'  '+stem,fill='#dfe4e4')
 sheet.save(p/'finish-comparison.png')
except ImportError:pass
