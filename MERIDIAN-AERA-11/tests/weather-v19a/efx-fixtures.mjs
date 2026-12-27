// Creates only diagnostic fixtures in argv[2]; source and assets remain untouched.
import fs from 'node:fs';import path from 'node:path';import {fileURLToPath} from 'node:url';import {execFileSync} from 'node:child_process';
import * as T from '../../vendor/three.module.min.js';import {WeatherSystem} from '../../weather.js';
const root=fileURLToPath(new URL('../../',import.meta.url)),d=path.resolve(process.argv[2]);fs.mkdirSync(d,{recursive:true});
const w=new WeatherSystem(1234),n=w.frontDirection(1,60),east=new T.Vector3(n.z,0,-n.x).normalize(),west=n.clone().addScaledVector(east,-12500/6371000).normalize();
const plan=[{id:'wx-core',point:n.toArray(),alt:600,pitch:2,solar:.47,heading:132},{id:'wx-side',point:west.toArray(),alt:2150,pitch:14,solar:.47,heading:90}];
fs.writeFileSync(path.join(d,'plan.json'),JSON.stringify(plan));execFileSync(process.execPath,[path.join(root,'tests/environment-experience/fixtures.mjs'),root,path.join(d,'plan.json')],{cwd:d,stdio:'inherit'});
const read=s=>JSON.parse(fs.readFileSync(path.join(d,s+'.json'))),write=(n,d0)=>fs.writeFileSync(path.join(d,n+'.json'),JSON.stringify({...d0,name:n}));
const core=read('wx-core');if(core.rain.length!==1)throw Error('No rain draw at seeded core');write('wx-core-rain-off',{...core,rain:[]});
const side=read('wx-side'); // Isolate just middle-layer pulse for an unambiguous differential. All other uniforms and phases identical.
for(const q of [0,1]){const s=structuredClone(side);s.volumes=[];s.extras=[];s.rain=[];s.cloud.u.wxGlow=q;s.cloud.u.wxGlowDir=n.toArray();write(q?'wx-bloom-on':'wx-bloom-off',s);}
