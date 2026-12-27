import {writeFileSync} from 'node:fs';
import {Vector3} from '../../vendor/three.module.min.js';
import * as tr from '../../terrain.js';
const D=Math.PI/180,unit=(a,b)=>new Vector3(Math.cos(a*D)*Math.cos(b*D),Math.sin(a*D),-Math.cos(a*D)*Math.sin(b*D));
let rows;
if(tr.WORLD_SEED===1089){const lake=unit(52.43438500018488,-122.31335448788315);
// Camera looks almost straight down but not vertically singular. Centre of the
// actual wet basin (not an eye ray inferred from the blue colour).
const H=tr.elevation(lake);rows=[{id:'alpine-frozen-tarn',point:lake.toArray(),alt:H+1300,pitch:-87,solar:.71,heading:37,seed:tr.WORLD_SEED,description:'Mapped moraine lake • camera 1.30 km AGL, 52.4344 N, 122.3134 W'}];
}else{
 // Deterministically pick a verified open-ocean tile in the marginal ice belt
 // rather than inventing an ice effect on a land tile.
 let u=null,lo=null; for(let j=-170;j<180;j+=5){const U=unit(74,j);if(tr.landMask(U)<-.11){u=U;lo=j;break;}}
 if(!u)throw Error('No open-water probe');rows=[{id:'sea-ice-margin',point:u.toArray(),alt:470,pitch:-34,solar:.64,heading:120,seed:tr.WORLD_SEED,description:'Marginal sea ice • camera 470 m MSL, 74 N, '+lo+' E'}];
}
writeFileSync(process.argv[2],JSON.stringify(rows,null,2));
