// Test only. Actual civilian speedboat geometry/stock Three shaders, shared sea and wakes.
// node tests/ocean-v20/vessels.mjs . /tmp/meridian-boat; python tests/ocean-v20/vessels.py /tmp/meridian-boat
import fs from'node:fs';import path from'node:path';import{execFileSync}from'node:child_process';import{fileURLToPath}from'node:url';
const src=path.resolve(process.argv[2]),out=path.resolve(process.argv[3]);fs.mkdirSync(out,{recursive:true});
let code=fs.readFileSync(path.join(src,'tests/environment-experience/fixtures.mjs'),'utf8').split('const p=(id,point,alt')[0];
const obj="const rec=object('terrain',o);g.dispose();return rec;";if(!code.includes(obj))throw Error('fixture drift');
code=code.replace(obj,"const rec=object('terrain',o);rec.key='vessel-ocean';program(rec.key,mat);g.dispose();return rec;");
const finish=fs.readFileSync(path.join(src,'tests/vehicle-finish-fixture.mjs'),'utf8'),from=finish.indexOf("const opts='#define"),to=finish.indexOf('const jobs=',from);
if(from<0||to<0)throw Error('PBR fixture drift');code+='\n'+finish.slice(from,to).replaceAll('prefix','vesselPrefix');
code+='\n'+fs.readFileSync(new URL('vessels-scenes.mjs',import.meta.url),'utf8');const helper=path.join(out,'make.mjs');fs.writeFileSync(helper,code);execFileSync(process.execPath,[helper,src],{cwd:out,stdio:'inherit'});
