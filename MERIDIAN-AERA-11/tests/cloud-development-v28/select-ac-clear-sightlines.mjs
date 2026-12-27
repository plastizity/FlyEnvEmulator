// Find actual Ac hosts and game cameras; reject haze-screened locations using
// sampled live world cloud-sheet immersion, other local volumes and terrain.
import fs from 'node:fs';import path from 'node:path';import {pathToFileURL} from 'node:url';
const [worldSrc,localSrc,out]=process.argv.slice(2),im=(root,n)=>import(pathToFileURL(path.join(path.resolve(root),n)).href);
const T=await im(localSrc,'vendor/three.module.min.js'),{CloudVolumes}=await im(localSrc,'cloud-volumes.js'),{WeatherSystem}=await im(worldSrc,'weather.js'),{WeatherPresentation}=await im(worldSrc,'weather-presentation.js'),{RadiationDisplay}=await im(worldSrc,'radiation-display.js'),{GlobalCloudDisplay}=await im(worldSrc,'global-cloud-display.js'),{R,elevation,WORLD_SEED}=await im(worldSrc,'terrain.js');
const V=(...a)=>new T.Vector3(...a),D=Math.PI/180,t=600,sun=V(.68,.68,-.22).normalize(),sc=new T.Scene(),wx=new WeatherSystem(1234),wxDisplay=new WeatherPresentation(sc,wx),radiation=new RadiationDisplay(sc,sun),globalCloud=new GlobalCloudDisplay(),v=new CloudVolumes(null,sun,wx);
wx.setSurfaceSampler(elevation);radiation.attachSky(globalCloud.texture);globalCloud.attach(sc,radiation.displaySun,radiation.moonUniform);wxDisplay.bindCloudMaterial(globalCloud.bindings);v.setQuality('medium');
const world=(u,h)=>u.clone().multiplyScalar(R+h),east=u=>V(u.z,0,-u.x).normalize(),north=u=>V().crossVectors(u,east(u)).normalize(),seen=new Set(),candidates={floccus:[],lenticularis:[]};let samples=0;
function targetOf(o,isLens){if(isLens)return o.center.clone().addScaledVector(o.up,-.016*o.height);
 let best=-1,p=null;for(let z=.23;z<=.77;z+=.04)for(let y=.27;y<=.64;y+=.045)for(let x=.23;x<=.77;x+=.04){const n=v._field(o,x,y,z)-.27*(Math.abs(x-.5)+Math.abs(z-.5));if(n>best){best=n;p=[x,y,z];}}
 return o.center.clone().addScaledVector(o.x,(p[0]-.5)*o.w).addScaledVector(o.up,(p[1]-.5)*o.height).addScaledVector(o.z,(p[2]-.5)*o.d);
}
function score(o,ground,h,tp,dist,lookAz,kind){
 const eye=world(ground,h),to=tp.clone().sub(eye),sl=to.length(),ray=to.normalize(),sunQ=o.up.clone().multiplyScalar(.48).addScaledVector(east(o.up),-.84).addScaledVector(north(o.up),.24).normalize(),obsNow=v._component(o,eye);if(obsNow>.035)return null;
 let maxDeck=0,deck=0,other=0,farDeck=0,minGround=1e7,own=0;const temp=V(),n=V(),ws={wind:V()};
 for(let j=0;j<=32;j++){const f=j/32;temp.copy(eye).addScaledVector(ray,f*sl);n.copy(temp).normalize();const hh=temp.length()-R;minGround=Math.min(minGround,hh-elevation(n));if(minGround<125)return null;
  wx.sample(temp,t,ws);const d=wxDisplay._shellImmersion(n.x,n.y,n.z,hh,ws.humidity);if(f<.98)maxDeck=Math.max(maxDeck,d);deck+=d;own+=v._component(o,temp);if(f<.98)for(const k of v._live)if(o.id!==k.id)other+=v._component(k,temp);
 }
 for(let j=1;j<=10;j++){temp.copy(tp).addScaledVector(ray,j*1550);n.copy(temp).normalize();const hh=temp.length()-R;wx.sample(temp,t,ws);farDeck+=wxDisplay._shellImmersion(n.x,n.y,n.z,hh,ws.humidity);}
 const cu=eye.clone().normalize(),heading=(Math.atan2(ray.dot(east(cu)),ray.dot(north(cu)))/D+360)%360,pitch=Math.asin(ray.dot(cu))/D;
 // At least a mild upward view: presents the object against sky and avoids
 // grey terrain merging with a grey lens. Don't rely on the classification.
 const score=3.6*maxDeck+2.1*deck/20+1.1*other/20+.74*farDeck/10+.33*Math.max(0,Math.abs(pitch-8.5)/17)+.28*(1-o.opacity)+.18*Math.max(0,sl/o.w-.8)+.18*Math.max(0,.45-Math.abs(Math.cos(lookAz)))-.22*Math.min(1.,own*.09)-.24*Math.max(0,Math.min(1,o.acLens-.5));
 return {score,pose:{id:'local-ac-'+kind,point:cu.toArray(),alt:h,heading,aircraftPitch:pitch+5,aircraft:'concorde',weatherSeed:1234,terrainSeed:WORLD_SEED,timeS:t,sun:sunQ.toArray(),role:'Natural '+kind+' selected by foreground terrain/other local density and live low/mid sheet moisture along the actual camera ray; not a forced genus.',sourceCell:o.id,source:{genus:o.visualGenus,presentedSpecies:o.visualSpecies,opacity:o.opacity,lens:o.acLens,terrainAtRidge:o.deepTerrainMSL??o.landProbe?.elevationM,windwardSlopeIndex:o.landProbe?.windwardLiftIndex,windMS:o.wind.length(),fieldAtCamera:obsNow,summedTargetDensity:own,minTerrainClearanceAlongViewM:minGround,foregroundOtherVolumeSum:other,maxForegroundDeckIndex:maxDeck,meanForegroundDeckIndex:deck/33,meanBackgroundDeckIndex:farDeck/10,upwardLookDeg:pitch,lookDistanceM:sl,spanM:[o.w,o.height,o.d]}}};
}
for(let i=0;i<42000;i++){
 const yy=1-2*((i*27013%42000)+.5)/42000,zz=i*2.3999632297,xx=Math.sqrt(1-yy*yy),p=V(xx*Math.cos(zz),yy,xx*Math.sin(zz)),eye=world(p,3950);v.update(eye,eye,t,true);samples++;
 const cs=v._live.filter(o=>o.ac&&o.opacity>.30&&!seen.has(o.id)&&(o.acLens>.60||o.acLens<.04));for(const o of cs){seen.add(o.id);const lens=o.acLens>.60,kind=lens?'lenticularis':'floccus';if(candidates[kind].filter(c=>c.score<.16).length>=4)continue;
  const target=targetOf(o,lens),n=target.clone().normalize(),hh=target.length()-R;let best=null;
  for(const az of [-2.2,2.2,-1.54,1.54,-1.03,1.03,-2.81,2.81])for(const rate of [.39,.61,.83])for(const ang of [4.,10.,17.]){
   const dr=o.x.clone().multiplyScalar(Math.cos(az)).addScaledVector(o.z,Math.sin(az)),r=Math.max(400,rate*(o.w*.75+o.d*.25)),gu=n.clone().addScaledVector(dr,r/R).normalize(),h=hh-r*Math.tan(ang*D);
   if(h<=elevation(gu)+190)continue;const a=score(o,gu,h,target,r,az,kind);if(a&&(!best||a.score<best.score))best=a;
  }
  if(best)candidates[kind].push(best);
 }
 if(candidates.lenticularis.filter(x=>x.score<.30).length>=2&&candidates.floccus.filter(x=>x.score<.30).length>=2)break;
}
const ordered={};for(const [key,cs] of Object.entries(candidates)){cs.sort((a,b)=>a.score-b.score);const visible=[];for(const a of cs){const q=a.pose,p=world(V(...q.point),q.alt);v.update(p,p,t,true);const o=v._live.find(k=>k.id===q.sourceCell);if(!o||o.opacity<.25)continue;visible.push(a);if(visible.length>=3)break;}ordered[key]=visible;}
const list=Object.values(ordered).flatMap(arr=>arr.map(({pose},i)=>({...pose,id:i?pose.id+'-alternative-'+i:pose.id})));
fs.writeFileSync(path.join(out,'ac-clear-sightlines.json'),JSON.stringify({scope:'Real game weather, terrain and live sheet sampler; preselection does not prove final RGB photography.',samples,candidates:Object.fromEntries(Object.entries(candidates).map(([k,a])=>[k,a.length])),poses:list},null,2));
console.log(Object.fromEntries(Object.entries(ordered).map(([k,ss])=>[k,ss.map(({score,pose})=>({id:pose.sourceCell,score,maxDeck:pose.source.maxForegroundDeckIndex,other:pose.source.foregroundOtherVolumeSum,clearance:pose.source.minTerrainClearanceAlongViewM,lens:pose.source.lens,look:pose.source.upwardLookDeg}))])));
