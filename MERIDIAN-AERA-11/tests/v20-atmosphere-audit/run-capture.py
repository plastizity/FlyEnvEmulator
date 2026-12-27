#!/usr/bin/env python3
"""Capture environment-only field witnesses. E.g. python3 run-capture.py project-path matrix-plan.json temp-dir --reps 3; no network."""
import os,json,argparse,sys,subprocess,pathlib
P=pathlib.Path
ap=argparse.ArgumentParser();ap.add_argument('src',type=P);ap.add_argument('plan',type=P);ap.add_argument('directory',type=P);ap.add_argument('--reps',type=int,default=4);args=ap.parse_args()
src,plan,out=args.src.resolve(),args.plan.resolve(),args.directory.resolve();tests=P(__file__).resolve().parent
out.mkdir(parents=True,exist_ok=True); rows=json.loads(plan.read_text())
if len(rows)!=len(set(r['id'] for r in rows)):raise ValueError('duplicate scene in plan')
groups={}
for r in rows:groups.setdefault(r.get('seed',1234),[]).append(r)
allrows=[]; metadata={}
for seed,group in groups.items():
 wd=out/('seed-'+str(seed));wd.mkdir(parents=True,exist_ok=True);(wd/'poses.json').write_text(json.dumps(group));env=dict(os.environ,MERIDIAN_WEATHER_SEED=str(seed),MERIDIAN_QA_REPS=str(args.reps))
 with (wd/'fixture.log').open('w') as f:subprocess.run(['node',str(tests/'fixtures.mjs'),str(src),str(wd/'poses.json')],env=env,cwd=wd,stdout=f,check=True)
 with (wd/'render.log').open('w') as f:subprocess.run([sys.executable,str(tests/'render.py'),*[r['id'] for r in group]],env=env,cwd=wd,stdout=f,check=True)
 from shutil import copyfile
 for r in group: copyfile(wd/(r['id']+'.jpg'),out/(r['id']+'.jpg'))
 metadata=json.loads((wd/'matrix-result.json').read_text());allrows.extend(metadata.pop('samples'))
metadata['samples']=allrows;(out/'matrix-result.json').write_text(json.dumps(metadata,indent=2))
