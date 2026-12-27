"""Isolated terrestrial draw timings using the same GLES program; randomized ordering.
This is CPU llvmpipe throughput, NOT a browser's compositor cadence, client GPU, or whole app FPS."""
from pathlib import Path
import os,sys
outpath=Path(sys.argv[1])
src=Path(__file__).resolve().parents[2]
runtime=(src/'tests/environment-review/render.py').read_text().split('summary=[]')[0]
exec(compile(runtime,'egl-environment-review','exec'),globals(),globals())
import random
d=json.load(open('full.json'));land=compile_draw(d,d['terrain']);p=progs['terrain'];ug=loc(p,b'uShadowGain');uv=loc(p,b'uShadowPerVertex');val=gf('Uniform1f',None,I,F)
modes={'off':(0,0),'standard':(.8,1),'high':(1,0)}
samples={k:[] for k in modes}
rng=random.Random(693)
for round_ in range(19):
 keys=list(modes);rng.shuffle(keys)
 for k in keys:
  gain,vert=modes[k];use(p);val(ug,gain);val(uv,vert);finish()
  t0=time.perf_counter();clear();state('opaque');land();finish()
  if round_>=4:samples[k].append(1000*(time.perf_counter()-t0))
assert gf('GetError',U)()==0
r={'method':'GLES3 llvmpipe two threads, 720x405 fixed coastal camera, merged 89,600 triangle terrain draw only; random order 15 timed frames and 4 warmups/mode. Includes other load variability: indicative, not whole-game/real-GPU FPS.',
 'stats':{k:{'p50_ms':round(statistics.median(v),3),'p95_ms':round(float(np.percentile(v,95)),3)} for k,v in samples.items()}}
outpath.write_text(json.dumps(r,indent=2));print(r)
