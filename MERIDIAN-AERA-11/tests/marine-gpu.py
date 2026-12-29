"""Optional real offscreen shader/pixel smoke test under software Mesa.
 T=$(mktemp -d); node tests/marine-environment.mjs --gpu "$T"; python3 tests/marine-gpu.py "$T"
 Requires EGL + GLES3. No texture downloads, window or physical GPU.
"""
import ctypes as c,os,json,pathlib,sys,math,base64,time,statistics
os.environ.setdefault('EGL_PLATFORM','surfaceless');os.environ.setdefault('LIBGL_ALWAYS_SOFTWARE','1')
E=c.CDLL('libEGL.so.1')
try: G=c.CDLL('libGLESv2.so.2')
except OSError: G=c.CDLL('libGL.so.1')  # GLVND also dispatches the EGL ES context
I=c.c_int;U=c.c_uint;F=c.c_float;P=c.c_void_p;S=c.c_char_p;B=c.c_ubyte
def f(lib,k,ret,*args):
 t=getattr(lib,k);t.restype=ret;t.argtypes=args;return t
def ef(k,r,*aa):return f(E,'egl'+k,r,*aa)
def gf(k,r,*aa):return f(G,'gl'+k,r,*aa)
def ii(*v):return (I*len(v))(*v)
def ff(v):return (F*len(v))(*v)
def ref(x):return c.byref(x)
W,H=300,172;p=pathlib.Path(sys.argv[1])
d=ef('GetDisplay',P,P)(None);a=I();b=I();assert ef('Initialize',U,P,P,P)(d,ref(a),ref(b))
co=P();n=I();assert ef('ChooseConfig',U,P,P,P,I,P)(d,ii(0x3033,1,0x3040,0x40,0x3024,8,0x3023,8,0x3022,8,0x3021,8,0x3025,24,0x3038),ref(co),1,ref(n)) and n.value
assert ef('BindAPI',U,U)(0x30A0);ctx=ef('CreateContext',P,P,P,P,P)(d,co,None,ii(0x3098,3,0x3038));su=ef('CreatePbufferSurface',P,P,P,P)(d,co,ii(0x3057,W,0x3056,H,0x3038))
assert ctx and su and ef('MakeCurrent',U,P,P,P,P)(d,su,su,ctx)
gf('Viewport',None,I,I,I,I)(0,0,W,H)
print(gf('GetString',S,U)(0x1f01).decode(),gf('GetString',S,U)(0x1f02).decode())
bind=gf('BindBuffer',None,U,U)
def bdata(kind,buf):
 v=U();gf('GenBuffers',None,I,P)(1,ref(v));bind(kind,v.value);gf('BufferData',None,U,c.c_ssize_t,P,U)(kind,c.sizeof(buf),buf,0x88E4)
def program(n):
 pr=gf('CreateProgram',U)()
 for kind,suf in [(0x8B31,'vert'),(0x8B30,'frag')]:
  s=S((p/(n+'.'+suf)).read_bytes());sh=gf('CreateShader',U,U)(kind);gf('ShaderSource',None,U,I,P,P)(sh,1,ref(s),None);gf('CompileShader',None,U)(sh)
  ok=I();gf('GetShaderiv',None,U,U,P)(sh,0x8B81,ref(ok))
  if not ok.value:
   msg=c.create_string_buffer(8192);gf('GetShaderInfoLog',None,U,I,P,P)(sh,8192,None,msg);raise RuntimeError(str(msg.value))
  gf('AttachShader',None,U,U)(pr,sh)
 gf('LinkProgram',None,U)(pr);ok=I();gf('GetProgramiv',None,U,U,P)(pr,0x8B82,ref(ok));assert ok.value,n
 return pr
