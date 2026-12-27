"""GPU parity of the shipped meridian* GLSL, using software GLES transform feedback.
Run directly from any directory; creates temporary buffers, not runtime assets.
"""
import ctypes as C, json, os, subprocess, tempfile
from pathlib import Path
import numpy as np
root=Path(__file__).resolve().parents[2]; report=root/'review-p01/cryosphere/gl.json'
here=Path.cwd()
with tempfile.TemporaryDirectory() as tmp:
    subprocess.run(['node',str(root/'tests/cryosphere-p01/cpu.mjs'),tmp],check=True)
    os.chdir(tmp)
    loader=(root/'tests/environment-review/render.py').read_text().split('G_B=')[0]
    exec(compile(loader,'gles-shared-bootstrap','exec'))
    x=np.fromfile('inputs.bin',np.float32).reshape(-1,4)
    goal=np.fromfile('expected.bin',np.float32).reshape(-1,5)
    pg=gf('CreateProgram',U)();attach=gf('AttachShader',None,U,U)
    for k,n in [(0x8B31,'probe.vert'),(0x8B30,'probe.frag')]:attach(pg,shader(k,n))
    names=(S*2)(S(b'sample4'),S(b'lake'))
    gf('TransformFeedbackVaryings',None,U,I,P,U)(pg,2,C.cast(names,P),0x8C8C)
    gf('LinkProgram',None,U)(pg);ok=I();gf('GetProgramiv',None,U,U,P)(pg,0x8B82,C.byref(ok))
    assert ok.value;gf('UseProgram',None,U)(pg)
    vao=U();gf('GenVertexArrays',None,I,P)(1,C.byref(vao));gf('BindVertexArray',None,U)(vao.value)
    def buffer(target,arr,usage):
        ob=U();gf('GenBuffers',None,I,P)(1,C.byref(ob));gf('BindBuffer',None,U,U)(target,ob.value)
        gf('BufferData',None,U,C.c_ssize_t,P,U)(target,arr.nbytes,P(arr.ctypes.data),usage);return ob.value
    buffer(0x8892,x,0x88E4);gf('EnableVertexAttribArray',None,U)(0);gf('VertexAttribPointer',None,U,I,U,B,I,P)(0,4,0x1406,0,0,None)
    observed=np.zeros_like(goal);result=buffer(0x8C8E,observed,0x88E1)
    gf('BindBufferBase',None,U,U,U)(0x8C8E,0,result);gf('Enable',None,U)(0x8C89)
    gf('BeginTransformFeedback',None,U)(0);gf('DrawArrays',None,U,I,I)(0,0,len(x));gf('EndTransformFeedback',None)();gf('Finish',None)()
    ptr=gf('MapBufferRange',P,U,C.c_ssize_t,C.c_ssize_t,U)(0x8C8E,0,observed.nbytes,1);assert ptr
    C.memmove(P(observed.ctypes.data),ptr,observed.nbytes);assert gf('UnmapBuffer',B,U)(0x8C8E)
    err=gf('GetError',U)();assert err==0
    discrepancy=np.max(np.abs(observed-goal),axis=0); fields=['temperatureKelvin','solidFraction','seaIceCoverage','snowCoverage','lakeIceCoverage']
    assert (discrepancy < [1e-4,3e-5,2.3e-5,2e-5,2e-5]).all(),discrepancy
    output={'evidence':'Production GLSL coefficients executed in vertex shader (GLES transform feedback), compared to JS pure functions on identical float32 inputs. Not a browser FPS or physical forecast test.', 'status':'PASS','device':gs(0x1F01).decode(),'GLES':gs(0x1F02).decode(),'samples':len(x),'outputScalars':len(x)*5,'GL_errors':err,'maxAbsoluteDifference':dict(zip(fields,map(float,discrepancy)))}
    report.write_text(json.dumps(output,indent=2)+'\n');print(json.dumps(output))
    os.chdir(here)
