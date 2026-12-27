import assert from 'node:assert/strict';import {createHash}from'node:crypto';import {pathToFileURL}from'node:url';
const imp=(f)=>import(new URL('../../'+f,import.meta.url));
const {WORLD_LANDMARKS,COAST_SPAWN,landMask,elevation,mapColor,R,WORLD_SEED}=await imp('terrain.js');
const {findOceanSpawn,oceanDepth}=await imp('ocean-floor.js');const T=await imp('vendor/three.module.min.js');
const v=(...a)=>new T.Vector3(...a),D=Math.PI/180;
function tangent({lat,lon,heading}){const a=lat*D,b=lon*D,t=heading*D;const U=v(Math.cos(a)*Math.cos(b),Math.sin(a),-Math.cos(a)*Math.sin(b)),E=v(-Math.sin(b),0,-Math.cos(b)),N=v().crossVectors(U,E),F=v().addScaledVector(N,Math.cos(t)).addScaledVector(E,Math.sin(t)),S=v().addScaledVector(E,Math.cos(t)).addScaledVector(N,-Math.sin(t)),p=v();return(f,r)=>p.copy(U).multiplyScalar(Math.sqrt(1-(f*f+r*r)*(1000/R)**2)).addScaledVector(F,f*1000/R).addScaledVector(S,r*1000/R);}
const home=tangent(COAST_SPAWN)(0,0),safe=findOceanSpawn(home);assert(landMask(home)<0);assert(oceanDepth(safe)>45);
const h=createHash('sha256'),dst=[];
for(const o of WORLD_LANDMARKS){
 const pt=tangent(o),set=new Set(),rows=[];let cnt=0,n=0,mn=1e9,mx=0,transitions=0,bright=0,dark=0,last=null;
 for(let f=-12;f<=30;f+=.5){
   let transition=0,prior=null;
   for(let s=-14;s<=14;s+=.5){
    const p=pt(f,s),c=landMask(p),alt=elevation(p),col=mapColor(p),land=c>0,cl=col.map(Math.round);
    assert(Number.isFinite(alt)&&alt>=0);assert(col.every(Number.isFinite));if(!land)assert.equal(alt,0);
    cnt+=land;n++;mn=Math.min(mn,alt);mx=Math.max(mx,alt);set.add(cl.join('/'));
    if(prior!==null&&prior!==land)transition++;prior=land;
    if(cl[0]>193&&cl[1]>205&&cl[2]>216)bright++;if(cl[0]+20<cl[2])dark++;
    h.update([c.toFixed(9),alt.toFixed(4),cl].join(';'));
   }
   transitions=Math.max(transitions,transition);
 }
 let centerH=elevation(pt(0,0)),cm=landMask(pt(0,0));
 const coverage=cnt/n;
 switch(o.id){
 case'dunes':assert(coverage===1&&mx-mn>105&&mx<700);break;
 case'highlands':assert(coverage===1&&mx>2350&&mx-mn>1900);break;
 case'snowpeaks':assert(coverage===1&&mx>3950&&mx-mn>2600&&bright>50);break;
 case'strait':assert(cm<0&&coverage>.30&&coverage<.96&&transitions>=2);break;
 case'archipelago':assert(cm<0&&coverage>.050&&coverage<.6&&transitions>=4);break;
 case'icefield':assert(coverage===1&&bright>100&&dark>100&&mx-mn<1500);break;
 }
 rows.push(o.id);dst.push([o.id,Math.round(mn),Math.round(mx),+(coverage*100).toFixed(1),transitions,set.size,bright,dark,Math.round(centerH)]);
}
console.log(JSON.stringify({seed:WORLD_SEED,berth_m:+oceanDepth(safe).toFixed(2),digest:h.digest('hex').slice(0,17),dst}));
