"""Actual EGL integration snapshots: stock shaded hull + production opaque sea + transparent instanced wake."""
import pathlib,os,sys
src=pathlib.Path(__file__).resolve().parents[1]/'environment-experience'/'render.py';code=src.read_text()
def rep(a,b):
 global code
 assert a in code,a
 code=code.replace(a,b)
rep("elif len(value)==16:", "elif len(value)==9:gf('UniformMatrix3fv',None,I,I,B,P)(idx,1,0,floats(value))\n   elif len(value)==16:")
rep("def scene():\n  clear();state('opaque');land();state('sky');", "solids=[compile_draw(d,o) for o in d.get('solids',[])]\n def scene():\n  clear();state('opaque');land();\n  for draw in solids:draw()\n  state('sky');")
os.chdir(sys.argv[1]);sys.argv=['render.py','fast-boat','fast-boat-no-wake','turning-wake','turning-wake-no-wake']
exec(compile(code,str(src),'exec'))
