// Evaluate the real generated fields on the full sphere, not the requested ranges themselves.
// Usage: node tests/cloud-hierarchy-v19a/contract.mjs /tmp/mer-cloud-hierarchy.json
import fs from 'node:fs';import assert from 'node:assert/strict';import * as T from '../../vendor/three.module.min.js';import {WeatherSystem} from '../../weather.js';import {CloudVolumes} from '../../cloud-volumes.js';
const R=6371000,D=Math.PI/180,V=()=>new T.Vector3(),home=V().set(Math.cos(30.87*D)*Math.cos(17.30*D),Math.sin(30.87*D),-Math.cos(30.87*D)*Math.sin(17.30*D)),sun=V().set(.46,.75,.46).normalize();
const rng=i=>{let a=(i+0x6d656464)>>>0;return ()=>{let b=a=(a+0x6d2b79f5)>>>0;b=Math.imul(b^b>>>15,b|1);b^=b+Math.imul(b^b>>>7,b|61);return ((b^b>>>14)>>>0)/4294967296;};};
const stats=a=>{const b=[...a].sort((x,y)=>x-y),q=k=>+b[Math.floor((b.length-1)*k)].toFixed(1);return {n:a.length,min:q(0),p05:q(.05),p50:q(.5),p95:q(.95),max:q(1)};};
const succ={},widths=[],coasts=[],max={},hazeMatch=[];for(const k of ['humilis','mediocris','congestus','cumulonimbus'])succ[k]=[];
let observedAc=0,observedEarlyDeep=0;let components=[],replay=0;const fa=[],heights=[],coastDepth=[];
function examineAtlas(tex){ // Independently flood-fill thresholded, face-adjacent voxels.
 const {nx:X,ny:Y,nz:Z,columns:C,rows:S}=tex.userData.layout;assert.equal(tex.image.width,C*X);assert.equal(tex.image.height,4*S*Y);const N=X*Y*Z,v=new Uint8Array(N),q=new Int32Array(N);
 for(let z=0;z<Z;z++)for(let y=0;y<Y;y++)for(let x=0;x<X;x++){const i=4*(((2*S+Math.floor(z/C))*Y+y)*tex.image.width+(z%C)*X+x);v[(z*Y+y)*X+x]=tex.image.data[i]>=Math.ceil(.12*255)?1:0;}
 const cs=[];for(let u=0;u<N;u++){if(!v[u])continue;let head=0,end=1,lo=99,hi=-1;q[0]=u;v[u]=0;while(head<end){const i=q[head++],x=i%X,y=(i/X|0)%Y,z=i/(X*Y)|0;lo=Math.min(lo,y);hi=Math.max(hi,y);for(const n of [x>0?i-1:-1,x<X-1?i+1:-1,y>0?i-X:-1,y<Y-1?i+X:-1,z>0?i-X*Y:-1,z<Z-1?i+X*Y:-1])if(n>=0&&v[n]){v[n]=0;q[end++]=n;}}if(end>15)cs.push({voxels:end,fracHeight:(hi-lo)/(Y-1)});}return cs;
}
for(const seed of [0,9,893,1234,4294967295]){
 const scene=new T.Scene(),w=new WeatherSystem(seed),vol=new CloudVolumes(scene,sun,w),r=rng(seed),seen=new Set(),wxOut={wind:V()};vol.setQuality('high');
 const hs=examineAtlas(vol.atlas);assert.equal(hs.length,7,JSON.stringify(hs));if(!components.length)components=hs;
 for(let i=0;i<700;i++){
  const a=2*Math.PI*r(),y=2*r()-1,j=Math.sqrt(1-y*y),at=V().set(j*Math.cos(a),y,j*Math.sin(a)).multiplyScalar(R+1100+r()*2200),t=r()*8e4;
  const res=vol.update(at,at,t,true);assert(res>=0&&res<=1);assert(vol.stats.visibleCells<=8);for(const o of vol.describeCenters()){
    if(seen.has(o.id)||o.opacity<.035)continue;seen.add(o.id);assert(o.top>=o.base);assert(o.horizontalSpans.every(x=>x>0));
    if(o.genus==='Ac'){observedAc++;assert(o.base>2000&&o.verticalExtent>100&&o.verticalExtent<4200);continue;}
    // In V28 a potential deep cell starts as Cu and loses its anvil before
    // vanishing. Do not impose mature Cb thresholds on an actual young Cu.
    // Protect those stages with the independent continuous life-history test.
    if(o.potentialSpecies==='cumulonimbus'&&(o.convectiveStage!=='anvil'||o.morphology.stormBlend<.98||o.morphology.anvilSpread<.96)){observedEarlyDeep++;assert(o.verticalExtent>=359&&o.verticalExtent<=15000.01);continue;}
    succ[o.species].push(...o.individualDepths);
    if(o.species==='cumulonimbus'){widths.push(o.horizontalSpans[0]);const c=V().fromArray(o.xyz).normalize().multiplyScalar(R+1450);w.sample(c,t,wxOut);hazeMatch.push(wxOut.humidity);assert(wxOut.humidity>.805);}
  }
 }
 const pos=home.clone().multiplyScalar(R+3000);vol.update(pos,pos,60,true);const repr=JSON.stringify(vol.describeCenters());vol.update(pos,pos,60,true);assert.equal(JSON.stringify(vol.describeCenters()),repr);replay++;
 const storm=vol.describeCenters().find(c=>c.id==='front-1');assert(storm,seed+': accessible coast storm');coasts.push({seed,cloudDepthM:Math.round(storm.verticalExtent),widthM:Math.round(storm.horizontalSpans[0])});
 const eye=V().fromArray(storm.core);vol.update(eye,eye,60,true);assert(vol.sampleDensity(eye)>.4,'interior fade');
 for(const [tier,n] of [['low',2],['medium',5],['high',8]]){vol.setQuality(tier);vol.update(pos,pos,60,true);assert(vol.stats.visibleCells<=n);max[tier]=Math.max(max[tier]||0,vol.stats.visibleCells);}
 for(const [p,en] of [[pos,false],[home.clone().multiplyScalar(R-50),true],[home.clone().multiplyScalar(R+400000),true]]){assert.equal(vol.update(p,p,60,en),0);assert(!vol.group.visible&&vol.group.children.every(x=>!x.visible));}
 vol.dispose();
}
for(const [k,[mn,mx]] of Object.entries({humilis:[20,430],mediocris:[300,2000],congestus:[1650,6700],cumulonimbus:[3000,15000]})){const ar=succ[k];assert(ar.length>(k==='cumulonimbus'?10:40),k+' mature samples: '+ar.length);assert(Math.min(...ar)>=mn-.01&&Math.max(...ar)<=mx+.01,k+' measured '+Math.min(...ar)+'..'+Math.max(...ar));}
assert(observedAc>80&&observedEarlyDeep>80);const rate=succ.congestus.filter(x=>x>5000).length/succ.congestus.length;assert(rate>.04&&rate<.46,rate);const wide=stats(widths);assert(wide.p50>21800&&wide.p50<27000);
const info={scope:'Five weather seeds; 3,500 deterministic sphere poses, 1.1–3.3 km MSL. Distinct locally admitted cell IDs per seed, opacity >= 0.035. Banks count individual connected clouds; these frequencies are game sampling, not climatology. Extents in metres, threshold=0.12 density, voxel centre to voxel centre; not proxy-box height.',observed_midlevel_Ac:observedAc,observed_immature_or_weakening_deep_cells:observedEarlyDeep,per_species: Object.fromEntries(Object.entries(succ).map(([k,v])=>[k,stats(v)])),tower_fraction_over_5000m:rate,cb_realized_long_horizontal_span_m:wide,cb_realized_minimum_anchor_humidity:Math.min(...hazeMatch),humilis_actual_connected_components:components,coast_storms:coasts,per_quality_max_populated_proxies:max,identical_replay_seeds:replay,space_off_underwater_suppressed:true};if(process.argv[2])fs.writeFileSync(process.argv[2],JSON.stringify(info,null,2));console.log(JSON.stringify(info,null,2));
