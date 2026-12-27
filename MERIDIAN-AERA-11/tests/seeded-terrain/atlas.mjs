// Reproducible world maps, landmark/shore diagnostics. Run in fresh process per seed.
import fs from 'node:fs';import path from 'node:path';import {createHash} from 'node:crypto';import assert from 'node:assert/strict';import * as T from '../../vendor/three.module.min.js';
import {WORLD_SEED,WORLD_LANDMARKS,COAST_SPAWN,R,landMask,elevation,mapColor} from '../../terrain.js';
import {findOceanSpawn} from '../../ocean-floor.js';
const out=process.argv[2]||'.';fs.mkdirSync(out,{recursive:true});const W=360,H=180,D=Math.PI/180,V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z),geo=(a,b)=>V(Math.cos(a*D)*Math.cos(b*D),Math.sin(a*D),-Math.cos(a*D)*Math.sin(b*D));
const rgb=Buffer.alloc(W*H*3),heights=new Float32Array(W*H);let land=0,high=0,sand=0,max=0,poles=[0,0],sea=0;
for(let j=0;j<H;j++)for(let i=0;i<W;i++){
 const p=geo(90-(j+.5)*180/H,(i+.5)*360/W-180),h=elevation(p),m=landMask(p),c=mapColor(p),k=j*W+i;
 assert(Number.isFinite(h)&&h>=0);assert(Number.isFinite(m));if(m<=0){sea++;assert(h===0);}else{land++;if(h>3000)high++;if(c[0]-c[2]>64)sand++;}if(Math.abs(p.y)>.95&&c[0]>175&&c[1]>180&&c[2]>190)poles[p.y>0?0:1]++;max=Math.max(max,h);heights[k]=h;for(let ch=0;ch<3;ch++)rgb[3*k+ch]=Math.max(0,Math.min(255,Math.round(c[ch])));
}
assert(land>5000&&sea>5000&&high>80&&sand>80&&poles.every(v=>v>200),'biome statistics');
let seam=0;for(let a=-90;a<=90;a+=10){const p=geo(a,-180),q=geo(a,180);seam=Math.max(seam,Math.abs(elevation(p)-elevation(q)));assert(Math.abs(landMask(p)-landMask(q))<1e-10);}assert(seam<1e-5);
const home=geo(COAST_SPAWN.lat,COAST_SPAWN.lon);const ocean=findOceanSpawn(home);assert(landMask(ocean)<0,'marine berth underwater');
const landmarks=WORLD_LANDMARKS.map(o=>{const p=geo(o.lat,o.lon);return {...o,mask:landMask(p),h:elevation(p),rgb:mapColor(p)};});
const hash=createHash('sha256').update(rgb).update(Buffer.from(heights.buffer)).digest('hex');fs.writeFileSync(path.join(out,'map.rgb'),rgb);fs.writeFileSync(path.join(out,'report.json'),JSON.stringify({seed:WORLD_SEED,W,H,hash,land,sea,high,sand,max,poles,seam,homeElevation:elevation(home),oceanMask:landMask(ocean),landmarks},null,2));console.log(WORLD_SEED,hash,land,sea,high,sand,max,poles,'spawn',elevation(home),landMask(ocean));
