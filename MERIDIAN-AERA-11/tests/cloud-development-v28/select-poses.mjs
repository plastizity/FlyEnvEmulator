// QA: discover existing seeded cells; do NOT spawn/set their age, type or weather.
// Time and camera may be chosen. Fixed solar angle for form comparisons only.
import fs from 'node:fs';import path from 'node:path';import {pathToFileURL} from 'node:url';
const root=path.resolve(process.argv[2]),out=path.resolve(process.argv[3]);fs.mkdirSync(out,{recursive:true});
const imp=n=>import(pathToFileURL(path.join(root,n)).href),T=await imp('vendor/three.module.min.js'),{CloudVolumes}=await imp('cloud-volumes.js'),{WeatherSystem}=await imp('weather.js'),{R,elevation,WORLD_SEED,WORLD_LANDMARKS}=await imp('terrain.js');
const V=(...a)=>new T.Vector3(...a),D=Math.PI/180,wx=new WeatherSystem(1234);wx.setSurfaceSampler(elevation);
const c=new CloudVolumes(null,V(.6,.7,-.2).normalize(),wx);c.setQuality('medium');const poses=[],stats=[],pts={};const east=u=>V(u.z,0,-u.x).normalize(),north=u=>V().crossVectors(u,east(u)).normalize(),wpos=(u,h)=>u.clone().multiplyScalar(R+h),sunFor=u=>u.clone().multiplyScalar(.68).addScaledVector(east(u),-.73).normalize();
function obs(o){return {id:o.id,wx:o.wx.humidity,base:o.base,top:o.top,where:o.where,world:o.center.toArray(),genus:o.visualGenus,presentedSpecies:o.visualSpecies,stage:o.convectiveStage,weights:[...o.morph],terrainLift:o.ridgeLift,terrainMSL:o.landProbe?.elevationM,lens:o.acLens,opacity:o.opacity,seedPhase:o.lifecyclePhase,life:o.life};}
function save(name,orig,t,what,focusY=.52,distance=1.55,side=.65,heightRatio=.46){
 const u=orig.up.clone(),h=orig.base+(orig.top-orig.base)*heightRatio;
 const camera=wpos(u,h).addScaledVector(orig.x,(orig.w*distance)*side*.65).addScaledVector(orig.z,(orig.w*distance)*Math.sqrt(1-side*side)*.65);
 const target=orig.center.clone().addScaledVector(orig.up,orig.height*(focusY-.5));
 const cu=camera.normalize(),safeH=Math.max(h,elevation(cu)+175),eye=wpos(cu,safeH),view=target.clone().sub(eye).normalize(),heading=(Math.atan2(view.dot(east(cu)),view.dot(north(cu)))/D+360)%360,pitch=Math.asin(view.dot(cu))/D;
 const id=orig.id,local=obs(orig),s=sunFor(u);
 c.update(eye,eye,t,true);const visible=c._live.find(x=>x.id===id);
 if(!visible||visible.opacity<.02)return false;
 poses.push({id:name,point:cu.toArray(),alt:safeH,heading,aircraftPitch:pitch+5,aircraft:'concorde',weatherSeed:1234,terrainSeed:WORLD_SEED,timeS:t,sun:s.toArray(),role:what,sourceCell:id,source:local});
 return true;
}
const front=c._coast[1],phases=[.107,.202,.28,.428,.55,.715,.856,.949];let anchor;
for(const p of phases){const t=60+(p-.54+1)*front.life,u=V();wx.frontDirection(1,t,u);
 const eye=wpos(u,3000);c.update(eye,eye,t,true);const a=c._live.find(x=>x.id==='front-1');if(!a)throw Error('lost coast-front '+p);
 stats.push({...obs(a),weights:[...a.morph],phase:p,timeS:t});
 const d=a.kind&&p>.43?1.27:1.53; save('dev-'+a.convectiveStage,a,t,'Natural phase of the SAME pre-existing coastal rain-front cell; camera follows its centre.',p>.45?.52:.70,d,.39,.44);
 if(p===.28)save('accessory-pileus',a,t,'Natural moist growing tower carrying the short-lived cap cloud.',.92,1.05,-.39,.69);
 if(p===.715)save('supplementary-mamma',a,t,'Mature rain-front cell, following existing wind underneath its hanging anvil.',.716,1.1,.81,.49);
}
const r=()=>{};for(let i=0;i<9600&&!pts.lenticularis;i++){
 const y=1-2*((i*5711%9600)+.5)/9600,theta=i*2.399963229728653,u=V(Math.sqrt(1-y*y)*Math.cos(theta),y,Math.sqrt(1-y*y)*Math.sin(theta));
 const t=600,eye=wpos(u,3850);c.update(eye,eye,t,true);
 const candidates=c._live.filter(o=>o.ac&&o.opacity>.34);for(const a of candidates){const lens=a.acLens>.64,id=lens?'lenticularis':'floccus';if(pts[id])continue;
 const x=obs(a);if(save('local-ac-'+id,a,t,lens?'Regionally derived, windward-lift-gated Ac lenticularis; sightline across flow':'A naturally admitted, middle-level cluster of small Ac flocci.',lens?.51:.49,lens?.99:1.15,.47,.56))pts[id]=x;}
}
if(!pts.lenticularis)console.warn('high-confidence lens not found in 9600 sphere samples');
fs.writeFileSync(path.join(out,'convective-poses.json'),JSON.stringify({notes:'All weather objects are discovered from the live seed; user-facing screenshot analogue is a separate fixture. The eight-stage sequence selects times on one natural named coastal front; framing follows that cell for equal displayed scale, rather than holding an impossible fixed ground view while it changes size. Solar direction chosen for shape; has no effect on cell selection.',poses},null,2));
fs.writeFileSync(path.join(out,'discovered-phenomena.json'),JSON.stringify({worldSeed:WORLD_SEED,weatherSeed:1234,rainFront:stats,naturalLocalAc:pts},null,2));
console.log(stats.map(x=>[x.stage,x.top-x.base,x.weights.map(y=>+y.toFixed(2))]),Object.keys(pts),poses.map(x=>x.id));c.dispose();
