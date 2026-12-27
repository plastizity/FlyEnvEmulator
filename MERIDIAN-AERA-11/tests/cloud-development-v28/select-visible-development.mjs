// Natural same-cell, full-lifetime camera selection. No injection into weather,
// cloud uniforms, age, routing or material. rank real ray coverage + real ground.
import fs from 'node:fs';import path from 'node:path';import {pathToFileURL} from 'node:url';
const [worldSrc,localSrc,out]=process.argv.slice(2),im=(root,n)=>import(pathToFileURL(path.join(path.resolve(root),n)).href);
const T=await im(localSrc,'vendor/three.module.min.js'),{CloudVolumes}=await im(localSrc,'cloud-volumes.js'),{WeatherSystem}=await im(worldSrc,'weather.js'),{WeatherPresentation}=await im(worldSrc,'weather-presentation.js'),{RadiationDisplay}=await im(worldSrc,'radiation-display.js'),{GlobalCloudDisplay}=await im(worldSrc,'global-cloud-display.js'),{R,elevation,WORLD_SEED}=await im(worldSrc,'terrain.js');
const V=(...a)=>new T.Vector3(...a),D=Math.PI/180,wld=(u,h)=>u.clone().multiplyScalar(R+h),east=u=>V(u.z,0,-u.x).normalize(),north=u=>V().crossVectors(u,east(u)).normalize();
const sc=new T.Scene(),s=V(.6,.65,-.22).normalize(),wx=new WeatherSystem(1234),wxDisplay=new WeatherPresentation(sc,wx),radiation=new RadiationDisplay(sc,s),globalCloud=new GlobalCloudDisplay(),vol=new CloudVolumes(null,s,wx);wx.setSurfaceSampler(elevation);radiation.attachSky(globalCloud.texture);globalCloud.attach(sc,radiation.displaySun,radiation.moonUniform);wxDisplay.bindCloudMaterial(globalCloud.bindings);vol.setQuality('medium');
const steps=[.107,.202,.28,.428,.55,.715,.856,.949],ws={wind:V()},n=V(),tmp=V(),r=V();
function candidateAt(c,phase){const t=(1+phase-c.f)*c.life,pt=wld(c.u,3600);vol.update(pt,pt,t,true);const o=vol._live.find(e=>e.id===c.id);return{t,o};}
function coords(o,x,y,z){return o.center.clone().addScaledVector(o.x,(x-.5)*o.w).addScaledVector(o.up,(y-.5)*o.height).addScaledVector(o.z,(z-.5)*o.d);}
function shell(p,t){const h=p.length()-R;n.copy(p).normalize();wx.sample(p,t,ws);return wxDisplay._shellImmersion(n.x,n.y,n.z,h,ws.humidity);}
function candidateScore(c,fast){let total=0;const coll=[];const samples=fast?[steps[0],steps[1],steps[2],steps[4]]:steps;
 for(const ph of samples){const {t,o}=candidateAt(c,ph);if(!o||o.thermalPotential<.8||o.opacity<.025||!o.kind)return null;
  const req=[['dev-'+o.convectiveStage,'main']];if(ph===steps[2])req.push(['accessory-pileus','cap']);if(ph===steps[5])req.push(['supplementary-mamma','sacs']);
  for(const [id,part] of req){
   const targets=part==='cap'?[coords(o,.39,.92,.466)]:part==='sacs'?[coords(o,.64,.67,.46)]:ph<.35?[coords(o,.40,.62,.465),coords(o,.38,.76,.47)]:ph>.8?[coords(o,.42,.72,.47),coords(o,.37,.61,.499)]:[coords(o,.39,.65,.47),coords(o,.43,.77,.48),coords(o,.53,.71,.49)];
   let best=null;
   for(const target of targets){
    const h0=target.length()-R,u=target.clone().normalize(),vertical=(o.top-o.base),azs=fast?[-1.2,-2.3,1.35,2.1]:[-2.8,-2.15,-1.62,-1.08,-.57,.52,1.1,1.65,2.33,2.85],ranges=fast?[.54]:[.45,.68,.92],angles=part==='sacs'?[8,16,27]:part==='cap'?[-8.,.5,8.]:fast?[-16.,9.]:[-25.,-14.,-5.,7.5,17.,29.];
    for(const az of azs)for(const ratio of ranges)for(const ang of angles){
     const dist=Math.max(ph<.14?750:1800,ratio*(part!=='main'?.42:.96)*Math.min(o.w,.74*o.w+.26*o.d));
     const dr=o.x.clone().multiplyScalar(Math.cos(az)).addScaledVector(o.z,Math.sin(az)),g=u.clone().addScaledVector(dr,dist/R).normalize(),eyeH=h0-dist*Math.tan(ang*D);if(eyeH<Math.max(150,elevation(g)+220)||eyeH>17500)continue;
     const eye=wld(g,eyeH),del=target.clone().sub(eye),sl=del.length(),ray=del.clone().normalize(),qeye=vol._component(o,eye);if(qeye>.045)continue;
     const sect=cross=>{let a=0,sum=0,other=0,minG=1e6,back=0,valid=0,own=0,maxOwn=0,impact=1;const N=fast?9:20;for(let j=0;j<=N;j++){
      const f=j/N;tmp.copy(eye).addScaledVector(ray,f*sl);if(cross)tmp.addScaledVector(o.z,cross*o.d*f);const he=tmp.length()-R;n.copy(tmp).normalize();minG=Math.min(minG,he-elevation(n));if(minG<150)break;
      const d=shell(tmp,t);a=Math.max(a,d);sum+=d;const den=vol._component(o,tmp);own+=den;maxOwn=Math.max(maxOwn,den);if(den>.075&&impact===1)impact=f;
      if(f<.95)for(const ob of vol._live)if(ob.id!==o.id)other=Math.max(other,vol._component(ob,tmp));}
      for(const k of [1.,3.,7.,13.,24.]){tmp.copy(target).addScaledVector(ray,1000*k);if(cross)tmp.addScaledVector(o.z,cross*o.d);n.copy(tmp).normalize();if(elevation(n)+100>tmp.length()-R)break;valid++;back+=shell(tmp,t);}
      return {a,mean:sum/(N+1),other,minG,back:back/Math.max(1,valid),own:own/(N+1),maxOwn,impact};};
     const gate=sect(0);if(gate.minG<150||gate.other>.40)continue;
     // Favor side light and an angular size large enough to resolve evolving
     // lobes, including small developing Cu. Sacs/cap should be viewed tight.
     const pitch=Math.asin(ray.dot(g))/D,span=Math.atan2(vertical,sl)/D,op=o.opacity,benefit=part==='sacs'?Math.cos(az)>.20?1:.1:Math.cos(az)<.42?1:.6;
     let score=gate.a*10+gate.mean*2.5+gate.back*2.8+gate.other*3.+1.25*(1-Math.min(1,gate.maxOwn/.40))+(qeye*.5)+.02*Math.max(0,9.-span)+.011*Math.max(0,span-53)-.13*benefit-.13*Math.min(1,gate.own*5)+.0025*Math.abs(pitch-7.);
     if(best&&score>=best.score+.2)continue;
     if(!fast){const a=sect(-.13),b=sect(.13);score+=.43*(a.mean+b.mean)+.18*(a.back+b.back);}
     if(best&&score>=best.score)continue;
     // Low-angled light from the actor's right rather than a constant broad
     // backlit sky: still a world-space solar vector logged in every fixture.
     const sun=o.up.clone().multiplyScalar(.48).addScaledVector(o.x,.65*Math.cos(az+1.4)).addScaledVector(o.z,.88*Math.sin(az+1.4)).normalize();
     best={score,pose:{id,point:g.toArray(),alt:eyeH,heading:(Math.atan2(ray.dot(east(g)),ray.dot(north(g)))/D+360)%360,aircraftPitch:pitch+5,timeS:t,sun:sun.toArray(),weatherSeed:1234,terrainSeed:WORLD_SEED,aircraft:'concorde',sourceCell:o.id,role:'Natural same-cell life; sightlines ranked with actual layer coverage and cloud shape, unchanged weather; no visibility override.',source:{cloudBaseMSL:o.base,topMSL:o.top,terrainAnchorMSL:o.deepTerrainMSL,coastDistanceIndex:'not calibrated',phase:ph,opacity:op,profile:[...o.morph],sheetPeak:gate.a,sheetMean:gate.mean,sheetBackground:gate.back,otherPeak:gate.other,maxLocal:gate.maxOwn,minimumAGL:gate.minG,targetUnit:[...target.toArray()],slant:sl,spanDeg:span,worldHumid:o.wx.humidity,ray:ray.toArray()}}};
    }
   }
   if(!best)return null;coll.push(best);total+=best.score*((ph<=.28)?1.5:1.);
  }
 }
 return{id:c.id,score:total/coll.length,poses:coll.map(q=>q.pose)};
}
const seen=new Set(),sources=[];for(let i=0;i<38000&&sources.length<21;i++){
 const yy=1-2*((i*15013%38000)+.5)/38000,th=i*2.3999632297,xx=Math.sqrt(1-yy*yy),u=V(xx*Math.cos(th),yy,xx*Math.sin(th)),eye=wld(u,4000);vol.update(eye,eye,600,true);
 for(const o of vol._live){if(seen.has(o.id)||o.where!=='regional'||o.type!==3||o.wx.humidity<.941||o.opacity<.20||o.extent<6800)continue;seen.add(o.id);sources.push({id:o.id,u:o.nominal.clone(),life:o.life,f:o.phase/(2*Math.PI)});}
}
const shortlist=[];for(const c of sources){const res=candidateScore(c,true);if(res)shortlist.push({...c,rank:res.score});}
shortlist.sort((a,b)=>a.rank-b.rank);console.log('quick ranks',shortlist.slice(0,5).map(q=>[q.id,q.rank]));
const full=[];for(const c of shortlist.slice(0,3)){const res=candidateScore(c,false);if(!res)continue;full.push(res);full.sort((a,b)=>a.score-b.score);const win=full[0];fs.writeFileSync(path.join(out,'visible-development-poses.json'),JSON.stringify({notes:'World geometry and real deck sampler at foreground+background; independent actual browser imagery still required. All ten images are one existing globally seeded storm at eight different game times. Sun, camera change for framing; no weather change.',source:win.id,sorted:full.map(r=>[r.id,r.score]),poses:win.poses},null,2));console.log('candidate',res.id,res.score,res.poses.map(p=>[p.id,Math.round(p.source.sheetPeak*100)/100,Math.round(p.source.sheetBackground*100)/100,Math.round(p.source.maxLocal*100)/100,Math.round(p.source.spanDeg)]));if(res.score<.8)break;}
vol.dispose();wxDisplay.dispose();