def prepare(name):
 q=json.loads((p/(name+'.json')).read_text());pr=program(name);gf('UseProgram',None,U)(pr);v=U();gf('GenVertexArrays',None,I,P)(1,ref(v));va=v.value;gf('BindVertexArray',None,U)(va)
 for k,z in q['a'].items():
  j=gf('GetAttribLocation',I,U,S)(pr,k.encode());assert j>=0,k
  bdata(0x8892,ff(z['data']));gf('EnableVertexAttribArray',None,U)(j);gf('VertexAttribPointer',None,U,I,U,B,I,P)(j,z['size'],0x1406,0,0,None)
  if z.get('instanced'):gf('VertexAttribDivisor',None,U,U)(j,1)
 textures=[]
 for k,x in q['uniforms'].items():
  j=gf('GetUniformLocation',I,U,S)(pr,(k+'[0]' if k in ('wxAxis','wxCells') else k).encode())
  if j==-1:continue
  if isinstance(x,dict) and 'rgba' in x:
   gpu=U();gf('GenTextures',None,I,P)(1,ref(gpu));tex=gpu.value;textures.append(tex);gf('ActiveTexture',None,U)(0x84C0+len(textures)-1);gf('BindTexture',None,U,U)(0x0DE1,tex)
   blob=base64.b64decode(x['rgba']);gf('TexImage2D',None,U,I,I,I,I,I,U,U,P)(0x0DE1,0,0x1908,x['w'],x['h'],0,0x1908,0x1401,blob);gf('GenerateMipmap',None,U)(0x0DE1)
   for key,val in [(0x2801,0x2703),(0x2800,0x2601),(0x2802,0x2901),(0x2803,0x2901)]:gf('TexParameteri',None,U,U,I)(0x0DE1,key,val)
   gf('Uniform1i',None,I,I)(j,len(textures)-1)
  elif not isinstance(x,list):gf('Uniform1f',None,I,F)(j,x)
  elif k in ('wxAxis','wxCells'):
   n=3 if k=='wxAxis' else 4;gf('Uniform%dfv'%n,None,I,I,P)(j,len(x)//n,ff(x))
  elif len(x)==9:gf('UniformMatrix3fv',None,I,I,B,P)(j,1,0,ff(x))
  elif len(x)==16:gf('UniformMatrix4fv',None,I,I,B,P)(j,1,0,ff(x))
  else:gf('Uniform%dfv'%len(x),None,I,I,P)(j,1,ff(x))
 if q['idx']:bdata(0x8893,(c.c_ushort*len(q['idx']))(*q['idx']))
 def frame():
  gf('UseProgram',None,U)(pr);gf('BindVertexArray',None,U)(va)
  for unit,tex in enumerate(textures):
   gf('ActiveTexture',None,U)(0x84C0+unit);gf('BindTexture',None,U,U)(0x0DE1,tex)
  gf('ClearColor',None,F,F,F,F)(0,0,0,1.);gf('Clear',None,U)(0x4100)
  gf('Enable',None,U)(0x0B71);gf('DepthFunc',None,U)(0x0203)
  (gf('Disable',None,U) if q['side']==2 else gf('Enable',None,U))(0x0B44);gf('CullFace',None,U)(0x0404 if q['side']==1 else 0x0405)
  if name in ['bubbles','wake']:
   gf('Enable',None,U)(0x0BE2);gf('BlendFunc',None,U,U)(0x0302,0x0303)
  else:gf('Disable',None,U)(0x0BE2)
  if q['idx']:
   if q['instances']:gf('DrawElementsInstanced',None,U,I,U,P,I)(4,len(q['idx']),0x1403,None,q['instances'])
   else:gf('DrawElements',None,U,I,U,P)(4,len(q['idx']),0x1403,None)
  else:gf('DrawArrays',None,U,I,I)(0 if q['mode']=='points' else 4,0,len(q['a']['position']['data'])//3)
 return frame
def image():
 buf=(B*(W*H*4))();gf('ReadPixels',None,I,I,I,I,U,U,P)(0,0,W,H,0x1908,0x1401,buf)
 err=gf('GetError',U)();assert err==0,hex(err);return bytes(buf)
batch=json.loads((p/'jobs.json').read_text()) if (p/'jobs.json').is_file() else {'names':['sand','surface','bubbles','wake']}
jobs={n:prepare(n) for n in batch['names']};pix={}
for name,fn in jobs.items():
 fn();buf=image();pix[name]=buf
 visible=sum(max(buf[k:k+3])>=2 for k in range(0,len(buf),4));assert visible>(80 if name!='bubbles' else 2),(name,visible)
 print(name,'visible pixels',visible,'GL errors 0')
for a,b,equal in batch.get('pairs',[]):
 aa=pix[a];bb=pix[b];changed=sum(aa[i:i+3]!=bb[i:i+3] for i in range(0,len(aa),4))
 print(a,'vs',b,'different pixels:',changed);assert (changed==0 if equal else changed>200)
if 'time' in batch:
 names=batch['time'];finish=gf('Finish',None);samples={n:[] for n in names}
 for i in range(16):
  for name in (names if i%2==0 else list(reversed(names))):
   fn=jobs[name];t=time.perf_counter()
   for _ in range(3):fn()
   finish();elapsed=(time.perf_counter()-t)*1000/3
   if i>=4:samples[name].append(elapsed)
 print('Fixed 300x172 tile draw+clear isolated software ms, 12 alternating samples x3',[(n,round(statistics.median(k),3)) for n,k in samples.items()])
