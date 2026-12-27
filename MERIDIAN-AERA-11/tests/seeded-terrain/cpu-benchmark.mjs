// Paired V16/V17 world-function CPU cost, held directions and sample count; not browser FPS.
import {resolve} from 'node:path';import {pathToFileURL} from 'node:url';const v16=await import(pathToFileURL(resolve(process.argv[2],'terrain.js')).href),v17=await import('../../terrain.js');
const pts=[];for(let i=0;i<16000;i++){const y=2*(i+.5)/16000-1,r=Math.sqrt(1-y*y),a=i*2.399963229728653;pts.push({x:r*Math.cos(a),y,z:r*Math.sin(a)});}
const runs=[[],[]],api=[v16,v17];function bench(m){let sum=0;const start=performance.now();for(const p of pts){const c=m.mapColor(p);sum+=c[0]+m.elevation(p);}return {ms:performance.now()-start,sum};}
for(const a of api)bench(a);for(let i=0;i<8;i++)for(const k of i%2?[1,0]:[0,1])runs[k].push(bench(api[k]));console.log(JSON.stringify({points:pts.length,runs,metric:'CPU mapColor and elevation, equal directions, different intended geography'},null,2));
