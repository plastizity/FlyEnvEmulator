import assert from 'node:assert/strict';
import {WORLD_SEED,WORLD_LANDMARKS,COAST_SPAWN,R,geomorphologyInfo,landMask,elevation,mapColor} from '../../terrain.js';
import {makeProvince} from '../../geo-forms.js';
import {resolve} from 'node:path';import {pathToFileURL} from 'node:url';
const old=process.argv[2]?await import(pathToFileURL(resolve(process.argv[2],'terrain.js')).href):null;
const D=Math.PI/180;
export function frame(m){const a=m.lat*D,b=m.lon*D,h=m.heading*D,n=[-Math.sin(a)*Math.cos(b),Math.cos(a),Math.sin(a)*Math.sin(b)],e=[-Math.sin(b),0,-Math.cos(b)],u=[Math.cos(a)*Math.cos(b),Math.sin(a),-Math.cos(a)*Math.sin(b)],k=1000/R;return(f,s)=>{const t=Math.sqrt(1-(f*f+s*s)*k*k),w=u.map((x,i)=>x*t+k*((f*Math.cos(h)-s*Math.sin(h))*n[i]+(f*Math.sin(h)+s*Math.cos(h))*e[i]));return {x:w[0],y:w[1],z:w[2]};};}
const ids=['alpine','fjord','volcano','canyon'],round=(x,n=2)=>+x.toFixed(n),median=n=>n.slice().sort((a,b)=>a-b)[Math.floor(n.length/2)],rows=[];
for(const [index,id] of ids.entries()){
 const mark=WORLD_LANDMARKS.find(x=>x.id===id),info=geomorphologyInfo(id,true), {p,q,scale:k,runoff}=info;
 assert.equal(runoff.grid,65);assert(runoff.maxReceiverChain>18);assert(runoff.peakCatchmentKm2>380);
 const relativeBalance=Math.abs(runoff.incisionVolumeM3-runoff.depositionVolumeM3-runoff.hydraulicExportM3)/runoff.incisionVolumeM3;assert(relativeBalance<1e-10);
 const project=frame(mark),ha=(f,s)=>elevation(project(f,s)),ca=(f,s)=>landMask(project(f,s));
 const geology=makeProvince(index+6,p,q,k),oo={};let maxRepeatDiff=0;
 const samples=[];for(let f=-19;f<=24;f+=.41)for(let s=-15;s<=14;s+=.39){
  const pt=project(f,s),h=elevation(pt),c=landMask(pt),col=mapColor(pt);assert(Number.isFinite(h)&&c*0===0&&col.every(x=>x>=0&&x<=255));assert.equal(h,elevation(pt));
  if(c<=0)assert.equal(h,0);const g=geology.sample(f,s,oo);
  let ratio=Math.min(1,Math.max(0,c/.008));ratio*=ratio*(3-2*ratio);
  maxRepeatDiff=Math.max(maxRepeatDiff, Math.abs(h-g.h*ratio));samples.push(h);
 }
 assert(maxRepeatDiff<1e-5,'independent same seed branch vs runtime delta '+maxRepeatDiff);
 const metrics={};let n=0,samplesUsed=0;
 if(id==='alpine'){const ax=f=>2.15*Math.sin(.112*f+p)+.92*Math.sin(.274*f+q)+.055*f;
  const floors=[],tops=[];for(let f=-6;f<=24;f+=.25){const s0=ax(f);floors.push(ha(f,s0));const sides=[];for(let ds=-9;ds<9;ds+=.18)if(Math.abs(ds)>2.5)sides.push(ha(f,s0+ds));tops.push(Math.max(...sides));}
  const g=geology.sample(4.4,ax(4.4)-.42,oo);const lv=g.h;let lo=1e9,hi=-1e9,flat=0;
  for(let f=1;f<8;f+=.06)for(let s=-3;s<3;s+=.06){const s0=ax(f)+s;const k=geology.sample(f,s0,oo);if(k.lake>.01&&k.tarn===1){flat++;lo=Math.min(lo,ha(f,s0));hi=Math.max(hi,ha(f,s0));}}
  Object.assign(metrics,{peakM:round(Math.max(...tops)),medianValleyToHigherRidgeM:round(median(tops.map((v,i)=>v-floors[i]))),physicalTarnLevelM:round(lv),flatWaterSamples:flat,flatRangeMeters:hi-lo});assert(metrics.medianValleyToHigherRidgeM>1600&&flat>60&&hi-lo<.001);
 }
 if(id==='fjord'){const ax=f=>2.85*Math.sin(.115*f+p)+1.48*Math.sin(.184*f+q)+.086*f,up=[];let connected=true;
  for(let f=-140;f<25;f+=.125){n++;if(ca(f,ax(f))>=0)connected=false;}assert(connected);
  for(let f=-10;f<23;f+=.5){const ds=[];for(let s=-10;s<=10;s+=.1)ds.push(ha(f,ax(f)+s));up.push(Math.max(...ds));}
  let shoreSteps=0;for(let f=-22;f<22;f+=.5){let lo=0,hi=14;for(let i=0;i<24;i++){const m=(lo+hi)/2;if(ca(f,ax(f)+m)<0)lo=m;else hi=m;}if(ha(f,ax(f)+hi+.22)<ha(f,ax(f)+hi+2))shoreSteps++;}
  Object.assign(metrics,{wetCenterlineSamplesToOpenSea:n,wallMedianM:round(median(up)),wallPeakM:round(Math.max(...up)),risingLandwardTransects:shoreSteps,transects:88,connectionsToSea:runoff.waterOutletEdges});assert(shoreSteps>65&&metrics.wallMedianM>750&&runoff.waterOutletEdges>12);
 }
 if(id==='volcano'){const cx=9.45,cy=.75+1.3*Math.sin(p),rim=[],far=[],craters=[];for(let a=0;a<2*Math.PI;a+=Math.PI/36){const hh=[];for(let r=.66;r<2;r+=.02)hh.push(ha(cx+r*Math.cos(a),cy+r*Math.sin(a)));rim.push(Math.max(...hh));far.push(ha(cx+8*Math.cos(a),cy+8*Math.sin(a)));}
  for(const [f,s] of [[-2,4.2],[.5,6.2],[2.6,8]]){const h=ha(f,s),br=[];for(let d=0;d<2*Math.PI;d+=.12)br.push(ha(f+1.45*Math.cos(d),s+1.45*Math.sin(d)));craters.push(round(h-median(br)));}
  Object.assign(metrics,{craterBasinM:round(ha(cx,cy)),ringMedianM:round(median(rim)),rimOverCraterM:round(median(rim)-ha(cx,cy)),rimOverOuterFlankM:round(median(rim)-median(far)),smallConeCenterAboveNearbyFlankM:craters});assert(metrics.rimOverCraterM>420&&metrics.rimOverOuterFlankM>600);
 }
 if(id==='canyon'){const axis=f=>3.65*Math.sin(f*.139+p)+1.38*Math.sin(f*.312+q)+.048*f,reach=f=>axis(f)+.115*Math.sin(.60*f+q)+.079*Math.sin(.31*f+p),depth=[],water=[];
  for(let f=-22;f<=28;f+=.125){const s=reach(f),hv=ha(f,s);water.push(hv);const r=[];for(let ds=-8;ds<=8;ds+=.22)r.push(ha(f,s+ds));depth.push(Math.max(...r)-hv);}
  let reversal=0,prev=water[0];for(const h of water.slice(1)){if(h+1e-7<prev)reversal++;prev=h;}
  Object.assign(metrics,{medianTrunkToRimM:round(median(depth)),riverSamples:water.length,downhillReversals:reversal,riverFallOver50km:round(water.at(-1)-water[0])});assert(metrics.medianTrunkToRimM>950&&reversal===0);
 }
 rows.push({id,mark,cacheKiB:round(runoff.outputBytes/1024),sampleCount:samples.length,heightRangeM:[round(Math.min(...samples)),round(Math.max(...samples))],runtimeVsFreshReplayMaxM:maxRepeatDiff,hydraulicBalanceRelative:relativeBalance,metrics,runoff});
}
let shore=null;if(old){const pt=frame(COAST_SPAWN);let n=0,masks=0,moved=0,unmodifiedIsles=0,mx=0;for(let f=-10;f<65;f+=.39)for(let s=-24;s<29;s+=.37){const v=pt(f,s),d=elevation(v)-old.elevation(v);masks+=(landMask(v)!==old.landMask(v));n++;mx=Math.max(mx,Math.abs(d));if(Math.abs(d)>2)moved++;if(s< -3&&old.elevation(v)>10&&d===0)unmodifiedIsles++;}
 assert.equal(masks,0);assert(mx>130&&moved>50&&unmodifiedIsles>20);shore={sampleCount:n,shelfMismatches:masks,heightChangesOver2m:moved,maxAbsHeightChangeM:round(mx),unchangedIslandSamples:unmodifiedIsles};}
console.log(JSON.stringify({seed:WORLD_SEED,datum:'synthetic, distances SI; D8 on local charts only',rows,homeCoast:shore},null,2));
